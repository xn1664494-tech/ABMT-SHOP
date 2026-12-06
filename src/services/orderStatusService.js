const mongoose = require('mongoose');
const Order = require('../model/Order');
const ErrorResponse = require('../utils/appError');
const { isWithinReturnWindow } = require('../utils/orderStatus');
const { normalizeCancelPayload } = require('../config/cancelReasons');
const { restoreStock } = require('./ProductsServices');
const { restoreCancelledOrderStock } = require('./orderRestockService');
const { isKnownCarrier, normalizeCarrierName } = require('../config/shippingCarriers');

const ACTORS = new Set(['customer', 'admin', 'carrier', 'system']);

const CONFLICT_MESSAGE = 'Trạng thái đơn đã thay đổi';

// Quyền chuyển trạng thái (bước 1). Flow hợp lệ vẫn dùng Order.canTransition.
const ACTOR_PERMISSIONS = Object.freeze({
  customer: Object.freeze({
    pending: Object.freeze(['cancelled']),
    delivered: Object.freeze(['completed', 'return_requested']),
    completed: Object.freeze(['return_requested']),
  }),
  admin: Object.freeze({
    pending: Object.freeze(['confirmed', 'cancelled']),
    confirmed: Object.freeze(['shipping', 'cancelled']),
    // Duyệt -> returned, từ chối -> quay lại completed.
    return_requested: Object.freeze(['returned', 'completed']),
  }),
  carrier: Object.freeze({
    shipping: Object.freeze(['delivered']),
  }),
  system: Object.freeze({
    delivered: Object.freeze(['completed']),
  }),
});

const orderError = (code, message, statusCode) => {
  const error = new ErrorResponse(message, statusCode);
  error.code = code;
  return error;
};

const isValidObjectId = (id) => mongoose.Types.ObjectId.isValid(id);

const isActorAllowed = ({ actor, from, to }) => {
  const allowed = (ACTOR_PERMISSIONS[actor] || {})[from] || [];
  return allowed.includes(to);
};

const resolveHistoryActor = ({ actor, userId }) => ({
  actor,
  actorRole: actor,
  by: isValidObjectId(userId) ? userId : null,
});

const findOrder = async (orderIdOrCode) => {
  const key = String(orderIdOrCode || '').trim();
  if (!key) return null;

  if (isValidObjectId(key)) {
    return Order.findById(key);
  }

  const upper = key.toUpperCase();
  let order = await Order.findOne({ code: upper });
  if (order) return order;
  const escaped = key.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return Order.findOne({ code: new RegExp(`^${escaped}$`, 'i') });
};

const restoreStockForOrder = async (order, actionLabel = 'hủy đơn') => {
  const items = (order.items || []).map((item) => ({
    productId: item.product,
    variantSku: item.sku,
    qty: item.qty,
  }));

  try {
    return await restoreStock(items);
  } catch (error) {
    console.error(
      `[order-status] hoan kho that bai cho don ${String(order._id)}: ${error.message}`,
    );
    throw orderError(
      'ORDER_RESTOCK_FAILED',
      `Đơn đã ${actionLabel} nhưng hoàn kho thất bại, cần xử lý thủ công`,
      500,
    );
  }
};

/**
 * Ghi đè returnRequest bằng snapshot mới, giữ nguyên dữ liệu yêu cầu của khách
 * (reason/requestedAt/requestedBy) khi admin duyệt hoặc từ chối.
 */
const buildReturnRequestUpdate = (order, patch) => {
  const current = (order && order.returnRequest) || {};

  return {
    reason: current.reason || '',
    requestedAt: current.requestedAt || null,
    requestedBy: current.requestedBy || null,
    status: patch.status,
    adminNote: patch.adminNote || '',
    resolvedAt: patch.resolvedAt || null,
    resolvedBy: patch.resolvedBy || null,
  };
};

