const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const jwt = require('jsonwebtoken');
const mongoose = require('mongoose');

process.env.JWT_SECRET = 'test-jwt-secret-at-least-32-characters-long';
process.env.JWT_ACCESS_EXPIRES_IN = '15m';
process.env.JWT_REFRESH_EXPIRES_IN = '7d';
process.env.NODE_ENV = 'test';
process.env.APP_ORIGIN = 'http://localhost:3000';
// Giới hạn nhỏ để test nhánh quá dung lượng mà không cần tạo tệp 5MB.
process.env.RETURN_IMAGE_MAX_BYTES = '1024';

const { createFakeUserModel, installFakeUserModel } = require('./support/fakeUserModel');
const { installFakeModel } = require('./support/fakeCartModels');

// Muon static that cua Order (flow/canTransition/RETURN_WINDOW_DAYS) truoc khi
// cai fake model. Khong ket noi MongoDB.
const RealOrder = require('../src/model/Order');

const fakeUserModel = createFakeUserModel();
installFakeUserModel(fakeUserModel);

const ctx = {
  orders: [],
  casCalls: [],
  findByIdImpl: null,
  findOneImpl: null,
  findOneAndUpdateImpl: null,
};

const valueAtPath = (doc, path) =>
  path.split('.').reduce((acc, key) => (acc == null ? undefined : acc[key]), doc);

const matches = (doc, filter) =>
  Object.entries(filter).every(([key, value]) => {
    if (key === '$or' && Array.isArray(value)) {
      return value.some((sub) => matches(doc, sub));
    }
    if (key === '$and' && Array.isArray(value)) {
      return value.every((sub) => matches(doc, sub));
    }
    if (['_id', 'user'].includes(key)) {
      return String(doc[key]) === String(value);
    }
    if (value === null) {
      const actual = valueAtPath(doc, key);
      return actual === null || actual === undefined;
    }
    if (value && typeof value === 'object' && !(value instanceof Date)) {
      if ('$ne' in value) {
        return valueAtPath(doc, key) !== value.$ne;
      }
      if ('$nin' in value) {
        return !value.$nin.some((item) => valueAtPath(doc, key) === item);
      }
    }
    return valueAtPath(doc, key) === value;
  });

const defaultFindById = (id) =>
  Promise.resolve(
    ctx.orders.find((order) => String(order._id) === String(id)) || null,
  );

const defaultFindOne = (filter) =>
  Promise.resolve(
    ctx.orders.find((order) => matches(order, filter)) || null,
  );

const defaultFindOneAndUpdate = async (filter, update, options) => {
  const index = ctx.orders.findIndex((order) => matches(order, filter));
  if (index < 0) return null;

  const pushed = update.$push && update.$push.statusHistory;
  const next = {
    ...ctx.orders[index],
    ...(update.$set || {}),
    statusHistory: [
      ...(ctx.orders[index].statusHistory || []),
      ...(pushed ? [pushed] : []),
    ],
  };
  ctx.orders[index] = next;
  return options && options.new ? { ...next } : next;
};

const fakeOrderModel = {
  ORDER_STATUSES: RealOrder.ORDER_STATUSES,
  ORDER_STATUS_FLOW: RealOrder.ORDER_STATUS_FLOW,
  RETURN_WINDOW_DAYS: RealOrder.RETURN_WINDOW_DAYS,
  calculateShippingFee: RealOrder.calculateShippingFee,
  canTransition: RealOrder.canTransition,
  findById(id) {
    return (ctx.findByIdImpl || defaultFindById)(id);
  },
  findOne(filter) {
    return (ctx.findOneImpl || defaultFindOne)(filter);
  },
  findOneAndUpdate(filter, update, options) {
    ctx.casCalls.push({ filter, update, options });
    return (ctx.findOneAndUpdateImpl || defaultFindOneAndUpdate)(
      filter,
      update,
      options,
    );
  },
};

installFakeModel('../../src/model/Order', fakeOrderModel);

const Product = require('../src/model/Products');
const ProductSalesDaily = require('../src/model/ProductSalesDaily');

