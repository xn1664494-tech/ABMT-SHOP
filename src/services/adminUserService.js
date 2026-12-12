const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const User = require('../model/User');
const Order = require('../model/Order');
const ErrorResponse = require('../utils/appError');
const {
  AUDIT_ACTIONS,
  TARGET_TYPES,
  buildAuditEvent,
  publishAuditEvent,
} = require('./auditEvent');
const {
  buildPagination,
  escapeRegex,
  isObjectId,
} = require('../utils/productFilter');
const { STAFF_ROLES } = require('../config/permissions');
const {
  issueAdminReauthToken,
  consumeAdminReauthToken,
} = require('./adminReauthToken');

const ADMIN_USER_FIELDS =
  'name email role status phone phoneVerified phoneVerifiedAt createdAt lastLoginAt addresses isDeleted deletedAt';

const maskEmail = (email) => {
  const raw = String(email || '').trim();
  const at = raw.indexOf('@');
  if (at <= 0) return '***';
  const name = raw.slice(0, at);
  const domain = raw.slice(at + 1);
  const head = name.slice(0, 2);
  return `${head}${'*'.repeat(Math.max(3, name.length - head.length))}@${domain}`;
};

const maskPhone = (phone) => {
  const raw = String(phone || '').replace(/\D/g, '');
  if (!raw) return null;
  if (raw.length <= 4) return '*'.repeat(raw.length);
  return `${raw.slice(0, 3)}*****${raw.slice(-3)}`;
};

const toAdminUser = (user) => ({
  id: String(user._id || user.id),
  name: user.name,
  email: user.email,
  role: user.role,
  status: user.status,
  phone: user.phone || null,
  phoneVerified: Boolean(user.phoneVerified),
  createdAt: user.createdAt,
  lastLoginAt: user.lastLoginAt || null,
  isDeleted: Boolean(user.isDeleted),
  deletedAt: user.deletedAt || null,
});

const toAdminUserMasked = (user) => ({
  ...toAdminUser(user),
  email: maskEmail(user.email),
  phone: maskPhone(user.phone),
  addresses: Array.isArray(user.addresses)
    ? user.addresses.map((a) => ({
        _id: a._id,
        label: a.label || '',
        isDefault: Boolean(a.isDefault),
        city: a.city || a.province || '',
      }))
    : [],
});

const toAdminUserFull = (user) => ({
  ...toAdminUser(user),
  addresses: Array.isArray(user.addresses) ? user.addresses : [],
});

const generateTempPassword = () => {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789!@#$%';
  let out = '';
  const bytes = crypto.randomBytes(12);
  for (let i = 0; i < 12; i += 1) out += chars[bytes[i] % chars.length];
  return out;
};

/**
 * Mật khẩu tạm 12 ký tự cho luồng "Mật khẩu" đã xác thực lại: gồm chữ
 * hoa, chữ thường, chữ số và ký hiệu, đảm bảo có đủ cả bốn nhóm.
 */
const generateSecureTempPassword = (length = 12) => {
  const groups = [
    'ABCDEFGHJKLMNPQRSTUVWXYZ',
    'abcdefghijkmnopqrstuvwxyz',
    '23456789',
    '!@#$%^&*()-_=+',
  ];
  const all = groups.join('');
  const chars = groups.map((group) => group[crypto.randomInt(group.length)]);
  while (chars.length < length) chars.push(all[crypto.randomInt(all.length)]);
  for (let i = chars.length - 1; i > 0; i -= 1) {
    const j = crypto.randomInt(i + 1);
    [chars[i], chars[j]] = [chars[j], chars[i]];
  }
  return chars.join('');
};

const tabFilter = (tab) => {
  switch (tab) {
    case 'deleted':
      return { isDeleted: true };
    case 'blocked':
      return { isDeleted: false, status: 'blocked' };
    case 'staff':
      return { isDeleted: false, status: { $ne: 'blocked' }, role: { $in: STAFF_ROLES } };
    case 'customers':
      return { isDeleted: false, status: { $ne: 'blocked' }, role: 'customer' };
    default:
      return { isDeleted: false };
  }
};

