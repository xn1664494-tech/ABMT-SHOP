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

const RealOrder = require('../src/model/Order');
const fakeUserModel = createFakeUserModel();
installFakeUserModel(fakeUserModel);

const ctx = { orders: [], casCalls: [] };

const valueAtPath = (doc, path) =>
  path.split('.').reduce((acc, key) => (acc == null ? undefined : acc[key]), doc);

const matches = (doc, filter) =>
  Object.entries(filter || {}).every(([key, value]) => {
    if (key === '$or' && Array.isArray(value)) return value.some((sub) => matches(doc, sub));
    if (['_id', 'user'].includes(key)) return String(doc[key]) === String(value);
    if (value === null) {
      const actual = valueAtPath(doc, key);
      return actual === null || actual === undefined;
    }
    if (value && typeof value === 'object' && !(value instanceof Date)) {
      if ('$ne' in value) return valueAtPath(doc, key) !== value.$ne;
      if ('$nin' in value) return !value.$nin.some((item) => valueAtPath(doc, key) === item);
    }
    if (key === 'code' && value instanceof RegExp) return value.test(String(doc.code || ''));
    return valueAtPath(doc, key) === value;
  });

const fakeOrderModel = {
  ORDER_STATUSES: RealOrder.ORDER_STATUSES,
  ORDER_STATUS_FLOW: RealOrder.ORDER_STATUS_FLOW,
  RETURN_WINDOW_DAYS: RealOrder.RETURN_WINDOW_DAYS,
  RETURN_SHIP_DEADLINE_DAYS: RealOrder.RETURN_SHIP_DEADLINE_DAYS || 3,
  RETURN_REASON_CODES: RealOrder.RETURN_REASON_CODES,
  RETURN_IMAGE_MAX: RealOrder.RETURN_IMAGE_MAX || 6,
  calculateShippingFee: RealOrder.calculateShippingFee,
  canTransition: RealOrder.canTransition,
  findById(id) { return Promise.resolve(ctx.orders.find((o) => String(o._id) === String(id)) || null); },
  findOne(filter) { return Promise.resolve(ctx.orders.find((o) => matches(o, filter)) || null); },
  findOneAndUpdate(filter, update, options) {
    ctx.casCalls.push({ filter, update, options });
    const i = ctx.orders.findIndex((o) => matches(o, filter));
    if (i < 0) return Promise.resolve(null);
    const pushed = update.$push && update.$push.statusHistory;
    const next = {
      ...ctx.orders[i],
      ...(update.$set || {}),
      statusHistory: [...(ctx.orders[i].statusHistory || []), ...(pushed ? [pushed] : [])],
    };
    ctx.orders[i] = next;
    return Promise.resolve(options && options.new ? { ...next } : next);
  },
};
installFakeModel('../../src/model/Order', fakeOrderModel);

const Product = require('../src/model/Products');
const ProductSalesDaily = require('../src/model/ProductSalesDaily');
const request = require('supertest');
const app = require('../src/app');
const { setAuditPublisher } = require('../src/services/auditEvent');

const signToken = (p) => jwt.sign(p, process.env.JWT_SECRET, { expiresIn: '15m', issuer: 'abmt-shop', audience: 'abmt-shop-client' });
const seedUser = (o = {}) => fakeUserModel.create({ _id: new mongoose.Types.ObjectId().toString(), name: 'U', email: `u-${new mongoose.Types.ObjectId()}@e.com`, password: '$2a$10$abcdefghijklmnopqrstuv', role: 'customer', status: 'active', isDeleted: false, tokenVersion: 0, addresses: [], ...o });
const accessCookie = (u) => `accessToken=${signToken({ sub: String(u._id || u.id), role: u.role, ver: u.tokenVersion || 0 })}`;
const cookieOf = (res, name) => { const c = (res.headers['set-cookie'] || []).find((i) => i.startsWith(name + '=')); return c ? c.split(';')[0] : null; };
const getCsrf = async () => { const res = await request(app).get('/api/auth/csrf'); return { token: res.body.data.csrfToken, cookie: cookieOf(res, 'csrfToken') }; };
const send = async ({ method = 'patch', path, actor, body = {} }) => { const csrf = await getCsrf(); let req = request(app)[method](path).send(body); const cookies = []; if (actor) cookies.push(accessCookie(actor)); cookies.push(csrf.cookie); req = req.set('Cookie', cookies.join(';')).set('X-CSRF-Token', csrf.token); return req; };
const daysAgo = (d) => new Date(Date.now() - d * 24 * 60 * 60 * 1000);

const makeReturnOrder = (returnStatus = 'pending', overrides = {}) => ({
  _id: new mongoose.Types.ObjectId(),
  code: 'ORD-20261201-E45DBC',
  user: new mongoose.Types.ObjectId(),
  status: 'return_requested',
  paymentMethod: 'cod',
  paymentStatus: 'paid',
  items: [{ product: new mongoose.Types.ObjectId(), sku: 'SKU-1', qty: 1, unitPrice: 100000, lineTotal: 100000 }],
  shipment: { deliveredAt: daysAgo(2) },
  statusHistory: [{ status: 'return_requested', at: daysAgo(1), by: new mongoose.Types.ObjectId(), note: '' }],
  returnRequest: {
    status: returnStatus,
    reason: 'Lỗi sản phẩm',
    reasonCode: 'defective',
    requestedAt: daysAgo(1),
    requestedBy: new mongoose.Types.ObjectId(),
    approvedAt: ['approved', 'shipping_back', 'received'].includes(returnStatus) ? daysAgo(1) : null,
    shipDeadlineAt: ['approved', 'shipping_back'].includes(returnStatus) ? new Date(Date.now() + 2 * 86400000) : null,
    receivedAt: returnStatus === 'received' ? daysAgo(0) : null,
    method: ['shipping_back', 'received'].includes(returnStatus) ? 'dropoff' : (returnStatus === 'approved' ? 'pickup' : ''),
    pickup: returnStatus === 'approved' ? { date: null, note: '', address: '', carrier: '', trackingCode: '' } : null,
    dropoff: ['shipping_back', 'received'].includes(returnStatus) ? { carrier: 'GHTK', trackingCode: 'ghtk-12345678901234', handedOverAt: daysAgo(0) } : null,
    inspection: returnStatus === 'received' ? { result: 'ok', note: '', restock: true } : null,
    images: [],
    timeline: [{ status: 'pending', at: daysAgo(1), note: 'Lỗi sản phẩm' }],
  },
  ...overrides,
});

