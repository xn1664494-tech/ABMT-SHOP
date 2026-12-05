const express = require('express');
const mongoose = require('mongoose');
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const multer = require('multer');
const router = express.Router();
const Order = require('../model/Order');
const Cart = require('../model/Cart');
const Product = require('../model/Products');
const User = require('../model/User');
const { authenticate } = require('../middleware/authenticate');
const { csrfProtection } = require('../middleware/csrf');
const asyncHandler = require('../utils/asyncHandler');
const ErrorResponse = require('../utils/appError');
const { calculateShippingFee } = require('../model/Order');
const addressService = require('../services/addressService');
const { normalizeCancelPayload } = require('../config/cancelReasons');
const { returnImageLimiter } = require('../middleware/rateLimiters');
const {
  RETURN_IMAGE_MAX,
  RETURN_UPLOAD_PREFIX,
} = require('../services/ReturnService');
const { createOrder } = require('../services/CheckoutService');
const { ORDER_SUMMARY_FIELDS } = require('../utils/orderFields');
const { transition } = require('../services/orderStatusService');
const {
  AUDIT_ACTIONS,
  TARGET_TYPES,
  buildAuditEvent,
  publishAuditEvent,
} = require('../services/auditEvent');

const PRODUCT_ORDER_LOOKUP_FIELDS = 'name images basePrice variants isDeleted isActive';

const isValidObjectId = (id) => mongoose.Types.ObjectId.isValid(id);

const findOrderByIdOrCode = async (value) => {
  const key = String(value || '').trim();
  if (!key) return null;
  if (isValidObjectId(key)) return Order.findById(key);
  return Order.findOne({ code: key.toUpperCase() });
};

/* ------------------------------------------------------------------------- */
/* Upload ảnh bằng chứng hoàn trả                                            */
/* ------------------------------------------------------------------------- */

const RETURN_IMAGE_DIR = path.join(__dirname, '..', 'public', 'uploads', 'returns');
const RETURN_IMAGE_MAX_BYTES = Number(process.env.RETURN_IMAGE_MAX_BYTES) || 5 * 1024 * 1024;

const IMAGE_MIME_BY_EXT = Object.freeze({
  'image/jpeg': '.jpg',
  'image/png': '.png',
  'image/gif': '.gif',
  'image/webp': '.webp',
});
const ALLOWED_IMAGE_MIMES = Object.freeze(Object.keys(IMAGE_MIME_BY_EXT));

/** Kiểm tra magic bytes để không tin Content-Type do client khai. */
const detectImageMime = (buffer) => {
  if (!Buffer.isBuffer(buffer) || buffer.length < 12) return null;
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return 'image/jpeg';
  }
  if (
    buffer[0] === 0x89 && buffer[1] === 0x50 && buffer[2] === 0x4e && buffer[3] === 0x47
    && buffer[4] === 0x0d && buffer[5] === 0x0a && buffer[6] === 0x1a && buffer[7] === 0x0a
  ) {
    return 'image/png';
  }
  const head6 = buffer.toString('ascii', 0, 6);
  if (head6 === 'GIF87a' || head6 === 'GIF89a') {
    return 'image/gif';
  }
  if (
    buffer.toString('ascii', 0, 4) === 'RIFF'
    && buffer.toString('ascii', 8, 12) === 'WEBP'
  ) {
    return 'image/webp';
  }
  return null;
};

const returnImageUpload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: RETURN_IMAGE_MAX_BYTES,
    files: 1,
  },
  fileFilter(req, file, cb) {
    if (!ALLOWED_IMAGE_MIMES.includes(file.mimetype)) {
      const error = new ErrorResponse('Chỉ chấp nhận ảnh JPG, PNG, GIF hoặc WEBP', 422);
      error.code = 'RETURN_IMAGE_INVALID_TYPE';
      return cb(error);
    }
    return cb(null, true);
  },
});

