'use strict';

const mongoose = require('mongoose');
const Order = require('../model/Order');
const notificationService = require('./notificationService');
const ErrorResponse = require('../utils/appError');
const { isWithinReturnWindow, normalizeReturnStatus } = require('../utils/orderStatus');
const { restoreStock } = require('./ProductsServices');
const {
  AUDIT_ACTIONS,
  TARGET_TYPES,
  buildAuditEvent,
  publishAuditEvent,
} = require('./auditEvent');

const orderError = (code, message, statusCode) => {
  const error = new ErrorResponse(message, statusCode);
  error.code = code;
  return error;
};

const isValidId = (id) => mongoose.Types.ObjectId.isValid(id);

/** Ảnh bằng chứng: tối đa 6, chỉ nhận URL do endpoint upload trả về. */
const RETURN_IMAGE_MAX = Number(Order.RETURN_IMAGE_MAX) || 6;
const RETURN_UPLOAD_PREFIX = '/uploads/returns/';
const RETURN_IMAGE_EXTENSIONS = /\.(jpe?g|png|gif|webp)$/i;

/**
 * URL ảnh hợp lệ phải nằm dưới /uploads/returns/<orderCode>/ và tên file bắt
 * đầu bằng <userId>- (do endpoint upload tạo ra cho đúng đơn/khách).
 */
const isReturnImageUrlForOrder = (url, order, userId) => {
  if (typeof url !== 'string' || !url) return false;
  if (url.includes('..') || url.includes('\\')) return false;
  const code = String((order && order.code) || '');
  const owner = String(userId || '');
  if (!code || !owner) return false;
  const prefix = `${RETURN_UPLOAD_PREFIX}${code}/${owner}-`;
  if (!url.startsWith(prefix)) return false;
  const filename = url.slice(prefix.length);
  return RETURN_IMAGE_EXTENSIONS.test(filename) && !filename.includes('/');
};

/** Lọc + kiểm tra danh sách ảnh; ném 422 nếu vi phạm hợp đồng. */
const normalizeReturnImages = (images, { order, userId, required = false } = {}) => {
  if (images === undefined || images === null) {
    if (required) {
      throw orderError('ORDER_RETURN_IMAGES_REQUIRED', 'Vui lòng thêm ít nhất 1 ảnh bằng chứng', 422);
    }
    return [];
  }
  if (!Array.isArray(images)) {
    throw orderError('ORDER_RETURN_IMAGES_INVALID', 'Danh sách ảnh không hợp lệ', 422);
  }
  const cleaned = images.filter((url) => typeof url === 'string' && url.trim()).map((url) => url.trim());
  if (required && cleaned.length < 1) {
    throw orderError('ORDER_RETURN_IMAGES_REQUIRED', 'Vui lòng thêm ít nhất 1 ảnh bằng chứng', 422);
  }
  if (cleaned.length > RETURN_IMAGE_MAX) {
    throw orderError(
      'ORDER_RETURN_IMAGES_LIMIT',
      `Chỉ được gửi tối đa ${RETURN_IMAGE_MAX} ảnh bằng chứng`,
      422,
    );
  }
  const invalid = cleaned.find((url) => !isReturnImageUrlForOrder(url, order, userId));
  if (invalid) {
    throw orderError('ORDER_RETURN_IMAGE_INVALID', 'Ảnh bằng chứng không hợp lệ cho đơn hàng này', 422);
  }
  return cleaned;
};

const findOrder = async (orderIdOrCode) => {
  const key = String(orderIdOrCode || '').trim();
  if (!key) return null;
  if (isValidId(key)) return Order.findById(key);
  const upper = key.toUpperCase();
  let order = await Order.findOne({ code: upper });
  if (order) return order;
  const escaped = key.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return Order.findOne({ code: new RegExp(`^${escaped}$`, 'i') });
};

/** Dữ liệu cũ: 'returned' + 'approved' được coi như đã hoàn tiền. */
const displayStatus = (order) => normalizeReturnStatus(order);

/**
 * Kiểm tra quá hạn gửi hàng (lazy). Trả về order đã cập nhật nếu hết hạn,
 * ngược lại trả lại order ban đầu.
 */