/**
 * Chuyển trạng thái đơn hàng bằng một CAS findOneAndUpdate, không transaction.
 *
 * @param {string|import('mongoose').Types.ObjectId} orderIdOrCode _id hoặc order.code
 * @param {string} to trạng thái đích
 * @param {{ actor?: string, userId?: string, note?: string, extra?: object }} options
 */
async function transition(orderIdOrCode, to, { actor = 'system', userId = null, note = '', extra = {} } = {}) {
  const order = await findOrder(orderIdOrCode);
  if (!order) {
    throw orderError('ORDER_NOT_FOUND', 'Đơn hàng không tồn tại', 404);
  }

  const targetStatus = String(to || '').trim();
  const from = order.status;

  if (!Order.canTransition(from, targetStatus)) {
    throw orderError(
      'ORDER_INVALID_TRANSITION',
      `Không thể chuyển đơn từ ${from} sang ${targetStatus}`,
      409,
    );
  }

  const actorName = String(actor || 'system').trim();
  if (!ACTORS.has(actorName)) {
    throw orderError('ORDER_FORBIDDEN_ROLE', `Actor ${actorName} không hợp lệ`, 403);
  }

  if (!isActorAllowed({ actor: actorName, from, to: targetStatus })) {
    throw orderError(
      'ORDER_FORBIDDEN_ROLE',
      `Vai trò ${actorName} không được chuyển đơn từ ${from} sang ${targetStatus}`,
      403,
    );
  }

  const extraInfo = extra && typeof extra === 'object' ? extra : {};
  const rawNote = note == null ? '' : String(note).trim();
  const at = new Date();
  const identity = resolveHistoryActor({ actor: actorName, userId });

  const $set = { status: targetStatus };
  const historyEntries = [];
  // Chỉ set marker hoàn kho khi chính request này sẽ gọi restoreStock.
  let shouldRestoreStock = false;

  if (targetStatus === 'cancelled') {
    const rawReason =
      extraInfo.reason != null ? String(extraInfo.reason).trim() : '';
    const rawReasonCode =
      extraInfo.reasonCode != null ? String(extraInfo.reasonCode).trim() : '';
    const rawExtraNote =
      extraInfo.note != null ? String(extraInfo.note).trim() : '';

    let reasonCode = rawReasonCode;
    let cancelNote = rawExtraNote;
    let reason = rawReason || rawNote;

    if (rawReasonCode) {
      // Payload mới: reasonCode quyết định nhãn, note là nội dung "Khác".
      const scope = actorName === 'admin' ? 'admin' : 'customer';
      const normalized = normalizeCancelPayload(scope, {
        reasonCode: rawReasonCode,
        note: rawExtraNote,
      });
      if (normalized.error) {
        throw orderError('ORDER_CANCEL_REASON_INVALID', normalized.error, 400);
      }
      reasonCode = normalized.reasonCode;
      cancelNote = normalized.note;
      reason = normalized.reason;
    }

    if (actorName === 'admin' && !reason) {
      throw orderError('ORDER_CANCEL_REASON_REQUIRED', 'Admin hủy đơn phải có lý do', 400);
    }

    $set.cancel = {
      reasonCode,
      note: cancelNote,
      reason,
      by: isValidObjectId(userId) ? userId : null,
      at,
    };
    $set.stockRestorePending = true;

    // Đơn đã thu tiền thì chỉ đổi trạng thái "đã hoàn tiền", không gọi cổng TT.
    if (order.paymentStatus === 'paid') {
      $set.paymentStatus = 'refunded';
    }

    cancelNote = reason || rawNote;
    const historyNote =
      actorName === 'admin' && cancelNote
        ? `[role:admin] ${cancelNote}`
        : cancelNote;

    historyEntries.push({
      status: targetStatus,
      at,
      note: historyNote,
      ...identity,
    });
  } else if (targetStatus === 'shipping') {
    const rawCarrier = extraInfo.carrier != null ? String(extraInfo.carrier).trim() : '';
    const trackingCode =
      extraInfo.trackingCode != null ? String(extraInfo.trackingCode).trim() : '';

    if (!rawCarrier || !trackingCode) {
      throw orderError(
        'ORDER_SHIPPING_INFO_REQUIRED',
        'Bàn giao vận chuyển phải có carrier và trackingCode',
        400,
      );
    }
    if (!/^[A-Za-z0-9-]{6,40}$/.test(trackingCode)) {
      throw orderError(
        'ORDER_SHIPPING_TRACKING_INVALID',
        'Mã vận đơn chỉ gồm chữ, số, dấu gạch ngang và dài 6-40 ký tự',
        422,
      );
    }

    const duplicate = await Order.exists({
      _id: { $ne: order._id },
      'shipment.trackingCode': trackingCode,
    });
    if (duplicate) {
      throw orderError(
        'ORDER_SHIPPING_TRACKING_DUPLICATE',
        'Mã vận đơn đã được sử dụng cho đơn khác',
        409,
      );
    }

    const carrier = normalizeCarrierName(rawCarrier) || rawCarrier;
    $set['shipment.carrier'] = carrier;
    $set['shipment.trackingCode'] = trackingCode;
    $set['shipment.shippedAt'] = at;

    const historyNote = rawNote;
    historyEntries.push({
      status: targetStatus,
      at,
      note: actorName === 'admin' && historyNote ? `[role:admin] ${historyNote}` : historyNote,
      ...identity,
    });
  } else if (targetStatus === 'delivered') {
    $set['shipment.deliveredAt'] = at;
    $set.adminConfirmedAt = at;

    if (order.paymentMethod === 'cod') {
      $set.paymentStatus = 'paid';
    }

    historyEntries.push({
      status: 'delivered',
      at,
      note: 'Đơn vị vận chuyển xác nhận giao thành công',
      actor: 'carrier',
      actorRole: 'carrier',
      by: identity.by,
    });
    historyEntries.push({
      status: 'delivered',
      at,
      note: 'Hệ thống tự động xác nhận phía quản trị',
      actor: 'system',
      actorRole: 'system',
      by: null,
    });
  } else if (targetStatus === 'return_requested') {
    const reason =
      extraInfo.reason != null ? String(extraInfo.reason).trim() : rawNote;

    if (!reason) {
      throw orderError(
        'ORDER_RETURN_REASON_REQUIRED',
        'Yêu cầu hoàn trả phải có lý do',
        400,
      );
    }

    if (!isWithinReturnWindow(order, { days: Order.RETURN_WINDOW_DAYS })) {
      throw orderError(
        'ORDER_RETURN_WINDOW_EXPIRED',
        `Đã quá thời hạn hoàn trả ${Order.RETURN_WINDOW_DAYS} ngày`,
        409,
      );
    }

    $set.returnRequest = {
      reason,
      requestedAt: at,
      requestedBy: identity.by,
      status: 'pending',
      adminNote: '',
      resolvedAt: null,
      resolvedBy: null,
    };

    historyEntries.push({
      status: targetStatus,
      at,
      note: reason,
      ...identity,
    });
  } else if (targetStatus === 'returned') {
    $set.returnRequest = buildReturnRequestUpdate(order, {
      status: 'approved',
      adminNote: rawNote,
      resolvedAt: at,
      resolvedBy: identity.by,
    });

    // Hoàn kho đúng một lần: CAS bắt returnRequest.pending nên chỉ một request
    // duyệt thắng; đơn đã có marker hoàn kho từ trước thì bỏ qua.
    if (!order.stockRestoredAt) {
      $set.stockRestoredAt = at;
      shouldRestoreStock = true;
    }

    // Đơn đã thu tiền thì chỉ đổi trạng thái "đã hoàn tiền".
    if (order.paymentStatus === 'paid') {
      $set.paymentStatus = 'refunded';
    }

    historyEntries.push({
      status: targetStatus,
      at,
      note: rawNote || 'Admin duyệt yêu cầu hoàn trả',
      ...identity,
    });
  } else if (targetStatus === 'completed') {
    // Từ chối yêu cầu hoàn trả: đơn quay lại completed, không ghi đè completedAt.
    if (from === 'return_requested') {
      if (actorName === 'admin' && !rawNote) {
        throw orderError(
          'ORDER_RETURN_NOTE_REQUIRED',
          'Từ chối yêu cầu hoàn trả phải có ghi chú',
          400,
        );
      }

      $set.returnRequest = buildReturnRequestUpdate(order, {
        status: 'rejected',
        adminNote: rawNote,
        resolvedAt: at,
        resolvedBy: identity.by,
      });

      if (!order.completedAt) {
        $set.completedAt = at;
      }

      historyEntries.push({
        status: targetStatus,
        at,
        note: actorName === 'admin' && rawNote ? `[role:admin] ${rawNote}` : rawNote,
        ...identity,
      });
    } else {
      $set.completedAt = at;

      historyEntries.push({
        status: targetStatus,
        at,
        note: rawNote,
        ...identity,
      });
    }
  } else {
    const historyNote =
      actorName === 'admin' && rawNote ? `[role:admin] ${rawNote}` : rawNote;

    historyEntries.push({
      status: targetStatus,
      at,
      note: historyNote,
      ...identity,
    });
  }

  const $push = {
    statusHistory:
      historyEntries.length > 1 ? { $each: historyEntries } : historyEntries[0],
  };

  const casFilter = { _id: order._id, status: from };

  // Chống thao tác trùng trên cùng yêu cầu hoàn trả: hai request song song cùng
  // đọc return_requested thì CAS thứ hai phải trượt (trả 409) thay vì ghi đè.
  if (targetStatus === 'return_requested') {
    casFilter['returnRequest.status'] = { $ne: 'pending' };
  } else if (from === 'return_requested') {
    casFilter['returnRequest.status'] = 'pending';
  }

  const updated = await Order.findOneAndUpdate(
    casFilter,
    { $set, $push },
    { new: true, runValidators: true },
  );

  if (!updated) {
    throw orderError('ORDER_STATUS_CONFLICT', CONFLICT_MESSAGE, 409);
  }

  if (targetStatus === 'cancelled') {
    const restockTarget = {
      ...(updated.toObject ? updated.toObject() : updated),
      items: order.items,
    };
    const restock = await restoreCancelledOrderStock(restockTarget);
    if (restock && restock.stockRestoredAt) {
      updated.stockRestoredAt = restock.stockRestoredAt;
    }
  }

  if (targetStatus === 'returned' && shouldRestoreStock) {
    await restoreStockForOrder(order, 'hoàn trả');

    // Đơn đã ghi doanh số (completed trước đó) thì ghi ngược lại để doanh thu
    // không còn tính đơn đã hoàn trả; gắn với marker hoàn kho để chỉ trừ một lần.
    const salesStats = require('./salesStatsService');
    const alreadyRecorded =
      from === 'return_requested' && Boolean(order.completedAt);

    if (alreadyRecorded) {
      await salesStats.revertCompletedOrder(order).catch((error) => {
        console.error(
          `[order-status] ghi nguoc doanh so that bai cho don ${String(order._id)}: ${error.message}`,
        );
      });
    }
  }

  if (targetStatus === 'completed') {
    // Đơn đã complete rồi mới bị từ chối hoàn trả thì doanh số đã ghi.
    const alreadyRecorded =
      from === 'return_requested' && Boolean(order.completedAt);

    if (!alreadyRecorded) {
      await require('./salesStatsService').recordCompletedOrder(updated);
    }
  }

  updated.from = from;
  return updated;
}

