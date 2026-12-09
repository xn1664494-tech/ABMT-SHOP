const Order = require('../model/Order');
const User = require('../model/User');
const { escapeRegex, buildPagination } = require('../utils/productFilter');
const orderPresentation = require('../utils/orderPresentation');
const orderStatus = require('../utils/orderStatus');
const { ADMIN_ORDER_LIST_FIELDS } = require('../utils/orderFields');

const PAGE_SIZE = 15;

const toText = (value) => {
  if (value === undefined || value === null || Array.isArray(value)) return '';
  return String(value).trim().slice(0, 100);
};

const RETURN_SUB_STATUS_GROUPS = Object.freeze({
  pending: ['pending'],
  approved: ['approved'],
  shipping_back: ['shipping_back'],
  received: ['received'],
  refunded: ['refunded'],
  closed: ['rejected', 'cancelled', 'expired'],
});

const formatDateParts = (value) => {
  const date = value ? new Date(value) : null;
  if (!date || Number.isNaN(date.getTime())) return { date: '-', time: '' };
  return {
    date: date.toLocaleDateString('vi-VN'),
    time: date.toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' }),
  };
};

const listOrders = async (query = {}) => {
  const { page, limit, skip } = buildPagination({
    page: query.page,
    limit: String(PAGE_SIZE),
  });

  const status = toText(query.status);
  const returnStatus = toText(query.returnStatus);
  const filter = {};

  if (status === 'returns') {
    filter.status = { $in: ['return_requested', 'returned'] };
    if (returnStatus && RETURN_SUB_STATUS_GROUPS[returnStatus]) {
      filter['returnRequest.status'] = { $in: RETURN_SUB_STATUS_GROUPS[returnStatus] };
    }
  } else if (status && status !== 'all' && orderStatus.ORDER_STATUSES.includes(status)) {
    filter.status = status;
  }

  const fromRaw = toText(query.from);
  const toRaw = toText(query.to);
  const parseDay = (value) => {
    if (!value) return null;
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? null : date;
  };
  const fromDate = parseDay(fromRaw);
  const toDate = parseDay(toRaw);
  if (fromDate || toDate) {
    filter.createdAt = {};
    if (fromDate) filter.createdAt.$gte = fromDate;
    if (toDate) {
      const end = new Date(toDate);
      end.setDate(end.getDate() + 1);
      filter.createdAt.$lt = end;
    }
  }

  const keyword = toText(query.q);
  if (keyword) {
    const pattern = new RegExp(escapeRegex(keyword), 'i');
    let userIds = [];
    try {
      userIds = (await User.find({ name: pattern }).select('_id').lean()).map((u) => u._id);
    } catch (error) {
      userIds = [];
    }
    const clauses = [
      { code: pattern },
      { 'shippingAddress.fullName': pattern },
      { 'shippingAddress.phone': pattern },
    ];
    if (userIds.length) clauses.push({ user: { $in: userIds } });
    filter.$or = clauses;
  }

  const [orders, total] = await Promise.all([
    Order.find(filter)
      .select(ADMIN_ORDER_LIST_FIELDS)
      .sort({ createdAt: -1, _id: -1 })
      .skip(skip)
      .limit(limit)
      .populate('user', 'name')
      .lean(),
    Order.countDocuments(filter),
  ]);

  const items = orders.map((order) => {
    const recipient =
      (order.shippingAddress && order.shippingAddress.fullName) ||
      (order.user && order.user.name) ||
      'Khách hàng';
    const phone = (order.shippingAddress && order.shippingAddress.phone) || '';
    const currentStatus = order.status || 'pending';
    const rr = order.returnRequest || null;
    const normalizedReturnStatus = orderStatus.normalizeReturnStatus(order) || (rr && rr.status) || '';
    const createdParts = formatDateParts(order.createdAt);
    const orderItems = Array.isArray(order.items) ? order.items : [];
    const firstItem = orderItems[0] || {};

    return {
      id: String(order._id),
      code: order.code || '-',
      createdAtLabel: orderPresentation.formatDate(order.createdAt),
      createdAtDate: createdParts.date,
      createdAtTime: createdParts.time,
      totalLabel: orderPresentation.formatCurrency(order.total),
      status: currentStatus,
      statusLabel: orderStatus.getStatusLabel(currentStatus),
      statusShortLabel:
        orderStatus.ORDER_STATUS_SHORT_LABELS[currentStatus] ||
        orderStatus.getStatusLabel(currentStatus),
      statusClass: orderStatus.getStatusClass(currentStatus),
      recipient,
      phone,
      paymentMethod: order.paymentMethod || 'cod',
      paymentMethodLabel: orderPresentation.getPaymentMethodLabel(order.paymentMethod),
      paymentStatus: order.paymentStatus || 'unpaid',
      paymentStatusLabel: orderPresentation.getPaymentStatusLabel(order.paymentStatus),
      itemsCount: orderItems.reduce(
        (sum, item) => sum + (Number(item.qty) || 0),
        0,
      ),
      itemsCountRaw: orderItems.length,
      itemThumb: firstItem.image || '',
      itemName: firstItem.name || '',
      returnRequested: Boolean(rr && rr.status === 'pending'),
      hasReturnRequest: Boolean(rr && rr.status),
      returnStatus: normalizedReturnStatus,
      returnStatusLabel: normalizedReturnStatus ? (orderStatus.RETURN_STATUS_LABELS[normalizedReturnStatus] || normalizedReturnStatus) : '',
    };
  });

  return {
    items,
    pagination: {
      page,
      limit,
      total,
      totalPages: Math.ceil(total / limit),
      itemCount: items.length,
    },
  };
};