async function applyLazyExpiry(order, { actorId = null } = {}) {
  if (!order || order.status !== 'return_requested') return order;
  const rr = order.returnRequest || {};
  const status = rr.status;
  if (!['approved'].includes(status)) return order;
  const deadline = rr.shipDeadlineAt ? new Date(rr.shipDeadlineAt).getTime() : NaN;
  if (!Number.isFinite(deadline) || Date.now() <= deadline) return order;

  const at = new Date();
  const patch = {
    status: 'expired',
    resolvedAt: at,
    resolvedBy: actorId || rr.resolvedBy || null,
    timelineEntry: timelineEntry('expired', at, actorId, 'Quá hạn gửi hàng, yêu cầu hoàn trả bị hủy'),
  };
  try {
    return await commitReturnPatch(order, patch, {
      status: 'completed',
      actorId,
      actorRole: 'system',
    });
  } catch (error) {
    if (error.code === 'ORDER_STATUS_CONFLICT') return order;
    throw error;
  }
}

function timelineEntry(status, at, by, note = '') {
  return {
    status,
    at,
    by: isValidId(by) ? by : null,
    note: String(note || '').slice(0, 500),
  };
}

/** Tạo snapshot returnRequest mới, giữ toàn bộ field cũ và chỉ override patch. */
function buildReturnPatch(order, patch) {
  const current = (order && order.returnRequest) || {};
  const timeline = Array.isArray(current.timeline) ? [...current.timeline] : [];
  if (patch.timelineEntry) timeline.push(patch.timelineEntry);

  return {
    reasonCode: current.reasonCode || 'other',
    reason: current.reason || '',
    images: Array.isArray(current.images)
      ? current.images.filter((url) => typeof url === 'string' && url).slice(0, RETURN_IMAGE_MAX)
      : [],
    requestedAt: current.requestedAt || null,
    requestedBy: current.requestedBy || null,
    status: patch.status,
    method: patch.method !== undefined ? patch.method : (current.method || null),
    pickup: patch.pickup !== undefined ? patch.pickup : (current.pickup || null),
    dropoff: patch.dropoff !== undefined ? patch.dropoff : (current.dropoff || null),
    approvedAt: patch.approvedAt !== undefined ? patch.approvedAt : (current.approvedAt || null),
    shipDeadlineAt: patch.shipDeadlineAt !== undefined ? patch.shipDeadlineAt : (current.shipDeadlineAt || null),
    receivedAt: patch.receivedAt !== undefined ? patch.receivedAt : (current.receivedAt || null),
    inspection: patch.inspection !== undefined ? patch.inspection : (current.inspection || null),
    refund: patch.refund !== undefined ? patch.refund : (current.refund || null),
    adminNote: patch.adminNote !== undefined ? patch.adminNote : (current.adminNote || ''),
    rejectReason: patch.rejectReason !== undefined ? patch.rejectReason : (current.rejectReason || ''),
    resolvedAt: patch.resolvedAt !== undefined ? patch.resolvedAt : (current.resolvedAt || null),
    resolvedBy: patch.resolvedBy !== undefined ? patch.resolvedBy : (current.resolvedBy || null),
    timeline,
  };
}

async function publishReturnAudit({ action, actorId, actorRole, order, fromStatus, toStatus }) {
  await publishAuditEvent(
    buildAuditEvent({
      actorId: String(actorId || ''),
      actorRole,
      action,
      targetType: TARGET_TYPES.ORDER,
      targetId: String(order._id),
      before: { status: order.status, returnStatus: displayStatus(order) },
      after: { status: toStatus || order.status, returnStatus: order.returnRequest && order.returnRequest.status },
    }),
  );
}

const RETURN_ACTIONS = Object.freeze({
  approve: { from: ['pending'], to: 'approved' },
  reject: { from: ['pending'], to: 'rejected' },
  confirm_pickup: { from: ['approved'], to: 'approved' },
  mark_shipping: { from: ['approved'], to: 'shipping_back' },
  receive: { from: ['shipping_back'], to: 'received' },
  refund: { from: ['received'], to: 'refunded' },
  reject_after_inspection: { from: ['received'], to: 'rejected' },
});

