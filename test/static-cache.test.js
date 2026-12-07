const test = require('node:test');
const assert = require('node:assert/strict');
const request = require('supertest');

process.env.NODE_ENV = 'test';

const app = require('../src/app');

test('T7-3-3: /css/app.css co Cache-Control ngan + ETag', async () => {
  const res = await request(app).get('/css/app.css').expect(200);
  assert.equal(res.headers['cache-control'], 'public, max-age=3600');
  assert.ok(res.headers.etag, 'phai co ETag');
  assert.match(res.headers['content-type'], /text\/css/);
});

test('T7-3-3: /js/ui.js cung co Cache-Control ngan + ETag', async () => {
  const res = await request(app).get('/js/ui.js').expect(200);
  assert.equal(res.headers['cache-control'], 'public, max-age=3600');
  assert.ok(res.headers.etag, 'phai co ETag');
});

test('T7-3-3: anh/font co Cache-Control dai hon', async () => {
  const font = await request(app).get('/fonts/be-vietnam-pro-latin-400.woff2').expect(200);
  assert.equal(font.headers['cache-control'], 'public, max-age=2592000');
  const img = await request(app).get('/images/placeholder/product.svg').expect(200);
  assert.equal(img.headers['cache-control'], 'public, max-age=2592000');
});

test('T7-3-3: ETag cho phep 304 khi gui If-None-Match', async () => {
  const first = await request(app).get('/css/app.css').expect(200);
  const second = await request(app)
    .get('/css/app.css')
    .set('If-None-Match', first.headers.etag)
    .expect(304);
  assert.equal(second.text || '', '');
});