const listUsers = async (query = {}) => {
  const { page, limit, skip } = buildPagination(query);
  const tab = typeof query.tab === 'string' ? query.tab.trim() : '';
  let filter = { isDeleted: false };

  if (tab) {
    filter = tabFilter(tab);
  } else {
    const roles = Array.isArray(query.roles)
      ? query.roles.filter(Boolean)
      : typeof query.role === 'string' && query.role
        ? [query.role]
        : [];
    if (roles.length === 1) filter.role = roles[0];
    else if (roles.length > 1) filter.role = { $in: roles };
  }

  const keyword = typeof query.q === 'string' ? query.q.trim() : '';
  if (keyword) {
    const pattern = escapeRegex(keyword);
    filter.$or = [
      { name: { $regex: pattern, $options: 'i' } },
      { email: { $regex: pattern, $options: 'i' } },
      { phone: { $regex: pattern, $options: 'i' } },
    ];
  }

  const includeDeleted = filter.isDeleted === true;
  const findQuery = User.find(filter)
    .setOptions({ includeDeleted })
    .select(ADMIN_USER_FIELDS)
    .sort({ createdAt: -1, _id: -1 })
    .skip(skip)
    .limit(limit)
    .lean();
  const countQuery = User.countDocuments(filter);

  const [total, users] = await Promise.all([countQuery, findQuery]);
  // Danh sách mặc định chỉ trả bản che: email/SĐT thật chỉ có ở chế độ
  // "Xem đầy đủ" do admin yêu cầu rõ (GET chi tiết ?reveal=1).
  const items = (users || []).map((user) => ({
    ...toAdminUser(user),
    email: maskEmail(user.email),
    phone: maskPhone(user.phone),
  }));

  return {
    items,
    pagination: {
      page,
      limit,
      total,
      totalPages: Math.ceil(total / limit),
      itemCount: items.length,
    },
  };
};

const getUserCounts = async () => {
  const [customers, staff, blocked, deleted] = await Promise.all([
    User.countDocuments(tabFilter('customers')),
    User.countDocuments(tabFilter('staff')),
    User.countDocuments(tabFilter('blocked')),
    User.countDocuments(tabFilter('deleted')),
  ]);
  return { customers, staff, blocked, deleted };
};

const getUserById = async (targetUserId, { includeDeleted = true } = {}) => {
  if (!isObjectId(targetUserId)) throw new ErrorResponse('Id nguoi dung khong hop le', 400);
  const user = await User.findById(targetUserId)
    .setOptions({ includeDeleted })
    .select(ADMIN_USER_FIELDS)
    .lean();
  if (!user) throw new ErrorResponse('Nguoi dung khong ton tai', 404);
  return user;
};

const getUserDetail = async ({ targetUserId, actor, reveal = false }) => {
  if (reveal && (!actor || actor.role !== 'admin')) {
    throw new ErrorResponse('Chỉ quản trị viên mới được xem đầy đủ thông tin', 403);
  }
  const user = await getUserById(targetUserId, { includeDeleted: true });
  if (reveal) {
    await publishAuditEvent(
      buildAuditEvent({
        actorId: actor._id || actor.id,
        actorRole: actor.role,
        action: AUDIT_ACTIONS.ADMIN_USER_REVEALED,
        targetType: TARGET_TYPES.USER,
        targetId: targetUserId,
        before: {},
        after: { revealed: true },
      }),
    );
    return { user: toAdminUserFull(user), revealed: true };
  }
  return { user: toAdminUserMasked(user), revealed: false };
};

const getUserSummary = async (targetUserId) => {
  const user = await getUserById(targetUserId, { includeDeleted: true });
  const [stats] = await Order.aggregate([
    { $match: { user: user._id, status: { $in: ['delivered', 'completed'] } } },
    {
      $group: {
        _id: null,
        orderCount: { $sum: 1 },
        totalSpent: { $sum: '$total' },
        lastOrderAt: { $max: '$createdAt' },
      },
    },
  ]);
  return {
    userId: String(user._id),
    orderCount: (stats && stats.orderCount) || 0,
    totalSpent: (stats && stats.totalSpent) || 0,
    lastOrderAt: (stats && stats.lastOrderAt) || null,
  };
};

