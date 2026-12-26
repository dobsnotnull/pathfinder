import 'dotenv/config';

function need(name: string): string {
  const v = process.env[name]?.trim();
  if (!v) {
    console.error(`${name} is not set. See .env.example.`);
    process.exit(1);
  }
  return v;
}

export function parseHours(s: string): number[] {
  const h = s.split(',').map((x) => Number(x.trim()));
  if (!h.length || h.some((x) => !Number.isInteger(x) || x < 0 || x > 23)) throw new Error(`CHECK_HOURS must be hours from 0 to 23, such as 9,15,21 (got "${s}")`);
  return [...new Set(h)].sort((a, b) => a - b);
}

export const loadConfig = () => ({
  token: need('TELEGRAM_BOT_TOKEN'),
  databaseUrl: need('DATABASE_URL'),
  hours: parseHours(process.env.CHECK_HOURS || '9,15,21'),
  timezone: process.env.TIMEZONE || 'Africa/Lagos',
});
