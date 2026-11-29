// solver.mjs — Kociemba two-phase solver, written from the algorithm's
// definitions (no copied solver code; the cube model is in cube.mjs).
// Deterministic: every budget is a node count, never the wall clock,
// because the checker runs the entry twice and requires byte-identical
// outputs. Tables are generated at start-up (nothing is embedded, so
// the repository stays far under the 1 MiB cap).
import {
  MOVE_NAMES, MOVE_CUBES, SOLVED_CUBIE, applyCubieMove, applyCubieMoves,
  faceletsToCubie, isSolvedCubie,
} from './cube.mjs';

// ---- 18 move cubes ----------------------------------------------------
function composeMoveCubes(first, second) {
  // state after `first` then `second`, as a move cube.
  const cp = new Array(8), co = new Array(8), ep = new Array(12), eo = new Array(12);
  for (let i = 0; i < 8; i++) {
    cp[i] = first.cp[second.cp[i]];
    co[i] = (first.co[second.cp[i]] + second.co[i]) % 3;
  }
  for (let i = 0; i < 12; i++) {
    ep[i] = first.ep[second.ep[i]];
    eo[i] = (first.eo[second.ep[i]] + second.eo[i]) % 2;
  }
  return { cp, co, ep, eo };
}
const BASE_CUBES = MOVE_NAMES.map((n) => {
  const base = MOVE_CUBES[n[0]];
  if (n.length === 1) return base;
  if (n[1] === '2') return composeMoveCubes(base, base);
  return composeMoveCubes(composeMoveCubes(base, base), base);
});

// G1 moves (phase 2): U, U2, U', D, D2, D', R2, L2, F2, B2.
const G1_MOVES = [0, 1, 2, 9, 10, 11, 4, 13, 7, 16];
const FACE_OF_MOVE = MOVE_NAMES.map((n) => 'URFDLB'.indexOf(n[0]));
const OPPOSITE_FACE = [3, 4, 5, 0, 1, 2]; // U<->D, R<->L, F<->B

// ---- combinatorics ----------------------------------------------------
const FACT = [1, 1, 2, 6, 24, 120, 720, 5040, 40320];
function binom(n, k) {
  if (k < 0 || k > n) return 0;
  let r = 1;
  for (let i = 0; i < k; i++) r = (r * (n - i)) / (i + 1);
  return r;
}
function permIndex(arr) {
  const n = arr.length;
  let idx = 0;
  for (let i = 0; i < n; i++) {
    let c = 0;
    for (let j = i + 1; j < n; j++) if (arr[j] < arr[i]) c++;
    idx += c * FACT[n - 1 - i];
  }
  return idx;
}
function permFromIndex(idx, n) {
  const avail = Array.from({ length: n }, (_, i) => i);
  const out = new Array(n);
  for (let i = 0; i < n; i++) {
    const f = FACT[n - 1 - i];
    const q = Math.floor(idx / f);
    idx -= q * f;
    out[i] = avail.splice(q, 1)[0];
  }
  return out;
}
function twistIndex(co) {
  let idx = 0;
  for (let i = 6; i >= 0; i--) idx = idx * 3 + co[i];
  return idx;
}
function coFromIndex(idx) {
  const co = new Array(8).fill(0);
  let sum = 0;
  for (let i = 0; i < 7; i++) { co[i] = idx % 3; idx = Math.floor(idx / 3); sum += co[i]; }
  co[7] = (3 - (sum % 3)) % 3;
  return co;
}
function flipIndex(eo) {
  let idx = 0;
  for (let i = 10; i >= 0; i--) idx = idx * 2 + eo[i];
  return idx;
}
function eoFromIndex(idx) {
  const eo = new Array(12).fill(0);
  let sum = 0;
  for (let i = 0; i < 11; i++) { eo[i] = idx % 2; idx = Math.floor(idx / 2); sum += eo[i]; }
  eo[11] = sum % 2;
  return eo;
}
// Slice coordinate: positions of the 4 slice-edge cubies (8..11) among
// the 12 edge positions, ranked by the combinatorial number system.
function sliceIndex(ep) {
  const pos = [];
  for (let i = 0; i < 12; i++) if (ep[i] >= 8) pos.push(i);
  let idx = 0;
  for (let j = 0; j < 4; j++) idx += binom(pos[j], j + 1);
  return idx;
}
function slicePositions(idx) {
  const pos = new Array(4);
  let rem = idx;
  for (let j = 3; j >= 0; j--) {
    let p = j;
    while (binom(p + 1, j + 1) <= rem) p++;
    pos[j] = p;
    rem -= binom(p, j + 1);
  }
  return pos;
}
function epFromSlice(idx) {
  const pos = slicePositions(idx);
  const ep = new Array(12);
  const rest = [0, 1, 2, 3, 4, 5, 6, 7];
  let r = 0, s = 0;
  for (let i = 0; i < 12; i++) {
    if (s < 4 && pos[s] === i) { ep[i] = 8 + s; s++; }
    else ep[i] = rest[r++];
  }
  return ep;
}
const ID_CP = [0, 1, 2, 3, 4, 5, 6, 7];
const ID_EP = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11];
const Z8 = [0, 0, 0, 0, 0, 0, 0, 0];
const Z12 = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0];
export const SOLVED_SLICE = sliceIndex(ID_EP);