/** Bọc multer để đổi lỗi kỹ thuật sang JSON có mã lỗi rõ ràng. */
const uploadReturnImage = (req, res, next) => {
  returnImageUpload.any()(req, res, (error) => {
    if (!error) return next();
    if (error.code === 'LIMIT_FILE_SIZE') {
      const err = new ErrorResponse(
        `Ảnh vượt quá dung lượng tối đa ${Math.round(RETURN_IMAGE_MAX_BYTES / (1024 * 1024))}MB`,
        413,
      );
      err.code = 'RETURN_IMAGE_TOO_LARGE';
      return next(err);
    }
    if (error.code === 'LIMIT_FILE_COUNT' || error.code === 'LIMIT_UNEXPECTED_FILE') {
      const err = new ErrorResponse('Mỗi lần chỉ được tải lên 1 ảnh', 422);
      err.code = 'RETURN_IMAGE_LIMIT';
      return next(err);
    }
    return next(error);
  });
};

/**
 * POST /api/orders - Tạo đơn hàng mới (yêu cầu đăng nhập + CSRF)
 * Body: { item?, addressId | address{fullName, phone, province, district, ward, detail}, note, paymentMethod }
 */
router.post(
  '/',
  authenticate,
  csrfProtection,
  asyncHandler(async (req, res, next) => {
    const userId = req.user._id || req.user.id;
    const { addressId, address, note, paymentMethod, item: rawItemId } = req.body || {};
    const requirePhoneVerified = String(process.env.REQUIRE_PHONE_VERIFIED || "true") !== "false";
    if (requirePhoneVerified && req.user.role !== "admin" && !req.user.phoneVerified) {
      const err = new ErrorResponse("Người dùng chưa xác minh số điện thoại", 403);
      err.code = "PHONE_NOT_VERIFIED";
      return next(err);
    }

    // Lấy giỏ hàng của user
    const cart = await Cart.findOne({ user: userId });
    if (!cart || !cart.items || cart.items.length === 0) {
      return next(new ErrorResponse('Giỏ hàng trống, không thể đặt hàng', 400));
    }

    let selectedItemId = null;
    if (rawItemId !== undefined && rawItemId !== null && rawItemId !== '') {
      if (typeof rawItemId !== 'string' || !isValidObjectId(rawItemId)) {
        return next(new ErrorResponse('Id sản phẩm trong giỏ không hợp lệ', 400));
      }
      const hasItem = cart.items.some((entry) => String(entry._id) === rawItemId);
      if (!hasItem) {
        return next(new ErrorResponse('Sản phẩm không tồn tại trong giỏ hàng', 404));
      }
      selectedItemId = rawItemId;
    }

    const itemsToOrder = selectedItemId
      ? cart.items.filter((entry) => String(entry._id) === selectedItemId)
      : cart.items;

    // Xác định địa chỉ giao hàng
    let shippingAddress = null;

    if (addressId) {
      if (!isValidObjectId(addressId)) {
        return next(new ErrorResponse('Id địa chỉ không hợp lệ', 400));
      }
      const userDoc = await User.findById(userId).select('addresses').lean();
      const addr = (userDoc && userDoc.addresses) ? userDoc.addresses.find((a) => String(a._id) === addressId) : null;
      if (!addr) {
        return next(new ErrorResponse('Địa chỉ không tồn tại', 404));
      }

      let province = addr.city;
      let ward = addr.ward;
      let provinceCode = addr.provinceCode;
      let wardCode = addr.wardCode;

      if (provinceCode && wardCode) {
        const found = addressService.findWard(provinceCode, wardCode);
        if (!found) {
          return next(new ErrorResponse('Địa chỉ không hợp lệ', 400));
        }
        province = found.province.fullName;
        ward = found.ward.name;
        provinceCode = found.province.code;
        wardCode = found.ward.code;
      }

      shippingAddress = {
        fullName: addr.recipient || addr.label || 'Người nhận',
        phone: addr.phone,
        province,
        district: addr.district,
        ward,
        detail: addr.street,
        provinceCode,
        wardCode,
      };
    } else if (address && typeof address === 'object') {
      const { fullName, phone, province, district, ward, detail, provinceCode, wardCode } = address;
      if (!fullName || !phone || !detail) {
        return next(new ErrorResponse('Thiếu thông tin địa chỉ giao hàng', 400));
      }

      let finalProvince = province;
      let finalWard = ward;
      let finalProvinceCode = provinceCode;
      let finalWardCode = wardCode;

      if (provinceCode && wardCode) {
        const found = addressService.findWard(provinceCode, wardCode);
        if (!found) {
          return next(new ErrorResponse('Địa chỉ không hợp lệ', 400));
        }
        finalProvince = found.province.fullName;
        finalWard = found.ward.name;
        finalProvinceCode = found.province.code;
        finalWardCode = found.ward.code;
      } else if (!province || !ward) {
        return next(new ErrorResponse('Thiếu thông tin địa chỉ giao hàng', 400));
      }

      shippingAddress = {
        fullName,
        phone,
        province: finalProvince,
        district: district || undefined,
        ward: finalWard,
        detail,
        provinceCode: finalProvinceCode || undefined,
        wardCode: finalWardCode || undefined,
      };
    } else {
      return next(new ErrorResponse('Thiếu địa chỉ giao hàng', 400));
    }

    // Xác định phương thức thanh toán
    const pm = paymentMethod || 'cod';
    if (!['cod', 'bank_transfer'].includes(pm)) {
      return next(new ErrorResponse('Phương thức thanh toán không hợp lệ', 400));
    }

    const productIds = [...new Set(itemsToOrder.map((item) => String(item.product)))];
    const products = await Product.find({ _id: { $in: productIds } })
      .select(PRODUCT_ORDER_LOOKUP_FIELDS)
      .lean();
    const productsById = new Map(
      products.map((product) => [String(product._id), product]),
    );

    const orderItems = [];
    let subtotal = 0;

    for (const item of itemsToOrder) {
      const productObj = productsById.get(String(item.product));
      if (!productObj || productObj.isDeleted || productObj.isActive === false) {
        return next(new ErrorResponse(`Sản phẩm ${item.sku} không còn tồn tại`, 404));
      }

      const variant = (productObj.variants || []).find((v) => v.sku === item.sku);
      if (!variant) {
        return next(new ErrorResponse(`Biến thể ${item.sku} không tồn tại`, 404));
      }

      if (variant.stock < item.qty) {
        return next(new ErrorResponse(`SKU ${item.sku} (${variant.size}/${variant.color}) chỉ còn ${variant.stock} (bạn đặt ${item.qty})`, 409));
      }

      const unitPrice = variant.price ?? productObj.basePrice;
      const lineTotal = unitPrice * item.qty;
      subtotal += lineTotal;

      orderItems.push({
        product: item.product,
        name: productObj.name,
        image: (productObj.images && productObj.images[0]) || '',
        sku: item.sku,
        size: item.size,
        color: item.color,
        unitPrice,
        qty: item.qty,
        lineTotal,
      });
    }

    const shippingFee = calculateShippingFee(subtotal);
    const discount = 0;
    const total = subtotal + shippingFee - discount;

    const order = await createOrder({
      userId,
      selectedItemId,
      orderPayload: {
        items: orderItems,
        shippingAddress,
        paymentMethod: pm,
        subtotal,
        shippingFee,
        discount,
        total,
        note: note || '',
      },
    });

    return res.status(201).json({
      success: true,
      message: 'Tạo đơn hàng thành công',
      data: {
        id: String(order._id),
        code: order.code,
        total: order.total,
        status: order.status,
      },
    });
  })
);

