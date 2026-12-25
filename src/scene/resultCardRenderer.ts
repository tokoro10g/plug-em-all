import { formatTimeMs } from '../core/gameState';
import { getStageDisplayTitle, getStrings, type Language } from '../core/i18n';
import type { ClearRank, StageDefinition } from '../core/types';

export interface ResultCardOptions {
  stage: StageDefinition;
  lang: Language;
  clearTimeMs: number;
  rank: ClearRank;
  moveCount: number;
  dragCount: number;
  tapCount: number;
  isNewBest: boolean;
  bonuses: { label: string; secret?: boolean }[];
  boardSnapshotDataUrl: string;
}

const RANK_GRADIENTS: Record<ClearRank, [string, string]> = {
  S: ['#f59e0b', '#ef4444'],
  A: ['#2563eb', '#0ea5e9'],
  B: ['#10b981', '#059669'],
  C: ['#64748b', '#475569'],
};

function drawRoundRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
): void {
  const rad = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.arcTo(x + w, y, x + w, y + h, rad);
  ctx.arcTo(x + w, y + h, x, y + h, rad);
  ctx.arcTo(x, y + h, x, y, rad);
  ctx.arcTo(x, y, x + w, y, rad);
  ctx.closePath();
}

function loadImage(src: string): Promise<HTMLImageElement | null> {
  if (!src) return Promise.resolve(null);
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

/**
 * Render a crisp, SNS-ready result card PNG (1200x630 OGP ratio) containing:
 * - Game branding & stage title
 * - Clear time, NEW BEST badge, rank stamp (S/A/B/C)
 * - Moves breakdown
 * - Bonus & secret achievement chips
 * - Embedded 3D cleared board snapshot
 */
export async function renderResultCardDataUrl(opts: ResultCardOptions): Promise<string> {
  const W = 1200;
  const H = 630;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  if (!ctx) return opts.boardSnapshotDataUrl;

  if (typeof document !== 'undefined' && document.fonts?.ready) {
    try {
      await document.fonts.ready;
    } catch {
      // ignore
    }
  }

  const font = `'M PLUS Rounded 1c', 'Hiragino Maru Gothic ProN', 'Yu Gothic UI', system-ui, sans-serif`;
  const t = getStrings(opts.lang);

  // 1. Background gradient
  const bg = ctx.createLinearGradient(0, 0, W, H);
  bg.addColorStop(0, '#0f172a');
  bg.addColorStop(1, '#1e293b');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);

  // Subtle decorative glow behind S-rank or secret achievement
  const hasSecret = opts.bonuses.some((b) => b.secret);
  if (opts.rank === 'S' || hasSecret) {
    const glow = ctx.createRadialGradient(260, 260, 20, 260, 260, 420);
    glow.addColorStop(0, 'rgba(250, 204, 21, 0.22)');
    glow.addColorStop(1, 'rgba(250, 204, 21, 0)');
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, W, H);
  }

  // 2. Main white result card surface
  const cardX = 36;
  const cardY = 34;
  const cardW = W - 72;
  const cardH = H - 68;
  ctx.save();
  ctx.shadowColor = 'rgba(0, 0, 0, 0.35)';
  ctx.shadowBlur = 28;
  ctx.shadowOffsetY = 12;
  drawRoundRect(ctx, cardX, cardY, cardW, cardH, 28);
  ctx.fillStyle = '#ffffff';
  ctx.fill();
  ctx.restore();

  // 3. Right side: 3D board snapshot (square-ish rounded window)
  const isDaily = opts.stage.id.startsWith('daily-');
  const isRandom = opts.stage.id.startsWith('random-');
  const shotSize = 486;
  const shotX = cardX + cardW - shotSize - 38;
  const shotY = cardY + (cardH - shotSize) / 2;
  const shotImg = await loadImage(opts.boardSnapshotDataUrl);

  ctx.save();
  drawRoundRect(ctx, shotX, shotY, shotSize, shotSize, 20);
  ctx.fillStyle = '#ebe7df';
  ctx.fill();
  ctx.clip();
  if (shotImg) {
    const imgRatio = shotImg.width / Math.max(1, shotImg.height);
    let drawW = shotSize;
    let drawH = shotSize;
    let ox = shotX;
    let oy = shotY;
    if (imgRatio > 1) {
      drawW = shotSize * imgRatio;
      ox = shotX - (drawW - shotSize) / 2;
    } else if (imgRatio < 1) {
      drawH = shotSize / imgRatio;
      oy = shotY - (drawH - shotSize) / 2;
    }
    if (isDaily) {
      // Cross-browser spoiler blur (works even on older Safari where ctx.filter may be ignored)
      const tiny = document.createElement('canvas');
      tiny.width = 20;
      tiny.height = 20;
      const tctx = tiny.getContext('2d');
      if (tctx) {
        tctx.imageSmoothingEnabled = true;
        tctx.drawImage(shotImg, 0, 0, shotImg.width, shotImg.height, 0, 0, tiny.width, tiny.height);
        ctx.save();
        if ('filter' in ctx) ctx.filter = 'blur(12px)';
        ctx.imageSmoothingEnabled = true;
        const pad = 24;
        ctx.drawImage(tiny, shotX - pad, shotY - pad, shotSize + pad * 2, shotSize + pad * 2);
        ctx.restore();
      } else {
        ctx.drawImage(shotImg, ox, oy, drawW, drawH);
      }
      // Subtle translucent scrim + spoiler badge
      ctx.fillStyle = 'rgba(15, 23, 42, 0.24)';
      ctx.fillRect(shotX, shotY, shotSize, shotSize);
      const pillText = opts.lang === 'ja' ? '🙈 ネタバレ防止' : '🙈 Spoiler Free';
      ctx.font = `800 22px ${font}`;
      const pillW = ctx.measureText(pillText).width + 44;
      const pillH = 50;
      const pillX = shotX + (shotSize - pillW) / 2;
      const pillY = shotY + (shotSize - pillH) / 2;
      drawRoundRect(ctx, pillX, pillY, pillW, pillH, 25);
      ctx.fillStyle = 'rgba(15, 23, 42, 0.72)';
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(pillText, pillX + pillW / 2, pillY + pillH / 2 + 1);
      ctx.textAlign = 'left';
      ctx.textBaseline = 'top';
    } else {
      ctx.drawImage(shotImg, ox, oy, drawW, drawH);
    }
  }
  ctx.restore();

  // Crisp subtle border around screenshot
  drawRoundRect(ctx, shotX, shotY, shotSize, shotSize, 20);
  ctx.strokeStyle = 'rgba(15, 23, 42, 0.1)';
  ctx.lineWidth = 2;
  ctx.stroke();

  // 4. Left column content
  const leftX = cardX + 46;
  const leftMaxW = shotX - leftX - 38;

  // Brand kicker
  ctx.fillStyle = '#64748b';
  ctx.font = `800 18px ${font}`;
  ctx.textBaseline = 'top';
  ctx.fillText(opts.lang === 'ja' ? "PLUG 'EM ALL! — 全部挿したい！" : "PLUG 'EM ALL!", leftX, cardY + 42);

  // Stage Clear Heading
  const headingText =
    opts.stage.number > 0
      ? t.stageClearHeading(opts.stage.number)
      : isRandom
        ? 'RANDOM CLEAR!'
        : isDaily
          ? 'DAILY CLEAR!'
          : `${getStageDisplayTitle(opts.stage, opts.lang)} CLEAR!`;
  ctx.fillStyle = '#0f172a';
  ctx.font = `800 36px ${font}`;
  ctx.fillText(headingText, leftX, cardY + 76, leftMaxW);

  // Stage display title (+ optional Daily/Random difficulty label)
  const diffLabel =
    opts.lang === 'ja' ? opts.stage.difficultyLabelJa : opts.stage.difficultyLabelEn;
  const subtitleText = diffLabel
    ? `${getStageDisplayTitle(opts.stage, opts.lang)} · ${diffLabel}`
    : getStageDisplayTitle(opts.stage, opts.lang);
  ctx.fillStyle = '#475569';
  ctx.font = `700 20px ${font}`;
  ctx.fillText(subtitleText, leftX, cardY + 126, leftMaxW);

  // Divider line
  ctx.fillStyle = '#e2e8f0';
  ctx.fillRect(leftX, cardY + 168, leftMaxW, 2);

  // Time Box + Rank Badge row
  const rankSize = 112;
  const rankX = leftX + leftMaxW - rankSize;
  const rankY = cardY + 196;

  // Clear time label
  ctx.fillStyle = '#64748b';
  ctx.font = `700 17px ${font}`;
  ctx.fillText(t.clearTimeLabel, leftX, rankY + 2);

  // NEW BEST pill next to label
  if (opts.isNewBest) {
    const labelW = ctx.measureText(t.clearTimeLabel).width;
    const badgeX = leftX + labelW + 12;
    const badgeY = rankY - 4;
    ctx.font = `800 14px ${font}`;
    const bw = ctx.measureText(t.newBestBadge).width + 20;
    drawRoundRect(ctx, badgeX, badgeY, bw, 28, 14);
    const nbGrad = ctx.createLinearGradient(badgeX, badgeY, badgeX + bw, badgeY + 28);
    nbGrad.addColorStop(0, '#f59e0b');
    nbGrad.addColorStop(1, '#ef4444');
    ctx.fillStyle = nbGrad;
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.textBaseline = 'middle';
    ctx.fillText(t.newBestBadge, badgeX + 10, badgeY + 14.5);
    ctx.textBaseline = 'top';
  }

  // Clear Time large text
  ctx.fillStyle = '#0f172a';
  ctx.font = `800 64px ${font}`;
  ctx.fillText(formatTimeMs(opts.clearTimeMs), leftX, rankY + 30, leftMaxW - rankSize - 16);

  // Rank Badge
  ctx.save();
  const [rc1, rc2] = RANK_GRADIENTS[opts.rank];
  const rGrad = ctx.createLinearGradient(rankX, rankY, rankX + rankSize, rankY + rankSize);
  rGrad.addColorStop(0, rc1);
  rGrad.addColorStop(1, rc2);
  ctx.shadowColor = opts.rank === 'S' ? 'rgba(245, 158, 11, 0.55)' : 'rgba(15, 23, 42, 0.2)';
  ctx.shadowBlur = opts.rank === 'S' ? 22 : 14;
  ctx.shadowOffsetY = 6;
  drawRoundRect(ctx, rankX, rankY, rankSize, rankSize, 26);
  ctx.fillStyle = rGrad;
  ctx.fill();
  ctx.restore();

  if (opts.rank === 'S') {
    drawRoundRect(ctx, rankX, rankY, rankSize, rankSize, 26);
    ctx.strokeStyle = 'rgba(250, 204, 21, 0.85)';
    ctx.lineWidth = 4;
    ctx.stroke();
  }

  ctx.fillStyle = '#ffffff';
  ctx.font = `800 64px ${font}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(opts.rank, rankX + rankSize / 2, rankY + rankSize / 2 + 4);
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';

  // Moves pill
  const movesY = cardY + 324;
  ctx.fillStyle = '#f1f5f9';
  drawRoundRect(ctx, leftX, movesY, leftMaxW, 56, 16);
  ctx.fill();
  ctx.fillStyle = '#475569';
  ctx.font = `700 18px ${font}`;
  ctx.textBaseline = 'middle';
  ctx.fillText(t.refMovesLabel, leftX + 20, movesY + 29);
  ctx.fillStyle = '#0f172a';
  ctx.font = `800 22px ${font}`;
  const movesText = `${t.hudMoves(opts.moveCount)}  (${t.movesDetail(opts.dragCount, opts.tapCount)})`;
  ctx.textAlign = 'right';
  ctx.fillText(movesText, leftX + leftMaxW - 20, movesY + 29, leftMaxW - 140);
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';

  // Bonus & secret achievement chips (wrapping rows)
  let chipX = leftX;
  let chipY = cardY + 404;
  const chipH = 40;
  const chipGap = 10;
  ctx.font = `800 17px ${font}`;
  for (const b of opts.bonuses) {
    const labelW = ctx.measureText(b.label).width;
    const cw = Math.min(leftMaxW, labelW + 30);
    if (chipX + cw > leftX + leftMaxW) {
      chipX = leftX;
      chipY += chipH + chipGap;
    }
    if (chipY + chipH > cardY + cardH - 46) break;

    if (b.secret) {
      ctx.save();
      ctx.shadowColor = 'rgba(245, 158, 11, 0.5)';
      ctx.shadowBlur = 12;
      drawRoundRect(ctx, chipX, chipY, cw, chipH, 20);
      const sGrad = ctx.createLinearGradient(chipX, chipY, chipX + cw, chipY + chipH);
      sGrad.addColorStop(0, '#fef08a');
      sGrad.addColorStop(0.52, '#facc15');
      sGrad.addColorStop(1, '#f59e0b');
      ctx.fillStyle = sGrad;
      ctx.fill();
      ctx.restore();
      drawRoundRect(ctx, chipX, chipY, cw, chipH, 20);
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.85)';
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.fillStyle = '#78350f';
    } else {
      drawRoundRect(ctx, chipX, chipY, cw, chipH, 20);
      ctx.fillStyle = '#f1f5f9';
      ctx.fill();
      ctx.fillStyle = '#334155';
    }
    ctx.textBaseline = 'middle';
    ctx.fillText(b.label, chipX + 15, chipY + chipH / 2 + 1, cw - 24);
    ctx.textBaseline = 'top';
    chipX += cw + chipGap;
  }

  // Footer hashtag
  ctx.fillStyle = '#94a3b8';
  ctx.font = `700 17px ${font}`;
  ctx.fillText('#PlugEmAll', leftX, cardY + cardH - 42);

  return canvas.toDataURL('image/png');
}
