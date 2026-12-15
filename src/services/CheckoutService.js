const mongoose = require('mongoose');
const Order = require('../model/Order');
const Cart = require('../model/Cart');
const ErrorResponse = require('../utils/appError');
const {
  decrementStock,
  restoreStock,
  notifyLowStockForItems,
} = require('./ProductsServices');
const notificationService = require('./notificationService');

/**
 * MongoDB standalone (dev/test, mongodb-memory-server) không hỗ trợ
 * multi-document transaction. Ta dò một lần cho mỗi tiến trình rồi cache lại:
 * - replica set / sharded: dùng transaction để trừ kho + tạo đơn + xoá giỏ là
 *   một khối nguyên tử.
 * - standalone: fallback về luồng bù trừ thủ công (giữ hành vi cũ).
 */
let transactionSupport = null;

const detectTransactionSupport = async () => {
  if (transactionSupport !== null) return transactionSupport;
  // Chưa kết nối DB (unit test thuần) hoặc đang kết nối dở: dùng fallback.
  if (mongoose.connection.readyState !== 1 || !mongoose.connection.db) {
    return false;
  }
  try {
    const info = await mongoose.connection.db.admin().command({ hello: 1 });
    transactionSupport = Boolean(info && info.setName) || (info && info.msg === 'isdbgrid');
  } catch (error) {
    transactionSupport = false;
  }
  return transactionSupport;
};

const buildOrderDoc = ({ userId, orderPayload }) => ({
  ...orderPayload,
  user: userId,
  paymentStatus: 'unpaid',
  status: 'pending',
  expiresAt: new Date(Date.now() + Order.PENDING_TTL_MINUTES * 60 * 1000),
  statusHistory: [
    {
      status: 'pending',
      at: new Date(),
      by: userId,
      note: 'Tạo đơn hàng',
    },
  ],
});

/**
 * Xoá đúng dòng hàng đã chọn khỏi giỏ (hoặc cả giỏ). Ném 409 nếu giỏ đã đổi
 * giữa lúc đọc và lúc đặt hàng để tránh tạo đơn từ dữ liệu cũ.
 */
const removeFromCart = async (userId, selectedItemId, options = {}) => {
  if (selectedItemId) {
    const itemObjectId = new mongoose.Types.ObjectId(selectedItemId);
    const result = await Cart.updateOne(
      { user: userId, 'items._id': itemObjectId },
      { $pull: { items: { _id: itemObjectId } } },
      options,
    );

    if (!result.matchedCount) {
      throw new ErrorResponse('Giỏ hàng đã thay đổi, vui lòng thử lại', 409);
    }
    return;
  }

  const result = await Cart.deleteOne({ user: userId }, options);
  if (!result.deletedCount) {
    throw new ErrorResponse('Giỏ hàng đã thay đổi, vui lòng thử lại', 409);
  }
};

/**
 * Thông báo là tác vụ phụ: DB chưa kết nối (unit test) thì bỏ qua để không
 * chặn luồng đặt hàng. Mọi lỗi thông báo chỉ log, không làm hỏng đơn.
 */
const notifyOrderCreated = async ({ order, userId }) => {
  if (mongoose.connection.readyState !== 1) return;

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
};

/**
 * Luồng có transaction: trừ kho + tạo đơn + xoá giỏ nằm trong cùng một
 * transaction nên không thể lệch kho dù bước nào lỗi.
 */
const createOrderTransactional = async ({ userId, selectedItemId, deductions, orderDoc }) => {
  const session = await mongoose.startSession();
  let order = null;

  try {
    await session.withTransaction(async () => {
      await decrementStock(deductions, { session, skipNotifications: true });
      const [created] = await Order.create([orderDoc], { session });
      order = created;
      await removeFromCart(userId, selectedItemId, { session });
    });
  } finally {
    await session.endSession();
  }

  // Chỉ chạy sau khi commit: đọc lại tồn kho đã cập nhật + gửi thông báo.
  try {
    await notifyLowStockForItems(deductions);
  } catch (e) { console.warn('[notification] low stock hook failed:', (e && e.name) || 'Error'); }
  await notifyOrderCreated({ order, userId });

  return order;
};

/**
 * Luồng fallback (standalone, không có transaction): giữ thứ tự trừ kho ->
 * tạo đơn -> xoá giỏ và bù trừ thủ công nếu lỗi. Vẫn có thể lệch kho nếu
 * tiến trình chết giữa chừng; cần replica set để đảm bảo tuyệt đối.
 */
const createOrderCompensating = async ({ userId, selectedItemId, deductions, orderDoc }) => {
  let stockDeducted = false;
  let order = null;
  let shouldCompensate = false;

  try {
    await decrementStock(deductions);
    stockDeducted = true;

    order = await Order.create(orderDoc);
    await removeFromCart(userId, selectedItemId);
    await notifyOrderCreated({ order, userId });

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
};

async function createOrder({ userId, orderPayload, selectedItemId }) {
  const deductions = (orderPayload.items || []).map((item) => ({
    productId: item.product,
    variantSku: item.sku,
    qty: item.qty,
  }));
  const orderDoc = buildOrderDoc({ userId, orderPayload });

  if (await detectTransactionSupport()) {
    return createOrderTransactional({ userId, selectedItemId, deductions, orderDoc });
  }

  return createOrderCompensating({ userId, selectedItemId, deductions, orderDoc });
}

module.exports = { createOrder };
