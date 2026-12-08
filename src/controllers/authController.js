const asyncHandler = require('../utils/asyncHandler');
const { registerUser, loginUser, refreshSession, logoutSession } = require('../services/authService');
const {
  setAuthCookies,
  clearAuthCookies,
  REFRESH_COOKIE,
} = require('../services/tokenService');
const {
  readVault,
  saveAccount,
  removeAccount,
  clearVault,
} = require('../services/accountVault');
const {
  requestPasswordReset,
  requestPasswordResetVerify,
  resetPassword: resetPasswordWithToken,
} = require('../services/resetPasswordService');
const CartService = require('../services/CartService');
const ErrorResponse = require('../utils/appError');

const RESET_GRANT_COOKIE = 'resetGrant';

const resetGrantCookieOptions = (expiresAt) => ({
  httpOnly: true,
  secure: process.env.NODE_ENV === 'production',
  sameSite: 'lax',
  path: '/',
  maxAge: Math.max(0, new Date(expiresAt).getTime() - Date.now()),
});

const setResetGrantCookie = (res, token, expiresAt) => {
  res.cookie(RESET_GRANT_COOKIE, token, resetGrantCookieOptions(expiresAt));
};

const clearResetGrantCookie = (res) => {
  res.clearCookie(RESET_GRANT_COOKIE, { path: '/' });
};

/**
 * POST /api/auth/register
 * Body: { name, email, password }
 */
const register = asyncHandler(async (req, res) => {
  const { name, email, password } = req.body;
  const user = await registerUser({ name, email, password });

  return res.status(201).json({
    success: true,
    message: 'Dang ky tai khoan thanh cong',
    data: { user },
  });
});

/**
 * POST /api/auth/login
 * Body: { email, password }
 * Token được gắn vào cookie HttpOnly, không trả trong body.
 */
const login = asyncHandler(async (req, res) => {
  const { email, password } = req.body;
  const { user, accessToken, refreshToken } = await loginUser({ email, password });

  setAuthCookies(res, accessToken, refreshToken);
  // Lưu vào vault: access cookie vẫn là của account cũ nên activeIdFromRequest
  // trỏ vào account cũ; saveAccount chỉ thêm mới, không xóa account đang dùng.
  saveAccount(req, res, user, refreshToken);

  // Gộp giỏ khách (cookie cartId) vào giỏ của user ngay sau khi đăng nhập.
  // loginUser trả public user (có id, không có _id) nên lấy cả hai dạng.
  // Helper tự clear cookie cartId khi gộp/xử lý xong; thất bại chỉ log message,
  // không làm đăng nhập hợp lệ bị lỗi và không báo merge thành công.
  try {
    await CartService.resolveCartForRequest({
      userId: user._id || user.id,
      cartId: req.cookies && req.cookies.cartId,
      res,
      mergeOnConflict: 'clamp',
    });
  } catch (error) {
    console.warn(
      '[auth/login] cart merge skipped:',
      (error && error.message) || 'unknown error',
    );
  }

  // next chỉ được dùng cho đường dẫn nội bộ an toàn.
  const { isSafeNext } = require('../routes/pages/_helpers');
  const requestedNext = (req.query && req.query.next) || (req.body && req.body.next);
  const next = isSafeNext(requestedNext) ? requestedNext : '';

  return res.status(200).json({
    success: true,
    message: 'Dang nhap thanh cong',
    data: { user, next },
  });
});

/**
 * POST /api/auth/refresh
 * Dùng refresh token trong cookie để cấp cặp token mới (rotation).
 */
const refresh = asyncHandler(async (req, res) => {
  const currentRefreshToken = req.cookies ? req.cookies[REFRESH_COOKIE] : undefined;
  const { user, accessToken, refreshToken } = await refreshSession(currentRefreshToken);

  setAuthCookies(res, accessToken, refreshToken);
  saveAccount(req, res, user, refreshToken);

  return res.status(200).json({
    success: true,
    message: 'Lam moi phien dang nhap thanh cong',
    data: { user },
  });
});

