const asyncHandler = require('../utils/asyncHandler');
const sendResponse = require('../utils/sendResponse');
const unlockRequestService = require('../services/unlockRequestService');
const ErrorResponse = require('../utils/appError');

const createUnlockRequest = asyncHandler(async (req, res) => {
  const { email, password, phone, message } = req.body;
  const data = await unlockRequestService.createUnlockRequest({
    email,
    password,
    phone,
    message,
    actorIp: req.ip,
  });
  return sendResponse(res, 201, true, 'Đã gửi yêu cầu mở khóa. Vui lòng chờ quản trị viên xét duyệt.', data);
});

const getUnlockRequestStatus = asyncHandler(async (req, res) => {
  const { email, password } = req.body || {};
  if (!email || !password) {
    throw new ErrorResponse('Vui lòng cung cấp email và mật khẩu để kiểm tra trạng thái yêu cầu.', 400);
  }
  const data = await unlockRequestService.getUnlockRequestStatus({ email, password });
  return sendResponse(res, 200, true, 'Lấy trạng thái yêu cầu mở khóa thành công', data);
});

const adminListUnlockRequests = asyncHandler(async (req, res) => {
  const status = String(req.query.status || 'pending');
  const data = await unlockRequestService.listUnlockRequests({ status });
  return sendResponse(res, 200, true, 'Lấy danh sách yêu cầu mở khóa thành công', { items: data });
});

const adminReviewUnlockRequest = asyncHandler(async (req, res) => {
  const { action, adminNote } = req.body || {};
  const data = await unlockRequestService.reviewUnlockRequest({
    requestId: req.params.id,
    action,
    adminNote,
    actor: req.user,
  });
  return sendResponse(res, 200, true, action === 'approve' ? 'Đã duyệt và mở khóa tài khoản.' : 'Đã từ chối yêu cầu mở khóa.', data);
});

module.exports = { createUnlockRequest, getUnlockRequestStatus, adminListUnlockRequests, adminReviewUnlockRequest };
