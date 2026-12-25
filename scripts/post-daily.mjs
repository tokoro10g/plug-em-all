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
  return { dateKey: dateKey || getJstDateKey(), dryRun };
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

async function postToBluesky({ text, url }) {
  const identifier = process.env.BSKY_HANDLE;
  const password = process.env.BSKY_APP_PASSWORD;
  if (!identifier || !password) {
    console.log('Skipping Bluesky: BSKY_HANDLE / BSKY_APP_PASSWORD not set.');
    return;
  }
  const sessionRes = await fetch('https://bsky.social/xrpc/com.atproto.server.createSession', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ identifier, password }),
  });
  if (!sessionRes.ok) {
    throw new Error(`Bluesky createSession failed: ${sessionRes.status} ${await sessionRes.text()}`);
  }
  const session = await sessionRes.json();

  // Compute UTF-8 byte offsets for clickable link + hashtag facets
  const encoder = new TextEncoder();
  const fullBytes = encoder.encode(text);
  const urlBytes = encoder.encode(url);
  const urlStart = text.indexOf(url);
  const facets = [];
  if (urlStart >= 0) {
    const byteStart = encoder.encode(text.slice(0, urlStart)).byteLength;
    facets.push({
      index: { byteStart, byteEnd: byteStart + urlBytes.byteLength },
      features: [{ $type: 'app.bsky.richtext.facet#link', uri: url }],
    });
  }
  for (const tag of ['PlugEmAll', '全部挿したい']) {
    const needle = `#${tag}`;
    const idx = text.indexOf(needle);
    if (idx >= 0) {
      const byteStart = encoder.encode(text.slice(0, idx)).byteLength;
      const byteEnd = byteStart + encoder.encode(needle).byteLength;
      if (byteEnd <= fullBytes.byteLength) {
        facets.push({
          index: { byteStart, byteEnd },
          features: [{ $type: 'app.bsky.richtext.facet#tag', tag }],
        });
      }
    }
  }

  const recordRes = await fetch('https://bsky.social/xrpc/com.atproto.repo.createRecord', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${session.accessJwt}`,
    },
    body: JSON.stringify({
      repo: session.did,
      collection: 'app.bsky.feed.post',
      record: {
        $type: 'app.bsky.feed.post',
        text,
        createdAt: new Date().toISOString(),
        langs: ['ja', 'en'],
        facets,
      },
    }),
  });
  if (!recordRes.ok) {
    throw new Error(`Bluesky createRecord failed: ${recordRes.status} ${await recordRes.text()}`);
  }
  console.log('Bluesky post published successfully.');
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
    console.log('Dry run enabled; skipping external requests.');
    return;
  }

  await postToIfttt({ text, url, difficulty });
  await postToBluesky({ text, url });
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