let events = [];
const o1 = Product.updateOne;
const o2 = ProductSalesDaily.bulkWrite;
test.beforeEach(() => { fakeUserModel.users.length = 0; ctx.orders = []; ctx.casCalls = []; events = []; setAuditPublisher(async (e) => { events.push(e); }); Product.updateOne = async () => ({ modifiedCount: 1 }); ProductSalesDaily.bulkWrite = async () => ({ ok: 1 }); });
test.afterEach(() => { setAuditPublisher(undefined); Product.updateOne = o1; ProductSalesDaily.bulkWrite = o2; });

const endpoint = (code) => `/api/admin/orders/${encodeURIComponent(code)}/return/process`;

test('return/process approve', async () => {
  const admin = await seedUser({ role: 'admin' });
  ctx.orders = [makeReturnOrder('pending')];
  const res = await send({ path: endpoint(ctx.orders[0].code), actor: admin, body: { action: 'approve' } });
  assert.equal(res.status, 200);
  assert.equal(res.body.data.returnRequest.status, 'approved');
});

test('return/process reject requires note', async () => {
  const admin = await seedUser({ role: 'admin' });
  ctx.orders = [makeReturnOrder('pending')];
  const res = await send({ path: endpoint(ctx.orders[0].code), actor: admin, body: { action: 'reject' } });
  assert.equal(res.status, 400);
});

test('return/process reject with note', async () => {
  const admin = await seedUser({ role: 'admin' });
  ctx.orders = [makeReturnOrder('pending')];
  const res = await send({ path: endpoint(ctx.orders[0].code), actor: admin, body: { action: 'reject', note: 'Không đủ điều kiện' } });
  assert.equal(res.status, 200);
  assert.equal(res.body.data.returnRequest.status, 'rejected');
});

test('return/process confirm_pickup', async () => {
  const admin = await seedUser({ role: 'admin' });
  ctx.orders = [makeReturnOrder('approved')];
  const res = await send({ path: endpoint(ctx.orders[0].code), actor: admin, body: { action: 'confirm_pickup', carrier: 'GHTK', trackingCode: 'ghtk-12345678901234', date: '2026-12-05' } });
  assert.equal(res.status, 200);
  assert.equal(res.body.data.returnRequest.status, 'approved');
  assert.equal(res.body.data.returnRequest.pickup.carrier, 'GHTK');
});

test('return/process mark_shipping', async () => {
  const admin = await seedUser({ role: 'admin' });
  ctx.orders = [makeReturnOrder('approved')];
  const res = await send({ path: endpoint(ctx.orders[0].code), actor: admin, body: { action: 'mark_shipping', carrier: 'GHTK', trackingCode: 'ghtk-12345678901234' } });
  assert.equal(res.status, 200);
  assert.equal(res.body.data.returnRequest.status, 'shipping_back');
});

test('return/process receive', async () => {
  const admin = await seedUser({ role: 'admin' });
  ctx.orders = [makeReturnOrder('shipping_back')];
  const res = await send({ path: endpoint(ctx.orders[0].code), actor: admin, body: { action: 'receive', result: 'ok', restock: true } });
  assert.equal(res.status, 200);
  assert.equal(res.body.data.returnRequest.status, 'received');
});

test('return/process refund', async () => {
  const admin = await seedUser({ role: 'admin' });
  ctx.orders = [makeReturnOrder('received')];
  const res = await send({ path: endpoint(ctx.orders[0].code), actor: admin, body: { action: 'refund', amount: 100000 } });
  assert.equal(res.status, 200);
  assert.equal(res.body.data.returnRequest.status, 'refunded');
});

test('return/process reject_after_inspection requires note', async () => {
  const admin = await seedUser({ role: 'admin' });
  ctx.orders = [makeReturnOrder('received')];
  const res = await send({ path: endpoint(ctx.orders[0].code), actor: admin, body: { action: 'reject_after_inspection' } });
  assert.equal(res.status, 400);
});

test('return/process reject_after_inspection with note', async () => {
  const admin = await seedUser({ role: 'admin' });
  ctx.orders = [makeReturnOrder('received')];
  const res = await send({ path: endpoint(ctx.orders[0].code), actor: admin, body: { action: 'reject_after_inspection', note: 'Hàng không đúng' } });
  assert.equal(res.status, 200);
  assert.equal(res.body.data.returnRequest.status, 'rejected');
});

test('return/process case-insensitive code', async () => {
  const admin = await seedUser({ role: 'admin' });
  ctx.orders = [makeReturnOrder('pending')];
  const lower = ctx.orders[0].code.toLowerCase();
  const res = await send({ path: endpoint(lower), actor: admin, body: { action: 'approve' } });
  assert.equal(res.status, 200);
});
