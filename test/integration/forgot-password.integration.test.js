/**
 * T4-1-2 — Integration test MongoDB thật cho quên / đặt lại mật khẩu (P9).
 *
 * Luồng hiện tại: xác minh email + số điện thoại đã xác thực, không gửi email.
 *
 * - Chỉ dùng database test (`MONGODB_URI_TEST`, tên bắt buộc chứa "test").
 * - Không mock model: token/hash/expiry được đọc trực tiếp từ MongoDB thật.
 * - Chỉ xoá user do lần chạy này tạo ra (tiền tố email fp-<runId>-).
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const crypto = require('crypto');
const dotenv = require('dotenv');
const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');

dotenv.config({ path: path.resolve(__dirname, '../../.env.test'), quiet: true });

process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = 'fp-integration-jwt-secret-at-least-32-chars';
process.env.JWT_ACCESS_EXPIRES_IN = '15m';
process.env.JWT_REFRESH_EXPIRES_IN = '7d';
process.env.APP_ORIGIN = 'http://localhost:3000';
process.env.AUTH_RATE_LIMIT_MAX = '10000';
process.env.FORGOT_PASSWORD_RATE_LIMIT_MAX = '10000';

const request = require('supertest');
const app = require('../../src/app');
const User = require('../../src/model/User');

const LEGACY_TEST_URI = process.env.TEST_MONGODB_URI;
const TEST_URI = process.env.MONGODB_URI_TEST || LEGACY_TEST_URI;

if (!TEST_URI) {
  throw new Error('Thiếu MONGODB_URI_TEST. Tạo file .env.test từ .env.test.example rồi chạy lại.');
}

const OLD_PASSWORD = 'Secret123';
const NEW_PASSWORD = 'NewSecret456';
const PHONE = '0912345678';
const NEUTRAL_MESSAGE = 'Email hoặc số điện thoại không khớp với tài khoản đã xác thực.';
const RUN_ID = `fp-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
const EMAIL_PREFIX = `${RUN_ID}-`;

let available = false;
let skipReason = '';

const emailFor = (name) => `${EMAIL_PREFIX}${name}@example.com`;
const verify = (email, phone = PHONE) =>
  request(app).post('/api/auth/forgot-password/verify').send({ email, phone });
const reset = (cookie, body) =>
  request(app)
    .post('/api/auth/reset-password')
    .set('Cookie', cookie)
    .send(body);
const login = (email, password) =>
  request(app).post('/api/auth/login').send({ email, password });

const skipIfUnavailable = (t) => {
  if (!available) {
    t.skip(skipReason);
    return true;
  }
  return false;
};

const seedUser = async (name, overrides = {}) => {
  const email = emailFor(name);
  const res = await request(app)
    .post('/api/auth/register')
    .send({ name: `FP ${name}`, email, password: OLD_PASSWORD });
  assert.equal(res.status, 201);

  await User.updateOne(
    { email },
    {
      $set: {
        phone: PHONE,
        phoneVerified: true,
        ...overrides,
      },
    },
  );
  return email;
};

const grantCookie = async (email) => {
  const res = await verify(email);
  assert.equal(res.status, 200);
  const raw = (res.headers['set-cookie'] || []).find((item) =>
    item.startsWith('resetGrant='),
  );
  assert.ok(raw, 'phải có cookie resetGrant');
  return raw.split(';')[0];
};

const tokenFromCookie = (cookie) =>
  decodeURIComponent(cookie.slice('resetGrant='.length));

const getUser = (email) =>
  User.findOne({ email }).select('+resetPasswordTokenHash +resetPasswordExpires +password');

test.before(async () => {
  const dbName = (() => {
    try {
      const withoutParams = TEST_URI.split('?')[0];
      const afterScheme = withoutParams.replace(/^mongodb(\+srv)?:\/\//, '');
      const afterAt = afterScheme.includes('@')
        ? afterScheme.slice(afterScheme.lastIndexOf('@') + 1)
        : afterScheme;
      const slash = afterAt.indexOf('/');
      return slash >= 0 ? afterAt.slice(slash + 1) : '';
    } catch (error) {
      return '';
    }
  })();

  if (!dbName || !dbName.toLowerCase().includes('test')) {
    skipReason = 'MONGODB_URI_TEST phai tro toi database co ten chua "test"';
    return;
  }

  try {
    await mongoose.connect(TEST_URI, { serverSelectionTimeoutMS: 5000 });
    await User.init();
    available = true;
  } catch (error) {
    skipReason = `Khong ket noi duoc MongoDB test (${error.name})`;
  }
});

test.after(async () => {
  if (available) {
    await User.deleteMany({ email: { $regex: `^${EMAIL_PREFIX}` } });
  }
  if (mongoose.connection.readyState !== 0) {
    await mongoose.disconnect();
  }
});

// --- Validation & chống dò tài khoản ---

test('FP-1: email sai dinh dang tra 400', async (t) => {
  if (skipIfUnavailable(t)) return;
  const res = await verify('not-an-email');
  assert.equal(res.status, 400);
  assert.equal(res.body.success, false);
});

test('FP-2: field ngoai scope bi tu choi', async (t) => {
  if (skipIfUnavailable(t)) return;
  const res = await request(app)
    .post('/api/auth/forgot-password/verify')
    .send({ email: emailFor('extra'), phone: PHONE, role: 'admin' });
  assert.equal(res.status, 400);
});

test('FP-3: email khong ton tai va SĐT sai tra cung mot thong bao', async (t) => {
  if (skipIfUnavailable(t)) return;
  const missing = await verify(emailFor('missing'));
  const email = await seedUser('neutral');
  const wrongPhone = await verify(email, '0900000000');

  for (const res of [missing, wrongPhone]) {
    assert.equal(res.status, 400);
    assert.equal(res.body.error, NEUTRAL_MESSAGE);
    assert.equal(
      (res.headers['set-cookie'] || []).some((item) => item.startsWith('resetGrant=')),
      false,
    );
  }
});

test('FP-4: SĐT chua xac thuc khong duoc dat lai', async (t) => {
  if (skipIfUnavailable(t)) return;
  const email = await seedUser('unverified', { phoneVerified: false });
  const res = await verify(email);
  assert.equal(res.status, 400);
  assert.equal(res.body.error, NEUTRAL_MESSAGE);
});

// --- Phát hành grant ---

test('FP-5: xac minh dung luu hash, khong luu token tho', async (t) => {
  if (skipIfUnavailable(t)) return;
  const email = await seedUser('issue');
  const cookie = await grantCookie(email);
  const token = tokenFromCookie(cookie);

  const user = await getUser(email);
  const expectedHash = crypto.createHash('sha256').update(token).digest('hex');
  assert.notEqual(user.resetPasswordTokenHash, null);
  assert.notEqual(user.resetPasswordTokenHash, token);
  assert.equal(user.resetPasswordTokenHash, expectedHash);
  assert.equal(user.resetPasswordTokenHash.length, 64);
  assert.ok(user.resetPasswordExpires instanceof Date);
  assert.ok(user.resetPasswordExpires.getTime() > Date.now());
});

test('FP-6: yeu cau moi ghi de grant cu', async (t) => {
  if (skipIfUnavailable(t)) return;
  const email = await seedUser('overwrite');
  const oldCookie = await grantCookie(email);
  const newCookie = await grantCookie(email);
  assert.notEqual(newCookie, oldCookie);

  const oldAttempt = await reset(oldCookie, { newPassword: NEW_PASSWORD });
  assert.equal(oldAttempt.status, 400);

  const newAttempt = await reset(newCookie, { newPassword: NEW_PASSWORD });
  assert.equal(newAttempt.status, 200);
});

// --- Đặt lại ---

test('FP-7: thieu cookie grant tra 400', async (t) => {
  if (skipIfUnavailable(t)) return;
  const res = await reset('', { newPassword: NEW_PASSWORD });
  assert.equal(res.status, 400);
});

test('FP-8: token trong body hex nhung sai tra 400', async (t) => {
  if (skipIfUnavailable(t)) return;
  const res = await request(app)
    .post('/api/auth/reset-password')
    .send({ token: 'a'.repeat(64), newPassword: NEW_PASSWORD });
  assert.equal(res.status, 400);
});

test('FP-9: mat khau moi yeu tra 400', async (t) => {
  if (skipIfUnavailable(t)) return;
  const email = await seedUser('weak');
  const cookie = await grantCookie(email);
  const res = await reset(cookie, { newPassword: '123' });
  assert.equal(res.status, 400);
});

test('FP-10: grant het han tra 400', async (t) => {
  if (skipIfUnavailable(t)) return;
  const email = await seedUser('expired');
  const cookie = await grantCookie(email);
  await User.updateOne(
    { email },
    { $set: { resetPasswordExpires: new Date(Date.now() - 1000) } },
  );

  const res = await reset(cookie, { newPassword: NEW_PASSWORD });
  assert.equal(res.status, 400);
  assert.match(res.body.error, /Token đặt lại mật khẩu/);
});

test('FP-11: dat lai thanh cong, hash bcrypt va grant dung mot lan', async (t) => {
  if (skipIfUnavailable(t)) return;
  const email = await seedUser('success');
  const cookie = await grantCookie(email);

  const res = await reset(cookie, { newPassword: NEW_PASSWORD });
  assert.equal(res.status, 200);
  assert.equal(res.body.success, true);

  const user = await getUser(email);
  assert.ok(!user.resetPasswordTokenHash);
  assert.ok(!user.resetPasswordExpires);
  assert.notEqual(user.password, OLD_PASSWORD);
  assert.equal(await bcrypt.compare(NEW_PASSWORD, user.password), true);

  const replay = await reset(cookie, { newPassword: NEW_PASSWORD });
  assert.equal(replay.status, 400);
});

test('FP-12: mat khau cu fail, mat khau moi login duoc', async (t) => {
  if (skipIfUnavailable(t)) return;
  const email = await seedUser('login');
  const cookie = await grantCookie(email);
  await reset(cookie, { newPassword: NEW_PASSWORD }).expect(200);

  const oldLogin = await login(email, OLD_PASSWORD);
  assert.equal(oldLogin.status, 401);

  const newLogin = await login(email, NEW_PASSWORD);
  assert.equal(newLogin.status, 200);
});

test('FP-13: reset thu hoi access token cu (tokenVersion)', async (t) => {
  if (skipIfUnavailable(t)) return;
  const email = await seedUser('revoke');
  const before = await login(email, OLD_PASSWORD);
  assert.equal(before.status, 200);

  // login chỉ trả user trong body; lấy access token từ cookie HttpOnly.
  const accessCookie = (before.headers['set-cookie'] || []).find((item) =>
    item.startsWith('accessToken='),
  );
  assert.ok(accessCookie);
  const oldToken = accessCookie.split(';')[0].split('=').slice(1).join('=');

  const cookie = await grantCookie(email);
  await reset(cookie, { newPassword: NEW_PASSWORD }).expect(200);

  const me = await request(app)
    .get('/api/auth/me')
    .set('Authorization', `Bearer ${oldToken}`);
  assert.equal(me.status, 401);
});
