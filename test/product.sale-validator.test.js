const test = require('node:test');
const assert = require('node:assert/strict');

const { validateCreateProduct, validateUpdateProduct } = require('../src/validators/productValidator');

function basePayload(overrides) {
  return Object.assign({
    name: 'Ao test',
    category: '507f1f77bcf86cd799439011',
    basePrice: 200000,
    description: '',
    images: [
      'https://cdn.example.com/sp-1.jpg',
      'https://cdn.example.com/sp-2.jpg',
      'https://cdn.example.com/sp-3.jpg',
    ],
    variants: [
      { size: 'M', color: 'Den', sku: 'SP-AO-001-M-DEN', price: 150000, stock: 10 },
    ],
  }, overrides || {});
}

test('P10-fix5: create rejects when on sale but salePrice missing', () => {
  assert.throws(
    () => validateCreateProduct(basePayload({ isOnSale: true })),
    (err) => {
      assert.equal(err.statusCode, 400);
      const fields = (err.details || []).map((d) => d.field);
      assert.ok(fields.includes('salePrice'));
      return true;
    }
  );
});

test('P10-fix5: create rejects when salePrice >= basePrice', () => {
  assert.throws(
    () => validateCreateProduct(basePayload({ isOnSale: true, salePrice: 200000 })),
    (err) => {
      assert.equal(err.statusCode, 400);
      const msg = (err.details || []).map((d) => d.message).join(' ');
      assert.match(msg, /nhỏ hơn giá gốc/i);
      return true;
    }
  );
});

test('P10-fix5: create rejects when salePrice <= 0', () => {
  assert.throws(
    () => validateCreateProduct(basePayload({ isOnSale: true, salePrice: 0 })),
    (err) => {
      assert.equal(err.statusCode, 400);
      return true;
    }
  );
});

test('P10-fix5: create accepts valid sale price', () => {
  const data = validateCreateProduct(basePayload({ isOnSale: true, salePrice: 150000 }));
  assert.equal(data.basePrice, 200000);
  assert.equal(data.name, 'Ao test');
});

test('P10-fix5: update rejects invalid salePrice when on sale', () => {
  assert.throws(
    () => validateUpdateProduct({ basePrice: 200000, isOnSale: true, salePrice: 250000 }),
    (err) => {
      assert.equal(err.statusCode, 400);
      return true;
    }
  );
});
