import type { Game } from '../../core/Game';
import { SIDE, SHIFTS, TREATS, extendChain, hasServing, openingBoard, refillBoard } from './WhiskerRules';
import type { Treat } from './WhiskerRules';
import './WhiskerWindowGame.css';

const MIN_CHAIN = 3;

export class WhiskerWindowGame implements Game {
  private root: HTMLElement | null = null;
  private canvas: HTMLCanvasElement | null = null;
  private canvasWasHidden = false;
  private boardElement!: HTMLElement;
  private board: Treat[] = [];
  private tiles: HTMLButtonElement[] = [];
  private path: number[] = [];
  private pointer: { id: number; start: number; dragging: boolean } | null = null;
  private focusIndex = 0;
  private shift = 0;
  private remaining: number[] = [];
  private moves = 0;
  private paused = false;
  private tally!: HTMLElement;
  private portrait!: HTMLElement;
  private ticket!: HTMLElement;
  private status!: HTMLElement;
  private serve!: HTMLButtonElement;
  private clear!: HTMLButtonElement;
  private next!: HTMLButtonElement;

  public init(canvas: HTMLCanvasElement): void {
    this.destroy();
    this.shift = 0;
    this.paused = false;
    this.canvas = canvas;
    this.canvasWasHidden = canvas.classList.contains('hidden');
    canvas.classList.add('hidden');

    const root = document.createElement('section');
    root.className = 'whisker-window';
    root.setAttribute('aria-label', 'Whisker Window puzzle');
    root.innerHTML = `
      <div class="whisker-counter">
        <section class="whisker-order" aria-labelledby="whisker-ticket">
          <div class="whisker-portrait" aria-hidden="true">
            <span class="whisker-cat"><i></i><b></b></span>
          </div>
          <div class="whisker-order-body">
            <p class="whisker-tally"></p>
            <h2 id="whisker-ticket"></h2>
            <ul class="whisker-goals" aria-label="Treats still needed"></ul>
          </div>
        </section>
        <div class="whisker-play">
          <div class="whisker-tray">
            <div class="whisker-board" role="group" aria-label="Treat tray" aria-describedby="whisker-help"></div>
          </div>
          <p id="whisker-help">Drag across 3 or more matching treats, or tap them and choose Serve chain. Diagonals count. On a keyboard, use arrows to move and Enter or Space to select.</p>
          <p class="whisker-status" role="status"></p>
          <div class="whisker-actions">
            <button type="button" class="whisker-clear">Clear</button>
            <button type="button" class="whisker-serve">Serve chain</button>
            <button type="button" class="whisker-next" hidden></button>
          </div>
        </div>
      </div>`;
    this.root = root;
    this.boardElement = root.querySelector('.whisker-board')!;
    this.tally = root.querySelector('.whisker-tally')!;
    this.portrait = root.querySelector('.whisker-portrait')!;
    this.ticket = root.querySelector('.whisker-goals')!;
    this.status = root.querySelector('.whisker-status')!;
    this.serve = root.querySelector('.whisker-serve')!;
    this.clear = root.querySelector('.whisker-clear')!;
    this.next = root.querySelector('.whisker-next')!;

    this.tiles = Array.from({ length: SIDE * SIDE }, (_, index) => {
      const tile = document.createElement('button');
      tile.type = 'button';
      tile.className = 'whisker-tile';
      tile.dataset.index = String(index);
      tile.innerHTML = '<span class="whisker-treat" aria-hidden="true"></span>';
      this.boardElement.append(tile);
      return tile;
    });

    this.boardElement.addEventListener('pointerdown', this.pointerDown);
    this.boardElement.addEventListener('pointermove', this.pointerMove);
    this.boardElement.addEventListener('pointerup', this.pointerUp);
    this.boardElement.addEventListener('pointercancel', this.cancelPointer);
    this.boardElement.addEventListener('lostpointercapture', this.cancelPointer);
    this.boardElement.addEventListener('click', event => {
      if (event.detail !== 0 || !this.canPlay) return;
      const index = this.tileIndex(event.target);
      if (index !== undefined) this.selectTile(index);
    });
    this.boardElement.addEventListener('keydown', this.keyDown);
    this.clear.addEventListener('click', () => this.clearChain(true));
    this.serve.addEventListener('click', () => this.serveChain(true));
    this.next.addEventListener('click', () => {
      if (this.paused) return;
      if (this.orderFilled) this.shift = (this.shift + 1) % SHIFTS.length;
      this.startShift();
      this.tiles[0].focus();
    });

    canvas.insertAdjacentElement('afterend', root);
    this.startShift();
  }

