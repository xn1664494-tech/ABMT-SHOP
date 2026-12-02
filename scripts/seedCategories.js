/**
 * Seed danh mục Nam/Nữ và sản phẩm mẫu cho giao diện.
 * Chạy: SEED_CONFIRM=<dbName> npm run seed:categories
 * - SEED_CONFIRM phải khớp đúng dbName và từ chối database production.
 * Idempotent: chỉ xoá/tạo đúng slug và SKU do script này quản lý.
 */
require('dotenv').config();
const mongoose = require('mongoose');
const { assertSeedAllowed } = require('../src/utils/seedGuard');
const { buildSku } = require('../src/utils/sku');

const Category = require('../src/model/Category');
const Product = require('../src/model/Products');

const CATEGORY_TREE = [
  { name: 'Nam', slug: 'nam', order: 1, children: [
    { name: 'Áo thun', slug: 'ao-thun-nam', order: 1, prefix: 'AO' },
    { name: 'Áo sơ mi', slug: 'ao-so-mi-nam', order: 2, prefix: 'AO' },
    { name: 'Áo khoác', slug: 'ao-khoac-nam', order: 3, prefix: 'AO' },
    { name: 'Quần dài', slug: 'quan-dai-nam', order: 4, prefix: 'QU' },
    { name: 'Quần short', slug: 'quan-short-nam', order: 5, prefix: 'QU' },
  ] },
  { name: 'Nữ', slug: 'nu', order: 2, children: [
    { name: 'Áo thun', slug: 'ao-thun-nu', order: 1, prefix: 'AO' },
    { name: 'Áo sơ mi', slug: 'ao-so-mi-nu', order: 2, prefix: 'AO' },
    { name: 'Quần dài', slug: 'quan-dai-nu', order: 3, prefix: 'QU' },
    { name: 'Váy đầm', slug: 'vay-dam-nu', order: 4, prefix: 'VY' },
    { name: 'Chân váy', slug: 'chan-vay-nu', order: 5, prefix: 'VY' },
  ] },
];

const PRODUCTS = [
  { name: 'Áo thun cotton cổ tròn nam', slug: 'ao-thun-cotton-co-tron-nam', category: 'ao-thun-nam', price: 299000, color: 'Đen', colorCode: '#2A2F36' },
  { name: 'Áo thun basic tay ngắn nam', slug: 'ao-thun-basic-tay-ngan-nam', category: 'ao-thun-nam', price: 259000, color: 'Xanh', colorCode: '#4E7F6D' },
  { name: 'Áo thun polo pique nam', slug: 'ao-thun-polo-pique-nam', category: 'ao-thun-nam', price: 349000, color: 'Trắng', colorCode: '#EFEBE3' },
  { name: 'Áo sơ mi linen tay dài nam', slug: 'ao-so-mi-linen-tay-dai-nam', category: 'ao-so-mi-nam', price: 449000, color: 'Xanh', colorCode: '#4E7F6D' },
  { name: 'Áo sơ mi oxford nam', slug: 'ao-so-mi-oxford-nam', category: 'ao-so-mi-nam', price: 499000, color: 'Trắng', colorCode: '#EFEBE3' },
  { name: 'Áo khoác nhẹ chống gió nam', slug: 'ao-khoac-nhe-chong-gio-nam', category: 'ao-khoac-nam', price: 699000, color: 'Đen', colorCode: '#2A2F36' },
  { name: 'Áo khoác bomber nam', slug: 'ao-khoac-bomber-nam', category: 'ao-khoac-nam', price: 749000, color: 'Xanh', colorCode: '#4E7F6D' },
  { name: 'Quần jeans ống đứng nam', slug: 'quan-jeans-ong-dung-nam', category: 'quan-dai-nam', price: 549000, color: 'Xanh', colorCode: '#4E7F6D' },
  { name: 'Quần chinos basic nam', slug: 'quan-chinos-basic-nam', category: 'quan-dai-nam', price: 459000, color: 'Đen', colorCode: '#2A2F36' },
  { name: 'Quần short cotton nam', slug: 'quan-short-cotton-nam', category: 'quan-short-nam', price: 299000, color: 'Xanh', colorCode: '#4E7F6D' },
  { name: 'Áo thun cotton nữ', slug: 'ao-thun-cotton-nu', category: 'ao-thun-nu', price: 329000, color: 'Hồng', colorCode: '#B97A86' },
  { name: 'Áo thun croptop nữ', slug: 'ao-thun-croptop-nu', category: 'ao-thun-nu', price: 279000, color: 'Trắng', colorCode: '#EFEBE3' },
  { name: 'Áo thun oversized nữ', slug: 'ao-thun-oversized-nu', category: 'ao-thun-nu', price: 319000, color: 'Xanh', colorCode: '#4E7F6D' },
  { name: 'Áo sơ mi linen nữ', slug: 'ao-so-mi-linen-nu', category: 'ao-so-mi-nu', price: 429000, color: 'Trắng', colorCode: '#EFEBE3' },
  { name: 'Áo sơ mi cổ bẻ nữ', slug: 'ao-so-mi-co-be-nu', category: 'ao-so-mi-nu', price: 459000, color: 'Hồng', colorCode: '#B97A86' },
  { name: 'Quần culottes ống rộng nữ', slug: 'quan-culottes-ong-rong-nu', category: 'quan-dai-nu', price: 399000, color: 'Đen', colorCode: '#2A2F36' },
  { name: 'Quần jeans mom nữ', slug: 'quan-jeans-mom-nu', category: 'quan-dai-nu', price: 519000, color: 'Xanh', colorCode: '#4E7F6D' },
  { name: 'Váy midi dáng chữ A', slug: 'vay-midi-dang-chu-a', category: 'vay-dam-nu', price: 499000, color: 'Hồng', colorCode: '#B97A86' },
  { name: 'Đầm linen dáng dài', slug: 'dam-linen-dang-dai', category: 'vay-dam-nu', price: 649000, color: 'Trắng', colorCode: '#EFEBE3' },
  { name: 'Chân váy ngắn dáng xòe', slug: 'chan-vay-ngan-dang-xoe', category: 'chan-vay-nu', price: 359000, color: 'Đen', colorCode: '#2A2F36' },
];

