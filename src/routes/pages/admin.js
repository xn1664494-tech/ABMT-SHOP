const express = require('express');
const asyncHandler = require('../../utils/asyncHandler');
const Order = require('../../model/Order');
const Product = require('../../model/Products');
const Category = require('../../model/Category');
const { getFlash } = require('../../utils/flash');
const orderStatus = require('../../utils/orderStatus');
const adminLocals = require('../../middleware/adminLocals');
const { buildLoginRedirect } = require('./_helpers');
const mongoose = require('mongoose');

const { canAccessSection, can } = require('../../config/permissions');

const requirePageSection = (section) => (req, res, next) => {
  const user = res.locals.currentUser;
  if (!user) {
    return res.redirect(302, buildLoginRedirect(req, '/admin'));
  }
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
  const lowStockCount = Array.isArray(stats && stats.lowStockProducts) ? stats.lowStockProducts.length : 0;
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
    donut: donutChart
      ? {
          labels: Array.isArray(donutChart.labels) ? donutChart.labels : [],
          data: Array.isArray(donutChart.data) ? donutChart.data : [],
        }
      : totalProducts > 0
        ? {
            labels: ['Sắp hết hàng', 'Còn hàng'],
            data: [lowStockCount, Math.max(0, totalProducts - lowStockCount)],
          }
        : { labels: [], data: [] },
  };

  res.set('Cache-Control', 'no-store');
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
    // approximate: has at least one variant with stock > 0 and <= threshold? tricky; simpler approach below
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
  res.render('pages/admin-inventory', {
    title: 'Quản lý tồn kho',
    flash: getFlash(req),
    locals: { categories, flash: getFlash(req), LOW_STOCK_THRESHOLD: 5 },
  });
}));

router.get('/admin/inventory/export.csv', requirePageSection('products'), asyncHandler(async (req, res, next) => {
  const inventoryService = require('../../services/inventoryService');
  const data = await inventoryService.listInventory({ ...req.query, page: 1, limit: 10000, onlyActive: req.query.onlyActive || 'false' });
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
  const statusValues = orderStatus.ORDER_STATUSES;
  const requestedStatus = typeof req.query.status === 'string' ? req.query.status : 'all';
  const activeStatus =
    requestedStatus === 'all' || statusValues.includes(requestedStatus)
      ? requestedStatus
      : 'all';
  const q = typeof req.query.q === 'string' ? req.query.q.trim().slice(0, 100) : '';

  const [data, counts] = await Promise.all([
    adminOrderService.listOrders({ ...req.query, status: activeStatus, q }),
    Promise.all(statusValues.map((status) => Order.countDocuments({ status }))),
  ]);

  const statusTabs = [
    {
      value: 'all',
      label: 'Tất cả',
      count: counts.reduce((sum, count) => sum + (Number(count) || 0), 0),
      isActive: activeStatus === 'all',
    },
    ...statusValues.map((status, index) => ({
      value: status,
      // Chip lọc dùng nhãn ngắn; nhãn đầy đủ vẫn hiển thị trên badge.
      label:
        status === 'return_requested'
          ? 'Hoàn trả'
          : status === 'returned'
            ? 'Đã hoàn trả'
            : orderStatus.getStatusLabel(status),
      count: Number(counts[index]) || 0,
      isActive: activeStatus === status,
    })),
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
      activeStatus,
      q,
      flash,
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
    },
  });
}));

