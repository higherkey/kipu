import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { WhiskerWindowGame } from '../src/games/whiskerWindow/WhiskerWindowGame';
import { extendChain, nearby, openingBoard, refillBoard } from '../src/games/whiskerWindow/WhiskerRules';

describe('Whisker Window rules', () => {
  it('allows diagonals and backtracking but rejects reused, distant and mismatched treats', () => {
    const board = openingBoard(0);
    expect(extendChain(board, [0], 6)).toEqual([0, 6]);
    expect(extendChain(board, [0, 6], 1)).toEqual([0, 6, 1]);
    expect(extendChain(board, [0, 6, 1], 6)).toEqual([0, 6]);
    expect(extendChain(board, [0, 6, 1], 0)).toEqual([0, 6, 1]);
    expect(extendChain(board, [0], 2)).toEqual([0]);
    expect(extendChain(board, [1], 2)).toEqual([1]);
    expect(extendChain(board, [1], 22)).toEqual([1]);
    expect(nearby(4, 5)).toBe(false);
  });

  it('drops existing treats in column order and draws one new tile per removal', () => {
    const board = openingBoard(0);
    const draw = vi.fn(() => 3 as const);
    const next = refillBoard(board, [0, 1, 6], draw);
    expect(draw).toHaveBeenCalledTimes(3);
    expect(next.slice(0, 10)).toEqual([3, 3, 1, 2, 2, 3, 3, 1, 1, 2]);
    expect(next.slice(10)).toEqual(board.slice(10));
    expect(refillBoard(board, [10], () => 1).filter((_, i) => i % 5 === 0)).toEqual([1, 0, 3, 2, 1]);
  });
});

describe('Whisker Window playthrough', () => {
  let game: WhiskerWindowGame;
  const get = <T extends HTMLElement>(selector: string) => document.querySelector<T>(selector)!;
  const button = (selector: string) => get<HTMLButtonElement>(selector);
  const tiles = () => Array.from(document.querySelectorAll<HTMLButtonElement>('.whisker-tile'));
  const tally = () => get('.whisker-tally').textContent;

  function playableChain(accept: (tile: HTMLButtonElement) => boolean): HTMLButtonElement[] {
    const board = tiles();
    for (const [middle, tile] of board.entries()) {
      if (!accept(tile)) continue;
      const ends = board.filter((other, index) => nearby(middle, index) && other.dataset.treat === tile.dataset.treat);
      if (ends.length >= 2) return [ends[0], tile, ends[1]];
    }
    throw new Error('Expected a playable chain');
  }

  beforeEach(() => {
    document.body.innerHTML = '<main id="app"><canvas></canvas></main>';
    game = new WhiskerWindowGame();
    game.init(get<HTMLCanvasElement>('canvas'));
  });

  afterEach(() => {
    game.destroy();
    vi.restoreAllMocks();
    document.body.innerHTML = '';
  });

  it('plays all three orders, advancing only after each ticket is filled', () => {
    const random = vi.spyOn(Math, 'random');
    for (const [stage, cat] of ['Miso', 'Clover', 'Pepper'].entries()) {
      expect(get('#whisker-ticket').textContent).toContain(cat);
      const next = button('.whisker-next');
      expect(next.hidden).toBe(true);
      for (let turn = 0; turn < 12 && next.hidden; turn++) {
        const pending = [...document.querySelectorAll<HTMLElement>('.whisker-goals li')]
          .filter(goal => Number(goal.querySelector('strong')?.textContent) > 0)
          .map(goal => goal.dataset.treat);

        const chain = playableChain(tile => pending.includes(tile.dataset.treat));
        random.mockReturnValue(Number(chain[0].dataset.treat) / 4);
        chain.forEach(tile => tile.click());
        button('.whisker-serve').click();
      }
      expect(next.textContent).toBe(stage < 2 ? 'Next cat' : 'Play again');
      expect(next.hidden).toBe(false);
      expect(document.activeElement).toBe(next);
      next.click();
    }

    expect(tally()).toContain('Order 1 of 3');
  });

  it('uses no turns on an incomplete chain and can retry after running out', () => {
    vi.spyOn(Math, 'random').mockReturnValue(0.25);
    tiles()[0].click();
    expect(button('.whisker-serve').disabled).toBe(true);
    button('.whisker-clear').click();
    expect(tally()).toContain('8 turns left');

    for (let turn = 0; turn < 8; turn++) {
      playableChain(tile => tile.dataset.treat !== '0').forEach(tile => tile.click());
      button('.whisker-serve').click();
    }

    expect(get('[role="status"]').textContent).toContain('Out of turns');
    expect(document.activeElement).toBe(button('.whisker-next'));
    button('.whisker-next').click();
    expect(tally()).toContain('8 turns left');
  });

  it('supports arrow navigation and suppresses input while paused', () => {
    tiles()[0].focus();
    tiles()[0].dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
    expect(document.activeElement).toBe(tiles()[1]);
    expect(tiles()[1].tabIndex).toBe(0);
    game.pause();
    tiles()[1].click();
    expect(tiles()[1].getAttribute('aria-pressed')).toBe('false');
    game.resume();
    tiles()[1].click();
    expect(tiles()[1].getAttribute('aria-pressed')).toBe('true');
    game.destroy();
    expect(document.querySelector('.whisker-window')).toBeNull();
    expect(get('canvas').classList.contains('hidden')).toBe(false);
  });
});
