const { z } = require('zod');

const USER_ROLES = ['customer', 'admin', 'hr', 'pr'];
const STAFF_ROLES = ['admin', 'hr', 'pr'];

const listUsersQuerySchema = z.object({
  page: z.string({ error: 'page phai la chuoi' }).optional(),
  limit: z.string({ error: 'limit phai la chuoi' }).optional(),
  q: z
    .string({ error: 'q phai la chuoi' })
    .trim()
    .max(100, 'Tu khoa tim kiem toi da 100 ky tu')
    .optional(),
  role: z.enum(USER_ROLES, { error: 'Role khong hop le' }).optional(),
  tab: z.enum(['customers', 'staff', 'blocked', 'deleted'], { error: 'Tab khong hop le' }).optional(),
});

const userDetailQuerySchema = z.object({
  reveal: z.enum(['1', 'true', '0', 'false']).optional(),
});

const updateUserRoleSchema = z
  .object({
    role: z.enum(USER_ROLES, { error: 'Role khong hop le' }),
  })
  .strict('Chi duoc cap nhat role');

const createStaffSchema = z
  .object({
    name: z.string({ error: 'Ten phai la chuoi' }).trim().min(1, 'Ten khong duoc de trong').max(80),
    email: z.string({ error: 'Email phai la chuoi' }).trim().toLowerCase().email('Email khong hop le'),
    role: z.enum(STAFF_ROLES, { error: 'Role nhan su khong hop le' }),
    password: z.string({ error: 'Mat khau phai la chuoi' }).min(8, 'Mat khau toi thieu 8 ky tu'),
  })
  .strict('Chi duoc gui ten/email/role/mat khau');

const createUserSchema = z
  .object({
    name: z.string({ error: 'Ten phai la chuoi' }).trim().min(1, 'Ten khong duoc de trong').max(80),
    email: z.string({ error: 'Email phai la chuoi' }).trim().toLowerCase().email('Email khong hop le'),
    phone: z.string().trim().regex(/^0(3|5|7|8|9)[0-9]{8}$/, 'So dien thoai khong hop le').optional().or(z.literal('')),
    role: z.enum(USER_ROLES, { error: 'Role khong hop le' }),
    password: z.string().min(8, 'Mat khau toi thieu 8 ky tu').max(120).optional().or(z.literal('')),
  })
  .strict('Du lieu khong hop le');

const updateUserSchema = z
  .object({
    name: z.string().trim().min(1, 'Ten khong duoc de trong').max(80).optional(),
    email: z.string().trim().toLowerCase().email('Email khong hop le').optional(),
    phone: z.string().trim().regex(/^0(3|5|7|8|9)[0-9]{8}$/, 'So dien thoai khong hop le').optional().or(z.literal('')),
    role: z.enum(USER_ROLES, { error: 'Role khong hop le' }).optional(),
    status: z.enum(['active', 'blocked'], { error: 'Trang thai khong hop le' }).optional(),
  })
  .strict('Du lieu khong hop le')
  .refine((v) => Object.keys(v).length > 0, { message: 'Can it nhat mot truong de cap nhat' });

const updatePermissionsMatrixSchema = z
  .object({
    matrix: z.record(z.string(), z.record(z.string(), z.union([z.literal('*'), z.array(z.enum(['view', 'create', 'update', 'delete', 'export']))]))),
  })
  .strict('Du lieu khong hop le');

const verifyAdminPasswordSchema = z
  .object({
    // Chỉ xác thực mật khẩu hiện tại của admin: chấp nhận đúng chuỗi đã đặt (kể cả mật khẩu cũ ngắn),
    // KHÔNG trim, KHÔNG áp luật độ mạnh. Luật độ mạnh chỉ dùng cho mật khẩu mới.
    password: z
      .string({ error: 'Mật khẩu phải là chuỗi' })
      .min(1, 'Vui lòng nhập mật khẩu quản trị của bạn')
      .max(128, 'Mật khẩu tối đa 128 ký tự'),
    targetUserId: z
      .string({ error: 'Thiếu tài khoản cần thao tác' })
      .regex(/^[a-f\d]{24}$/i, 'Id người dùng không hợp lệ'),
  })
  .strict('Dữ liệu không hợp lệ');

const setAdminUserPasswordSchema = z
  .object({
    // Tài khoản cần đặt mật khẩu lấy từ route param (:userId), không lấy từ body.
    newPassword: z
      .string({ error: 'Mật khẩu mới phải là chuỗi' })
      .min(8, 'Mật khẩu mới phải có ít nhất 8 ký tự')
      .max(72, 'Mật khẩu mới tối đa 72 ký tự')
      .regex(/[A-Za-z]/, 'Mật khẩu mới phải có ít nhất 1 chữ cái')
      .regex(/[0-9]/, 'Mật khẩu mới phải có ít nhất 1 chữ số')
      .regex(/[^A-Za-z0-9]/, 'Mật khẩu mới phải có ít nhất 1 ký hiệu'),
  })
  .strict('Dữ liệu không hợp lệ');

module.exports = {
  USER_ROLES,
  STAFF_ROLES,
  listUsersQuerySchema,
  userDetailQuerySchema,
  updateUserRoleSchema,
  createStaffSchema,
  createUserSchema,
  updateUserSchema,
  updatePermissionsMatrixSchema,
  verifyAdminPasswordSchema,
  setAdminUserPasswordSchema,
};

