#!/usr/bin/env python3
"""Build the weekly deep dive: forecast grading, luck, playoff odds, clinch scenarios and top players.

Run from data-extraction/:

  python3 weekly_dive.py             the latest week with final scores
  python3 weekly_dive.py --week 7    one week
  python3 weekly_dive.py --all       every scored week of the season

Writes site/assets/data/dives/{season}_w{week:02d}.json and dives/index.json,
which weekly.html reads.

Everything comes from the current Sleeper season. The only older data is the
2024-2025 projection residuals the playoff simulation borrows from
draft_report.py, so its spread matches the Thursday snapshots.

Dives are not locked the way snapshots are: rerunning a week picks up stat
corrections. Playoff odds are the exception. They need rosters and projections
as they stand now, so they are only computed for the latest scored week, and
rerunning an older week keeps whatever odds its file already has. With one
regular-season week left, the odds come with clinch scenarios: for each team
still alive, every set of results that guarantees it a playoff spot, noting
where a tie does as well as a win.

Every build checks its own arithmetic and stops if a check fails: league-wide
luck sums to zero, all-play wins sum to n(n-1)/2 each week, each team's
starters add up to its score (and over the season to its points for),
playoff probabilities sum to the number of playoff spots, and in every
simulated last week the clinch scenarios agree with the simulated standings.
"""
import argparse
import collections
import datetime
import itertools
import json
import math
import random
import statistics
import sys
from pathlib import Path

from draft_report import LEAGUE_ID, NAMES, SIMS, fetch, load_residuals, projections, simulate

HERE = Path(__file__).parent
DATA = HERE.parent / "site" / "assets" / "data"
SNAPSHOTS = DATA / "weeks"
DIVES = DATA / "dives"
ARCHIVE = HERE / "output" / "sleeper" / "projections"
API = "https://api.sleeper.app/v1"
TOP_N = 3
CLIP = 0.001          # log loss clips probabilities to [CLIP, 1 - CLIP]
PICKUPS = {"waiver", "free_agent"}
FLEX_ELIGIBLE = {"FLEX": {"RB", "WR", "TE"}, "WRRB_FLEX": {"RB", "WR"}, "REC_FLEX": {"WR", "TE"},
                 "SUPER_FLEX": {"QB", "RB", "WR", "TE"}, "IDP_FLEX": {"DL", "LB", "DB"}}


def say(msg):
    print(msg, file=sys.stderr)


# ---------------------------------------------------------------- season data

class Season:
    """Everything the dive needs from Sleeper, fetched once per run."""

    def __init__(self, league_id=LEAGUE_ID, snapshots=SNAPSHOTS):
        self.league_id = league_id
        self.state = fetch(f"{API}/state/nfl")
        self.league = fetch(f"{API}/league/{league_id}")
        self.season = self.league["season"]
        settings = self.league["settings"]
        self.reg_weeks = settings["playoff_week_start"] - 1
        self.playoff_teams = settings["playoff_teams"]
        self.slots = [s for s in self.league["roster_positions"] if s != "BN"]
        # a finished season (a past league) has all 18 weeks; the current one only up to this week
        last = 18 if self.season != self.state["season"] else max(self.reg_weeks, int(self.state["week"]))
        self.matchups = {w: fetch(f"{API}/league/{league_id}/matchups/{w}") for w in range(1, last + 1)}
        self.transactions = [t for w in range(1, last + 1)
                             for t in fetch(f"{API}/league/{league_id}/transactions/{w}") if t["status"] == "complete"]
        self.rosters = {r["roster_id"]: r for r in fetch(f"{API}/league/{league_id}/rosters")}
        self.bracket = fetch(f"{API}/league/{league_id}/winners_bracket") or []
        users = {u["user_id"]: u for u in fetch(f"{API}/league/{league_id}/users")}
        picks = fetch(f"{API}/draft/{self.league['draft_id']}/picks")
        self.players = fetch(f"{API}/players/nfl")

        self.managers = {}
        for rid, r in self.rosters.items():
            u = users.get(r["owner_id"]) or {}
            uname = (u.get("display_name") or "unknown").lower()
            self.managers[rid] = {
                "username": uname, "name": NAMES.get(uname, u.get("display_name") or "Unknown"),
                "team": (u.get("metadata") or {}).get("team_name") or u.get("display_name"),
                "avatar": f"https://sleepercdn.com/avatars/thumbs/{u['avatar']}" if u.get("avatar") else None}

        self.drafted = {p["player_id"]: {"roster_id": p["roster_id"], "round": p["round"], "pick": p["pick_no"]}
                        for p in picks}
        self.adds = collections.defaultdict(list)
        for t in self.transactions:
            for pid, rid in (t.get("adds") or {}).items():
                bid = (t.get("settings") or {}).get("waiver_bid") if t["type"] == "waiver" else None
                self.adds[(pid, rid)].append((t["leg"], t["status_updated"], t["type"], bid))

        archive = ARCHIVE / f"{self.season}.json"
        self.archive = json.loads(archive.read_text())["rows"] if archive.exists() else {}
        self.snapshots = {}
        for path in snapshots.glob(f"{self.season}_w*.json"):
            snap = json.loads(path.read_text())
            self.snapshots[snap["week"]] = snap

        # points and opponents per scored week
        self.points, self.opponent = {}, {}
        for w, ms in self.matchups.items():
            playing = [m for m in ms if m.get("matchup_id")]
            if len(playing) < 2 or any(not m.get("points") for m in playing):
                continue
            self.points[w] = {m["roster_id"]: m["points"] for m in playing}
            pairs = collections.defaultdict(list)
            for m in playing:
                pairs[m["matchup_id"]].append(m["roster_id"])
            self.opponent[w] = {}
            for a, b in (p for p in pairs.values() if len(p) == 2):
                self.opponent[w][a], self.opponent[w][b] = b, a
        self.scored = sorted(self.points)

    def username(self, rid):
        return self.managers[rid]["username"]

    def position(self, pid):
        return (self.players.get(pid) or {}).get("position") or ("DEF" if pid.isalpha() else "?")

    def player_name(self, pid):
        p = self.players.get(pid) or {}
        return p.get("full_name") or f"{p.get('first_name', '')} {p.get('last_name', '')}".strip() or pid

    def acquisition(self, pid, rid, week):
        """How roster rid came to have pid in a given week: its latest add on or before that week, else the draft."""
        adds = [a for a in self.adds.get((pid, rid), []) if a[0] <= week]
        if adds:
            leg, _ts, how, bid = max(adds)
            return {"how": how, "week": leg, "bid": bid}
        d = self.drafted.get(pid)
        if d and d["roster_id"] == rid:
            return {"how": "drafted", "round": d["round"], "pick": d["pick"]}
        return {"how": "other"}

    def projection(self, pid, rid, week):
        """The Thursday projection of record from the snapshot, else the archived pre-game projection."""
        snap = self.snapshots.get(week)
        if snap:
            for m in snap["managers"]:
                if m["roster_id"] == rid:
                    for p in m["starters"] + m.get("bench", []):
                        if p["id"] == pid:
                            return p["proj"]
        row = self.archive.get(f"{pid}_{week}")
        return row.get("proj_pts") if row else None


