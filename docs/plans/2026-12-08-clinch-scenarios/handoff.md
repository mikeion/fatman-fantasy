# Handoff: clinch scenarios ("Playoff picture" on This Week)

Updated 2026-12-08 by Claude Code. Branch: main (commit a454e52, pushed at Mike's request). Last checks: live 2026 week 13 build matches Sleeper's clinch screen for Mike and Casey; sim-vs-logic check passed for all 14 teams; old and new `weekly_dive.py` on the same data differ only in the new `clinch` section; 2025 dry run's conditions agree with its real week 14 results and bracket; headless homepage at 1400 and 390 px shows 4 cards with no errors beyond the expected `weeks/2026_w14.json` 404.

## Done
- `data-extraction/weekly_dive.py`: `clinch_scenarios()` and `prime_implicants()`; `playoff_odds()` now returns `(odds, clinch)`; dives carry a top-level `clinch` (kept on rebuilds of older weeks, like `playoff_odds`).
- `site/index.html`, `site/assets/js/dashboard.js` (`renderClinch`), `site/assets/css/dashboard.css`: the section, shown only while the latest dive has `clinch` and Sleeper's current week is its week.
- `site/assets/data/dives/2026_w13.json` built and committed ahead of the scheduled Tuesday run.
- Follow-ups the same day, at Mike's request: each card shows the team's overall chance and each line's simulated share (lines overlap, so they don't add up; long shots read "<0.1%"). Wherever playoff odds appear (homepage standings, the Forecasts/Season odds table, profiles, the Managers list), teams the dive marks clinched or eliminated now read "Clinched" or "Out" instead of the capped "99%+" or "0%". The pre-lock note on Home and the profile tile no longer promise the lock lands before the first kickoff: GitHub started both of week 13's Thursday runs on Friday at 08:20 and 09:11 UTC, after Thursday night's game.

- Tied games, after Nick pointed out in the league chat that a tie with Buddy also gets him in: a tied game counts as half a win, and any game a condition names is marked `or_tie` when a tie there works too. The cards read "Win or tie" (Nick, Mike, Casey) and "Buddy doesn't beat Nick" (Mike, Casey). Buddy's "Win" and the "X loses + points" lines are unchanged. Checks: the conditions are the same as before apart from the flag, both for 2026 and for the 2025 dry run (2025 marks 23 of its 71 conditions); a separate brute force over all 3^7 results of week 14's games, ties anywhere included, confirms every 2026 condition and flag and finds no missing flag; `--all` passes; headless homepage at 1400 and 390 px shows the new text.
- Lock timing, at Mike's request: `.github/workflows/weekly-snapshot.yml` gets a third lock run, Wednesday 9:23pm Eastern (`23 2 * * 4`, Thursday in UTC), ahead of the Thursday 13:23 and 17:23 UTC backups. Mike chose it over a Wednesday-afternoon run after seeing the cost: the lock uses lineups as set at that moment, and on Tuesday 2026-12-08 five teams had a starter projecting to 0 (Thursday locks averaged about one a week; 6.8% of locked starters in weeks 1–13 were benched later). README, `week_report.py`, the Forecasts page and the pre-lock notes now say "between Wednesday night and Thursday".

## Unverified
- First Wednesday-night run: 02:23 UTC Thursday 2026-12-10 (scheduled; GitHub will likely start it hours late). Expect one lock commit for week 14 from whichever run starts first, and "already locked" from the others. Check that it lands before Thursday night's game (01:15 UTC Friday).
- The scheduled Tuesday run (late as usual) will rebuild week 13 with the same code: same conditions, chances shifted by waivers and new projections. Not yet seen.
- Between the end of Monday night's game (2026-12-14) and the week 14 build, the section still shows "going into week 14" while results are final. It disappears once the week 14 dive is built.

## Doubt this
- Ties are only half handled. A tie in a game a condition names is checked exactly. A tie in a game it doesn't name is ignored (for 2026's week 14 the brute force shows no condition breaks), and so is a tie that would open a way in no win or loss gives (two rivals tying each other), as well as an exact tie in total points.
- A tied game counting as half a win matches `playoff_odds()`. Sleeper's own rule is assumed, not checked. For Nick's tie it doesn't matter: he's in whether a tie counts as half a win or as nothing.
- The long-shot line depends on the simulation (under 10 of 10,000 simulated weeks); the conditions themselves don't.

## Next
- Ideas left out on purpose: seeding scenarios (who can still get the 1 seed), and showing a manager's own card on their profile page.