const request = require('supertest');
const app = require('../src/app');
const { setAuditPublisher } = require('../src/services/auditEvent');

const signToken = (payload) =>
  jwt.sign(payload, process.env.JWT_SECRET, {
    expiresIn: '15m',
    issuer: 'abmt-shop',
    audience: 'abmt-shop-client',
  });

const seedUser = (overrides = {}) =>
  fakeUserModel.create({
    _id: new mongoose.Types.ObjectId().toString(),
    name: 'Nguoi Dung',
    email: `user-${new mongoose.Types.ObjectId()}@example.com`,
    password: '$2a$10$abcdefghijklmnopqrstuv',
    role: 'customer',
    status: 'active',
    isDeleted: false,
    tokenVersion: 0,
    addresses: [],
    ...overrides,
  });

const accessCookie = (user) =>
  `accessToken=${signToken({
    sub: String(user._id || user.id),
    role: user.role,
    ver: user.tokenVersion || 0,
  })}`;

const cookieOf = (res, name) => {
  const cookie = (res.headers['set-cookie'] || []).find((item) =>
    item.startsWith(`${name}=`),
  );
  return cookie ? cookie.split(';')[0] : null;
};

const getCsrf = async () => {
  const res = await request(app).get('/api/auth/csrf');
  return {
    token: res.body.data.csrfToken,
    cookie: cookieOf(res, 'csrfToken'),
  };
};

const send = async ({ method = 'post', path, actor = null, body = {} }) => {
  const csrf = await getCsrf();
  let req = request(app)[method](path).send(body);

  const cookies = [];
  if (actor) cookies.push(accessCookie(actor));
  cookies.push(csrf.cookie);
  req = req.set('Cookie', cookies.join('; '));
  req = req.set('X-CSRF-Token', csrf.token);

  return req;
};

const sendUpload = async ({ path, actor = null, buffer, filename, contentType, field = 'image' }) => {
  const csrf = await getCsrf();
  const cookies = [];
  if (actor) cookies.push(accessCookie(actor));
  cookies.push(csrf.cookie);

  return request(app)
    .post(path)
    .set('Cookie', cookies.join('; '))
    .set('X-CSRF-Token', csrf.token)
    .attach(field, buffer, { filename, contentType });
};

const jpegBuffer = (size = 64) => {
  const buffer = Buffer.alloc(Math.max(size, 12));
  buffer[0] = 0xff;
  buffer[1] = 0xd8;
  buffer[2] = 0xff;
  buffer[3] = 0xe0;
  buffer.fill(0x01, 4);
  return buffer;
};

const daysAgo = (days) => new Date(Date.now() - days * 24 * 60 * 60 * 1000);

const makeOrder = (status = 'delivered', overrides = {}) => ({
  _id: new mongoose.Types.ObjectId(),
  code: 'ORD-20261201-000001',
  user: new mongoose.Types.ObjectId(),
  status,
  paymentMethod: 'cod',
  paymentStatus: status === 'delivered' || status === 'completed' ? 'paid' : 'unpaid',
  items: [
    {
      product: new mongoose.Types.ObjectId(),
      sku: 'SP-AO-001-M-DEN',
      qty: 1,
      unitPrice: 199000,
      lineTotal: 199000,
    },
  ],
  shipment: { deliveredAt: daysAgo(2) },
  statusHistory: [
    {
      status,
      at: daysAgo(2),
      by: new mongoose.Types.ObjectId(),
      note: '',
    },
  ],
  ...overrides,
});

let events = [];
let restoreCalls = 0;
let salesWrites = 0;
const originalUpdateOne = Product.updateOne;
const originalBulkWrite = ProductSalesDaily.bulkWrite;

test.beforeEach(() => {
  fakeUserModel.users.length = 0;
  ctx.orders = [];
  ctx.casCalls = [];
  ctx.findByIdImpl = null;
  ctx.findOneImpl = null;
  ctx.findOneAndUpdateImpl = null;

  events = [];
  restoreCalls = 0;
  salesWrites = 0;
  setAuditPublisher(async (event) => {
    events.push(event);
  });

  Product.updateOne = async () => {
    restoreCalls += 1;
    return { modifiedCount: 1 };
  };
  ProductSalesDaily.bulkWrite = async () => {
    salesWrites += 1;
    return { ok: 1 };
  };
});

