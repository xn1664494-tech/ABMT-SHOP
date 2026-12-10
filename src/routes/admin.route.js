const express = require('express');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const multer = require('multer');
const mongoose = require('mongoose');
const { authenticate, authorize } = require('../middleware/authenticate');
const requireSection = require('../middleware/requireSection');
const { csrfProtection } = require('../middleware/csrf');
const validate = require('../middleware/validate');
const asyncHandler = require('../utils/asyncHandler');
const { getStats } = require('../services/adminService');
const {
  getDashboard,
  getRevenueSeries,
  getTopCategories,
  getLowStockVariants,
} = require('../services/dashboardService');
const { dashboardQuerySchema } = require('../validators/dashboardValidator');
const AdminUserController = require('../controllers/adminUserController');
const AdminOrderController = require('../controllers/adminOrderController');
const { adminListUnlockRequests, adminReviewUnlockRequest } = require('../controllers/unlockRequestController');
const { unlockReviewSchema } = require('../validators/unlockRequestValidator');
const Product = require('../model/Products');
const ErrorResponse = require('../utils/appError');
const {
  AUDIT_ACTIONS,
  TARGET_TYPES,
  buildAuditEvent,
  publishAuditEvent,
} = require('../services/auditEvent');
const inventoryService = require('../services/inventoryService');
const {
  listUsersQuerySchema,
  userDetailQuerySchema,
  updateUserRoleSchema,
  createStaffSchema,
  createUserSchema,
  updateUserSchema,
  updatePermissionsMatrixSchema,
  verifyAdminPasswordSchema,
  setAdminUserPasswordSchema,
} = require('../validators/adminUserValidator');
const { updateUserStatusSchema } = require('../validators/adminUserStatusValidator');
const { adminPasswordLimiter } = require('../middleware/rateLimiters');
const {
  updateOrderStatusSchema,
  confirmOrderSchema,
  shipOrderSchema,
  cancelOrderSchema,
  simulateDeliverySchema,
  returnOrderSchema,
  adminReturnProcessSchema,
} = require('../validators/adminOrderValidator');
const {
  SHIPPING_CARRIERS,
  isKnownCarrier,
  normalizeCarrierName,
  generateUniqueTrackingCode,
} = require('../config/shippingCarriers');
const AuditLogController = require('../controllers/auditLogController');
const { auditLogsQuerySchema } = require('../validators/auditLogValidator');

const router = express.Router();

/**
 * POST /api/admin/products/images - Tải ảnh sản phẩm từ máy (form thêm/sửa sản phẩm).
 * Chỉ nhận JPG/PNG/WebP, tối đa 5MB mỗi ảnh và 6 ảnh mỗi lần; lưu vào
 * src/public/uploads/products/ với tên ngẫu nhiên, trả về mảng URL /uploads/products/...
 */
const PRODUCT_IMAGE_DIR = path.join(__dirname, '..', 'public', 'uploads', 'products');
const PRODUCT_IMAGE_PREFIX = '/uploads/products';
const PRODUCT_IMAGE_MAX_BYTES = 5 * 1024 * 1024;
const PRODUCT_IMAGE_MAX_FILES = 6;
const PRODUCT_IMAGE_EXT_BY_MIME = {
  'image/jpeg': '.jpg',
  'image/png': '.png',
  'image/webp': '.webp',
};

function ensureProductImageDir() {
  fs.mkdirSync(PRODUCT_IMAGE_DIR, { recursive: true });
}

function unlinkProductImage(file) {
  try {
    if (file && file.path && fs.existsSync(file.path)) fs.unlinkSync(file.path);
  } catch (error) {
    // best effort
  }
}

