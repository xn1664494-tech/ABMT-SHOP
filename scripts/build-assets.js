/**
 * T7-3-1: minify CSS/JS tinh bang esbuild (khong bundle, khong doi ten goc).
 *
 * - Dev van dung file goc: /css/app.css, /js/form-draft.js.
 * - Ban minify duoc ghi canh file goc voi hau to .min: app.min.css, form-draft.min.js.
 * - O production, viewEngine se uu tien ban .min neu ton tai (xem src/config/viewEngine.js),
 *   nen KHONG phai sua view nao.
 *
 * Chay: npm run build:assets
 */
'use strict';

const fs = require('fs');
const path = require('path');
const esbuild = require('esbuild');

const PUBLIC_DIR = path.join(__dirname, '..', 'src', 'public');
const TARGETS = [
  { dir: path.join(PUBLIC_DIR, 'css'), ext: '.css', loader: 'css' },
  { dir: path.join(PUBLIC_DIR, 'js'), ext: '.js', loader: 'js' },
];

function listFiles(dir, ext) {
  if (!fs.existsSync(dir)) return [];
  return fs
    .readdirSync(dir, { withFileTypes: true })
    .filter((e) => e.isFile() && e.name.endsWith(ext) && !e.name.endsWith('.min' + ext))
    .map((e) => path.join(dir, e.name))
    .sort();
}

function kb(n) {
  return (n / 1024).toFixed(1) + ' KB';
}

function main() {
  const rows = [];
  for (const target of TARGETS) {
    for (const file of listFiles(target.dir, target.ext)) {
      const source = fs.readFileSync(file, 'utf8');
      const result = esbuild.transformSync(source, {
        loader: target.loader,
        minify: true,
        legalComments: 'none',
      });
      const outFile = file.replace(new RegExp('\\' + target.ext + '$'), '.min' + target.ext);
      fs.writeFileSync(outFile, result.code);
      rows.push({
        file: path.relative(path.join(__dirname, '..'), file).split(path.sep).join('/'),
        before: Buffer.byteLength(source),
        after: Buffer.byteLength(result.code),
      });
    }
  }

  let totalBefore = 0;
  let totalAfter = 0;
  for (const r of rows) {
    totalBefore += r.before;
    totalAfter += r.after;
    console.log(r.file + ' | ' + kb(r.before) + ' -> ' + kb(r.after));
  }
  console.log('---');
  console.log('Tong: ' + kb(totalBefore) + ' -> ' + kb(totalAfter) + ' (' + rows.length + ' file)');
  if (!rows.length) console.log('Khong co file nao de minify.');
}

main();