test.afterEach(() => {
  setAuditPublisher(undefined);
  Product.updateOne = originalUpdateOne;
  ProductSalesDaily.bulkWrite = originalBulkWrite;
});

/* ------------------------------------------------------------------ */
/* POST /api/orders/:code/return                                       */
/* ------------------------------------------------------------------ */

test('T7-2: guest yeu cau hoan tra bi 401', async () => {
  const order = makeOrder();
  ctx.orders = [order];

  const res = await request(app)
    .post(`/api/orders/${order._id}/return`)
    .send({ reason: 'Loi' });

  assert.equal(res.status, 401);
  assert.equal(ctx.casCalls.length, 0);
});

test('T7-2: khong phai owner bi 403', async () => {
  const customer = await seedUser({ role: 'customer' });
  const other = await seedUser({ role: 'customer' });
  const order = makeOrder('delivered', {
    user: new mongoose.Types.ObjectId(String(other._id)),
  });
  ctx.orders = [order];

  const res = await send({
    path: `/api/orders/${order._id}/return`,
    actor: customer,
    body: { reason: 'Loi' },
  });

  assert.equal(res.status, 403);
  assert.equal(ctx.casCalls.length, 0);
});

test('T7-2: thieu ly do bi 400 ORDER_RETURN_REASON_REQUIRED', async () => {
  const customer = await seedUser({ role: 'customer' });
  const order = makeOrder();
  order.user = new mongoose.Types.ObjectId(String(customer._id));
  ctx.orders = [order];

  const res = await send({
    path: `/api/orders/${order._id}/return`,
    actor: customer,
    body: { reason: '   ' },
  });

  assert.equal(res.status, 400);
  assert.equal(res.body.code, 'ORDER_RETURN_REASON_REQUIRED');
  assert.equal(ctx.casCalls.length, 0);
});

test('T7-2: owner gui ly do hop le -> 200, returnRequest pending + audit', async () => {
  const customer = await seedUser({ role: 'customer' });
  const order = makeOrder();
  order.user = new mongoose.Types.ObjectId(String(customer._id));
  ctx.orders = [order];

  const res = await send({
    path: `/api/orders/${order._id}/return`,
    actor: customer,
    body: { reason: 'Sản phẩm bị lỗi' },
  });

  assert.equal(res.status, 200);
  assert.equal(res.body.success, true);
  assert.equal(res.body.data.status, 'return_requested');
  assert.equal(res.body.data.returnRequest.status, 'pending');
  assert.equal(res.body.data.returnRequest.reason, 'Sản phẩm bị lỗi');

  assert.equal(ctx.orders[0].status, 'return_requested');
  assert.equal(ctx.orders[0].returnRequest.status, 'pending');
  assert.equal(String(ctx.orders[0].returnRequest.requestedBy), String(customer._id));

  const cas = ctx.casCalls[0];
  assert.equal(cas.filter.status, 'delivered');
  assert.equal(cas.filter['returnRequest.status'].$ne, 'pending');
  assert.equal(cas.update.$set.status, 'return_requested');
  assert.equal(cas.update.$push.statusHistory.status, 'return_requested');
  assert.equal(cas.update.$push.statusHistory.note, 'Sản phẩm bị lỗi');
  assert.equal(cas.update.$push.statusHistory.actorRole, 'customer');

  assert.equal(events.length, 1);
  assert.equal(events[0].action, 'customer.order.return.requested');
  assert.equal(events[0].actorRole, 'customer');
});

test('T7-2: don qua 7 ngay bi 409 ORDER_RETURN_WINDOW_EXPIRED', async () => {
  const customer = await seedUser({ role: 'customer' });
  const order = makeOrder('delivered', { shipment: { deliveredAt: daysAgo(8) } });
  order.user = new mongoose.Types.ObjectId(String(customer._id));
  ctx.orders = [order];

  const res = await send({
    path: `/api/orders/${order._id}/return`,
    actor: customer,
    body: { reason: 'Sản phẩm bị lỗi' },
  });

  assert.equal(res.status, 409);
  assert.equal(res.body.code, 'ORDER_RETURN_WINDOW_EXPIRED');
  assert.equal(ctx.casCalls.length, 0);
});