/**
 * Khách gửi yêu cầu hoàn trả. Chỉ một yêu cầu đang hoạt động cho mỗi đơn.
 */
async function requestReturn(orderIdOrCode, { userId, reasonCode, reason, images = null } = {}) {
  const order = await findOrder(orderIdOrCode);
  if (!order) throw orderError('ORDER_NOT_FOUND', 'Đơn hàng không tồn tại', 404);

  const ownerId = order.user && order.user._id ? order.user._id : order.user;
  if (String(ownerId) !== String(userId)) {
    throw orderError('ORDER_FORBIDDEN', 'Bạn không có quyền yêu cầu hoàn trả đơn này', 403);
  }
  if (!['delivered', 'completed'].includes(order.status)) {
    throw orderError('ORDER_RETURN_STATUS_INVALID', 'Đơn hàng chưa đủ điều kiện hoàn trả', 409);
  }
  if (order.returnRequest && ['pending', 'approved', 'shipping_back', 'received'].includes(displayStatus(order))) {
    throw orderError('ORDER_RETURN_ALREADY_ACTIVE', 'Đơn hàng đã có yêu cầu hoàn trả đang xử lý', 409);
  }
  if (!String(reason || '').trim()) {
    throw orderError('ORDER_RETURN_REASON_REQUIRED', 'Vui lòng nhập lý do hoàn trả', 400);
  }
  if (!isWithinReturnWindow(order, { days: Order.RETURN_WINDOW_DAYS })) {
    throw orderError('ORDER_RETURN_WINDOW_EXPIRED', `Đã quá thời hạn hoàn trả ${Order.RETURN_WINDOW_DAYS} ngày`, 409);
  }

  const allowedReasonCodes = Array.isArray(Order.RETURN_REASON_CODES)
    ? Order.RETURN_REASON_CODES
    : ['defective', 'wrong_size', 'wrong_item', 'not_as_described', 'missing_item', 'other'];
  if (reasonCode && !allowedReasonCodes.includes(String(reasonCode))) {
    throw orderError('ORDER_RETURN_REASON_INVALID', 'Mã lý do hoàn trả không hợp lệ', 422);
  }

  // Chỉ yêu cầu ảnh khi client gửi trường images (trang hoàn trả mới) hoặc
  // reasonCode; payload cũ chỉ có `reason` vẫn được giữ tương thích.
  const imagesProvided = images !== null && images !== undefined;
  const imageList = normalizeReturnImages(images, {
    order,
    userId,
    required: imagesProvided || Boolean(reasonCode),
  });

  const at = new Date();
  const entry = timelineEntry('pending', at, userId, reason);
  const request = {
    reasonCode: reasonCode || 'other',
    reason: String(reason).trim().slice(0, 2000),
    images: imageList,
    requestedAt: at,
    requestedBy: isValidId(userId) ? userId : null,
    status: 'pending',
    timeline: [entry],
  };

  const updated = await Order.findOneAndUpdate(
    {
      _id: order._id,
      status: order.status,
      $or: [{ returnRequest: null }, { 'returnRequest.status': { $nin: ['pending', 'approved', 'shipping_back', 'received'] } }],
    },
    {
      $set: { status: 'return_requested', returnRequest: request },
      $push: { statusHistory: timelineEntry('return_requested', at, userId, `Yêu cầu hoàn trả: ${request.reason}`) },
    },
    { new: true, runValidators: true },
  );

  if (!updated) {
    throw orderError('ORDER_STATUS_CONFLICT', 'Trạng thái đơn đã thay đổi, thử lại', 409);
  }

  await publishReturnAudit({
    action: AUDIT_ACTIONS.CUSTOMER_ORDER_RETURN_REQUESTED,
    actorId: userId,
    actorRole: 'customer',
    order,
    fromStatus: order.status,
    toStatus: 'return_requested',
  });

  return updated;
}

/**
 * Khách chọn cách gửi hàng về (sau khi shop duyệt).
 * dropoff có carrier+trackingCode -> shipping_back ngay; pickup chỉ lưu lịch.
 */
