import { autoRetry } from '@grammyjs/auto-retry';
import { Bot, GrammyError, InlineKeyboard, type Context } from 'grammy';
import { card, digest, wants } from './messages.js';
import { Seen } from './scan.js';
import { labelOf, sources } from './sources/index.js';
import type { Listed, Store } from './store.js';
import type { Item, Settings } from './types.js';

const PER_PAGE = 6;
const YEAR = 365 * 86_400_000;
type View = 'hackathons' | 'bounties' | 'closing';

const SWITCHES: [keyof Settings, string][] = [
  ['ai', '🤖 AI hackathons'], ['web3', '⛓ Web3 hackathons'], ['other', '🧩 Other hackathons'], ['irl', '📍 In-person events'], ['bounty', '🐞 Bug bounties'], ['audit', '🔍 Audit contests'],
];

/** The organiser's own page comes before an aggregator's copy. */
const rank = (i: Item) => sources.findIndex((x) => x.name === i.source);

export const pick = (all: Listed[], view: View, s: Settings, now = Date.now()): Listed[] => {
  const end = (i: Item) => (i.deadline ? Date.parse(i.deadline) : Infinity);
  const born = (i: Listed) => i.launchedAt ?? i.foundAt ?? '';
  const seen = new Seen([]);
  const mine = [...all].sort((a, b) => rank(a) - rank(b)).filter((i) => {
    if (!wants(s, i) || seen.duplicate(i)) return false;
    seen.add(i);
    return true;
  });
  if (view === 'closing') return mine.filter((i) => end(i) - now < 7 * 86_400_000).sort((a, b) => end(a) - end(b));
  if (view === 'bounties') return mine.filter((i) => i.kind !== 'hackathon').sort((a, b) => born(b).localeCompare(born(a)));
  // Without a deadline, an old one is most likely over.
  return mine.filter((i) => i.kind === 'hackathon' && (i.deadline || !born(i) || now - Date.parse(born(i)) < YEAR)).sort((a, b) => (end(a) === end(b) ? 0 : end(a) - end(b)));
};

const TITLES: Record<View, [string, string]> = {
  hackathons: ['🏆 Open hackathons', 'No open hackathons match your /settings right now.'],
  bounties: ['🐞 Bounties and audits, newest first', 'Nothing matches your /settings right now.'],
  closing: ['⏳ Closing in the next 7 days', 'Nothing you follow closes in the next 7 days.'],
};

