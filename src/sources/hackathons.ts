import { all, attr, one, parse, text } from '../html.js';
import { getJson, getText, type Json } from '../http.js';
import { findAll, nextRows } from '../payload.js';
import type { Item, Source } from '../types.js';
import { clean, iso, money, normUrl, rangeEnd, topicsOf, withTopic } from '../util.js';

const strip = (html: unknown) => clean(String(html ?? '').replace(/<[^>]*>/g, ''));

const devpost: Source = {
  name: 'devpost',
  label: 'Devpost',
  home: 'https://devpost.com/hackathons',
  async fetch() {
    const pages = await Promise.all(
      [1, 2, 3, 4, 5].map((p) => getJson(`https://devpost.com/api/hackathons?status[]=open&status[]=upcoming&order_by=recently-added&page=${p}`)),
    );
    return pages.flatMap((d) => d.hackathons as Json[]).filter((h) => !h.invite_only).map((h): Item => {
      const prize = strip(h.prize_amount).replace(/^\$(?=[A-Z])/, ''); // "$CAD 1,050"
      const place = clean(h.displayed_location?.location);
      return {
        id: `devpost:${h.id}`, source: 'devpost', kind: 'hackathon', title: clean(h.title), url: h.url, org: clean(h.organization_name),
        topics: topicsOf(h.title, ...(h.themes ?? []).map((t: Json) => t.name)),
        prize: /[1-9]/.test(prize) ? prize : undefined,
        deadline: rangeEnd(h.submission_period_dates ?? ''), online: place === 'Online', place,
      };
    });
  },
};

export function parseDoraHacks(xml: string): Item[] {
  return all('item', parse(xml, true)).map((it): Item => {
    const url = text(one('link', it));
    const title = text(one('title', it));
    const time = one('dh\\:timeline', it);
    const prize = one('dh\\:prize', it);
    const form = attr(one('dh\\:location', it), 'form');
    const tags = all('dh\\:tag, dh\\:ecosystem', it).map(text);
    return {
      id: `dorahacks:${url.split('/').filter(Boolean).at(-1)}`, source: 'dorahacks', kind: 'hackathon', title, url,
      org: text(one('dh\\:organizer', it)), topics: topicsOf(title, ...tags),
      prize: money(attr(prize, 'amount'), attr(prize, 'token') || 'USD'),
      startsAt: iso(attr(time, 'start')), deadline: iso(attr(time, 'end')),
      online: form ? form === 'Virtual' : undefined, place: form === 'Virtual' ? 'Online' : form && 'In person',
    };
  });
}

const dorahacks: Source = {
  name: 'dorahacks', label: 'DoraHacks', home: 'https://dorahacks.io/hackathon',
  fetch: async () => parseDoraHacks(await getText('https://dorahacks.io/hackathon/feed.xml')),
};

const hackquest: Source = {
  name: 'hackquest', label: 'HackQuest', home: 'https://www.hackquest.io/hackathons',
  async fetch() {
    const rows = nextRows(await getText(this.home));
    return findAll(rows, (o) => typeof o.alias === 'string' && typeof o.name === 'string' && !!o.timeline && 'totalRewards' in o).map((h): Item => ({
      id: `hackquest:${h.id}`, source: 'hackquest', kind: 'hackathon', title: clean(h.name), url: `https://www.hackquest.io/hackathons/${encodeURIComponent(h.alias)}`,
      org: clean(h.info?.host), topics: withTopic('web3', h.name), prize: money(h.totalRewards),
      deadline: iso(h.timeline.submissionClose), online: h.info?.mode === 'ONLINE', place: h.info?.mode === 'ONLINE' ? 'Online' : 'In person',
    }));
  },
};

const ethglobal: Source = {
  name: 'ethglobal', label: 'ETHGlobal', home: 'https://ethglobal.com/events',
  async fetch() {
    const rows = nextRows(await getText(this.home));
    return findAll(rows, (o) => typeof o.slug === 'string' && typeof o.name === 'string' && typeof o.startTime === 'string' && typeof o.endTime === 'string')
      .filter((e) => !/^pragma/i.test(e.name)) // their conference, not a hackathon
      .map((e): Item => {
        const city = clean(typeof e.city === 'string' ? e.city : e.city?.name);
        return {
          id: `ethglobal:${e.slug}`, source: 'ethglobal', kind: 'hackathon', title: clean(e.name), url: `https://ethglobal.com/events/${e.slug}`, org: 'ETHGlobal',
          topics: withTopic('web3', e.name), startsAt: iso(e.startTime), deadline: iso(e.endTime), online: !city, place: city || 'Online',
        };
      });
  },
};

