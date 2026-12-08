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

const toPayload = (doc) => ({
  id: String(doc._id),
  type: doc.type,
  title: doc.title,
  body: doc.body || '',
  link: doc.link || '',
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

const listForUser = async ({ userId, cursor, unreadOnly = false, type = '', limit = 20 }) => {
  const filter = { user: userId };
  if (unreadOnly) filter.readAt = null;
  const typeFilter = buildTypeFilter(type);
  if (typeFilter) filter.type = typeFilter;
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

const markRead = async ({ userId, id }) => {
  const doc = await Notification.findOneAndUpdate(
    { _id: id, user: userId, readAt: null },
    { $set: { readAt: new Date() } },
    { new: true },
  ).lean();
  return doc ? toPayload(doc) : null;
};

const markAllRead = async (userId) => {
  const res = await Notification.updateMany({ user: userId, readAt: null }, { $set: { readAt: new Date() } });
  return { modified: (res && (res.modifiedCount || res.nModified)) || 0 };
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

const deleteManyForUser = async ({ userId, scope = 'all', type = '' }) => {
  const filter = { user: userId };
  if (scope === 'read') filter.readAt = { $ne: null };
  const typeFilter = buildTypeFilter(type);
  if (typeFilter) filter.type = typeFilter;
  const res = await Notification.deleteMany(filter);
  const deleted = (res && (res.deletedCount || 0)) || 0;
  const unreadCount = await countUnread(userId);
  return { deleted, unreadCount };
};

module.exports = {
  notify,
  notifyStaff,
  listForUser,
  countUnread,
  markRead,
  markAllRead,
  markChatReadForUser,
  deleteOneForUser,
  deleteManyForUser,
  toPayload,
};
