// MIT. Deterministic make.fun entry; only IO paths may be set by environment.
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { faceletsToCubie, applyMoveString, isSolved } from './cube.mjs';
import { createSolver } from './solver.mjs';

const INPUT = process.env.MAKEFUN_INPUT_DIR ?? '/input';
const OUTPUT = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';
// Adaptive budget allocation. Every limit is a probe/node count; no clock is
// consulted, so two runs on the same input are byte-identical.
//   Phase 0: verified fallback first (unchanged from v3).
//   Phase 1: screen every cube at SCREEN_PROBES; this is the ranking signal
//   and the improvement pass for the cubes that are not re-solved later.
//   Phase 2: re-solve the worst cubes first (screen moves desc, ties by
//   fallback moves desc, then by input id): the FIRST_COUNT worst get
//   FIRST_PROBES, the next SECOND_COUNT get SECOND_PROBES. Cubes already at
//   <=14 moves are at max points (par >= 14) and are skipped.
//   A batch-wide node POOL bounds the worst-case time (nodes ~= time at
//   ~0.3 s per million nodes on the reference machine); the pool is spent in
//   rank order so the most valuable solves are protected. A solve that runs
//   out of pool simply keeps the already-verified shorter solution.
// Total probes ~= 10*SCREEN_PROBES + FIRST_COUNT*FIRST_PROBES
//                  + SECOND_COUNT*SECOND_PROBES.
const SCREEN_PROBES = 50_000;
const FIRST_COUNT = 2;
const FIRST_PROBES = 500_000;
const SECOND_COUNT = 4;
const SECOND_PROBES = 200_000;
const NODES = 30_000_000;
const POOL = 130_000_000;
let remaining = POOL;
const solver = await createSolver();
const results = [];
for (const id of readdirSync(INPUT).sort()) {
  const facelets = readFileSync(join(INPUT, id, 'cube.txt'), 'utf8').trim();
  if (!/^[URFDLB]{54}$/.test(facelets) || [...'URFDLB'].some(f=>facelets.split(f).length!==10)
      || [...'URFDLB'].some((f,i)=>facelets[i*9+4]!==f)) throw new Error(`Invalid cube: ${id}`);
  const cubie = faceletsToCubie(facelets);
  const valid = r => r.moves !== null && isSolved(applyMoveString(facelets,r.moves));
  // Establish a verified fallback before spending the improvement budget.
  let best = solver.solve(cubie,{probeMin:0,nodeMax:1_000_000});
  remaining -= best.nodes;
  if (!valid(best)) {
    best = solver.solve(cubie,{maxDepth:24,probeMin:0,nodeMax:3_000_000});
    remaining -= best.nodes;
  }
  if (!valid(best)) throw new Error(`Fallback failed: ${id}`);
  results.push({id,cubie,facelets,best,fallbackMoves:best.moves.length});
}
// Phase 1: screen every cube.
for (const item of results) {
  const screened = solver.solve(item.cubie,{probeMin:SCREEN_PROBES,nodeMax:Math.max(0,Math.min(NODES,remaining))});
  remaining -= screened.nodes;
  if (screened.moves !== null && screened.moves.length<item.best.moves.length
      && isSolved(applyMoveString(item.facelets,screened.moves))) item.best=screened;
}
// Phase 2: worst cubes first, in two tiers.
const ranked = results.slice().sort((a,b) =>
  (b.best.moves.length - a.best.moves.length) ||
  (b.fallbackMoves - a.fallbackMoves) ||
  (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
const tiers = [[FIRST_COUNT, FIRST_PROBES], [SECOND_COUNT, SECOND_PROBES]];
let rankPos = 0;
for (const [count, probes] of tiers) {
  let done = 0;
  while (done < count && rankPos < ranked.length) {
    const item = ranked[rankPos++];
    if (item.best.moves.length <= 14) continue; // already at max points
    const improved = solver.solve(item.cubie,{probeMin:probes,nodeMax:Math.max(0,Math.min(NODES,remaining))});
    remaining -= improved.nodes;
    done++;
    if (improved.moves !== null && improved.moves.length<item.best.moves.length
        && isSolved(applyMoveString(item.facelets,improved.moves))) item.best=improved;
  }
}
// Every solution is verified before any output is published.
for (const {id,best:{moves}} of results) {
  mkdirSync(join(OUTPUT,id),{recursive:true});
  writeFileSync(join(OUTPUT,id,'solution.txt'),moves.join(' ')+'\n');
}