async function setReturnMethod(orderIdOrCode, { userId, method, pickup, dropoff } = {}) {
  const order = await applyLazyExpiry(await findOrder(orderIdOrCode), { actorId: userId });
  if (!order) throw orderError('ORDER_NOT_FOUND', 'Đơn hàng không tồn tại', 404);
  const rr = order.returnRequest || {};
  const ownerId = order.user && order.user._id ? order.user._id : order.user;
  if (String(ownerId) !== String(userId)) {
    throw orderError('ORDER_FORBIDDEN', 'Bạn không có quyền thao tác yêu cầu này', 403);
  }
  if (order.status !== 'return_requested' || rr.status !== 'approved') {
    throw orderError('ORDER_RETURN_STATUS_INVALID', 'Yêu cầu hoàn trả chưa được duyệt hoặc đã xử lý', 409);
  }
  if (!['pickup', 'dropoff'].includes(method)) {
    throw orderError('ORDER_RETURN_METHOD_INVALID', 'Cách gửi hàng không hợp lệ', 400);
  }

  const at = new Date();
  const patch = {
    method,
    pickup: method === 'pickup'
      ? {
          date: pickup && pickup.date ? new Date(pickup.date) : null,
          note: String((pickup && pickup.note) || '').slice(0, 500),
          address: String((pickup && pickup.address) || order.shippingAddress
            ? [order.shippingAddress.detail, order.shippingAddress.ward, order.shippingAddress.district, order.shippingAddress.province].filter(Boolean).join(', ')
            : '').slice(0, 300),
          carrier: '',
          trackingCode: '',
        }
      : (rr.pickup || null),
    dropoff: method === 'dropoff'
      ? {
          carrier: String((dropoff && dropoff.carrier) || '').slice(0, 120),
          trackingCode: String((dropoff && dropoff.trackingCode) || '').slice(0, 120),
          handedOverAt: null,
        }
      : (rr.dropoff || null),
  };

  const toShipping = method === 'dropoff' && Boolean(patch.dropoff.carrier && patch.dropoff.trackingCode);
  if (toShipping) {
    patch.dropoff.handedOverAt = at;
    patch.status = 'shipping_back';
    patch.timelineEntry = timelineEntry('shipping_back', at, userId, 'Khách đã gửi hàng về qua bưu cục');
  } else {
    patch.timelineEntry = timelineEntry('approved', at, userId, method === 'pickup' ? 'Khách chọn shipper đến lấy hàng' : 'Khách chọn tự gửi hàng');
  }

  return commitReturnPatch(order, patch, { status: order.status, actorId: userId, actorRole: 'customer' });
}

/** Khách báo đã gửi hàng (dropoff) hoặc xác nhận mã vận đơn do admin gán (pickup). */
async function markShippingBack(orderIdOrCode, { userId, carrier, trackingCode } = {}) {
  const order = await applyLazyExpiry(await findOrder(orderIdOrCode), { actorId: userId });
  if (!order) throw orderError('ORDER_NOT_FOUND', 'Đơn hàng không tồn tại', 404);
  const rr = order.returnRequest || {};
  const ownerId = order.user && order.user._id ? order.user._id : order.user;
  if (String(ownerId) !== String(userId)) {
    throw orderError('ORDER_FORBIDDEN', 'Bạn không có quyền thao tác yêu cầu này', 403);
  }
  if (order.status !== 'return_requested' || !['approved', 'shipping_back'].includes(rr.status)) {
    throw orderError('ORDER_RETURN_STATUS_INVALID', 'Không thể cập nhật vận đơn ở trạng thái hiện tại', 409);
  }
  if (!String(carrier || '').trim() || !String(trackingCode || '').trim()) {
    throw orderError('ORDER_RETURN_TRACKING_REQUIRED', 'Vui lòng nhập đơn vị vận chuyển và mã vận đơn', 400);
  }

  const at = new Date();
  const patch = {
    status: 'shipping_back',
    method: rr.method || 'dropoff',
    dropoff: {
      carrier: String(carrier).trim().slice(0, 120),
      trackingCode: String(trackingCode).trim().slice(0, 120),
      handedOverAt: rr.dropoff && rr.dropoff.handedOverAt ? rr.dropoff.handedOverAt : at,
    },
    timelineEntry: timelineEntry('shipping_back', at, userId, 'Khách đã gửi hàng hoàn về'),
  };
  return commitReturnPatch(order, patch, { status: order.status, actorId: userId, actorRole: 'customer' });
}

