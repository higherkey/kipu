import { AudioController } from '../../core/AudioController';
import type { Game } from '../../core/Game';
import { HapticController } from '../../core/HapticController';
import {
  center, COLORS, GARDENS, HEIGHT, landShot, LAUNCHER, makeBoard, MAX_ANGLE,
  nextColor, traceShot, WIDTH, type Color, type Point
} from './BubbleRules';
import './BubbleBurrowGame.css';

function bubble(ctx: CanvasRenderingContext2D, { x, y }: Point, color: Color, kitten = false, radius = 19.3) {
  const palette = COLORS[color];
  const fill = ctx.createLinearGradient(x, y - radius, x, y + radius);
  fill.addColorStop(0, palette.light);
  fill.addColorStop(1, palette.dark);
  ctx.beginPath();
  ctx.arc(x, y, radius, 0, 2 * Math.PI);
  ctx.fillStyle = fill;
  ctx.fill();
  ctx.lineWidth = 1;
  ctx.strokeStyle = '#513a47';
  ctx.stroke();
  ctx.beginPath();
  ctx.ellipse(x - radius / 3, y - radius / 2, radius / 4, radius / 9, -0.5, 0, 2 * Math.PI);
  ctx.fillStyle = '#fff9';
  ctx.fill();

  ctx.fillStyle = '#342735';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = `${Math.floor(radius)}px system-ui, sans-serif`;
  if (!kitten) {
    ctx.fillText(palette.mark, x, y + 1);
    return;
  }

  ctx.save();
  ctx.translate(x, y);
  ctx.scale(radius / 19, radius / 19);
  ctx.fillStyle = '#faead8';
  ctx.beginPath();
  ctx.moveTo(-10, -3);
  ctx.lineTo(-9, -12);
  ctx.lineTo(-3, -7);
  ctx.quadraticCurveTo(0, -8, 3, -7);
  ctx.lineTo(9, -12);
  ctx.lineTo(10, -3);
  ctx.bezierCurveTo(14, 12, -14, 12, -10, -3);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#342735';
  ctx.beginPath();
  ctx.arc(-4, 0, 1.2, 0, Math.PI * 2);
  ctx.arc(4, 0, 1.2, 0, Math.PI * 2);
  ctx.fill();
  ctx.font = '10px system-ui, sans-serif';
  ctx.fillText(palette.mark, 0, 13);
  ctx.restore();
}

export class BubbleBurrowGame implements Game {
  private readonly audio = AudioController.getInstance();
  private readonly haptics = HapticController.getInstance();
  private root: HTMLElement | null = null;
  private field: HTMLCanvasElement | null = null;
  private ctx: CanvasRenderingContext2D | null = null;
  private level = 0;
  private board = makeBoard(0);
  private color: Color = GARDENS[0].first;
  private next = nextColor(this.board, this.color);
  private shots = GARDENS[0].shots;
  private angle = 0;
  private path = traceShot(this.board, this.angle);
  private flight: number | null = null;
  private effects: ReturnType<typeof landShot> = [];
  private effectTime = 0;
  private paused = false;
  private pointer: number | null = null;
  private outcome: 'win' | 'retry' | null = null;
  private reducedMotion = false;

  init(canvas: HTMLCanvasElement): void {
    this.destroy();
    this.audio.registerSound('pop', '/sounds/pop.ogg', { volume: 0.35 });
    this.reducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
    this.root = document.createElement('section');
    this.root.className = 'burrow';
    this.root.setAttribute('aria-label', 'Bubble Burrow');
    this.root.innerHTML = `
      <div class="burrow-layout">
        <div class="burrow-guide">
          <h2 data-garden></h2>
          <p id="burrow-help">Match three bubbles to free the kittens. Bounce shots off the walls to reach tricky spots.</p>
        </div>
        <div class="burrow-game">
          <div class="burrow-hud"><span data-kittens></span><span data-shots></span></div>
          <div class="burrow-pond">
            <canvas width="${WIDTH * 2}" height="${HEIGHT * 2}" aria-hidden="true"></canvas>
            <div class="burrow-result" hidden>
              <strong data-result></strong>
              <button type="button" data-action="continue"></button>
            </div>
          </div>
          <p class="burrow-status" role="status"></p>
          <div class="burrow-controls" aria-label="Bubble launcher" role="group">
            <button type="button" data-action="left" aria-label="Aim left">←</button>
            <button type="button" data-action="shoot" aria-describedby="burrow-help">Shoot</button>
            <button type="button" data-action="right" aria-label="Aim right">→</button>
            <button type="button" data-action="swap">Swap</button>
          </div>
        </div>
      </div>`;
    this.field = this.root.querySelector('canvas');
    this.ctx = this.field?.getContext('2d') ?? null;
    this.ctx?.setTransform(2, 0, 0, 2, 0, 0);
    this.root.addEventListener('click', this.click);
    this.root.addEventListener('keydown', this.keydown);
    this.field?.addEventListener('pointerdown', this.pointerdown);
    this.field?.addEventListener('pointermove', this.pointermove);
    this.field?.addEventListener('pointerup', this.pointerup);
    this.field?.addEventListener('pointercancel', this.cancelPointer);
    this.field?.addEventListener('lostpointercapture', this.cancelPointer);
    (document.getElementById('app') ?? canvas.parentElement ?? document.body).append(this.root);
    this.startLevel(0);
  }