// ---- coordinate move tables ------------------------------------------
function buildMoveTables() {
  const twistMove = new Uint16Array(2187 * 18);
  const flipMove = new Uint16Array(2048 * 18);
  const sliceMove = new Uint16Array(495 * 18);
  for (let idx = 0; idx < 2187; idx++) {
    const state = { cp: ID_CP.slice(), co: coFromIndex(idx), ep: ID_EP.slice(), eo: Z12.slice() };
    for (let m = 0; m < 18; m++) {
      twistMove[idx * 18 + m] = twistIndex(applyCubieMove(state, BASE_CUBES[m]).co);
    }
  }
  for (let idx = 0; idx < 2048; idx++) {
    const state = { cp: ID_CP.slice(), co: Z8.slice(), ep: ID_EP.slice(), eo: eoFromIndex(idx) };
    for (let m = 0; m < 18; m++) {
      flipMove[idx * 18 + m] = flipIndex(applyCubieMove(state, BASE_CUBES[m]).eo);
    }
  }
  for (let idx = 0; idx < 495; idx++) {
    const state = { cp: ID_CP.slice(), co: Z8.slice(), ep: epFromSlice(idx), eo: Z12.slice() };
    for (let m = 0; m < 18; m++) {
      sliceMove[idx * 18 + m] = sliceIndex(applyCubieMove(state, BASE_CUBES[m]).ep);
    }
  }
  // Phase-2 move tables, over the 10 G1 moves only.
  const cpMove = new Uint16Array(40320 * 10);
  const epMove = new Uint16Array(40320 * 10);
  const slicePermMove = new Uint16Array(24 * 10);
  for (let idx = 0; idx < 40320; idx++) {
    const cp = permFromIndex(idx, 8);
    const state = { cp, co: Z8.slice(), ep: ID_EP.slice(), eo: Z12.slice() };
    for (let g = 0; g < 10; g++) {
      cpMove[idx * 10 + g] = permIndex(applyCubieMove(state, BASE_CUBES[G1_MOVES[g]]).cp);
    }
  }
  for (let idx = 0; idx < 40320; idx++) {
    const ep8 = permFromIndex(idx, 8);
    const ep = ep8.concat([8, 9, 10, 11]);
    const state = { cp: ID_CP.slice(), co: Z8.slice(), ep, eo: Z12.slice() };
    for (let g = 0; g < 10; g++) {
      epMove[idx * 10 + g] = permIndex(applyCubieMove(state, BASE_CUBES[G1_MOVES[g]]).ep.slice(0, 8));
    }
  }
  for (let idx = 0; idx < 24; idx++) {
    const sp = permFromIndex(idx, 4).map((v) => v + 8);
    const ep = ID_EP.slice(0, 8).concat(sp);
    const state = { cp: ID_CP.slice(), co: Z8.slice(), ep, eo: Z12.slice() };
    for (let g = 0; g < 10; g++) {
      slicePermMove[idx * 10 + g] = permIndex(applyCubieMove(state, BASE_CUBES[G1_MOVES[g]]).ep.slice(8).map((v) => v - 8));
    }
  }
  return { twistMove, flipMove, sliceMove, cpMove, epMove, slicePermMove };
}