/** Khách hủy yêu cầu khi còn pending/approved và chưa gửi hàng. */
async function cancelReturn(orderIdOrCode, { userId } = {}) {
  const order = await applyLazyExpiry(await findOrder(orderIdOrCode), { actorId: userId });
  if (!order) throw orderError('ORDER_NOT_FOUND', 'Đơn hàng không tồn tại', 404);
  const rr = order.returnRequest || {};
  const ownerId = order.user && order.user._id ? order.user._id : order.user;
  if (String(ownerId) !== String(userId)) {
    throw orderError('ORDER_FORBIDDEN', 'Bạn không có quyền hủy yêu cầu này', 403);
  }
  if (order.status !== 'return_requested' || !['pending', 'approved'].includes(rr.status)) {
    throw orderError('ORDER_RETURN_STATUS_INVALID', 'Chỉ có thể hủy khi yêu cầu chờ duyệt hoặc chờ gửi hàng', 409);
  }

  const at = new Date();
  const patch = {
    status: 'cancelled',
    resolvedAt: at,
    resolvedBy: isValidId(userId) ? userId : null,
    timelineEntry: timelineEntry('cancelled', at, userId, 'Khách hủy yêu cầu hoàn trả'),
  };
  return commitReturnPatch(order, patch, { status: 'completed', actorId: userId, actorRole: 'customer' });
}

/** Ghi snapshot returnRequest + timeline + (tuỳ chọn) đổi status đơn bằng một CAS. */
async function commitReturnPatch(order, patch, { status, actorId, actorRole, restoreStock: shouldRestore = false, extraSet = {} } = {}) {
  const at = patch.timelineEntry ? patch.timelineEntry.at : new Date();
  const rrSnapshot = buildReturnPatch(order, patch);
  const historyNote = patch.timelineEntry ? patch.timelineEntry.note : '';

  const $set = { 'returnRequest': rrSnapshot, ...extraSet };
  if (status) $set.status = status;
  if (shouldRestore) $set.stockRestoredAt = at;

  const updated = await Order.findOneAndUpdate(
    {
      _id: order._id,
      status: order.status,
      'returnRequest.status': order.returnRequest && order.returnRequest.status,
    },
    {
      $set,
      $push: {
        statusHistory: timelineEntry(status || order.status, at, actorId, historyNote),
      },
    },
    { new: true, runValidators: false },
  );

  if (!updated) {
    throw orderError('ORDER_STATUS_CONFLICT', 'Trạng thái yêu cầu đã thay đổi, thử lại', 409);
  }

  if (shouldRestore && !order.stockRestoredAt) {
    try {
      await restoreStock((order.items || []).map((item) => ({
        productId: item.product,
        variantSku: item.sku,
        qty: item.qty,
      })));
    } catch (error) {
      console.error(`[return] hoan kho that bai don ${String(order._id)}: ${error.message}`);
    }
  }

  return updated;
}

/**
 * Admin xử lý yêu cầu hoàn trả. Mỗi action validate riêng tại đây (ngoài validator/schema).
 */