/**
 * POST /api/orders/:code/cancel - Khách chủ đơn hủy khi pending (yêu cầu đăng nhập + CSRF)
 * Body: { reason } - lý do là bắt buộc (bắt buộc cả hai phía)
 */
router.post(
  '/:code/cancel',
  authenticate,
  csrfProtection,
  asyncHandler(async (req, res, next) => {
    const userId = req.user._id || req.user.id;
    const order = await findOrderByIdOrCode(req.params.code);
    if (!order) {
      return next(new ErrorResponse('Đơn hàng không tồn tại', 404));
    }

    if (String(order.user) !== String(userId)) {
      return next(new ErrorResponse('Không có quyền hủy đơn hàng này', 403));
    }

    const body = req.body || {};
    const normalized = normalizeCancelPayload('customer', {
      reasonCode: body.reasonCode,
      note: body.note,
      reason: body.reason,
    });

    if (normalized.error) {
      const err = new ErrorResponse(normalized.error, 400);
      err.code = 'ORDER_CANCEL_REASON_REQUIRED';
      return next(err);
    }

    const cancelled = await transition(order._id, 'cancelled', {
      actor: 'customer',
      userId,
      note: normalized.reason,
      extra: {
        reason: normalized.reason,
        reasonCode: normalized.reasonCode,
        note: normalized.note,
      },
    });

    return res.status(200).json({
      success: true,
      message: 'Hủy đơn thành công',
      data: {
        id: String(cancelled._id),
        code: cancelled.code,
        status: cancelled.status,
        stockRestoredAt: cancelled.stockRestoredAt,
        cancel: cancelled.cancel,
      },
    });
  })
);

