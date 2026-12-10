const express = require('express');
const asyncHandler = require('../../utils/asyncHandler');
const Order = require('../../model/Order');
const Product = require('../../model/Products');
const Category = require('../../model/Category');
const { getFlash } = require('../../utils/flash');
const orderStatus = require('../../utils/orderStatus');
const { SHIPPING_CARRIERS } = require('../../config/shippingCarriers');
const adminLocals = require('../../middleware/adminLocals');
const { buildLoginRedirect } = require('./_helpers');
const mongoose = require('mongoose');

const { canAccessSection, can, refreshRolePermissionsCache } = require('../../config/permissions');

const requirePageSection = (section) => (req, res, next) => {
  const user = res.locals.currentUser;
  if (!user) {
    return res.redirect(302, buildLoginRedirect(req, '/admin'));
  }
  refreshRolePermissionsCache().catch(() => {});
  if (!canAccessSection(user.role, section)) {
    return res.status(403).render('error', {
      title: 'Lỗi 403',
      statusCode: 403,
      message: 'Bạn không có quyền truy cập trang này.',
    });
  }
  return next();
};

const router = express.Router();

router.use('/admin', adminLocals);

// Trang admin dashboard (HTML) - yêu cầu đăng nhập + admin
router.get('/admin', requirePageSection('dashboard'), asyncHandler(async (req, res, next) => {

  const stats = await require('../../services/adminService').getStats();
  const totalProducts = Number(stats && stats.stats && stats.stats.totalProducts) || 0;
  const stockSummary = stats.stockSummary || { outCount: 0, lowCount: 0, inCount: 0, total: totalProducts, threshold: 5 };
  const revenueChart = stats && stats.chart && stats.chart.revenue;
  const donutChart = stats && stats.chart && stats.chart.donut;

  const chartData = {
    revenue: revenueChart
      ? {
          labels: Array.isArray(revenueChart.labels) ? revenueChart.labels : [],
          data: Array.isArray(revenueChart.data)
            ? revenueChart.data
            : Array.isArray(revenueChart.datasets && revenueChart.datasets[0] && revenueChart.datasets[0].data)
              ? revenueChart.datasets[0].data
              : [],
        }
      : { labels: [], data: [] },
    donut: donutChart && Array.isArray(donutChart.labels) && donutChart.labels.length
      ? { labels: donutChart.labels, data: Array.isArray(donutChart.data) ? donutChart.data : [], backgroundColor: ['#C0564B', '#D89A3A', '#4E7F6D'] }
      : { labels: ['Hết hàng', 'Sắp hết hàng', 'Còn hàng'], data: [stockSummary.outCount || 0, stockSummary.lowCount || 0, stockSummary.inCount || 0], backgroundColor: ['#C0564B', '#D89A3A', '#4E7F6D'] },
  };

  res.render('pages/admin-dashboard', {
    title: 'Trang quản trị',
    locals: {
      stats: stats.stats,
      recentOrders: stats.recentOrders,
      lowStockProducts: stats.lowStockProducts,
      topSellers30d: stats.topSellers30d || [],
      chartData,
    },
  });
}));

