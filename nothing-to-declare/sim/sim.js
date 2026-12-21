// Bot games for balancing Nothing to Declare. Uses the game's own rules.js.
//   node nothing-to-declare/sim/sim.js [games] [players] ['{"BAL":{"fineC":4},"VAL":[2,3,4,6,7,9],"COUNTS":[...]}']
// Prints, for each inspector style, how each shipping style scores (100 = the table average),
// and what the inspector earns per crate opened.
import { BAL, VAL, COUNTS, LAW_IDS, banOf, isBad, openCrate, scoreStalls } from '../rules.js';

const N = +process.argv[2] || 2000, P = +process.argv[3] || 4, OV = JSON.parse(process.argv[4] || '{}');
const B = { ...BAL, ...(OV.BAL || {}) }, V = OV.VAL || VAL, C = OV.COUNTS || COUNTS;
const rnd = n => Math.floor(Math.random() * n);
const shuffle = a => { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = rnd(i + 1); [a[i], a[j]] = [a[j], a[i]]; } return a; };
const freshDeck = () => shuffle(C.flatMap((n, t) => Array(n).fill(t)));

// ---------- shipping styles: (hand, law) -> { cards, d, bribe } ----------
const legalBest = (hand, law) => { // the legal good we hold most of (ties: the more valuable one)
  const ban = banOf(law); let best = -1, bn = 0;
  [0, 1, 2].forEach(t => { if (t === ban) return; const n = hand.filter(c => c === t).length; if (n > bn || (n === bn && n > 0 && V[t] > V[best])) { best = t; bn = n; } });
  return best;
};
const anyLegal = law => [0, 1, 2].find(t => t !== banOf(law));
const contraIn = (hand, law) => hand.filter(c => c > 2 || c === banOf(law)).sort((a, b) => V[b] - V[a]);
const SHIP = {
  honest(hand, law) {
    const t = legalBest(hand, law);
    if (t < 0) return { cards: [hand.slice().sort((a, b) => V[a] - V[b])[0]], d: anyLegal(law), bribe: 0 }; // nothing legal to ship: forced bluff
    return { cards: hand.filter(c => c === t).slice(0, B.maxPack), d: t, bribe: 0 };
  },
  sneak(hand, law) { // an honest crate with one contraband card slipped in
    const h = SHIP.honest(hand, law), x = contraIn(hand, law)[0];
    if (x == null || h.cards.includes(x)) return h;
    return { cards: [...h.cards.slice(0, B.maxPack - 1), x], d: h.d, bribe: 0 };
  },
  smuggler(hand, law) { // every contraband card, padded with the declared good
    const x = contraIn(hand, law).slice(0, B.maxPack);
    if (!x.length) return SHIP.honest(hand, law);
    const t = legalBest(hand, law), d = t < 0 ? anyLegal(law) : t;
    return { cards: [...x, ...hand.filter(c => c === d)].slice(0, B.maxPack), d, bribe: 0 };
  },
  briber(hand, law) { const p = SHIP.smuggler(hand, law); return { ...p, bribe: p.cards.some(c => isBad(c, p.d, law)) ? (OV.bribe || 3) : 0 }; },
};

// ---------- inspector styles: (ctx) -> 'open' | 'pass' | 'bribe' ----------
// ctx: { n: cards in crate, bribe, hidden: face-down goods in that player's stall, busted: times caught, tips }
const INSP = {
  never: () => 'pass',
  light: () => Math.random() < .25 ? 'open' : 'pass',
  coin: () => Math.random() < .5 ? 'open' : 'pass',
  strict: () => Math.random() < .75 ? 'open' : 'pass',
  always: () => 'open',
  // reads the table: goes after players who have been caught or have hidden goods, and takes decent bribes
  sharp: c => c.bribe >= (OV.ask || 3) ? 'bribe' : Math.random() < Math.min(.9, .15 + .25 * c.busted + .12 * c.hidden + .15 * c.tips) ? 'open' : 'pass',
};

