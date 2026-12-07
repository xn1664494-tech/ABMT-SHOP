/**
 * Extra smoke checks. Each check runs against fetched page HTML.
 *
 * Shape:
 * {
 *   name: string,
 *   // 'all' = run on every fetched page, or an array of URL paths to match.
 *   pages: 'all' | string[],
 *   // Return true for pass, false for fail, or { ok, message }.
 *   test: (html: string, urlPath: string) => boolean | { ok: boolean, message?: string }
 * }
 */
const fs = require('fs');
const path = require('path');

module.exports = [
  {
    name: 'no-inline-event-handlers',
    pages: 'all',
    test(html) {
      const match = html.match(/\son[a-z]+\s*=\s*["']/i);
      if (match) {
        return { ok: false, message: `Found inline handler: ${match[0].trim()}` };
      }
      return { ok: true };
    }
  },
  {
    name: 'no-javascript-href',
    pages: 'all',
    test(html) {
      const bad = /\bhref\s*=\s*["']\s*javascript\s*:/i.test(html);
      return bad ? { ok: false, message: 'Found href="javascript:"' } : { ok: true };
    }
  },
  {
    name: 'chat-widget-present',
    pages: 'all',
    test(html) {
      const ok = html.includes('id="chat-fab-wrap"');
      return ok ? { ok: true } : { ok: false, message: 'Chat widget (id="chat-fab-wrap") not found' };
    }
  },
  {
    name: 'app-css-has-chat-fab',
    pages: ['/'],
    test() {
      const css = fs.readFileSync(path.resolve(__dirname, '..', 'src/public/css/app.css'), 'utf8');
      const ok = css.includes('.chat-fab');
      return ok ? { ok: true } : { ok: false, message: '.chat-fab not found in app.css' };
    }
  }
];
