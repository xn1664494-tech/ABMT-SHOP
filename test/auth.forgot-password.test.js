const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('crypto');
const bcrypt = require('bcryptjs');

process.env.JWT_SECRET = 'test-jwt-secret-at-least-32-characters-long';
process.env.JWT_ACCESS_EXPIRES_IN = '15m';
process.env.JWT_REFRESH_EXPIRES_IN = '7d';
process.env.NODE_ENV = 'test';
process.env.APP_ORIGIN = 'http://localhost:3000';
process.env.AUTH_RATE_LIMIT_MAX = '1000';
process.env.FORGOT_PASSWORD_RATE_LIMIT_MAX = '1000';
process.env.PASSWORD_RESET_MODE = 'email';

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
const mailService = require('../src/services/mailService');
const requestResetService = require('../src/services/resetPasswordService');

const OLD_PASSWORD = 'Secret123';
const NEW_PASSWORD = 'NewSecret456';

const seedUser = async (overrides = {}) => {
  const password = await bcrypt.hash(OLD_PASSWORD, 10);
  return fakeUserModel.create({
    name: 'Người Dùng P9',
    email: 'p9@example.com',
    password,
    role: 'customer',
    status: 'active',
    isDeleted: false,
    phoneVerified: false,
    tokenVersion: 0,
    ...overrides,
  });
};

const forgot = (email) => request(app).post('/api/auth/forgot-password').send({ email });
const reset = (token, newPassword) =>
  request(app).post('/api/auth/reset-password').send({ token, newPassword });

const tokenFromLastMail = () => {
  const messages = mailService.getOutbox();
  assert.ok(messages.length > 0, 'phải có email đặt lại mật khẩu');
  const match = String(messages[messages.length - 1].resetUrl).match(/[?&]token=([a-f0-9]{64})/);
  assert.ok(match, 'email phải chứa link đặt lại mật khẩu');
  return match[1];
};

test.beforeEach(() => {
  fakeUserModel.users.length = 0;
  mailService.clearOutbox();
});

test('P9-1: email không tồn tại và tồn tại trả response giống nhau, không gửi mail', async () => {
  mailService.clearOutbox();
  const missing = await forgot('missing@example.com');
  assert.equal(missing.status, 202);
  assert.equal(missing.body.success, true);
  assert.match(missing.body.message, /Nếu email tồn tại/);
  assert.equal(missing.body.data, undefined);
  assert.equal(mailService.getOutbox().length, 0);

  await seedUser({ email: 'exists@example.com' });
  mailService.clearOutbox();
  const exists = await forgot('exists@example.com');
  assert.equal(exists.status, 202);
  assert.deepEqual(exists.body, missing.body);
  assert.equal(mailService.getOutbox().length, 1);
});

test('P9-2: chỉ tài khoản active nhận email đặt lại mật khẩu', async () => {
  await seedUser({ email: 'blocked@example.com', status: 'blocked' });
  await seedUser({ email: 'deleted@example.com', isDeleted: true });

  const blocked = await forgot('blocked@example.com');
  const deleted = await forgot('deleted@example.com');

  assert.equal(blocked.status, 202);
  assert.equal(deleted.status, 202);
  assert.equal(mailService.getOutbox().length, 0);
});

test('P9-3: token hợp lệ đổi mật khẩu, dùng lại bị từ chối', async () => {
  const user = await seedUser();
  await forgot(user.email);
  const token = tokenFromLastMail();

  const ok = await reset(token, NEW_PASSWORD);
  assert.equal(ok.status, 200);
  assert.equal(ok.body.success, true);
  assert.equal(await bcrypt.compare(NEW_PASSWORD, user.password), true);

  const replay = await reset(token, NEW_PASSWORD);
  assert.equal(replay.status, 400);
  assert.match(replay.body.error, /không hợp lệ hoặc đã hết hạn/i);
});

test('P9-4: token hết hạn bị từ chối', async () => {
  const user = await seedUser();
  await forgot(user.email);
  const token = tokenFromLastMail();
  user.resetPasswordExpires = new Date(Date.now() - 1000);

  const res = await reset(token, NEW_PASSWORD);
  assert.equal(res.status, 400);
});

test('P9-5: yêu cầu mới vô hiệu hoá token cũ', async () => {
  const user = await seedUser();

  await forgot(user.email);
  const oldToken = tokenFromLastMail();
  await forgot(user.email);
  const newToken = tokenFromLastMail();
  assert.notEqual(oldToken, newToken);

  const oldAttempt = await reset(oldToken, NEW_PASSWORD);
  assert.equal(oldAttempt.status, 400);

  const newAttempt = await reset(newToken, NEW_PASSWORD);
  assert.equal(newAttempt.status, 200);
});

