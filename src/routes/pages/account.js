const express = require('express');
const fs = require('fs');
const path = require('path');
const asyncHandler = require('../../utils/asyncHandler');
const User = require('../../model/User');
const Order = require('../../model/Order');
const Product = require('../../model/Products');
const orderStatus = require('../../utils/orderStatus');
const notificationService = require('../../services/notificationService');
const { maskPhone } = require('../../utils/maskPhone');
const { getFlash } = require('../../utils/flash');
const { getAutoCompleteDays } = require('../../jobs/autoCompleteOrders');
const {
  ORDER_STATUS_KEYS,
  buildOrderSummary,
  queryValue,
  escapeRegex,
  countOrdersByStatus,
  buildOrderDetail,
  buildLoginRedirect,
  isSafeNext,
} = require('./_helpers');

const router = express.Router();

// Trang tài khoản của tôi (đích mặc định sau khi đăng nhập)
router.get('/account', asyncHandler(async (req, res, next) => {
  if (!res.locals.currentUser) {
    return res.redirect(302, buildLoginRedirect(req, '/account'));
  }

  const user = await User.findById(res.locals.currentUser.id)
    .select('-password -resetPasswordTokenHash -resetPasswordExpires')
    .lean();

  if (!user || user.isDeleted || user.status !== 'active') {
    return res.redirect(302, buildLoginRedirect(req, '/account'));
  }

  const tabQuery = queryValue(req, 'tab');
  const tab = ['overview', 'orders', 'addresses', 'profile', 'notifications'].includes(tabQuery)
    ? tabQuery
    : 'overview';

  const statusQuery = queryValue(req, 'status');
  const status = ORDER_STATUS_KEYS.includes(statusQuery) ? statusQuery : '';
  const keyword = queryValue(req, 'q').trim();

  let page = parseInt(queryValue(req, 'page'), 10);
  if (!Number.isFinite(page) || page < 1) page = 1;

  const counts = await countOrdersByStatus(user._id);
  const totalOrders = ORDER_STATUS_KEYS.reduce(
    (sum, key) => sum + (Number(counts[key]) || 0),
    0
  );
  const processingCount = (Number(counts.pending) || 0)
    + (Number(counts.confirmed) || 0)
    + (Number(counts.shipping) || 0);

  let orders = [];
  let pagination = null;
  let recentOrders = [];
  let notifications = [];
  let notificationNextCursor = '';

  if (tab === 'orders') {
    const filter = { user: user._id };
    if (status) filter.status = status;
    if (keyword) {
      const regex = new RegExp(escapeRegex(keyword), 'i');
      filter.$or = [{ code: regex }, { 'items.name': regex }];
    }

    const perPage = 10;
    const total = await Order.countDocuments(filter);
    const totalPages = Math.max(1, Math.ceil(total / perPage));
    if (page > totalPages) page = totalPages;

    const rawOrders = await Order.find(filter)
      .sort({ createdAt: -1 })
      .skip((page - 1) * perPage)
      .limit(perPage)
      .lean();

    orders = rawOrders.map((order) => {
      const currentStatus = order.status || 'pending';
      return {
        ...order,
        ...buildOrderSummary(order, user.role || 'customer', true),
        statusLabel: orderStatus.getStatusLabel(currentStatus),
        statusClass: orderStatus.getStatusClass(currentStatus),
        canConfirmReceived: currentStatus === 'delivered',
      };
    });

    pagination = { page, perPage, total, totalPages };
  } else if (tab === 'overview') {
    recentOrders = await Order.find({ user: user._id })
      .sort({ createdAt: -1 })
      .limit(3)
      .lean();
  } else if (tab === 'notifications') {
    try {
      const data = await notificationService.listForUser({
        userId: user._id,
        limit: 20,
      });
      notifications = Array.isArray(data.items) ? data.items : [];
      notificationNextCursor = data.nextCursor || '';
    } catch (error) {
      notifications = [];
      notificationNextCursor = '';
    }
  }

  const addresses = Array.isArray(user.addresses) ? user.addresses : [];
  const defaultAddress = addresses.find((addr) => addr && addr.isDefault) || addresses[0] || null;

  res.set('Cache-Control', 'no-store');
  res.render('pages/account', {
    user: {
      ...user,
      phoneMasked: maskPhone(user.phone || null),
      phoneVerified: Boolean(user.phoneVerified),
    },
    title: 'Tài khoản của tôi',
    orders,
    recentOrders,
    notifications,
    notificationNextCursor,
    counts,
    totalOrders,
    processingCount,
    addresses,
    defaultAddress,
    tab,
    status,
    q: keyword,
    pagination,
    statusLabels: orderStatus.ORDER_STATUS_LABELS,
    shortLabels: orderStatus.ORDER_STATUS_SHORT_LABELS,
    tabLabels: {
      ...orderStatus.ORDER_STATUS_SHORT_LABELS,
      delivered: 'Đã giao',
      return_requested: 'Hoàn trả',
      returned: 'Hoàn trả',
    },
    statusOrder: orderStatus.ORDER_STATUSES,
    autoCompleteDays: getAutoCompleteDays(),
    phoneVerifyOpen: queryValue(req, 'verify') === '1',
    phoneVerifyNext: isSafeNext(queryValue(req, 'next')) ? queryValue(req, 'next') : '',
  });
}));

