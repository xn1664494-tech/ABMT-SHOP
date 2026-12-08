'use strict';

/**
 * Dịch vụ gửi email cho luồng đặt lại mật khẩu (P9).
 *
 * - Production: dùng SMTP thật qua nodemailer, cấu hình bằng biến môi trường.
 * - Test: dùng jsonTransport (không gửi ra ngoài) và lưu thư vào outbox để
 *   test kiểm tra nội dung.
 * - Không bao giờ ghi log token/URL đặt lại mật khẩu.
 */

const nodemailer = require('nodemailer');

const DEFAULT_APP_ORIGIN = 'http://localhost:3000';
const DEFAULT_FROM = 'ABMT Shop <no-reply@abmt.local>';

const outbox = [];

const readSmtpConfig = () => {
  const host = String(process.env.SMTP_HOST || '').trim();
  const rawPort = Number(process.env.SMTP_PORT);
  const port = Number.isFinite(rawPort) && rawPort > 0 ? rawPort : 587;
  const secure =
    String(process.env.SMTP_SECURE || '').trim().toLowerCase() === 'true' || port === 465;
  const user = String(process.env.SMTP_USER || '').trim();
  const pass = String(process.env.SMTP_PASS || '');
  const from = String(process.env.MAIL_FROM || '').trim();

  return { host, port, secure, user, pass, from };
};

/** Cấu hình SMTP được xem là đầy đủ khi có host, cổng, tài khoản và người gửi. */
const isSmtpConfigured = () => {
  const config = readSmtpConfig();
  return Boolean(config.host && config.port && config.user && config.pass && config.from);
};

const buildResetUrl = (token) => {
  const origin = String(process.env.APP_ORIGIN || DEFAULT_APP_ORIGIN)
    .split(',')[0]
    .trim()
    .replace(/\/+$/, '');
  return `${origin}/reset-password?token=${encodeURIComponent(String(token))}`;
};