const ensureNotLastActiveAdmin = async (user, { changingRole, changingStatus, deleting }) => {
  if (user.role !== 'admin' || user.status !== 'active') return;
  const willLoseAdmin =
    deleting ||
    changingStatus === 'blocked' ||
    (changingRole && changingRole !== 'admin');
  if (!willLoseAdmin) return;
  const activeAdmins = await User.countDocuments({ role: 'admin', status: 'active', isDeleted: false });
  if (activeAdmins <= 1) {
    throw new ErrorResponse('Luôn phải giữ ít nhất một quản trị viên hoạt động', 409);
  }
};

const updateUserRole = async ({ targetUserId, role, actor }) => {
  if (!isObjectId(targetUserId)) throw new ErrorResponse('Id nguoi dung khong hop le', 400);
  if (!actor || actor.role !== 'admin') {
    throw new ErrorResponse('Chi quan tri vien moi duoc doi vai tro', 403);
  }
  const actorId = String(actor._id || actor.id).trim().toLowerCase();
  const isSelf = actorId === String(targetUserId).trim().toLowerCase();
  if (isSelf && role !== actor.role) throw new ErrorResponse('Không thể tự hạ quyền của chính mình', 403);

  const existing = await getUserById(targetUserId, { includeDeleted: true });
  if (existing.isDeleted) throw new ErrorResponse('Khong the doi vai tro tai khoan da xoa', 400);
  if (existing.status !== 'active') throw new ErrorResponse('Chi doi vai tro tai khoan dang hoat dong', 400);
  if (existing.role === role) return { user: toAdminUser(existing), changed: false };
  await ensureNotLastActiveAdmin(existing, { changingRole: role });

  // Tăng tokenVersion để buộc tài khoản đó đăng nhập lại với vai trò mới.
  const nextTokenVersion = (Number(existing.tokenVersion) || 0) + 1;
  const updated = await User.findByIdAndUpdate(
    targetUserId,
    { $set: { role, tokenVersion: nextTokenVersion } },
    { new: true, runValidators: true },
  );
  if (!updated) throw new ErrorResponse('Nguoi dung khong ton tai', 404);

  await publishAuditEvent(
    buildAuditEvent({
      actorId: actor._id || actor.id,
      actorRole: actor.role,
      action: AUDIT_ACTIONS.ADMIN_ROLE_CHANGED,
      targetType: TARGET_TYPES.USER,
      targetId: targetUserId,
      before: { role: existing.role },
      after: { role },
    }),
  );
  return { user: toAdminUser(updated), changed: true };
};

const updateUserStatus = async ({ targetUserId, status, actor, reasonCode, reasonText, note }) => {
  if (!isObjectId(targetUserId)) throw new ErrorResponse('Id người dùng không hợp lệ', 400);
  const actorId = String(actor._id || actor.id).trim().toLowerCase();
  const isSelf = actorId === String(targetUserId).trim().toLowerCase();
  if (isSelf) throw new ErrorResponse('Không thể tự khóa chính mình', 403);

  const existing = await getUserById(targetUserId, { includeDeleted: true });
  if (existing.isDeleted) throw new ErrorResponse('Không thể đổi trạng thái tài khoản đã xóa', 400);
  if (existing.role === 'admin' && status === 'blocked') {
    await ensureNotLastActiveAdmin(existing, { changingStatus: status });
  }
  if (existing.status === status) return { user: toAdminUser(existing), changed: false };

  const { BLOCK_REASONS } = require('../validators/adminUserStatusValidator');
  const reasonMap = new Map(BLOCK_REASONS.map((r) => [r.code, r.label]));
  const update = { status };
  if (status === 'blocked') {
    const code = reasonCode || 'other';
    const label = reasonMap.get(code) || 'Khác';
    const text = (code === 'other' ? String(reasonText || '').trim() : label) || label;
    update.blockedReasonCode = code;
    update.blockedReasonText = text;
    update.blockedAt = new Date();
    update.blockedBy = actor._id || actor.id || null;
  } else {
    // Mở khóa: xóa lý do khóa
    update.blockedReasonCode = null;
    update.blockedReasonText = null;
    update.blockedAt = null;
    update.blockedBy = null;
  }

  const updated = await User.findByIdAndUpdate(targetUserId, { $set: update }, { new: true, runValidators: true });
  if (!updated) throw new ErrorResponse('Người dùng không tồn tại', 404);

  await publishAuditEvent(
    buildAuditEvent({
      actorId: actor._id || actor.id,
      actorRole: actor.role,
      action: AUDIT_ACTIONS.ADMIN_USER_STATUS_CHANGED,
      targetType: TARGET_TYPES.USER,
      targetId: targetUserId,
      before: { status: existing.status, blockedReasonCode: existing.blockedReasonCode || null, blockedReasonText: existing.blockedReasonText || null },
      after: { status, blockedReasonCode: updated.blockedReasonCode || null, blockedReasonText: updated.blockedReasonText || null, note: note || '' },
    }),
  );
  return { user: toAdminUser(updated), changed: true };
};

