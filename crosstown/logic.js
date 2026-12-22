// Crosstown rules: pieces, the city, placement and scoring. No DOM here, so tests and sims can import it.
export const N = 7;            // the city is 7 by 7
export const ROUNDS = 7;
export const PTS = { station: 3, mark: 3, line: 1, dead: -1, first: 5, second: 3 };

// Sides are N E S W. 0 = nothing, 1 = tram, 2 = metro. g = groups of sides joined inside the tile.
// st = has a station where tram and metro meet. straight = may cross the river (a bridge).
export const PIECES = {
  ts: { s: [1, 0, 1, 0], g: [[0, 2]], straight: 1 },
  tc: { s: [1, 1, 0, 0], g: [[0, 1]] },
  tt: { s: [1, 1, 1, 0], g: [[0, 1, 2]] },
  ms: { s: [2, 0, 2, 0], g: [[0, 2]], straight: 1 },
  mc: { s: [2, 2, 0, 0], g: [[0, 1]] },
  mt: { s: [2, 2, 2, 0], g: [[0, 1, 2]] },
  tx: { s: [1, 1, 1, 1], g: [[0, 1, 2, 3]] },
  mx: { s: [2, 2, 2, 2], g: [[0, 1, 2, 3]] },
  ov: { s: [1, 2, 1, 2], g: [[0, 2], [1, 3]] },          // tram passes over metro, not joined
  is: { s: [1, 0, 2, 0], g: [[0, 2]], st: 1 },            // station: tram in, metro out
  ic: { s: [1, 2, 0, 0], g: [[0, 1]], st: 1 },
  it: { s: [1, 2, 1, 0], g: [[0, 1, 2]], st: 1 },
  hub: { s: [1, 2, 1, 2], g: [[0, 1, 2, 3]], st: 1 },     // special: everything joined
  // roadworks: a neighbour closes one of your empty squares
  rb: { s: [0, 0, 0, 0], g: [], rw: 1 },
};
export const DIE_A = ['ts', 'tc', 'tt', 'ms', 'mc', 'mt'];
export const DIE_B = ['ov', 'is', 'ic', 'it', 'tx', 'mx'];
export const WILD = DIE_A.concat(DIE_B);
export const MARKS = ['stadium', 'market', 'park', 'museum'];

// Public goals: three are dealt each game. Bot games (2026-12-22): 5 stations, all 4 sides and all 9 middle squares were
// finished in under 5% of games even by bots chasing them, so those three ask for 4, 3 and 7.
export const GOALS = [
  { id: 'sm', n: 'Stadium to Market', t: 'Link the Stadium and the Market' },
  { id: 'pm', n: 'Park to Museum', t: 'Link the Park and the Museum' },
  { id: 'bridges', n: 'Two bridges', t: 'Cross the river twice' },
  { id: 'five', n: 'Four stations', t: 'One network reaches 4 stations' },
  { id: 'sides', n: 'Three sides', t: 'One network reaches stations on 3 sides of the city' },
  { id: 'center', n: 'Old town', t: 'Fill 7 of the 9 squares in the middle' },
  { id: 'across', n: 'Cross the city', t: 'Link opposite sides of the city' },
  { id: 'inter', n: 'Interchanges', t: 'Build 3 stations where tram meets metro' },
  { id: 'tram8', n: 'Long tram', t: 'A tram line 8 squares long' },
  { id: 'metro8', n: 'Long metro', t: 'A metro line 8 squares long' },
  { id: 'row', n: 'Main street', t: 'Track on every square of a row or column' },
  { id: 'corners', n: 'Four corners', t: 'Track in all four corner squares' },
];

