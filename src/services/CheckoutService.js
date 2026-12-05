const mongoose = require('mongoose');
const Order = require('../model/Order');
const Cart = require('../model/Cart');
const ErrorResponse = require('../utils/appError');
const { decrementStock, restoreStock } = require('./ProductsServices');
const notificationService = require('./notificationService');

async function createOrder({ userId, orderPayload, selectedItemId }) {
  const deductions = (orderPayload.items || []).map((item) => ({
    productId: item.product,
    variantSku: item.sku,
    qty: item.qty,
  }));

  let stockDeducted = false;
  let order = null;
  let shouldCompensate = false;

  try {
    await decrementStock(deductions);
    stockDeducted = true;

    order = await Order.create({
      ...orderPayload,
      user: userId,
      paymentStatus: 'unpaid',
      status: 'pending',
      expiresAt: new Date(
        Date.now() + Order.PENDING_TTL_MINUTES * 60 * 1000
      ),
      statusHistory: [
        {
          status: 'pending',
          at: new Date(),
          by: userId,
          note: 'Tạo đơn hàng',
        },
      ],
    });

    if (selectedItemId) {
      const itemObjectId = new mongoose.Types.ObjectId(selectedItemId);
      const result = await Cart.updateOne(
        { user: userId, 'items._id': itemObjectId },
        { $pull: { items: { _id: itemObjectId } } }
      );

      if (!result.matchedCount) {
        throw new ErrorResponse('Giỏ hàng đã thay đổi, vui lòng thử lại', 409);
      }
    } else {
      const result = await Cart.deleteOne({ user: userId });

      if (!result.deletedCount) {
        throw new ErrorResponse('Giỏ hàng đã thay đổi, vui lòng thử lại', 409);
      }
    }

    try {
      await notificationService.notifyStaff({
        section: 'orders',
        type: 'order_new',
        title: '??n h?ng m?i',
        body: 'C? ??n h?ng m?i ' + (order.code || '') + '.',
        link: '/admin/orders/' + encodeURIComponent(order.code || String(order._id)),
        data: { orderCode: order.code || '' },
      });
    } catch (e) { console.warn('[notification] new order hook failed:', (e && e.name) || 'Error'); }
    return order;
  } catch (error) {
    shouldCompensate = true;
    throw error;
  } finally {
    if (shouldCompensate && stockDeducted) {
      try {
        if (!order) {
          await restoreStock(deductions);
        } else {
          const deleted = await Order.deleteOne({ _id: order._id, status: 'pending' });
          if (deleted.deletedCount === 1) {
            await restoreStock(deductions);
          } else {
            console.error(`[checkout] don=${String(order._id)} khong xoa duoc nen khong hoan kho`);
          }
        }
      } catch (cleanupError) {
        console.error(
          `[checkout] compensation that bai don=${order ? String(order._id) : 'none'} loi=${(cleanupError && cleanupError.name) || 'Error'}`,
        );
      }
    }
  }
}

module.exports = { createOrder };
