const asyncHandler = require('../utils/asyncHandler');
const sendResponse = require('../utils/sendResponse');
const productService = require('../services/ProductsServices');
const {
  AUDIT_ACTIONS,
  TARGET_TYPES,
  buildAuditEvent,
  publishAuditEvent,
} = require('../services/auditEvent');

const parseFlag = (value) => value === true || value === 'true' || value === '1';

const visibilityOptions = (req) => {
  const isAdmin = Boolean(req.user && req.user.role === 'admin');

  return {
    includeInactive: isAdmin && parseFlag(req.query.includeInactive),
    includeDeleted: isAdmin && parseFlag(req.query.includeDeleted),
  };
};

const listQuery = (req) => ({
  category: req.query.category,
  minPrice: req.query.minPrice,
  maxPrice: req.query.maxPrice,
  keyword: req.query.keyword,
  size: req.query.size,
  color: req.query.color,
  inStock: req.query.inStock,
  page: req.query.page,
  limit: req.query.limit,
  sort: req.query.sort,
});

const ProductsController = {
  list: asyncHandler(async (req, res) => {
    const data = await productService.list(
      listQuery(req),
      visibilityOptions(req),
    );
    return sendResponse(
      res,
      200,
      true,
      'Lấy danh sách sản phẩm thành công',
      data,
    );
  }),

  getById: asyncHandler(async (req, res) => {
    const data = await productService.getById(
      req.params.id,
      visibilityOptions(req),
    );
    return sendResponse(
      res,
      200,
      true,
      'Lấy chi tiết sản phẩm thành công',
      data,
    );
  }),

  create: asyncHandler(async (req, res) => {
    const data = await productService.create(req.body);
    const actorId = req.user && (req.user._id || req.user.id);
    if (actorId) {
      await publishAuditEvent(buildAuditEvent({
        actorId,
        actorRole: req.user.role || 'admin',
        action: AUDIT_ACTIONS.ADMIN_PRODUCT_CREATED,
        targetType: TARGET_TYPES.PRODUCT,
        targetId: String(data.id || data._id),
        before: null,
        after: { name: data.name, slug: data.slug },
      }));
    }
    return sendResponse(res, 201, true, 'Tạo sản phẩm thành công', data);
  }),

  update: asyncHandler(async (req, res) => {
    const data = await productService.update(req.params.id, req.body);
    const actorId = req.user && (req.user._id || req.user.id);
    if (actorId) {
      await publishAuditEvent(buildAuditEvent({
        actorId,
        actorRole: req.user.role || 'admin',
        action: AUDIT_ACTIONS.ADMIN_PRODUCT_UPDATED,
        targetType: TARGET_TYPES.PRODUCT,
        targetId: String(data.id || data._id || req.params.id),
        before: null,
        after: { name: data.name, isActive: data.isActive },
      }));
    }
    return sendResponse(res, 200, true, 'Cập nhật sản phẩm thành công', data);
  }),

  softDelete: asyncHandler(async (req, res) => {
    const data = await productService.softDelete(req.params.id);
    const actorId = req.user && (req.user._id || req.user.id);
    if (actorId) {
      await publishAuditEvent(buildAuditEvent({
        actorId,
        actorRole: req.user.role || 'admin',
        action: AUDIT_ACTIONS.ADMIN_PRODUCT_DELETED,
        targetType: TARGET_TYPES.PRODUCT,
        targetId: String(data.id || data._id || req.params.id),
        before: null,
        after: { isDeleted: true },
      }));
    }
    return sendResponse(res, 200, true, 'Xóa mềm sản phẩm thành công', data);
  }),
};

module.exports = ProductsController;
