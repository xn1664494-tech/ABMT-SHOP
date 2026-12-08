const test = require('node:test');
const assert = require('node:assert/strict');
const { Types } = require('mongoose');

process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = 'test-jwt-secret-at-least-32-characters-long';

const { installFakeModel } = require('./support/fakeCartModels');

const thenable = (value) => ({
  select() {
    return this;
  },
  sort() {
    return this;
  },
  limit() {
    return this;
  },
  lean() {
    return Promise.resolve(value);
  },
  then(resolve, reject) {
    return Promise.resolve(value).then(resolve, reject);
  },
  catch(reject) {
    return Promise.resolve(value).catch(reject);
  },
});

const now = Date.now();

const menRoot = {
  _id: new Types.ObjectId(),
  name: 'Nam',
  slug: 'nam',
  parentId: null,
  order: 1,
  isVisible: true,
  isDeleted: false,
  createdAt: new Date(now),
};
const womenRoot = {
  _id: new Types.ObjectId(),
  name: 'Nu',
  slug: 'nu',
  parentId: null,
  order: 2,
  isVisible: true,
  isDeleted: false,
  createdAt: new Date(now),
};
const menChild = {
  _id: new Types.ObjectId(),
  name: 'Ao nam',
  slug: 'ao-nam',
  parentId: menRoot._id,
  order: 1,
  isVisible: true,
  isDeleted: false,
  createdAt: new Date(now),
};
const womenChild = {
  _id: new Types.ObjectId(),
  name: 'Vay nu',
  slug: 'vay-nu',
  parentId: womenRoot._id,
  order: 1,
  isVisible: true,
  isDeleted: false,
  createdAt: new Date(now),
};
const categories = [menRoot, womenRoot, menChild, womenChild];

const products = [
  {
    _id: new Types.ObjectId(),
    name: 'Ao thun nam test',
    slug: 'ao-thun-nam-test',
    category: menRoot._id,
    basePrice: 300000,
    images: ['https://example.com/ao-nam.svg'],
    variants: [{ size: 'M', price: 300000, stock: 5 }],
    isActive: true,
    isDeleted: false,
    createdAt: new Date(now - 86400000),
  },
  {
    _id: new Types.ObjectId(),
    name: 'Vay nu test',
    slug: 'vay-nu-test',
    category: womenRoot._id,
    basePrice: 400000,
    images: [],
    variants: [{ size: 'S', price: 400000, stock: 3 }],
    isActive: true,
    isDeleted: false,
    createdAt: new Date(now - 2 * 86400000),
  },
  {
    _id: new Types.ObjectId(),
    name: 'Ao sale test',
    slug: 'ao-sale-test',
    category: menRoot._id,
    basePrice: 500000,
    images: [],
    variants: [{ size: 'L', price: 400000, stock: 2 }],
    isActive: true,
    isDeleted: false,
    createdAt: new Date(now - 3 * 86400000),
  },
];

installFakeModel('../../src/model/Category', {
  findOne(filter = {}) {
    return thenable(categories.find((category) => category.slug === filter.slug) || null);
  },
  find(filter = {}) {
    if (Object.prototype.hasOwnProperty.call(filter, 'parentId')) {
      const parent = String(filter.parentId);
      return thenable(categories.filter((category) => String(category.parentId) === parent));
    }
    return thenable(categories.filter((category) => category.isDeleted === false));
  },
});

installFakeModel('../../src/model/Products', {
  find(filter = {}) {
    let rows = products.slice();
    const ids =
      filter.category && Array.isArray(filter.category.$in) ? filter.category.$in : null;
    if (ids) {
      rows = rows.filter((product) =>
        ids.some((id) => String(id) === String(product.category)),
      );
    }
    let limitCount = null;
    const result = () => (limitCount ? rows.slice(0, limitCount) : rows);
    return {
      select() {
        return this;
      },
      sort() {
        return this;
      },
      limit(count) {
        limitCount = count;
        return this;
      },
      lean() {
        return Promise.resolve(result());
      },
      then(resolve, reject) {
        return Promise.resolve(result()).then(resolve, reject);
      },
      catch(reject) {
        return Promise.resolve(result()).catch(reject);
      },
    };
  },
});

const request = require('supertest');
const app = require('../src/app');

test('T3-4-2 view: GET / render du lieu seed (danh muc, san pham, voucher)', async () => {
  const res = await request(app).get('/');

  assert.equal(res.status, 200);
  assert.match(res.text, /id="section-new-men"/);
  assert.match(res.text, /id="section-new-women"/);
  assert.match(res.text, /id="section-sale"/);
  assert.match(res.text, /id="section-bestseller"/);
  assert.match(res.text, /id="section-vouchers"/);
  assert.match(res.text, /id="section-categories"/);
  assert.match(res.text, /Ao thun nam test/);
  assert.match(res.text, /Vay nu test/);
  assert.match(res.text, /Ao sale test/);
  assert.match(res.text, /GIAM30K/);
});

test('P8-4 banner: anh dau eager + kich thuoc, anh sau lazy, giu mui ten va cham', async () => {
  const res = await request(app).get('/');

  assert.equal(res.status, 200);
  assert.match(res.text, /id="banner-slider"/);
  assert.match(res.text, /class="banner-slide is-active"/);

  const eager = res.text.match(/class="banner-image"[^>]*loading="eager"/g) || [];
  const lazy = res.text.match(/class="banner-image"[^>]*loading="lazy"/g) || [];
  assert.equal(eager.length, 1, 'chi anh dau tien eager');
  assert.ok(lazy.length >= 1, 'cac anh sau van lazy');
  assert.match(res.text, /class="banner-image"[^>]*width="1600"[^>]*height="700"/);

  assert.match(res.text, /class="banner-arrow banner-arrow--prev"/);
  assert.match(res.text, /class="banner-arrow banner-arrow--next"/);
  assert.match(res.text, /class="banner-dot is-active"/);

  // Khối chữ vẫn đủ nội dung, không còn lớp "box" bao ngoài.
  assert.match(res.text, /class="banner-content"/);
  assert.match(res.text, /Mua ngay/);
  assert.match(res.text, /Xem tất cả/);
});
