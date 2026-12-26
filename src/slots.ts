/** The latest check time that has passed, as "2026-12-26 15" in the time zone. Slots sort as text. */
export function currentSlot(hours: number[], timezone: string, now = new Date()): string {
  const local = (d: Date) => {
    const p = Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone: timezone, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', hourCycle: 'h23' }).formatToParts(d).map((x) => [x.type, x.value]));
    return { day: `${p.year}-${p.month}-${p.day}`, hour: Number(p.hour) };
  };
  const { day, hour } = local(now);
  const passed = hours.filter((h) => h <= hour).at(-1);
  if (passed !== undefined) return `${day} ${String(passed).padStart(2, '0')}`;
  // Before the first check of the day: still in yesterday's last one.
  return `${local(new Date(now.getTime() - (hour + 1) * 3_600_000)).day} ${String(hours.at(-1)).padStart(2, '0')}`;
}

export const partOfDay = (slot: string) => {
  const h = Number(slot.slice(-2));
  return h < 12 ? 'Morning' : h < 17 ? 'Afternoon' : 'Evening';
};
