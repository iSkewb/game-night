// Bots for Dead Reckoning: used by sim/sim.mjs for balance and by the game to fill seats in test mode.
// Voice chat is modelled as "claims": bots plan in turn and hear what earlier players SAID they did.
// Honest bots claim what they did; liars claim a fair share and do something else.
import { BAL, viewHaz } from './engine.js';

const sum = a => a.reduce((x, y) => x + y, 0);
const sig = x => 1 / (1 + Math.exp(-x));
const AVG = sum(BAL.bag) / BAL.bag.length;

export function read(G, uid) {
  const n = G.ids.length, past = G.hist;
  const revealed = sum(past.map(h => sum(h.haz.map(z => z.got))));
  const chipsOthers = sum(past.map(h => sum(G.ids.filter(i => i !== uid).map(i => (h.hands[i] || []).length))));
  const othersR = (revealed - G.repair[uid]) / Math.max(1, n - 1);
  const othersV = (chipsOthers * AVG - (revealed - G.repair[uid])) / Math.max(1, n - 1);
  const dmgRate = past.length ? (sum(past.map(h => h.dmg)) + 1) / (past.length + 1) : .8;
  const left = G.rounds - G.round + 1;
  const pS = sig((G.hull - dmgRate * left * 1.1) / 1.5);
  return { n, othersR, othersV, myR: G.repair[uid], myV: G.vault[uid], pS, left };
}

// claims: array of per-hazard totals already announced this round by earlier speakers.
export function botPlan(G, uid, style, r, claims) {
  const hand = G.hands[uid], hz = viewHaz(G, uid), n = G.ids.length;
  const est = hz.map(h => h.need ?? (h.lo + h.hi) / 2 + .5);
  claims = claims || hz.map(() => 0);
  const info = read(G, uid);
  const total = sum(hand);
  const deficit = est.map((e, k) => Math.max(0, e - claims[k]));
  const fair = sum(est) / n;
  let honest = true, budget, mode = 'fill';
  if (style === 'hero') budget = total;
  else if (style === 'greedy') { budget = Math.round(total * .2); honest = false; }
  else if (style === 'fair') budget = Math.min(total, fair * 1.3);
  else if (style === 'random') budget = Math.round(total * r());
  else { // smart: bet on the ending you're winning
    const leadV = info.myV - info.othersV, leadR = info.myR - info.othersR;
    const winS = info.pS * sig(leadV / 3), winB = (1 - info.pS) * sig(leadR / 3);
    if (winS >= winB) budget = Math.min(total, fair * (info.pS < .5 ? 1.6 : 1.2));
    else if (info.pS < .5) { mode = 'dump'; budget = total * .8; honest = false; }
    else { budget = fair * .6; honest = false; }
  }
  const plan = hand.map(() => -1), did = hz.map(() => 0);
  let spend = budget;
  const need = deficit.slice();
  hand.forEach((v, i) => {
    if (spend <= 0) return;
    let k = -1;
    if (mode === 'dump') k = est.indexOf(Math.max(...est));
    else {
      // smallest chip-overshoot: hazard where this chip helps most
      let best = -1e9;
      need.forEach((d, j) => { if (d <= 0) return; const s = Math.min(v, d) - .2 * Math.max(0, v - d) + r() * .2; if (s > best) { best = s; k = j; } });
      if (k < 0 && (style === 'hero')) k = r.int(hz.length);
    }
    if (k < 0) return;
    if (v === 0 && mode !== 'dump') return;
    plan[i] = k; did[k] += v; need[k] -= v; spend -= v;
  });
  // what they say on voice
  let say;
  if (honest) say = did;
  else { say = deficit.map(d => 0); let s = Math.round(fair); const order = deficit.map((d, k) => k).sort((a, b) => deficit[b] - deficit[a]); for (const k of order) { const t = Math.min(s, deficit[k]); say[k] += t; s -= t; if (s <= 0) break; } }
  return { plan, say };
}

// Plans for every bot in a random speaking order, each hearing the earlier claims.
export function crewPlans(G, styles, r) {
  const claims = G.haz.map(() => 0), plans = {};
  r.shuffle(G.ids).forEach(id => {
    const { plan, say } = botPlan(G, id, styles[id], r, claims);
    plans[id] = plan; say.forEach((x, k) => { claims[k] += x; });
  });
  return plans;
}