/**
 * POST /api/auth/logout
 * Thu hồi refresh token hiện tại và xóa toàn bộ cookie xác thực.
 * Chỉ xóa tài khoản hiện tại khỏi vault (các tài khoản khác vẫn dùng được).
 */
const logout = asyncHandler(async (req, res) => {
  const currentRefreshToken = req.cookies ? req.cookies[REFRESH_COOKIE] : undefined;
  await logoutSession(currentRefreshToken);

  let currentUserId = '';
  if (currentRefreshToken) {
    const { verifyToken } = require('../services/tokenService');
    try {
      const payload = verifyToken(currentRefreshToken);
      if (payload && payload.sub) currentUserId = String(payload.sub);
    } catch (error) {
      // Token hỏng: vẫn xóa cookie như cũ.
    }
  }
  if (currentUserId) removeAccount(req, res, currentUserId);

  clearAuthCookies(res);

  return res.status(200).json({
    success: true,
    message: 'Dang xuat thanh cong',
  });
});

/**
 * GET /api/auth/accounts - Danh sách tài khoản đã lưu (không kèm token).
 */
const listAccounts = asyncHandler(async (req, res) => {
  const { verifyToken } = require('../services/tokenService');
  const cookies = req.cookies || {};
  let activeId = '';
  for (const name of ['accessToken', REFRESH_COOKIE]) {
    try {
      const payload = verifyToken(cookies[name]);
      if (payload && payload.sub) {
        activeId = String(payload.sub);
        break;
      }
    } catch (error) {
      // thử cookie còn lại
    }
  }

  const { ROLE_LABELS } = require('../config/permissions');
  const accounts = readVault(req).map((account) => ({
    id: account.id,
    name: account.name,
    email: account.email,
    role: account.role,
    roleLabel: ROLE_LABELS[account.role] || account.role || '',
    isActive: account.id === activeId,
  }));

  return res.status(200).json({ success: true, data: { accounts } });
});

/**
 * POST /api/auth/switch - Đổi sang tài khoản khác trong vault.
 */
const switchAccount = asyncHandler(async (req, res) => {
  const userId = String((req.body && req.body.userId) || '');
  if (!userId) {
    throw new ErrorResponse('Thieu userId', 400);
  }

  const accounts = readVault(req);
  const target = accounts.find((item) => item.id === userId);
  if (!target) {
    throw new ErrorResponse('Tai khoan khong ton tai trong vault', 404);
  }

  let session;
  try {
    session = await refreshSession(target.refreshToken);
  } catch (error) {
    removeAccount(req, res, userId);
    return res.status(401).json({
      success: false,
      code: 'ACCOUNT_SESSION_EXPIRED',
      error: 'Phien cua tai khoan da het han',
    });
  }

  setAuthCookies(res, session.accessToken, session.refreshToken);
  saveAccount(req, res, session.user, session.refreshToken);

  return res.status(200).json({
    success: true,
    message: 'Chuyen tai khoan thanh cong',
    data: { user: session.user },
  });
});

/**
 * POST /api/auth/accounts/add - Xác thực bằng mật khẩu và thêm vào vault, rồi chuyển sang tài khoản đó.
 * Không impersonate: bắt buộc có mật khẩu đúng.
 */
const addAccount = asyncHandler(async (req, res) => {
  const { email, password } = req.body;
  const { user, accessToken, refreshToken } = await loginUser({ email, password });

  try {
    saveAccount(req, res, user, refreshToken, { rejectIfFull: true });
  } catch (error) {
    if (error && error.code === 'ACCOUNT_VAULT_FULL') {
      return res.status(409).json({
        success: false,
        code: 'ACCOUNT_VAULT_FULL',
        error: error.message,
      });
    }
    throw error;
  }

  setAuthCookies(res, accessToken, refreshToken);
  // Cập nhật lại entry trong vault với refresh token mới nhất đã set cookie.
  saveAccount(req, res, user, refreshToken);

  try {
    await CartService.resolveCartForRequest({
      userId: user._id || user.id,
      cartId: req.cookies && req.cookies.cartId,
      res,
      mergeOnConflict: 'clamp',
    });
  } catch (error) {
    console.warn('[auth/accounts/add] cart merge skipped:', (error && error.message) || 'unknown error');
  }

  return res.status(200).json({
    success: true,
    message: 'Them va chuyen tai khoan thanh cong',
    data: { user },
  });
});