# ---------------------------------------------------------------- lineups

def optimal_lineup(pids, position, points, slots):
    """Highest-scoring legal lineup. Single-position slots take the top players at
    that position (any optimum can be rearranged to do so); the flex slots are then
    searched exhaustively over the best remaining candidates."""
    pool = sorted((p for p in pids if points.get(p) is not None), key=lambda p: -points[p])
    used, lineup = set(), []
    for slot in slots:
        if slot in FLEX_ELIGIBLE:
            continue
        pick = next((p for p in pool if p not in used and position(p) == slot), None)
        if pick:
            used.add(pick); lineup.append((pick, slot))
    flex = [s for s in slots if s in FLEX_ELIGIBLE]
    cands = [p for p in pool if p not in used and any(position(p) in FLEX_ELIGIBLE[s] for s in flex)][:len(flex) + 4]
    best, best_total = [], -1.0
    for combo in itertools.permutations(cands + [None] * len(flex), len(flex)):
        if any(p is not None and position(p) not in FLEX_ELIGIBLE[s] for p, s in zip(combo, flex)):
            continue
        if len({p for p in combo if p}) != sum(1 for p in combo if p):
            continue
        total = sum(points[p] for p in combo if p)
        if total > best_total:
            best, best_total = [(p, s) for p, s in zip(combo, flex) if p], total
    return lineup + best


# ---------------------------------------------------------------- sections

def wilson(k, n, z=1.96):
    if not n:
        return None
    p = k / n
    d = 1 + z * z / n
    c = (p + z * z / (2 * n)) / d
    h = z * math.sqrt(p * (1 - p) / n + z * z / (4 * n * n)) / d
    return [round(c - h, 3), round(c + h, 3)]


def grade(S, weeks):
    """Score the locked snapshots for the given weeks. Same definitions as the homepage scorecard."""
    games, fav_wins, brier, logloss, team_weeks, covered, abs_err = 0, 0, 0.0, 0.0, 0, 0, 0.0
    bins = [[0, 0, 0.0] for _ in range(5)]          # favorite probability 0.5-0.6 ... 0.9-1.0: n, wins, sum p
    rows = []
    for w in weeks:
        snap, pts = S.snapshots.get(w), S.points.get(w)
        if not snap or not pts:
            continue
        for m in snap["managers"]:
            if m["roster_id"] in pts:
                team_weeks += 1
                covered += m["p10"] <= pts[m["roster_id"]] <= m["p90"]
                abs_err += abs(pts[m["roster_id"]] - m["p50"])
        by_user = {m["username"]: m for m in snap["managers"]}
        for g in snap["matchups"]:
            a, b = by_user.get(g["a"]), by_user.get(g["b"])
            if not a or not b or a["roster_id"] not in pts or b["roster_id"] not in pts:
                continue
            pa_, pb_ = pts[a["roster_id"]], pts[b["roster_id"]]
            a_won = 1 if pa_ > pb_ else 0
            p = g["p_a"]
            fav_won = (p >= 0.5) == (a_won == 1)
            q = min(max(p, CLIP), 1 - CLIP)
            games += 1
            fav_wins += fav_won
            brier += (p - a_won) ** 2
            logloss -= math.log(q if a_won else 1 - q)
            fp = max(p, 1 - p)
            i = min(int((fp - 0.5) * 10), 4)
            bins[i][0] += 1; bins[i][1] += fav_won; bins[i][2] += fp
            rows.append({"week": w, "a": g["a"], "b": g["b"], "p_a": p, "pts_a": round(pa_, 2), "pts_b": round(pb_, 2),
                         "margin_p10": g["margin_p10"], "margin_p90": g["margin_p90"], "upset": not fav_won})
    if not games:
        return None
    return {
        "games": games, "favorite_wins": fav_wins, "brier": round(brier / games, 4),
        "log_loss": round(logloss / games, 4), "team_weeks": team_weeks, "covered": covered,
        "coverage": round(covered / team_weeks, 3), "coverage_ci": wilson(covered, team_weeks),
        "mean_abs_error": round(abs_err / team_weeks, 2),
        "calibration": [{"lo": 0.5 + i / 10, "hi": 0.6 + i / 10, "n": n, "wins": k,
                         "mean_p": round(s / n, 3) if n else None} for i, (n, k, s) in enumerate(bins)],
        "matchups": rows}


