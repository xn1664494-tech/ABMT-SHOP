const mongoose = require('mongoose');

const toCartItemResponse = (item) => {
  const source = item || {};
  const plain = typeof source.toObject === 'function' ? source.toObject() : source;
  const response = {
    product: plain.product ? String(plain.product) : '',
    sku: plain.sku,
    size: plain.size ?? null,
    color: plain.color ?? null,
    qty: plain.qty,
    unitPrice: plain.unitPrice,
  };

  if (plain._id || plain.id) {
    response.id = String(plain._id || plain.id);
  }
  if (source.unavailable || plain.unavailable) {
    response.unavailable = true;
  }
  if (source.priceStale || plain.priceStale) {
    response.priceStale = true;
  }

  return response;
};

const toCartItemsResponse = (items = []) => (items || []).map(toCartItemResponse);

const ensureCartItemIds = (cart) => {
  let changed = false;

  for (const item of (cart && cart.items) || []) {
    if (!item._id) {
      item._id = new mongoose.Types.ObjectId();
      changed = true;
    }
  }

  return changed;
};

module.exports = {
  ensureCartItemIds,
  toCartItemResponse,
  toCartItemsResponse,
};
