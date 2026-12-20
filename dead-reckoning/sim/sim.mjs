// node dead-reckoning/sim/sim.mjs GAMES PLAYERS 'style,style,...' '{"BAL overrides"}'
import { BAL, newGame, resolve, rng } from '../engine.js';
import { crewPlans } from '../bots.js';
import { startRound } from '../engine.js';
const [N = 2000, P = 5, mixArg = 'smart,fair,hero,greedy,smart,fair', over = '{}'] = process.argv.slice(2);
Object.assign(BAL, JSON.parse(over));
const pool = mixArg.split(',');
const r = rng(12345);
const st = {}; let surv = 0, rounds = 0, ties = 0;
for (let g = 0; g < +N; g++) {
  const ids = Array.from({ length: +P }, (_, i) => 'p' + i);
  const style = Object.fromEntries(ids.map((id, i) => [id, pool[(i + g) % pool.length]]));
  let G = newGame(ids, 1000 + g);
  while (!G.over) {
    const plans = crewPlans(G, style, r);
    G = resolve(G, plans);
    if (!G.over) G = startRound(G);
  }
  if (G.over.how === 'survived') surv++;
  rounds += G.round; if (G.over.winners.length > 1) ties++;
  ids.forEach(id => { const s = style[id]; st[s] ??= { n: 0, w: 0 }; st[s].n++; if (G.over.winners.includes(id)) st[s].w += 1 / G.over.winners.length; });
}
console.log(`${P}p ${N} games: survived ${(100 * surv / N).toFixed(0)}%, avg rounds ${(rounds / N).toFixed(1)}, ties ${(100 * ties / N).toFixed(0)}%`);
for (const [s, v] of Object.entries(st)) console.log(`  ${s.padEnd(7)} win ${(100 * v.w / v.n * +P).toFixed(0)}% of fair share`);
