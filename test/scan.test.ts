import { GrammyError } from 'grammy';
import { beforeEach, expect, test, vi } from 'vitest';
import { deliver } from '../src/bot.js';
import { scan } from '../src/scan.js';
import { DEFAULT_SETTINGS, type Item, type Source } from '../src/types.js';
import { MemStore } from './memstore.js';

const item = (id: string, more: Partial<Item> = {}): Item => ({ id, source: id.split(':')[0]!, kind: 'hackathon', title: `Event ${id}`, url: `https://x.test/${id}`, topics: ['ai'], ...more });
let lists: Record<string, Item[] | Error>;
const src = (name: string): Source => ({
  name, label: name, home: 'https://x.test', mayBeEmpty: false,
  fetch: async () => { const l = lists[name]!; if (l instanceof Error) throw l; return l; },
});
const both = [src('a'), src('b')];
let store: MemStore;
const waiting = async () => (await store.waiting()).map((i) => i.id);
beforeEach(() => { store = new MemStore(); lists = { a: [item('a:1')], b: [item('b:1')] }; vi.spyOn(console, 'error').mockImplementation(() => {}); });

test('the first read of a site is silent, later finds are announced once', async () => {
  await scan(store, both);
  expect(await waiting()).toEqual([]);
  lists.a = [item('a:2'), item('a:1')];
  expect((await scan(store, both)).fresh).toBe(1);
  expect(await waiting()).toEqual(['a:2']);
  await store.announced(['a:2']);
  await scan(store, both);
  expect(await waiting()).toEqual([]);
});

test('a site that was down on the first check does not flood when it comes back', async () => {
  lists.b = new Error('down');
  expect((await scan(store, both)).failed).toEqual(['b']);
  lists.b = [item('b:1'), item('b:2')];
  await scan(store, both);
  expect(await waiting()).toEqual([]);
});

test('a failing site keeps its place and an empty page counts as failing', async () => {
  await scan(store, both);
  lists.a = [];
  expect((await scan(store, both)).failed).toEqual(['a']);
  lists.a = [item('a:1'), item('a:9')];
  await scan(store, both);
  expect(await waiting()).toEqual(['a:9']);
});

test('the same hackathon on two sites is announced once', async () => {
  await scan(store, both);
  lists.a = [item('a:3', { title: 'Big AI Hack 2027!' })];
  lists.b = [item('b:3', { title: 'Big AI Hack 2027' }), item('b:4', { url: 'https://www.x.test/a:3/?ref=b', title: 'Other words' })];
  await scan(store, both);
  expect(await waiting()).toEqual(['a:3']);
});

test('a company on a second bounty platform is news, on the self-hosted list it is not', async () => {
  const s = [src('a'), src('b'), src('self-hosted')];
  lists['self-hosted'] = [item('self-hosted:z', { kind: 'bounty', title: 'Zed' })];
  lists.a = [item('a:acme', { kind: 'bounty', title: 'Acme Bug Bounty Program' })];
  await scan(store, s);
  lists.b = [item('b:acme', { kind: 'bounty', title: 'Acme' })];
  lists['self-hosted'] = [item('self-hosted:acme', { kind: 'bounty', title: 'Acme' })];
  await scan(store, s);
  expect(await waiting()).toEqual(['b:acme']);
});

test('old programs and finished events are not announced', async () => {
  await scan(store, both);
  lists.a = [item('a:old', { launchedAt: '2020-01-01T00:00:00Z' }), item('a:over', { deadline: '2021-01-01T00:00:00Z' }), item('a:new', { launchedAt: new Date().toISOString() })];
  await scan(store, both);
  expect(await waiting()).toEqual(['a:new']);
});

const fakeBot = (send: (chat: string, text: string) => void) => ({ api: { sendMessage: async (c: string, t: string) => send(c, t) } }) as never;

test('each chat gets what it asked for, nothing is sent twice', async () => {
  store.subs.set('1', { ...DEFAULT_SETTINGS });
  store.subs.set('2', { ...DEFAULT_SETTINGS, ai: false });
  await store.save([{ item: item('a:1'), announce: true }]);
  const got: string[] = [];
  const bot = fakeBot((c) => got.push(c));
  await deliver(bot, store, '2026-12-26 09', 'Africa/Lagos');
  await deliver(bot, store, '2026-12-26 15', 'Africa/Lagos');
  expect(got).toEqual(['1']);
});

test('finds are kept when Telegram is down, and a chat that blocked the bot is dropped', async () => {
  store.subs.set('1', { ...DEFAULT_SETTINGS });
  await store.save([{ item: item('a:1'), announce: true }]);
  await deliver(fakeBot(() => { throw new Error('network'); }), store, '2026-12-26 09', 'Africa/Lagos');
  expect(await waiting()).toEqual(['a:1']);
  await deliver(fakeBot(() => { throw new GrammyError('x', { ok: false, error_code: 403, description: 'Forbidden: bot was blocked by the user' }, 'sendMessage', {}); }), store, '2026-12-26 15', 'Africa/Lagos');
  expect(store.subs.size).toBe(0);
});
