// node test/match.mjs [games] [players] [level] [minutes] : bot matches with no graphics
import { newGame, tick, score, hashOf } from '../src/sim.js';
import { FACTIONS, MAPS, AGES } from '../src/data.js';
const [,, G = 1, NP = 4, LV = 'hard', MIN = 30, V = 1] = process.argv, F = Object.keys(FACTIONS), MP = Object.keys(MAPS);
for (let g = 0; g < +G; g++) {
  const cfg = { seed: 1000 + g, map: MP[g % 4], mins: +MIN, pop: 120, players: Array.from({ length: +NP }, (_, i) => ({ name: 'P' + i, fac: F[(g + i * 3) % 8], color: i, team: i, bot: LV })) };
  const S = newGame(cfg), t0 = Date.now(); let worst = 0; const evs = {}; S.on = e => { evs[e.e] = (evs[e.e] || 0) + 1; };
  while (!S.over && S.t < 60 * 60 * 10) { const a = performance.now(); tick(S); const d = performance.now() - a; if (d > worst) worst = d;
    if (+V && S.t % 1200 === 0) console.log(`${S.t / 600}m`, S.P.map(p => p.dead ? 'dead' : `${p.fac[0]}A${p.age} v${S.units.filter(u => u.o === p.i && u.k === 'vil').length} m${S.units.filter(u => u.o === p.i && u.k !== 'vil').length} k${p.stat.kill} [${['f', 'w', 'g', 's'].map(r => p.res[r] | 0)}] idle${S.units.filter(u => u.o === p.i && u.k === 'vil' && !u.ord).length}`).join(' | ')); }
  console.log(cfg.map, 'over', S.over?.why, 'win', S.P.find(p => p.team === S.over?.team)?.fac, (S.t / 600).toFixed(1) + 'm', 'ms/tick', ((Date.now() - t0) / S.t).toFixed(2), 'worst', worst.toFixed(0), 'hash', hashOf(S)); if (+V) { console.log(evs); for (const p of S.P) console.log(p.fac, 'age2', (p.age2 / 600 || 0).toFixed(1), 'age3', (p.age3 / 600 || 0).toFixed(1), p.dec.join(','), 'score', score(S, p), JSON.stringify(p.stat)); }
}
