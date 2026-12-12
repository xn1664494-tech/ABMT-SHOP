const mongoose = require('mongoose');
const Product = require('../model/Products');
const Category = require('../model/Category');
const ErrorResponse = require('../utils/appError');
const notificationService = require('./notificationService');
const {
  validateCreateProduct,
  validateUpdateProduct,
} = require('../validators/productValidator');
const {
  buildFilter,
  buildPagination,
  buildSort,
  isObjectId,
  PRODUCT_LIST_FIELDS,
} = require('../utils/productFilter');
const { toPublicProductListItem } = require('../utils/productSerializer');
const { collectDescendantIds } = require('../utils/categoryTree');

const isValidObjectId = (id) => mongoose.Types.ObjectId.isValid(id);

// category có thể là ObjectId hoặc slug; slug được tra sang _id trước khi build.
const resolveCategoryFilter = async (category) => {
  const raw = Array.isArray(category) ? category[0] : category;
  const value = raw === undefined || raw === null ? '' : String(raw).trim();

  if (!value) return { categoryId: undefined, found: true };
  if (isObjectId(value)) return { categoryId: value, found: true };

  const found = await Category.findOne({
    slug: value.toLowerCase(),
    isDeleted: false,
  }).select('_id');

  if (!found) return { categoryId: undefined, found: false };
  return { categoryId: found._id, found: true };
};

const resolveCategoryIds = async (categoryId) => {
  const categories = await Category.find({ isDeleted: false })
    .select('_id parentId')
    .lean();
  return collectDescendantIds(categoryId, categories);
};

const buildVisibilityFilter = ({
  includeInactive = false,
  includeDeleted = false,
} = {}) => {
  const filter = {};

  if (!includeDeleted) {
    filter.isDeleted = false;
  }

  if (!includeInactive) {
    filter.isActive = true;
  }

  return filter;
};

const applyDeletedOption = (query, { includeDeleted = false } = {}) => {
  if (includeDeleted) {
    query.setOptions({ includeDeleted: true });
  }
  return query;
};

const ensureCategoryValid = async (categoryId) => {
  if (!isValidObjectId(categoryId)) {
    throw new ErrorResponse('Id danh mục không hợp lệ', 400);
  }

  const category = await Category.findOne({
    _id: categoryId,
    isDeleted: false,
  });

  if (!category) {
    throw new ErrorResponse('Danh mục không tồn tại', 404);
  }

  return category;
};

/**
 * Trừ kho điều kiện cho danh sách dòng hàng.
 * items: Array<{ productId, variantSku, qty }>
 * CAS trên đúng (_id, sku) với stock >= qty để tránh oversell.
 *
 * - `session`: chạy trong transaction (multi-document, cần replica set) để
 *   toàn bộ các dòng trừ kho là một khối nguyên tử.
 * - `skipNotifications`: hoãn cảnh báo tồn kho cho tới sau khi transaction commit
 *   (đọc bên ngoài transaction sẽ không thấy thay đổi chưa commit).
 * - Khi KHÔNG có transaction, vẫn tự hoàn các dòng đã trừ nếu có dòng lỗi; mỗi
 *   dòng được hoàn độc lập để một lỗi không chặn các dòng còn lại.
 */
async function decrementStock(items, { session = null, skipNotifications = false } = {}) {
  const deducted = [];
  const queryOptions = session ? { session } : undefined;

  const rollback = async () => {
    for (const line of deducted) {
      try {
        await restoreStock([line], { session });
      } catch (error) {
        console.error(
          '[stock] hoan kho that bai qty=' + line.qty
            + ' loi=' + ((error && error.name) || 'Error'),
        );
      }
    }
  };

  for (const item of items || []) {
    if (!Number.isInteger(item.qty) || item.qty <= 0) {
      await rollback();
      throw new ErrorResponse('Số lượng đặt hàng không hợp lệ', 400);
    }

    const updateResult = await Product.updateOne(
      {
        _id: item.productId,
        'variants.sku': item.variantSku,
        'variants.stock': { $gte: item.qty },
        isDeleted: false,
      },
      { $inc: { 'variants.$.stock': -item.qty } },
      queryOptions
    );

    if (updateResult.modifiedCount === 0) {
      await rollback();
      throw new ErrorResponse(
        `Không đủ tồn kho cho SKU ${item.variantSku}`,
        409
      );
    }

    deducted.push({ ...item });
  }

  if (!skipNotifications) {
    try { await notifyLowStockForItems(deducted); } catch (e) { console.warn('[notification] low stock hook failed:', (e && e.name) || 'Error'); }
  }
  return { ok: true, deducted };
}

