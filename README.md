# Rubik's Cube solver — WASM v3

MIT (see LICENSE). This entry **may be used as a future house baseline**
for the next run of this bounty, under its MIT licence.

Node 22, no installation or network access required:

```sh
MAKEFUN_INPUT_DIR=/path/to/input MAKEFUN_OUTPUT_DIR=/path/to/output node main.ts
```

Defaults are `/input/<id>/cube.txt` and `/output/<id>/solution.txt`.
Input is the standard 54-character URFDLB facelet string; output is a
newline-terminated, space-separated sequence of HTM moves. IDs are sorted.

The six submission files are `main.ts`, `cube.mjs`, `solver.mjs`,
`search.wasm`, `LICENSE`, `README.md`. The WASM replaces v2's rotation
module; no seventh file is needed. Preserve `.makefun/owner.json` when
integrating into the existing repository. The solver needs no external
compiler or WASI runtime at evaluation time.

The MIT-selected npm min2phase@0.0.1 table generator runs in JavaScript.
A C++ port of the six-conjugate two-phase probe search runs in a tiny,
import-free WASM module with fixed 8 MiB linear memory. All pruning tables
are generated at startup. The edge/middle phase-2 pruning table generation
is repaired; the original prototype accidentally skipped its BFS.

Every cube gets a verified first-solution fallback. Improvement search has
300,000 probes and 30,000,000 recursive nodes per cube, with a shared
230,000,000-node budget including fallback work. The no-solution probe cap
is 1,000,000. A node limit can stop before the requested probe count.
Only strict improvements replace the fallback; every emitted solution is
applied to its input cube and checked. No clock, randomness, threads,
network, or environment-dependent search policy is used.

`createSolver().solve(cubie, options)` in `solver.mjs` returns
`{ moves, probes, nodes, p1nodes, p2nodes, limited }`. Moves solve the input
directly: **do not invert this API's moves**. A budget failure returns
`moves: null`, distinct from `[]` for an already solved cube. Calls are
synchronous and sequential; the input cubie is not mutated. Options are
`maxDepth`, `probeMax`, `probeMin`, `nodeMax`.

Benchmark evidence, source, rebuild instructions and integration notes are
provided in the separate v3 handoff package, not needed to run this entry.
Local seeded scores are estimates; the official hidden set and CPU remain
unavailable, so this does not guarantee a prize or a runtime on that CPU.
