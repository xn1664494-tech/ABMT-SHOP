const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const User = require('../model/User');
const ErrorResponse = require('../utils/appError');
const { BCRYPT_ROUNDS } = require('./authService');

const DEFAULT_GRANT_TTL_MS = 10 * 60 * 1000;
const TOKEN_BYTES = 32;

const verifyResetTtlMs = () => {
  const value = Number(process.env.PASSWORD_RESET_VERIFY_TTL_MS);
  return Number.isFinite(value) && value > 0 ? value : DEFAULT_GRANT_TTL_MS;
};

const hashToken = (token) => crypto.createHash('sha256').update(String(token)).digest('hex');

/** Chuẩn hoá số điện thoại Việt Nam: bỏ khoảng trắng/gạch, +84/84 → 0. */
const normalizePhone = (value) => {
  let digits = String(value === null || value === undefined ? '' : value).replace(/[\s-]/g, '');
  if (digits.startsWith('+')) {
    digits = digits.slice(1);
  }
  if (digits.startsWith('84')) {
    digits = '0' + digits.slice(2);
  }
  return digits;
};

/** Tạo token mới và ghi đè token cũ của user (một token hiệu lực tại một thời điểm). */
const issueResetToken = async (user, ttlMs) => {
  const resetToken = crypto.randomBytes(TOKEN_BYTES).toString('hex');
  const expiresAt = new Date(Date.now() + ttlMs);

  await User.updateOne(
    { _id: user._id },
    {
      $set: {
        resetPasswordTokenHash: hashToken(resetToken),
        resetPasswordExpires: expiresAt,
      },
    },
  );

  return { resetToken, expiresAt };
};

/**
 * P9: xác minh email + số điện thoại đã xác thực của cùng tài khoản.
 * Luôn trả null cho mọi trường hợp không khớp để controller phản hồi trung tính.
 */
const requestPasswordReset = async ({ email, phone }) => {
  const normalizedEmail = String(email || '').trim().toLowerCase();
  const normalizedPhone = normalizePhone(phone);

  if (!normalizedEmail || !normalizedPhone) {
    return null;
  }

  const user = await User.findOne({
    email: normalizedEmail,
    isDeleted: false,
    status: 'active',
  });

  if (!user || user.phoneVerified !== true || !user.phone) {
    return null;
  }

  if (normalizePhone(user.phone) !== normalizedPhone) {
    return null;
  }

  const { resetToken, expiresAt } = await issueResetToken(user, verifyResetTtlMs());

  console.info('[forgot-password] verify token issued');
  return { resetToken, expiresAt };
};

/**
 * Kiểm tra token còn hiệu lực để hiển thị form (không tiêu thụ token).
 * Trả user rút gọn hoặc null.
 */
const findValidResetUser = async ({ token }) => {
  if (!token || !/^[a-f0-9]{64}$/.test(String(token))) {
    return null;
  }

  return User.findOne({
    resetPasswordTokenHash: hashToken(token),
    resetPasswordExpires: { $gt: new Date() },
    isDeleted: false,
    status: 'active',
  });
};

/**
 * Đặt lại mật khẩu bằng token một lần.
 * Cập nhật nguyên tử: token đúng + chưa hết hạn + user active thì mới đổi.
 * Tăng tokenVersion để thu hồi mọi access/refresh token cũ.
 */
const resetPassword = async ({ token, newPassword }) => {
  const tokenHash = hashToken(token);
  const passwordHash = await bcrypt.hash(newPassword, BCRYPT_ROUNDS);

  const user = await User.findOneAndUpdate(
    {
      resetPasswordTokenHash: tokenHash,
      resetPasswordExpires: { $gt: new Date() },
      isDeleted: false,
      status: 'active',
    },
    {
      $set: { password: passwordHash },
      $unset: { resetPasswordTokenHash: 1, resetPasswordExpires: 1 },
      $inc: { tokenVersion: 1 },
    },
    { returnDocument: 'after' },
  );

  if (!user) {
    throw new ErrorResponse('Token đặt lại mật khẩu không hợp lệ hoặc đã hết hạn', 400);
  }

  console.info('[reset-password] password changed');
  return true;
};

module.exports = {
  requestPasswordReset,
  findValidResetUser,
  resetPassword,
  hashToken,
  verifyResetTtlMs,
  normalizePhone,
};
