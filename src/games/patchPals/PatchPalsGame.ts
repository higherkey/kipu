import type { Game } from '../../core/Game';
import { AudioController } from '../../core/AudioController';
import { HapticController } from '../../core/HapticController';
import { StateManager } from '../../core/StateManager';
import { MOTIFS } from './PatchArt';
import { addToBasket, BASKET_SIZE, deal, isFree, KINDS, LEVELS, type Patch } from './PatchRules';
import './PatchPalsGame.css';

const PROGRESS_KEY = 'patchPalsCompleted';
const UNDOS = 3;
const NOTES = ['C5', 'D5', 'E5', 'F5', 'G5', 'A5', 'B5', 'C6'];

type Snapshot = { left: Patch[]; basket: Patch[] };

export class PatchPalsGame implements Game {
  private root: HTMLElement | null = null;
  private canvas: HTMLCanvasElement | null = null;
  private canvasWasHidden = false;
  private listeners: AbortController | null = null;
  private cushion!: HTMLElement;
  private basketList!: HTMLElement;
  private picker!: HTMLSelectElement;
  private status!: HTMLElement;
  private leftLabel!: HTMLElement;
  private undoButton!: HTMLButtonElement;
  private next!: HTMLButtonElement;
  private level = 0;
  private completed = 0;
  private left: Patch[] = [];
  private basket: Patch[] = [];
  private history: Snapshot[] = [];
  private undos = UNDOS;
  private outcome: 'playing' | 'won' | 'lost' = 'playing';
  private paused = false;
  private buttons = new Map<number, HTMLButtonElement>();

  init(canvas: HTMLCanvasElement): void {
    this.destroy();
    this.canvas = canvas;
    this.canvasWasHidden = canvas.classList.contains('hidden');
    canvas.classList.add('hidden');
    this.paused = false;
    this.listeners = new AbortController();
    const options = { signal: this.listeners.signal };

    const root = document.createElement('section');
    root.className = 'patch-pals';
    root.setAttribute('aria-labelledby', 'patch-title');
    root.innerHTML = `
      <div class="patch-layout">
        <header class="patch-intro">
          <h1 id="patch-title">Patch Pals</h1>
          <p id="patch-rules">Tap a patch with nothing on top of it to drop it in the basket. Three alike get stitched away. Don't let the basket's ${BASKET_SIZE} spots fill up.</p>
          <label for="patch-level">Level</label>
          <select id="patch-level">${LEVELS.map(({ name }, i) => `<option>${i + 1}. ${name}</option>`).join('')}</select>
        </header>
        <div class="patch-play">
          <div class="patch-hud">
            <div><span>Patches left</span><strong class="patch-left"></strong></div>
          </div>
          <div class="patch-cushion" role="group" aria-label="Cushion of patches" aria-describedby="patch-rules"></div>
          <div class="patch-basket-wrap">
            <span id="patch-basket-label">Basket</span>
            <ol class="patch-basket" aria-labelledby="patch-basket-label"></ol>
          </div>
          <p class="patch-status" role="status"></p>
          <div class="patch-actions">
            <button type="button" class="patch-undo"></button>
            <button type="button" class="patch-reset">Restart</button>
            <button type="button" class="patch-next" hidden>Next level</button>
          </div>
        </div>
      </div>`;
    this.root = root;
    this.cushion = root.querySelector('.patch-cushion')!;
    this.basketList = root.querySelector('.patch-basket')!;
    this.picker = root.querySelector('#patch-level')!;
    this.status = root.querySelector('.patch-status')!;
    this.leftLabel = root.querySelector('.patch-left')!;
    this.undoButton = root.querySelector('.patch-undo')!;
    this.next = root.querySelector('.patch-next')!;

    this.cushion.addEventListener('click', this.pick, options);
    this.picker.addEventListener('change', () => {
      if (this.available() && this.picker.selectedIndex <= this.completed) this.load(this.picker.selectedIndex);
      else this.picker.selectedIndex = this.level;
    }, options);
    this.undoButton.addEventListener('click', () => this.undo(), options);
    root.querySelector('.patch-reset')!.addEventListener('click', () => {
      if (this.available()) this.load(this.level);
    }, options);
    this.next.addEventListener('click', () => {
      if (this.available() && this.outcome === 'won' && this.level < LEVELS.length - 1) this.load(this.level + 1);
    }, options);

    this.completed = 0;
    try {
      const saved = StateManager.getInstance().get(PROGRESS_KEY, 0);
      if (Number.isInteger(saved)) this.completed = Math.max(0, Math.min(saved, LEVELS.length));
    } catch {
      // Play remains available when browser storage is blocked.
    }
    canvas.insertAdjacentElement('afterend', root);
    this.load(Math.min(this.completed, LEVELS.length - 1));
  }

  private available(): boolean {
    return this.root !== null && !this.paused &&
      !document.body.matches('.menu-open, .parental-gate-open');
  }

