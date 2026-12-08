# Fat Man's Fantasy Dashboard

Stats, history and projections for our fantasy football league, going back to 2016. Live at **https://fatmanfantasy.netlify.app/**.

For the statistics behind it, the site's Findings page has the short version; [`writeups/README.md`](writeups/README.md) has what each writeup found, which models the site uses, and project ideas.

## What's on the site

| Page (nav label) | Question it answers | What's on it |
|---|---|---|
| `index.html` (This Week) | What's happening right now? | Live scores next to this week's locked win chances, standings with playoff odds, and the power score. Going into the last regular-season week, also what each team still alive needs to make the playoffs |
| `weekly.html` (Recaps) | What happened in week N? | Highs, lows and the closest game; each game's result against its Thursday forecast, with upsets marked; each team's top 3 starters (with draft slot or pickup) and points left on the bench |
| `season.html` (Season) | How's the season going? | Standings, postseason, power rankings, scoring trends, waivers, FAAB and trades; for the current season also luck, who each team has relied on, the league's top 20 starters and the best pickups |
| `user.html` (Managers) | How's my team doing, and how have I done? | With no username, this season's managers. With `?username=<sleeper name>`, their season so far, their outlook (playoff and title odds, next game, each week against its projection), then their career |
| `alltime.html` (History) | Who's been best over the years? | Rankings and champions across every season (MFL 2016–2019, Yahoo 2020–2021, Sleeper 2022 on) |
| `findings.html` (Findings) | What have we learned about how this league works? | The short version, then four findings from the writeups in plain language, each with its caveat and a link to the PDF |
| `forecasts.html` (Forecasts) | What should happen, and how often have we been right? | This week's locked forecasts, playoff and title odds, week-by-week grading, the season record and calibration, how the forecasts work, and a link to the preseason draft report |
| `draft-report.html` (from Forecasts) | How did the draft go? | Projected Week 1 lineups with 80% intervals, win probabilities, reaches and position rankings |
| `wrapped.html?manager=<sleeper name>` (Wrapped) | How did the season end? | 2025 Season Wrapped, a scrolling recap for each manager |
| `draft.html` | (draft day only) | Live draft board, not in the nav |

Every page except Forecasts describes what already happened. Anything predicted that appears elsewhere carries a blue "Forecast" tag that says when it was made and links to Forecasts.

Each number lives on one page and the others link to it. The weekly, season and profile sections all read the same files in `assets/data/dives/`, drawn by `assets/js/dive.js`.

## How it works

- **Static site, no build step.** Everything served lives in `site/`. Netlify publishes that folder (see `netlify.toml`), and every push to `main` updates the live site within a minute or two.
- **Current seasons come straight from the Sleeper API** in the browser (`assets/js/league-data.js`). Sleeper needs no API key.
- **Older seasons are frozen JSON.** MFL and Yahoo data were pulled once by the scripts in `data-extraction/` and saved to `site/assets/data/`.
- **Projections and win probabilities are precomputed** by Python scripts in `data-extraction/`, which write JSON into `site/assets/data/`. A scheduled job keeps them current (next section).

## How it updates each week

Nobody has to do anything during the season. Three things keep the site current:

1. **Every page load.** Scores, standings, matchups, rosters and transactions are fetched from Sleeper when someone opens a page, so they're as fresh as Sleeper is.
2. **Wednesday 9:23pm Eastern (02:23 UTC Thursday), GitHub Actions, with backup runs Thursday at 13:23 and 17:23 UTC (8:23am and 12:23pm Eastern).** `.github/workflows/weekly-snapshot.yml` runs `archive_projections.py` to save the latest Sleeper projections, then `week_report.py` to lock this week's projections, 80% intervals and win probabilities into `assets/data/weeks/<season>_w<week>.json`. That file is what the homepage's win probabilities and the Forecasts page read.
3. **Tuesday 13:23 UTC, same job.** Runs `archive_projections.py` to record the final stat lines from the week just played, then `weekly_dive.py` to build that week's analysis into `assets/data/dives/<season>_w<week>.json`: forecast grading, luck, playoff and title odds, starters and pickups. With one regular-season week left, it also works out every set of results that would put each team still alive into the playoffs, which This Week shows as the playoff picture. Recaps, Season, Managers and This Week all read it. Both days also run `extract_sleeper_playoffs.py`, which adds the season's final places to `assets/data/sleeper_playoff_results.json` (read by Season and History) once Sleeper marks the league complete.

