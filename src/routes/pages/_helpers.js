const fs = require('fs');
const path = require('path');
const { ACCESS_COOKIE } = require('../../services/tokenService');
const Order = require('../../model/Order');
const { canCancelOrder } = require('../../services/OrderCancellationService');
const orderPresentation = require('../../utils/orderPresentation');
const orderStatus = require('../../utils/orderStatus');

const PUBLIC_DIR = path.join(__dirname, '..', '..', 'public');

const isUsableImage = (value) => {
  if (typeof value !== 'string') return false;
  const v = value.trim();
  if (!v) return false;
  if (v.includes('cdn.example.com') || v.includes('/images/placeholder/')) return false;
  if (/^https?:\/\//i.test(v)) return true;
  if (v.startsWith('/')) {
    const full = path.join(PUBLIC_DIR, v.replace(/^\/+/, ''));
    return fs.existsSync(full);
  }
  return false;
};

const extractAccessToken = (req) => {
  const cookieToken = req.cookies ? req.cookies[ACCESS_COOKIE] : undefined;
  if (cookieToken) {
    return cookieToken;
  }
  const header = req.headers.authorization;
  if (header && header.startsWith('Bearer ')) {
    return header.slice('Bearer '.length).trim();
  }
  return null;
};

const isValidObjectId = (id) => require('mongoose').Types.ObjectId.isValid(id);

const isSafeNext = (next) => {
  if (typeof next !== 'string' || next === '') {
    return false;
  }
  if (!next.startsWith('/') || next.startsWith('//')) {
    return false;
  }
  if (next.includes('\\') || next.includes('://')) {
    return false;
  }
  return true;
};

// Giữ nguyên path nội bộ đơn giản (không query/hash, chỉ ký tự an toàn) để
// không phá vỡ hợp đồng redirect hiện có; encode đầy đủ khi có query/hash hoặc
// ký tự cần mã hoá để không mất tham số khi nằm trong ?next=.
const encodeNextTarget = (target) => {
  if (typeof target !== 'string' || target === '') return '';
  const simplePath = /^\/[A-Za-z0-9._~\-/]*$/.test(target);
  return simplePath ? target : encodeURIComponent(target);
};

/**
 * Tạo URL /login?next=... từ request hiện tại.
 * - Dùng req.originalUrl để giữ cả query.
 * - /checkout?item=... được rút gọn còn /checkout vì giỏ guest bị gộp khi
 *   đăng nhập nên _id item có thể đổi.
 */
const buildLoginRedirect = (req, fallbackPath = '/') => {
  let target = req && typeof req.originalUrl === 'string' && req.originalUrl.startsWith('/')
    ? req.originalUrl
    : fallbackPath;

  if (target === '/checkout' || target.startsWith('/checkout?')) {
    target = '/checkout';
  }

  return '/login?next=' + encodeNextTarget(target);
};

// Fallback 7 nếu model bị fake trong test vẫn giữ đúng hợp đồng thời hạn.
const RETURN_WINDOW_DAYS = Order.RETURN_WINDOW_DAYS || 7;

/**
 * Khách còn được gửi yêu cầu hoàn trả không:
 * - chỉ chủ đơn, trạng thái delivered/completed;
 * - còn trong RETURN_WINDOW_DAYS kể từ lúc giao (fallback ngày hoàn tất);
 * - chưa có yêu cầu đang chờ duyệt.
 */
const getReturnEligibility = (order, isOwner = true) => {
  const status = (order && order.status) || 'pending';
  const base = { status, windowDays: RETURN_WINDOW_DAYS };

  if (!isOwner || !['delivered', 'completed'].includes(status)) {
    return { ...base, canRequest: false, expired: false, pending: false };
  }

  const returnRequest = order.returnRequest || null;
  const pending = Boolean(returnRequest && returnRequest.status === 'pending');

  if (pending) {
    return { ...base, canRequest: false, expired: false, pending: true };
  }

  const within = orderStatus.isWithinReturnWindow(order, {
    days: RETURN_WINDOW_DAYS,
  });

  return {
    ...base,
    canRequest: within,
    expired: !within,
    pending: false,
  };
};

const buildOrderSummary = (order, role, isOwner = true) => {
  const status = order.status || 'pending';
  const returnEligibility = getReturnEligibility(order, isOwner);

  return {
    id: String(order._id),
    code: order.code || '-',
    createdAtLabel: orderPresentation.formatDate(order.createdAt),
    totalLabel: orderPresentation.formatCurrency(order.total),
    status,
    statusLabel: orderStatus.getStatusLabel(status),
    shortLabel: orderStatus.ORDER_STATUS_SHORT_LABELS[status] || orderStatus.getStatusLabel(status),
    returnBadgeLabel: orderStatus.getReturnStatusLabel(order),
    returnBadgeClass: order.returnRequest ? orderStatus.getReturnStatusClass(order) : '',
    statusClass: orderStatus.getStatusClass(status),
    paymentStatusLabel: orderPresentation.getPaymentStatusLabel(order.paymentStatus),
    canCancel: canCancelOrder({ actorRole: role, isOwner, from: status }),
    canReturn: returnEligibility.canRequest,
    returnExpired: returnEligibility.expired,
    returnPending: returnEligibility.pending,
    returnWindowDays: RETURN_WINDOW_DAYS,
    returnStatus:
      (order.returnRequest && order.returnRequest.status) || null,
    returnStatusLabel: order.returnRequest
      ? orderPresentation.getReturnRequestStatusLabel(order.returnRequest.status)
      : '',
  };
};

/**
 * Thông tin hủy đơn cho view: ai hủy (Khách hàng/Quản trị viên/Hệ thống), lúc
 * nào, lý do. Ưu tiên actorRole ghi trong statusHistory, fallback theo người hủy.
 */
const buildCancelInfo = (order) => {
  if (!order || !order.cancel) return null;

  const historyEntry = (order.statusHistory || [])
    .slice()
    .reverse()
    .find((entry) => entry.status === 'cancelled');

  const actor =
    (historyEntry && (historyEntry.actorRole || historyEntry.actor)) ||
    (order.cancel.by ? 'admin' : 'system');

  return {
    reasonCode: order.cancel.reasonCode || '',
    note: order.cancel.note || '',
    reason: order.cancel.reason || '',
    atLabel: orderPresentation.formatDate(order.cancel.at),
    by: actor,
    byLabel: orderStatus.getActorLabel(actor),
  };
};

const buildOrderDetail = (order, role, isOwner) => {
  const status = order.status || 'pending';
  const returnEligibility = getReturnEligibility(order, isOwner);
  const address = order.shippingAddress || {};
  const addressLines = [address.detail, address.ward, address.district, address.province]
    .filter(Boolean)
    .join(', ');

  return {
    id: String(order._id),
    code: order.code || '-',
    createdAtLabel: orderPresentation.formatDate(order.createdAt),
    updatedAtLabel: orderPresentation.formatDate(order.updatedAt),
    status,
    statusLabel: orderStatus.getStatusLabel(status),
    statusClass: orderStatus.getStatusClass(status),
    paymentStatusLabel: orderPresentation.getPaymentStatusLabel(order.paymentStatus),
    paymentMethodLabel: orderPresentation.getPaymentMethodLabel(order.paymentMethod),
    items: (order.items || []).map((item) => {
      const populatedProduct = item.product && typeof item.product === 'object' ? item.product : null;
      const productImages = populatedProduct && Array.isArray(populatedProduct.images)
        ? populatedProduct.images.filter(isUsableImage)
        : [];
      const snapshotImage = isUsableImage(item.image) ? String(item.image).trim() : '';
      return {
        productId: String((populatedProduct && populatedProduct._id) || item.product || ''),
        productSlug: populatedProduct ? (populatedProduct.slug || '') : '',
        name: item.name || (populatedProduct && populatedProduct.name) || 'Sản phẩm',
        // Ưu tiên ảnh hiện tại của sản phẩm khi snapshot rỗng/ảnh cũ hỏng (chỉ phục vụ hiển thị).
        image: snapshotImage || productImages[0] || '',
        sku: item.sku || '-',
        size: item.size || '-',
        color: item.color || '-',
        qty: Number(item.qty) || 0,
        unitPriceLabel: orderPresentation.formatCurrency(item.unitPrice),
        lineTotalLabel: orderPresentation.formatCurrency(item.lineTotal),
      };
    }),
    shipping: {
      fullName: address.fullName || '-',
      phone: address.phone || '-',
      address: addressLines || '-',
    },
    note: order.note || '',
    subtotalLabel: orderPresentation.formatCurrency(order.subtotal),
    shippingFeeLabel: orderPresentation.formatCurrency(order.shippingFee),
    discount: Number(order.discount) || 0,
    discountLabel: orderPresentation.formatCurrency(order.discount),
    totalLabel: orderPresentation.formatCurrency(order.total),
    statusHistory: (order.statusHistory || []).map((entry) => ({
      status: entry.status || 'pending',
      statusLabel: orderStatus.getStatusLabel(entry.status),
      at: entry.at,
      atLabel: orderPresentation.formatDate(entry.at),
      note: entry.note || '',
      actor: entry.actor || entry.actorRole || 'system',
      actorLabel: orderStatus.getActorLabel(entry.actor || entry.actorRole || 'system'),
    })),
    shipment: {
      carrier: (order.shipment && order.shipment.carrier) || '',
      trackingCode: (order.shipment && order.shipment.trackingCode) || '',
      shippedAtLabel: orderPresentation.formatDate(order.shipment && order.shipment.shippedAt),
      deliveredAtLabel: orderPresentation.formatDate(order.shipment && order.shipment.deliveredAt),
    },
    completedAtLabel: orderPresentation.formatDate(order.completedAt),
    canCancel: canCancelOrder({ actorRole: role, isOwner, from: status }),
    canCancelCustomer: Boolean(
      isOwner && ['pending', 'confirmed'].includes(status),
    ),
    canConfirmReceived: Boolean(isOwner && status === 'delivered'),
    cancel: buildCancelInfo(order),
    returnRequest: order.returnRequest
      ? {
          reason: order.returnRequest.reason || '',
          status: order.returnRequest.status || 'pending',
          statusLabel: orderPresentation.getReturnRequestStatusLabel(
            order.returnRequest.status,
          ),
          displayLabel: orderStatus.getReturnStatusLabel(order),
          reasonCode: order.returnRequest.reasonCode || 'other',
          reasonLabel: orderStatus.RETURN_REASON_LABELS[order.returnRequest.reasonCode] || 'Lý do khác',
          images: Array.isArray(order.returnRequest.images)
            ? order.returnRequest.images.filter((url) => typeof url === 'string' && url)
            : [],
          trackingCode: (order.returnRequest.dropoff && order.returnRequest.dropoff.trackingCode)
            || (order.returnRequest.pickup && order.returnRequest.pickup.trackingCode)
            || '',
          timeline: Array.isArray(order.returnRequest.timeline) ? order.returnRequest.timeline : [],
          shipDeadlineAtLabel: orderPresentation.formatDate(order.returnRequest.shipDeadlineAt),
          requestedAtLabel: orderPresentation.formatDate(
            order.returnRequest.requestedAt,
          ),
          adminNote: order.returnRequest.adminNote || '',
          resolvedAtLabel: orderPresentation.formatDate(
            order.returnRequest.resolvedAt,
          ),
        }
      : null,
    canReturn: returnEligibility.canRequest,
    returnExpired: returnEligibility.expired,
    returnPending: returnEligibility.pending,
    returnWindowDays: RETURN_WINDOW_DAYS,
    returnWindowDaysLeft: returnEligibility.canRequest
      ? Math.max(0, Math.ceil((new Date(orderStatus.getReturnWindowStart(order)).getTime()
        + RETURN_WINDOW_DAYS * 86400000 - Date.now()) / 86400000))
      : null,
  };
};

const ORDER_STATUS_KEYS = orderStatus.ORDER_STATUSES;

const queryValue = (req, name) => {
  const value = req.query ? req.query[name] : undefined;
  if (Array.isArray(value)) return String(value[0] || '');
  return String(value == null ? '' : value);
};

const escapeRegex = (value) => String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const countOrdersByStatus = async (userId) => {
  const counts = {};
  await Promise.all(
    ORDER_STATUS_KEYS.map(async (status) => {
      counts[status] = await Order.countDocuments({ user: userId, status });
    })
  );
  return counts;
};

const parsePositive = (value, fallback) => {
  const parsed = parseInt(value, 10);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : fallback;
};

module.exports = {
  extractAccessToken,
  isValidObjectId,
  isSafeNext,
  buildLoginRedirect,
  buildOrderSummary,
  buildOrderDetail,
  getReturnEligibility,
  ORDER_STATUS_KEYS,
  queryValue,
  escapeRegex,
  countOrdersByStatus,
  parsePositive,
};
