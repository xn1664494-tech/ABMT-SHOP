const ErrorResponse = require('../utils/appError');
const { canAccessSection } = require('../config/permissions');

/**
 * Kiểm tra quyền theo section, đọc role từ req.user (đặt sau authenticate).
 * requireSection('orders')(req, res, next)
 */
const requireSection = (section) => (req, res, next) => {
  if (!req.user) {
    return next(new ErrorResponse('Chua dang nhap', 401));
  }

  if (!canAccessSection(req.user.role, section)) {
    return next(new ErrorResponse('Khong co quyen truy cap', 403));
  }

  return next();
};

module.exports = requireSection;