const createStaff = async ({ name, email, role, password, actor }) => {
  if (!STAFF_ROLES.includes(role)) throw new ErrorResponse('Role nhan su khong hop le', 400);
  const normalizedEmail = String(email || '').trim().toLowerCase();
  const existed = await User.findOne({ email: normalizedEmail }).setOptions({ includeDeleted: true });
  if (existed) throw new ErrorResponse('Email da ton tai', 409);
  const passwordHash = await bcrypt.hash(password, 10);
  const created = await User.create({
    name: String(name || '').trim(),
    email: normalizedEmail,
    password: passwordHash,
    role,
    status: 'active',
    phoneVerified: true,
    tokenVersion: 0,
  });
  await publishAuditEvent(
    buildAuditEvent({
      actorId: actor._id || actor.id,
      actorRole: actor.role,
      action: AUDIT_ACTIONS.ADMIN_STAFF_CREATED,
      targetType: TARGET_TYPES.USER,
      targetId: String(created._id || created.id),
      before: {},
      after: { role, email: normalizedEmail },
    }),
  );
  return { user: toAdminUser(created), changed: true };
};

const createUser = async ({ name, email, phone, role, password, actor }) => {
  const allowed = ['customer', ...STAFF_ROLES];
  if (!allowed.includes(role)) throw new ErrorResponse('Role khong hop le', 400);
  const normalizedEmail = String(email || '').trim().toLowerCase();
  const existed = await User.findOne({ email: normalizedEmail }).setOptions({ includeDeleted: true });
  if (existed) throw new ErrorResponse('Email da ton tai', 409);
  const tempPassword = password ? String(password) : generateTempPassword();
  if (tempPassword.length < 8) throw new ErrorResponse('Mat khau toi thieu 8 ky tu', 400);
  const passwordHash = await bcrypt.hash(tempPassword, 10);
  const created = await User.create({
    name: String(name || '').trim(),
    email: normalizedEmail,
    phone: phone ? String(phone).trim() : undefined,
    password: passwordHash,
    role,
    status: 'active',
    tokenVersion: 0,
  });
  await publishAuditEvent(
    buildAuditEvent({
      actorId: actor._id || actor.id,
      actorRole: actor.role,
      action: AUDIT_ACTIONS.ADMIN_STAFF_CREATED,
      targetType: TARGET_TYPES.USER,
      targetId: String(created._id || created.id),
      before: {},
      after: { role, email: normalizedEmail },
    }),
  );
  return { user: toAdminUser(created), tempPassword, changed: true };
};

