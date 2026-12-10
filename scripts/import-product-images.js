/**
 * Import ảnh sản phẩm từ data-source/Ảnh sản phẩm/anh-san-pham vào DB + public.
 * Chạy: npm run import:images
 * - Idempotent: chạy nhiều lần cho cùng kết quả.
 * - Không đoán mò: chỉ ghép khi slug khớp, hoặc tên chuẩn hóa khớp chắc chắn.
 * - Không tạo / không xóa sản phẩm. Chỉ cập nhật sản phẩm khớp.
 */
require('dotenv').config();
const fs = require('fs');
const path = require('path');
const mongoose = require('mongoose');
const Product = require('../src/model/Products');

const MONGODB_URI = process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017/abmt_shop';
const ROOT = path.join(__dirname, '..');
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
const OUT_DIR = path.join(ROOT, 'src', 'public', 'images', 'products');
const PUBLIC_PREFIX = '/images/products';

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

function readJsonSafe(file) {
  try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch (_) { return null; }
}

function loadNameMaps() {
  // ??c map JSON ?? x?c nh?n ngu?n (kh?ng d?ng ?? ?o?n m?).
  const files = fs.existsSync(SOURCE_DIR)
    ? fs.readdirSync(SOURCE_DIR).filter((f) => /^_doi-ten_.*\.json$/i.test(f))
    : [];
  const map = new Map();
  for (const f of files) {
    const data = readJsonSafe(path.join(SOURCE_DIR, f));
    if (!data) continue;
    const entries = data.da_doi_ten && typeof data.da_doi_ten === 'object' ? data.da_doi_ten : data;
    for (const newName of Object.keys(entries || {})) {
      const m = String(newName).match(/^SP\d+_(.+)_([0-9]+)\.(png|jpe?g|webp)$/i);
      if (!m) continue;
      const slug = m[1].toLowerCase();
      if (!map.has(slug)) map.set(slug, slug);
    }
  }
  return map;
}

function scanSource() {
  if (!fs.existsSync(SOURCE_DIR)) throw new Error('Kh?ng t?m th?y th? m?c ngu?n: ' + SOURCE_DIR);
  const files = fs.readdirSync(SOURCE_DIR)
    .filter((f) => /^SP\d+_.+_\d+\.(png|jpe?g|webp)$/i.test(f))
    .sort((a, b) => a.localeCompare(b, 'vi'));
  const groups = new Map();
  const bad = [];
  for (const file of files) {
    const m = file.match(/^SP\d+_(.+)_([0-9]+)\.(png|jpe?g|webp)$/i);
    if (!m) { bad.push(file); continue; }
    const slug = m[1].toLowerCase();
    const index = Number(m[2]);
    if (!groups.has(slug)) groups.set(slug, []);
    groups.get(slug).push({ index, file, abs: path.join(SOURCE_DIR, file) });
  }
  for (const [, arr] of groups) arr.sort((a, b) => a.index - b.index);
  return { groups, bad };
}

async function convertOrCopy(srcAbs, destAbs) {
  // Th? sharp n?u c?. N?u kh?ng c? th? copy file g?c.
  let sharp = null;
  try { sharp = require('sharp'); } catch (_) { sharp = null; }
  if (sharp) {
    const outWebp = destAbs.replace(/\.(png|jpe?g|webp)$/i, '.webp');
    await sharp(srcAbs).rotate().resize({ width: 1400, withoutEnlargement: true }).webp({ quality: 82 }).toFile(outWebp);
    return outWebp;
  }
  fs.copyFileSync(srcAbs, destAbs);
  return destAbs;
}

function ensureDir(dir) { fs.mkdirSync(dir, { recursive: true }); }

