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

// Minimal RolePermission fake
const rolePermStore = [];
const fakeRolePermission = {
  find(filter = {}) {
    let rows = [...rolePermStore];
    if (filter.role && filter.role.$in) rows = rows.filter((r) => filter.role.$in.includes(r.role));
    const result = rows.map((r) => ({ ...r }));
    const q = {
      lean() { return Promise.resolve(result); },
      then(res, rej) { return Promise.resolve(result).then(res, rej); },
      catch(rej) { return Promise.resolve(result).catch(rej); },
    };
    return q;
  },
  async findOneAndUpdate(filter, update, opts) {
    const idx = rolePermStore.findIndex((r) => r.role === filter.role);
    const doc = { ...(idx >= 0 ? rolePermStore[idx] : {}), ...(update.$set || {}) };
    if (idx >= 0) rolePermStore[idx] = doc; else if (opts && opts.upsert) rolePermStore.push(doc);
    return doc;
  },
  async updateOne(filter, update, opts) {
    return this.findOneAndUpdate(filter, update, opts);
  },
};
installFakeModel('../../src/model/RolePermission', fakeRolePermission);

// Minimal Order fake for summary
installFakeModel('../../src/model/Order', {
  async aggregate() { return [{ _id: null, orderCount: 2, totalSpent: 500000, lastOrderAt: new Date('2026-12-01T00:00:00Z') }]; },
});

const request = require('supertest');
const app = require('../src/app');
const { setAuditPublisher } = require('../src/services/auditEvent');
const { refreshRolePermissionsCache, setRoleSectionsCache, getDefaultRoleSections } = require('../src/config/permissions');

const signToken = (p) => jwt.sign(p, process.env.JWT_SECRET, { expiresIn: '15m', issuer: 'abmt-shop', audience: 'abmt-shop-client' });
const seedUser = (o = {}) => fakeUserModel.create({ _id: new mongoose.Types.ObjectId().toString(), name: 'User', email: `u-${new mongoose.Types.ObjectId()}@example.com`, password: '$2a$10$abcdefghijklmnopqrstuv', role: 'customer', status: 'active', isDeleted: false, tokenVersion: 0, addresses: [], phone: '0912345678', phoneVerified: true, createdAt: new Date('2026-01-01T00:00:00Z'), lastLoginAt: new Date('2026-12-01T00:00:00Z'), ...o });
const accessCookie = (u) => `accessToken=${signToken({ sub: String(u._id || u.id), role: u.role, ver: u.tokenVersion || 0 })}`;
const cookieOf = (res, name) => { const c = (res.headers['set-cookie'] || []).find((i) => i.startsWith(name + '=')); return c ? c.split(';')[0] : null; };
const getCsrf = async (agent) => { const res = await (agent || request(app)).get('/api/auth/csrf'); return { token: res.body.data.csrfToken, cookie: cookieOf(res, 'csrfToken') }; };

let events = [];
test.beforeEach(async () => {
  fakeUserModel.users.length = 0;
  rolePermStore.length = 0;
  events = [];
  setAuditPublisher(async (e) => { events.push(e); });
  setRoleSectionsCache(getDefaultRoleSections());
});
test.afterEach(() => { setAuditPublisher(undefined); });

test('chi tiet tai khoan mac dinh che thong tin, reveal ghi audit', async () => {
  const admin = await seedUser({ role: 'admin', name: 'Admin' });
  const target = await seedUser({ role: 'customer', name: 'Nguyen Van A', email: 'customer.long@example.com', phone: '0987654330' });

  const masked = await request(app).get(`/api/admin/users/${target._id}`).set('Cookie', accessCookie(admin));
  assert.equal(masked.status, 200);
  assert.equal(masked.body.data.revealed, false);
  assert.notEqual(masked.body.data.user.email, 'customer.long@example.com');
  assert.match(masked.body.data.user.email, /\*+@example\.com/);
  assert.notEqual(masked.body.data.user.phone, '0987654330');

  const revealed = await request(app).get(`/api/admin/users/${target._id}?reveal=1`).set('Cookie', accessCookie(admin));
  assert.equal(revealed.status, 200);
  assert.equal(revealed.body.data.revealed, true);
  assert.equal(revealed.body.data.user.email, 'customer.long@example.com');
  assert.equal(revealed.body.data.user.phone, '0987654330');
  assert.ok(events.some((e) => e.action === 'user.reveal' && String(e.targetId) === String(target._id)));
});

test('CRUD: khong xoa chinh minh va khong xoa admin cuoi cung', async () => {
  const admin = await seedUser({ role: 'admin', name: 'Admin' });
  const csrf = await getCsrf();

  const selfDel = await request(app).delete(`/api/admin/users/${admin._id}`)
    .set('Cookie', [accessCookie(admin), csrf.cookie].join('; '))
    .set('X-CSRF-Token', csrf.token);
  assert.equal(selfDel.status, 403);

  const lastAdminDel = await request(app).delete(`/api/admin/users/${admin._id}`)
    .set('Cookie', [accessCookie(admin), csrf.cookie].join('; '))
    .set('X-CSRF-Token', csrf.token);
  assert.equal(lastAdminDel.status, 403);

  const admin2 = await seedUser({ role: 'admin', name: 'Admin 2' });
  const del = await request(app).delete(`/api/admin/users/${admin2._id}`)
    .set('Cookie', [accessCookie(admin), csrf.cookie].join('; '))
    .set('X-CSRF-Token', csrf.token);
  assert.equal(del.status, 200);
  assert.equal(del.body.data.user.isDeleted, true);
});