const updateUser = async ({ targetUserId, payload, actor }) => {
  if (!isObjectId(targetUserId)) throw new ErrorResponse('Id nguoi dung khong hop le', 400);
  const existing = await getUserById(targetUserId, { includeDeleted: true });
  if (existing.isDeleted) throw new ErrorResponse('Khong the sua tai khoan da xoa', 400);

  const actorId = String(actor._id || actor.id).trim().toLowerCase();
  const isSelf = actorId === String(targetUserId).trim().toLowerCase();
  const next = {};
  if (payload.name !== undefined) next.name = String(payload.name).trim();
  if (payload.phone !== undefined) next.phone = String(payload.phone).trim();
  if (payload.email !== undefined) {
    const normalizedEmail = String(payload.email).trim().toLowerCase();
    if (normalizedEmail !== existing.email) {
      const dup = await User.findOne({ email: normalizedEmail, _id: { $ne: targetUserId } }).setOptions({ includeDeleted: true });
      if (dup) throw new ErrorResponse('Email da ton tai', 409);
      next.email = normalizedEmail;
    }
  }
  if (payload.role !== undefined) {
    if (!actor || actor.role !== 'admin') throw new ErrorResponse('Chi quan tri vien moi duoc doi vai tro', 403);
    if (isSelf && payload.role !== existing.role) throw new ErrorResponse('Không thể tự hạ quyền của chính mình', 403);
    if (existing.status !== 'active') throw new ErrorResponse('Chi doi vai tro tai khoan dang hoat dong', 400);
    await ensureNotLastActiveAdmin(existing, { changingRole: payload.role });
    next.role = payload.role;
  }
  if (payload.status !== undefined) {
    if (isSelf && payload.status === 'blocked') throw new ErrorResponse('Khong the tu khoa chinh minh', 403);
    await ensureNotLastActiveAdmin(existing, { changingStatus: payload.status });
    next.status = payload.status;
  }

  const updated = await User.findByIdAndUpdate(targetUserId, { $set: next }, { new: true, runValidators: true });
  if (!updated) throw new ErrorResponse('Nguoi dung khong ton tai', 404);

  await publishAuditEvent(
    buildAuditEvent({
      actorId: actor._id || actor.id,
      actorRole: actor.role,
      action: AUDIT_ACTIONS.ADMIN_USER_UPDATED,
      targetType: TARGET_TYPES.USER,
      targetId: targetUserId,
      before: { role: existing.role, status: existing.status, email: existing.email, name: existing.name },
      after: { role: updated.role, status: updated.status, email: updated.email, name: updated.name },
    }),
  );
  return { user: toAdminUser(updated), changed: true };
};

const softDeleteUser = async ({ targetUserId, actor }) => {
  if (!isObjectId(targetUserId)) throw new ErrorResponse('Id nguoi dung khong hop le', 400);
  const actorId = String(actor._id || actor.id).trim().toLowerCase();
  if (actorId === String(targetUserId).trim().toLowerCase()) {
    throw new ErrorResponse('Khong the tu xoa chinh minh', 403);
  }
  const existing = await getUserById(targetUserId, { includeDeleted: true });
  if (existing.isDeleted) return { user: toAdminUser(existing), changed: false };
  await ensureNotLastActiveAdmin(existing, { deleting: true });

  const updated = await User.findByIdAndUpdate(
    targetUserId,
    { $set: { isDeleted: true, deletedAt: new Date(), status: 'blocked' } },
    { new: true },
  ).setOptions({ includeDeleted: true });
  if (!updated) throw new ErrorResponse('Nguoi dung khong ton tai', 404);

  await publishAuditEvent(
    buildAuditEvent({
      actorId: actor._id || actor.id,
      actorRole: actor.role,
      action: AUDIT_ACTIONS.ADMIN_USER_DELETED,
      targetType: TARGET_TYPES.USER,
      targetId: targetUserId,
      before: { isDeleted: false, status: existing.status },
      after: { isDeleted: true, status: 'blocked' },
    }),
  );
  return { user: toAdminUser(updated), changed: true };
};

/**
 * Xóa dữ liệu cá nhân gắn riêng với tài khoản. Đơn hàng/đánh giá/lịch sử audit
 * được giữ lại (đơn hàng đã có snapshot người nhận trong shippingAddress).
 */
