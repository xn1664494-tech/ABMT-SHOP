const { z } = require('zod');

const updateUserStatusSchema = z
  .object({
    status: z.enum(['active', 'blocked'], {
      error: 'Trang thai khong hop le',
    }),
  })
  .strict('Chi duoc cap nhat status');

module.exports = { updateUserStatusSchema };
