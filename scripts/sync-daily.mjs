// Copies the daily challenge JSON from the `daily-data` branch into public/daily/.
// Only date-named files and index.json are taken, and each must parse as JSON.
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT_DIR = path.join(ROOT, 'public', 'daily');
const DAILY_FILE = /^public\/daily\/(\d{4}-\d{2}-\d{2}|index)\.json$/;

const git = (...args) =>
  execFileSync('git', args, { cwd: ROOT, encoding: 'utf8', maxBuffer: 16 * 1024 * 1024 });

git('fetch', '--quiet', 'origin', 'daily-data');
const files = git('ls-tree', '--name-only', 'FETCH_HEAD', 'public/daily/')
  .split('\n')
  .filter((name) => DAILY_FILE.test(name));
if (!files.includes('public/daily/index.json')) {
  throw new Error('daily-data branch has no public/daily/index.json');
}

fs.mkdirSync(OUT_DIR, { recursive: true });
for (const name of files) {
  const content = git('show', `FETCH_HEAD:${name}`);
  JSON.parse(content);
  fs.writeFileSync(path.join(ROOT, name), content);
}
console.log(`Synced ${files.length} file(s) from daily-data into public/daily/.`);
