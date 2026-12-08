/* Home dashboard.

   Live data (scores, records) comes from the Sleeper API in the browser.
   Predictions come from the weekly snapshots in assets/data/weeks/, written
   by data-extraction/week_report.py each Wednesday night or Thursday. A snapshot is never
   rewritten after the week is played, so the Forecasts page grades what we
   actually said beforehand. */

const API = 'https://api.sleeper.app/v1';
const LEAGUE_ID = '1389689478104231936';
const NAMES = {
	rpthorp: 'Ryan', robertwneal2: 'Robert', robbbbbbbb: 'Robb', fishy11: 'Vince',
	dakodiacbear: 'Dakota', spaceman917: 'Nick', sambam805: 'Sam', mikeion: 'Mike',
	caseyforeverunclean: 'Casey', gordonulus: 'Gordon', captainbigcup: 'Colin',
	bigdog11: 'Daniel', otterboi: 'Josh', buddygalletti: 'Buddy', elliottkaser: 'Elliott'
};
const DEFAULT_AVATAR = 'https://sleepercdn.com/images/v2/icons/player_default.webp';

let league, users, rosters, nflState, latestReport;
let playoffOdds = null;   // username -> playoff chance or In/Out, from the latest dive (assets/js/dive.js builds the full table on season.html)
let brackets = null;      // Sleeper's winners and losers brackets, fetched the first time a playoff week is shown
let inSeason = true;
let currentWeek = 1;
let selectedWeek = 1;
const snapshotCache = {};
const matchupCache = {};

const fmt1 = (x) => Number(x).toFixed(1);
const pct = (p) => `${Math.round(p * 100)}%`;

async function getJSON(url) {
	const res = await fetch(url);
	if (!res.ok) throw new Error(`${res.status} ${url}`);
	return res.json();
}

async function snapshot(week) {
	if (!(week in snapshotCache)) {
		try {
			snapshotCache[week] = await getJSON(`assets/data/weeks/${league.season}_w${String(week).padStart(2, '0')}.json`);
		} catch (e) {
			snapshotCache[week] = null;
		}
	}
	return snapshotCache[week];
}

async function matchups(week) {
	// Past weeks are final; the current week changes while games are on
	if (!(week in matchupCache) || week >= currentWeek) {
		matchupCache[week] = await getJSON(`${API}/league/${LEAGUE_ID}/matchups/${week}`);
	}
	return matchupCache[week];
}

function teamInfo(rosterId) {
	const roster = rosters.find(r => r.roster_id === rosterId);
	const user = users.find(u => u.user_id === roster?.owner_id) || {};
	const handle = (user.display_name || 'unknown').toLowerCase();
	const s = roster?.settings || {};
	return {
		rosterId,
		username: handle,
		name: NAMES[handle] || user.display_name || 'Unknown',
		team: user.metadata?.team_name || user.display_name || 'Unknown',
		avatar: user.avatar ? `https://sleepercdn.com/avatars/thumbs/${user.avatar}` : DEFAULT_AVATAR,
		wins: s.wins || 0, losses: s.losses || 0, ties: s.ties || 0,
		pf: (s.fpts || 0) + (s.fpts_decimal || 0) / 100,
		pa: (s.fpts_against || 0) + (s.fpts_against_decimal || 0) / 100
	};
}

const oddsText = (p) => (p >= 0.995 ? '99%+' : p > 0 && p < 0.01 ? '<1%' : pct(p));
const record = (t) => `${t.wins}-${t.losses}${t.ties ? '-' + t.ties : ''}`;
const ordinal = (n) => `${n}${n % 10 === 1 && n !== 11 ? 'st' : n % 10 === 2 && n !== 12 ? 'nd' : n % 10 === 3 && n !== 13 ? 'rd' : 'th'}`;
const playoffStart = () => league.settings?.playoff_week_start || 15;

async function gameLabels(week) {
	// What each playoff-week game is, from Sleeper's brackets. Keyed by the two roster ids, low-high.
	if (week < playoffStart()) return {};
	if (!brackets) {
		const [w, l] = await Promise.all([
			getJSON(`${API}/league/${LEAGUE_ID}/winners_bracket`).catch(() => []),
			getJSON(`${API}/league/${LEAGUE_ID}/losers_bracket`).catch(() => [])
		]);
		brackets = { winners: w || [], losers: l || [] };
	}
	const r = week - playoffStart() + 1;
	const rounds = Math.max(...brackets.winners.map(m => m.r), 1);
	const key = (a, b) => [a, b].sort((x, y) => x - y).join('-');
	const labels = {};
	brackets.winners.filter(m => m.r === r && m.t1 && m.t2).forEach(m => {
		const fromWinners = r === 1 || m.t1_from?.w;
		labels[key(m.t1, m.t2)] = m.p === 1 ? 'Championship' : m.p ? `${ordinal(m.p)} place game`
			: !fromWinners ? 'Placement game' : rounds - r === 1 ? 'Semifinal' : rounds - r === 2 ? 'Quarterfinal' : 'Playoffs';
	});
	// In the losers bracket the team that loses moves on; whoever loses the last game takes the Sacko
	brackets.losers.filter(m => m.r === r && m.t1 && m.t2).forEach(m => {
		labels[key(m.t1, m.t2)] = m.p === 1 ? 'Sacko game' : 'Sacko bracket';
	});
	return labels;
}

