# Clinch scenarios: what each team needs in the last regular-season week

## Intent

Nick posted Sleeper's "Clinch Scenarios" screen in the league chat and the league liked it. Mike asked to have the same on the site. For the last week of the regular season (week 14 this year, played 2026-12-10 to 12-14), each team still alive gets the list of things that would put it in the playoffs, any one of which is enough. Examples are "Win", "Buddy loses", "Stay ahead of Nick on points for (lead 152.72)" and "Mike loses + outscore Mike by 32.55+". It's only useful this week, so it has to be live before Thursday night's game.

## How it works

After week 13, each team's final record depends on 7 games, and ties on wins go to points for (the site's simulation already uses that tiebreak, and Sleeper's `playoff_seed_type` is 0). For team T, the yes/no questions that can matter are: who wins each game involving T or a team within one win of T, and, for each team within one win of T, whether T finishes ahead of it on points for. The script goes through every combination (at most a few thousand for this league), marks each one in or out for T, and reduces the "in" combinations to their shortest sufficient conditions (prime implicants, found by splitting on one question at a time; see the results for why not Quine–McCluskey). It then drops any condition that is covered by a single other one (for example, Nick's "outscore Buddy by 56.37+" can only happen if Nick beats Buddy, so "Win" covers it). The head-to-head games add a constraint: if T leads its opponent on points for and wins, T stays ahead.

The logic needs no forecasting. The forecast only sorts the list: each condition gets its chance from the week 14 score simulation the playoff odds already run, and conditions under 1 in 1,000 are listed separately as long shots, so nothing is hidden. Sleeper appears to drop these. Its screen shows only "Win" for Nick, while the exact logic also finds "Mike loses + outscore Mike by 152.73+".

**Prototype check (scratchpad, live Sleeper data, 2026-12-08):** Mike's and Casey's conditions match Sleeper's screenshot exactly, with the same five alternatives and the same leads (152.72, 96.36, 32.54; 120.18, 63.82, 32.55+). Nick: "Win", plus the two long shots above. Buddy: "Win". Ryan, Josh, Sam, Gordon and Vince have clinched; Dakota, Daniel, Robb, Robert and Colin are eliminated.

## Files to change

- `data-extraction/weekly_dive.py`: a new `clinch_scenarios()` that runs when exactly one regular-season week is left. `playoff_odds()` hands it the week 14 score simulations it already makes, and the dive gets a top-level `clinch` section: clinched teams, eliminated teams, and for each team still alive, its conditions with their chances and the long shots. Rebuilding an older week keeps the `clinch` it already has, just as it keeps `playoff_odds`. A new built-in check confirms that in every one of the 10,000 simulated week 14s, a team's conditions say "in" exactly when the simulated final standings put it in the top 8.
- `site/assets/js/dashboard.js`, `site/index.html`, `site/assets/css/dashboard.css`: a "Playoff picture" section on This Week, between the matchups and the standings. It has one card per team still alive, listing its conditions joined by "or" (long shots in a muted line), and one line each for who's in and who's out. It appears only while the latest dive has a `clinch` section, so it disappears once week 14's dive is built on Tuesday 2026-12-15.
- `README.md`: add the section to the This Week row and to what the Tuesday job builds.
- `site/assets/data/dives/2026_w13.json` and `index.json`: built locally with the new code if the scheduled Tuesday run hasn't already built week 13 with it.

## Order of work

1. `clinch_scenarios()` in `weekly_dive.py`. Verified by: `python3 weekly_dive.py --league 1257482235834028032 --out <scratch> --week 13 --odds` (2025, which had the same 14-week season) builds with every check passing. A default run on 2026 builds week 13 with Mike's and Casey's conditions matching the screenshot, and the sim-vs-logic check passes for all 14 teams.
2. No change elsewhere: week 12's `playoff_odds` rebuilt with the new code matches the old code's, apart from timestamps.
3. Homepage section. Verified by a headless Playwright load of the local site: section present, 4 cards (Nick, Buddy, Mike, Casey), 5 in and 5 out, no page errors beyond the known favicon and current-week 404s, plus a screenshot at desktop and phone widths. A scratch copy pointed at a week 12 dive (no `clinch`) shows no section.
4. README, then commit plan, code and data together.

## Verification