def luck(S, through):
    """Season-to-date record against two baselines: the locked forecasts and the all-play record."""
    weeks = [w for w in S.scored if w <= min(through, S.reg_weeks)]
    rows = {rid: collections.Counter() for rid in S.managers}
    games = 0
    for w in weeks:
        pts, opp = S.points[w], S.opponent[w]
        snap = S.snapshots.get(w)
        win_prob = {m["roster_id"]: m.get("win_prob") for m in snap["managers"]} if snap else {}
        allplay_total = 0.0
        for rid, score in pts.items():
            r = rows[rid]
            others = [x for x in pts if x != rid]
            ap = sum(1.0 if score > pts[x] else 0.5 if score == pts[x] else 0.0 for x in others)
            allplay_total += ap
            r["ap_w"] += ap; r["ap_l"] += len(others) - ap; r["ap_x"] += ap / len(others)
            r["pf"] += score
            if rid not in opp:
                continue
            o = opp[rid]
            res = 1.0 if score > pts[o] else 0.5 if score == pts[o] else 0.0
            r["w"] += res == 1.0; r["l"] += res == 0.0; r["t"] += res == 0.5
            r["pa"] += pts[o]
            if win_prob.get(rid) is not None and win_prob.get(o) is not None:
                r["xw"] += win_prob[rid]; r["w_fc"] += res; r["fc_weeks"] += 1
        n = len(pts)
        assert abs(allplay_total - n * (n - 1) / 2) < 1e-9, f"week {w}: all-play wins {allplay_total} != {n * (n - 1) / 2}"
        games += len(opp) // 2
    out = []
    for rid, r in rows.items():
        out.append({"username": S.username(rid), "wins": int(r["w"]), "losses": int(r["l"]), "ties": int(r["t"]),
                    "expected_wins": round(r["xw"], 2), "forecast_weeks": int(r["fc_weeks"]),
                    "luck_vs_forecast": round(r["w_fc"] - r["xw"], 2),
                    "allplay_wins": r["ap_w"], "allplay_losses": r["ap_l"],
                    "allplay_expected_wins": round(r["ap_x"], 2), "luck_vs_allplay": round(r["w"] + 0.5 * r["t"] - r["ap_x"], 2),
                    "points_for": round(r["pf"], 2), "points_against": round(r["pa"], 2)})
    for key, rank in (("points_for", "pf_rank"), ("points_against", "pa_rank")):
        for i, row in enumerate(sorted(out, key=lambda x: -x[key]), 1):
            row[rank] = i
    total_fc = sum(r["w_fc"] - r["xw"] for r in rows.values())
    total_ap = sum(r["w"] + 0.5 * r["t"] - r["ap_x"] for r in rows.values())
    # snapshots round each side's win probability to 3 decimals, so a game's two sides can sum to 1 +/- 0.001
    assert abs(total_fc) < 0.001 * games + 1e-9, f"luck vs forecast sums to {total_fc}, not 0"
    assert abs(total_ap) < 1e-6, f"luck vs all-play sums to {total_ap}, not 0"
    return {"weeks": weeks, "games": games, "teams": sorted(out, key=lambda x: x["luck_vs_forecast"])}


def bracket_shape(S):
    """Sleeper's winners bracket as (first-round match ids, semifinal match ids, final match id), or None.

    For 8 teams the first round is seeds 1v8, 4v5, 3v6, 2v7 (games 1-4), the
    winners of games 1-2 and 3-4 meet, and those winners play the final."""
    r1 = sorted((m for m in S.bracket if m.get("r") == 1), key=lambda m: m["m"])
    semis = sorted((m for m in S.bracket if m.get("r") == 2 and "w" in (m.get("t1_from") or {})), key=lambda m: m["m"])
    final = [m for m in S.bracket if m.get("r") == 3 and m.get("p") == 1]
    if S.playoff_teams != 8 or len(r1) != 4 or len(semis) != 2 or len(final) != 1:
        return None
    feeds = [(s["t1_from"]["w"], s["t2_from"]["w"]) for s in semis]
    if feeds != [(r1[0]["m"], r1[1]["m"]), (r1[2]["m"], r1[3]["m"])]:
        return None
    return r1, semis, final[0]


SEED_PAIRS = [(1, 8), (4, 5), (3, 6), (2, 7)]   # first-round games 1-4 of Sleeper's 8-team bracket