const productImageUpload = multer({
  storage: multer.diskStorage({
    destination(req, file, cb) {
      try {
        ensureProductImageDir();
        cb(null, PRODUCT_IMAGE_DIR);
      } catch (error) {
        cb(error);
      }
    },
    filename(req, file, cb) {
      const ext = PRODUCT_IMAGE_EXT_BY_MIME[String(file.mimetype || '').toLowerCase()] || '.jpg';
      cb(null, `${Date.now()}-${crypto.randomBytes(12).toString('hex')}${ext}`);
    },
  }),
  fileFilter(req, file, cb) {
    const mime = String(file.mimetype || '').toLowerCase();
    if (!PRODUCT_IMAGE_EXT_BY_MIME[mime]) {
      return cb(new ErrorResponse('Chỉ chấp nhận ảnh JPG, PNG hoặc WebP', 400));
    }
    return cb(null, true);
  },
  limits: {
    fileSize: PRODUCT_IMAGE_MAX_BYTES,
    files: PRODUCT_IMAGE_MAX_FILES,
  },
});

function productImageMagicMatches(filePath, mime) {
  let fd;
  try {
    fd = fs.openSync(filePath, 'r');
    const buf = Buffer.alloc(16);
    const bytesRead = fs.readSync(fd, buf, 0, 16, 0);
    const head = buf.subarray(0, bytesRead);
    if (mime === 'image/jpeg') return head.length >= 3 && head[0] === 0xff && head[1] === 0xd8 && head[2] === 0xff;
    if (mime === 'image/png') {
      const signature = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
      return head.length >= signature.length && signature.every((byte, index) => head[index] === byte);
    }
    if (mime === 'image/webp') {
      return head.length >= 12
        && head.subarray(0, 4).toString('ascii') === 'RIFF'
        && head.subarray(8, 12).toString('ascii') === 'WEBP';
    }
    return false;
  } catch (error) {
    return false;
  } finally {
    if (fd !== undefined) {
      try { fs.closeSync(fd); } catch (error) { /* ignore */ }
    }
  }
}

function uploadProductImages(req, res, next) {
  productImageUpload.array('images', PRODUCT_IMAGE_MAX_FILES)(req, res, (error) => {
    const files = Array.isArray(req.files) ? req.files : [];
    if (!error) return next();

    files.forEach(unlinkProductImage);

    if (error.code === 'LIMIT_FILE_SIZE') {
      return next(new ErrorResponse('Ảnh vượt quá dung lượng cho phép (tối đa 5MB mỗi ảnh)', 400));
    }
    if (error.code === 'LIMIT_FILE_COUNT' || error.code === 'LIMIT_UNEXPECTED_FILE') {
      return next(new ErrorResponse('Tối đa 6 ảnh mỗi lần tải lên', 400));
    }
    if (error instanceof ErrorResponse) return next(error);
    return next(new ErrorResponse('Không tải được ảnh lên. Vui lòng thử lại.', 400));
  });
}

router.post(
  '/products/images',
  authenticate,
  requireSection('products'),
  csrfProtection,
  uploadProductImages,
  asyncHandler(async (req, res) => {
    const rawFiles = Array.isArray(req.files) ? req.files : [];
    rawFiles.forEach((file) => {
      if (!file || !file.originalname || Number(file.size) === 0) unlinkProductImage(file);
    });
    const files = rawFiles.filter(
      (file) => file && file.originalname && Number(file.size) > 0,
    );
    if (!files.length) {
      throw new ErrorResponse('Vui lòng chọn ít nhất một ảnh để tải lên', 400);
    }

    const urls = [];
    try {
      for (const file of files) {
        const mime = String(file.mimetype || '').toLowerCase();
        if (!productImageMagicMatches(file.path, mime)) {
          throw new ErrorResponse('Ảnh không đúng định dạng JPG, PNG hoặc WebP', 400);
        }
        urls.push(`${PRODUCT_IMAGE_PREFIX}/${path.basename(file.path)}`);
      }
    } catch (error) {
      files.forEach(unlinkProductImage);
      throw error;
    }

    return res.status(201).json({ success: true, data: { images: urls } });
  }),
);

/**
 * GET /api/admin/access-check
 */
router.get('/access-check', authenticate, authorize('admin'), (req, res) =>
  res.status(200).json({
    success: true,
    data: {
      authorized: true,
      role: req.user.role,
      user: {
        id: String(req.user._id || req.user.id),
        role: req.user.role,
      },
    },
  }),
);

/**
 * GET /api/admin/stats - Thống kê dashboard admin
 */
router.get(
  '/stats',
  authenticate,
  requireSection('dashboard'),
  asyncHandler(async (req, res) => {
    const stats = await getStats();
    return res.status(200).json({
      success: true,
      data: stats,
    });
  })
);