async function adminAction(orderIdOrCode, { action, actorId, note = '', ...payload } = {}) {
  const order = await applyLazyExpiry(await findOrder(orderIdOrCode), { actorId });
  if (!order) throw orderError('ORDER_NOT_FOUND', 'Đơn hàng không tồn tại', 404);

  const rule = RETURN_ACTIONS[action];
  if (!rule) throw orderError('ORDER_RETURN_ACTION_INVALID', 'Hành động không hợp lệ', 400);
  const rr = order.returnRequest || {};
  const currentStatus = rr.status;
  if (!rule.from.includes(currentStatus)) {
    throw orderError('ORDER_RETURN_STATUS_INVALID', `Không thể thực hiện ${action} ở trạng thái ${currentStatus}`, 409);
  }

  const at = new Date();
  const rawNote = String(note || '').trim();
  let status = order.status;
  const patch = { status: rule.to, resolvedAt: at, resolvedBy: isValidId(actorId) ? actorId : null };
  let restore = false;
  let auditAction = AUDIT_ACTIONS.ADMIN_ORDER_STATUS_CHANGED;

  if (action === 'approve') {
    const deadlineDays = Number(Order.RETURN_SHIP_DEADLINE_DAYS) || 3;
    patch.approvedAt = at;
    patch.shipDeadlineAt = new Date(at.getTime() + deadlineDays * 24 * 60 * 60 * 1000);
    patch.method = null;
    patch.timelineEntry = timelineEntry('approved', at, actorId, rawNote || 'Shop đã duyệt yêu cầu hoàn trả');
    auditAction = AUDIT_ACTIONS.ADMIN_ORDER_RETURN_APPROVED;
  } else if (action === 'reject') {
    if (!rawNote) throw orderError('ORDER_RETURN_REASON_REQUIRED', 'Từ chối yêu cầu phải có lý do', 400);
    patch.rejectReason = rawNote;
    patch.adminNote = rawNote;
    patch.timelineEntry = timelineEntry('rejected', at, actorId, rawNote);
    status = 'completed';
    auditAction = AUDIT_ACTIONS.ADMIN_ORDER_RETURN_REJECTED;
  } else if (action === 'confirm_pickup') {
    const date = payload.date ? new Date(payload.date) : null;
    if (!date || Number.isNaN(date.getTime())) {
      throw orderError('ORDER_RETURN_PICKUP_DATE_REQUIRED', 'Vui lòng chọn ngày lấy hàng hợp lệ', 400);
    }
    patch.pickup = {
      date,
      note: String(payload.note || '').slice(0, 500),
      address: String(payload.address || (rr.pickup && rr.pickup.address) || '').slice(0, 300),
      carrier: String(payload.carrier || '').slice(0, 120),
      trackingCode: String(payload.trackingCode || '').slice(0, 120),
    };
    patch.timelineEntry = timelineEntry('approved', at, actorId, rawNote || 'Shop đã xác nhận lịch lấy hàng');
  } else if (action === 'mark_shipping') {
    const carrier = String(payload.carrier || (rr.pickup && rr.pickup.carrier) || '').trim();
    const trackingCode = String(payload.trackingCode || (rr.pickup && rr.pickup.trackingCode) || '').trim();
    if (!carrier || !trackingCode) {
      throw orderError('ORDER_RETURN_TRACKING_REQUIRED', 'Vui lòng nhập đơn vị vận chuyển và mã vận đơn', 400);
    }
    patch.pickup = { ...(rr.pickup || {}), carrier, trackingCode };
    patch.timelineEntry = timelineEntry('shipping_back', at, actorId, rawNote || 'Shipper đã lấy hàng hoàn về');
  } else if (action === 'receive') {
    const result = payload.result;
    if (!['ok', 'damaged', 'wrong_item'].includes(result)) {
      throw orderError('ORDER_RETURN_INSPECTION_INVALID', 'Vui lòng chọn kết quả kiểm tra', 400);
    }
    patch.receivedAt = at;
    patch.inspection = {
      result,
      note: String(payload.note || '').slice(0, 500),
      restock: Boolean(payload.restock),
    };
    patch.timelineEntry = timelineEntry('received', at, actorId, rawNote || 'Shop đã nhận và đang kiểm tra hàng');
  } else if (action === 'refund') {
    if (rr.inspection && rr.inspection.result === 'damaged' && !payload.force) {
      throw orderError('ORDER_RETURN_INSPECTION_BLOCKED', 'Hàng bị lỗi: cần xác nhận lại trước khi hoàn tiền', 409);
    }
    patch.refund = {
      amount: Number(payload.amount) >= 0 ? Number(payload.amount) : Number(order.total) || 0,
      at,
      by: isValidId(actorId) ? actorId : null,
    };
    patch.timelineEntry = timelineEntry('refunded', at, actorId, rawNote || 'Shop đã hoàn tiền');
    status = 'returned';
    restore = Boolean(rr.inspection && rr.inspection.restock);
    patch.adminNote = rawNote || rr.adminNote || '';
  } else if (action === 'reject_after_inspection') {
    if (!rawNote) throw orderError('ORDER_RETURN_REASON_REQUIRED', 'Từ chối sau kiểm tra phải có lý do', 400);
    patch.rejectReason = rawNote;
    patch.adminNote = rawNote;
    patch.timelineEntry = timelineEntry('rejected', at, actorId, rawNote);
    status = 'completed';
    auditAction = AUDIT_ACTIONS.ADMIN_ORDER_RETURN_REJECTED;
  }

  const extraSet = {};
  if (status === 'returned' && order.paymentStatus === 'paid') {
    extraSet.paymentStatus = 'refunded';
  }

  const updated = await commitReturnPatch(order, patch, {
    status,
    actorId,
    actorRole: 'admin',
    restoreStock: restore,
    extraSet,
  });

  await publishReturnAudit({
    action: auditAction,
    actorId,
    actorRole: 'admin',
    order,
    fromStatus: order.status,
    toStatus: status,
  });

  updated.from = order.status;
  return updated;
}

