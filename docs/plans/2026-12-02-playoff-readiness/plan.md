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
