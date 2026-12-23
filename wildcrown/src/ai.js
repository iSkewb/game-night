// Computer players. They run inside the sim on every computer, and only ever give the same orders a person could.
import { UNITS, BLDS, TECHS, DECREES, TPS } from './data.js';
import { lockB, lockU, lockT, techCost, bldCost, unitCost, canPay, canPlace, findRes, freeFarm, isMil, bdist, ageNeed, decCost } from './sim.js';
import { TREE, GOLD, STONE, BERRY, FISH } from './map.js';

const LV = {
  easy:   { vil: 22, first: 480, gap: 200, wave: 7, grow: 3, slow: 3, tech: 1, max: 40 },
  normal: { vil: 42, first: 400, gap: 130, wave: 14, grow: 6, slow: 1, tech: 2, max: 75 },
  hard:   { vil: 56, first: 330, gap: 100, wave: 18, grow: 9, slow: 1, tech: 3, max: 200 },
  brutal: { vil: 60, first: 300, gap: 80, wave: 20, grow: 11, slow: 1, tech: 3, max: 200 },
};
const TECH_ORDER = ['nets', 'plow', 'axes', 'picks', 'cloak', 'barrow', 'saw', 'rotate', 'shaft', 'mel1', 'shot1', 'inf1', 'cav1', 'gamb', 'militia2', 'spear2', 'drill', 'nock', 'husband', 'coin', 'hull', 'sails', 'greased', 'carts', 'mill', 'irrig', 'deep', 'elite', 'galley2', 'mel2', 'shot2', 'inf2', 'cav2', 'militia3', 'spear3', 'archer2', 'skirm2', 'knight2', 'scout2', 'siege2', 'conscr', 'relicb', 'banking', 'ballis', 'powder', 'crane', 'mason', 'herbs', 'fervor'];
const MIX = {
  inf: { 1: ['militia', 'spear'], 2: ['militia', 'spear', 'archer', 'militia', 'ram'], 3: ['uu', 'militia', 'uu', 'spear', 'archer', 'cata', 'ram', 'treb'] },
  cav: { 1: ['spear', 'militia'], 2: ['knight', 'scout', 'knight', 'skirm', 'ram'], 3: ['uu', 'knight', 'uu', 'harcher', 'spear', 'cata', 'ram', 'treb'] },
  arc: { 1: ['spear', 'militia'], 2: ['archer', 'spear', 'archer', 'skirm', 'ram'], 3: ['archer', 'uu', 'gunner', 'spear', 'uu', 'balli', 'ram', 'treb'] },
};
const FLEET = { 2: ['galley', 'us', 'fire', 'us'], 3: ['galley', 'us', 'fire', 'us', 'cannon'] };
const PLAN = { 1: ['wood', 'granary', 'mine', 'barracks'], 2: ['smith', 'range', 'stable', 'market', 'siege', 'church', 'barracks'], 3: ['castle', 'univ', 'guild', 'stable', 'range', 'castle', 'siege'] };