def playoff_odds(S, after_week, standings):
    """Simulate the rest of the regular season and the playoff bracket from current rosters and Sleeper's projections."""
    remaining = [w for w in range(after_week + 1, S.reg_weeks + 1)]
    shape = bracket_shape(S)
    round_weeks = [S.reg_weeks + 1, S.reg_weeks + 2, S.reg_weeks + 3]
    play_weeks = [w for w in round_weeks if w > after_week] if shape else []
    rng = random.Random(S.season + str(after_week))
    residuals = load_residuals()
    position = S.position
    team_sims = {}
    for w in remaining + play_weeks:
        proj = projections(S.season, w)
        for rid, roster in S.rosters.items():
            pids = roster.get("players") or []
            pts = {pid: (proj.get(pid) or {}).get("pts_half_ppr") or 0.0 for pid in pids}
            lineup = optimal_lineup(pids, position, pts, S.slots)
            positions = {pid: position(pid) for pid, _ in lineup}
            team_sims[(w, rid)] = simulate(lineup, positions, pts, residuals, rng)
    schedule = []
    for w in remaining:
        seen = set()
        for m in S.matchups[w]:
            if m.get("matchup_id") and m["matchup_id"] not in seen:
                pair = [x["roster_id"] for x in S.matchups[w] if x.get("matchup_id") == m["matchup_id"]]
                if len(pair) == 2:
                    schedule.append((w, *pair)); seen.add(m["matchup_id"])
    by_user = {row["username"]: row for row in standings}
    rids = list(S.managers)
    base_w = {rid: by_user[S.username(rid)]["wins"] + 0.5 * by_user[S.username(rid)]["ties"] for rid in rids}
    base_pf = {rid: by_user[S.username(rid)]["points_for"] for rid in rids}
    seeds = {rid: [0] * S.playoff_teams for rid in rids}
    final_wins = {rid: [] for rid in rids}
    went = {stage: collections.Counter() for stage in ("semis", "final", "title")}
    # playoff games already decided as of this week (round r is played in week reg_weeks + r)
    known = {m["m"]: m["w"] for m in S.bracket if m.get("w") and S.reg_weeks + m["r"] <= after_week}

    def game(match, a, b, week, i):
        if match["m"] in known:
            return known[match["m"]]
        return a if team_sims[(week, a)][i] > team_sims[(week, b)][i] else b

    for i in range(SIMS):
        wins, pf = dict(base_w), dict(base_pf)
        for w, a, b in schedule:
            sa, sb = team_sims[(w, a)][i], team_sims[(w, b)][i]
            wins[a if sa > sb else b] += 1
            pf[a] += sa; pf[b] += sb
        order = sorted(rids, key=lambda r: (-wins[r], -pf[r]))
        for seed, rid in enumerate(order[:S.playoff_teams]):
            seeds[rid][seed] += 1
        for rid in rids:
            final_wins[rid].append(wins[rid])
        if shape:
            r1, semis, final = shape
            if after_week >= S.reg_weeks:          # field is set: use Sleeper's actual bracket
                pairs = [(m["t1"], m["t2"]) for m in r1]
            else:
                pairs = [(order[a - 1], order[b - 1]) for a, b in SEED_PAIRS]
            r1_winners = [game(m, a, b, round_weeks[0], i) for m, (a, b) in zip(r1, pairs)]
            finalists = [game(semis[0], r1_winners[0], r1_winners[1], round_weeks[1], i),
                         game(semis[1], r1_winners[2], r1_winners[3], round_weeks[1], i)]
            champ = game(final, finalists[0], finalists[1], round_weeks[2], i)
            went["semis"].update(r1_winners); went["final"].update(finalists); went["title"][champ] += 1
    teams = []
    for rid in rids:
        made = sum(seeds[rid])
        u = by_user[S.username(rid)]
        row = {"username": S.username(rid), "p_playoffs": round(made / SIMS, 4),
               "seed_probs": [round(c / SIMS, 4) for c in seeds[rid]],
               "median_wins": statistics.median(final_wins[rid]),
               "record_now": f"{u['wins']}-{u['losses']}" + (f"-{u['ties']}" if u["ties"] else "")}
        if shape:
            row.update({f"p_{stage}": round(went[stage][rid] / SIMS, 4) for stage in went})
        teams.append(row)
    total = sum(t["p_playoffs"] for t in teams)
    assert abs(total - S.playoff_teams) < 0.01, f"playoff probabilities sum to {total}, not {S.playoff_teams}"
    for k in range(S.playoff_teams):
        col = sum(t["seed_probs"][k] for t in teams)
        assert abs(col - 1) < 0.01, f"seed {k + 1} probabilities sum to {col}, not 1"
    if shape:
        for stage, n in (("semis", 4), ("final", 2), ("title", 1)):
            total = sum(t[f"p_{stage}"] for t in teams)
            assert abs(total - n) < 0.01, f"P({stage}) sums to {total}, not {n}"
    clinch = None
    if len(remaining) == 1:      # the last regular-season week: say exactly what each team needs
        records = {rid: next(t["record_now"] for t in teams if t["username"] == S.username(rid)) for rid in rids}
        clinch = clinch_scenarios(S, remaining[0], base_w, base_pf, records,
                                  [(a, b) for _w, a, b in schedule], team_sims)
    odds = {"after_week": after_week, "remaining_weeks": remaining, "playoff_weeks": play_weeks, "sims": SIMS,
            "playoff_teams": S.playoff_teams, "tiebreak": "wins, then points for", "title_odds": bool(shape),
            "teams": sorted(teams, key=lambda t: (-t["p_playoffs"], -t.get("p_title", 0), -t["seed_probs"][0]))}
    return odds, clinch