/**
 * GET /api/admin/dashboard - JSON aggregation cho bieu do dashboard.
 */
router.get(
  '/dashboard',
  authenticate,
  requireSection('dashboard'),
  validate(dashboardQuerySchema, 'query'),
  asyncHandler(async (req, res) => {
    const data = await getDashboard(req.validatedQuery);
    return res.status(200).json({ success: true, data });
  }),
);

router.get(
  '/dashboard/revenue',
  authenticate,
  requireSection('dashboard'),
  validate(dashboardQuerySchema, 'query'),
  asyncHandler(async (req, res) => {
    const data = await getRevenueSeries(req.validatedQuery);
    return res.status(200).json({ success: true, data });
  }),
);

router.get(
  '/dashboard/top-categories',
  authenticate,
  requireSection('dashboard'),
  validate(dashboardQuerySchema, 'query'),
  asyncHandler(async (req, res) => {
    const data = await getTopCategories(req.validatedQuery);
    return res.status(200).json({ success: true, data });
  }),
);

router.get(
  '/dashboard/low-stock',
  authenticate,
  requireSection('dashboard'),
  validate(dashboardQuerySchema, 'query'),
  asyncHandler(async (req, res) => {
    const data = await getLowStockVariants(req.validatedQuery);
    return res.status(200).json({ success: true, data });
  }),
);

router.get(
  '/dashboard/recent-orders',
  authenticate,
  requireSection('dashboard'),
  asyncHandler(async (req, res) => {
    const { getRecentOrdersPage } = require('../services/adminService');
    const cursor = req.query.cursor || 0;
    const limit = req.query.limit || 10;
    const data = await getRecentOrdersPage({ cursor, limit });
    return res.status(200).json({ success: true, data });
  }),
);

router.get(
  '/dashboard/low-stock-list',
  authenticate,
  requireSection('dashboard'),
  asyncHandler(async (req, res) => {
    const { getLowStockPage } = require('../services/adminService');
    const cursor = req.query.cursor || 0;
    const limit = req.query.limit || 10;
    const data = await getLowStockPage({ cursor, limit });
    return res.status(200).json({ success: true, data });
  }),
);
router.get(
  '/dashboard/low-stock-page',
  authenticate,
  requireSection('dashboard'),
  asyncHandler(async (req, res) => {
    const { getLowStockPage } = require('../services/adminService');
    const cursor = req.query.cursor || 0;
    const limit = req.query.limit || 10;
    const data = await getLowStockPage({ cursor, limit });
    return res.status(200).json({ success: true, data });
  }),
);

/**
 * GET /api/admin/users - Danh sach nguoi dung (phan trang + tim kiem)
 */
router.get(
  '/users',
  authenticate,
  requireSection('accounts'),
  validate(listUsersQuerySchema, 'query'),
  AdminUserController.list,
);

/**
 * GET /api/admin/users/counts - So dem theo tab tai khoan.
 */

/**
 * GET /api/admin/unlock-requests - Danh s?ch y?u c?u m? kh?a (admin).
 */
router.get(
  '/unlock-requests',
  authenticate,
  requireSection('accounts'),
  adminListUnlockRequests,
);

/**
 * PATCH /api/admin/unlock-requests/:id/review - Duy?t/t? ch?i y?u c?u m? kh?a.
 */
router.patch(
  '/unlock-requests/:id/review',
  authenticate,
  authorize('admin'),
  csrfProtection,
  validate(unlockReviewSchema),
  adminReviewUnlockRequest,
);
router.get(
  '/users/counts',
  authenticate,
  requireSection('accounts'),
  AdminUserController.counts,
);

/**
 * POST /api/admin/users - Tao tai khoan (khach hoac nhan su).
 */
router.post(
  '/users',
  authenticate,
  authorize('admin'),
  csrfProtection,
  validate(createUserSchema),
  AdminUserController.create,
);

/**
 * POST /api/admin/users/staff - Tao nhan su moi (giữ tương thích).
 */
router.post(
  '/users/staff',
  authenticate,
  authorize('admin'),
  csrfProtection,
  validate(createStaffSchema),
  AdminUserController.createStaff,
);

