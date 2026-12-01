/**
 * Xuất toàn bộ sản phẩm chưa xóa ra file Word.
 *
 *   npm run export:products
 *   node scripts/export-products-docx.js
 *
 * Kết nối MongoDB bằng cấu hình hiện có (src/config/db.js), đọc cả sản phẩm
 * đang ngừng bán (isActive = false) và ghi file docs/products-all.docx.
 */
require('dotenv').config();

const fs = require('fs');
const path = require('path');
const {
  AlignmentType,
  Document,
  HeadingLevel,
  Packer,
  Paragraph,
  ShadingType,
  Table,
  TableCell,
  TableRow,
  TextRun,
  VerticalAlign,
  WidthType,
} = require('docx');

const Product = require('../src/model/Products');
const Category = require('../src/model/Category');

const OUTPUT_PATH = path.join(__dirname, '..', 'docs', 'products-all.docx');
const BORDER_COLOR = 'D9D9D9';
const HEADER_FILL = 'EFEFEF';

const formatCurrency = (value) => {
  const number = Number(value);
  if (!Number.isFinite(number)) return '—';
  return `${number.toLocaleString('vi-VN')} ₫`;
};

const formatNumber = (value) => {
  const number = Number(value);
  return Number.isFinite(number) ? number.toLocaleString('vi-VN') : '0';
};

const getSalePrice = (product) => {
  const basePrice = Number(product.basePrice) || 0;
  const prices = (product.variants || [])
    .map((variant) => Number(variant.price))
    .filter((price) => Number.isFinite(price) && price > 0 && price < basePrice);

  if (prices.length === 0) return null;
  return Math.min(...prices);
};

const getTotalStock = (product) =>
  (product.variants || []).reduce(
    (sum, variant) => sum + (Number(variant.stock) || 0),
    0,
  );

const getStatus = (product) => {
  if (product.isDeleted) return 'Đã xóa';
  return product.isActive === false ? 'Ngừng bán' : 'Đang bán';
};

const cell = (text, options = {}) => {
  const {
    bold = false,
    width = 10,
    align = AlignmentType.LEFT,
    header = false,
    color,
  } = options;

  return new TableCell({
    width: { size: width, type: WidthType.PERCENTAGE },
    verticalAlign: VerticalAlign.CENTER,
    shading: header ? { type: ShadingType.CLEAR, fill: HEADER_FILL } : undefined,
    children: [
      new Paragraph({
        alignment: align,
        spacing: { before: 40, after: 40 },
        children: [
          new TextRun({
            text: text === undefined || text === null || text === '' ? '—' : String(text),
            bold,
            color,
            size: 20,
          }),
        ],
      }),
    ],
  });
};

const headerRow = (labels, widths) =>
  new TableRow({
    tableHeader: true,
    children: labels.map((label, index) =>
      cell(label, {
        bold: true,
        width: widths[index],
        align: AlignmentType.CENTER,
        header: true,
      }),
    ),
  });

const createOverviewTable = (products) => {
  const widths = [5, 21, 15, 12, 10, 10, 7, 7, 13];
  const rows = [
    headerRow(
      [
        'STT',
        'Tên sản phẩm',
        'Slug',
        'Danh mục',
        'Giá gốc',
        'Giá sale',
        'Tồn kho',
        'Biến thể',
        'Trạng thái',
      ],
      widths,
    ),
  ];

  products.forEach((product, index) => {
    const salePrice = getSalePrice(product);
    rows.push(
      new TableRow({
        children: [
          cell(index + 1, { width: widths[0], align: AlignmentType.CENTER }),
          cell(product.name, { width: widths[1] }),
          cell(product.slug, { width: widths[2] }),
          cell(product.categoryName, { width: widths[3] }),
          cell(formatCurrency(product.basePrice), { width: widths[4], align: AlignmentType.RIGHT }),
          cell(salePrice === null ? '—' : formatCurrency(salePrice), {
            width: widths[5],
            align: AlignmentType.RIGHT,
          }),
          cell(formatNumber(getTotalStock(product)), { width: widths[6], align: AlignmentType.CENTER }),
          cell(formatNumber((product.variants || []).length), {
            width: widths[7],
            align: AlignmentType.CENTER,
          }),
          cell(getStatus(product), { width: widths[8], align: AlignmentType.CENTER }),
        ],
      }),
    );
  });

  return new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    borders: {
      top: { style: 'single', size: 4, color: BORDER_COLOR },
      bottom: { style: 'single', size: 4, color: BORDER_COLOR },
      left: { style: 'single', size: 4, color: BORDER_COLOR },
      right: { style: 'single', size: 4, color: BORDER_COLOR },
      insideHorizontal: { style: 'single', size: 4, color: BORDER_COLOR },
      insideVertical: { style: 'single', size: 4, color: BORDER_COLOR },
    },
    rows,
  });
};

