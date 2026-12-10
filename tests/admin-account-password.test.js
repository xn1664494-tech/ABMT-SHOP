/**
 * Jest unit test cho lu?ng "M?t kh?u" t?i kho?n (admin ??t m?t kh?u m?i).
 * - verify m?t kh?u admin: sai / ??ng (k? c? m?t kh?u ??ng nh?ng ng?n 5 k? t?)
 * - token ng?n h?n ch? d?ng m?t l?n
 * - m?t kh?u m?i y?u b? t? ch?i; l?u th?nh c?ng th? kh?ng l? m?t kh?u v?o audit
 *
 * Model User ???c mock ?? test kh?ng ph? thu?c MongoDB th?t.
 */
const bcrypt = require('bcryptjs');
const mongoose = require('mongoose');

process.env.JWT_SECRET = 'test-jwt-secret-at-least-32-characters-long';

const { setAuditPublisher } = require('../src/services/auditEvent');

const mockUsers = [];

const mockQueryFor = (user) => {
  const query = {
    select: () => query,
    setOptions: () => query,
    lean: () => Promise.resolve(user),
    then: (resolve, reject) => Promise.resolve(user).then(resolve, reject),
    catch: (reject) => Promise.resolve(user).catch(reject),
  };
  return query;
};

jest.mock('../src/model/User', () => ({
  findById: jest.fn((id) =>
    mockQueryFor(mockUsers.find((user) => String(user._id) === String(id)) || null),
  ),
  findByIdAndUpdate: jest.fn(async (id, update = {}) => {
    const user = mockUsers.find((item) => String(item._id) === String(id));
    if (!user) return null;
    if (update.$set) Object.assign(user, update.$set);
    if (update.$unset) Object.keys(update.$unset).forEach((key) => delete user[key]);
    if (update.$inc && typeof update.$inc.tokenVersion === 'number') {
      user.tokenVersion = (user.tokenVersion || 0) + update.$inc.tokenVersion;
    }
    return { ...user };
  }),
}));

const adminUserService = require('../src/services/adminUserService');
const { verifyAdminPasswordSchema, setAdminUserPasswordSchema } = require('../src/validators/adminUserValidator');

const STRONG_ADMIN_PASSWORD = 'AdminPass123!';
let events = [];

const seed = async (overrides = {}) => {
  const passwordPlain = overrides.passwordPlain || STRONG_ADMIN_PASSWORD;
  const user = {
    _id: new mongoose.Types.ObjectId().toString(),
    name: 'Ng??i d?ng',
    email: `u-${Math.random().toString(36).slice(2)}@example.com`,
    password: await bcrypt.hash(passwordPlain, 4),
    role: 'customer',
    status: 'active',
    isDeleted: false,
    tokenVersion: 0,
    ...overrides,
  };
  delete user.passwordPlain;
  mockUsers.push(user);
  return user;
};

beforeEach(() => {
  mockUsers.length = 0;
  events = [];
  setAuditPublisher(async (event) => { events.push(event); });
});

afterEach(() => {
  setAuditPublisher(undefined);
});

test('verify-admin-password: ch?p nh?n m?t kh?u ??ng d? ng?n (5 k? t?)', async () => {
  const admin = await seed({ role: 'admin', passwordPlain: 'admin' }); // 5 k? t?, ??ng m?t kh?u hi?n t?i
  const target = await seed({ role: 'customer' });

  // Schema x?c th?c kh?ng ???c ch?n m?t kh?u ng?n (ch? ki?m tra kh?ng r?ng/t?i ?a 128).
  const parsed = verifyAdminPasswordSchema.safeParse({ password: 'admin', targetUserId: target._id });
  expect(parsed.success).toBe(true);

  const result = await adminUserService.verifyAdminPassword({
    actor: admin,
    targetUserId: target._id,
    password: 'admin',
  });

  expect(result.verified).toBe(true);
  expect(result.expiresIn).toBe(120);
  expect(typeof result.token).toBe('string');
});

test('verify-admin-password: t? ch?i m?t kh?u admin sai', async () => {
  const admin = await seed({ role: 'admin', passwordPlain: 'admin' });
  const target = await seed({ role: 'customer' });

  await expect(
    adminUserService.verifyAdminPassword({
      actor: admin,
      targetUserId: target._id,
      password: 'sai-mat-khau',
    }),
  ).rejects.toMatchObject({ statusCode: 401 });
});

