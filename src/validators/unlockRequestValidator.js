const { z } = require('zod');

const unlockRequestSchema = z.object({
  email: z
    .string({ error: 'Email kh?ng ???c ?? tr?ng' })
    .trim()
    .toLowerCase()
    .pipe(z.email({ error: 'Email kh?ng h?p l?' })),
  password: z
    .string({ error: 'M?t kh?u kh?ng ???c ?? tr?ng' })
    .min(1, 'M?t kh?u kh?ng ???c ?? tr?ng')
    .max(128, 'M?t kh?u t?i ?a 128 k? t?'),
  phone: z.string().trim().max(20, 'S? ?i?n tho?i kh?ng h?p l?').optional().or(z.literal('')),
  message: z
    .string({ error: 'Vui l?ng nh?p n?i dung gi?i tr?nh' })
    .trim()
    .min(20, 'N?i dung gi?i tr?nh ph?i c? ?t nh?t 20 k? t?')
    .max(500, 'N?i dung gi?i tr?nh t?i ?a 500 k? t?'),
}).strict('D? li?u kh?ng h?p l?');

const unlockReviewSchema = z.object({
  action: z.enum(['approve', 'reject'], { error: 'H?nh ??ng kh?ng h?p l?' }),
  adminNote: z.string().trim().max(500, 'Ghi ch? t?i ?a 500 k? t?').optional().or(z.literal('')),
}).strict('D? li?u kh?ng h?p l?');

module.exports = { unlockRequestSchema, unlockReviewSchema };
