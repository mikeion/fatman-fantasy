# Handoff: clinch scenarios ("Playoff picture" on This Week)

Updated 2026-12-08 by Claude Code. Branch: main (commit a454e52, pushed at Mike's request). Last checks: live 2026 week 13 build matches Sleeper's clinch screen for Mike and Casey; sim-vs-logic check passed for all 14 teams; old and new `weekly_dive.py` on the same data differ only in the new `clinch` section; 2025 dry run's conditions agree with its real week 14 results and bracket; headless homepage at 1400 and 390 px shows 4 cards with no errors beyond the expected `weeks/2026_w14.json` 404.

## Done
- `data-extraction/weekly_dive.py`: `clinch_scenarios()` and `prime_implicants()`; `playoff_odds()` now returns `(odds, clinch)`; dives carry a top-level `clinch` (kept on rebuilds of older weeks, like `playoff_odds`).
- `site/index.html`, `site/assets/js/dashboard.js` (`renderClinch`), `site/assets/css/dashboard.css`: the section, shown only while the latest dive has `clinch` and Sleeper's current week is its week.
- `site/assets/data/dives/2026_w13.json` built and committed ahead of the scheduled Tuesday run.
- Follow-ups the same day, at Mike's request: each card shows the team's overall chance and each line's simulated share (lines overlap, so they don't add up; long shots read "<0.1%"). Wherever playoff odds appear (homepage standings, the Forecasts/Season odds table, profiles, the Managers list), teams the dive marks clinched or eliminated now read "Clinched" or "Out" instead of the capped "99%+" or "0%". The pre-lock note on Home and the profile tile no longer promise the lock lands before the first kickoff: GitHub started both of week 13's Thursday runs on Friday at 08:20 and 09:11 UTC, after Thursday night's game.

- Lock timing, at Mike's request: `.github/workflows/weekly-snapshot.yml` gets a third lock run, Wednesday 9:23pm Eastern (`23 2 * * 4`, Thursday in UTC), ahead of the Thursday 13:23 and 17:23 UTC backups. Mike chose it over a Wednesday-afternoon run after seeing the cost: the lock uses lineups as set at that moment, and on Tuesday 2026-12-08 five teams had a starter projecting to 0 (Thursday locks averaged about one a week; 6.8% of locked starters in weeks 1–13 were benched later). README, `week_report.py`, the Forecasts page and the pre-lock notes now say "between Wednesday night and Thursday".

## Unverified
- First Wednesday-night run: 02:23 UTC Thursday 2026-12-10 (scheduled; GitHub will likely start it hours late). Expect one lock commit for week 14 from whichever run starts first, and "already locked" from the others. Check that it lands before Thursday night's game (01:15 UTC Friday).
- The scheduled Tuesday run (late as usual) will rebuild week 13 with the same code: same conditions, chances shifted by waivers and new projections. Not yet seen.
- Between the end of Monday night's game (2026-12-14) and the week 14 build, the section still shows "going into week 14" while results are final. It disappears once the week 14 dive is built.

## Doubt this
- Exact ties (a tied game or tied total points) are ignored, as on Sleeper's screen.
- The long-shot line depends on the simulation (under 10 of 10,000 simulated weeks); the conditions themselves don't.

## Next
- Ideas left out on purpose: seeding scenarios (who can still get the 1 seed), and showing a manager's own card on their profile page.
