const test = require('node:test');
const assert = require('node:assert/strict');
const jwt = require('jsonwebtoken');
const { Types } = require('mongoose');

process.env.JWT_SECRET = 'test-jwt-secret-at-least-32-characters-long';
process.env.JWT_ACCESS_EXPIRES_IN = '15m';
process.env.JWT_REFRESH_EXPIRES_IN = '7d';
process.env.NODE_ENV = 'test';
process.env.APP_ORIGIN = 'http://localhost:3000';

const { createFakeUserModel, installFakeUserModel } = require('./support/fakeUserModel');
const { installFakeModel } = require('./support/fakeCartModels');

const fakeUserModel = createFakeUserModel();
installFakeUserModel(fakeUserModel);

const categoryRows = [
  {
    _id: new Types.ObjectId().toString(),
    name: 'Áo thun',
    slug: 'ao-thun',
    parentId: null,
    order: 1,
    isDeleted: false,
    createdAt: new Date('2026-01-01T00:00:00.000Z'),
  },
  {
    _id: new Types.ObjectId().toString(),
    name: 'Áo thun nam',
    slug: 'ao-thun-nam',
    parentId: null,
    order: 2,
    isDeleted: false,
    createdAt: new Date('2026-01-02T00:00:00.000Z'),
  },
];
categoryRows[1].parentId = categoryRows[0]._id;