  private startLevel(level: number): void {
    this.level = level;
    this.board = makeBoard(level);
    this.color = GARDENS[level].first;
    this.next = nextColor(this.board, this.color);
    this.shots = GARDENS[level].shots;
    this.aim(0);
    this.flight = null;
    this.effects = [];
    this.outcome = null;
    this.sync('Aim and release, or use the buttons below.');
    this.draw();
  }

  private aim(angle: number): void {
    this.angle = Math.max(-MAX_ANGLE, Math.min(MAX_ANGLE, angle));
    this.path = traceShot(this.board, this.angle);
  }

  private aimAt(event: PointerEvent): boolean {
    const bounds = this.field!.getBoundingClientRect();
    const x = (event.clientX - bounds.left) * WIDTH / bounds.width;
    const y = (event.clientY - bounds.top) * HEIGHT / bounds.height;
    if (y >= LAUNCHER.y - 12) return false;
    this.aim(Math.atan2(x - LAUNCHER.x, LAUNCHER.y - y));
    this.draw();
    return true;
  }

  private readonly pointerdown = (event: PointerEvent): void => {
    if (!this.ready || this.pointer !== null || event.button !== 0 || !this.aimAt(event)) return;
    this.pointer = event.pointerId;
    this.field?.setPointerCapture(event.pointerId);
  };

  private readonly pointermove = (event: PointerEvent): void => {
    if (this.ready && (event.pointerId === this.pointer || (this.pointer === null && event.pointerType === 'mouse'))) {
      this.aimAt(event);
    }
  };

  private readonly pointerup = (event: PointerEvent): void => {
    if (event.pointerId !== this.pointer) return;
    this.pointer = null;
    if (this.ready && this.aimAt(event)) this.shoot();
  };

  private readonly cancelPointer = (): void => { this.pointer = null; };

  private readonly keydown = (event: KeyboardEvent): void => {
    if (!this.ready || !['ArrowLeft', 'ArrowRight'].includes(event.key)) return;
    event.preventDefault();
    this.adjustAim(event.key === 'ArrowLeft' ? -1 : 1);
  };

  private readonly click = (event: MouseEvent): void => {
    const action = (event.target as HTMLElement).closest('button')?.dataset.action;
    if (action === 'continue' && !this.paused && this.outcome) {
      const level = this.outcome === 'win' ? (this.level + 1) % GARDENS.length : this.level;
      this.startLevel(level);
      this.root?.querySelector<HTMLButtonElement>('[data-action="shoot"]')?.focus();
    }
    if (!this.ready) return;
    if (action === 'left' || action === 'right') this.adjustAim(action === 'left' ? -1 : 1);
    if (action === 'shoot') this.shoot();
    if (action === 'swap' && this.color !== this.next) {
      [this.color, this.next] = [this.next, this.color];
      this.sync(`Loaded ${COLORS[this.color].name}.`);
      this.draw();
    }
  };

  private get ready(): boolean {
    return !this.paused && this.flight === null && this.outcome === null;
  }

  private adjustAim(direction: number): void {
    this.aim(this.angle + direction * Math.PI / 45);
    const target = this.path.hit === undefined ? undefined : this.board.get(this.path.hit);
    const degrees = Math.round(Math.abs(this.angle) * 180 / Math.PI);
    const heading = degrees === 0 ? 'Straight up' : `${degrees} degrees ${this.angle < 0 ? 'left' : 'right'}`;
    this.sync(`${heading}. ${target ? `Targeting ${COLORS[target.color].name}.` : 'Targeting the ceiling.'}`);
    this.draw();
  }

  private shoot(): void {
    this.shots--;
    if (this.reducedMotion) this.finishShot();
    else {
      this.flight = 0;
      this.sync('Bubble away!');
    }
    this.draw();
  }

