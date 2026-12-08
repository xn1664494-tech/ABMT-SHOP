const express = require('express');
const mongoose = require('mongoose');
const asyncHandler = require('../../utils/asyncHandler');
const Cart = require('../../model/Cart');
const Product = require('../../model/Products');
const Order = require('../../model/Order');
const Category = require('../../model/Category');
const CartService = require('../../services/CartService');
const reviewService = require('../../services/reviewService');
const { resolveSizeGuide, filterGuideSizes } = require('../../config/sizeGuides');
const { getFlash } = require('../../utils/flash');
const presentation = require('../../utils/productPresentation');
const ErrorResponse = require('../../utils/appError');
const { getAutoCompleteDays } = require('../../jobs/autoCompleteOrders');
const {
  isValidObjectId,
  buildOrderSummary,
  buildOrderDetail,
  buildLoginRedirect,
} = require('./_helpers');

const router = express.Router();

// Trang giỏ hàng (HTML)
router.get('/cart', asyncHandler(async (req, res, next) => {
  res.set('Cache-Control', 'no-store');
  const currentUser = res.locals.currentUser;
  const cartId = req.cookies ? req.cookies.cartId : undefined;

  // Xác định giỏ: ưu tiên user, chuyển/gộp giỏ guest nếu cần.
  const cart = await CartService.resolveCartForRequest({
    userId: currentUser ? currentUser.id : null,
    cartId,
    createIfMissing: true,
    res,
    mergeOnConflict: 'clamp',
  });

  const viewCart = cart
    ? await Cart.findOne({ _id: cart._id }).populate('items.product', 'name slug images variants')
    : null;
  const items = viewCart ? viewCart.items : [];
  const { subtotal, shippingFee, total, count } = CartService.buildSummary(items);

  const flash = getFlash(req);
  if (cart && cart.mergeAdjusted) {
    flash.push({
      type: 'info',
      message: 'Một số sản phẩm đã được điều chỉnh số lượng',
    });
  }

  res.render('pages/cart', {
    title: 'Giỏ hàng',
    flash,
    locals: {
      empty: items.length === 0,
      items,
      subtotal,
      shippingFee,
      total,
      count,
      flash,
      currentUser,
      cartCount: count,
    },
    cartCount: count,
  });
}));

