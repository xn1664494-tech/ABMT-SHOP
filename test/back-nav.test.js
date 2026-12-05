const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = 'test-jwt-secret-at-least-32-characters-long';

const { createFakeCartModel, installFakeModel } = require('./support/fakeCartModels');

const cartModel = createFakeCartModel();
installFakeModel('../../src/model/Cart', cartModel);

const { normalizePath, resolveBackFallback } = require('../src/config/backMap');

const request = require('supertest');
const app = require('../src/app');

test('backMap: chuan hoa path bo query/hash va slash cuoi', () => {
  assert.equal(normalizePath('/checkout?item=abc'), '/checkout');
  assert.equal(normalizePath('/catalog/#top'), '/catalog');
  assert.equal(normalizePath('products/ao-thun'), '/products/ao-thun');
  assert.equal(normalizePath('/'), '/');
  assert.equal(normalizePath(''), '/');
});

test('backMap: cac route co dinh tra ve dich an toan', () => {
  assert.equal(resolveBackFallback('/checkout'), '/cart');
  assert.equal(resolveBackFallback('/cart'), '/catalog');
  assert.equal(resolveBackFallback('/catalog'), '/');
  assert.equal(resolveBackFallback('/account'), '/');
  assert.equal(resolveBackFallback('/profile'), '/account');
  assert.equal(resolveBackFallback('/address/new'), '/account');
  assert.equal(resolveBackFallback('/admin/orders'), '/admin');
  assert.equal(resolveBackFallback('/admin/accounts'), '/admin');
});

test('backMap: cac route dong tra ve trang danh sach tuong ung', () => {
  assert.equal(resolveBackFallback('/products/ao-thun-nam'), '/catalog');
  assert.equal(resolveBackFallback('/orders/ABMT-001'), '/account?tab=orders');
  assert.equal(resolveBackFallback('/account/orders/ABMT-001'), '/account?tab=orders');
  assert.equal(resolveBackFallback('/admin/orders/ABMT-001'), '/admin/orders');
  assert.equal(resolveBackFallback('/admin/returns/RT-001'), '/admin/orders');
  assert.equal(resolveBackFallback('/admin/products/new'), '/admin/products');
  assert.equal(resolveBackFallback('/admin/products/123/edit'), '/admin/products');
  assert.equal(resolveBackFallback('/admin/inventory'), '/admin');
});

test('backMap: route la trong khu admin quay ve /admin, con lai ve /', () => {
  assert.equal(resolveBackFallback('/admin/unknown'), '/admin');
  assert.equal(resolveBackFallback('/unknown'), '/');
});

test('back-nav.js ton tai va duoc nap tren trang khach', async () => {
  const scriptPath = path.join(__dirname, '..', 'src', 'public', 'js', 'back-nav.js');
  assert.ok(fs.existsSync(scriptPath), 'Thieu src/public/js/back-nav.js');

  cartModel.carts.length = 0;
  const res = await request(app).get('/cart').set('Cookie', 'cartId=session-back-nav');
  assert.equal(res.status, 200);
  assert.match(res.text, /src="\/js\/back-nav\.js"/);
  assert.match(res.text, /data-back-nav/);
  assert.match(res.text, /data-back-fallback="\/catalog"/);
  assert.match(res.text, /aria-label="Quay lại"/);
  assert.match(res.text, /<html lang="vi">/);
});

test('font self-host: khong con Google Fonts va co preload woff2', async () => {
  cartModel.carts.length = 0;
  const res = await request(app).get('/cart').set('Cookie', 'cartId=session-fonts');

  assert.equal(res.status, 200);
  assert.doesNotMatch(res.text, /fonts\.googleapis\.com/);
  assert.doesNotMatch(res.text, /fonts\.gstatic\.com/);
  assert.match(res.text, /rel="preload" href="\/fonts\/be-vietnam-pro-latin-400\.woff2"/);
  assert.match(res.text, /rel="preload" href="\/fonts\/be-vietnam-pro-vietnamese-400\.woff2"/);
});
