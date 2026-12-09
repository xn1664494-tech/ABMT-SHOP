const mongoose = require('mongoose');
const Notification = require('../model/Notification');
const User = require('../model/User');
const { getRoleSections, STAFF_ROLES } = require('../config/permissions');

const DEDUPE_WINDOW_MS = 60 * 1000;

const safeText = (value, max = 500) => String(value == null ? '' : value).trim().slice(0, max);
const safeLink = (value) => {
  const link = safeText(value, 300);
  if (!link) return '';
  if (!link.startsWith('/') || link.startsWith('//')) return '';
  return link;
};

const safeObjectId = (value) => {
  const id = String(value || '').trim();
  return mongoose.isValidObjectId(id) ? id : '';
};

const buildTypeFilter = (type) => {
  const raw = safeText(type, 30);
  if (!raw) return null;
  const escaped = raw.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return { $regex: '^' + escaped };
};

// Hai nhóm thông báo hiển thị trên chuông + trang thông báo.
// Không đổi dữ liệu đã lưu: chỉ suy ra nhóm từ tiền tố của type.
const NOTIFICATION_GROUPS = Object.freeze({
  ORDERS: 'orders',
  MESSAGES: 'messages',
});

const normalizeGroup = (value) => {
  const raw = safeText(value, 20).toLowerCase();
  if (raw === NOTIFICATION_GROUPS.ORDERS) return NOTIFICATION_GROUPS.ORDERS;
  if (raw === NOTIFICATION_GROUPS.MESSAGES) return NOTIFICATION_GROUPS.MESSAGES;
  return '';
};

const notificationGroupOf = (type) => {
  const raw = safeText(type, 60).toLowerCase();
  return raw.startsWith('chat') ? NOTIFICATION_GROUPS.MESSAGES : NOTIFICATION_GROUPS.ORDERS;
};

// type 'chat*' -> Tin nhắn, còn lại (order/return/stock/system...) -> Đơn hàng.
const buildGroupFilter = (group) => {
  const normalized = normalizeGroup(group);
  if (!normalized) return null;
  if (normalized === NOTIFICATION_GROUPS.MESSAGES) return { $regex: '^chat' };
  return { $not: { $regex: '^chat' } };
};

const buildScopeFilter = ({ type = '', group = '' } = {}) => {
  const conditions = [];
  const typeFilter = buildTypeFilter(type);
  if (typeFilter) conditions.push({ type: typeFilter });
  const groupFilter = buildGroupFilter(group);
  if (groupFilter) conditions.push({ type: groupFilter });
  if (!conditions.length) return {};
  if (conditions.length === 1) return conditions[0];
  return { $and: conditions };
};

const canRoleAccessSection = (role, section) => {
  const perms = getRoleSections()[role];
  if (!perms) return false;
  const cap = perms[section];
  return cap === '*' || (Array.isArray(cap) && cap.length > 0);
};

const shouldDedupe = async ({ userId, type, link }) => {
  if (!link) return false;
  const since = new Date(Date.now() - DEDUPE_WINDOW_MS);
  const existing = await Notification.findOne({
    user: userId,
    type,
    link,
    createdAt: { $gte: since },
  }).select('_id').lean();
  return Boolean(existing);
};

const pushRealtime = (userId, payload) => {
  try {
    const hub = require('../realtime/hub');
    hub.sendToUser(String(userId), 'notification', payload);
  } catch (error) {
    // realtime optional
  }
};

// Link hiển thị cho thông báo chat:
// - chat_reply (khách nhận) mở khung chat ngay trên trang chủ.
// - các chat* khác của nhân viên mở đúng hội thoại trong hộp thư admin.
// Chỉ đổi payload trả về, không sửa bản ghi đã lưu.
const payloadLink = (doc) => {
  const type = safeText(doc.type, 60).toLowerCase();
  const data = doc.data && typeof doc.data === 'object' ? doc.data : {};
  if (type === 'chat_reply') return '/?chat=open';
  if (type.startsWith('chat')) {
    const conversationId = safeText(data.conversationId, 80);
    if (conversationId) return '/admin/inbox?c=' + encodeURIComponent(conversationId);
  }
  return doc.link || '';
};

const toPayload = (doc) => ({
  id: String(doc._id),
  type: doc.type,
  title: doc.title,
  body: doc.body || '',
  link: payloadLink(doc),
  data: doc.data || {},
  readAt: doc.readAt || null,
  createdAt: doc.createdAt,
});

const notify = async ({ to, type, title, body = '', link = '', data = {}, dedupe = true }) => {
  try {
    const userId = String(to || '').trim();
    if (!userId) return null;
    const normalized = {
      type: safeText(type, 60) || 'system',
      title: safeText(title, 160) || 'Thông báo',
      body: safeText(body, 500),
      link: safeLink(link),
      data: data && typeof data === 'object' ? data : {},
    };
    if (dedupe && await shouldDedupe({ userId, type: normalized.type, link: normalized.link })) return null;

    const doc = await Notification.create({
      user: userId,
      ...normalized,
      readAt: null,
    });
    const payload = toPayload(doc);
    pushRealtime(userId, payload);
    return payload;
  } catch (error) {
    console.warn('[notification] notify failed:', error && error.message);
    return null;
  }
};

