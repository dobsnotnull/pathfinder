import { expect, test } from 'vitest';
import { parseHours } from '../src/config.js';
import { pick } from '../src/bot.js';
import type { Listed } from '../src/store.js';
import { card, digest, wants } from '../src/messages.js';
import { findAll, nextRows } from '../src/payload.js';
import { currentSlot, partOfDay } from '../src/slots.js';
import { parseDoraHacks, parseMlh } from '../src/sources/hackathons.js';
import { sources } from '../src/sources/index.js';
import { DEFAULT_SETTINGS, type Item } from '../src/types.js';
import { isSecurity, money, rangeEnd, topicsOf } from '../src/util.js';

const base: Item = { id: 'devpost:1', source: 'devpost', kind: 'hackathon', title: 'T', url: 'https://x.test/a', topics: ['ai'] };

test('three checks a day, each claimed by its own slot', () => {
  const at = (iso: string) => currentSlot([9, 15, 21], 'Africa/Lagos', new Date(iso));
  expect(at('2026-12-26T08:10:00Z')).toBe('2026-12-26 09');
  expect(at('2026-12-26T13:59:00Z')).toBe('2026-12-26 09');
  expect(at('2026-12-26T14:10:00Z')).toBe('2026-12-26 15');
  expect(at('2026-12-26T20:10:00Z')).toBe('2026-12-26 21');
  expect(at('2026-12-26T23:30:00Z')).toBe('2026-12-26 21'); // 00:30 in Lagos
  expect(at('2027-01-01T05:00:00Z')).toBe('2026-12-31 21');
  expect(['2026-12-26 09', '2026-12-26 15', '2026-12-26 21'].map(partOfDay)).toEqual(['Morning', 'Afternoon', 'Evening']);
  expect(parseHours('21, 9,15,9')).toEqual([9, 15, 21]);
  expect(() => parseHours('25')).toThrow();
});

test('last day of a date range', () => {
  const d = (s: string) => rangeEnd(s)?.slice(0, 10);
  expect(d('Dec 22 - 26, 2026')).toBe('2026-12-26');
  expect(d('Nov 30, 2026 – Jan 31, 2027')).toBe('2027-01-31');
  expect(d('Dec 3rd – Dec 10th, 2026')).toBe('2026-12-10');
  expect(d('soon')).toBeUndefined();
});

test('topics need whole words', () => {
  expect(topicsOf('Dubai Email Fair')).toEqual(['other']);
  expect(topicsOf('Solana AI Agents')).toEqual(['ai', 'web3']);
  expect(topicsOf('ETHGlobal Tokyo')).toEqual(['web3']);
  expect(topicsOf('Ethics in Games')).toEqual(['other']);
});

test('money', () => {
  expect(money('250000')).toBe('$250,000');
  expect(money('100.000', 'EUR')).toBe('€100');
  expect(money(0)).toBeUndefined();
});

test('security contests are told apart from the rest', () => {
  for (const t of ['CyberSecurity Innovation Challenge 2.0', 'QuillCTF January 2027', 'Doomsday Protocol CTF', 'Bug Hunt & Code Auditor', 'Frontier Security Hackathon']) expect(isSecurity(t), t).toBe(true);
  for (const t of ['Testnet Builder Bounty', 'Physical AI Behavioral Safety Challenge', 'BNB Privacy Hackathon', 'AI Agents']) expect(isSecurity(t), t).toBe(false);
});

test('DoraHacks feed', () => {
  const [i] = parseDoraHacks(`<rss xmlns:dh="x"><channel><link>https://dorahacks.io</link><item><title><![CDATA[See & Do]]></title><link>https://dorahacks.io/hackathon/9</link>
    <dh:prize amount="2750" token="USD"/><dh:timeline start="1797587580" end="1800201600"/><dh:location form="Virtual"/><dh:tag>AI</dh:tag></item></channel></rss>`);
  expect(i).toMatchObject({ id: 'dorahacks:9', title: 'See & Do', prize: '$2,750', topics: ['ai'], online: true, deadline: '2027-01-17T16:00:00.000Z' });
});

test('MLH list stops at past events', () => {
  const list = parseMlh('## Upcoming Events\n| Event | Dates | Location | Format |\n| --- | --- | --- | --- |\n| [AI Jam](https://www.mlh.com/events/ai-jam.md) | Jan 8 – 9, 2027 | Everywhere | Digital |\n## Past Events\n| [Old](https://www.mlh.com/events/old.md) | Jan 8 – 9, 2026 | X | In Person |');
  expect(list).toHaveLength(1);
  expect(list[0]).toMatchObject({ id: 'mlh:ai-jam', url: 'https://www.mlh.com/events/ai-jam', online: true });
});

test('objects in a Next.js page, split across pushes', () => {
  const row = `1a:${JSON.stringify(['$', 'x', { h: { slug: 'a', name: 'A "quoted" }' } }])}\n`;
  const html = [row.slice(0, 20), row.slice(20)].map((s) => `<script>self.__next_f.push([1,${JSON.stringify(s)}])</script>`).join('');
  expect(findAll(nextRows(html), (o) => o.slug === 'a')).toEqual([{ slug: 'a', name: 'A "quoted" }' }]);
});

test('settings decide what a chat gets', () => {
  expect(wants(DEFAULT_SETTINGS, { ...base, topics: ['other'] })).toBe(false);
  expect(wants({ ...DEFAULT_SETTINGS, irl: false }, { ...base, online: false })).toBe(false);
});

test('site text is escaped and long digests are split', () => {
  expect(card({ ...base, title: '<b>&' }, 'UTC')).toContain('&lt;b&gt;&amp;');
  const many = Array.from({ length: 80 }, (_, n) => ({ ...base, id: `devpost:${n}`, title: `Event number ${n} with a fairly long name` }));
  const parts = digest(many, '2026-12-26 15', 'UTC');
  expect(parts.length).toBeGreaterThan(1);
  expect(parts.every((p) => p.length <= 4096)).toBe(true);
  expect(parts[0]).toContain('Afternoon check: 80 new');
  expect(parts.join('').match(/Event number/g)).toHaveLength(80);
});

test('source names are unique', () => expect(new Set(sources.map((s) => s.name)).size).toBe(sources.length));

test('lists: no repeats, closest deadline first, no deadline last', () => {
  const h = (id: string, more: Partial<Listed>): Listed => ({ ...base, id, source: id.split(':')[0]!, url: `https://x.test/${id}`, title: id, ...more });
  const all = [h('devpost:open', {}), h('devpost:late', { deadline: '2099-02-01T00:00:00Z' }), h('devpost:soon', { deadline: '2099-01-01T00:00:00Z' })];
  expect(pick(all, 'hackathons', DEFAULT_SETTINGS).map((i) => i.id)).toEqual(['devpost:soon', 'devpost:late', 'devpost:open']);
  const same = [h('hacklist:1', { title: 'Neuro AI!' }), h('devpost:1', { title: 'NeuroAI' })];
  expect(pick(same, 'hackathons', DEFAULT_SETTINGS).map((i) => i.id)).toEqual(['devpost:1']);
});

test('a price that React escaped reads normally', () => {
  const html = `<script>self.__next_f.push([1,${JSON.stringify('1:{"amount":"$$50"}\n')}])</script>`;
  expect(nextRows(html)).toEqual([{ amount: '$50' }]);
});
