# Weekly deep dive

## Intent

Each week the league argues about the same things: who has been unlucky (scoring near the top and losing anyway), who has been lucky, who is on the playoff bubble, whether the 50/50 projection was right, and which player or waiver pickup won the week. The site has the data for all of it but shows only live scores, a season-total scorecard on the homepage, and a thin Weekly Recap (highest score, lowest score, closest game). This adds a weekly deep dive to `weekly.html`, one per week of the 2026 season, built from the locked Thursday snapshots and Sleeper's results. It covers forecast grading, luck, playoff odds, and a per-team player section that shows each team's top performers and marks which of them came off waivers or free agency. Scope is the current Sleeper season only: no MFL or Yahoo history. The only older data used is the 2024–2025 Sleeper projection residuals the intervals already rely on.

## What each section computes

All numbers come from one script, `data-extraction/weekly_dive.py`, and are written to `site/assets/data/dives/<season>_w<week>.json`. The page only displays them.

1. **Forecast grading.** For the week and for the season to date: favorite's record, Brier score (coin flip = 0.250), log loss (coin flip = 0.693), 80% band coverage with a Wilson 95% CI, mean absolute error of team projections, and a calibration table (predicted win probability in bins of 0.1 against the observed win rate and count). Definitions match the homepage scorecard so the two agree.
2. **Luck.** Per manager, season to date: actual wins, expected wins (sum of their locked pre-game win probabilities), all-play record (how many of the other 13 teams they outscored each week), and two luck numbers: actual minus expected wins, and actual wins minus all-play expected wins (all-play wins / 13, summed over weeks). Also points for and points against ranks.
3. **Playoff odds** (week 12 onward; see Risks). Monte Carlo over the remaining regular-season weeks using Sleeper's projections for those weeks, each team's best legal lineup from its current roster, and the same residual draws `week_report.py` uses. Standings are decided by wins, then points for. Output per manager: P(make playoffs), P(each seed 1–8), P(first-round bye) if the bracket gives one, and the median final record.
4. **Players.** Per team, for the week: the top 3 starters by points, each with their pre-game projection, actual minus projection, and how they were acquired: **Drafted**, **Waiver** (with FAAB bid), **Free agent**, or **Trade**. Also points left on the bench (best legal lineup from that week's roster minus actual score). Season to date per team: top 3 players by points scored as starters, plus the team's best pickup. League-wide: pickup of the week, and the season's best pickups ranked by starter points, with FAAB paid.

Each section opens with a one-line plain-language takeaway generated from its numbers ("X is 2.4 wins below what the forecasts expected"), and has a collapsed "the math" note giving the definitions, for readers who want them.

## Files to change

- `data-extraction/weekly_dive.py` (new): computes the four sections for a given week; `--week N` builds one week, `--all` builds every completed week of the season. Reuses `fetch`, `NAMES`, `best_lineup`, `load_residuals`, `simulate`, `quantile` from `draft_report.py`.
- `site/assets/data/dives/2026_w01.json` … `2026_w12.json` (new, generated): the backfill.
- `site/assets/js/weekly-dive.js` (new): renders the dive for the week chosen in the existing week selector.
- `site/weekly.html`: adds the dive sections under the existing highlights and loads `weekly-dive.js` and `dashboard.css` (for the existing stat-tile style).
- `site/assets/css/dashboard.css`: a few rules for the player cards and the acquisition badges.
- `.github/workflows/weekly-snapshot.yml`: a Tuesday-only step that runs `weekly_dive.py` for the last scored week after `archive_projections.py`. The existing `git add site/assets/data` already covers the new folder.
- `site/assets/js/dashboard.js`: rename the homepage tile "Median miss" to "Average miss", since it computes a mean (one word; keeps the two pages' labels consistent).
- `README.md`: the Weekly Recap row in the page table, the Tuesday step in "How it updates each week", and the rebuild command.

## Order of work

1. **Data access check.** Small script run: pull transactions for weeks 1–12, the 2026 draft picks, and matchups for weeks 1–14; confirm every rostered starter in weeks 1–12 gets an acquisition tag and that the week 13–14 schedule is present. Verified by: zero untagged starters printed; 7 matchups listed for each of weeks 13 and 14.
2. **Grading and luck** in `weekly_dive.py`, backfilled for weeks 1–12. Verified by: the invariant checks below pass, and the season-to-date Brier and coverage match the homepage scorecard tiles exactly.
3. **Players section**, backfilled. Verified by: for every team-week, the starters' points sum to the team's score; spot-check two teams' pickups against the Sleeper app.
4. **Playoff odds** for week 12. Verified by: probabilities across teams sum to 8.000 for making the playoffs and to 1.000 for each seed; teams already mathematically eliminated or clinched show 0 or 1.
5. **Page.** `weekly-dive.js` and `weekly.html`. Verified by: headless load of `weekly.html` for every week 1–12 with no page errors and all four sections present; screenshots checked by eye at desktop and phone widths.
6. **Automation and docs.** Workflow step, README, scorecard label. Verified by: reading the workflow diff; the first real check is the next Tuesday run (2026-12-08), whose commit should include `dives/2026_w13.json`.

## Verification

There is no project-wide check command yet (no `.claude/sdlc.conf`). The task-specific checks:

- `cd data-extraction && python3 weekly_dive.py --all` prints, and asserts, for each week: league-wide luck (actual minus expected wins) sums to 0.000, since each game's two win probabilities sum to 1; all-play wins sum to 91 (14 choose 2); starters' points equal each team's score; playoff probabilities sum to 8.000.
- Cross-check against an independent implementation: the season-to-date Brier score, favorite record and 80% coverage in `dives/2026_w12.json` must equal the homepage scorecard tiles, read headlessly from a local server.
- `node data-extraction/test_draft_model.js` still prints `ALL CHECKS PASSED` (untouched code, but it shares `draft_report.py`).
- Headless render of `weekly.html` for weeks 1–12 as in step 5.

## Risks and open questions

- **No backfilled playoff odds.** The archive keeps only the projection seen in the week a game is played, so projections for weeks 13–14 as they looked in, say, week 6 were never saved. Playoff odds therefore start at week 12. From week 13 on, each Tuesday run saves them, which gives a real history going forward.
- **Lineups in the playoff simulation** use each team's best legal lineup. Managers who leave empty slots or start injured players will do worse than simulated, so odds for inattentive teams run high.
- **Tiebreaker.** Assumed to be wins, then points for (Sleeper's default). Step 1 checks this against the current standings order in Sleeper.
- **Stat corrections.** Sleeper revises stats during the week after Tuesday. Dives are not locked (unlike snapshots), so rerunning `weekly_dive.py --week N` later picks up corrections.
- **Manual workflow runs.** "Run workflow" also runs `week_report.py`, which locks the current week's snapshot. Running it by hand before Thursday would lock the week early, so step 6 waits for the scheduled Tuesday run.
- **Deferred to a later plan:** title odds through weeks 15–17 (needs a decision on how to project playoff weeks), the week-by-week manager-quality estimate with partial pooling, and any written commentary.
- **Decision for Mike:** the existing Weekly Recap highlights stay at the top and the dive goes below them; "top performers" means the top 3 starters by points. Say if you want either changed.

## Status (2026-12-01, built)

Steps 1–5 are done and step 6's code is in; its live check is the Tuesday run on 2026-12-08. What changed from the plan, and what the checks showed:

- **Step 1:** all 1,676 starter-weeks in weeks 1–12 got an acquisition tag (drafted 1,227, waiver 238, free agent 199, trade 12); weeks 13 and 14 each have 7 matchups.
- **Step 2:** every week's invariants pass. Season-to-date through week 12 matches the homepage scorecard: favorites 50–34, Brier 0.228, coverage 74% (124/168), average miss 17.7.
- **Step 3:** starters sum to team scores for every team-week. Points left on the bench use an exact best lineup, because `draft_report.best_lineup` fills the flex slots greedily. That exact optimum matches Sleeper's season max points (`ppts`) for 9 of 14 teams and runs 3.8–6.5 points higher for the other 5. A greedy fill and excluding late pickups both fit worse, so Sleeper's rule stays unexplained; `weekly_dive.py` prints the gap on every run.
- **Step 4:** probabilities sum to 8 and to 1 per seed. With no remaining regular-season weeks (after week 14) no odds are computed and the page says the field is set.
- **Step 5:** headless loads of weeks 1–12 show all four sections with no page errors and no NaN/undefined/null text. Screenshots were not taken: in this environment headless Chrome stopped producing frames on every page, including untouched ones, so layout needs a look on the live site.
- **Step 6:** a manual "Run workflow" also builds the dive, which is safe because dives aren't locked (the existing caution about `week_report.py` locking the week still applies).

## Addendum: starter charts (2026-12-01)

Gordon sketched two charts: each team's season starter points by player, and the league's top 20 starters. Added to the Players section: the dive JSON now keeps every player each team has started (`players.season.teams[].starters`) and a league top 20 with each player's points split by the team that started him (`players.season.top_starters`). Both are drawn with Chart.js, which `weekly.html` already loads. Bars are colored by position; waiver and free-agent pickups get a white outline and a label tag; a top-20 bar splits only when more than one team started the player.

New check in `weekly_dive.py`: each team's season starter points must equal its points for (regular season), or the build stops. It passes for all 14 teams in weeks 1–12. The top-20 totals match all 20 in Gordon's own export, computed independently.
