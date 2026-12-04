'use strict';

/**
 * Danh mục lý do hủy đơn dùng chung cho server (validator/service) và client
 * (dialog hủy đơn). Mỗi lý do có `code` ổn định để lưu vào order.cancel.reasonCode
 * và `label` hiển thị cho người dùng.
 *
 * Quy ước:
 * - `other` là lý do "Khác" và luôn yêu cầu nhập thêm nội dung.
 * - Khách và quản trị viên dùng hai danh mục riêng.
 */

const CUSTOMER_CANCEL_REASONS = Object.freeze([
  { code: 'changed_mind', label: 'Không còn nhu cầu mua nữa' },
  { code: 'wrong_product', label: 'Đặt nhầm sản phẩm' },
  { code: 'wrong_variant', label: 'Đặt nhầm kích cỡ hoặc màu sắc' },
  { code: 'found_better_price', label: 'Tìm được nơi khác giá tốt hơn' },
  { code: 'change_delivery', label: 'Muốn thay đổi địa chỉ hoặc người nhận' },
  { code: 'other', label: 'Lý do khác' },
]);

const ADMIN_CANCEL_REASONS = Object.freeze([
  { code: 'out_of_stock', label: 'Sản phẩm hết hàng' },
  { code: 'customer_request', label: 'Khách hàng yêu cầu hủy' },
  { code: 'invalid_address', label: 'Địa chỉ giao hàng không hợp lệ' },
  { code: 'cannot_contact', label: 'Không liên hệ được khách hàng' },
  { code: 'suspicious_order', label: 'Đơn hàng có dấu hiệu gian lận' },
  { code: 'other', label: 'Lý do khác' },
]);

const OTHER_CANCEL_CODE = 'other';

const CUSTOMER_CANCEL_CODES = Object.freeze(
  CUSTOMER_CANCEL_REASONS.map((reason) => reason.code),
);
const ADMIN_CANCEL_CODES = Object.freeze(
  ADMIN_CANCEL_REASONS.map((reason) => reason.code),
);

const CATALOGS = Object.freeze({
  customer: CUSTOMER_CANCEL_REASONS,
  admin: ADMIN_CANCEL_REASONS,
});

const CODES = Object.freeze({
  customer: CUSTOMER_CANCEL_CODES,
  admin: ADMIN_CANCEL_CODES,
});

/** Số ký tự tối thiểu/tối đa cho nội dung "Khác". */
const OTHER_NOTE_LIMITS = Object.freeze({
  customer: Object.freeze({ min: 10, max: 300 }),
  admin: Object.freeze({ min: 10, max: 300 }),
});

const normalizeScope = (scope) => (scope === 'admin' ? 'admin' : 'customer');

/** Danh mục lý do theo phạm vi (customer|admin). */
const getCancelReasons = (scope) => CATALOGS[normalizeScope(scope)];

/** Danh sách mã hợp lệ theo phạm vi. */
const getCancelReasonCodes = (scope) => CODES[normalizeScope(scope)];

const isValidCancelReasonCode = (scope, code) =>
  getCancelReasonCodes(scope).includes(String(code || ''));

/** Nhãn hiển thị của một mã lý do; fallback về chuỗi rỗng. */
const getCancelReasonLabel = (scope, code) => {
  const found = getCancelReasons(scope).find((reason) => reason.code === code);
  return found ? found.label : '';
};

const getOtherNoteLimits = (scope) => OTHER_NOTE_LIMITS[normalizeScope(scope)];

/**
 * Chuẩn hoá payload hủy đơn thành { reasonCode, note, reason }.
 * - Hỗ trợ payload cũ chỉ có `reason`.
 * - Với `other`, `note` là bắt buộc và phải đạt độ dài tối thiểu.
 * Trả về { error } nếu không hợp lệ thay vì ném lỗi để route tự quyết định status.
 */
const normalizeCancelPayload = (scope, { reasonCode, note, reason } = {}) => {
  const normalizedScope = normalizeScope(scope);
  // Tương thích payload cũ: khách từng gửi `reason` hoặc chỉ `note`.
  // Admin vẫn chỉ nhận `reason` cũ để không nới lỏng hợp đồng hiện có.
  const legacySource =
    reason != null ? reason : (normalizedScope === 'customer' ? note : undefined);
  const legacyReason =
    legacySource == null ? '' : String(legacySource).trim().slice(0, 500);
  const rawCode = reasonCode == null ? '' : String(reasonCode).trim();

  // Payload cũ: chỉ có reason/note, không có reasonCode.
  if (!rawCode) {
    if (!legacyReason) {
      return { error: 'Vui lòng chọn lý do hủy đơn' };
    }
    return { reasonCode: OTHER_CANCEL_CODE, note: '', reason: legacyReason };
  }

  if (!isValidCancelReasonCode(normalizedScope, rawCode)) {
    return { error: 'Lý do hủy đơn không hợp lệ' };
  }

  const normalizedNote = note == null ? '' : String(note).trim();
  const limits = getOtherNoteLimits(normalizedScope);

  if (rawCode === OTHER_CANCEL_CODE) {
    if (!normalizedNote) {
      return { error: 'Vui lòng nhập chi tiết lý do khác' };
    }
    if (normalizedNote.length < limits.min) {
      return { error: `Chi tiết lý do khác phải có ít nhất ${limits.min} ký tự` };
    }
    if (normalizedNote.length > limits.max) {
      return { error: `Chi tiết lý do khác tối đa ${limits.max} ký tự` };
    }
  } else if (normalizedNote.length > limits.max) {
    return { error: `Chi tiết lý do hủy tối đa ${limits.max} ký tự` };
  }

  const label = getCancelReasonLabel(normalizedScope, rawCode);
  const composedReason = normalizedNote ? `${label}: ${normalizedNote}` : label;

  return {
    reasonCode: rawCode,
    note: normalizedNote.slice(0, limits.max),
    reason: composedReason.slice(0, 500),
  };
};

module.exports = {
  CUSTOMER_CANCEL_REASONS,
  ADMIN_CANCEL_REASONS,
  CUSTOMER_CANCEL_CODES,
  ADMIN_CANCEL_CODES,
  OTHER_CANCEL_CODE,
  OTHER_NOTE_LIMITS,
  getCancelReasons,
  getCancelReasonCodes,
  getCancelReasonLabel,
  getOtherNoteLimits,
  isValidCancelReasonCode,
  normalizeCancelPayload,
};
