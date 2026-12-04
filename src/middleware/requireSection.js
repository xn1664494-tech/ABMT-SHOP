const ErrorResponse = require('../utils/appError');
const { canAccessSection, refreshRolePermissionsCache } = require('../config/permissions');

/**
 * Kiểm tra quyền theo section, đọc role từ req.user (đặt sau authenticate).
 * Đọc cache bộ nhớ; kích hoạt refresh nền nếu cache cũ.
 */
const requireSection = (section) => (req, res, next) => {
  if (!req.user) {
    return next(new ErrorResponse('Chua dang nhap', 401));
  }

  // Fire-and-forget refresh khi stale; quyết định theo cache hiện tại.
  refreshRolePermissionsCache().catch(() => {});

  if (!canAccessSection(req.user.role, section)) {
    return next(new ErrorResponse('Khong co quyen truy cap', 403));
  }

  return next();
};

module.exports = requireSection;