// BFS pruning table: distances from `start` over `moveTable` (states x nMoves).
function buildPruning(nStates, nMoves, moveTable, start) {
  const dist = new Int8Array(nStates).fill(-1);
  const queue = new Int32Array(nStates);
  dist[start] = 0;
  queue[0] = start;
  let head = 0, tail = 1;
  while (head < tail) {
    const s = queue[head++];
    const d = dist[s];
    const base = s * nMoves;
    for (let m = 0; m < nMoves; m++) {
      const ns = moveTable[base + m];
      if (dist[ns] < 0) { dist[ns] = d + 1; queue[tail++] = ns; }
    }
  }
  return dist;
}

export function initTables() {
  const t = buildMoveTables();
  // Phase-1 combined pruning tables.
  const nTS = 2187 * 495, nFS = 2048 * 495;
  const twistSliceMove = new Uint32Array(nTS * 18);
  // Build combined move tables on the fly in the BFS instead: keep the
  // two factor tables and compute the combined index per transition.
  const twistSlicePrun = new Int8Array(nTS).fill(-1);
  const flipSlicePrun = new Int8Array(nFS).fill(-1);
  const startTS = 0 * 495 + SOLVED_SLICE;
  const startFS = 0 * 495 + SOLVED_SLICE;
  // BFS over (twist, slice).
  {
    const queue = new Int32Array(nTS);
    twistSlicePrun[startTS] = 0; queue[0] = startTS;
    let head = 0, tail = 1;
    while (head < tail) {
      const s = queue[head++];
      const tw = Math.floor(s / 495), sl = s % 495;
      const d = twistSlicePrun[s];
      for (let m = 0; m < 18; m++) {
        const ns = t.twistMove[tw * 18 + m] * 495 + t.sliceMove[sl * 18 + m];
        if (twistSlicePrun[ns] < 0) { twistSlicePrun[ns] = d + 1; queue[tail++] = ns; }
      }
    }
  }
  {
    const queue = new Int32Array(nFS);
    flipSlicePrun[startFS] = 0; queue[0] = startFS;
    let head = 0, tail = 1;
    while (head < tail) {
      const s = queue[head++];
      const fl = Math.floor(s / 495), sl = s % 495;
      const d = flipSlicePrun[s];
      for (let m = 0; m < 18; m++) {
        const ns = t.flipMove[fl * 18 + m] * 495 + t.sliceMove[sl * 18 + m];
        if (flipSlicePrun[ns] < 0) { flipSlicePrun[ns] = d + 1; queue[tail++] = ns; }
      }
    }
  }
  const cpPrun = buildPruning(40320, 10, t.cpMove, 0);
  const epPrun = buildPruning(40320, 10, t.epMove, 0);
  const slicePermPrun = buildPruning(24, 10, t.slicePermMove, 0);
  // Combined phase-2 tables: (corner perm, slice perm) and (edge perm,
  // slice perm) — 40320*24 states each. Much stronger than the separate
  // tables alone, which is what made phase 2 explode.
  const cpSlicePrun = buildPruningCombined(40320, 24, 10, t.cpMove, t.slicePermMove);
  const epSlicePrun = buildPruningCombined(40320, 24, 10, t.epMove, t.slicePermMove);
  return { ...t, twistSlicePrun, flipSlicePrun, cpPrun, epPrun, slicePermPrun, cpSlicePrun, epSlicePrun };
}

// BFS over a combined coordinate (a, b): state = a * nB + b, with
// separate move tables for a and b over the same move set.
function buildPruningCombined(nA, nB, nMoves, moveA, moveB) {
  const n = nA * nB;
  const dist = new Int8Array(n).fill(-1);
  const queue = new Int32Array(n);
  dist[0] = 0; queue[0] = 0;
  let head = 0, tail = 1;
  while (head < tail) {
    const s = queue[head++];
    const a = Math.floor(s / nB), b = s % nB;
    const d = dist[s];
    for (let m = 0; m < nMoves; m++) {
      const ns = moveA[a * nMoves + m] * nB + moveB[b * nMoves + m];
      if (dist[ns] < 0) { dist[ns] = d + 1; queue[tail++] = ns; }
    }
  }
  return dist;
}

