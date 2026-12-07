const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const TARGETS = [
  { dir: path.join(ROOT, 'src', 'views'), exts: new Set(['.ejs']) },
  { dir: path.join(ROOT, 'src', 'public', 'js'), exts: new Set(['.js']) }
];

const EVENT_ATTR_RE = /\son[a-z]+\s*=\s*["']/i;
const JS_HREF_RE = /\bhref\s*=\s*["']\s*javascript\s*:/i;

function walk(dir, exts) {
  const out = [];
  if (!fs.existsSync(dir)) return out;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...walk(full, exts));
    else if (entry.isFile() && exts.has(path.extname(entry.name).toLowerCase())) out.push(full);
  }
  return out;
}

function findIssues(content, rel) {
  const issues = [];
  const lines = content.split(/\r?\n/);
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const lineNo = i + 1;
    if (EVENT_ATTR_RE.test(line)) {
      const match = line.match(/\son([a-z]+)\s*=/i);
      const name = match ? `on${match[1]}` : 'on*';
      issues.push({ file: rel, line: lineNo, message: `Inline event handler (${name}=) bị CSP chặn (script-src-attr 'none')` });
    }
    if (JS_HREF_RE.test(line)) {
      issues.push({ file: rel, line: lineNo, message: "href=\"javascript:\" bị cấm bởi CSP" });
    }
  }
  return issues;
}

function main() {
  const files = [];
  for (const target of TARGETS) {
    files.push(...walk(target.dir, target.exts));
  }
  files.sort();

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
    console.log(`check-csp-inline: OK (${files.length} files)`);
    return;
  }
  for (const issue of allIssues) {
    const loc = issue.line ? `${issue.file}:${issue.line}` : issue.file;
    console.error(`CSP_INLINE_ERROR ${loc} ${issue.message}`);
  }
  console.error(`check-csp-inline: FAIL (${allIssues.length} issue(s) in ${files.length} files)`);
  process.exit(1);
}

main();