/**
 * GET /api/admin/users/:userId/summary - Thong ke don hang.
 */
router.get(
  '/users/:userId/summary',
  authenticate,
  requireSection('accounts'),
  AdminUserController.summary,
);

/**
 * GET /api/admin/users/:userId - Chi tiet tai khoan (masked/reveal).
 */
router.get(
  '/users/:userId',
  authenticate,
  requireSection('accounts'),
  validate(userDetailQuerySchema, 'query'),
  AdminUserController.detail,
);

/**
 * PUT /api/admin/users/:userId - Cap nhat tai khoan.
 */
router.put(
  '/users/:userId',
  authenticate,
  requireSection('accounts'),
  csrfProtection,
  validate(updateUserSchema),
  AdminUserController.update,
);

/**
 * DELETE /api/admin/users/:userId - Xoa mem tai khoan.
 */
router.delete(
  '/users/:userId',
  authenticate,
  authorize('admin'),
  csrfProtection,
  AdminUserController.softDelete,
);

/**
 * DELETE /api/admin/users/:userId/permanent - Xoa vinh vien (chi tai khoan da xoa mem).
 */
router.delete(
  '/users/:userId/permanent',
  authenticate,
  authorize('admin'),
  csrfProtection,
  AdminUserController.permanentDelete,
);

/**
 * PATCH /api/admin/users/:userId/restore - Khoi phuc tai khoan.
 */
router.patch(
  '/users/:userId/restore',
  authenticate,
  authorize('admin'),
  csrfProtection,
  AdminUserController.restore,
);

/**
 * POST /api/admin/users/:userId/reset-password - Sinh mat khau tam.
 */
router.post(
  '/users/:userId/reset-password',
  authenticate,
  authorize('admin'),
  csrfProtection,
  AdminUserController.resetPassword,
);

/**
 * POST /api/admin/accounts/verify-admin-password - Xác thực lại mật khẩu admin.
 * Chỉ admin; giới hạn 5 lần sai/15 phút; trả token ngắn hạn qua cookie HttpOnly.
 */
router.post(
  '/accounts/verify-admin-password',
  authenticate,
  authorize('admin'),
  csrfProtection,
  adminPasswordLimiter,
  validate(verifyAdminPasswordSchema),
  AdminUserController.verifyAdminPassword,
);

/**
 * POST /api/admin/accounts/:userId/set-password - ??t m?t kh?u m?i cho t?i kho?n.
 * C?n token x?c th?c l?i c?n hi?u l?c v? ch?a d?ng (cookie HttpOnly, 2 ph?t, 1 l?n).
 */
router.post(
  '/accounts/:userId/set-password',
  authenticate,
  authorize('admin'),
  csrfProtection,
  validate(setAdminUserPasswordSchema),
  AdminUserController.setPassword,
);

/**
 * POST /api/admin/accounts/:userId/temp-password - (T??ng th?ch c?) C?p m?t kh?u t?m.
 */
router.post(
  '/accounts/:userId/temp-password',
  authenticate,
  authorize('admin'),
  csrfProtection,
  AdminUserController.issueTempPassword,
);

/**
 * PATCH /api/admin/users/:userId/role - Doi vai tro nguoi dung
 */
router.patch(
  '/users/:userId/role',
  authenticate,
  authorize('admin'),
  csrfProtection,
  validate(updateUserRoleSchema),
  AdminUserController.updateRole,
);

/**
 * PATCH /api/admin/users/:userId/status - Khoa/mo khoa.
 */
router.patch(
  '/users/:userId/status',
  authenticate,
  requireSection('accounts'),
  csrfProtection,
  validate(updateUserStatusSchema),
  AdminUserController.updateStatus,
);

/**
 * GET /api/admin/permissions/matrix - Ma trận phân quyền.
 */
router.get(
  '/permissions/matrix',
  authenticate,
  authorize('admin'),
  asyncHandler(async (req, res) => {
    const permissionService = require('../services/permissionService');
    const data = await permissionService.getMatrix();
    return res.status(200).json({ success: true, data });
  }),
);

