'use strict';

/**
 * Bảng số đo THAM KHẢO cho từng nhóm sản phẩm.
 * - Các giá trị là khoảng, đơn vị cm (chiều cao / vòng / chiều dài) và kg (cân nặng).
 * - Chỉ dùng để gợi ý size, không thay thế số đo thực tế của từng sản phẩm.
 */

const SIZE_ORDER = ['S', 'M', 'L', 'XL', 'XXL'];

const GUIDE_NOTE = 'Số đo tham khảo, sai số 1-2cm tùy sản phẩm.';

const AO_COLUMNS = ['Chiều cao', 'Cân nặng', 'Vòng ngực', 'Ngang vai', 'Dài áo'];
const QUAN_COLUMNS = ['Chiều cao', 'Cân nặng', 'Vòng eo', 'Vòng mông', 'Dài quần'];
const VAY_COLUMNS = ['Chiều cao', 'Cân nặng', 'Ngực', 'Eo', 'Mông', 'Dài'];

const makeRows = (columns, valuesBySize) => SIZE_ORDER
  .filter((size) => Object.prototype.hasOwnProperty.call(valuesBySize, size))
  .map((size) => ({ size, values: valuesBySize[size] }));

const GUIDES = {
  'ao-nam': {
    key: 'ao-nam',
    label: 'Áo nam',
    columns: AO_COLUMNS,
    rows: makeRows(AO_COLUMNS, {
      S: ['160-165 cm', '52-58 kg', '88-92 cm', '40-42 cm', '66-68 cm'],
      M: ['166-170 cm', '59-65 kg', '93-98 cm', '43-45 cm', '69-71 cm'],
      L: ['171-175 cm', '66-72 kg', '99-104 cm', '46-48 cm', '72-74 cm'],
      XL: ['176-180 cm', '73-80 kg', '105-110 cm', '49-51 cm', '75-77 cm'],
      XXL: ['181-185 cm', '81-88 kg', '111-116 cm', '52-54 cm', '78-80 cm'],
    }),
  },
  'ao-nu': {
    key: 'ao-nu',
    label: 'Áo nữ',
    columns: AO_COLUMNS,
    rows: makeRows(AO_COLUMNS, {
      S: ['150-155 cm', '42-48 kg', '80-84 cm', '35-37 cm', '58-60 cm'],
      M: ['156-160 cm', '49-54 kg', '85-90 cm', '38-40 cm', '61-63 cm'],
      L: ['161-165 cm', '55-60 kg', '91-96 cm', '41-43 cm', '64-66 cm'],
      XL: ['166-170 cm', '61-67 kg', '97-102 cm', '44-46 cm', '67-69 cm'],
      XXL: ['171-175 cm', '68-74 kg', '103-108 cm', '47-49 cm', '70-72 cm'],
    }),
  },
  'quan-nam': {
    key: 'quan-nam',
    label: 'Quần nam',
    columns: QUAN_COLUMNS,
    rows: makeRows(QUAN_COLUMNS, {
      S: ['160-165 cm', '52-58 kg', '72-76 cm', '88-92 cm', '96-98 cm'],
      M: ['166-170 cm', '59-65 kg', '77-82 cm', '93-98 cm', '99-101 cm'],
      L: ['171-175 cm', '66-72 kg', '83-88 cm', '99-104 cm', '102-104 cm'],
      XL: ['176-180 cm', '73-80 kg', '89-94 cm', '105-110 cm', '105-107 cm'],
      XXL: ['181-185 cm', '81-88 kg', '95-100 cm', '111-116 cm', '108-110 cm'],
    }),
  },
  'quan-nu': {
    key: 'quan-nu',
    label: 'Quần nữ',
    columns: QUAN_COLUMNS,
    rows: makeRows(QUAN_COLUMNS, {
      S: ['150-155 cm', '42-48 kg', '60-64 cm', '84-88 cm', '94-96 cm'],
      M: ['156-160 cm', '49-54 kg', '65-70 cm', '89-94 cm', '97-99 cm'],
      L: ['161-165 cm', '55-60 kg', '71-76 cm', '95-100 cm', '100-102 cm'],
      XL: ['166-170 cm', '61-67 kg', '77-82 cm', '101-106 cm', '103-105 cm'],
      XXL: ['171-175 cm', '68-74 kg', '83-88 cm', '107-112 cm', '106-108 cm'],
    }),
  },
  'vay-dam': {
    key: 'vay-dam',
    label: 'Váy / đầm',
    columns: VAY_COLUMNS,
    // Nam và nữ dùng chung bảng nhưng số đo khác nhau theo giới tính.
    byGender: {
      nu: makeRows(VAY_COLUMNS, {
        S: ['150-155 cm', '42-47 kg', '80-84 cm', '60-64 cm', '86-90 cm', '95-98 cm'],
        M: ['156-160 cm', '48-53 kg', '85-90 cm', '65-70 cm', '91-96 cm', '99-102 cm'],
        L: ['161-165 cm', '54-59 kg', '91-96 cm', '71-76 cm', '97-102 cm', '103-106 cm'],
        XL: ['166-170 cm', '60-66 kg', '97-102 cm', '77-82 cm', '103-108 cm', '107-110 cm'],
        XXL: ['171-175 cm', '67-73 kg', '103-108 cm', '83-88 cm', '109-114 cm', '111-114 cm'],
      }),
      nam: makeRows(VAY_COLUMNS, {
        S: ['160-165 cm', '52-58 kg', '86-90 cm', '72-76 cm', '90-94 cm', '102-105 cm'],
        M: ['166-170 cm', '59-65 kg', '91-96 cm', '77-82 cm', '95-100 cm', '106-109 cm'],
        L: ['171-175 cm', '66-72 kg', '97-102 cm', '83-88 cm', '101-106 cm', '110-113 cm'],
        XL: ['176-180 cm', '73-80 kg', '103-108 cm', '89-94 cm', '107-112 cm', '114-117 cm'],
        XXL: ['181-185 cm', '81-88 kg', '109-114 cm', '95-100 cm', '113-118 cm', '118-121 cm'],
      }),
    },
  },
};