const createCategoryQuery = (input) => {
  let result = [...input];
  const query = {
    sort() {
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
};

const fakeCategoryModel = {
  find(filter = {}) {
    return createCategoryQuery(
      categoryRows.filter((category) => category.isDeleted === filter.isDeleted),
    );
  },
};
installFakeModel('../../src/model/Category', fakeCategoryModel);

const orderRows = [
  {
    _id: new Types.ObjectId().toString(),
    code: 'DH-001',
    user: new Types.ObjectId().toString(),
    total: 250000,
    status: 'pending',
    createdAt: new Date('2026-02-01T00:00:00.000Z'),
  },
  {
    _id: new Types.ObjectId().toString(),
    code: 'DH-002',
    user: new Types.ObjectId().toString(),
    total: 400000,
    status: 'shipping',
    createdAt: new Date('2026-02-02T00:00:00.000Z'),
  },
  {
    _id: new Types.ObjectId().toString(),
    code: 'DH-003',
    user: new Types.ObjectId().toString(),
    total: 150000,
    status: 'return_requested',
    createdAt: new Date('2026-02-03T00:00:00.000Z'),
    paymentStatus: 'paid',
    returnRequest: {
      reason: 'Sản phẩm bị lỗi',
      requestedAt: new Date('2026-02-04T00:00:00.000Z'),
      status: 'pending',
    },
  },
];

const createOrderQuery = (input, single = false) => {
  let result = [...input];
  const query = {
    select() {
      return query;
    },
    sort() {
      return query;
    },
    skip(count) {
      result = result.slice(count);
      return query;
    },
    limit(count) {
      result = result.slice(0, count);
      return query;
    },
    populate() {
      return query;
    },
    lean() {
      return Promise.resolve(single ? result[0] || null : result);
    },
    then(resolve, reject) {
      return Promise.resolve(result).then(resolve, reject);
    },
    catch(reject) {
      return Promise.resolve(result).catch(reject);
    },
  };
  return query;
};

const STATUS_FLOW = {
  pending: ['confirmed', 'cancelled'],
  confirmed: ['shipping', 'cancelled'],
  shipping: ['delivered'],
  delivered: ['completed', 'return_requested'],
  completed: ['return_requested'],
  return_requested: ['returned', 'completed'],
  returned: [],
  cancelled: [],
};

const matchOrderFilter = (order, filter = {}) =>
  Object.entries(filter).every(([key, value]) => {
    if (key === '$or' && Array.isArray(value)) return value.some((sub) => matchOrderFilter(order, sub));
    if (value && typeof value === 'object' && !Array.isArray(value)) {
      if ('$in' in value) return value.$in.includes(order[key]);
      if ('$regex' in value || value instanceof RegExp) {
        const re = value instanceof RegExp ? value : new RegExp(value.$regex, value.$options || '');
        return re.test(String(order[key] || ''));
      }
    }
    return order[key] === value;
  });

const fakeOrderModel = {
  ORDER_STATUSES: [
    'pending',
    'confirmed',
    'shipping',
    'delivered',
    'completed',
    'return_requested',
    'returned',
    'cancelled',
  ],
  ORDER_STATUS_FLOW: STATUS_FLOW,
  canTransition(from, to) {
    return (STATUS_FLOW[from] || []).includes(to);
  },
  find(filter = {}) {
    return createOrderQuery(orderRows.filter((order) => matchOrderFilter(order, filter)));
  },
  async countDocuments(filter = {}) {
    return orderRows.filter((order) => matchOrderFilter(order, filter)).length;
  },
  async aggregate(pipeline = []) {
    const match = pipeline.find((stage) => stage.$match)?.$match || {};
    const counts = new Map();

    for (const order of orderRows) {
      if (match.status && order.status !== match.status) continue;
      if (match.user && String(order.user) !== String(match.user)) continue;
      counts.set(order.status, (counts.get(order.status) || 0) + 1);
    }

    return Array.from(counts, ([_id, count]) => ({ _id, count }));
  },
  findOne(filter = {}) {
    const found = orderRows.find((order) =>
      Object.entries(filter).every(([key, value]) => order[key] === value),
    ) || null;
    return createOrderQuery(found ? [found] : [], true);
  },
};
installFakeModel('../../src/model/Order', fakeOrderModel);

const request = require('supertest');
const app = require('../src/app');
const adminService = require('../src/services/adminService');

const originalGetStats = adminService.getStats;
adminService.getStats = async () => ({
  stats: {
    totalProducts: 10,
    totalOrders: 2,
    totalRevenue: 650000,
    activeUsers: 3,
  },
  recentOrders: [],
  lowStockProducts: [],
});

test.after(() => {
  adminService.getStats = originalGetStats;
});

const signToken = (payload) =>
  jwt.sign(payload, process.env.JWT_SECRET, {
    expiresIn: '15m',
    issuer: 'abmt-shop',
    audience: 'abmt-shop-client',
  });

const seedUser = (overrides = {}) => {
  const user = {
    _id: new Types.ObjectId().toString(),
    name: 'Nguoi Dung',
    email: `user-${new Types.ObjectId().toString()}@example.com`,
    password: '$2a$10$abcdefghijklmnopqrstuv',
    role: 'customer',
    status: 'active',
    isDeleted: false,
    addresses: [],
    tokenVersion: 0,
    createdAt: new Date('2026-01-01T00:00:00.000Z'),
    ...overrides,
  };
  fakeUserModel.users.push(user);
  return user;
};

const cookieFor = (user) => {
  const token = signToken({
    sub: String(user._id),
    role: user.role,
    ver: user.tokenVersion || 0,
  });
  return `accessToken=${token}`;
};

const adminUser = seedUser({ name: 'Quản trị viên', role: 'admin' });
const customerUser = seedUser({ name: 'Nguyễn Văn A', role: 'customer' });
const adminCookie = cookieFor(adminUser);
const customerCookie = cookieFor(customerUser);

const ADMIN_LINKS = [
  'href="/admin"',
  'href="/admin/products/new"',
  'href="/admin/categories"',
  'href="/admin/orders"',
  'href="/admin/accounts"',
];

test('cac trang admin yeu cau dang nhap va quyen admin', async () => {
  const guest = await request(app).get('/admin/categories');
  assert.equal(guest.status, 302);
  assert.equal(guest.headers.location, '/login?next=/admin/categories');

  const customer = await request(app).get('/admin/accounts').set('Cookie', customerCookie);
  assert.equal(customer.status, 403);
});

test('dashboard va form san pham co du 5 lien ket quan tri', async () => {
  for (const path of ['/admin', '/admin/products/new']) {
    const res = await request(app).get(path).set('Cookie', adminCookie);
    assert.equal(res.status, 200);
    ADMIN_LINKS.forEach((link) => assert.ok(res.text.includes(link), `${path} thieu ${link}`));
  }
  assert.ok(customerUser);
});

test('trang danh muc hien danh sach tu service va co form quan ly', async () => {
  const res = await request(app).get('/admin/categories').set('Cookie', adminCookie);
  assert.equal(res.status, 200);
  assert.match(res.text, /Quản lý danh mục/);
  assert.match(res.text, /id="categoryForm"/);
  assert.match(res.text, /Áo thun nam/);
  assert.match(res.text, /id="categoryList"/);
});

test('trang don hang loc theo trang thai va hien nut huy hop le', async () => {
  const res = await request(app)
    .get('/admin/orders?status=pending')
    .set('Cookie', adminCookie);
  assert.equal(res.status, 200);
  assert.match(res.text, /Quản lý đơn hàng/);
  assert.match(res.text, /DH-001/);
  assert.doesNotMatch(res.text, /DH-002/);
  assert.match(res.text, /data-action="cancel-order"/);
  assert.match(res.text, /Chờ xác nhận/);
});

test('tab hoan tra gom return_requested va returned, co subtab va hanh dong', async () => {
  const res = await request(app).get('/admin/orders').set('Cookie', adminCookie);

  assert.equal(res.status, 200);
  assert.match(res.text, /status=returns[\s\S]{0,120}?>\s*<span class="adm-tab-label">Hoàn trả<\/span>/);
  assert.doesNotMatch(res.text, /status=return_requested"/);

  const filtered = await request(app)
    .get('/admin/orders?status=returns')
    .set('Cookie', adminCookie);

  assert.equal(filtered.status, 200);
  assert.match(filtered.text, /DH-003/);
  assert.doesNotMatch(filtered.text, /DH-001/);
  assert.match(filtered.text, /Chờ duyệt hoàn trả/);
  assert.match(filtered.text, /data-action="return-approve"/);
  assert.match(filtered.text, /href="\/admin\/orders\/DH-003#return"/);
});

test('chi tiet don return_requested hien khoi hoan tra va bang xu ly', async () => {
  const res = await request(app)
    .get('/admin/orders/DH-003')
    .set('Cookie', adminCookie);

  assert.equal(res.status, 200);
  assert.match(res.text, /Hoàn trả/);
  assert.match(res.text, /Sản phẩm bị lỗi/);
  assert.match(res.text, /Bảng xử lý/);
  assert.match(res.text, /data-ret-action="approve"/);
  assert.doesNotMatch(res.text, /href="\/admin\/returns\/DH-003"/);
});

test('trang tai khoan hien ket qua tim kiem va CRUD UI', async () => {
  const res = await request(app)
    .get('/admin/accounts?tab=customers&q=Nguyễn')
    .set('Cookie', adminCookie);
  assert.equal(res.status, 200);
  assert.match(res.text, /Quản lý tài khoản/);
  assert.match(res.text, /Nguyễn Văn A/);
  assert.match(res.text, /acc-list/);

  const staff = await request(app)
    .get('/admin/accounts?tab=staff')
    .set('Cookie', adminCookie);
  assert.equal(staff.status, 200);
  assert.match(staff.text, /Nhân sự/);
  assert.match(staff.text, /id="btn-open-create-user"/);
  assert.match(staff.text, /id="acc-create-form"/);

  const redirect = await request(app).get('/admin/users');
  assert.equal(redirect.status, 301);
  assert.equal(redirect.headers.location, '/admin/accounts?tab=customers');
});

test('T7-1-2 regression: q chua </script> khong duoc xuat hien tho trong HTML admin-accounts', async () => {
  const payload = '</script><script>alert(1)</script>';
  const res = await request(app)
    .get('/admin/accounts?tab=customers&q=' + encodeURIComponent(payload))
    .set('Cookie', adminCookie);

  assert.equal(res.status, 200);
  assert.ok(!res.text.includes(payload), 'payload XSS xuat hien tho trong HTML');
  assert.ok(!res.text.includes('</script><script>'), 'co the dong the script');
  // Du lieu van con trong JSON nhung da escape '<' thanh \u003c.
  assert.ok(res.text.includes('\\u003c/script>'), 'JSON chua escape <');
  // Script duoc gan nonce CSP.
  assert.match(res.text, /<script nonce="[^"]+">window\.__ACC_PAGE__/);
});