/**
 * PUT /api/admin/permissions/matrix - Cập nhật ma trận phân quyền.
 */
router.put(
  '/permissions/matrix',
  authenticate,
  authorize('admin'),
  csrfProtection,
  validate(updatePermissionsMatrixSchema),
  asyncHandler(async (req, res) => {
    const permissionService = require('../services/permissionService');
    const data = await permissionService.updateMatrix({ matrix: req.body.matrix, actor: req.user });
    return res.status(200).json({ success: true, message: 'Cap nhat phan quyen thanh cong', data });
  }),
);

/**
 * GET /api/admin/audit-logs - Nhat ky kiem toan (doc-only, khong can CSRF).
 * Chi admin; khong co route update/delete log.
 */
router.get(
  '/audit-logs',
  authenticate,
  authorize('admin'),
  validate(auditLogsQuerySchema, 'query'),
  AuditLogController.list,
);

/**
 * PATCH /api/admin/orders/:orderId/status - Cap nhat trang thai don hang.
 * Chi admin + CSRF; body duoc validate truoc khi vao state machine.
 */
router.patch(
  '/orders/:orderId/status',
  authenticate,
  requireSection('orders'),
  csrfProtection,
  validate(updateOrderStatusSchema),
  AdminOrderController.updateStatus,
);

const setOrderAction = (action) => (req, res, next) => {
  req.action = action;
  return next();
};

/**
 * POST /api/admin/orders/:code/confirm - Xac nhan don (pending -> confirmed).
 */
router.post(
  '/orders/:code/confirm',
  authenticate,
  requireSection('orders'),
  csrfProtection,
  validate(confirmOrderSchema),
  setOrderAction({
    to: 'confirmed',
    actor: 'admin',
    message: 'Xác nhận đơn hàng thành công',
  }),
  AdminOrderController.transitionAction,
);

/**
 * POST /api/admin/orders/:code/ship - Ban giao van chuyen (confirmed -> shipping).
 */
router.post(
  '/orders/:code/ship',
  authenticate,
  requireSection('orders'),
  csrfProtection,
  validate(shipOrderSchema),
  setOrderAction({
    to: 'shipping',
    actor: 'admin',
    message: 'Bàn giao vận chuyển thành công',
  }),
  AdminOrderController.transitionAction,
);

/**
 * POST /api/admin/orders/:code/cancel - Huy don (pending/confirmed -> cancelled).
 */
router.post(
  '/orders/:code/cancel',
  authenticate,
  requireSection('orders'),
  csrfProtection,
  validate(cancelOrderSchema),
  setOrderAction({
    to: 'cancelled',
    actor: 'admin',
    message: 'Hủy đơn hàng thành công',
  }),
  AdminOrderController.transitionAction,
);

/**
 * PATCH /api/admin/orders/:code/return - Duyet/tu choi yeu cau hoan tra.
 * Body: { action: 'approve'|'reject', note? } - reject bat buoc co note.
 */
router.patch(
  '/orders/:code/return',
  authenticate,
  requireSection('orders'),
  csrfProtection,
  validate(returnOrderSchema),
  AdminOrderController.resolveReturn,
);

/**
 * PATCH /api/admin/orders/:code/return/process - Tiến trình hoàn trả mở rộng.
 * action: approve|reject|confirm_pickup|mark_shipping|receive|refund|reject_after_inspection
 */
router.patch(
  '/orders/:code/return/process',
  authenticate,
  requireSection('orders'),
  csrfProtection,
  validate(adminReturnProcessSchema),
  asyncHandler(async (req, res, next) => {
    const ReturnService = require('../services/ReturnService');
    try {
      const updated = await ReturnService.adminAction(req.params.code, {
        ...(req.body || {}),
        actorId: req.user._id || req.user.id,
      });
      return res.status(200).json({
        success: true,
        message: 'Cập nhật hoàn trả thành công',
        data: {
          id: String(updated._id),
          code: updated.code,
          status: updated.status,
          returnRequest: updated.returnRequest,
        },
      });
    } catch (error) {
      return next(error);
    }
  }),
);

/**
 * GET /api/admin/returns - Danh sách đơn có returnRequest kèm đếm theo trạng thái.
 * Query: status, q, page, limit.
 */
