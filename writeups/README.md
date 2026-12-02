# Writeups

Statistical writeups about our league: fourteen teams, half-PPR, head-to-head, running since 2016 (MyFantasyLeague 2016–19, Yahoo 2020–21, Sleeper since 2022). All six were written in September 2026 from data through 2025. Most use the four Sleeper seasons, weeks 1–14, because only Sleeper keeps every pick, lineup and failed waiver bid.

## Reading and rebuilding

Each writeup is a `.pdf` with its `.tex` source beside it, and GitHub renders the PDFs in the browser. Three are generated: a script writes the `.tex` and runs `pdflatex` twice (you need the `plex-sans` LaTeX package). The other three are hand-written LaTeX with numbers copied from scripts' printed output; rebuild them with `pdflatex <name>.tex` here.

The API caches the scripts read are gitignored, so on a fresh clone run these from `data-extraction/` in order (standard library only, public Sleeper API):

```bash
python3 season_skill.py      # matchups, rosters, transactions -> output/sleeper/season_skill_cache.json
python3 draft_grades.py      # value of every pick -> output/draft_grades.json
python3 predict_quality.py   # ridge model -> output/predict_quality.json
python3 make_onepager.py     # writes and compiles manager_ranks.tex
python3 manager_pages.py     # writes and compiles manager_detail.tex
python3 make_gordon_page.py  # writes and compiles why_we_suck.tex
```

One gap: several of these read `output/sleeper/weekly_stats_byweek.json` (per-week points, 2022–2025), and no committed script writes it. `extend_draft_history.py` writes the same structure for 2016–18 and is the template.

## The writeups

Read `good_manager` first. `skill_ceiling` is the earlier single-league version of the same analysis: its variance table is identical (σ² = 499.5, τ² = 20.3, ρ = 0.039 over 770 manager-weeks), and it ends by saying one league cannot establish a general ceiling. `good_manager` adds 252 other leagues and finds the ceiling varies by league. `skill_ceiling` keeps two tables the later paper dropped: win probability by talent edge, and how many weeks it takes to measure a manager.

| File | Question | Headline | Data | Rebuilt by |
|---|---|---|---|---|
| `good_manager` | How much of a weekly score is persistent manager quality, and does that depend on the league? | ICC 0.039 here pooled (median 0.110 season by season); median 0.294 across 252 public leagues | This league 2022–2025: 770 manager-weeks, 798 picks, 1,089 waiver auctions; 252 Sleeper leagues, 2025; MFL 2016–17 drafts | `variance_budget.py`, `crawl_leagues.py`, `multileague_icc.py`; hand-written |
| `skill_ceiling` | The same variance budget, this league only | κ = 0.143; a manager 1 SD above average wins 55.7% of weeks; reliability 0.80 needs about 99 weeks | This league 2022–2025 | `variance_budget.py`; hand-written |
| `two_ways_to_lose` | Which of draft, acquisition and lineup explains wins, and where do two managers fall short? | Wins per SD: draft +1.19, lineup +0.54, waivers +0.33; R² = 0.378 | 56 manager-seasons, 2022–2025 | Partly traced, see below |
| `why_we_suck` | Are early-round busts misjudgment or injury, and does anything predict them? | 26 of 36 early busts were injuries; early RB/WR/TE picks under 25 bust 23% of the time against 8% at 25–28 | 798 Sleeper picks, 2022–2025 | `make_gordon_page.py` |
| `manager_ranks` | How well do six measurable behaviours predict a season's wins? | 6% of variance out of sample, against a ceiling near 23% | 56 manager-seasons, 14 managers ranked | `predict_quality.py`, `make_onepager.py` |
| `manager_detail` | Which picks and claims produced two managers' numbers? | Lists, no single estimate | Sleeper picks and FAAB claims, 2022–2025 | `manager_pages.py` |

In `good_manager`, σ̂ = 22.4 points against τ̂ = 4.5 for this league. A manager 1 SD above average wins 55.7% of weeks here and 67.6% in the median public league; on a like-for-like single-season basis this league sits near the 15th percentile. Dropping each league's two lowest scorers moves the sample median from 0.294 to 0.164, and the median worst team scores 80% of its league average against 93% here, which the paper reads as disengagement. Early-round draft value correlates at r = 0.805 with the shrunken manager effect, yet draft scores do not carry across eras (r = −0.157, 95% CI [−0.67, +0.46]). The validation section reports a miss: the weekly model predicts a talent spread in season records 1.6 times what the records show.

