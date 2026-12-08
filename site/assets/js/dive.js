/* Season analysis drawn from assets/data/dives/<season>_w<week>.json, which
   data-extraction/weekly_dive.py builds every Tuesday. Every number is computed
   there; this file only formats it. One script serves four pages, chosen by
   which containers the page has:

     weekly.html     #dive-week        one week: results against the forecast, top performers
     season.html     #dive-season-*    season to date: luck, starter charts, best pickups
     user.html       #dive-profile     one manager: season so far, then their outlook
                                       (no ?username=: the Managers list)
     forecasts.html  #fc-*             this week's forecasts, playoff and title odds,
                                       week-by-week grading, the season record

   Analysis pages show results; anything predicted carries fcTag, which says when it
   was made and links to the Forecasts page. */

(function () {
	let index = null;
	const cache = {};
	const charts = {};
	let reliedChoice = null;

	// ------------------------------------------------------------ formatting

	const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
	const pct = (p, d = 0) => `${(p * 100).toFixed(d)}%`;
	// Simulation shares. The top reads 99%+ so a team that hasn't clinched never looks certain; 0% only when no simulation got there.
	const pctSmall = (p) => (p >= 0.995 ? '99%+' : p > 0 && p < 0.01 ? '<1%' : pct(p));
	// Round a row of probabilities to whole percents that add up to the row's rounded total (largest remainder),
	// so a team's seed chances visibly sum to its playoff chance.
	function roundRow(probs) {
		const raw = probs.map((p) => p * 100);
		const target = Math.round(raw.reduce((a, b) => a + b, 0));
		const out = raw.map(Math.floor);
		let left = target - out.reduce((a, b) => a + b, 0);
		raw.map((x, i) => [x - Math.floor(x), i]).sort((a, b) => b[0] - a[0]).forEach(([, i]) => { if (left > 0) { out[i]++; left--; } });
		return out;
	}
	const f1 = (x) => Number(x).toFixed(1);
	const f2 = (x) => Number(x).toFixed(2);
	const signed = (x, d = 1) => `${x > 0 ? '+' : x < 0 ? '−' : ''}${Math.abs(x).toFixed(d)}`;
	const tone = (x, eps = 0.25) => (x > eps ? 'pos' : x < -eps ? 'neg' : '');
	const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
	const ordinal = (n) => `${n}${['th', 'st', 'nd', 'rd'][(n % 100 > 10 && n % 100 < 14) ? 0 : Math.min(n % 10, 4) % 4] || 'th'}`;

	const POS_COLORS = { QB: '#e8553e', RB: '#3aa357', WR: '#4a90d9', TE: '#f0a838', K: '#a66bd3', DEF: '#8a8d99' };
	const POS_LEGEND = Object.entries(POS_COLORS).map(([p, c]) => `<span class="swatch" style="background:${c}"></span>${p}`).join(' ');
	const PAGE_BG = '#1c1d26';

	let nTeams = 14;   // reset from each dive; turns an overall pick number into the round.pick slot
	const isPickup = (acq) => !!acq && (acq.how === 'waiver' || acq.how === 'free_agent');
	const draftSlot = (acq) => `${acq.round}.${String(acq.pick - (acq.round - 1) * nTeams).padStart(2, '0')}`;
	const howTag = (acq) => {   // short label suffix: when or how the player got on the roster
		if (!acq) return '';
		switch (acq.how) {
			case 'drafted': return ` · ${draftSlot(acq)}`;
			case 'waiver': return ` · waiver $${acq.bid ?? 0}, wk ${acq.week}`;
			case 'free_agent': return ` · free agent, wk ${acq.week}`;
			case 'trade': return ` · trade, wk ${acq.week}`;
			default: return '';
		}
	};
	const acqText = (acq) => {
		if (!acq) return '';
		switch (acq.how) {
			case 'waiver': return `waiver claim, $${acq.bid ?? 0}, week ${acq.week}`;
			case 'free_agent': return `free-agent add, week ${acq.week}`;
			case 'trade': return `trade, week ${acq.week}`;
			case 'drafted': return `drafted ${draftSlot(acq)} (pick ${acq.pick} overall)`;
			default: return 'other';
		}
	};
	function acqBadge(acq) {
		if (!acq) return '';
		switch (acq.how) {
			case 'drafted': return `<span class="badge drafted" title="Round ${esc(acq.round)}, pick ${esc(acq.pick)} overall">Drafted ${esc(draftSlot(acq))}</span>`;
			case 'waiver': return `<span class="badge pickup" title="Waiver claim, week ${esc(acq.week)}">Waiver $${esc(acq.bid ?? 0)}</span>`;
			case 'free_agent': return `<span class="badge pickup" title="Free-agent add, week ${esc(acq.week)}">Free agent</span>`;
			case 'trade': return `<span class="badge trade" title="Traded for in week ${esc(acq.week)}">Trade</span>`;
			default: return '<span class="badge">Other</span>';
		}
	}

	const who = (d, username) => esc((d.managers[username] || {}).name || username);
	const teamName = (d, username) => esc((d.managers[username] || {}).team || '');
	const tile = (v, l, s) => `<div class="stat-tile"><div class="value">${v}</div><div class="label">${l}</div><div class="sub">${s}</div></div>`;
	const section = (id, title, takeaway, body, math) =>
		`<section class="dive-section" id="${id}"><h3>${title}</h3>` + (takeaway ? `<p class="takeaway">${takeaway}</p>` : '') + body +
		(math ? `<details class="math"><summary>The math</summary>${math}</details>` : '') + '</section>';

	// Every forecast on the site carries this tag: what it is, when it was made, and a link to the Forecasts page.
	const fcTag = (when) => `<a class="tag-forecast" href="forecasts.html" title="A prediction, not a result">Forecast · ${esc(when)}</a>`;
	const fcMini = '<a class="tag-forecast mini" href="forecasts.html" title="Uses the locked Thursday forecasts">F</a>';
	const shortDate = (iso) => { const t = new Date(iso); return isNaN(t) ? '' : t.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' }); };

	// ------------------------------------------------------------ data

	async function getJSON(url) {
		const res = await fetch(url);
		if (!res.ok) throw new Error(`${res.status} ${url}`);
		return res.json();
	}
	async function loadIndex() {
		if (!index) index = await getJSON('assets/data/dives/index.json');
		return index;
	}
	async function dive(week) {
		await loadIndex();
		week = week || index.latest;
		if (!(week in cache)) {
			try { cache[week] = await getJSON(`assets/data/dives/${index.season}_w${String(week).padStart(2, '0')}.json`); } catch (e) { cache[week] = null; }
		}
		return cache[week];
	}

	// ------------------------------------------------------------ charts (Chart.js, loaded by each page)

	function chartReady(id, boxId) {
		if (charts[id]) { charts[id].destroy(); delete charts[id]; }
		const canvas = document.getElementById(id), box = document.getElementById(boxId);
		if (!canvas || !box) return null;
		if (typeof Chart === 'undefined') { box.innerHTML = '<p class="note">The charts need Chart.js, which did not load.</p>'; return null; }
		return canvas;
	}

	function hbar(id, boxId, labels, datasets, tooltipLabel) {
		const canvas = chartReady(id, boxId);
		if (!canvas) return;
		document.getElementById(boxId).style.height = `${labels.length * 26 + 56}px`;
		charts[id] = new Chart(canvas, {
			type: 'bar',
			data: { labels, datasets },
			options: {
				indexAxis: 'y', responsive: true, maintainAspectRatio: false, animation: false,
				scales: {
					x: { stacked: true, title: { display: true, text: 'Starter points', color: '#a9abb5' }, grid: { color: 'rgba(255, 255, 255, 0.08)' }, ticks: { color: '#a9abb5' } },
					y: { stacked: true, grid: { display: false }, ticks: { color: '#e0e1e6', autoSkip: false } },
				},
				plugins: { legend: { display: false }, tooltip: { callbacks: { label: tooltipLabel } } },
			},
		});
	}

	function drawRelied(d, username, id, boxId, countId) {
		const t = d.players.season.teams.find((x) => x.username === username);
		if (!t) return;
		const rows = t.starters.slice(0, 20);
		const count = countId && document.getElementById(countId);
		if (count) count.textContent = t.starters.length > rows.length ? `Top ${rows.length} of the ${t.starters.length} players this team has started.` : '';
		hbar(id, boxId, rows.map((r) => `${r.pos} ${r.name}${howTag(r.acq)}`), [{
			data: rows.map((r) => r.pts),
			backgroundColor: rows.map((r) => POS_COLORS[r.pos] || '#777'),
			borderColor: rows.map((r) => (isPickup(r.acq) ? '#ffffff' : 'transparent')),
			borderWidth: rows.map((r) => (isPickup(r.acq) ? 2 : 0)),
			borderSkipped: false,
		}], (ctx) => { const r = rows[ctx.dataIndex]; return ` ${f1(r.pts)} pts in ${plural(r.starts, 'start')} · ${acqText(r.acq)}`; });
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
				// pickups get the white outline; a bar shared by several teams gets thin page-colored seams
				borderColor: rows.map((r) => (r.by[i] && isPickup(r.by[i].acq) ? '#ffffff' : PAGE_BG)),
				borderWidth: rows.map((r) => (r.by[i] && isPickup(r.by[i].acq) ? 2 : r.by.length > 1 ? 1 : 0)),
				borderSkipped: false,
			});
		}
		hbar('top20-chart', 'top20-box', rows.map((r) => `${r.pos} ${r.name} · ${r.by.map((b) => name(b.username)).join(' / ')}${r.by.length === 1 ? howTag(r.by[0].acq) : ''}`), datasets, (ctx) => {
			const b = rows[ctx.dataIndex].by[ctx.datasetIndex];
			return b ? ` ${name(b.username)}: ${f1(b.pts)} pts in ${plural(b.starts, 'start')} · ${acqText(b.acq)}` : '';
		});
	}

	function drawWeeks(d, username) {
		const canvas = chartReady('weeks-chart', 'weeks-box');
		const team = d.teams && d.teams[username];
		if (!canvas || !team) return;
		const ws = team.weeks;
		const won = (w) => (w.result === 'W' ? '#3aa357' : w.result === 'L' ? '#e44c65' : '#a9abb5');
		charts['weeks-chart'] = new Chart(canvas, {
			data: {
				labels: ws.map((w) => `Wk ${w.week}`),
				datasets: [
					{ type: 'bar', label: '80% band', data: ws.map((w) => (w.p10 != null ? [w.p10, w.p90] : null)), backgroundColor: 'rgba(74, 144, 217, 0.28)', borderSkipped: false, barPercentage: 0.55, order: 3 },
					{ type: 'line', label: 'Projection', data: ws.map((w) => w.p50), showLine: false, pointStyle: 'line', pointRadius: 12, pointBorderWidth: 2, borderColor: '#c9cad1', backgroundColor: '#c9cad1', order: 2 },
					{ type: 'line', label: 'Score', data: ws.map((w) => w.score), borderColor: 'rgba(255, 255, 255, 0.35)', borderWidth: 1, pointRadius: 5, pointBackgroundColor: ws.map(won), pointBorderColor: ws.map(won), order: 1 },
				],
			},
			options: {
				responsive: true, maintainAspectRatio: false, animation: false,
				scales: {
					y: { title: { display: true, text: 'Points', color: '#a9abb5' }, grid: { color: 'rgba(255, 255, 255, 0.08)' }, ticks: { color: '#a9abb5' } },
					x: { grid: { display: false }, ticks: { color: '#a9abb5' } },
				},
				plugins: {
					legend: { labels: { color: '#c9cad1', usePointStyle: true } },
					tooltip: { callbacks: { label: (ctx) => {
						const w = ws[ctx.dataIndex];
						if (ctx.dataset.label === 'Score') return ` ${f1(w.score)}, ${w.result === 'W' ? 'beat' : w.result === 'L' ? 'lost to' : 'tied'} ${(d.managers[w.opponent] || {}).name || w.opponent} (${f1(w.opp_score)})`;
						if (ctx.dataset.label === 'Projection') return w.p50 != null ? ` projected ${f1(w.p50)}, ${pct(w.win_prob)} to win` : '';
						return w.p10 != null ? ` 80% band ${f1(w.p10)}–${f1(w.p90)}` : '';
					} } },
				},
			},
		});
	}

	// ------------------------------------------------------------ week page (weekly.html)

	function weekForecasts(d) {
		const g = d.grading.week;
		if (!g) return '';
		const upsets = g.matchups.filter((m) => m.upset).length;
		const takeaway = `Favorites went ${g.favorite_wins}–${g.games - g.favorite_wins} this week` + (upsets ? `, with ${plural(upsets, 'upset')}.` : '.');
		const body = '<div class="table-wrapper"><table class="dive-table"><thead><tr><th>Matchup</th><th>Thursday forecast</th><th>Final</th><th></th></tr></thead><tbody>' +
			g.matchups.map((m) => {
				const fav = m.p_a >= 0.5 ? m.a : m.b;
				return `<tr><td>${who(d, m.a)} vs ${who(d, m.b)}</td><td>${who(d, fav)} ${pct(Math.max(m.p_a, 1 - m.p_a))}</td>` +
					`<td>${f1(m.pts_a)}–${f1(m.pts_b)}</td><td>${m.upset ? '<span class="badge upset">Upset</span>' : ''}</td></tr>`;
			}).join('') + '</tbody></table></div>' +
			'<p class="note">How the forecasts have done all season, week by week, is on the <a href="forecasts.html">Forecasts page</a>.</p>';
		return section('dive-week-forecasts', `Results against the forecast ${fcTag(`locked before week ${d.week}`)}`, takeaway, body, '');
	}

	function weekPlayers(d) {
		const P = d.players.week;
		const pw = P.pickup_of_week;
		const takeaway = pw ? `Pickup of the week: ${esc(pw.name)} (${esc(pw.pos)}) for ${who(d, pw.username)}, ${f1(pw.pts)} points` +
			(pw.proj != null ? ` against a projection of ${f1(pw.proj)}` : '') + '.' : '';
		const line = (r) => `<li><span class="pname">${esc(r.name)}</span> <small>${esc(r.pos)}${r.nfl ? ' · ' + esc(r.nfl) : ''}</small> ${acqBadge(r.acq)}` +
			`<span class="ppts">${f1(r.pts)}</span>` +
			(r.vs_proj != null ? `<span class="vs ${tone(r.vs_proj, 3)}" title="projected ${f1(r.proj)}">${signed(r.vs_proj)}</span>` : '<span class="vs"></span>') + '</li>';
		const cards = P.teams.map((t) => `<div class="team-card"><div class="team-head"><strong><a href="user.html?username=${encodeURIComponent(t.username)}">${who(d, t.username)}</a></strong>` +
			`<small>${teamName(d, t.username)}</small><span class="team-score">${f1(t.score)}</span></div>` +
			`<ol class="top-players">${t.top.map(line).join('')}</ol>` +
			`<p class="team-foot">Left on the bench: <strong>${f1(t.bench_points)}</strong></p></div>`).join('');
		const body = '<p class="note">Each team\'s top 3 starters: points, then the difference from the Thursday projection. Badges show how each player got on the roster.</p>' +
			`<div class="team-cards">${cards}</div>`;
		const math = '<p>"Left on the bench" is the best legal lineup from that week\'s roster minus the score actually posted. Single-position slots take the top player at each position, and the two flex slots are searched exhaustively. How a player was acquired comes from the league\'s transactions: the latest waiver claim, free-agent add or trade that put him on that roster by that week, otherwise the draft.</p>';
		return section('dive-week-players', 'Top performers', takeaway, body, math);
	}

	async function renderWeek(week) {
		const el = document.getElementById('dive-week');
		if (!el) return;
		let d;
		try { d = await dive(week); } catch (e) { el.innerHTML = ''; return; }
		if (d) nTeams = Object.keys(d.managers).length;
		if (!d) { el.innerHTML = `<p class="note">No breakdown for week ${esc(week)} yet. Each one is built on the Tuesday after the week is played.</p>`; return; }
		const round = { 1: 'playoffs, round 1', 2: 'playoff semifinals', 3: 'championship week' }[d.playoff_round];
		el.innerHTML = `<header class="dive-head"><h2>Week ${d.week} in detail${round ? ` <small>(${round})</small>` : ''}</h2></header>` + weekForecasts(d) + weekPlayers(d);
	}

	// ------------------------------------------------------------ season page (season.html)

	// Once a stage has been played, its "probability" is a fact: show In/Out, Won/Lost or the real seed, not 99%+.
	const settledStages = (O, d) => ({ playoffs: O.after_week >= d.regular_season_weeks, round1: O.after_week >= d.regular_season_weeks + 1, final: O.after_week >= d.regular_season_weeks + 2 });
	const stage = (p, settled, yes, no) => (settled ? (p >= 1 ? yes : no) : pctSmall(p));
	// With one regular-season week left the dive knows exactly who has clinched a spot or been eliminated (weekly_dive.py, clinch_scenarios)
	const clinchState = (d, u) => (!d.clinch ? null : d.clinch.clinched.includes(u) ? 'Clinched' : d.clinch.eliminated.includes(u) ? 'Out' : null);
	// knocked out of the bracket by a round already played
	const eliminated = (t, st) => (st.round1 && t.p_semis < 1) || (st.final && t.p_final < 1);

	function seasonOdds(d) {
		const O = d.playoff_odds;
		if (!O) return section('dive-odds', 'Playoff and title odds', '', d.champion
			? `<p class="note">The season is over: ${who(d, d.champion)} won the title.</p>`
			: '<p class="note">Odds are computed each Tuesday from the latest scores.</p>', '');
		const title = O.title_odds;
		const st = settledStages(O, d);
		const bubble = st.playoffs ? [] : O.teams.filter((t) => t.p_playoffs > 0.05 && t.p_playoffs < 0.95);
		const fav = title ? [...O.teams].sort((a, b) => b.p_title - a.p_title)[0] : null;
		const takeaway = (bubble.length ? `On the bubble: ${bubble.map((t) => `${who(d, t.username)} ${pct(t.p_playoffs)}`).join(', ')}. ` : '') +
			(fav ? `Title favorite: ${who(d, fav.username)} at ${pct(fav.p_title)}.` : '');
		const likely = (t) => { const r = roundRow(t.seed_probs), k = r.indexOf(Math.max(...r)); return t.p_playoffs <= 0 ? '—' : st.playoffs ? ordinal(k + 1) : `${ordinal(k + 1)} (${r[k]}%)`; };
		const rows = O.teams.map((t) => `<tr><td><a href="user.html?username=${encodeURIComponent(t.username)}">${who(d, t.username)}</a></td><td>${esc(t.record_now)}</td>` +
			`<td><span class="bar" style="--p:${t.p_playoffs}"></span>${clinchState(d, t.username) || stage(t.p_playoffs, st.playoffs, 'In', 'Out')}</td><td>${likely(t)}</td>` +
			(title ? `<td>${t.p_playoffs > 0 ? stage(t.p_semis, st.round1, 'Won', 'Lost') : '—'}</td><td>${t.p_playoffs > 0 ? (eliminated(t, st) ? 'Out' : stage(t.p_final, st.final, 'In', 'Out')) : '—'}</td><td><strong>${t.p_playoffs > 0 && eliminated(t, st) ? 'Out' : t.p_playoffs > 0 || !st.playoffs ? pctSmall(t.p_title) : '—'}</strong></td>` : '') + '</tr>').join('');
		const seeds = st.playoffs ? '' : '<details class="seeds"><summary>Chance of each seed</summary><div class="table-wrapper"><table class="dive-table odds"><thead><tr><th>Manager</th>' +
			O.teams[0].seed_probs.map((_, i) => `<th>${ordinal(i + 1)}</th>`).join('') + '</tr></thead><tbody>' +
			O.teams.filter((t) => t.p_playoffs > 0).map((t) => `<tr><td>${who(d, t.username)}</td>` +
				roundRow(t.seed_probs).map((v, i) => `<td class="seed" style="--p:${t.seed_probs[i]}">${v ? v + '%' : ''}</td>`).join('') + '</tr>').join('') +
			'</tbody></table></div><p class="note">Each row is rounded so it adds up to that team\'s playoff chance; a blank cell is under 1%.</p></details>';
		const body = `<p class="note">As of week ${O.after_week}.</p><div class="table-wrapper"><table class="dive-table"><thead><tr><th>Manager</th><th>Record</th><th>Make playoffs</th><th>${st.playoffs ? 'Seed' : 'Most likely seed'}</th>` +
			(title ? '<th>Win round 1</th><th>Reach final</th><th>Win title</th>' : '') + `</tr></thead><tbody>${rows}</tbody></table></div>` + seeds;
		const math = `<p>The rest of the regular season (weeks ${O.remaining_weeks.join(', ') || 'none'})` + (title ? ` and the playoff bracket (weeks ${O.playoff_weeks.join(', ')})` : '') +
			` are simulated ${O.sims.toLocaleString()} times. Each team starts its best legal lineup by Sleeper's current projections for that week, and each starter scores his projection plus a miss drawn from the 2024–2025 projection errors, the same draws behind the weekly win probabilities. Standings are ranked by ${esc(O.tiebreak)}, which reproduces Sleeper's current bracket exactly. The bracket is Sleeper's: 1v8, 4v5, 3v6, 2v7, then the winners of 1v8 and 4v5 meet, as do the winners of 3v6 and 2v7.</p>` +
			'<p>Title odds lean on how each roster projects for the playoff weeks, so a team with a middling record and a strong current roster can rank high. Every team is assumed to start its best lineup and keep today\'s roster. Make-playoffs sums to 8 across teams, round 1 wins to 4, finals to 2 and titles to 1, which the script checks.</p>';
		return section('dive-odds', `Playoff and title odds ${fcTag(`simulated after week ${O.after_week}`)}`, takeaway, body, math);
	}

	function seasonLuck(d) {
		const L = d.luck;
		if (!L || !L.teams.length) return '';
		const byAP = [...L.teams].sort((a, b) => a.luck_vs_allplay - b.luck_vs_allplay);
		const worst = byAP[0], best = byAP[byAP.length - 1];
		const takeaway = `Unluckiest schedule: ${who(d, worst.username)}, ${worst.wins}–${worst.losses} but ${f1(-worst.luck_vs_allplay)} wins below what their scores would earn against an average opponent. Luckiest: ${who(d, best.username)}, ${f1(best.luck_vs_allplay)} wins above.`;
		const row = (t) => `<tr><td><a href="user.html?username=${encodeURIComponent(t.username)}">${who(d, t.username)}</a></td><td>${t.wins}–${t.losses}${t.ties ? '–' + t.ties : ''}</td>` +
			`<td>${f2(t.expected_wins)}</td><td class="${tone(t.luck_vs_forecast)}">${signed(t.luck_vs_forecast)}</td>` +
			`<td>${t.allplay_wins}–${t.allplay_losses}</td><td class="${tone(t.luck_vs_allplay)}">${signed(t.luck_vs_allplay)}</td><td>${t.pf_rank}</td><td>${t.pa_rank}</td></tr>`;
		const body = `<p class="note">Through week ${Math.max(...L.weeks)}, ${L.games} games. Sorted by luck against the forecasts. Columns marked ${fcMini} use the locked Thursday forecasts; the all-play columns use only results.</p>` +
			'<div class="table-wrapper"><table class="dive-table"><thead><tr><th>Manager</th><th>Record</th><th>Expected wins ' + fcMini + '</th><th>Luck vs forecast ' + fcMini + '</th>' +
			'<th>All-play</th><th>Luck vs all-play</th><th>Points for rank</th><th>Points against rank</th></tr></thead><tbody>' + L.teams.map(row).join('') + '</tbody></table></div>';
		const math = '<p><strong>Expected wins</strong> add up each week\'s locked win probability: a team given 60%, 70% and 40% in three weeks expects 1.7 wins. <strong>Luck vs forecast</strong> is actual wins minus that. It counts everything the Thursday forecast could not know: injuries, boom weeks, and who you happened to play.</p>' +
			'<p><strong>All-play</strong> plays each team against all 13 others every week. A team that outscored 10 of them gets 10/13 of a win, its chance of beating a randomly drawn opponent. <strong>Luck vs all-play</strong> is actual wins minus the sum of those fractions, which isolates schedule luck.</p>' +
			'<p>Both luck columns sum to zero across the league, and all-play wins sum to 91 a week. The script checks both.</p>';
		return section('dive-luck', 'Luck', takeaway, body, math);
	}

	function seasonStarters(d) {
		const teams = [...d.players.season.teams].sort((a, b) => ((d.managers[a.username] || {}).name || '').localeCompare((d.managers[b.username] || {}).name || ''));
		const body = `<h4>Who each team has relied on</h4><p class="note">Season points scored as a starter, through week ${d.week}. Colors show position: ${POS_LEGEND}. A white outline marks a waiver or free-agent pickup. Labels give the draft slot (round.pick) or how and when the player was added.</p>` +
			'<div class="chart-controls"><label for="relied-team">Team</label> <select id="relied-team">' +
			teams.map((t) => `<option value="${esc(t.username)}">${who(d, t.username)} · ${teamName(d, t.username)}</option>`).join('') +
			'</select> <span id="relied-count" class="note"></span></div><div class="chart-box" id="relied-box"><canvas id="relied-chart"></canvas></div>' +
			'<h4>League top 20 starters</h4><p class="note">The 20 players with the most points as a starter on any team, labeled with who started them and their draft slot or pickup. A bar splits only when more than one team started that player.</p>' +
			'<div class="chart-box" id="top20-box"><canvas id="top20-chart"></canvas></div>';
		const math = '<p>These count only points scored while a player was in that team\'s starting lineup, so a star left on the bench gets nothing for that week. Each team\'s bars add up to its points for, which the script checks.</p>';
		return section('dive-starters', 'Starters', '', body, math);
	}

	function seasonPickups(d) {
		const P = d.players.season;
		const rows = P.best_pickups.map((r, i) => `<tr><td>${i + 1}</td><td>${esc(r.name)} <small>${esc(r.pos)}</small></td><td>${who(d, r.username)}</td>` +
			`<td>${f1(r.pts)}</td><td>${r.starts}</td><td>${acqBadge(r.acq)}</td></tr>`).join('');
		const top = P.best_pickups[0];
		const takeaway = top ? `Best pickup so far: ${esc(top.name)} for ${who(d, top.username)}, ${f1(top.pts)} points as a starter.` : '';
		const body = '<p class="note">Waiver and free-agent adds, ranked by points scored as a starter for the team that picked them up.</p>' +
			'<div class="table-wrapper"><table class="dive-table"><thead><tr><th></th><th>Player</th><th>Manager</th><th>Starter points</th><th>Starts</th><th>How</th></tr></thead><tbody>' + rows + '</tbody></table></div>';
		return section('dive-pickups', 'Best pickups of the season', takeaway, body, '');
	}

	function seasonForecasts(d) {
		const s = d.grading.season;
		if (!s) return '';
		const ci = s.coverage_ci ? `${pct(s.coverage_ci[0])}–${pct(s.coverage_ci[1])}` : '';
		const narrow = s.coverage_ci && s.coverage_ci[1] < 0.8, wide = s.coverage_ci && s.coverage_ci[0] > 0.8;
		const takeaway = `The favorite has won ${s.favorite_wins} of ${s.games} games, ${pct(s.favorite_wins / s.games)}. ` +
			(narrow ? `The 80% ranges have been too narrow: they caught ${pct(s.coverage)} of team scores instead of four in five.`
				: wide ? `The 80% ranges have been too wide: they caught ${pct(s.coverage)} of team scores instead of four in five.`
					: `The 80% ranges caught ${pct(s.coverage)} of team scores, close to the four in five they should.`);
		const body = '<div class="scorecard">' +
			tile(`${s.favorite_wins}–${s.games - s.favorite_wins}`, 'Favorites', `${pct(s.favorite_wins / s.games)} won`) +
			tile(s.brier.toFixed(3), 'Brier score', 'coin flip 0.250, lower is better') +
			tile(pct(s.coverage), 'Inside the 80% range', `${s.covered} of ${s.team_weeks} team scores`) +
			tile(f1(s.mean_abs_error), 'Average miss', 'points, projection vs actual') + '</div>';
		const math = '<p>The Brier score is the average of (p − outcome)² over games, where outcome is 1 if the team won; always saying 50% scores 0.250. ' +
			`Log loss, the average of −log(p given to what happened) with p clipped to [0.001, 0.999], is <strong>${s.log_loss.toFixed(3)}</strong> against 0.693 for a coin flip. ` +
			`The share of scores inside the 80% range has a Wilson 95% interval of ${ci}; if that interval leaves out 80%, the ranges are miscalibrated, not just unlucky.</p>` +
			'<p>Calibration, grouped by the favorite\'s win probability. A calibrated forecast\'s favorites win about as often as it said:</p>' +
			'<div class="table-wrapper"><table class="dive-table"><thead><tr><th>Favorite\'s win probability</th><th>Games</th><th>Forecast said</th><th>Favorite won</th></tr></thead><tbody>' +
			s.calibration.filter((c) => c.n).map((c) => `<tr><td>${pct(c.lo)}–${pct(c.hi)}</td><td>${c.n}</td><td>${pct(c.mean_p)}</td><td>${pct(c.wins / c.n)} (${c.wins})</td></tr>`).join('') +
			'</tbody></table></div>';
		return section('dive-forecasts', `How the forecasts are doing (${s.games} games)`, takeaway, body, math);
	}

	async function renderSeason() {
		const slots = { luck: 'dive-season-luck', starters: 'dive-season-starters', pickups: 'dive-season-pickups' };
		const els = Object.fromEntries(Object.entries(slots).map(([k, id]) => [k, document.getElementById(id)]));
		if (!els.luck) return;
		let d;
		try { d = await dive(); } catch (e) { return; }
		if (!d) return;
		nTeams = Object.keys(d.managers).length;
		els.luck.innerHTML = '<p class="note pointer">Playoff and title odds, and how the weekly forecasts are doing, are on the <a href="forecasts.html">Forecasts page</a>.</p>' + seasonLuck(d);
		if (els.starters) els.starters.innerHTML = seasonStarters(d);
		if (els.pickups) els.pickups.innerHTML = seasonPickups(d);
		const sel = document.getElementById('relied-team');
		if (sel) {
			reliedChoice = reliedChoice || sel.value;
			sel.value = reliedChoice;
			sel.addEventListener('change', () => { reliedChoice = sel.value; drawRelied(d, reliedChoice, 'relied-chart', 'relied-box', 'relied-count'); });
			drawRelied(d, reliedChoice, 'relied-chart', 'relied-box', 'relied-count');
		}
		drawTop20(d);
		// These sections describe the current season only; hide them when the page's season picker is on another year.
		// The picker starts with a placeholder and is filled in later by league-data.js, so recheck when its options change.
		const picker = document.getElementById('season-select');
		const sync = () => {
			const chosen = picker && /^\d+$/.test(picker.value) ? picker.value : null;
			const current = !chosen || chosen === d.league_id;
			Object.values(els).forEach((el) => { if (el) el.style.display = current ? '' : 'none'; });
		};
		if (picker) {
			picker.addEventListener('change', sync);
			new MutationObserver(sync).observe(picker, { childList: true });
		}
		sync();
	}

	// ------------------------------------------------------------ forecasts page (forecasts.html)

	function fcThisWeek(d, r) {
		if (d.champion) {
			return section('dive-this-week', 'This week', '', `<p class="note">The season is over: ${who(d, d.champion)} won the title. The next forecasts come with next season's draft.</p>`, '');
		}
		if (!r || r.season !== d.season || r.week <= d.week) {
			return section('dive-this-week', `Week ${d.week + 1}`, '', `<p class="note">Week ${d.week + 1}'s forecasts lock Thursday morning, before the first kickoff. Until then, week ${d.week}'s results against its forecast are on <a href="weekly.html">Recaps</a>.</p>`, '');
		}
		const by = Object.fromEntries(r.managers.map((m) => [m.username, m]));
		const rng = (m) => (m ? `${f1(m.p50)} <small>(${f1(m.p10)}–${f1(m.p90)})</small>` : '');
		const rows = r.matchups.map((g) => {
			const a = by[g.a], b = by[g.b];
			return `<tr><td>${who(d, g.a)}</td><td><strong>${pct(g.p_a)}</strong></td><td>${rng(a)}</td><td>${who(d, g.b)}</td><td><strong>${pct(g.p_b)}</strong></td><td>${rng(b)}</td></tr>`;
		}).join('');
		const body = '<p class="note">Win probability, then the projected score with its 80% range. Live scores are on <a href="index.html">This Week</a>.</p>' +
			'<div class="table-wrapper"><table class="dive-table"><thead><tr><th>Team</th><th>Win</th><th>Projected</th><th>Opponent</th><th>Win</th><th>Projected</th></tr></thead><tbody>' + rows + '</tbody></table></div>';
		return section('dive-this-week', `Week ${r.week} ${fcTag(`locked ${shortDate(r.generated)}`)}`, '', body, '');
	}

	function fcByWeek(d) {
		const s = d.grading.season;
		if (!s) return '';
		const weeks = [...new Set(s.matchups.map((m) => m.week))].sort((a, b) => a - b);
		const rows = weeks.map((w) => {
			const ms = s.matchups.filter((m) => m.week === w);
			const fav = ms.filter((m) => !m.upset).length;
			const brier = ms.reduce((t, m) => t + (m.p_a - (m.pts_a > m.pts_b ? 1 : 0)) ** 2, 0) / ms.length;
			const tw = Object.values(d.teams).map((t) => t.weeks.find((x) => x.week === w)).filter((x) => x && x.p10 != null);
			const inside = tw.filter((x) => x.score >= x.p10 && x.score <= x.p90).length;
			return `<tr><td><a href="weekly.html">${w}</a></td><td>${fav}–${ms.length - fav}</td><td>${ms.length - fav}</td><td>${brier.toFixed(3)}</td><td>${inside}/${tw.length}</td></tr>`;
		}).join('');
		const total = `<tr class="total"><td>Season</td><td>${s.favorite_wins}–${s.games - s.favorite_wins}</td><td>${s.games - s.favorite_wins}</td><td>${s.brier.toFixed(3)}</td><td>${s.covered}/${s.team_weeks}</td></tr>`;
		const body = '<p class="note">Each week\'s locked forecasts, graded once the games were played. A Brier score of 0.250 is what always saying 50% would get; lower is better.</p>' +
			'<div class="table-wrapper"><table class="dive-table"><thead><tr><th>Week</th><th>Favorites</th><th>Upsets</th><th>Brier</th><th>Inside 80% band</th></tr></thead><tbody>' + rows + total + '</tbody></table></div>';
		return section('dive-by-week', 'Week by week', '', body, '');
	}

	async function renderForecasts() {
		const el = document.getElementById('fc-week');
		if (!el) return;
		let d;
		try { d = await dive(); } catch (e) { return; }
		if (!d) return;
		nTeams = Object.keys(d.managers).length;
		let r = null;
		try { r = await getJSON('assets/data/week_report.json'); } catch (e) { r = null; }
		el.innerHTML = fcThisWeek(d, r);
		document.getElementById('fc-odds').innerHTML = seasonOdds(d);
		document.getElementById('fc-weeks').innerHTML = fcByWeek(d);
		document.getElementById('fc-record').innerHTML = seasonForecasts(d);
	}

	// ------------------------------------------------------------ profile page (user.html)

	async function renderProfile() {
		const el = document.getElementById('dive-profile');
		if (!el) return;
		const username = (new URLSearchParams(location.search).get('username') || '').toLowerCase();
		let d;
		try { d = await dive(); } catch (e) { return; }
		if (d && !username) { renderDirectory(d, el); return; }
		if (!d || !username || !d.managers[username]) return;
		nTeams = Object.keys(d.managers).length;
		const L = d.luck.teams.find((t) => t.username === username);
		const O = d.playoff_odds && d.playoff_odds.teams.find((t) => t.username === username);
		const S = d.players.season.teams.find((t) => t.username === username);
		const T = d.teams[username];
		if (!L || !S || !T) return;
		let r = null;
		try { r = await getJSON('assets/data/week_report.json'); } catch (e) { r = null; }
		const next = r && r.season === d.season && r.week > d.week ? r.managers.find((m) => m.username === username) : null;
		const standing = [...d.luck.teams].sort((a, b) => (b.wins + 0.5 * b.ties - a.wins - 0.5 * a.ties) || (b.points_for - a.points_for)).findIndex((t) => t.username === username) + 1;
		const seed = O && O.p_playoffs > 0 ? roundRow(O.seed_probs).indexOf(Math.max(...roundRow(O.seed_probs))) + 1 : null;
		const st = O ? settledStages(d.playoff_odds, d) : null;
		const bp = S.best_pickup;

		// What happened: results only, apart from the two luck-vs-forecast numbers, which are marked.
		const soFar = `<p class="note">Through week ${d.week}. League-wide versions are on the <a href="season.html">Season page</a>.</p>` +
			'<div class="scorecard">' +
			tile(`${L.wins}–${L.losses}${L.ties ? '–' + L.ties : ''}`, 'Record', `${ordinal(standing)} in the standings`) +
			tile(`#${L.pf_rank}`, 'Points scored', `${f1(L.points_for)} total; #${L.pa_rank} in points against`) +
			tile(signed(L.luck_vs_allplay), 'Luck vs all-play', `all-play ${L.allplay_wins}–${L.allplay_losses}`) +
			tile(signed(L.luck_vs_forecast), `Luck vs forecast ${fcMini}`, `forecasts expected ${f1(L.expected_wins)} wins`) +
			tile(f1(S.bench_points), 'Left on the bench', 'season points a best lineup would have added') +
			tile(`$${T.faab_spent}`, 'FAAB spent', T.faab_spent ? `${f2(T.waiver_points / T.faab_spent)} starter points per dollar` : 'no winning claims yet') +
			'</div>' +
			`<h4>Who ${who(d, username)} has relied on</h4><p class="note">Season points scored as a starter. Colors show position: ${POS_LEGEND}. A white outline marks a waiver or free-agent pickup. Labels give the draft slot (round.pick) or how and when the player was added.</p>` +
			'<p class="note" id="profile-relied-count"></p><div class="chart-box" id="profile-relied-box"><canvas id="profile-relied-chart"></canvas></div>' +
			'<h4>Pickups</h4>' +
			`<p>Waiver claims have produced <strong>${f1(T.waiver_points)}</strong> starter points for $${T.faab_spent} of FAAB, and free-agent adds <strong>${f1(T.free_agent_points)}</strong> more.` +
			(bp ? ` Best pickup: <strong>${esc(bp.name)}</strong> (${esc(bp.pos)}), ${f1(bp.pts)} points in ${plural(bp.starts, 'start')} ${acqBadge(bp.acq)}.` : '') + '</p>';
		const soFarMath = '<p>Luck vs all-play is actual wins minus the share of the league outscored each week, summed. Luck vs forecast is actual wins minus the sum of the locked weekly win probabilities. Starter points per dollar counts only waiver claims, since free-agent adds cost nothing.</p>';

		// What will happen: forecasts only.
		const outlook = '<div class="scorecard">' +
			(O ? (st && st.playoffs
				? tile(O.p_playoffs >= 1 ? 'In' : 'Out', 'Playoffs', O.p_playoffs >= 1 ? `the ${ordinal(seed)} seed` + (st.round1 ? (O.p_semis >= 1 ? ', won round 1' : ', lost in round 1') : '') : 'missed the playoffs')
				: clinchState(d, username) === 'Clinched' ? tile('Clinched', 'Playoffs', `in whatever happens in week ${d.clinch.week}; most likely the ${ordinal(seed)} seed`)
				: clinchState(d, username) === 'Out' ? tile('Out', 'Playoffs', `eliminated whatever happens in week ${d.clinch.week}`)
				: tile(pctSmall(O.p_playoffs), 'Make playoffs', seed ? `most likely the ${ordinal(seed)} seed` : 'out in every simulation')) : '') +
			(O && d.playoff_odds.title_odds && O.p_playoffs > 0 ? (eliminated(O, st)
				? tile('Out', 'Win the title', 'knocked out of the bracket')
				: tile(pctSmall(O.p_title), 'Win the title', st.final ? 'in the final' : `reach the final ${pctSmall(O.p_final)}`)) : '') +
			(next ? tile(pct(next.win_prob), `Week ${r.week} win chance`, `vs ${who(d, next.opponent)}; projected ${f1(next.p50)} (${f1(next.p10)}–${f1(next.p90)})`)
				: tile('Thu', `Week ${d.week + 1} forecast`, 'appears once Thursday\'s forecast is locked')) +
			'</div>' +
			'<h4>Each week against the Thursday projection</h4><p class="note">Blue bar: the 80% band locked before kickoff. Dash: the projection. Dot: the actual score, green for a win and red for a loss.</p>' +
			'<div class="chart-box" id="weeks-box" style="height: 320px"><canvas id="weeks-chart"></canvas></div>' +
			'<p class="note">League-wide odds and the forecasts\' full record are on the <a href="forecasts.html">Forecasts page</a>.</p>';
		const outlookMath = '<p>Playoff and title odds come from simulating the rest of the season and the bracket 10,000 times from current rosters and projections. Each week\'s band and projection were locked the Thursday before that week\'s games.</p>';

		el.innerHTML = section('dive-profile-section', d.champion ? `${esc(d.season)} season` : `${esc(d.season)} so far`, '', soFar, soFarMath) +
			(d.champion
				? section('dive-profile-outlook', 'How it ended', '', `<p>${d.champion === username ? `<strong>${who(d, username)} won the title.</strong>` : `${who(d, d.champion)} won the title.`}</p>` +
					'<h4>Each week against the Thursday projection</h4><div class="chart-box" id="weeks-box" style="height: 320px"><canvas id="weeks-chart"></canvas></div>', '')
				: section('dive-profile-outlook', `Outlook ${fcTag(`simulated after week ${d.week}`)}`, '', outlook, outlookMath));
		drawWeeks(d, username);
		drawRelied(d, username, 'profile-relied-chart', 'profile-relied-box', 'profile-relied-count');
	}

	// The Managers page (user.html with no ?username=): this season's managers in standings order.
	function renderDirectory(d, el) {
		const odds = Object.fromEntries(((d.playoff_odds || {}).teams || []).map((t) => [t.username, t]));
		const order = [...d.luck.teams].sort((a, b) => (b.wins + 0.5 * b.ties - a.wins - 0.5 * a.ties) || (b.points_for - a.points_for));
		const cards = order.map((t, i) => {
			const m = d.managers[t.username] || {}, o = odds[t.username];
			return `<a class="team-card manager-card" href="user.html?username=${encodeURIComponent(t.username)}">` +
				(m.avatar ? `<img src="${esc(m.avatar)}" alt="" loading="lazy">` : '<span class="avatar-blank"></span>') +
				`<span class="who"><strong>${who(d, t.username)}</strong><small>${teamName(d, t.username)}</small></span>` +
				`<span class="nums">${ordinal(i + 1)} · ${t.wins}–${t.losses}${t.ties ? '–' + t.ties : ''}` + (o ? `<small>${clinchState(d, t.username) === 'Clinched' ? 'clinched a playoff spot' : clinchState(d, t.username) === 'Out' ? 'eliminated' : `playoffs ${pctSmall(o.p_playoffs)}`}</small>` : '') + '</span></a>';
		}).join('');
		el.innerHTML = section('dive-directory', `${esc(d.season)} managers`, '',
			`<p class="note">In standings order through week ${d.week}. Past managers are on the <a href="alltime.html">History</a> page.</p><div class="team-cards manager-grid">${cards}</div>`, '');
	}

	// ------------------------------------------------------------ wiring

	document.addEventListener('DOMContentLoaded', () => {
		if (document.getElementById('dive-week')) {
			renderWeek();
			const sel = document.getElementById('week-select');
			if (sel) sel.addEventListener('change', (e) => renderWeek(parseInt(e.target.value, 10)));
		}
		renderSeason();
		renderProfile();
		renderForecasts();
	});
})();
