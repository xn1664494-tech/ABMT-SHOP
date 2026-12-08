const test = require('node:test');
const assert = require('node:assert/strict');
const bcrypt = require('bcryptjs');
const mongoose = require('mongoose');

process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = 'test-jwt-secret-at-least-32-characters-long';
process.env.JWT_ACCESS_EXPIRES_IN = '15m';
process.env.JWT_REFRESH_EXPIRES_IN = '7d';

const { createFakeUserModel, installFakeUserModel } = require('./support/fakeUserModel');
const {
  createFakeCartModel,
  createFakeProductModel,
  installFakeModel,
} = require('./support/fakeCartModels');

const fakeUserModel = createFakeUserModel();
installFakeUserModel(fakeUserModel);

const orders = [];
const flow = {
  pending: ['confirmed', 'cancelled'],
  confirmed: ['shipping', 'cancelled'],
  shipping: ['delivered'],
  delivered: ['completed', 'return_requested'],
  completed: ['return_requested'],
  return_requested: ['returned', 'completed'],
  returned: [],
  cancelled: [],
};

const thenable = (value, extra = {}) => ({
  ...extra,
  select() {
    return this;
  },
  populate() {
    // Cac route chi populate de lam giau du lieu hien thi; fake model giu nguyen
    // snapshot da seed trong order.items nen khong can thay doi ket qua.
    return this;
  },
  lean() {
    return this;
  },
  then(resolve, reject) {
    return Promise.resolve(value).then(resolve, reject);
  },
  catch(reject) {
    return Promise.resolve(value).catch(reject);
  },
});

const fakeOrderModel = {
  ORDER_STATUS_FLOW: flow,
  canTransition(from, to) {
    return (flow[from] || []).includes(to);
  },
  find(filter = {}) {
    let result = orders.filter((order) => String(order.user) === String(filter.user));
    const query = {
      select() {
        return query;
      },
      populate() {
        return query;
      },
      sort() {
        return query;
      },
      limit(count) {
        result = result.slice(0, count);
        return query;
      },
      lean() {
        return Promise.resolve(result);
      },
      then(resolve, reject) {
        return Promise.resolve(result).then(resolve, reject);
      },
      catch(reject) {
        return Promise.resolve(result).catch(reject);
      },
    };
    return query;
  },
  findById(id) {
    return thenable(orders.find((order) => String(order._id) === String(id)) || null);
  },
  findOne(filter = {}) {
    const found = orders.find((order) => {
      if (
        filter.code != null
        && String(order.code || '').toUpperCase() !== String(filter.code).toUpperCase()
      ) {
        return false;
      }
      if (filter.user != null && String(order.user) !== String(filter.user)) {
        return false;
      }
      return true;
    }) || null;
    return thenable(found);
  },
};

installFakeModel('../../src/model/Order', fakeOrderModel);

const fakeCartModel = createFakeCartModel();
const fakeProductModel = createFakeProductModel([]);
installFakeModel('../../src/model/Cart', fakeCartModel);
installFakeModel('../../src/model/Products', fakeProductModel);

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
    ...overrides,
  });
};

const login = async (email) => {
  const agent = request.agent(app);
  const res = await agent.post('/api/auth/login').send({ email, password: PASSWORD });
  assert.equal(res.status, 200);
  return agent;
};

const seedOrder = (overrides = {}) => {
  const order = {
    _id: new mongoose.Types.ObjectId(),
    user: fakeUserModel.users[0] ? fakeUserModel.users[0]._id : '1',
    code: 'ORD-20261126-000001',
    status: 'pending',
    paymentStatus: 'unpaid',
    paymentMethod: 'cod',
    items: [
      {
        name: 'Áo đen',
        image: 'https://example.com/ao-den.jpg',
        sku: 'SP-AO-001-M-DEN',
        size: 'M',
        color: 'Đen',
        qty: 2,
        unitPrice: 199000,
        lineTotal: 398000,
      },
    ],
    shippingAddress: {
      fullName: 'Nguyen Van A',
      phone: '0901234567',
      province: 'Hà Nội',
      ward: 'Hàng Bạc',
      detail: '12 Lê Duẩn',
    },
    subtotal: 398000,
    shippingFee: 0,
    discount: 0,
    total: 398000,
    note: '',
    statusHistory: [{ status: 'pending', at: new Date('2026-11-26T08:00:00.000Z'), note: '' }],
    createdAt: new Date('2026-11-26T08:00:00.000Z'),
    updatedAt: new Date('2026-11-26T08:00:00.000Z'),
    ...overrides,
  };
  orders.push(order);
  return order;
};

