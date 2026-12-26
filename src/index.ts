import { createBot, deliver } from './bot.js';
import { loadConfig } from './config.js';
import { forgiveOldTaps, hostedUrl, startHosted } from './hosted.js';
import { scan } from './scan.js';
import { currentSlot } from './slots.js';
import { sources } from './sources/index.js';
import { PgStore } from './store.js';

const config = loadConfig();
const store = new PgStore(config.databaseUrl);
await store.init();
const bot = createBot(config.token, store, config);

let running = false;
/** The host asks for /health every few seconds; the database only needs to hear about a slot once. */
let done = '';
/** Runs the check for the current part of the day, once. Safe to call at any time. */
async function checkIfDue() {
  if (running) return;
  running = true;
  try {
    const slot = currentSlot(config.hours, config.timezone);
    if (slot === done) return;
    const mine = await store.claimSlot(slot);
    done = slot;
    if (!mine) return;
    const t = Date.now();
    const r = await scan(store, sources);
    const chats = await deliver(bot, store, slot, config.timezone);
    console.log(`[check] ${slot}h: ${r.fresh} new, told ${chats} chats, ${r.failed.length} sites failed, ${Math.round((Date.now() - t) / 1000)}s`);
  } catch (e) {
    console.error('[check] failed:', e);
  } finally {
    running = false;
  }
}

await bot.api.setMyCommands([
  { command: 'hackathons', description: 'Open hackathons' },
  { command: 'bounties', description: 'Newest bug bounties and audits' },
  { command: 'closing', description: 'Ending in the next 7 days' },
  { command: 'settings', description: 'Choose what you get' },
  { command: 'sources', description: 'The sites I check' },
  { command: 'stop', description: 'Turn alerts off' },
]).catch((e: unknown) => console.error('[bot] could not set the command list:', e));

let stop: () => Promise<void> | void;
if (hostedUrl()) {
  forgiveOldTaps(bot);
  const h = await startHosted(bot, { token: config.token, notice: {}, onWake: () => void checkIfDue() });
  stop = h.stop;
} else {
  await bot.api.deleteWebhook();
  void bot.start({ onStart: (me) => console.log(`@${me.username} is running`) });
  const timer = setInterval(() => void checkIfDue(), 60_000);
  stop = () => { clearInterval(timer); return bot.stop(); };
}
void checkIfDue();

for (const sig of ['SIGINT', 'SIGTERM'] as const) {
  process.once(sig, async () => {
    await stop();
    await store.close();
    process.exit(0);
  });
}
