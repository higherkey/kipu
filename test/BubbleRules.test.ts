import { describe, expect, it } from 'vitest';
import { center, GARDENS, landShot, makeBoard, MAX_ANGLE, nextColor, traceShot, type Color } from '../src/games/bubbleBurrow/BubbleRules';

describe('Bubble Burrow', () => {
  it('matches three bubbles and frees a kitten below the match', () => {
    const board = new Map([
      [3, { color: 'b' as const, kitten: false }],
      [4, { color: 'b' as const, kitten: false }],
      [12, { color: 'g' as const, kitten: true }],
    ]);

    const detached = landShot(board, 2, 'b');

    expect(detached).toHaveLength(4);
    expect(detached.find(item => item.bubble.kitten)?.fell).toBe(true);
    expect(board.size).toBe(0);
  });

  it('reflects a steep shot off the wall and snaps beside the first bubble it reaches', () => {
    const { points, landing, hit } = traceShot(makeBoard(0), MAX_ANGLE);
    const wall = points.findIndex(point => point.x > 338);
    expect(wall).toBeGreaterThan(0);
    expect(points[wall + 4].x).toBeLessThan(points[wall].x);
    expect(landing).toBeDefined();
    expect(hit).toBeDefined();
    const a = center(landing!);
    const b = center(hit!);
    expect(Math.hypot(a.x - b.x, a.y - b.y)).toBeCloseTo(40);
  });

  it.each(GARDENS.map((garden, level) => [garden.name, level] as const))(
    'can rescue every kitten at %s within the shot limit',
    (_name, level) => {
      let board = makeBoard(level);
      let color: Color = GARDENS[level].first;
      let next: Color = nextColor(board, color);
      const remaining = () => Array.from(board.values()).filter(bubble => bubble.kitten).length;

      for (let shot = 0; shot < GARDENS[level].shots && remaining(); shot++) {
        let best: { board: typeof board; usedNext: boolean; score: number } | undefined;
        for (let step = -17; step <= 17; step++) {
          const { landing } = traceShot(board, step * Math.PI / 45);
          if (landing === undefined) continue;
          for (const usedNext of [false, true]) {
            const candidate = new Map(board);
            const removed = landShot(candidate, landing, usedNext ? next : color);
            const score = 100 * removed.filter(item => item.bubble.kitten).length + removed.length;
            if (!best || score > best.score) best = { board: candidate, usedNext, score };
          }
        }
        expect(best).toBeDefined();
        board = best!.board;
        const queued: Color = best!.usedNext ? color : next;
        color = Array.from(board.values()).some(bubble => bubble.color === queued)
          ? queued : nextColor(board, queued);
        next = nextColor(board, color);
      }

      expect(remaining()).toBe(0);
    }
  );
});
