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

    // Thông báo là tác vụ phụ: DB chưa kết nối (unit test) thì bỏ qua để không
    // chặn luồng đặt hàng; môi trường thật Order.create đã cần DB nên readyState = 1.
    if (mongoose.connection.readyState === 1) {
      const orderCode = order.code || String(order._id);

      try {
        await notificationService.notify({
          to: userId,
          type: 'order_placed',
          title: 'Đặt hàng thành công',
          body: 'Đơn ' + orderCode + ' đã được ghi nhận, đang chờ shop xác nhận.',
          // Link khác nhau theo từng đơn nên dedupe user+type+link không nuốt
          // mất thông báo của hai đơn liên tiếp trong 60 giây.
          link: '/account/orders/' + encodeURIComponent(orderCode),
          data: { orderCode },
        });
      } catch (e) { console.warn('[notification] order placed hook failed:', (e && e.name) || 'Error'); }

      try {
        await notificationService.notifyStaff({
          section: 'orders',
          type: 'order_new',
          title: 'Đơn hàng mới',
          body: 'Có đơn hàng mới ' + (order.code || '') + '.',
          link: '/admin/orders/' + encodeURIComponent(order.code || String(order._id)),
          data: { orderCode: order.code || '' },
        });
      } catch (e) { console.warn('[notification] new order hook failed:', (e && e.name) || 'Error'); }
    }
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
