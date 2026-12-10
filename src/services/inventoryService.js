const mongoose = require('mongoose');
const ExcelJS = require('exceljs');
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

const STATUS_LABELS = {
  in_stock: 'Còn hàng',
  low_stock: 'Sắp hết',
  out_of_stock: 'Hết hàng',
};

const STATUS_RANK = {
  out_of_stock: 0,
  low_stock: 1,
  in_stock: 2,
};

const isValidObjectId = (id) => mongoose.Types.ObjectId.isValid(id);

/** Trạng thái của một biến thể theo ngưỡng tồn thấp. */
function variantStatus(stock, threshold = LOW_STOCK_THRESHOLD) {
  const value = Number(stock) || 0;
  if (value <= 0) return 'out_of_stock';
  if (value <= threshold) return 'low_stock';
  return 'in_stock';
}

/**
 * Trạng thái tổng hợp của sản phẩm = mức xấu nhất trong các biến thể.
 * Thứ tự xấu dần: Hết hàng > Sắp hết > Còn hàng.
 */
function aggregateStatus(stocks, threshold = LOW_STOCK_THRESHOLD) {
  const list = Array.isArray(stocks) ? stocks : [];
  if (list.length === 0) return 'out_of_stock';
  const statuses = list.map((stock) => variantStatus(stock, threshold));
  if (statuses.indexOf('out_of_stock') !== -1) return 'out_of_stock';
  if (statuses.indexOf('low_stock') !== -1) return 'low_stock';
  return 'in_stock';
}

function statusLabel(status) {
  return STATUS_LABELS[status] || STATUS_LABELS.in_stock;
}

function normalizeVariantRow(product, v) {
  const stock = Number(v.stock) || 0;
  const category = product.category;
  const categoryId = category && category._id ? String(category._id) : (category ? String(category) : '');
  const categoryName = category && typeof category === 'object' && category.name ? category.name : '';
  return {
    productId: String(product._id),
    productName: product.name || '',
    productSlug: product.slug || '',
    image: Array.isArray(product.images) && product.images[0] ? product.images[0] : '',
    categoryId,
    categoryName,
    sku: v.sku || '',
    size: v.size || '',
    color: v.color || '',
    stock,
    price: v.price != null ? v.price : product.basePrice || 0,
    status: variantStatus(stock),
    updatedAt: product.updatedAt || product.createdAt || null,
  };
}

/** Gom biến thể theo sản phẩm + tính tổng tồn, số biến thể, trạng thái tổng hợp. */
function buildProductGroup(product) {
  const variants = (product.variants || []).map((v) => normalizeVariantRow(product, v));
  const totalStock = variants.reduce((sum, v) => sum + (Number(v.stock) || 0), 0);
  const category = product.category;
  return {
    productId: String(product._id),
    productName: product.name || '',
    productSlug: product.slug || '',
    image: Array.isArray(product.images) && product.images[0] ? product.images[0] : '',
    categoryId: category && category._id ? String(category._id) : (category ? String(category) : ''),
    categoryName: category && typeof category === 'object' && category.name ? category.name : '',
    isActive: product.isActive !== false,
    totalStock,
    variantCount: variants.length,
    outVariants: variants.filter((v) => v.status === 'out_of_stock').length,
    lowVariants: variants.filter((v) => v.status === 'low_stock').length,
    status: aggregateStatus(variants.map((v) => v.stock)),
    variants,
  };
}