// Trang catalog (HTML)
router.get('/catalog', asyncHandler(async (req, res, next) => {
  const productService = require('../../services/ProductsServices');
  const Category = require('../../model/Category');

  const q = (name) => {
    const value = req.query[name];
    return Array.isArray(value) ? String(value[0] || '') : String(value || '');
  };

  const filters = {
    category: q('category'),
    minPrice: q('minPrice'),
    maxPrice: q('maxPrice'),
    keyword: q('keyword'),
    size: q('size'),
    color: q('color'),
    inStock: q('inStock'),
    material: q('material'),
    page: q('page'),
    limit: q('limit'),
    sort: q('sort'),
  };
  const isNewPage = filters.sort === 'newest' || q('new') === '1';

  const catalogProducts = await Product.find({ isDeleted: false, isActive: true })
    .select('variants basePrice createdAt category')
    .lean();
  const sellingPrices = catalogProducts.map((item) => presentation.getSellingPrice(item));
  const rawFloor = sellingPrices.length ? Math.min(...sellingPrices) : 0;
  const rawCeil = sellingPrices.length ? Math.max(...sellingPrices) : 0;
  const roundDown = (value) => Math.floor(value / 10000) * 10000;
  const roundUp = (value) => Math.ceil(value / 10000) * 10000;
  const priceBounds = { min: roundDown(rawFloor), max: roundUp(rawCeil) };

  const parsePriceInput = (value, fallback) => {
    if (value === '' || value === undefined) return fallback;
    const number = Number(String(value).replace(/[^\d]/g, ''));
    return Number.isFinite(number) ? number : fallback;
  };
  let requestedMin = parsePriceInput(filters.minPrice, null);
  let requestedMax = parsePriceInput(filters.maxPrice, null);
  if (requestedMin !== null && requestedMax !== null && requestedMin > requestedMax) {
    const swap = requestedMin;
    requestedMin = requestedMax;
    requestedMax = swap;
  }
  filters.minPrice = requestedMin === null ? '' : String(requestedMin);
  filters.maxPrice = requestedMax === null ? '' : String(requestedMax);

  if (requestedMin !== null || requestedMax !== null) {
    const matchedIds = catalogProducts
      .filter((item) => {
        const price = presentation.getSellingPrice(item);
        return (requestedMin === null || price >= requestedMin)
          && (requestedMax === null || price <= requestedMax);
      })
      .map((item) => item._id);
    filters.priceIds = matchedIds;
  }

  const categories = await Category.find({ isDeleted: false, isVisible: { $ne: false } }).sort({ order: 1, name: 1 }).lean();

  const rootCategories = categories
    .filter(function (c) { return !c.parentId; })
    .map(function (c) {
      return {
        ...c,
        children: categories.filter(function (child) {
          return child.parentId && child.parentId.toString() === c._id.toString();
        }),
      };
    });
  const categoriesById = new Map(categories.map(function (c) { return [c._id.toString(), c]; }));
  const categoryParam = filters.category;
  const currentCategory = categoryParam
    ? (categories.find(function (c) {
        return c.slug === categoryParam || c._id.toString() === categoryParam;
      }) || null)
    : null;

  if (categoryParam && !currentCategory) {
    return res.status(404).render('error', {
      title: 'Danh mục không tồn tại',
      statusCode: 404,
      message: 'Danh mục bạn tìm không tồn tại hoặc đã bị ẩn.',
    });
  }

  const data = await productService.list(filters, {});
  let rootCategory = currentCategory;
  while (rootCategory && rootCategory.parentId && categoriesById.has(rootCategory.parentId.toString())) {
    rootCategory = categoriesById.get(rootCategory.parentId.toString());
  }
  const childCategories = rootCategory
    ? categories
        .filter(function (c) {
          return c.parentId && c.parentId.toString() === rootCategory._id.toString();
        })
        .sort(function (a, b) { return (a.order || 0) - (b.order || 0); })
    : [];
  const catalogTitle = isNewPage
    ? 'Sản phẩm mới'
    : (currentCategory ? 'Thời trang ' + currentCategory.name : 'Danh sách sản phẩm');

  const sizes = [...new Set(catalogProducts.flatMap((p) => (p.variants || []).map((v) => v.size)).filter(Boolean))].sort();
  const colors = [...new Set(catalogProducts.flatMap((p) => (p.variants || []).map((v) => v.color)).filter(Boolean))].sort();
  const categoryNameById = new Map(categories.map((c) => [c._id.toString(), c.slug]));
  const cardProducts = data.items.map((item) => {
    const sellingPrice = presentation.getSellingPrice(item);
    const listPrice = presentation.getListPrice(item);
    const salePrice = sellingPrice < listPrice ? sellingPrice : null;
    return {
      name: item.name,
      slug: item.slug,
      image: (item.images && item.images[0]) || '',
      categorySlug: categoryNameById.get(String(item.category)) || '',
      price: listPrice,
      salePrice,
      isNew: presentation.isNewProduct(item),
      createdAt: item.createdAt,
      outOfStock: item.inStock === false,
    };
  });

  let cartCount = 0;
  if (res.locals.currentUser) {
    const cart = await Cart.findOne({ user: res.locals.currentUser.id }).select('items.qty').lean();
    cartCount = cart ? (cart.items || []).reduce((sum, i) => sum + (Number(i.qty) || 0), 0) : 0;
  } else {
    const cartId = req.cookies ? req.cookies.cartId : null;
    if (cartId) {
      const cart = await Cart.findOne({ sessionId: cartId }).select('items.qty').lean();
      cartCount = cart ? (cart.items || []).reduce((sum, i) => sum + (Number(i.qty) || 0), 0) : 0;
    }
  }

  const flash = typeof getFlash === 'function' ? getFlash(req) : [];
  res.render('pages/catalog', {
    title: catalogTitle,
    categories,
    rootCategories,
    currentCategory,
    rootCategory,
    childCategories,
    sizes,
    colors,
    products: cardProducts,
    pagination: data.pagination,
    currentPage: data.pagination.page,
    totalPages: data.pagination.totalPages,
    priceBounds,
    isNewPage,
    flash,
    locals: {
      category: filters.category,
      size: filters.size,
      color: filters.color,
      material: filters.material,
      inStock: filters.inStock,
      keyword: filters.keyword,
      q: filters.keyword,
      price_min: requestedMin === null ? '' : String(requestedMin),
      price_max: requestedMax === null ? '' : String(requestedMax),
      new: q('new'),
      flash,
      currentUser: res.locals.currentUser,
      cartCount,
    },
    sortBy: filters.sort || 'newest',
    cartCount,
  });
}));

