const { z } = require('zod');

const BLOCK_REASONS = [
  { code: 'community_violation', label: 'Vi phạm tiêu chuẩn cộng đồng' },
  { code: 'spam_abuse', label: 'Spam / lạm dụng chat hoặc đánh giá' },
  { code: 'fraud_order_payment', label: 'Gian lận đơn hàng / thanh toán' },
  { code: 'unverified_account', label: 'Thông tin tài khoản không xác thực' },
  { code: 'other', label: 'Khác' },
];
const BLOCK_REASON_CODES = BLOCK_REASONS.map((r) => r.code);

const updateUserStatusSchema = z
  .object({
    status: z.enum(['active', 'blocked'], {
      error: 'Trạng thái không hợp lệ',
    }),
    reasonCode: z.enum(BLOCK_REASON_CODES).optional(),
    reasonText: z.string().trim().max(300, 'Mô tả lý do tối đa 300 ký tự').optional(),
    note: z.string().trim().max(500, 'Ghi chú nội bộ tối đa 500 ký tự').optional(),
  })
  .strict('Chỉ được cập nhật trạng thái tài khoản')
  .superRefine((data, ctx) => {
    if (data.status === 'blocked') {
      if (!data.reasonCode) {
        ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['reasonCode'], message: 'Vui lòng chọn lý do khóa tài khoản' });
      }
      if (data.reasonCode === 'other') {
        const text = (data.reasonText || '').trim();
        if (text.length < 10) {
          ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['reasonText'], message: 'Vui lòng nhập mô tả lý do (tối thiểu 10 ký tự)' });
        }
      }
    }
  });

module.exports = { updateUserStatusSchema, BLOCK_REASONS, BLOCK_REASON_CODES };
