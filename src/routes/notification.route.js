const express = require('express');
const { authenticate } = require('../middleware/authenticate');
const { csrfProtection } = require('../middleware/csrf');
const asyncHandler = require('../utils/asyncHandler');
const notificationService = require('../services/notificationService');
const hub = require('../realtime/hub');

const router = express.Router();

router.get(
  '/unread-count',
  authenticate,
  asyncHandler(async (req, res) => {
    const count = await notificationService.countUnread(req.user._id || req.user.id);
    return res.json({ success: true, data: { count } });
  }),
);

router.get(
  '/',
  authenticate,
  asyncHandler(async (req, res) => {
    const unreadOnly = String(req.query.unread || '') === '1' || String(req.query.unread || '') === 'true';
    const type = typeof req.query.type === 'string' ? req.query.type.trim().slice(0, 60) : '';
    const cursor = typeof req.query.cursor === 'string' ? req.query.cursor.trim() : '';
    const data = await notificationService.listForUser({
      userId: req.user._id || req.user.id,
      cursor,
      unreadOnly,
      type,
    });
    return res.json({ success: true, data });
  }),
);

router.post(
  '/:id/read',
  authenticate,
  csrfProtection,
  asyncHandler(async (req, res) => {
    const item = await notificationService.markRead({
      userId: req.user._id || req.user.id,
      id: req.params.id,
    });
    return res.json({ success: true, data: { item } });
  }),
);

router.post(
  '/read-all',
  authenticate,
  csrfProtection,
  asyncHandler(async (req, res) => {
    const data = await notificationService.markAllRead(req.user._id || req.user.id);
    return res.json({ success: true, data });
  }),
);

/**
 * SSE stream. Cần đăng nhập. Không thêm thư viện.
 */
router.get('/stream', authenticate, (req, res) => {
  res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('X-Accel-Buffering', 'no');
  if (typeof res.flushHeaders === 'function') res.flushHeaders();

  const userId = String(req.user._id || req.user.id);
  const channels = [];
  if (['admin', 'hr', 'pr'].includes(req.user.role)) channels.push('staff');
  hub.addClient({ userId, res, channels });
});

module.exports = router;
