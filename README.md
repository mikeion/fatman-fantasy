# Fat Man's Fantasy Dashboard

Stats, history and projections for our fantasy football league, going back to 2016. Live at **https://fatmanfantasy.netlify.app/**.

For the statistics behind it (what each writeup found, which models the site uses, and project ideas), start with [`writeups/README.md`](writeups/README.md).

## What's on the site

| Page | What it shows |
|---|---|
| `index.html` | This week: live scores, win probabilities and a scorecard grading the model on past weeks |
| `season.html` | Season View: standings, power rankings, scoring trends, waivers and FAAB, trades, and the postseason bracket |
| `weekly.html` | Weekly recap: the week's highs and lows, then a deep dive on how the forecasts did, who has been lucky, playoff odds, each team's top players with waiver pickups marked, and charts of who each team has relied on and the league's top 20 starters |
| `alltime.html` | Dynasty rankings and champions across every season (MFL 2016–2019, Yahoo 2020–2021, Sleeper 2022 on) |
| `user.html?username=<sleeper name>` | One manager's career profile, including playoff finishes |
| `draft-report.html` | Post-draft report: projected Week 1 lineups with 80% intervals, win probabilities, reaches and position rankings |
| `wrapped.html?manager=<sleeper name>` | 2025 Season Wrapped, a scrolling recap for each manager |
| `draft.html` | Live draft board used on draft day (not in the nav) |

## How it works

- **Static site, no build step.** Everything served lives in `site/`. Netlify publishes that folder (see `netlify.toml`), and every push to `main` updates the live site within a minute or two.
- **Current seasons come straight from the Sleeper API** in the browser (`assets/js/league-data.js`). Sleeper needs no API key.
- **Older seasons are frozen JSON.** MFL and Yahoo data were pulled once by the scripts in `data-extraction/` and saved to `site/assets/data/`.
- **Projections and win probabilities are precomputed** by Python scripts in `data-extraction/`, which write JSON into `site/assets/data/`. A scheduled job keeps them current (next section).

## How it updates each week

Nobody has to do anything during the season. Three things keep the site current:

1. **Every page load.** Scores, standings, matchups, rosters and transactions are fetched from Sleeper when someone opens a page, so they're as fresh as Sleeper is.
2. **Thursday 13:00 UTC (9am Eastern), GitHub Actions.** `.github/workflows/weekly-snapshot.yml` runs `archive_projections.py` to save the latest Sleeper projections, then `week_report.py` to lock this week's projections, 80% intervals and win probabilities into `assets/data/weeks/<season>_w<week>.json`. That file is what the homepage's win probabilities and model scorecard read.
3. **Tuesday 13:00 UTC, same job.** Runs `archive_projections.py` to record the final stat lines from the week just played, then `weekly_dive.py` to build that week's deep dive into `assets/data/dives/<season>_w<week>.json`, which `weekly.html` reads.

When steps 2 or 3 change any data, the job commits it to `main` as `snapshot-bot`, and Netlify deploys that commit like any other push. GitHub often starts scheduled jobs several hours late (recent runs started between 21:00 and 23:00 UTC), which is still before Thursday's game. To run it by hand, go to **Actions → Weekly projections snapshot → Run workflow**; a manual run does both the archive and the weekly lock.

Until Thursday's job runs, the homepage requests a snapshot for the current week that doesn't exist yet. The browser console shows a 404 for it, which is expected; the page just shows that week without win probabilities.

## Repo map

```
site/                      the website (this is what gets deployed)
  *.html                   one file per page
  assets/js/               page logic; league-data.js holds the Sleeper calls and league ID
  assets/css/              styles; main.css is the template, the others are per page
  assets/data/             JSON the pages read (history, draft report, weekly snapshots)
  assets/data/weeks/       one locked snapshot per week; don't edit by hand
  assets/data/dives/       one deep dive per week (rebuilt freely, unlike snapshots)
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
python3 weekly_dive.py           # deep dive for the last scored week (--week N for one week, --all for the season)
```

The scheduled job already runs these, so you only need them locally if you're changing how they work.

The draft report's intervals come from the empirical distribution of RotoWire's projection misses in the archived seasons, by position and projection band, with starters simulated independently. Snapshots in `assets/data/weeks/` are never rewritten once a week is played, since the homepage scorecard grades the model against them.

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