async function main() {
  const { groups, bad } = scanSource();
  loadNameMaps();

  await mongoose.connect(MONGODB_URI);
  console.log('[import-product-images] ?? k?t n?i DB');
  ensureDir(OUT_DIR);

  const products = await Product.find({ isDeleted: { $ne: true } }).select('_id name slug images').lean();
  const bySlug = new Map();
  for (const p of products) {
    const slug = String(p.slug || '').trim().toLowerCase();
    if (slug) bySlug.set(slug, p);
  }

  const report = [];
  const unmatchedSlugs = [];
  const matchedProductIds = new Set();

  for (const [slug, items] of groups) {
    let product = bySlug.get(slug) || null;
    let matchedBy = product ? 'slug' : '';

    // Fallback an to?n: t?n chu?n h?a kh?p duy nh?t v?i slug ?nh.
    if (!product) {
      const candidates = products.filter((p) => slugifyName(p.name) === slug);
      if (candidates.length === 1) { product = candidates[0]; matchedBy = 'name-normalized'; }
    }

    if (!product) {
      unmatchedSlugs.push({ slug, files: items.map((i) => i.file) });
      report.push({ slug, name: '(KH?NG KH?P DB)', count: items.length, sources: items.map((i) => i.file).join(', '), matchedBy: 'NO_MATCH' });
      continue;
    }

    matchedProductIds.add(String(product._id));
    const outUrls = [];
    const usedDest = new Set();
    for (const it of items) {
      const ext = path.extname(it.file).toLowerCase();
      const baseName = `${slug}-${it.index}`;
      const destAbs = path.join(OUT_DIR, baseName + ext);
      // X?a output c? c?ng slot ?? idempotent.
      for (const e of ['.png', '.jpg', '.jpeg', '.webp']) {
        const p = path.join(OUT_DIR, baseName + e);
        if (p !== destAbs && fs.existsSync(p)) fs.unlinkSync(p);
      }
      const written = await convertOrCopy(it.abs, destAbs);
      const finalName = path.basename(written);
      if (written.endsWith('.webp')) {
        for (const e of ['.png', '.jpg', '.jpeg']) {
          const p = path.join(OUT_DIR, baseName + e);
          if (fs.existsSync(p)) fs.unlinkSync(p);
        }
      }
      const url = `${PUBLIC_PREFIX}/${finalName}`;
      if (!usedDest.has(url)) { outUrls.push(url); usedDest.add(url); }
    }

    await Product.updateOne({ _id: product._id }, { $set: { images: outUrls } });
    report.push({ slug, name: product.name, count: outUrls.length, sources: items.map((i) => i.file).join(', '), matchedBy, urls: outUrls.join(' | ') });
  }

  const productsWithoutSource = products.filter((p) => !matchedProductIds.has(String(p._id)));
  const twoImageSlugs = [...groups.entries()].filter(([, arr]) => arr.length === 2).map(([slug]) => slug);

  console.log('\n=== B?NG GH?P ?NH ===');
  console.log('slug | t?n s?n ph?m trong DB | s? ?nh | file ngu?n | kh?p theo');
  for (const r of report) {
    console.log(`${r.slug} | ${r.name} | ${r.count} | ${r.sources} | ${r.matchedBy}`);
  }

  console.log('\n=== SLUG TRONG ?NH NH?NG KH?NG C? TRONG DB ===');
  if (unmatchedSlugs.length === 0) console.log('(kh?ng c?)');
  else unmatchedSlugs.forEach((x) => console.log('- ' + x.slug + ' :: ' + x.files.join(', ')));

  console.log('\n=== S?N PH?M TRONG DB KH?NG C? ?NH NGU?N ===');
  if (productsWithoutSource.length === 0) console.log('(kh?ng c?)');
  else productsWithoutSource.forEach((p) => console.log('- ' + (p.slug || '(no-slug)') + ' | ' + (p.name || '(no-name)')));

  console.log('\n=== S?N PH?M CH? C? 2 ?NH ===');
  if (twoImageSlugs.length === 0) console.log('(kh?ng c?)');
  else twoImageSlugs.forEach((s) => console.log('- ' + s));

  if (bad.length) {
    console.log('\n=== FILE NGU?N B? QUA (KH?NG ??NG M?U) ===');
    bad.forEach((f) => console.log('- ' + f));
  }

  await mongoose.disconnect();
  console.log('\n[import-product-images] Xong. S? s?n ph?m ?? c?p nh?t: ' + matchedProductIds.size);
}

main().catch((err) => {
  console.error('[import-product-images] L?i:', err);
  process.exit(1);
});
