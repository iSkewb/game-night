// node smash-grab/sim/sim.mjs HEISTS PLAYERS '{"T overrides"}'
import { T, makeMap, newHeist, step, botThink, moveThief, endHeist, spawnPoint, rng } from '../world.js';
const [N = 100, NP = 5, over = '{}'] = process.argv.slice(2);
Object.assign(T, JSON.parse(over));
const r = rng(777);
const tot = { bank: 0, lost: 0, busts: 0, safes: 0, alarms: 0, loot: 0, lootAll: 0, coinsLeft: 0, mean: [0, 0], greed: {} };
for (let h = 0; h < +N; h++) {
  const ids = Array.from({ length: +NP }, (_, i) => 'b' + i);
  const M = makeMap(1000 + h, ids.length), H = newHeist(M, ids, 1, r);
  const P = {}, mem = {};
  ids.forEach((id, k) => { P[id] = { ...spawnPoint(M, k, ids.length), a: -1.57 }; mem[id] = { greed: 400 + (k % 3) * 300, mean: k % 2, safe: k % 3 !== 2 }; });
  const dt = .1;
  while (H.t > 0) {
    const acts = [];
    ids.forEach(id => {
      const S = H.pl[id], p = P[id];
      if (S.kick && S.kick.k !== mem[id].kick) { mem[id].kick = S.kick.k; p.x += S.kick.x * .3; p.z += S.kick.z * .3; }
      if (S.bust && H.clock >= S.bust && !mem[id].respawned) { Object.assign(p, spawnPoint(M, 0, 1)); mem[id].respawned = 1; }
      if (H.clock < S.bust) mem[id].respawned = 0;
      const d = botThink(M, H, P, id, mem[id], r);
      moveThief(M, H, p, id, d, dt);
      if (d.act) acts.push({ uid: id, ...d.act });
    });
    step(M, H, P, acts, dt, r);
  }
  const res = endHeist(M, H, P);
  ids.forEach((id, k) => {
    const b = H.pl[id].bank || 0;
    tot.bank += b; tot.lost += res[id].lost; tot.busts += H.pl[id].busts || 0;
    tot.mean[k % 2] += b; tot.greed[mem[id].greed] = (tot.greed[mem[id].greed] || 0) + b;
  });
  tot.safes += Object.values(H.safes).filter(s => s.open).length / Math.max(1, M.safes.length);
  tot.alarms += H.alarm; tot.loot += Object.keys(H.taken).length; tot.lootAll += M.loot.length; tot.coinsLeft += H.coins.length;
}
const n = +N, np = +NP;
console.log(`${np}p ${n} heists: bank/player $${(tot.bank / n / np).toFixed(0)}, lost at end $${(tot.lost / n / np).toFixed(0)}, busts/player ${(tot.busts / n / np).toFixed(2)}, safes opened ${(100 * tot.safes / n).toFixed(0)}%, alarms ${(100 * tot.alarms / n).toFixed(0)}%, loot taken ${(100 * tot.loot / tot.lootAll).toFixed(0)}%, coins left ${(tot.coinsLeft / n).toFixed(1)}`);
console.log(`  shovers vs nice (avg bank): ${(tot.mean[1] / Math.floor(np / 2) / n).toFixed(0)} vs ${(tot.mean[0] / Math.ceil(np / 2) / n).toFixed(0)} | by greed: ${Object.entries(tot.greed).map(([g, v]) => g + ':' + (v / n / (np / 3)).toFixed(0)).join(' ')}`);
