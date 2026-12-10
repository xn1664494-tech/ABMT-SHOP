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
    // Ch? x?c th?c m?t kh?u hi?n t?i c?a admin: ch?p nh?n ??ng chu?i ?? ??t (k? c? m?t kh?u c? ng?n),
    // KH?NG trim, KH?NG ?p lu?t ?? m?nh. Lu?t ?? m?nh ch? d?ng cho m?t kh?u m?i.
    password: z
      .string({ error: 'M?t kh?u ph?i l? chu?i' })
      .min(1, 'Vui l?ng nh?p m?t kh?u qu?n tr? c?a b?n')
      .max(128, 'M?t kh?u t?i ?a 128 k? t?'),
    targetUserId: z
      .string({ error: 'Thi?u t?i kho?n c?n thao t?c' })
      .regex(/^[a-f\d]{24}$/i, 'Id ng??i d?ng kh?ng h?p l?'),
  })
  .strict('D? li?u kh?ng h?p l?');

const setAdminUserPasswordSchema = z
  .object({
    targetUserId: z
      .string({ error: 'Thi?u t?i kho?n c?n thao t?c' })
      .regex(/^[a-f\d]{24}$/i, 'Id ng??i d?ng kh?ng h?p l?'),
    newPassword: z
      .string({ error: 'M?t kh?u m?i ph?i l? chu?i' })
      .min(8, 'M?t kh?u m?i ph?i c? ?t nh?t 8 k? t?')
      .max(72, 'M?t kh?u m?i t?i ?a 72 k? t?')
      .regex(/[A-Za-z]/, 'M?t kh?u m?i ph?i c? ?t nh?t 1 ch? c?i')
      .regex(/[0-9]/, 'M?t kh?u m?i ph?i c? ?t nh?t 1 ch? s?')
      .regex(/[^A-Za-z0-9]/, 'M?t kh?u m?i ph?i c? ?t nh?t 1 k? hi?u'),
  })
  .strict('D? li?u kh?ng h?p l?');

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
};

