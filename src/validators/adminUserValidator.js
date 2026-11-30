const { z } = require('zod');

// Danh sách role hợp lệ phải khớp enum thực tế của User schema
// (src/model/User.js: role enum ['customer', 'admin', 'hr', 'pr']).
const USER_ROLES = ['customer', 'admin', 'hr', 'pr'];
const STAFF_ROLES = ['admin', 'hr', 'pr'];

/**
 * Query danh sách người dùng.
 * - page/limit để dạng chuỗi; buildPagination sẽ kiểm tra số nguyên dương
 *   và ép limit về MAX_PAGE_SIZE.
 * - q là từ khóa tìm theo name/email, tối đa 100 ký tự.
 * - role: lọc theo một role (tab customers / staff).
 */
const listUsersQuerySchema = z.object({
  page: z.string({ error: 'page phai la chuoi' }).optional(),
  limit: z.string({ error: 'limit phai la chuoi' }).optional(),
  q: z
    .string({ error: 'q phai la chuoi' })
    .trim()
    .max(100, 'Tu khoa tim kiem toi da 100 ky tu')
    .optional(),
  role: z.enum(USER_ROLES, { error: 'Role khong hop le' }).optional(),
});

/**
 * Cập nhật role: chỉ nhận đúng field `role`, không nhận password/email/status...
 */
const updateUserRoleSchema = z
  .object({
    role: z.enum(USER_ROLES, {
      error: 'Role khong hop le',
    }),
  })
  .strict('Chi duoc cap nhat role');

/**
 * Tạo nhân sự: tên, email, role, mật khẩu ban đầu (>= 8 ký tự).
 */
const createStaffSchema = z
  .object({
    name: z.string({ error: 'Ten phai la chuoi' }).trim().min(1, 'Ten khong duoc de trong').max(80),
    email: z.string({ error: 'Email phai la chuoi' }).trim().toLowerCase().email('Email khong hop le'),
    role: z.enum(STAFF_ROLES, { error: 'Role nhan su khong hop le' }),
    password: z.string({ error: 'Mat khau phai la chuoi' }).min(8, 'Mat khau toi thieu 8 ky tu'),
  })
  .strict('Chi duoc gui ten/email/role/mat khau');

module.exports = {
  USER_ROLES,
  STAFF_ROLES,
  listUsersQuerySchema,
  updateUserRoleSchema,
  createStaffSchema,
};
