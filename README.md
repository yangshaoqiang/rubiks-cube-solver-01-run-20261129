# Rubik's Cube solver — make.fun entry

Two-phase (Kociemba) solver for the make.fun bounty "Build the best
Rubik's Cube solver, 29 November 2026" (rubiks-cube-solver-01-run-20261129).

- `main.ts` — entry point: reads `/input/<id>/cube.txt`, writes
  `/output/<id>/solution.txt` for the 10 cubes of a set.
- `cube.mjs` — 3x3 cube model (facelet + cubie), derived from geometry.
- `solver.mjs` — two-phase search with pruning tables generated at
  start-up; all budgets are node counts, never the wall clock, so two
  runs produce byte-identical outputs.

Licence: MIT (see LICENSE). This entry **may be used as a future
house baseline** for the next run of this bounty, under its MIT licence.
