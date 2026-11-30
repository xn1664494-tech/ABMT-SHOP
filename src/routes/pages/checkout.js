const express = require('express');
const asyncHandler = require('../../utils/asyncHandler');
const User = require('../../model/User');
const CartService = require('../../services/CartService');
const { getFlash } = require('../../utils/flash');
const { isValidObjectId } = require('./_helpers');

const router = express.Router();

// Trang thanh toán (HTML) - yêu cầu đăng nhập
router.get('/checkout', asyncHandler(async (req, res, next) => {
  if (!res.locals.currentUser) {
    return res.redirect(302, '/login?next=/checkout');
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

  const lines = items.map((item) => ({
    productName: item.sku || 'Sản phẩm',
    quantity: item.qty,
    unitPrice: item.unitPrice,
  }));

  const paymentMethods = ['cod', 'bank_transfer'];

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
      savedAddresses,
      paymentMethods,
      itemId: selectedItemId || '',
      flash,
    },
    phoneVerified: Boolean((user && user.phoneVerified) || false),
    cartCount: count,
  });
}));

module.exports = router;
