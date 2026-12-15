export const WIDTH = 360;
export const HEIGHT = 480;
export const RADIUS = 20;
export const ROW_STEP = Math.sqrt(3) * RADIUS;
export const COLUMNS = 9;
const ROWS = 11;

export const LAUNCHER = { x: WIDTH / 2, y: 440 };
export const MAX_ANGLE = Math.PI * 0.39;
const CONTACT = (2 * RADIUS) ** 2;

export type Color = 'p' | 'g' | 'b' | 'v';
export type Point = { x: number; y: number };
type Bubble = { color: Color; kitten: boolean };
type Board = Map<number, Bubble>;

export const COLORS = {
  p: { name: 'peach', mark: '●', light: '#ffc6aa', dark: '#ee8469' },
  g: { name: 'gold', mark: '✦', light: '#fff0a1', dark: '#ebba53' },
  b: { name: 'blue', mark: '◆', light: '#bce6ff', dark: '#6bb9e5' },
  v: { name: 'violet', mark: '▲', light: '#ead0ff', dark: '#ba8ada' },
} satisfies Record<Color, { name: string; mark: string; light: string; dark: string }>;

export const GARDENS = [
  { name: 'Clover Patch', shots: 12, first: 'g', rows: ['..ppppp..', '..gGbb..', '..gg.bb..'] },
  { name: 'Dewdrop Pond', shots: 16, first: 'b', rows: ['.ggvvvgg.', '.gGvvVg.', '.bbb.vvv.', '..b...v.'] },
  { name: 'Moonflower Hill', shots: 20, first: 'v', rows: ['bbggpggbb', 'bBggggBb', 'vvpPpggvv', 'vv..ggvv', '.....vv..'] },
] satisfies { name: string; shots: number; first: Color; rows: string[] }[];

export function makeBoard(level: number): Board {
  const board: Board = new Map();
  GARDENS[level].rows.forEach((line, row) => {
    Array.from(line).forEach((mark, col) => {
      if (mark === '.') return;
      const color = mark.toLowerCase() as Color;
      board.set(row * COLUMNS + col, { color, kitten: color !== mark });
    });
  });
  return board;
}

export function center(cell: number): Point {
  const row = Math.floor(cell / COLUMNS);
  return { x: RADIUS * (1 + 2 * (cell % COLUMNS) + row % 2), y: 28 + row * ROW_STEP };
}

const cells = Array.from({ length: ROWS * COLUMNS }, (_, i) => i)
  .filter(i => center(i).x <= WIDTH - RADIUS);

const neighbors = new Map(cells.map(cell => {
  const origin = center(cell);
  return [cell, cells.filter(candidate => candidate !== cell && distanceSquared(origin, center(candidate)) <= CONTACT + 1)];
}));

function distanceSquared(a: Point, b: Point): number {
  return (a.x - b.x) ** 2 + (a.y - b.y) ** 2;
}

export function traceShot(board: Board, angle: number) {
  const points = [LAUNCHER];
  const vx = Math.sin(angle);
  const vy = Math.cos(angle);
  const bubbles = Array.from(board.keys(), cell => ({ cell, ...center(cell) }));
  for (let travel = 3; ; travel += 3) {
    const span = WIDTH - 2 * RADIUS;
    const run = LAUNCHER.x - RADIUS + vx * travel;
    const wall = ((run % (2 * span)) + 2 * span) % (2 * span);
    const point = { x: RADIUS + Math.min(wall, 2 * span - wall), y: Math.max(28, LAUNCHER.y - vy * travel) };
    points.push(point);
    const hit = bubbles.find(bubble => distanceSquared(point, bubble) <= CONTACT);
    if (!hit && point.y > 28) continue;
    const candidates = hit ? neighbors.get(hit.cell)! : cells.slice(0, COLUMNS);
    let distance = Infinity;
    let landing: number | undefined;
    for (const candidate of candidates) {
      const gap = distanceSquared(point, center(candidate));
      if (gap < distance && !board.has(candidate)) {
        distance = gap;
        landing = candidate;
      }
    }
    return { points, landing, hit: hit?.cell };
  }
}

function connected(starts: number[], accepts: (cell: number) => boolean): Set<number> {
  const seen = new Set(starts);
  for (const cell of seen) {
    for (const next of neighbors.get(cell)!) {
      if (accepts(next)) seen.add(next);
    }
  }
  return seen;
}

export function landShot(board: Board, cell: number, color: Color) {
  board.set(cell, { color, kitten: false });
  const match = connected([cell], next => board.get(next)?.color === color);
  const removed: { cell: number; bubble: Bubble; fell: boolean }[] = [];
  if (match.size >= 3) {
    for (const cell of match) {
      removed.push({ cell, bubble: board.get(cell)!, fell: false });
      board.delete(cell);
    }
    const anchored = connected(Array.from(board.keys()).filter(cell => cell < COLUMNS), cell => board.has(cell));
    for (const [cell, bubble] of board) {
      if (anchored.has(cell)) continue;
      removed.push({ cell, bubble, fell: true });
      board.delete(cell);
    }
  }
  return removed;
}

export function nextColor(board: Board, after: Color): Color {
  const colors: Color[] = ['g', 'b', 'v', 'p'];
  const start = colors.indexOf(after);
  const available = new Set(Array.from(board.values(), bubble => bubble.color));
  for (let offset = 1; offset <= colors.length; offset++) {
    const color = colors[(start + offset) % colors.length];
    if (available.has(color)) return color;
  }
  return after;
}