/**
 * POST /api/auth/accounts/remove - Xóa một tài khoản khỏi vault.
 */
const removeSavedAccount = asyncHandler(async (req, res) => {
  const userId = String((req.body && req.body.userId) || '');
  if (!userId) {
    throw new ErrorResponse('Thieu userId', 400);
  }

  removeAccount(req, res, userId);
  return res.status(200).json({ success: true, message: 'Xoa tai khoan thanh cong' });
});

/**
 * POST /api/auth/logout-all - Thu hồi mọi tài khoản trong vault rồi xóa cookie.
 */
const logoutAll = asyncHandler(async (req, res) => {
  const accounts = readVault(req);
  await Promise.all(accounts.map((account) => logoutSession(account.refreshToken)));

  clearVault(res);
  clearAuthCookies(res);

  return res.status(200).json({
    success: true,
    message: 'Dang xuat tat ca tai khoan thanh cong',
  });
});

/**
 * POST /api/auth/forgot-password
 * Luôn trả 202 + message chung cho mọi email hợp lệ (chống enumeration).
 * Token chỉ nằm trong email, không bao giờ trả về trong response.
 */
const forgotPassword = asyncHandler(async (req, res) => {
  await requestPasswordReset({ email: req.body.email });

  return res.status(202).json({
    success: true,
    message: 'Nếu email tồn tại, chúng tôi đã gửi hướng dẫn đặt lại mật khẩu.',
  });
});

/**
 * POST /api/auth/forgot-password/verify
 * P9 verify mode: xác minh email + số điện thoại đã xác thực.
 * Mọi thất bại trả cùng một thông điệp trung tính; chỉ thành công mới cấp
 * grant ngắn hạn trong cookie HttpOnly (gắn với phiên trình duyệt).
 */
const verifyPasswordReset = asyncHandler(async (req, res) => {
  const result = await requestPasswordResetVerify({
    email: req.body.email,
    phone: req.body.phone,
  });

  if (!result) {
    return res.status(400).json({
      success: false,
      error:
        'Thông tin xác minh không chính xác hoặc tài khoản không đủ điều kiện đặt lại mật khẩu.',
    });
  }

  setResetGrantCookie(res, result.resetToken, result.expiresAt);

  return res.status(200).json({
    success: true,
    message: 'Xác minh thành công. Vui lòng đặt mật khẩu mới.',
  });
});

/**
 * POST /api/auth/reset-password
 * Body: { token?, newPassword }. Token lấy từ body (email mode) hoặc cookie
 * grant HttpOnly (verify mode). Token dùng một lần; tokenVersion tăng để
 * thu hồi access/refresh token cũ. Cookie auth cũng bị xóa.
 */
const resetPassword = asyncHandler(async (req, res) => {
  const token =
    (req.cookies && req.cookies[RESET_GRANT_COOKIE]) || req.body.token;

  if (!token) {
    throw new ErrorResponse('Liên kết đặt lại mật khẩu không hợp lệ hoặc đã hết hạn', 400);
  }

  await resetPasswordWithToken({
    token,
    newPassword: req.body.newPassword,
  });

  clearResetGrantCookie(res);
  clearAuthCookies(res);
  clearVault(res);

  return res.status(200).json({
    success: true,
    message: 'Đặt lại mật khẩu thành công',
  });
});

module.exports = {
  register,
  login,
  refresh,
  logout,
  listAccounts,
  switchAccount,
  addAccount,
  removeSavedAccount,
  logoutAll,
  forgotPassword,
  verifyPasswordReset,
  resetPassword,
};
