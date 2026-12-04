const test = require('node:test');
const assert = require('node:assert/strict');
const jwt = require('jsonwebtoken');
const mongoose = require('mongoose');

process.env.JWT_SECRET = 'test-jwt-secret-at-least-32-characters-long';
process.env.JWT_ACCESS_EXPIRES_IN = '15m';
process.env.JWT_REFRESH_EXPIRES_IN = '7d';
process.env.NODE_ENV = 'test';
process.env.APP_ORIGIN = 'http://localhost:3000';

const { createFakeUserModel, installFakeUserModel } = require('./support/fakeUserModel');
const { installFakeModel } = require('./support/fakeCartModels');

const fakeUserModel = createFakeUserModel();
installFakeUserModel(fakeUserModel);

const notifs = [];
const fakeNotification = {
  _rows: notifs,
  async create(doc) {
    const row = { ...doc, _id: new mongoose.Types.ObjectId().toString(), createdAt: new Date() };
    notifs.push(row);
    return row;
  },
  find(filter = {}) {
    let rows = notifs.filter((r) => match(r, filter));
    const q = {
      sort() { rows.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt) || String(b._id).localeCompare(String(a._id))); return q; },
      limit(n) { rows = rows.slice(0, n); return q; },
      select() { return q; },
      lean() { return Promise.resolve(rows.map(clone)); },
      then(res, rej) { return q.lean().then(res, rej); },
      catch(rej) { return q.lean().catch(rej); },
    };
    return q;
  },
  findOne(filter = {}) {
    const rows = notifs.filter((r) => match(r, filter)).sort((a,b)=>new Date(b.createdAt)-new Date(a.createdAt));
    const row = rows[0] ? clone(rows[0]) : null;
    const q = {
      select() { return q; },
      lean() { return Promise.resolve(row); },
      then(res, rej) { return Promise.resolve(row).then(res, rej); },
      catch(rej) { return Promise.resolve(row).catch(rej); },
    };
    return q;
  },
  async countDocuments(filter = {}) {
    return notifs.filter((r) => match(r, filter)).length;
  },
  findOneAndUpdate(filter = {}, update = {}) {
    const row = notifs.find((r) => match(r, filter));
    const exec = async () => {
      if (!row) return null;
      if (update.$set) Object.assign(row, update.$set);
      return clone(row);
    };
    const q = {
      lean() { return { then(res, rej){ return exec().then(res, rej); }, catch(rej){ return exec().catch(rej); } }; },
      then(res, rej) { return exec().then(res, rej); },
      catch(rej) { return exec().catch(rej); },
    };
    return q;
  },
  async updateMany(filter = {}, update = {}) {
    let count = 0;
    notifs.forEach((r) => { if (match(r, filter)) { if (update.$set) Object.assign(r, update.$set); count++; } });
    return { modifiedCount: count };
  },
};

function clone(o) { return JSON.parse(JSON.stringify(o)); }
function match(row, filter) {
  return Object.keys(filter).every((key) => {
    const cond = filter[key];
    const val = row[key];
    if (cond && typeof cond === 'object' && !Array.isArray(cond) && !(cond instanceof Date)) {
      if (cond.$gte instanceof Date) return new Date(val) >= cond.$gte;
      if (cond.$lt instanceof Date) return new Date(val) < cond.$lt;
      if (cond.$ne !== undefined) return String(val) !== String(cond.$ne);
      if (cond.$nin) return !cond.$nin.includes(val);
    }
    if (cond === null) return val == null;
    if (val == null) return false;
    return String(val) === String(cond);
  });
}

installFakeModel('../../src/model/Notification', fakeNotification);

const request = require('supertest');
const app = require('../src/app');
const notificationService = require('../src/services/notificationService');

const signToken = (p) => jwt.sign(p, process.env.JWT_SECRET, { expiresIn: '15m', issuer: 'abmt-shop', audience: 'abmt-shop-client' });
const seedUser = (o = {}) => fakeUserModel.create({ _id: new mongoose.Types.ObjectId().toString(), name: 'User', email: `u-${new mongoose.Types.ObjectId()}@example.com`, password: '$2a$10$abcdefghijklmnopqrstuv', role: 'customer', status: 'active', isDeleted: false, tokenVersion: 0, addresses: [], ...o });
const accessCookie = (u) => `accessToken=${signToken({ sub: String(u._id || u.id), role: u.role, ver: u.tokenVersion || 0 })}`;
const cookieOf = (res, name) => { const c = (res.headers['set-cookie'] || []).find((i) => i.startsWith(name + '=')); return c ? c.split(';')[0] : null; };
const getCsrf = async (agent) => { const res = await (agent || request(app)).get('/api/auth/csrf'); return { token: res.body.data.csrfToken, cookie: cookieOf(res, 'csrfToken') }; };

