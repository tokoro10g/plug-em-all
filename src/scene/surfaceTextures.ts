import * as THREE from 'three';
import type { SurfaceTheme } from './surfaceAtmosphere';

export interface SurfaceTextureResult {
  texture: THREE.CanvasTexture | null;
  color: number;
  repeat: number;
}

function finalizeTexture(canvas: HTMLCanvasElement, repeat: number): SurfaceTextureResult {
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeat, repeat);
  return { texture: tex, color: 0xffffff, repeat };
}

function drawWoodPlanks(ctx: CanvasRenderingContext2D, size: number): void {
  const planks = 4;
  const plankH = size / planks;
  const baseTones = ['#c9a679', '#c19c6e', '#cfa97e', '#b99264'];

  for (let p = 0; p < planks; p++) {
    const y0 = p * plankH;
    ctx.fillStyle = baseTones[p % baseTones.length];
    ctx.fillRect(0, y0, size, plankH);

    for (let i = 0; i < 24; i++) {
      const baseY = y0 + (i / 24) * plankH;
      const dark = i % 3 === 0;
      ctx.strokeStyle = dark ? 'rgba(92, 58, 28, 0.22)' : 'rgba(138, 92, 48, 0.14)';
      ctx.lineWidth = dark ? 1.6 : 1.0;
      ctx.beginPath();
      for (let x = 0; x <= size; x += 8) {
        const wave =
          Math.sin(x * 0.035 + i * 0.8 + p * 2.1) * 2.6 +
          Math.cos(x * 0.075 + p * 1.3) * 1.1;
        const yy = Math.max(y0 + 1, Math.min(y0 + plankH - 1, baseY + wave));
        if (x === 0) ctx.moveTo(x, yy);
        else ctx.lineTo(x, yy);
      }
      ctx.stroke();
    }

    if (p % 2 === 1) {
      const kx = p === 1 ? size * 0.34 : size * 0.72;
      const ky = y0 + plankH * 0.52;
      for (let r = 1; r <= 3; r++) {
        ctx.strokeStyle = `rgba(82, 50, 24, ${(0.24 - r * 0.05).toFixed(2)})`;
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.ellipse(kx, ky, r * 6, r * 2.8, 0, 0, Math.PI * 2);
        ctx.stroke();
      }
    }

    ctx.fillStyle = 'rgba(72, 44, 20, 0.35)';
    ctx.fillRect(0, y0, size, 2);
    ctx.fillStyle = 'rgba(255, 240, 215, 0.16)';
    ctx.fillRect(0, y0 + 2, size, 1.5);
  }
}

function drawWalnutPlanks(ctx: CanvasRenderingContext2D, size: number): void {
  const planks = 4;
  const plankH = size / planks;
  const baseTones = ['#5c3d28', '#523522', '#65432c', '#4b301e'];

  for (let p = 0; p < planks; p++) {
    const y0 = p * plankH;
    ctx.fillStyle = baseTones[p % baseTones.length];
    ctx.fillRect(0, y0, size, plankH);

    for (let i = 0; i < 32; i++) {
      const gy = y0 + (i / 32) * plankH;
      const alpha = 0.08 + ((i * 19 + p * 11) % 10) * 0.012;
      ctx.strokeStyle =
        i % 3 === 0
          ? `rgba(24, 14, 8, ${alpha.toFixed(3)})`
          : `rgba(148, 98, 60, ${(alpha * 0.65).toFixed(3)})`;
      ctx.lineWidth = i % 5 === 0 ? 2.2 : 1;
      ctx.beginPath();
      ctx.moveTo(0, gy);
      const wave = ((i + p) % 2 === 0 ? 1 : -1) * 3.5;
      ctx.bezierCurveTo(size * 0.33, gy + wave, size * 0.66, gy - wave, size, gy);
      ctx.stroke();
    }
    ctx.fillStyle = 'rgba(20, 12, 6, 0.36)';
    ctx.fillRect(0, y0 + plankH - 1.5, size, 1.5);
  }
}