router.get(
  '/returns',
  authenticate,
  requireSection('orders'),
  asyncHandler(async (req, res, next) => {
    const Order = require('../model/Order');
    const { normalizeReturnStatus, RETURN_STATUS_LABELS } = require('../utils/orderStatus');
    const q = (name) => {
      const value = req.query ? req.query[name] : undefined;
      return Array.isArray(value) ? String(value[0] || '') : String(value || '');
    };
    const status = q('status');
    const keyword = q('q').trim();
    const page = Math.max(1, parseInt(q('page'), 10) || 1);
    const limit = Math.min(50, Math.max(1, parseInt(q('limit'), 10) || 20));

    const filter = { returnRequest: { $ne: null } };
    if (status) filter['returnRequest.status'] = status;
    if (keyword) {
      const escaped = keyword.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const regex = new RegExp(escaped, 'i');
      filter.$or = [{ code: regex }, { 'returnRequest.reason': regex }];
    }

    const [items, total, allWithReturn] = await Promise.all([
      Order.find(filter)
        .sort({ updatedAt: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .lean(),
      Order.countDocuments(filter),
      Order.find({ returnRequest: { $ne: null } }).select('returnRequest').lean(),
    ]);

    const counts = {};
    Object.keys(RETURN_STATUS_LABELS).forEach((key) => { counts[key] = 0; });
    allWithReturn.forEach((order) => {
      const key = normalizeReturnStatus(order);
      if (key && Object.prototype.hasOwnProperty.call(counts, key)) counts[key] += 1;
    });

    return res.status(200).json({
      success: true,
      data: {
        items: items.map((order) => ({
          id: String(order._id),
          code: order.code,
          status: order.status,
          returnStatus: normalizeReturnStatus(order),
          returnStatusLabel: RETURN_STATUS_LABELS[normalizeReturnStatus(order)] || '',
          reasonCode: order.returnRequest && order.returnRequest.reasonCode,
          reason: order.returnRequest && order.returnRequest.reason,
          requestedAt: order.returnRequest && order.returnRequest.requestedAt,
          shipDeadlineAt: order.returnRequest && order.returnRequest.shipDeadlineAt,
        })),
        counts,
        pagination: { page, limit, total, totalPages: Math.max(1, Math.ceil(total / limit)) },
      },
    });
  }),
);

/**
 * POST /api/admin/orders/:code/mark-paid - Xac nhan da nhan tien (bank_transfer).
 */
router.post(
  '/orders/:code/mark-paid',
  authenticate,
  requireSection('orders'),
  csrfProtection,
  validate(confirmOrderSchema),
  AdminOrderController.markPaid,
);

/**
 * POST /api/admin/orders/:code/simulate-delivery
 * Gia lap carrier webhook chi khi khong phai production hoac co flag cho phep.
 */
router.post(
  '/orders/:code/simulate-delivery',
  authenticate,
  requireSection('orders'),
  csrfProtection,
  validate(simulateDeliverySchema),
  (req, res, next) => {
    const allowed =
      process.env.NODE_ENV !== 'production' ||
      process.env.ALLOW_CARRIER_SIMULATION === 'true';
    if (!allowed) {
      return next(
        new ErrorResponse('Giả lập giao hàng không được phép trong môi trường prod', 403),
      );
    }
    return next();
  },
  AdminOrderController.simulateDelivery,
);

/**
 * PATCH /api/admin/products/:id/restore
 */
router.patch(
  '/products/:id/restore',
  authenticate,
  requireSection('products'),
  csrfProtection,
  asyncHandler(async (req, res) => {
    const id = req.params.id;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      throw new ErrorResponse('Id sản phẩm không hợp lệ', 400);
    }
    const product = await Product.findById(id);
    if (!product || !product.isDeleted) {
      throw new ErrorResponse('Sản phẩm không tồn tại hoặc chưa bị xóa', 404);
    }
    product.isDeleted = false;
    product.deletedAt = null;
    product.isActive = false;
    await product.save();
    const actorId = req.user._id || req.user.id;
    await publishAuditEvent(buildAuditEvent({
      actorId,
      actorRole: req.user.role || 'admin',
      action: AUDIT_ACTIONS.ADMIN_PRODUCT_RESTORED,
      targetType: TARGET_TYPES.PRODUCT,
      targetId: String(product._id),
      before: { isDeleted: true },
      after: { isDeleted: false, isActive: false },
    }));
    return res.status(200).json({ success: true, message: 'Đã khôi phục sản phẩm', data: product.toJSON ? product.toJSON() : product });
  }),
);

/**
 * POST /api/admin/products/:id/duplicate
 */
router.post(
  '/products/:id/duplicate',
  authenticate,
  requireSection('products'),
  csrfProtection,
  asyncHandler(async (req, res) => {
    const id = req.params.id;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      throw new ErrorResponse('Id sản phẩm không hợp lệ', 400);
    }
    const src = await Product.findById(id).lean();
    if (!src || src.isDeleted) {
      throw new ErrorResponse('Sản phẩm không tồn tại', 404);
    }
    const slugify = require('slugify');
    const baseSlug = slugify(src.name + ' ban sao', { lower: true, strict: true, locale: 'vi' });
    let newSlug = baseSlug;
    let suffix = 1;
    while (await Product.findOne({ slug: newSlug })) {
      newSlug = baseSlug + '-' + suffix++;
    }
    const variants = (src.variants || []).map((v, idx) => ({
      size: v.size,
      color: v.color,
      colorCode: v.colorCode,
      sku: (v.sku || 'SKU') + '-COPY-' + Date.now().toString(36).slice(-4) + idx,
      stock: 0,
      price: v.price,
    }));
    const created = await Product.create({
      name: (src.name || 'Sản phẩm') + ' (bản sao)',
      slug: newSlug,
      description: src.description || '',
      category: src.category,
      images: Array.isArray(src.images) ? src.images.slice() : [],
      basePrice: src.basePrice || 0,
      variants,
      isActive: false,
    });
    const actorId = req.user._id || req.user.id;
    await publishAuditEvent(buildAuditEvent({
      actorId,
      actorRole: req.user.role || 'admin',
      action: AUDIT_ACTIONS.ADMIN_PRODUCT_DUPLICATED,
      targetType: TARGET_TYPES.PRODUCT,
      targetId: String(created._id),
      before: { id: String(src._id) },
      after: { id: String(created._id) },
    }));
    return res.status(201).json({ success: true, message: 'Đã nhân bản sản phẩm', data: { id: String(created._id) } });
  }),
);

