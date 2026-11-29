import type { Game } from '../../core/Game';
import { AudioController } from '../../core/AudioController';
import { HapticController } from '../../core/HapticController';
import { StateManager } from '../../core/StateManager';
import {
  BOARD_H, center, clampAngle, COLS, colorsLeft, type Grid, isEmpty, LEVELS, LOSE_ROW, makeGrid,
  pickColor, type Point, reachedCat, ROW_H, seededRandom, shoot, SHOOTER_Y, type Shot, trace, YARNS,
} from './YarnRules';
import './YarnPopGame.css';

const PROGRESS_KEY = 'yarnPopCompleted';
const SPEED = 16; // board units per second
const FADE = 260;
const NOTES = ['C5', 'D5', 'E5', 'G5', 'A5', 'C6'];

/** Natural dyes, matching the khipu cords on the menu. */
const DYES = [
  { base: '#3d4f8f', light: '#7b8cc8', dark: '#26325e', label: 'indigo' },
  { base: '#b0413a', light: '#df7f6f', dark: '#77261f', label: 'red' },
  { base: '#d39a2f', light: '#f2cd7a', dark: '#946515', label: 'gold' },
  { base: '#5f8a4a', light: '#9cc283', dark: '#3c5c2d', label: 'moss' },
  { base: '#7c4a7e', light: '#b88bb8', dark: '#512d53', label: 'plum' },
];

type Flight = { shot: Shot; color: number; distance: number; length: number; fade: number };

export class YarnPopGame implements Game {
  private root: HTMLElement | null = null;
  private canvas: HTMLCanvasElement | null = null;
  private board: HTMLCanvasElement | null = null;
  private ctx: CanvasRenderingContext2D | null = null;
  private canvasWasHidden = false;
  private listeners: AbortController | null = null;
  private resizeObserver: ResizeObserver | null = null;
  private picker!: HTMLSelectElement;
  private status!: HTMLElement;
  private dropLabel!: HTMLElement;
  private leftLabel!: HTMLElement;
  private swapButton!: HTMLButtonElement;
  private next!: HTMLButtonElement;
  private grid: Grid = [];
  private drop = 0;
  private misses = 0;
  private level = 0;
  private completed = 0;
  private current = 0;
  private upcoming = 0;
  private angle = Math.PI / 2;
  private random = seededRandom(0);
  private outcome: 'playing' | 'won' | 'lost' = 'playing';
  private flight?: Flight;
  private aiming?: number;
  private paused = false;
  private dirty = true;
  private reducedMotion = false;
  private scale = 40;

