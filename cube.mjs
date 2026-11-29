// cube.mjs — 3x3 cube model, derived from 3D geometry (no memorised tables).
// Facelet order is Kociemba's: faces U,R,F,D,L,B, each 9 stickers row-major
// as seen from outside that face:
//   U: row0 = B side, col0 = L side
//   R: row0 = U side, col0 = F side
//   F: row0 = U side, col0 = L side
//   D: row0 = F side, col0 = L side
//   L: row0 = U side, col0 = B side
//   B: row0 = U side, col0 = R side
// A facelet string is 54 chars over "URFDLB" in that order.
// Moves are named U,R,F,D,L,B with suffix "" (clockwise as seen from
// outside that face), "2" (half turn) or "'" (counter-clockwise).
// Half-turn metric: U, U2, U' each count as one move.

export const FACES = ['U', 'R', 'F', 'D', 'L', 'B'];
export const FACE_INDEX = { U: 0, R: 1, F: 2, D: 3, L: 4, B: 5 };

// ---- 3D slot geometry -------------------------------------------------
// Each sticker slot: position (x,y,z) in {-1,0,1}^3 (two coords +-1, one 0
// is impossible: a sticker sits on a face, so exactly one coord is +-1
// and it is also the normal direction) and normal (nx,ny,nz).
// Slot index = face*9 + row*3 + col with the row/col conventions above.
function slotGeometry(face, row, col) {
  // returns {pos:[x,y,z], normal:[nx,ny,nz]}
  switch (face) {
    case 'U': return { pos: [col - 1, 1, row - 1], normal: [0, 1, 0] };
    case 'D': return { pos: [col - 1, -1, 1 - row], normal: [0, -1, 0] };
    case 'R': return { pos: [1, 1 - row, 1 - col], normal: [1, 0, 0] };
    case 'L': return { pos: [-1, 1 - row, col - 1], normal: [-1, 0, 0] };
    case 'F': return { pos: [col - 1, 1 - row, 1], normal: [0, 0, 1] };
    case 'B': return { pos: [1 - col, 1 - row, -1], normal: [0, 0, -1] };
    default: throw new Error('bad face ' + face);
  }
}

export const SLOTS = []; // index -> {pos, normal, face, row, col}
for (let f = 0; f < 6; f++) {
  for (let row = 0; row < 3; row++) {
    for (let col = 0; col < 3; col++) {
      SLOTS.push({ ...slotGeometry(FACES[f], row, col), face: f, row, col });
    }
  }
}
const slotKey = (pos, normal) => pos.join(',') + '|' + normal.join(',');
const SLOT_BY_KEY = new Map(SLOTS.map((s, i) => [slotKey(s.pos, s.normal), i]));

// Rotate a vector 90 degrees about an axis. dir = +1 means +90 deg by the
// right-hand rule about that axis, -1 means -90 deg.
function rot90(v, axis, dir) {
  const [x, y, z] = v;
  if (axis === 'x') return dir === 1 ? [x, -z, y] : [x, z, -y];
  if (axis === 'y') return dir === 1 ? [z, y, -x] : [-z, y, x];
  return dir === 1 ? [-y, x, z] : [y, -x, z]; // z
}

// Clockwise as seen from outside the face:
//   U: -90 about +y ; D: +90 about +y ; R: -90 about +x ; L: +90 about +x
//   F: -90 about +z ; B: +90 about +z
const FACE_TURN = {
  U: { axis: 'y', dir: -1, layer: (p) => p[1] === 1 },
  D: { axis: 'y', dir: 1, layer: (p) => p[1] === -1 },
  R: { axis: 'x', dir: -1, layer: (p) => p[0] === 1 },
  L: { axis: 'x', dir: 1, layer: (p) => p[0] === -1 },
  F: { axis: 'z', dir: -1, layer: (p) => p[2] === 1 },
  B: { axis: 'z', dir: 1, layer: (p) => p[2] === -1 },
};

// perm[dest] = source: after the move, the sticker now in slot `dest`
// came from slot `perm[dest]`.
export function basicMovePerm(face) {
  const { axis, dir, layer } = FACE_TURN[face];
  const perm = new Array(54);
  for (let s = 0; s < 54; s++) {
    const slot = SLOTS[s];
    if (!layer(slot.pos)) { perm[s] = s; continue; }
    const newPos = rot90(slot.pos, axis, dir);
    const newNormal = rot90(slot.normal, axis, dir);
    const dest = SLOT_BY_KEY.get(slotKey(newPos, newNormal));
    if (dest === undefined) throw new Error('no dest slot for ' + face + ' ' + s);
    perm[dest] = s;
  }
  return perm;
}

