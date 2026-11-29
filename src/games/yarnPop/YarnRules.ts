/**
 * Yarn Pop rules. Yarn balls hang in a honeycomb under a cord; a cat bats a
 * ball up into them. Three or more of one colour unravel, and any balls left
 * hanging from nothing fall away. Misses make the cord drop a notch.
 *
 * Everything here works in board units: one yarn ball is one unit across and
 * the board is COLS units wide.
 */
export const COLS = 9;
/** A ball whose row (plus the cord's drop) reaches this row ends the level. */
export const LOSE_ROW = 11;
export const ROWS = LOSE_ROW;
export const ROW_H = Math.sqrt(3) / 2;
export const SHOOTER_Y = LOSE_ROW * ROW_H + 1.25;
export const BOARD_H = SHOOTER_Y + 0.95;
export const MIN_ANGLE = (10 * Math.PI) / 180;
export const MAX_ANGLE = (170 * Math.PI) / 180;

export const YARNS = ['indigo', 'red', 'gold', 'moss', 'plum'] as const;

export const LEVELS = [
  { name: 'Morning Stretch', seed: 12, rows: 4, colors: 3, lowerEvery: 8 },
  { name: 'Sunny Windowsill', seed: 57, rows: 5, colors: 4, lowerEvery: 7 },
  { name: 'Basket Tumble', seed: 140, rows: 6, colors: 4, lowerEvery: 6 },
  { name: 'Rooftop Moon', seed: 333, rows: 6, colors: 5, lowerEvery: 6 },
] as const;

export type Grid = number[][];
export type Cell = [number, number];
export type Point = { x: number; y: number };
export type Shot = {
  path: Point[];
  cell: Cell;
  grid: Grid;
  popped: Cell[];
  dropped: Cell[];
};

export function seededRandom(seed: number): () => number {
  return () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
}

export const rowWidth = (row: number): number => (row % 2 ? COLS - 1 : COLS);

export function center(row: number, column: number, drop: number): Point {
  return { x: column + (row % 2 ? 1 : 0.5), y: (row + drop) * ROW_H + 0.5 };
}

export function neighbors(row: number, column: number): Cell[] {
  const [a, b] = row % 2 ? [0, 1] : [-1, 0];
  const cells: Cell[] = [
    [row, column - 1], [row, column + 1],
    [row - 1, column + a], [row - 1, column + b],
    [row + 1, column + a], [row + 1, column + b],
  ];
  return cells.filter(([r, c]) => r >= 0 && r < ROWS && c >= 0 && c < rowWidth(r));
}

export function emptyGrid(): Grid {
  return Array.from({ length: ROWS }, (_, row) => Array(rowWidth(row)).fill(-1));
}

export function cloneGrid(grid: Grid): Grid {
  return grid.map(row => [...row]);
}

/** Builds a level's opening grid: clumps of colour, so early shots find matches. */
export function makeGrid(level: (typeof LEVELS)[number], random: () => number): Grid {
  const grid = emptyGrid();
  for (let row = 0; row < level.rows; row++) {
    for (let column = 0; column < rowWidth(row); column++) {
      const filled = neighbors(row, column).filter(([r, c]) => grid[r][c] >= 0);
      if (filled.length && random() < 0.6) {
        const [r, c] = filled[Math.floor(random() * filled.length)];
        grid[row][column] = grid[r][c];
      } else {
        grid[row][column] = Math.floor(random() * level.colors);
      }
    }
  }
  return grid;
}

export function colorsLeft(grid: Grid): number[] {
  const colors = new Set<number>();
  grid.forEach(row => row.forEach(color => { if (color >= 0) colors.add(color); }));
  return [...colors].sort((a, b) => a - b);
}

export function isEmpty(grid: Grid): boolean {
  return grid.every(row => row.every(color => color < 0));
}

/** The lowest row with a ball in it, or -1 when the grid is empty. */
export function lowestRow(grid: Grid): number {
  for (let row = ROWS - 1; row >= 0; row--) if (grid[row].some(color => color >= 0)) return row;
  return -1;
}

export function clampAngle(angle: number): number {
  return Math.min(MAX_ANGLE, Math.max(MIN_ANGLE, angle));
}

function attached(grid: Grid, row: number, column: number): boolean {
  return row === 0 || neighbors(row, column).some(([r, c]) => grid[r][c] >= 0);
}

