const BASE_URL = (process.env.BASE_URL || 'http://localhost:3000').replace(/\/+$/, '');
const extraChecks = require('./smoke-checks');

const PAGES = ['/', '/catalog', '/login', '/register', '/cart'];
const CRAWL_SOURCES = ['/', '/catalog']; // product page is added after discovery
const SKIP_LINK_PREFIXES = ['/logout'];
const SKIP_LINK_EXACT = new Set(['/logout']);

function normalizePath(input) {
  if (!input) return null;
  if (input.startsWith('#')) return null;
  if (/^(mailto:|tel:|javascript:|data:)/i.test(input)) return null;
  let url;
  try {
    url = new URL(input, BASE_URL);
  } catch {
    return null;
  }
  const base = new URL(BASE_URL);
  if (url.origin !== base.origin) return null;
  const path = url.pathname + (url.search || '');
  if (!path.startsWith('/')) return null;
  if (path.startsWith('//')) return null;
  return path;
}

function extractInternalLinks(html) {
  const links = new Set();
  const re = /<a\b[^>]*\bhref\s*=\s*(["'])(.*?)\1/gi;
  let m;
  while ((m = re.exec(html))) {
    const raw = (m[2] || '').trim();
    if (!raw || raw === '#' || raw.startsWith('#')) continue;
    const path = normalizePath(raw);
    if (!path) continue;
    if (SKIP_LINK_EXACT.has(path)) continue;
    if (SKIP_LINK_PREFIXES.some((p) => path === p || path.startsWith(p + '?'))) continue;
    links.add(path);
  }
  return [...links];
}

function extractProductSlugFromCatalog(html) {
  // Look for /products/<slug> links
  const re = /\bhref\s*=\s*(["'])(\/products\/[a-z0-9\-_%]+)\1/i;
  const m = html.match(re);
  return m ? m[2] : null;
}

async function fetchPage(path) {
  const url = BASE_URL + path;
  const res = await fetch(url, {
    redirect: 'manual',
    headers: { 'User-Agent': 'abmt-smoke-test/1.0' },
    signal: AbortSignal.timeout(15000)
  });
  const contentType = res.headers.get('content-type') || '';
  let body = '';
  if (contentType.includes('text/html') || contentType.includes('text/plain') || contentType.includes('json')) {
    body = await res.text();
  } else {
    // consume small body
    body = await res.text().catch(() => '');
  }
  return { status: res.status, headers: res.headers, body, contentType, url };
}

function runExtraChecks(html, path) {
  const failures = [];
  for (const check of extraChecks) {
    const applies = check.pages === 'all' || (Array.isArray(check.pages) && check.pages.includes(path));
    if (!applies) continue;
    let result;
    try {
      result = check.test(html, path);
    } catch (err) {
      failures.push({ name: check.name, message: `check threw: ${err.message}` });
      continue;
    }
    const ok = typeof result === 'boolean' ? result : !!(result && result.ok);
    const message = typeof result === 'object' && result && result.message ? result.message : '';
    if (!ok) failures.push({ name: check.name, message: message || 'failed' });
  }
  return failures;
}

function checkPageHtml(path, status, body) {
  const failures = [];
  if (status >= 500) failures.push(`status ${status} >= 500`);
  if (body.includes('Lỗi 500')) failures.push('contains "Lỗi 500"');
  if (body.includes('is not defined')) failures.push('contains "is not defined"');
  if (body.includes('Could not find matching close tag')) failures.push('contains "Could not find matching close tag"');
  if (status >= 400 && status !== 401) {
    // For the main page list, 4xx (except 401 which may be auth) is suspicious, but spec says "status < 500 (cho phép redirect)" for pages.
    // Keep 4xx as failure for main pages except 401/302/301.
    if (status !== 302 && status !== 301 && status !== 303 && status !== 307 && status !== 308) {
      failures.push(`status ${status}`);
    }
  }
  failures.push(...runExtraChecks(body, path).map((f) => `check:${f.name}: ${f.message}`));
  return failures;
}

function pad(str, len) {
  const s = String(str);
  if (s.length >= len) return s.slice(0, len - 1) + '…';
  return s + ' '.repeat(len - s.length);
}

async function main() {
  const results = [];
  const pageBodies = new Map();

  console.log(`smoke-test: BASE_URL=${BASE_URL}`);
  console.log('');

  // Fetch base pages first (and discover a product slug from /catalog)
  const pagesToCheck = [...PAGES];
  let catalogBody = '';

  for (const path of pagesToCheck) {
    let row;
    try {
      const res = await fetchPage(path);
      if (path === '/catalog') catalogBody = res.body;
      pageBodies.set(path, res.body);
      const failures = checkPageHtml(path, res.status, res.body);
      row = { name: `PAGE ${path}`, status: res.status, ok: failures.length === 0, note: failures.join('; ') || 'ok' };
    } catch (err) {
      row = { name: `PAGE ${path}`, status: 'ERR', ok: false, note: err.message };
    }
    results.push(row);
  }

  // Discover one product page from catalog
  let productPath = null;
  if (catalogBody) {
    productPath = extractProductSlugFromCatalog(catalogBody);
  }
  if (productPath) {
    try {
      const res = await fetchPage(productPath);
      pageBodies.set(productPath, res.body);
      const failures = checkPageHtml(productPath, res.status, res.body);
      results.push({ name: `PAGE ${productPath}`, status: res.status, ok: failures.length === 0, note: failures.join('; ') || 'ok' });
    } catch (err) {
      results.push({ name: `PAGE ${productPath}`, status: 'ERR', ok: false, note: err.message });
    }
  } else {
    results.push({ name: 'PAGE /products/<slug>', status: 'SKIP', ok: true, note: 'No product link found on /catalog' });
  }

  // Crawl internal links found in /, /catalog, and product page
  const crawlSources = [...CRAWL_SOURCES];
  if (productPath) crawlSources.push(productPath);

  const seenLinks = new Set();
  for (const source of crawlSources) {
    const body = pageBodies.get(source);
    if (!body) continue;
    for (const link of extractInternalLinks(body)) {
      seenLinks.add(link);
    }
  }
  // Remove pages we already checked
  for (const p of pagesToCheck) seenLinks.delete(p);
  if (productPath) seenLinks.delete(productPath);

  const links = [...seenLinks].sort();
  for (const link of links) {
    try {
      const res = await fetchPage(link);
      const status = res.status;
      // Login-required links may return 302/401 - treat as SKIP (not FAIL)
      if (status === 401 || status === 302 || status === 301 || status === 303 || status === 307 || status === 308) {
        // Redirect/401 is acceptable for auth-protected links
        results.push({ name: `LINK ${link}`, status, ok: true, note: status === 401 ? 'auth-required (401)' : `redirect (${status})` });
        continue;
      }
      if (status >= 400) {
        results.push({ name: `LINK ${link}`, status, ok: false, note: `status ${status} >= 400` });
      } else {
        // Also check body for obvious error markers on 200 pages
        const body = res.body || '';
        const markers = [];
        if (body.includes('Lỗi 500')) markers.push('contains "Lỗi 500"');
        if (body.includes('Could not find matching close tag')) markers.push('contains "Could not find matching close tag"');
        if (markers.length) {
          results.push({ name: `LINK ${link}`, status, ok: false, note: markers.join('; ') });
        } else {
          results.push({ name: `LINK ${link}`, status, ok: true, note: 'ok' });
        }
      }
    } catch (err) {
      results.push({ name: `LINK ${link}`, status: 'ERR', ok: false, note: err.message });
    }
  }

  // Print table
  const nameW = Math.min(60, Math.max(20, ...results.map((r) => r.name.length)));
  const statusW = 6;
  const resultW = 6;
  console.log(`${pad('RESULT', resultW)} ${pad('STATUS', statusW)} ${pad('TARGET', nameW)} NOTE`);
  console.log(`${'-'.repeat(resultW)} ${'-'.repeat(statusW)} ${'-'.repeat(nameW)} ${'-'.repeat(30)}`);
  for (const r of results) {
    console.log(`${pad(r.ok ? 'PASS' : 'FAIL', resultW)} ${pad(r.status, statusW)} ${pad(r.name, nameW)} ${r.note}`);
  }

  const fails = results.filter((r) => !r.ok);
  console.log('');
  console.log(`smoke-test: ${results.length - fails.length}/${results.length} passed, ${fails.length} failed`);
  if (fails.length > 0) process.exit(1);
}

main().catch((err) => {
  console.error('smoke-test: fatal error:', err.message);
  console.error('Make sure the server is running (BASE_URL=' + BASE_URL + ').');
  process.exit(1);
});