  init(canvas: HTMLCanvasElement): void {
    this.destroy();
    this.canvas = canvas;
    this.canvasWasHidden = canvas.classList.contains('hidden');
    canvas.classList.add('hidden');
    this.paused = false;
    this.reducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
    this.listeners = new AbortController();
    const options = { signal: this.listeners.signal };

    const root = document.createElement('section');
    root.className = 'yarn-pop';
    root.setAttribute('aria-labelledby', 'yarn-title');
    root.innerHTML = `
      <div class="yarn-layout">
        <header class="yarn-intro">
          <h1 id="yarn-title">Yarn Pop</h1>
          <p id="yarn-rules">Aim, then let go to bat the yarn ball up. Make 3 of a colour touch and they unravel. Every few misses the cord drops lower.</p>
          <label for="yarn-level">Level</label>
          <select id="yarn-level">${LEVELS.map(({ name }, i) => `<option>${i + 1}. ${name}</option>`).join('')}</select>
        </header>
        <div class="yarn-play">
          <div class="yarn-hud">
            <div><span>Yarn left</span><strong class="yarn-left"></strong></div>
            <div><span>Cord drops in</span><strong class="yarn-drop"></strong></div>
          </div>
          <span id="yarn-keys" hidden>Use the left and right arrow keys to aim, and Space or Enter to toss. Press S to swap balls.</span>
          <canvas class="yarn-board" tabindex="0" role="img" aria-describedby="yarn-rules yarn-keys"></canvas>
          <p class="yarn-status" role="status"></p>
          <div class="yarn-actions">
            <button type="button" class="yarn-swap">Swap ball</button>
            <button type="button" class="yarn-reset">Restart</button>
            <button type="button" class="yarn-next" hidden>Next level</button>
          </div>
        </div>
      </div>`;
    this.root = root;
    this.board = root.querySelector('.yarn-board');
    this.ctx = this.board?.getContext?.('2d') ?? null;
    this.picker = root.querySelector('#yarn-level')!;
    this.status = root.querySelector('.yarn-status')!;
    this.dropLabel = root.querySelector('.yarn-drop')!;
    this.leftLabel = root.querySelector('.yarn-left')!;
    this.swapButton = root.querySelector('.yarn-swap')!;
    this.next = root.querySelector('.yarn-next')!;

    const board = this.board!;
    board.addEventListener('pointerdown', this.startAim, options);
    board.addEventListener('pointermove', this.moveAim, options);
    board.addEventListener('keydown', this.keyAim, options);
    window.addEventListener('pointerup', this.release, options);
    window.addEventListener('pointercancel', this.cancelAim, options);
    window.addEventListener('resize', () => this.resize(), options);
    this.picker.addEventListener('change', () => {
      if (this.available() && this.picker.selectedIndex <= this.completed) this.load(this.picker.selectedIndex);
      else this.picker.selectedIndex = this.level;
    }, options);
    this.swapButton.addEventListener('click', () => this.swap(), options);
    root.querySelector('.yarn-reset')!.addEventListener('click', () => {
      if (this.available()) {
        this.load(this.level);
        board.focus();
      }
    }, options);
    this.next.addEventListener('click', () => {
      if (this.available() && this.outcome === 'won' && this.level < LEVELS.length - 1) {
        this.load(this.level + 1);
        board.focus();
      }
    }, options);

    this.completed = 0;
    try {
      const saved = StateManager.getInstance().get(PROGRESS_KEY, 0);
      if (Number.isInteger(saved)) this.completed = Math.max(0, Math.min(saved, LEVELS.length));
    } catch {
      // Play remains available when browser storage is blocked.
    }
    canvas.insertAdjacentElement('afterend', root);
    if (typeof ResizeObserver !== 'undefined') {
      this.resizeObserver = new ResizeObserver(() => this.resize());
      this.resizeObserver.observe(board);
    }
    this.load(Math.min(this.completed, LEVELS.length - 1));
    this.resize();
  }

  private available(): boolean {
    return this.root !== null && !this.paused &&
      !document.body.matches('.menu-open, .parental-gate-open');
  }

  private canToss(): boolean {
    return this.available() && this.outcome === 'playing' && !this.flight;
  }

  private load(index: number): void {
    this.level = index;
    const level = LEVELS[index];
    this.random = seededRandom(level.seed);
    this.grid = makeGrid(level, this.random);
    this.drop = 0;
    this.misses = 0;
    this.current = pickColor(this.grid, this.random);
    this.upcoming = pickColor(this.grid, this.random);
    this.angle = Math.PI / 2;
    this.outcome = 'playing';
    this.flight = undefined;
    this.aiming = undefined;
    this.status.textContent = '';
    this.picker.selectedIndex = index;
    this.render();
  }

  /** Board units under a pointer, or undefined while the board has no size. */
  private boardPoint(event: PointerEvent): Point | undefined {
    const rect = this.board?.getBoundingClientRect();
    if (!rect || !rect.width || !rect.height) return;
    return {
      x: ((event.clientX - rect.left) / rect.width) * COLS,
      y: ((event.clientY - rect.top) / rect.height) * BOARD_H,
    };
  }

  private aimAt(point: Point): void {
    // Aim only upward; a point level with or below the cat aims to the side.
    const dy = Math.max(0.05, SHOOTER_Y - point.y);
    this.angle = clampAngle(Math.atan2(dy, point.x - COLS / 2));
    this.dirty = true;
  }

  private startAim = (event: PointerEvent): void => {
    if (!event.isPrimary || event.button !== 0 || !this.canToss()) return;
    const point = this.boardPoint(event);
    if (!point) return;
    event.preventDefault();
    this.aiming = event.pointerId;
    this.board?.setPointerCapture?.(event.pointerId);
    this.aimAt(point);
  };

  private moveAim = (event: PointerEvent): void => {
    if (!this.canToss()) return;
    // A mouse aims as it hovers; a finger or pen aims while pressed.
    if (this.aiming !== event.pointerId && event.pointerType !== 'mouse') return;
    const point = this.boardPoint(event);
    if (point) this.aimAt(point);
  };

  private release = (event: PointerEvent): void => {
    if (this.aiming === undefined || this.aiming !== event.pointerId) return;
    this.aiming = undefined;
    const point = this.boardPoint(event);
    if (point) this.aimAt(point);
    this.toss();
  };