test.beforeEach(() => {
  fakeUserModel.users.length = 0;
  orders.length = 0;
  fakeCartModel.carts.length = 0;
  fakeProductModel.products.length = 0;
});

test('T6-4-1: guest bi chuyen ve login khi xem danh sach va chi tiet', async () => {
  const listRes = await request(app).get('/orders');
  const orderId = new mongoose.Types.ObjectId().toString();
  const detailRes = await request(app).get(`/orders/${orderId}`);

  assert.equal(listRes.status, 302);
  assert.equal(listRes.headers.location, '/login?next=/orders');
  assert.equal(detailRes.status, 302);
  assert.equal(detailRes.headers.location, `/login?next=/orders/${orderId}`);
});

test('T6-4-1: danh sach hien dung nhan status va chi nut huy khi hop le', async () => {
  await seedUser();
  const agent = await login('customer@example.com');
  seedOrder({ status: 'pending' });
  seedOrder({ status: 'confirmed', code: 'ORD-20261126-000002' });
  seedOrder({ status: 'delivered', code: 'ORD-20261126-000003' });
  seedOrder({ status: 'cancelled', code: 'ORD-20261126-000004' });

  const res = await agent.get('/orders');

  assert.equal(res.status, 200);
  assert.equal(res.headers['cache-control'], 'no-store');
  assert.match(res.text, /data-status-label="pending">Chờ xác nhận</);
  assert.match(res.text, /data-status-label="confirmed">Đã xác nhận</);
  assert.match(res.text, /data-status-label="delivered">Đã giao - chờ bạn xác nhận</);
  assert.match(res.text, /data-status-label="cancelled">Đã hủy</);
  assert.equal((res.text.match(/data-action="cancel-order"/g) || []).length, 1);
  assert.match(res.text, /data-order-status="pending"[\s\S]*?data-action="cancel-order"/);
});

test('T6-4-1: chi tiet hien dung status, lich su, tong tien va escape XSS', async () => {
  await seedUser();
  const agent = await login('customer@example.com');
  const unsafeCode = '<img src=x onerror=alert(1)>';
  const order = seedOrder({
    code: unsafeCode,
    status: 'shipping',
    note: '<script>alert(1)</script>',
    statusHistory: [
      { status: 'pending', at: new Date('2026-11-26T08:00:00.000Z'), note: '' },
      { status: 'shipping', at: new Date('2026-11-26T09:00:00.000Z'), note: 'Đã lấy hàng' },
    ],
  });

  const res = await agent.get(`/orders/${order._id.toString()}`);

  assert.equal(res.status, 200);
  assert.equal(res.headers['cache-control'], 'no-store');
  assert.match(res.text, /data-status-label="shipping">Đang giao</);
  assert.match(res.text, /data-history-status="pending"[\s\S]*?Chờ xác nhận/);
  assert.match(res.text, /data-history-status="shipping"[\s\S]*?Đang giao/);
  assert.match(res.text, /398\.000₫/);
  assert.match(res.text, /Áo đen/);
  assert.equal(res.text.includes(unsafeCode), false);
  assert.equal(res.text.includes('<script>alert(1)</script>'), false);
  assert.doesNotMatch(res.text, /data-action="cancel-order"/);
});

test('T6-4-1: don pending hien nut huy, don khong phai cua khach bi tu choi', async () => {
  await seedUser();
  const owner = await login('customer@example.com');
  const order = seedOrder({ status: 'pending' });

  const ownerRes = await owner.get(`/orders/${order._id.toString()}`);
  assert.equal(ownerRes.status, 200);
  assert.match(ownerRes.text, /data-action="cancel-order"/);

  await seedUser({ email: 'other@example.com', name: 'Khach hang B' });
  const other = await login('other@example.com');
  const otherRes = await other.get(`/orders/${order._id.toString()}`);

  assert.equal(otherRes.status, 403);
  assert.match(otherRes.text, /Bạn không có quyền xem đơn hàng này/);
  assert.equal(otherRes.text.includes(order.code), false);
});

