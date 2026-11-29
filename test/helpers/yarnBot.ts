import {
  colorsLeft, isEmpty, LEVELS, makeGrid, neighbors, pickColor, reachedCat, seededRandom, shoot,
} from '../../src/games/yarnPop/YarnRules';

export const deg = (d: number) => (d * Math.PI) / 180;

/** A patient player: the toss that clears the most yarn, else one that lands beside its own colour. */
export function bestAngle(grid: number[][], drop: number, color: number): number {
  let best = { angle: deg(90), score: -Infinity };
  for (let d = 12; d <= 168; d += 1) {
    const shot = shoot(grid, drop, deg(d), color);
    if (!shot) continue;
    const [r, c] = shot.cell;
    const friends = neighbors(r, c).filter(([nr, nc]) => grid[nr][nc] === color).length;
    const score = (shot.popped.length + shot.dropped.length) * 10 + friends - r * 0.3;
    if (score > best.score) best = { angle: deg(d), score };
  }
  return best.angle;
}

export function playLevel(index: number): { won: boolean; shots: number } {
  const level = LEVELS[index];
  const random = seededRandom(level.seed);
  let grid = makeGrid(level, random);
  let drop = 0;
  let misses = 0;
  let current = pickColor(grid, random);
  let next = pickColor(grid, random);
  for (let shots = 1; shots <= 200; shots++) {
    const shot = shoot(grid, drop, bestAngle(grid, drop, current), current)!;
    grid = shot.grid;
    if (!shot.popped.length && ++misses >= level.lowerEvery) {
      drop++;
      misses = 0;
    }
    if (isEmpty(grid)) return { won: true, shots };
    if (reachedCat(grid, drop)) return { won: false, shots };
    current = colorsLeft(grid).includes(next) ? next : pickColor(grid, random);
    next = pickColor(grid, random);
  }
  return { won: false, shots: 200 };
}