const out = (text) => process.stdout.write(`${text}\n`);

const LEGACY_SLUGS = ['ao-thun', 'ao-so-mi', 'ao-khoac', 'quan-dai', 'quan-short'];

// Bộ size dùng chung cho áo/quần/váy theo yêu cầu giao diện.
const SIZES = ['S', 'M', 'L', 'XL', 'XXL'];

// 4 màu cơ bản luôn có mặt ở mọi sản phẩm.
const BASE_COLORS = [
  { name: 'Đen', colorCode: '#2A2F36' },
  { name: 'Trắng', colorCode: '#EFEBE3' },
  { name: 'Xanh lá', colorCode: '#4E7F6D' },
  { name: 'Vàng', colorCode: '#D9B44A' },
];

// Các màu bổ sung, chọn xoay vòng tất định để mỗi sản phẩm có thêm 2-3 màu.
const EXTRA_COLORS = [
  { name: 'Be', colorCode: '#C8B49A' },
  { name: 'Xanh navy', colorCode: '#2F3E5C' },
  { name: 'Hồng', colorCode: '#B97A86' },
  { name: 'Xám', colorCode: '#8A8F98' },
  { name: 'Nâu', colorCode: '#8B6B4F' },
  { name: 'Đỏ', colorCode: '#B3403A' },
  { name: 'Tím', colorCode: '#7A5C9E' },
  { name: 'Cam', colorCode: '#D08A4A' },
  { name: 'Xanh dương', colorCode: '#3E6FA3' },
  { name: 'Xanh rêu', colorCode: '#5B6B4A' },
  { name: 'Kem', colorCode: '#E6DCC8' },
];

const buildColors = (product, productIndex) => {
  const colors = [];
  const seen = new Set();

  const push = (color) => {
    if (!color || !color.name || seen.has(color.name)) return;
    seen.add(color.name);
    colors.push({ name: color.name, colorCode: color.colorCode });
  };

  // Màu gốc đứng đầu để SKU gốc (size M + màu gốc) không đổi.
  push({ name: product.color, colorCode: product.colorCode });

  // 4 màu cơ bản: đen, trắng, xanh lá, vàng.
  BASE_COLORS.forEach(push);

  // Thêm 2-3 màu random tất định theo sản phẩm (chạy lại vẫn ra cùng kết quả).
  const extraCount = 2 + (productIndex % 2);
  let added = 0;
  for (let attempt = 0; attempt < EXTRA_COLORS.length && added < extraCount; attempt += 1) {
    const candidate = EXTRA_COLORS[(productIndex * 3 + attempt * 5) % EXTRA_COLORS.length];
    if (seen.has(candidate.name)) continue;
    push(candidate);
    added += 1;
  }

  return colors;
};

const buildVariants = ({ product, productIndex, prefix, sequence, price }) => {
  const colors = buildColors(product, productIndex);
  const variants = [];

  colors.forEach((color, colorIndex) => {
    SIZES.forEach((size, sizeIndex) => {
      // Đa số biến thể tồn kho 8-25 để giao diện có dữ liệu đa dạng.
      variants.push({
        size,
        color: color.name,
        colorCode: color.colorCode,
        sku: buildSku({ prefix, sequence, size, color: color.name }),
        stock: 8 + ((productIndex * 5 + colorIndex * 7 + sizeIndex * 3) % 18),
        price,
      });
    });
  });

  // Biến thể gốc (màu gốc + size M) giữ SKU cũ và luôn còn hàng.
  const originalIndex = SIZES.indexOf('M');
  variants[originalIndex].stock = 12 + (productIndex % 6);

  // Bốc ngẫu nhiên nhưng tất định vài biến thể hết hàng / sắp hết (không đụng
  // biến thể gốc) để test trạng thái giao diện. Mỗi sản phẩm hiện có 5 size và
  // 6-8 màu, nên chọn 3 biến thể hết hàng + 3 biến thể sắp hết.
  const candidates = variants
    .map((variant, index) => ({ variant, index }))
    .filter((item) => item.index !== originalIndex);
  const zeroCount = 3;
  const lowCount = 3;

  for (let k = 0; k < zeroCount && candidates.length > 0; k += 1) {
    const pick = (productIndex * 3 + k * 5) % candidates.length;
    const [chosen] = candidates.splice(pick, 1);
    chosen.variant.stock = 0;
  }

  for (let k = 0; k < lowCount && candidates.length > 0; k += 1) {
    const pick = (productIndex * 7 + k * 3 + 1) % candidates.length;
    const [chosen] = candidates.splice(pick, 1);
    chosen.variant.stock = 1 + ((productIndex + k) % 5);
  }

  return variants;
};

