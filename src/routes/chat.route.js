const express = require('express');
const { csrfProtection } = require('../middleware/csrf');
const asyncHandler = require('../utils/asyncHandler');
const chatService = require('../services/chatService');
const rateLimit = require('express-rate-limit');
const hub = require('../realtime/hub');
const optionalAuth = require('../middleware/optionalAuth');
const ErrorResponse = require('../utils/appError');
const { containsBannedWords } = require('../config/bannedWords');

const router = express.Router();
const chatLimiter = rateLimit({ windowMs: 60 * 1000, limit: 30, standardHeaders: 'draft-8', legacyHeaders: false, handler: (req, res) => res.status(429).json({ success: false, error: 'Bạn thao tác quá nhanh, vui lòng thử lại.' }) });

function getIdentity(req, res) {
  const userId = req.user && (req.user._id || req.user.id) ? String(req.user._id || req.user.id) : null;
  let guestId = req.cookies && req.cookies.chatGuest ? String(req.cookies.chatGuest) : '';
  if (!userId) {
    if (!guestId) {
      guestId = chatService.makeGuestId();
      res.cookie('chatGuest', guestId, {
        httpOnly: true,
        sameSite: 'lax',
        secure: process.env.NODE_ENV === 'production',
        maxAge: 180 * 24 * 60 * 60 * 1000,
        path: '/',
      });
    }
  }
  return { userId, guestId: userId ? '' : guestId };
}

router.get('/conversation', optionalAuth, asyncHandler(async (req, res) => {
  const identity = getIdentity(req, res);
  const opts = {};
  if (typeof req.query.since === 'string' && req.query.since) opts.since = req.query.since;
  if (typeof req.query.before === 'string' && req.query.before) opts.before = req.query.before;
  const data = await chatService.getConversationForIdentity(identity, opts);
  return res.json({ success: true, data });
}));

router.post('/messages', chatLimiter, optionalAuth, csrfProtection, asyncHandler(async (req, res) => {
  const identity = getIdentity(req, res);
  const text = typeof req.body.text === 'string' ? req.body.text : '';

  // Kiểm tra trước khi lưu tin nhắn và trước khi chuyển nội dung cho bot/LLM.
  if (containsBannedWords(text)) {
    const error = new ErrorResponse('Tin nhắn chứa từ ngữ không phù hợp. Vui lòng nhập lại.', 400);
    error.code = 'PROFANITY';
    error.field = 'text';
    throw error;
  }

  const result = await chatService.handleCustomerMessage({ identity, text });
  return res.json({ success: true, data: result });
}));

router.post('/handoff', chatLimiter, optionalAuth, csrfProtection, asyncHandler(async (req, res) => {
  const identity = getIdentity(req, res);
  const result = await chatService.handleCustomerMessage({ identity, text: 'Gặp nhân viên', requestHandoff: true });
  return res.json({ success: true, data: result });
}));

router.post('/read', optionalAuth, csrfProtection, asyncHandler(async (req, res) => {
  const identity = getIdentity(req, res);
  if (identity.userId) {
    const convo = await chatService.getCurrentConversation(identity);
    if (convo) await chatService.markReadByCustomer(convo._id, convo.customer);
  }
  return res.json({ success: true, data: { ok: true } });
}));

router.get('/stream', optionalAuth, async (req, res) => {
  const identity = getIdentity(req, res);
  res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('X-Accel-Buffering', 'no');
  if (typeof res.flushHeaders === 'function') res.flushHeaders();

  const channels = [];
  if (identity.guestId) channels.push(`chat:guest:${identity.guestId}`);
  // user channel is added by hub as user:<id>
  const userId = identity.userId || `guest:${identity.guestId}`;
  hub.addClient({ userId, res, channels });
});

module.exports = router;
