/* Weekly deep dive: renders assets/data/dives/<season>_w<week>.json, built by
   data-extraction/weekly_dive.py. Every number here is computed in that script;
   this file only formats it. Follows the week chosen in #week-select. */

(function () {
	const root = () => document.getElementById('dive');
	let index = null;
	const cache = {};

	const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
	const pct = (p, d = 0) => `${(p * 100).toFixed(d)}%`;
	const f1 = (x) => Number(x).toFixed(1);
	const f2 = (x) => Number(x).toFixed(2);
	const signed = (x, d = 1) => `${x > 0 ? '+' : x < 0 ? '−' : ''}${Math.abs(x).toFixed(d)}`;
	const tone = (x, eps = 0.25) => (x > eps ? 'pos' : x < -eps ? 'neg' : '');

	const POS_COLORS = { QB: '#e8553e', RB: '#3aa357', WR: '#4a90d9', TE: '#f0a838', K: '#a66bd3', DEF: '#8a8d99' };
	const POS_LEGEND = Object.entries(POS_COLORS).map(([p, c]) => `<span class="swatch" style="background:${c}"></span>${p}`).join(' ');
	const PAGE_BG = '#1c1d26';
	const charts = {};
	let reliedChoice = null;
	const isPickup = (acq) => !!acq && (acq.how === 'waiver' || acq.how === 'free_agent');
	const acqText = (acq) => {
		if (!acq) return '';
		switch (acq.how) {
			case 'waiver': return `waiver claim, $${acq.bid ?? 0}, week ${acq.week}`;
			case 'free_agent': return `free-agent add, week ${acq.week}`;
			case 'trade': return `trade, week ${acq.week}`;
			case 'drafted': return `drafted in round ${acq.round}`;
			default: return 'other';
		}
	};
	const pickupTag = (acq) => (!isPickup(acq) ? '' : acq.how === 'waiver' ? ` · waiver $${acq.bid ?? 0}` : ' · free agent');
	const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;

	async function getJSON(url) {
		const res = await fetch(url);
		if (!res.ok) throw new Error(`${res.status} ${url}`);
		return res.json();
	}

	async function dive(week) {
		if (!(week in cache)) {
			try {
				cache[week] = await getJSON(`assets/data/dives/${index.season}_w${String(week).padStart(2, '0')}.json`);
			} catch (e) {
				cache[week] = null;
			}
		}
		return cache[week];
	}

	function section(id, title, takeaway, body, math) {
		return `<section class="dive-section" id="${id}"><h3>${title}</h3>` +
			(takeaway ? `<p class="takeaway">${takeaway}</p>` : '') + body +
			(math ? `<details class="math"><summary>The math</summary>${math}</details>` : '') + '</section>';
	}

	const tile = (v, l, s) => `<div class="stat-tile"><div class="value">${v}</div><div class="label">${l}</div><div class="sub">${s}</div></div>`;

	function who(d, username) {
		const m = d.managers[username] || {};
		return esc(m.name || username);
	}

	function acqBadge(acq) {
		if (!acq) return '';
		switch (acq.how) {
			case 'drafted': return `<span class="badge drafted" title="Pick ${esc(acq.pick)}">Drafted R${esc(acq.round)}</span>`;
			case 'waiver': return `<span class="badge pickup" title="Waiver claim, week ${esc(acq.week)}">Waiver $${esc(acq.bid ?? 0)}</span>`;
			case 'free_agent': return `<span class="badge pickup" title="Free-agent add, week ${esc(acq.week)}">Free agent</span>`;
			case 'trade': return `<span class="badge trade" title="Traded for in week ${esc(acq.week)}">Trade</span>`;
			default: return `<span class="badge">Other</span>`;
		}
	}

	// ------------------------------------------------------------ forecasts

	function renderGrading(d) {
		const g = d.grading.week, s = d.grading.season;
		if (!s) return section('dive-grading', 'How the forecasts did', 'No locked forecasts to grade yet.', '', '');
		const ci = s.coverage_ci ? `${pct(s.coverage_ci[0])}–${pct(s.coverage_ci[1])}` : '';
		const narrow = s.coverage_ci && s.coverage_ci[1] < 0.8, wide = s.coverage_ci && s.coverage_ci[0] > 0.8;
		const takeaway = `Favorites are ${s.favorite_wins}–${s.games - s.favorite_wins} on the season, with a Brier score of ${s.brier.toFixed(3)} against 0.250 for a coin flip. ` +
			(narrow ? `The 80% bands are too narrow: they caught ${pct(s.coverage)} of team scores (95% CI ${ci}).`
				: wide ? `The 80% bands are too wide: they caught ${pct(s.coverage)} of team scores (95% CI ${ci}).`
					: `The 80% bands caught ${pct(s.coverage)} of team scores (95% CI ${ci}), consistent with 80%.`);
		let body = '';
		if (g) {
			body += `<h4>Week ${d.week}</h4><div class="scorecard">` +
				tile(`${g.favorite_wins}–${g.games - g.favorite_wins}`, 'Favorites', `record over ${g.games} games`) +
				tile(g.brier.toFixed(3), 'Brier score', 'coin flip 0.250, lower is better') +
				tile(`${g.covered}/${g.team_weeks}`, 'Inside 80% band', 'team scores') +
				tile(f1(g.mean_abs_error), 'Average miss', 'points, projection vs actual') + '</div>';
			body += '<div class="table-wrapper"><table class="dive-table"><thead><tr><th>Matchup</th><th>Forecast</th><th>Final</th><th></th></tr></thead><tbody>' +
				g.matchups.map((m) => {
					const fav = m.p_a >= 0.5 ? m.a : m.b, pf = Math.max(m.p_a, 1 - m.p_a);
					return `<tr><td>${who(d, m.a)} vs ${who(d, m.b)}</td><td>${who(d, fav)} ${pct(pf)}</td>` +
						`<td>${f1(m.pts_a)}–${f1(m.pts_b)}</td><td>${m.upset ? '<span class="badge upset">Upset</span>' : ''}</td></tr>`;
				}).join('') + '</tbody></table></div>';
		}
		body += `<h4>Season to date (${s.games} games)</h4><div class="scorecard">` +
			tile(`${s.favorite_wins}–${s.games - s.favorite_wins}`, 'Favorites', pct(s.favorite_wins / s.games) + ' won') +
			tile(s.brier.toFixed(3), 'Brier score', 'coin flip 0.250') +
			tile(s.log_loss.toFixed(3), 'Log loss', 'coin flip 0.693') +
			tile(pct(s.coverage), '80% band coverage', `95% CI ${ci}`) + '</div>';
		body += '<div class="table-wrapper"><table class="dive-table"><thead><tr><th>Favorite\'s win probability</th><th>Games</th><th>Forecast said</th><th>Favorite won</th></tr></thead><tbody>' +
			s.calibration.filter((c) => c.n).map((c) =>
				`<tr><td>${pct(c.lo)}–${pct(c.hi)}</td><td>${c.n}</td><td>${pct(c.mean_p)}</td><td>${pct(c.wins / c.n)} (${c.wins})</td></tr>`).join('') +
			'</tbody></table></div>';
		const math = '<p>Each Thursday before kickoff, <code>week_report.py</code> simulates every lineup 10,000 times. Each starter\'s projection gets a random miss drawn from what RotoWire\'s projections actually missed by in 2024–2025, matched on position and projection size. A team\'s win probability is the share of simulations it wins, and its 80% band runs from the 10th to the 90th percentile of its simulated score. Those numbers are locked and never rewritten.</p>' +
			'<p>The Brier score is the mean of (p − outcome)², where outcome is 1 if the team won. Always saying 50% scores 0.250. Log loss is the mean of −log(p assigned to what happened), with p clipped to [0.001, 0.999]; a coin flip scores log 2 ≈ 0.693. Coverage is the share of team scores inside their 80% band. Its interval is a Wilson 95% interval, so if that interval excludes 80%, the bands are miscalibrated, not just unlucky.</p>' +
			'<p>The calibration table groups games by the favorite\'s probability. A calibrated model\'s favorites win about as often as the forecast said.</p>';
		return section('dive-grading', 'How the forecasts did', takeaway, body, math);
	}

	// ------------------------------------------------------------ luck

	function renderLuck(d) {
		const L = d.luck;
		if (!L || !L.teams.length) return '';
		const byAP = [...L.teams].sort((a, b) => a.luck_vs_allplay - b.luck_vs_allplay);
		const worst = byAP[0], best = byAP[byAP.length - 1];
		const takeaway = `Unluckiest schedule: ${who(d, worst.username)}, ${worst.wins}–${worst.losses} but ${f1(-worst.luck_vs_allplay)} wins below what their scores would earn against an average opponent. ` +
			`Luckiest: ${who(d, best.username)}, ${f1(best.luck_vs_allplay)} wins above.`;
		const row = (t) => `<tr><td>${who(d, t.username)}</td><td>${t.wins}–${t.losses}${t.ties ? '–' + t.ties : ''}</td>` +
			`<td>${f2(t.expected_wins)}</td><td class="${tone(t.luck_vs_forecast)}">${signed(t.luck_vs_forecast)}</td>` +
			`<td>${t.allplay_wins}–${t.allplay_losses}</td><td class="${tone(t.luck_vs_allplay)}">${signed(t.luck_vs_allplay)}</td>` +
			`<td>${t.pf_rank}</td><td>${t.pa_rank}</td></tr>`;
		const body = `<p class="note">Through week ${Math.max(...L.weeks)}, ${L.games} games. Sorted by luck against the forecasts.</p>` +
			'<div class="table-wrapper"><table class="dive-table"><thead><tr><th>Manager</th><th>Record</th><th>Expected wins</th><th>Luck vs forecast</th>' +
			'<th>All-play</th><th>Luck vs all-play</th><th>Points for rank</th><th>Points against rank</th></tr></thead><tbody>' +
			L.teams.map(row).join('') + '</tbody></table></div>';
		const math = '<p><strong>Expected wins</strong> add up each week\'s locked win probability: a team given 60%, 70% and 40% in three weeks expects 1.7 wins. <strong>Luck vs forecast</strong> is actual wins minus that. It counts everything the Thursday forecast could not know: injuries, boom weeks, and who you happened to play.</p>' +
			'<p><strong>All-play</strong> plays each team against all 13 others every week. A team that outscored 10 of them gets 10/13 of a win, which is its chance of beating a randomly drawn opponent. <strong>Luck vs all-play</strong> is actual wins minus the sum of those fractions. That isolates schedule luck: points you scored but lost with anyway, or wins you got because your opponent had a bad week.</p>' +
			'<p>Both luck columns sum to zero across the league. The script checks this every time it runs, along with all-play wins summing to 91 a week.</p>';
		return section('dive-luck', 'Luck', takeaway, body, math);
	}

	// ------------------------------------------------------------ playoff odds

	function renderOdds(d) {
		const O = d.playoff_odds;
		if (!O) {
			const note = d.week >= d.regular_season_weeks ? 'The regular season is over; see the standings for the playoff field.'
				: 'Playoff odds start with week 12. The projections they need for later weeks were not saved earlier in the season, so earlier weeks cannot be simulated after the fact.';
			return section('dive-odds', 'Playoff odds', '', `<p class="note">${note}</p>`, '');
		}
		const bubble = O.teams.filter((t) => t.p_playoffs > 0.05 && t.p_playoffs < 0.95);
		const takeaway = bubble.length
			? `On the bubble with ${O.remaining_weeks.length} week${O.remaining_weeks.length > 1 ? 's' : ''} left: ` + bubble.map((t) => `${who(d, t.username)} ${pct(t.p_playoffs)}`).join(', ') + '.'
			: 'The playoff field is all but set.';
		const seedCells = (t) => t.seed_probs.map((p) => `<td class="seed" style="--p:${p}">${p >= 0.005 ? pct(p) : ''}</td>`).join('');
		const body = '<div class="table-wrapper"><table class="dive-table odds"><thead><tr><th>Manager</th><th>Record</th><th>Make playoffs</th><th>Median wins</th>' +
			O.teams[0].seed_probs.map((_, i) => `<th>Seed ${i + 1}</th>`).join('') + '</tr></thead><tbody>' +
			O.teams.map((t) => `<tr><td>${who(d, t.username)}</td><td>${esc(t.record_now)}</td>` +
				`<td><span class="bar" style="--p:${t.p_playoffs}"></span>${pct(t.p_playoffs, t.p_playoffs > 0 && t.p_playoffs < 0.01 ? 1 : 0)}</td>` +
				`<td>${t.median_wins}</td>${seedCells(t)}</tr>`).join('') + '</tbody></table></div>';
		const math = `<p>The remaining weeks (${O.remaining_weeks.join(', ')}) are simulated ${O.sims.toLocaleString()} times. Each team starts its best legal lineup by Sleeper's current projections. Each starter's score is that projection plus a miss drawn from the 2024–2025 projection errors, the same draws behind the weekly win probabilities. Each simulated season is then ranked by ${esc(O.tiebreak)}, and the top ${O.playoff_teams} make it.</p>` +
			'<p>Two simplifications: every team is assumed to start its best lineup, which flatters managers who leave empty slots, and today\'s rosters are held fixed. The columns sum to 8 playoff spots and to 1 for each seed, which the script checks.</p>';
		return section('dive-odds', 'Playoff odds', takeaway, body, math);
	}

	// ------------------------------------------------------------ players

	function renderPlayers(d) {
		const P = d.players;
		const pw = P.week.pickup_of_week;
		const takeaway = pw
			? `Pickup of the week: ${esc(pw.name)} (${esc(pw.pos)}) for ${who(d, pw.username)}, ${f1(pw.pts)} points` +
			(pw.proj != null ? ` against a projection of ${f1(pw.proj)}` : '') + '.'
			: '';
		const season = Object.fromEntries(P.season.teams.map((t) => [t.username, t]));
		const playerLine = (r) => `<li><span class="pname">${esc(r.name)}</span> <small>${esc(r.pos)}${r.nfl ? ' · ' + esc(r.nfl) : ''}</small> ${acqBadge(r.acq)}` +
			`<span class="ppts">${f1(r.pts)}</span>` +
			(r.vs_proj != null ? `<span class="vs ${tone(r.vs_proj, 3)}" title="projected ${f1(r.proj)}">${signed(r.vs_proj)}</span>` : '<span class="vs"></span>') + '</li>';
		const cards = P.week.teams.map((t) => {
			const s = season[t.username];
			const leaders = s ? s.starters.slice(0, 3).map((r) => `${esc(r.name)} ${f1(r.pts)}`).join(' · ') : '';
			const bp = s && s.best_pickup ? `${esc(s.best_pickup.name)}, ${f1(s.best_pickup.pts)} pts in ${s.best_pickup.starts} starts ${acqBadge(s.best_pickup.acq)}` : 'none started yet';
			return `<div class="team-card"><div class="team-head"><strong>${who(d, t.username)}</strong>` +
				`<small>${esc((d.managers[t.username] || {}).team || '')}</small><span class="team-score">${f1(t.score)}</span></div>` +
				`<ol class="top-players">${t.top.map(playerLine).join('')}</ol>` +
				`<p class="team-foot">Left on the bench: <strong>${f1(t.bench_points)}</strong></p>` +
				`<p class="team-foot">Season leaders: ${leaders}</p><p class="team-foot">Best pickup: ${bp}</p></div>`;
		}).join('');
		const best = P.season.best_pickups.map((r, i) => `<tr><td>${i + 1}</td><td>${esc(r.name)} <small>${esc(r.pos)}</small></td><td>${who(d, r.username)}</td>` +
			`<td>${f1(r.pts)}</td><td>${r.starts}</td><td>${acqBadge(r.acq)}</td></tr>`).join('');
		const body = `<h4>Week ${d.week}: top ${d.players.week.teams[0]?.top.length || 3} starters on each team</h4>` +
			`<p class="note">Points, then the difference from the Thursday projection. Badges show how each player got on the roster.</p>` +
			`<div class="team-cards">${cards}</div>` +
			`<h4>Who each team has relied on</h4>` +
			`<p class="note">Season points scored as a starter, through week ${d.week}. Colors show position: ${POS_LEGEND}. A white outline marks a waiver or free-agent pickup.</p>` +
			`<div class="chart-controls"><label for="relied-team">Team</label> <select id="relied-team">` +
			[...P.season.teams].sort((a, b) => (d.managers[a.username]?.name || '').localeCompare(d.managers[b.username]?.name || ''))
				.map((t) => `<option value="${esc(t.username)}">${who(d, t.username)} · ${esc((d.managers[t.username] || {}).team || '')}</option>`).join('') +
			`</select> <span id="relied-count" class="note"></span></div><div class="chart-box" id="relied-box"><canvas id="relied-chart"></canvas></div>` +
			`<h4>League top 20 starters</h4>` +
			`<p class="note">The 20 players with the most points as a starter on any team, labeled with who started them. A bar splits only when more than one team started that player.</p>` +
			`<div class="chart-box" id="top20-box"><canvas id="top20-chart"></canvas></div>` +
			`<h4>Best pickups of the season</h4><p class="note">Waiver and free-agent adds, ranked by points scored as a starter for the team that picked them up.</p>` +
			'<div class="table-wrapper"><table class="dive-table"><thead><tr><th></th><th>Player</th><th>Manager</th><th>Starter points</th><th>Starts</th><th>How</th></tr></thead><tbody>' +
			best + '</tbody></table></div>';
		const math = '<p>Top performers are the starters with the most points that week; bench points are not counted. "Left on the bench" is the best legal lineup from that week\'s roster minus the score actually posted. Single-position slots take the top player at each position, and the two flex slots are searched exhaustively. Through week 12 this matches Sleeper\'s own max points exactly for 9 of 14 teams and runs at most 6.5 points higher over the season for the rest. Sleeper does not document its rule.</p>' +
			'<p>The two season charts count only points scored while a player was in that team\'s starting lineup, so a star left on the bench gets nothing for that week. Each team\'s bars add up to its points for, which the script checks.</p>' +
			'<p>How a player was acquired comes from the league\'s transactions: the latest waiver claim, free-agent add or trade that put him on that roster on or before the week, otherwise the draft. Waiver badges show the FAAB bid.</p>';
		return section('dive-players', 'Players', takeaway, body, math);
	}

	// ------------------------------------------------------------ season charts (Chart.js, loaded by weekly.html)

	function barChart(id, boxId, labels, datasets, n, tooltipLabel) {
		if (charts[id]) { charts[id].destroy(); delete charts[id]; }
		const canvas = document.getElementById(id), box = document.getElementById(boxId);
		if (!canvas || !box) return;
		if (typeof Chart === 'undefined') { box.innerHTML = '<p class="note">The charts need Chart.js, which did not load.</p>'; return; }
		box.style.height = `${n * 26 + 56}px`;
		charts[id] = new Chart(canvas, {
			type: 'bar',
			data: { labels, datasets },
			options: {
				indexAxis: 'y', responsive: true, maintainAspectRatio: false, animation: false,
				scales: {
					x: { stacked: true, title: { display: true, text: 'Starter points', color: '#a9abb5' },
						grid: { color: 'rgba(255, 255, 255, 0.08)' }, ticks: { color: '#a9abb5' } },
					y: { stacked: true, grid: { display: false }, ticks: { color: '#e0e1e6', autoSkip: false } },
				},
				plugins: { legend: { display: false }, tooltip: { callbacks: { label: tooltipLabel } } },
			},
		});
	}

	function drawRelied(d) {
		const teams = d.players.season.teams;
		const t = teams.find((x) => x.username === reliedChoice) || teams.find((x) => x.username === document.getElementById('relied-team')?.value) || teams[0];
		if (!t) return;
		const rows = t.starters.slice(0, 20);
		const count = document.getElementById('relied-count');
		if (count) count.textContent = t.starters.length > rows.length ? `Top ${rows.length} of the ${t.starters.length} players this team has started.` : '';
		barChart('relied-chart', 'relied-box', rows.map((r) => `${r.pos} ${r.name}${pickupTag(r.acq)}`), [{
			data: rows.map((r) => r.pts),
			backgroundColor: rows.map((r) => POS_COLORS[r.pos] || '#777'),
			borderColor: rows.map((r) => (isPickup(r.acq) ? '#ffffff' : 'transparent')),
			borderWidth: rows.map((r) => (isPickup(r.acq) ? 2 : 0)),
			borderSkipped: false,
		}], rows.length, (ctx) => {
			const r = rows[ctx.dataIndex];
			return ` ${f1(r.pts)} pts in ${plural(r.starts, 'start')} · ${acqText(r.acq)}`;
		});
	}

	function drawTop20(d) {
		const rows = d.players.season.top_starters || [];
		if (!rows.length) return;
		const name = (u) => (d.managers[u] || {}).name || u;
		const k = Math.max(...rows.map((r) => r.by.length));
		const datasets = [];
		for (let i = 0; i < k; i++) {
			datasets.push({
				data: rows.map((r) => (r.by[i] ? r.by[i].pts : null)),
				backgroundColor: rows.map((r) => POS_COLORS[r.pos] || '#777'),
				// pickups get the white outline; a bar shared by several teams gets thin page-colored seams between segments
				borderColor: rows.map((r) => (r.by[i] && isPickup(r.by[i].acq) ? '#ffffff' : PAGE_BG)),
				borderWidth: rows.map((r) => (r.by[i] && isPickup(r.by[i].acq) ? 2 : r.by.length > 1 ? 1 : 0)),
				borderSkipped: false,
			});
		}
		barChart('top20-chart', 'top20-box', rows.map((r) => `${r.pos} ${r.name} · ${r.by.map((b) => name(b.username)).join(' / ')}`),
			datasets, rows.length, (ctx) => {
				const b = rows[ctx.dataIndex].by[ctx.datasetIndex];
				return b ? ` ${name(b.username)}: ${f1(b.pts)} pts in ${plural(b.starts, 'start')} · ${acqText(b.acq)}` : '';
			});
	}

	function drawCharts(d) {
		const sel = document.getElementById('relied-team');
		if (sel) {
			if (reliedChoice && [...sel.options].some((o) => o.value === reliedChoice)) sel.value = reliedChoice;
			sel.addEventListener('change', () => { reliedChoice = sel.value; drawRelied(d); });
		}
		drawRelied(d);
		drawTop20(d);
	}

	async function render(week) {
		const el = root();
		if (!el) return;
		if (!index) {
			try { index = await getJSON('assets/data/dives/index.json'); } catch (e) { el.innerHTML = ''; return; }
		}
		week = week || index.latest;
		const d = await dive(week);
		if (!d) {
			el.innerHTML = `<p class="note">No deep dive for week ${esc(week)} yet. Each one is built on the Tuesday after the week is played.</p>`;
			return;
		}
		el.innerHTML = `<header class="dive-head"><h2>Week ${d.week} deep dive</h2>` +
			`<p class="note">Built ${esc(d.generated.replace('T', ' '))} from the locked Thursday forecasts and Sleeper's final scores.</p></header>` +
			renderGrading(d) + renderLuck(d) + renderOdds(d) + renderPlayers(d);
		drawCharts(d);
	}

	document.addEventListener('DOMContentLoaded', () => {
		render();
		const sel = document.getElementById('week-select');
		if (sel) sel.addEventListener('change', (e) => render(parseInt(e.target.value, 10)));
	});
})();
