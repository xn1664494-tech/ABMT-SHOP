const test = require('node:test');
const assert = require('node:assert/strict');
const mongoose = require('mongoose');

process.env.NODE_ENV = 'test';

const { installFakeModel } = require('./support/fakeCartModels');

const restoreCalls = [];
const fakeProductModel = {
  async updateOne(filter, update) {
    restoreCalls.push({ filter, update });
    return { modifiedCount: 1 };
  },
};
installFakeModel('../../src/model/Products', fakeProductModel);

const state = { orders: new Map(), casFilters: [], audits: [] };

const makeOrder = (overrides = {}) => {
  const id = new mongoose.Types.ObjectId();
  const order = {
    _id: id,
    code: 'ORD-20261203-000001',
    user: new mongoose.Types.ObjectId(),
    status: 'delivered',
    paymentStatus: 'paid',
    paymentMethod: 'cod',
    total: 500000,
    items: [{ product: new mongoose.Types.ObjectId(), sku: 'SKU-1', qty: 1 }],
    shipment: { deliveredAt: new Date() },
    completedAt: new Date(),
    stockRestoredAt: null,
    statusHistory: [],
    returnRequest: null,
    ...overrides,
  };
  state.orders.set(String(id), order);
  return order;
};

const fakeOrderModel = {
  RETURN_WINDOW_DAYS: 7,
  RETURN_SHIP_DEADLINE_DAYS: 3,
  RETURN_CARRIERS: ['GHTK', 'GHN', 'Viettel Post', 'J&T', 'VNPost', 'Khác'],
  RETURN_STATUS_FLOW: {
    pending: ['approved', 'rejected', 'cancelled', 'expired'],
    approved: ['shipping_back', 'cancelled', 'expired'],
    shipping_back: ['received'],
    received: ['refunded', 'rejected'],
    refunded: [], rejected: [], cancelled: [], expired: [],
  },
  canTransition: (from, to) => ({
    delivered: ['completed', 'return_requested'],
    completed: ['return_requested'],
    return_requested: ['completed', 'returned'],
  }[from] || []).includes(to),
  findById(id) { return Promise.resolve(state.orders.get(String(id)) || null); },
  findOne(filter) {
    for (const order of state.orders.values()) {
      if (filter.code && order.code === filter.code) return Promise.resolve(order);
    }
    return Promise.resolve(null);
  },
  findOneAndUpdate(filter, update) {
    state.casFilters.push(filter);
    const order = state.orders.get(String(filter._id));
    if (!order || (filter.status && order.status !== filter.status)) return Promise.resolve(null);
    if (filter['returnRequest.status'] && (!order.returnRequest || order.returnRequest.status !== filter['returnRequest.status'])) {
      return Promise.resolve(null);
    }
    const next = {
      ...order,
      ...update.$set,
      statusHistory: [...(order.statusHistory || [])],
      returnRequest: update.$set && update.$set.returnRequest
        ? JSON.parse(JSON.stringify(update.$set.returnRequest))
        : order.returnRequest,
    };
    if (update.$push && update.$push.statusHistory) {
      next.statusHistory.push(update.$push.statusHistory);
    }
    state.orders.set(String(order._id), next);
    return Promise.resolve(next);
  },
  updateOne() { return Promise.resolve({ modifiedCount: 1 }); },
};
installFakeModel('../../src/model/Order', fakeOrderModel);

const ReturnService = require('../src/services/ReturnService');
const orderStatus = require('../src/utils/orderStatus');

test.beforeEach(() => {
  state.orders.clear();
  state.casFilters.length = 0;
  state.audits.length = 0;
  restoreCalls.length = 0;
});

