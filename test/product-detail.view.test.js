const test = require('node:test');
const assert = require('node:assert/strict');
const mongoose = require('mongoose');

process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = 'test-jwt-secret-at-least-32-characters-long';

const { installFakeModel } = require('./support/fakeCartModels');

const thenable = (value) => ({
  select() { return this; },
  sort() { return this; },
  limit() { return this; },
  lean() { return Promise.resolve(value); },
  then(resolve, reject) { return Promise.resolve(value).then(resolve, reject); },
  catch(reject) { return Promise.resolve(value).catch(reject); },
});

const productId = new mongoose.Types.ObjectId();
const product = {
  _id: productId,
  name: 'Áo thun cotton cổ tròn nam',
  slug: 'ao-thun-cotton-co-tron-nam',
  category: new mongoose.Types.ObjectId(),
  basePrice: 299000,
  images: ['https://example.com/ao.svg'],
  description: 'Áo thun cotton',
  isActive: true,
  isDeleted: false,
  variants: [
    { _id: new mongoose.Types.ObjectId(), size: 'S', color: 'Đen', stock: 0, price: 299000, sku: 'SP-S-DEN' },
    { _id: new mongoose.Types.ObjectId(), size: 'M', color: 'Đen', stock: 5, price: 299000, sku: 'SP-M-DEN' },
    { _id: new mongoose.Types.ObjectId(), size: 'XL', color: 'Trắng', stock: 2, price: 299000, sku: 'SP-XL-TRANG' },
  ],
};

const fakeProductModel = {
  findOne(filter = {}) {
    return thenable(filter.slug === product.slug ? product : null);
  },
  find() { return thenable([]); },
};
installFakeModel('../../src/model/Products', fakeProductModel);
installFakeModel('../../src/model/Cart', {
  findOne() { return thenable(null); },
});
installFakeModel('../../src/model/Category', {
  findById() { throw new Error('Không được query Category khi không có DB'); },
});
installFakeModel('../../src/model/Review', {
  aggregate() { return Promise.resolve([]); },
  find() { return thenable([]); },
});

const request = require('supertest');
const app = require('../src/app');

test('chi tiết sản phẩm: thay bảng tồn kho bằng hướng dẫn chọn size', async () => {
  const res = await request(app).get('/products/' + product.slug);

  assert.equal(res.status, 200);
  assert.doesNotMatch(res.text, /Bảng tồn kho/);
  assert.doesNotMatch(res.text, /size-matrix/);
  assert.match(res.text, /Hướng dẫn chọn size/);
  assert.match(res.text, /id="size-guide"/);
  assert.match(res.text, /data-guide-size="M"/);
  assert.match(res.text, /data-guide-size="XL"/);
  assert.doesNotMatch(res.text, /data-guide-size="L"/);
  assert.match(res.text, /Số đo tham khảo, sai số 1-2cm tùy sản phẩm/);
  assert.match(res.text, /Cách đo/);
  assert.match(res.text, /Tìm size cho tôi/);
  assert.match(res.text, /data-size-guide-link/);
  assert.match(res.text, /id="size-guide-data"/);
});

test('chi tiết sản phẩm: khối đánh giá và bình luận hiển thị đúng trạng thái ban đầu', async () => {
  const res = await request(app).get('/products/' + product.slug);

  assert.equal(res.status, 200);
  assert.match(res.text, /class="pdp-section pdp-reviews"/);
  assert.match(res.text, /Đánh giá và bình luận/);
  assert.equal((res.text.match(/class="pdp-review-dist-row"/g) || []).length, 5);
  assert.match(res.text, /data-review-avg>0\.0<\/span><span>\/5<\/span>/);
  assert.match(res.text, /data-review-count>0<\/span> đánh giá/);
  assert.match(res.text, /Chỉ khách đã mua và nhận hàng mới có thể đánh giá/);
  assert.match(res.text, /Đơn hàng của tôi/);
  assert.match(res.text, /Chưa có đánh giá nào/);
  assert.match(res.text, /Hãy là người đầu tiên đánh giá sau khi nhận hàng/);
  assert.match(res.text, /data-filter="all"/);
  assert.match(res.text, /data-filter="hasComment"/);
  assert.match(res.text, /data-filter="hasMedia"/);
  assert.match(res.text, /id="size-finder-clear-draft"[^>]*hidden/);
});

test('khối đánh giá: partial hiển thị filter và trạng thái rỗng đúng cấu trúc', async () => {
  const ejs = require('ejs');
  const path = require('path');
  const html = await ejs.renderFile(path.join(__dirname, '../src/views/partials/product-reviews.ejs'), {
    p: { slug: product.slug, _id: String(productId) },
    loggedIn: true,
    currentPath: '/products/' + product.slug,
    reviewSummary: { average: 4.5, count: 2, distribution: { 1: 0, 2: 0, 3: 0, 4: 1, 5: 1 } },
  });

  assert.match(html, /data-review-avg>4\.5<\/span><span>\/5<\/span>/);
  assert.match(html, /data-review-count>2<\/span> đánh giá/);
  assert.match(html, /data-review-dist-star="5"/);
  assert.match(html, /data-review-dist-star="1"/);
  assert.match(html, /data-filter="rating" data-rating="5"/);
  assert.match(html, /data-filter="hasComment"/);
  assert.match(html, /data-filter="hasMedia"/);
  assert.match(html, /Chỉ khách đã mua và nhận hàng mới có thể đánh giá/);
  assert.doesNotMatch(html, /data-review-submit/);
});
