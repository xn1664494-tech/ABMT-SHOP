/**
 * Gán/seed ảnh sản phẩm từ nguồn data-source/Ảnh sản phẩm/anh-san-pham.
 * Chạy: node scripts/seed-product-images.js
 * - Idempotent.
 * - Ưu tiên ảnh đã import trong src/public/images/products/<slug>-<n>.(webp|png|jpg).
 * - Không đoán mò: chỉ ghép khi slug khớp hoặc tên chuẩn hóa khớp duy nhất.
 * - Không tạo/xóa sản phẩm. Không ghi đè sản phẩm không khớp chắc chắn.
 */
require('dotenv').config();
const fs = require('fs');
const path = require('path');
const mongoose = require('mongoose');
const Product = require('../src/model/Products');

const MONGODB_URI = process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017/abmt_shop';
const ROOT = path.join(__dirname, '..');
const PUBLIC_DIR = path.join(ROOT, 'src', 'public');
const PRODUCTS_IMAGE_DIR = path.join(PUBLIC_DIR, 'images', 'products');
function resolveSourceDir() {
  const dataSource = path.join(ROOT, 'data-source');
  if (fs.existsSync(dataSource)) {
    for (const entry of fs.readdirSync(dataSource, { withFileTypes: true })) {
      if (!entry.isDirectory()) continue;
      const candidate = path.join(dataSource, entry.name, 'anh-san-pham');
      if (fs.existsSync(candidate)) return candidate;
    }
  }
  return path.join(dataSource, 'Ảnh sản phẩm', 'anh-san-pham');
}
const SOURCE_DIR = resolveSourceDir();

function normalizeText(value) {
  return String(value || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\u0111/g, 'd').replace(/\u0110/g, 'D')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}
function slugifyName(value) { return normalizeText(value).replace(/\s+/g, '-'); }

function publicPathExists(urlPath) {
  if (typeof urlPath !== 'string' || !urlPath.startsWith('/')) return false;
  return fs.existsSync(path.join(PUBLIC_DIR, urlPath.replace(/^\/+/, '')));
}

function scanSourceBySlug() {
  const groups = new Map();
  if (!fs.existsSync(SOURCE_DIR)) return groups;
  const files = fs.readdirSync(SOURCE_DIR)
    .filter((f) => /^SP\d+_.+_\d+\.(png|jpe?g|webp)$/i.test(f))
    .sort((a, b) => a.localeCompare(b, 'vi'));
  for (const file of files) {
    const m = file.match(/^SP\d+_(.+)_([0-9]+)\.(png|jpe?g|webp)$/i);
    if (!m) continue;
    const slug = m[1].toLowerCase();
    if (!groups.has(slug)) groups.set(slug, []);
    groups.get(slug).push({ index: Number(m[2]), file, slug });
  }
  for (const arr of groups.values()) arr.sort((a, b) => a.index - b.index);
  return groups;
}

function importedImagesForSlug(slug) {
  const s = String(slug || '').toLowerCase();
  const out = [];
  for (let i = 1; i <= 10; i++) {
    const candidates = [
      `/images/products/${s}-${i}.webp`,
      `/images/products/${s}-${i}.png`,
      `/images/products/${s}-${i}.jpg`,
      `/images/products/${s}-${i}.jpeg`,
    ];
    const found = candidates.find(publicPathExists);
    if (found) out.push(found);
    else if (i > 3) break; // d?ng sau kho?ng tr?ng v??t qu? ph?m vi d? ki?n
  }
  return out;
}

function resolveImagesForProduct(product, sourceGroups) {
  const slug = String(product.slug || '').trim().toLowerCase();
  let matchedBy = '';
  let sourceSlug = '';

  if (slug && sourceGroups.has(slug)) { sourceSlug = slug; matchedBy = 'slug'; }
  if (!sourceSlug) {
    const nameSlug = slugifyName(product.name);
    if (nameSlug && sourceGroups.has(nameSlug)) { sourceSlug = nameSlug; matchedBy = 'name-normalized'; }
  }
  if (!sourceSlug) return null;

  // ?u ti?n file ?? import/t?i ?u trong public/images/products
  const imported = importedImagesForSlug(sourceSlug);
  if (imported.length) return { images: imported, matchedBy: matchedBy + '+imported', sourceSlug };

  // Fallback: ch?a c? file import -> b? qua ?? tr?nh tham chi?u h?ng.
  return { images: [], matchedBy: matchedBy + '+missing-imported', sourceSlug };
}

async function main() {
  await mongoose.connect(MONGODB_URI);
  console.log('[seed-product-images] Connected DB');
  const sourceGroups = scanSourceBySlug();
  console.log('[seed-product-images] Source groups:', sourceGroups.size);

  const products = await Product.find({ isDeleted: { $ne: true } }).select('_id name slug images').lean();
  let updated = 0;
  let skippedNoMatch = 0;
  let skippedNoFile = 0;

  for (const p of products) {
    const resolved = resolveImagesForProduct(p, sourceGroups);
    if (!resolved) {
      console.log('- [NO-MATCH]', p.slug, '|', p.name);
      skippedNoMatch += 1;
      continue;
    }
    if (!resolved.images.length) {
      console.log('- [MISSING-IMPORTED]', p.slug, '|', p.name, '(ch?y npm run import:images tr??c)');
      skippedNoFile += 1;
      continue;
    }
    const same = Array.isArray(p.images) && p.images.length === resolved.images.length && p.images.every((v, i) => v === resolved.images[i]);
    if (!same) {
      await Product.updateOne({ _id: p._id }, { $set: { images: resolved.images } });
      updated += 1;
    }
    console.log('- [OK]', p.slug, '|', p.name, '|', resolved.matchedBy, same ? '[NO-CHANGE]' : '[UPDATED]');
    resolved.images.forEach((img) => console.log('    ' + img));
  }

  console.log('\n=== T?NG K?T ===');
  console.log('T?ng s?n ph?m:', products.length);
  console.log('C?p nh?t:', updated);
  console.log('Kh?ng kh?p ngu?n:', skippedNoMatch);
  console.log('Thi?u file ?? import:', skippedNoFile);
  await mongoose.disconnect();
  console.log('[seed-product-images] Done');
}

main().catch((err) => {
  console.error('[seed-product-images] Error:', err);
  process.exit(1);
});
