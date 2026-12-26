// Captures the daily board from the live site and overlays the app icon/title + date/difficulty.
// Usage: node scripts/daily-screenshot.mjs --date YYYY-MM-DD --difficulty "★★★☆☆ (7.1%)" --out daily-shot/2026-12-26.jpg [--base URL]
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright';

const SITE_URL = 'https://tokoro10g.github.io/plug-em-all/';

function arg(name, fallback = '') {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 && process.argv[i + 1] ? process.argv[i + 1] : fallback;
}

const dateKey = arg('date');
const difficulty = arg('difficulty');
const out = arg('out', `daily-shot/${dateKey}.jpg`);
const base = arg('base', SITE_URL);
if (!/^\d{4}-\d{2}-\d{2}$/.test(dateKey)) throw new Error('--date YYYY-MM-DD is required');

const iconB64 = fs.readFileSync(path.resolve('public/x-icon.png')).toString('base64');

const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
try {
  const page = await browser.newPage({ viewport: { width: 1200, height: 675 }, deviceScaleFactor: 1 });
  page.on('pageerror', (e) => console.warn('pageerror:', e.message));
  await page.goto(`${base}#d=${dateKey}`, { waitUntil: 'networkidle' });
  await page.click('#btn-shared-gate-play', { timeout: 30000 });
  // Wait for the daily JSON fetch + countdown to finish (HUD shown, countdown hidden), then let the camera settle\n  await page.waitForFunction(\n    () =>\n      !document.getElementById('hud-top')?.classList.contains('hidden') &&\n      document.getElementById('countdown-overlay')?.classList.contains('hidden'),\n    undefined,\n    { timeout: 60000 }\n  );\n  await page.waitForTimeout(1500);

  await page.evaluate(
    ({ iconB64, dateKey, difficulty }) => {
      // Hide every UI layer except the 3D viewport
      const style = document.createElement('style');
      style.textContent = `
        .game-frame > *:not(#viewport) { display: none !important; }
        .game-frame::before, .game-frame::after, #viewport::before, #viewport::after { display: none !important; }
        #viewport, #viewport canvas { box-shadow: none !important; filter: none !important; }
        #viewport { position: fixed !important; left: 0 !important; top: 0 !important; width: 800px !important; height: 100vh !important; }
        .ogp-fade { position: fixed; inset: 0; z-index: 99999; pointer-events: none;
          background: linear-gradient(90deg, transparent 800px, #f4f0e4 800px);
          font-family: 'M PLUS Rounded 1c', sans-serif; color: #0f172a; }
        .ogp-box { position: absolute; right: 20px; top: 0; bottom: 0; width: 360px; display: flex;
          flex-direction: column; align-items: center; justify-content: center; text-align: center; gap: 6px; }
        .ogp-box img { width: 150px; height: 150px; border-radius: 32px; box-shadow: 0 8px 24px rgba(0,0,0,.18); }
        .ogp-title { font-size: 40px; font-weight: 800; margin-top: 12px; }
        .ogp-sub { font-size: 28px; font-weight: 700; }
        .ogp-date { font-size: 34px; font-weight: 800; margin-top: 18px; padding: 4px 18px; border-radius: 999px; background: #0f172a; color: #fff; }
        .ogp-diff { white-space: nowrap; font-size: 26px; font-weight: 800; color: #d97706; margin-top: 6px; }
      `;
      document.head.appendChild(style);
      const el = document.createElement('div');
      el.className = 'ogp-fade';
      el.innerHTML = `<div class="ogp-box">
        <img src="data:image/png;base64,${iconB64}" alt="" />
        <div class="ogp-title">PLUG ’EM ALL ⚡</div>
        <div class="ogp-sub">全部挿したい！</div>
        <div class="ogp-date">📅 ${dateKey}</div>
        <div class="ogp-diff">Difficulty ${difficulty}</div>
      </div>`;
      document.body.appendChild(el);
    },
    { iconB64, dateKey, difficulty }
  );
  await page.waitForTimeout(500);
  fs.mkdirSync(path.dirname(path.resolve(out)), { recursive: true });
  await page.screenshot({ path: out, type: 'jpeg', quality: 88 });
  console.log(`Saved ${out}`);
} finally {
  await browser.close();
}