const devfolio: Source = {
  name: 'devfolio', label: 'Devfolio', home: 'https://devfolio.co/hackathons',
  async fetch() {
    const d = await getJson('https://api.devfolio.co/api/search/hackathons', {
      method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ type: 'application_open', from: 0, size: 100 }),
    });
    return (d.hits.hits as Json[]).map((x) => x._source).filter((h) => !h.private).map((h): Item => ({
      id: `devfolio:${h.uuid}`, source: 'devfolio', kind: 'hackathon', title: clean(h.name), url: `https://${h.hackathon_setting?.subdomain || h.slug}.devfolio.co/`,
      org: clean(h.hosted_by), topics: topicsOf(h.name, h.tagline, ...(h.themes ?? []).map((t: Json) => t?.name ?? t?.theme?.name)),
      startsAt: iso(h.starts_at), deadline: iso(h.hackathon_setting?.reg_ends_at ?? h.ends_at),
      online: !!h.is_online, place: h.is_online ? 'Online' : clean([h.city, h.country].filter(Boolean).join(', ')) || 'In person',
    }));
  },
};

const lablab: Source = {
  name: 'lablab', label: 'lablab.ai', home: 'https://lablab.ai/event',
  async fetch() {
    const page = parse(await getText(this.home));
    return all('[data-slot=body]', page).flatMap((card): Item[] => {
      const a = one('[data-slot=title] a[href*="/ai-hackathons/"]', card);
      const href = attr(a, 'href');
      if (!href) return [];
      const dates = all('[data-slot=chip]', card).map(text).find((t) => /20\d\d/.test(t)) ?? '';
      const url = new URL(href, 'https://lablab.ai').href;
      const title = text(a);
      return [{
        id: `lablab:${url.split('/').at(-1)}`, source: 'lablab', kind: 'hackathon', title, url, org: 'lablab.ai',
        topics: withTopic('ai', title), deadline: rangeEnd(dates),
        // Old events stay on the page, so one without dates can't be called new.
        launchedAt: dates ? undefined : '2020-01-01T00:00:00.000Z',
      }];
    });
  },
};

const akindo: Source = {
  name: 'akindo', label: 'AKINDO', home: 'https://app.akindo.io/wave-hacks',
  async fetch() {
    const d = await getJson('https://api.akindo.io/public/wave-hacks/');
    return (d.items as Json[]).filter((w) => w.isPublic).map((w): Item => ({
      id: `akindo:${w.id}`, source: 'akindo', kind: 'hackathon', title: clean(w.title), url: `https://app.akindo.io/wave-hacks/${w.id}`, org: clean(w.community?.name),
      topics: withTopic('web3', w.title, w.tagline), prize: money(w.grantFixedAmount, w.grantDenomination?.name),
      launchedAt: iso(w.firstWaveStartedAt), online: true, place: 'Online',
    }));
  },
};

const colosseum: Source = {
  name: 'colosseum', label: 'Colosseum', home: 'https://colosseum.com/hackathon',
  async fetch() {
    const page = parse(await getText(this.home));
    const blocks = all('script[type="application/ld+json"]', page).map((s) => JSON.parse(text(s)) as Json);
    // Newest first; the rest are over.
    return findAll(blocks, (o) => o['@type'] === 'ListItem' && !!o.name && !!o.url).slice(0, 1).map((h): Item => ({
      id: `colosseum:${h.url.split('/').at(-1)}`, source: 'colosseum', kind: 'hackathon', title: `Solana ${clean(h.name)}`, url: h.url, org: 'Colosseum',
      topics: ['web3'], online: true, place: 'Online',
    }));
  },
};