When steps 2 or 3 change any data, the job commits it to `main` as `snapshot-bot`, and Netlify deploys that commit like any other push. GitHub often starts scheduled jobs late, and the lag has grown over the season: about 5 hours in September, 8–10 hours in November, 22 hours for the Tuesday run of 2026-12-01, which started Wednesday morning, and 19 hours for both of week 13's Thursday runs, which started Friday morning after Thursday night's game. A late Thursday lock can land after some games have kicked off (Thanksgiving's week 12 lock ran at 5pm Eastern). It still can't see results: Sleeper stops updating a player's projection at kickoff, and none of the 43 week 12 starters from teams that had already played were locked at their actual score. What it does pick up is later injury news for the games still to come. Because of that lag, the first lock run is scheduled for Wednesday night, so that at recent delays it lands on Thursday. On a day GitHub runs it on time, it locks Wednesday night: after waivers clear, but with lineups as managers have set them by then, and a starter on bye or injured projects to zero. (Between weeks 1 and 13, 6.8% of locked starters were benched later anyway, and about one a week was locked at zero.) Because GitHub can also drop a busy scheduled run, Thursday has two backup runs: whichever run starts first locks the week, and the others find the lock and leave it alone. Runs wait for each other, and each checks out the latest `main`, so a backup always sees a lock an earlier run committed. To run it by hand, go to **Actions → Weekly projections snapshot → Run workflow**; a manual run does both the archive and the weekly lock.

Until Thursday's job runs, the homepage requests a snapshot for the current week that doesn't exist yet. The browser console shows a 404 for it, which is expected; the page just shows that week without win probabilities.

## Repo map

```
site/                      the website (this is what gets deployed)
  *.html                   one file per page
  assets/js/               page logic; league-data.js holds the Sleeper calls and league ID
  assets/css/              styles; main.css is the template, the others are per page
  assets/data/             JSON the pages read (history, draft report, weekly snapshots)
  assets/data/weeks/       one locked snapshot per week; don't edit by hand
  assets/data/dives/       one analysis file per week (rebuilt freely, unlike snapshots)
data-extraction/           Python scripts that pull data and write the JSON above
  output/                  raw pulls and intermediate files
  stan/                    Stan model of weekly scores pooled across leagues
writeups/                  LaTeX writeups and their PDFs; writeups/README.md is the overview
docs/                      roadmaps, and plans/ for features before they're built
.github/workflows/         the twice-weekly snapshot job
```

If you're looking for something to work on, `docs/FEATURES_ROADMAP.md` and `docs/PREDICTIVE_MODELING_ROADMAP.md` list ideas that haven't been built yet.

## Running it locally

You need git, Python 3 and a browser. No accounts or API keys.

```bash
git clone https://github.com/mikeion/fatman-fantasy.git
cd fatman-fantasy/site
python3 -m http.server 8000
```

Then open http://localhost:8000. Opening `index.html` straight from the file system won't work, because the pages load their JSON from absolute paths like `/assets/data/...`.

Node is only needed for the draft model test mentioned below.

## Rebuilding the data

The weekly scripts use only the Python standard library, so there's nothing to install:

```bash
cd data-extraction
python3 archive_projections.py   # Sleeper weekly projections + actuals, 2018 to now
python3 draft_report.py          # writes site/assets/data/draft_report.json
python3 week_report.py           # locks this week's projections, intervals and win probabilities
python3 weekly_dive.py           # analysis for the last scored week (--week N for one week, --all for the season)
python3 weekly_dive.py --league <past league id> --out <scratch dir> --all   # dry run on a past season; --week N --odds for odds as of week N
python3 week_report.py 15 --league <past league id> --out <scratch dir>   # lock a past week into a scratch folder; grade it with weekly_dive.py --snapshots <scratch dir>/weeks
python3 extract_sleeper_playoffs.py   # final places for every finished season
```

The scheduled job already runs these, so you only need them locally if you're changing how they work.

The draft report's intervals come from the empirical distribution of RotoWire's projection misses in the archived seasons, by position and projection band, with starters simulated independently. Snapshots in `assets/data/weeks/` are never rewritten once a week is played, since the Forecasts page grades the model against them.

The Yahoo and MFL extractors need extra packages (`pip install -r requirements.txt`) and, for Yahoo, an OAuth login. See `data-extraction/README.md`. You shouldn't need to rerun them, because that history doesn't change.

## Making a change

1. **Fork the repo** on GitHub (or, if Mike has added you as a collaborator, clone it and work on a branch).
2. **Start from an up-to-date `main`.** The snapshot bot commits to `main` twice a week, so pull first: `git pull origin main`.
3. **Make a branch:** `git checkout -b fix-standings-tiebreak` (any short name).
4. **Check it in the browser** with the local server above. Open the browser console and make sure your change doesn't add errors on the pages you touched (the current-week 404 described above is normal). If you changed `assets/js/draft.js`, also run `node data-extraction/test_draft_model.js` (needs Node). If you changed `weekly_dive.py`, run `python3 weekly_dive.py --all` from `data-extraction/`; it stops with an error if any of its arithmetic checks fail.
5. **Commit and push**, then open a pull request against `main`. Say what changed and why, and add a screenshot for anything visual.

Netlify builds a Deploy Preview for every pull request, a full copy of the site with your change at its own URL, and posts the link on the PR. For PRs from a fork, Mike approves the preview in Netlify before it builds. Merging to `main` deploys the live site right away, so Mike reviews each PR before merging.

A few things to keep in mind:

- The league ID for the current season is set in two places: `CURRENT_LEAGUE_ID` in `site/assets/js/league-data.js` and `LEAGUE_ID` in `data-extraction/draft_report.py`. Change both when a new season starts, or to point the site at a different league.
- Don't edit files in `assets/data/weeks/` by hand; they're the record the model gets graded against.
- Don't commit credentials. `.gitignore` covers the Yahoo token cache and the usual secret files.
- Commit messages: a short imperative summary line ("Fix the tiebreak in standings"), with more detail below it if needed.

## Built with

- [Sleeper API](https://docs.sleeper.com/) for league data
- Chart.js for graphs
- GSAP ScrollTrigger for the Wrapped animations
- [Landed by HTML5 UP](https://html5up.net/landed) for the design (CC BY 3.0, see `site/LICENSE.txt`)
