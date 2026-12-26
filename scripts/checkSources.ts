// npm run sources [name…] — reads every site once and shows what came back. Touches no database and sends nothing.
import { readSource, sources } from '../src/sources/index.js';

const only = process.argv.slice(2);
let failed = 0;
const lines = await Promise.all(
  sources.filter((s) => !only.length || only.includes(s.name)).map(async (s) => {
    const t = Date.now();
    try {
      const items = await readSource(s);
      const show = (only.length ? items : items.slice(0, 2)).map((i) => `     ${i.kind} [${i.topics}] ${i.title} · ${i.prize ?? '-'} · ends ${i.deadline?.slice(0, 10) ?? '-'} · from ${(i.launchedAt ?? i.startsAt)?.slice(0, 10) ?? '-'} · ${i.place ?? '-'}\n       ${i.url}`);
      return [`✅ ${s.label}: ${items.length} (${Date.now() - t} ms)`, ...show].join('\n');
    } catch (e) {
      failed++;
      return `❌ ${s.label}: ${String(e)}`;
    }
  }),
);
console.log(lines.join('\n'));
process.exitCode = failed ? 1 : 0;