function snap(grid: Grid, drop: number, point: Point): Cell | undefined {
  const estimate = Math.round((point.y - 0.5) / ROW_H - drop);
  let best: Cell | undefined;
  let bestDistance = Infinity;
  for (let row = Math.max(0, estimate - 2); row <= Math.min(ROWS - 1, estimate + 2); row++) {
    for (let column = 0; column < rowWidth(row); column++) {
      if (grid[row][column] >= 0 || !attached(grid, row, column)) continue;
      const spot = center(row, column, drop);
      const distance = Math.hypot(spot.x - point.x, spot.y - point.y);
      if (distance < bestDistance) {
        bestDistance = distance;
        best = [row, column];
      }
    }
  }
  return best;
}

/** Follows a toss from the cat, bouncing off the side walls, to where the ball sticks. */
export function trace(grid: Grid, drop: number, angle: number): { path: Point[]; cell?: Cell } {
  let x = COLS / 2;
  let y = SHOOTER_Y;
  let dx = Math.cos(clampAngle(angle));
  const dy = -Math.sin(clampAngle(angle));
  const path: Point[] = [{ x, y }];
  const step = 0.08;
  const top = drop * ROW_H + 0.5;
  for (let i = 0; i < 4000; i++) {
    x += dx * step;
    y += dy * step;
    if (x < 0.5 || x > COLS - 0.5) {
      const wall = x < 0.5 ? 0.5 : COLS - 0.5;
      x = 2 * wall - x;
      dx = -dx;
      path.push({ x: wall, y });
    }
    if (y <= top) {
      y = top;
      break;
    }
    const row = Math.round((y - 0.5) / ROW_H - drop);
    let hit = false;
    for (let r = Math.max(0, row - 1); r <= Math.min(ROWS - 1, row + 1) && !hit; r++) {
      for (let c = 0; c < rowWidth(r); c++) {
        if (grid[r][c] < 0) continue;
        const spot = center(r, c, drop);
        if (Math.hypot(spot.x - x, spot.y - y) < 0.82) {
          hit = true;
          break;
        }
      }
    }
    if (hit) break;
  }
  const end = { x, y };
  path.push(end);
  return { path, cell: snap(grid, drop, end) };
}

export function cluster(grid: Grid, row: number, column: number): Cell[] {
  const color = grid[row][column];
  const seen = new Set([`${row},${column}`]);
  const queue: Cell[] = [[row, column]];
  for (let i = 0; i < queue.length; i++) {
    for (const [r, c] of neighbors(...queue[i])) {
      const key = `${r},${c}`;
      if (!seen.has(key) && grid[r][c] === color) {
        seen.add(key);
        queue.push([r, c]);
      }
    }
  }
  return queue;
}

/** Balls no longer joined to the cord through other balls. */
export function floating(grid: Grid): Cell[] {
  const seen = new Set<string>();
  const queue: Cell[] = [];
  grid[0].forEach((color, column) => {
    if (color >= 0) {
      seen.add(`0,${column}`);
      queue.push([0, column]);
    }
  });
  for (let i = 0; i < queue.length; i++) {
    for (const [r, c] of neighbors(...queue[i])) {
      const key = `${r},${c}`;
      if (!seen.has(key) && grid[r][c] >= 0) {
        seen.add(key);
        queue.push([r, c]);
      }
    }
  }
  const loose: Cell[] = [];
  grid.forEach((row, r) => row.forEach((color, c) => {
    if (color >= 0 && !seen.has(`${r},${c}`)) loose.push([r, c]);
  }));
  return loose;
}

/** Plays one toss without changing the grid passed in. */
export function shoot(grid: Grid, drop: number, angle: number, color: number): Shot | undefined {
  const { path, cell } = trace(grid, drop, angle);
  if (!cell) return;
  const next = cloneGrid(grid);
  next[cell[0]][cell[1]] = color;
  const group = cluster(next, ...cell);
  let popped: Cell[] = [];
  let dropped: Cell[] = [];
  if (group.length >= 3) {
    popped = group;
    popped.forEach(([r, c]) => { next[r][c] = -1; });
    dropped = floating(next);
    dropped.forEach(([r, c]) => { next[r][c] = -1; });
  }
  return { path, cell, grid: next, popped, dropped };
}

/** True once any ball has reached the line above the cat. */
export function reachedCat(grid: Grid, drop: number): boolean {
  const row = lowestRow(grid);
  return row >= 0 && row + drop >= LOSE_ROW - 1;
}

export function pickColor(grid: Grid, random: () => number, fallback = 0): number {
  const colors = colorsLeft(grid);
  return colors.length ? colors[Math.floor(random() * colors.length)] : fallback;
}
