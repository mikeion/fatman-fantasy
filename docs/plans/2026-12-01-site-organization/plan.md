# Site organization

## Intent

The site grew a page at a time. The weekly deep dive put season-to-date content (luck, playoff odds, season charts, best pickups, the forecast record) under a week picker, so "Week 6" in effect meant "the season through week 6". Standings, power rankings and the forecast record each appear in two places, profiles are only reachable from links inside tables, and the nav labels don't say what's on each page. Mike approved this layout on 2026-12-01: each page answers one question, each number lives in one place and other pages link to it. Builds on `docs/plans/2026-12-01-weekly-deep-dive/plan.md`.

| Page | Question | Contents after this change |
|---|---|---|
| This Week (`index.html`) | What's happening right now? | Live matchups with win probabilities; standings with a playoff-odds column; the four forecast tiles, linking to the full record on Season |
| Recaps (`weekly.html`) | What happened in week N? | Highs, lows, closest game (existing); each game's forecast against its result with upsets; top 3 starters per team; pickup of the week; points left on the bench |
| Season (`season.html`) | How's the season going? | Existing sections, plus for the current season: playoff and title odds, luck, who each team relied on, league top 20 starters, best pickups, and the forecast record with calibration at the bottom |
| Managers (`user.html`) | How's my team doing, and how have I done? | A "2026 so far" section above the existing career history |
| History (`alltime.html`), Draft, Wrapped | unchanged | Renamed in the nav only |

## Files to change

- `data-extraction/weekly_dive.py`: per-team weekly series (score, projection, 80% band, opponent, result) for the profile chart; per-team FAAB spent and starter points from pickups; title odds by simulating the playoff bracket (weeks 15–17) after the regular season; `league_id` in the output so pages can tell which season a dive belongs to.
- `site/assets/js/weekly-dive.js` → `site/assets/js/dive.js`: one script with three renderers (week, season, profile), chosen by which container the page has.
- `site/weekly.html`, `site/season.html`, `site/user.html`: containers and script tags.
- `site/index.html`, `site/assets/js/dashboard.js`: playoff-odds column in standings; a link from the forecast tiles to Season.
- Nav in every page (`index`, `season`, `weekly`, `alltime`, `user`, `draft-report`, `draft`, `wrapped`): This Week · Recaps · Season · Managers · History · Draft · Wrapped. Managers links to `user.html`, which already shows a manager picker when no username is given.
- `site/assets/css/dashboard.css`: styles for the new sections.
- `README.md`, `writeups/README.md`: page names and where things live.

## Order of work