const getOrderByCode = async (code) => {
  const key = toText(code);
  if (!key) return null;

  let order = null;
  try {
    order = await Order.findOne({ code: key.toUpperCase() }).populate('user', 'name email').lean();
  } catch (error) {
    order = null;
  }
  if (!order) return null;

  const address = order.shippingAddress || {};
  const addressLines = [
    address.detail,
    address.ward,
    address.province,
  ].filter(Boolean);
  const currentStatus = order.status || 'pending';

  return {
    id: String(order._id),
    code: order.code || '-',
    createdAtLabel: orderPresentation.formatDate(order.createdAt),
    updatedAtLabel: orderPresentation.formatDate(order.updatedAt),
    status: currentStatus,
    statusLabel: orderStatus.getStatusLabel(currentStatus),
    statusClass: orderStatus.getStatusClass(currentStatus),
    customer: {
      name: (order.user && order.user.name) || address.fullName || 'Khách hàng',
      email: (order.user && order.user.email) || '',
      phone: address.phone || '-',
    },
    shipping: {
      fullName: address.fullName || '-',
      phone: address.phone || '-',
      address: addressLines.join(', ') || '-',
    },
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
    subtotalLabel: orderPresentation.formatCurrency(order.subtotal),
    shippingFeeLabel: orderPresentation.formatCurrency(order.shippingFee),
    discountLabel: orderPresentation.formatCurrency(order.discount),
    totalLabel: orderPresentation.formatCurrency(order.total),
    paymentMethod: order.paymentMethod || 'cod',
    paymentMethodLabel: orderPresentation.getPaymentMethodLabel(order.paymentMethod),
    paymentStatus: order.paymentStatus || 'unpaid',
    paymentStatusLabel: orderPresentation.getPaymentStatusLabel(order.paymentStatus),
    note: order.note || '',
    shipment: {
      carrier: (order.shipment && order.shipment.carrier) || '',
      trackingCode: (order.shipment && order.shipment.trackingCode) || '',
      shippedAtLabel: orderPresentation.formatDate(
        order.shipment && order.shipment.shippedAt,
      ),
      deliveredAtLabel: orderPresentation.formatDate(
        order.shipment && order.shipment.deliveredAt,
      ),
    },
    cancel: order.cancel
      ? {
          reason: order.cancel.reason || '',
          atLabel: orderPresentation.formatDate(order.cancel.at),
        }
      : null,
    returnRequest: order.returnRequest
      ? {
          reason: order.returnRequest.reason || '',
          status: order.returnRequest.status || 'pending',
          statusLabel: orderPresentation.getReturnRequestStatusLabel(
            order.returnRequest.status,
          ),
          requestedAtLabel: orderPresentation.formatDate(
            order.returnRequest.requestedAt,
          ),
          adminNote: order.returnRequest.adminNote || '',
          resolvedAtLabel: orderPresentation.formatDate(
            order.returnRequest.resolvedAt,
          ),
        }
      : null,
    returnData: order.returnRequest ? (() => {
      const rr = order.returnRequest || {};
      const returnStatus = orderStatus.normalizeReturnStatus(order) || rr.status || 'pending';
      return {
        code: order.code || '-',
        orderId: String(order._id),
        status: returnStatus,
        statusLabel: orderStatus.RETURN_STATUS_LABELS[returnStatus] || returnStatus,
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
          label: orderStatus.RETURN_STATUS_LABELS[t.status] || t.status,
          atLabel: orderPresentation.formatDate(t.at),
          note: t.note || '',
        })) : [],
        totalLabel: orderPresentation.formatCurrency(order.total),
        customer: {
          name: (order.user && order.user.name) || address.fullName || 'Khách hàng',
          email: (order.user && order.user.email) || '',
          phone: address.phone || '',
        },
        shippingAddress: addressLines.join(', ') || '-',
        items: (order.items || []).map((item) => ({
          name: item.name || 'Sản phẩm',
          image: item.image || '',
          sku: item.sku || '',
          qty: Number(item.qty) || 0,
          unitPriceLabel: orderPresentation.formatCurrency(item.unitPrice),
          lineTotalLabel: orderPresentation.formatCurrency(item.lineTotal),
        })),
      };
    })() : null,
    statusHistory: (order.statusHistory || []).map((entry) => ({
      status: entry.status || 'pending',
      statusLabel: orderStatus.getStatusLabel(entry.status),
      atLabel: orderPresentation.formatDate(entry.at),
      note: entry.note || '',
      actor: entry.actor || entry.actorRole || 'system',
      actorLabel: orderStatus.getActorLabel(entry.actor || entry.actorRole || 'system'),
    })),
    actions: {
      confirm: currentStatus === 'pending',
      ship: currentStatus === 'confirmed',
      cancel: currentStatus === 'pending' || currentStatus === 'confirmed',
      markPaid:
        order.paymentMethod === 'bank_transfer' &&
        order.paymentStatus !== 'paid' &&
        currentStatus !== 'cancelled',
      simulateDelivery:
        currentStatus === 'shipping' &&
        (process.env.NODE_ENV !== 'production' ||
          process.env.ALLOW_CARRIER_SIMULATION === 'true'),
      approveReturn:
        currentStatus === 'return_requested' &&
        order.returnRequest &&
        order.returnRequest.status === 'pending',
      rejectReturn:
        currentStatus === 'return_requested' &&
        order.returnRequest &&
        order.returnRequest.status === 'pending',
    },
  };
};

const pendingCount = async () => {
  try {
    return await Order.countDocuments({ status: 'pending' });
  } catch (error) {
    return 0;
  }
};

const returnsPendingCount = async () => {
  try {
    return await Order.countDocuments({
      returnRequest: { $ne: null },
      'returnRequest.status': 'pending',
    });
  } catch (error) {
    return 0;
  }
};

module.exports = { listOrders, getOrderByCode, pendingCount, returnsPendingCount };
