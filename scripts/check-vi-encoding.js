/**
 * Kiểm tra lỗi encoding tiếng Việt trong src/, test/ và tests/:
 * - UTF-8 BOM (cảnh báo, không chặn)
 * - U+FFFD - ký tự thay thế (chặn)
 * - '?' bị thay cho ký tự có dấu, vd "m?t kh?u" (chặn)
 *
 * Cách dùng: node scripts/check-vi-encoding.js
 */
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..');
const SCAN_DIRS = ['src', 'test', 'tests'];
const TEXT_EXT = new Set(['.js', '.ejs', '.css', '.html', '.json', '.md']);
const IGNORE_FILE_RE = /\.min\.(js|css)$/i;
const LETTER = /[A-Za-zÀ-ỹ]/;
// Từ tiếng Anh dùng '?' như regex tuỳ chọn: jpe?g, woff2?, webp?, ...
const REGEX_WORD = /^(?:jpe?g|webp?|woff2?|avif?|tiff?)$/i;

const walk = (dir, out = []) => {
  if (!fs.existsSync(dir)) return out;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name !== 'node_modules' && entry.name !== '.git' && entry.name !== 'uploads') {
        walk(full, out);
      }
    } else if (TEXT_EXT.has(path.extname(entry.name).toLowerCase()) && !IGNORE_FILE_RE.test(entry.name)) {
      out.push(full);
    }
  }
  return out;
};

// '?' của query string: /login?next=..., ?tab=orders
const isQueryString = (line, index) => {
  const after = line.slice(index + 1);
  const before = line.slice(0, index);
  return /^[A-Za-z0-9_%.-]+=/.test(after) || /[?&][A-Za-z0-9_%.-]*$/.test(before);
};

// '?' là toán tử JS: ?. , ?? (nullish), ternary có khoảng trắng hai bên.
const isJsOperator = (line, index) => {
  const prev = line[index - 1] || '';
  const next = line[index + 1] || '';
  if (next === '.') return true;
  if (next === '?' && !LETTER.test(line[index + 2] || '')) return true;
  return /\s/.test(prev) && /\s/.test(next) && line.slice(index + 1).includes(':');
};

// '?' là regex tuỳ chọn: (foo)?, [^/]?, a*, \/?, jpe?g, woff2?
const isRegexOptional = (line, index) => {
  const prev = line[index - 1] || '';
  const next = line[index + 1] || '';
  if ('/|)$*'.includes(next) || /[)\]|*]/.test(prev)) return true;
  const head = (line.slice(0, index).match(/[A-Za-z0-9]+$/) || [''])[0];
  const tail = (line.slice(index + 1).match(/^[A-Za-z0-9]+/) || [''])[0];
  return REGEX_WORD.test(head + tail);
};

// Dấu hiệu mất dấu: '?' nằm giữa hai chữ cái ("m?t") hoặc "??" + chữ cái ("??t").
const isCorrupt = (line, index) => {
  const prev = line[index - 1] || '';
  const next = line[index + 1] || '';
  if (next === '?' && LETTER.test(line[index + 2] || '')) return true;
  return LETTER.test(prev) && LETTER.test(next);
};

const scanFile = (file) => {
  const buf = fs.readFileSync(file);
  const rel = path.relative(ROOT, file).replace(/\\/g, '/');
  const issues = [];

  if (buf.length >= 3 && buf[0] === 0xef && buf[1] === 0xbb && buf[2] === 0xbf) {
    issues.push({ line: 1, col: 1, type: 'BOM', text: 'UTF-8 BOM' });
  }

  const lines = buf.toString('utf8').split(/\r?\n/);
  lines.forEach((line, i) => {
    let col = line.indexOf('\uFFFD');
    while (col !== -1) {
      issues.push({ line: i + 1, col: col + 1, type: 'FFFD', text: line.trim().slice(0, 160) });
      col = line.indexOf('\uFFFD', col + 1);
    }

    for (let j = 0; j < line.length; j += 1) {
      if (line[j] !== '?') continue;
      if (isQueryString(line, j) || isJsOperator(line, j) || isRegexOptional(line, j)) continue;
      if (!isCorrupt(line, j)) continue;
      issues.push({ line: i + 1, col: j + 1, type: 'QUESTION_MARK', text: line.trim().slice(0, 160) });
    }
  });

  return { file: rel, issues };
};

const files = SCAN_DIRS.flatMap((dir) => walk(path.join(ROOT, dir))).sort();
const results = files.map(scanFile).filter((r) => r.issues.length > 0);
const count = (type) => results.reduce((n, r) => n + r.issues.filter((i) => i.type === type).length, 0);
const bom = count('BOM');
const fffd = count('FFFD');
const questionMarks = count('QUESTION_MARK');

if (!results.length) {
  console.log('[check:encoding] OK - khong thay BOM/FFFD/dau ? bat thuong trong src/ va test/.');
  process.exit(0);
}

console.log(`[check:encoding] Found ${bom + fffd + questionMarks} issue(s): BOM=${bom}, FFFD=${fffd}, QUESTION_MARK=${questionMarks}`);
for (const result of results) {
  for (const issue of result.issues) {
    console.log(`- ${result.file}:${issue.line}:${issue.col} [${issue.type}] ${issue.text}`);
  }
}

// Secret/code hỏng thì phải chặn; BOM chỉ cảnh báo.
if (fffd + questionMarks > 0) process.exit(1);
console.log('[check:encoding] Only BOM warnings found (non-blocking).');