/**
 * Xac nhan da nhan tien cho don bank_transfer.
 * Khong doi status don; chi cap nhat paymentStatus bang CAS de tranh race.
 */
async function markPaid(orderIdOrCode, { userId = null, note = '' } = {}) {
  const order = await findOrder(orderIdOrCode);
  if (!order) {
    throw orderError('ORDER_NOT_FOUND', 'Đơn hàng không tồn tại', 404);
  }

  if (order.paymentMethod !== 'bank_transfer') {
    throw orderError(
      'ORDER_PAYMENT_METHOD_INVALID',
      'Chỉ đơn chuyển khoản mới được đánh dấu nhận tiền',
      409,
    );
  }

  if (order.paymentStatus === 'paid') {
    return order;
  }

  const at = new Date();
  const rawNote = note == null ? '' : String(note).trim();
  const identity = resolveHistoryActor({ actor: 'admin', userId });

  const updated = await Order.findOneAndUpdate(
    { _id: order._id, paymentStatus: 'unpaid' },
    {
      $set: { paymentStatus: 'paid' },
      $push: {
        statusHistory: {
          status: order.status,
          at,
          note: rawNote
            ? `[role:admin] ${rawNote}`
            : 'Admin xác nhận đã nhận tiền chuyển khoản',
          ...identity,
        },
      },
    },
    { new: true, runValidators: true },
  );

  if (!updated) {
    throw orderError('ORDER_STATUS_CONFLICT', CONFLICT_MESSAGE, 409);
  }

  return updated;
}