// Chi tiết đơn hàng — chỉ chủ đơn được xem
router.get('/account/orders/:code', asyncHandler(async (req, res, next) => {
  if (!res.locals.currentUser) {
    return res.redirect(302, buildLoginRedirect(req, '/account'));
  }

  const code = String(req.params.code || '').trim().toUpperCase();
  let order = code
    ? await Order.findOne({ code, user: res.locals.currentUser.id }).lean()
    : null;

  if (order && order.returnRequest && order.returnRequest.status === 'approved') {
    try {
      const ReturnService = require('../../services/ReturnService');
      order = await ReturnService.applyLazyExpiry(order);
    } catch (error) {
      // Lazy expiry không được làm hỏng trang chi tiết đơn.
    }
  }

  if (!order) {
    return res.status(404).render('error', {
      title: 'Không tìm thấy đơn hàng',
      statusCode: 404,
      message: 'Đơn hàng không tồn tại hoặc bạn không có quyền xem.',
    });
  }

  const detail = buildOrderDetail(order, res.locals.currentUser.role, true);
  const productIds = [...new Set((order.items || []).map((item) => String(item.product)))];
  if (Product && typeof Product.find === 'function' && productIds.length) {
    try {
      const products = await Product.find({ _id: { $in: productIds } }).select('slug images').lean();
      const byId = new Map(products.map((p) => [String(p._id), p]));
      detail.items.forEach((item, index) => {
        const source = (order.items || [])[index];
        const p = source ? byId.get(String(source.product)) : null;
        item.productSlug = p ? (p.slug || '') : '';
        const currentImg = typeof item.image === 'string' ? item.image.trim() : '';
        const isPlaceholder = !currentImg || currentImg.includes('cdn.example.com') || currentImg.includes('/images/placeholder/');
        const localMissing = currentImg.startsWith('/') && !fs.existsSync(path.join(__dirname, '..', '..', 'public', currentImg.replace(/^\/+/, '')));
        if ((isPlaceholder || localMissing) && p && Array.isArray(p.images) && p.images[0]) {
          item.image = p.images[0];
        }
      });
    } catch (error) {
      // Product model bị fake trong test: giữ link trống, không ảnh hưởng chi tiết đơn.
    }
  }

  res.set('Cache-Control', 'no-store');
  res.render('pages/order-detail', {
    title: 'Đơn hàng ' + order.code,
    flash: getFlash(req),
    locals: {
      order: detail,
      returnConfig: {
        shipDeadlineDays: Order.RETURN_SHIP_DEADLINE_DAYS || 3,
        carriers: Order.RETURN_CARRIERS || [],
      },
      isOwner: true,
      isAdmin: res.locals.currentUser.role === 'admin',
      autoCompleteDays: getAutoCompleteDays(),
      flash: getFlash(req),
      currentUser: res.locals.currentUser,
    },
  });
}));

