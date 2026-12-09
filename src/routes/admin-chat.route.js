const express = require('express');
const requireSection = require('../middleware/requireSection');
const { authenticate } = require('../middleware/authenticate');
const { csrfProtection } = require('../middleware/csrf');
const asyncHandler = require('../utils/asyncHandler');
const chatService = require('../services/chatService');

const router = express.Router();
router.use(authenticate, requireSection('chat'));

router.get('/conversations', asyncHandler(async (req, res) => {
  const { status, q, page, limit } = req.query;
  const data = await chatService.listConversations({ status, q, page, limit });
  return res.json({ success: true, data });
}));

router.get('/conversations/:id', asyncHandler(async (req, res) => {
  const data = await chatService.getConversationForAdmin(req.params.id);
  if (!data) return res.status(404).json({ success: false, error: 'Không tìm thấy hội thoại' });
  return res.json({ success: true, data });
}));

router.post('/conversations/:id/assign', csrfProtection, asyncHandler(async (req, res) => {
  const convo = await chatService.assignConversation(req.params.id, req.user._id || req.user.id);
  return res.json({ success: true, data: { conversation: convo } });
}));

router.post('/conversations/:id/release', csrfProtection, asyncHandler(async (req, res) => {
  const convo = await chatService.releaseConversation(req.params.id);
  return res.json({ success: true, data: { conversation: convo } });
}));

router.post('/conversations/:id/close', csrfProtection, asyncHandler(async (req, res) => {
  const convo = await chatService.closeConversation(req.params.id);
  return res.json({ success: true, data: { conversation: convo } });
}));

router.post('/conversations/:id/reply', csrfProtection, asyncHandler(async (req, res) => {
  const text = typeof req.body.text === 'string' ? req.body.text : '';
  const data = await chatService.staffReply({ conversationId: req.params.id, staffUser: req.user, text });
  return res.json({ success: true, data });
}));

router.post('/conversations/:id/suggest', csrfProtection, asyncHandler(async (req, res) => {
  const data = await chatService.suggestReply({ conversationId: req.params.id });
  return res.json({ success: true, data });
}));

module.exports = router;
