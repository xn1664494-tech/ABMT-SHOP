const ORDER_STATUSES = Object.freeze([
  'pending',
  'confirmed',
  'shipping',
  'delivered',
  'completed',
  'return_requested',
  'returned',
  'cancelled',
]);

const ORDER_STATUS_LABELS = Object.freeze({
  pending: 'Chờ xác nhận',
  confirmed: 'Đã xác nhận',
  shipping: 'Đang giao',
  delivered: 'Đã giao - chờ bạn xác nhận',
  completed: 'Hoàn tất',
  return_requested: 'Chờ duyệt hoàn trả',
  returned: 'Đã hoàn trả',
  cancelled: 'Đã hủy',
});

// Nhãn ngắn cho hàng chip lọc: không cắt chữ ở mọi breakpoint.
const ORDER_STATUS_SHORT_LABELS = Object.freeze({
  pending: 'Chờ xác nhận',
  confirmed: 'Đã xác nhận',
  shipping: 'Đang giao',
  delivered: 'Đã giao',
  completed: 'Hoàn tất',
  return_requested: 'Hoàn trả',
  returned: 'Hoàn trả',
  cancelled: 'Đã hủy',
});

/** Nhãn tiến trình hoàn trả (dùng chung cho badge khách + admin + filter). */
const RETURN_STATUS_LABELS = Object.freeze({
  pending: 'Chờ duyệt hoàn trả',
  approved: 'Đã duyệt - chờ gửi hàng',
  shipping_back: 'Đang hoàn hàng',
  received: 'Shop đang kiểm tra',
  refunded: 'Đã hoàn trả',
  rejected: 'Bị từ chối',
  cancelled: 'Đã hủy yêu cầu',
  expired: 'Quá hạn gửi hàng',
});

const RETURN_STATUS_CLASSES = Object.freeze({
  pending: 'badge-outline',
  approved: 'badge-soft',
  shipping_back: 'badge-outline',
  received: 'badge-outline',
  refunded: 'badge-soft',
  rejected: 'badge-danger',
  cancelled: 'badge-danger',
  expired: 'badge-danger',
});

const RETURN_REASON_LABELS = Object.freeze({
  defective: 'Sản phẩm lỗi',
  wrong_size: 'Sai kích cỡ',
  wrong_item: 'Sai sản phẩm',
  not_as_described: 'Không đúng mô tả',
  missing_item: 'Thiếu sản phẩm/phụ kiện',
  other: 'Lý do khác',
});

/**
 * Dữ liệu cũ: đơn 'returned' + returnRequest.status 'approved' được hiểu là đã hoàn tất.
 */
const normalizeReturnStatus = (order) => {
  if (!order || !order.returnRequest) return null;
  const status = order.returnRequest.status;
  if (order.status === 'returned' && status === 'approved') return 'refunded';
  return status || null;
};

const getReturnStatusLabel = (order) => {
  const status = normalizeReturnStatus(order);
  return status ? (RETURN_STATUS_LABELS[status] || status) : '';
};

const getReturnStatusClass = (order) => {
  const status = normalizeReturnStatus(order);
  return status ? (RETURN_STATUS_CLASSES[status] || 'badge-soft') : 'badge-soft';
};

const ORDER_STATUS_CLASSES = Object.freeze({
  pending: 'badge-soft',
  confirmed: 'badge-outline',
  shipping: 'badge-outline',
  delivered: 'badge-soft',
  completed: 'badge-soft',
  return_requested: 'badge-outline',
  returned: 'badge-soft',
  cancelled: 'badge-danger',
});

const ORDER_ACTORS = Object.freeze(['customer', 'admin', 'carrier', 'system']);

const ACTOR_LABELS = Object.freeze({
  customer: 'Khách hàng',
  admin: 'Quản trị viên',
  carrier: 'Đơn vị vận chuyển',
  system: 'Hệ thống',
});

const getStatusLabel = (status) =>
  ORDER_STATUS_LABELS[status] || status || 'Không xác định';

const getStatusClass = (status) =>
  ORDER_STATUS_CLASSES[status] || 'badge-soft';

const getActorLabel = (actor) => ACTOR_LABELS[actor] || actor || '';

/**
 * Mốc bắt đầu tính thời hạn hoàn trả: ưu tiên lúc giao hàng, fallback ngày
 * hoàn tất và thời điểm cập nhật cuối cho đơn legacy thiếu mốc giao.
 */
const getReturnWindowStart = (order) => {
  if (!order) return null;

  const candidates = [
    order.shipment && order.shipment.deliveredAt,
    order.completedAt,
    order.updatedAt,
  ];

  for (const value of candidates) {
    if (!value) continue;
    const date = new Date(value);
    if (!Number.isNaN(date.getTime())) return date;
  }

  return null;
};

/**
 * Còn trong thời hạn hoàn trả hay không.
 * days bắt buộc truyền vào (Order.RETURN_WINDOW_DAYS) để không có hằng số trùng.
 */
const isWithinReturnWindow = (order, { now = new Date(), days } = {}) => {
  const start = getReturnWindowStart(order);
  const windowDays = Number(days);

  if (!start || !Number.isFinite(windowDays) || windowDays <= 0) return false;

  const deadline = start.getTime() + windowDays * 24 * 60 * 60 * 1000;
  return now.getTime() <= deadline;
};

module.exports = {
  ORDER_STATUSES,
  ORDER_STATUS_LABELS,
  ORDER_STATUS_SHORT_LABELS,
  RETURN_STATUS_LABELS,
  RETURN_STATUS_CLASSES,
  RETURN_REASON_LABELS,
  normalizeReturnStatus,
  getReturnStatusLabel,
  getReturnStatusClass,
  ORDER_STATUS_CLASSES,
  ORDER_STATUS_BADGES: ORDER_STATUS_CLASSES,
  ORDER_ACTORS,
  ACTOR_LABELS,
  getStatusLabel,
  getStatusClass,
  getActorLabel,
  getReturnWindowStart,
  isWithinReturnWindow,
};