test('T7-2: don pending khong duoc yeu cau hoan tra (409)', async () => {
  const customer = await seedUser({ role: 'customer' });
  const order = makeOrder('pending', { paymentStatus: 'unpaid', shipment: {} });
  order.user = new mongoose.Types.ObjectId(String(customer._id));
  ctx.orders = [order];

  const res = await send({
    path: `/api/orders/${order._id}/return`,
    actor: customer,
    body: { reason: 'Sản phẩm bị lỗi' },
  });

  assert.equal(res.status, 409);
  assert.equal(ctx.casCalls.length, 0);
});

/* ------------------------------------------------------------------ */
/* PATCH /api/admin/orders/:code/return                                */
/* ------------------------------------------------------------------ */

const patchReturn = ({ actor, code, body }) =>
  send({ method: 'patch', path: `/api/admin/orders/${code}/return`, actor, body });

test('T7-3: admin duyet yeu cau -> returned, hoan kho 1 lan, paid -> refunded', async () => {
  const admin = await seedUser({ role: 'admin' });
  const order = makeOrder('return_requested', {
    paymentStatus: 'paid',
    returnRequest: {
      reason: 'Sản phẩm bị lỗi',
      requestedAt: daysAgo(1),
      requestedBy: new mongoose.Types.ObjectId(),
      status: 'pending',
      adminNote: '',
      resolvedAt: null,
      resolvedBy: null,
    },
  });
  ctx.orders = [order];

  const res = await patchReturn({
    actor: admin,
    code: order.code,
    body: { action: 'approve', note: 'Đã kiểm tra' },
  });

  assert.equal(res.status, 200);
  assert.equal(res.body.success, true);
  assert.equal(res.body.data.status, 'returned');

  const updated = ctx.orders[0];
  assert.equal(updated.status, 'returned');
  assert.equal(updated.returnRequest.status, 'approved');
  assert.equal(updated.returnRequest.adminNote, 'Đã kiểm tra');
  assert.ok(updated.returnRequest.resolvedAt);
  assert.equal(String(updated.returnRequest.resolvedBy), String(admin._id));
  // Lý do của khách không bị ghi đè.
  assert.equal(updated.returnRequest.reason, 'Sản phẩm bị lỗi');
  assert.equal(updated.paymentStatus, 'refunded');
  assert.ok(updated.stockRestoredAt);
  assert.equal(restoreCalls, 1);

  const cas = ctx.casCalls[0];
  assert.equal(cas.filter.status, 'return_requested');
  assert.equal(cas.filter['returnRequest.status'], 'pending');
  assert.equal(cas.update.$set.status, 'returned');
  assert.equal(cas.update.$set.paymentStatus, 'refunded');

  assert.equal(events.length, 1);
  assert.equal(events[0].action, 'admin.order.return.approved');
  assert.deepEqual(events[0].before, {
    status: 'return_requested',
    returnRequestStatus: 'pending',
  });
  assert.deepEqual(events[0].after, {
    status: 'returned',
    returnRequestStatus: 'approved',
  });
});

test('T7-3: admin duyet don chua thu tien giu nguyen paymentStatus', async () => {
  const admin = await seedUser({ role: 'admin' });
  const order = makeOrder('return_requested', {
    paymentStatus: 'unpaid',
    returnRequest: {
      reason: 'Hàng chưa về',
      requestedAt: daysAgo(1),
      status: 'pending',
    },
  });
  ctx.orders = [order];

  const res = await patchReturn({
    actor: admin,
    code: order.code,
    body: { action: 'approve' },
  });

  assert.equal(res.status, 200);
  assert.equal(ctx.orders[0].paymentStatus, 'unpaid');
  assert.equal(restoreCalls, 1);
});

