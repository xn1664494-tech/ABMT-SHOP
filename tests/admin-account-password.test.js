/**
 * Jest unit test cho luồng "Mật khẩu" (P18):
 * - verify mật khẩu admin: sai / đúng
 * - token ngắn hạn chỉ dùng một lần
 * - mật khẩu tạm chỉ trả một lần và không lọt vào audit
 *
 * Model User được mock để test không phụ thuộc MongoDB thật.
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

const ADMIN_PASSWORD = 'AdminPass123!';
let events = [];

const seed = async (overrides = {}) => {
  const user = {
    _id: new mongoose.Types.ObjectId().toString(),
    name: 'Người dùng',
    email: `u-${Math.random().toString(36).slice(2)}@example.com`,
    password: await bcrypt.hash(ADMIN_PASSWORD, 4),
    role: 'customer',
    status: 'active',
    isDeleted: false,
    tokenVersion: 0,
    ...overrides,
  };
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

test('verify-admin-password: sai mật khẩu admin bị từ chối 401', async () => {
  const admin = await seed({ role: 'admin' });
  const target = await seed({ role: 'customer' });

  await expect(
    adminUserService.verifyAdminPassword({
      actor: admin,
      targetUserId: target._id,
      password: 'SaiMatKhau123',
    }),
  ).rejects.toMatchObject({ statusCode: 401 });
});

test('verify-admin-password: đúng mật khẩu admin trả token ngắn hạn', async () => {
  const admin = await seed({ role: 'admin' });
  const target = await seed({ role: 'customer' });

  const result = await adminUserService.verifyAdminPassword({
    actor: admin,
    targetUserId: target._id,
    password: ADMIN_PASSWORD,
  });

  expect(result.verified).toBe(true);
  expect(result.expiresIn).toBe(120);
  expect(typeof result.token).toBe('string');
});

test('temp-password: chỉ trả mật khẩu một lần, tăng tokenVersion, audit không chứa mật khẩu', async () => {
  const admin = await seed({ role: 'admin' });
  const target = await seed({ role: 'customer' });
  const oldHash = target.password;

  const { token } = await adminUserService.verifyAdminPassword({
    actor: admin,
    targetUserId: target._id,
    password: ADMIN_PASSWORD,
  });
  const first = await adminUserService.issueTempPassword({
    targetUserId: target._id,
    actor: admin,
    reauthToken: token,
  });

  expect(first.tempPassword).toMatch(/^[A-Za-z0-9]{10}$/);
  expect(first.expiresInSeconds).toBe(60);
  expect(target.password).not.toBe(oldHash);
  expect(await bcrypt.compare(first.tempPassword, target.password)).toBe(true);
  expect(target.tokenVersion).toBe(1);

  const auditJson = JSON.stringify(events);
  expect(auditJson).not.toContain(first.tempPassword);
  const resetEvent = events.find((event) => event.action === 'admin.user.password_reset');
  expect(resetEvent).toBeTruthy();
  expect(String(resetEvent.targetId)).toBe(String(target._id));
  expect(resetEvent.after).toEqual({ tokenVersion: 1 });

  await expect(
    adminUserService.issueTempPassword({
      targetUserId: target._id,
      actor: admin,
      reauthToken: token,
    }),
  ).rejects.toMatchObject({ statusCode: 403 });
});

test('temp-password: thiếu token xác thực bị từ chối 403', async () => {
  const admin = await seed({ role: 'admin' });
  const target = await seed({ role: 'customer' });

  await expect(
    adminUserService.issueTempPassword({
      targetUserId: target._id,
      actor: admin,
      reauthToken: null,
    }),
  ).rejects.toMatchObject({ statusCode: 403 });
});