function game(styles, inspStyle, stat) {
  const n = styles.length, ids = [...Array(n).keys()], total = n * (n <= 4 ? 2 : 1);
  let deck = freshDeck(), disc = [];
  const hands = ids.map(() => deck.splice(0, B.hand)), stalls = ids.map(() => [0, 0, 0, 0, 0, 0]), coins = ids.map(() => B.start), busted = ids.map(() => 0);
  const rest = shuffle(LAW_IDS.slice(1));
  for (let r = 0; r < total; r++) {
    const I = r % n, law = r === 0 ? 'calm' : rest[(r - 1) % rest.length], sh = ids.filter(i => i !== I);
    const crates = {}, tips = {};
    sh.forEach(i => { const p = SHIP[styles[i]](hands[i], law); crates[i] = p; p.cards.forEach(c => hands[i].splice(hands[i].indexOf(c), 1)); });
    sh.forEach(i => { if (Math.random() < .5) { const o = sh.filter(x => x !== i); if (o.length) tips[i] = o[rnd(o.length)]; } });
    let opened = 0; const res = {};
    shuffle(sh).forEach((i, k, order) => {
      const p = crates[i], bribe = Math.min(p.bribe, coins[i], law === 'cap' ? B.cap : 99);
      let v = INSP[inspStyle]({ n: p.cards.length, bribe, hidden: stalls[i][3] + stalls[i][4] + stalls[i][5], busted: busted[i], tips: Object.values(tips).filter(t => t === i).length });
      if (v === 'open' && law === 'lazy' && opened >= 2) v = 'pass';
      if (v !== 'open' && law === 'quota' && !opened && k === order.length - 1) v = 'open';
      if (v === 'bribe') { if (bribe > 0) { coins[i] -= bribe; coins[I] += bribe; } else v = 'pass'; }
      let keep = p.cards, dirty = false;
      if (v === 'open') {
        opened++;
        const o = openCrate(p.cards, p.d, law, coins[i], coins[I], B);
        coins[i] += o.pay; coins[I] -= o.pay; keep = o.keep; disc.push(...o.bad); dirty = o.bad.length > 0;
        if (dirty) busted[i]++;
        stat.opens++; stat.openGain -= o.pay; if (dirty) stat.busts++;
      }
      keep.forEach(c => stalls[i][c]++);
      res[i] = { v, dirty };
    });
    Object.entries(tips).forEach(([by, to]) => { if (res[to].v === 'open' && res[to].dirty) coins[by] += B.tip * (law === 'hazard' ? 2 : 1); });
    ids.forEach(i => { while (hands[i].length < B.hand) { if (!deck.length) { deck = disc.length ? shuffle(disc) : freshDeck(); disc = []; } hands[i].push(deck.pop()); } });
  }
  return scoreStalls(ids, stalls, coins, B, V);
}

const STY = OV.styles || ['honest', 'sneak', 'smuggler', 'briber'];
console.log(`${N} games, ${P} players, styles ${STY.join('/')}  BAL ${JSON.stringify(B)}  VAL ${V}`);
console.log('inspector  ' + STY.map(s => s.padStart(9)).join('') + '   avg score  bonus%  coins/open  bust%');
for (const insp of Object.keys(INSP)) {
  const sum = Object.fromEntries(STY.map(s => [s, 0])), cnt = { ...sum }, stat = { opens: 0, openGain: 0, busts: 0 };
  let all = 0, bonus = 0, k = 0;
  for (let g = 0; g < N; g++) {
    const styles = [...Array(P).keys()].map(i => STY[(i + g) % STY.length]);
    const sc = game(styles, insp, stat);
    styles.forEach((s, i) => { sum[s] += sc[i].total; cnt[s]++; all += sc[i].total; bonus += sc[i].bonus; k++; });
  }
  const avg = all / k;
  console.log(insp.padEnd(11) + STY.map(s => (Math.round(sum[s] / cnt[s] / avg * 100) + '%').padStart(9)).join('') + `   ${avg.toFixed(1).padStart(8)}  ${(bonus / all * 100).toFixed(0).padStart(5)}%  ${(stat.opens ? stat.openGain / stat.opens : 0).toFixed(2).padStart(9)}  ${(stat.opens ? stat.busts / stat.opens * 100 : 0).toFixed(0).padStart(4)}%`);
}
