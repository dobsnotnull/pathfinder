import { getJson, getText, type Json } from '../http.js';
import { findAll, nextRows } from '../payload.js';
import type { Item, Kind, Source } from '../types.js';
import { clean, iso, maxReward, money, topicsOf, withTopic } from '../util.js';

// Only programs that pay. One that starts paying later shows up as new on that day, which is what we want.

/** Refreshed every half hour by https://github.com/arkadiyt/bounty-targets-data */
const targets = (file: string) => getJson(`https://raw.githubusercontent.com/arkadiyt/bounty-targets-data/main/data/${file}_data.json`) as Promise<Json[]>;

const hackerone: Source = {
  name: 'hackerone', label: 'HackerOne', home: 'https://hackerone.com/opportunities/all',
  async fetch() {
    return (await targets('hackerone')).filter((p) => p.offers_bounties && p.submission_state === 'open').map((p): Item => ({
      id: `hackerone:${p.handle}`, source: 'hackerone', kind: 'bounty', title: clean(p.name), url: p.url, topics: topicsOf(p.name),
    }));
  },
};

const bugcrowd: Source = {
  name: 'bugcrowd', label: 'Bugcrowd', home: 'https://bugcrowd.com/engagements',
  async fetch() {
    return (await targets('bugcrowd')).filter((p) => p.max_payout > 0).map((p): Item => ({
      id: `bugcrowd:${p.url.split('/').at(-1)}`, source: 'bugcrowd', kind: 'bounty', title: clean(p.name), url: p.url, topics: topicsOf(p.name), prize: maxReward(p.max_payout),
    }));
  },
};

const intigriti: Source = {
  name: 'intigriti', label: 'Intigriti', home: 'https://www.intigriti.com/programs',
  async fetch() {
    return (await targets('intigriti')).filter((p) => p.status === 'open' && p.confidentiality_level === 'public' && p.max_bounty?.value > 0).map((p): Item => ({
      id: `intigriti:${p.id}`, source: 'intigriti', kind: 'bounty', title: clean(p.name), url: p.url, topics: topicsOf(p.name), prize: maxReward(p.max_bounty.value, p.max_bounty.currency),
    }));
  },
};

const yeswehack: Source = {
  name: 'yeswehack', label: 'YesWeHack', home: 'https://yeswehack.com/programs',
  async fetch() {
    const d = await getJson('https://api.yeswehack.com/programs?page=1&resultsPerPage=100');
    return (d.items as Json[]).filter((p) => p.public && p.bounty && !p.disabled && !p.archived && !p.demo).map((p): Item => ({
      id: `yeswehack:${p.slug}`, source: 'yeswehack', kind: 'bounty', title: clean(p.title), url: `https://yeswehack.com/programs/${p.slug}`, topics: topicsOf(p.title),
      prize: maxReward(p.bounty_reward_max, p.business_unit?.currency),
    }));
  },
};

const immunefi: Source = {
  name: 'immunefi', label: 'Immunefi', home: 'https://immunefi.com/bug-bounty/',
  async fetch() {
    const d = (await getJson('https://immunefi.com/public-api/bounties.json')) as Json[];
    return d.filter((p) => !p.isPaused && !p.inviteOnly).map((p): Item => ({
      id: `immunefi:${p.slug}`, source: 'immunefi', kind: p.endDate ? 'audit' : 'bounty', title: clean(p.project), url: `https://immunefi.com/bug-bounty/${p.slug}/`,
      topics: withTopic('web3', p.project), prize: maxReward(p.maxBounty), launchedAt: iso(p.launchDate), deadline: iso(p.endDate),
    }));
  },
};

const DONE = new Set(['complete', 'judging', 'escalations', 'escalations_ended', 'migrated', 'cancelled']);

const cantina: Source = {
  name: 'cantina', label: 'Cantina', home: 'https://cantina.xyz/opportunities',
  async fetch() {
    const [bounties, comps] = (await Promise.all([getJson('https://cantina.xyz/api/v0/bounties'), getJson('https://cantina.xyz/api/v0/competitions')])) as [Json[], Json[]];
    const make = (kind: Kind) => (p: Json): Item => ({
      id: `cantina:${p.id}`, source: 'cantina', kind, title: clean(p.name || p.company?.name || 'Unnamed'), url: p.url, org: clean(p.company?.name),
      topics: withTopic('web3', p.name), prize: kind === 'bounty' ? maxReward(p.totalRewardPot, p.currencyCode) : money(p.totalRewardPot, p.currencyCode),
      launchedAt: iso(p.timeframe?.start), deadline: iso(p.timeframe?.end),
    });
    return [
      ...bounties.filter((p) => p.status === 'live' && p.kind === 'public_bounty').map(make('bounty')),
      ...comps.filter((p) => !DONE.has(p.status)).map(make('audit')),
    ];
  },
};

