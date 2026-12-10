/**
 * Unit tests cho y?u c?u m? kh?a t?i kho?n b? kh?a.
 */
process.env.JWT_SECRET = 'test-jwt-secret-at-least-32-characters-long';

const bcrypt = require('bcryptjs');

const mockUsers = [];
const mockUnlockRequests = [];
let mockAuditEvents = [];
let mockNotifications = [];

const mockQuery = (result) => {
  const q = {
    select: () => q,
    sort: () => q,
    populate: () => q,
    limit: () => q,
    lean: () => Promise.resolve(result),
    then: (resolve, reject) => Promise.resolve(result).then(resolve, reject),
    catch: (reject) => Promise.resolve(result).catch(reject),
  };
  return q;
};

jest.mock('../src/model/User', () => ({
  findOne: jest.fn((filter = {}) => mockQuery(mockUsers.find((u) => String(u.email) === String(filter.email)) || null)),
  findById: jest.fn(async (id) => mockUsers.find((u) => String(u._id) === String(id)) || null),
}));

jest.mock('../src/model/UnlockRequest', () => {
  function UnlockRequest(doc) { Object.assign(this, doc); this._id = this._id || ('id-' + Math.random().toString(36).slice(2)); this.createdAt = this.createdAt || new Date(); }
  UnlockRequest.findOne = jest.fn((filter = {}) => {
    let items = mockUnlockRequests.filter((r) => String(r.user) === String(filter.user));
    if (filter.status) items = items.filter((r) => r.status === filter.status);
    items.sort((a,b) => new Date(b.createdAt) - new Date(a.createdAt));
    const q = mockQuery(items[0] || null);
    return q;
  });
  UnlockRequest.findById = jest.fn(async (id) => mockUnlockRequests.find((r) => String(r._id) === String(id)) || null);
  UnlockRequest.create = jest.fn(async (doc) => {
    const created = { _id: 'id-' + Math.random().toString(36).slice(2), createdAt: new Date(), status: 'pending', adminNote:'', handledBy:null, handledAt:null, ...doc, save: async function(){ return this; } };
    mockUnlockRequests.push(created);
    return created;
  });
  UnlockRequest.find = jest.fn((filter = {}) => {
    let items = mockUnlockRequests.filter((r) => !filter.status || r.status === filter.status);
    return mockQuery(items);
  });
  return UnlockRequest;
});

jest.mock('../src/services/notificationService', () => ({
  notifyStaff: jest.fn(async (payload) => { mockNotifications.push(payload); return []; }),
  notify: jest.fn(async (payload) => { mockNotifications.push(payload); return payload; }),
}));

jest.mock('../src/services/auditEvent', () => ({
  AUDIT_ACTIONS: { ADMIN_USER_STATUS_UPDATE: 'admin.user.status_update', USER_UNLOCK_REQUEST_CREATE: 'user.unlock_request.create', USER_UNLOCK_REQUEST_REVIEW: 'user.unlock_request.review' },
  TARGET_TYPES: { USER: 'user' },
  buildAuditEvent: (x) => x,
  publishAuditEvent: jest.fn(async (event) => { mockAuditEvents.push(event); }),
}));

jest.mock('../src/config/bannedWords', () => ({
  findBannedWords: jest.fn((text) => /ditme|spamxxx/i.test(String(text || '')) ? ['bad'] : []),
}));

const unlockRequestService = require('../src/services/unlockRequestService');

const seedBlockedUser = async (overrides = {}) => {
  const user = {
    _id: 'u-' + Math.random().toString(36).slice(2),
    name: 'Blocked User',
    email: overrides.email || 'blocked@example.com',
    password: await bcrypt.hash(overrides.passwordPlain || 'MatKhau@123', 4),
    role: 'customer',
    status: 'blocked',
    isDeleted: false,
    phone: overrides.phone || '',
    blockedReasonCode: 'spam_abuse',
    blockedReasonText: 'Spam ho?c l?m d?ng chat, ??nh gi?',
    blockedAt: new Date('2026-01-01T00:00:00Z'),
    tokenVersion: 0,
    save: async function () { return this; },
    ...overrides,
  };
  delete user.passwordPlain;
  mockUsers.push(user);
  return user;
};

beforeEach(() => {
  mockUsers.length = 0;
  mockUnlockRequests.length = 0;
  mockAuditEvents = [];
  mockNotifications = [];
  jest.clearAllMocks();
});

