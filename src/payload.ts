import type { Json } from './http.js';

/** Where the JSON value that opens at `start` ends, or -1. */
function jsonEnd(s: string, start: number): number {
  let depth = 0;
  let inString = false;
  for (let i = start; i < s.length; i++) {
    const c = s[i];
    if (inString) {
      if (c === '\\') i++;
      else if (c === '"') inString = false;
    } else if (c === '"') inString = true;
    else if (c === '{' || c === '[') depth++;
    else if ((c === '}' || c === ']') && --depth === 0) return i + 1;
  }
  return -1;
}

/** Every value a Next.js (app router) page streams to the browser. */
export function nextRows(html: string): Json[] {
  let s = '';
  for (const m of html.matchAll(/self\.__next_f\.push\(\[1,("(?:[^"\\]|\\.)*")\]\)/g)) s += JSON.parse(m[1]!) as string;
  const rows: Json[] = [];
  const open = /[0-9a-f]+:(?=[[{])/g;
  for (let m = open.exec(s); m; m = open.exec(s)) {
    const at = m.index + m[0].length;
    const end = jsonEnd(s, at);
    if (end < 0) continue;
    try {
      // React writes a text that starts with "$" as "$$".
      rows.push(JSON.parse(s.slice(at, end), (_k, v: Json) => (typeof v === 'string' && v.startsWith('$$') ? v.slice(1) : v)));
      open.lastIndex = end;
    } catch {
      // Part of a longer text, not a row.
    }
  }
  return rows;
}

/** All objects inside `root` that pass the test. */
export function findAll(root: Json, test: (o: Json) => boolean): Json[] {
  const out: Json[] = [];
  const stack: Json[] = [root];
  while (stack.length) {
    const v = stack.pop();
    if (!v || typeof v !== 'object') continue;
    if (!Array.isArray(v) && test(v)) out.push(v);
    stack.push(...Object.values(v).reverse());
  }
  return out;
}
