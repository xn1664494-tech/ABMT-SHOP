const test = require('node:test');
const assert = require('node:assert/strict');

const {
  SIZE_ORDER,
  GUIDE_NOTE,
  GUIDES,
  resolveSizeGuide,
  filterGuideSizes,
} = require('../src/config/sizeGuides');

const category = (slug, parentSlug) => ({
  slug,
  name: slug,
  parentId: parentSlug ? 'parent' : null,
  parent: parentSlug ? { slug: parentSlug, name: parentSlug } : null,
});

// Mô phỏng cây danh mục trong scripts/seedCategories.js (slug cha/con thực tế).
const seededCategories = {
  'ao-thun-nam': { slug: 'ao-thun-nam', name: 'Áo thun', parentId: 'nam' },
  'ao-so-mi-nu': { slug: 'ao-so-mi-nu', name: 'Áo sơ mi', parentId: 'nu' },
  'quan-dai-nam': { slug: 'quan-dai-nam', name: 'Quần dài', parentId: 'nam' },
  'quan-short-nam': { slug: 'quan-short-nam', name: 'Quần short', parentId: 'nam' },
  'vay-dam-nu': { slug: 'vay-dam-nu', name: 'Váy đầm', parentId: 'nu' },
  'chan-vay-nu': { slug: 'chan-vay-nu', name: 'Chân váy', parentId: 'nu' },
  nam: { slug: 'nam', name: 'Nam', parentId: null },
  nu: { slug: 'nu', name: 'Nữ', parentId: null },
};

const resolveBySeedSlug = (slug) => {
  const cat = seededCategories[slug];
  const parent = cat && cat.parentId ? seededCategories[cat.parentId] : null;
  return resolveSizeGuide(
    { category: cat ? slug : slug, name: 'Sản phẩm ' + slug, slug: 'san-pham-' + slug },
    cat,
    parent,
  );
};

test('size-guide: có 5 nhóm, đủ 5 size theo thứ tự S -> XXL', () => {
  assert.deepEqual(Object.keys(GUIDES).sort(), ['ao-nam', 'ao-nu', 'quan-nam', 'quan-nu', 'vay-dam']);
  assert.deepEqual(SIZE_ORDER, ['S', 'M', 'L', 'XL', 'XXL']);

  Object.values(GUIDES).forEach((guide) => {
    const rows = guide.byGender ? guide.byGender.nu : guide.rows;
    assert.deepEqual(rows.map((row) => row.size), SIZE_ORDER);
    rows.forEach((row) => {
      assert.equal(row.values.length, guide.columns.length);
      row.values.forEach((value, index) => {
        assert.match(value, guide.columns[index] === 'Cân nặng' ? /kg$/ : /cm$/);
        assert.match(value, /^\d+-\d+/);
      });
    });
  });
  assert.equal(GUIDE_NOTE, 'Số đo tham khảo, sai số 1-2cm tùy sản phẩm.');
});

test('size-guide: resolve theo slug danh mục cha/con của seedCategories', () => {
  assert.equal(resolveBySeedSlug('ao-thun-nam').key, 'ao-nam');
  assert.equal(resolveBySeedSlug('ao-so-mi-nu').key, 'ao-nu');
  assert.equal(resolveBySeedSlug('quan-dai-nam').key, 'quan-nam');
  assert.equal(resolveBySeedSlug('quan-short-nam').key, 'quan-nam');
  assert.equal(resolveBySeedSlug('vay-dam-nu').key, 'vay-dam');
  assert.equal(resolveBySeedSlug('chan-vay-nu').key, 'vay-dam');
  assert.match(resolveBySeedSlug('vay-dam-nu').label, /Váy/);
});

test('size-guide: váy/đầm khác số đo giữa nam và nữ', () => {
  const guide = resolveBySeedSlug('vay-dam-nu');
  const nu = resolveSizeGuide({ name: 'Đầm linen', slug: 'dam-linen' }, null, category('nu', null));
  const nam = resolveSizeGuide({ name: 'Đầm nam', slug: 'dam-nam' }, null, category('nam', null));
  assert.equal(nu.key, 'vay-dam');
  assert.equal(nam.key, 'vay-dam');
  assert.notDeepEqual(nu.rows[0].values, nam.rows[0].values);
  assert.deepEqual(guide.rows, nu.rows);
});

test('size-guide: fallback theo giới tính khi không rõ loại danh mục', () => {
  const nu = resolveSizeGuide({ name: 'Áo khoác nữ', slug: 'ao-khoac-nu' });
  const nam = resolveSizeGuide({ name: 'Hàng nam', slug: 'hang-nam' });
  assert.equal(nu.key, 'ao-nu');
  assert.equal(nam.key, 'ao-nam');
  assert.equal(resolveSizeGuide({ name: 'Đồ lưu niệm', slug: 'do-luu-niem' }), null);
});

test('size-guide: lọc theo size sản phẩm có và giữ thứ tự S -> XXL', () => {
  const guide = resolveBySeedSlug('ao-thun-nam');
  const filtered = filterGuideSizes(guide, ['XXL', 'M', 'S']);
  assert.deepEqual(filtered.rows.map((row) => row.size), ['S', 'M', 'XXL']);
  assert.equal(filterGuideSizes(guide, ['XS']), null);
  assert.equal(filterGuideSizes(null, ['S']), null);
});
