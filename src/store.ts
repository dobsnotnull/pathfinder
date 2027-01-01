import pg from 'pg';
import { DEFAULT_SETTINGS, type Item, type Settings } from './types.js';

export interface Known { id: string; source: string; kind: string; title: string; url: string }
/** foundAt: when it appeared, unless it was already there on our first read of the site. */
export interface Listed extends Item { foundAt?: string }
export interface SourceState { name: string; seeded: boolean; lastOk?: string; lastError?: string; found: number }
export interface Chat { id: string; settings: Settings }

export interface Store {
  init(): Promise<void>;
  /** True for the first caller of a slot only. */
  claimSlot(slot: string): Promise<boolean>;
  sourceStates(): Promise<Map<string, SourceState>>;
  sourceOk(name: string, found: number): Promise<void>;
  sourceFailed(name: string, error: string): Promise<void>;
  known(): Promise<Known[]>;
  save(items: { item: Item; announce: boolean }[]): Promise<void>;
  /** Found but not sent yet. */
  waiting(): Promise<Item[]>;
  announced(ids: string[]): Promise<void>;
  /** Still listed by their site and not over. */
  open(): Promise<Listed[]>;
  subscribe(chat: string): Promise<{ settings: Settings; isNew: boolean }>;
  unsubscribe(chat: string): Promise<void>;
  settings(chat: string): Promise<Settings>;
  saveSettings(chat: string, s: Settings): Promise<void>;
  chats(): Promise<Chat[]>;
  close(): Promise<void>;
}

const SCHEMA = `
  create table if not exists items (
    id text primary key, source text not null, kind text not null, data jsonb not null,
    announce boolean not null, announced_at timestamptz,
    first_seen timestamptz not null default now(), last_seen timestamptz not null default now());
  create index if not exists items_waiting on items (first_seen) where announce and announced_at is null;
  create table if not exists sources (
    name text primary key, seeded boolean not null default false, last_ok timestamptz, last_error text, found int not null default 0);
  create table if not exists chats (
    id text primary key, settings jsonb not null default '{}', active boolean not null default true, created_at timestamptz not null default now());
  create table if not exists meta (key text primary key, value text not null);`;

export class PgStore implements Store {
  private pool: pg.Pool;
  constructor(url: string) {
    this.pool = new pg.Pool({ connectionString: url, max: 4, idleTimeoutMillis: 20_000 });
    // Neon drops idle connections when it goes to sleep; the pool opens a new one next time.
    this.pool.on('error', (e) => console.error('[db]', e.message));
  }
  private async q<T extends pg.QueryResultRow>(sql: string, args: unknown[] = []) {
    return (await this.pool.query<T>(sql, args)).rows;
  }
  async init() { await this.pool.query(SCHEMA); }

  async claimSlot(slot: string) {
    const r = await this.q(`insert into meta values ('slot', $1) on conflict (key) do update set value = excluded.value where meta.value < excluded.value returning 1`, [slot]);
    return r.length > 0;
  }
  async sourceStates() {
    const r = await this.q<{ name: string; seeded: boolean; last_ok: Date | null; last_error: string | null; found: number }>('select * from sources');
    return new Map(r.map((s) => [s.name, { name: s.name, seeded: s.seeded, lastOk: s.last_ok?.toISOString(), lastError: s.last_error ?? undefined, found: s.found }]));
  }
  async sourceOk(name: string, found: number) {
    await this.q(`insert into sources (name, seeded, last_ok, found) values ($1, true, now(), $2)
      on conflict (name) do update set seeded = true, last_ok = now(), last_error = null, found = excluded.found`, [name, found]);
  }
  async sourceFailed(name: string, error: string) {
    await this.q('insert into sources (name, last_error) values ($1, $2) on conflict (name) do update set last_error = excluded.last_error', [name, error.slice(0, 200)]);
  }
  known() { return this.q<Known>(`select id, source, kind, data->>'title' as title, data->>'url' as url from items where kind = 'hackathon'`); }
  async save(items: { item: Item; announce: boolean }[]) {
    if (!items.length) return;
    await this.q(`insert into items (id, source, kind, data, announce)
      select x->'item'->>'id', x->'item'->>'source', x->'item'->>'kind', x->'item', (x->>'announce')::boolean from jsonb_array_elements($1::jsonb) x
      on conflict (id) do update set data = excluded.data, last_seen = now()`, [JSON.stringify(items)]);
  }
  async waiting() {
    return (await this.q<{ data: Item }>(`select data from items where kind = 'hackathon' and announce and announced_at is null order by first_seen, id`)).map((r) => r.data);
  }
  async announced(ids: string[]) { await this.q('update items set announced_at = now() where id = any($1)', [ids]); }
  async open() {
    const r = await this.q<{ data: Item; first_seen: Date; announce: boolean }>(`select i.data, i.first_seen, i.announce from items i join sources s on s.name = i.source
      where i.kind = 'hackathon' and i.last_seen >= s.last_ok - interval '5 minutes'
        and (i.data->>'deadline' is null or (i.data->>'deadline')::timestamptz > now())`);
    return r.map((x) => ({ ...x.data, foundAt: x.announce ? x.first_seen.toISOString() : undefined }));
  }
  async subscribe(chat: string) {
    const [old] = await this.q<{ settings: Partial<Settings>; active: boolean }>('select settings, active from chats where id = $1', [chat]);
    await this.q('insert into chats (id) values ($1) on conflict (id) do update set active = true', [chat]);
    return { settings: { ...DEFAULT_SETTINGS, ...old?.settings }, isNew: !old?.active };
  }
  async unsubscribe(chat: string) { await this.q('update chats set active = false where id = $1', [chat]); }
  async settings(chat: string) {
    const [r] = await this.q<{ settings: Partial<Settings> }>('select settings from chats where id = $1', [chat]);
    return { ...DEFAULT_SETTINGS, ...r?.settings };
  }
  async saveSettings(chat: string, s: Settings) {
    await this.q('insert into chats (id, settings, active) values ($1, $2, false) on conflict (id) do update set settings = excluded.settings', [chat, JSON.stringify(s)]);
  }
  async chats() {
    const r = await this.q<{ id: string; settings: Partial<Settings> }>('select id, settings from chats where active');
    return r.map((c) => ({ id: c.id, settings: { ...DEFAULT_SETTINGS, ...c.settings } }));
  }
  async close() { await this.pool.end(); }
}
