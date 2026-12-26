import type { Chat, Known, Listed, SourceState, Store } from '../src/store.js';
import { DEFAULT_SETTINGS, type Item, type Settings } from '../src/types.js';

export class MemStore implements Store {
  items = new Map<string, { item: Item; announce: boolean; done: boolean }>();
  states = new Map<string, SourceState>();
  subs = new Map<string, Settings>();
  slot = '';
  async init() {}
  async close() {}
  async claimSlot(s: string) { if (s <= this.slot) return false; this.slot = s; return true; }
  async sourceStates() { return new Map(this.states); }
  async sourceOk(name: string, found: number) { this.states.set(name, { name, seeded: true, found }); }
  async sourceFailed(name: string, lastError: string) { this.states.set(name, { found: 0, seeded: false, ...this.states.get(name), name, lastError }); }
  async known(): Promise<Known[]> { return [...this.items.values()].map((x) => x.item); }
  async save(rows: { item: Item; announce: boolean }[]) {
    for (const r of rows) this.items.set(r.item.id, { done: false, ...(this.items.get(r.item.id) ?? { announce: r.announce }), item: r.item } as never);
  }
  async waiting() { return [...this.items.values()].filter((x) => x.announce && !x.done).map((x) => x.item); }
  async announced(ids: string[]) { for (const i of ids) this.items.get(i)!.done = true; }
  async open(): Promise<Listed[]> { return [...this.items.values()].map((x) => ({ ...x.item, foundAt: x.announce ? new Date().toISOString() : undefined })); }
  async subscribe(c: string) { const isNew = !this.subs.has(c); if (isNew) this.subs.set(c, { ...DEFAULT_SETTINGS }); return { settings: this.subs.get(c)!, isNew }; }
  async unsubscribe(c: string) { this.subs.delete(c); }
  async settings(c: string) { return this.subs.get(c) ?? { ...DEFAULT_SETTINGS }; }
  async saveSettings(c: string, s: Settings) { this.subs.set(c, s); }
  async chats(): Promise<Chat[]> { return [...this.subs].map(([id, settings]) => ({ id, settings })); }
}