test('P9-6: mật khẩu yếu bị từ chối theo rule đăng ký', async () => {
  const user = await seedUser();
  await forgot(user.email);
  const token = tokenFromLastMail();

  const res = await reset(token, '123');
  assert.equal(res.status, 400);
  assert.equal(await bcrypt.compare(OLD_PASSWORD, user.password), true);
});

test('P9-7: DB chỉ lưu hash SHA-256, không lưu token thô', async () => {
  const user = await seedUser();
  await forgot(user.email);
  const token = tokenFromLastMail();

  const expectedHash = crypto.createHash('sha256').update(token).digest('hex');
  assert.notEqual(user.resetPasswordTokenHash, token);
  assert.equal(user.resetPasswordTokenHash, expectedHash);
  assert.equal(String(user.resetPasswordTokenHash).length, 64);
});

test('P9-8: reset tăng tokenVersion để thu hồi phiên cũ', async () => {
  const user = await seedUser({ tokenVersion: 0 });
  await forgot(user.email);
  const token = tokenFromLastMail();

  await reset(token, NEW_PASSWORD).expect(200);
  assert.equal(user.tokenVersion, 1);
});

test('P9-9: email đặt lại mật khẩu dùng tiếng Việt có dấu và đúng link', async () => {
  const user = await seedUser();
  await forgot(user.email);
  const [message] = mailService.getOutbox();

  assert.equal(message.to, user.email);
  assert.match(message.subject, /Đặt lại mật khẩu/);
  assert.match(message.text, /Xin chào/);
  assert.match(message.text, /hết hạn sau 15 phút/);
  assert.match(message.text, /http:\/\/localhost:3000\/reset-password\?token=[a-f0-9]{64}/);
  assert.match(message.html, /Đặt lại mật khẩu/);
  assert.match(message.html, /reset-password\?token=/);
});

test('P9-10: GET /forgot-password render form có dấu * và link quay lại', async () => {
  const res = await request(app).get('/forgot-password');
  assert.equal(res.status, 200);
  assert.match(res.text, /id="forgotForm"/);
  assert.match(res.text, /name="email"/);
  assert.match(res.text, /form-required-star/);
  assert.match(res.text, /data-draft-key="forgot-password"/);
  assert.match(res.text, /Quay lại đăng nhập/);
});

test('P9-11: GET /reset-password với token sai hiện trang thân thiện', async () => {
  const res = await request(app)
    .get('/reset-password')
    .query({ token: 'a'.repeat(64) });

  assert.equal(res.status, 200);
  assert.doesNotMatch(res.text, /id="resetForm"/);
  assert.match(res.text, /không hợp lệ|hết hạn/i);
  assert.match(res.text, /Yêu cầu liên kết mới/);
});

test('P9-12: GET /reset-password với token hợp lệ render form đặt lại', async () => {
  const user = await seedUser();
  await forgot(user.email);
  const token = tokenFromLastMail();

  const res = await request(app).get('/reset-password').query({ token });
  assert.equal(res.status, 200);
  assert.match(res.text, /id="resetForm"/);
  assert.match(res.text, /id="resetToken"/);
  assert.match(res.text, new RegExp(`value="${token}"`));
  assert.match(res.text, /Mật khẩu mới/);
  assert.match(res.text, /data-draft="off"/);
  assert.match(res.text, /data-no-draft/);
  assert.doesNotMatch(res.text, /data-draft-key/);
});

test('P9-13: được đặt lại mật khẩu là chưa đăng nhập, token cũ không tự đăng nhập', async () => {
  const user = await seedUser();
  await forgot(user.email);
  const token = tokenFromLastMail();

  const res = await reset(token, NEW_PASSWORD);
  assert.equal(res.status, 200);
  const cookies = res.headers['set-cookie'] || [];
  const hasSessionCookie = cookies.some((cookie) => /^accessToken=[^;]+/.test(cookie));
  assert.equal(hasSessionCookie, false, 'reset thành công không được tự đăng nhập');
  assert.ok(user.tokenVersion >= 1);
});

test('P9-14: trang đăng nhập có thông báo đặt lại mật khẩu thành công', async () => {
  const res = await request(app).get('/login?reset=1');
  assert.equal(res.status, 200);
  assert.match(res.text, /id="loginReset"/);
  assert.match(res.text, /Đặt lại mật khẩu thành công/);
  assert.match(res.text, /\/js\/login\.js/);
});

test('P9-15: production thiếu SMTP fail-closed, không phát token và không gửi mail', async () => {
  const user = await seedUser({ email: 'prod@example.com' });
  const previousNodeEnv = process.env.NODE_ENV;
  process.env.NODE_ENV = 'production';
  mailService.clearOutbox();

  try {
    const result = await requestResetService.requestPasswordReset({ email: user.email });
    assert.equal(result, null);
    assert.equal(mailService.getOutbox().length, 0);
    assert.equal(user.resetPasswordTokenHash, undefined);
  } finally {
    process.env.NODE_ENV = previousNodeEnv;
  }
});

