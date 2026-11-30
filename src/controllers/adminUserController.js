const asyncHandler = require('../utils/asyncHandler');
const sendResponse = require('../utils/sendResponse');
const adminUserService = require('../services/adminUserService');

const AdminUserController = {
  /**
   * GET /api/admin/users
   */
  list: asyncHandler(async (req, res) => {
    const data = await adminUserService.listUsers(
      req.validatedQuery || req.query,
    );
    return sendResponse(
      res,
      200,
      true,
      'Lay danh sach nguoi dung thanh cong',
      data,
    );
  }),

  /**
   * PATCH /api/admin/users/:userId/role
   */
  updateRole: asyncHandler(async (req, res) => {
    const data = await adminUserService.updateUserRole({
      targetUserId: req.params.userId,
      role: req.body.role,
      actor: req.user,
    });

    return sendResponse(
      res,
      200,
      true,
      'Cap nhat vai tro nguoi dung thanh cong',
      data,
    );
  }),

  /**
   * PATCH /api/admin/users/:userId/status - Khoa/mo khoa nhan su (HR).
   */
  updateStatus: asyncHandler(async (req, res) => {
    const data = await adminUserService.setStatus({
      targetUserId: req.params.userId,
      status: req.body.status,
      actor: req.user,
    });

    return sendResponse(
      res,
      200,
      true,
      'Cap nhat trang thai nguoi dung thanh cong',
      data,
    );
  }),

  /**
   * POST /api/admin/users/staff - Tao nhan su (chi admin).
   */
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
};

module.exports = AdminUserController;
