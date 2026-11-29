import { afterEach, describe, expect, it, vi } from 'vitest';
import { StateManager } from '../src/core/StateManager';
import { PatchPalsGame } from '../src/games/patchPals/PatchPalsGame';
import {
  addToBasket, BASKET_SIZE, covers, deal, isFree, LEVELS, type Patch, positions, solve,
} from '../src/games/patchPals/PatchRules';

vi.mock('../src/core/AudioController', () => ({
  AudioController: { getInstance: () => ({ play: vi.fn() }) },
}));
vi.mock('../src/core/HapticController', () => ({
  HapticController: { getInstance: () => ({ lightTap: vi.fn(), success: vi.fn() }) },
}));

describe('Patch Pals rules', () => {
  it('deals a whole number of threes that a careful player can clear', () => {
    for (const level of LEVELS) {
      const patches = deal(level);
      expect(patches.length % 3).toBe(0);
      expect(new Set(patches.map(patch => patch.kind)).size).toBe(level.kinds);
      expect(solve(patches)).toHaveLength(patches.length);
      expect(deal(level)).toEqual(patches);
    }
  });

  it('only lets top patches be picked, and every upper patch covers some below', () => {
    const level = LEVELS[3];
    const spots = positions(level).map(spot => ({ ...spot, kind: 0 }));
    for (const patch of spots.filter(spot => spot.layer > 0)) {
      expect(spots.filter(under => covers(patch, under)).length).toBeGreaterThan(0);
    }
    expect(spots.filter(patch => isFree(patch, spots)).every(patch =>
      patch.layer === level.layers.length - 1 || !spots.some(other => covers(other, patch)))).toBe(true);
  });

  it('groups a kind in the basket and stitches away three alike', () => {
    const patch = (id: number, kind: number): Patch => ({ id, kind, layer: 0, x: 0, y: 0 });
    let basket = addToBasket([], patch(1, 2)).basket;
    basket = addToBasket(basket, patch(2, 5)).basket;
    basket = addToBasket(basket, patch(3, 2)).basket;
    expect(basket.map(item => item.kind)).toEqual([2, 2, 5]);
    const third = addToBasket(basket, patch(4, 2));
    expect(third.stitched).toBe(2);
    expect(third.basket.map(item => item.kind)).toEqual([5]);
  });
});

describe('Patch Pals in the Lab', () => {
  const game = new PatchPalsGame();

  afterEach(() => {
    game.destroy();
    StateManager.getInstance().set('patchPalsCompleted', 0);
    document.body.replaceChildren();
  });

  const start = () => {
    const canvas = document.createElement('canvas');
    document.body.append(canvas);
    game.init(canvas);
    return canvas;
  };

  it('ignores a covered patch and moves a free one into the basket', () => {
    start();
    const tiles = Array.from(document.querySelectorAll<HTMLButtonElement>('.patch-tile'));
    const covered = tiles.find(tile => tile.classList.contains('patch-covered'))!;
    covered.click();
    expect(document.querySelector('.patch-status')!.textContent).toMatch(/under another/);
    expect(document.querySelectorAll('.patch-slot:not(.patch-slot-empty)')).toHaveLength(0);
    const free = tiles.find(tile => !tile.classList.contains('patch-covered'))!;
    free.click();
    expect(free.hidden).toBe(true);
    expect(document.querySelectorAll('.patch-slot:not(.patch-slot-empty)')).toHaveLength(1);
    expect(document.querySelectorAll('.patch-slot')).toHaveLength(BASKET_SIZE);
    document.querySelector<HTMLButtonElement>('.patch-undo')!.click();
    expect(free.hidden).toBe(false);
    expect(document.querySelector('.patch-undo')!.textContent).toBe('Undo (2)');
  });

  it('plays all four levels, saves progress, and restores the game canvas', () => {
    const canvas = start();
    const next = document.querySelector<HTMLButtonElement>('.patch-next')!;
    const picker = document.querySelector<HTMLSelectElement>('#patch-level')!;
    expect(picker.options[1].disabled).toBe(true);
    for (const [index, level] of LEVELS.entries()) {
      expect(picker.selectedIndex).toBe(index);
      for (const id of solve(deal(level))!) {
        document.querySelector<HTMLButtonElement>(`.patch-tile[data-id="${id}"]`)!.click();
      }
      expect(document.querySelector('.patch-status')!.textContent).toMatch(/stitched!/);
      expect(StateManager.getInstance().get('patchPalsCompleted')).toBe(index + 1);
      if (index < LEVELS.length - 1) next.click();
    }
    expect(next.hidden).toBe(true);
    game.destroy();
    expect(canvas.classList.contains('hidden')).toBe(false);
    expect(document.querySelector('.patch-pals')).toBeNull();
    game.init(canvas);
    expect(document.querySelector<HTMLSelectElement>('#patch-level')!.selectedIndex).toBe(LEVELS.length - 1);
  });
});