// Trang yêu cầu hoàn trả (Shopee-style) — chỉ chủ đơn và còn trong thời hạn.
router.get('/account/orders/:code/return', asyncHandler(async (req, res, next) => {
  if (!res.locals.currentUser) {
    return res.redirect(302, buildLoginRedirect(req, '/account'));
  }

  const code = String(req.params.code || '').trim().toUpperCase();
  let order = code
    ? await Order.findOne({ code, user: res.locals.currentUser.id }).lean()
    : null;

  if (order && order.returnRequest && order.returnRequest.status === 'approved') {
    try {
      const ReturnService = require('../../services/ReturnService');
      order = await ReturnService.applyLazyExpiry(order);
    } catch (error) {
      // Bỏ qua lỗi lazy expiry, vẫn hiển thị theo dữ liệu hiện có.
    }
  }

  if (!order) {
    return res.status(404).render('error', {
      title: 'Không tìm thấy đơn hàng',
      statusCode: 404,
      message: 'Đơn hàng không tồn tại hoặc bạn không có quyền xem.',
    });
  }

  const detail = buildOrderDetail(order, res.locals.currentUser.role, true);
  if (!detail.canReturn) {
    return res.redirect(302, '/account/orders/' + encodeURIComponent(order.code));
  }

  const reasonCodes = Array.isArray(Order.RETURN_REASON_CODES)
    ? Order.RETURN_REASON_CODES
    : ['defective', 'wrong_size', 'wrong_item', 'not_as_described', 'missing_item', 'other'];

  const maxBytes = Number(process.env.RETURN_IMAGE_MAX_BYTES) || 5 * 1024 * 1024;

  res.set('Cache-Control', 'no-store');
  return res.render('pages/order-return', {
    title: 'Yêu cầu hoàn trả ' + order.code,
    flash: getFlash(req),
    locals: {
      order: detail,
      returnReasons: reasonCodes.map((reasonCode) => ({
        code: reasonCode,
        label: orderStatus.RETURN_REASON_LABELS[reasonCode] || reasonCode,
      })),
      maxImages: Number(Order.RETURN_IMAGE_MAX) || 6,
      maxBytes,
      flash: getFlash(req),
      currentUser: res.locals.currentUser,
    },
  });
}));

router.get('/profile', asyncHandler(async (req, res, next) => {
  if (!res.locals.currentUser) {
    return res.redirect(302, buildLoginRedirect(req, '/profile'));
  }

  const current = res.locals.currentUser;
  const fullUser = await User.findById(current.id)
    .select('name email role addresses phone phoneVerified phoneVerifiedAt createdAt')
    .lean();

  const user = {
    id: current.id,
    name: (fullUser && fullUser.name) || current.name || '',
    email: (fullUser && fullUser.email) || '',
    role: (fullUser && fullUser.role) || current.role || 'customer',
    addresses: (fullUser && Array.isArray(fullUser.addresses)) ? fullUser.addresses : [],
    phone: (fullUser && fullUser.phone) || current.phone || '',
    phoneVerified: Boolean((fullUser && fullUser.phoneVerified) || current.phoneVerified),
    phoneMasked: maskPhone((fullUser && fullUser.phone) || current.phone || null),
    createdAt: (fullUser && fullUser.createdAt) || null,
  };

  res.set('Cache-Control', 'no-store');
  res.render('pages/profile', {
    title: 'Hồ sơ của tôi',
    user,
    tab: 'profile',
    phoneVerifyOpen: queryValue(req, 'verify') === '1',
    phoneVerifyNext: isSafeNext(queryValue(req, 'next')) ? queryValue(req, 'next') : '',
  });
}));

const addressRouter = express.Router();

// Trang thêm địa chỉ mới (HTML) - yêu cầu đăng nhập
addressRouter.get('/address/new', asyncHandler(async (req, res, next) => {
  if (!res.locals.currentUser) {
    return res.redirect(302, buildLoginRedirect(req, '/address/new'));
  }

  res.render('pages/address-new', {
    title: 'Thêm địa chỉ mới',
  });
}));

router.addressRouter = addressRouter;

module.exports = router;
