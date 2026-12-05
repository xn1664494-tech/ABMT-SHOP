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

const categoryId = new Types.ObjectId();
const category = {
  _id: categoryId,
  name: 'Ao thun',
  slug: 'ao-thun',
  parentId: null,
  order: 1,
  isVisible: true,
  isDeleted: false,
};
const productRow = {
  _id: new Types.ObjectId(),
  name: 'Ao thun filter test',
  slug: 'ao-thun-filter-test',
  category: categoryId,
  basePrice: 300000,
  images: ['https://example.com/ao-thun.svg'],
  variants: [{ size: 'M', color: 'Den', price: 300000, stock: 5 }],
  isActive: true,
  isDeleted: false,
  createdAt: new Date(),
};

installFakeModel('../../src/model/Category', {
  find() {
    return thenable([category]);
  },
  findOne() {
    return thenable(category);
  },
});

installFakeModel('../../src/model/Products', {
  find() {
    return thenable([productRow]);
  },
});

const listCalls = [];
installFakeModel('../../src/services/ProductsServices', {
  async list(filters) {
    listCalls.push({ ...filters });
    const page = Number(filters.page) || 1;
    return {
      items: [{ ...productRow }],
      pagination: { page, total: 25, totalPages: 3, itemCount: 10 },
    };
  },
  async decrementStock() {},
  async restoreStock() {},
});

const request = require('supertest');
const app = require('../src/app');

test('T4-4-1 view: /catalog render san pham, phan trang va phan anh bo loc', async () => {
  const res = await request(app)
    .get('/catalog')
    .query({
      category: 'ao-thun',
      size: 'M',
      color: 'Den',
      inStock: '1',
      minPrice: '100000',
      maxPrice: '500000',
      page: '2',
      sort: 'price_asc',
    });

  assert.equal(res.status, 200);
  assert.match(res.text, /Ao thun filter test/);
  assert.match(res.text, /class="pagination"/);
  assert.match(res.text, /class="pager is-current"[^>]*aria-current="page"[^>]*>2</);
  assert.match(res.text, /page=1/);
  assert.match(res.text, /page=3/);
  assert.match(res.text, /value="ao-thun"\s+selected/);
  assert.match(res.text, /value="M"\s+selected/);
  assert.match(res.text, /value="Den"\s+selected/);
  assert.match(res.text, /value="true"\s+selected/);
  assert.match(res.text, /value="price_asc"\s+selected/);
  assert.match(res.text, /name="minPrice"[^>]*value="100\.000/);
  assert.match(res.text, /name="maxPrice"[^>]*value="500\.000/);

  assert.equal(listCalls.length, 1);
  const call = listCalls[0];
  assert.equal(call.category, 'ao-thun');
  assert.equal(call.size, 'M');
  assert.equal(call.color, 'Den');
  assert.equal(call.inStock, '1');
  assert.equal(call.minPrice, '100000');
  assert.equal(call.maxPrice, '500000');
  assert.equal(call.page, '2');
  assert.equal(call.sort, 'price_asc');
});

test('T4-4-1 view: /catalog danh muc khong ton tai tra 404', async () => {
  const res = await request(app).get('/catalog').query({ category: 'khong-ton-tai' });

  assert.equal(res.status, 404);
});