test('CRUD: tao, sua, khoi phuc, reset mat khau', async () => {
  const admin = await seedUser({ role: 'admin' });
  const csrf = await getCsrf();

  const created = await request(app).post('/api/admin/users')
    .set('Cookie', [accessCookie(admin), csrf.cookie].join('; '))
    .set('X-CSRF-Token', csrf.token)
    .send({ name: 'Nhan vien', email: 'staff-new@example.com', role: 'hr' });
  assert.equal(created.status, 201);
  assert.ok(created.body.data.tempPassword);
  assert.equal(created.body.data.user.email, 'staff-new@example.com');

  const id = String((fakeUserModel.users.find((u) => u.email === 'staff-new@example.com') || {})._id || created.body.data.user.id);
  const updated = await request(app).put(`/api/admin/users/${id}`)
    .set('Cookie', [accessCookie(admin), csrf.cookie].join('; '))
    .set('X-CSRF-Token', csrf.token)
    .send({ name: 'Nhan vien Updated', email: 'staff-new@example.com', role: 'pr', status: 'active' });
  if (updated.status !== 200) require('fs').writeFileSync('tmp-upd.json', JSON.stringify(updated.body));
  assert.equal(updated.status, 200);
  assert.equal(updated.body.data.user.role, 'pr');

  const deleted = await request(app).delete(`/api/admin/users/${id}`)
    .set('Cookie', [accessCookie(admin), csrf.cookie].join('; '))
    .set('X-CSRF-Token', csrf.token);
  assert.equal(deleted.status, 200);

  const restored = await request(app).patch(`/api/admin/users/${id}/restore`)
    .set('Cookie', [accessCookie(admin), csrf.cookie].join('; '))
    .set('X-CSRF-Token', csrf.token)
    .send({});
  assert.equal(restored.status, 200);
  assert.equal(restored.body.data.user.isDeleted, false);

  const reset = await request(app).post(`/api/admin/users/${id}/reset-password`)
    .set('Cookie', [accessCookie(admin), csrf.cookie].join('; '))
    .set('X-CSRF-Token', csrf.token)
    .send({});
  assert.equal(reset.status, 200);
  assert.ok(reset.body.data.tempPassword);
});

test('ma tran quyen anh huong dung route', async () => {
  const admin = await seedUser({ role: 'admin' });
  const hr = await seedUser({ role: 'hr' });
  const csrf = await getCsrf();

  // remove hr access to accounts
  const matrix = getDefaultRoleSections();
  delete matrix.hr['accounts.customers'];
  delete matrix.hr['accounts.staff'];
  const put = await request(app).put('/api/admin/permissions/matrix')
    .set('Cookie', [accessCookie(admin), csrf.cookie].join('; '))
    .set('X-CSRF-Token', csrf.token)
    .send({ matrix });
  assert.equal(put.status, 200);

  await refreshRolePermissionsCache({ force: true });
  const res = await request(app).get('/api/admin/users').set('Cookie', accessCookie(hr));
  assert.equal(res.status, 403);
});

test('accounts/add tu choi email bi che bang thong bao tieng Viet theo truong', async () => {
  const csrf = await getCsrf();
  const res = await request(app)
    .post('/api/auth/accounts/add')
    .set('Cookie', csrf.cookie)
    .set('X-CSRF-Token', csrf.token)
    .send({ email: 'te***@gmail.com', password: 'Password123!' });
  assert.equal(res.status, 400);
  const details = res.body.details || (res.body.data && res.body.data.details) || [];
  assert.ok(details.some((d) => d.field === 'email' && d.message === 'Email không hợp lệ'));
});

test('switcher add/switch: add tai khoan bang mat khau va chuyen', async () => {
  const bcrypt = require('bcryptjs');
  const password = 'Password123!';
  const hash = await bcrypt.hash(password, 10);
  const userA = await seedUser({ role: 'admin', email: 'a@example.com', password: hash });
  const userB = await seedUser({ role: 'hr', email: 'b@example.com', password: hash });

  const agent = request.agent(app);
  const csrf = await getCsrf(agent);
  // login A
  await agent.post('/api/auth/login').set('X-CSRF-Token', csrf.token).send({ email: 'a@example.com', password });

  // add B
  const csrf2 = await getCsrf(agent);
  const add = await agent.post('/api/auth/accounts/add').set('X-CSRF-Token', csrf2.token).send({ email: 'b@example.com', password });
  assert.equal(add.status, 200);
  assert.equal(add.body.data.user.email, 'b@example.com');

  // list accounts should include both
  const csrf3 = await getCsrf(agent);
  const list = await agent.get('/api/auth/accounts').set('X-CSRF-Token', csrf3.token);
  assert.equal(list.status, 200);
  const ids = list.body.data.accounts.map((a) => a.id);
  assert.ok(ids.includes(String(userA._id)));
  assert.ok(ids.includes(String(userB._id)));

  // switch back to A
  const csrf4 = await getCsrf(agent);
  const sw = await agent.post('/api/auth/switch').set('X-CSRF-Token', csrf4.token).send({ userId: String(userA._id) });
  assert.equal(sw.status, 200);
  assert.equal(sw.body.data.user.email, 'a@example.com');
});
