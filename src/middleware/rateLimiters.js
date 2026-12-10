const rateLimit = require('express-rate-limit');

const { ipKeyGenerator } = rateLimit;

const windowMs = Number(process.env.AUTH_RATE_LIMIT_WINDOW_MS) || 15 * 60 * 1000;
const limit = Number(process.env.AUTH_RATE_LIMIT_MAX) || 20;

/**
 * Giới hạn request cho các endpoint xác thực nhạy cảm.
 * Trả 429 với format thống nhất khi vượt ngưỡng.
 *
 * LIMITATION: express-rate-limit đang dùng MemoryStore mặc định. Bộ đếm chỉ
 * có hiệu lực trong một process/node; khi chạy nhiều instance hoặc restart,
 * giới hạn không được chia sẻ. Đây KHÔNG PHẢI distributed rate limiting.
 * Cần store dùng chung (Redis/Mongo) khi deploy multi-instance — T7-1-3.
 */
const authLimiter = rateLimit({
  windowMs,
  limit,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  handler: (req, res) =>
    res.status(429).json({
      success: false,
      error: 'Qua nhieu yeu cau, vui long thu lai sau',
    }),
});

/**
 * P9: giới hạn xác minh quên mật khẩu theo cặp IP + email.
 * Chỉ đếm các lần xác minh thất bại (response >= 400), mặc định 5 lần / 15 phút
 * để chặn dò tài khoản. Dùng MemoryStore như authLimiter (xem LIMITATION trên).
 */
const forgotWindowMs =
  Number(process.env.FORGOT_PASSWORD_RATE_LIMIT_WINDOW_MS) || 15 * 60 * 1000;
const forgotLimit = Number(process.env.FORGOT_PASSWORD_RATE_LIMIT_MAX) || 5;

const forgotPasswordLimiter = rateLimit({
  windowMs: forgotWindowMs,
  limit: forgotLimit,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  skipSuccessfulRequests: true,
  keyGenerator: (req) => {
    const email =
      req.body && typeof req.body.email === 'string'
        ? req.body.email.trim().toLowerCase()
        : '';
    return `${ipKeyGenerator(req.ip)}|${email}`;
  },
  handler: (req, res) =>
    res.status(429).json({
      success: false,
      error: 'Bạn đã xác minh sai quá nhiều lần, vui lòng thử lại sau ít phút.',
    }),
});

/**
 * Giới hạn upload ảnh bằng chứng hoàn trả. Tách ngưỡng riêng để một khách
 * upload nhiều ảnh không đụng giới hạn đăng nhập.
 */
const returnImageWindowMs = Number(process.env.RETURN_IMAGE_RATE_LIMIT_WINDOW_MS) || 60 * 1000;
const returnImageLimit = Number(process.env.RETURN_IMAGE_RATE_LIMIT_MAX) || 30;

const returnImageLimiter = rateLimit({
  windowMs: returnImageWindowMs,
  limit: returnImageLimit,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  handler: (req, res) =>
    res.status(429).json({
      success: false,
      error: 'Bạn tải ảnh quá nhanh, vui lòng thử lại sau',
    }),
});

/**
 * Giới hạn nhập lại mật khẩu quản trị: 5 lần sai / 15 phút cho mỗi admin + IP.
 * Chỉ đếm các lần thất bại (skipSuccessfulRequests) để không chặn thao tác đúng.
 * Dùng MemoryStore như authLimiter (xem LIMITATION ở trên).
 */
const adminPasswordWindowMs =
  Number(process.env.ADMIN_PASSWORD_RATE_LIMIT_WINDOW_MS) || 15 * 60 * 1000;
const adminPasswordLimit = Number(process.env.ADMIN_PASSWORD_RATE_LIMIT_MAX) || 5;

const adminPasswordLimiter = rateLimit({
  windowMs: adminPasswordWindowMs,
  limit: adminPasswordLimit,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  skipSuccessfulRequests: true,
  keyGenerator: (req) => {
    const userId = req.user ? String(req.user._id || req.user.id || '') : 'anon';
    return `${userId}|${ipKeyGenerator(req.ip)}`;
  },
  handler: (req, res) =>
    res.status(429).json({
      success: false,
      error: 'Bạn đã nhập sai mật khẩu quá nhiều lần, vui lòng thử lại sau 15 phút.',
    }),
});

module.exports = {
  authLimiter,
  forgotPasswordLimiter,
  returnImageLimiter,
  adminPasswordLimiter,
};


/**
 * Gi?i h?n g?i y?u c?u m? kh?a theo IP + email.
 */
const unlockRequestLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 5,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  keyGenerator: (req) => {
    const email = req.body && typeof req.body.email === 'string' ? req.body.email.trim().toLowerCase() : (req.query && req.query.email ? String(req.query.email).trim().toLowerCase() : '');
    return ipKeyGenerator(req.ip) + ':' + email;
  },
  handler: (req, res) =>
    res.status(429).json({
      success: false,
      error: 'B?n g?i y?u c?u qu? nhi?u l?n, vui l?ng th? l?i sau.',
    }),
});