test('T7-3: admin duyet khi da co stockRestoredAt thi khong hoan kho lan 2', async () => {
  const admin = await seedUser({ role: 'admin' });
  const order = makeOrder('return_requested', {
    stockRestoredAt: daysAgo(3),
    returnRequest: {
      reason: 'Sản phẩm bị lỗi',
      requestedAt: daysAgo(1),
      status: 'pending',
    },
  });
  ctx.orders = [order];

  const res = await patchReturn({
    actor: admin,
    code: order.code,
    body: { action: 'approve' },
  });

  assert.equal(res.status, 200);
  assert.equal(restoreCalls, 0, 'khong duoc hoan kho lan thu hai');
});

test('T7-3: admin tu choi thieu note bi 400 ORDER_RETURN_NOTE_REQUIRED', async () => {
  const admin = await seedUser({ role: 'admin' });
  const order = makeOrder('return_requested', {
    returnRequest: {
      reason: 'Sản phẩm bị lỗi',
      requestedAt: daysAgo(1),
      status: 'pending',
    },
  });
  ctx.orders = [order];

  const res = await patchReturn({
    actor: admin,
    code: order.code,
    body: { action: 'reject' },
  });

  assert.equal(res.status, 400);
  assert.equal(res.body.code, 'ORDER_RETURN_NOTE_REQUIRED');
  assert.equal(ctx.casCalls.length, 0);
  assert.equal(ctx.orders[0].status, 'return_requested');
});

test('T7-3: admin tu choi co note -> completed, returnRequest rejected', async () => {
  const admin = await seedUser({ role: 'admin' });
  const order = makeOrder('return_requested', {
    completedAt: daysAgo(1),
    returnRequest: {
      reason: 'Sản phẩm bị lỗi',
      requestedAt: daysAgo(1),
      status: 'pending',
    },
  });
  ctx.orders = [order];

  const res = await patchReturn({
    actor: admin,
    code: order.code,
    body: { action: 'reject', note: 'Còn thời hạn bảo hành' },
  });

  assert.equal(res.status, 200);
  assert.equal(res.body.data.status, 'completed');

  const updated = ctx.orders[0];
  assert.equal(updated.status, 'completed');
  assert.equal(updated.returnRequest.status, 'rejected');
  assert.equal(updated.returnRequest.adminNote, 'Còn thời hạn bảo hành');
  // completedAt da co tu truoc khong bi ghi de.
  assert.equal(updated.completedAt.getTime(), order.completedAt.getTime());
  // Don da complete truoc do thi khong ghi nhan doanh so lan nua.
  assert.equal(salesWrites, 0);
  assert.equal(restoreCalls, 0, 'tu choi khong hoan kho');

  assert.equal(events.length, 1);
  assert.equal(events[0].action, 'admin.order.return.rejected');
  assert.deepEqual(events[0].after, {
    status: 'completed',
    returnRequestStatus: 'rejected',
  });
});

test('T7-3: customer khong duoc duyet/tu choi (403)', async () => {
  const customer = await seedUser({ role: 'customer' });
  const order = makeOrder('return_requested', {
    returnRequest: { reason: 'Loi', requestedAt: daysAgo(1), status: 'pending' },
  });
  ctx.orders = [order];

  const res = await patchReturn({
    actor: customer,
    code: order.code,
    body: { action: 'approve' },
  });

  assert.equal(res.status, 403);
  assert.equal(ctx.casCalls.length, 0);
  assert.equal(events.length, 0);
});

test('T7-3: action khong hop le / field ngoai pham vi bi 400', async () => {
  const admin = await seedUser({ role: 'admin' });
  const order = makeOrder('return_requested', {
    returnRequest: { reason: 'Loi', requestedAt: daysAgo(1), status: 'pending' },
  });
  ctx.orders = [order];

  const badAction = await patchReturn({
    actor: admin,
    code: order.code,
    body: { action: 'hold' },
  });
  const badField = await patchReturn({
    actor: admin,
    code: order.code,
    body: { action: 'approve', status: 'returned' },
  });

  assert.equal(badAction.status, 400);
  assert.equal(badField.status, 400);
  assert.equal(ctx.casCalls.length, 0);
});

