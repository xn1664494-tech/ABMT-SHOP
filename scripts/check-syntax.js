const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');

const ROOT = path.resolve(__dirname, '..');
const TARGET_DIRS = [path.join(ROOT, 'src'), path.join(ROOT, 'scripts')];

function walk(dir) {
  const out = [];
  if (!fs.existsSync(dir)) return out;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...walk(full));
    else if (entry.isFile() && full.endsWith('.js')) out.push(full);
  }
  return out;
}

function main() {
  const files = [];
  for (const dir of TARGET_DIRS) files.push(...walk(dir));
  files.sort();

  const errors = [];
  for (const file of files) {
    const rel = path.relative(ROOT, file).replace(/\\/g, '/');
    const res = spawnSync(process.execPath, ['--check', file], { encoding: 'utf8' });
    if (res.status !== 0) {
      const detail = String(res.stderr || res.stdout || '').trim().split(/\r?\n/).slice(0, 4).join(' | ');
      errors.push({ file: rel, message: detail || `exit ${res.status}` });
    }
  }

  if (errors.length === 0) {
    console.log(`check-syntax: OK (${files.length} files)`);
    return;
  }
  for (const err of errors) {
    console.error(`SYNTAX_ERROR ${err.file} ${err.message}`);
  }
  console.error(`check-syntax: FAIL (${errors.length} error(s) in ${files.length} files)`);
  process.exit(1);
}

main();
