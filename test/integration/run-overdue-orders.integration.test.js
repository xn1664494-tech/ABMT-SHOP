const test = require('node:test');
const assert = require('node:assert/strict');
const mongoose = require('mongoose');

process.env.NODE_ENV = 'test';

const Category = require('../../src/model/Category');
const Product = require('../../src/model/Products');
const Order = require('../../src/model/Order');
const {
  cancelledNeedingRestockFilter,
} = require('../../src/services/orderRestockService');
const {
  reconcileCancelledOrders,
} = require('../../src/jobs/cancelOverdueOrders');

const TEST_URI =
  process.env.TEST_MONGODB_URI || 'mongodb://127.0.0.1:27017/abmt_shop_test';
const RUN_ID = `it-overdue-${Date.now()}-${Math.random()
  .toString(36)
  .slice(2, 7)}`;
const UNIT_PRICE = 100000;
const SKU = `SP-AO-${Math.floor(Math.random() * 900) + 100}-M-DEN`;

const dbNameOf = (uri) => {
  const withoutParams = uri.split('?')[0];
  const afterScheme = withoutParams.replace(/^mongodb(\+srv)?:\/\//, '');
  const afterAt = afterScheme.includes('@')
    ? afterScheme.slice(afterScheme.lastIndexOf('@') + 1)
    : afterScheme;
  const slash = afterAt.indexOf('/');
  return slash >= 0 ? afterAt.slice(slash + 1) : '';
};

const address = () => ({
  fullName: 'Nguyen Van A',
  phone: '0912345678',
  province: 'Ha Noi',
  district: 'Cau Giay',
  ward: 'Dich Vong',
  detail: '1 Nguyen Trai',
});

let connected = false;
let userId;
let category;
let product;
let originalStock;

const makeOrder = async ({ status, qty, overrides = {} }) => {
  const subtotal = UNIT_PRICE * qty;
  return Order.create({
    user: userId,
    items: [
      {
        product: product._id,
        name: `IT overdue ${RUN_ID}`,
        sku: SKU,
        size: 'M',
        color: 'DEN',
        unitPrice: UNIT_PRICE,
        qty,
        lineTotal: subtotal,
      },
    ],
    shippingAddress: address(),
    paymentMethod: 'cod',
    paymentStatus: 'unpaid',
    subtotal,
    shippingFee: 0,
    discount: 0,
    total: subtotal,
    status,
    statusHistory: [
      {
        status,
        at: new Date(),
        by: userId,
        note: 'IT-T6-1-3',
        actor: 'system',
      },
    ],
    ...overrides,
  });
};

test.before(async () => {
  const dbName = dbNameOf(TEST_URI);
  assert.ok(
    dbName && dbName.toLowerCase().includes('test'),
    'TEST_MONGODB_URI phai tro toi database co ten chua "test"',
  );

  await mongoose.connect(TEST_URI, { serverSelectionTimeoutMS: 5000 });
  connected = true;

  await Promise.all([Order.init(), Product.init(), Category.init()]);

  userId = new mongoose.Types.ObjectId();

  await Order.deleteMany({
    $or: [{ 'items.sku': SKU }, { stockRestorePending: true }],
  });
  await Product.deleteMany({ 'variants.sku': SKU });

  category = await Category.create({ name: `${RUN_ID} category` });
  product = await Product.create({
    name: `${RUN_ID} product`,
    category: category._id,
    basePrice: UNIT_PRICE,
    images: ['https://example.com/it-overdue.jpg'],
    variants: [
      {
        sku: SKU,
        size: 'M',
        color: 'DEN',
        stock: 10,
        price: UNIT_PRICE,
      },
    ],
  });
  originalStock = product.variants[0].stock;
});

test.after(async () => {
  if (connected) {
    await Order.deleteMany({ 'items.sku': SKU });
    if (product) await Product.deleteMany({ _id: product._id });
    if (category) await Category.deleteMany({ _id: category._id });
  }
  if (mongoose.connection.readyState !== 0) {
    await mongoose.disconnect();
  }
});

test('IT-T6-1-3: reconcile chi hoan kho don cancelled co stockRestorePending', async () => {
  const markerRestoredAt = new Date('2026-01-01T00:00:00.000Z');

  const orderA = await makeOrder({
    status: 'cancelled',
    qty: 2,
    overrides: {
      stockRestorePending: true,
      stockRestoreLines: [],
      stockRestoredAt: null,
    },
  });
  const orderB = await makeOrder({
    status: 'cancelled',
    qty: 3,
    overrides: {
      stockRestoreLines: [],
      stockRestoredAt: null,
    },
  });
  const orderC = await makeOrder({
    status: 'completed',
    qty: 4,
    overrides: {
      stockRestoreLines: [],
      stockRestoredAt: null,
      returnRequest: {
        status: 'cancelled',
        reason: 'IT-T6-1-3 return cancelled',
        requestedAt: new Date(),
      },
    },
  });
  const orderD = await makeOrder({
    status: 'cancelled',
    qty: 5,
    overrides: {
      stockRestorePending: true,
      stockRestoreLines: [],
      stockRestoredAt: markerRestoredAt,
    },
  });

  const selected = await Order.find(cancelledNeedingRestockFilter())
    .select('_id')
    .lean();
  assert.deepEqual(
    selected.map((order) => String(order._id)),
    [String(orderA._id)],
  );

  const summary = await reconcileCancelledOrders();
  assert.equal(summary.found, 1);
  assert.equal(summary.restored, 1);
  assert.equal(summary.skipped, 0);
  assert.equal(summary.failed, 0);

  const freshProduct = await Product.findById(product._id).lean();
  const freshVariant = freshProduct.variants.find(
    (variant) => variant.sku === SKU,
  );
  assert.equal(freshVariant.stock, originalStock + 2);

  const freshA = await Order.findById(orderA._id).lean();
  assert.equal(freshA.stockRestorePending, undefined);
  assert.ok(freshA.stockRestoredAt instanceof Date);
  assert.equal(freshA.stockRestoreLines.length, 1);

  const freshB = await Order.findById(orderB._id).lean();
  assert.equal(freshB.status, 'cancelled');
  assert.equal(freshB.stockRestorePending, undefined);
  assert.equal(freshB.stockRestoredAt, null);
  assert.equal(freshB.stockRestoreLines.length, 0);

  const freshC = await Order.findById(orderC._id).lean();
  assert.equal(freshC.status, 'completed');
  assert.equal(freshC.returnRequest.status, 'cancelled');
  assert.equal(freshC.stockRestorePending, undefined);
  assert.equal(freshC.stockRestoredAt, null);
  assert.equal(freshC.stockRestoreLines.length, 0);

  const freshD = await Order.findById(orderD._id).lean();
  assert.equal(freshD.status, 'cancelled');
  assert.equal(freshD.stockRestorePending, true);
  assert.equal(freshD.stockRestoredAt.getTime(), markerRestoredAt.getTime());
  assert.equal(freshD.stockRestoreLines.length, 0);

  const second = await reconcileCancelledOrders();
  assert.equal(second.found, 0);
  assert.equal(second.restored, 0);

  const finalProduct = await Product.findById(product._id).lean();
  const finalVariant = finalProduct.variants.find(
    (variant) => variant.sku === SKU,
  );
  assert.equal(finalVariant.stock, originalStock + 2);
});
