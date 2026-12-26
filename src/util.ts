import type { Topic } from './types.js';

// Case matters for the short ones only through \b; "AI" inside "Dubai" must not count.
const AI = /\b(ai|a\.i\.|agi|gen-?ai|llms?|gpt|genie|agents?|agentic|machine[ -]learning|deep[ -]learning|ml|mlops|nlp|neural|computer vision|robotics|physical ai|rag|gemini|claude|openai|hugging ?face|data science|artificial intelligence)\b/i;
const WEB3 = /\b(web ?3|crypto\w*|blockchain|block ?chain|defi|nfts?|dao|daos|dapps?|ethereum|eth\w*global|evm|solana|bitcoin|btc|on-?chain|smart[ -]contracts?|stablecoins?|tokeni[sz]ation|zk|zero[ -]knowledge|layer ?2|l2|polygon|arbitrum|optimism|avalanche|starknet|stellar|celo|bnb|sui|aptos|near protocol|ton|polkadot|cosmos|cardano|hedera|xrpl?|chainlink|usdc|bittensor|depin|rwa)\b/i;

export function topicsOf(...text: (string | undefined | null)[]): Topic[] {
  const s = text.filter(Boolean).join(' · ');
  const t: Topic[] = [];
  if (AI.test(s)) t.push('ai');
  if (WEB3.test(s)) t.push('web3');
  return t.length ? t : ['other'];
}

/** Topics for a site that is all about one of them. */
export const withTopic = (base: Topic, ...text: (string | undefined | null)[]): Topic[] =>
  [...new Set<Topic>([base, ...topicsOf(...text).filter((t) => t !== 'other')])];

export const clean = (s: unknown) => String(s ?? '').replace(/\s+/g, ' ').trim();

export function iso(v: unknown): string | undefined {
  if (v === null || v === undefined || v === '') return undefined;
  const n = typeof v === 'number' || /^\d{9,13}$/.test(String(v)) ? Number(v) : NaN;
  const d = new Date(Number.isNaN(n) ? String(v) : n < 1e11 ? n * 1000 : n);
  return Number.isNaN(d.getTime()) ? undefined : d.toISOString();
}

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];

/** The end of the last day (22:59 UTC, so that it is still that day in Lagos and Europe) in texts such as "Dec 22 - 26, 2026", "Nov 30, 2026 – Jan 31, 2027" or "Dec 3rd – Dec 10th, 2026". */
export function rangeEnd(text: string): string | undefined {
  const year = text.match(/\b20\d\d\b/g)?.at(-1);
  const month = text.toLowerCase().match(/\b(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*/g)?.at(-1);
  const day = text.replace(/\b20\d\d\b/g, '').match(/\b\d{1,2}(?=(?:st|nd|rd|th)?\b)/g)?.at(-1);
  if (!year || !month || !day) return undefined;
  return new Date(Date.UTC(Number(year), MONTHS.indexOf(month.slice(0, 3)), Number(day), 22, 59)).toISOString();
}

const SIGNS: Record<string, string> = { USD: '$', USDC: '$', USDT: '$', USDG: '$', EUR: '€', GBP: '£', INR: '₹' };

export function money(amount: unknown, currency = 'USD'): string | undefined {
  const n = Number(String(amount ?? '').replace(/[,\s$]/g, ''));
  if (!Number.isFinite(n) || n <= 0) return undefined;
  const s = Math.round(n).toLocaleString('en-US');
  const sign = SIGNS[currency.toUpperCase()];
  return sign ? `${sign}${s}` : `${s} ${currency}`;
}

const upTo = (s: string | undefined) => (s ? `up to ${s}` : undefined);
export const maxReward = (amount: unknown, currency?: string) => upTo(money(amount, currency));

/** For spotting the same event on two sites. */
export const normTitle = (s: string) => s.toLowerCase().normalize('NFKD').replace(/[^\p{L}\p{N}]+/gu, '');

/** A program's company name, without the words every platform adds to it. */
export const normProgram = (s: string) =>
  normTitle(s.replace(/\b(managed|marketplace|public|private|official|bug|bounty|bbp|vdp|program(me)?|engagement|vulnerability|disclosure|inc|ltd|llc)\b/gi, ' ')) || normTitle(s);

export function normUrl(u: string): string {
  try {
    const x = new URL(u);
    return (x.host.replace(/^www\./, '') + x.pathname.replace(/\/+$/, '')).toLowerCase();
  } catch {
    return u;
  }
}

export const isHttp = (u: string) => /^https?:\/\/[^\s]+$/i.test(u);
