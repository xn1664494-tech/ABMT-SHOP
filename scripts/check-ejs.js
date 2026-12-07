const fs = require('fs');
const path = require('path');
const ejs = require('ejs');

const ROOT = path.resolve(__dirname, '..');
const VIEWS_DIR = path.join(ROOT, 'src', 'views');

function walk(dir) {
  const out = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...walk(full));
    else if (entry.isFile() && full.endsWith('.ejs')) out.push(full);
  }
  return out;
}

function lineFromError(err, file) {
  if (err && typeof err.line === 'number') return err.line;
  const msg = String((err && err.message) || err || '');
  const escaped = file.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const m = msg.match(new RegExp(escaped + ':(\\d+)'));
  if (m) return Number(m[1]);
  const m2 = msg.match(/line\s+(\d+)/i);
  if (m2) return Number(m2[1]);
  return null;
}

function main() {
  if (!fs.existsSync(VIEWS_DIR)) {
    console.error('Views directory not found:', VIEWS_DIR);
    process.exit(1);
  }
  const files = walk(VIEWS_DIR).sort();
  const errors = [];
  for (const file of files) {
    const rel = path.relative(ROOT, file).replace(/\\/g, '/');
    let content;
    try {
      content = fs.readFileSync(file, 'utf8');
    } catch (err) {
      errors.push({ file: rel, line: null, message: `Cannot read file: ${err.message}` });
      continue;
    }
    try {
      ejs.compile(content, { filename: file, compileDebug: true });
    } catch (err) {
      const line = lineFromError(err, file);
      const message = String((err && err.message) || err).replace(/\r?\n/g, ' ').trim();
      errors.push({ file: rel, line, message });
    }
  }

  if (errors.length === 0) {
    console.log(`check-ejs: OK (${files.length} files)`);
    return;
  }

  for (const e of errors) {
    const loc = e.line ? `${e.file}:${e.line}` : e.file;
    console.error(`EJS_ERROR ${loc} ${e.message}`);
  }
  console.error(`check-ejs: FAIL (${errors.length} error(s) in ${files.length} files)`);
  process.exit(1);
}

main();
