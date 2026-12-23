// A practice partner: looks a moment ahead, picks the move that stays dry, then does the useful thing.
import { stepBody, hazard, bossAt, swellAt, slamEnd, GY, BEAT, RINGS, wave } from './world.js';
import { LOOPY } from './player.js';
const MOVES = [{}, { l: 1 }, { r: 1 }, { j: 1 }, { j: 1, l: 1 }, { j: 1, r: 1 }, { d: 1 }, { rp: 1, l: 1 }, { rp: 1, r: 1 }];
export function makeBot(skill = 1) {
  let hold = 0, cur = {}, was = {}, gr = 0, think = 0;
  return (p, c, dt) => {
    const { w, b } = c, q = bossAt(w, b), side = p.x < q.x ? -1 : 1, i = { ax: q.x, ay: GY - q.lift - 260, pu: 1 }; think -= dt;
    let goal = q.x + side * 430, grab = 0, jumpAt = null; goal = Math.max(90, Math.min(1830, goal));
    const noz = w.ev.find(e => e.k === 'slam' && e.x != null && e.kb == null && b > e.b + 4.2 && b < slamEnd(e, w) - 1 && (!e.by || e.by === c.uid)), wv = wave(w, b);
    const pal = (c.pals || []).find(v => v.ko);
    if (wv && wv.t > -2.2 && wv.t < 6.5 && (p.x - wv.x) * wv.d > -260) { const r = RINGS.reduce((a, r) => Math.abs(r.x - p.x) < Math.abs(a.x - p.x) ? r : a); goal = r.x; if ((Math.abs(p.x - r.x) < 330 && Math.abs(wv.x - p.x) < 1000) || p.hang) { grab = 1; if (!p.hang) { i.ax = r.x; i.ay = r.y; i.pu = 0; } } }
    else if (p.hang) grab = 0;
    else if (noz) { if (p.g?.k === 'noz') { grab = 1; if (noz.lx != null) { goal = noz.lx; i.ax = noz.lx; const dx = noz.lx - p.x; if (Math.abs(dx) < 190) jumpAt = 1; } } else if (Math.abs(p.x - noz.x) < 480) { grab = 1; i.ax = noz.x; i.ay = 850; } else goal = noz.x; }
    else if (pal) { goal = pal.x; if (Math.abs(p.x - pal.x) < 400) { grab = 1; i.ax = pal.x; i.ay = pal.y - 40; } }
    if (think <= 0) { think = .05 / skill; let best = 1e9;
      for (const m of MOVES) { if (p.hang && m !== MOVES[0]) continue; const s = { ...p, inv: 0 }; let cost = 0, hit = 0; const n = 26, h = 1 / 32;
        for (let k = 0; k < n && !hit; k++) { stepBody(s, { ...m, j: m.j && k < 9, jp: m.j && k === 0, rp: m.rp && k === 0, d: m.d }, h, w, b + k * h / BEAT); if (hazard(w, b + (k + 1) * h / BEAT, { x: s.x, y: s.y, duck: s.duck || s.roll > 0, hang: !!s.hang }, c.dead) && s.inv <= 0) { hit = 1; cost += 900 - k * 20; } }
        cost += Math.abs(s.x - goal) * .25 + (m.j ? (jumpAt ? -500 : 45) : 0) + (m.d ? 60 : 0) + (m.rp ? 70 : 0) + Math.random() * 8 / skill; if (cost < best) { best = cost; cur = m; } } }
    i.l = cur.l; i.r = cur.r; i.d = cur.d; i.j = cur.j; i.jp = cur.j && (!was.j || p.gr); i.rp = cur.rp && !was.rp; was = cur; if (p.hang && !grab) i.jp = 1;
    i.gr = grab; i.gp = grab && !gr; gr = grab; if (grab && !p.g) { hold += dt; if (hold > .35) { gr = 0; hold = 0; } } else hold = 0; return i;
  };
}