LONG_SHOT = 0.001      # a way into the playoffs rarer than this in the simulation is listed as a long shot
MAX_QUESTIONS = 18     # clinch scenarios are skipped if a team's outcome turns on more yes/no questions than this


def cube_table(v, mask, n):
    """Truth table over n yes/no questions of the condition (v, mask): bit m is set when combination m meets it."""
    t = 1
    for i in range(n):
        if mask >> i & 1:
            t |= t << (1 << i)
        elif v >> i & 1:
            t <<= 1 << i
    return t


def prime_implicants(n, on, dc):
    """The shortest conditions that guarantee an outcome.

    There are n yes/no questions; a combination of answers is an n-bit number m.
    `on` and `dc` are truth tables (bit m set) of the combinations with the
    outcome and of those that can't happen. A condition is (answers, mask),
    where mask marks the questions it leaves open. The prime conditions of f
    come from splitting on the last question x: those of f(x=0) and f(x=1)
    together, plus each prime of f(x=0) that f(x=1) doesn't cover, with x = no,
    and likewise with x = yes. Unlike Quine-McCluskey, this never lists the
    longer conditions, which run to millions when a team is nearly in. Conditions
    whose cases are all covered by a single other condition are dropped, so each
    one left adds a way the others miss."""
    memo = {}

    def primes(f, k):
        if f == 0:
            return []
        if f == (1 << (1 << k)) - 1:
            return [(0, (1 << k) - 1)]
        if (f, k) not in memo:
            half, top = 1 << (k - 1), 1 << (k - 1)
            f0, f1 = f & ((1 << half) - 1), f >> half
            memo[(f, k)] = ([(v, m | top) for v, m in primes(f0 & f1, k - 1)] +
                            [(v, m) for v, m in primes(f0, k - 1) if cube_table(v, m, k - 1) & ~f1] +
                            [(v | top, m) for v, m in primes(f1, k - 1) if cube_table(v, m, k - 1) & ~f0])
        return memo[(f, k)]

    found = sorted(primes(on | dc, n), key=lambda t: (-bin(t[1]).count("1"), t))
    cov = [cube_table(v, m, n) & on for v, m in found]
    return [t for i, t in enumerate(found) if cov[i] and not any(
        j != i and cov[i] & ~cov[j] == 0 and (cov[i] != cov[j] or j < i) for j in range(len(found)))]