export function createBot(token: string, store: Store, o: { hours: number[]; timezone: string }) {
  const bot = new Bot(token);
  bot.api.config.use(autoRetry({ maxRetryAttempts: 3, maxDelaySeconds: 60 }));
  const html = { parse_mode: 'HTML' as const, link_preview_options: { is_disabled: true } };
  const times = o.hours.map((h) => `${h % 12 || 12}${h < 12 ? 'am' : 'pm'}`).join(', ').replace(/, ([^,]*)$/, ' and $1');

  /** In a group, only its admins may change what everybody gets. */
  const mayChange = async (ctx: Context) => {
    if (ctx.chat?.type === 'private') return true;
    if (!ctx.from || !ctx.chat) return false;
    if (ctx.msg?.sender_chat?.id === ctx.chat.id && !ctx.callbackQuery) return true; // an anonymous admin
    const m = await ctx.getChatMember(ctx.from.id);
    return m.status === 'creator' || m.status === 'administrator';
  };

  const settingsKeys = (s: Settings) => SWITCHES.reduce((k, [key, label]) => k.text(`${s[key] ? '✅' : '⬜️'} ${label}`, `set:${key}`).row(), new InlineKeyboard());

  const page = async (chat: string, view: View, n: number) => {
    const list = pick(await store.open(), view, await store.settings(chat));
    const [title, none] = TITLES[view];
    if (!list.length) return { text: none, keys: new InlineKeyboard() };
    const pages = Math.ceil(list.length / PER_PAGE);
    const at = Math.min(Math.max(n, 0), pages - 1);
    const keys = new InlineKeyboard();
    if (at > 0) keys.text('‹ Back', `${view}:${at - 1}`);
    if (at < pages - 1) keys.text('More ›', `${view}:${at + 1}`);
    const cards = list.slice(at * PER_PAGE, (at + 1) * PER_PAGE).map((i) => card(i, o.timezone));
    return { text: [`<b>${title}</b> (${at + 1}/${pages})`, ...cards].join('\n\n'), keys };
  };

  bot.command('start', async (ctx) => {
    if (!(await mayChange(ctx))) return;
    const { isNew } = await store.subscribe(String(ctx.chat.id));
    await ctx.reply(
      `🧭 <b>${isNew ? 'Alerts are on.' : 'Alerts are already on.'}</b>\n\nI check ${sources.length} sites every day at ${times} for new AI and web3 hackathons, bug bounty programs and audit contests. If something is new, I message you. If nothing is, I stay quiet.\n\n/hackathons open now\n/bounties newest programs\n/closing ending this week\n/settings choose what you get\n/sources the sites I check\n/stop turn alerts off`,
      html,
    );
  });
  bot.command('stop', async (ctx) => {
    if (!(await mayChange(ctx))) return;
    await store.unsubscribe(String(ctx.chat.id));
    await ctx.reply('🔕 Alerts are off. Send /start to turn them back on.');
  });
  for (const view of ['hackathons', 'bounties', 'closing'] as const) {
    bot.command(view, async (ctx) => {
      const p = await page(String(ctx.chat.id), view, 0);
      await ctx.reply(p.text, { ...html, reply_markup: p.keys });
    });
  }
  bot.command('settings', async (ctx) => {
    await ctx.reply('<b>What should I tell you about?</b>\nTap to switch on or off.', { ...html, reply_markup: settingsKeys(await store.settings(String(ctx.chat.id))) });
  });
  bot.command('sources', async (ctx) => {
    const st = await store.sourceStates();
    const lines = sources.map((s) => {
      const x = st.get(s.name);
      const mark = !x ? '▫️' : x.lastError ? '⚠️' : '✅';
      return `${mark} <a href="${s.home}">${labelOf(s.name)}</a>${x?.lastOk && !x.lastError ? ` · ${x.found} open` : x?.lastError ? ' · no answer last time' : ''}`;
    });
    await ctx.reply(`<b>Sites I check</b>\n\n${lines.join('\n')}`, html);
  });
  bot.command('help', (ctx) => ctx.reply('/hackathons, /bounties, /closing, /settings, /sources, /stop'));

  const redraw = async (work: () => Promise<unknown>) => {
    try {
      await work();
    } catch (e) {
      if (!(e instanceof GrammyError && e.description.includes('not modified'))) throw e;
    }
  };
  bot.callbackQuery(/^(hackathons|bounties|closing):(\d+)$/, async (ctx) => {
    await ctx.answerCallbackQuery();
    if (!ctx.chat) return;
    const p = await page(String(ctx.chat.id), ctx.match[1] as View, Number(ctx.match[2]));
    await redraw(() => ctx.editMessageText(p.text, { ...html, reply_markup: p.keys }));
  });
  bot.callbackQuery(/^set:(\w+)$/, async (ctx) => {
    const key = SWITCHES.find(([k]) => k === ctx.match[1])?.[0];
    if (!ctx.chat || !key) return void (await ctx.answerCallbackQuery());
    if (!(await mayChange(ctx))) return void (await ctx.answerCallbackQuery({ text: 'Only admins can change this.' }));
    const chat = String(ctx.chat.id);
    const s = await store.settings(chat);
    s[key] = !s[key];
    await store.saveSettings(chat, s);
    await ctx.answerCallbackQuery();
    await redraw(() => ctx.editMessageReplyMarkup({ reply_markup: settingsKeys(s) }));
  });
  bot.catch((e) => console.error('[bot]', e.error));
  return bot;
}

/** Sends what is waiting to everybody who wants it. An item counts as sent once every chat had its turn. */
export async function deliver(bot: Pick<Bot, 'api'>, store: Store, slot: string, tz: string): Promise<number> {
  const items = await store.waiting();
  if (!items.length) return 0;
  let sent = 0;
  let failed = 0;
  for (const chat of await store.chats()) {
    const mine = items.filter((i) => wants(chat.settings, i));
    if (!mine.length) continue;
    try {
      for (const text of digest(mine, slot, tz)) await bot.api.sendMessage(chat.id, text, { parse_mode: 'HTML', link_preview_options: { is_disabled: true } });
      sent++;
    } catch (e) {
      if (e instanceof GrammyError && (e.error_code === 403 || /chat not found|upgraded to a supergroup/.test(e.description))) await store.unsubscribe(chat.id);
      else {
        failed++;
        console.error('[deliver] a chat failed:', e instanceof Error ? e.message : e);
      }
    }
  }
  // Telegram itself is unreachable: keep everything for the next check.
  if (failed && !sent) return 0;
  await store.announced(items.map((i) => i.id));
  return sent;
}
