const test = require('node:test');
const assert = require('node:assert/strict');

const { classifyStock, LOW_STOCK_THRESHOLD } = require('../src/services/adminService');

test('phan loai ton kho: het hang / sap het / con hang va tong khop', () => {
  assert.equal(LOW_STOCK_THRESHOLD, 5);

  const products = [
    { _id: '1', name: 'A', variants: [{ stock: 0 }, { stock: 0 }] }, // out
    { _id: '2', name: 'B', variants: [{ stock: 2 }, { stock: 10 }] }, // low (has <=5)
    { _id: '3', name: 'C', variants: [{ stock: 0 }, { stock: 10 }] }, // low (has out variant)
    { _id: '4', name: 'D', variants: [{ stock: 6 }, { stock: 9 }] }, // in stock
    { _id: '5', name: 'E', variants: [] }, // out (total 0)
  ];

  const rows = products.map((p) => classifyStock(p, LOW_STOCK_THRESHOLD));
  const out = rows.filter((r) => r.status === 'out_of_stock').length;
  const low = rows.filter((r) => r.status === 'low_stock').length;
  const inStock = rows.filter((r) => r.status === 'in_stock').length;

  assert.equal(out + low + inStock, products.length);
  assert.equal(out, 2);
  assert.equal(low, 2);
  assert.equal(inStock, 1);

  const b = rows.find((r) => r.id === '2');
  assert.equal(b.totalStock, 12);
  assert.equal(b.lowVariants, 1);
  assert.equal(b.outVariants, 0);

  const c = rows.find((r) => r.id === '3');
  assert.equal(c.outVariants, 1);
  assert.equal(c.totalStock, 10);
});
