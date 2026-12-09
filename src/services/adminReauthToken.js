const crypto = require('crypto');
const jwt = require('jsonwebtoken');
const ErrorResponse = require('../utils/appError');

/**
 * Token ngắn hạn (2 phút) chứng minh admin vừa nhập đúng mật khẩu của chính mình.
 * Token được ký JWT và gắn với: admin đã xác thực + tài khoản đích + jti.
 * jti chỉ được dùng MỘT lần; danh sách đã dùng giữ trong bộ nhớ tiến trình
 * (cùng giới hạn với rate limiter MemoryStore khi chạy nhiều instance).
 */
const PURPOSE = 'admin-password-verify';
const ISSUER = 'abmt-shop';
const AUDIENCE = 'abmt-shop-client';
const TTL_SECONDS = 120;
const TOKEN_COOKIE = 'adminReauthToken';
const MAX_TRACKED = 5000;

const usedTokens = new Map(); // jti -> thời điểm hết hạn (ms)

const getSecret = () => {
  const secret = process.env.JWT_SECRET;
  if (!secret) throw new Error('Thiếu JWT_SECRET trong biến môi trường');
  return secret;
};

const pruneUsedTokens = (now = Date.now()) => {
  for (const [jti, expiresAt] of usedTokens) {
    if (expiresAt <= now) usedTokens.delete(jti);
  }
  // Chặn phình bộ nhớ nếu có rất nhiều xác thực trong thời gian ngắn.
  while (usedTokens.size > MAX_TRACKED) {
    usedTokens.delete(usedTokens.keys().next().value);
  }
};

const cookieOptions = () => ({
  httpOnly: true,
  secure: process.env.NODE_ENV === 'production',
  sameSite: 'strict',
  path: '/api/admin',
  maxAge: TTL_SECONDS * 1000,
});

const issueAdminReauthToken = ({ adminId, targetUserId }) => {
  pruneUsedTokens();
  const jti = crypto.randomBytes(16).toString('hex');
  const token = jwt.sign(
    {
      sub: String(adminId),
      target: String(targetUserId),
      purpose: PURPOSE,
      jti,
    },
    getSecret(),
    { expiresIn: TTL_SECONDS, issuer: ISSUER, audience: AUDIENCE },
  );
  return { token, jti, expiresIn: TTL_SECONDS };
};

const consumeAdminReauthToken = ({ token, adminId, targetUserId }) => {
  if (!token) {
    throw new ErrorResponse('Vui lòng xác thực lại mật khẩu quản trị', 403);
  }

  let payload;
  try {
    payload = jwt.verify(token, getSecret(), { issuer: ISSUER, audience: AUDIENCE });
  } catch (error) {
    throw new ErrorResponse('Phiên xác thực đã hết hạn, vui lòng xác thực lại', 403);
  }

  if (
    payload.purpose !== PURPOSE ||
    String(payload.sub) !== String(adminId) ||
    String(payload.target) !== String(targetUserId) ||
    !payload.jti
  ) {
    throw new ErrorResponse('Phiên xác thực không hợp lệ, vui lòng xác thực lại', 403);
  }

  pruneUsedTokens();
  if (usedTokens.has(payload.jti)) {
    throw new ErrorResponse('Phiên xác thực đã được sử dụng, vui lòng xác thực lại', 403);
  }

  // Đánh dấu đã dùng ngay trước khi thao tác để không thể phát lại.
  const expiresAt = payload.exp ? payload.exp * 1000 : Date.now() + TTL_SECONDS * 1000;
  usedTokens.set(payload.jti, expiresAt);
  return true;
};

module.exports = {
  TOKEN_COOKIE,
  TTL_SECONDS,
  cookieOptions,
  issueAdminReauthToken,
  consumeAdminReauthToken,
};