In `two_ways_to_lose`, waiver production has raw r = +0.01 with wins and partial r = +0.25 once draft value is held fixed, since a failed draft forces a manager onto the wire. It profiles `Gordonulus` (early-round bust rate 38%, league 16%) and `mikeion` (10.3 claims a season, league mean 30.3). Its points-per-FAAB-dollar column counts all points after a claim, started or not, while `manager_ranks` counts started weeks only, so they disagree (4.1 against 0.9 for the same manager). No single script produces it. The z-score table matches `manager_profile.py` exactly (its tracked output); the per-pick draft figures match `output/draft_grades.json` as `scouting_report.py` prints them; the claim win rate and price per claim match `faab_auctions.py`. The regression table is reproduced by least squares of wins on the standardized draft, lineup and waiver columns of `output/what_wins.json`, but no committed script fits it or the partial correlations.

`why_we_suck` is a one-page narrative written to one manager. Injuries are 72% of early busts (95% interval [56%, 84%]); the under-25 bust ratio is 3.0 [1.3, 6.7], permutation p = 0.008 from 200,000 shuffles. The page warns the age bands were chosen after looking, across about twenty comparisons. Only its pick table is computed; the other numbers are fixed text in the script, and the Bonferroni sentence starts from p = 0.005, which does not match the 0.008.

`manager_ranks` fits a ridge regression of season wins on six behaviours and scores it by leave-one-out cross-validation. The ceiling comes from season win rates: SD 0.152, of which a fair coin over fourteen games gives 0.134, leaving 0.072 for real differences. The six columns reach 6% (11% against points scored). These prose figures are typed into `make_onepager.py`; only the table and counts regenerate.

## Models used across the project

### Variance components and the skill-to-noise ratio

$Y_{mt} = \mu + \alpha_m + \varepsilon_{mt}$ with $\mathrm{Var}(\alpha_m) = \tau^2$, $\mathrm{Var}(\varepsilon_{mt}) = \sigma^2$, ICC $\rho = \tau^2/(\tau^2+\sigma^2)$. The margin carries the noise twice, so a manager $c$ SDs above average wins with probability $\Phi(c\kappa)$, $\kappa = \tau/(\sigma\sqrt2) = \sqrt{\rho/(2(1-\rho))}$. `variance_budget.py` fits it by unbalanced one-way ANOVA with a bootstrap over managers (B = 2000); `multileague_icc.py` applies the same estimator to each of the 252 leagues. It assumes an additive persistent effect, independent noise and a roughly normal margin. Limitations: $\hat\tau^2$ is truncated at zero, $\alpha_m$ absorbs anything persistent (including a draft that broke well), and the 1.6-fold validation gap fits heavy tails or schedule correlation.

### Hierarchical model pooled across leagues

`data-extraction/stan/multileague.stan` models $\log\tau_l$ and $\log\sigma_l$ as linear in league covariates (size, PPR, superflex) plus league random effects, with non-centred manager effects and a Student-t likelihood whose degrees of freedom are estimated. The sign of `d_rho = b_tau - b_sig` says whether a covariate raises the ICC. It is written and not yet fitted: no script builds its data or runs it, and `good_manager` lists it as the next step. Its input is a snowball sample with one season per league.

### Draft value above replacement and slot

`draft_grades.py` and `extend_draft_history.py` (MFL) score a pick as weeks 1–14 points, minus replacement at the position (a greedy fill of every starting slot in the league), minus the mean value of picks within ±12 pick numbers. A bust is 50 or more below; a steal in rounds 8–14 is 50 or more above. The writeups flag that −50 and ±12 are free parameters, the slot curve is fitted on the picks it scores, and replacement uses season totals although lineups are weekly.

### Draft, acquisition and lineup accounting

Optimal lineup points = drafted starters + acquired starters + points left on the bench, which averages 1,084 + 418 + 121 = 1,623 per manager-season here (`good_manager`); `season_skill.py`, `what_wins.py` and `manager_profile.py` compute the pieces. `faab_auctions.py` rebuilds each player-week as a first-price sealed-bid auction from Sleeper's failed claims; overpay is the winning bid minus the top losing bid. Attribution matters: counting waiver points only in started weeks cut every manager's production by a median of 65% and reordered the table.

### Persistence, reliability and multiplicity

`persistence.py` checks year-to-year correlations, top-four repeats, and whether the best record beats chance after correcting for having picked the best of $k$ managers, $1-(1-p)^k$. The cross-era comparison uses a Fisher-z interval and Spearman-Brown disattenuation. With twelve to fourteen managers, all are low-powered.

### Projection intervals by residual bootstrap (site)

`archive_projections.py` stores Sleeper's projection and the actual line for every player-week since 2018. `draft_report.py` groups 2024–2025 residuals by position and projection band (whole position if a band has fewer than 30), scores a no-show as zero, and sums each starter's projection plus a resampled residual 10,000 times; the 10th and 90th percentiles give the 80% interval. Starters are independent draws, which understates variance for a quarterback stacked with his receiver. Archived projections before 2026 may have been updated after kickoff.

### Monte Carlo matchups and playoff odds