/** Job/tư vấn: tìm các yêu cầu approved quá hạn gửi hàng (lazy). */
const expiredShippingFilter = () => ({
  status: 'return_requested',
  'returnRequest.status': 'approved',
  'returnRequest.shipDeadlineAt': { $lt: new Date() },
});


async function notifyReturnAction(order, ctx) {
  try {
    const code = order.code || String(order._id);
    const link = '/orders/' + encodeURIComponent(code);
    const to = order.user;
    if (ctx.action === 'approve') {
      const deadline = ctx.shipDeadlineAt ? new Date(ctx.shipDeadlineAt).toLocaleDateString('vi-VN') : '';
      await notificationService.notify({ to, type: 'return_approved', title: 'Y?u c?u ho?n tr? ???c duy?t', body: 'Y?u c?u ho?n tr? cho ??n ' + code + ' ?? ???c duy?t.' + (deadline ? ' H?n g?i h?ng: ' + deadline + '.' : ''), link: link + '#return', data: { orderCode: code } });
    } else if (ctx.action === 'reject') {
      await notificationService.notify({ to, type: 'return_rejected', title: 'Y?u c?u ho?n tr? b? t? ch?i', body: 'Y?u c?u ho?n tr? cho ??n ' + code + ' b? t? ch?i.' + (ctx.note ? ' L? do: ' + ctx.note : ''), link: link + '#return', data: { orderCode: code } });
    } else if (ctx.action === 'receive') {
      await notificationService.notify({ to, type: 'return_received', title: 'Shop ?? nh?n h?ng ho?n', body: 'Shop ?? nh?n h?ng ho?n cho ??n ' + code + '.', link: link + '#return', data: { orderCode: code } });
    } else if (ctx.action === 'refund') {
      await notificationService.notify({ to, type: 'return_refunded', title: '?? ho?n ti?n', body: '??n ' + code + ' ?? ???c ho?n ti?n.', link: link + '#return', data: { orderCode: code } });
    } else if (ctx.action === 'reject_after_inspection') {
      await notificationService.notify({ to, type: 'return_rejected', title: 'Y?u c?u ho?n tr? b? t? ch?i', body: 'Y?u c?u ho?n tr? cho ??n ' + code + ' b? t? ch?i sau ki?m tra.' + (ctx.note ? ' L? do: ' + ctx.note : ''), link: link + '#return', data: { orderCode: code } });
    } else if (ctx.action === 'confirm_pickup') {
      await notificationService.notify({ to, type: 'return_pickup_confirmed', title: '?? x?c nh?n l?ch l?y h?ng ho?n', body: 'Shop ?? x?c nh?n l?ch l?y h?ng ho?n cho ??n ' + code + '.', link: link + '#return', data: { orderCode: code } });
    }
  } catch (e) { console.warn('[notification] return action hook failed', e && e.message); }
}
module.exports = {
  RETURN_ACTIONS,
  RETURN_IMAGE_MAX,
  RETURN_UPLOAD_PREFIX,
  isReturnImageUrlForOrder,
  normalizeReturnImages,
  applyLazyExpiry,
  displayStatus,
  requestReturn,
  setReturnMethod,
  markShippingBack,
  cancelReturn,
  adminAction,
  expiredShippingFilter,
  findOrder,
};