const hacklist: Source = {
  name: 'hacklist', label: 'HackList', home: 'https://www.hacklist.io/',
  async fetch() {
    const rows = nextRows(await getText(this.home));
    return findAll(rows, (o) => o.type === 'hackathons' && typeof o.title === 'string' && typeof o.id === 'string').map((h): Item => {
      const cat = String(h.category ?? '').toLowerCase();
      return {
        id: `hacklist:${h.id}`, source: 'hacklist', kind: 'hackathon', title: clean(h.title), url: h.applyUrl || `https://www.hacklist.io${h.href}`, org: clean(h.organizer),
        topics: cat === 'both' ? ['ai', 'web3'] : cat === 'ai' || cat === 'web3' ? [cat] : topicsOf(h.title, h.description),
        prize: /\d/.test(h.amount ?? '') ? clean(h.amount) : undefined, deadline: h.deadline ? iso(`${String(h.deadline).slice(0, 10)}T22:59:00Z`) : undefined, launchedAt: iso(h.createdAt),
        online: h.format ? /online|virtual|hybrid/i.test(h.format) : undefined, place: clean(h.location) || clean(h.format) || undefined,
      };
    });
  },
};

const hackathonsSpace: Source = {
  name: 'hackathons-space', label: 'Hackathons.space', home: 'https://www.hackathons.space',
  async fetch() {
    const d = await getJson('https://www.hackathons.space/api/hackathons');
    return (d.data as Json[]).map((h): Item => ({
      id: `hackathons-space:${h.id}`, source: 'hackathons-space', kind: 'hackathon', title: clean(h.title), url: h.website_url || h.registration_url || this.home, org: clean(h.organizer_name),
      topics: topicsOf(h.title, h.category, h.short_description), prize: clean(h.prize_pool).slice(0, 60) || undefined,
      startsAt: iso(h.start_date), deadline: iso(h.submission_deadline ?? h.end_date),
      online: h.is_online || h.is_hybrid ? true : h.location ? false : undefined, place: h.is_online ? 'Online' : clean(h.location) || undefined,
    }));
  },
};

export function parseMlh(md: string): Item[] {
  const upcoming = md.split(/^## Past Events/m)[0]!;
  return [...upcoming.matchAll(/^\| \[(.+?)\]\((https:[^)\s]+)\) \| ([^|]*) \| ([^|]*) \| ([^|]*) \|/gm)].map((m): Item => {
    const online = /digital|online|virtual/i.test(m[5]!);
    const url = m[2]!.replace(/\.md$/, '');
    return {
      id: `mlh:${url.split('/').at(-1)}`, source: 'mlh', kind: 'hackathon', title: clean(m[1]), url, org: 'MLH', topics: topicsOf(m[1]),
      deadline: rangeEnd(m[3]!), online, place: online ? 'Online' : clean(m[4]),
    };
  });
}

const mlh: Source = {
  name: 'mlh', label: 'MLH', home: 'https://www.mlh.com/events', mayBeEmpty: true,
  async fetch() {
    // A season is named after the year it ends in, and starts in July.
    const now = new Date();
    const season = now.getUTCFullYear() + (now.getUTCMonth() >= 6 ? 1 : 0);
    return parseMlh(await getText(`https://www.mlh.com/seasons/${season}/events.md`));
  },
};

const hackclub: Source = {
  name: 'hackclub', label: 'Hack Club', home: 'https://hackathons.hackclub.com', mayBeEmpty: true,
  async fetch() {
    return ((await getJson('https://hackathons.hackclub.com/api/events/upcoming')) as Json[]).map((h): Item => ({
      id: `hackclub:${h.id}`, source: 'hackclub', kind: 'hackathon', title: clean(h.name), url: h.website, topics: topicsOf(h.name),
      startsAt: iso(h.start), deadline: iso(h.end), online: !!h.virtual, place: h.virtual ? 'Online' : clean([h.city, h.country].filter(Boolean).join(', ')) || 'In person',
    }));
  },
};

const hackerearth: Source = {
  name: 'hackerearth', label: 'HackerEarth', home: 'https://www.hackerearth.com/challenges/hackathon/', mayBeEmpty: true,
  async fetch() {
    const d = await getJson('https://www.hackerearth.com/api/events/upcoming/');
    return (d.response as Json[]).filter((h) => /\/hackathon\//.test(h.url)).map((h): Item => ({
      id: `hackerearth:${h.url.split('/').filter(Boolean).at(-1)}`, source: 'hackerearth', kind: 'hackathon', title: clean(h.title), url: h.url,
      topics: topicsOf(h.title, h.description), startsAt: iso(h.start_utc_tz), deadline: iso(h.end_utc_tz), online: true, place: 'Online',
    }));
  },
};