test('T7-3: CAS conflict tra 409, khong audit', async () => {
  const admin = await seedUser({ role: 'admin' });
  const order = makeOrder('return_requested', {
    returnRequest: { reason: 'Loi', requestedAt: daysAgo(1), status: 'pending' },
  });
  ctx.orders = [order];
  ctx.findOneAndUpdateImpl = async () => null;

  const res = await patchReturn({
    actor: admin,
    code: order.code,
    body: { action: 'approve' },
  });

  assert.equal(res.status, 409);
  assert.equal(res.body.success, false);
  assert.equal(events.length, 0);
  assert.equal(restoreCalls, 0);
});

test('T7-3: don khong ton tai tra 404', async () => {
  const admin = await seedUser({ role: 'admin' });
  ctx.findByIdImpl = async () => null;

  const res = await patchReturn({
    actor: admin,
    code: new mongoose.Types.ObjectId().toString(),
    body: { action: 'approve' },
  });

  assert.equal(res.status, 404);
  assert.equal(ctx.casCalls.length, 0);
});

/* ------------------------------------------------------------------ */
/* T7-5: yêu cầu hoàn trả mở rộng — ảnh bằng chứng bắt buộc          */
/* ------------------------------------------------------------------ */

const returnImageUrl = (order, user, name = 'a.jpg') =>
  `/uploads/returns/${order.code}/${user._id}-${name}`;

test('T7-5: gui reasonCode nhung thieu anh bi 422', async () => {
  const customer = await seedUser({ role: 'customer' });
  const order = makeOrder();
  order.user = new mongoose.Types.ObjectId(String(customer._id));
  ctx.orders = [order];

  const res = await send({
    path: `/api/orders/${order._id}/return`,
    actor: customer,
    body: {
      reasonCode: 'defective',
      reason: 'Sản phẩm bị lỗi nặng',
      images: [],
    },
  });

  assert.equal(res.status, 422);
  assert.equal(res.body.code, 'ORDER_RETURN_IMAGES_REQUIRED');
  assert.equal(ctx.casCalls.length, 0);
});

test('T7-5: gui reasonCode khong kem truong images cung bi 422', async () => {
  const customer = await seedUser({ role: 'customer' });
  const order = makeOrder();
  order.user = new mongoose.Types.ObjectId(String(customer._id));
  ctx.orders = [order];

  const res = await send({
    path: `/api/orders/${order._id}/return`,
    actor: customer,
    body: { reasonCode: 'defective', reason: 'Sản phẩm bị lỗi nặng' },
  });

  assert.equal(res.status, 422);
  assert.equal(res.body.code, 'ORDER_RETURN_IMAGES_REQUIRED');
  assert.equal(ctx.casCalls.length, 0);
});

test('T7-5: qua 6 anh bi 422', async () => {
  const customer = await seedUser({ role: 'customer' });
  const order = makeOrder();
  order.user = new mongoose.Types.ObjectId(String(customer._id));
  ctx.orders = [order];

  const images = Array.from({ length: 7 }, (_, index) =>
    returnImageUrl(order, customer, `${index}.jpg`),
  );

  const res = await send({
    path: `/api/orders/${order._id}/return`,
    actor: customer,
    body: {
      reasonCode: 'defective',
      reason: 'Sản phẩm bị lỗi nặng',
      images,
    },
  });

  assert.equal(res.status, 422);
  assert.equal(res.body.code, 'ORDER_RETURN_IMAGES_LIMIT');
  assert.equal(ctx.casCalls.length, 0);
});

test('T7-5: anh sai duong dan cua don/khach bi 422', async () => {
  const customer = await seedUser({ role: 'customer' });
  const order = makeOrder();
  order.user = new mongoose.Types.ObjectId(String(customer._id));
  ctx.orders = [order];

  const res = await send({
    path: `/api/orders/${order._id}/return`,
    actor: customer,
    body: {
      reasonCode: 'defective',
      reason: 'Sản phẩm bị lỗi nặng',
      images: ['/uploads/returns/ORD-OTHER/abc.jpg'],
    },
  });

  assert.equal(res.status, 422);
  assert.equal(res.body.code, 'ORDER_RETURN_IMAGE_INVALID');
  assert.equal(ctx.casCalls.length, 0);
});

