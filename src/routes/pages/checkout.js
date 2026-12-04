const express = require('express');
const asyncHandler = require('../../utils/asyncHandler');
const User = require('../../model/User');
const Cart = require('../../model/Cart');
const CartService = require('../../services/CartService');
const { getFlash } = require('../../utils/flash');
const { maskPhone } = require('../../utils/maskPhone');
const { isValidObjectId, buildLoginRedirect } = require('./_helpers');

const router = express.Router();

// Trang thanh toán (HTML) - yêu cầu đăng nhập
router.get('/checkout', asyncHandler(async (req, res, next) => {
  if (!res.locals.currentUser) {
    // Giỏ guest bị gộp khi đăng nhập nên _id item có thể đổi: chỉ giữ /checkout.
    return res.redirect(302, buildLoginRedirect(req, '/checkout'));
  }

  const cartId = req.cookies ? req.cookies.cartId : undefined;

  // Xác định giỏ: ưu tiên user, chuyển/gộp giỏ guest nếu cần.
  const cart = await CartService.resolveCartForRequest({
    userId: res.locals.currentUser.id,
    cartId,
    createIfMissing: false,
    res,
    mergeOnConflict: 'clamp',
  });

  const rawItemId = req.query.item;
  let selectedItemId = null;
  if (rawItemId !== undefined) {
    if (typeof rawItemId !== 'string' || !isValidObjectId(rawItemId)) {
      return res.redirect(302, '/cart?error=' + encodeURIComponent('Mã sản phẩm trong giỏ không hợp lệ'));
    }
    selectedItemId = rawItemId;
  }

  let items = cart ? cart.items : [];
  if (selectedItemId) {
    items = items.filter((item) => String(item._id) === selectedItemId);
    if (items.length === 0) {
      return res.redirect(302, '/cart?error=' + encodeURIComponent('Sản phẩm không tồn tại trong giỏ hàng'));
    }
  }

  if (items.length === 0) {
    return res.redirect(302, '/cart');
  }

  const { subtotal, shippingFee, total, count } = CartService.buildSummary(items);

  // Lấy địa chỉ đã lưu của user
  const user = await User.findById(res.locals.currentUser.id).select('addresses phone phoneVerified phoneVerifiedAt').lean();
  const savedAddresses = (user && user.addresses) || [];

  // Bổ sung thông tin hiển thị sản phẩm (không đổi API/model).
  const populatedCart = cart ? await Cart.findOne({ _id: cart._id })
    .populate('items.product', 'name slug images')
    .lean() : null;
  const populatedItems = populatedCart && Array.isArray(populatedCart.items) ? populatedCart.items : [];
  const populatedById = new Map(populatedItems.map((it) => [String(it._id), it]));

  const lines = items.map((item) => {
    const populated = populatedById.get(String(item._id)) || item;
    const product = populated.product && typeof populated.product === 'object' ? populated.product : {};
    const quantity = Number(item.qty) || 0;
    const unitPrice = Number(item.unitPrice) || 0;
    return {
      productName: product.name || item.sku || 'Sản phẩm',
      productSlug: product.slug || '',
      image: Array.isArray(product.images) && product.images[0] ? product.images[0] : '',
      sku: item.sku || '',
      size: item.size || '',
      color: item.color || '',
      quantity,
      unitPrice,
      lineTotal: unitPrice * quantity,
    };
  });

  const paymentMethods = ['cod', 'bank_transfer'];

  const role = res.locals.currentUser.role || 'customer';
  const requirePhoneVerified = String(process.env.REQUIRE_PHONE_VERIFIED || 'true') !== 'false';
  const phoneVerified = Boolean(user && user.phoneVerified) || role === 'admin';
  const phoneMasked = maskPhone((user && user.phone) || null);
  // Giữ nguyên toàn bộ query của trang thanh toán (kể cả ?item=...) khi quay lại từ /profile.
  const checkoutNext = typeof req.originalUrl === 'string' && req.originalUrl.startsWith('/')
    ? req.originalUrl
    : '/checkout';

  const flash = getFlash(req);
  if (cart && cart.mergeAdjusted) {
    flash.push({
      type: 'info',
      message: 'Một số sản phẩm đã được điều chỉnh số lượng',
    });
  }

  res.set('Cache-Control', 'no-store');
  res.render('pages/checkout', {
    title: 'Thanh toán',
    flash,
    locals: {
      lines,
      subtotal,
      shippingFee,
      total,
      count,
      savedAddresses,
      paymentMethods,
      itemId: selectedItemId || '',
      flash,
      currentUser: res.locals.currentUser,
      cartCount: count,
    },
    phoneVerified,
    requirePhoneVerified,
    phoneMasked,
    phoneVerifyNext: encodeURIComponent(checkoutNext),
    cartCount: count,
  });
}));

module.exports = router;