// ---- IDA* search ------------------------------------------------------
// Allowed next move after `prev` (move index, -1 = none): not the same
// face, and not the opposite face when it comes earlier in face order
// (avoids duplicate sequences like U D vs D U).
function allowedNext(prev) {
  if (prev < 0) return null;
  const pf = FACE_OF_MOVE[prev];
  const out = [];
  for (let m = 0; m < 18; m++) {
    const f = FACE_OF_MOVE[m];
    if (f === pf) continue;
    if (OPPOSITE_FACE[f] === pf && f < pf) continue;
    out.push(m);
  }
  return out;
}
const ALLOWED_AFTER = Array.from({ length: 18 }, (_, i) => allowedNext(i));
const ALLOWED_G1_AFTER = G1_MOVES.map((_, gi) => {
  const prev = G1_MOVES[gi];
  const pf = FACE_OF_MOVE[prev];
  const out = [];
  for (let g = 0; g < 10; g++) {
    const f = FACE_OF_MOVE[G1_MOVES[g]];
    if (f === pf) continue;
    if (OPPOSITE_FACE[f] === pf && f < pf) continue;
    out.push(g);
  }
  return out;
});

class Budget {
  constructor(limit) { this.limit = limit; this.used = 0; this.exceeded = false; this.stack = []; }
  tick() { this.used++; if (this.used > this.limit) this.exceeded = true; return !this.exceeded; }
  // Temporarily cap the budget (for one attempt); deterministic, since
  // the cap is a node count, not a time.
  pushLimit(cap) { this.stack.push(this.limit); this.limit = Math.min(this.limit, this.used + cap); this.exceeded = false; }
  popLimit() { this.limit = this.stack.pop(); this.exceeded = this.used > this.limit; }
}

// Phase-1 IDA*: collect up to `collect` solutions of exactly `depth`
// moves from (twist, flip, slice). Returns {solutions, aborted}.
function searchPhase1(tables, twist, flip, slice, depth, budget, collect) {
  const solutions = [];
  const path = new Array(depth);
  let aborted = false;
  const dfs = (tw, fl, sl, d, prev) => {
    if (aborted) return;
    if (!budget.tick()) { aborted = true; return; }
    const h = Math.max(
      tables.twistSlicePrun[tw * 495 + sl],
      tables.flipSlicePrun[fl * 495 + sl],
    );
    if (h > d) return;
    if (d === 0) {
      if (tw === 0 && fl === 0 && sl === SOLVED_SLICE) solutions.push(path.slice());
      return;
    }
    const next = prev < 0 ? null : ALLOWED_AFTER[prev];
    if (next === null) {
      for (let m = 0; m < 18; m++) {
        path[depth - d] = m;
        dfs(tables.twistMove[tw * 18 + m], tables.flipMove[fl * 18 + m], tables.sliceMove[sl * 18 + m], d - 1, m);
        if (aborted || solutions.length >= collect) return;
      }
    } else {
      for (const m of next) {
        path[depth - d] = m;
        dfs(tables.twistMove[tw * 18 + m], tables.flipMove[fl * 18 + m], tables.sliceMove[sl * 18 + m], d - 1, m);
        if (aborted || solutions.length >= collect) return;
      }
    }
  };
  dfs(twist, flip, slice, depth, -1);
  return { solutions, aborted };
}

// Phase-2 IDA*: first solution of exactly `depth` G1 moves, or null.
function searchPhase2(tables, cp, ep, sp, depth, budget) {
  const path = new Array(depth);
  let found = null;
  let aborted = false;
  const dfs = (c, e, s, d, prev) => {
    if (found || aborted) return;
    if (!budget.tick()) { aborted = true; return; }
    const h = Math.max(
      tables.cpPrun[c], tables.epPrun[e], tables.slicePermPrun[s],
      tables.cpSlicePrun[c * 24 + s], tables.epSlicePrun[e * 24 + s],
    );
    if (h > d) return;
    if (d === 0) {
      if (c === 0 && e === 0 && s === 0) found = path.slice();
      return;
    }
    const next = prev < 0 ? null : ALLOWED_G1_AFTER[prev];
    if (next === null) {
      for (let g = 0; g < 10; g++) {
        path[depth - d] = g;
        dfs(tables.cpMove[c * 10 + g], tables.epMove[e * 10 + g], tables.slicePermMove[s * 10 + g], d - 1, g);
        if (found || aborted) return;
      }
    } else {
      for (const g of next) {
        path[depth - d] = g;
        dfs(tables.cpMove[c * 10 + g], tables.epMove[e * 10 + g], tables.slicePermMove[s * 10 + g], d - 1, g);
        if (found || aborted) return;
      }
    }
  };
  dfs(cp, ep, sp, depth, -1);
  return { solution: found, aborted };
}