test('t?o y?u c?u m? kh?a h?p l? khi email+m?t kh?u ??ng v? t?i kho?n b? kh?a', async () => {
  const user = await seedBlockedUser({ email: 'u1@example.com', passwordPlain: 'MatKhau@123' });
  const result = await unlockRequestService.createUnlockRequest({
    email: 'u1@example.com',
    password: 'MatKhau@123',
    phone: '',
    message: 'T?i nh? admin xem x?t m? kh?a t?i kho?n gi?p t?i.',
    actorIp: '127.0.0.1',
  });

  expect(result.status).toBe('pending');
  expect(mockUnlockRequests).toHaveLength(1);
  expect(mockUnlockRequests[0].user).toBe(user._id);
  expect(mockNotifications[0].link).toBe('/admin/accounts?tab=locked');
  expect(mockAuditEvents.find((e) => e.action === 'user.unlock_request.create')).toBeTruthy();
});

test('t? ch?i khi m?t kh?u sai (kh?ng l? tr?ng th?i m? kh?a)', async () => {
  await seedBlockedUser({ email: 'u2@example.com', passwordPlain: 'MatKhau@123' });
  await expect(
    unlockRequestService.createUnlockRequest({
      email: 'u2@example.com',
      password: 'sai-mat-khau',
      phone: '',
      message: 'T?i mu?n ???c m? kh?a t?i kho?n.',
    }),
  ).rejects.toMatchObject({ statusCode: 401 });
  expect(mockUnlockRequests).toHaveLength(0);
});

test('t? ch?i khi n?i dung gi?i tr?nh c? t? ng? kh?ng ph? h?p', async () => {
  await seedBlockedUser({ email: 'u3@example.com', passwordPlain: 'MatKhau@123' });
  await expect(
    unlockRequestService.createUnlockRequest({
      email: 'u3@example.com',
      password: 'MatKhau@123',
      phone: '',
      message: 'n?i dung c? spamxxx kh?ng ph? h?p',
    }),
  ).rejects.toMatchObject({ statusCode: 400 });
});

test('ch? cho 1 y?u c?u pending cho m?i t?i kho?n', async () => {
  await seedBlockedUser({ email: 'u4@example.com', passwordPlain: 'MatKhau@123' });
  await unlockRequestService.createUnlockRequest({ email: 'u4@example.com', password: 'MatKhau@123', phone: '', message: 'Y?u c?u m? kh?a l?n ??u ?? d?i.' });
  await expect(
    unlockRequestService.createUnlockRequest({ email: 'u4@example.com', password: 'MatKhau@123', phone: '', message: 'Y?u c?u m? kh?a l?n hai ?? d?i.' }),
  ).rejects.toMatchObject({ statusCode: 409, code: 'UNLOCK_REQUEST_PENDING' });
});

test('sau khi b? t? ch?i ph?i ch? 24h m?i g?i l?i', async () => {
  const user = await seedBlockedUser({ email: 'u5@example.com', passwordPlain: 'MatKhau@123' });
  mockUnlockRequests.push({
    _id: 'r1', user: user._id, email: user.email, phone:'', message:'old', status:'rejected', adminNote:'Kh?ng ?? c? s?', handledAt: new Date(), createdAt: new Date(), save: async function(){ return this; }
  });
  await expect(
    unlockRequestService.createUnlockRequest({ email: 'u5@example.com', password: 'MatKhau@123', phone: '', message: 'T?i g?i l?i y?u c?u m? kh?a sau khi b? t? ch?i.' }),
  ).rejects.toMatchObject({ statusCode: 429, code: 'UNLOCK_REQUEST_COOLDOWN' });
});

test('duy?t y?u c?u s? m? kh?a t?i kho?n v? x?a l? do kh?a', async () => {
  const admin = { _id: 'admin-1', role: 'admin' };
  const user = await seedBlockedUser({ email: 'u6@example.com', passwordPlain: 'MatKhau@123' });
  const req = { _id: 'req1', user: user._id, email: user.email, phone:'', message:'M? kh?a gi?p t?i', status:'pending', adminNote:'', save: async function(){ return this; } };
  mockUnlockRequests.push(req);

  const result = await unlockRequestService.reviewUnlockRequest({ requestId: 'req1', action: 'approve', adminNote: '', actor: admin });

  expect(result.status).toBe('approved');
  expect(user.status).toBe('active');
  expect(user.blockedReasonCode).toBe('');
  expect(user.blockedReasonText).toBe('');
  expect(user.blockedAt).toBeNull();
  expect(mockAuditEvents.some((e) => e.after && e.after.status === 'active')).toBe(true);
});
