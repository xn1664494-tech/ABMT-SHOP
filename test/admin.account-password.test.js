const test = require('node:test');
const assert = require('node:assert/strict');
const jwt = require('jsonwebtoken');
const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');

process.env.JWT_SECRET = 'test-jwt-secret-at-least-32-characters-long';
process.env.JWT_ACCESS_EXPIRES_IN = '15m';
process.env.JWT_REFRESH_EXPIRES_IN = '7d';
process.env.NODE_ENV = 'test';
process.env.APP_ORIGIN = 'http://localhost:3000';

const { createFakeUserModel, installFakeUserModel } = require('./support/fakeUserModel');

const fakeUserModel = createFakeUserModel();
installFakeUserModel(fakeUserModel);

const request = require('supertest');
const app = require('../src/app');
const { setAuditPublisher } = require('../src/services/auditEvent');

const ADMIN_PASSWORD = 'AdminPass123!';

const signToken = (payload) =>
  jwt.sign(payload, process.env.JWT_SECRET, {
    expiresIn: '15m',
    issuer: 'abmt-shop',
    audience: 'abmt-shop-client',
  });

const seedUser = async (overrides = {}) => {
  const passwordHash = overrides.password || (await bcrypt.hash(ADMIN_PASSWORD, 4));
  return fakeUserModel.create({
    _id: new mongoose.Types.ObjectId().toString(),
    name: 'Người dùng',
    email: `u-${new mongoose.Types.ObjectId()}@example.com`,
    password: passwordHash,
    role: 'customer',
    status: 'active',
    isDeleted: false,
    tokenVersion: 0,
    ...overrides,
  });
};

const accessCookie = (user) =>
  `accessToken=${signToken({ sub: String(user._id), role: user.role, ver: user.tokenVersion || 0 })}`;

const cookieOf = (res, name) => {
  const cookie = (res.headers['set-cookie'] || []).find((item) => item.startsWith(`${name}=`));
  return cookie ? cookie.split(';')[0] : null;
};

let events = [];
test.beforeEach(() => {
  fakeUserModel.users.length = 0;
  events = [];
  setAuditPublisher(async (event) => { events.push(event); });
});
test.afterEach(() => setAuditPublisher(undefined));

const verify = (admin, target, password) =>
  request(app)
    .post('/api/admin/accounts/verify-admin-password')
    .set('Cookie', accessCookie(admin))
    .send({ password, targetUserId: String(target._id) });

test('verify-admin-password: sai mật khẩu admin bị từ chối 401 và không cấp token', async () => {
  const admin = await seedUser({ role: 'admin' });
  const target = await seedUser({ role: 'customer' });

  const res = await verify(admin, target, 'SaiMatKhau123');

  assert.equal(res.status, 401);
  assert.match(res.body.error, /không đúng/i);
  assert.equal(cookieOf(res, 'adminReauthToken'), null);
});

test('verify-admin-password: đúng mật khẩu admin trả token cookie HttpOnly', async () => {
  const admin = await seedUser({ role: 'admin' });
  const target = await seedUser({ role: 'customer' });

  const res = await verify(admin, target, ADMIN_PASSWORD);

  assert.equal(res.status, 200);
  assert.equal(res.body.data.verified, true);
  assert.equal(Object.hasOwn(res.body.data, 'token'), false, 'token không nằm trong body');
  const cookie = cookieOf(res, 'adminReauthToken');
  assert.ok(cookie);
  const rawCookie = (res.headers['set-cookie'] || []).find((item) => item.startsWith('adminReauthToken='));
  assert.match(rawCookie, /HttpOnly/i);
});

test('verify-admin-password: sai quá 5 lần/15 phút bị chặn 429', async () => {
  const admin = await seedUser({ role: 'admin' });
  const target = await seedUser({ role: 'customer' });

  for (let i = 0; i < 5; i += 1) {
    const res = await verify(admin, target, `SaiLan${i}xx`);
    assert.equal(res.status, 401);
  }
  const blocked = await verify(admin, target, 'SaiLan6xx');

  assert.equal(blocked.status, 429);
  assert.match(blocked.body.error, /quá nhiều/i);
});

test('temp-password: cấp mật khẩu mạnh một lần, tăng tokenVersion, audit không chứa mật khẩu', async () => {
  const admin = await seedUser({ role: 'admin' });
  const target = await seedUser({ role: 'customer' });
  const beforeHash = target.password;

  const verified = await verify(admin, target, ADMIN_PASSWORD);
  const cookie = cookieOf(verified, 'adminReauthToken');
  assert.ok(cookie);

  const issued = await request(app)
    .post(`/api/admin/accounts/${target._id}/temp-password`)
    .set('Cookie', [accessCookie(admin), cookie].join('; '))
    .send({});

  assert.equal(issued.status, 200);
  const tempPassword = issued.body.data.tempPassword;
  assert.equal(tempPassword.length, 12);
  assert.match(tempPassword, /[A-Za-z]/);
  assert.match(tempPassword, /[0-9]/);
  assert.match(tempPassword, /[^A-Za-z0-9]/);
  assert.notEqual(target.password, beforeHash);
  assert.equal(await bcrypt.compare(tempPassword, target.password), true);
  assert.equal(target.tokenVersion, 1);

  const auditJson = JSON.stringify(events);
  assert.equal(auditJson.includes(tempPassword), false, 'mật khẩu không được ghi vào audit');
  const resetEvent = events.find((event) => event.action === 'admin.user.password_reset');
  assert.ok(resetEvent);
  assert.equal(String(resetEvent.targetId), String(target._id));
  assert.deepEqual(resetEvent.after, { tokenVersion: 1 });

  const replay = await request(app)
    .post(`/api/admin/accounts/${target._id}/temp-password`)
    .set('Cookie', [accessCookie(admin), cookie].join('; '))
    .send({});
  assert.equal(replay.status, 403);
  assert.equal(replay.body.data && replay.body.data.tempPassword, undefined);
});

test('temp-password: thiếu token xác thực bị từ chối 403', async () => {
  const admin = await seedUser({ role: 'admin' });
  const target = await seedUser({ role: 'customer' });

  const res = await request(app)
    .post(`/api/admin/accounts/${target._id}/temp-password`)
    .set('Cookie', accessCookie(admin))
    .send({});

  assert.equal(res.status, 403);
});

test('password: không áp dụng cho tài khoản admin hoặc chính mình', async () => {
  const admin = await seedUser({ role: 'admin' });
  const otherAdmin = await seedUser({ role: 'admin' });
  const target = await seedUser({ role: 'customer' });

  const self = await verify(admin, admin, ADMIN_PASSWORD);
  const adminTarget = await verify(admin, otherAdmin, ADMIN_PASSWORD);
  const customerTarget = await verify(admin, target, ADMIN_PASSWORD);

  assert.equal(self.status, 403);
  assert.equal(adminTarget.status, 403);
  assert.equal(customerTarget.status, 200);
});
