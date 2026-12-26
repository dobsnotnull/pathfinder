import type { Item, Source } from '../types.js';
import { isHttp } from '../util.js';
import { bountySources } from './bounties.js';
import { hackathonSources } from './hackathons.js';

export const sources: Source[] = [...hackathonSources, ...bountySources];
export const labelOf = (name: string) => sources.find((s) => s.name === name)?.label ?? name;

/** What a source has open now: one entry per id, usable, not over. */
export async function readSource(s: Source, now = Date.now()): Promise<Item[]> {
  const raw = await s.fetch();
  const good = raw.filter((i) => i.title && isHttp(i.url));
  if (!good.length && !s.mayBeEmpty) throw new Error('found nothing, the page may have changed');
  const open = good.filter((i) => !i.deadline || Date.parse(i.deadline) > now);
  return [...new Map(open.map((i) => [i.id, i])).values()];
}
