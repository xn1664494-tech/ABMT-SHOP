const { z } = require('zod');

const BLOCK_REASONS = [
  { code: 'community_violation', label: 'Vi ph?m ti?u chu?n c?ng ??ng' },
  { code: 'spam_abuse', label: 'Spam ho?c l?m d?ng chat, ??nh gi?' },
  { code: 'fraud_order_payment', label: 'Gian l?n ??n h?ng, thanh to?n' },
  { code: 'unverified_account', label: 'Th?ng tin t?i kho?n kh?ng x?c th?c' },
  { code: 'other', label: 'Kh?c' },
];
const BLOCK_REASON_CODES = BLOCK_REASONS.map((r) => r.code);

const updateUserStatusSchema = z
  .object({
    status: z.enum(['active', 'blocked'], {
      error: 'Tr?ng th?i kh?ng h?p l?',
    }),
    reasonCode: z.enum(BLOCK_REASON_CODES).optional(),
    reasonText: z.string().trim().max(300, 'M? t? l? do t?i ?a 300 k? t?').optional(),
    note: z.string().trim().max(500, 'Ghi ch? n?i b? t?i ?a 500 k? t?').optional(),
  })
  .strict('Ch? ???c c?p nh?t tr?ng th?i t?i kho?n')
  .superRefine((data, ctx) => {
    if (data.status === 'blocked') {
      if (!data.reasonCode) {
        ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['reasonCode'], message: 'Vui l?ng ch?n l? do kh?a t?i kho?n' });
      }
      if (data.reasonCode === 'other') {
        const text = (data.reasonText || '').trim();
        if (text.length < 10) {
          ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['reasonText'], message: 'Vui l?ng nh?p m? t? l? do kh?c (10-300 k? t?)' });
        }
      }
    }
  });

module.exports = { updateUserStatusSchema, BLOCK_REASONS, BLOCK_REASON_CODES };
