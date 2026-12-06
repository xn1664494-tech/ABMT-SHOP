/**
 * Gán ảnh tĩnh cho sản phẩm (idempotent).
 * Chạy: node scripts/seed-product-images.js
 * - Ghép ảnh theo: slug -> tên (bỏ dấu) -> từ khóa tên + danh mục -> fallback theo danh mục.
 * - Không ghi đè sản phẩm đã có ảnh hợp lệ (đường dẫn /images/products/... tồn tại thật, hoặc URL http(s) hợp lệ).
 * - Sản phẩm chưa có ảnh hợp lệ (rỗng, http hỏng/placeholder, /uploads hoặc /images không tồn tại) sẽ được gán ảnh theo danh mục.
 * - Chỉ lưu ảnh có file thật trong src/public/images/products (fs.existsSync).
 * - Chạy lại nhiều lần không thay đổi gì thêm.
 */
require('dotenv').config();
const fs = require('fs');
const path = require('path');
const mongoose = require('mongoose');
const Product = require('../src/model/Products');
let Category;
try { Category = require('../src/model/Category'); } catch (_) { Category = null; }

const MONGODB_URI = process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017/abmt_shop';
const PUBLIC_DIR = path.join(__dirname, '..', 'src', 'public');
const PRODUCTS_IMAGE_DIR = path.join(PUBLIC_DIR, 'images', 'products');

// Mapping thủ công ưu tiên cao (slug sản phẩm -> ảnh). Chỉ dùng ảnh tồn tại thật.
const IMAGE_MAP = {
  'ao-thun-cotton-co-tron-nam': [
    '/images/products/gemini-generated-image-4x1v8x4x1v8x4x1v.png',
    '/images/products/gemini-generated-image-7vcmz57vcmz57vcm.png',
  ],
  'ao-thun-basic-tay-ngan-nam': [
    '/images/products/gemini-generated-image-4x1v8x4x1v8x4x1v.png',
  ],
  'ao-thun-polo-pique-nam': [
    '/images/products/gemini-generated-image-7vcmz57vcmz57vcm.png',
  ],
  'ao-so-mi-linen-tay-dai-nam': [
    '/images/products/gemini-generated-image-9rsmn09rsmn09rsm-1.png',
    '/images/products/gemini-generated-image-9rsmn09rsmn09rsm-2.png',
  ],
  'ao-so-mi-oxford-nam': [
    '/images/products/gemini-generated-image-9rsmn09rsmn09rsm-2.png',
  ],
  'ao-khoac-nhe-chong-gio-nam': [
    '/images/products/gemini-generated-image-puhgnrpuhgnrpuhg.png',
  ],
  'ao-khoac-bomber-nam': [
    '/images/products/gemini-generated-image-puhgnrpuhgnrpuhg.png',
    '/images/products/gemini-generated-image-t6mf34t6mf34t6mf-1.png',
  ],
  'quan-jeans-ong-dung-nam': [
    '/images/products/gemini-generated-image-cmv4lucmv4lucmv4-1.png',
    '/images/products/gemini-generated-image-cmv4lucmv4lucmv4-2.png',
    '/images/products/gemini-generated-image-cmv4lucmv4lucmv4-3.png',
  ],
  'quan-chinos-basic-nam': [
    '/images/products/gemini-generated-image-t6mf34t6mf34t6mf-1.png',
    '/images/products/gemini-generated-image-t6mf34t6mf34t6mf-2.png',
  ],
  'quan-short-cotton-nam': [
    '/images/products/gemini-generated-image-x62qc3x62qc3x62q.png',
  ],
  'ao-thun-cotton-nu': [
    '/images/products/gemini-generated-image-cuvjgcuvjgcuvjgc-1.png',
    '/images/products/gemini-generated-image-cuvjgcuvjgcuvjgc-2.png',
  ],
  'ao-thun-croptop-nu': [
    '/images/products/gemini-generated-image-cuvjgcuvjgcuvjgc-2.png',
  ],
  'ao-thun-oversized-nu': [
    '/images/products/gemini-generated-image-e396ege396ege396-1.png',
    '/images/products/gemini-generated-image-e396ege396ege396-2.png',
  ],
  'ao-so-mi-linen-nu': [
    '/images/products/gemini-generated-image-ljlpmdljlpmdljlp.png',
  ],
  'ao-so-mi-co-be-nu': [
    '/images/products/gemini-generated-image-ljlpmdljlpmdljlp.png',
    '/images/products/gemini-generated-image-e396ege396ege396-2.png',
  ],
  'quan-culottes-ong-rong-nu': [
    '/images/products/gemini-generated-image-olji5kolji5kolji-1.png',
    '/images/products/gemini-generated-image-olji5kolji5kolji-2.png',
  ],
  'quan-jeans-mom-nu': [
    '/images/products/gemini-generated-image-olji5kolji5kolji-2.png',
  ],
  'vay-midi-dang-chu-a': [
    '/images/products/gemini-generated-image-pu5tuvpu5tuvpu5t-1.png',
    '/images/products/gemini-generated-image-pu5tuvpu5tuvpu5t-2.png',
    '/images/products/gemini-generated-image-pu5tuvpu5tuvpu5t-3.png',
  ],
  'dam-linen-dang-dai': [
    '/images/products/gemini-generated-image-pu5tuvpu5tuvpu5t-2.png',
    '/images/products/gemini-generated-image-pu5tuvpu5tuvpu5t-3.png',
  ],
  'chan-vay-ngan-dang-xoe': [
    '/images/products/gemini-generated-image-e396ege396ege396-1.png',
  ],
  // Alias seed cũ
  'ao-thun-co-tay': [
    '/images/products/gemini-generated-image-4x1v8x4x1v8x4x1v.png',
    '/images/products/gemini-generated-image-7vcmz57vcmz57vcm.png',
  ],
  'quan-jeans-skinny': [
    '/images/products/gemini-generated-image-cmv4lucmv4lucmv4-1.png',
    '/images/products/gemini-generated-image-cmv4lucmv4lucmv4-2.png',
  ],
  'vay-du-tiec': [
    '/images/products/gemini-generated-image-pu5tuvpu5tuvpu5t-1.png',
    '/images/products/gemini-generated-image-pu5tuvpu5tuvpu5t-2.png',
  ],
  'dam-cuoi': [
    '/images/products/gemini-generated-image-pu5tuvpu5tuvpu5t-3.png',
    '/images/products/gemini-generated-image-pu5tuvpu5tuvpu5t-1.png',
  ],
};

