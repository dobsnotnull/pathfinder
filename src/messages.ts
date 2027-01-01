import { labelOf } from './sources/index.js';
import type { Item, Settings } from './types.js';
import { partOfDay } from './slots.js';
import { isSecurity } from './util.js';

const LIMIT = 4000;
export const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const cut = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1).trimEnd()}…` : s);

export function wants(s: Settings, i: Item): boolean {
  if (isSecurity(i.title)) return false; // stored before these were left out
  if (i.online === false && !s.irl) return false;
  return i.topics.some((t) => s[t]);
}

export function timeLeft(deadline: string, now = Date.now()): string {
  const h = (Date.parse(deadline) - now) / 3_600_000;
  if (h < 1) return 'less than an hour left';
  if (h < 48) return `${Math.floor(h)}h left`;
  return `${Math.floor(h / 24)} days left`;
}

const day = (iso: string, tz: string) =>
  new Intl.DateTimeFormat('en-GB', { timeZone: tz, day: 'numeric', month: 'short', ...(new Date(iso).getUTCFullYear() !== new Date().getUTCFullYear() ? { year: 'numeric' as const } : {}) }).format(new Date(iso));

const TAG = { ai: '🤖 AI', web3: '⛓ Web3', other: '' };

export function card(i: Item, tz: string, now = Date.now()): string {
  const title = `<b><a href="${esc(i.url)}">${esc(cut(i.title, 120))}</a></b>`;
  const facts = [
    i.prize && `💰 ${esc(cut(i.prize, 60))}`,
    i.deadline && `⏳ ${day(i.deadline, tz)} (${timeLeft(i.deadline, now)})`,
    i.place && `${i.online === false ? '📍' : '🌍'} ${esc(cut(i.place, 40))}`,
  ].filter(Boolean).join(' · ');
  const from = [i.topics.map((t) => TAG[t]).filter(Boolean).join(' '), esc(labelOf(i.source))].filter(Boolean).join(' · ');
  return [title, facts, `<i>${from}</i>`].filter(Boolean).join('\n');
}

/** One check's finds, split where Telegram's message limit needs it. */
export function digest(items: Item[], slot: string, tz: string, now = Date.now()): string[] {
  const blocks: string[] = [`🧭 <b>${partOfDay(slot)} check: ${items.length} new</b>`];
  items.forEach((i, n) => blocks.push((n === 0 ? '<b>🏆 Hackathons</b>\n\n' : '') + card(i, tz, now)));
  const out: string[] = [];
  for (const b of blocks) {
    const last = out.at(-1);
    if (last !== undefined && last.length + b.length + 2 <= LIMIT) out[out.length - 1] = `${last}\n\n${b}`;
    else out.push(b);
  }
  return out;
}