  private cancelAim = (event: PointerEvent): void => {
    if (event.pointerId === this.aiming) this.aiming = undefined;
  };

  private keyAim = (event: KeyboardEvent): void => {
    if (!this.available()) return;
    const step = (event.shiftKey ? 1 : 4) * Math.PI / 180;
    if (event.key === 'ArrowLeft') this.angle = clampAngle(this.angle + step);
    else if (event.key === 'ArrowRight') this.angle = clampAngle(this.angle - step);
    else if (event.key === ' ' || event.key === 'Enter') this.toss();
    else if (event.key === 's' || event.key === 'S') this.swap();
    else return;
    event.preventDefault();
    this.render();
  };

  private swap(): void {
    if (!this.canToss()) return;
    [this.current, this.upcoming] = [this.upcoming, this.current];
    this.status.textContent = `Now tossing ${YARNS[this.current]} yarn.`;
    AudioController.getInstance().play('synth:click', 'G4');
    this.render();
  }

  private toss(): void {
    if (!this.canToss()) return;
    const shot = shoot(this.grid, this.drop, this.angle, this.current);
    if (!shot) {
      this.status.textContent = 'There is no room there. Aim somewhere else.';
      return;
    }
    let length = 0;
    for (let i = 1; i < shot.path.length; i++) {
      length += Math.hypot(shot.path[i].x - shot.path[i - 1].x, shot.path[i].y - shot.path[i - 1].y);
    }
    this.flight = { shot, color: this.current, distance: 0, length, fade: 0 };
    this.status.textContent = '';
    HapticController.getInstance().lightTap();
    AudioController.getInstance().play('synth:pluck', 'E4');
    if (this.reducedMotion) this.land();
    this.render();
  }

  update(dt: number): void {
    if (!this.available()) return;
    const flight = this.flight;
    if (flight) {
      if (flight.distance < flight.length) {
        flight.distance = Math.min(flight.length, flight.distance + (SPEED * dt) / 1000);
        if (flight.distance >= flight.length) this.land();
      } else {
        flight.fade += dt;
        if (flight.fade >= FADE) this.settle();
      }
      this.dirty = true;
    }
    if (this.dirty) this.render();
  }

  /** The ball has stuck; play its sound and show the unravel before settling. */
  private land(): void {
    const flight = this.flight!;
    flight.distance = flight.length;
    const cleared = flight.shot.popped.length + flight.shot.dropped.length;
    if (cleared) {
      AudioController.getInstance().play('synth:chime', NOTES[Math.min(NOTES.length - 1, cleared - 3)]);
      HapticController.getInstance().lightTap();
    } else {
      AudioController.getInstance().play('synth:click', 'C5');
    }
    if (this.reducedMotion || !cleared) this.settle();
  }

  private settle(): void {
    const flight = this.flight!;
    const { shot } = flight;
    this.flight = undefined;
    this.grid = shot.grid;
    const cleared = shot.popped.length + shot.dropped.length;
    let lowered = false;
    if (!shot.popped.length && ++this.misses >= LEVELS[this.level].lowerEvery) {
      this.drop++;
      this.misses = 0;
      lowered = true;
      HapticController.getInstance().heavyImpact();
      AudioController.getInstance().play('synth:drum', 'C3');
    }
    if (isEmpty(this.grid)) {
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
        ? 'Every ball of yarn is unravelled!'
        : 'All the yarn is unravelled! Next level unlocked.';
      HapticController.getInstance().success();
      AudioController.getInstance().play('synth:bell', 'C6');
    } else if (reachedCat(this.grid, this.drop)) {
      this.outcome = 'lost';
      this.status.textContent = 'The yarn reached the cat. Restart for another try.';
    } else {
      const left = colorsLeft(this.grid);
      this.current = left.includes(this.upcoming) ? this.upcoming : pickColor(this.grid, this.random);
      this.upcoming = pickColor(this.grid, this.random);
      if (cleared) {
        this.status.textContent = `${shot.popped.length} unravelled${shot.dropped.length ? ` and ${shot.dropped.length} fell` : ''}.`;
      } else if (lowered) {
        this.status.textContent = 'The cord dropped a notch.';
      } else {
        this.status.textContent = '';
      }
    }
    this.render();
  }