async function init() {
	[league, users, rosters, nflState] = await Promise.all([
		getJSON(`${API}/league/${LEAGUE_ID}`),
		getJSON(`${API}/league/${LEAGUE_ID}/users`),
		getJSON(`${API}/league/${LEAGUE_ID}/rosters`),
		getJSON(`${API}/state/nfl`)
	]);
	try { latestReport = await getJSON('assets/data/week_report.json'); } catch (e) { latestReport = null; }

	// The last fantasy week is the championship. After it (week 18, or once Sleeper marks the
	// league complete) the page stays on the championship week.
	const lastWeek = playoffStart() + Math.ceil(Math.log2(league.settings?.playoff_teams || 8)) - 1;
	inSeason = nflState.season === league.season && nflState.season_type === 'regular' &&
		league.status !== 'complete' && nflState.week <= lastWeek;
	currentWeek = inSeason ? Math.max(1, nflState.week) : lastWeek;
	selectedWeek = currentWeek;

	document.getElementById('league-name').textContent = league.name;
	document.getElementById('league-subtitle').textContent =
		`${league.season} · ${league.total_rosters} teams · half PPR · ` +
		(!inSeason ? 'Season complete' : currentWeek >= playoffStart() ? `Week ${currentWeek} · playoffs` : `Week ${currentWeek}`);

	const select = document.getElementById('week-select');
	select.innerHTML = Array.from({ length: currentWeek }, (_, i) => i + 1)
		.map(w => `<option value="${w}">Week ${w}</option>`).join('');
	select.value = selectedWeek;
	select.addEventListener('change', () => showWeek(parseInt(select.value)));
	document.getElementById('week-prev').addEventListener('click', () => showWeek(selectedWeek - 1));
	document.getElementById('week-next').addEventListener('click', () => showWeek(selectedWeek + 1));

	renderStandings();
	loadPlayoffOdds();
	await showWeek(selectedWeek);
	renderPower();
}