const createVariantTable = (product) => {
  const widths = [32, 10, 22, 12, 24];
  const variants = product.variants || [];
  const rows = [headerRow(['SKU', 'Size', 'Màu', 'Tồn kho', 'Giá'], widths)];

  variants.forEach((variant) => {
    rows.push(
      new TableRow({
        children: [
          cell(variant.sku, { width: widths[0] }),
          cell(variant.size, { width: widths[1], align: AlignmentType.CENTER }),
          cell(variant.color, { width: widths[2] }),
          cell(formatNumber(variant.stock), {
            width: widths[3],
            align: AlignmentType.CENTER,
            color: Number(variant.stock) > 0 ? undefined : 'C00000',
          }),
          cell(formatCurrency(variant.price), {
            width: widths[4],
            align: AlignmentType.RIGHT,
          }),
        ],
      }),
    );
  });

  if (variants.length === 0) {
    rows.push(
      new TableRow({
        children: [
          cell('Chưa có biến thể', { width: 100, align: AlignmentType.CENTER }),
        ],
      }),
    );
  }

  return new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    borders: {
      top: { style: 'single', size: 4, color: BORDER_COLOR },
      bottom: { style: 'single', size: 4, color: BORDER_COLOR },
      left: { style: 'single', size: 4, color: BORDER_COLOR },
      right: { style: 'single', size: 4, color: BORDER_COLOR },
      insideHorizontal: { style: 'single', size: 4, color: BORDER_COLOR },
      insideVertical: { style: 'single', size: 4, color: BORDER_COLOR },
    },
    rows,
  });
};

const buildDocument = (products, exportedAt = new Date()) => {
  const children = [
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { after: 120 },
      children: [
        new TextRun({
          text: 'DANH SÁCH TOÀN BỘ SẢN PHẨM',
          bold: true,
          size: 32,
        }),
      ],
    }),
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { after: 80 },
      children: [
        new TextRun({
          text: `Ngày xuất: ${exportedAt.toLocaleString('vi-VN', {
            timeZone: 'Asia/Ho_Chi_Minh',
          })}`,
          size: 22,
        }),
      ],
    }),
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { after: 240 },
      children: [
        new TextRun({
          text: `Tổng số sản phẩm chưa xóa: ${products.length}`,
          bold: true,
          size: 22,
        }),
      ],
    }),
    new Paragraph({
      heading: HeadingLevel.HEADING_1,
      spacing: { before: 120, after: 120 },
      children: [new TextRun({ text: 'Bảng tổng quan', bold: true })],
    }),
    createOverviewTable(products),
    new Paragraph({
      heading: HeadingLevel.HEADING_1,
      spacing: { before: 360, after: 120 },
      children: [new TextRun({ text: 'Chi tiết biến thể theo sản phẩm', bold: true })],
    }),
  ];

  if (products.length === 0) {
    children.push(
      new Paragraph({
        children: [new TextRun({ text: 'Chưa có sản phẩm nào trong cơ sở dữ liệu.' })],
      }),
    );
  }

  products.forEach((product, index) => {
    children.push(
      new Paragraph({
        heading: HeadingLevel.HEADING_2,
        spacing: { before: 240, after: 60 },
        keepNext: true,
        children: [
          new TextRun({
            text: `${index + 1}. ${product.name}`,
            bold: true,
          }),
        ],
      }),
      new Paragraph({
        spacing: { after: 80 },
        children: [
          new TextRun({ text: `Slug: ${product.slug}`, size: 20 }),
          new TextRun({ text: `   |   Danh mục: ${product.categoryName}`, size: 20 }),
          new TextRun({ text: `   |   Trạng thái: ${getStatus(product)}`, size: 20 }),
        ],
      }),
      createVariantTable(product),
    );
  });

  return new Document({
    styles: {
      default: {
        document: {
          run: { font: 'Times New Roman', size: 22 },
        },
      },
    },
    sections: [
      {
        properties: {},
        children,
      },
    ],
  });
};

const loadProducts = async () => {
  const products = await Product.find({ isDeleted: { $ne: true } })
    .select('name slug category basePrice variants isActive isDeleted')
    .sort({ name: 1 })
    .lean();

  const categories = await Category.find({})
    .setOptions({ includeDeleted: true })
    .select('name slug')
    .lean();
  const categoryNameById = new Map(
    categories.map((category) => [String(category._id), category.name]),
  );

  return products.map((product) => ({
    ...product,
    categoryName: categoryNameById.get(String(product.category)) || '—',
  }));
};

const exportProducts = async () => {
  const products = await loadProducts();
  const document = buildDocument(products);
  const buffer = await Packer.toBuffer(document);

  fs.mkdirSync(path.dirname(OUTPUT_PATH), { recursive: true });
  fs.writeFileSync(OUTPUT_PATH, buffer);

  return { filePath: OUTPUT_PATH, productCount: products.length };
};

async function main() {
  const { connectDB, disconnectDB } = require('../src/config/db');
  await connectDB();
  try {
    const result = await exportProducts();
    console.log(
      `[export-products] da xuat ${result.productCount} san pham -> ${result.filePath}`,
    );
  } finally {
    await disconnectDB();
  }
}

if (require.main === module) {
  main().catch((error) => {
    console.error(`[export-products] that bai: ${error.message}`);
    process.exitCode = 1;
  });
}

module.exports = {
  buildDocument,
  exportProducts,
  loadProducts,
  main,
  OUTPUT_PATH,
  formatCurrency,
  getSalePrice,
  getTotalStock,
};
