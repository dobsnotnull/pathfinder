<p align="center"><img src="assets/logo.png" width="160" alt="Pathfinder logo: a compass with an orange needle"></p>

<h1 align="center">Pathfinder</h1>

<p align="center">A Telegram bot that tells you when a new AI or web3 hackathon, bug bounty program or audit contest opens.</p>

Pathfinder reads 28 sites three times a day: morning, afternoon and evening. If something is new, you get one message. If nothing is, it stays quiet.

```
🧭 Afternoon check: 2 new

🏆 Hackathons

Solieum - Solana Layer2 Testnet Builder Bounty
💰 $300 · ⏳ 25 Jan (30 days left) · 🌍 Online
⛓ Web3 · DoraHacks

🐞 Bug bounties

Derive v3
💰 up to $250,000
Immunefi
```

## Sites it checks

| | |
|---|---|
| **Web3 hackathons** | DoraHacks, HackQuest, ETHGlobal, AKINDO, Colosseum |
| **AI hackathons and competitions** | lablab.ai, Zindi, DrivenData, AIcrowd |
| **All hackathons** | Devpost, Devfolio, HackList, Hackathons.space, MLH, Hack Club, HackerEarth, Unstop |
| **Bug bounties** | HackerOne, Bugcrowd, Intigriti, YesWeHack, Immunefi, Cantina, Standoff 365, BugBase, and companies that run their own program |
| **Audit contests** | Code4rena, Sherlock, Cantina, Immunefi |

Only bounty programs that pay are included. If a program starts paying later, you hear about it that day.

## Commands

| | |
|---|---|
| `/start` | Turn alerts on |
| `/hackathons` | Open hackathons, closest deadline first |
| `/bounties` | Bug bounties and audit contests, newest first |
| `/closing` | Ending in the next 7 days |
| `/settings` | AI, web3, other hackathons, in-person events, bounties, audits: each on or off |
| `/sources` | Every site, and whether it answered last time |
| `/stop` | Turn alerts off |

It works in groups too. There, only admins can change the settings.

## How it decides what is new

- **First read is silent.** What a site already lists when Pathfinder first sees it is saved, not sent. The same goes for a site that was down on day one.
- **One alert per event.** A hackathon listed on several sites is matched by link and name, and sent once.
- **Two platforms, two alerts.** A company that opens a bounty on a second platform is news, so you get that one too.
- **Old is not new.** A program launched more than 45 days ago is saved without an alert, even if a site lists it late.
- **Nothing gets lost.** Finds wait in the database until they are sent. If a site is down, the others carry on and it is read again next time.

## Run your own

You need Node 20+, a bot token from [@BotFather](https://t.me/BotFather) and a Postgres database (Neon's free plan is enough).

```bash
git clone https://github.com/dobsnotnull/pathfinder && cd pathfinder
npm install && npm run build
cp .env.example .env   # fill in TELEGRAM_BOT_TOKEN and DATABASE_URL
npm start
```

| Setting | Default | |
|---|---|---|
| `TELEGRAM_BOT_TOKEN` | | From @BotFather |
| `DATABASE_URL` | | Tables are created on the first start |
| `CHECK_HOURS` | `9,15,21` | Hours of the day to check |
| `TIMEZONE` | `Africa/Lagos` | For the check hours and the dates you see |
| `WEBHOOK_URL` | | Set it to use a webhook instead of long polling |

### On a host that sleeps

With `WEBHOOK_URL` set, Pathfinder can sleep between checks on a free plan. Have any cron service open `/health` a few minutes after each check hour. That wakes it, and it runs the check if one is due. Each check runs once, however often `/health` is called.

## Adding a site

A source is one object with a `fetch()` that returns items. Add it to `src/sources/hackathons.ts` or `src/sources/bounties.ts`, then try it without a database or any messages:

```bash
npm run sources            # every site
npm run sources immunefi   # one site, in full
```

`npm test` runs the tests.

## Credits

HackerOne, Bugcrowd and Intigriti programs come from [bounty-targets-data](https://github.com/arkadiyt/bounty-targets-data). Self-hosted programs come from ProjectDiscovery's [public-bugbounty-programs](https://github.com/projectdiscovery/public-bugbounty-programs).

## License

[MIT](LICENSE)