const purgeRelatedData = async (userId) => {
  const result = {};
  const cleanups = [
    ['notifications', () => require('../model/Notification').deleteMany({ user: userId })],
    ['carts', () => require('../model/Cart').deleteMany({ user: userId })],
    ['phoneVerifications', () => require('../model/PhoneVerification').deleteMany({ user: userId })],
  ];
  for (const [key, run] of cleanups) {
    try {
      const res = await run();
      result[key] = (res && (res.deletedCount || res.n)) || 0;
    } catch (error) {
      result[key] = 0;
    }
  }

  try {
    const ChatConversation = require('../model/ChatConversation');
    const ChatMessage = require('../model/ChatMessage');
    const conversations = await ChatConversation.find({ customer: userId }).select('_id').lean();
    const ids = (conversations || []).map((c) => c._id);
    result.chatMessages = 0;
    result.chatConversations = 0;
    if (ids.length) {
      const msgRes = await ChatMessage.deleteMany({ conversation: { $in: ids } });
      result.chatMessages = (msgRes && (msgRes.deletedCount || msgRes.n)) || 0;
      const convRes = await ChatConversation.deleteMany({ _id: { $in: ids } });
      result.chatConversations = (convRes && (convRes.deletedCount || convRes.n)) || 0;
    }
  } catch (error) {
    result.chatMessages = 0;
    result.chatConversations = 0;
  }

  return result;
};

const permanentDeleteUser = async ({ targetUserId, actor }) => {
  if (!isObjectId(targetUserId)) throw new ErrorResponse('Id nguoi dung khong hop le', 400);
  const actorId = String(actor._id || actor.id).trim().toLowerCase();
  if (actorId === String(targetUserId).trim().toLowerCase()) {
    throw new ErrorResponse('Khong the xoa vinh vien chinh minh', 403);
  }

  const existing = await getUserById(targetUserId, { includeDeleted: true });
  if (!existing.isDeleted) {
    throw new ErrorResponse('Chi xoa vinh vien tai khoan da xoa mem', 400);
  }
  if (existing.role === 'admin') {
    const otherAdmins = await User.countDocuments({
      role: 'admin',
      isDeleted: false,
      _id: { $ne: targetUserId },
    });
    if (otherAdmins <= 0) {
      throw new ErrorResponse('Khong the xoa quan tri vien cuoi cung', 409);
    }
  }

  const cleanup = await purgeRelatedData(targetUserId);
  const deleted = await User.deleteOne({ _id: targetUserId, isDeleted: true });
  if (!deleted || !(deleted.deletedCount || deleted.n)) {
    throw new ErrorResponse('Nguoi dung khong ton tai', 404);
  }

  await publishAuditEvent(
    buildAuditEvent({
      actorId: actor._id || actor.id,
      actorRole: actor.role,
      action: AUDIT_ACTIONS.ADMIN_USER_PURGED,
      targetType: TARGET_TYPES.USER,
      targetId: targetUserId,
      before: { isDeleted: true, role: existing.role, name: existing.name },
      after: { purged: true, cleanup },
    }),
  );

  return { userId: String(targetUserId), purged: true, cleanup };
};

const restoreUser = async ({ targetUserId, actor }) => {
  if (!isObjectId(targetUserId)) throw new ErrorResponse('Id nguoi dung khong hop le', 400);
  const existing = await getUserById(targetUserId, { includeDeleted: true });
  if (!existing.isDeleted) return { user: toAdminUser(existing), changed: false };

  const updated = await User.findByIdAndUpdate(
    targetUserId,
    { $set: { isDeleted: false, deletedAt: null, status: 'active' } },
    { new: true },
  ).setOptions({ includeDeleted: true });
  if (!updated) throw new ErrorResponse('Nguoi dung khong ton tai', 404);

  await publishAuditEvent(
    buildAuditEvent({
      actorId: actor._id || actor.id,
      actorRole: actor.role,
      action: AUDIT_ACTIONS.ADMIN_USER_RESTORED,
      targetType: TARGET_TYPES.USER,
      targetId: targetUserId,
      before: { isDeleted: true },
      after: { isDeleted: false, status: 'active' },
    }),
  );
  return { user: toAdminUser(updated), changed: true };
};