async function notifyLowStockForItems(items) {
  // Khử trùng theo (productId, sku): hai dòng đơn trùng sản phẩm chỉ cảnh báo một lần.
  const unique = new Map();
  for (const item of items || []) {
    const key = String(item.productId) + ':' + String(item.variantSku);
    if (unique.has(key)) continue;
    unique.set(key, item);
  }
  if (!unique.size) return;

  // Một query duy nhất cho toàn bộ sản phẩm liên quan (trước đây là findOne/lần).
  const productIds = [...new Set([...unique.values()].map((item) => item.productId))];
  const products = await Product.find({ _id: { $in: productIds }, isDeleted: false })
    .select('name variants')
    .lean();
  const productsById = new Map(
    products.map((product) => [String(product._id), product]),
  );

  for (const item of unique.values()) {
    const product = productsById.get(String(item.productId));
    if (!product || !Array.isArray(product.variants)) continue;
    const variant = product.variants.find((v) => String(v.sku) === String(item.variantSku));
    if (!variant) continue;
    const stock = Number(variant.stock) || 0;
    if (stock <= 0) {
      await notificationService.notifyStaff({ section: 'products', type: 'stock_out', title: 'Sản phẩm hết hàng', body: (product.name || 'Sản phẩm') + ' (SKU: ' + String(item.variantSku) + ') đã hết hàng.', link: '/admin/products', data: { productId: String(product._id), sku: item.variantSku, stock } });
    } else if (stock <= 5) {
      await notificationService.notifyStaff({ section: 'products', type: 'stock_low', title: 'Tồn kho sắp hết', body: (product.name || 'Sản phẩm') + ' (SKU: ' + String(item.variantSku) + ') còn ' + stock + ' sản phẩm.', link: '/admin/products', data: { productId: String(product._id), sku: item.variantSku, stock } });
    }
  }
}

/**
 * Hoàn kho cho danh sách đơn hàng.
 * items: Array<{ productId, variantSku, qty }>
 * Dùng khi hủy đơn hoặc rollback tạo đơn thất bại.
 * Caller phải chặn double-restore bằng Order.stockRestoredAt (xem T6-1-3).
 */
async function restoreStock(items, { session = null } = {}) {
  const restored = [];
  const skipped = [];
  const queryOptions = session ? { session } : undefined;

  for (const item of items || []) {
    if (
      !isValidObjectId(item.productId) ||
      !item.variantSku ||
      !Number.isInteger(item.qty) ||
      item.qty <= 0
    ) {
      skipped.push({ reason: 'invalid_line' });
      continue;
    }

    const key = item.restoreKey ? String(item.restoreKey) : null;
    const filter = {
      _id: item.productId,
      isDeleted: false,
      'variants.sku': item.variantSku,
    };
    const update = { $inc: { 'variants.$.stock': item.qty } };

    if (key) {
      filter.restockMarkers = { $ne: key };
      update.$addToSet = { restockMarkers: key };
    }

    const result = await Product.updateOne(filter, update, queryOptions);
    if (result.modifiedCount !== 1) {
      if (key) {
        const alreadyRestored = await Product.exists(
          {
            _id: item.productId,
            'variants.sku': item.variantSku,
            restockMarkers: key,
          },
          queryOptions
        );
        if (alreadyRestored) {
          skipped.push({ key, reason: 'already_restored' });
          continue;
        }
      }
      skipped.push({
        productId: String(item.productId),
        variantSku: String(item.variantSku),
        reason: 'unavailable',
      });
      continue;
    }

    restored.push(key || `${String(item.productId)}:${String(item.variantSku)}`);
  }

  return { ok: true, restored, skipped };
}

