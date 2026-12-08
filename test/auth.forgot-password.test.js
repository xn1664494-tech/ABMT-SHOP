const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const bcrypt = require('bcryptjs');

process.env.JWT_SECRET = 'test-jwt-secret-at-least-32-characters-long';
process.env.JWT_ACCESS_EXPIRES_IN = '15m';
process.env.JWT_REFRESH_EXPIRES_IN = '7d';
process.env.NODE_ENV = 'test';
process.env.APP_ORIGIN = 'http://localhost:3000';
process.env.AUTH_RATE_LIMIT_MAX = '1000';
process.env.FORGOT_PASSWORD_RATE_LIMIT_MAX = '5';
process.env.FORGOT_PASSWORD_RATE_LIMIT_WINDOW_MS = '60000';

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
const NEUTRAL_MESSAGE =
  'Email hoặc số điện thoại không khớp với tài khoản đã xác thực.';

const seedUser = async (overrides = {}) => {
  const password = await bcrypt.hash(OLD_PASSWORD, 10);
  return fakeUserModel.create({
    name: 'Người Dùng P9',
    email: 'p9@example.com',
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

const resetWithCookie = (cookie, newPassword) =>
  request(app)
    .post('/api/auth/reset-password')
    .set('Cookie', cookie)
    .send({ newPassword });

const grantCookieFrom = (res) => {
  const cookies = res.headers['set-cookie'] || [];
  const raw = cookies.find((cookie) => cookie.startsWith('resetGrant='));
  if (!raw) return '';
  return raw.split(';')[0];
};

const grantTokenFrom = (res) => {
  const cookie = grantCookieFrom(res);
  return cookie ? decodeURIComponent(cookie.slice('resetGrant='.length)) : '';
};

test.beforeEach(() => {
  fakeUserModel.users.length = 0;
});

test('P9-1: trang quên mật khẩu chỉ có email + SĐT, bắt buộc và không lưu nháp', async () => {
  const res = await request(app).get('/forgot-password');
  assert.equal(res.status, 200);
  assert.match(res.text, /id="forgotForm"/);
  assert.match(res.text, /name="email"/);
  assert.match(res.text, /name="phone"/);
  assert.match(res.text, /form-required-star/);
  assert.match(res.text, /Dùng số điện thoại đã xác thực ở trang cá nhân/);
  assert.match(res.text, /data-draft="off"/);
  assert.doesNotMatch(res.text, /data-draft-key/);
  assert.doesNotMatch(res.text, /đã gửi hướng dẫn/i);
  assert.doesNotMatch(res.text, /data-mode=/);
});

test('P9-2: xác minh đúng cấp grant, reset thành công và không tự đăng nhập', async () => {
  const user = await seedUser();

  const verified = await verify(user.email, PHONE);
  assert.equal(verified.status, 200);
  assert.equal(verified.body.success, true);
  assert.match(verified.body.message, /Xác minh thành công/);

  const cookie = grantCookieFrom(verified);
  assert.ok(cookie, 'phải set cookie resetGrant');
  const rawGrant = (verified.headers['set-cookie'] || []).find((item) =>
    item.startsWith('resetGrant='),
  );
  assert.match(rawGrant, /HttpOnly/i);

  const page = await request(app).get('/reset-password').set('Cookie', cookie);
  assert.equal(page.status, 200);
  assert.match(page.text, /data-has-grant="1"/);
  assert.match(page.text, /data-draft="off"/);
  assert.doesNotMatch(page.text, /data-draft-key/);

  const changed = await resetWithCookie(cookie, NEW_PASSWORD);
  assert.equal(changed.status, 200);
  assert.equal(await bcrypt.compare(NEW_PASSWORD, user.password), true);
  assert.equal(user.resetPasswordTokenHash, undefined);
  assert.equal(user.resetPasswordExpires, undefined);
  assert.equal(user.tokenVersion, 1);

  const cookies = changed.headers['set-cookie'] || [];
  const hasSessionCookie = cookies.some((item) => /^accessToken=[^;]+/.test(item));
  assert.equal(hasSessionCookie, false, 'reset không tự đăng nhập');
});

test('P9-3: grant dùng một lần, dùng lại bị từ chối', async () => {
  const user = await seedUser();
  const verified = await verify(user.email, PHONE);
  const cookie = grantCookieFrom(verified);

  const first = await resetWithCookie(cookie, NEW_PASSWORD);
  assert.equal(first.status, 200);

  const replay = await resetWithCookie(cookie, NEW_PASSWORD);
  assert.equal(replay.status, 400);
});

test('P9-4: sai email hoặc sai SĐT đều trả cùng một thông báo trung tính', async () => {
  const user = await seedUser({ email: 'neutral@example.com' });

  const wrongPhone = await verify(user.email, '0900000000');
  const wrongEmail = await verify('other@example.com', PHONE);
  const missing = await verify('missing@example.com', PHONE);

  for (const res of [wrongPhone, wrongEmail, missing]) {
    assert.equal(res.status, 400);
    assert.equal(res.body.success, false);
    assert.equal(res.body.error, NEUTRAL_MESSAGE);
    assert.equal(grantCookieFrom(res), '');
  }
});

test('P9-5: SĐT chưa xác thực hoặc tài khoản bị khoá không dùng được', async () => {
  const unverified = await seedUser({
    email: 'unverified@example.com',
    phoneVerified: false,
  });
  const blocked = await seedUser({
    email: 'blocked@example.com',
    status: 'blocked',
  });
  const deleted = await seedUser({
    email: 'deleted@example.com',
    isDeleted: true,
  });

  for (const user of [unverified, blocked, deleted]) {
    const res = await verify(user.email, PHONE);
    assert.equal(res.status, 400);
    assert.equal(res.body.error, NEUTRAL_MESSAGE);
    assert.equal(grantCookieFrom(res), '');
  }
});

test('P9-6: chuẩn hoá +84/84 về 0 vẫn khớp số đã lưu', async () => {
  const user = await seedUser({ email: 'phone-format@example.com' });

  for (const input of ['+84912345678', '84912345678', '0912 345 678'.replace(/\s/g, '')]) {
    const res = await verify(user.email, input);
    assert.equal(res.status, 200, `phải khớp với ${input}`);
    // Grant mới ghi đè grant cũ; dùng ngay để tránh tồn đọng.
    const changed = await resetWithCookie(grantCookieFrom(res), NEW_PASSWORD);
    assert.equal(changed.status, 200);
    user.resetPasswordTokenHash = undefined;
  }
});

test('P9-7: mật khẩu yếu bị từ chối theo quy tắc đăng ký', async () => {
  const user = await seedUser({ email: 'weak@example.com' });
  const verified = await verify(user.email, PHONE);
  const res = await resetWithCookie(grantCookieFrom(verified), '123');

  assert.equal(res.status, 400);
  assert.equal(await bcrypt.compare(OLD_PASSWORD, user.password), true);
});

test('P9-8: DB chỉ lưu hash SHA-256 của token, không lưu token thô', async () => {
  const user = await seedUser({ email: 'hash@example.com' });
  const verified = await verify(user.email, PHONE);
  const token = grantTokenFrom(verified);

  assert.match(token, /^[a-f0-9]{64}$/);
  const expectedHash = crypto.createHash('sha256').update(token).digest('hex');
  assert.notEqual(user.resetPasswordTokenHash, token);
  assert.equal(user.resetPasswordTokenHash, expectedHash);
});

test('P9-9: 5 lần xác minh sai bị giới hạn 429 theo IP + email', async () => {
  const user = await seedUser({ email: 'ratelimit@example.com' });

  for (let attempt = 0; attempt < 5; attempt += 1) {
    const res = await verify(user.email, '0900000000');
    assert.equal(res.status, 400);
    assert.equal(res.body.error, NEUTRAL_MESSAGE);
  }

  const blocked = await verify(user.email, '0900000000');
  assert.equal(blocked.status, 429);
  assert.match(blocked.body.error, /quá nhiều lần/i);

  // Kể cả nhập đúng cũng bị chặn cho tới khi hết cửa sổ.
  const correct = await verify(user.email, PHONE);
  assert.equal(correct.status, 429);
});

test('P9-10: đã bỏ hẳn email: không còn mailService, nodemailer hay endpoint email', async () => {
  assert.equal(
    fs.existsSync(path.join(__dirname, '../src/services/mailService.js')),
    false,
  );
  assert.equal(
    fs.existsSync(path.join(__dirname, '../src/services/resetPasswordMode.js')),
    false,
  );

  const pkg = require('../package.json');
  assert.equal(pkg.dependencies.nodemailer, undefined);

  const legacy = await request(app)
    .post('/api/auth/forgot-password')
    .send({ email: 'nobody@example.com' });
  assert.equal(legacy.status, 404);
});

test('P9-11: PASSWORD_RESET_MODE cũ còn sót lại không còn chặn luồng xác minh', async () => {
  const previous = process.env.PASSWORD_RESET_MODE;
  process.env.PASSWORD_RESET_MODE = 'email';
  const user = await seedUser({ email: 'legacy-mode@example.com' });

  try {
    const res = await verify(user.email, PHONE);
    assert.equal(res.status, 200, 'đúng email + SĐT phải xác minh được');
    assert.ok(grantCookieFrom(res));
  } finally {
    if (previous === undefined) {
      delete process.env.PASSWORD_RESET_MODE;
    } else {
      process.env.PASSWORD_RESET_MODE = previous;
    }
  }
});