const escapeHtml = (value) =>
  String(value === null || value === undefined ? '' : value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');

const renderText = ({ name, resetUrl, minutes }) => {
  const greeting = name ? `Xin chào ${name},` : 'Xin chào,';
  return [
    greeting,
    '',
    'Chúng tôi nhận được yêu cầu đặt lại mật khẩu cho tài khoản ABMT Shop của bạn.',
    `Vui lòng mở liên kết sau để đặt mật khẩu mới (hết hạn sau ${minutes} phút):`,
    resetUrl,
    '',
    'Liên kết chỉ sử dụng được một lần. Nếu bạn không yêu cầu đặt lại mật khẩu, hãy bỏ qua email này; mật khẩu hiện tại vẫn được giữ nguyên.',
    '',
    'Trân trọng,',
    'ABMT Shop',
  ].join('\n');
};

const renderHtml = ({ name, resetUrl, minutes }) => {
  const greeting = name ? `Xin chào ${escapeHtml(name)},` : 'Xin chào,';
  const safeUrl = escapeHtml(resetUrl);
  return `<!DOCTYPE html>
<html lang="vi">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Đặt lại mật khẩu ABMT Shop</title>
</head>
<body style="margin:0;padding:0;background:#FDFCF9;color:#2A2F36;font-family:'Segoe UI',Roboto,Arial,sans-serif;">
  <div style="max-width:560px;margin:0 auto;padding:32px 16px;">
    <div style="background:#FFFEFC;border:1px solid #EFEBE3;border-radius:24px;padding:32px;">
      <h1 style="margin:0 0 16px;font-size:22px;line-height:1.4;color:#14181D;text-align:center;">Đặt lại mật khẩu</h1>
      <p style="margin:0 0 12px;font-size:14px;line-height:1.6;">${greeting}</p>
      <p style="margin:0 0 12px;font-size:14px;line-height:1.6;">Chúng tôi nhận được yêu cầu đặt lại mật khẩu cho tài khoản ABMT Shop của bạn.</p>
      <p style="margin:0 0 20px;font-size:14px;line-height:1.6;">Nhấn nút bên dưới để đặt mật khẩu mới. Liên kết hết hạn sau <strong>${minutes} phút</strong> và chỉ sử dụng được một lần.</p>
      <p style="margin:0 0 24px;text-align:center;">
        <a href="${safeUrl}" style="display:inline-block;padding:12px 24px;border-radius:999px;background:#4E7F6D;color:#FFFEFC;font-size:14px;font-weight:600;text-decoration:none;">Đặt lại mật khẩu</a>
      </p>
      <p style="margin:0 0 8px;font-size:12px;line-height:1.6;color:#6B7280;">Nếu nút không hoạt động, hãy sao chép liên kết sau vào trình duyệt:</p>
      <p style="margin:0 0 20px;font-size:12px;line-height:1.6;word-break:break-all;"><a href="${safeUrl}" style="color:#4E7F6D;">${safeUrl}</a></p>
      <p style="margin:0;font-size:12px;line-height:1.6;color:#6B7280;">Nếu bạn không yêu cầu đặt lại mật khẩu, hãy bỏ qua email này; mật khẩu hiện tại vẫn được giữ nguyên.</p>
    </div>
    <p style="margin:16px 0 0;text-align:center;font-size:12px;color:#6B7280;">ABMT Shop</p>
  </div>
</body>
</html>`;
};

let transporter = null;

const createTransporter = () => {
  if (process.env.NODE_ENV === 'test') {
    return nodemailer.createTransport({ jsonTransport: true });
  }

  const config = readSmtpConfig();
  if (!config.host) {
    return nodemailer.createTransport({ jsonTransport: true });
  }

  return nodemailer.createTransport({
    host: config.host,
    port: config.port,
    secure: config.secure,
    auth: config.user ? { user: config.user, pass: config.pass } : undefined,
    connectionTimeout: 10000,
    greetingTimeout: 10000,
    socketTimeout: 15000,
  });
};

const getTransporter = () => {
  if (!transporter) {
    transporter = createTransporter();
  }
  return transporter;
};

/** Chỉ dùng cho test: tạo lại transport sau khi đổi biến môi trường. */
const resetTransport = () => {
  transporter = null;
};

const getOutbox = () => outbox.slice();

const clearOutbox = () => {
  outbox.length = 0;
};

/**
 * Gửi email hướng dẫn đặt lại mật khẩu.
 * Trả { sent, reason } và không ném lỗi ra ngoài để phản hồi luôn trung tính.
 */
const sendPasswordResetEmail = async ({ to, name, token, expiresAt }) => {
  const minutes = Math.max(
    1,
    Math.round((new Date(expiresAt).getTime() - Date.now()) / 60000),
  );
  const resetUrl = buildResetUrl(token);
  const message = {
    from: readSmtpConfig().from || DEFAULT_FROM,
    to,
    subject: 'Đặt lại mật khẩu ABMT Shop',
    text: renderText({ name, resetUrl, minutes }),
    html: renderHtml({ name, resetUrl, minutes }),
  };

  if (process.env.NODE_ENV === 'test') {
    try {
      await getTransporter().sendMail(message);
    } catch (error) {
      return { sent: false, reason: 'send_failed' };
    }
    outbox.push({ ...message, resetUrl });
    return { sent: true, test: true };
  }

  if (!isSmtpConfigured()) {
    return { sent: false, reason: 'smtp_not_configured' };
  }

  try {
    await getTransporter().sendMail(message);
    return { sent: true };
  } catch (error) {
    // Chỉ log lỗi kỹ thuật, không log token/URL.
    // eslint-disable-next-line no-console
    console.error(
      '[mail] Không gửi được email đặt lại mật khẩu:',
      error && error.message ? error.message : 'unknown',
    );
    return { sent: false, reason: 'send_failed' };
  }
};

module.exports = {
  isSmtpConfigured,
  buildResetUrl,
  sendPasswordResetEmail,
  getOutbox,
  clearOutbox,
  resetTransport,
};