/**
 * POST /api/orders/:code/return - Khách chủ đơn gửi yêu cầu hoàn trả
 * (delivered/completed trong thời hạn RETURN_WINDOW_DAYS, yêu cầu đăng nhập + CSRF)
 * Body: { reason } - lý do bắt buộc, tối đa 500 ký tự
 */
router.post(
  '/:code/return',
  authenticate,
  csrfProtection,
  asyncHandler(async (req, res, next) => {
    const userId = req.user._id || req.user.id;
    const order = await findOrderByIdOrCode(req.params.code);
    if (!order) {
      return next(new ErrorResponse('Đơn hàng không tồn tại', 404));
    }

    if (String(order.user) !== String(userId)) {
      return next(new ErrorResponse('Không có quyền yêu cầu hoàn trả đơn này', 403));
    }

    const body = req.body || {};
    const reason = String(body.reason || '').trim().slice(0, 2000);
    if (!reason) {
      const err = new ErrorResponse('Vui lòng nhập lý do hoàn trả', 400);
      err.code = 'ORDER_RETURN_REASON_REQUIRED';
      return next(err);
    }

    // Payload mở rộng (reasonCode/images): đi qua ReturnService để có timeline + kiểm tra trùng.
    if (body.reasonCode || Array.isArray(body.images)) {
      if (reason.length < 10) {
        const err = new ErrorResponse('Mô tả chi tiết phải có ít nhất 10 ký tự', 422);
        err.code = 'ORDER_RETURN_DESCRIPTION_TOO_SHORT';
        return next(err);
      }
      const ReturnService = require('../services/ReturnService');
      const updated = await ReturnService.requestReturn(req.params.code, {
        userId,
        reasonCode: body.reasonCode,
        reason,
        images: body.images,
      });
      return res.status(200).json({
        success: true,
        message: 'Yêu cầu hoàn trả đã được gửi',
        data: {
          id: String(updated._id),
          code: updated.code,
          status: updated.status,
          returnRequest: updated.returnRequest,
        },
      });
    }

    const updated = await transition(order._id, 'return_requested', {
      actor: 'customer',
      userId,
      note: reason,
      extra: { reason },
    });

    await publishAuditEvent(
      buildAuditEvent({
        actorId: userId,
        actorRole: 'customer',
        action: AUDIT_ACTIONS.CUSTOMER_ORDER_RETURN_REQUESTED,
        targetType: TARGET_TYPES.ORDER,
        targetId: String(order._id),
        before: { status: order.status },
        after: { status: updated.status },
      }),
    );

    return res.status(200).json({
      success: true,
      message: 'Yêu cầu hoàn trả đã được gửi',
      data: {
        id: String(updated._id),
        code: updated.code,
        status: updated.status,
        returnRequest: updated.returnRequest,
      },
    });
  })
);

/**
 * POST /api/orders/:code/return/images - Tải 1 ảnh bằng chứng hoàn trả.
 * Chỉ chủ đơn, CSRF, rate-limited; kiểm tra MIME + magic bytes, lưu file ngẫu
 * nhiên dưới /uploads/returns/<orderCode>/<userId>-<random>.<ext>.
 */