async function listInventory(query = {}) {
  const q = typeof query.q === 'string' ? query.q.trim() : '';
  const category = typeof query.category === 'string' ? query.category.trim() : '';
  const status = typeof query.status === 'string' ? query.status : 'all';
  const onlyActive = query.onlyActive === 'true' || query.onlyActive === true;
  const productId = typeof query.product === 'string' ? query.product.trim() : (typeof query.productId === 'string' ? query.productId.trim() : '');
  const sort = query.sort || 'stock_asc';
  const grouped = query.view === 'product' || query.group === 'product';
  const page = Math.max(1, parseInt(query.page, 10) || 1);
  // Export cần toàn bộ dữ liệu; API thường vẫn giới hạn 100 để tránh tải nặng.
  const limitCap = query.all === 'true' || query.all === true ? 10000 : 100;
  const limit = Math.min(limitCap, Math.max(1, parseInt(query.limit, 10) || 20));

  const filter = { isDeleted: false };
  if (onlyActive) filter.isActive = true;
  if (productId && isValidObjectId(productId)) filter._id = productId;
  if (category && isValidObjectId(category)) filter.category = category;
  if (q) {
    const escaped = q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const pattern = new RegExp(escaped, 'i');
    filter.$or = [{ name: pattern }, { 'variants.sku': pattern }];
  }

  const products = await Product.find(filter)
    .select('name slug images category variants basePrice isActive updatedAt createdAt')
    .populate('category', 'name')
    .lean();

  let rows = [];
  for (const p of products) {
    for (const v of (p.variants || [])) {
      rows.push(normalizeVariantRow(p, v));
    }
  }

  // Dòng khớp tìm kiếm: DB đã lọc theo tên/SKU, lọc lại ở mức dòng để chế độ phẳng chỉ trả biến thể khớp.
  let matchedRows = rows;
  if (q) {
    const lower = q.toLowerCase();
    matchedRows = rows.filter((r) => (r.productName || '').toLowerCase().includes(lower) || (r.sku || '').toLowerCase().includes(lower));
  }

  // Số liệu tổng hợp trên toàn bộ sản phẩm khớp bộ lọc tìm kiếm/danh mục (chưa lọc trạng thái).
  // Chế độ theo sản phẩm hiển thị đủ biến thể của sản phẩm, nên thống kê cũng tính trên đủ biến thể.
  const groups = products.map(buildProductGroup);
  const summaryRows = grouped ? rows : matchedRows;
  const summary = {
    totalSkus: summaryRows.length,
    inStock: summaryRows.filter((r) => r.stock > LOW_STOCK_THRESHOLD).length,
    lowStock: summaryRows.filter((r) => r.stock > 0 && r.stock <= LOW_STOCK_THRESHOLD).length,
    outOfStock: summaryRows.filter((r) => r.stock <= 0).length,
    totalProducts: groups.length,
    inStockProducts: groups.filter((g) => g.status === 'in_stock').length,
    lowStockProducts: groups.filter((g) => g.status === 'low_stock').length,
    outOfStockProducts: groups.filter((g) => g.status === 'out_of_stock').length,
    totalStock: groups.reduce((sum, g) => sum + g.totalStock, 0),
  };

  let filteredRows = matchedRows;
  if (status === 'low') filteredRows = matchedRows.filter((r) => r.stock > 0 && r.stock <= LOW_STOCK_THRESHOLD);
  else if (status === 'out') filteredRows = matchedRows.filter((r) => r.stock <= 0);
  else if (status === 'in_stock') filteredRows = matchedRows.filter((r) => r.stock > LOW_STOCK_THRESHOLD);

  filteredRows = filteredRows.slice();
  if (sort === 'name') filteredRows.sort((a, b) => String(a.productName).localeCompare(String(b.productName), 'vi'));
  else filteredRows.sort((a, b) => a.stock - b.stock || String(a.productName).localeCompare(String(b.productName), 'vi'));

  if (!grouped) {
    const total = filteredRows.length;
    const start = (page - 1) * limit;
    const items = filteredRows.slice(start, start + limit);
    return {
      items,
      products: [],
      pagination: { page, limit, total, totalPages: Math.ceil(total / limit) || 1 },
      summary,
      LOW_STOCK_THRESHOLD,
    };
  }

  // Lọc theo trạng thái tổng hợp của sản phẩm, sau đó phân trang theo sản phẩm.
  let productGroups = groups;
  if (status === 'low') productGroups = groups.filter((g) => g.status === 'low_stock');
  else if (status === 'out') productGroups = groups.filter((g) => g.status === 'out_of_stock');
  else if (status === 'in_stock') productGroups = groups.filter((g) => g.status === 'in_stock');
  else productGroups = groups.slice();

  if (sort === 'name') {
    productGroups.sort((a, b) => String(a.productName).localeCompare(String(b.productName), 'vi'));
  } else {
    productGroups.sort((a, b) =>
      (STATUS_RANK[a.status] - STATUS_RANK[b.status])
      || (a.totalStock - b.totalStock)
      || String(a.productName).localeCompare(String(b.productName), 'vi'));
  }

  const totalGroups = productGroups.length;
  const totalPages = Math.ceil(totalGroups / limit) || 1;
  // Trang vượt quá tổng số trang (ví dụ từ URL cũ) được kéo về trang cuối.
  const safePage = Math.min(page, totalPages);
  const start = (safePage - 1) * limit;
  const pageGroups = productGroups.slice(start, start + limit);

  return {
    items: pageGroups.reduce((acc, group) => acc.concat(group.variants), []),
    products: pageGroups,
    pagination: { page: safePage, limit, total: totalGroups, totalPages },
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

/* ------------------------------ Excel export ------------------------------ */

const STATUS_CELL_STYLE = {
  out_of_stock: { fill: 'FFFDE2E1', font: 'FF9C1C1C' },
  low_stock: { fill: 'FFFFF3CD', font: 'FF8A6100' },
  in_stock: { fill: 'FFD9F2E3', font: 'FF1E6B3A' },
};

function buildInventoryExportFilename(date = new Date()) {
  const d = date instanceof Date && !Number.isNaN(date.getTime()) ? date : new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `inventory-${y}${m}${day}.xlsx`;
}

/** Tạo workbook .xlsx (sheet "Tồn kho") từ danh sách biến thể. */
async function buildInventoryWorkbook(rows = []) {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'ABMT Shop';
  workbook.created = new Date();

  const sheet = workbook.addWorksheet('Tồn kho', {
    views: [{ state: 'frozen', ySplit: 1 }],
    properties: { defaultRowHeight: 19 },
  });

  sheet.columns = [
    { header: 'Sản phẩm', key: 'productName', width: 34 },
    { header: 'Danh mục', key: 'categoryName', width: 20 },
    { header: 'SKU', key: 'sku', width: 26 },
    { header: 'Màu', key: 'color', width: 14 },
    { header: 'Size', key: 'size', width: 9 },
    { header: 'Tồn', key: 'stock', width: 10 },
    { header: 'Trạng thái', key: 'status', width: 16 },
    { header: 'Giá', key: 'price', width: 18 },
  ];

  const headerRow = sheet.getRow(1);
  headerRow.height = 24;
  headerRow.font = { bold: true, color: { argb: 'FF1F2937' }, size: 12 };
  headerRow.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF3F4F6' } };
  headerRow.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true };

  (Array.isArray(rows) ? rows : []).forEach((row) => {
    const stock = Number(row.stock) || 0;
    const status = row.status || variantStatus(stock);
    const added = sheet.addRow({
      productName: row.productName || '',
      categoryName: row.categoryName || '',
      sku: row.sku || '',
      color: row.color || '',
      size: row.size || '',
      stock,
      status: statusLabel(status),
      price: Number(row.price) || 0,
    });

    added.getCell('stock').alignment = { horizontal: 'center', vertical: 'middle' };
    added.getCell('price').numFmt = '#,##0" ₫"';
    added.getCell('price').alignment = { horizontal: 'right', vertical: 'middle' };

    const statusCell = added.getCell('status');
    const style = STATUS_CELL_STYLE[status] || STATUS_CELL_STYLE.in_stock;
    statusCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: style.fill } };
    statusCell.font = { bold: true, color: { argb: style.font } };
    statusCell.alignment = { horizontal: 'center', vertical: 'middle' };
  });

  const thinBorder = { style: 'thin', color: { argb: 'FFE5E7EB' } };
  sheet.eachRow((row) => {
    row.eachCell((cell) => {
      cell.border = { top: thinBorder, left: thinBorder, bottom: thinBorder, right: thinBorder };
    });
  });

  sheet.autoFilter = { from: 'A1', to: 'H1' };

  const buffer = await workbook.xlsx.writeBuffer();
  return Buffer.from(buffer);
}

module.exports = {
  listInventory,
  adjustStock,
  getVariantHistory,
  variantStatus,
  aggregateStatus,
  statusLabel,
  buildProductGroup,
  buildInventoryExportFilename,
  buildInventoryWorkbook,
  LOW_STOCK_THRESHOLD,
  STATUS_LABELS,
};
