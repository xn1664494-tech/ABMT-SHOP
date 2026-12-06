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

const notify = async ({ to, type, title, body = '', link = '', data = {} }) => {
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
    if (await shouldDedupe({ userId, type: normalized.type, link: normalized.link })) return null;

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
  if (type) filter.type = type;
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

module.exports = {
  notify,
  notifyStaff,
  listForUser,
  countUnread,
  markRead,
  markAllRead,
  toPayload,
};