const NAME_RULES = [
  { key: 'ao thun cotton co tron nam', slug: 'ao-thun-cotton-co-tron-nam' },
  { key: 'ao thun basic tay ngan nam', slug: 'ao-thun-basic-tay-ngan-nam' },
  { key: 'ao thun polo pique nam', slug: 'ao-thun-polo-pique-nam' },
  { key: 'ao so mi linen tay dai nam', slug: 'ao-so-mi-linen-tay-dai-nam' },
  { key: 'ao so mi oxford nam', slug: 'ao-so-mi-oxford-nam' },
  { key: 'ao khoac nhe chong gio nam', slug: 'ao-khoac-nhe-chong-gio-nam' },
  { key: 'ao khoac bomber nam', slug: 'ao-khoac-bomber-nam' },
  { key: 'quan jeans ong dung nam', slug: 'quan-jeans-ong-dung-nam' },
  { key: 'quan jeans skinny', slug: 'quan-jeans-skinny' },
  { key: 'quan chinos basic nam', slug: 'quan-chinos-basic-nam' },
  { key: 'quan short cotton nam', slug: 'quan-short-cotton-nam' },
  { key: 'ao thun cotton nu', slug: 'ao-thun-cotton-nu' },
  { key: 'ao thun croptop nu', slug: 'ao-thun-croptop-nu' },
  { key: 'ao thun oversized nu', slug: 'ao-thun-oversized-nu' },
  { key: 'ao so mi linen nu', slug: 'ao-so-mi-linen-nu' },
  { key: 'ao so mi co be nu', slug: 'ao-so-mi-co-be-nu' },
  { key: 'quan culottes ong rong nu', slug: 'quan-culottes-ong-rong-nu' },
  { key: 'quan jeans mom nu', slug: 'quan-jeans-mom-nu' },
  { key: 'vay midi dang chu a', slug: 'vay-midi-dang-chu-a' },
  { key: 'dam linen dang dai', slug: 'dam-linen-dang-dai' },
  { key: 'chan vay ngan dang xoe', slug: 'chan-vay-ngan-dang-xoe' },
  { key: 'dam cuoi', slug: 'dam-cuoi' },
  { key: 'vay du tiec', slug: 'vay-du-tiec' },
];