  private finishShot(): void {
    this.flight = null;
    const landing = this.path.landing;
    const removed = landing === undefined ? [] : landShot(this.board, landing, this.color);
    const freed = removed.filter(({ bubble }) => bubble.kitten).length;
    if (removed.length > 0) {
      this.audio.play('pop');
      void this.haptics.lightTap();
      this.effects = this.reducedMotion ? [] : removed;
      this.effectTime = 0;
    }
    if (![...this.board.values()].some(bubble => bubble.kitten)) this.outcome = 'win';
    else if (landing === undefined || this.shots === 0) this.outcome = 'retry';

    this.color = [...this.board.values()].some(bubble => bubble.color === this.next)
      ? this.next : nextColor(this.board, this.next);
    this.next = nextColor(this.board, this.color);
    this.aim(this.angle);
    const message = freed > 0 ? `${freed} ${freed === 1 ? 'kitten' : 'kittens'} freed!`
      : removed.length > 0 ? `${removed.length} bubbles cleared!` : 'The bubble joined the bunch.';
    this.sync(this.outcome === 'win' ? 'All kittens rescued!' : this.outcome === 'retry'
      ? (this.shots === 0 ? 'Out of bubbles.' : 'The board is full.') : message);
    if (this.outcome) this.root?.querySelector<HTMLButtonElement>('[data-action="continue"]')?.focus();
  }

  private sync(message: string): void {
    if (!this.root) return;
    const remaining = [...this.board.values()].filter(bubble => bubble.kitten).length;
    this.root.querySelector('[data-garden]')!.textContent = GARDENS[this.level].name;
    this.root.querySelector('[data-kittens]')!.textContent = `${remaining} to rescue`;
    this.root.querySelector('[data-shots]')!.textContent = `${this.shots} ${this.shots === 1 ? 'shot' : 'shots'} left`;
    this.root.querySelector('.burrow-status')!.textContent = message;
    const shoot = this.root.querySelector<HTMLButtonElement>('[data-action="shoot"]')!;
    shoot.setAttribute('aria-label', `Shoot ${COLORS[this.color].name} bubble`);
    const swap = this.root.querySelector<HTMLButtonElement>('[data-action="swap"]')!;
    swap.textContent = `Swap ${COLORS[this.next].mark}`;
    swap.setAttribute('aria-label', `Swap to ${COLORS[this.next].name} bubble`);
    for (const button of this.root.querySelectorAll('.burrow-controls button')) {
      button.setAttribute('aria-disabled', String(!this.ready || (button === swap && this.color === this.next)));
    }
    const result = this.root.querySelector<HTMLElement>('.burrow-result')!;
    result.hidden = this.outcome === null;
    result.querySelector('[data-result]')!.textContent = this.outcome === 'win' ? 'Kittens rescued!' : 'Try another shot pattern';
    result.querySelector('button')!.textContent = this.outcome === 'win'
      ? (this.level < GARDENS.length - 1 ? 'Next garden' : 'Play again') : 'Try again';
  }

  update(dt: number): void {
    if (this.paused || (this.flight === null && this.effects.length === 0)) return;
    if (this.effects.length > 0) {
      this.effectTime += dt;
      if (this.effectTime >= 360) this.effects = [];
    }
    if (this.flight !== null) {
      this.flight += dt * 0.32;
      if (this.flight >= this.path.points.length - 1) this.finishShot();
    }
    this.draw();
  }

  private draw(): void {
    const ctx = this.ctx;
    if (!ctx) return;
    ctx.clearRect(0, 0, WIDTH, HEIGHT);
    if (this.ready) {
      ctx.fillStyle = '#e9edb8';
      for (let step = 10; step < this.path.points.length; step += 5) {
        const { x, y } = this.path.points[step];
        ctx.beginPath();
        ctx.arc(x, y, 2.5, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    for (const [cell, item] of this.board) bubble(ctx, center(cell), item.color, item.kitten);
    const progress = this.effectTime / 360;
    for (const { cell, bubble: item, fell } of this.effects) {
      const { x, y } = center(cell);
      ctx.globalAlpha = 1 - progress;
      bubble(ctx, { x, y: y + (fell ? 135 * progress ** 2 : -15 * progress) },
        item.color, item.kitten, 19.3 * (1 + (fell ? 0 : progress * 0.4)));
      ctx.globalAlpha = 1;
    }
    if (this.outcome) return;
    if (this.flight === null) bubble(ctx, LAUNCHER, this.color);
    else bubble(ctx, this.path.points[Math.floor(this.flight)], this.color);
  }

  pause(): void {
    this.paused = true;
    this.pointer = null;
    if (this.root) this.root.inert = true;
  }

  resume(): void {
    this.paused = false;
    if (this.root) this.root.inert = false;
    this.draw();
  }

  destroy(): void {
    this.root?.removeEventListener('click', this.click);
    this.root?.removeEventListener('keydown', this.keydown);
    this.field?.removeEventListener('pointerdown', this.pointerdown);
    this.field?.removeEventListener('pointermove', this.pointermove);
    this.field?.removeEventListener('pointerup', this.pointerup);
    this.field?.removeEventListener('pointercancel', this.cancelPointer);
    this.field?.removeEventListener('lostpointercapture', this.cancelPointer);
    this.root?.remove();
    this.root = this.field = this.ctx = null;
    this.pointer = null;
    this.paused = false;
  }
}