async function showWeek(week) {
	if (week < 1 || week > currentWeek) return;
	selectedWeek = week;
	document.getElementById('week-select').value = week;
	document.getElementById('week-prev').disabled = week === 1;
	document.getElementById('week-next').disabled = week === currentWeek;
	document.getElementById('week-title').textContent = `Week ${week}${week === currentWeek ? '' : ' (final)'}`;

	const [allGames, snap, labels] = await Promise.all([matchups(week), snapshot(week), gameLabels(week)]);
	// In playoff weeks, teams with a bye or out of both brackets have no matchup id
	const games = allGames.filter(g => g.matchup_id);
	const idle = allGames.filter(g => !g.matchup_id).map(g => teamInfo(g.roster_id).name);
	const played = games.some(g => g.points > 0);
	const final = week < currentWeek || (played && !inSeason);
	const note = document.getElementById('week-note');
	if (snap) {
		note.textContent = `Projections locked ${snap.generated.replace('T', ' ')} from each manager's starters. ` +
			(played ? (final ? 'Graded against the final scores.' : 'Scores update live.') : 'Nothing has kicked off yet.');
	} else {
		note.textContent = week !== currentWeek || !inSeason ? 'No forecast was locked for this week.'
			: played ? `Week ${week}'s forecast hasn't been locked yet. Win chances appear once the weekly lock runs.`
			: `Win chances for week ${week} appear once its forecast is locked, between Wednesday night and Thursday.`;
	}

	const byId = {};
	games.forEach(g => { byId[g.roster_id] = g; });
	const pairs = {};
	games.forEach(g => { (pairs[g.matchup_id] = pairs[g.matchup_id] || []).push(g); });
	const snapBy = {};
	(snap?.managers || []).forEach(m => { snapBy[m.roster_id] = m; });

	const cards = Object.values(pairs).filter(p => p.length === 2).map(([ga, gb]) => {
		const a = teamInfo(ga.roster_id), b = teamInfo(gb.roster_id);
		const sa = snapBy[ga.roster_id], sb = snapBy[gb.roster_id];
		const pa = sa ? sa.win_prob : null;
		const aWon = played && ga.points > gb.points, bWon = played && gb.points > ga.points;
		let verdict = '';
		if (played && pa !== null) {
			const favA = pa >= 0.5;
			const favWon = (favA && aWon) || (!favA && bWon);
			const conf = Math.max(pa, 1 - pa);
			const inA = ga.points >= sa.p10 && ga.points <= sa.p90, inB = gb.points >= sb.p10 && gb.points <= sb.p90;
			verdict = `<div class="verdict ${favWon ? 'hit' : 'miss'}">` +
				(final ? (favWon ? `Favorite won (${pct(conf)}).` : `Upset: the ${pct(conf)} favorite lost.`) : `Favorite ${favWon ? 'leading' : 'trailing'}.`) +
				` Scores ${inA && inB ? 'both inside' : inA || inB ? 'one inside' : 'both outside'} the 80% bands.</div>`;
		}
		const probBar = pa === null ? '' :
			`<div class="prob-bar"><div class="fill" style="width:${Math.round(pa * 100)}%"></div>` +
			`<span class="label left">${pct(pa)}</span><span class="label right">${pct(1 - pa)}</span></div>` +
			`<div class="detail"><span>proj ${fmt1(sa.p50)} · ${fmt1(sa.p10)}–${fmt1(sa.p90)}</span><span>${fmt1(sb.p10)}–${fmt1(sb.p90)} · proj ${fmt1(sb.p50)}</span></div>`;
		const score = played
			? `${fmt1(ga.points)} – ${fmt1(gb.points)}<small>${final ? 'final' : 'live'}</small>`
			: `<small>vs</small>`;
		const label = labels[[ga.roster_id, gb.roster_id].sort((x, y) => x - y).join('-')];
		return `<div class="matchup-card">
			${label ? `<div class="game-label${label === 'Championship' ? ' title-game' : ''}">${label}</div>` : ''}
			<div class="teams">
				<div class="team ${aWon ? 'winner' : ''}"><img src="${a.avatar}" alt=""><div class="who"><strong>${a.name}</strong><small>${a.team} · ${record(a)}</small></div></div>
				<div class="score">${score}</div>
				<div class="team right ${bWon ? 'winner' : ''}"><img src="${b.avatar}" alt=""><div class="who"><strong>${b.name}</strong><small>${b.team} · ${record(b)}</small></div></div>
			</div>
			${probBar}${verdict}
		</div>`;
	});
	document.getElementById('matchup-grid').innerHTML = (cards.join('') || '<p>No matchups for this week.</p>') +
		(idle.length && games.length ? `<p class="week-note idle-note">No game this week: ${idle.join(', ')}.</p>` : '');
}

async function loadPlayoffOdds() {
	try {
		const index = await getJSON('assets/data/dives/index.json');
		const dive = await getJSON(`assets/data/dives/${index.season}_w${String(index.latest).padStart(2, '0')}.json`);
		if (dive.league_id !== LEAGUE_ID || !dive.playoff_odds) return;
		// once the regular season is over, the field is set: say In or Out rather than 99%+ or 0%
		const settled = dive.week >= dive.regular_season_weeks;
		// with one week left the dive knows exactly who has clinched or been eliminated (weekly_dive.py, clinch_scenarios)
		const known = (u) => dive.clinch?.clinched.includes(u) ? 'Clinched' : dive.clinch?.eliminated.includes(u) ? 'Out' : null;
		playoffOdds = Object.fromEntries(dive.playoff_odds.teams.map(t =>
			[t.username, settled ? (t.p_playoffs > 0.5 ? 'In' : 'Out') : known(t.username) || oddsText(t.p_playoffs)]));
		renderStandings();
		if (dive.clinch && inSeason && currentWeek === dive.clinch.week) renderClinch(dive);
	} catch (e) {
		// no dive yet: the standings simply go without the odds column
	}
}