  resize(): void {
    const board = this.board;
    if (!board) return;
    const width = board.clientWidth;
    if (!width) return;
    const ratio = Math.min(window.devicePixelRatio || 1, 3);
    board.width = Math.round(width * ratio);
    board.height = Math.round((width * BOARD_H / COLS) * ratio);
    this.scale = board.width / COLS;
    this.dirty = true;
    this.render();
  }

  private count(): number {
    return this.grid.reduce((total, row) => total + row.filter(color => color >= 0).length, 0);
  }

  private render(): void {
    this.dirty = false;
    if (!this.root) return;
    const lowerEvery = LEVELS[this.level].lowerEvery;
    this.leftLabel.textContent = String(this.count());
    this.dropLabel.textContent = this.outcome === 'playing' ? String(lowerEvery - this.misses) : '–';
    Array.from(this.picker.options).forEach((option, index) => { option.disabled = index > this.completed; });
    this.swapButton.disabled = this.outcome !== 'playing' || Boolean(this.flight);
    this.next.hidden = this.outcome !== 'won' || this.level === LEVELS.length - 1;
    this.board?.setAttribute('aria-label',
      `Yarn board. ${this.count()} balls hang from the cord. You are holding ${YARNS[this.current]}, ` +
      `with ${YARNS[this.upcoming]} next. Aiming ${Math.round(this.angle * 180 / Math.PI)} degrees.`);
    this.draw();
  }

  private draw(): void {
    const ctx = this.ctx;
    const board = this.board;
    if (!ctx || !board || !board.width) return;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, board.width, board.height);
    ctx.setTransform(this.scale, 0, 0, this.scale, 0, 0);
    this.drawCloth(ctx);
    this.drawCord(ctx);

    const flight = this.flight;
    const fading = flight && flight.distance >= flight.length;
    const fadeSet = new Set(fading ? [...flight.shot.popped, ...flight.shot.dropped].map(([r, c]) => `${r},${c}`) : []);
    const grid = fading ? this.withLanded(flight) : this.grid;
    const progress = fading ? Math.min(1, flight.fade / FADE) : 0;
    grid.forEach((row, r) => row.forEach((color, c) => {
      if (color < 0) return;
      const spot = center(r, c, this.drop);
      if (r === 0) this.drawThread(ctx, spot);
      if (fadeSet.has(`${r},${c}`)) {
        ctx.globalAlpha = 1 - progress;
        this.drawYarn(ctx, spot.x, spot.y + progress * 1.5, 0.46 * (1 - progress * 0.4), color);
        ctx.globalAlpha = 1;
      } else {
        this.drawYarn(ctx, spot.x, spot.y, 0.46, color);
      }
    }));

