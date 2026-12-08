const test = require('node:test');
const assert = require('node:assert/strict');
const bcrypt = require('bcryptjs');

process.env.JWT_SECRET = 'test-jwt-secret-at-least-32-characters-long';
process.env.JWT_ACCESS_EXPIRES_IN = '15m';
process.env.JWT_REFRESH_EXPIRES_IN = '7d';
process.env.NODE_ENV = 'test';
process.env.APP_ORIGIN = 'http://localhost:3000';
process.env.AUTH_RATE_LIMIT_MAX = '1000';
process.env.PASSWORD_RESET_MODE = 'verify';
process.env.VERIFY_PASSWORD_RESET_RATE_LIMIT_MAX = '5';
process.env.VERIFY_PASSWORD_RESET_RATE_LIMIT_WINDOW_MS = '60000';

const { installFakeModel } = require('./support/fakeCartModels');

const emptyQuery = () => ({
  select() {
    return this;
  },
  sort() {
    return this;
  },
  limit() {
    return this;
  },
  lean() {
    return Promise.resolve([]);
  },
  then(resolve, reject) {
    return Promise.resolve([]).then(resolve, reject);
  },
  catch(reject) {
    return Promise.resolve([]).catch(reject);
  },
});

installFakeModel('../../src/model/Category', {
  find() {
    return emptyQuery();
  },
  findOne() {
    return emptyQuery();
  },
});

const { createFakeUserModel, installFakeUserModel } = require('./support/fakeUserModel');

const fakeUserModel = createFakeUserModel();
installFakeUserModel(fakeUserModel);

const request = require('supertest');
const app = require('../src/app');

const OLD_PASSWORD = 'Secret123';
const NEW_PASSWORD = 'NewSecret456';
const PHONE = '0912345678';

const seedUser = async (overrides = {}) => {
  const password = await bcrypt.hash(OLD_PASSWORD, 10);
  return fakeUserModel.create({
    name: 'Người Dùng Verify',
    email: 'verify@example.com',
    password,
    role: 'customer',
    status: 'active',
    isDeleted: false,
    phone: PHONE,
    phoneVerified: true,
    tokenVersion: 0,
    ...overrides,
  });
};

const verify = (email, phone) =>
  request(app).post('/api/auth/forgot-password/verify').send({ email, phone });

const grantCookieFrom = (res) => {
  const cookies = res.headers['set-cookie'] || [];
  const raw = cookies.find((cookie) => cookie.startsWith('resetGrant='));
  if (!raw) return '';
  return raw.split(';')[0];
};

test.beforeEach(() => {
  fakeUserModel.users.length = 0;
});

test('P9-V1: email + SĐT đã xác thực đúng thì cấp grant và đổi được mật khẩu', async () => {
  const user = await seedUser();

  const res = await verify(user.email, PHONE);
  assert.equal(res.status, 200);
  assert.equal(res.body.success, true);
  assert.match(res.body.message, /Xác minh thành công/);

  const cookie = grantCookieFrom(res);
  assert.ok(cookie, 'phải set cookie grant HttpOnly');

  const changed = await request(app)
    .post('/api/auth/reset-password')
    .set('Cookie', cookie)
    .send({ newPassword: NEW_PASSWORD });

  assert.equal(changed.status, 200);
  assert.equal(await bcrypt.compare(NEW_PASSWORD, user.password), true);
  assert.equal(user.resetPasswordTokenHash, undefined);
});

test('P9-V2: grant dùng một lần, lần hai bị từ chối', async () => {
  const user = await seedUser();
  const res = await verify(user.email, PHONE);
  const cookie = grantCookieFrom(res);

  const first = await request(app)
    .post('/api/auth/reset-password')
    .set('Cookie', cookie)
    .send({ newPassword: NEW_PASSWORD });
  assert.equal(first.status, 200);

  const replay = await request(app)
    .post('/api/auth/reset-password')
    .set('Cookie', cookie)
    .send({ newPassword: NEW_PASSWORD });
  assert.equal(replay.status, 400);
});

test('P9-V3: SĐT sai và email không tồn tại trả cùng thông điệp trung tính', async () => {
  const user = await seedUser({ email: 'v3@example.com' });

  const wrongPhone = await verify(user.email, '0900000000');
  const missing = await verify('missing@example.com', PHONE);

  assert.equal(wrongPhone.status, 400);
  assert.equal(missing.status, 400);
  assert.deepEqual(wrongPhone.body, missing.body);
  assert.match(wrongPhone.body.error, /không chính xác|không đủ điều kiện/i);
  assert.equal(grantCookieFrom(wrongPhone), '');
});

test('P9-V4: SĐT chưa xác thực không đủ điều kiện đặt lại', async () => {
  const user = await seedUser({ email: 'v4@example.com', phoneVerified: false });

  const res = await verify(user.email, PHONE);
  assert.equal(res.status, 400);
  assert.equal(grantCookieFrom(res), '');
  assert.equal(user.resetPasswordTokenHash, undefined);
});

test('P9-V5: 5 lần xác minh sai bị chặn 429 trong 15 phút', async () => {
  const user = await seedUser({ email: 'v5@example.com' });

  for (let attempt = 0; attempt < 5; attempt += 1) {
    const res = await verify(user.email, '0900000000');
    assert.equal(res.status, 400);
  }

  const blocked = await verify(user.email, '0900000000');
  assert.equal(blocked.status, 429);
  assert.match(blocked.body.error, /quá nhiều lần/i);

  // Lần đúng vẫn có thể bị chặn cho tới khi hết cửa sổ.
  const correct = await verify(user.email, PHONE);
  assert.equal(correct.status, 429);
});

test('P9-V6: GET /forgot-password ở chế độ verify hiển thị ô số điện thoại', async () => {
  const res = await request(app).get('/forgot-password');
  assert.equal(res.status, 200);
  assert.match(res.text, /data-mode="verify"/);
  assert.match(res.text, /name="phone"/);
  assert.match(res.text, /form-required-star/);
  assert.doesNotMatch(res.text, /data-draft-key/);
});

test('P9-V7: grant hợp lệ render form đặt lại mà không lộ token ra HTML', async () => {
  const user = await seedUser();
  const res = await verify(user.email, PHONE);
  const cookie = grantCookieFrom(res);

  const page = await request(app).get('/reset-password').set('Cookie', cookie);
  assert.equal(page.status, 200);
  assert.match(page.text, /id="resetForm"/);
  assert.match(page.text, /data-has-grant="1"/);
  assert.match(page.text, /value=""/);
});