export function phase2CoordsAfter(cubie, moves) {
  const after = applyCubieMoves(cubie, moves);
  return {
    after,
    cp: permIndex(after.cp),
    ep: permIndex(after.ep.slice(0, 8)),
    sp: permIndex(after.ep.slice(8).map((v) => v - 8)),
  };
}

// Solve one cube. `nodeBudget` is a deterministic node count shared by
// all searching for this cube. Returns {moves:[names], total, nodes} or
// null when the budget runs out before any complete solution.
export function solveCube(tables, cubie, nodeBudget = 4_000_000, opts = {}) {
  const collect = opts.collect ?? 6;
  const p1Cap = opts.p1Cap ?? 600_000;
  const p2Cap = opts.p2Cap ?? 400_000;
  const budget = new Budget(nodeBudget);
  const tw0 = twistIndex(cubie.co);
  const fl0 = flipIndex(cubie.eo);
  const sl0 = sliceIndex(cubie.ep);
  const h1 = Math.max(
    tables.twistSlicePrun[tw0 * 495 + sl0],
    tables.flipSlicePrun[fl0 * 495 + sl0],
  );
  let best = null; // {moves, total}
  const stats = { phase1Nodes: 0, phase2Nodes: 0, d1Found: null };
  // Try phase-1 depths from the lower bound upward.
  for (let d1 = h1; d1 <= 14 && !budget.exceeded; d1++) {
    if (best && d1 >= best.total) break; // phase 2 needs >= 0 more moves
    const before1 = budget.used;
    budget.pushLimit(p1Cap); // one depth's collection gets a fair share
    const { solutions, aborted } = searchPhase1(tables, tw0, fl0, sl0, d1, budget, collect);
    budget.popLimit();
    stats.phase1Nodes += budget.used - before1;
    if (opts.onDepth) opts.onDepth({ d1, solutions: solutions.length, aborted, best: best ? best.total : null, nodes: budget.used });
    if (aborted && solutions.length === 0 && !best && budget.used >= budget.limit) break;
    if (solutions.length === 0) continue;
    if (stats.d1Found === null) stats.d1Found = d1;
    // Try the most promising phase-1 solutions first (smallest phase-2
    // lower bound), each with its own node cap so one hard phase 2
    // cannot eat the whole budget.
    const ranked = solutions.map((p1) => {
      const names1 = p1.map((m) => MOVE_NAMES[m]);
      const { after, cp, ep, sp } = phase2CoordsAfter(cubie, names1);
      const h2 = Math.max(
        tables.cpPrun[cp], tables.epPrun[ep], tables.slicePermPrun[sp],
        tables.cpSlicePrun[cp * 24 + sp], tables.epSlicePrun[ep * 24 + sp],
      );
      return { names1, cp, ep, sp, h2 };
    }).sort((a, b) => a.h2 - b.h2);
    for (const cand of ranked) {
      const maxD2 = best ? best.total - 1 - d1 : 18;
      const before2 = budget.used;
      budget.pushLimit(p2Cap);
      for (let d2 = cand.h2; d2 <= maxD2 && !budget.exceeded; d2++) {
        const { solution, aborted: ab2 } = searchPhase2(tables, cand.cp, cand.ep, cand.sp, d2, budget);
        if (solution) {
          const names2 = solution.map((g) => MOVE_NAMES[G1_MOVES[g]]);
          const total = d1 + d2;
          if (!best || total < best.total) best = { moves: cand.names1.concat(names2), total };
          break; // minimal d2 for this phase-1 solution
        }
        if (ab2) break;
      }
      budget.popLimit();
      stats.phase2Nodes += budget.used - before2;
      if (budget.exceeded) break;
    }
    if (best && d1 + 1 >= best.total) break;
  }
  if (!best) return null;
  return { moves: best.moves, total: best.total, nodes: budget.used, stats };
}

export function solveFacelets(tables, facelets, nodeBudget, opts) {
  return solveCube(tables, faceletsToCubie(facelets), nodeBudget, opts);
}
export { SOLVED_CUBIE };