test('set-password: m?t kh?u m?i y?u b? t? ch?i (schema + service)', async () => {
  const admin = await seed({ role: 'admin' });
  const target = await seed({ role: 'customer' });
  const oldHash = target.password;

  const weak = setAdminUserPasswordSchema.safeParse({ newPassword: '123' });
  expect(weak.success).toBe(false);
  const messages = (weak.error?.issues || []).map((i) => i.message).join(' | ');
  expect(messages).toContain('?t nh?t 8 k? t?');

  const { token } = await adminUserService.verifyAdminPassword({
    actor: admin,
    targetUserId: target._id,
    password: STRONG_ADMIN_PASSWORD,
  });

  await expect(
    adminUserService.setUserPassword({
      targetUserId: target._id,
      actor: admin,
      reauthToken: token,
      newPassword: 'abcdefg1', // thi?u k? hi?u
    }),
  ).rejects.toMatchObject({ statusCode: 400 });

  // m?t kh?u kh?ng b? ??i khi b? t? ch?i
  expect(target.password).toBe(oldHash);
  expect(target.tokenVersion).toBe(0);
});

test('set-password: l?u th?nh c?ng th? t?ng tokenVersion, hash m?t kh?u m?i v? audit kh?ng ch?a m?t kh?u', async () => {
  const admin = await seed({ role: 'admin' });
  const target = await seed({ role: 'customer' });
  const oldHash = target.password;
  const newPassword = 'MatKhauMoi@123';

  const { token } = await adminUserService.verifyAdminPassword({
    actor: admin,
    targetUserId: target._id,
    password: STRONG_ADMIN_PASSWORD,
  });
  const result = await adminUserService.setUserPassword({
    targetUserId: target._id,
    actor: admin,
    reauthToken: token,
    newPassword,
  });

  expect(result.changed).toBe(true);
  expect(result.tempPassword).toBeUndefined();
  expect(target.password).not.toBe(oldHash);
  expect(await bcrypt.compare(newPassword, target.password)).toBe(true);
  expect(target.tokenVersion).toBe(1);

  const auditJson = JSON.stringify(events);
  expect(auditJson).not.toContain(newPassword);
  const resetEvent = events.find((event) => event.action === 'admin.user.password_reset');
  expect(resetEvent).toBeTruthy();
  expect(String(resetEvent.targetId)).toBe(String(target._id));
  expect(resetEvent.after).toEqual({ tokenVersion: 1 });

  // token d?ng 1 l?n
  await expect(
    adminUserService.setUserPassword({
      targetUserId: target._id,
      actor: admin,
      reauthToken: token,
      newPassword: 'MatKhauKhac@123',
    }),
  ).rejects.toMatchObject({ statusCode: 403 });
});

test('temp-password (t??ng th?ch): tr? m?t kh?u t?m m?t l?n v? kh?ng l? v?o audit', async () => {
  const admin = await seed({ role: 'admin' });
  const target = await seed({ role: 'customer' });

  const { token } = await adminUserService.verifyAdminPassword({
    actor: admin,
    targetUserId: target._id,
    password: STRONG_ADMIN_PASSWORD,
  });
  const first = await adminUserService.issueTempPassword({
    targetUserId: target._id,
    actor: admin,
    reauthToken: token,
  });

  expect(first.tempPassword).toMatch(/^[A-Za-z0-9!@#$%^&*()-_=+]{12}$/);
  expect(first.expiresInSeconds).toBe(60);
  expect(await bcrypt.compare(first.tempPassword, target.password)).toBe(true);
  expect(target.tokenVersion).toBe(1);

  const auditJson = JSON.stringify(events);
  expect(auditJson).not.toContain(first.tempPassword);
});

test('set-password: thi?u token x?c th?c b? t? ch?i 403', async () => {
  const admin = await seed({ role: 'admin' });
  const target = await seed({ role: 'customer' });

  await expect(
    adminUserService.setUserPassword({
      targetUserId: target._id,
      actor: admin,
      reauthToken: null,
      newPassword: 'MatKhauMoi@123',
    }),
  ).rejects.toMatchObject({ statusCode: 403 });
});