test.beforeEach(() => { fakeUserModel.users.length = 0; notifs.length = 0; });

test('notify tao thong bao va chong trung trong 60 giay', async () => {
  const user = await seedUser({ role: 'customer' });
  const first = await notificationService.notify({ to: user._id, type: 'order_confirmed', title: 'Đơn đã xác nhận', body: 'Đơn DH1', link: '/orders/DH1', data: { orderCode: 'DH1' } });
  const dup = await notificationService.notify({ to: user._id, type: 'order_confirmed', title: 'Đơn đã xác nhận', body: 'Đơn DH1', link: '/orders/DH1', data: { orderCode: 'DH1' } });
  const other = await notificationService.notify({ to: user._id, type: 'order_shipping', title: 'Đang giao', body: 'Đơn DH1', link: '/orders/DH1', data: { orderCode: 'DH1' } });

  assert.ok(first);
  assert.equal(dup, null);
  assert.ok(other);
  assert.equal(notifs.length, 2);
});

test('API thong bao: chi doc cua chinh minh, dem chua doc, danh dau da doc', async () => {
  const a = await seedUser({ role: 'customer', email: 'a@example.com' });
  const b = await seedUser({ role: 'customer', email: 'b@example.com' });
  await notificationService.notify({ to: a._id, type: 'system', title: 'A1', body: 'for a', link: '/orders/1' });
  await notificationService.notify({ to: b._id, type: 'system', title: 'B1', body: 'for b', link: '/orders/2' });

  const listA = await request(app).get('/api/notifications').set('Cookie', accessCookie(a));
  assert.equal(listA.status, 200);
  assert.equal(listA.body.data.items.length, 1);
  assert.equal(listA.body.data.items[0].title, 'A1');

  const countA = await request(app).get('/api/notifications/unread-count').set('Cookie', accessCookie(a));
  assert.equal(countA.status, 200);
  assert.equal(countA.body.data.count, 1);

  const csrf = await getCsrf();
  const id = listA.body.data.items[0].id;
  const read = await request(app)
    .post(`/api/notifications/${id}/read`)
    .set('Cookie', [accessCookie(a), csrf.cookie].join('; '))
    .set('X-CSRF-Token', csrf.token);
  assert.equal(read.status, 200);

  const countAfter = await request(app).get('/api/notifications/unread-count').set('Cookie', accessCookie(a));
  assert.equal(countAfter.body.data.count, 0);

  // user b cannot read a's notification
  const csrfB = await getCsrf();
  const readB = await request(app)
    .post(`/api/notifications/${id}/read`)
    .set('Cookie', [accessCookie(b), csrfB.cookie].join('; '))
    .set('X-CSRF-Token', csrfB.token);
  assert.equal(readB.status, 200);
  assert.equal(readB.body.data.item, null);
});

test('read-all danh dau da doc tat ca', async () => {
  const a = await seedUser({ role: 'customer' });
  await notificationService.notify({ to: a._id, type: 'system', title: 'A1', body: '', link: '/orders/1' });
  await notificationService.notify({ to: a._id, type: 'system', title: 'A2', body: '', link: '/orders/2' });
  const csrf = await getCsrf();
  const res = await request(app)
    .post('/api/notifications/read-all')
    .set('Cookie', [accessCookie(a), csrf.cookie].join('; '))
    .set('X-CSRF-Token', csrf.token);
  assert.equal(res.status, 200);
  const count = await request(app).get('/api/notifications/unread-count').set('Cookie', accessCookie(a));
  assert.equal(count.body.data.count, 0);
});

test('loi thong bao khong lam hong notify (tra null)', async () => {
  const broken = {
    ...fakeNotification,
    async create() { throw new Error('db down'); },
    findOne() { return { select() { return this; }, lean() { return Promise.reject(new Error('db down')); }, then() { return Promise.reject(new Error('db down')); } }; },
  };
  installFakeModel('../../src/model/Notification', broken);
  delete require.cache[require.resolve('../src/services/notificationService')];
  const brokenService = require('../src/services/notificationService');
  const result = await brokenService.notify({ to: new mongoose.Types.ObjectId().toString(), type: 'x', title: 't', body: 'b', link: '/x' });
  assert.equal(result, null);
  installFakeModel('../../src/model/Notification', fakeNotification);
  delete require.cache[require.resolve('../src/services/notificationService')];
});