const notifyStaff = async ({ section, type, title, body = '', link = '', data = {} }) => {
  try {
    const roles = STAFF_ROLES.filter((role) => canRoleAccessSection(role, section));
    if (!roles.length) {
      console.warn(`[notification] notifyStaff: không có role nào có quyền "${section}" (type=${type})`);
      return [];
    }
    const users = await User.find({
      role: { $in: roles },
      status: 'active',
      // $ne: true để tài khoản cũ thiếu trường isDeleted vẫn nhận được thông báo.
      isDeleted: { $ne: true },
    }).select('_id role').lean();

    if (!users.length) {
      console.warn(`[notification] notifyStaff: không tìm thấy nhân sự nhận thông báo (section=${section}, type=${type})`);
      return [];
    }

    const results = await Promise.all(users.map((u) => notify({ to: u._id, type, title, body, link, data })));
    return results.filter(Boolean);
  } catch (error) {
    console.warn('[notification] notifyStaff failed:', error && error.message);
    return [];
  }
};

const listForUser = async ({ userId, cursor, unreadOnly = false, type = '', group = '', limit = 20 }) => {
  const filter = { user: userId };
  if (unreadOnly) filter.readAt = null;
  Object.assign(filter, buildScopeFilter({ type, group }));
  if (cursor) {
    const d = new Date(cursor);
    if (!Number.isNaN(d.getTime())) filter.createdAt = { $lt: d };
  }
  const rows = await Notification.find(filter).sort({ createdAt: -1, _id: -1 }).limit(limit + 1).lean();
  const hasMore = rows.length > limit;
  const items = (hasMore ? rows.slice(0, limit) : rows).map(toPayload);
  const nextCursor = hasMore && items.length ? items[items.length - 1].createdAt : null;
  return { items, nextCursor };
};

const countUnread = async (userId) => Notification.countDocuments({ user: userId, readAt: null });

const countUnreadGroups = async (userId) => {
  const [orders, messages] = await Promise.all([
    Notification.countDocuments({ user: userId, readAt: null, type: buildGroupFilter(NOTIFICATION_GROUPS.ORDERS) }),
    Notification.countDocuments({ user: userId, readAt: null, type: buildGroupFilter(NOTIFICATION_GROUPS.MESSAGES) }),
  ]);
  const safeOrders = Number(orders) || 0;
  const safeMessages = Number(messages) || 0;
  return { orders: safeOrders, messages: safeMessages, total: safeOrders + safeMessages };
};

const markRead = async ({ userId, id }) => {
  const doc = await Notification.findOneAndUpdate(
    { _id: id, user: userId, readAt: null },
    { $set: { readAt: new Date() } },
    { new: true },
  ).lean();
  return doc ? toPayload(doc) : null;
};

const markAllRead = async (userId, group = '') => {
  const filter = { user: userId, readAt: null };
  const groupFilter = buildGroupFilter(group);
  if (groupFilter) filter.type = groupFilter;
  const res = await Notification.updateMany(filter, { $set: { readAt: new Date() } });
  const counts = await countUnreadGroups(userId);
  return { modified: (res && (res.modifiedCount || res.nModified)) || 0, ...counts };
};

// Đánh dấu đã đọc các thông báo tin nhắn (chat) khi người dùng mở khung chat.
const markChatReadForUser = async (userId) => {
  const uid = String(userId || '').trim();
  if (!uid) return { modified: 0 };
  const res = await Notification.updateMany(
    { user: uid, readAt: null, type: { $regex: '^chat' } },
    { $set: { readAt: new Date() } },
  );
  return { modified: (res && (res.modifiedCount || res.nModified)) || 0 };
};

const deleteOneForUser = async ({ userId, id }) => {
  const safeId = safeObjectId(id);
  if (!safeId) return { deleted: 0, unreadCount: await countUnread(userId), invalidId: true };
  const res = await Notification.deleteOne({ _id: safeId, user: userId });
  const deleted = (res && (res.deletedCount || 0)) || 0;
  const unreadCount = await countUnread(userId);
  return { deleted, unreadCount };
};

const deleteManyForUser = async ({ userId, scope = 'all', type = '', group = '' }) => {
  const filter = { user: userId };
  if (scope === 'read') filter.readAt = { $ne: null };
  Object.assign(filter, buildScopeFilter({ type, group }));
  const res = await Notification.deleteMany(filter);
  const deleted = (res && (res.deletedCount || 0)) || 0;
  const unreadCount = await countUnread(userId);
  return { deleted, unreadCount };
};

module.exports = {
  NOTIFICATION_GROUPS,
  normalizeGroup,
  notificationGroupOf,
  notify,
  notifyStaff,
  listForUser,
  countUnread,
  countUnreadGroups,
  markRead,
  markAllRead,
  markChatReadForUser,
  deleteOneForUser,
  deleteManyForUser,
  toPayload,
};
