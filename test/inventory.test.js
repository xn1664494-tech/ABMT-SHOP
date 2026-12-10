const test = require('node:test');
const assert = require('node:assert/strict');
const ExcelJS = require('exceljs');
const jwt = require('jsonwebtoken');
const { Types } = require('mongoose');

process.env.JWT_SECRET = 'test-jwt-secret-at-least-32-characters-long';
process.env.JWT_ACCESS_EXPIRES_IN = '15m';
process.env.JWT_REFRESH_EXPIRES_IN = '7d';
process.env.NODE_ENV = 'test';
process.env.APP_ORIGIN = 'http://localhost:3000';

const { installFakeModel } = require('./support/fakeCartModels');
const { createFakeUserModel, installFakeUserModel } = require('./support/fakeUserModel');

const categoryId = new Types.ObjectId().toString();
const makeProduct = (name, slug, stocks) => ({
  _id: new Types.ObjectId(),
  name,
  slug,
  images: [],
  category: { _id: categoryId, name: 'Áo thun' },
  basePrice: 150000,
  isActive: true,
  isDeleted: false,
  variants: stocks.map((stock, index) => ({
    sku: `SP-AO-00${index + 1}-M-DEN`,
    size: 'M',
    color: 'Đen',
    stock,
    price: 150000 + index * 10000,
  })),
});

const inventoryProducts = [
  makeProduct('Áo thun hết hàng', 'ao-thun-het-hang', [0, 12]),
  makeProduct('Áo thun sắp hết', 'ao-thun-sap-het', [3, 10]),
  makeProduct('Áo thun còn hàng', 'ao-thun-con-hang', [6, 9]),
];

const createProductQuery = (result) => {
  const query = {
    select() { return query; },
    sort() { return query; },
    populate() { return query; },
    lean() { return Promise.resolve(result); },
    then(resolve, reject) { return Promise.resolve(result).then(resolve, reject); },
    catch(reject) { return Promise.resolve(result).catch(reject); },
  };
  return query;
};

installFakeModel('../../src/model/Products', {
  find(filter = {}) {
    return createProductQuery(
      inventoryProducts.filter((product) => product.isDeleted === filter.isDeleted),
    );
  },
});

installFakeModel('../../src/model/Category', {
  find() {
    return createProductQuery([{ _id: categoryId, name: 'Áo thun', isDeleted: false }]);
  },
});

const fakeUserModel = createFakeUserModel();
installFakeUserModel(fakeUserModel);

const request = require('supertest');
const app = require('../src/app');
const inventoryService = require('../src/services/inventoryService');
const {
  LOW_STOCK_THRESHOLD,
  variantStatus,
  aggregateStatus,
  listInventory,
  buildInventoryWorkbook,
  buildInventoryExportFilename,
} = inventoryService;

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
    ...overrides,
  };
  fakeUserModel.users.push(user);
  return user;
};

const cookieFor = (user) => {
  const token = jwt.sign(
    { sub: String(user._id), role: user.role, ver: user.tokenVersion || 0 },
    process.env.JWT_SECRET,
    { expiresIn: '15m', issuer: 'abmt-shop', audience: 'abmt-shop-client' },
  );
  return `accessToken=${token}`;
};

test('trang thai bien the theo nguong ton kho', () => {
  assert.equal(LOW_STOCK_THRESHOLD, 5);
  assert.equal(variantStatus(0), 'out_of_stock');
  assert.equal(variantStatus(-2), 'out_of_stock');
  assert.equal(variantStatus(1), 'low_stock');
  assert.equal(variantStatus(5), 'low_stock');
  assert.equal(variantStatus(6), 'in_stock');
});

test('trang thai tong hop cua san pham = muc xau nhat trong cac bien the', () => {
  assert.equal(aggregateStatus([]), 'out_of_stock');
  assert.equal(aggregateStatus([0, 12]), 'out_of_stock');
  assert.equal(aggregateStatus([3, 12]), 'low_stock');
  assert.equal(aggregateStatus([1]), 'low_stock');
  assert.equal(aggregateStatus([6, 9]), 'in_stock');
  assert.equal(aggregateStatus([5, 6]), 'low_stock');
});

test('listInventory view=product gom bien the, tong ton va phan trang theo san pham', async () => {
  const data = await listInventory({ view: 'product', page: 1, limit: 2 });

  assert.equal(data.summary.totalProducts, 3);
  assert.equal(data.summary.outOfStockProducts, 1);
  assert.equal(data.summary.lowStockProducts, 1);
  assert.equal(data.summary.inStockProducts, 1);
  assert.equal(data.summary.totalStock, 0 + 12 + 3 + 10 + 6 + 9);
  assert.equal(data.summary.totalSkus, 6);
  assert.equal(data.summary.outOfStock, 1);
  assert.equal(data.summary.lowStock, 1);
  assert.equal(data.summary.inStock, 4);

  assert.equal(data.pagination.total, 3);
  assert.equal(data.pagination.totalPages, 2);

  // Sản phẩm xấu nhất đứng trước: hết hàng → sắp hết.
  assert.equal(data.products.length, 2);
  assert.equal(data.products[0].status, 'out_of_stock');
  assert.equal(data.products[0].totalStock, 12);
  assert.equal(data.products[0].variantCount, 2);
  assert.equal(data.products[0].variants.length, 2);
  assert.equal(data.products[0].categoryName, 'Áo thun');
  assert.equal(data.products[1].status, 'low_stock');
  assert.equal(data.items.length, 4);
});

