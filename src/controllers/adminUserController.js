const asyncHandler = require('../utils/asyncHandler');
const sendResponse = require('../utils/sendResponse');
const adminUserService = require('../services/adminUserService');
const adminReauthToken = require('../services/adminReauthToken');

const AdminUserController = {
  list: asyncHandler(async (req, res) => {
    const data = await adminUserService.listUsers(req.validatedQuery || req.query);
    return sendResponse(res, 200, true, 'Lay danh sach nguoi dung thanh cong', data);
  }),

  counts: asyncHandler(async (req, res) => {
    const data = await adminUserService.getUserCounts();
    return sendResponse(res, 200, true, 'Lay so luong tai khoan thanh cong', data);
  }),

  detail: asyncHandler(async (req, res) => {
    const reveal = String(req.query.reveal || '') === '1' || String(req.query.reveal || '') === 'true';
    const data = await adminUserService.getUserDetail({
      targetUserId: req.params.userId,
      actor: req.user,
      reveal,
    });
    return sendResponse(res, 200, true, 'Lay chi tiet tai khoan thanh cong', data);
  }),

  summary: asyncHandler(async (req, res) => {
    const data = await adminUserService.getUserSummary(req.params.userId);
    return sendResponse(res, 200, true, 'Lay thong ke tai khoan thanh cong', data);
  }),

  create: asyncHandler(async (req, res) => {
    const data = await adminUserService.createUser({
      ...req.body,
      actor: req.user,
    });
    return sendResponse(res, 201, true, 'Tao tai khoan thanh cong', data);
  }),

  update: asyncHandler(async (req, res) => {
    const data = await adminUserService.updateUser({
      targetUserId: req.params.userId,
      payload: req.body,
      actor: req.user,
    });
    return sendResponse(res, 200, true, 'Cap nhat tai khoan thanh cong', data);
  }),

  softDelete: asyncHandler(async (req, res) => {
    const data = await adminUserService.softDeleteUser({
      targetUserId: req.params.userId,
      actor: req.user,
    });
    return sendResponse(res, 200, true, 'Xoa tai khoan thanh cong', data);
  }),

  permanentDelete: asyncHandler(async (req, res) => {
    const data = await adminUserService.permanentDeleteUser({
      targetUserId: req.params.userId,
      actor: req.user,
    });
    return sendResponse(res, 200, true, 'Xoa vinh vien tai khoan thanh cong', data);
  }),

  restore: asyncHandler(async (req, res) => {
    const data = await adminUserService.restoreUser({
      targetUserId: req.params.userId,
      actor: req.user,
    });
    return sendResponse(res, 200, true, 'Khoi phuc tai khoan thanh cong', data);
  }),

  resetPassword: asyncHandler(async (req, res) => {
    const data = await adminUserService.resetUserPassword({
      targetUserId: req.params.userId,
      actor: req.user,
    });
    return sendResponse(res, 200, true, 'Dat lai mat khau thanh cong', data);
  }),

  updateRole: asyncHandler(async (req, res) => {
    const data = await adminUserService.updateUserRole({
      targetUserId: req.params.userId,
      role: req.body.role,
      actor: req.user,
    });
    return sendResponse(res, 200, true, 'Cap nhat vai tro nguoi dung thanh cong', data);
  }),

  updateStatus: asyncHandler(async (req, res) => {
    const data = await adminUserService.setStatus({
      targetUserId: req.params.userId,
      status: req.body.status,
      reasonCode: req.body.reasonCode,
      reasonText: req.body.reasonText,
      note: req.body.note,
      actor: req.user,
    });
    return sendResponse(res, 200, true, data.changed ? 'Cập nhật trạng thái tài khoản thành công' : 'Trạng thái tài khoản không thay đổi', data);
  }),

  createStaff: asyncHandler(async (req, res) => {
    const data = await adminUserService.createStaff({
      name: req.body.name,
      email: req.body.email,
      role: req.body.role,
      password: req.body.password,
      actor: req.user,
    });
    return sendResponse(res, 201, true, 'Them nhan su thanh cong', data);
  }),

  /**
   * POST /api/admin/accounts/verify-admin-password
   * Xác thực lại mật khẩu của chính admin; token ngắn hạn nằm trong cookie HttpOnly.
   */
  verifyAdminPassword: asyncHandler(async (req, res) => {
    const data = await adminUserService.verifyAdminPassword({
      actor: req.user,
      password: req.body.password,
      targetUserId: req.body.targetUserId,
    });
    res.cookie(adminReauthToken.TOKEN_COOKIE, data.token, adminReauthToken.cookieOptions());
    return sendResponse(res, 200, true, 'Xác thực quản trị thành công', {
      verified: true,
      expiresIn: data.expiresIn,
    });
  }),

  /**
   * POST /api/admin/accounts/:userId/temp-password
   * Cấp mật khẩu tạm sau khi xác thực lại; mật khẩu chỉ trả về một lần.
   */
  issueTempPassword: asyncHandler(async (req, res) => {
    const token = req.cookies ? req.cookies[adminReauthToken.TOKEN_COOKIE] : null;
    const data = await adminUserService.issueTempPassword({
      targetUserId: req.params.userId,
      actor: req.user,
      reauthToken: token,
    });
    const cookieOptions = adminReauthToken.cookieOptions();
    delete cookieOptions.maxAge;
    res.clearCookie(adminReauthToken.TOKEN_COOKIE, cookieOptions);
    return sendResponse(res, 200, true, '?? c?p m?t kh?u t?m', data);
  }),

  /**
   * POST /api/admin/accounts/:userId/set-password
   * ??t m?t kh?u m?i sau khi x?c th?c l?i admin; token ng?n h?n d?ng 1 l?n.
   */
  setPassword: asyncHandler(async (req, res) => {
    const token = req.cookies ? req.cookies[adminReauthToken.TOKEN_COOKIE] : null;
    const data = await adminUserService.setUserPassword({
      targetUserId: req.params.userId,
      actor: req.user,
      reauthToken: token,
      newPassword: req.body.newPassword,
    });
    const cookieOptions = adminReauthToken.cookieOptions();
    delete cookieOptions.maxAge;
    res.clearCookie(adminReauthToken.TOKEN_COOKIE, cookieOptions);
    return sendResponse(res, 200, true, '?? ??t m?t kh?u m?i cho t?i kho?n', data);
  }),

};

module.exports = AdminUserController;