function renderClinch(dive) {
	// What each team still alive needs in the last regular-season week, worked out by
	// data-extraction/weekly_dive.py (clinch_scenarios). Any one line on a card is enough.
	const C = dive.clinch;
	const esc = (x) => String(x ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
	const m = (u) => { const r = dive.managers[u] || { name: u, team: '' }; return { ...r, name: esc(r.name), team: esc(r.team) }; };
	const need = (c) => {
		// or_tie: a tie in that game does the job too
		if (c.type === 'win') return c.or_tie ? 'Win or tie' : 'Win';
		if (c.type === 'loss') return c.or_tie ? 'Lose or tie' : 'Lose';
		if (c.type === 'loses') return c.or_tie ? `${m(c.team).name} doesn't beat ${m(c.to).name}` : `${m(c.team).name} loses`;
		if (c.type === 'ahead') return c.lead > 0
			? `Stay ahead of ${m(c.of).name} in total points (lead ${c.lead.toFixed(2)})`
			: `Outscore ${m(c.of).name} by ${(0.01 - c.lead).toFixed(2)}+ this week`;
		return `Finish behind ${m(c.of).name} in total points`;
	};
	// how often a line happened in the simulated week; the lines overlap, so they don't add up
	const share = (p) => p >= 0.995 ? '99%+' : p >= 0.01 ? `${Math.round(p * 100)}%` : p >= 0.001 ? `${(p * 100).toFixed(1)}%` : '<0.1%';
	const way = (w) => `<li><span class="txt">${w.needs.map(need).join(' <span class="and">+</span> ')}</span><span class="p">${share(w.p)}</span></li>`;
	const overall = Object.fromEntries(dive.playoff_odds.teams.map(t => [t.username, t.p_playoffs]));
	const avatar = (u) => esc(m(u).avatar || DEFAULT_AVATAR);
	const cards = C.teams.map(t => `<div class="clinch-card">
		<div class="clinch-head"><img src="${avatar(t.username)}" alt=""><div class="who"><strong>${m(t.username).name}</strong><small>${m(t.username).team} · ${t.record}</small></div>
			${t.username in overall ? `<div class="clinch-odds"><strong>${oddsText(overall[t.username])}</strong><small>to make it</small></div>` : ''}</div>
		${t.ways.length ? `<div class="clinch-label">In with any one of these</div><ul class="clinch-ways">${t.ways.map(way).join('')}</ul>` : ''}
		${t.long_shots.length ? `<div class="clinch-label">${t.ways.length ? 'Or a long shot' : 'In only with a long shot'}</div><ul class="clinch-ways long-shots">${t.long_shots.map(way).join('')}</ul>` : ''}
	</div>`);
	const names = (list) => list.map(u => m(u).name).join(', ') || 'nobody yet';
	document.getElementById('clinch-title').textContent = `Playoff picture going into week ${C.week}`;
	document.getElementById('clinch-note').innerHTML =
		`Week ${C.week} is the last week of the regular season. The top ${C.spots} make the playoffs, a tied game counts as half a win, and ties on wins go to total points. ` +
		`A team below is in if any one line on its card happens. The lines themselves are certain; the percentages are how often each one happened in ` +
		`${C.sims.toLocaleString()} simulated week ${C.week}s <a class="tag-forecast mini" href="forecasts.html" title="From the playoff-odds simulation">F</a>. ` +
		`The lines overlap, so they don't add up to the team's chance in the corner. Long shots happened less than 1 in ${Math.round(1 / C.long_shot).toLocaleString()} times.`;
	document.getElementById('clinch-grid').innerHTML = cards.join('');
	document.getElementById('clinch-settled').innerHTML =
		`<strong>Clinched:</strong> ${names(C.clinched)}. <strong>Eliminated:</strong> ${names(C.eliminated)}.`;
	document.getElementById('clinch-section').style.display = '';
}

function renderStandings() {
	const teams = rosters.map(r => teamInfo(r.roster_id))
		.sort((x, y) => (y.wins - x.wins) || (y.pf - x.pf));
	document.querySelector('#standings-table tbody').innerHTML = teams.map((t, i) =>
		`<tr><td>${i + 1}</td><td><a href="user.html?username=${encodeURIComponent(t.username)}">${t.name}</a> <small style="color:#7a7b85">${t.team}</small></td>` +
		`<td>${record(t)}</td><td>${fmt1(t.pf)}</td><td>${fmt1(t.pa)}</td>` +
		`<td>${playoffOdds && t.username in playoffOdds ? playoffOdds[t.username] : ''}</td></tr>`).join('');
}

function renderPower() {
	// Blend of realized points per game and this week's projected median.
	// Before any games are played it is projection alone.
	const snapBy = {};
	(latestReport?.managers || []).forEach(m => { snapBy[m.roster_id] = m; });
	const rows = rosters.map(r => {
		const t = teamInfo(r.roster_id);
		const games = t.wins + t.losses + t.ties;
		const ppg = games ? t.pf / games : null;
		const proj = snapBy[r.roster_id]?.p50 ?? null;
		const w = Math.min(games, 6) / 6;   // realized play earns weight over six weeks
		const score = ppg === null ? proj : proj === null ? ppg : w * ppg + (1 - w) * proj;
		return { t, ppg, proj, score };
	}).filter(r => r.score !== null).sort((x, y) => y.score - x.score);
	document.querySelector('#power-table tbody').innerHTML = rows.map((r, i) =>
		`<tr><td>${i + 1}</td><td>${r.t.name}</td><td>${r.ppg === null ? '—' : fmt1(r.ppg)}</td>` +
		`<td>${r.proj === null ? '—' : fmt1(r.proj)}</td><td>${fmt1(r.score)}</td></tr>`).join('');
}


document.addEventListener('DOMContentLoaded', () => { init().catch(e => {
	console.error(e);
	document.getElementById('matchup-grid').innerHTML = `<p>Could not load league data: ${e.message}</p>`;
}); });