const ensureCategory = async (data, parentId, now) => {
  const collection = Category.collection;
  const existing = await collection.findOne({ slug: data.slug });
  if (!existing) {
    const result = await collection.insertOne({
      name: data.name,
      slug: data.slug,
      parentId,
      order: data.order,
      isVisible: true,
      isDeleted: false,
      deletedAt: null,
      createdAt: now,
      updatedAt: now,
    });
    return result.insertedId;
  }
  await collection.updateOne(
    { _id: existing._id },
    { $set: { parentId, order: data.order, isVisible: true, isDeleted: false, deletedAt: null, updatedAt: now } },
  );
  return existing._id;
};

const run = async () => {
  const uri = process.env.MONGODB_URI;
  const dbName = assertSeedAllowed({
    uri,
    confirm: process.env.SEED_CONFIRM,
  });

  out(`seed:categories database muc tieu: ${dbName}`);
  await mongoose.connect(uri, { serverSelectionTimeoutMS: 10000 });
  await Category.init();
  await Product.init();

  const now = new Date();
  await Category.collection.deleteMany({ slug: { $in: LEGACY_SLUGS } });

  const idBySlug = new Map();
  for (const root of CATEGORY_TREE) {
    const rootId = await ensureCategory(root, null, now);
    idBySlug.set(root.slug, rootId);
    for (const child of root.children) {
      const childId = await ensureCategory(child, rootId, now);
      idBySlug.set(child.slug, childId);
    }
  }

  const prefixBySlug = new Map();
  for (const root of CATEGORY_TREE) {
    for (const child of root.children) prefixBySlug.set(child.slug, child.prefix);
  }

  const productSlugs = PRODUCTS.map((p) => p.slug);
  const existingProducts = await Product.find({ slug: { $in: productSlugs } }).setOptions({ includeDeleted: true });
  const productMap = new Map(existingProducts.map((p) => [p.slug, p]));
  const counters = new Map();
  const SKU_SEQUENCE_OFFSET = 500;
  const SALE_SLUGS = new Set([
    'ao-thun-polo-pique-nam', 'ao-khoac-bomber-nam', 'quan-jeans-mom-nu', 'vay-midi-dang-chu-a'
  ]);

  for (let productIndex = 0; productIndex < PRODUCTS.length; productIndex += 1) {
    const product = PRODUCTS[productIndex];
    const categoryId = idBySlug.get(product.category);
    if (!categoryId) throw new Error(`Thieu danh muc: ${product.category}`);
    const prefix = prefixBySlug.get(product.category) || 'AO';
    const sequence = SKU_SEQUENCE_OFFSET + (counters.get(prefix) || 0) + 1;
    counters.set(prefix, (counters.get(prefix) || 0) + 1);
    const price = SALE_SLUGS.has(product.slug)
      ? Math.round((product.price * 0.8) / 1000) * 1000
      : product.price;

    let doc = productMap.get(product.slug);
    if (!doc) {
      doc = new Product({ name: product.name, slug: product.slug });
    }
    doc.name = product.name;
    doc.category = categoryId;
    doc.basePrice = product.price;
    doc.description = `${product.name} - chất liệu thoáng mát, thiết kế tối giản.`;
    doc.images = [1, 2, 3].map((index) => `https://cdn.example.com/${product.slug}-${index}.svg`);
    doc.variants = buildVariants({ product, productIndex, prefix, sequence, price });
    doc.isActive = true;
    doc.isDeleted = false;
    doc.deletedAt = null;
    await doc.save();
  }

  const catCount = await Category.countDocuments({ slug: { $in: ['nam', 'nu', 'ao-thun-nam', 'vay-dam-nu'] }, isDeleted: false });
  const productCount = await Product.countDocuments({ slug: { $in: productSlugs }, isDeleted: false, isActive: true });
  out(`seed:categories xong - danh muc: ${catCount}, san pham: ${productCount}`);
  await mongoose.disconnect();
};

module.exports = {
  CATEGORY_TREE,
  PRODUCTS,
  SIZES,
  buildColors,
  buildVariants,
};

if (require.main === module) {
  run().catch((error) => {
    process.stderr.write(`seed:categories that bai: ${error.message}\n`);
    process.exitCode = 1;
  });
}