/**
 * PATCH /api/admin/products/bulk
 */
router.patch(
  '/products/bulk',
  authenticate,
  requireSection('products'),
  csrfProtection,
  asyncHandler(async (req, res) => {
    const body = req.body || {};
    const ids = Array.isArray(body.ids) ? body.ids.slice(0, 100) : [];
    const action = body.action;
    if (!['hide', 'show', 'delete', 'restore'].includes(action)) {
      throw new ErrorResponse('Hành động không hợp lệ', 400);
    }
    const validIds = ids.filter((id) => mongoose.Types.ObjectId.isValid(id));
    const succeeded = [];
    const failed = [];
    for (const id of validIds) {
      try {
        const product = await Product.findById(id);
        if (!product) { failed.push({ id, reason: 'not_found' }); continue; }
        if (action === 'hide') { product.isActive = false; await product.save(); }
        else if (action === 'show') { if (product.isDeleted) { failed.push({ id, reason: 'deleted' }); continue; } product.isActive = true; await product.save(); }
        else if (action === 'delete') { if (product.isDeleted) { failed.push({ id, reason: 'already_deleted' }); continue; } product.isDeleted = true; product.deletedAt = new Date(); product.slug = (product.slug || 'p') + '-deleted-' + Date.now(); await product.save(); }
        else if (action === 'restore') { if (!product.isDeleted) { failed.push({ id, reason: 'not_deleted' }); continue; } product.isDeleted = false; product.deletedAt = null; product.isActive = false; await product.save(); }
        succeeded.push(id);
      } catch (e) {
        failed.push({ id, reason: e.message || 'error' });
      }
    }
    const actorId = req.user._id || req.user.id;
    await publishAuditEvent(buildAuditEvent({
      actorId,
      actorRole: req.user.role || 'admin',
      action: AUDIT_ACTIONS.ADMIN_PRODUCT_BULK,
      targetType: TARGET_TYPES.PRODUCT,
      targetId: 'bulk',
      before: {},
      after: { action, succeededCount: succeeded.length, failedCount: failed.length },
    }));
    return res.status(200).json({ success: true, data: { succeeded, failed } });
  }),
);