// Trang chi tiết sản phẩm (HTML)
router.get('/products/:slug', asyncHandler(async (req, res, next) => {
  const product = await Product.findOne({ slug: req.params.slug, isDeleted: false, isActive: true }).lean();
  if (!product) {
    throw new ErrorResponse('Sản phẩm không tồn tại', 404);
  }

  const RELATED_LIMIT = 8;
  const RELATED_FIELDS = 'name slug images basePrice variants createdAt';
  const notCurrent = {
    _id: { $ne: product._id },
    isDeleted: false,
    isActive: true,
  };

  // Ưu tiên sản phẩm cùng danh mục, sau đó bù bằng sản phẩm active khác (mới nhất).
  const sameCategory = product.category
    ? await Product.find({ ...notCurrent, category: product.category })
      .select(RELATED_FIELDS)
      .sort({ createdAt: -1 })
      .limit(RELATED_LIMIT)
      .lean()
    : [];

  const seenIds = new Set([String(product._id), ...sameCategory.map((item) => String(item._id))]);
  let otherProducts = [];
  if (sameCategory.length < RELATED_LIMIT) {
    otherProducts = await Product.find(notCurrent)
      .select(RELATED_FIELDS)
      .sort({ createdAt: -1 })
      .limit(RELATED_LIMIT * 2)
      .lean();
  }

  const related = sameCategory.slice(0, RELATED_LIMIT);
  for (const item of otherProducts) {
    if (related.length >= RELATED_LIMIT) break;
    const id = String(item._id);
    if (seenIds.has(id)) continue;
    seenIds.add(id);
    related.push(item);
  }

  const variants = (product.variants || []).map((v) => ({
    id: String(v._id),
    size: v.size,
    color: v.color,
    colorCode: v.colorCode,
    sku: v.sku,
    stock: Number(v.stock) || 0,
    price: Number(v.price || product.basePrice) || 0,
    price_formatted: (Number(v.price || product.basePrice) || 0).toLocaleString('vi-VN'),
  }));

  // Bảng hướng dẫn chọn size: khớp theo danh mục cha/con rồi lọc theo size sản phẩm có.
  let categoryDoc = null;
  let parentCategoryDoc = null;
  if (product.category && mongoose.connection.readyState === 1) {
    categoryDoc = await Category.findById(product.category).select('slug name parentId').lean();
    if (categoryDoc && categoryDoc.parentId) {
      parentCategoryDoc = await Category.findById(categoryDoc.parentId).select('slug name').lean();
    }
  }
  const rawGuide = resolveSizeGuide(product, categoryDoc, parentCategoryDoc);
  const availableSizes = variants.map((v) => v.size).filter(Boolean);
  const sizeGuide = filterGuideSizes(rawGuide, availableSizes);

  let cartCount = 0;
  if (res.locals.currentUser) {
    const cart = await Cart.findOne({ user: res.locals.currentUser.id }).select('items.qty').lean();
    cartCount = cart ? (cart.items || []).reduce((sum, i) => sum + (Number(i.qty) || 0), 0) : 0;
  } else {
    const cartId = req.cookies ? req.cookies.cartId : null;
    if (cartId) {
      const cart = await Cart.findOne({ sessionId: cartId }).select('items.qty').lean();
      cartCount = cart ? (cart.items || []).reduce((sum, i) => sum + (Number(i.qty) || 0), 0) : 0;
    }
  }

  const reviewSummary = await reviewService.getProductReviewSummary(product._id);
  const flash = typeof getFlash === 'function' ? getFlash(req) : [];
  res.render('pages/product-detail', {
    title: product.name,
    flash,
    locals: {
      flash,
      currentUser: res.locals.currentUser,
      cartCount,
    },
    product: {
      ...product,
      price: Number(product.basePrice) || 0,
      basePrice: Number(product.basePrice) || 0,
    },
    variants,
    sizeGuide,
    productsRelated: related.map((item) => ({
      ...item,
      image: (item.images && item.images[0]) || '',
      outOfStock: !(item.variants || []).some((v) => Number(v.stock) > 0),
    })),
    cartCount,
    loggedIn: Boolean(res.locals.currentUser),
    reviewSummary,
    currentPath: req.originalUrl || ('/products/' + product.slug),
  });
}));

