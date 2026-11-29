/**
 * Patch Pals rules. Cloth patches are stacked in layers on a cushion. Only a
 * patch with nothing on top of it can be picked. Picked patches go into a
 * sewing basket with seven spots; three alike are stitched away. Fill the
 * basket with no three alike and the level is lost.
 *
 * Positions are in half-patch units, so a patch covers a 2 × 2 square and
 * the layer above sits half a patch over.
 */
export const KINDS = ['cat face', 'paw print', 'fish', 'yarn ball', 'bell', 'mouse toy', 'feather', 'milk bowl'] as const;
export const BASKET_SIZE = 7;
export const BOARD_W = 12;
export const BOARD_H = 8;

export const LEVELS = [
  { name: 'Cozy Cushion', seed: 5, kinds: 4, layers: [[4, 3], [3, 2]] },
  { name: 'Window Seat', seed: 21, kinds: 5, layers: [[5, 3], [4, 2], [1, 1]] },
  { name: 'Quilt Corner', seed: 48, kinds: 6, layers: [[6, 4], [5, 3]] },
  { name: 'Grand Patchwork', seed: 90, kinds: 8, layers: [[6, 4], [5, 3], [4, 2], [1, 1]] },
] as const;

export type Patch = { id: number; kind: number; layer: number; x: number; y: number };
export type Level = (typeof LEVELS)[number];

export function seededRandom(seed: number): () => number {
  return () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
}

export function positions(level: Level): Omit<Patch, 'kind'>[] {
  const spots: Omit<Patch, 'kind'>[] = [];
  level.layers.forEach(([columns, rows], layer) => {
    const x0 = (BOARD_W - columns * 2) / 2;
    const y0 = (BOARD_H - rows * 2) / 2;
    for (let row = 0; row < rows; row++) {
      for (let column = 0; column < columns; column++) {
        spots.push({ id: spots.length, layer, x: x0 + column * 2, y: y0 + row * 2 });
      }
    }
  });
  return spots;
}

/** True when patch `top` lies over patch `under`. */
export function covers(top: Patch, under: Patch): boolean {
  return top.layer > under.layer && Math.abs(top.x - under.x) < 2 && Math.abs(top.y - under.y) < 2;
}

export function isFree(patch: Patch, left: Patch[]): boolean {
  return !left.some(other => covers(other, patch));
}

/** Adds a patch to the basket beside others of its kind, then stitches away any three alike. */
export function addToBasket(basket: Patch[], patch: Patch): { basket: Patch[]; stitched?: number } {
  const next = [...basket];
  let at = next.length;
  for (let i = next.length - 1; i >= 0; i--) {
    if (next[i].kind === patch.kind) { at = i + 1; break; }
  }
  next.splice(at, 0, patch);
  if (next.filter(item => item.kind === patch.kind).length >= 3) {
    return { basket: next.filter(item => item.kind !== patch.kind), stitched: patch.kind };
  }
  return { basket: next };
}

/**
 * A careful player: finish a three if it can, else add to a kind already in the
 * basket, else take the free patch whose kind has the most free copies.
 * Returns the order of picks if it clears the cushion.
 */
export function solve(patches: Patch[]): number[] | undefined {
  let left = [...patches];
  let basket: Patch[] = [];
  const order: number[] = [];
  while (left.length) {
    const free = left.filter(patch => isFree(patch, left));
    const freeOf = (kind: number) => free.filter(patch => patch.kind === kind).length;
    const inBasket = (kind: number) => basket.filter(patch => patch.kind === kind).length;
    const unlocks = (patch: Patch) => left.filter(other => covers(patch, other)).length;
    const pick = free.reduce((best, patch) => {
      const score = (patch: Patch) => inBasket(patch.kind) * 100 + freeOf(patch.kind) * 10 + unlocks(patch);
      return score(patch) > score(best) ? patch : best;
    });
    left = left.filter(patch => patch.id !== pick.id);
    basket = addToBasket(basket, pick).basket;
    order.push(pick.id);
    if (basket.length >= BASKET_SIZE) return;
  }
  return basket.length ? undefined : order;
}

/** Deals a level's patches: a whole number of threes, shuffled until a careful player can clear it. */
export function deal(level: Level): Patch[] {
  const spots = positions(level);
  const random = seededRandom(level.seed);
  const kinds = Array.from({ length: spots.length }, (_, i) => Math.floor(i / 3) % level.kinds);
  for (let attempt = 0; attempt < 500; attempt++) {
    for (let i = kinds.length - 1; i > 0; i--) {
      const j = Math.floor(random() * (i + 1));
      [kinds[i], kinds[j]] = [kinds[j], kinds[i]];
    }
    const patches = spots.map((spot, i) => ({ ...spot, kind: kinds[i] }));
    if (solve(patches)) return patches;
  }
  throw new Error(`No clearable deal for ${level.name}`);
}
