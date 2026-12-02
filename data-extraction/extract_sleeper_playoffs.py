#!/usr/bin/env python3
"""Record each Sleeper season's final places (champion through 8th, and the Sacko).

Writes site/assets/data/sleeper_playoff_results.json, which the Season and
History pages read. The weekly GitHub Action runs this, so the current season
appears on its own once Sleeper marks the league complete.

Winners and losers come from the actual matchup scores, not the bracket's
w/l fields. In the losers bracket the team that loses moves on, so the loser
of its final (p=1) takes the Sacko.

A season counts only once its league is complete. Before that, the
championship game can already have both teams and no points, and a 0-0 game
would name a champion.
"""
import json
from pathlib import Path

from draft_report import HISTORY, LEAGUE_ID, fetch

API = "https://api.sleeper.app/v1"
OUT = Path(__file__).parent.parent / "site" / "assets" / "data" / "sleeper_playoff_results.json"
PLACES = {1: ("champion", "runner_up"), 3: ("third_place", "fourth_place"),
          5: ("fifth_place", "sixth_place"), 7: ("seventh_place", "eighth_place")}


def parse_playoff_bracket(league_id, league):
    year = int(league["season"])
    start = league["settings"].get("playoff_week_start", 15)
    owner = {r["roster_id"]: r["owner_id"] for r in fetch(f"{API}/league/{league_id}/rosters")}
    usernames, scores = {}, {}

    def username(roster_id):
        uid = owner.get(roster_id)
        if uid and uid not in usernames:
            usernames[uid] = (fetch(f"{API}/user/{uid}") or {}).get("username")
        return usernames.get(uid)

    def winner_loser(m):
        week = start + m["r"] - 1
        if week not in scores:
            scores[week] = {x["roster_id"]: x.get("points") or 0 for x in fetch(f"{API}/league/{league_id}/matchups/{week}")}
        a, b = m["t1"], m["t2"]
        return (a, b) if scores[week].get(a, 0) > scores[week].get(b, 0) else (b, a)

    results = {"year": year, **{k: None for pair in PLACES.values() for k in pair}, "sacko": None}
    for m in fetch(f"{API}/league/{league_id}/winners_bracket") or []:
        if m.get("p") in PLACES and m.get("t1") and m.get("t2"):
            w, l = winner_loser(m)
            win_key, lose_key = PLACES[m["p"]]
            results[win_key], results[lose_key] = username(w), username(l)
            print(f"    {win_key} (week {start + m['r'] - 1}): {results[win_key]} beat {results[lose_key]}")
    for m in fetch(f"{API}/league/{league_id}/losers_bracket") or []:
        if m.get("p") == 1 and m.get("t1") and m.get("t2"):
            _, l = winner_loser(m)
            results["sacko"] = username(l)
            print(f"    sacko (week {start + m['r'] - 1}): {results['sacko']}")

    if not results["champion"] or not results["runner_up"]:
        print("  could not identify the champion and runner-up")
        return None
    return results


def main():
    league_ids = [ids[0] for _, ids in sorted(HISTORY.items())] + [LEAGUE_ID]
    playoff_results = []
    for league_id in league_ids:
        league = fetch(f"{API}/league/{league_id}")
        print(f"{league['season']} (league {league_id}, {league['status']})")
        if league["status"] != "complete":
            print("  not finished yet")
            continue
        result = parse_playoff_bracket(league_id, league)
        if result:
            playoff_results.append(result)
    OUT.write_text(json.dumps(playoff_results, indent=2) + "\n")
    print(f"{len(playoff_results)} seasons -> {OUT}")


if __name__ == "__main__":
    main()