  private get orderFilled(): boolean {
    return this.remaining.every(count => count === 0);
  }

  private get canPlay(): boolean {
    return !this.paused && this.moves > 0 && !this.orderFilled;
  }

  private startShift(): void {
    const shift = SHIFTS[this.shift];
    this.board = openingBoard(shift.rotation);
    this.remaining = [...shift.order];
    this.moves = shift.moves;
    this.path = [];
    this.focusIndex = 0;
    this.portrait.dataset.cat = String(this.shift);
    this.root!.querySelector('#whisker-ticket')!.textContent = `${shift.cat}’s order`;
    this.status.textContent = 'Fill the order before your turns run out.';
    this.renderOrder();
    this.renderBoard();
  }

  private renderOrder(): void {
    const shift = SHIFTS[this.shift];
    this.tally.textContent = `Order ${this.shift + 1} of ${SHIFTS.length} · ${this.moves} ${this.moves === 1 ? 'turn' : 'turns'} left`;
    this.ticket.innerHTML = shift.order.map((count, treat) => count > 0 ? `
      <li data-treat="${treat}">
        <span class="whisker-treat" aria-hidden="true"></span>
        <span>${TREATS[treat]} <strong>${this.remaining[treat] || '✓'}</strong></span>
      </li>` : '').join('');
  }

  private renderBoard(): void {
    this.tiles.forEach((tile, index) => {
      const treat = this.board[index];
      const step = this.path.indexOf(index);
      const label = `${TREATS[treat]}, row ${Math.floor(index / SIDE) + 1}, column ${index % SIDE + 1}`;
      tile.dataset.treat = String(treat);
      tile.dataset.step = step < 0 ? '' : String(step + 1);
      tile.setAttribute('aria-label', label);
      tile.setAttribute('aria-pressed', String(step >= 0));
      tile.disabled = !this.canPlay;
      tile.tabIndex = index === this.focusIndex ? 0 : -1;
    });
    this.clear.hidden = this.moves === 0 || this.orderFilled;
    this.serve.hidden = this.clear.hidden;
    this.clear.disabled = !this.canPlay || !this.path.length;
    this.serve.disabled = !this.canPlay || this.path.length < MIN_CHAIN;
    this.next.hidden = this.moves > 0 && !this.orderFilled;
    this.next.textContent = this.orderFilled
      ? this.shift === SHIFTS.length - 1 ? 'Play again' : 'Next cat'
      : 'Retry order';
  }

  private tileIndex(target: EventTarget | null): number | undefined {
    const tile = target instanceof Element ? target.closest<HTMLButtonElement>('.whisker-tile') : null;
    return tile && this.boardElement.contains(tile) ? Number(tile.dataset.index) : undefined;
  }

  private pointIndex(event: PointerEvent): number | undefined {
    return this.tileIndex(document.elementFromPoint(event.clientX, event.clientY));
  }

  private pointerDown = (event: PointerEvent): void => {
    if (!this.canPlay || this.pointer || event.button !== 0) return;
    const index = this.tileIndex(event.target);
    if (index === undefined) return;
    this.pointer = { id: event.pointerId, start: index, dragging: false };
    this.boardElement.setPointerCapture(event.pointerId);
  };

  private pointerMove = (event: PointerEvent): void => {
    const pointer = this.pointer;
    if (pointer?.id !== event.pointerId) return;
    const index = this.pointIndex(event);
    if (index === undefined || (!pointer.dragging && index === pointer.start)) return;
    if (!pointer.dragging) {
      pointer.dragging = true;
      this.path = [pointer.start];
    }
    this.selectTile(index);
  };

  private pointerUp = (event: PointerEvent): void => {
    const pointer = this.pointer;
    if (pointer?.id !== event.pointerId) return;
    const index = this.pointIndex(event);
    this.pointer = null;

    if (pointer.dragging) {
      if (index === undefined) {
        this.clearChain();
        return;
      }
      if (index !== this.path.at(-1)) this.selectTile(index);
      this.serveChain();
    } else if (index === pointer.start) {
      this.selectTile(index);
    }
  };