export function think(S, p, go) {
  const A = p.ai ||= { n: 0, wave: 0, nextWave: 0, style: p.F.like, squad: null }, L = LV[p.level] || LV.normal; A.n++; if (A.n % L.slow) { return; }
  const R = S.R, n = S.n, sec = S.t / TPS, vils = [], army = [], fleet = [], boats = [], B = {}, un = []; let boom = [];
  for (const u of S.units) if (u.o === p.i && !u.gone) { if (u.k === 'vil') vils.push(u); else if (u.k === 'boom') boom.push(u); else if (u.k === 'fisher') boats.push(u); else if (UNITS[u.k].sea) fleet.push(u); else if (u.k !== 'walker') army.push(u); }
  for (const b of S.blds) if (b.o === p.i && !b.gone) { (B[b.k] ||= []).push(b); if (!b.done) un.push(b); }
  if (p.offer && S.t - p.offerAt > 20) go('d', p.offer[R.int(p.offer.length)]);
  const halls = (B.hall || []).filter(b => b.done), home = halls[0] || S.blds.find(b => b.o === p.i && !b.gone); if (!home) return; const hx = home.cx, hy = home.cy;
  const num = k => (B[k] || []).length, have = k => (B[k] || []).some(b => b.done);

  /* villagers: who works on what */
  const job = { f: [], w: [], g: [], s: [], b: [], x: [] };
  for (const v of vils) { const o = v.ord; if (!o) job.x.push(v); else if (o.t === 'farm') job.f.push(v); else if (o.t === 'gather') job[o.r === TREE ? 'w' : o.r === GOLD ? 'g' : o.r === STONE ? 's' : 'f'].push(v); else if (o.t === 'build') job.b.push(v); else if (o.t === 'ret') job[v.cr || 'x'].push(v); }
  const V = vils.length, share = p.age === 1 ? (V < 10 ? { f: .65, w: .35, g: 0, s: 0 } : { f: .56, w: .32, g: .12, s: 0 }) : p.age === 2 ? { f: .44, w: .25, g: .23, s: .08 } : { f: .4, w: .2, g: .31, s: .09 };
  const lack = p.age === 1 ? (V >= 17 && !lockT(S, p, 'age2') ? TECHS.age2.cost : null) : p.age === 2 && !lockT(S, p, 'age3') ? TECHS.age3.cost : null;
  for (const r of ['f', 'w', 'g', 's']) { const h = p.res[r]; share[r] *= h > 1500 ? .15 : h > 800 ? .45 : h > 450 ? .8 : h < 120 ? 1.35 : 1; if (lack && lack[r] && h < lack[r]) share[r] *= 1.35; } if (p.res.s > 700) share.s = 0;
  const want = {}; let ws = 0; for (const r in share) ws += share[r]; for (const r in share) want[r] = share[r] / ws * V; want.f = Math.max(p.age === 1 ? 5 : 2, want.f - boats.length * 1.3);
  const spot = (k, x, y, r0, r1) => { const s = BLDS[k].size; for (let i = 0; i < 26; i++) { const r = r0 + (r1 - r0) * i / 26, a = R(), b = R(), X = Math.round(x + (a * 2 - 1) * r - s / 2), Y = Math.round(y + (b * 2 - 1) * r - s / 2); if (!canPlace(S, p, k, X, Y)) continue; if (k === 'farm') return [X, Y]; let ok = true; for (let j = -1; j <= s && ok; j++) for (let q = -1; q <= s; q++) if (j < 0 || q < 0 || j === s || q === s) { const c = (Y + j) * n + X + q; if (S.blk[c] > 0 || (S.farm.has(c) && k !== 'farm')) { ok = false; break; } } if (ok) return [X, Y]; } return null; };
  const shore = (x, y, r0, r1) => { let best = null, bv = -1e9; for (let i = 0; i < 60; i++) { const r = r0 + (r1 - r0) * i / 60, X = Math.round(x + (R() * 2 - 1) * r) - 1, Y = Math.round(y + (R() * 2 - 1) * r) - 1; if (!canPlace(S, p, 'dock', X, Y)) continue; const f = findRes(S, FISH, X, Y, 12), v = (f >= 0 ? 60 : 0) - Math.abs(X - x) - Math.abs(Y - y) - ((X - n / 2) * (X - n / 2) + (Y - n / 2) * (Y - n / 2)) * .01; if (v > bv) { bv = v; best = [X, Y]; } } return best; };
  const builder = (x, y) => { let b = null, d = 1e9; for (const L of [job.x, job.w, job.f, job.g]) { for (const v of L) { if (v.taken) continue; const q = (v.x - x) * (v.x - x) + (v.y - y) * (v.y - y) + (L === job.x ? -99 : 0); if (q < d) { d = q; b = v; } } if (b && L === job.x) break; } return b; };
  const taken = []; const place = (k, x, y, r0, r1, c = 1) => { if (lockB(S, p, k) || !canPay(p, bldCost(p, k))) return false; const s = k === 'dock' ? shore(x, y, r0, r1) : spot(k, x, y, r0, r1); if (!s) return false; const L = []; for (let i = 0; i < c; i++) { const v = builder(s[0], s[1]); if (v) { v.taken = 1; taken.push(v); L.push(v.id); } } if (!L.length) return false; go('b', k, s[0], s[1], L); return true; };
  const send = (v, r) => {
    if (r === 'f') { const g = nearRes(BERRY, v, 15); if (g >= 0) { go('s', [v.id], { c: g }); return true; } const f = freeFarm(S, v); if (f) { go('s', [v.id], { id: f.id }); return true; } if (un.filter(b => b.k === 'farm').length < 4) { const D = [home, ...(B.granary || []).filter(b => b.done)], h = D[R.int(D.length)]; if (canPay(p, bldCost(p, 'farm')) && !lockB(S, p, 'farm')) { const s = (spot('farm', h.cx, h.cy, 3, 8) || spot('farm', home.cx, home.cy, 5, 14)); if (s) { go('b', 'farm', s[0], s[1], [v.id]); return true; } } } return false; }
    const g = nearRes(r === 'w' ? TREE : r === 'g' ? GOLD : STONE, v, 40); if (g < 0) return false; go('s', [v.id], { c: g }); return true; };
  const dropB = { [TREE]: 'wood', [GOLD]: 'mine', [STONE]: 'mine', [BERRY]: 'granary' };
  const nearRes = (r, v, R2) => { let best = -1, bd = 1e9; for (const b of S.blds) { if (b.o !== p.i || !b.done || (b.k !== dropB[r] && b.k !== 'hall')) continue; const c = findRes(S, r, Math.floor(b.cx), Math.floor(b.cy), b.k === 'hall' ? 11 : 9); if (c < 0) continue; const d = (c % n - b.cx) * (c % n - b.cx) + ((c / n | 0) - b.cy) * ((c / n | 0) - b.cy) + ((v.x - b.cx) * (v.x - b.cx) + (v.y - b.cy) * (v.y - b.cy)) * .08; if (d < bd) { bd = d; best = c; } } return best; };
  const need = () => { let b = null, bv = -1e9; for (const r in want) { const d = want[r] - job[r].length; if (d > bv) { bv = d; b = r; } } return b; };
  for (const v of job.x.slice()) { const r = need(); if (send(v, r)) { job[r].push(v); } else if (send(v, 'w')) job.w.push(v); else if (send(v, 'g')) job.g.push(v); }
  if (A.n % 3 === 0) { let o = null, ov = 1.6; for (const r in want) { const d = job[r].length - want[r]; if (d > ov) { ov = d; o = r; } } const r = need(); if (o && r !== o) { const v = job[o].find(v => v.ca < 3) || job[o][0]; if (v) send(v, r); } }
  for (const b of un) if (!vils.some(v => v.ord && v.ord.t === 'build' && v.ord.id === b.id)) { const v = builder(b.cx, b.cy); if (v) { v.taken = 1; taken.push(v); go('s', [v.id], { id: b.id }); } }

  /* buildings */
  const busyB = un.filter(b => b.k !== 'farm').length, cap = Math.min(p.cap, p.popMax), saveAge = (p.age === 1 && V >= 16) || (p.age === 2 && sec > 480 && ageNeed(S, p) >= 2);
  if (p.cap < p.popMax && p.pop + 4 + V / 9 + (p.age - 1) * 5 > cap && un.filter(b => b.k === 'house').length < p.age) place('house', hx, hy, 5, 14);
  const dropAt = (r, k, far) => { // put a drop-off next to the resource
    const near = (B[k] || []).some(b => { const c = findRes(S, r, Math.floor(b.cx), Math.floor(b.cy), 5); return c >= 0; }); if (near) return false; const c = findRes(S, r, Math.floor(hx), Math.floor(hy), far); if (c < 0) return false; return place(k, c % n + .5, (c / n | 0) + .5, 2, 6); };
  const docks = (B.dock || []).filter(b => b.done);
  if (S.sea && busyB < 2 + p.age && V > (S.sea > 1 ? 9 : 11) && num('dock') < (S.sea > 1 && p.age > 1 && V > 30 ? 2 : 1)) place('dock', hx, hy, 9, 24, 2);
  else if (!S.sea && p.age > 1 && V > 24 && !num('dock') && A.n % 20 === 0 && findRes(S, FISH, hx | 0, hy | 0, 20) >= 0) place('dock', hx, hy, 8, 20, 2);
  if (docks.length) {
    for (const u of boats) if (!u.ord) { const c = findRes(S, FISH, docks[0].cx | 0, docks[0].cy | 0, 30, u); if (c >= 0) go('s', [u.id], { c }); }
    if (boats.length < (S.sea ? L.tech > 1 ? 7 : 4 : 4) && V > 10 && docks[0].q.length < 1 && (p.res.w > 170 || p.res.f < 100) && findRes(S, FISH, docks[0].cx | 0, docks[0].cy | 0, 24) >= 0) go('t', docks[0].id, 'fisher', 1);
  }
  if (busyB < 2 + p.age) {
    if (V >= 7) dropAt(TREE, 'wood', 32); if (V >= 9) dropAt(BERRY, 'granary', 14); if (V >= 11) dropAt(GOLD, 'mine', 34); if (p.age > 1 && !(B.mine || []).some(b => findRes(S, STONE, Math.floor(b.cx), Math.floor(b.cy), 6) >= 0) && p.res.s < 500) { const c = findRes(S, STONE, Math.floor(hx), Math.floor(hy), 34); if (c >= 0) place('mine', c % n + .5, (c / n | 0) + .5, 2, 6); }
    if (V > 12 && num('granary') < 1 + num('farm') / 10) place('granary', hx, hy, 7, 15);
    if (V > 14 && !num('bazaar') && !lockB(S, p, 'bazaar') && have('barracks')) place('bazaar', hx, hy, 6, 15, 2);
    for (let a = 1; a <= p.age; a++) { const c = {}; let done = false; for (const k of PLAN[a]) { c[k] = (c[k] || 0) + 1; if (num(k) < c[k]) { if (k === 'barracks' && V < 13) continue; if (a === 1 && k !== 'barracks') continue; const hold = saveAge && ageNeed(S, p) >= 2 && a > 1; if (hold) break; const out = BLDS[k].mil; const dx = n / 2 - hx, dy = n / 2 - hy, d = Math.sqrt(dx * dx + dy * dy) || 1; if (place(k, hx + (out ? dx / d * 9 : 0), hy + (out ? dy / d * 9 : 0), out ? 2 : 6, out ? 10 : 15, k === 'castle' ? 5 : 2)) done = true; break; } } if (done) break; }
    if (p.age > 1 && p.res.w > 900 && num('barracks') + num('range') + num('stable') < 3 + p.age * 2) place(['barracks', 'range', 'stable'][R.int(3)], hx, hy, 7, 17, 2);
    if (p.age > 1 && L.tech > 1 && num('tower') < p.age && p.res.s > 260 && num('castle')) place('tower', hx, hy, 6, 11);
    if (p.age > 1 && V > 34 && num('hall') < 2 && p.res.w > 700 && p.res.s > 350) { const c = findRes(S, GOLD, Math.floor(hx), Math.floor(hy), 34); if (c >= 0) place('hall', c % n, c / n | 0, 5, 10, 3); }
    if (p.age === 3 && p.pop > p.popMax * .9 && ['w', 'g', 's', 'f'].every(r => p.res[r] > 1300) && !num('monument') && L.tech > 2) place('monument', hx, hy, 6, 16, 8);
  }

  /* ages, upgrades, villagers */
  const hall = halls.find(h => h.q.length < 2); let saving = null; const mil0 = army.length;
  for (const a of ['age2', 'age3']) if (halls[0] && !lockT(S, p, a) && (V >= (a === 'age2' ? 17 : Math.min(30, L.vil)) || p.res.f > TECHS[a].cost.f * 1.7)) { if (canPay(p, TECHS[a].cost)) go('r', halls[0].id, a); else saving = TECHS[a].cost; }
  if (halls.length && V < Math.min(L.vil, p.age === 1 ? 24 : 99)) for (const h of halls) if (h.q.length < 2 && !h.q.some(q => q.k === 'vil') && (!saving || V < L.vil * .85)) go('t', h.id, 'vil', 1);
  const spare = c => { for (const r in c) if (p.res[r] - (saving && saving[r] ? saving[r] * (mil0 < 8 ? .5 : .85) : 0) < c[r]) return false; return true; };
  if (A.n % 3 === 0 && V > 14) { let c = 0; for (const t of [p.F.ut, ...TECH_ORDER]) { if (lockT(S, p, t)) continue; const T = TECHS[t]; if (L.tech === 1 && T.age === 3 && c) break; const b = (B[T.at] || []).find(b => b.done && !b.q.length) || (B[T.at] || []).find(b => b.done && b.q.length < 2); if (!b) continue; if (++c > 4) break; if (spare(T.cost) && T.cost.f + (T.cost.g || 0) < (p.res.f + p.res.g) * (A.n % 2 ? .75 : .5)) { go('r', b.id, t); break; } } }

  if (have('bazaar') && p.shop && A.n % 7 === 0) { const L = p.shop.filter(d => d && DECREES[d].age === p.age && spare(decCost(p, d))); if (L.length && p.dec.length < p.age * 2) go('bd', L[R.int(L.length)]); }

  /* ships */
  const fMax = Math.min(L.max, p.popMax - V) * (S.sea > 1 ? .38 : S.sea ? .24 : S.blds.some(b => b.k === 'dock' && S.P[b.o].team !== p.team) ? .06 : 0);
  if (docks.length && p.age > 1 && fleet.length < fMax && (!saving || fleet.length < 5 + army.length * .5)) { let k = FLEET[p.age][A.fi = ((A.fi || 0) + 1) % FLEET[p.age].length]; if (k === 'us') k = p.F.us || 'galley'; if (lockU(S, p, k)) k = 'galley'; const bs = docks.filter(b => b.q.length < 4).map(b => b.id); if (bs.length && canPay(p, unitCost(p, k))) go('t', bs, k, p.res.w > 600 ? 2 : 1); }

  /* soldiers */
  const mil = army.length, milMax = Math.min(L.max, p.popMax - Math.min(V, L.vil) - 3) - Math.min(fleet.length + boats.length, 40);
  if (mil < milMax && (!saving || p.age > 1 || mil < 4)) for (let i = 0, rich = Math.min(p.res.f, p.res.g) > 500 || p.res.f + p.res.w + p.res.g > 2600; i < (rich ? 10 : 1 + p.age * 2); i++) {
    let k = MIX[A.style][p.age][A.mi = ((A.mi || 0) + 1) % MIX[A.style][p.age].length]; if (k === 'uu') k = p.F.uu; if (p.dec.includes('bears') && V >= 15 && R() < .2) k = 'bear'; if (have('guild') && p.res.g > 700) k = R() < .5 ? 'merc' : 'mercx';
    const at = UNITS[k].at; if (UNITS[k].cls.includes('sie') && army.filter(u => UNITS[u.k].cls.includes('sie')).length > 1 + mil / 7) continue; if (lockU(S, p, k) || !have(at)) continue; const c = unitCost(p, k); if (!spare(c)) continue; const bs = B[at].filter(b => b.done && b.q.length < 5).map(b => b.id); if (bs.length) go('t', bs, k, p.res.f > 700 ? 3 : 1);
  }
  if (p.res.g > 900 && have('market') && p.res.f < 200) go('mk', 'f', 1); if (have('market') && p.res.w > 900 && p.res.g < 200) go('mk', 'w', -1); if (have('market') && p.res.f > 1200 && p.res.g < 200) go('mk', 'f', -1); if (have('market') && p.res.g > 500 && p.res.s < 200 && p.age === 3 && !num('castle')) go('mk', 's', 1);

  /* fighting */
  const foe = (a, b) => S.P[a].team !== S.P[b].team; let threat = null, td = 1e9;
  for (const u of S.units) if (!u.gone && foe(u.o, p.i) && u.k !== 'scout') { for (const b of S.blds) if (b.o === p.i && !b.gone && !BLDS[b.k].wall) { const d = (u.x - b.cx) * (u.x - b.cx) + (u.y - b.cy) * (u.y - b.cy); if (d < 90 && d < td) { td = d; threat = u; } } }
  const ids = L => L.map(u => u.id), idle = army.filter(u => !u.ord && !u.tgt);
  if (threat && UNITS[threat.k].sea) { const f = fleet.filter(u => !u.tgt), sh = army.filter(u => UNITS[u.k].rng && !u.tgt && !u.ord && u.mode !== 'att'); if (f.length) go('am', ids(f), threat.x, threat.y); if (sh.length) go('am', ids(sh), threat.x, threat.y); }
  else if (threat) { const near = army.filter(u => u.mode !== 'att' || (u.x - hx) * (u.x - hx) + (u.y - hy) * (u.y - hy) < 900), free = near.filter(u => !u.tgt && (!u.ord || u.ord.t !== 'amove' || u.dt !== threat.id)); if (free.length) { for (const u of free) u.dt = threat.id; go('am', ids(free), threat.x, threat.y); } if (boom.length) go('s', ids(boom), { id: threat.id });
    if (p.dec.includes('mob') && td < 40) { const m = vils.filter(v => (v.x - threat.x) * (v.x - threat.x) + (v.y - threat.y) * (v.y - threat.y) < 100 && (!v.ord || v.ord.t !== 'att')).slice(0, 12); if (m.length) go('s', ids(m), { id: threat.id }); } }
  else {
    const dx = n / 2 - hx, dy = n / 2 - hy, d = Math.sqrt(dx * dx + dy * dy) || 1, rx = hx + dx / d * 12, ry = hy + dy / d * 12;
    const homeU = army.filter(u => u.mode !== 'att'), big = L.wave + A.wave * L.grow;
    if (sec > L.first && sec > A.nextWave && (homeU.length >= Math.min(big, milMax * .75) || (mil >= milMax * .8 && homeU.length > 8))) { A.wave++; A.nextWave = sec + L.gap; for (const u of homeU) u.mode = 'att'; A.goal = null; }
    else { const far = idle.filter(u => u.mode !== 'att' && (u.x - rx) * (u.x - rx) + (u.y - ry) * (u.y - ry) > 60 && u.sq !== 1); if (far.length) go('am', ids(far), rx, ry); }
    // take Crown Stones with a small squad
    if (sec > 200 && A.n % 8 === 0) { const s = S.sites.filter(q => q.own < 0 || foe(q.own, p.i)).sort((a, b) => ((a.x - hx) * (a.x - hx) + (a.y - hy) * (a.y - hy)) - ((b.x - hx) * (b.x - hx) + (b.y - hy) * (b.y - hy)))[0], sq = homeU.filter(u => !UNITS[u.k].cls.includes('sie')).slice(0, 5); if (s && sq.length >= 4) { for (const u of sq) u.sq = 1; go('am', ids(sq), s.x, s.y); } }
  }
  const atk = army.filter(u => u.mode === 'att');
  if (atk.length) {
    let cx = 0, cy = 0; for (const u of atk) { cx += u.x; cy += u.y; } cx /= atk.length; cy /= atk.length;
    if (atk.length < 4 && A.wave) { for (const u of atk) u.mode = ''; go('am', ids(atk), hx, hy); }
    else { let g = A.goal && S.ents.get(A.goal); if (!g || g.gone) { let bd = 1e9; g = null; for (const b of S.blds) if (!b.gone && foe(b.o, p.i) && !BLDS[b.k].wall && !BLDS[b.k].flat) { const d = (b.cx - cx) * (b.cx - cx) + (b.cy - cy) * (b.cy - cy) + (b.k === 'monument' ? -9000 : 0); if (d < bd) { bd = d; g = b; } } A.goal = g ? g.id : null; }
      if (g) { const L2 = atk.filter(u => !u.ord && !u.tgt); if (L2.length) go('am', ids(L2), g.cx, g.cy); if (boom.length > 1) go('s', ids(boom), { id: g.id }); } }
  } else if (boom.length > 4) { let g = null, bd = 1e9; for (const b of S.blds) if (foe(b.o, p.i) && !b.gone && !BLDS[b.k].flat) { const d = (b.cx - hx) * (b.cx - hx) + (b.cy - hy) * (b.cy - hy); if (d < bd) { bd = d; g = b; } } if (g) go('s', ids(boom), { id: g.id }); }

  /* the fleet: clear the water first, then whatever stands near the shore */
  if (fleet.length && A.n % 3 === 0) {
    let cx = 0, cy = 0; for (const u of fleet) { cx += u.x; cy += u.y; } cx /= fleet.length; cy /= fleet.length; const D0 = docks[0], free = fleet.filter(u => !u.tgt && !u.ord), full = Math.min(fMax * .7, 4 + p.age * 3 + A.wave);
    if (fleet.length >= full && sec > L.first * .8) A.sail = 1; else if (fleet.length < 3) A.sail = 0;
    if (A.sail) { let g = null, bd = 1e9; for (const u of S.units) if (!u.gone && foe(u.o, p.i) && UNITS[u.k].sea) { const d = (u.x - cx) * (u.x - cx) + (u.y - cy) * (u.y - cy); if (d < bd) { bd = d; g = [u.x, u.y]; } }
      if (bd > 900) for (const b of S.blds) if (!b.gone && foe(b.o, p.i) && !BLDS[b.k].wall && !BLDS[b.k].flat) { const wet = b.k === 'dock' || [[7, 0], [-7, 0], [0, 7], [0, -7], [5, 5], [-5, 5], [5, -5], [-5, -5]].some(([a, c]) => { const X = (b.cx + a) | 0, Y = (b.cy + c) | 0; return X > 0 && Y > 0 && X < n && Y < n && S.blk[Y * n + X] === -1; }); if (!wet) continue; const d = (b.cx - cx) * (b.cx - cx) + (b.cy - cy) * (b.cy - cy) - (b.k === 'dock' ? 400 : 0); if (d < bd) { bd = d; g = [b.cx, b.cy]; } }
      if (g && free.length) go('am', ids(free), g[0], g[1]); }
    else if (D0) { const far = free.filter(u => (u.x - D0.cx) * (u.x - D0.cx) + (u.y - D0.cy) * (u.y - D0.cy) > 120); if (far.length) go('am', ids(far), D0.cx, D0.cy); }
  }

  /* Wild Decree powers */
  for (const d of p.dec) { const P = DECREES[d].pow; if (!P || S.t < (p.cd[d] || 0)) continue; let best = null, bv = 0; const eyes = atk.concat(threat ? army : []); if (!eyes.length) continue;
    if (d === 'portal') { const f = atk.find(u => u.tgt), w = army.filter(u => u.mode !== 'att' && u.k !== 'scout'); if (f && w.length > 7) { go('pw', d, f.x, f.y); for (const u of w) u.mode = 'att'; } continue; }
    if (d === 'clone') { if (eyes.length > 7 && eyes.some(u => u.tgt)) { const u = eyes.find(u => u.tgt); go('pw', d, u.x, u.y); } continue; }
    for (let i = 0; i < 5; i++) { const e = eyes[R.int(eyes.length)]; for (const u of S.units) if (!u.gone && foe(u.o, p.i) && (u.x - e.x) * (u.x - e.x) + (u.y - e.y) * (u.y - e.y) < 81) { let c = 0; for (const v of S.units) if (foe(v.o, p.i) && (u.x - v.x) * (u.x - v.x) + (u.y - v.y) * (u.y - v.y) < P.r * P.r) c++; if (c > bv) { bv = c; best = [u.x, u.y]; } break; } if (d !== 'freeze') for (const b of S.blds) if (foe(b.o, p.i) && !BLDS[b.k].wall && !BLDS[b.k].flat && (b.cx - e.x) * (b.cx - e.x) + (b.cy - e.y) * (b.cy - e.y) < 100) { const c = 3 + (BLDS[b.k].atk ? 4 : 0) + (d === 'quake' ? 3 : 0); if (c > bv) { bv = c; best = [b.cx, b.cy]; } } }
    if (best && bv >= 4) go('pw', d, best[0], best[1]); }
  for (const v of taken) v.taken = 0;
}
