const Order = require('../model/Order');
const ErrorResponse = require('../utils/appError');
const { restoreStock } = require('./ProductsServices');

const orderError = (code, message, statusCode) => {
  const error = new ErrorResponse(message, statusCode);
  error.code = code;
  return error;
};

const buildRestoreLines = (order) =>
  (order.items || []).map((item, index) => {
    const qty = Number(item.qty);
    const key = `${String(order._id)}:${index}:${String(item.product)}:${String(item.sku || '')}:${qty}`;
    return {
      key,
      restoreKey: key,
      productId: item.product,
      variantSku: item.sku,
      qty,
    };
  });

const restoreCancelledOrderStock = async (order) => {
  if (!order || String(order.status) !== 'cancelled') {
    return { ok: true, skipped: true };
  }
  if (order.stockRestoredAt) {
    return { ok: true, skipped: true };
  }

  const lines = buildRestoreLines(order);
  const done = new Set(
    (order.stockRestoreLines || [])
      .filter((line) => line && line.restoredAt)
      .map((line) => String(line.key)),
  );
  const failures = [];

  for (const line of lines) {
    if (done.has(line.key)) continue;

    try {
      const restoreResult = await restoreStock([line]);
      const blocking = (restoreResult.skipped || []).find(
        (entry) => entry.reason !== 'already_restored',
      );
      if (blocking) {
        failures.push({ key: line.key, reason: blocking.reason });
        continue;
      }

      await Order.findOneAndUpdate(
        {
          _id: order._id,
          status: 'cancelled',
          'stockRestoreLines.key': { $ne: line.key },
        },
        {
          $addToSet: {
            stockRestoreLines: {
              key: line.key,
              productId: line.productId,
              variantSku: line.variantSku,
              qty: line.qty,
              restoredAt: new Date(),
            },
          },
        },
        { new: true },
      );
    } catch (error) {
      console.warn('[order-restock] hoan kho mot dong that bai:', (error && error.name) || 'Error');
      failures.push({
        key: line.key,
        reason: 'error',
      });
    }
  }

  if (failures.length) {
    const reasons = [...new Set(failures.map((entry) => entry.reason))].join(',');
    console.error(
      `[order-restock] don=${String(order._id)} dong_that_bai=${failures.length} ly_do=${reasons}`,
    );
    throw orderError(
      'ORDER_RESTOCK_FAILED',
      'Đơn đã hủy nhưng hoàn kho thất bại, cần xử lý thủ công',
      500,
    );
  }

  const markFilter = {
    _id: order._id,
    status: 'cancelled',
    stockRestoredAt: null,
  };
  if (lines.length > 0) {
    markFilter.stockRestoreLines = { $size: lines.length };
  }

  const marked = await Order.findOneAndUpdate(
    markFilter,
    { $set: { stockRestoredAt: new Date() }, $unset: { stockRestorePending: 1 } },
    { new: true },
  );

  if (!marked) {
    throw orderError('ORDER_STATUS_CONFLICT', 'Đơn hàng đã thay đổi trạng thái', 409);
  }

  return {
    ok: true,
    restored: lines.length,
    stockRestoredAt: marked.stockRestoredAt,
  };
};

const cancelledNeedingRestockFilter = () => ({
  status: 'cancelled',
  stockRestorePending: true,
  $or: [{ stockRestoredAt: null }, { stockRestoredAt: { $exists: false } }],
});

const findCancelledOrdersNeedingRestock = ({ batchSize = 50 } = {}) =>
  Order.find(cancelledNeedingRestockFilter()).limit(batchSize);

module.exports = {
  buildRestoreLines,
  cancelledNeedingRestockFilter,
  findCancelledOrdersNeedingRestock,
  restoreCancelledOrderStock,
};
