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
// mongoose không kết nối trong test này -> route bỏ qua query Category, vẫn khớp theo slug sản phẩm.
installFakeModel('../../src/model/Category', {
  findById() { throw new Error('Không được query Category khi không có DB'); },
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
  assert.match(res.text, /0\.0<span>\/5<\/span>/);
  assert.match(res.text, /0 đánh giá/);
  assert.match(res.text, /Đăng nhập để viết đánh giá/);
  assert.match(res.text, /\/login\?next=%2Fproducts%2Fao-thun-cotton-co-tron-nam/);
  assert.match(res.text, /id="review-item-tpl"/);
  assert.match(res.text, /Chưa có đánh giá nào/);
  assert.match(res.text, /Hãy là người đầu tiên đánh giá sau khi nhận hàng/);
  assert.match(res.text, /id="size-finder-clear-draft"[^>]*hidden/);
});

test('khối đánh giá: người đã đăng nhập thấy nút gửi disabled và chọn sao bằng JS', async () => {
  const ejs = require('ejs');
  const path = require('path');
  const html = await ejs.renderFile(path.join(__dirname, '../src/views/partials/product-reviews.ejs'), {
    p: { slug: product.slug },
    loggedIn: true,
    currentPath: '/products/' + product.slug,
    reviewSummary: { average: 0, count: 0, distribution: { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 } },
  });

  assert.match(html, /<button[^>]*data-review-submit[^>]*disabled[^>]*>\s*Gửi đánh giá\s*<\/button>/);
  assert.match(html, /maxlength="1000"/);
  assert.match(html, /data-review-counter>0\/1000<\/span>/);
  assert.match(html, /Chỉ khách đã mua và nhận hàng mới đánh giá được\./);
  assert.equal((html.match(/data-review-star="\d"/g) || []).length, 5);
});