  private load(index: number): void {
    this.level = index;
    this.left = deal(LEVELS[index]);
    this.basket = [];
    this.history = [];
    this.undos = UNDOS;
    this.outcome = 'playing';
    this.status.textContent = '';
    this.picker.selectedIndex = index;
    this.buttons.clear();
    this.cushion.replaceChildren(...this.left.map(patch => {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'patch-tile';
      button.dataset.id = String(patch.id);
      button.dataset.kind = String(patch.kind);
      button.dataset.layer = String(patch.layer);
      button.style.setProperty('--x', String(patch.x));
      button.style.setProperty('--y', String(patch.y));
      button.innerHTML = MOTIFS[patch.kind];
      this.buttons.set(patch.id, button);
      return button;
    }));
    this.render();
  }

  private pick = (event: MouseEvent): void => {
    const button = (event.target as Element).closest<HTMLButtonElement>('.patch-tile');
    if (!button || !this.available() || this.outcome !== 'playing') return;
    const patch = this.left.find(item => item.id === Number(button.dataset.id));
    if (!patch) return;
    if (!isFree(patch, this.left)) {
      this.status.textContent = 'That patch is under another one. Pick one on top.';
      return;
    }
    this.history.push({ left: this.left, basket: this.basket });
    this.left = this.left.filter(item => item.id !== patch.id);
    const { basket, stitched } = addToBasket(this.basket, patch);
    this.basket = basket;
    HapticController.getInstance().lightTap();
    if (stitched !== undefined) {
      AudioController.getInstance().play('synth:chime', NOTES[stitched % NOTES.length]);
      this.status.textContent = `Three ${KINDS[stitched]} patches stitched away.`;
    } else {
      AudioController.getInstance().play('synth:pluck', NOTES[patch.kind % NOTES.length]);
      this.status.textContent = '';
    }
    if (!this.left.length && !this.basket.length) {
      this.outcome = 'won';
      if (this.completed <= this.level) {
        this.completed = this.level + 1;
        try {
          StateManager.getInstance().set(PROGRESS_KEY, this.completed);
        } catch {
          // The current session still keeps its unlocked levels when storage is full.
        }
      }
      this.status.textContent = this.level === LEVELS.length - 1
        ? 'Every cushion is stitched!'
        : 'Cushion stitched! Next level unlocked.';
      HapticController.getInstance().success();
      AudioController.getInstance().play('synth:bell', 'C6');
    } else if (this.basket.length >= BASKET_SIZE) {
      this.outcome = 'lost';
      this.status.textContent = this.undos
        ? 'The basket is full. Undo a pick, or restart.'
        : 'The basket is full. Restart for another try.';
    }
    this.render();
    this.focusAfterPick();
  };

  private focusAfterPick(): void {
    const focused = document.activeElement as HTMLElement | null;
    if (focused && this.root?.contains(focused) && !focused.hidden && focused.isConnected) return;
    const free = this.left.find(patch => isFree(patch, this.left));
    if (free) this.buttons.get(free.id)?.focus();
  }

  private undo(): void {
    if (!this.available() || !this.undos || this.outcome === 'won') return;
    const last = this.history.pop();
    if (!last) return;
    this.left = last.left;
    this.basket = last.basket;
    this.undos--;
    this.outcome = 'playing';
    this.status.textContent = 'Took the last patch back.';
    this.render();
  }

  update(): void {
    // Patch Pals only changes when a patch is picked.
  }

  private render(): void {
    const left = new Set(this.left.map(patch => patch.id));
    this.buttons.forEach((button, id) => {
      const patch = this.left.find(item => item.id === id);
      button.hidden = !left.has(id);
      if (!patch) return;
      const free = isFree(patch, this.left);
      button.classList.toggle('patch-covered', !free);
      button.setAttribute('aria-disabled', String(!free || this.outcome !== 'playing'));
      button.tabIndex = free ? 0 : -1;
      button.setAttribute('aria-label', free ? `${KINDS[patch.kind]} patch` : `${KINDS[patch.kind]} patch, covered`);
    });
    this.leftLabel.textContent = String(this.left.length);
    this.basketList.innerHTML = Array.from({ length: BASKET_SIZE }, (_, i) => {
      const patch = this.basket[i];
      return patch
        ? `<li class="patch-slot" data-kind="${patch.kind}" aria-label="${KINDS[patch.kind]}">${MOTIFS[patch.kind]}</li>`
        : '<li class="patch-slot patch-slot-empty" aria-label="empty"></li>';
    }).join('');
    Array.from(this.picker.options).forEach((option, index) => { option.disabled = index > this.completed; });
    this.undoButton.textContent = `Undo (${this.undos})`;
    this.undoButton.disabled = !this.undos || !this.history.length || this.outcome === 'won';
    this.next.hidden = this.outcome !== 'won' || this.level === LEVELS.length - 1;
  }

  pause(): void {
    this.paused = true;
  }

  resume(): void {
    this.paused = false;
  }

  destroy(): void {
    this.listeners?.abort();
    this.listeners = null;
    this.root?.remove();
    this.root = null;
    if (!this.canvasWasHidden) this.canvas?.classList.remove('hidden');
    this.canvas = null;
    this.buttons.clear();
  }
}