    if (this.outcome === 'playing' && !flight) this.drawGuide(ctx);
    this.drawCat(ctx);
    if (flight && !fading) {
      const at = this.along(flight);
      this.drawYarn(ctx, at.x, at.y, 0.46, flight.color);
    } else if (this.outcome === 'playing') {
      this.drawYarn(ctx, COLS / 2, SHOOTER_Y, 0.46, this.current);
    }
    if (this.outcome === 'playing') this.drawYarn(ctx, COLS / 2 - 1.75, SHOOTER_Y + 0.35, 0.3, this.upcoming);
  }

  private withLanded(flight: Flight): Grid {
    const grid = flight.shot.grid.map(row => [...row]);
    for (const [r, c] of [...flight.shot.popped, ...flight.shot.dropped]) {
      grid[r][c] = this.grid[r]?.[c] >= 0 ? this.grid[r][c] : flight.color;
    }
    return grid;
  }

  private along(flight: Flight): Point {
    let left = flight.distance;
    const path = flight.shot.path;
    for (let i = 1; i < path.length; i++) {
      const a = path[i - 1];
      const b = path[i];
      const length = Math.hypot(b.x - a.x, b.y - a.y);
      if (left <= length || i === path.length - 1) {
        const t = length ? Math.min(1, left / length) : 1;
        return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
      }
      left -= length;
    }
    return path[path.length - 1];
  }

  private drawCloth(ctx: CanvasRenderingContext2D): void {
    ctx.fillStyle = '#f6eedf';
    ctx.fillRect(0, 0, COLS, BOARD_H);
    // A loose weave: faint warp and weft threads.
    ctx.lineWidth = 0.02;
    ctx.strokeStyle = 'rgba(120, 86, 52, 0.08)';
    for (let x = 0.25; x < COLS; x += 0.25) {
      ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, BOARD_H); ctx.stroke();
    }
    ctx.strokeStyle = 'rgba(120, 86, 52, 0.06)';
    for (let y = 0.25; y < BOARD_H; y += 0.25) {
      ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(COLS, y); ctx.stroke();
    }
    // The stitched line the yarn must not cross.
    const line = (LOSE_ROW - 0.15) * ROW_H;
    ctx.setLineDash([0.18, 0.14]);
    ctx.lineWidth = 0.06;
    ctx.strokeStyle = 'rgba(176, 65, 58, 0.55)';
    ctx.beginPath(); ctx.moveTo(0.1, line); ctx.lineTo(COLS - 0.1, line); ctx.stroke();
    ctx.setLineDash([]);
  }

  private drawCord(ctx: CanvasRenderingContext2D): void {
    const y = this.drop * ROW_H + 0.02;
    // Side cords the main cord hangs from, longer as it drops.
    ctx.lineWidth = 0.1;
    ctx.strokeStyle = '#9b7a52';
    for (const x of [0.12, COLS - 0.12]) {
      ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, y + 0.06); ctx.stroke();
    }
    ctx.fillStyle = '#b8966a';
    ctx.fillRect(0, y - 0.08, COLS, 0.18);
    ctx.strokeStyle = '#7a5a36';
    ctx.lineWidth = 0.04;
    for (let x = 0; x < COLS; x += 0.16) {
      ctx.beginPath(); ctx.moveTo(x, y + 0.1); ctx.lineTo(x + 0.12, y - 0.08); ctx.stroke();
    }
  }

  private drawThread(ctx: CanvasRenderingContext2D, spot: Point): void {
    ctx.strokeStyle = '#9b7a52';
    ctx.lineWidth = 0.035;
    ctx.beginPath();
    ctx.moveTo(spot.x, this.drop * ROW_H);
    ctx.lineTo(spot.x, spot.y - 0.4);
    ctx.stroke();
  }

  /** A wound ball of yarn. Each colour has its own winding so colours differ by more than hue. */
  private drawYarn(ctx: CanvasRenderingContext2D, x: number, y: number, radius: number, color: number): void {
    const dye = DYES[color] ?? DYES[0];
    ctx.save();
    ctx.beginPath();
    ctx.arc(x, y, radius, 0, Math.PI * 2);
    ctx.fillStyle = dye.base;
    ctx.fill();
    ctx.clip();
    ctx.strokeStyle = dye.light;
    ctx.lineWidth = radius * 0.13;
    const wraps = (angle: number) => {
      for (let i = -2; i <= 2; i++) {
        ctx.beginPath();
        ctx.ellipse(x + Math.cos(angle) * i * radius * 0.35, y + Math.sin(angle) * i * radius * 0.35,
          radius * 1.1, radius * 0.4, angle + Math.PI / 2, 0, Math.PI * 2);
        ctx.stroke();
      }
    };
    if (color === 0) wraps(0);
    else if (color === 1) wraps(Math.PI / 4);
    else if (color === 2) { wraps(Math.PI / 2); }
    else if (color === 3) { for (let i = 1; i <= 3; i++) { ctx.beginPath(); ctx.arc(x, y, radius * i * 0.3, 0, Math.PI * 2); ctx.stroke(); } }
    else { wraps(-Math.PI / 4); wraps(Math.PI / 4); }
    // Soft shading, lit from the top left.
    const shade = ctx.createRadialGradient(x - radius * 0.35, y - radius * 0.4, radius * 0.1, x, y, radius);
    shade.addColorStop(0, 'rgba(255, 255, 255, 0.28)');
    shade.addColorStop(1, 'rgba(40, 20, 10, 0.3)');
    ctx.fillStyle = shade;
    ctx.fillRect(x - radius, y - radius, radius * 2, radius * 2);
    ctx.restore();
    ctx.strokeStyle = dye.dark;
    ctx.lineWidth = 0.035;
    ctx.beginPath();
    ctx.arc(x, y, radius, 0, Math.PI * 2);
    ctx.stroke();
  }

  private drawGuide(ctx: CanvasRenderingContext2D): void {
    const { path } = trace(this.grid, this.drop, this.angle);
    ctx.save();
    ctx.setLineDash([0.12, 0.2]);
    ctx.lineCap = 'round';
    ctx.lineWidth = 0.08;
    ctx.strokeStyle = 'rgba(70, 48, 30, 0.45)';
    ctx.beginPath();
    path.forEach((point, i) => (i ? ctx.lineTo(point.x, point.y) : ctx.moveTo(point.x, point.y)));
    ctx.stroke();
    ctx.restore();
  }

  /** The cat who bats the yarn: a ginger tabby sitting beside the ball, paw raised. */
  private drawCat(ctx: CanvasRenderingContext2D): void {
    const x = COLS / 2 + 1.55;
    const y = SHOOTER_Y + 0.25;
    const fur = '#d98a3d';
    const stripe = '#a85a20';
    ctx.save();
    ctx.lineJoin = 'round';
    // Tail curling round the front.
    ctx.strokeStyle = fur;
    ctx.lineWidth = 0.2;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(x + 0.45, y + 0.45);
    ctx.quadraticCurveTo(x + 1.15, y + 0.4, x + 0.95, y - 0.3);
    ctx.stroke();
    // Body.
    ctx.fillStyle = fur;
    ctx.beginPath();
    ctx.ellipse(x, y + 0.15, 0.55, 0.5, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#f4dcb8';
    ctx.beginPath();
    ctx.ellipse(x - 0.1, y + 0.25, 0.26, 0.33, 0, 0, Math.PI * 2);
    ctx.fill();
    // Raised paw reaching for the ball.
    ctx.strokeStyle = fur;
    ctx.lineWidth = 0.18;
    ctx.beginPath();
    ctx.moveTo(x - 0.3, y);
    ctx.quadraticCurveTo(x - 0.65, y - 0.25, x - 0.85, y - 0.2);
    ctx.stroke();
    // Head with ears.
    const hy = y - 0.6;
    ctx.fillStyle = fur;
    ctx.beginPath();
    ctx.moveTo(x - 0.36, hy - 0.05); ctx.lineTo(x - 0.3, hy - 0.5); ctx.lineTo(x - 0.05, hy - 0.25);
    ctx.moveTo(x + 0.36, hy - 0.05); ctx.lineTo(x + 0.3, hy - 0.5); ctx.lineTo(x + 0.05, hy - 0.25);
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(x, hy, 0.4, 0.34, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = stripe;
    ctx.lineWidth = 0.05;
    for (const dx of [-0.12, 0, 0.12]) {
      ctx.beginPath(); ctx.moveTo(x + dx, hy - 0.32); ctx.lineTo(x + dx * 0.8, hy - 0.18); ctx.stroke();
    }
    // Eyes looking up at the aim.
    const look = Math.cos(this.angle) * 0.04;
    ctx.fillStyle = '#2b2118';
    for (const dx of [-0.15, 0.15]) {
      ctx.beginPath(); ctx.ellipse(x + dx + look, hy - 0.03, 0.05, 0.07, 0, 0, Math.PI * 2); ctx.fill();
    }
    ctx.fillStyle = '#c4625a';
    ctx.beginPath(); ctx.moveTo(x - 0.05, hy + 0.08); ctx.lineTo(x + 0.05, hy + 0.08); ctx.lineTo(x, hy + 0.14); ctx.fill();
    ctx.strokeStyle = 'rgba(60, 40, 25, 0.6)';
    ctx.lineWidth = 0.02;
    for (const side of [-1, 1]) {
      for (const dy of [0.06, 0.13]) {
        ctx.beginPath(); ctx.moveTo(x + side * 0.12, hy + 0.11); ctx.lineTo(x + side * 0.5, hy + dy); ctx.stroke();
      }
    }
    ctx.restore();
    // The basket that holds the next ball.
    ctx.fillStyle = '#b8966a';
    ctx.beginPath();
    ctx.ellipse(COLS / 2 - 1.75, SHOOTER_Y + 0.55, 0.45, 0.2, 0, 0, Math.PI);
    ctx.fill();
  }

  pause(): void {
    this.paused = true;
    this.aiming = undefined;
  }

  resume(): void {
    this.paused = false;
    this.dirty = true;
  }

  destroy(): void {
    this.listeners?.abort();
    this.listeners = null;
    this.resizeObserver?.disconnect();
    this.resizeObserver = null;
    this.root?.remove();
    this.root = null;
    this.board = null;
    this.ctx = null;
    if (!this.canvasWasHidden) this.canvas?.classList.remove('hidden');
    this.canvas = null;
    this.flight = undefined;
    this.aiming = undefined;
  }
}

