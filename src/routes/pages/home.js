const express = require('express');
const HomeController = require('../../controllers/HomeController');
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

module.exports = router;
