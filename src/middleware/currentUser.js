const mongoose = require('mongoose');
const User = require('../model/User');
const { verifyToken } = require('../services/tokenService');
const { STAFF_ROLES } = require('../config/permissions');
const notificationService = require('../services/notificationService');

const STATIC_PATH_RE = /\.(?:css|js|mjs|map|png|jpe?g|gif|svg|webp|avif|ico|woff2?|ttf|otf|eot|mp4|webm|pdf|txt|xml|json)$/i;

/** Chỉ đếm thông báo cho request render trang HTML, bỏ qua /api, /health và file tĩnh. */
const shouldLoadUnread = (req) => {
  const method = String(req.method || '').toUpperCase();
  if (method !== 'GET' && method !== 'HEAD') return false;
  const pathName = String(req.path || req.originalUrl || '');
  if (pathName.startsWith('/api') || pathName.startsWith('/health')) return false;
  return !STATIC_PATH_RE.test(pathName);
};

const loadUnreadCount = async (userId) => {
  try {
    // Unit test view chạy không kết nối DB: trả 0 thay vì để Mongoose buffer 10s.
    if (mongoose.connection.readyState !== 1) return 0;
    const count = await notificationService.countUnread(userId);
    return Number.isFinite(Number(count)) ? Number(count) : 0;
  } catch (error) {
    return 0;
  }
};

/**
 * Middleware nhẹ: gán res.locals.currentUser cho các view trang (không chặn, không lỗi).
 * - Có accessToken hợp lệ: res.locals.currentUser = { id, name, role }
 * - Không có / token sai / hết hạn: res.locals.currentUser = null
 * - Kèm res.locals.notifUnread để render số chưa đọc ngay từ server.
 */
function currentUser(req, res, next) {
  // Dùng cho header: biết đường dẫn hiện tại và nhóm role nhân sự (STAFF_ROLES).
  res.locals.currentPath = req.originalUrl || '/';
  res.locals.staffRoles = STAFF_ROLES;
  res.locals.notifUnread = 0;

  try {
    const token = req.cookies ? req.cookies.accessToken : undefined;
    if (!token) {
      res.locals.currentUser = null;
      return next();
    }

    let payload;
    try {
      payload = verifyToken(token);
    } catch (error) {
      res.locals.currentUser = null;
      return next();
    }

    if (!payload || payload.type === 'refresh') {
      res.locals.currentUser = null;
      return next();
    }

    // Lấy tên từ DB (như authenticate làm) nhưng không ném lỗi nếu thất bại
    User.findById(payload.sub)
      .select('name email role isDeleted status tokenVersion')
      .lean()
      .then(async (user) => {
        if (
          !user ||
          user.isDeleted ||
          user.status !== 'active' ||
          Number(payload.ver || 0) !== Number(user.tokenVersion || 0)
        ) {
          res.locals.currentUser = null;
        } else {
          res.locals.currentUser = {
            id: String(user._id || user.id),
            name: user.name || '',
            email: user.email || '',
            role: user.role,
          };
          if (shouldLoadUnread(req)) {
            res.locals.notifUnread = await loadUnreadCount(user._id || user.id);
          }
        }
        next();
      })
      .catch(() => {
        res.locals.currentUser = null;
        next();
      });
  } catch (error) {
    res.locals.currentUser = null;
    next();
  }
}

module.exports = { currentUser };