def clinch_scenarios(S, week, wins, pf, records, games, sims):
    """What each team needs in the last regular-season week to make the playoffs.

    For team t, the yes/no questions that can matter are who wins each game
    involving t or a rival (a team within one win of t), and whether t finishes
    ahead of each rival in total points, the tiebreak. Every combination of
    answers puts t in or out, or can't happen (t can't beat a team it leads in
    points and still finish behind it), and the combinations that put t in
    reduce to the shortest conditions that guarantee a spot. This part is
    exact and uses no forecast. The simulated scores from playoff_odds only
    give each condition its chance, which decides whether it is listed as a
    long shot.

    A tied game counts as half a win for each side, as in playoff_odds. The
    conditions are found over wins and losses only. Then, for each game a
    condition names, if a tie there with the rest of the condition can happen
    and always puts t in, that game is marked or_tie ("Win or tie"). Ties in
    games a condition doesn't name, and exact ties in total points, are ignored.

    Checked against the simulation: in every simulated week, a team's
    conditions say "in" exactly when the simulated final standings put it in."""
    rids = list(S.managers)
    spots = S.playoff_teams
    n_sims = len(sims[(week, rids[0])])
    made = []                               # who gets in, in each simulated week, from the full standings
    for i in range(n_sims):
        w, p = dict(wins), dict(pf)
        for a, b in games:
            sa, sb = sims[(week, a)][i], sims[(week, b)][i]
            w[a if sa > sb else b] += 1
            p[a] += sa; p[b] += sb
        made.append(set(sorted(rids, key=lambda r: (-w[r], -p[r]))[:spots]))

    clinched, eliminated, alive = [], [], []
    for t in sorted(rids, key=lambda r: (-wins[r], -pf[r])):
        rivals = [x for x in rids if x != t and abs(wins[x] - wins[t]) <= 1]
        settled_above = sum(1 for x in rids if x != t and x not in rivals and wins[x] > wins[t])
        rel = [g for g in games if t in g or set(g) & set(rivals)]
        n = len(rel) + len(rivals)
        if n > MAX_QUESTIONS:
            say(f"clinch scenarios skipped: {S.username(t)}'s spot turns on {n} questions")
            return None
        ahead_bit = {x: 1 << (len(rel) + j) for j, x in enumerate(rivals)}

        def outcome(bits, tied=0):
            """'in', 'out' or None (impossible) for one combination of answers.

            Games whose bit is set in tied end level (their answer bit is unused)."""
            winners = {a if bits >> i & 1 else b for i, (a, b) in enumerate(rel) if not tied >> i & 1}
            halves = {x for i, g in enumerate(rel) if tied >> i & 1 for x in g}
            for i, (a, b) in enumerate(rel):
                o = b if a == t else a if b == t else None
                if o in ahead_bit:
                    ahead, lead = bool(bits & ahead_bit[o]), pf[t] - pf[o]
                    if tied >> i & 1:              # a level game leaves the gap in total points as it was
                        if lead and ahead != (lead > 0):
                            return None
                    elif (t in winners and lead >= 0 and not ahead) or (o in winners and lead <= 0 and ahead):
                        return None
            score = lambda x: wins[x] + (x in winners) + 0.5 * (x in halves)
            wt = score(t)
            above = settled_above + sum(1 for x in rivals if score(x) > wt or
                                        (score(x) == wt and not bits & ahead_bit[x]))
            return "in" if above < spots else "out"

        results = [outcome(bits) for bits in range(1 << n)]
        table = lambda r: int("".join("1" if x == r else "0" for x in reversed(results)), 2)
        on, dc = table("in"), table(None)

        # each simulated week as a combination of answers
        sim_bits = []
        for i in range(n_sims):
            bits = sum(1 << j for j, (a, b) in enumerate(rel) if sims[(week, a)][i] > sims[(week, b)][i])
            bits |= sum(b for x, b in ahead_bit.items() if pf[t] + sims[(week, t)][i] > pf[x] + sims[(week, x)][i])
            sim_bits.append(bits)
        for i, bits in enumerate(sim_bits):
            assert results[bits] is not None, f"{S.username(t)}: simulated week {i} is one the clinch logic calls impossible"
            assert (results[bits] == "in") == (t in made[i]), \
                f"{S.username(t)}: clinch logic and simulated standings disagree in week {i}"
        if "out" not in results:
            clinched.append(S.username(t)); continue
        if "in" not in results:
            eliminated.append(S.username(t)); continue

        conditions = prime_implicants(n, on, dc)
        for i, bits in enumerate(sim_bits):
            assert any((bits & ~mask) == v for v, mask in conditions) == (t in made[i]), \
                f"{S.username(t)}: the listed conditions and simulated standings disagree in week {i}"

        level = {}

        def level_table(tied):
            """Truth tables of the combinations that put t in and of those that can't happen, with the games in tied level."""
            if tied not in level:
                res = [outcome(bits, tied) for bits in range(1 << n)]
                level[tied] = tuple(int("".join("1" if x == r else "0" for x in reversed(res)), 2) for r in ("in", None))
            return level[tied]

        def or_tie(v, mask):
            """The games named in condition (v, mask) where a tie does the job too, as a bitmask over rel.

            Games are added one at a time. Each must leave every mix of ties and
            stated results in the games added so far putting t in (or impossible),
            and a tie in it must be able to happen with the rest of the condition."""
            cube, tied = cube_table(v, mask, n), 0
            for i in range(len(rel)):
                if mask >> i & 1:
                    continue
                trial = s = tied | 1 << i
                ok = True
                while s and ok:                    # every subset of trial that ties game i
                    if s >> i & 1:
                        on_s, dc_s = level_table(s)
                        ok = not cube & ~(on_s | dc_s)
                    s = (s - 1) & trial
                if ok and cube & level_table(1 << i)[0]:
                    tied = trial
            return tied

        ways, kinds = [], {"win": 0, "loss": 0, "loses": 1, "ahead": 2}
        for v, mask in conditions:
            needs, tie_ok = [], or_tie(v, mask)
            for i in range(n):
                if mask >> i & 1:
                    continue
                yes = v >> i & 1
                if i < len(rel):
                    a, b = rel[i]
                    winner, loser = (a, b) if yes else (b, a)
                    need = ({"type": "win"} if winner == t else {"type": "loss"} if loser == t else
                            {"type": "loses", "team": S.username(loser), "to": S.username(winner)})
                    if tie_ok >> i & 1:
                        need["or_tie"] = True
                    needs.append(need)
                else:
                    x = rivals[i - len(rel)]
                    needs.append({"type": "ahead" if yes else "behind", "of": S.username(x), "lead": round(pf[t] - pf[x], 2)})
            needs.sort(key=lambda c: kinds.get(c["type"], 3))
            hits = sum(1 for bits in sim_bits if (bits & ~mask) == v)
            ways.append({"needs": needs, "p": round(hits / n_sims, 4)})
        ways.sort(key=lambda w: (len(w["needs"]), min(kinds.get(c["type"], 3) for c in w["needs"]), -w["p"]))
        alive.append({"username": S.username(t), "record": records[t], "points_for": round(pf[t], 2),
                      "ways": [w for w in ways if w["p"] >= LONG_SHOT],
                      "long_shots": [w for w in ways if w["p"] < LONG_SHOT]})
    counts = ", ".join(f"{a['username']} {len(a['ways'])}+{len(a['long_shots'])}" for a in alive)
    say(f"clinch scenarios for week {week}: {len(clinched)} clinched, {len(eliminated)} eliminated, "
        f"{len(alive)} alive (ways in + long shots: {counts})")
    return {"week": week, "spots": spots, "tiebreak": "wins, then total points", "long_shot": LONG_SHOT, "sims": n_sims,
            "clinched": clinched, "eliminated": eliminated, "teams": alive}