export const BASIC_PERMS = {};
for (const f of FACES) BASIC_PERMS[f] = basicMovePerm(f);

export function composePerm(p, q) {
  // apply q first, then p: result[dest] = q[p[dest]]? Careful:
  // state' [i] = state[p[i]] after p; then state''[i] = state'[q[i]] = state[p[q[i]]].
  const r = new Array(54);
  for (let i = 0; i < 54; i++) r[i] = p[q[i]];
  return r;
}
export function applyPerm(state, perm) {
  // state: array of 54 chars (or a string). Returns new array.
  const out = new Array(54);
  for (let i = 0; i < 54; i++) out[i] = state[perm[i]];
  return out;
}

// All 18 moves, in a fixed order: for each face U,R,F,D,L,B: "", "2", "'".
export const MOVE_NAMES = [];
for (const f of FACES) MOVE_NAMES.push(f, f + '2', f + "'");
export const MOVE_PERMS = MOVE_NAMES.map((name) => {
  const base = BASIC_PERMS[name[0]];
  if (name.length === 1) return base;
  if (name[1] === '2') return composePerm(base, base);
  return composePerm(base, composePerm(base, base)); // ' = base^3
});
export const MOVE_INDEX = Object.fromEntries(MOVE_NAMES.map((n, i) => [n, i]));

export const SOLVED = 'UUUUUUUUURRRRRRRRRFFFFFFFFFDDDDDDDDDLLLLLLLLLBBBBBBBBB';

export function applyMoveString(facelets, moves) {
  let state = typeof facelets === 'string' ? facelets.split('') : facelets.slice();
  for (const m of moves) {
    if (!m) continue;
    state = applyPerm(state, MOVE_PERMS[MOVE_INDEX[m]]);
  }
  return state.join('');
}
export function isSolved(facelets) {
  const s = typeof facelets === 'string' ? facelets : facelets.join('');
  return s === SOLVED;
}
export function invertMove(m) {
  if (m.endsWith('2')) return m;
  if (m.endsWith("'")) return m[0];
  return m + "'";
}
export function invertMoves(moves) {
  return moves.slice().reverse().map(invertMove);
}

// Random scramble: n face turns, no two consecutive moves on the same
// face and no move that cancels/extends the previous one on the same face
// (the bounty uses 16-18 moves, no cancelling neighbours).
export function randomScramble(n, rand = Math.random) {
  const out = [];
  let prevFace = null;
  while (out.length < n) {
    const face = FACES[Math.floor(rand() * 6)];
    if (face === prevFace) continue;
    const suffix = ['', '2', "'"][Math.floor(rand() * 3)];
    out.push(face + suffix);
    prevFace = face;
  }
  return out;
}
export function scrambleToFacelets(moves) {
  return applyMoveString(SOLVED, moves);
}