const DR = [-1, 0, 1, 0], DC = [0, 1, 0, -1];
export const rc = cell => [Math.floor(cell / N), cell % N];
export function nb(cell, side) {
  const r = Math.floor(cell / N) + DR[side], c = cell % N + DC[side];
  return r < 0 || r >= N || c < 0 || c >= N ? -1 : r * N + c;
}
export function sidesOf(p, rot) { const s = [0, 0, 0, 0]; PIECES[p].s.forEach((v, i) => { s[(i + rot) % 4] = v; }); return s; }
export function groupsOf(p, rot) { return PIECES[p].g.map(g => g.map(i => (i + rot) % 4)); }
// The station outside a border square, if any. Stations sit at side + index along that side.
export function termAt(city, cell, side) {
  const [r, c] = rc(cell);
  const i = side === 0 ? (r === 0 ? c : -1) : side === 2 ? (r === N - 1 ? c : -1) : side === 1 ? (c === N - 1 ? r : -1) : (c === 0 ? r : -1);
  if (i < 0) return null;
  return city.terms.find(t => t.side === side && t.i === i) || null;
}
export const hasTrack = p => !!p && !PIECES[p].rw && PIECES[p].s.some(v => v);

// ---------- the city ----------
export function rng(seed) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
export function makeCity(seed) {
  const R = rng(seed), pick = a => a[Math.floor(R() * a.length)];
  const shuf = a => { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(R() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
  // river: a winding band from one side to the other
  const river = [];
  let row = 2 + Math.floor(R() * 3), jogs = 0;
  for (let c = 0; c < N; c++) {
    river.push([row, c]);
    if (c > 0 && c < N - 1 && jogs < 2 && R() < .35) {
      jogs++;
      const nr = Math.max(1, Math.min(N - 2, row + (R() < .5 ? -1 : 1)));
      if (nr !== row) { row = nr; river.push([row, c]); }
    }
  }
  const vert = R() < .5;
  const riv = river.map(([r, c]) => vert ? c * N + r : r * N + c);
  // stations: three on each side, never next to each other, half tram and half metro
  const types = shuf([1, 1, 1, 1, 1, 1, 2, 2, 2, 2, 2, 2]);
  const terms = [];
  for (let side = 0; side < 4; side++) {
    let idx;
    do { idx = shuf([0, 1, 2, 3, 4, 5, 6]).slice(0, 3).sort((a, b) => a - b); } while (idx[1] - idx[0] < 2 || idx[2] - idx[1] < 2);
    idx.forEach(i => terms.push({ side, i, t: types[terms.length], k: terms.length }));
  }
  // landmarks: inner squares, off the river, spread out
  const marks = {};
  const placed = [];
  const order = shuf(MARKS);
  let guard = 0;
  while (placed.length < 4 && guard++ < 500) {
    const r = 1 + Math.floor(R() * 5), c = 1 + Math.floor(R() * 5), cell = r * N + c;
    if (riv.includes(cell) || placed.some(p => Math.max(Math.abs(p[0] - r), Math.abs(p[1] - c)) < 2)) continue;
    placed.push([r, c]); marks[cell] = order[placed.length - 1];
  }
  const goals = shuf(GOALS.map(g => g.id)).slice(0, 3);
  return { seed, river: riv, terms, marks, goals };
}

// ---------- placing ----------
// Can piece p at rotation rot go on this square? It must join one of your lines or a station,
// and tram may never butt into metro. Bridges: only straight pieces on the river.
export function canPlace(city, board, cell, p, rot) {
  if (board[cell]) return false;
  if (city.river.includes(cell) && !PIECES[p].straight) return false;
  const s = sidesOf(p, rot);
  let link = false;
  for (let side = 0; side < 4; side++) {
    const v = s[side], n = nb(cell, side);
    if (n < 0) {
      const t = termAt(city, cell, side);
      if (t && v) { if (t.t !== v) return false; link = true; }
    } else if (board[n]) {
      const o = sidesOf(board[n].p, board[n].r)[(side + 2) % 4];
      if (v && o && v !== o) return false;
      if (v && o === v && !PIECES[board[n].p].rw) link = true; // roadworks can't be built off
    }
  }
  return link;
}
export function legalRots(city, board, cell, p) {
  const out = [], seen = new Set();
  for (let r = 0; r < 4; r++) {
    const key = sidesOf(p, r).join('') + '|' + groupsOf(p, r).map(g => g.slice().sort().join('')).sort().join('/');
    if (seen.has(key)) continue; seen.add(key);
    if (canPlace(city, board, cell, p, r)) out.push(r);
  }
  return out;
}
export const roadworksOk = (city, board, cell) => !board[cell] && !city.river.includes(cell) && city.marks[cell] == null;

// ---------- scoring ----------
// board: { cellIndex: { p, r } }
const memo = new Map();
export function analyze(city, board) {
  const key = city.seed + '|' + Object.keys(board).map(c => c + board[c].p + board[c].r).join(',');
  if (memo.has(key)) return memo.get(key);
  const A = analyzeRaw(city, board);
  if (memo.size > 400) memo.clear();
  memo.set(key, A);
  return A;
}
function analyzeRaw(city, board) {
  const parent = new Map();
  const find = k => { while (parent.get(k) !== k) { parent.set(k, parent.get(parent.get(k))); k = parent.get(k); } return k; };
  const add = k => { if (!parent.has(k)) parent.set(k, k); };
  const union = (a, b) => { add(a); add(b); const x = find(a), y = find(b); if (x !== y) parent.set(x, y); };
  const sideGroup = {};
  const cells = Object.keys(board).map(Number);
  cells.forEach(cell => {
    const { p, r } = board[cell];
    groupsOf(p, r).forEach((g, gi) => { add(cell + ':' + gi); g.forEach(s => { sideGroup[cell * 4 + s] = gi; }); });
  });
  const dead = [], open = []; // dead: runs into the city edge, a blank side, or the other kind of track. open: faces an empty square or roadworks (free).
  cells.forEach(cell => {
    const { p, r } = board[cell], s = sidesOf(p, r), rw = PIECES[p].rw;
    s.forEach((v, side) => {
      if (!v) return;
      const me = cell + ':' + sideGroup[cell * 4 + side], n = nb(cell, side);
      if (n < 0) {
        const t = termAt(city, cell, side);
        if (rw) open.push({ cell, side });
        else if (t && t.t === v) union(me, 'T' + t.k); else dead.push({ cell, side });
      } else if (!board[n]) open.push({ cell, side });
      else if (rw || PIECES[board[n].p].rw) open.push({ cell, side }); // roadworks block, but never cost you points or join lines
      else if (sidesOf(board[n].p, board[n].r)[(side + 2) % 4] === v) union(me, n + ':' + sideGroup[n * 4 + (side + 2) % 4]);
      else dead.push({ cell, side });
    });
  });
  // networks
  const nets = new Map();
  for (const k of parent.keys()) {
    const root = find(k);
    if (!nets.has(root)) nets.set(root, { terms: new Set(), cells: new Set() });
    const net = nets.get(root);
    if (k[0] === 'T') net.terms.add(+k.slice(1)); else net.cells.add(+k.split(':')[0]);
  }
  const list = [...nets.values()];
  let big = null;
  list.forEach(n => { if (!big || n.terms.size > big.terms.size || (n.terms.size === big.terms.size && n.cells.size > big.cells.size)) big = n; });
  const netOf = cell => list.filter(n => n.cells.has(cell));
  const markCells = Object.keys(city.marks).map(Number);
  const marksOn = markCells.filter(c => board[c] && hasTrack(board[c].p));
  const longT = longest(board, 1), longM = longest(board, 2);
  const line = longT.length >= longM.length ? longT : longM;
  const pts = {
    station: (big ? big.terms.size : 0) * PTS.station,
    mark: marksOn.length * PTS.mark,
    line: line.length * PTS.line,
    dead: dead.length ? dead.length * PTS.dead : 0,
  };
  pts.base = pts.station + pts.mark + pts.line + pts.dead;
  return { nets: list, big, dead, open, marksOn, longT, longM, line, pts, netOf };
}

// Longest run of one kind of track, counted in squares, never visiting a square twice.
function longest(board, type) {
  const adj = {};
  Object.keys(board).map(Number).filter(c => !PIECES[board[c].p].rw).forEach(cell => {
    const s = sidesOf(board[cell].p, board[cell].r);
    adj[cell] = [];
    s.forEach((v, side) => {
      if (v !== type) return;
      const n = nb(cell, side);
      if (n >= 0 && board[n] && !PIECES[board[n].p].rw && sidesOf(board[n].p, board[n].r)[(side + 2) % 4] === type) adj[cell].push(n);
    });
  });
  const nodes = Object.keys(adj).map(Number).filter(c => sidesOf(board[c].p, board[c].r).includes(type));
  let best = [], budget = 60000;
  const seen = new Set(), path = [];
  const dfs = c => {
    if (--budget < 0) return;
    seen.add(c); path.push(c);
    if (path.length > best.length) best = path.slice();
    adj[c].forEach(n => { if (!seen.has(n)) dfs(n); });
    seen.delete(c); path.pop();
  };
  // start from ends first: they give the longest runs soonest
  nodes.sort((a, b) => adj[a].length - adj[b].length).forEach(c => { if (budget > 0) dfs(c); });
  return best;
}

export function goalMet(id, city, board, A = analyze(city, board)) {
  const linked = (a, b) => {
    const ca = +Object.keys(city.marks).find(c => city.marks[c] === a), cb = +Object.keys(city.marks).find(c => city.marks[c] === b);
    return A.nets.some(n => n.cells.has(ca) && n.cells.has(cb));
  };
  const trackAt = c => board[c] && hasTrack(board[c].p);
  switch (id) {
    case 'sm': return linked('stadium', 'market');
    case 'pm': return linked('park', 'museum');
    case 'bridges': return city.river.filter(trackAt).length >= 2;
    case 'five': return A.nets.some(n => n.terms.size >= 4);
    case 'sides': return A.nets.some(n => new Set([...n.terms].map(k => city.terms[k].side)).size >= 3);
    case 'across': return A.nets.some(n => { const s = new Set([...n.terms].map(k => city.terms[k].side)); return (s.has(0) && s.has(2)) || (s.has(1) && s.has(3)); });
    case 'center': { let h = 0; for (let r = 2; r <= 4; r++) for (let c = 2; c <= 4; c++) if (trackAt(r * N + c)) h++; return h >= 7; }
    case 'inter': return Object.values(board).filter(b => PIECES[b.p].st).length >= 3;
    case 'tram8': return A.longT.length >= 8;
    case 'metro8': return A.longM.length >= 8;
    case 'row': {
      for (let i = 0; i < N; i++) {
        let rowOk = true, colOk = true;
        for (let j = 0; j < N; j++) { if (!trackAt(i * N + j)) rowOk = false; if (!trackAt(j * N + i)) colOk = false; }
        if (rowOk || colOk) return true;
      }
      return false;
    }
    case 'corners': return [0, N - 1, N * (N - 1), N * N - 1].every(trackAt);
  }
  return false;
}

// How far along a goal a map is, as [have, need], for the goal cards. Linking goals are 0 or 1 of 1.
export function goalProgress(id, city, board, A = analyze(city, board)) {
  const trackAt = c => board[c] && hasTrack(board[c].p);
  const cap = (h, n) => [Math.min(h, n), n];
  switch (id) {
    case 'bridges': return cap(city.river.filter(trackAt).length, 2);
    case 'five': return cap(Math.max(0, ...A.nets.map(n => n.terms.size)), 4);
    case 'sides': return cap(Math.max(0, ...A.nets.map(n => new Set([...n.terms].map(k => city.terms[k].side)).size)), 3);
    case 'center': { let h = 0; for (let r = 2; r <= 4; r++) for (let c = 2; c <= 4; c++) if (trackAt(r * N + c)) h++; return cap(h, 7); }
    case 'inter': return cap(Object.values(board).filter(b => PIECES[b.p].st).length, 3);
    case 'tram8': return cap(A.longT.length, 8);
    case 'metro8': return cap(A.longM.length, 8);
    case 'row': {
      let best = 0;
      for (let i = 0; i < N; i++) { let a = 0, b = 0; for (let j = 0; j < N; j++) { if (trackAt(i * N + j)) a++; if (trackAt(j * N + i)) b++; } best = Math.max(best, a, b); }
      return cap(best, 7);
    }
    case 'corners': return cap([0, N - 1, N * (N - 1), N * N - 1].filter(trackAt).length, 4);
    default: return [goalMet(id, city, board, A) ? 1 : 0, 1];
  }
}

// Goal awards: [{ id, w1: [uids], w2: [uids] }]. Points for one player.
export function goalPoints(goals, id) {
  return (goals || []).reduce((s, g) => s + ((g.w1 || []).includes(id) ? PTS.first : (g.w2 || []).includes(id) ? PTS.second : 0), 0);
}