router.get('/admin/returns', requirePageSection('orders'), asyncHandler(async (req, res, next) => {
  const Order = require('../../model/Order');
  const orderPresentation = require('../../utils/orderPresentation');
  const { normalizeReturnStatus, RETURN_STATUS_LABELS } = require('../../utils/orderStatus');
  const q = typeof req.query.q === 'string' ? req.query.q.trim().slice(0, 100) : '';
  const status = typeof req.query.status === 'string' ? req.query.status : '';
  const page = Math.max(1, parseInt(req.query.page, 10) || 1);
  const limit = 20;

  const filter = { returnRequest: { $ne: null } };
  if (status && Object.prototype.hasOwnProperty.call(RETURN_STATUS_LABELS, status)) {
    filter['returnRequest.status'] = status;
  }
  if (q) {
    const escaped = q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const pattern = new RegExp(escaped, 'i');
    filter.$or = [{ code: pattern }, { 'shippingAddress.phone': pattern }, { 'shippingAddress.fullName': pattern }];
  }

  const [items, total, allWithReturn] = await Promise.all([
    Order.find(filter).sort({ updatedAt: -1 }).skip((page - 1) * limit).limit(limit).lean(),
    Order.countDocuments(filter),
    Order.find({ returnRequest: { $ne: null } }).select('returnRequest').lean(),
  ]);

  const counts = {};
  Object.keys(RETURN_STATUS_LABELS).forEach((k) => { counts[k] = 0; });
  allWithReturn.forEach((order) => {
    const key = normalizeReturnStatus(order);
    if (key && Object.prototype.hasOwnProperty.call(counts, key)) counts[key] += 1;
  });

  const rows = items.map((order) => {
    const rr = order.returnRequest || {};
    const returnStatus = normalizeReturnStatus(order) || rr.status || 'pending';
    return {
      code: order.code,
      customerName: (order.shippingAddress && order.shippingAddress.fullName) || 'Khách hàng',
      phone: (order.shippingAddress && order.shippingAddress.phone) || '',
      reasonCode: rr.reasonCode || '',
      reason: rr.reason || '',
      method: rr.method || '',
      shipDeadlineAt: rr.shipDeadlineAt || null,
      shipDeadlineLabel: orderPresentation.formatDate(rr.shipDeadlineAt),
      returnStatus,
      returnStatusLabel: RETURN_STATUS_LABELS[returnStatus] || returnStatus,
      totalLabel: orderPresentation.formatCurrency(order.total),
      itemsCount: (order.items || []).reduce((s, i) => s + (Number(i.qty) || 0), 0),
      firstItem: (order.items && order.items[0]) ? { name: order.items[0].name || 'Sản phẩm', image: order.items[0].image || '' } : null,
    };
  });

  const tabs = [
    { value: '', label: 'Tất cả', count: allWithReturn.length, isActive: !status },
    { value: 'pending', label: 'Chờ duyệt', count: counts.pending || 0, isActive: status === 'pending' },
    { value: 'approved', label: 'Chờ khách gửi hàng', count: counts.approved || 0, isActive: status === 'approved' },
    { value: 'shipping_back', label: 'Đang hoàn hàng', count: counts.shipping_back || 0, isActive: status === 'shipping_back' },
    { value: 'received', label: 'Chờ kiểm tra', count: counts.received || 0, isActive: status === 'received' },
    { value: 'refunded', label: 'Hoàn tất', count: counts.refunded || 0, isActive: status === 'refunded' },
    { value: 'rejected', label: 'Từ chối/Hủy/Quá hạn', count: (counts.rejected || 0) + (counts.cancelled || 0) + (counts.expired || 0), isActive: status === 'rejected' },
  ];

  const flash = getFlash(req);
  res.set('Cache-Control', 'no-store');
  return res.render('pages/admin-returns', {
    title: 'Quản lý hoàn trả',
    flash,
    locals: {
      items: rows,
      counts,
      tabs,
      activeStatus: status,
      q,
      pagination: { page, limit, total, totalPages: Math.ceil(total / limit) || 1 },
      flash,
    },
  });
}));

