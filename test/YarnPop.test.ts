import { afterEach, describe, expect, it, vi } from 'vitest';
import { StateManager } from '../src/core/StateManager';
import { YarnPopGame } from '../src/games/yarnPop/YarnPopGame';
import { LEVELS } from '../src/games/yarnPop/YarnRules';
import { bestAngle } from './helpers/yarnBot';

const play = vi.fn();
vi.mock('../src/core/AudioController', () => ({
  AudioController: { getInstance: () => ({ play }) },
}));
vi.mock('../src/core/HapticController', () => ({
  HapticController: { getInstance: () => ({ lightTap: vi.fn(), heavyImpact: vi.fn(), success: vi.fn() }) },
}));

type Peek = { grid: number[][]; drop: number; current: number; angle: number; outcome: string };

const key = (target: Element, name: string, shiftKey = false) =>
  target.dispatchEvent(new KeyboardEvent('keydown', { key: name, shiftKey, bubbles: true }));

describe('Yarn Pop in the Lab', () => {
  const game = new YarnPopGame();
  const peek = () => game as unknown as Peek;

  afterEach(() => {
    game.destroy();
    StateManager.getInstance().set('yarnPopCompleted', 0);
    document.body.replaceChildren();
    play.mockClear();
  });

  it('builds the board, tosses with the keyboard, and restores the game canvas', () => {
    const canvas = document.createElement('canvas');
    document.body.append(canvas);
    game.init(canvas);
    expect(canvas.classList.contains('hidden')).toBe(true);
    const board = document.querySelector<HTMLCanvasElement>('.yarn-board')!;
    expect(board.getAttribute('aria-label')).toMatch(/Aiming 90 degrees/);
    key(board, 'ArrowLeft');
    expect(board.getAttribute('aria-label')).toMatch(/Aiming 94 degrees/);
    const before = peek().grid.flat().filter(color => color >= 0).length;
    key(board, ' ');
    for (let i = 0; i < 20; i++) game.update(100);
    const after = peek().grid.flat().filter(color => color >= 0).length;
    expect(after).not.toBe(before);
    expect(play).toHaveBeenCalled();
    game.destroy();
    expect(canvas.classList.contains('hidden')).toBe(false);
    expect(document.querySelector('.yarn-pop')).toBeNull();
  });

  it('swaps the held ball for the next one', () => {
    const canvas = document.createElement('canvas');
    document.body.append(canvas);
    game.init(canvas);
    const first = peek().current;
    const upcoming = (game as unknown as { upcoming: number }).upcoming;
    document.querySelector<HTMLButtonElement>('.yarn-swap')!.click();
    expect(peek().current).toBe(upcoming);
    expect((game as unknown as { upcoming: number }).upcoming).toBe(first);
  });

  it('plays all four levels, saves progress, and reopens on the last level reached', () => {
    const canvas = document.createElement('canvas');
    document.body.append(canvas);
    game.init(canvas);
    const board = document.querySelector<HTMLCanvasElement>('.yarn-board')!;
    const next = document.querySelector<HTMLButtonElement>('.yarn-next')!;
    const picker = document.querySelector<HTMLSelectElement>('#yarn-level')!;
    expect(picker.options[1].disabled).toBe(true);
    for (const [index] of LEVELS.entries()) {
      expect(picker.selectedIndex).toBe(index);
      for (let shot = 0; shot < 200 && peek().outcome === 'playing'; shot++) {
        const target = Math.round(bestAngle(peek().grid, peek().drop, peek().current) * 180 / Math.PI);
        let current = Math.round(peek().angle * 180 / Math.PI);
        while (current !== target) {
          key(board, current < target ? 'ArrowLeft' : 'ArrowRight', true);
          current += current < target ? 1 : -1;
        }
        key(board, 'Enter');
        for (let tick = 0; tick < 40 && (game as unknown as { flight?: unknown }).flight; tick++) game.update(100);
      }
      expect(peek().outcome).toBe('won');
      expect(StateManager.getInstance().get('yarnPopCompleted')).toBe(index + 1);
      if (index < LEVELS.length - 1) next.click();
    }
    expect(next.hidden).toBe(true);
    expect(document.querySelector('.yarn-status')!.textContent).toMatch(/Every ball/);
    game.destroy();
    game.init(canvas);
    expect(document.querySelector<HTMLSelectElement>('#yarn-level')!.selectedIndex).toBe(LEVELS.length - 1);
  });
});