const unstop: Source = {
  name: 'unstop', label: 'Unstop', home: 'https://unstop.com/hackathons',
  async fetch() {
    const d = await getJson('https://unstop.com/api/public/opportunity/search-result?opportunity=hackathons&per_page=40&oppstatus=open');
    return (d.data.data as Json[]).filter((h) => h.type === 'hackathons').map((h): Item => {
      const cash = (h.prizes ?? []).reduce((n: number, p: Json) => n + (Number(p.cash) || 0), 0);
      return {
        id: `unstop:${h.id}`, source: 'unstop', kind: 'hackathon', title: clean(h.title), url: h.seo_url || `https://unstop.com/${h.public_url}`, org: clean(h.organisation?.name),
        topics: topicsOf(h.title, ...(h.required_skills ?? []).map((s: Json) => s.skill_name)),
        prize: money(cash, h.prizes?.some((p: Json) => p.currency === 'fa-rupee') ? 'INR' : 'USD'),
        deadline: iso(h.regnRequirements?.end_regn_dt ?? h.end_date), online: h.region === 'online',
        place: h.region === 'online' ? 'Online' : clean([h.address_with_country_logo?.city, 'India'].filter(Boolean).join(', ')),
      };
    });
  },
};

const zindi: Source = {
  name: 'zindi', label: 'Zindi', home: 'https://zindi.africa/competitions',
  async fetch() {
    const d = await getJson('https://api.zindi.africa/v1/competitions?page=0&per_page=50');
    return (d.data as Json[]).filter((c) => c.open !== false && !c.secret_code_required).map((c): Item => ({
      id: `zindi:${c.id}`, source: 'zindi', kind: 'hackathon', title: clean(c.title), url: `https://zindi.africa/competitions/${c.id}`, org: clean(c.organization?.name),
      topics: ['ai'], prize: c.reward_type === 'prize' ? clean(c.reward) || undefined : undefined,
      startsAt: iso(c.start_time), deadline: iso(c.end_time), online: true, place: 'Online',
    }));
  },
};

const drivendata: Source = {
  name: 'drivendata', label: 'DrivenData', home: 'https://www.drivendata.org/competitions/',
  async fetch() {
    const page = parse(await getText(this.home));
    return all('[data-status_active="1"]', page).flatMap((el): Item[] => {
      const a = one('.panel-competition-title a', el);
      const href = attr(a, 'href');
      if (!href) return [];
      const url = new URL(href, this.home).href.replace(/(\/competitions\/\d+\/[^/]+\/).*$/, '$1');
      return [{
        id: `drivendata:${normUrl(url)}`, source: 'drivendata', kind: 'hackathon', title: text(a), url, org: 'DrivenData',
        topics: ['ai'], prize: money(attr(el, 'data-total_prize_purse')), online: true, place: 'Online',
      }];
    });
  },
};

const aicrowd: Source = {
  name: 'aicrowd', label: 'AIcrowd', home: 'https://www.aicrowd.com/challenges', mayBeEmpty: true,
  async fetch() {
    const page = parse(await getText(this.home));
    return all('.card', page).flatMap((el): Item[] => {
      const a = one('.card-title a', el);
      const href = attr(a, 'href');
      if (!href || /completed/i.test(text(one('.badge', el)))) return [];
      return [{
        id: `aicrowd:${href.split('/').at(-1)}`, source: 'aicrowd', kind: 'hackathon', title: text(a), url: new URL(href, this.home).href, org: 'AIcrowd',
        topics: ['ai'], prize: text(one('.prize-item-cash', el)).replace(/ Prize Money$/i, '') || undefined, online: true, place: 'Online',
      }];
    });
  },
};

export const hackathonSources: Source[] = [
  dorahacks, devpost, hackquest, ethglobal, devfolio, lablab, akindo, colosseum, hacklist, hackathonsSpace, mlh, hackclub, hackerearth, unstop, zindi, drivendata, aicrowd,
];