router.get('/admin/returns/:code', requirePageSection('orders'), asyncHandler(async (req, res, next) => {
  const Order = require('../../model/Order');
  const orderPresentation = require('../../utils/orderPresentation');
  const { normalizeReturnStatus, RETURN_STATUS_LABELS } = require('../../utils/orderStatus');
  const order = await Order.findOne({ code: String(req.params.code).toUpperCase() }).populate('user', 'name email').lean();
  if (!order || !order.returnRequest) {
    return res.status(404).render('error', {
      title: 'Lỗi 404',
      statusCode: 404,
      message: 'Không tìm thấy yêu cầu hoàn trả',
    });
  }
  const rr = order.returnRequest || {};
  const returnStatus = normalizeReturnStatus(order) || rr.status || 'pending';
  const address = order.shippingAddress || {};
  const returnData = {
    code: order.code,
    orderId: String(order._id),
    status: returnStatus,
    statusLabel: RETURN_STATUS_LABELS[returnStatus] || returnStatus,
    reasonCode: rr.reasonCode || '',
    reasonLabel: orderStatus.RETURN_REASON_LABELS[rr.reasonCode] || 'Lý do khác',
    reason: rr.reason || '',
    images: Array.isArray(rr.images) ? rr.images : [],
    method: rr.method || '',
    pickup: rr.pickup || null,
    dropoff: rr.dropoff || null,
    shipDeadlineAt: rr.shipDeadlineAt || null,
    shipDeadlineLabel: orderPresentation.formatDate(rr.shipDeadlineAt),
    requestedAtLabel: orderPresentation.formatDate(rr.requestedAt),
    receivedAtLabel: orderPresentation.formatDate(rr.receivedAt),
    resolvedAtLabel: orderPresentation.formatDate(rr.resolvedAt),
    inspection: rr.inspection || null,
    refund: rr.refund || null,
    timeline: Array.isArray(rr.timeline) ? rr.timeline.map((t) => ({
      status: t.status,
      label: RETURN_STATUS_LABELS[t.status] || t.status,
      atLabel: orderPresentation.formatDate(t.at),
      note: t.note || '',
    })) : [],
    totalLabel: orderPresentation.formatCurrency(order.total),
    customer: {
      name: (order.user && order.user.name) || address.fullName || 'Khách hàng',
      email: (order.user && order.user.email) || '',
      phone: address.phone || '',
    },
    shippingAddress: [address.detail, address.ward, address.district, address.province].filter(Boolean).join(', '),
    items: (order.items || []).map((item) => ({
      name: item.name || 'Sản phẩm',
      image: item.image || '',
      sku: item.sku || '',
      qty: Number(item.qty) || 0,
      unitPriceLabel: orderPresentation.formatCurrency(item.unitPrice),
      lineTotalLabel: orderPresentation.formatCurrency(item.lineTotal),
    })),
  };
  const flash = getFlash(req);
  res.set('Cache-Control', 'no-store');
  return res.render('pages/admin-return-detail', {
    title: `Hoàn trả ${order.code}`,
    flash,
    locals: { returnData, flash },
  });
}));

router.get('/admin/users', (req, res) =>
  res.redirect(301, '/admin/accounts?tab=customers'),
);

router.get(
  '/admin/accounts',
  requirePageSection('accounts'),
  asyncHandler(async (req, res, next) => {
  const currentUser = res.locals.currentUser;
  const canViewCustomers = canAccessSection(currentUser.role, 'accounts.customers');
  const canViewStaff = canAccessSection(currentUser.role, 'accounts.staff');

  const requestedTab = typeof req.query.tab === 'string' ? req.query.tab : '';
  const tab = requestedTab === 'staff' && canViewStaff
    ? 'staff'
    : requestedTab === 'customers' && canViewCustomers
      ? 'customers'
      : canViewCustomers
        ? 'customers'
        : 'staff';

  const parsePositive = (value, fallback) => {
    const parsed = parseInt(value, 10);
    return Number.isInteger(parsed) && parsed > 0 ? parsed : fallback;
  };
  const page = parsePositive(req.query.page, 1);
  const limit = Math.min(100, parsePositive(req.query.limit, 20));
  const q = typeof req.query.q === 'string' ? req.query.q.trim().slice(0, 100) : '';
  const roleFilter = typeof req.query.role === 'string' ? req.query.role.trim() : '';

  const adminUserService = require('../../services/adminUserService');
  const listQuery = { page: String(page), limit: String(limit), q };
  if (tab === 'customers') {
    listQuery.role = 'customer';
  } else {
    listQuery.roles = ['admin', 'hr', 'pr'].includes(roleFilter)
      ? [roleFilter]
      : ['admin', 'hr', 'pr'];
  }

  const data = await adminUserService.listUsers(listQuery);
  const flash = getFlash(req);
  res.set('Cache-Control', 'no-store');

  return res.render('pages/admin-accounts', {
    title: tab === 'staff' ? 'Quản lý nhân sự' : 'Quản lý khách hàng',
    flash,
    locals: {
      tab,
      canViewCustomers,
      canViewStaff,
      users: data.items,
      pagination: data.pagination,
      q,
      roleFilter,
      currentUserId: currentUser.id,
      canEditRoles: currentUser.role === 'admin',
      canCreateStaff: currentUser.role === 'admin',
      canSetStatus: can(currentUser.role, 'accounts.staff', 'toggleStatus'),
      flash,
    },
  });
}),
);

module.exports = router;
