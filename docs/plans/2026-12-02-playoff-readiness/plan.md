# Playoff readiness: dry-run the weekly analysis on real playoff weeks

## Intent

Every check of `data-extraction/weekly_dive.py` so far used regular-season weeks. The 2026 playoffs start in week 15 (Tuesday 2026-12-15 is the first run that builds a playoff week), and playoff weeks behave differently: only 8 of 14 teams are in the winners bracket, the others play consolation games or none, title odds have to take real results as rounds finish, and luck and standings must stop at week 14. Mike asked to dry-run the script on last season's playoffs (the 2025 league) and fix what breaks before it matters, and to log the results here.

## Files to change

- `data-extraction/weekly_dive.py`:
  - `--league <id>` and `--out <dir>` so a past season can be built into a scratch folder without touching `site/assets/data/dives/`.
  - `--odds` to compute odds for a chosen week (a dry run needs odds "as of" weeks 14, 15 and 16).
  - Fetch all 18 weeks when the league's season is over (today it fetches only up to the current NFL week).
  - Count a bracket result as known only if its round was played by the "as of" week (today every decided game counts, which would leak future results into a dry run).
- `site/assets/js/dive.js`: whatever the rendering check turns up for playoff weeks; at minimum, say the season is over once the final has been played.
- This folder: the results log below, and `handoff.md`.

## Order of work

1. **Code changes above.** Verified by: `python3 weekly_dive.py` with no arguments still builds 2026 week 12 identically, apart from the timestamp.
2. **Dry run on 2025:** `--league 1257482235834028032 --out <scratch> --all`, then `--odds` as of weeks 14, 15 and 16. Verified by: every built-in check passes on weeks 1–17. Title odds sum to 4/2/1 per round. Teams already eliminated get 0. Teams whose rounds are decided get 0 or 1 for those rounds. As of week 16, only the two real finalists can win, and as of week 15 only the four real semifinalists. The champion matches Sleeper's 2025 bracket.
3. **Render the 2025 playoff weeks** from a scratch copy of the site: Recaps for weeks 15–17, Season, Forecasts and a profile, with no page errors and sensible text.
4. **Log** the results and any fixes below; write `handoff.md`.

## Verification

- `python3 weekly_dive.py --league 1257482235834028032 --out <scratch> --all` prints no failed checks.
- Headless loads of the scratch site for 2025 weeks 15–17: no page errors.
- Live 2026 output unchanged: `git diff --stat site/assets/data/dives` after a default run shows only the `generated` timestamps.

## Risks and open questions

- 2025 has no locked Thursday snapshots (they started in 2026), so forecast grading and luck-vs-forecast can't be exercised on 2025. Their playoff handling gets checked by reading the code against the 2025 matchup data instead.
- Projections for 2025 weeks are today's archived values, not what was known at the time. That's fine for exercising code paths but means the 2025 odds are not a real backtest.

## Results (2026-12-02)

**Step 1, no change to 2026:** a default run rebuilt 2026 week 12 with every section identical apart from the timestamp. Playoff and title odds moved by at most 0.013, because rosters and projections changed since the previous build; the code change itself doesn't affect them.

**Step 2, 2025 dry run (weeks 1–17, odds as of weeks 12, 14, 15 and 16):**
- Every built-in check passed on all 17 weeks, including the three playoff weeks (starters add up to scores, luck sums to zero, all-play sums, playoff probabilities sum to 8 and 4/2/1 per round).
- Luck and standings stop at week 14 (98 games) and stay there through weeks 15–17.
- The simulated playoff field as of week 14 is exactly the eight teams in Sleeper's 2025 bracket.
- As of week 15, the four round-1 winners (Ryan, Nick, Elliott, Vince) are settled and the title is split among them. As of week 16, only Ryan and Nick can win (51% and 49%), matching Sleeper's real final. The stored champion after week 17 is Nick, matching Sleeper.
- The max-points diagnostic matched Sleeper for only 6 of 14 teams in 2025, with a largest gap of 34.6 (2026: 9 of 14, 6.5). Still unexplained; bench points don't depend on Sleeper's number.

**Step 3, rendering 2025 from a scratch copy of the site:** Recaps, Forecasts, Season (after picking 2025) and two profiles load for weeks 14–17 with no page errors.

**Problems the dry run found, all fixed:**
1. Title odds counted every decided bracket game as known, whatever week they were "as of", so a past week could see later results. Now a round counts only once it has been played (`weekly_dive.py`, `known` in `playoff_odds`).
2. A finished season fetched only up to the current NFL week. Now it fetches all 18.
3. After the final, pages said "Week 18's forecasts lock Thursday" and "odds are computed each Tuesday". The analysis now stores `champion` and `playoff_round`, and the pages say the season is over and who won. Recaps labels playoff weeks ("playoffs, round 1", "playoff semifinals", "championship week").
4. Settled stages showed as simulation percentages: "Make playoffs 99%+, most likely the 7th seed, reach the final 99%+" for a team already in the final. Odds tables and profiles now show In, Out, Won, Lost and the actual seed once a stage has been played; eliminated teams read "Out".

**Not exercised, to watch live:**
- Forecast grading in playoff weeks: 2025 has no locked snapshots. Consolation games have forecasts too, so they will be graded alongside bracket games.
- `week_report.py` on a playoff Thursday (first run 2026-12-17): teams without a matchup are grouped and skipped, judging from the code; not run on real data.

## Part 2: the Thursday forecasts in playoff weeks (2026-12-02)

