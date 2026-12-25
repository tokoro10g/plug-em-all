import fs from 'node:fs';
import path from 'node:path';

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

function solutionRateToStars(rate) {
  if (rate <= 0.02) return 5;
  if (rate <= 0.06) return 4;
  if (rate <= 0.14) return 3;
  if (rate <= 0.3) return 2;
  return 1;
}

function formatDifficultyStars(stars) {
  return '★'.repeat(stars) + '☆'.repeat(5 - stars);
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

async function postToIfttt({ text, url, difficulty }) {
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
      value3: difficulty,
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

  const stars = formatDifficultyStars(solutionRateToStars(entry.solutionRate));
  const pct = (entry.solutionRate * 100).toFixed(1);
  const difficulty = `${stars} (${pct}%)`;
  const url = `${SITE_URL}#d=${dateKey}`;
  const text = [
    `📅 Daily Challenge (${dateKey})`,
    '本日のデイリーチャレンジ',
    `Difficulty: ${difficulty}`,
    url,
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

  await postToIfttt({ text, url, difficulty });
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
