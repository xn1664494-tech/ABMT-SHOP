const express = require('express');
const HomeController = require('../../controllers/HomeController');
const asyncHandler = require('../../utils/asyncHandler');
const { findValidResetUser } = require('../../services/resetPasswordService');
const { resolveResetMode } = require('../../services/resetPasswordMode');
const { isSafeNext } = require('./_helpers');

const router = express.Router();

// Trang chủ (UI)
router.get('/', HomeController.index);

// Trang login
router.get('/login', (req, res) => {
  if (res.locals.currentUser) {
    // Không có next hợp lệ: về trang chủ, không ép về /account.
    const next = isSafeNext(req.query.next) ? req.query.next : '/';
    return res.redirect(302, next);
  }
  const error = req.query.error || '';
  const next = isSafeNext(req.query.next) ? req.query.next : '';
  res.render('pages/login', {
    title: 'Đăng nhập',
    locals: {
      error,
      next,
      add: req.query.add === '1',
      email: typeof req.query.email === 'string' ? req.query.email.slice(0, 120) : '',
      currentUser: res.locals.currentUser,
      cartCount: 0,
    },
  });
});

// Trang đăng ký
router.get('/register', (req, res) => {
  res.render('pages/register', {
    title: 'Đăng ký'
  });
});

// P9: trang quên mật khẩu (gửi email hướng dẫn).
router.get('/forgot-password', (req, res) => {
  res.set('Cache-Control', 'no-store');
  res.render('pages/forgot-password', {
    title: 'Quên mật khẩu',
    locals: { mode: resolveResetMode() },
  });
});

// P9: trang đặt lại mật khẩu. Token chỉ được kiểm tra, không tiêu thụ ở GET.
router.get('/reset-password', asyncHandler(async (req, res) => {
  res.set('Cache-Control', 'no-store');

  const queryToken = typeof req.query.token === 'string' ? req.query.token : '';
  const cookieToken =
    req.cookies && typeof req.cookies.resetGrant === 'string'
      ? req.cookies.resetGrant
      : '';
  const rawToken = queryToken || cookieToken;
  const user = rawToken ? await findValidResetUser({ token: rawToken }) : null;

  res.render('pages/reset-password', {
    title: 'Đặt lại mật khẩu',
    locals: {
      token: queryToken && user ? queryToken : '',
      hasGrant: Boolean(cookieToken && !queryToken && user),
      invalid: !user,
      missing: !rawToken,
    },
  });
}));

module.exports = router;
