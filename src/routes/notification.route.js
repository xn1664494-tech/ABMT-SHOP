const express = require('express');
const { authenticate } = require('../middleware/authenticate');
const { csrfProtection } = require('../middleware/csrf');
const asyncHandler = require('../utils/asyncHandler');
const notificationService = require('../services/notificationService');
const hub = require('../realtime/hub');

const router = express.Router();

const requestedGroup = (req) => notificationService.normalizeGroup(
  (req.body && req.body.group) || (req.query && req.query.group) || '',
);

router.get(
  '/unread-count',
  authenticate,
  asyncHandler(async (req, res) => {
    const counts = await notificationService.countUnreadGroups(req.user._id || req.user.id);
    // `count` giữ nguyên cho client cũ; orders/messages/total cho UI 2 tab.
    return res.json({ success: true, data: { count: counts.total, ...counts } });
  }),
);

router.get(
  '/',
  authenticate,
  asyncHandler(async (req, res) => {
    const unreadOnly = String(req.query.unread || '') === '1' || String(req.query.unread || '') === 'true';
    const type = typeof req.query.type === 'string' ? req.query.type.trim().slice(0, 60) : '';
    const group = notificationService.normalizeGroup(typeof req.query.group === 'string' ? req.query.group : '');
    const cursor = typeof req.query.cursor === 'string' ? req.query.cursor.trim() : '';
    const data = await notificationService.listForUser({
      userId: req.user._id || req.user.id,
      cursor,
      unreadOnly,
      type,
      group,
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
    const data = await notificationService.markAllRead(
      req.user._id || req.user.id,
      requestedGroup(req),
    );
    return res.json({ success: true, data });
  }),
);

router.post(
  '/delete-read',
  authenticate,
  csrfProtection,
  asyncHandler(async (req, res) => {
    const type = typeof req.body?.type === 'string' ? req.body.type : (typeof req.query.type === 'string' ? req.query.type : '');
    const data = await notificationService.deleteManyForUser({
      userId: req.user._id || req.user.id,
      scope: 'read',
      type,
      group: requestedGroup(req),
    });
    return res.json({ success: true, data });
  }),
);

router.post(
  '/delete-all',
  authenticate,
  csrfProtection,
  asyncHandler(async (req, res) => {
    const type = typeof req.body?.type === 'string' ? req.body.type : (typeof req.query.type === 'string' ? req.query.type : '');
    const data = await notificationService.deleteManyForUser({
      userId: req.user._id || req.user.id,
      scope: 'all',
      type,
      group: requestedGroup(req),
    });
    return res.json({ success: true, data });
  }),
);

router.delete(
  '/:id',
  authenticate,
  csrfProtection,
  asyncHandler(async (req, res) => {
    const result = await notificationService.deleteOneForUser({
      userId: req.user._id || req.user.id,
      id: req.params.id,
    });
    if (result.invalidId) {
      return res.status(400).json({ success: false, error: 'Mã thông báo không hợp lệ' });
    }
    if (!result.deleted) {
      return res.status(404).json({ success: false, error: 'Không tìm thấy thông báo' });
    }
    return res.json({ success: true, data: { deleted: result.deleted, unreadCount: result.unreadCount } });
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