router.post(
  '/:code/return/images',
  authenticate,
  returnImageLimiter,
  csrfProtection,
  uploadReturnImage,
  asyncHandler(async (req, res, next) => {
    const userId = req.user._id || req.user.id;
    const order = await findOrderByIdOrCode(req.params.code);
    if (!order) {
      return next(new ErrorResponse('Đơn hàng không tồn tại', 404));
    }
    if (String(order.user) !== String(userId)) {
      return next(new ErrorResponse('Không có quyền tải ảnh cho đơn hàng này', 403));
    }
    if (!['delivered', 'completed'].includes(order.status)) {
      return next(new ErrorResponse('Đơn hàng chưa đủ điều kiện hoàn trả', 409));
    }

    const file = (req.files && req.files[0]) || null;
    if (!file || !Buffer.isBuffer(file.buffer) || file.buffer.length === 0) {
      const err = new ErrorResponse('Vui lòng chọn 1 ảnh bằng chứng', 422);
      err.code = 'RETURN_IMAGE_REQUIRED';
      return next(err);
    }

    const detected = detectImageMime(file.buffer);
    if (!detected || detected !== file.mimetype) {
      const err = new ErrorResponse('Nội dung tệp không phải ảnh hợp lệ', 422);
      err.code = 'RETURN_IMAGE_INVALID_CONTENT';
      return next(err);
    }

    const ext = IMAGE_MIME_BY_EXT[detected];
    const orderCode = String(order.code || '').toUpperCase();
    if (!orderCode) {
      return next(new ErrorResponse('Đơn hàng không hợp lệ', 422));
    }

    const dir = path.join(RETURN_IMAGE_DIR, orderCode);
    const filename = `${String(userId)}-${crypto.randomBytes(16).toString('hex')}${ext}`;

    try {
      await fs.promises.mkdir(dir, { recursive: true });
      await fs.promises.writeFile(path.join(dir, filename), file.buffer);
    } catch (error) {
      const err = new ErrorResponse('Không lưu được ảnh, vui lòng thử lại', 500);
      err.code = 'RETURN_IMAGE_SAVE_FAILED';
      return next(err);
    }

    const url = `${RETURN_UPLOAD_PREFIX}${orderCode}/${filename}`;
    return res.status(201).json({
      success: true,
      message: 'Đã tải ảnh bằng chứng',
      data: { url, max: RETURN_IMAGE_MAX },
    });
  }),
);

/**
 * POST /api/orders/:code/return/method - Chọn cách gửi hàng về sau khi shop duyệt.
 * Body: { method: 'pickup'|'dropoff', pickup?: {date,note,address}, dropoff?: {carrier,trackingCode} }
 */
router.post(
  '/:code/return/method',
  authenticate,
  csrfProtection,
  asyncHandler(async (req, res, next) => {
    const userId = req.user._id || req.user.id;
    const body = req.body || {};
    const ReturnService = require('../services/ReturnService');
    try {
      const updated = await ReturnService.setReturnMethod(req.params.code, {
        userId,
        method: body.method,
        pickup: body.pickup,
        dropoff: body.dropoff,
      });
      return res.status(200).json({
        success: true,
        message: 'Đã lưu cách gửi hàng hoàn trả',
        data: { code: updated.code, status: updated.status, returnRequest: updated.returnRequest },
      });
    } catch (error) {
      return next(error);
    }
  })
);

/**
 * POST /api/orders/:code/return/ship - Khách báo đã gửi hàng (dropoff/pickup).
 * Body: { carrier, trackingCode }
 */
router.post(
  '/:code/return/ship',
  authenticate,
  csrfProtection,
  asyncHandler(async (req, res, next) => {
    const userId = req.user._id || req.user.id;
    const body = req.body || {};
    const ReturnService = require('../services/ReturnService');
    try {
      const updated = await ReturnService.markShippingBack(req.params.code, {
        userId,
        carrier: body.carrier,
        trackingCode: body.trackingCode,
      });
      return res.status(200).json({
        success: true,
        message: 'Đã cập nhật thông tin gửi hàng',
        data: { code: updated.code, status: updated.status, returnRequest: updated.returnRequest },
      });
    } catch (error) {
      return next(error);
    }
  })
);