// Trang thêm/sửa sản phẩm admin (HTML) - yêu cầu đăng nhập + admin
router.get('/admin/products', requirePageSection('products'), asyncHandler(async (req, res, next) => {
  const categories = await Category.find({ isDeleted: false }).sort({ name: 1 }).lean();
  const tab = ['selling', 'hidden', 'deleted'].includes(req.query.tab) ? req.query.tab : 'selling';
  const q = typeof req.query.q === 'string' ? req.query.q.trim().slice(0, 100) : '';
  const categoryFilter = typeof req.query.category === 'string' ? req.query.category.trim() : '';
  const stockFilter = ['all', 'low', 'out'].includes(req.query.stock) ? req.query.stock : 'all';
  const sortBy = typeof req.query.sort === 'string' ? req.query.sort : 'newest';
  const page = Math.max(1, parseInt(req.query.page, 10) || 1);
  const limit = 20;

  const filter = {};
  if (tab === 'selling') {
    filter.isDeleted = false;
    filter.isActive = true;
  } else if (tab === 'hidden') {
    filter.isDeleted = false;
    filter.isActive = false;
  } else {
    filter.isDeleted = true;
  }

  if (categoryFilter && mongoose.Types.ObjectId.isValid(categoryFilter)) {
    filter.category = categoryFilter;
  }

  if (q) {
    const escaped = q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const pattern = new RegExp(escaped, 'i');
    filter.$or = [{ name: pattern }, { slug: pattern }, { 'variants.sku': pattern }];
  }

  const LOW_STOCK_THRESHOLD = 5;
  if (stockFilter === 'out') {
    filter['variants.stock'] = 0;
  } else if (stockFilter === 'low') {
    filter.$and = filter.$and || [];
    // approximate: has at least one variant with stock > 0 and <= threshold, tricky; simpler approach below
  }

  const sortMap = {
    newest: { createdAt: -1, _id: -1 },
    name: { name: 1 },
    price_asc: { basePrice: 1 },
    price_desc: { basePrice: -1 },
    stock_asc: { createdAt: -1 }, // placeholder
  };
  const sort = sortMap[sortBy] || sortMap.newest;

  const [products, total, countsRaw] = await Promise.all([
    Product.find(filter).sort(sort).skip((page - 1) * limit).limit(limit).populate('category', 'name').lean(),
    Product.countDocuments(filter),
    Promise.all([
      Product.countDocuments({ isDeleted: false, isActive: true }),
      Product.countDocuments({ isDeleted: false, isActive: false }),
      Product.countDocuments({ isDeleted: true }),
    ]),
  ]);

  const counts = { selling: countsRaw[0] || 0, hidden: countsRaw[1] || 0, deleted: countsRaw[2] || 0 };

  const rows = products.map((p) => {
    const totalStock = (p.variants || []).reduce((s, v) => s + (Number(v.stock) || 0), 0);
    const lowStock = totalStock > 0 && totalStock <= LOW_STOCK_THRESHOLD;
    const outOfStock = totalStock <= 0;
    return {
      id: String(p._id),
      name: p.name || '',
      slug: p.slug || '',
      image: (p.images && p.images[0]) || '',
      categoryName: (p.category && p.category.name) || '-',
      basePrice: Number(p.basePrice) || 0,
      totalStock,
      lowStock,
      outOfStock,
      variantsCount: (p.variants || []).length,
      isActive: p.isActive !== false,
      isDeleted: Boolean(p.isDeleted),
      updatedAt: p.updatedAt,
    };
  });

  const flash = getFlash(req);
  res.set('Cache-Control', 'no-store');
  return res.render('pages/admin-products', {
    title: 'Danh sách sản phẩm',
    flash,
    locals: {
      rows,
      categories,
      counts,
      tab,
      q,
      categoryFilter,
      stockFilter,
      sortBy,
      pagination: { page, limit, total, totalPages: Math.ceil(total / limit) || 1 },
      flash,
    },
  });
}));

router.get('/admin/products/new', requirePageSection('products'), asyncHandler(async (req, res, next) => {
  const categories = await Category.find({ isDeleted: false }).sort({ name: 1 }).lean();
  res.render('pages/admin-product-form', {
    title: 'Thêm sản phẩm',
    locals: {
      categories,
      colors: ['Đen', 'Trắng', 'Xanh', 'Đỏ', 'Xanh dương', 'Hồng', 'Tím', 'Nâu'],
      editProduct: null,
    },
  });
}));

router.get('/admin/products/:id/edit', requirePageSection('products'), asyncHandler(async (req, res, next) => {
  const id = req.params.id;
  if (!mongoose.Types.ObjectId.isValid(id)) {
    return res.status(404).render('error', { title: 'Lỗi 404', statusCode: 404, message: 'Sản phẩm không tồn tại' });
  }
  const product = await Product.findById(id).lean();
  if (!product || product.isDeleted) {
    return res.status(404).render('error', { title: 'Lỗi 404', statusCode: 404, message: 'Sản phẩm không tồn tại' });
  }
  const categories = await Category.find({ isDeleted: false }).sort({ name: 1 }).lean();
  res.render('pages/admin-product-form', {
    title: 'Sửa sản phẩm',
    locals: {
      categories,
      colors: ['Đen', 'Trắng', 'Xanh', 'Đỏ', 'Xanh dương', 'Hồng', 'Tím', 'Nâu'],
      editProduct: JSON.parse(JSON.stringify(product)),
    },
  });
}));

