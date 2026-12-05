const express = require('express');
const asyncHandler = require('../../utils/asyncHandler');
const notificationService = require('../../services/notificationService');
const { buildLoginRedirect } = require('./_helpers');

const router = express.Router();

router.get('/notifications', asyncHandler(async (req, res) => {
  const user = res.locals.currentUser;
  if (!user) return res.redirect(302, buildLoginRedirect(req, '/notifications'));
  const data = await notificationService.listForUser({
    userId: user._id || user.id,
    limit: 20,
  });
  return res.render('pages/notifications', {
    title: 'Thông báo',
    locals: { items: data.items, nextCursor: data.nextCursor },
  });
}));

module.exports = router;