test('return-service: luồng đầy đủ pending -> approved -> shipping_back -> received -> refunded', async () => {
  const order = makeOrder();
  const userId = String(order.user);

  const requested = await ReturnService.requestReturn(order.code, {
    userId, reasonCode: 'defective', reason: 'Áo bị rách',
    images: [
      `/uploads/returns/${order.code}/${userId}-a.jpg`,
      `/uploads/returns/${order.code}/${userId}-b.jpg`,
    ],
  });
  assert.equal(requested.status, 'return_requested');
  assert.equal(requested.returnRequest.status, 'pending');
  assert.equal(requested.returnRequest.reasonCode, 'defective');
  assert.equal(requested.returnRequest.images.length, 2);
  assert.deepEqual(requested.returnRequest.timeline.map((e) => e.status), ['pending']);

  const approved = await ReturnService.adminAction(order.code, { action: 'approve', actorId: new mongoose.Types.ObjectId() });
  assert.equal(approved.returnRequest.status, 'approved');
  assert.ok(approved.returnRequest.shipDeadlineAt);
  assert.deepEqual(approved.returnRequest.timeline.map((e) => e.status), ['pending', 'approved']);

  const shipped = await ReturnService.markShippingBack(order.code, {
    userId, carrier: 'GHTK', trackingCode: 'GH123',
  });
  assert.equal(shipped.returnRequest.status, 'shipping_back');
  assert.equal(shipped.returnRequest.dropoff.trackingCode, 'GH123');

  const received = await ReturnService.adminAction(order.code, {
    action: 'receive', actorId: new mongoose.Types.ObjectId(), result: 'ok', restock: true,
  });
  assert.equal(received.returnRequest.status, 'received');
  assert.equal(received.returnRequest.inspection.restock, true);

  const refunded = await ReturnService.adminAction(order.code, {
    action: 'refund', actorId: new mongoose.Types.ObjectId(),
  });
  assert.equal(refunded.status, 'returned');
  assert.equal(refunded.returnRequest.status, 'refunded');
  assert.equal(refunded.paymentStatus, 'refunded');
  assert.ok(refunded.stockRestoredAt);
  assert.equal(restoreCalls.length, 1);
  assert.deepEqual(refunded.returnRequest.timeline.map((e) => e.status), [
    'pending', 'approved', 'shipping_back', 'received', 'refunded',
  ]);
});

test('return-service: từ chối/hủy đưa đơn về completed, không hoàn kho', async () => {
  const order = makeOrder();
  const userId = String(order.user);
  await ReturnService.requestReturn(order.code, { userId, reason: 'Sai size' });
  const rejected = await ReturnService.adminAction(order.code, {
    action: 'reject', actorId: new mongoose.Types.ObjectId(), note: 'Không đúng quy định',
  });
  assert.equal(rejected.status, 'completed');
  assert.equal(rejected.returnRequest.status, 'rejected');
  assert.equal(restoreCalls.length, 0);

  const order2 = makeOrder({ code: 'ORD-20261203-000002' });
  await ReturnService.requestReturn(order2.code, { userId: String(order2.user), reason: 'Thiếu hàng' });
  await ReturnService.adminAction(order2.code, { action: 'approve', actorId: new mongoose.Types.ObjectId() });
  const cancelled = await ReturnService.cancelReturn(order2.code, { userId: String(order2.user) });
  assert.equal(cancelled.status, 'completed');
  assert.equal(cancelled.returnRequest.status, 'cancelled');
});

test('return-service: chỉ hoàn kho một lần khi restock=true', async () => {
  const order = makeOrder({ stockRestoredAt: new Date() });
  await ReturnService.requestReturn(order.code, { userId: String(order.user), reason: 'Lỗi' });
  await ReturnService.adminAction(order.code, { action: 'approve', actorId: new mongoose.Types.ObjectId() });
  await ReturnService.markShippingBack(order.code, { userId: String(order.user), carrier: 'GHN', trackingCode: 'A1' });
  await ReturnService.adminAction(order.code, {
    action: 'receive', actorId: new mongoose.Types.ObjectId(), result: 'ok', restock: true,
  });
  await ReturnService.adminAction(order.code, { action: 'refund', actorId: new mongoose.Types.ObjectId() });
  assert.equal(restoreCalls.length, 0);
});

test('return-service: quá hạn gửi hàng chuyển expired (lazy) về completed', async () => {
  const order = makeOrder({
    status: 'return_requested',
    returnRequest: {
      status: 'approved',
      reason: 'Lỗi',
      shipDeadlineAt: new Date(Date.now() - 86400000),
      timeline: [{ status: 'approved', at: new Date() }],
    },
  });
  const expired = await ReturnService.applyLazyExpiry(order);
  assert.equal(expired.status, 'completed');
  assert.equal(expired.returnRequest.status, 'expired');
  assert.deepEqual(expired.returnRequest.timeline.map((e) => e.status), ['approved', 'expired']);
});

test('return-service: chặn chuyển trùng trạng thái và dữ liệu cũ approved+returned là refunded', async () => {
  const order = makeOrder({
    status: 'returned',
    returnRequest: { status: 'approved', reason: 'Legacy', timeline: [] },
  });
  assert.equal(orderStatus.normalizeReturnStatus(order), 'refunded');
  assert.equal(orderStatus.getReturnStatusLabel(order), 'Đã hoàn trả');

  const order2 = makeOrder({ code: 'ORD-20261203-000002' });
  await ReturnService.requestReturn(order2.code, { userId: String(order2.user), reason: 'Lỗi' });
  await assert.rejects(
    () => ReturnService.adminAction(order2.code, { action: 'receive', actorId: new mongoose.Types.ObjectId(), result: 'ok' }),
    (error) => error.code === 'ORDER_RETURN_STATUS_INVALID',
  );
});
