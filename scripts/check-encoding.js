const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const SRC_DIR = path.join(ROOT, 'src');
const EXTS = new Set(['.js', '.ejs', '.css', '.json']);

// Vietnamese letters (basic Latin + Vietnamese blocks) for context detection.
const VIETNAMESE_RE = /[À-ỹĂăÂâĐđÊêÔôƠơƯưáàảãạấầẩẫậắằẳẵặéèẻẽẹếềểễệíìỉĩịóòỏõọốồổỗộớờởỡợúùủũụứừửữựýỳỷỹỵ]/;

function walk(dir) {
  const out = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...walk(full));
    else if (entry.isFile() && EXTS.has(path.extname(entry.name).toLowerCase())) out.push(full);
  }
  return out;
}

function stripAllowed(line) {
  let s = line;
  // Strip URLs (http/https) to avoid flagging query strings inside them.
  s = s.replace(/https?:\/\/[^\s"'`<>)]+/g, ' ');
  // Strip common query-string fragments like ?tab=... ?id=... ?page=...
  s = s.replace(/\?[a-zA-Z_][a-zA-Z0-9_\-.]*(=[^"'`\s<>&]*)?/g, ' ');
  // Strip regex literals in a rough way: /.../flags (avoid matching // comments)
  s = s.replace(/(^|[=(:,\s!&|?])\/(?![/*])(?:\\.|[^\\/\n])+\/[gimsuyd]*/g, '$1 ');
  return s;
}

function hasVietnamese(text) {
  return VIETNAMESE_RE.test(text);
}

function isNullishCoalescing(line, index) {
  // JS nullish coalescing operator ?? or ??=
  // Flag as operator when it looks like " ?? " / "a ?? b" / ")??" etc.
  const before = line[index - 1] || '';
  const after = line[index + 2] || '';
  // If surrounded by whitespace/identifiers/brackets typical of expressions, treat as operator.
  const beforeOk = /[\w\s)\]'"]/.test(before);
  const afterOk = /[\w\s('"`{[!$]/.test(after) || after === '=';
  return beforeOk && afterOk;
}

function findIssues(content, rel) {
  const issues = [];
  const lines = content.split(/\r?\n/);
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const lineNo = i + 1;

    // 1) Replacement character U+FFFD
    if (line.includes('\uFFFD')) {
      issues.push({ file: rel, line: lineNo, message: 'Chứa ký tự U+FFFD (replacement character) - có thể bị hỏng mã hóa' });
      continue;
    }

    const cleaned = stripAllowed(line);
    const lineHasVietnamese = hasVietnamese(line);

    // 2) Literal "??" as broken Vietnamese (not nullish coalescing)
    let pos = 0;
    while (true) {
      const at = cleaned.indexOf('??', pos);
      if (at === -1) break;
      pos = at + 2;
      // Skip nullish coalescing / ??=
      if (isNullishCoalescing(cleaned, at)) continue;
      // If the line has Vietnamese context, flag it.
      if (lineHasVietnamese) {
        issues.push({ file: rel, line: lineNo, message: "Chuỗi có dấu '?' lặp trong ngữ cảnh tiếng Việt (có thể bị hỏng mã hóa)" });
        break;
      }
    }

    // 3) Vietnamese letter adjacent to '?' indicating broken character inside a Vietnamese word.
    // Example pattern: "Th?i" / "n?i" where ? replaced a Vietnamese char.
    // Be conservative: only flag when ? is between a Vietnamese char and another Vietnamese char/letter.
    if (lineHasVietnamese) {
      for (let j = 0; j < cleaned.length; j++) {
        if (cleaned[j] !== '?') continue;
        // skip ternary-like " ? " and query remnants already stripped
        const prev = cleaned[j - 1] || '';
        const next = cleaned[j + 1] || '';
        if (next === '?') continue; // handled above
        const prevIsVi = VIETNAMESE_RE.test(prev);
        const nextIsVi = VIETNAMESE_RE.test(next);
        const prevIsAsciiLetter = /[A-Za-z]/.test(prev);
        const nextIsAsciiLetter = /[A-Za-z]/.test(next);
        // Flag when a '?' sits between Vietnamese chars, or between a Vietnamese char and an ASCII letter
        // in a way that suggests a broken diacritic/letter (e.g. "th?ng", "n?i").
        if ((prevIsVi && (nextIsVi || nextIsAsciiLetter)) || ((prevIsAsciiLetter || prevIsVi) && nextIsVi)) {
          // Avoid ternary: "cond ? x : y" has spaces around ?
          if (prev === ' ' || next === ' ') continue;
          issues.push({ file: rel, line: lineNo, message: "Dấu '?' nằm giữa ký tự chữ trong ngữ cảnh tiếng Việt (có thể bị hỏng mã hóa)" });
          break;
        }
      }
    }
  }
  return issues;
}

function main() {
  if (!fs.existsSync(SRC_DIR)) {
    console.error('src directory not found:', SRC_DIR);
    process.exit(1);
  }
  const files = walk(SRC_DIR).sort();
  const allIssues = [];
  for (const file of files) {
    const rel = path.relative(ROOT, file).replace(/\\/g, '/');
    let content;
    try {
      content = fs.readFileSync(file, 'utf8');
    } catch (err) {
      allIssues.push({ file: rel, line: null, message: `Cannot read file: ${err.message}` });
      continue;
    }
    allIssues.push(...findIssues(content, rel));
  }

  if (allIssues.length === 0) {
    console.log(`check-encoding: OK (${files.length} files)`);
    return;
  }

  for (const issue of allIssues) {
    const loc = issue.line ? `${issue.file}:${issue.line}` : issue.file;
    console.error(`ENCODING_ERROR ${loc} ${issue.message}`);
  }
  console.error(`check-encoding: FAIL (${allIssues.length} issue(s) in ${files.length} files)`);
  process.exit(1);
}

main();
