const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');

const { check } = require('../scripts/check-js-undeclared');

function makeTempDir() {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'check-js-scope-'));
}

function writeFile(dir, name, content) {
  const file = path.join(dir, name);
  fs.writeFileSync(file, content, 'utf8');
  return file;
}

test('check-js-scope: chap nhan file khai bao day du (var/let/const/function/param)', () => {
  const dir = makeTempDir();
  try {
    writeFile(dir, 'ok.js', [
      "'use strict';",
      'var a = 1;',
      'let b = 2;',
      'const c = 3;',
      'function fn(param) { param = param + 1; return param; }',
      'fn(a);',
      'b += c;',
      'for (var i = 0; i < 1; i += 1) { a = a + i; }',
      'window.foo = 1;',
      'document.title = String(a + b);',
    ].join('\n'));

    const result = check([dir]);
    assert.equal(result.problems.length, 0, JSON.stringify(result.problems));
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('check-js-scope: bat loi gan vao bien chua khai bao va bao dung dong', () => {
  const dir = makeTempDir();
  try {
    writeFile(dir, 'broken.js', [
      "'use strict';",
      'var declared = null;',
      'declared = 1;',
      'missing = 2;',
      'declared += missing;',
    ].join('\n'));

    const result = check([dir]);
    const target = result.problems.find((problem) => problem.name === 'missing');
    assert.ok(target, 'phai bao loi cho bien "missing"');
    assert.equal(target.line, 4);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('check-js-scope: bo qua bien global hop le (window/document/fetch)', () => {
  const dir = makeTempDir();
  try {
    writeFile(dir, 'globals.js', [
      "'use strict';",
      'window.ABMT = {};',
      'document.body.className = "x";',
      'location.href = "/";',
      'fetch("/api").then(function (res) { return res.json(); });',
    ].join('\n'));

    const result = check([dir]);
    assert.equal(result.problems.length, 0, JSON.stringify(result.problems));
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('check-js-scope: file hien tai trong src/public/js sach', () => {
  const { problems } = check();
  assert.equal(problems.length, 0, JSON.stringify(problems.slice(0, 5)));
});