const code4rena: Source = {
  name: 'code4rena', label: 'Code4rena', home: 'https://code4rena.com/audits', mayBeEmpty: true,
  async fetch() {
    const all = findAll(nextRows(await getText(this.home)), (o) => typeof o.slug === 'string' && typeof o.title === 'string' && typeof o.endTime === 'string' && 'formattedAmount' in o);
    if (!all.length) throw new Error('no audits on the page');
    return all.filter((a) => a.status !== 'Completed' && Date.parse(a.endTime) > Date.now()).map((a): Item => ({
      id: `code4rena:${a.uid || a.slug}`, source: 'code4rena', kind: 'audit', title: clean(a.title), url: `https://code4rena.com/audits/${a.slug}`, topics: ['web3'],
      prize: clean(a.formattedAmount).replace(/^\$\$/, '$') || undefined, launchedAt: iso(a.startTime), deadline: iso(a.endTime),
    }));
  },
};

const sherlock: Source = {
  name: 'sherlock', label: 'Sherlock', home: 'https://audits.sherlock.xyz/contests', mayBeEmpty: true,
  async fetch() {
    const d = await getJson('https://mainnet-contest.sherlock.xyz/contests?page=1&per_page=50');
    return (d.items as Json[]).filter((c) => !c.private && ['CREATED', 'RUNNING'].includes(c.status)).map((c): Item => ({
      id: `sherlock:${c.id}`, source: 'sherlock', kind: 'audit', title: clean(c.title), url: `https://audits.sherlock.xyz/contests/${c.id}`, topics: ['web3'],
      prize: money(c.prize_pool, c.token), launchedAt: iso(c.starts_at), deadline: iso(c.ends_at),
    }));
  },
};

const standoff: Source = {
  name: 'standoff365', label: 'Standoff 365', home: 'https://bugbounty.standoff365.com/en-US/programs/',
  async fetch() {
    const out: Json[] = [];
    for (let page = 1; page <= 20; page++) {
      const html = await getText(`${this.home}?page=${page}`);
      const props = JSON.parse(html.match(/__NEXT_DATA__"[^>]*>(.*?)<\/script>/s)?.[1] ?? '{}').props?.pageProps;
      out.push(...(props?.programs ?? []));
      if (page >= Number(props?.total ?? 0)) break;
    }
    return [...new Map(out.map((p) => [p.slug, p])).values()].filter((p) => p.status === 'published' && !p.finished && p.rewardKind === 'money').map((p): Item => ({
      id: `standoff365:${p.slug}`, source: 'standoff365', kind: 'bounty', title: clean(p.name), url: `https://bugbounty.standoff365.com/en-US/programs/${p.slug}`,
      topics: topicsOf(p.name), prize: maxReward(p.statistics?.rewards?.rub?.max, 'RUB'), launchedAt: iso(p.createdAt),
    }));
  },
};

const bugbase: Source = {
  name: 'bugbase', label: 'BugBase', home: 'https://bugbase.ai/programs',
  async fetch() {
    const all = findAll(nextRows(await getText(this.home)), (o) => typeof o.programUsername === 'string' && typeof o.programType === 'string');
    return all.filter((p) => p.programType === 'bugbounty' && !p.isPrivate).map((p): Item => ({
      id: `bugbase:${p.programUsername}`, source: 'bugbase', kind: 'bounty', title: clean(p.programName), url: `https://bugbase.ai/programs/${encodeURIComponent(p.programUsername)}`,
      topics: topicsOf(p.programName), prize: maxReward(p.bountyVals?.critical), launchedAt: iso(p.createdAt),
    }));
  },
};

const PLATFORMS = /(^|\.)(hackerone|bugcrowd|intigriti|yeswehack|immunefi|cantina|bugbase|standoff365)\.\w+$/;

/** Companies that run their own program, kept by ProjectDiscovery. Also carries some of HackenProof, which refuses bots. */
const selfHosted: Source = {
  name: 'self-hosted', label: 'Self-hosted programs', home: 'https://github.com/projectdiscovery/public-bugbounty-programs',
  async fetch() {
    const d = await getJson('https://raw.githubusercontent.com/projectdiscovery/public-bugbounty-programs/main/dist/data.json');
    return (d.programs as Json[]).filter((p) => p.bounty && URL.canParse(p.url) && !PLATFORMS.test(new URL(p.url).hostname)).map((p): Item => ({
      id: `self-hosted:${clean(p.name).toLowerCase()}`, source: 'self-hosted', kind: 'bounty', title: clean(p.name), url: p.url, topics: topicsOf(p.name),
    }));
  },
};

export const bountySources: Source[] = [
  hackerone, bugcrowd, intigriti, yeswehack, immunefi, cantina, code4rena, sherlock, standoff, bugbase, selfHosted,
];