async function notifyOrderStatusChange(order, ctx) {
  try {
    const code = order.code || String(order._id);
    const link = '/orders/' + encodeURIComponent(code);
    const to = order.user;
    const from = ctx.from;
    const toStatus = ctx.targetStatus;
    if (toStatus === 'confirmed') {
      await notificationService.notify({ to, type: 'order_confirmed', title: 'Đơn hàng đã được xác nhận', body: 'Đơn ' + code + ' đã được xác nhận.', link, data: { orderCode: code } });
    } else if (toStatus === 'shipping') {
      await notificationService.notify({ to, type: 'order_shipping', title: 'Đơn hàng đang được giao', body: 'Đơn ' + code + ' đang giao. ' + (ctx.carrier ? ctx.carrier : '') + (ctx.trackingCode ? ' - Mã vận đơn: ' + ctx.trackingCode : ''), link, data: { orderCode: code } });
    } else if (toStatus === 'delivered') {
      await notificationService.notify({ to, type: 'order_delivered', title: 'Đơn hàng đã giao', body: 'Đơn ' + code + ' đã được giao thành công.', link, data: { orderCode: code } });
    } else if (toStatus === 'cancelled') {
      if (ctx.actorName === 'admin') {
        await notificationService.notify({ to, type: 'order_cancelled_admin', title: 'Đơn hàng bị hủy', body: 'Đơn ' + code + ' đã bị hủy.' + (ctx.reason ? ' Lý do: ' + ctx.reason : ''), link, data: { orderCode: code } });
      } else {
        await notificationService.notifyStaff({ section: 'orders', type: 'order_cancelled_customer', title: 'Khách đã hủy đơn', body: 'Khách đã hủy đơn ' + code + '.', link: '/admin/orders/' + encodeURIComponent(code), data: { orderCode: code } });
      }
    } else if (toStatus === 'return_requested') {
      await notificationService.notifyStaff({ section: 'orders', type: 'return_requested', title: 'Yêu cầu hoàn trả mới', body: 'Đơn ' + code + ' có yêu cầu hoàn trả mới.', link: '/admin/orders/' + encodeURIComponent(code) + '#return', data: { orderCode: code } });
    } else if (toStatus === 'returned') {
      // ReturnService handles detailed messages; skip generic
    } else if (toStatus === 'completed' && from === 'return_requested') {
      // rejection handled by ReturnService
    } else if (toStatus === 'completed') {
      await notificationService.notify({ to, type: 'order_completed', title: 'Đơn hàng hoàn tất', body: 'Đơn ' + code + ' đã hoàn tất.', link, data: { orderCode: code } });
    }
  } catch (e) { console.warn('[notification] order status hook failed', e && e.message); }
}
module.exports = { transition, markPaid };
