const { ACCESS_COOKIE } = require('../../services/tokenService');
const Order = require('../../model/Order');
const { canCancelOrder } = require('../../services/OrderCancellationService');
const orderPresentation = require('../../utils/orderPresentation');
const orderStatus = require('../../utils/orderStatus');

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

const buildOrderSummary = (order, role, isOwner = true) => {
  const status = order.status || 'pending';
  return {
    id: String(order._id),
    code: order.code || '-',
    createdAtLabel: orderPresentation.formatDate(order.createdAt),
    totalLabel: orderPresentation.formatCurrency(order.total),
    status,
    statusLabel: orderStatus.getStatusLabel(status),
    statusClass: orderStatus.getStatusClass(status),
    canCancel: canCancelOrder({ actorRole: role, isOwner, from: status }),
  };
};

const buildOrderDetail = (order, role, isOwner) => {
  const status = order.status || 'pending';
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
    items: (order.items || []).map((item) => ({
      name: item.name || 'Sản phẩm',
      image: item.image || '',
      sku: item.sku || '-',
      size: item.size || '-',
      color: item.color || '-',
      qty: Number(item.qty) || 0,
      unitPriceLabel: orderPresentation.formatCurrency(item.unitPrice),
      lineTotalLabel: orderPresentation.formatCurrency(item.lineTotal),
    })),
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
  ORDER_STATUS_KEYS,
  queryValue,
  escapeRegex,
  countOrdersByStatus,
  parsePositive,
};
