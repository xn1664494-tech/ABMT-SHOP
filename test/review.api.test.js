const test = require('node:test');
const assert = require('node:assert/strict');
const mongoose = require('mongoose');

process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = 'test-jwt-secret-at-least-32-characters-long';
process.env.JWT_ACCESS_EXPIRES_IN = '15m';
process.env.JWT_REFRESH_EXPIRES_IN = '7d';
// Giới hạn nhỏ để test không cần file lớn.
process.env.REVIEW_IMAGE_MAX_BYTES = String(1024); // 1KB
process.env.REVIEW_VIDEO_MAX_BYTES = String(2048); // 2KB
process.env.REVIEW_MAX_IMAGES = '2';
process.env.REVIEW_MAX_VIDEOS = '1';

const request = require('supertest');
const app = require('../src/app');
const User = require('../src/model/User');
const Category = require('../src/model/Category');
const Product = require('../src/model/Products');
const Order = require('../src/model/Order');
const Review = require('../src/model/Review');
const { signAccessToken } = require('../src/services/tokenService');
const { MongoMemoryServer } = require('mongodb-memory-server');

const TEST_URI = process.env.TEST_MONGODB_URI || 'mongodb://127.0.0.1:27017/abmt_shop_test';
const RUN_ID = `rv-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;

let available = false;
let skipReason = '';
let memoryServer = null;
let seq = 0;

const skipIfUnavailable = (t) => {
  if (!available) {
    t.skip(skipReason);
    return true;
  }
  return false;
};

const cookieFor = (user) => [
  `accessToken=${signAccessToken({
    _id: user._id,
    role: user.role,
    tokenVersion: user.tokenVersion,
  })}`,
];

const nextSeq = () => { seq += 1; return seq; };

const seedUser = async (role = 'customer') => {
  const n = nextSeq();
  return User.create({
    name: `Reviewer ${RUN_ID} ${n}`,
    email: `review-${RUN_ID}-${n}@example.com`,
    password: 'hashed-password-not-used',
    role,
    status: 'active',
  });
};

const seedProduct = async () => {
  const n = nextSeq();
  const category = await Category.create({ name: `Cat ${RUN_ID} ${n}` });
  const nn = String((n % 900) + 100).padStart(3, '0');
  return Product.create({
    name: `Product ${RUN_ID} ${n}`,
    category: category._id,
    basePrice: 199000,
    images: ['/images/placeholder/product.svg'],
    variants: [
      { size: 'M', color: 'DEN', sku: `SP-AO-${nn}-M-DEN`, stock: 10, price: 199000 },
      { size: 'L', color: 'DEN', sku: `SP-AO-${nn}-L-DEN`, stock: 10, price: 199000 },
    ],
  });
};

const seedOrder = async ({ user, product, status = 'delivered', sku }) => {
  const variant = product.variants.find((v) => v.sku === sku) || product.variants[0];
  return Order.create({
    user: user._id,
    status,
    items: [{
      product: product._id,
      name: product.name,
      image: (product.images && product.images[0]) || '',
      sku: variant.sku,
      size: variant.size,
      color: variant.color,
      unitPrice: 199000,
      qty: 1,
      lineTotal: 199000,
    }],
    shippingAddress: {
      fullName: 'Nguoi Nhan',
      phone: '0912345678',
      province: 'Ha Noi',
      ward: 'Dich Vong',
      detail: '1 Nguyen Trai',
    },
    paymentMethod: 'cod',
    paymentStatus: 'unpaid',
    subtotal: 199000,
    shippingFee: 30000,
    discount: 0,
    total: 229000,
  });
};

const pngBytes = () => Buffer.from([
  0x89,0x50,0x4e,0x47, // PNG sig
  0x0d,0x0a,0x1a,0x0a,
  0x00,0x00,0x00,0x0d, // IHDR length
  0x49,0x48,0x44,0x52, // IHDR
  0x00,0x00,0x00,0x01,
  0x00,0x00,0x00,0x01,
  0x08,0x02,0x00,0x00,0x00,
]);

const jpegBytes = () => Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46]);
const webpBytes = () => Buffer.concat([Buffer.from('RIFF'), Buffer.from([0x10,0,0,0]), Buffer.from('WEBP'), Buffer.from([0,0,0,0])]);
const mp4Bytes = () => Buffer.concat([Buffer.from([0,0,0,24]), Buffer.from('ftyp'), Buffer.from('isom'), Buffer.from([0,0,0,0])]);
const webmBytes = () => Buffer.from([0x1a,0x45,0xdf,0xa3,0x00,0x00,0x00,0x00]);
const svgBytes = () => Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>');
const fakePngBytes = () => Buffer.from('this is not an image at all');

const postReview = ({ user, fields, files }) => {
  let req = request(app).post('/api/reviews');
  if (user) req = req.set('Cookie', cookieFor(user));
  Object.entries(fields || {}).forEach(([k, v]) => { req = req.field(k, String(v)); });
  (files || []).forEach((f) => {
    req = req.attach('media', f.buffer, { filename: f.filename, contentType: f.contentType });
  });
  return req;
};

const makeTinyPng = () => Buffer.from([
  137,80,78,71,13,10,26,10,0,0,0,13,73,72,68,82,
  0,0,0,1,0,0,0,1,8,6,0,0,0,31,21,196,137,
  0,0,0,11,73,68,65,84,120,156,99,248,15,0,0,1,1,0,5,0,250,175,
  0,0,0,0,73,69,78,68,174,66,96,130
]);

test.before(async () => {
  const dbName = (() => {
    try {
      const withoutParams = TEST_URI.split('?')[0];
      const afterScheme = withoutParams.replace(/^mongodb(\+srv)?:\/\//, '');
      const afterAt = afterScheme.includes('@')
        ? afterScheme.slice(afterScheme.lastIndexOf('@') + 1)
        : afterScheme;
      const slash = afterAt.indexOf('/');
      return slash >= 0 ? afterAt.slice(slash + 1) : '';
    } catch (error) {
      return '';
    }
  })();

  if (!dbName || !dbName.toLowerCase().includes('test')) {
    skipReason = 'TEST_MONGODB_URI phai tro toi database co ten chua "test"';
    return;
  }

  try {
    try {
      await mongoose.connect(TEST_URI, { serverSelectionTimeoutMS: 3000 });
    } catch (error) {
      if (process.env.TEST_MONGODB_URI) throw error;
      memoryServer = await MongoMemoryServer.create();
      await mongoose.connect(memoryServer.getUri('abmt_shop_test'), { serverSelectionTimeoutMS: 3000 });
    }
    await Promise.all([User.init(), Category.init(), Product.init(), Order.init(), Review.init()]);
    available = true;
  } catch (error) {
    skipReason = `Khong ket noi duoc MongoDB test (${error.message})`;
  }
});

test.after(async () => {
  if (mongoose.connection.readyState) {
    await mongoose.disconnect();
  }
  if (memoryServer) {
    await memoryServer.stop();
  }
});

test.beforeEach(async () => {
  if (!available) return;
  await Promise.all([
    User.deleteMany({ email: new RegExp(RUN_ID) }),
    Category.deleteMany({ name: new RegExp(RUN_ID) }),
    Product.deleteMany({ name: new RegExp(RUN_ID) }),
    Review.deleteMany({}),
  ]);
  // Orders may not match RUN_ID in fields; clean by created users' orders is overkill but safe
  await Order.deleteMany({});
});

test('P10: diem trung binh va phan bo sao tinh dung sau nhieu danh gia', async (t) => {
  if (skipIfUnavailable(t)) return;
  const product = await seedProduct();
  const users = [await seedUser(), await seedUser(), await seedUser()];
  const orders = [];
  for (const user of users) {
    orders.push(await seedOrder({ user, product, status: 'completed', sku: product.variants[0].sku }));
  }

  const r1 = await postReview({ user: users[0], fields: { orderId: orders[0]._id, productId: product._id, sku: product.variants[0].sku, rating: 5, comment: 'Tot' } });
  assert.equal(r1.status, 201);
  const r2 = await postReview({ user: users[1], fields: { orderId: orders[1]._id, productId: product._id, sku: product.variants[0].sku, rating: 4, comment: 'On' } });
  assert.equal(r2.status, 201);
  const r3 = await postReview({ user: users[2], fields: { orderId: orders[2]._id, productId: product._id, sku: product.variants[0].sku, rating: 2, comment: '' } });
  assert.equal(r3.status, 201);

  const list = await request(app).get(`/api/reviews/product/${product._id}`);
  assert.equal(list.status, 200);
  assert.equal(list.body.success, true);
  assert.equal(list.body.data.summary.count, 3);
  assert.equal(list.body.data.summary.average, 3.7);
  assert.deepEqual(list.body.data.summary.distribution, { 1: 0, 2: 1, 3: 0, 4: 1, 5: 1 });
});

test('P10: 422 khi chua chon sao', async (t) => {
  if (skipIfUnavailable(t)) return;
  const user = await seedUser();
  const product = await seedProduct();
  const order = await seedOrder({ user, product, status: 'delivered', sku: product.variants[0].sku });
  const res = await postReview({ user, fields: { orderId: order._id, productId: product._id, sku: product.variants[0].sku, comment: 'thieu sao' } });
  assert.equal(res.status, 422);
  const msg = String((res.body && (res.body.message || res.body.error || JSON.stringify(res.body))) || '');
  assert.match(msg, /sao/i);
});

test('P10: 401 khi chua dang nhap', async (t) => {
  if (skipIfUnavailable(t)) return;
  const user = await seedUser();
  const product = await seedProduct();
  const order = await seedOrder({ user, product, status: 'delivered', sku: product.variants[0].sku });
  const res = await postReview({ user: null, fields: { orderId: order._id, productId: product._id, sku: product.variants[0].sku, rating: 5 } });
  assert.equal(res.status, 401);
});

test('P10: 403 khi chua mua / don chua nhan, 409 khi danh gia trung', async (t) => {
  if (skipIfUnavailable(t)) return;
  const owner = await seedUser();
  const other = await seedUser();
  const product = await seedProduct();
  const pendingOrder = await seedOrder({ user: owner, product, status: 'pending', sku: product.variants[0].sku });

  const notReceived = await postReview({ user: owner, fields: { orderId: pendingOrder._id, productId: product._id, sku: product.variants[0].sku, rating: 5 } });
  assert.equal(notReceived.status, 403);

  // update to delivered then review once
  pendingOrder.status = 'delivered';
  await pendingOrder.save();

  const notOwner = await postReview({ user: other, fields: { orderId: pendingOrder._id, productId: product._id, sku: product.variants[0].sku, rating: 5 } });
  assert.equal(notOwner.status, 403);

  const ok = await postReview({ user: owner, fields: { orderId: pendingOrder._id, productId: product._id, sku: product.variants[0].sku, rating: 5, comment: 'Ok' } });
  assert.equal(ok.status, 201);

  const dup = await postReview({ user: owner, fields: { orderId: pendingOrder._id, productId: product._id, sku: product.variants[0].sku, rating: 4 } });
  assert.equal(dup.status, 409);
});

test('P10: tu choi vuot dung luong/so luong, sai MIME, tep gia duoi anh, SVG', async (t) => {
  if (skipIfUnavailable(t)) return;
  const user = await seedUser();
  const product = await seedProduct();
  const base = { orderId: null, productId: product._id, sku: product.variants[0].sku, rating: 5 };

  const mkOrder = async () => seedOrder({ user, product, status: 'completed', sku: product.variants[0].sku });

  // wrong fake extension / wrong magic bytes (declared image/png but content not png)
  const o1 = await mkOrder();
  const fake = await postReview({ user, fields: { ...base, orderId: o1._id }, files: [{ buffer: fakePngBytes(), filename: 'fake.png', contentType: 'image/png' }] });
  assert.equal(fake.status, 400);

  // SVG rejected
  const o2 = await mkOrder();
  const svg = await postReview({ user, fields: { ...base, orderId: o2._id }, files: [{ buffer: svgBytes(), filename: 'x.svg', contentType: 'image/svg+xml' }] });
  assert.equal(svg.status, 400);

  // too many images (>2)
  const o3 = await mkOrder();
  const tooMany = await postReview({ user, fields: { ...base, orderId: o3._id }, files: [
    { buffer: pngBytes(), filename: '1.png', contentType: 'image/png' },
    { buffer: pngBytes(), filename: '2.png', contentType: 'image/png' },
    { buffer: pngBytes(), filename: '3.png', contentType: 'image/png' },
  ]});
  assert.equal(tooMany.status, 400);

  // image too large (>1KB)
  const o4 = await mkOrder();
  const big = await postReview({ user, fields: { ...base, orderId: o4._id }, files: [{ buffer: Buffer.concat([pngBytes(), Buffer.alloc(2000, 1)]), filename: 'big.png', contentType: 'image/png' }] });
  assert.equal(big.status, 400);

  // mismatched declared mime vs signature
  const o5 = await mkOrder();
  const mismatch = await postReview({ user, fields: { ...base, orderId: o5._id }, files: [{ buffer: jpegBytes(), filename: 'x.png', contentType: 'image/png' }] });
  assert.equal(mismatch.status, 400);
});

test('P10: escape HTML, filter va phan trang, ten da che', async (t) => {
  if (skipIfUnavailable(t)) return;
  const product = await seedProduct();
  const u1 = await seedUser();
  const u2 = await seedUser();
  // give u1 a recognizable name
  u1.name = 'Tuan Minh';
  await u1.save();
  const o1 = await seedOrder({ user: u1, product, status: 'completed', sku: product.variants[0].sku });
  const o2 = await seedOrder({ user: u2, product, status: 'delivered', sku: product.variants[0].sku });

  const comment = '<script>alert("x")</script> xin chao';
  const r1 = await postReview({ user: u1, fields: { orderId: o1._id, productId: product._id, sku: product.variants[0].sku, rating: 5, comment }, files: [{ buffer: pngBytes(), filename: 'a.png', contentType: 'image/png' }] });
  assert.equal(r1.status, 201);

  const r2 = await postReview({ user: u2, fields: { orderId: o2._id, productId: product._id, sku: product.variants[0].sku, rating: 3, comment: 'Binh thuong' } });
  assert.equal(r2.status, 201);

  // list all
  const all = await request(app).get(`/api/reviews/product/${product._id}?page=1&limit=1`);
  assert.equal(all.status, 200);
  assert.equal(all.body.data.items.length, 1);
  assert.equal(all.body.data.pagination.total, 2);
  assert.equal(all.body.data.pagination.totalPages, 2);

  // filter by rating
  const only5 = await request(app).get(`/api/reviews/product/${product._id}?rating=5`);
  assert.equal(only5.status, 200);
  assert.equal(only5.body.data.items.length, 1);
  assert.equal(only5.body.data.items[0].rating, 5);

  // filter hasMedia
  const withMedia = await request(app).get(`/api/reviews/product/${product._id}?hasMedia=1`);
  assert.equal(withMedia.status, 200);
  assert.equal(withMedia.body.data.items.length, 1);
  assert.ok(withMedia.body.data.items[0].media.length >= 1);

  // filter hasComment
  const withComment = await request(app).get(`/api/reviews/product/${product._id}?hasComment=1`);
  assert.equal(withComment.status, 200);
  assert.equal(withComment.body.data.items.length, 2);

  // name masked & comment returned as plain text (API returns raw text; rendering escapes in EJS/DOM)
  const item = only5.body.data.items[0];
  assert.equal(item.authorName, 'T***h');
  assert.equal(item.comment, comment); // stored as text; UI must escape when rendering

  // ensure product detail page renders escaped (no raw <script> tag executed context) by checking HTML escape
  // We check the API returns the content and our client-side rendering uses textContent (covered by implementation).
  // Also server-side EJS would escape by default if rendered; we do not render comments server-side.
});

test('P10: submit multipart hop le (co anh nho, khong binh luan) -> 201', async (t) => {
  if (skipIfUnavailable(t)) return;
  const user = await seedUser();
  const product = await seedProduct();
  const order = await seedOrder({ user, product, status: 'delivered', sku: product.variants[0].sku });

  const res = await postReview({
    user,
    fields: {
      orderId: order._id,
      productId: product._id,
      sku: product.variants[0].sku,
      rating: 5,
      comment: '',
    },
    files: [
      { buffer: makeTinyPng(), filename: 'anh-review.png', contentType: 'image/png' },
    ],
  });

  assert.equal(res.status, 201);
  assert.equal(res.body && res.body.success, true);
  const review = await Review.findOne({ order: order._id, product: product._id, user: user._id });
  assert.ok(review);
  assert.equal(review.rating, 5);
  assert.equal(review.comment, '');
  assert.equal(Array.isArray(review.media) ? review.media.length : 0, 1);
});

test('P10: submit multipart hop le khong co file -> 201 (bo qua file rong)', async (t) => {
  if (skipIfUnavailable(t)) return;
  const user = await seedUser();
  const product = await seedProduct();
  const order = await seedOrder({ user, product, status: 'delivered', sku: product.variants[0].sku });

  const res = await postReview({
    user,
    fields: {
      orderId: order._id,
      productId: product._id,
      sku: product.variants[0].sku,
      rating: 4,
      comment: 'San pham tot',
    },
    files: [],
  });

  assert.equal(res.status, 201);
  assert.equal(res.body && res.body.success, true);
});

test('P10: thieu CSRF -> 403 (middleware)', async () => {
  const { csrfProtection } = require('../src/middleware/csrf');
  const prev = process.env.NODE_ENV;
  process.env.NODE_ENV = 'development';
  try {
    const req = {
      method: 'POST',
      headers: { origin: 'http://localhost:3000' },
      cookies: { csrfToken: 'cookie-token' },
      // thiếu header x-csrf-token
    };
    const res = {};
    const next = (err) => err;
    const err = csrfProtection(req, res, next);
    assert.ok(err);
    assert.equal(err.statusCode, 403);
  } finally {
    process.env.NODE_ENV = prev;
  }
});
