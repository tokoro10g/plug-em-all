import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { createServer } from 'vite';

const SITE_URL = 'https://tokoro10g.github.io/plug-em-all/';

function getJstDateKey(date = new Date()) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Tokyo',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(date);
  const y = parts.find((p) => p.type === 'year')?.value;
  const m = parts.find((p) => p.type === 'month')?.value;
  const d = parts.find((p) => p.type === 'day')?.value;
  return `${y}-${m}-${d}`;
}


function parseArgs(argv) {
  let dateKey = '';
  let dryRun = false;
  for (let i = 2; i < argv.length; i++) {
    if (argv[i] === '--date' && argv[i + 1]) {
      dateKey = argv[++i];
    } else if (argv[i] === '--dry-run') {
      dryRun = true;
    }
  }
  const resolvedDate = dateKey || getJstDateKey();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(resolvedDate)) {
    throw new Error(`Invalid --date format (expected YYYY-MM-DD): ${resolvedDate}`);
  }
  return { dateKey: resolvedDate, dryRun };
}

async function loadDifficulty() {
  // Share the star logic with the game (src/core/difficulty.ts) instead of duplicating it
  const server = await createServer({
    root: path.resolve('.'),
    server: { middlewareMode: true },
    appType: 'custom',
    logLevel: 'error',
    // SSR-only load: skip the client dep scan, which errors when the server closes right after
    optimizeDeps: { noDiscovery: true, include: [] },
  });
  try {
    return await server.ssrLoadModule('/src/core/difficulty.ts');
  } finally {
    await server.close();
  }
}

/** Screenshot the board, push it to `images/` on the `daily-data` branch, and return its raw URL. */
function buildAndPublishImage(dateKey, difficulty) {
  const out = path.resolve(`daily-shot/${dateKey}.jpg`);
  execFileSync(
    process.execPath,
    ['scripts/daily-screenshot.mjs', '--date', dateKey, '--difficulty', difficulty, '--out', out],
    { stdio: 'inherit' }
  );
  const repo = process.env.GITHUB_REPOSITORY;
  if (!repo) {
    console.log(`GITHUB_REPOSITORY not set; image saved locally only: ${out}`);
    return '';
  }
  const dir = path.resolve('daily-data-worktree');
  const git = (args, cwd = dir) => execFileSync('git', args, { cwd, stdio: 'inherit' });
  const remote = `https://x-access-token:${process.env.GITHUB_TOKEN}@github.com/${repo}.git`;
  fs.rmSync(dir, { recursive: true, force: true });
  fs.mkdirSync(dir);
  git(['init', '-q', '-b', 'daily-data']);
  git(['config', 'user.name', 'github-actions[bot]']);
  git(['config', 'user.email', '41898282+github-actions[bot]@users.noreply.github.com']);
  // Retry pull --rebase + push so overlapping runs cannot fail on a non-fast-forward
  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      git(['pull', '-q', '--rebase', remote, 'daily-data']);
    } catch {
      console.log('daily-data branch does not exist yet; creating it.');
    }
    fs.mkdirSync(path.join(dir, 'images'), { recursive: true });
    fs.copyFileSync(out, path.join(dir, 'images', `${dateKey}.jpg`));
    git(['add', 'images']);
    git(['commit', '-q', '-m', `Daily image ${dateKey}`, '--allow-empty']);
    try {
      git(['push', '-q', remote, 'daily-data']);
      break;
    } catch (err) {
      if (attempt === 3) throw err;
      console.warn('Push rejected; retrying...');
      try {
        git(['reset', '-q', '--hard', 'HEAD~1']);
      } catch {
        git(['update-ref', '-d', 'HEAD']); // first-ever commit has no parent
      }
    }
  }
  return `https://raw.githubusercontent.com/${repo}/daily-data/images/${dateKey}.jpg`;
}

async function postToIfttt({ text, url, imageUrl }) {
  const key = process.env.IFTTT_WEBHOOK_KEY;
  if (!key) {
    console.log('Skipping IFTTT: IFTTT_WEBHOOK_KEY is not set.');
    return;
  }
  const eventName = process.env.IFTTT_EVENT_NAME || 'plug_em_all_daily';
  const endpoint = `https://maker.ifttt.com/trigger/${encodeURIComponent(eventName)}/with/key/${encodeURIComponent(key)}`;
  const res = await fetch(endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      value1: text,
      value2: url,
      value3: imageUrl,
    }),
  });
  if (!res.ok) {
    throw new Error(`IFTTT webhook failed: ${res.status} ${await res.text()}`);
  }
  console.log(`IFTTT webhook triggered (${eventName}): ${res.status}`);
}

async function main() {
  const { dateKey, dryRun } = parseArgs(process.argv);
  const indexPath = path.resolve('public/daily/index.json');
  const manifest = JSON.parse(fs.readFileSync(indexPath, 'utf8'));
  const entry = manifest.entries.find((e) => e.dateKey === dateKey);
  if (!entry) {
    throw new Error(`No pre-generated daily entry found for JST date ${dateKey} in public/daily/index.json`);
  }

  const { formatDifficultyStars, solutionRateToStars } = await loadDifficulty();
  const stars = formatDifficultyStars(solutionRateToStars(entry.solutionRate));
  const pct = (entry.solutionRate * 100).toFixed(1);
  const difficulty = `${stars} (${pct}%)`;
  const url = `${SITE_URL}#d=${dateKey}`;
  const text = [
    `📅 Daily Challenge (${dateKey})`,
    '本日のデイリーチャレンジ',
    `Difficulty: ${difficulty}`,
    '',
    url,
    '',
    '#PlugEmAll #全部挿したい',
  ].join('\n');

  console.log('--- Daily SNS Post ---');
  console.log(text);
  console.log('----------------------');

  if (dryRun) {
    console.log('Dry run enabled; skipping live Pages check and external requests.');
    return;
  }

  // Verify the daily JSON is actually deployed on GitHub Pages before announcing its link
  const publishedJsonUrl = `${SITE_URL}daily/${dateKey}.json`;
  const checkRes = await fetch(publishedJsonUrl);
  if (!checkRes.ok) {
    throw new Error(`Daily JSON not yet live on Pages (${checkRes.status}): ${publishedJsonUrl}`);
  }

  let imageUrl = '';
  try {
    imageUrl = buildAndPublishImage(dateKey, difficulty);
  } catch (err) {
    console.warn('Image generation failed; posting text only:', err);
  }
  await postToIfttt({ text, url, imageUrl });
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