module.exports = {
  async list(filters = {}, options = {}) {
    // Validate toàn bộ tham số trước, kể cả khi slug danh mục không tồn tại.
    const { page, limit, skip } = buildPagination(filters);
    const sort = buildSort(filters.sort);
    const { categoryId, found } = await resolveCategoryFilter(
      filters.category,
    );

    const { category: _categoryParam, priceIds, ...filterSource } = filters;
    const priceFilterApplied = Array.isArray(priceIds);
    if (priceFilterApplied) {
      delete filterSource.minPrice;
      delete filterSource.maxPrice;
    }
    const filter = {
      ...buildVisibilityFilter(options),
      ...buildFilter(filterSource, {}),
    };

    if (priceFilterApplied) {
      filter._id = { $in: priceIds };
    }

    if (!found) {
      return {
        items: [],
        pagination: { page, limit, total: 0, totalPages: 0, itemCount: 0 },
      };
    }

    if (categoryId) {
      filter.category = { $in: await resolveCategoryIds(categoryId) };
    }

    const countQuery = Product.countDocuments(filter);
    if (options.includeDeleted) {
      countQuery.setOptions({ includeDeleted: true });
    }

    // Danh sách chỉ cần trường hiển thị card/catalog + biến thể để tính tồn.
    // `.lean()` trả plain object nên serializer dựng lại `id`/virtual.
    const findQuery = applyDeletedOption(
      Product.find(filter)
        .sort(sort)
        .skip(skip)
        .limit(limit)
        .select(PRODUCT_LIST_FIELDS)
        .lean(),
      options,
    );

    const [total, docs] = await Promise.all([countQuery, findQuery]);
    const items = docs.map(toPublicProductListItem);

    return {
      items,
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit),
        itemCount: items.length,
      },
    };
  },

  async getById(id, options = {}) {
    if (!isValidObjectId(id)) {
      throw new ErrorResponse('Id sản phẩm không hợp lệ', 400);
    }

    const product = await applyDeletedOption(
      Product.findOne({
        _id: id,
        ...buildVisibilityFilter(options),
      }),
      options,
    );

    if (!product) {
      throw new ErrorResponse('Sản phẩm không tồn tại', 404);
    }

    return product;
  },

  async create(input) {
    const data = validateCreateProduct(input);
    await ensureCategoryValid(data.category);

    const product = new Product(data);
    await product.save();
    return product.toJSON();
  },

  async update(id, input) {
    if (!isValidObjectId(id)) {
      throw new ErrorResponse('Id sản phẩm không hợp lệ', 400);
    }

    const data = validateUpdateProduct(input);

    const product = await Product.findById(id);
    if (!product || product.isDeleted) {
      throw new ErrorResponse('Sản phẩm không tồn tại', 404);
    }

    if (data.category !== undefined) {
      await ensureCategoryValid(data.category);
    }

    Object.assign(product, data);
    await product.save();
    return product.toJSON();
  },

  async softDelete(id) {
    if (!isValidObjectId(id)) {
      throw new ErrorResponse('Id sản phẩm không hợp lệ', 400);
    }

    const product = await Product.findById(id);
    if (!product || product.isDeleted) {
      throw new ErrorResponse('Sản phẩm không tồn tại', 404);
    }

    product.isDeleted = true;
    product.deletedAt = new Date();
    product.slug = `${product.slug}-deleted-${Date.now()}`;
    await product.save();
    return product.toJSON();
  },

  decrementStock,
  restoreStock,
  notifyLowStockForItems,
};
