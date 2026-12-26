const UA = 'Mozilla/5.0 (compatible; HackathonAlerts/1.0)';
const MAX_BYTES = 20_000_000;

async function once(url: string, init: RequestInit): Promise<string> {
  const r = await fetch(url, {
    ...init,
    headers: { 'user-agent': UA, accept: '*/*', ...(init.headers as Record<string, string>) },
    signal: AbortSignal.timeout(40_000),
  });
  if (!r.ok) {
    await r.body?.cancel();
    throw new Error(`HTTP ${r.status}`);
  }
  const parts: Uint8Array[] = [];
  let size = 0;
  for await (const chunk of r.body as unknown as AsyncIterable<Uint8Array>) {
    size += chunk.length;
    if (size > MAX_BYTES) throw new Error('page is too big');
    parts.push(chunk);
  }
  return Buffer.concat(parts).toString('utf8');
}

export async function getText(url: string, init: RequestInit = {}): Promise<string> {
  try {
    return await once(url, init);
  } catch (e) {
    // A 4xx is the site's answer; asking again won't change it.
    if (/HTTP 4\d\d/.test(String(e))) throw e;
    await new Promise((ok) => setTimeout(ok, 1500));
    return once(url, init);
  }
}

// The sites' JSON is untyped, and every field is read defensively.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type Json = any;
export const getJson = async (url: string, init?: RequestInit): Promise<Json> => JSON.parse(await getText(url, init));