function drawGrassLawn(ctx: CanvasRenderingContext2D, size: number): void {
  ctx.fillStyle = '#4e8436';
  ctx.fillRect(0, 0, size, size);
  const offsets = [-size, 0, size];

  for (let i = 0; i < 42; i++) {
    const px = (i * 79 + 17) % size;
    const py = (i * 53 + 29) % size;
    const r = 14 + (i % 5) * 6;
    ctx.fillStyle = i % 2 === 0 ? 'rgba(104, 162, 68, 0.24)' : 'rgba(46, 88, 32, 0.24)';
    for (const ox of offsets) {
      for (const oy of offsets) {
        const cx = px + ox;
        const cy = py + oy;
        if (cx + r < 0 || cx - r > size || cy + r < 0 || cy - r > size) continue;
        ctx.beginPath();
        ctx.arc(cx, cy, r, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  const bladeColors = ['#3f702b', '#5a943e', '#6daa4d', '#345e23', '#7fbc5a'];
  for (let i = 0; i < 950; i++) {
    const bx = (i * 67 + (i % 13) * 19) % size;
    const by = (i * 41 + (i % 7) * 29) % size;
    const len = 5 + (i % 6) * 2;
    const lean = ((i % 7) - 3) * 1.4;
    ctx.strokeStyle = bladeColors[i % bladeColors.length];
    ctx.lineWidth = 1.4;
    for (const ox of offsets) {
      for (const oy of offsets) {
        const x0 = bx + ox;
        const y0 = by + oy;
        const x1 = x0 + lean;
        const y1 = y0 - len;
        if (
          Math.max(x0, x1) < -2 ||
          Math.min(x0, x1) > size + 2 ||
          Math.max(y0, y1) < -2 ||
          Math.min(y0, y1) > size + 2
        ) {
          continue;
        }
        ctx.beginPath();
        ctx.moveTo(x0, y0);
        ctx.lineTo(x1, y1);
        ctx.stroke();
      }
    }
  }
}

/** Generate a lightweight 256x256 procedural surface texture for the desk/floor plane. */
export function createSurfaceTexture(theme: SurfaceTheme): SurfaceTextureResult {
  if (theme === 'desk-light') {
    return { texture: null, color: 0xebe7df, repeat: 1 };
  }

  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return { texture: null, color: 0xebe7df, repeat: 1 };

  switch (theme) {
    case 'desk-wood':
      drawWoodPlanks(ctx, size);
      return finalizeTexture(canvas, 6);

    case 'desk-walnut':
      drawWalnutPlanks(ctx, size);
      return finalizeTexture(canvas, 9);

    case 'desk-charcoal':
      ctx.fillStyle = '#323842';
      ctx.fillRect(0, 0, size, size);
      for (let i = 0; i < 520; i++) {
        ctx.fillStyle = i % 2 === 0 ? 'rgba(255, 255, 255, 0.032)' : 'rgba(15, 23, 42, 0.09)';
        ctx.fillRect((i * 83 + 7) % size, (i * 47 + 19) % size, 2, 2);
      }
      return finalizeTexture(canvas, 8);

    case 'desk-linen':
      ctx.fillStyle = '#ede0d2';
      ctx.fillRect(0, 0, size, size);
      for (let y = 0; y < size; y += 4) {
        ctx.fillStyle = y % 8 === 0 ? 'rgba(166, 130, 98, 0.045)' : 'rgba(255, 250, 244, 0.08)';
        ctx.fillRect(0, y, size, 2);
      }
      for (let x = 0; x < size; x += 6) {
        ctx.fillStyle = 'rgba(140, 108, 80, 0.032)';
        ctx.fillRect(x, 0, 1.5, size);
      }
      return finalizeTexture(canvas, 10);

    case 'desk-sage':
      ctx.fillStyle = '#cdd6c9';
      ctx.fillRect(0, 0, size, size);
      for (let i = 0; i < 420; i++) {
        ctx.fillStyle = i % 2 === 0 ? 'rgba(63, 82, 60, 0.04)' : 'rgba(255, 255, 250, 0.06)';
        ctx.fillRect((i * 67 + 11) % size, (i * 43 + 23) % size, 2, 2);
      }
      return finalizeTexture(canvas, 8);

    case 'desk-slate':
      ctx.fillStyle = '#dbe1e8';
      ctx.fillRect(0, 0, size, size);
      ctx.fillStyle = 'rgba(71, 85, 105, 0.045)';
      for (let i = 0; i < 420; i++) {
        ctx.fillRect((i * 73) % size, (i * 137) % size, 2, 2);
      }
      return finalizeTexture(canvas, 10);

    case 'floor-grass':
      drawGrassLawn(ctx, size);
      return finalizeTexture(canvas, 12);

    case 'floor-tile':
      ctx.fillStyle = '#e5e7eb';
      ctx.fillRect(0, 0, size, size);
      ctx.strokeStyle = 'rgba(100, 116, 139, 0.18)';
      ctx.lineWidth = 3;
      ctx.strokeRect(1.5, 1.5, size - 3, size - 3);
      ctx.beginPath();
      ctx.moveTo(size / 2, 0);
      ctx.lineTo(size / 2, size);
      ctx.moveTo(0, size / 2);
      ctx.lineTo(size, size / 2);
      ctx.stroke();
      ctx.fillStyle = 'rgba(255, 255, 255, 0.18)';
      ctx.fillRect(4, 4, size / 2 - 8, size / 2 - 8);
      ctx.fillRect(size / 2 + 4, size / 2 + 4, size / 2 - 8, size / 2 - 8);
      return finalizeTexture(canvas, 12);

    case 'warehouse':
    default:
      ctx.fillStyle = '#d4d1cc';
      ctx.fillRect(0, 0, size, size);
      for (let i = 0; i < 650; i++) {
        ctx.fillStyle = i % 2 === 0 ? 'rgba(68, 64, 60, 0.065)' : 'rgba(255, 255, 255, 0.08)';
        ctx.fillRect((i * 97 + 13) % size, (i * 53 + 29) % size, 2, 2);
      }
      ctx.strokeStyle = 'rgba(68, 64, 60, 0.16)';
      ctx.lineWidth = 2;
      ctx.strokeRect(1, 1, size - 2, size - 2);
      return finalizeTexture(canvas, 10);
  }
}
