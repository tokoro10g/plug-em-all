import type { ClearRank } from '../core/types';

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  color: string;
  rotation: number;
  vRot: number;
  life: number;
  maxLife: number;
  shape: 'rect' | 'spark' | 'circle';
  gravity: number;
  drag: number;
}

const COLORS_DEFAULT = ['#38bdf8', '#22c55e', '#f59e0b', '#f43f5e', '#a855f7', '#ffffff'];
const COLORS_GOLD = ['#facc15', '#fb923c', '#f59e0b', '#fde047', '#38bdf8', '#f43f5e', '#ffffff'];

/** 2D Canvas confetti and electric sparks for the result screen and gameplay. */
export class ResultEffects {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private particles: Particle[] = [];
  private rafId = 0;
  private lastTime = 0;
  private lastFrameTime = 0;
  private frameInterval = 0;
  private running = false;

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d')!;
  }

  private resize(maxDpr: number): void {
    const parent = this.canvas.parentElement;
    if (!parent) return;
    const dpr = Math.min(window.devicePixelRatio || 1, maxDpr);
    const w = Math.max(parent.clientWidth, 1);
    const h = Math.max(parent.clientHeight, 1);
    if (this.canvas.width !== Math.round(w * dpr) || this.canvas.height !== Math.round(h * dpr)) {
      this.canvas.width = Math.round(w * dpr);
      this.canvas.height = Math.round(h * dpr);
    }
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  public burst(rank: ClearRank, isNewBest: boolean): void {
    this.resize(1);
    const w = this.canvas.parentElement?.clientWidth || 420;
    const h = this.canvas.parentElement?.clientHeight || 600;
    const palette = rank === 'S' || isNewBest ? COLORS_GOLD : COLORS_DEFAULT;
    const count = rank === 'S' || isNewBest ? 60 : 40;

    // 1. Twin side confetti cannons (bottom-left & bottom-right)
    for (let i = 0; i < count; i++) {
      const fromLeft = i % 2 === 0;
      const originX = fromLeft ? w * 0.08 : w * 0.92;
      const originY = h * 0.78;
      const baseAngle = fromLeft ? -Math.PI * 0.34 : -Math.PI * 0.66;
      const spread = (Math.random() - 0.5) * 0.82;
      const speed = 420 + Math.random() * 520;
      const angle = baseAngle + spread;

      this.particles.push({
        x: originX,
        y: originY,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        size: 6 + Math.random() * 6,
        color: palette[Math.floor(Math.random() * palette.length)],
        rotation: Math.random() * Math.PI * 2,
        vRot: (Math.random() - 0.5) * 14,
        life: 0,
        maxLife: 1.5 + Math.random() * 1.1,
        shape: Math.random() < 0.72 ? 'rect' : 'circle',
        gravity: 680,
        drag: 0.985,
      });
    }

    // 2. Central electric spark ring burst!
    const sparkCount = rank === 'S' || isNewBest ? 20 : 12;
    for (let i = 0; i < sparkCount; i++) {
      const angle = (Math.PI * 2 * i) / sparkCount + (Math.random() - 0.5) * 0.15;
      const speed = 220 + Math.random() * 340;
      this.particles.push({
        x: w * 0.5,
        y: h * 0.32,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        size: 8 + Math.random() * 6,
        color: i % 2 === 0 ? '#facc15' : '#38bdf8',
        rotation: angle,
        vRot: 0,
        life: 0,
        maxLife: 0.55 + Math.random() * 0.35,
        shape: 'spark',
        gravity: 160,
        drag: 0.94,
      });
    }

    if (!this.running) {
      this.running = true;
      this.lastTime = performance.now();
      this.lastFrameTime = this.lastTime - 1000 / 30;
      this.frameInterval = 1000 / 30 - 1;
      this.loop(this.lastTime);
    }
  }

  /** Snappy localized electric spark burst that grows with the level. */
  public sparkAt(normX: number, normY: number, level: number): void {
    this.resize(2);
    const w = this.canvas.parentElement?.clientWidth || 420;
    const h = this.canvas.parentElement?.clientHeight || 600;
    const cx = w * normX;
    const cy = h * normY;
    const count = Math.min(10 + level * 5, 36);
    const palette =
      level >= 4
        ? ['#facc15', '#fb923c', '#f43f5e', '#38bdf8', '#ffffff']
        : level >= 3
          ? ['#facc15', '#fb923c', '#38bdf8']
          : ['#38bdf8', '#22c55e', '#facc15'];

    for (let i = 0; i < count; i++) {
      const angle = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.25;
      const speed = 150 + Math.random() * (180 + level * 45);
      this.particles.push({
        x: cx,
        y: cy,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        size: 6 + Math.random() * 5,
        color: palette[i % palette.length],
        rotation: angle,
        vRot: (Math.random() - 0.5) * 10,
        life: 0,
        maxLife: 0.36 + Math.random() * 0.24,
        shape: i % 3 === 0 ? 'circle' : 'spark',
        gravity: 220,
        drag: 0.93,
      });
    }

    if (!this.running) {
      this.running = true;
      this.lastTime = performance.now();
      this.lastFrameTime = this.lastTime;
      this.frameInterval = 0;
      this.loop(this.lastTime);
    }
  }

  public stop(): void {
    this.running = false;
    cancelAnimationFrame(this.rafId);
    this.particles = [];
    this.ctx.setTransform(1, 0, 0, 1, 0, 0);
    this.ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
  }

  private loop = (now: number): void => {
    if (!this.running) return;
    const parent = this.canvas.parentElement;
    if (parent && (parent.clientWidth === 0 || parent.clientHeight === 0)) {
      this.stop();
      return;
    }
    if (now - this.lastFrameTime < this.frameInterval) {
      this.rafId = requestAnimationFrame(this.loop);
      return;
    }
    this.lastFrameTime = now;
    const dt = Math.min((now - this.lastTime) / 1000, 0.05);
    this.lastTime = now;

    const w = parent?.clientWidth || 420;
    const h = parent?.clientHeight || 600;
    this.ctx.clearRect(0, 0, w, h);

    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life += dt;
      if (p.life >= p.maxLife) {
        this.particles.splice(i, 1);
        continue;
      }

      const dragFactor = Math.pow(p.drag, dt * 60);
      p.vx *= dragFactor;
      p.vy = p.vy * dragFactor + p.gravity * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.rotation += p.vRot * dt;

      const alpha = Math.max(0, 1 - Math.pow(p.life / p.maxLife, 2.2));
      this.ctx.save();
      this.ctx.globalAlpha = alpha;
      this.ctx.translate(p.x, p.y);
      this.ctx.rotate(p.rotation);
      this.ctx.fillStyle = p.color;

      if (p.shape === 'rect') {
        const wobble = Math.cos(p.life * 14 + i);
        this.ctx.fillRect(-p.size / 2, (-p.size * 0.55 * wobble) / 2, p.size, p.size * 0.55 * Math.abs(wobble) + 1.5);
      } else if (p.shape === 'spark') {
        this.ctx.fillRect(-p.size, -1.6, p.size * 2, 3.2);
      } else {
        this.ctx.beginPath();
        this.ctx.arc(0, 0, p.size * 0.35, 0, Math.PI * 2);
        this.ctx.fill();
      }
      this.ctx.restore();
    }

    if (this.particles.length === 0) {
      this.running = false;
      return;
    }
    this.rafId = requestAnimationFrame(this.loop);
  };
}