test('listInventory view=product loc theo trang thai tong hop', async () => {
  const low = await listInventory({ view: 'product', status: 'low' });
  assert.equal(low.products.length, 1);
  assert.equal(low.products[0].status, 'low_stock');
  // Thống kê vẫn tính trên toàn bộ sản phẩm khớp bộ lọc tìm kiếm/danh mục.
  assert.equal(low.summary.totalProducts, 3);

  const out = await listInventory({ view: 'product', status: 'out' });
  assert.equal(out.products.length, 1);
  assert.equal(out.products[0].status, 'out_of_stock');
});

test('listInventory view=product kep trang vuot qua ve trang cuoi', async () => {
  const data = await listInventory({ view: 'product', page: 99, limit: 2 });
  assert.equal(data.pagination.totalPages, 2);
  assert.equal(data.pagination.page, 2);
  assert.equal(data.products.length, 1);
  assert.equal(data.pagination.total, 3);
});

test('workbook Excel co sheet Ton kho, tieu de dam, dinh dang gia va to mau trang thai', async () => {
  const buffer = await buildInventoryWorkbook([
    { productName: 'Áo A', categoryName: 'Áo thun', sku: 'SP-A-1', color: 'Đen', size: 'M', stock: 0, status: 'out_of_stock', price: 199000 },
    { productName: 'Áo B', categoryName: 'Áo thun', sku: 'SP-A-2', color: 'Đỏ', size: 'L', stock: 3, status: 'low_stock', price: 259000 },
    { productName: 'Áo C', categoryName: 'Áo thun', sku: 'SP-A-3', color: 'Xanh', size: 'XL', stock: 9, status: 'in_stock', price: 0 },
  ]);
  assert.ok(Buffer.isBuffer(buffer));

  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(buffer);
  const sheet = workbook.getWorksheet('Tồn kho');
  assert.ok(sheet, 'phai co sheet Tồn kho');

  const headers = ['Sản phẩm', 'Danh mục', 'SKU', 'Màu', 'Size', 'Tồn', 'Trạng thái', 'Giá'];
  headers.forEach((header, index) => {
    assert.equal(sheet.getRow(1).getCell(index + 1).value, header);
  });
  assert.equal(sheet.getRow(1).getCell(1).font.bold, true);
  assert.equal(sheet.getColumn(1).width, 34);

  assert.equal(sheet.getRow(2).getCell(7).value, 'Hết hàng');
  assert.equal(sheet.getRow(2).getCell(7).fill.fgColor.argb, 'FFFDE2E1');
  assert.equal(sheet.getRow(3).getCell(7).value, 'Sắp hết');
  assert.equal(sheet.getRow(3).getCell(7).fill.fgColor.argb, 'FFFFF3CD');
  assert.equal(sheet.getRow(4).getCell(7).value, 'Còn hàng');
  assert.equal(sheet.getRow(4).getCell(7).fill.fgColor.argb, 'FFD9F2E3');

  assert.equal(sheet.getRow(2).getCell(8).value, 199000);
  assert.match(String(sheet.getRow(2).getCell(8).numFmt), /₫/);
  assert.equal(sheet.getRow(2).getCell(6).value, 0);
  assert.equal(sheet.getRow(2).getCell(6).alignment.horizontal, 'center');
});

test('ten file Excel theo dinh dang inventory-YYYYMMDD.xlsx', () => {
  assert.equal(
    buildInventoryExportFilename(new Date(2026, 0, 5, 10, 30)),
    'inventory-20260105.xlsx',
  );
  assert.match(buildInventoryExportFilename(), /^inventory-\d{8}\.xlsx$/);
});

test('trang /admin/inventory hien thi theo san pham, co xuat Excel va khong con nut Dat', async () => {
  const admin = seedUser({ role: 'admin' });
  const res = await request(app).get('/admin/inventory').set('Cookie', cookieFor(admin));

  assert.equal(res.status, 200);
  assert.match(res.text, /Quản lý tồn kho/);
  assert.match(res.text, /Xuất Excel/);
  assert.match(res.text, /Mở rộng tất cả/);
  assert.match(res.text, /Sắp hết \(1–5\)/);
  assert.match(res.text, /href="\/api\/admin\/inventory\/export"/);
  assert.match(res.text, /id="inv-dialog-title"/);
  assert.doesNotMatch(res.text, /data-inv-adj="set"/);
  assert.doesNotMatch(res.text, /invOnlyActive/);
});

test('GET /api/admin/inventory/export yeu cau quyen va tra file xlsx theo bo loc', async () => {
  const admin = seedUser({ role: 'admin' });
  const customer = seedUser({ role: 'customer' });

  const guest = await request(app).get('/api/admin/inventory/export');
  assert.equal(guest.status, 401);

  const forbidden = await request(app)
    .get('/api/admin/inventory/export')
    .set('Cookie', cookieFor(customer));
  assert.equal(forbidden.status, 403);

  const res = await request(app)
    .get('/api/admin/inventory/export?status=low')
    .set('Cookie', cookieFor(admin))
    .buffer(true)
    .parse((response, callback) => {
      const chunks = [];
      response.on('data', (chunk) => chunks.push(chunk));
      response.on('end', () => callback(null, Buffer.concat(chunks)));
    });

  assert.equal(res.status, 200);
  assert.match(res.headers['content-type'], /spreadsheetml\.sheet/);
  assert.match(res.headers['content-disposition'], /^attachment; filename="inventory-\d{8}\.xlsx"$/);

  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(res.body);
  const sheet = workbook.getWorksheet('Tồn kho');
  assert.ok(sheet);
  // Lọc trạng thái sắp hết: chỉ còn 1 biến thể (stock = 3) + dòng tiêu đề.
  assert.equal(sheet.rowCount, 2);
  assert.equal(sheet.getRow(2).getCell(6).value, 3);
  assert.equal(sheet.getRow(2).getCell(7).value, 'Sắp hết');
});
