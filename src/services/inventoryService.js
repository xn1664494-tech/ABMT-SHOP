const mongoose = require('mongoose');
const Product = require('../model/Products');
const ErrorResponse = require('../utils/appError');
const {
  AUDIT_ACTIONS,
  TARGET_TYPES,
  buildAuditEvent,
  publishAuditEvent,
} = require('./auditEvent');
const { listAuditLogs } = require('./auditLogService');

const LOW_STOCK_THRESHOLD = 5;

const isValidObjectId = (id) => mongoose.Types.ObjectId.isValid(id);

function normalizeVariantRow(product, v) {
  const stock = Number(v.stock) || 0;
  let status = 'in_stock';
  if (stock <= 0) status = 'out_of_stock';
  else if (stock <= LOW_STOCK_THRESHOLD) status = 'low_stock';
  return {
    productId: String(product._id),
    productName: product.name || '',
    productSlug: product.slug || '',
    image: Array.isArray(product.images) && product.images[0] ? product.images[0] : '',
    categoryId: product.category ? String(product.category) : '',
    sku: v.sku || '',
    size: v.size || '',
    color: v.color || '',
    stock,
    price: v.price != null ? v.price : product.basePrice || 0,
    status,
    updatedAt: product.updatedAt || product.createdAt || null,
  };
}

async function listInventory(query = {}) {
  const q = typeof query.q === 'string' ? query.q.trim() : '';
  const category = typeof query.category === 'string' ? query.category.trim() : '';
  const status = typeof query.status === 'string' ? query.status : 'all';
  const onlyActive = query.onlyActive === 'true' || query.onlyActive === true;
  const productId = typeof query.product === 'string' ? query.product.trim() : (typeof query.productId === 'string' ? query.productId.trim() : '');
  const sort = query.sort || 'stock_asc';
  const page = Math.max(1, parseInt(query.page, 10) || 1);
  const limit = Math.min(100, Math.max(1, parseInt(query.limit, 10) || 20));

  const filter = { isDeleted: false };
  if (onlyActive) filter.isActive = true;
  if (productId && isValidObjectId(productId)) filter._id = productId;
  if (category && isValidObjectId(category)) filter.category = category;
  if (q) {
    const escaped = q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const pattern = new RegExp(escaped, 'i');
    filter.$or = [{ name: pattern }, { 'variants.sku': pattern }];
  }

  const products = await Product.find(filter).select('name slug images category variants basePrice isActive updatedAt createdAt').lean();
  let rows = [];
  for (const p of products) {
    for (const v of (p.variants || [])) {
      rows.push(normalizeVariantRow(p, v));
    }
  }

  // search by SKU already in db query for some cases, but also filter by q in rows if needed
  if (q) {
    const lower = q.toLowerCase();
    rows = rows.filter((r) => (r.productName || '').toLowerCase().includes(lower) || (r.sku || '').toLowerCase().includes(lower));
  }

  if (status === 'low') rows = rows.filter((r) => r.stock > 0 && r.stock <= LOW_STOCK_THRESHOLD);
  else if (status === 'out') rows = rows.filter((r) => r.stock <= 0);

  if (sort === 'name') rows.sort((a, b) => String(a.productName).localeCompare(String(b.productName), 'vi'));
  else rows.sort((a, b) => a.stock - b.stock || String(a.productName).localeCompare(String(b.productName), 'vi'));

  const total = rows.length;
  const start = (page - 1) * limit;
  const items = rows.slice(start, start + limit);

  // summary counts (over all matching products/variants before status filter for quick stats)
  const allRows = [];
  for (const p of products) {
    for (const v of (p.variants || [])) {
      allRows.push(normalizeVariantRow(p, v));
    }
  }
  const summary = {
    totalSkus: allRows.length,
    inStock: allRows.filter((r) => r.stock > 0 && r.stock > LOW_STOCK_THRESHOLD).length,
    lowStock: allRows.filter((r) => r.stock > 0 && r.stock <= LOW_STOCK_THRESHOLD).length,
    outOfStock: allRows.filter((r) => r.stock <= 0).length,
  };

  return {
    items,
    pagination: { page, limit, total, totalPages: Math.ceil(total / limit) || 1 },
    summary,
    LOW_STOCK_THRESHOLD,
  };
}

async function adjustStock({ productId, sku, mode, quantity, reason, note, actorId, actorRole }) {
  if (!isValidObjectId(productId)) throw new ErrorResponse('Id sản phẩm không hợp lệ', 400);
  if (!sku || typeof sku !== 'string') throw new ErrorResponse('SKU không hợp lệ', 400);
  const qty = Number(quantity);
  if (!Number.isInteger(qty) || qty < 0 || qty > 100000) throw new ErrorResponse('Số lượng phải là số nguyên 0..100000', 400);
  if (!reason || typeof reason !== 'string' || !reason.trim()) throw new ErrorResponse('Lý do là bắt buộc', 400);

  const product = await Product.findById(productId);
  if (!product || product.isDeleted) throw new ErrorResponse('Sản phẩm không tồn tại', 404);

  const variant = (product.variants || []).find((v) => v.sku === sku.toUpperCase());
  if (!variant) throw new ErrorResponse('Không tìm thấy biến thể SKU', 404);

  const before = Number(variant.stock) || 0;
  let after = before;
  if (mode === 'add') after = before + qty;
  else if (mode === 'subtract') after = before - qty;
  else if (mode === 'set') after = qty;
  else throw new ErrorResponse('mode không hợp lệ', 400);

  if (after < 0) throw new ErrorResponse('Tồn kho không được âm', 400);

  // Atomic update
  let updateResult;
  if (mode === 'set') {
    updateResult = await Product.updateOne(
      { _id: productId, 'variants.sku': variant.sku, 'variants.stock': before },
      { $set: { 'variants.$.stock': after } }
    );
  } else {
    const delta = mode === 'add' ? qty : -qty;
    updateResult = await Product.updateOne(
      { _id: productId, 'variants.sku': variant.sku, 'variants.stock': before },
      { $inc: { 'variants.$.stock': delta } }
    );
  }
  if (updateResult.modifiedCount !== 1) {
    throw new ErrorResponse('Tồn kho đã thay đổi, vui lòng tải lại', 409);
  }

  // Audit log
  const delta = after - before;
  await publishAuditEvent(buildAuditEvent({
    actorId: actorId || 'system',
    actorRole: actorRole || 'admin',
    action: AUDIT_ACTIONS.ADMIN_PRODUCT_UPDATED,
    targetType: TARGET_TYPES.PRODUCT,
    targetId: String(productId),
    before: { sku: variant.sku, stock: before },
    after: { sku: variant.sku, stock: after, delta, reason: reason.trim(), note: (note || '').trim().slice(0, 500) },
  }));

  return { before, after, delta };
}

async function getVariantHistory({ productId, sku }) {
  // Query audit logs for this product+sku
  const logs = await listAuditLogs({ targetType: 'Product', targetId: String(productId), limit: 20 });
  const items = (logs.items || []).filter((log) => log.after && log.after.sku === sku);
  return items.slice(0, 20);
}

module.exports = { listInventory, adjustStock, getVariantHistory, LOW_STOCK_THRESHOLD };