1. **Data.** Extend `weekly_dive.py` and rebuild weeks 1–12. Verified by: existing checks pass; title-odds checks pass (each round's probabilities sum to the number of teams left: 8, 4, 2, 1); per-team weekly series match the snapshots and scores.
2. **Split.** Recaps keeps week-only content; Season gets the season sections, shown only when the season picker is on the current season. Verified by: headless load of both pages, the season sections hidden after picking 2025.
3. **Profiles.** "2026 so far" on `user.html?username=...`. Verified by: headless load for three managers, numbers matching the luck and odds tables.
4. **Home and nav.** Verified by: headless load of every page with no page errors; nav labels identical on every page.
5. **Push** to the open PR's branch; Mike and Gordon review on the Deploy Preview; merge when they're happy.

## Verification

- `cd data-extraction && python3 weekly_dive.py --all`: every arithmetic check passes, including the new ones.
- Headless loads (no screenshots; headless Chrome produces no frames in this environment): no page errors; expected sections present; charts drawn (checked via `Chart.getChart`).
- `node data-extraction/test_draft_model.js` prints `ALL CHECKS PASSED`.

## Risks and open questions

- **Title odds** simulate playoff weeks with each team's best lineup by Sleeper's projections for those weeks and today's rosters, like the regular-season odds. The bracket is fixed (1v8, 4v5, 3v6, 2v7; winners of games 1–2 and 3–4 meet; no reseeding), checked against Sleeper's `winners_bracket`: its current first round matches our seeding by wins then points for exactly.
- **Past seasons** on Season and on profiles have no dives, so the new sections hide for them.
- **The Wrapped page** stays the 2025 Wrapped; a 2026 Wrapped is a separate job after the championship.

## Status (2026-12-01, built)

- **Data:** title odds run through Sleeper's bracket for weeks 15–17. Each round's probabilities sum to 4, 2 and 1; seeding by wins then points for matches Sleeper's current first round exactly. Per-manager weekly series and FAAB are in each dive; FAAB spent equals Sleeper's `waiver_budget_used` for all 14 teams.
- **Split:** Recaps shows only that week. Season shows odds, luck, starter charts, best pickups and the forecast record for the current season, hidden after picking another year and shown again on returning.
- **Profiles:** "2026 so far" renders for any current manager. `user.html` with no username used to print an error; it is now the Managers page, listing this season's managers in standings order.
- **Home and nav:** standings carry a playoff-odds column; the scorecard links to Season; the same nav (This Week, Recaps, Season, Managers, History, Draft, Wrapped) is on every page that had one.
- **Added during the build, at Mike's request:** chart labels and badges show the draft slot (round.pick) or how and when a player was picked up.
- **Bug found by Mike and fixed:** Season's FAAB table counted failed waiver bids as pickups, so Claims and Pickups always matched. Pickups now count only completed claims, matching Sleeper (for example 29 claims and 14 won for CaptainBigCup).
- **Checks:** headless loads of every page show the expected sections and no page errors, except `draft.html`'s existing `$(...).scrolly is not a function`. No screenshots, for the reason above.

## Addendum: Findings page and writeups cleanup (2026-12-01)

Mike approved: a Findings page (`site/findings.html`, in the nav after History) with four plain-language findings from the writeups, each with its number, caveat and a link to the PDF; and removing `writeups/skill_ceiling`, the single-league first draft that `good_manager` replaces. Every number on the page was checked against its `.tex` source. The refresh with 2026 data waits for the championship and is tracked as a GitHub issue.

## Addendum: separate analysis from prediction (2026-12-01)

Mike approved: one page for each kind of question. Analysis (what happened and why) stays on Recaps, Season, Managers, History and Findings. Prediction (what will happen, and how good the forecasts have been) moves to a new Forecasts page (`site/forecasts.html`):

1. **This week:** the locked win probabilities and 80% ranges from `week_report.json`, or a note that the next ones lock Thursday.
2. **Playoff and title odds:** moved from Season.
3. **Week by week:** each week's favorites record, Brier score and band coverage, computed in the page from data the latest dive already carries (no data change).
4. **Season record and calibration:** moved from Season.
5. **How the forecasts work**, with their known limits.
6. **Preseason:** a link to the draft report, which leaves the nav.

Forecast pieces that stay elsewhere get a "Forecast" tag, a timestamp and a link here: Home's win probabilities, odds column and scorecard; Recaps' forecast-against-result table, which loses its grading tiles; profiles, split into "Season so far" and "Outlook"; and Season's luck-vs-forecast column. Nav: This Week · Recaps · Season · Managers · History · Findings · Forecasts · Wrapped (Draft Board stays on `draft.html`).

Also: pin Chart.js to 4.6.2 (the version the unpinned pages load today, so nothing changes) and the annotation plugin to 3.1.0. Wrapped stays on the 4.4.1 it was built with.

Verified by: headless loads of every page with no new errors; the Forecasts page sections present; Season and Recaps no longer carry odds or grading tiles; `Chart.version` 4.6.2 on charted pages.

Status (2026-12-01): built as above. Forecasts' week-by-week table, computed in the page, matches the grades `weekly_dive.py` saved for every week. The only differences are a hyphen versus an en dash, and week 4's Brier score, 0.221 against 0.222, which are two roundings of the same 0.2215. Findings was rewritten in a plainer, explanatory voice, opening with a short version, at Mike's request.

## Addendum: trim for a public audience (2026-12-01)

Mike approved all five after reviewing what the whole league can see:

1. Removed the two remaining writeups that profile managers by name (`two_ways_to_lose`, `manager_detail`, and `manager_pages.py`, which generated the latter), after `why_we_suck` earlier. Their league-wide findings stay on Findings; the numbers get rebuilt as scripts in the January refresh (issue #2).
2. Replaced full names with first names everywhere in the repo: Robert and Sam (the same people as the Sleeper-era Robert and Sam, which Mike confirmed) and three former members. No name was used as a JSON key, so the replacement could not merge or drop records. The site already showed first names for everyone else.
3. Home: removed the forecast scorecard (now on Forecasts) and the link buttons that duplicated the nav.
4. Season: removed Most Active Managers and Recent Waiver Activity, plus the code that filled them. That code's early return would otherwise have stopped Trades from rendering.
5. Forecasts: log loss, the Wilson interval and the calibration table moved into the collapsed notes.