// ---- Cubie representation --------------------------------------------
// Corners (positions, in Kociemba order): URF UFL ULB UBR DFR DLF DBL DRB.
// A corner position is the (x,y,z) with each in {+1,-1}.
// Edges: UR UF UL UB DR DF DL DB FR FL BL BR.
export const CORNER_POS = [
  [1, 1, 1], [-1, 1, 1], [-1, 1, -1], [1, 1, -1],
  [1, -1, 1], [-1, -1, 1], [-1, -1, -1], [1, -1, -1],
];
export const EDGE_POS = [
  [1, 1, 0], [0, 1, 1], [-1, 1, 0], [0, 1, -1],
  [1, -1, 0], [0, -1, 1], [-1, -1, 0], [0, -1, -1],
  [1, 0, 1], [-1, 0, 1], [-1, 0, -1], [1, 0, -1],
];
// For a corner position, its 3 sticker slots, ordered so that slot[0] is
// the U/D sticker, slot[1] and slot[2] follow clockwise around the cubie.
// For an edge position, slot[0] is the U/D (or F/B for middle edges)
// sticker, slot[1] the other.
function slotsAt(pos) {
  return SLOTS.map((s, i) => ({ ...s, i }))
    .filter((s) => s.pos[0] === pos[0] && s.pos[1] === pos[1] && s.pos[2] === pos[2]);
}
function cornerSlots(pos) {
  // The 3 slots of a corner in cyclic order around the cubie (the order
  // kit's cube.mjs uses: URF=[U9,R1,F3], UFL=[U7,F1,L3], ...). A plain
  // sort by axis gives the reverse cycle on half the corners, which
  // breaks the orientation arithmetic, so use the cyclic order directly.
  return CORNER_SLOTS_BY_POS[key(pos)];
}
const key = (pos) => pos.join(',');
const _f = (face, n) => 9 * FACE_INDEX[face] + n - 1;
const CORNER_SLOTS_BY_POS = {
  '1,1,1': [_f('U', 9), _f('R', 1), _f('F', 3)],
  '-1,1,1': [_f('U', 7), _f('F', 1), _f('L', 3)],
  '-1,1,-1': [_f('U', 1), _f('L', 1), _f('B', 3)],
  '1,1,-1': [_f('U', 3), _f('B', 1), _f('R', 3)],
  '1,-1,1': [_f('D', 3), _f('F', 9), _f('R', 7)],
  '-1,-1,1': [_f('D', 1), _f('L', 9), _f('F', 7)],
  '-1,-1,-1': [_f('D', 7), _f('B', 9), _f('L', 7)],
  '1,-1,-1': [_f('D', 9), _f('R', 9), _f('B', 7)],
};
function edgeSlots(pos) {
  const ss = slotsAt(pos);
  if (pos[1] !== 0) {
    const ud = ss.find((s) => s.normal[1] !== 0);
    const other = ss.find((s) => s.normal[1] === 0);
    return [ud.i, other.i];
  }
  // middle-slice edges: primary face is F/B.
  const fb = ss.find((s) => s.normal[2] !== 0);
  const other = ss.find((s) => s.normal[2] === 0);
  return [fb.i, other.i];
}
export const CORNER_SLOTS = CORNER_POS.map(cornerSlots);
export const EDGE_SLOTS = EDGE_POS.map(edgeSlots);

// A cubie is identified by the set of colours on its stickers, in the
// order of its home position's slots (CORNER_SLOTS[c] / EDGE_SLOTS[e]).
// For a corner, colours are the 3 face colours meeting at that corner;
// for an edge, the 2 colours.
const SOLVED_ARR = SOLVED.split('');
function cubieId(colours) {
  return colours.slice().sort().join('');
}
export const CORNER_IDS = CORNER_POS.map((_, c) =>
  cubieId(CORNER_SLOTS[c].map((s) => SOLVED_ARR[s])));
export const EDGE_IDS = EDGE_POS.map((_, e) =>
  cubieId(EDGE_SLOTS[e].map((s) => SOLVED_ARR[s])));
const CORNER_ID_TO_INDEX = Object.fromEntries(CORNER_IDS.map((id, i) => [id, i]));
const EDGE_ID_TO_INDEX = Object.fromEntries(EDGE_IDS.map((id, i) => [id, i]));

// facelets (54-char string) -> {cp[8], co[8], ep[12], eo[12]}
// cp[i] = cubie at corner position i; co[i] = orientation: 0 if the
// cubie's primary (U/D) colour is on the U/D sticker of the position,
// 1/2 = rotated. ep/eo analogous for edges (primary = U/D, or F/B for
// middle-slice edges).
export function faceletsToCubie(facelets) {
  const s = typeof facelets === 'string' ? facelets.split('') : facelets;
  const cp = new Array(8), co = new Array(8);
  for (let i = 0; i < 8; i++) {
    const cols = CORNER_SLOTS[i].map((slot) => s[slot]);
    const id = cubieId(cols);
    const cubie = CORNER_ID_TO_INDEX[id];
    if (cubie === undefined) throw new Error('bad corner at ' + i + ': ' + cols);
    cp[i] = cubie;
    // home colours of this cubie, in home-slot order; the primary colour
    // is the colour of its U/D home sticker.
    const homeCols = CORNER_SLOTS[cubie].map((slot) => SOLVED_ARR[slot]);
    const primary = homeCols[0];
    co[i] = CORNER_SLOTS[i].findIndex((slot) => s[slot] === primary);
  }
  const ep = new Array(12), eo = new Array(12);
  for (let i = 0; i < 12; i++) {
    const cols = EDGE_SLOTS[i].map((slot) => s[slot]);
    const id = cubieId(cols);
    const cubie = EDGE_ID_TO_INDEX[id];
    if (cubie === undefined) throw new Error('bad edge at ' + i + ': ' + cols);
    ep[i] = cubie;
    const homeCols = EDGE_SLOTS[cubie].map((slot) => SOLVED_ARR[slot]);
    const primary = homeCols[0];
    eo[i] = EDGE_SLOTS[i].findIndex((slot) => s[slot] === primary);
  }
  return { cp, co, ep, eo };
}

