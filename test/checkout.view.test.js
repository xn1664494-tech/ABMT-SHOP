const test = require('node:test');
const assert = require('node:assert/strict');
const bcrypt = require('bcryptjs');
const mongoose = require('mongoose');

process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = 'test-jwt-secret-at-least-32-characters-long';
process.env.JWT_ACCESS_EXPIRES_IN = '15m';
process.env.JWT_REFRESH_EXPIRES_IN = '7d';

const { createFakeUserModel, installFakeUserModel } = require('./support/fakeUserModel');
const { createFakeCartModel, installFakeModel } = require('./support/fakeCartModels');

const fakeUserModel = createFakeUserModel();
installFakeUserModel(fakeUserModel);
const fakeCartModel = createFakeCartModel();
installFakeModel('../../src/model/Cart', fakeCartModel);

const request = require('supertest');
const app = require('../src/app');

const PASSWORD = 'Secret123';

const seedUser = async (overrides = {}) => {
  const password = await bcrypt.hash(PASSWORD, 10);
  return fakeUserModel.create({
    name: 'Khach hang A',
    email: 'customer@example.com',
    password,
    role: 'customer',
    status: 'active',
    phone: '0901234567',
    phoneVerified: false,
    ...overrides,
  });
};

const seedCart = (user) => {
  fakeCartModel.carts.length = 0;
  const itemId = new mongoose.Types.ObjectId();
  fakeCartModel.carts.push({
    _id: new mongoose.Types.ObjectId(),
    user: String(user._id),
    items: [{
      _id: itemId,
      product: new mongoose.Types.ObjectId(),
      sku: 'SP-AO-001-M-DEN',
      size: 'M',
      color: 'Den',
      qty: 1,
      unitPrice: 199000,
    }],
    async save() { return this; },
  });
  return itemId;
};

const login = async (email) => {
  const agent = request.agent(app);
  const res = await agent.post('/api/auth/login').send({ email, password: PASSWORD });
  assert.equal(res.status, 200);
  return agent;
};

test.beforeEach(() => {
  fakeUserModel.users.length = 0;
  fakeCartModel.carts.length = 0;
  delete process.env.REQUIRE_PHONE_VERIFIED;
});

test('T-phone: checkout chua xac minh hien banner, 2 nut va modal', async () => {
  const user = await seedUser();
  const itemId = seedCart(user);
  const agent = await login('customer@example.com');

  const res = await agent.get('/checkout?item=' + itemId.toString());

  assert.equal(res.status, 200);
  assert.match(res.text, /Bạn cần xác minh số điện thoại để đặt hàng/);
  assert.match(res.text, /data-phone-banner-open/);
  assert.match(res.text, /\/profile\?verify=1&amp;next=%2Fcheckout/);
  assert.match(res.text, /id="phone-verify-overlay"/);
  assert.match(res.text, /data-phone-verified="false"/);
  assert.match(res.text, /data-require-phone-verified="true"/);
});

test('T-phone: REQUIRE_PHONE_VERIFIED=false khong hien banner', async () => {
  process.env.REQUIRE_PHONE_VERIFIED = 'false';
  const user = await seedUser();
  seedCart(user);
  const agent = await login('customer@example.com');

  const res = await agent.get('/checkout');

  assert.equal(res.status, 200);
  assert.doesNotMatch(res.text, /Bạn cần xác minh số điện thoại để đặt hàng/);
  assert.match(res.text, /data-require-phone-verified="false"/);
});

test('T-phone: admin duoc mien khong hien banner', async () => {
  const user = await seedUser({ email: 'admin@example.com', role: 'admin' });
  seedCart(user);
  const agent = await login('admin@example.com');

  const res = await agent.get('/checkout');

  assert.equal(res.status, 200);
  assert.doesNotMatch(res.text, /Bạn cần xác minh số điện thoại để đặt hàng/);
  assert.match(res.text, /data-phone-verified="true"/);
});

test('T-header: checkout da dang nhap tro account va hien badge gio hang dung', async () => {
  const user = await seedUser();
  seedCart(user);
  const agent = await login('customer@example.com');

  const res = await agent.get('/checkout');

  assert.equal(res.status, 200);
  // Icon tai khoan phai tro ve /account, khong phai /login.
  assert.match(res.text, /<a class="header-icon-btn" href="\/account"/);
  assert.doesNotMatch(res.text, /<a class="header-icon-btn" href="\/login\?next=/);
  assert.match(res.text, /class="header-cart-badge"[^>]*>1<\/span>/);
});
