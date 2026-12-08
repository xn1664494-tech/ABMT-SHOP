'use strict';

/**
 * P9: chọn chế độ đặt lại mật khẩu.
 *
 * - `email`: gửi liên kết qua SMTP (mặc định khi SMTP đầy đủ).
 * - `verify`: xác minh email + số điện thoại đã xác thực (demo-only).
 *
 * Thứ tự ưu tiên:
 * 1. `PASSWORD_RESET_MODE` hợp lệ được tôn trọng.
 * 2. Không đặt: SMTP đầy đủ → `email`, ngược lại → `verify`.
 * 3. Production thiếu SMTP: vẫn trả `email` nhưng KHÔNG phát token
 *    (fail-closed, tránh tự bật luồng verify yếu hơn).
 */

const mailService = require('./mailService');

const MODE_EMAIL = 'email';
const MODE_VERIFY = 'verify';

const configuredMode = () => String(process.env.PASSWORD_RESET_MODE || '').trim().toLowerCase();

const resolveResetMode = () => {
  const configured = configuredMode();
  if (configured === MODE_EMAIL || configured === MODE_VERIFY) {
    return configured;
  }

  if (mailService.isSmtpConfigured()) {
    return MODE_EMAIL;
  }

  return process.env.NODE_ENV === 'production' ? MODE_EMAIL : MODE_VERIFY;
};

/**
 * Production chỉ phát token email khi SMTP thực sự đầy đủ.
 * Dev/test vẫn phát để dùng outbox/transport giả.
 */
const canIssueEmailToken = () => {
  if (process.env.NODE_ENV === 'production') {
    return mailService.isSmtpConfigured();
  }
  return true;
};

const isVerifyMode = () => resolveResetMode() === MODE_VERIFY;

module.exports = {
  MODE_EMAIL,
  MODE_VERIFY,
  resolveResetMode,
  canIssueEmailToken,
  isVerifyMode,
};