const ordersRouter = express.Router();

ordersRouter.get('/orders', asyncHandler(async (req, res, next) => {
  const currentUser = res.locals.currentUser;
  if (!currentUser) {
    return res.redirect(302, buildLoginRedirect(req, '/orders'));
  }

  const orders = await Order.find({ user: currentUser.id })
    .sort({ createdAt: -1 })
    .limit(50)
    .lean();

  const flash = getFlash(req);
  res.set('Cache-Control', 'no-store');
  return res.render('pages/orders', {
    title: 'Đơn hàng của tôi',
    flash,
    locals: {
      orders: orders.map((order) => buildOrderSummary(order, currentUser.role)),
      flash,
      currentUser,
    },
  });
}));

ordersRouter.get('/orders/:id', asyncHandler(async (req, res, next) => {
  const currentUser = res.locals.currentUser;
  if (!currentUser) {
    return res.redirect(302, buildLoginRedirect(req, '/orders'));
  }

  if (!isValidObjectId(req.params.id)) {
    return res.status(404).render('error', {
      title: 'Không tìm thấy đơn hàng',
      statusCode: 404,
      message: 'Đơn hàng không tồn tại.',
    });
  }

  const order = await Order.findById(req.params.id).populate('items.product', 'name slug images').lean();
  if (!order) {
    return res.status(404).render('error', {
      title: 'Không tìm thấy đơn hàng',
      statusCode: 404,
      message: 'Đơn hàng không tồn tại.',
    });
  }

  const isOwner = String(order.user) === String(currentUser.id);
  const isAdmin = currentUser.role === 'admin';
  if (!isOwner && !isAdmin) {
    return res.status(403).render('error', {
      title: 'Lỗi 403',
      statusCode: 403,
      message: 'Bạn không có quyền xem đơn hàng này.',
    });
  }

  const flash = getFlash(req);
  res.set('Cache-Control', 'no-store');
  const detail = buildOrderDetail(order, currentUser.role, isOwner);
  const reviewedKeys = await reviewService.getReviewedItemKeysForOrder(order._id);
  const canReviewOrder = isOwner && ['delivered', 'completed'].includes(order.status);
  detail.items.forEach((item) => {
    const key = reviewService.makeReviewItemKey(item.productId, item.sku);
    item.alreadyReviewed = reviewedKeys.has(key);
    item.canReview = canReviewOrder && !item.alreadyReviewed;
  });

  return res.render('pages/order-detail', {
    title: 'Chi tiết đơn hàng',
    flash,
    locals: {
      order: detail,
      isOwner,
      isAdmin,
      autoCompleteDays: getAutoCompleteDays(),
      flash,
      currentUser,
    },
  });
}));

router.ordersRouter = ordersRouter;

module.exports = router;
