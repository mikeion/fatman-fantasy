# Handoff: playoff readiness of the weekly analysis

Updated 2026-12-02 by Claude Code. Branch: main. Last checks: 2025 locks for weeks 13–17 → 7/7/6/7/6 games; `weekly_dive.py` on 2025 with those locks → every built-in check passed, 33 playoff-stretch games graded; headless homepage on 2025 weeks 14–17 → labels match Sleeper's brackets, no errors beyond the old favicon 404; committed vs new `weekly_dive.py` on today's data → identical apart from timestamps.

## Done
- `data-extraction/week_report.py`: teams without a game are skipped (the week 15 lock would have crashed); `--league`/`--out` for dry runs.
- `data-extraction/weekly_dive.py`: `--snapshots`, plus part 1's `--league`/`--out`/`--odds`, bracket results by round, `playoff_round` and `champion`.
- `site/assets/js/dashboard.js`: playoff cards labelled from the brackets; idle teams named; stays on the championship week after the season; In/Out in the Playoffs column.
- `data-extraction/extract_sleeper_playoffs.py` runs in the weekly job and adds 2026's final places once Sleeper marks the league complete.
- Both parts are logged in `plan.md` here.

## Unverified
- The live scheduled runs: Thu 2026-12-03 locks week 13; Tue 2026-12-08 builds week 13; Tue 2026-12-15 builds week 14 (field set, first In/Out); Thu 2026-12-17 is the first playoff lock (expect 6 games and 12 teams); Tue 2026-12-22 grades round 1.
- When Sleeper marks the 2026 league complete. If it's days after the final, the final places appear on the next run after that.

## Doubt this
- GitHub's scheduled runs keep starting later (about 5 hours late in September, 22 hours for the 2026-12-01 Tuesday run). A late Thursday lock can't see scores (projections freeze at kickoff; checked on week 12), and a dropped run would have left a week with no forecast, so Thursday now has a backup run at 17:23 UTC (main run 13:23). Not yet seen live: the first Thursday with both runs is 2026-12-03; expect one lock commit, and the second run to log "already locked".
- The max-points diagnostic still disagrees with Sleeper more in 2025 (6 of 14 teams, gap 34.6) than in 2026 (9 of 14, 6.5). Bench points don't depend on it.

## Next
- Thu 2026-12-17: check the homepage shows 6 labelled cards and names the two teams without a game, and that `weeks/2026_w15.json` exists.
