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
 * P9: giới hạn yêu cầu quên mật khẩu theo cặp IP + email.
 * Mặc định 5 lần / 15 phút để chặn dò tài khoản và spam email.
 * Dùng MemoryStore như authLimiter (xem LIMITATION phía trên).
 */
const forgotWindowMs =
  Number(process.env.FORGOT_PASSWORD_RATE_LIMIT_WINDOW_MS) || 15 * 60 * 1000;
const forgotLimit = Number(process.env.FORGOT_PASSWORD_RATE_LIMIT_MAX) || 5;

const forgotPasswordLimiter = rateLimit({
  windowMs: forgotWindowMs,
  limit: forgotLimit,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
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
      error: 'Bạn đã yêu cầu quá nhiều lần, vui lòng thử lại sau ít phút.',
    }),
});

/**
 * P9 verify mode: chỉ đếm các lần xác minh thất bại (response >= 400).
 * Mặc định 5 lần sai / 15 phút theo cặp IP + email.
 */
const verifyWindowMs =
  Number(process.env.VERIFY_PASSWORD_RESET_RATE_LIMIT_WINDOW_MS) || 15 * 60 * 1000;
const verifyLimit = Number(process.env.VERIFY_PASSWORD_RESET_RATE_LIMIT_MAX) || 5;

const verifyPasswordResetLimiter = rateLimit({
  windowMs: verifyWindowMs,
  limit: verifyLimit,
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

module.exports = {
  authLimiter,
  forgotPasswordLimiter,
  verifyPasswordResetLimiter,
  returnImageLimiter,
};
