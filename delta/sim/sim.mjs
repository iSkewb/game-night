// Bot games for balance checks: node delta/sim/sim.mjs [games] [players] [cities 0|1] [JSON changes to BAL]
import { BAL, CITIES, newGame, setupOrder, turnOrder, cost, apply, endRound, finalScore, ranking } from '../rules.js';
import { botPlan, botMove, botSetup } from '../bot.js';
const [G = 100, n = 3, useCities = 0] = process.argv.slice(2, 5).map(Number);
Object.assign(BAL, JSON.parse(process.argv[5] || '{}'));
const sum = { ship: 0, farm: 0, mon: 0, coins: 0, total: 0 }, seat = Array(n).fill(0), won = {}, played = {}; let top = 0;
for (let g = 0; g < G; g++) {
  const c = CITIES.slice().sort(() => Math.random() - .5), s = newGame(n, useCities ? c : null);
  setupOrder(n).forEach(([p, t]) => apply(s, p, botSetup(s, p, t), 0));
  while (s.r <= BAL.rounds) {
    const plans = s.vp.map((_, p) => botPlan(s, p)), ord = turnOrder(s);
    for (let k = 0; k < 3; k++) for (const p of ord) { const m = botMove(s, p, plans[p][k]); if (m && cost(s, p, m) == null) throw Error('illegal ' + JSON.stringify(m)); if (m) apply(s, p, m); else s.co[p] += BAL.cash; }
    endRound(s, plans);
  }
  const f = finalScore(s), w = ranking(f)[0]; seat[w.p]++; top += w.total;
  f.forEach(x => { Object.keys(sum).forEach(k => { sum[k] += x[k]; }); const k = s.city[x.p] || 'none'; played[k] = (played[k] || 0) + 1; if (x.p === w.p) won[k] = (won[k] || 0) + 1; });
}
console.log(`${G} games, ${n} players. Winner averages ${(top / G).toFixed(1)}.`);
console.log('Average VP:', Object.entries(sum).map(([k, v]) => `${k} ${(v / G / n).toFixed(1)}`).join(', '));
console.log('Wins by seat:', seat.map(x => Math.round(100 * x / G) + '%').join(' '));
if (useCities) console.log('Wins by city:', Object.keys(played).map(k => `${k} ${Math.round(100 * (won[k] || 0) / played[k])}%`).join(' '), `(fair ${Math.round(100 / n)}%)`);