`week_report.py` pairs two teams' simulated totals and reports the share of draws each team leads. It runs Thursday before kickoff on the starters actually set and writes `site/assets/data/weeks/<season>_w<week>.json` once, refusing to overwrite without `--force`. The weekly analysis (`data-extraction/weekly_dive.py`, shown on the Recaps, Season and Managers pages; design in `docs/plans/2026-12-01-weekly-deep-dive/plan.md` and `docs/plans/2026-12-01-site-organization/plan.md`) adds playoff and title odds from week 12: simulate the remaining weeks and Sleeper's 8-team bracket with each team's best legal lineup, rank by wins then points for (which reproduces Sleeper's own seeding), and report P(playoffs), P(each seed 1–8), and the chance of winning each round. Best legal lineups flatter inattentive teams.

### Forecast scoring and luck

The homepage scorecard (`site/assets/js/dashboard.js`) grades locked forecasts by favorite's record, Brier score (coin flip 0.250), 80% band coverage and mean absolute error. The weekly dive adds log loss (coin flip 0.693), a Wilson interval on coverage, and a calibration table in bins of 0.1. Luck is actual minus expected wins (the sum of locked win probabilities), and actual wins against the all-play record (teams outscored each week, out of 13). The script asserts that luck sums to zero across the league and all-play wins sum to 91 a week. Its first result worth a look: through 2026 week 12 the 80% bands caught 124 of 168 team scores, 74% with a Wilson 95% interval of 67–80%, so the bands run narrow (`site/assets/data/dives/2026_w12.json`). `good_manager` gives the season version: points scored explain R² = 0.484 of wins, and adding points allowed gives 0.719. Expected wins inherit any miscalibration in the forecasts, and one season leaves few games per calibration bin. The dive also tags each top starter as drafted, waiver, free agent or trade, the draft/acquisition/lineup split applied weekly.

## Proposals for future work

### Refresh every writeup with the 2026 season (medium)

After the championship, 2026 is the fifth Sleeper season. Seasons and league IDs are hard-coded in `season_skill.py`, `draft_grades.py`, `what_wins.py`, `predict_quality.py` and `persistence.py`; add 2026, rerun, and report how the ICCs, draft persistence and the six-behaviour model move.

### Test the under-25 bust finding on the 2026 draft (small, good entry point)

`why_we_suck` says "the real test is whether it holds in 2026." 2026 outcomes were unknown when that was written, so the 2026 picks are a holdout. Fix the age bands and bust threshold in advance, then compare 2026 bust rates by band with an exact or permutation interval.

### Weekly manager quality with partial pooling (small to medium, good entry point)

Shrink each manager's running mean toward the league mean with weight $n\tau^2/(n\tau^2+\sigma^2)$, using the 2022–2025 variance budget as the prior. That weight equals the Spearman-Brown reliability, 0.362 after a full season (`skill_ceiling`). Publish it weekly with an interval, then add season-specific effects to separate roster from person.

### Pin down the `two_ways_to_lose` pipeline (small)

Write one script that prints every number in the writeup, starting from the matches above, and a writer for `weekly_stats_byweek.json`. Also compute the prose numbers in `make_onepager.py` and `make_gordon_page.py` and fix the p = 0.005 versus 0.008 mismatch.

### 2026 forecast retrospective (medium)

The 2026 snapshots are the first forecasts here known to predate kickoff. Score them by Brier and log loss against baselines (coin flip, points-for to date, projection difference alone), draw a reliability diagram for the win probabilities, split Brier into reliability and resolution, and check calibration beyond the 80% band with a PIT histogram of team totals.

### Grade the title odds (small)

Title odds now run through weeks 15–17 using Sleeper's projections for those weeks. After the final, check how the favorites did, and whether projecting playoff weeks from preseason-style projections holds up.

### FAAB efficiency (medium)

With the 1,089 auctions plus 2026, counting started weeks only, measure starter points per dollar by price band and manager, and ask whether higher bids buy more starter points after conditioning on the player's projection at claim time. Remaining budget gives a shadow price to estimate week by week.

### Start/sit decisions against pre-game projections (small to medium)

Hindsight lineup efficiency spans only 91.1%–94.1% and does not register in the variance budget. Judge each lineup against the projection-optimal lineup from that roster at lock, and split bench points into decision error and outcome variance: process against outcome. Only 2026 projections are known to be pre-game.

### Fit the Stan model and measure disengagement (large)

Write the driver for `multileague.stan` (regenerate scores with `crawl_leagues.py`), report posterior `d_rho` for each covariate, and compare with the ANOVA estimates. `good_manager` inferred disengagement from low scores; per-league transaction counts would test it.

### Correlated lineup simulation (medium)

Estimate residual correlation between a quarterback and his receivers, and within an NFL game, from the 2024–2025 archive (it stores team and opponent), add a shared game-level draw to `simulate`, and check whether coverage and calibration improve. This is the first thing to try on the narrow bands above: independent starters understate a team's variance, which is one candidate cause of 74% coverage on a nominal 80%.