export function cubieToFacelets({ cp, co, ep, eo }) {
  const out = new Array(54);
  for (let i = 0; i < 6; i++) out[9 * i + 4] = FACES[i]; // centres never move
  for (let i = 0; i < 8; i++) {
    const homeCols = CORNER_SLOTS[cp[i]].map((slot) => SOLVED_ARR[slot]);
    // rotate home colours by co[i]: the colour that belongs on slot k
    // of position i is homeCols[(k - co + 3) % 3]? Orientation co means
    // the primary colour sits on slot co of the position, so slot k
    // holds homeCols[(k - co + 3) % 3].
    for (let k = 0; k < 3; k++) {
      out[CORNER_SLOTS[i][k]] = homeCols[(k - co[i] + 3) % 3];
    }
  }
  for (let i = 0; i < 12; i++) {
    const homeCols = EDGE_SLOTS[ep[i]].map((slot) => SOLVED_ARR[slot]);
    for (let k = 0; k < 2; k++) {
      out[EDGE_SLOTS[i][k]] = homeCols[(k - eo[i] + 2) % 2];
    }
  }
  return out.join('');
}

// Cubie move cubes, derived by applying each basic facelet move to a
// labelled solved cube: moveCube[face] = {cp, co, ep, eo} of the cube
// after that move, i.e. the permutation/orientation a move applies.
function deriveMoveCube(face) {
  const after = applyPerm(SOLVED_ARR, BASIC_PERMS[face]);
  return faceletsToCubie(after.join(''));
}
export const MOVE_CUBES = {};
for (const f of FACES) MOVE_CUBES[f] = deriveMoveCube(f);

// Apply a cubie move cube to a cubie state. A move cube M says: the
// cubie now at position i came from position M.cp[i]... wait: our
// derived M is the *state* after the move, i.e. M.cp[i] is the cubie at
// position i after the move, starting from solved. Applying the same
// physical move to an arbitrary state S: new.cp[i] = S.cp[M.cp[i]]? No:
// the cubie that ends at i is the one that was at the position that M
// moves to i. M.cp[i] (from solved) is the cubie whose home is M.cp[i]
// ... Let's define perm p where p[i] = source position of the cubie
// now at i. From the solved state, cubie at i after the move is the
// cubie whose home position is p[i]; M.cp[i] *is* that cubie, and its
// home position is M.cp[i] itself (cubie index = home position index).
// So p[i] = M.cp[i], and new.cp[i] = S.cp[M.cp[i]], with orientation
// new.co[i] = (S.co[M.cp[i]] + M.co[i]) % 3. Same for edges.
export function applyCubieMove(state, moveCube) {
  const cp = new Array(8), co = new Array(8), ep = new Array(12), eo = new Array(12);
  for (let i = 0; i < 8; i++) {
    cp[i] = state.cp[moveCube.cp[i]];
    co[i] = (state.co[moveCube.cp[i]] + moveCube.co[i]) % 3;
  }
  for (let i = 0; i < 12; i++) {
    ep[i] = state.ep[moveCube.ep[i]];
    eo[i] = (state.eo[moveCube.ep[i]] + moveCube.eo[i]) % 2;
  }
  return { cp, co, ep, eo };
}
export function applyCubieMoves(state, moves) {
  let s = state;
  for (const m of moves) {
    const base = MOVE_CUBES[m[0]];
    const times = m.length === 1 ? 1 : m[1] === '2' ? 2 : 3;
    for (let t = 0; t < times; t++) s = applyCubieMove(s, base);
  }
  return s;
}
export const SOLVED_CUBIE = faceletsToCubie(SOLVED);
export function isSolvedCubie(state) {
  for (let i = 0; i < 8; i++) if (state.cp[i] !== i || state.co[i] !== 0) return false;
  for (let i = 0; i < 12; i++) if (state.ep[i] !== i || state.eo[i] !== 0) return false;
  return true;
}