// Bỏ dấu tiếng Việt để khớp cả slug lẫn tên có dấu/không dấu.
const normalize = (value) => String(value || '')
  .toLowerCase()
  .normalize('NFD')
  .replace(/[\u0300-\u036f]/g, '')
  .replace(/[^a-z0-9]+/g, ' ')
  .trim();

const hasAny = (text, words) => words.some((word) => text.indexOf(word) !== -1);

const detectGender = (text) => {
  if (hasAny(text, ['nu ', ' nu', 'nu', 'women', 'woman', 'female', 'nữ'])) return 'nu';
  if (hasAny(text, ['nam ', ' nam', 'nam', 'men', 'male'])) return 'nam';
  return '';
};

const detectType = (text) => {
  if (hasAny(text, ['vay', 'dam', 'skirt', 'dress', 'chan vay'])) return 'vay-dam';
  if (hasAny(text, ['quan', 'pants', 'jean', 'short', 'culottes'])) return 'quan';
  if (hasAny(text, ['ao ', ' ao', 'shirt', 'thun', 'so mi', 'khoac', 'polo', 'top', 't shirt'])) return 'ao';
  return '';
};

/**
 * Chọn nhóm bảng size theo danh mục/tên sản phẩm.
 * @param {object} product - product lean (có thể có category dạng id, slug hoặc object).
 * @param {object} [category] - document danh mục sản phẩm (slug, name, parentId).
 * @param {object} [parentCategory] - document danh mục cha (nam / nữ).
 * @returns {{key:string,label:string,columns:string[],rows:object[],note:string}|null}
 */
function resolveSizeGuide(product, category, parentCategory) {
  const source = product || {};
  const categoryTextParts = [];
  [category, parentCategory].forEach((cat) => {
    if (!cat) return;
    if (cat.slug) categoryTextParts.push(cat.slug);
    if (cat.name) categoryTextParts.push(cat.name);
  });
  if (source.category && typeof source.category === 'object') {
    if (source.category.slug) categoryTextParts.push(source.category.slug);
    if (source.category.name) categoryTextParts.push(source.category.name);
  }
  if (typeof source.category === 'string' && !source.category.match(/^[0-9a-f]{24}$/i)) {
    categoryTextParts.push(source.category);
  }

  const categoryText = normalize(categoryTextParts.join(' '));
  const productText = normalize([source.name, source.slug].join(' '));
  const allText = normalize(categoryTextParts.concat([source.name, source.slug]).join(' '));

  const gender = detectGender(categoryText) || detectGender(productText) || detectGender(allText);
  const type = detectType(categoryText) || detectType(productText) || detectType(allText);

  let key = '';
  if (type === 'vay-dam') {
    key = 'vay-dam';
  } else if (type === 'quan' || type === 'ao') {
    key = type + '-' + (gender || 'nam');
  } else if (gender) {
    // Không xác định được loại: mặc định theo giới tính.
    key = 'ao-' + gender;
  } else {
    return null;
  }

  const guide = GUIDES[key];
  if (!guide) return null;
  const rows = guide.byGender
    ? (guide.byGender[gender || 'nu'] || guide.byGender.nu)
    : guide.rows;
  if (!rows || rows.length === 0) return null;

  return {
    key: guide.key,
    label: guide.label,
    columns: guide.columns,
    rows: rows,
    note: GUIDE_NOTE,
  };
}

/** Lọc các dòng size theo các size mà sản phẩm thực sự có, giữ thứ tự S -> XXL. */
function filterGuideSizes(guide, availableSizes) {
  if (!guide) return null;
  const allowed = new Set(
    (Array.isArray(availableSizes) ? availableSizes : [])
      .filter(Boolean)
      .map((size) => String(size).toUpperCase()),
  );
  const rows = (guide.rows || []).filter((row) => allowed.has(String(row.size).toUpperCase()));
  rows.sort((a, b) => {
    const ia = SIZE_ORDER.indexOf(String(a.size).toUpperCase());
    const ib = SIZE_ORDER.indexOf(String(b.size).toUpperCase());
    if (ia === -1 && ib === -1) return 0;
    if (ia === -1) return 1;
    if (ib === -1) return -1;
    return ia - ib;
  });
  return rows.length ? { ...guide, rows: rows } : null;
}

module.exports = {
  SIZE_ORDER,
  GUIDE_NOTE,
  GUIDES,
  normalize,
  resolveSizeGuide,
  filterGuideSizes,
};
