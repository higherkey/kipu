export const SIDE = 5;
export const TREATS = ['Salmon', 'Cheese', 'Catnip', 'Chicken'] as const;
export type Treat = 0 | 1 | 2 | 3;

export const SHIFTS = [
  { cat: 'Miso', order: [9, 0, 0, 0], moves: 8, rotation: 0 },
  { cat: 'Clover', order: [0, 0, 9, 6], moves: 10, rotation: 2 },
  { cat: 'Pepper', order: [8, 8, 0, 8], moves: 12, rotation: 3 },
];

const OPENING = [
  0, 0, 1, 2, 2,
  3, 0, 1, 1, 2,
  2, 1, 3, 3, 0,
  2, 2, 0, 3, 1,
  1, 0, 0, 2, 3,
];

export function openingBoard(rotation: number): Treat[] {
  return OPENING.map(treat => ((treat + rotation) % TREATS.length) as Treat);
}

export function nearby(a: number, b: number): boolean {
  return a !== b && Math.abs(a % SIDE - b % SIDE) <= 1
    && Math.abs(Math.floor(a / SIDE) - Math.floor(b / SIDE)) <= 1;
}

export function extendChain(board: Treat[], path: number[], next: number): number[] {
  if (!path.length) return [next];
  if (next === path.at(-2)) return path.slice(0, -1);
  if (path.includes(next) || board[next] !== board[path[0]] || !nearby(path.at(-1)!, next)) return path;
  return [...path, next];
}

export function refillBoard(board: Treat[], path: number[], draw: () => Treat): Treat[] {
  const next = [...board];

  for (let col = 0; col < SIDE; col++) {
    let destination = (SIDE - 1) * SIDE + col;
    for (let source = destination; source >= 0; source -= SIDE) {
      if (path.includes(source)) continue;
      next[destination] = board[source];
      destination -= SIDE;
    }
    for (; destination >= 0; destination -= SIDE) {
      next[destination] = draw();
    }
  }

  return next;
}

export function hasServing(board: Treat[], order: readonly number[]): boolean {
  return board.some((treat, center) => order[treat] > 0 && board.filter(
    (other, index) => other === treat && nearby(index, center),
  ).length >= 2);
}