const resetUserPassword = async ({ targetUserId, actor }) => {
  if (!isObjectId(targetUserId)) throw new ErrorResponse('Id nguoi dung khong hop le', 400);
  const existing = await getUserById(targetUserId, { includeDeleted: true });
  if (existing.isDeleted) throw new ErrorResponse('Khong the dat lai mat khau tai khoan da xoa', 400);

  const tempPassword = generateTempPassword();
  const passwordHash = await bcrypt.hash(tempPassword, 10);
  const updated = await User.findByIdAndUpdate(
    targetUserId,
    { $set: { password: passwordHash }, $inc: { tokenVersion: 1 } },
    { new: true },
  );
  if (!updated) throw new ErrorResponse('Nguoi dung khong ton tai', 404);

  await publishAuditEvent(
    buildAuditEvent({
      actorId: actor._id || actor.id,
      actorRole: actor.role,
      action: AUDIT_ACTIONS.ADMIN_USER_PASSWORD_RESET,
      targetType: TARGET_TYPES.USER,
      targetId: targetUserId,
      before: {},
      after: { tokenVersion: updated.tokenVersion },
    }),
  );
  return { user: toAdminUser(updated), tempPassword, changed: true };
};

/**
 * Kiểm tra tài khoản đích có được phép dùng tính năng "Mật khẩu" không:
 * chỉ tài khoản khách hàng/nhân sự đang tồn tại, không phải admin và không phải chính mình.
 */
const assertPasswordTarget = async ({ targetUserId, actor }) => {
  if (!isObjectId(targetUserId)) throw new ErrorResponse('Id người dùng không hợp lệ', 400);
  if (!actor || actor.role !== 'admin') {
    throw new ErrorResponse('Chỉ quản trị viên mới được thực hiện thao tác này', 403);
  }
  const actorId = String(actor._id || actor.id).trim().toLowerCase();
  if (actorId === String(targetUserId).trim().toLowerCase()) {
    throw new ErrorResponse('Không thể thao tác mật khẩu trên chính tài khoản đang đăng nhập', 403);
  }
  const target = await getUserById(targetUserId, { includeDeleted: true });
  if (target.isDeleted) {
    throw new ErrorResponse('Không thể thao tác mật khẩu trên tài khoản đã xóa', 400);
  }
  if (target.role === 'admin') {
    throw new ErrorResponse('Không áp dụng cho tài khoản quản trị viên', 403);
  }
  return target;
};

/**
 * Xác thực lại bằng mật khẩu của chính admin đang đăng nhập.
 * Thành công trả về token ngắn hạn (2 phút, dùng 1 lần) gắn với admin và tài khoản đích.
 */
const verifyAdminPassword = async ({ actor, password, targetUserId }) => {
  await assertPasswordTarget({ targetUserId, actor });
  const adminId = actor._id || actor.id;
  const admin = await User.findById(adminId).select('+password');
  if (!admin || !admin.password) {
    throw new ErrorResponse('Không tìm thấy tài khoản quản trị', 404);
  }
  // So sánh đúng chuỗi người dùng nhập (không trim) với hash của chính admin đang đăng nhập.
  const matched = await bcrypt.compare(String(password ?? ''), admin.password);
  if (!matched) {
    throw new ErrorResponse('Mật khẩu quản trị không đúng', 401);
  }
  const issued = issueAdminReauthToken({ adminId, targetUserId });
  return { verified: true, expiresIn: issued.expiresIn, token: issued.token };
};

const validateNewPasswordStrength = (password) => {
  const value = String(password ?? '');
  if (value.length < 8) throw new ErrorResponse('Mật khẩu mới phải có ít nhất 8 ký tự', 400);
  if (value.length > 72) throw new ErrorResponse('Mật khẩu mới tối đa 72 ký tự', 400);
  if (!/[A-Za-z]/.test(value)) throw new ErrorResponse('Mật khẩu mới phải có ít nhất 1 chữ cái', 400);
  if (!/[0-9]/.test(value)) throw new ErrorResponse('Mật khẩu mới phải có ít nhất 1 chữ số', 400);
  if (!/[^A-Za-z0-9]/.test(value)) throw new ErrorResponse('Mật khẩu mới phải có ít nhất 1 ký hiệu', 400);
  return value;
};

