const { z } = require('zod');
const {
  ADMIN_CANCEL_CODES,
  getOtherNoteLimits,
  normalizeCancelPayload,
} = require('../config/cancelReasons');

const ADMIN_OTHER_LIMITS = getOtherNoteLimits('admin');

// Chi cac trang thai dich duoc phep tu API admin (pending khong phai dich hop le).
const ADMIN_ORDER_TARGET_STATUSES = [
  'confirmed',
  'shipping',
  'delivered',
  'cancelled',
];

/**
 * PATCH /api/admin/orders/:orderId/status
 * - Chi nhan status/note + tuy chon carrier/trackingCode/reason cho shipping/cancelled.
 * - Quyen chuyen doi va flow van do orderStatusService quyet dinh.
 */
const updateOrderStatusSchema = z
  .object({
    status: z.enum(ADMIN_ORDER_TARGET_STATUSES, {
      error: 'Trang thai khong hop le',
    }),
    note: z
      .string({ error: 'note phai la chuoi' })
      .max(500, 'Ghi chu toi da 500 ky tu')
      .optional(),
    carrier: z
      .string({ error: 'carrier phai la chuoi' })
      .max(120, 'carrier toi da 120 ky tu')
      .optional(),
    trackingCode: z
      .string({ error: 'trackingCode phai la chuoi' })
      .max(120, 'trackingCode toi da 120 ky tu')
      .optional(),
    reason: z
      .string({ error: 'reason phai la chuoi' })
      .max(500, 'Ly do toi da 500 ky tu')
      .optional(),
    reasonCode: z.enum(ADMIN_CANCEL_CODES, {
      error: 'Ma ly do huy khong hop le',
    }).optional(),
  })
  .strict('Chi duoc cap nhat status, note, carrier, trackingCode, reason, reasonCode');

const confirmOrderSchema = z
  .object({
    note: z.string().max(500, 'Ghi chú tối đa 500 ký tự').optional(),
  })
  .strict('Chỉ được gửi note');

const shipOrderSchema = z
  .object({
    carrier: z.string({ error: 'carrier là bắt buộc' }).trim().min(1, 'carrier là bắt buộc').max(120),
    trackingCode: z
      .string({ error: 'trackingCode là bắt buộc' })
      .trim()
      .regex(/^[A-Za-z0-9-]{6,40}$/, 'Mã vận đơn chỉ gồm chữ, số, dấu gạch ngang và dài 6-40 ký tự'),
    note: z.string().max(500, 'Ghi chú tối đa 500 ký tự').optional(),
  })
  .strict('Chỉ được gửi carrier, trackingCode, note');

/**
 * Admin hủy đơn: ưu tiên `reasonCode` (danh mục admin) + `note` cho "Khác".
 * Vẫn chấp nhận `reason` cũ để không phá API hiện có.
 */
const cancelOrderSchema = z
  .object({
    reasonCode: z.enum(ADMIN_CANCEL_CODES, {
      error: 'Mã lý do hủy không hợp lệ',
    }).optional(),
    note: z.string({ error: 'note phải là chuỗi' }).max(
      ADMIN_OTHER_LIMITS.max,
      `Chi tiết lý do tối đa ${ADMIN_OTHER_LIMITS.max} ký tự`,
    ).optional(),
    reason: z.string({ error: 'reason phải là chuỗi' }).max(500, 'Lý do tối đa 500 ký tự').optional(),
  })
  .strict('Chỉ được gửi reasonCode, note, reason')
  .superRefine((value, ctx) => {
    const normalized = normalizeCancelPayload('admin', value);
    if (normalized.error) {
      ctx.addIssue({ code: 'custom', message: normalized.error });
    }
  });

const simulateDeliverySchema = z
  .object({
    trackingCode: z.string().max(120).optional(),
  })
  .strict('Chỉ được gửi trackingCode');

/**
 * PATCH /api/admin/orders/:orderId/return
 * - action=approve: duyệt yêu cầu hoàn trả (note tùy chọn).
 * - action=reject: từ chối, note là bắt buộc.
 */
const returnOrderSchema = z
  .object({
    action: z.enum(['approve', 'reject'], {
      error: 'action phải là approve hoặc reject',
    }),
    note: z
      .string({ error: 'note phải là chuỗi' })
      .max(500, 'Ghi chú tối đa 500 ký tự')
      .optional(),
  })
  .strict('Chỉ được gửi action, note');

/**
 * PATCH /api/admin/orders/:code/return/process - payload theo từng action.
 */
const adminReturnProcessSchema = z
  .object({
    action: z.enum([
      'approve', 'reject', 'confirm_pickup', 'mark_shipping',
      'receive', 'refund', 'reject_after_inspection',
    ], { error: 'Hành động không hợp lệ' }),
    note: z.string().max(500, 'Ghi chú tối đa 500 ký tự').optional(),
    date: z.string().max(40).optional(),
    address: z.string().max(300).optional(),
    carrier: z.string().max(120).optional(),
    trackingCode: z.string().max(120).optional(),
    result: z.enum(['ok', 'damaged', 'wrong_item']).optional(),
    restock: z.boolean().optional(),
    amount: z.number().min(0).optional(),
    force: z.boolean().optional(),
  })
  .strict('Payload không hợp lệ cho hành động hoàn trả');

module.exports = {
  ADMIN_ORDER_TARGET_STATUSES,
  updateOrderStatusSchema,
  confirmOrderSchema,
  shipOrderSchema,
  cancelOrderSchema,
  returnOrderSchema,
  adminReturnProcessSchema,
  simulateDeliverySchema,
};