/**
 * GET /api/admin/inventory/export
 * Xuất Excel (.xlsx) theo bộ lọc hiện tại.
 */
router.get(
  '/inventory/export',
  authenticate,
  requireSection('inventory'),
  asyncHandler(async (req, res) => {
    const source = req.query || {};
    const data = await inventoryService.listInventory({
      q: source.q,
      category: source.category,
      status: source.status,
      sort: source.sort,
      onlyActive: source.onlyActive,
      page: 1,
      limit: 10000,
      all: 'true',
    });
    const buffer = await inventoryService.buildInventoryWorkbook(data.items || []);
    const filename = inventoryService.buildInventoryExportFilename();
    res.setHeader(
      'Content-Type',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    );
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.setHeader('Cache-Control', 'no-store');
    return res.send(buffer);
  }),
);

/**
 * GET /api/admin/inventory
 */
router.get(
  '/inventory',
  authenticate,
  requireSection('products'),
  asyncHandler(async (req, res) => {
    const data = await inventoryService.listInventory(req.query || {});
    return res.status(200).json({ success: true, data });
  }),
);

/**
 * PATCH /api/admin/inventory/:productId/:sku
 */
router.patch(
  '/inventory/:productId/:sku',
  authenticate,
  requireSection('products'),
  csrfProtection,
  asyncHandler(async (req, res) => {
    const { productId, sku } = req.params;
    const body = req.body || {};
    const result = await inventoryService.adjustStock({
      productId,
      sku,
      mode: body.mode,
      quantity: body.quantity,
      reason: body.reason,
      note: body.note,
      actorId: req.user._id || req.user.id,
      actorRole: req.user.role || 'admin',
    });
    return res.status(200).json({ success: true, data: result });
  }),
);

/**
 * GET /api/admin/inventory/:productId/:sku/history
 */
router.get(
  '/inventory/:productId/:sku/history',
  authenticate,
  requireSection('products'),
  asyncHandler(async (req, res) => {
    const { productId, sku } = req.params;
    const items = await inventoryService.getVariantHistory({ productId, sku: decodeURIComponent(sku) });
    return res.status(200).json({ success: true, data: { items } });
  }),
);

/**
 * GET /api/admin/shipping/generate-tracking?carrier=AHAMOVE
 * Tạo mã vận đơn ngẫu nhiên theo hãng, đảm bảo không trùng trong DB.
 */
router.get(
  '/shipping/generate-tracking',
  authenticate,
  requireSection('orders'),
  asyncHandler(async (req, res) => {
    const carrier = typeof req.query.carrier === 'string' ? req.query.carrier.trim() : '';
    if (!carrier) {
      throw new ErrorResponse('Vui lòng chọn đơn vị vận chuyển', 400);
    }
    if (!isKnownCarrier(carrier)) {
      throw new ErrorResponse('Đơn vị vận chuyển không hợp lệ', 400);
    }
    const trackingCode = await generateUniqueTrackingCode(carrier);
    return res.status(200).json({
      success: true,
      data: {
        carrier: normalizeCarrierName(carrier),
        trackingCode,
        carriers: SHIPPING_CARRIERS.map((c) => ({ code: c.code, name: c.name, prefix: c.prefix })),
      },
    });
  }),
);

/**
 * GET /api/admin/shipping/carriers
 * Danh sách hãng vận chuyển dùng chung cho ship và hoàn trả.
 */
router.get(
  '/shipping/carriers',
  authenticate,
  requireSection('orders'),
  asyncHandler(async (req, res) => {
    return res.status(200).json({
      success: true,
      data: {
        carriers: SHIPPING_CARRIERS.map((c) => ({ code: c.code, name: c.name, prefix: c.prefix })),
      },
    });
  }),
);

module.exports = router;