def player_row(S, pid, rid, week, pts):
    proj = S.projection(pid, rid, week)
    row = S.archive.get(f"{pid}_{week}") or {}
    return {"id": pid, "name": S.player_name(pid), "pos": S.position(pid),
            "nfl": row.get("team") or (S.players.get(pid) or {}).get("team"),
            "pts": round(pts, 2), "proj": None if proj is None else round(proj, 2),
            "vs_proj": None if proj is None else round(pts - proj, 2), "acq": S.acquisition(pid, rid, week)}


def players(S, week):
    """Top starters per team this week and season to date, with how each was acquired."""
    teams, pickups = [], []
    for m in S.matchups[week]:
        if not m.get("matchup_id"):
            continue
        rid, pp = m["roster_id"], m.get("players_points") or {}
        starters = [p for p in m["starters"] if p and p != "0"]
        starter_sum = sum(m.get("starters_points") or [])
        assert abs(starter_sum - m["points"]) < 0.02, \
            f"week {week} roster {rid}: starters sum to {starter_sum}, score is {m['points']}"
        best = optimal_lineup(m.get("players") or [], S.position, pp, S.slots)
        optimal = sum(pp[p] for p, _ in best)
        rows = [player_row(S, p, rid, week, pp.get(p, 0.0)) for p in starters]
        rows.sort(key=lambda r: -r["pts"])
        teams.append({"username": S.username(rid), "score": round(m["points"], 2), "optimal": round(optimal, 2),
                      "bench_points": round(max(optimal - m["points"], 0.0), 2), "top": rows[:TOP_N]})
        pickups += [dict(r, username=S.username(rid)) for r in rows if r["acq"]["how"] in PICKUPS]

    season = collections.defaultdict(lambda: collections.defaultdict(lambda: {"pts": 0.0, "starts": 0, "last": 0}))
    bench_total = collections.Counter()
    for w in S.scored:
        if w > week:
            continue
        for m in S.matchups[w]:
            if not m.get("matchup_id"):
                continue
            pp = m.get("players_points") or {}
            for p in m["starters"]:
                if p and p != "0":
                    s = season[m["roster_id"]][p]
                    s["pts"] += pp.get(p, 0.0); s["starts"] += 1; s["last"] = w
            best = optimal_lineup(m.get("players") or [], S.position, pp, S.slots)
            bench_total[m["roster_id"]] += max(sum(pp[p] for p, _ in best) - m["points"], 0.0)
    season_teams, all_pickups = [], []
    league = collections.defaultdict(lambda: {"pts": 0.0, "by": []})
    for rid, by_pid in season.items():
        rows = []
        for pid, s in by_pid.items():
            acq = S.acquisition(pid, rid, s["last"])
            rows.append({"id": pid, "name": S.player_name(pid), "pos": S.position(pid), "pts": round(s["pts"], 2),
                         "starts": s["starts"], "acq": acq})
            league[pid]["pts"] += s["pts"]
            league[pid]["by"].append({"username": S.username(rid), "pts": round(s["pts"], 2), "starts": s["starts"], "acq": acq})
        rows.sort(key=lambda r: -r["pts"])
        picks = [r for r in rows if r["acq"]["how"] in PICKUPS]
        all_pickups += [dict(r, username=S.username(rid)) for r in picks]
        season_teams.append({"username": S.username(rid), "starters": rows,
                             "best_pickup": picks[0] if picks else None, "bench_points": round(bench_total[rid], 2)})
    all_pickups.sort(key=lambda r: -r["pts"])
    top_league = sorted(league, key=lambda p: -league[p]["pts"])[:20]
    top20 = [{"id": pid, "name": S.player_name(pid), "pos": S.position(pid), "pts": round(league[pid]["pts"], 2),
              "by": sorted(league[pid]["by"], key=lambda b: -b["pts"])} for pid in top_league]
    return {"week": {"teams": sorted(teams, key=lambda t: -t["score"]),
                     "pickup_of_week": max(pickups, key=lambda r: r["pts"]) if pickups else None},
            "season": {"teams": sorted(season_teams, key=lambda t: t["username"]), "best_pickups": all_pickups[:10],
                       "top_starters": top20}}


def team_profiles(S, week, season_players):
    """Per-manager data for the profile pages: each week's score against its locked
    projection, and what waiver and free-agent pickups cost and returned."""
    spent = collections.Counter()
    for t in S.transactions:
        if t["type"] == "waiver" and t["leg"] <= week:
            for _pid, rid in (t.get("adds") or {}).items():
                spent[rid] += (t.get("settings") or {}).get("waiver_bid") or 0
    starters = {t["username"]: t["starters"] for t in season_players["teams"]}
    out = {}
    for rid in S.managers:
        u = S.username(rid)
        weeks = []
        for w in S.scored:
            pts = S.points[w]
            if w > week or rid not in pts:
                continue
            snap = S.snapshots.get(w)
            m = next((x for x in snap["managers"] if x["roster_id"] == rid), None) if snap else None
            o = S.opponent[w].get(rid)
            weeks.append({"week": w, "score": round(pts[rid], 2),
                          "opponent": S.username(o) if o else None, "opp_score": round(pts[o], 2) if o else None,
                          "result": None if o is None else "W" if pts[rid] > pts[o] else "T" if pts[rid] == pts[o] else "L",
                          "p10": m["p10"] if m else None, "p50": m["p50"] if m else None, "p90": m["p90"] if m else None,
                          "win_prob": m.get("win_prob") if m else None})
        rows = starters.get(u, [])
        out[u] = {"weeks": weeks, "faab_spent": spent[rid],
                  "waiver_points": round(sum(r["pts"] for r in rows if r["acq"]["how"] == "waiver"), 2),
                  "free_agent_points": round(sum(r["pts"] for r in rows if r["acq"]["how"] == "free_agent"), 2)}
    return out


