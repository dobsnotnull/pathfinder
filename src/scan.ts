import { readSource } from './sources/index.js';
import type { Known, Store } from './store.js';
import type { Item, Source } from './types.js';
import { normProgram, normTitle, normUrl } from './util.js';

const DAY = 86_400_000;
/** A program launched longer ago than this is only new to us, not new. */
const STALE_DAYS = 45;
const AT_ONCE = 5;

/** The same thing seen on another site, or listed twice on one. */
export class Seen {
  private ids = new Set<string>();
  private urls = new Set<string>();
  private names = new Set<string>();
  constructor(known: Known[]) { for (const k of known) this.add(k); }
  add(k: Known) {
    this.ids.add(k.id);
    this.urls.add(normUrl(k.url));
    if (k.kind === 'hackathon') this.names.add(`h:${normTitle(k.title)}`);
    if (k.kind === 'bounty') this.names.add(`b:${normProgram(k.title)}`);
  }
  has(i: Item) { return this.ids.has(i.id); }
  duplicate(i: Item) {
    // Hackathon sites sometimes link to their front page, which says nothing about which event it is.
    if (new URL(i.url).pathname.length > 1 && this.urls.has(normUrl(i.url))) return true;
    if (i.kind === 'hackathon') return this.names.has(`h:${normTitle(i.title)}`);
    // A company opening on a second platform is news. A company on a hand-kept list that a platform already has is not.
    return i.source === 'self-hosted' && this.names.has(`b:${normProgram(i.title)}`);
  }
}

export const isStale = (i: Item, now: number) => !!i.launchedAt && now - Date.parse(i.launchedAt) > STALE_DAYS * DAY;

export interface ScanResult { fresh: number; failed: string[] }

/** Reads every site and stores what's there. New finds are marked for sending; what a site had on its first ever read is not. */
export async function scan(store: Store, sources: Source[], now = Date.now()): Promise<ScanResult> {
  const states = await store.sourceStates();
  const seen = new Seen(await store.known());
  const failed: string[] = [];
  let fresh = 0;

  const read = new Map<string, Item[]>();
  const queue = [...sources];
  await Promise.all(Array.from({ length: AT_ONCE }, async () => {
    for (let s = queue.shift(); s; s = queue.shift()) {
      try {
        read.set(s.name, await readSource(s, now));
      } catch (e) {
        failed.push(s.name);
        const why = e instanceof Error ? e.message : String(e);
        console.error(`[scan] ${s.name}: ${why}`);
        await store.sourceFailed(s.name, why);
      }
    }
  }));

  // In the listed order, so that the organiser's own page wins over an aggregator's copy.
  for (const s of sources) {
    const items = read.get(s.name);
    if (!items) continue;
    const seeded = states.get(s.name)?.seeded ?? false;
    const rows = items.map((item) => {
      if (seen.has(item)) return { item, announce: false };
      const announce = seeded && !isStale(item, now) && !seen.duplicate(item);
      seen.add(item);
      if (announce) fresh++;
      return { item, announce };
    });
    await store.save(rows);
    await store.sourceOk(s.name, items.length);
  }
  return { fresh, failed };
}
