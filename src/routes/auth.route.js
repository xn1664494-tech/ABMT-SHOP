const express = require('express');
const validate = require('../middleware/validate');
const {
  registerSchema,
  loginSchema,
  forgotPasswordSchema,
  resetPasswordSchema,
  verifyResetSchema,
  accountIdSchema,
} = require('../validators/authValidator');
const {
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
} = require('../controllers/authController');
const { me } = require('../controllers/profileController');
const { authenticate } = require('../middleware/authenticate');
const {
  authLimiter,
  forgotPasswordLimiter,
  verifyPasswordResetLimiter,
} = require('../middleware/rateLimiters');
const { csrfProtection, issueCsrfToken } = require('../middleware/csrf');

const router = express.Router();

router.get('/csrf', issueCsrfToken);

router.post('/register', authLimiter, csrfProtection, validate(registerSchema), register);
router.post('/login', authLimiter, csrfProtection, validate(loginSchema), login);
router.post('/forgot-password', forgotPasswordLimiter, csrfProtection, validate(forgotPasswordSchema), forgotPassword);
router.post('/forgot-password/verify', verifyPasswordResetLimiter, csrfProtection, validate(verifyResetSchema), verifyPasswordReset);
router.post('/reset-password', authLimiter, csrfProtection, validate(resetPasswordSchema), resetPassword);
router.post('/refresh', authLimiter, csrfProtection, refresh);
router.post('/logout', authLimiter, csrfProtection, logout);

// Chuyển nhanh giữa các tài khoản đã lưu trong vault (cookie HttpOnly).
router.get('/accounts', authLimiter, csrfProtection, listAccounts);
router.post('/switch', authLimiter, csrfProtection, validate(accountIdSchema), switchAccount);
router.post('/accounts/add', authLimiter, csrfProtection, validate(loginSchema), addAccount);
router.post('/accounts/remove', authLimiter, csrfProtection, validate(accountIdSchema), removeSavedAccount);
router.post('/logout-all', authLimiter, csrfProtection, logoutAll);

router.get('/me', authenticate, me);

module.exports = router;
