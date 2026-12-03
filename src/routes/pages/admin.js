const express = require('express');
const asyncHandler = require('../../utils/asyncHandler');
const Order = require('../../model/Order');
const { getFlash } = require('../../utils/flash');
const orderStatus = require('../../utils/orderStatus');
const adminLocals = require('../../middleware/adminLocals');
const { buildLoginRedirect } = require('./_helpers');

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
router.get('/admin/products/new', requirePageSection('products'), asyncHandler(async (req, res, next) => {

  const Category = require('../../model/Category');
  const categories = await Category.find({ isDeleted: false }).sort({ name: 1 }).lean();

  res.render('pages/admin-product-form', {
    title: 'Thêm sản phẩm',
    locals: {
      categories,
      colors: ['Đen', 'Trắng', 'Xanh', 'Đỏ', 'Xanh dương', 'Hồng', 'Tím', 'Nâu'],
    },
  });
}));

// Trang sửa sản phẩm admin: dùng lại form thêm sản phẩm với dữ liệu hiện có.
router.get('/admin/products/:id/edit', requirePageSection('products'), asyncHandler(async (req, res) => {
  const mongoose = require('mongoose');
  if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
    return res.status(400).render('error', {
      title: 'Lỗi 400',
      statusCode: 400,
      message: 'Id sản phẩm không hợp lệ',
    });
  }

  const Category = require('../../model/Category');
  const Product = require('../../model/Products');
  const [categories, product] = await Promise.all([
    Category.find({ isDeleted: false }).sort({ name: 1 }).lean(),
    Product.findOne({ _id: req.params.id, isDeleted: false }).lean(),
  ]);

  if (!product) {
    return res.status(404).render('error', {
      title: 'Lỗi 404',
      statusCode: 404,
      message: 'Sản phẩm không tồn tại',
    });
  }

  res.set('Cache-Control', 'no-store');
  return res.render('pages/admin-product-form', {
    title: 'Sửa sản phẩm',
    locals: {
      categories,
      colors: ['Đen', 'Trắng', 'Xanh', 'Đỏ', 'Xanh dương', 'Hồng', 'Tím', 'Nâu'],
      product,
    },
  });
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
