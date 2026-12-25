import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const OUT_DIR = path.join(ROOT, 'public', 'daily');

function parseArgs(argv) {
  let start = null;
  let days = 7;
  let force = false;
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--start' && argv[i + 1]) {
      start = argv[++i];
    } else if (arg === '--days' && argv[i + 1]) {
      days = Math.max(1, Number(argv[++i]) || 7);
    } else if (arg === '--force') {
      force = true;
    }
  }
  return { start, days, force };
}

async function exists(p) {
  try {
    await fs.access(p);
    return true;
  } catch {
    return false;
  }
}

async function main() {
  const { start, days, force } = parseArgs(process.argv.slice(2));
  await fs.mkdir(OUT_DIR, { recursive: true });

  const server = await createServer({
    root: ROOT,
    server: { middlewareMode: true },
    logLevel: 'error',
  });

  try {
    const { ARCHETYPE_LIST, generateDailyStage, getTodayDateKey, shiftDateKey } = await server.ssrLoadModule(
      '/src/core/stageGenerator.ts'
    );
    const startKey = start ?? getTodayDateKey();
    console.log(`Generating ${days} daily stage(s) starting from ${startKey} -> public/daily/`);

    // Cycle through all 5 Daily-exclusive archetypes so consecutive days NEVER share the same strip shape
    const baseEpochDays = Math.floor(Date.parse(`${startKey}T00:00:00Z`) / 86_400_000);
    for (let i = 0; i < days; i++) {
      const dateKey = shiftDateKey(startKey, i);
      const filePath = path.join(OUT_DIR, `${dateKey}.json`);
      if (!force && (await exists(filePath))) {
        console.log(`  skip ${dateKey} (already exists)`);
        continue;
      }
      const arch = ARCHETYPE_LIST[((baseEpochDays + i) % ARCHETYPE_LIST.length + ARCHETYPE_LIST.length) % ARCHETYPE_LIST.length];
      const t0 = performance.now();
      const result = generateDailyStage(dateKey, arch);
      const ms = (performance.now() - t0).toFixed(1);
      await fs.writeFile(filePath, `${JSON.stringify(result)}\n`, 'utf8');
      console.log(
        `  wrote ${dateKey}.json [${result.archetype}] pat=${result.patterns} rate=${(result.solutionRate * 100).toFixed(2)}% (${ms}ms)`
      );
    }

    // Rebuild index.json manifest from all committed YYYY-MM-DD.json files
    const entries = await fs.readdir(OUT_DIR);
    const manifest = [];
    for (const name of entries.sort()) {
      if (!/^\d{4}-\d{2}-\d{2}\.json$/.test(name)) continue;
      const raw = await fs.readFile(path.join(OUT_DIR, name), 'utf8');
      const data = JSON.parse(raw);
      manifest.push({
        dateKey: data.dateKey,
        archetype: data.archetype,
        patterns: data.patterns,
        solutionRate: data.solutionRate,
      });
    }
    await fs.writeFile(
      path.join(OUT_DIR, 'index.json'),
      `${JSON.stringify({ updatedAt: new Date().toISOString(), entries: manifest })}\n`,
      'utf8'
    );
    console.log(`Updated public/daily/index.json (${manifest.length} date(s)).`);
  } finally {
    await server.close();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
