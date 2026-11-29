import { describe, expect, it } from 'vitest';
import {
  center, cluster, COLS, colorsLeft, emptyGrid, floating, LEVELS, makeGrid, neighbors,
  reachedCat, ROW_H, rowWidth, seededRandom, shoot, trace,
} from '../src/games/yarnPop/YarnRules';
import { deg, playLevel } from './helpers/yarnBot';

describe('Yarn Pop rules', () => {
  it('lays out a honeycomb where neighbours touch', () => {
    for (const [r, c] of [[0, 0], [1, 3], [4, 8], [5, 7]] as const) {
      for (const [nr, nc] of neighbors(r, c)) {
        const a = center(r, c, 0);
        const b = center(nr, nc, 0);
        expect(Math.hypot(a.x - b.x, a.y - b.y)).toBeCloseTo(1, 5);
      }
    }
    expect(rowWidth(0)).toBe(COLS);
    expect(rowWidth(1)).toBe(COLS - 1);
  });

  it('builds the same opening grid from the same seed', () => {
    for (const level of LEVELS) {
      const grid = makeGrid(level, seededRandom(level.seed));
      expect(grid).toEqual(makeGrid(level, seededRandom(level.seed)));
      expect(colorsLeft(grid).length).toBeLessThanOrEqual(level.colors);
      expect(floating(grid)).toEqual([]);
    }
  });

  it('sends a straight toss to the cord and bounces an angled one off the wall', () => {
    const straight = trace(emptyGrid(), 0, deg(90));
    expect(straight.cell).toEqual([0, 4]);
    const angled = trace(emptyGrid(), 0, deg(25));
    expect(angled.path.length).toBeGreaterThan(2);
    expect(angled.path.some(point => point.x === COLS - 0.5)).toBe(true);
  });

  it('unravels three of a colour and drops what hung below them', () => {
    const grid = emptyGrid();
    grid[0][3] = 1;
    grid[0][4] = 1;
    grid[1][3] = 2;
    grid[2][3] = 0;
    // Row 1, column 3 hangs from row 0 columns 3 and 4; row 2 hangs from it.
    const shot = shoot(grid, 0, deg(90), 1)!;
    expect(shot.cell[0]).toBeLessThanOrEqual(3);
    const lone = emptyGrid();
    lone[0][4] = 2;
    lone[0][5] = 2;
    lone[1][4] = 0;
    const pop = shoot(lone, 0, deg(90), 2);
    expect(pop).toBeDefined();
    const placed = emptyGrid();
    placed[0][4] = 2;
    placed[0][5] = 2;
    placed[0][6] = 2;
    placed[1][5] = 3;
    expect(cluster(placed, 0, 4)).toHaveLength(3);
    placed[0][4] = placed[0][5] = placed[0][6] = -1;
    expect(floating(placed)).toEqual([[1, 5]]);
    expect(grid[0][3]).toBe(1);
  });

  it('calls the level lost once yarn reaches the cat', () => {
    const grid = emptyGrid();
    grid[0][0] = 1;
    expect(reachedCat(grid, 0)).toBe(false);
    expect(reachedCat(grid, 10)).toBe(true);
    expect((10 * ROW_H + 1)).toBeGreaterThan(11 * ROW_H);
  });

  it('can be won on every level by a careful player', () => {
    LEVELS.forEach((_, index) => {
      expect(playLevel(index).won, `level ${index + 1}`).toBe(true);
    });
  });
});