test('T6-4-1: admin xem don cua khach va thay nut huy o trang thai confirmed', async () => {
  await seedUser();
  const order = seedOrder({ status: 'confirmed' });
  await seedUser({ email: 'admin@example.com', role: 'admin', name: 'Quan tri vien' });
  const admin = await login('admin@example.com');

  const res = await admin.get(`/orders/${order._id.toString()}`);

  assert.equal(res.status, 200);
  assert.match(res.text, /data-status-label="confirmed">Đã xác nhận</);
  assert.match(res.text, /data-action="cancel-order"/);
});

test('T6-4-1: id khong hop le va don khong ton tai tra 404', async () => {
  await seedUser();
  const agent = await login('customer@example.com');

  const invalidRes = await agent.get('/orders/not-an-object-id');
  const missingRes = await agent.get(`/orders/${new mongoose.Types.ObjectId().toString()}`);

  assert.equal(invalidRes.status, 404);
  assert.equal(missingRes.status, 404);
});

test('T7-1: chi tiet don delivered trong thoi han hien nut yeu cau hoan tra', async () => {
  await seedUser();
  const agent = await login('customer@example.com');
  const order = seedOrder({
    status: 'delivered',
    code: 'ORD-20261126-000010',
    shipment: { deliveredAt: new Date() },
  });

  const res = await agent.get(`/orders/${order._id.toString()}`);

  assert.equal(res.status, 200);
  assert.match(res.text, /data-action="request-return"/);
  assert.match(res.text, /Yêu cầu hoàn trả/);
  assert.match(res.text, /id="returnOrderDialog"/);
  assert.doesNotMatch(res.text, /Đã hết hạn hoàn trả/);
});

test('T7-1: don delivered qua 7 ngay an nut va hien da het han hoan tra', async () => {
  await seedUser();
  const agent = await login('customer@example.com');
  const order = seedOrder({
    status: 'delivered',
    code: 'ORD-20261126-000011',
    shipment: { deliveredAt: new Date(Date.now() - 8 * 24 * 60 * 60 * 1000) },
  });

  const res = await agent.get(`/orders/${order._id.toString()}`);

  assert.equal(res.status, 200);
  assert.doesNotMatch(res.text, /data-action="request-return"/);
  assert.match(res.text, /Đã hết hạn hoàn trả/);
});

test('T7-1: don co yeu cau hoan tra hien khoi thong tin ly do va trang thai', async () => {
  await seedUser();
  const agent = await login('customer@example.com');
  const order = seedOrder({
    status: 'return_requested',
    code: 'ORD-20261126-000012',
    shipment: { deliveredAt: new Date() },
    returnRequest: {
      reason: 'Sản phẩm bị lỗi',
      requestedAt: new Date('2026-11-30T08:00:00.000Z'),
      status: 'pending',
      adminNote: '',
      resolvedAt: null,
    },
  });

  const res = await agent.get(`/orders/${order._id.toString()}`);

  assert.equal(res.status, 200);
  assert.match(res.text, /data-return-info/);
  assert.match(res.text, /Sản phẩm bị lỗi/);
  assert.match(res.text, /data-return-status="pending"/);
  assert.match(res.text, /Đang chờ duyệt/);
  assert.doesNotMatch(res.text, /data-action="request-return"/);
});

test('T7-1: don da huy hien thong tin ai huy, luc nao va ly do', async () => {
  await seedUser();
  const agent = await login('customer@example.com');
  const order = seedOrder({
    status: 'cancelled',
    code: 'ORD-20261126-000013',
    cancel: {
      reason: 'Không còn nhu cầu',
      at: new Date('2026-11-27T08:00:00.000Z'),
      by: null,
    },
    statusHistory: [
      { status: 'pending', at: new Date('2026-11-26T08:00:00.000Z'), note: '' },
      {
        status: 'cancelled',
        at: new Date('2026-11-27T08:00:00.000Z'),
        note: 'Không còn nhu cầu',
        actorRole: 'customer',
      },
    ],
  });

  const res = await agent.get(`/orders/${order._id.toString()}`);

  assert.equal(res.status, 200);
  assert.match(res.text, /data-cancel-info/);
  assert.match(res.text, /data-cancel-by>Khách hàng</);
  assert.match(res.text, /data-cancel-reason>Không còn nhu cầu</);
  assert.match(res.text, /Đơn hàng đã hủy/);
});