router.get('/admin/inventory', requirePageSection('products'), asyncHandler(async (req, res, next) => {
  const categories = await Category.find({ isDeleted: false }).sort({ name: 1 }).lean();
  const { LOW_STOCK_THRESHOLD } = require('../../services/inventoryService');
  res.render('pages/admin-inventory', {
    title: 'Quản lý tồn kho',
    flash: getFlash(req),
    locals: { categories, flash: getFlash(req), LOW_STOCK_THRESHOLD },
  });
}));

router.get('/admin/inventory/export.csv', requirePageSection('products'), asyncHandler(async (req, res, next) => {
  const inventoryService = require('../../services/inventoryService');
  const data = await inventoryService.listInventory({ ...req.query, page: 1, limit: 10000, all: 'true', onlyActive: req.query.onlyActive || 'false' });
  const rows = [['Sản phẩm','SKU','Màu','Size','Tồn kho','Trạng thái','Giá']];
  const statusLabel = (s) => s === 'out_of_stock' ? 'Hết hàng' : (s === 'low_stock' ? 'Sắp hết' : 'Còn hàng');
  const csvEscape = (val) => {
    let s = String(val == null ? '' : val);
    if (/^[=+\-@]/.test(s)) s = "'" + s;
    if (/[",\n\r]/.test(s)) s = '"' + s.replace(/"/g, '""') + '"';
    return s;
  };
  (data.items || []).forEach((r) => {
    rows.push([
      csvEscape(r.productName), csvEscape(r.sku), csvEscape(r.color), csvEscape(r.size),
      csvEscape(r.stock), csvEscape(statusLabel(r.status)), csvEscape(r.price),
    ]);
  });
  const csv = '\uFEFF' + rows.map((r) => r.join(',')).join('\r\n');
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', 'attachment; filename="inventory.csv"');
  return res.send(csv);
}));

router.get('/admin/categories', requirePageSection('categories'), asyncHandler(async (req, res, next) => {

  const categories = await require('../../services/categoryService').list();
  const flash = getFlash(req);
  res.set('Cache-Control', 'no-store');
  return res.render('pages/admin-categories', {
    title: 'Quản lý danh mục',
    flash,
    locals: {
      categories,
      flash,
    },
  });
}));

router.get('/admin/orders', requirePageSection('orders'), asyncHandler(async (req, res, next) => {
  const adminOrderService = require('../../services/adminOrderService');
  const mainStatuses = ['pending', 'confirmed', 'shipping', 'delivered', 'completed', 'cancelled'];
  let requestedStatus = typeof req.query.status === 'string' ? req.query.status.trim() : 'all';
  if (requestedStatus === 'return_requested' || requestedStatus === 'returned') requestedStatus = 'returns';
  const activeStatus = (requestedStatus === 'all' || requestedStatus === 'returns' || mainStatuses.includes(requestedStatus))
    ? requestedStatus
    : 'all';
  const requestedReturnStatus = typeof req.query.returnStatus === 'string' ? req.query.returnStatus.trim() : '';
  const returnSubGroups = {
    pending: ['pending'],
    approved: ['approved'],
    shipping_back: ['shipping_back'],
    received: ['received'],
    refunded: ['refunded'],
    closed: ['rejected', 'cancelled', 'expired'],
  };
  const activeReturnStatus = (activeStatus === 'returns' && returnSubGroups[requestedReturnStatus]) ? requestedReturnStatus : '';
  const q = typeof req.query.q === 'string' ? req.query.q.trim().slice(0, 100) : '';
  const dateFrom = typeof req.query.from === 'string' ? req.query.from.trim().slice(0, 10) : '';
  const dateTo = typeof req.query.to === 'string' ? req.query.to.trim().slice(0, 10) : '';

  const countPromises = [
    Order.countDocuments({}),
    ...mainStatuses.map((s) => Order.countDocuments({ status: s })),
    Order.countDocuments({ status: { $in: ['return_requested', 'returned'] } }),
  ];
  const countResults = await Promise.all(countPromises);
  const totalAll = countResults[0] || 0;
  const mainCounts = {};
  mainStatuses.forEach((s, idx) => { mainCounts[s] = countResults[idx + 1] || 0; });
  const returnsCount = countResults[countResults.length - 1] || 0;

  let returnSubTabs = [];
  if (activeStatus === 'returns') {
    const returnDocs = await Order.find({ status: { $in: ['return_requested', 'returned'] } }).select('returnRequest').lean();
    const byStatus = { pending: 0, approved: 0, shipping_back: 0, received: 0, refunded: 0, rejected: 0, cancelled: 0, expired: 0 };
    returnDocs.forEach((o) => {
      const st = orderStatus.normalizeReturnStatus(o) || (o.returnRequest && o.returnRequest.status) || '';
      if (Object.prototype.hasOwnProperty.call(byStatus, st)) byStatus[st] += 1;
    });
    const subDefs = [
      { value: '', label: 'Tất cả', count: returnDocs.length },
      { value: 'pending', label: 'Chờ duyệt', count: byStatus.pending },
      { value: 'approved', label: 'Chờ khách gửi', count: byStatus.approved },
      { value: 'shipping_back', label: 'Đang hoàn hàng', count: byStatus.shipping_back },
      { value: 'received', label: 'Chờ kiểm tra', count: byStatus.received },
      { value: 'refunded', label: 'Hoàn tất', count: byStatus.refunded },
      { value: 'closed', label: 'Từ chối/Hủy/Quá hạn', count: byStatus.rejected + byStatus.cancelled + byStatus.expired },
    ];
    returnSubTabs = subDefs.map((t) => ({ ...t, isActive: activeReturnStatus === t.value }));
  }

  const data = await adminOrderService.listOrders({
    ...req.query,
    status: activeStatus,
    returnStatus: activeReturnStatus,
    q,
  });

  const statusTabs = [
    { value: 'all', label: 'Tất cả', count: totalAll, isActive: activeStatus === 'all' },
    { value: 'pending', label: 'Chờ xác nhận', count: mainCounts.pending || 0, isActive: activeStatus === 'pending' },
    { value: 'confirmed', label: 'Đã xác nhận', count: mainCounts.confirmed || 0, isActive: activeStatus === 'confirmed' },
    { value: 'shipping', label: 'Đang giao', count: mainCounts.shipping || 0, isActive: activeStatus === 'shipping' },
    { value: 'delivered', label: 'Đã giao', count: mainCounts.delivered || 0, isActive: activeStatus === 'delivered' },
    { value: 'completed', label: 'Hoàn tất', count: mainCounts.completed || 0, isActive: activeStatus === 'completed' },
    { value: 'returns', label: 'Hoàn trả', count: returnsCount, isActive: activeStatus === 'returns' },
    { value: 'cancelled', label: 'Đã hủy', count: mainCounts.cancelled || 0, isActive: activeStatus === 'cancelled' },
  ];

  const flash = getFlash(req);
  res.set('Cache-Control', 'no-store');
  return res.render('pages/admin-orders', {
    title: 'Quản lý đơn hàng',
    flash,
    locals: {
      orders: data.items,
      pagination: data.pagination,
      statusTabs,
      returnSubTabs,
      activeStatus,
      activeReturnStatus,
      q,
      dateFrom,
      dateTo,
      flash,
      shippingCarriers: SHIPPING_CARRIERS,
    },
  });
}));

router.get('/admin/orders/:code', requirePageSection('orders'), asyncHandler(async (req, res, next) => {

  const adminOrderService = require('../../services/adminOrderService');
  const order = await adminOrderService.getOrderByCode(req.params.code);
  if (!order) {
    return res.status(404).render('error', {
      title: 'Lỗi 404',
      statusCode: 404,
      message: 'Đơn hàng không tồn tại',
    });
  }

  const flash = getFlash(req);
  res.set('Cache-Control', 'no-store');
  return res.render('pages/admin-order-detail', {
    title: `Đơn hàng ${order.code}`,
    flash,
    locals: {
      order,
      flash,
      shippingCarriers: SHIPPING_CARRIERS,
    },
  });
}));

router.get('/admin/returns', requirePageSection('orders'), (req, res) => {
  const params = new URLSearchParams();
  params.set('status', 'returns');
  const q = typeof req.query.q === 'string' ? req.query.q.trim() : '';
  const status = typeof req.query.status === 'string' ? req.query.status.trim() : '';
  const page = typeof req.query.page === 'string' ? req.query.page.trim() : '';
  if (q) params.set('q', q.slice(0, 100));
  if (status) params.set('returnStatus', status);
  if (page) params.set('page', page);
  return res.redirect(302, `/admin/orders?${params.toString()}`);
});

router.get('/admin/returns/:code', requirePageSection('orders'), (req, res) => {
  const code = String(req.params.code || '').trim();
  return res.redirect(302, `/admin/orders/${encodeURIComponent(code)}#return`);
});

router.get('/admin/users', (req, res) =>
  res.redirect(301, '/admin/accounts?tab=customers'),
);

router.get(
  '/admin/accounts',
  requirePageSection('accounts'),
  asyncHandler(async (req, res) => {
    const currentUser = res.locals.currentUser;
    const adminUserService = require('../../services/adminUserService');
    const permissionService = require('../../services/permissionService');

    const requestedTab = typeof req.query.tab === 'string' ? req.query.tab.trim() : 'customers';
    const allowedTabs = ['customers', 'staff', 'blocked', 'deleted', 'roles'];
    const tab = allowedTabs.includes(requestedTab) ? requestedTab : 'customers';
    if (tab === 'roles' && currentUser.role !== 'admin') {
      return res.status(403).render('error', { title: 'Lỗi 403', statusCode: 403, message: 'Bạn không có quyền truy cập trang này.' });
    }

    const parsePositive = (value, fallback) => {
      const parsed = parseInt(value, 10);
      return Number.isInteger(parsed) && parsed > 0 ? parsed : fallback;
    };
    const page = parsePositive(req.query.page, 1);
    const limit = Math.min(100, parsePositive(req.query.limit, 20));
    const q = typeof req.query.q === 'string' ? req.query.q.trim().slice(0, 100) : '';

    const [counts, listData, roleMatrix] = await Promise.all([
      adminUserService.getUserCounts(),
      tab !== 'roles' ? adminUserService.listUsers({ tab, page: String(page), limit: String(limit), q }) : Promise.resolve({ items: [], pagination: { page: 1, limit, total: 0, totalPages: 0, itemCount: 0 } }),
      tab === 'roles' ? permissionService.getMatrix() : Promise.resolve(null),
    ]);

    const flash = getFlash(req);
    res.set('Cache-Control', 'no-store');
    return res.render('pages/admin-accounts', {
      title: 'Quản lý tài khoản',
      flash,
      locals: {
        tab,
        q,
        counts,
        users: listData.items,
        pagination: listData.pagination,
        roleMatrix,
        currentUserId: currentUser.id,
        currentUserRole: currentUser.role,
        canManage: currentUser.role === 'admin',
        canSetStatus: can(currentUser.role, 'accounts.staff', 'toggleStatus') || currentUser.role === 'admin',
        flash,
      },
    });
  }),
);

router.get(
  '/admin/inbox',
  requirePageSection('chat'),
  asyncHandler(async (req, res) => {
    const chatService = require('../../services/chatService');
    const flash = getFlash(req);
    const data = await chatService.listConversations({ status: req.query.status || '', q: req.query.q || '' });
    res.set('Cache-Control', 'no-store');
    return res.render('pages/admin-inbox', {
      title: 'Hộp thư hỗ trợ',
      flash,
      locals: { ...data, status: req.query.status || '', q: req.query.q || '', flash },
    });
  }),
);

router.get(
  '/admin/notifications',
  requirePageSection('notifications'),
  asyncHandler(async (req, res) => {
    const notificationService = require('../../services/notificationService');
    const user = res.locals.currentUser;
    const requestedGroup = notificationService.normalizeGroup(req.query.group);
    const unreadGroups = await notificationService.countUnreadGroups(user.id || user._id);
    const group = requestedGroup || (unreadGroups.messages > 0 ? 'messages' : 'orders');
    const data = await notificationService.listForUser({
      userId: user.id || user._id,
      group,
      unreadOnly: String(req.query.unread || '') === '1',
      limit: 20,
    });
    const flash = getFlash(req);
    res.set('Cache-Control', 'no-store');
    return res.render('pages/admin-notifications', {
      title: 'Thông báo',
      flash,
      locals: { items: data.items, nextCursor: data.nextCursor, group, unreadGroups, flash },
    });
  }),
);


router.get('/admin/reports', requirePageSection('reports'), asyncHandler(async (req, res) => {
  res.render('pages/admin-reports', { title: 'Báo cáo doanh thu', flash: getFlash(req), locals: { flash: getFlash(req) } });
}));

module.exports = router;
