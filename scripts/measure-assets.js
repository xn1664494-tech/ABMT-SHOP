/**
 * T7-3-1: do kich thuoc va header cua asset tinh.
 *
 * Voi moi file trong src/public (css, js, font, anh):
 *  - bytes goc (tren dia)
 *  - bytes thuc nhan khi gui Accept-Encoding: gzip
 *  - header Content-Encoding
 *  - header Cache-Control
 *
 * Script tu khoi dong app tren cong ngau nhien (khong can MongoDB), gui request
 * HTTP that bang module http de KHONG tu giai nen gzip.
 *
 * Cach dung:
 *   npm run measure:assets
 *   npm run measure:assets -- --out docs/reports/artifacts/T7-3-1/after.json
 */
'use strict';

const fs = require('fs');
const http = require('http');
const path = require('path');

const PUBLIC_DIR = path.join(__dirname, '..', 'src', 'public');

function parseArgs(argv) {
  const args = { out: null };
  for (let i = 0; i < argv.length; i += 1) {
    if (argv[i] === '--out') args.out = argv[i + 1];
  }
  return args;
}

function walk(dir) {
  const out = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...walk(full));
    else out.push(full);
  }
  return out;
}

const TYPE_BY_EXT = {
  '.css': 'css',
  '.js': 'js',
  '.woff2': 'font',
  '.woff': 'font',
  '.ttf': 'font',
  '.eot': 'font',
  '.svg': 'image',
  '.png': 'image',
  '.jpg': 'image',
  '.jpeg': 'image',
  '.gif': 'image',
  '.webp': 'image',
};

function listAssets() {
  return walk(PUBLIC_DIR)
    .filter((file) => !/\.min\.(css|js)$/.test(file))
    .map((file) => {
      const ext = path.extname(file).toLowerCase();
      const type = TYPE_BY_EXT[ext];
      if (!type) return null;
      const rel = path.relative(PUBLIC_DIR, file).split(path.sep).join('/');
      return {
        file,
        path: '/' + rel,
        type,
        ext,
        originalBytes: fs.statSync(file).size,
      };
    })
    .filter(Boolean)
    .sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0));
}

function fetchAsset(port, assetPath) {
  const urlPath = assetPath.split('/').map(encodeURIComponent).join('/');
  return new Promise((resolve, reject) => {
    const req = http.get(
      { host: '127.0.0.1', port, path: urlPath, headers: { 'Accept-Encoding': 'gzip' } },
      (res) => {
        const chunks = [];
        res.on('data', (chunk) => chunks.push(chunk));
        res.on('end', () => {
          resolve({
            status: res.statusCode,
            responseBytes: Buffer.concat(chunks).length,
            contentEncoding: res.headers['content-encoding'] || null,
            cacheControl: res.headers['cache-control'] || null,
            contentType: res.headers['content-type'] || null,
            etag: res.headers.etag || null,
          });
        });
      }
    );
    req.on('error', reject);
  });
}

function formatBytes(n) {
  if (n < 1024) return n + ' B';
  if (n < 1024 * 1024) return (n / 1024).toFixed(1) + ' KB';
  return (n / (1024 * 1024)).toFixed(2) + ' MB';
}

function toMarkdown(result) {
  const lines = [];
  lines.push('# T7-3-1 - Do asset tinh');
  lines.push('');
  lines.push('- Thoi diem: ' + result.generatedAt);
  lines.push('- Accept-Encoding khi do: `gzip`');
  lines.push('- Ghi chu: "bytes gzip" la so byte thuc nhan (da qua HTTP, khong tu giai nen).');
  lines.push('- Chi tiet day du: `' + result.jsonPath.split(path.sep).join('/') + '`');
  lines.push('');
  for (const type of ['css', 'js', 'font', 'image']) {
    const rows = result.assets.filter((a) => a.type === type);
    if (!rows.length) continue;
    lines.push('## ' + type);
    lines.push('');
    lines.push('| Asset | Goc | Gzip | Content-Encoding | Cache-Control |');
    lines.push('| --- | ---: | ---: | --- | --- |');
    for (const a of rows) {
      lines.push(
        '| `' +
          a.path +
          '` | ' +
          formatBytes(a.originalBytes) +
          ' | ' +
          formatBytes(a.gzipResponseBytes) +
          ' | ' +
          (a.contentEncoding || '(khong co)') +
          ' | ' +
          (a.cacheControl || '(khong co)') +
          ' |'
      );
    }
    lines.push('');
  }
  return lines.join('\n');
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const outPath = args.out
    ? path.resolve(process.cwd(), args.out)
    : path.join(__dirname, '..', 'docs', 'reports', 'artifacts', 'T7-3-1', 'before.json');

  process.env.NODE_ENV = process.env.NODE_ENV || 'test';
  const app = require('../src/app');

  const server = await new Promise((resolve) => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s));
  });
  const port = server.address().port;

  const assets = listAssets();
  const results = [];
  try {
    for (const asset of assets) {
      const res = await fetchAsset(port, asset.path);
      results.push({
        path: asset.path,
        type: asset.type,
        originalBytes: asset.originalBytes,
        gzipResponseBytes: res.responseBytes,
        contentEncoding: res.contentEncoding,
        cacheControl: res.cacheControl,
        status: res.status,
        contentType: res.contentType,
        etag: res.etag,
      });
    }
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }

  const result = {
    generatedAt: new Date().toISOString(),
    acceptEncoding: 'gzip',
    nodeEnv: process.env.NODE_ENV,
    jsonPath: outPath,
    assets: results,
  };

  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  fs.writeFileSync(outPath, JSON.stringify(result, null, 2) + '\n');
  const mdPath = outPath.replace(/\.json$/, '.md');
  fs.writeFileSync(mdPath, toMarkdown(result) + '\n');

  // In bang ngan gon ra console.
  console.log('Da ghi: ' + outPath);
  console.log('Da ghi: ' + mdPath);
  for (const a of results) {
    console.log(
      a.path +
        ' | goc=' + a.originalBytes +
        ' B | gzip=' + a.gzipResponseBytes +
        ' B | encoding=' + (a.contentEncoding || '-') +
        ' | cache=' + (a.cacheControl || '-')
    );
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