  private cancelPointer = (event: PointerEvent): void => {
    if (this.pointer?.id !== event.pointerId) return;
    this.pointer = null;
    this.clearChain();
  };

  private keyDown = (event: KeyboardEvent): void => {
    if (!this.canPlay) return;
    const index = this.tileIndex(event.target);
    if (index === undefined) return;

    if (event.key === 'Escape' && this.path.length) {
      event.preventDefault();
      event.stopPropagation();
      this.clearChain();
      return;
    }

    const offsets: Record<string, number> = { ArrowUp: -SIDE, ArrowDown: SIDE, ArrowLeft: -1, ArrowRight: 1 };
    const offset = offsets[event.key];
    if (!offset) return;
    event.preventDefault();
    const next = index + offset;
    if (this.tiles[next] && nearbyOnAxis(index, next, offset)) {
      this.focusIndex = next;
      this.renderBoard();
      this.tiles[next].focus();
    }
  };

  private selectTile(index: number): void {
    const path = extendChain(this.board, this.path, index);
    if (path === this.path) {
      if (this.pointer?.dragging) return;
      this.status.textContent = 'Choose a neighboring match, or clear the chain.';
    } else {
      const name = TREATS[this.board[path[0]]];
      this.status.textContent = `${path.length} ${name.toLowerCase()} ${path.length === 1 ? 'treat' : 'treats'} in the chain.`;
    }
    this.path = path;
    this.focusIndex = index;
    this.renderBoard();
  }

  private clearChain(restoreFocus = false): void {
    this.path = [];
    this.status.textContent = 'Chain cleared.';
    if (restoreFocus) this.tiles[this.focusIndex].focus();
    this.renderBoard();
  }

  private serveChain(restoreFocus = false): void {
    if (!this.canPlay) return;
    if (this.path.length < MIN_CHAIN) {
      this.clearChain();
      this.status.textContent = 'Link at least 3 matching treats to serve.';
      return;
    }

    const count = this.path.length;
    const treat = this.board[this.path[0]];
    const filled = Math.min(count, this.remaining[treat]);
    this.remaining[treat] -= filled;
    this.moves -= 1;
    this.board = refillBoard(this.board, this.path, () => Math.floor(Math.random() * TREATS.length) as Treat);
    this.path = [];

    if (this.orderFilled) {
      this.status.textContent = this.shift === SHIFTS.length - 1
        ? 'All three cats served. The café is closed for the day!'
        : `${SHIFTS[this.shift].cat}’s order is ready!`;
    } else if (this.moves === 0) {
      this.status.textContent = 'Out of turns. Give this order another try!';
    } else if (!hasServing(this.board, this.remaining)) {
      const needed = this.remaining.findIndex(value => value > 0) as Treat;
      this.board.fill(needed, 0, MIN_CHAIN);
      this.status.textContent = 'The tray was restocked so you can keep serving.';
    } else {
      this.status.textContent = filled
        ? `Served ${filled} ${TREATS[treat].toLowerCase()} ${filled === 1 ? 'treat' : 'treats'}.`
        : 'Tray cleared. Check the ticket for treats still needed.';
    }

    this.renderOrder();
    if (restoreFocus && this.canPlay) this.tiles[this.focusIndex].focus();
    this.renderBoard();
    if (!this.canPlay) this.next.focus();
  }

  public pause(): void {
    this.paused = true;
    if (this.root) this.root.inert = true;
    if (this.pointer) {
      this.pointer = null;
      this.clearChain();
    }
  }

  public resume(): void {
    this.paused = false;
    if (this.root) this.root.inert = false;
    this.renderBoard();
  }

  public update(): void {}

  public destroy(): void {
    this.root?.remove();
    if (this.canvas && !this.canvasWasHidden) this.canvas.classList.remove('hidden');
    this.root = null;
    this.canvas = null;
    this.pointer = null;
  }
}

function nearbyOnAxis(index: number, next: number, offset: number): boolean {
  return Math.abs(offset) === SIDE || Math.floor(index / SIDE) === Math.floor(next / SIDE);
}
