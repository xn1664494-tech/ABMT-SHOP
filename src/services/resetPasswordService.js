const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const User = require('../model/User');
const ErrorResponse = require('../utils/appError');
const { BCRYPT_ROUNDS } = require('./authService');
const mailService = require('./mailService');
const { resolveResetMode, canIssueEmailToken, MODE_EMAIL, MODE_VERIFY } = require('./resetPasswordMode');

const DEFAULT_TTL_MS = 15 * 60 * 1000;
const DEFAULT_VERIFY_TTL_MS = 10 * 60 * 1000;
const TOKEN_BYTES = 32;

const resetTtlMs = () => {
  const value = Number(process.env.RESET_PASSWORD_TTL_MS);
  return Number.isFinite(value) && value > 0 ? value : DEFAULT_TTL_MS;
};

const verifyResetTtlMs = () => {
  const value = Number(process.env.PASSWORD_RESET_VERIFY_TTL_MS);
  return Number.isFinite(value) && value > 0 ? value : DEFAULT_VERIFY_TTL_MS;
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
 * Yêu cầu đặt lại mật khẩu.
 * Luôn trả về cùng một kết quả cho email hợp lệ để tránh dò tài khoản.
 * Trả token thô cho controller (chỉ để dev/test; production bỏ qua).
 */
const requestPasswordReset = async ({ email }) => {
  // Chế độ verify không phát token qua email.
  if (resolveResetMode() !== MODE_EMAIL) {
    return null;
  }

  // Production thiếu SMTP: fail-closed (không phát token) để tránh tự bật
  // luồng yếu hơn; chỉ log cảnh báo kỹ thuật, không log email/token.
  if (!canIssueEmailToken()) {
    console.warn(
      '[forgot-password] SMTP chưa cấu hình đầy đủ; không phát token đặt lại mật khẩu',
    );
    return null;
  }

  const normalizedEmail = String(email).trim().toLowerCase();

  const user = await User.findOne({
    email: normalizedEmail,
    isDeleted: false,
    status: 'active',
  });

  if (!user) {
    return null;
  }

  const { resetToken, expiresAt } = await issueResetToken(user, resetTtlMs());

  const delivery = await mailService.sendPasswordResetEmail({
    to: user.email,
    name: user.name,
    token: resetToken,
    expiresAt,
  });

  // Không log token/hash/email.
  console.info('[forgot-password] reset token issued');
  return { resetToken, expiresAt, delivered: delivery.sent };
};

/**
 * P9 verify mode: xác minh email + số điện thoại đã xác thực của cùng tài khoản.
 * Luôn trả null cho mọi trường hợp không khớp để controller phản hồi trung tính.
 */
const requestPasswordResetVerify = async ({ email, phone }) => {
  if (resolveResetMode() !== MODE_VERIFY) {
    return null;
  }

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
  requestPasswordResetVerify,
  findValidResetUser,
  resetPassword,
  hashToken,
  resetTtlMs,
  verifyResetTtlMs,
  normalizePhone,
};