- `cd data-extraction && python3 weekly_dive.py` prints no failed checks and reports clinch scenarios for week 13.
- `python3 weekly_dive.py --all` still passes every built-in check (README's check for changes to this script).
- Headless Playwright on `site/` served by `python3 -m http.server`: no new console errors; screenshots in the scratchpad.

## Risks and open questions

- **Timing.** The Tuesday job builds week 13's dive today or tomorrow (it has run up to 22 hours late). If it runs before this is merged, its dive has no `clinch`, so I rebuild week 13 locally and commit it. If it runs after, it builds the section itself. Either way the section needs to be live before Thursday 2026-12-10's game.
- **Ties.** A tied game or an exact tie on points for is ignored, as Sleeper's screen does.
- **Waivers.** Wednesday's waivers change rosters, which can shift the chances (and so which conditions count as long shots) but never the conditions themselves.
- **Scope.** Seeding (for example, who clinches the 1 seed) and a manager's own line on their profile page are left for later.
- **Decision for Mike:** ship as a PR with a Netlify Deploy Preview for review, or straight to `main`? Either way it needs to be live by Thursday.

## Results (2026-12-08)

Mike chose to ship straight to `main`.

**2026, going into week 14 (live data):** a default `weekly_dive.py` run builds week 13 with 5 clinched (Ryan, Josh, Sam, Gordon, Vince), 5 eliminated (Dakota, Daniel, Robb, Robert, Colin) and 4 alive. Mike's and Casey's five conditions each match Sleeper's screenshot, leads included. Nick: "Win", plus two long shots that came up 0 times in 10,000 simulated weeks ("Mike loses + outscore Mike by 152.73+", "Casey loses + outscore Casey by 120.19+"). Buddy: "Win". The sim-vs-logic check passed for all 14 teams. Every other section of the dive is identical to a build with the old code on the same data.

**Week 12 regression:** rebuilt with `--week 12 --odds`, identical to the old code apart from timestamps, and with no `clinch` (two weeks were left). `--all` on 2026 passes every built-in check.

**2025 dry run (`--league 1257482235834028032 --week 13 --odds`):** that bubble was crowded (four 7-6 teams and three 8-5 teams for six open spots), and it found two problems:
1. The first version used Quine–McCluskey, which lists every condition before shortening them. With 15 questions and a team that's in for most combinations, that ran to millions of conditions, and the run didn't finish in two minutes. It now uses a recursive split on one question at a time over truth tables (`prime_implicants`), which only ever builds the shortest conditions. On 400 random functions it gave exactly the same conditions as Quine–McCluskey. 2025 now builds in under 3 seconds of CPU, and 2026 gives the same conditions as before. A team with more than 18 questions skips the section rather than stall the Tuesday job.
2. The cards' records came from Sleeper's current rosters, which for a past season are the final records (Daniel showed 9-5 when he was 8-5 going into week 14). Records now come from the same standings the logic uses.

**2025 checked against what really happened in week 14:** for each of the 7 alive teams, at least one of its conditions came true exactly when it made the field (6 in, Mike out). The 2 clinched teams made it, the 5 eliminated didn't, and the resulting field is exactly the 8 teams in Sleeper's 2025 bracket.

**Homepage (headless Chrome, 1400 and 390 px wide):** with the week 13 dive, the section shows 4 cards and the clinched and eliminated lines. With the committed week 12 dive, there's no section. The only failed request is `weeks/2026_w14.json`, the expected 404 before Thursday's lock. Recaps, Season, Forecasts and two profiles load the new week 13 dive with no errors.

**Watch live:** the scheduled Tuesday run will rebuild week 13 with the same code, so the conditions stay the same and the chances move with Wednesday's waivers and new projections. The section disappears when week 14's dive is built (Tuesday 2026-12-15).

## Follow-up: tied games (2026-12-08)

Nick pointed out in the league chat that a tie with Buddy also gets him in, and the card said only "Win". He's right. A tie leaves Buddy at 6-7-1, below all three 7-6 teams, and no one else can reach 7 wins. A check of every result in the other 6 games (each a win, loss or tie, with Nick losing every points tiebreak) never put him lower than 8th, whether a tie counts as half a win or not at all. Mike asked to fix the cards and push.

- `weekly_dive.py`: a tied game counts as half a win for each side, as `playoff_odds()` already does. The conditions are still found over wins and losses only. Then each game a condition names gets checked: if a tie in that game, with the rest of the condition, always puts the team in (or can't happen), and can happen at all, that question is marked `or_tie`. A condition naming two games is widened one game at a time, and each step checks every mix of stated results and ties. Ties in games a condition doesn't name, and exact ties in total points, are still ignored.
- `dashboard.js`: `or_tie` reads "Win or tie", "Lose or tie", or "Buddy doesn't beat Nick". The note says a tied game counts as half a win.
- Verified by: rebuilding week 13 on live data with every built-in check passing; Nick's, Mike's and Casey's "Win" become "Win or tie"; Mike's and Casey's "Buddy loses" becomes "Buddy doesn't beat Nick"; Buddy's "Win" stays as it is; the 2025 dry run and `--all` still pass; a headless load of the homepage.