test('T7-1: danh sach don hien nut yeu cau hoan tra va nhan trang thai hoan tra', async () => {
  await seedUser();
  const agent = await login('customer@example.com');
  seedOrder({
    status: 'delivered',
    code: 'ORD-20261126-000020',
    shipment: { deliveredAt: new Date() },
  });
  seedOrder({
    status: 'delivered',
    code: 'ORD-20261126-000021',
    shipment: { deliveredAt: new Date(Date.now() - 9 * 24 * 60 * 60 * 1000) },
  });
  seedOrder({
    status: 'returned',
    code: 'ORD-20261126-000022',
    returnRequest: { reason: 'Lỗi', status: 'approved' },
  });

  const res = await agent.get('/orders');

  assert.equal(res.status, 200);
  assert.match(res.text, /data-action="request-return"/);
  assert.equal((res.text.match(/data-action="request-return"/g) || []).length, 1);
  assert.match(res.text, /Đã quá thời hạn hoàn trả/);
  assert.match(res.text, /data-status-label="returned">Đã hoàn trả</);
  assert.match(res.text, /data-return-status="approved"/);
  assert.match(res.text, /Đã duyệt/);
  assert.match(res.text, /id="returnOrderDialog"/);
});

test('P10-fix3: chi tiet don hien data attrs cho review prompt', async () => {
  await seedUser();
  const agent = await login('customer@example.com');
  const order = seedOrder({
    status: 'completed',
    code: 'ORD-20261126-000099',
    items: [
      {
        product: new mongoose.Types.ObjectId(),
        name: '?o thun test',
        image: 'https://example.com/a.jpg',
        sku: 'SKU-1',
        size: 'M',
        color: '?en',
        qty: 1,
        unitPrice: 100000,
        lineTotal: 100000,
      },
    ],
  });

  const res = await agent.get(`/orders/${order._id.toString()}`);

  assert.equal(res.status, 200);
  assert.match(res.text, /data-product-id="/);
  assert.match(res.text, /data-name="[^"]*thun test"/);
  assert.match(res.text, /data-sku="SKU-1"/);
});

test('T7-5: trang yeu cau hoan tra hien form, ly do va gioi han anh', async () => {
  await seedUser();
  const agent = await login('customer@example.com');
  const order = seedOrder({
    status: 'delivered',
    code: 'ORD-20261204-000030',
    shipment: { deliveredAt: new Date() },
  });

  const res = await agent.get(`/account/orders/${order.code}/return`);

  assert.equal(res.status, 200);
  assert.match(res.text, /id="returnRequestForm"/);
  assert.match(res.text, /name="reasonCode"/);
  assert.match(res.text, /value="defective"/);
  assert.match(res.text, /data-image-input/);
  assert.match(res.text, /0\/6/);
  assert.match(res.text, /Trả hàng và hoàn tiền/);
  assert.match(res.text, /Bắt buộc · 1–6 ảnh/);
  assert.match(res.text, /data-return-submit disabled/);
});

test('T7-5: trang hoan tra tu choi nguoi khong phai chu don (404)', async () => {
  await seedUser();
  const agent = await login('customer@example.com');
  seedOrder({
    status: 'delivered',
    code: 'ORD-20261204-000031',
    user: '999',
    shipment: { deliveredAt: new Date() },
  });

  const res = await agent.get('/account/orders/ORD-20261204-000031/return');

  assert.equal(res.status, 404);
});

test('T7-5: trang hoan tra chuyen ve chi tiet khi da qua han', async () => {
  await seedUser();
  const agent = await login('customer@example.com');
  const order = seedOrder({
    status: 'delivered',
    code: 'ORD-20261204-000032',
    shipment: { deliveredAt: new Date(Date.now() - 9 * 24 * 60 * 60 * 1000) },
  });

  const res = await agent.get(`/account/orders/${order.code}/return`);

  assert.equal(res.status, 302);
  assert.equal(res.headers.location, `/account/orders/${order.code}`);
});
