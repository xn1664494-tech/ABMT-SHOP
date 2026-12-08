const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..');
const SCAN_DIRS = ['src', 'test'];
const TEXT_EXT = new Set(['.js', '.ejs', '.css', '.html', '.json', '.md']);
const IGNORE_FILE_RE = /\.min\.(js|css)$/i;

function walk(dir, out = []) {
  if (!fs.existsSync(dir)) return out;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === 'node_modules' || entry.name === '.git' || entry.name === 'uploads') continue;
      walk(full, out);
    } else if (TEXT_EXT.has(path.extname(entry.name).toLowerCase()) && !IGNORE_FILE_RE.test(entry.name)) {
      out.push(full);
    }
  }
  return out;
}

function isUrlQueryContext(line, index) {
  const before = line.slice(0, index);
  const after = line.slice(index + 1);
  // ignore URL/query patterns like ?tab=, ?next=, ?page=
  if (/[?&][A-Za-z0-9_-]*$/.test(before)) return true;
  if (/https?:\/\/\S*$/.test(before)) return true;
  // ? followed by query key= (e.g. ?tab=orders, ?q=khong-ton-tai)
  if (/^[A-Za-z0-9_-]+=/.test(after)) return true;
  // inside quoted URL/path string containing /
  if (/['"`][^'"`]*\/[^'"`]*$/.test(before)) return true;
  return false;
}

function isTernaryOrJsOperator(line, index) {
  const next = line[index + 1] || '';
  const prev = line[index - 1] || '';
  if (next === '?' || prev === '?') return true; // ??
  if (next === '.') return true; // ?.
  // ternary: likely " ... ? expr : expr" (JS source)
  // Heuristic: if there is a ':' after this '?' on the same line and the line looks like code, skip.
  const after = line.slice(index + 1);
  if (/^\s*[A-Za-z0-9_$'"\(`\[{!]/.test(after) && /[^:]:[^:]/.test(after)) return true;
  return false;
}

function isRegexLike(line, index) {
  // very rough: skip if inside /...?/ looking pattern
  const before = line.slice(0, index);
  const after = line.slice(index + 1);
  if (/\/[^\/]*$/.test(before) && /^[^\/]*\//.test(after)) return true;
  return false;
}

function scanFile(file) {
  const buf = fs.readFileSync(file);
  const rel = path.relative(ROOT, file).replace(/\\/g, '/');
  const issues = [];
  const hasBOM = buf.length >= 3 && buf[0] === 0xef && buf[1] === 0xbb && buf[2] === 0xbf;
  if (hasBOM) issues.push({ line: 1, col: 1, type: 'BOM', text: 'UTF-8 BOM' });

  const content = buf.toString('utf8');
  if (content.includes('\uFFFD')) {
    const lines = content.split(/\r?\n/);
    lines.forEach((l, i) => {
      let col = l.indexOf('\uFFFD');
      while (col !== -1) {
        issues.push({ line: i + 1, col: col + 1, type: 'FFFD', text: l.trim().slice(0, 140) });
        col = l.indexOf('\uFFFD', col + 1);
      }
    });
  }

  const lines = content.split(/\r?\n/);
  lines.forEach((line, i) => {
    for (let j = 0; j < line.length; j++) {
      if (line[j] !== '?') continue;
      const prev = line[j - 1] || '';
      const next = line[j + 1] || '';
      const prevIsLetter = /\p{L}/u.test(prev);
      const nextIsLetter = /\p{L}/u.test(next);
      const nextIsQuestion = next === '?';
      if (!prevIsLetter) continue;
      if (!(nextIsLetter || nextIsQuestion || (next === ' ' && /\p{L}/u.test(line[j + 2] || '')))) continue;
      if (isUrlQueryContext(line, j)) continue;
      if (isTernaryOrJsOperator(line, j)) continue;
      if (isRegexLike(line, j)) continue;

      // Likely real sentence/question punctuation: "này? Sản", "không? Hành" (space + capital letter) or end quote.
      if (next === ' ' && /\p{Lu}/u.test(line[j + 2] || '')) continue;
      if ((next === "'" || next === '"' || next === '`' || next === ')' || next === '<') && prevIsLetter) continue;

      // Corruption heuristic: ? inside a word (letter?letter), repeated ??, or ? before lowercase letter.
      const looksCorrupt = nextIsQuestion || (nextIsLetter && /\p{Ll}/u.test(next)) || (nextIsLetter && /\p{Ll}/u.test(prev)) || (next === ' ' && /\p{Ll}/u.test(line[j + 2] || ''));
      if (!looksCorrupt) continue;

      // Skip likely English question marks in code comments (e.g. "threshold? tricky;")
      const trimmed = line.trim();
      if ((trimmed.startsWith('//') || trimmed.startsWith('*') || trimmed.startsWith('/*')) && !nextIsQuestion && !(/[À-ỹ]/.test(line))) continue;

      issues.push({ line: i + 1, col: j + 1, type: 'QUESTION_MARK', text: line.trim().slice(0, 160) });
    }
  });

  return { file: rel, issues };
}

function main() {
  const files = SCAN_DIRS.flatMap((d) => walk(path.join(ROOT, d))).sort();
  const results = files.map(scanFile).filter((r) => r.issues.length > 0);
  const total = results.reduce((n, r) => n + r.issues.length, 0);
  const bom = results.reduce((n, r) => n + r.issues.filter((i) => i.type === 'BOM').length, 0);
  const fffd = results.reduce((n, r) => n + r.issues.filter((i) => i.type === 'FFFD').length, 0);
  const q = results.reduce((n, r) => n + r.issues.filter((i) => i.type === 'QUESTION_MARK').length, 0);

  if (results.length === 0) {
    console.log('[check:encoding] OK - no BOM/FFFD/suspicious question marks found in src/ and test/.');
    process.exit(0);
  }

  console.log(`[check:encoding] Found ${total} issue(s): BOM=${bom}, FFFD=${fffd}, QUESTION_MARK=${q}`);
  for (const r of results) {
    for (const issue of r.issues) {
      console.log(`- ${r.file}:${issue.line}:${issue.col} [${issue.type}] ${issue.text}`);
    }
  }
  console.log('[check:encoding] Review QUESTION_MARK hits manually; some may be false positives (ternary/regex/URL).');

  // Fail on likely corruption (FFFD or suspicious question marks). BOM is reported but non-blocking.
  const blocking = fffd + q;
  if (blocking > 0) process.exit(1);
  console.log('[check:encoding] Only BOM warnings found (non-blocking).');
  process.exit(0);
}

main();
