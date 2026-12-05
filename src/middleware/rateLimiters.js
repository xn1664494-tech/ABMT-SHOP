const rateLimit = require('express-rate-limit');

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

module.exports = { authLimiter, returnImageLimiter };