# ---------------------------------------------------------------- build

def playoff_round(S, week):
    """1, 2 or 3 for the winners-bracket rounds (week 15, 16, 17 here); None in the regular season."""
    r = week - S.reg_weeks
    return r if 1 <= r <= 3 else None


def champion(S, week):
    """The title winner once the final has been played by this week, else None."""
    final = [m for m in S.bracket if m.get("r") == 3 and m.get("p") == 1]
    if final and final[0].get("w") and week >= S.reg_weeks + 3:
        return S.username(final[0]["w"])
    return None


def build(S, week, with_odds, out=DIVES):
    path = out / f"{S.season}_w{week:02d}.json"
    lk = luck(S, week)
    odds = clinch = None
    if with_odds and week < S.reg_weeks + 3:       # until the final has been played
        odds, clinch = playoff_odds(S, week, lk["teams"])
    elif path.exists():
        old = json.loads(path.read_text())
        odds, clinch = old.get("playoff_odds"), old.get("clinch")
    pl = players(S, week)
    if week <= S.reg_weeks:
        pf = {t["username"]: t["points_for"] for t in lk["teams"]}
        for t in pl["season"]["teams"]:
            total = sum(r["pts"] for r in t["starters"])
            assert abs(total - pf[t["username"]]) < 0.1, \
                f"{t['username']}: season starter points {total:.2f} != points for {pf[t['username']]:.2f}"
    dive = {"generated": datetime.datetime.now().isoformat(timespec="minutes"),
            "season": S.season, "week": week, "league": S.league["name"], "league_id": S.league_id,
            "regular_season_weeks": S.reg_weeks, "playoff_teams": S.playoff_teams,
            "managers": {m["username"]: m for m in S.managers.values()},
            "grading": {"week": grade(S, [week]), "season": grade(S, [w for w in S.scored if w <= week])},
            "luck": lk, "playoff_odds": odds, "clinch": clinch, "players": pl, "teams": team_profiles(S, week, pl["season"]),
            "playoff_round": playoff_round(S, week), "champion": champion(S, week)}
    out.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(dive, separators=(",", ":")))
    season = dive["grading"]["season"]
    say(f"week {week}: {lk['games']} games graded to date, Brier {season['brier'] if season else '-'}, "
        f"playoff odds {'computed' if odds and with_odds else 'kept' if odds else 'none'} -> {path.name}")


def check_max_points(S, week):
    """Compare our best-lineup totals with Sleeper's own season max points (ppts).

    Ours is the best legal lineup from each team's end-of-week roster. Through
    2026 week 12 it matched Sleeper exactly for 9 of 14 teams and ran 3.8-6.5
    points higher (under 0.5%) for the other 5. Sleeper's rule for those is
    undocumented: neither a greedy flex fill nor excluding late pickups
    reproduces it. A much larger gap would mean something broke."""
    worst, matched = 0.0, 0
    for rid, r in S.rosters.items():
        s = r.get("settings") or {}
        if "ppts" not in s:
            return
        sleeper = s["ppts"] + s.get("ppts_decimal", 0) / 100
        ours = 0.0
        for w in S.scored:
            if w > min(week, S.reg_weeks):
                continue
            m = next(x for x in S.matchups[w] if x["roster_id"] == rid)
            pp = m.get("players_points") or {}
            ours += sum(pp[p] for p, _ in optimal_lineup(m.get("players") or [], S.position, pp, S.slots))
        worst = max(worst, abs(ours - sleeper))
        matched += abs(ours - sleeper) < 0.05
    say(f"max-points check: matches Sleeper's ppts for {matched} of {len(S.rosters)} teams; largest gap {worst:.2f}")


def main():
    ap = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    ap.add_argument("--week", type=int, help="build one week (default: the latest scored week)")
    ap.add_argument("--all", action="store_true", help="build every scored week of the season")
    ap.add_argument("--odds", action="store_true", help="compute playoff odds for --week even if it isn't the latest")
    ap.add_argument("--league", default=LEAGUE_ID, help="Sleeper league id (default: the current season's)")
    ap.add_argument("--out", type=Path, default=DIVES, help="output folder (default: the site's dives folder)")
    ap.add_argument("--snapshots", type=Path, default=SNAPSHOTS,
                    help="folder of locked Thursday forecasts to grade (default: the site's weeks folder)")
    args = ap.parse_args()
    S = Season(args.league, args.snapshots)
    if not S.scored:
        say("no scored weeks yet"); return
    latest = S.scored[-1]
    weeks = S.scored if args.all else [args.week or latest]
    for w in weeks:
        if w not in S.points:
            say(f"week {w} has no final scores yet"); continue
        build(S, w, with_odds=(w == latest or (args.odds and w == args.week)), out=args.out)
    check_max_points(S, latest)
    index = sorted(int(p.stem.split("_w")[1]) for p in args.out.glob(f"{S.season}_w*.json"))
    (args.out / "index.json").write_text(json.dumps({"season": S.season, "weeks": index, "latest": index[-1]}))


if __name__ == "__main__":
    main()
