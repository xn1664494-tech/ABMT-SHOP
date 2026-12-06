const express = require('express');
const asyncHandler = require('../../utils/asyncHandler');
const { buildLoginRedirect } = require('./_helpers');

const router = express.Router();

router.get('/notifications', asyncHandler(async (req, res) => {
  const user = res.locals.currentUser;
  if (!user) return res.redirect(302, buildLoginRedirect(req, '/notifications'));
  return res.redirect(302, '/account?tab=notifications');
}));

module.exports = router;
