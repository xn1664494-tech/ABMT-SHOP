const fs = require('fs');
const path = require('path');

const PUBLIC_DIR = path.join(__dirname, '..', 'public');
const cache = new Map();

function assetVersion(relPath) {
  const key = String(relPath || '');
  if (cache.has(key)) return cache.get(key);
  const clean = key.split('?')[0].replace(/^\/+/, '');
  const filePath = path.join(PUBLIC_DIR, clean);
  let ver = '';
  try {
    const stat = fs.statSync(filePath);
    ver = String(Math.floor(stat.mtimeMs));
  } catch (_err) {
    ver = String(Date.now());
  }
  cache.set(key, ver);
  return ver;
}

function assetUrl(urlPath) {
  if (!urlPath || typeof urlPath !== 'string') return urlPath;
  // Only version local static assets (css/js/images/fonts served by express.static).
  if (/^https?:\/\//i.test(urlPath) || urlPath.startsWith('//') || urlPath.startsWith('data:')) return urlPath;
  const qIndex = urlPath.indexOf('?');
  const base = qIndex >= 0 ? urlPath.slice(0, qIndex) : urlPath;
  const existing = qIndex >= 0 ? urlPath.slice(qIndex + 1) : '';
  const ver = assetVersion(base);
  const params = new URLSearchParams(existing);
  params.set('v', ver);
  return base + '?' + params.toString();
}

module.exports = { assetUrl, assetVersion };
