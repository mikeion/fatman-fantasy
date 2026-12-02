# Handoff: playoff readiness of the weekly analysis

Updated 2026-12-02 by Claude Code. Branch: main. Last check: 2025 dry run `weekly_dive.py` weeks 1–17 → every built-in check passed; title odds as of week 16 = Ryan 51% / Nick 49% (Sleeper's real final); headless loads of the 2025 playoff weeks and the live 2026 pages → no page errors.

## Done
- `data-extraction/weekly_dive.py`: `--league`, `--out`, `--odds` for dry runs; full 18 weeks for a finished season; bracket results count only once their round is played; dives now carry `playoff_round` and `champion`.
- `site/assets/js/dive.js`: settled playoff stages show In/Out/Won/Lost and the real seed; eliminated teams read "Out"; season-over text after the final; Recaps names the playoff round.
- Results and the four fixes are logged in `plan.md` here.

## Unverified
- Forecast grading of playoff weeks (2025 had no locked snapshots). Consolation games will be graded with bracket games.
- `week_report.py` on a playoff Thursday (first: 2026-12-17).
- The live scheduled runs: Tue 2026-12-08 builds week 13; Tue 2026-12-15 builds week 14 (field set, first "In/Out" display); Tue 2026-12-22 builds week 15.

## Doubt this
- The max-points diagnostic disagrees with Sleeper more in 2025 (6 of 14 teams match, gap up to 34.6) than in 2026 (9 of 14, 6.5). Sleeper's rule for its max points is unknown.

## Next
- On Tue 2026-12-15 (after week 14), check Forecasts and a couple of profiles show the playoff field as In/Out with real seeds, then do the same after week 15 for "Won/Lost".