test('T7-5: gui kem anh hop le luu returnRequest.images', async () => {
  const customer = await seedUser({ role: 'customer' });
  const order = makeOrder();
  order.user = new mongoose.Types.ObjectId(String(customer._id));
  ctx.orders = [order];
  const image = returnImageUrl(order, customer, 'evidence.jpg');

  const res = await send({
    path: `/api/orders/${order._id}/return`,
    actor: customer,
    body: {
      reasonCode: 'defective',
      reason: 'Sản phẩm bị lỗi nặng',
      images: [image],
    },
  });

  assert.equal(res.status, 200);
  assert.equal(res.body.data.returnRequest.reasonCode, 'defective');
  assert.deepEqual(res.body.data.returnRequest.images, [image]);
  assert.deepEqual(ctx.orders[0].returnRequest.images, [image]);
});

/* ------------------------------------------------------------------ */
/* T7-5: upload ảnh bằng chứng                                         */
/* ------------------------------------------------------------------ */

test('T7-5: upload sai MIME bi 422', async () => {
  const customer = await seedUser({ role: 'customer' });
  const order = makeOrder();
  order.user = new mongoose.Types.ObjectId(String(customer._id));
  ctx.orders = [order];

  const res = await sendUpload({
    path: `/api/orders/${order.code}/return/images`,
    actor: customer,
    buffer: Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"></svg>'),
    filename: 'fake.svg',
    contentType: 'image/svg+xml',
  });

  assert.equal(res.status, 422);
  assert.equal(res.body.code, 'RETURN_IMAGE_INVALID_TYPE');
});

test('T7-5: upload qua dung luong bi 413', async () => {
  const customer = await seedUser({ role: 'customer' });
  const order = makeOrder();
  order.user = new mongoose.Types.ObjectId(String(customer._id));
  ctx.orders = [order];

  const res = await sendUpload({
    path: `/api/orders/${order.code}/return/images`,
    actor: customer,
    // Lớn hơn RETURN_IMAGE_MAX_BYTES = 1024 đặt ở đầu tệp test.
    buffer: jpegBuffer(2048),
    filename: 'big.jpg',
    contentType: 'image/jpeg',
  });

  assert.equal(res.status, 413);
  assert.equal(res.body.code, 'RETURN_IMAGE_TOO_LARGE');
});

test('T7-5: nguoi khong phai chu don khong upload duoc', async () => {
  const customer = await seedUser({ role: 'customer' });
  const other = await seedUser({ role: 'customer' });
  const order = makeOrder();
  order.user = new mongoose.Types.ObjectId(String(other._id));
  ctx.orders = [order];

  const res = await sendUpload({
    path: `/api/orders/${order.code}/return/images`,
    actor: customer,
    buffer: jpegBuffer(64),
    filename: 'evidence.jpg',
    contentType: 'image/jpeg',
  });

  assert.equal(res.status, 403);
});

test('T7-5: upload anh hop le tra URL dung dinh dang va luu file', async () => {
  const customer = await seedUser({ role: 'customer' });
  const order = makeOrder();
  order.user = new mongoose.Types.ObjectId(String(customer._id));
  ctx.orders = [order];

  const res = await sendUpload({
    path: `/api/orders/${order.code}/return/images`,
    actor: customer,
    buffer: jpegBuffer(64),
    filename: 'evidence.jpg',
    contentType: 'image/jpeg',
  });

  assert.equal(res.status, 201);
  const url = res.body.data.url;
  assert.match(
    url,
    new RegExp(`^/uploads/returns/${order.code}/${customer._id}-[a-f0-9]+\\.jpg$`),
  );

  const savedPath = path.join(
    __dirname,
    '..',
    'src',
    'public',
    url.replace(/^\//, ''),
  );
  assert.ok(fs.existsSync(savedPath), 'file ảnh phải được ghi xuống đĩa');
  fs.rmSync(path.dirname(savedPath), { recursive: true, force: true });
});
