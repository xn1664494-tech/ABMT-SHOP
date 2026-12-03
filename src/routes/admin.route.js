const express = require('express');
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
const {
  listUsersQuerySchema,
  updateUserRoleSchema,
  createStaffSchema,
} = require('../validators/adminUserValidator');
const { updateUserStatusSchema } = require('../validators/adminUserStatusValidator');
const {
  updateOrderStatusSchema,
  confirmOrderSchema,
  shipOrderSchema,
  cancelOrderSchema,
  simulateDeliverySchema,
  returnOrderSchema,
  adminReturnProcessSchema,
} = require('../validators/adminOrderValidator');
const ErrorResponse = require('../utils/appError');
const AuditLogController = require('../controllers/auditLogController');
const { auditLogsQuerySchema } = require('../validators/auditLogValidator');

const router = express.Router();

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

/**
 * GET /api/admin/users - Danh sach nguoi dung (phan trang + tim kiem)
 * Chi admin. Khong tra password/token/field noi bo.
 */
router.get(
  '/users',
  authenticate,
  requireSection('accounts.customers'),
  validate(listUsersQuerySchema, 'query'),
  AdminUserController.list,
);

/**
 * POST /api/admin/users/staff - Theo nhan su moi (chi admin + CSRF).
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
 * PATCH /api/admin/users/:userId/role - Doi vai tro nguoi dung
 * Chi admin + CSRF. Chan admin tu ha quyen chinh minh.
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
 * PATCH /api/admin/users/:userId/status - Khoa/mo khoa nhan su (khong phai admin).
 * HR co quyen accounts.staff.toggleStatus; admin co toan quyen.
 */
router.patch(
  '/users/:userId/status',
  authenticate,
  requireSection('accounts.staff'),
  csrfProtection,
  validate(updateUserStatusSchema),
  AdminUserController.updateStatus,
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

module.exports = router;