function normalizeText(value) {
  return String(value || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd').replace(/Đ/g, 'D')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function publicPathExists(urlPath) {
  if (typeof urlPath !== 'string' || !urlPath.startsWith('/')) return false;
  const rel = urlPath.replace(/^\/+/, '');
  const full = path.join(PUBLIC_DIR, rel);
  return fs.existsSync(full);
}

function isHttpUrl(value) {
  return typeof value === 'string' && /^https?:\/\/\S+$/i.test(value);
}

function isPlaceholderUrl(value) {
  if (typeof value !== 'string') return true;
  const v = value.trim();
  if (!v) return true;
  if (v.includes('cdn.example.com')) return true;
  if (v.includes('/images/placeholder/')) return true;
  return false;
}

function hasValidExistingImages(images) {
  if (!Array.isArray(images) || images.length === 0) return false;
  const valid = images.filter((img) => {
    if (typeof img !== 'string' || !img.trim()) return false;
    const v = img.trim();
    if (isPlaceholderUrl(v)) return false;
    if (isHttpUrl(v)) return true; // URL http(s) hợp lệ: không ghi đè
    if (v.startsWith('/images/products/')) return publicPathExists(v);
    if (v.startsWith('/uploads/') || v.startsWith('/images/')) return publicPathExists(v);
    if (v.startsWith('/')) return publicPathExists(v);
    return false;
  });
  return valid.length > 0;
}

function existingValidImages(images) {
  if (!Array.isArray(images)) return [];
  return images.filter((img) => {
    if (typeof img !== 'string' || !img.trim()) return false;
    const v = img.trim();
    if (isPlaceholderUrl(v)) return false;
    if (isHttpUrl(v)) return true;
    if (v.startsWith('/')) return publicPathExists(v);
    return false;
  });
}

function listProductImageFiles() {
  try {
    return fs.readdirSync(PRODUCTS_IMAGE_DIR)
      .filter((f) => /\.(png|jpe?g|webp|gif)$/i.test(f))
      .sort()
      .map((f) => `/images/products/${f}`);
  } catch (_) {
    return [];
  }
}

function pickExisting(urls) {
  const out = [];
  for (const url of urls || []) {
    if (typeof url !== 'string') continue;
    if (publicPathExists(url)) out.push(url);
  }
  return out;
}

function detectGender(text) {
  const t = ` ${text} `;
  const hasNu = /( nu | women | female | vay | dam | chan vay )/.test(t);
  const hasNam = /( nam | men | male )/.test(t);
  if (hasNu && !hasNam) return 'nu';
  if (hasNam && !hasNu) return 'nam';
  if (hasNu && hasNam) return 'nu';
  return 'unknown';
}

function detectType(text) {
  const t = ` ${text} `;
  if (/( chan vay )/.test(t)) return 'chan-vay';
  if (/( vay | dam )/.test(t)) return 'vay-dam';
  if (/( ao khoac | khoac | jacket | bomber )/.test(t)) return 'ao-khoac';
  if (/( so mi | shirt | oxford )/.test(t)) return 'so-mi';
  if (/( ao thun | thun | polo | tshirt | tee )/.test(t)) return 'ao-thun';
  if (/( quan short | short )/.test(t)) return 'quan-short';
  if (/( quan | jeans | chinos | culottes )/.test(t)) return 'quan-dai';
  return 'unknown';
}

function buildFallbackPools(available) {
  // Gom nhóm theo "gói" ảnh đã map sẵn để fallback có tính nhất quán.
  const byType = {
    'ao-thun': [
      '/images/products/gemini-generated-image-4x1v8x4x1v8x4x1v.png',
      '/images/products/gemini-generated-image-7vcmz57vcmz57vcm.png',
      '/images/products/gemini-generated-image-cuvjgcuvjgcuvjgc-1.png',
      '/images/products/gemini-generated-image-cuvjgcuvjgcuvjgc-2.png',
      '/images/products/gemini-generated-image-e396ege396ege396-1.png',
    ],
    'so-mi': [
      '/images/products/gemini-generated-image-9rsmn09rsmn09rsm-1.png',
      '/images/products/gemini-generated-image-9rsmn09rsmn09rsm-2.png',
      '/images/products/gemini-generated-image-ljlpmdljlpmdljlp.png',
    ],
    'ao-khoac': [
      '/images/products/gemini-generated-image-puhgnrpuhgnrpuhg.png',
      '/images/products/gemini-generated-image-t6mf34t6mf34t6mf-1.png',
      '/images/products/gemini-generated-image-t6mf34t6mf34t6mf-2.png',
    ],
    'quan-dai': [
      '/images/products/gemini-generated-image-cmv4lucmv4lucmv4-1.png',
      '/images/products/gemini-generated-image-cmv4lucmv4lucmv4-2.png',
      '/images/products/gemini-generated-image-olji5kolji5kolji-1.png',
      '/images/products/gemini-generated-image-olji5kolji5kolji-2.png',
    ],
    'quan-short': [
      '/images/products/gemini-generated-image-x62qc3x62qc3x62q.png',
      '/images/products/gemini-generated-image-t6mf34t6mf34t6mf-2.png',
    ],
    'vay-dam': [
      '/images/products/gemini-generated-image-pu5tuvpu5tuvpu5t-1.png',
      '/images/products/gemini-generated-image-pu5tuvpu5tuvpu5t-2.png',
      '/images/products/gemini-generated-image-pu5tuvpu5tuvpu5t-3.png',
    ],
    'chan-vay': [
      '/images/products/gemini-generated-image-e396ege396ege396-1.png',
      '/images/products/gemini-generated-image-pu5tuvpu5tuvpu5t-2.png',
    ],
    'unknown': available.slice(),
  };

  // Lọc chỉ ảnh tồn tại thật; nếu pool rỗng thì dùng bất kỳ ảnh có sẵn.
  const cleaned = {};
  for (const [k, list] of Object.entries(byType)) {
    const existing = pickExisting(list);
    cleaned[k] = existing.length ? existing : available.slice();
  }
  return cleaned;
}

function resolveBySlugOrName(product) {
  const slug = String(product.slug || '').trim().toLowerCase();
  if (slug && IMAGE_MAP[slug]) {
    const images = pickExisting(IMAGE_MAP[slug]);
    if (images.length) return { images, matchedBy: `slug:${slug}` };
  }

  const nameNorm = normalizeText(product.name);
  if (nameNorm) {
    // Ưu tiên key dài nhất để tránh khớp nhầm.
    const rules = [...NAME_RULES].sort((a, b) => b.key.length - a.key.length);
    for (const rule of rules) {
      if (nameNorm.includes(rule.key) && IMAGE_MAP[rule.slug]) {
        const images = pickExisting(IMAGE_MAP[rule.slug]);
        if (images.length) return { images, matchedBy: `name:${rule.key}` };
      }
    }
  }
  return null;
}

function resolveByKeywordAndCategory(product, categoryText, pools) {
  const nameNorm = normalizeText(product.name);
  const slugNorm = normalizeText(product.slug);
  const text = `${nameNorm} ${slugNorm} ${normalizeText(categoryText)}`.trim();
  const type = detectType(text);
  const gender = detectGender(text);

  if (type !== 'unknown') {
    const pool = pools[type] || pools.unknown || [];
    if (pool.length) {
      const picked = pickByGender(pool, gender, type);
      return { images: picked, matchedBy: `keyword+category:${type}${gender !== 'unknown' ? `/${gender}` : ''}` };
    }
  }

  // Có giới tính nhưng không rõ loại -> chọn theo giới tính.
  if (gender !== 'unknown') {
    const pool = gender === 'nu'
      ? [...(pools['ao-thun'] || []), ...(pools['vay-dam'] || []), ...(pools['quan-dai'] || [])]
      : [...(pools['ao-thun'] || []), ...(pools['so-mi'] || []), ...(pools['quan-dai'] || [])];
    const existing = pickExisting(pool);
    if (existing.length) return { images: [existing[0]], matchedBy: `category:${gender}` };
  }

  return null;
}

function pickByGender(pool, gender, type) {
  // Pool đã là ảnh hợp lệ; chọn 1-2 ảnh ổn định theo loại/giới tính.
  const list = pool.filter(Boolean);
  if (!list.length) return [];
  if (gender === 'nu') {
    // Ưu tiên các ảnh từng dùng cho nhóm nữ trong mapping.
    const nuPreferred = list.filter((u) => /cuvjg|e396eg|ljlpmd|olji5k|pu5tuv/.test(u));
    const src = nuPreferred.length ? nuPreferred : list;
    return src.slice(0, type === 'vay-dam' ? 2 : 1);
  }
  if (gender === 'nam') {
    const namPreferred = list.filter((u) => /4x1v8x|7vcmz5|9rsmn0|cmv4lu|puhgnr|t6mf34|x62qc3/.test(u));
    const src = namPreferred.length ? namPreferred : list;
    return src.slice(0, 1);
  }
  return [list[0]];
}

function resolveFallbackByCategory(product, categoryText, pools, available) {
  const text = `${normalizeText(product.name)} ${normalizeText(product.slug)} ${normalizeText(categoryText)}`;
  const type = detectType(text);
  const gender = detectGender(text);
  const pool = (type !== 'unknown' && pools[type]) ? pools[type] : (pools.unknown || available);
  const picked = pickByGender(pool.length ? pool : available, gender, type);
  if (picked.length) {
    return { images: picked, matchedBy: `fallback-category:${type}/${gender}` };
  }
  if (available.length) return { images: [available[0]], matchedBy: 'fallback:any' };
  return null;
}

async function loadCategoryText(product) {
  if (!Category) return '';
  const catId = product && product.category;
  if (!catId) return '';
  try {
    const cat = await Category.findById(catId).select('name slug parentId').lean();
    if (!cat) return '';
    let parent = null;
    if (cat.parentId) {
      parent = await Category.findById(cat.parentId).select('name slug').lean().catch(() => null);
    }
    return [cat.name, cat.slug, parent && parent.name, parent && parent.slug].filter(Boolean).join(' ');
  } catch (_) {
    return '';
  }
}

async function main() {
  await mongoose.connect(MONGODB_URI);
  console.log('[seed-product-images] Connected to DB');

  const available = listProductImageFiles();
  console.log(`[seed-product-images] Available product images in public: ${available.length}`);
  if (!available.length) {
    throw new Error('Không tìm thấy ảnh trong src/public/images/products');
  }

  const pools = buildFallbackPools(available);

  const products = await Product.find({ isDeleted: { $ne: true } })
    .select('name slug variants images category')
    .lean();
  console.log(`[seed-product-images] Found ${products.length} products`);

  let updated = 0;
  let skippedValid = 0;
  let assigned = 0;
  let noImage = 0;
  const unresolved = [];

  for (const product of products) {
    const label = `${product.name || '(no-name)'} (${product.slug || 'no-slug'})`;

    // 1) Đã có ảnh hợp lệ -> không ghi đè.
    if (hasValidExistingImages(product.images)) {
      const valid = existingValidImages(product.images);
      console.log(`- [SKIP] ${label} <- giữ ảnh hợp lệ hiện có (${valid.length})`);
      valid.forEach((img) => console.log(`    ${img}`));
      skippedValid += 1;
      continue;
    }

    // 2) Ghép theo slug/tên.
    let resolved = resolveBySlugOrName(product);

    // 3) Ghép theo từ khóa tên + danh mục.
    let categoryText = '';
    if (!resolved) {
      categoryText = await loadCategoryText(product);
      resolved = resolveByKeywordAndCategory(product, categoryText, pools);
    }

    // 4) Fallback theo danh mục (bắt buộc gán nếu đang không có ảnh hợp lệ).
    if (!resolved) {
      if (!categoryText) categoryText = await loadCategoryText(product);
      resolved = resolveFallbackByCategory(product, categoryText, pools, available);
    }

    if (!resolved || !resolved.images || !resolved.images.length) {
      console.log(`- [MISS] ${label} <- không tìm được ảnh fallback`);
      unresolved.push({ name: product.name, slug: product.slug });
      noImage += 1;
      continue;
    }

    // Chỉ lưu ảnh tồn tại thật.
    const finalImages = pickExisting(resolved.images);
    if (!finalImages.length) {
      console.log(`- [MISS] ${label} <- ảnh gán không tồn tại trên đĩa`);
      unresolved.push({ name: product.name, slug: product.slug, reason: 'missing-files' });
      noImage += 1;
      continue;
    }

    const same = Array.isArray(product.images)
      && product.images.length === finalImages.length
      && product.images.every((img, i) => img === finalImages[i]);

    if (!same) {
      await Product.updateOne({ _id: product._id }, { $set: { images: finalImages } });
      updated += 1;
    }
    assigned += 1;
    console.log(`- [OK] ${label} <- ${resolved.matchedBy} ${same ? '[NO-CHANGE]' : '[UPDATED]'}`);
    finalImages.forEach((img) => console.log(`    ${img}`));
  }

  const totalWithImage = skippedValid + assigned;
  const totalWithoutImage = noImage;

  console.log('\n=== TỔNG KẾT ===');
  console.log(`Tổng sản phẩm: ${products.length}`);
  console.log(`Đã có ảnh hợp lệ (giữ nguyên): ${skippedValid}`);
  console.log(`Được gán/cập nhật ảnh: ${assigned} (trong đó cập nhật mới: ${updated})`);
  console.log(`Tổng có ảnh sau seed: ${totalWithImage}`);
  console.log(`Không có ảnh: ${totalWithoutImage}`);
  if (unresolved.length) {
    console.log('Danh sách chưa có ảnh:');
    unresolved.forEach((p) => console.log(`  - ${p.name || '(no-name)'} (${p.slug || 'no-slug'})${p.reason ? ` [${p.reason}]` : ''}`));
  } else {
    console.log('Danh sách chưa có ảnh: (không có)');
  }

  await mongoose.disconnect();
  console.log('[seed-product-images] Done');
}

main().catch((err) => {
  console.error('[seed-product-images] Error:', err);
  process.exit(1);
});