/** DELETE /api/orders/:code/return - Khách hủy yêu cầu khi pending/approved. */
router.delete(
  '/:code/return',
  authenticate,
  csrfProtection,
  asyncHandler(async (req, res, next) => {
    const userId = req.user._id || req.user.id;
    const ReturnService = require('../services/ReturnService');
    try {
      const updated = await ReturnService.cancelReturn(req.params.code, { userId });
      return res.status(200).json({
        success: true,
        message: 'Đã hủy yêu cầu hoàn trả',
        data: { code: updated.code, status: updated.status, returnRequest: updated.returnRequest },
      });
    } catch (error) {
      return next(error);
    }
  })
);

/**
 * POST /api/orders/:code/confirm-received - Khách chủ đơn bấm "Đã nhận hàng" (yêu cầu đăng nhập + CSRF)
 */
router.post(
  '/:code/confirm-received',
  authenticate,
  csrfProtection,
  asyncHandler(async (req, res, next) => {
    const userId = req.user._id || req.user.id;
    const order = await findOrderByIdOrCode(req.params.code);
    if (!order) {
      return next(new ErrorResponse('Đơn hàng không tồn tại', 404));
    }

    if (String(order.user) !== String(userId)) {
      return next(new ErrorResponse('Không có quyền xác nhận đơn hàng này', 403));
    }

    const completed = await transition(order._id, 'completed', {
      actor: 'customer',
      userId,
      note: 'Khách hàng xác nhận đã nhận hàng',
    });

    return res.status(200).json({
      success: true,
      message: 'Xác nhận đã nhận hàng thành công',
      data: {
        id: String(completed._id),
        code: completed.code,
        status: completed.status,
        completedAt: completed.completedAt,
      },
    });
  })
);

/**
 * GET /api/orders - Danh sách đơn của tôi (phân trang đơn giản)
 */
router.get(
  '/',
  authenticate,
  asyncHandler(async (req, res, next) => {
    const userId = req.user._id || req.user.id;
    const { page, limit, skip } = buildPagination(req.query);

    const [orders, total] = await Promise.all([
      Order.find({ user: userId })
        .select(ORDER_SUMMARY_FIELDS)
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit)
        .lean(),
      Order.countDocuments({ user: userId }),
    ]);

    return res.status(200).json({
      success: true,
      data: {
        items: orders.map((o) => ({
          id: String(o._id),
          code: o.code,
          createdAt: o.createdAt,
          total: o.total,
          status: o.status,
          paymentStatus: o.paymentStatus,
          returnRequest: o.returnRequest || null,
        })),
        pagination: {
          page,
          limit,
          total,
          totalPages: Math.ceil(total / limit),
        },
      },
    });
  })
);

/**
 * GET /api/orders/:id - Chi tiết đơn hàng (chỉ chủ đơn hoặc admin)
 */
router.get(
  '/:id',
  authenticate,
  asyncHandler(async (req, res, next) => {
    if (!isValidObjectId(req.params.id)) {
      return next(new ErrorResponse('Id đơn hàng không hợp lệ', 400));
    }

    const order = await Order.findById(req.params.id).lean();
    if (!order) {
      return next(new ErrorResponse('Đơn hàng không tồn tại', 404));
    }

    const isOwner = String(order.user) === String(req.user._id || req.user.id);
    const isAdmin = req.user.role === 'admin';
    if (!isOwner && !isAdmin) {
      return next(new ErrorResponse('Không có quyền xem đơn hàng này', 403));
    }

    return res.status(200).json({
      success: true,
      data: {
        id: String(order._id),
        code: order.code,
        user: String(order.user),
        items: order.items,
        shippingAddress: order.shippingAddress,
        paymentMethod: order.paymentMethod,
        paymentStatus: order.paymentStatus,
        status: order.status,
        statusHistory: order.statusHistory,
        cancel: order.cancel || null,
        returnRequest: order.returnRequest || null,
        subtotal: order.subtotal,
        shippingFee: order.shippingFee,
        discount: order.discount,
        total: order.total,
        note: order.note,
        createdAt: order.createdAt,
        updatedAt: order.updatedAt,
      },
    });
  })
);

module.exports = router;