/**
 * Đặt mật khẩu mới cho tài khoản đích sau khi đã xác thực lại admin.
 * Token xác thực ngắn hạn chỉ dùng 1 lần. Mật khẩu được hash; DB không lưu bản rõ.
 * tokenVersion tăng để buộc đăng nhập lại.
 * Audit chỉ ghi ai/khi nào/tài khoản nào và tokenVersion; tuyệt đối không ghi mật khẩu.
 */
const applyNewPassword = async ({ targetUserId, actor, plainPassword }) => {
  const passwordHash = await bcrypt.hash(plainPassword, 10);
  const updated = await User.findByIdAndUpdate(
    targetUserId,
    {
      $set: { password: passwordHash },
      $inc: { tokenVersion: 1 },
      $unset: { resetPasswordTokenHash: 1, resetPasswordExpires: 1 },
    },
    { new: true },
  );
  if (!updated) throw new ErrorResponse('Người dùng không tồn tại', 404);

  // Audit chỉ ghi ai/khi nào/tài khoản nào và tokenVersion; tuyệt đối không ghi mật khẩu.
  await publishAuditEvent(
    buildAuditEvent({
      actorId: actor._id || actor.id,
      actorRole: actor.role,
      action: AUDIT_ACTIONS.ADMIN_USER_PASSWORD_RESET,
      targetType: TARGET_TYPES.USER,
      targetId: targetUserId,
      before: {},
      after: { tokenVersion: updated.tokenVersion },
    }),
  );

  return {
    user: toAdminUser(updated),
    changed: true,
  };
};

/**
 * Chặn thao tác mật khẩu khi: không phải admin, nhắm chính mình/tài khoản admin,
 * tài khoản đã xoá, hoặc thiếu/hết hạn/sai token xác thực lại (dùng 1 lần).
 */
const assertPasswordChangeAllowed = async ({ targetUserId, actor, reauthToken }) => {
  await assertPasswordTarget({ targetUserId, actor });
  consumeAdminReauthToken({
    token: reauthToken,
    adminId: actor._id || actor.id,
    targetUserId,
  });
};

/**
 * Đặt mật khẩu mới cho tài khoản đích sau khi đã xác thực lại admin.
 * Token xác thực ngắn hạn chỉ dùng 1 lần. Mật khẩu được hash; DB không lưu bản rõ.
 */
const setUserPassword = async ({ targetUserId, actor, reauthToken, newPassword }) => {
  await assertPasswordChangeAllowed({ targetUserId, actor, reauthToken });
  const plainPassword = validateNewPasswordStrength(newPassword);
  return applyNewPassword({ targetUserId, actor, plainPassword });
};

// Giữ tương thích tên cũ: cấp mật khẩu tạm 12 ký tự để người dùng đăng nhập rồi đổi lại.
// Mật khẩu tạm không đi qua validateNewPasswordStrength (không yêu cầu ký hiệu đặc biệt).
const issueTempPassword = async ({ targetUserId, actor, reauthToken }) => {
  await assertPasswordChangeAllowed({ targetUserId, actor, reauthToken });
  const tempPassword = generateSecureTempPassword(12);
  return {
    ...(await applyNewPassword({ targetUserId, actor, plainPassword: tempPassword })),
    tempPassword,
    expiresInSeconds: 60,
  };
};

const setStatus = (input) => updateUserStatus(input);

module.exports = {
  ADMIN_USER_FIELDS,
  listUsers,
  getUserCounts,
  getUserById,
  getUserDetail,
  getUserSummary,
  toAdminUser,
  toAdminUserMasked,
  toAdminUserFull,
  updateUserRole,
  updateUserStatus,
  setStatus,
  createStaff,
  createUser,
  updateUser,
  softDeleteUser,
  permanentDeleteUser,
  restoreUser,
  resetUserPassword,
  setUserPassword,
  verifyAdminPassword,
  setUserPassword,
  issueTempPassword,
};
