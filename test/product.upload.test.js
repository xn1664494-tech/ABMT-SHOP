const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const jwt = require('jsonwebtoken');
const { Types } = require('mongoose');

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
const { UPLOAD_DIR } = require('../src/controllers/UploadController');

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
    email: `upload-${new Types.ObjectId().toString()}@example.com`,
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

const admin = seedUser({ role: 'admin' });
const customer = seedUser({ role: 'customer' });
const adminCookie = cookieFor(admin);
const customerCookie = cookieFor(customer);

const PNG_HEADER = Buffer.from([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
]);
const PNG = Buffer.concat([PNG_HEADER, Buffer.from('abmt-test-image')]);

const createdFiles = [];

test.after(() => {
  createdFiles.forEach((filePath) => {
    try {
      fs.unlinkSync(filePath);
    } catch (error) {
      // File co the da bi xoa boi test truoc do.
    }
  });
});

test('upload anh san pham: admin tai PNG hop le', async () => {
  const response = await request(app)
    .post('/api/admin/uploads/product-image')
    .set('Cookie', adminCookie)
    .attach('image', PNG, { filename: 'ao.png', contentType: 'image/png' });

  assert.equal(response.status, 201);
  assert.match(response.body.url, /^\/uploads\/products\/[a-f0-9]{32}\.png$/);
  assert.equal(response.body.data.url, response.body.url);

  const filePath = path.join(UPLOAD_DIR, path.basename(response.body.url));
  createdFiles.push(filePath);
  assert.ok(fs.existsSync(filePath), 'file anh phai duoc ghi ra dia');
});

test('upload anh san pham: tu choi MIME khong phai anh', async () => {
  const response = await request(app)
    .post('/api/admin/uploads/product-image')
    .set('Cookie', adminCookie)
    .attach('image', PNG, { filename: 'ao.txt', contentType: 'text/plain' });

  assert.equal(response.status, 400);
});

test('upload anh san pham: tu choi file gia mao magic bytes', async () => {
  const response = await request(app)
    .post('/api/admin/uploads/product-image')
    .set('Cookie', adminCookie)
    .attach('image', Buffer.from('khong phai anh'), {
      filename: 'gia.png',
      contentType: 'image/png',
    });

  assert.equal(response.status, 400);
});

test('upload anh san pham: tu choi file qua 2MB', async () => {
  const oversized = Buffer.alloc(2 * 1024 * 1024 + 1, 0);
  PNG_HEADER.copy(oversized);

  const response = await request(app)
    .post('/api/admin/uploads/product-image')
    .set('Cookie', adminCookie)
    .attach('image', oversized, { filename: 'to.png', contentType: 'image/png' });

  assert.equal(response.status, 413);
});

test('upload anh san pham: khach khong co quyen products bi tu choi', async () => {
  const response = await request(app)
    .post('/api/admin/uploads/product-image')
    .set('Cookie', customerCookie)
    .attach('image', PNG, { filename: 'ao.png', contentType: 'image/png' });

  assert.equal(response.status, 403);
});

test('upload anh san pham: chua dang nhap bi tu choi', async () => {
  const response = await request(app)
    .post('/api/admin/uploads/product-image')
    .attach('image', PNG, { filename: 'ao.png', contentType: 'image/png' });

  assert.equal(response.status, 401);
});