**Intent.** The first part left `week_report.py` untested on playoff weeks. A missed Thursday lock can't be recovered once games kick off, so it's the riskiest piece left. Sleeper's 2025 matchups show what to expect: in weeks 15 and 17, two teams had no game and a `matchup_id` of null. `week_report.py` groups teams by `matchup_id` and then sorts the groups, and Python can't compare null with a number, so the week 15 lock (Thursday 2026-12-17) would crash. If it didn't crash, the two idle teams would be paired as a made-up game. The homepage has the same flaw: it pairs the two null teams into a matchup card.

**Files to change.**
- `data-extraction/week_report.py`: skip teams without a game; `--league` and `--out` so a past season's week can be locked into a scratch folder; use the league's own season rather than the NFL's current one (the same thing for the live league).
- `data-extraction/weekly_dive.py`: `--snapshots <dir>` so the dry run can grade scratch locks.
- `site/assets/js/dashboard.js`: build matchup cards only from teams with a game.
- Added while working (same goal, found in step 4): `dashboard.js` also labels playoff-week cards from Sleeper's brackets, stays on the championship week once the season is over, and shows In/Out in the Playoffs column once the field is set; `dashboard.css` styles the labels. `extract_sleeper_playoffs.py` joins the weekly job (`.github/workflows/weekly-snapshot.yml`), so the Season and History pages get 2026's final places without a manual run; `README.md` describes both.

**Order of work.**
1. Add `--league`/`--out` to `week_report.py` and lock 2025 week 15 into a scratch folder. Verified by: it crashes with the sort error (the failing test).
2. Skip teams without a game. Verified by: 2025 weeks 13–17 lock with 7, 7, 6, 7 and 6 games, and no idle team gets a win chance.
3. Grade the scratch locks with `weekly_dive.py --league <2025> --snapshots <scratch>/weeks --all`. Verified by: every built-in check passes; playoff weeks are graded, consolation games included; luck still stops at week 14.
4. Homepage on a scratch copy of the site, 2025 weeks 15–17: no card pairs the two idle teams. Verified by headless load: card counts 6, 7, 6.
5. Live 2026, without locking anything early (a default run today would lock week 13 a day before the scheduled job): `week_report.py 12` still refuses to overwrite the week 12 lock; `week_report.py --out <scratch>` for week 13 gives 7 games and 14 teams; a default `weekly_dive.py` run changes only timestamps.

### Results, part 2 (2026-12-02)

1. **Failing test:** `week_report.py 15 --league 1257482235834028032 --out <scratch>` stopped with `TypeError: '<' not supported between instances of 'NoneType' and 'int'` at `sorted(games.items())`. Without the fix, the Thursday 2026-12-17 lock would have crashed.
2. **Fix:** teams without a `matchup_id` are left out of the lock. 2025 weeks 13–17 now lock with 7, 7, 6, 7 and 6 games (14, 14, 12, 14 and 12 teams); every locked team has an opponent and a win chance.
3. **Grading the scratch locks:** every built-in check passed on 2025 weeks 1–17. Weeks 13–17 grade 33 games and 66 team-weeks, consolation games included; luck stays at 98 games after week 14; the two idle teams have no profile entry for their week off; the champion is Nick. (2025's locks use today's archived projections, so the Brier scores aren't a real backtest.)
4. **Homepage, scratch copy pointed at 2025:** weeks 15, 16 and 17 show 6, 7 and 6 cards, each labelled as Sleeper's brackets have it: four quarterfinals and two Sacko-bracket games in week 15; two semifinals, two placement games and three Sacko-bracket games in week 16; the championship (Nick 132.5, Ryan 131.1), 3rd, 5th and 7th place games, the Sacko game and one Sacko-bracket game in week 17. The idle teams are named under the cards (Josh and Sam in week 15, Gordon and Robert in week 17). With the week 14 odds, the Playoffs column reads In for the eight playoff teams and Out for the rest. The page opens on week 17 with "Season complete". The only error is the missing favicon, which predates this work.
5. **Live 2026:** `week_report.py 12` refused to overwrite the week 12 lock and left it and `week_report.json` byte-identical; week 13 locked into a scratch folder only (7 games, 14 teams). The committed and the new `weekly_dive.py`, run on the same Sleeper data, give identical output apart from timestamps. Both differ from the committed week 12 file by up to 0.047 in seed probabilities, because this morning's waivers changed rosters; that rebuild was discarded, since Tuesday's job will make the real one. The live homepage for weeks 12–13 is unchanged: no labels, percentages in the Playoffs column.

**Also found and fixed:**
- After the final the homepage fell back to week 14, and during week 18 it would have shown an empty week. It now stays on the championship week.
- Home's Playoffs column would have read 99%+ and 0% once the field was set; it now reads In and Out, like the other pages.
- Final places for the Season and History pages came from a script run by hand, which stopped at 2025 and wrote outside the site. `extract_sleeper_playoffs.py` now covers every Sleeper season (from `draft_report.py`'s `LEAGUE_ID` and `HISTORY`), records a season only once Sleeper marks its league complete (before that, a 0-0 championship game would name a champion), writes straight to `site/assets/data/`, and runs in the weekly job without being able to fail it. Rerun today, it reproduced 2022–2025 exactly and skipped 2026.

**Added after part 2, at Mike's request:** GitHub's scheduled runs had drifted from about 5 to 22 hours late, and GitHub can drop a busy scheduled run, which would leave a playoff week with no locked forecast. `.github/workflows/weekly-snapshot.yml` now has a backup Thursday run (13:23 and 17:23 UTC, off the hour as GitHub recommends; Tuesday moves to 13:23). Runs wait for each other (`concurrency`), and each checks out the latest `main`, so the backup sees the first run's lock and `week_report.py` refuses to overwrite it. The steps pick Tuesday or Thursday by the cron's day rather than its exact string. Checked: the YAML parses with three schedules, the concurrency group, and the Tuesday/Thursday conditions. Not run: a manual run would lock week 13 a day early, so the first real test is Thursday 2026-12-03.
