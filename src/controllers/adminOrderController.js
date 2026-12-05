const ErrorResponse = require('../utils/appError');
const asyncHandler = require('../utils/asyncHandler');
const sendResponse = require('../utils/sendResponse');
const { transition, markPaid } = require('../services/orderStatusService');
const {
  AUDIT_ACTIONS,
  TARGET_TYPES,
  buildAuditEvent,
  publishAuditEvent,
} = require('../services/auditEvent');

const toSafeOrderResponse = (order) => {
  if (!order || typeof order !== 'object') return order;
  const plain =
    typeof order.toObject === 'function'
      ? order.toObject({ virtuals: true })
      : { ...order };
  delete plain.stockRestorePending;
  return plain;
};

const AdminOrderController = {
  /**
   * PATCH /api/admin/orders/:orderId/status
   * Chuyen trang thai qua orderStatusService, sau do moi publish audit event.
   */
  updateStatus: asyncHandler(async (req, res) => {
    const actorId = req.user._id || req.user.id;
    const body = req.body || {};

    const result = await transition(req.params.orderId, body.status, {
      actor: 'admin',
      userId: actorId,
      note: body.note,
      extra: {
        reason: body.reason,
        reasonCode: body.reasonCode,
        note: body.note,
        carrier: body.carrier,
        trackingCode: body.trackingCode,
      },
    });

    const order = result.order || result;
    const from = result.from || order.from;

    const event = buildAuditEvent({
      actorId,
      actorRole: 'admin',
      action: AUDIT_ACTIONS.ADMIN_ORDER_STATUS_CHANGED,
      targetType: TARGET_TYPES.ORDER,
      targetId: req.params.orderId,
      before: { status: from },
      after: { status: order.status },
    });
    await publishAuditEvent(event);

    return sendResponse(
      res,
      200,
      true,
      'Cap nhat trang thai don hang thanh cong',
      { order: toSafeOrderResponse(order) },
    );
  }),

  /**
   * Duoc goi boi cac endpoint POST /orders/:code/*
   */
  transitionAction: asyncHandler(async (req, res) => {
    const actorId = req.user._id || req.user.id;
    const body = req.body || {};
    const action = req.action || {};
    const to = action.to;

    const result = await transition(req.params.code, to, {
      actor: action.actor || 'admin',
      userId: action.actor === 'carrier' ? null : actorId,
      note: body.note || action.note || '',
      extra: {
        reason: body.reason,
        reasonCode: body.reasonCode,
        note: body.note,
        carrier: body.carrier,
        trackingCode: body.trackingCode,
      },
    });

    const order = result.order || result;
    const from = result.from || order.from;
    const event = buildAuditEvent({
      actorId,
      actorRole: action.actor === 'carrier' ? 'carrier' : 'admin',
      action: AUDIT_ACTIONS.ADMIN_ORDER_STATUS_CHANGED,
      targetType: TARGET_TYPES.ORDER,
      targetId: String(order._id || req.params.code),
      before: { status: from },
      after: { status: order.status },
    });
    await publishAuditEvent(event);

    return sendResponse(res, 200, true, action.message || 'Cập nhật đơn hàng thành công', {
      code: order.code,
      status: order.status,
      order: toSafeOrderResponse(order),
    });
  }),

  simulateDelivery: asyncHandler(async (req, res) => {
    const actorId = req.user._id || req.user.id;
    const body = req.body || {};

    let result;
    try {
      result = await transition(req.params.code, 'delivered', {
        actor: 'carrier',
        userId: null,
        note: 'Đơn vị vận chuyển xác nhận giao thành công',
        extra: { trackingCode: body.trackingCode },
      });
    } catch (error) {
      if (error.statusCode === 409) {
        const latest = await require('../model/Order')
          .findOne({ code: String(req.params.code).toUpperCase() })
          .select('code status')
          .lean()
          .catch(() => null);
        if (latest && ['delivered', 'completed'].includes(latest.status)) {
          return sendResponse(res, 200, true, 'Đơn đã được giao trước đó', {
            code: latest.code,
            status: latest.status,
          });
        }
      }
      throw error;
    }

    const order = result.order || result;
    const event = buildAuditEvent({
      actorId,
      actorRole: 'admin',
      action: AUDIT_ACTIONS.ADMIN_ORDER_STATUS_CHANGED,
      targetType: TARGET_TYPES.ORDER,
      targetId: String(order._id || req.params.code),
      before: { status: result.from || order.from },
      after: { status: order.status },
    });
    await publishAuditEvent(event);

    return sendResponse(res, 200, true, 'Giả lập giao hàng thành công', {
      code: order.code,
      status: order.status,
      order: toSafeOrderResponse(order),
    });
  }),

  markPaid: asyncHandler(async (req, res) => {
    const actorId = req.user._id || req.user.id;
    const order = await markPaid(req.params.code, { userId: actorId, note: req.body.note });

    return sendResponse(res, 200, true, 'Đã xác nhận nhận tiền chuyển khoản', {
      code: order.code,
      paymentStatus: order.paymentStatus,
      order: toSafeOrderResponse(order),
    });
  }),

  /**
   * PATCH /api/admin/orders/:code/return
   * action=approve -> returned (hoan kho 1 lan, paid -> refunded)
   * action=reject  -> completed (note bat buoc)
   */
  resolveReturn: asyncHandler(async (req, res) => {
    const actorId = req.user._id || req.user.id;
    const body = req.body || {};
    const action = body.action;
    const note = body.note != null ? String(body.note).trim().slice(0, 500) : '';

    if (action === 'reject' && !note) {
      const error = new ErrorResponse('Từ chối yêu cầu hoàn trả phải có ghi chú', 400);
      error.code = 'ORDER_RETURN_NOTE_REQUIRED';
      throw error;
    }

    const to = action === 'approve' ? 'returned' : 'completed';
    const result = await transition(req.params.code, to, {
      actor: 'admin',
      userId: actorId,
      note,
      extra: { reason: note },
    });

    const order = result.order || result;
    const from = result.from || order.from;

    const event = buildAuditEvent({
      actorId,
      actorRole: 'admin',
      action:
        action === 'approve'
          ? AUDIT_ACTIONS.ADMIN_ORDER_RETURN_APPROVED
          : AUDIT_ACTIONS.ADMIN_ORDER_RETURN_REJECTED,
      targetType: TARGET_TYPES.ORDER,
      targetId: String(order._id || req.params.code),
      before: { status: from, returnRequestStatus: 'pending' },
      after: { status: order.status, returnRequestStatus: action === 'approve' ? 'approved' : 'rejected' },
    });
    await publishAuditEvent(event);

    return sendResponse(
      res,
      200,
      true,
      action === 'approve' ? 'Duyệt yêu cầu hoàn trả thành công' : 'Từ chối yêu cầu hoàn trả thành công',
      {
        code: order.code,
        status: order.status,
        order: toSafeOrderResponse(order),
      },
    );
  }),
};

module.exports = AdminOrderController;
