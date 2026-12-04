'use strict';

const crypto = require('crypto');

const SHIPPING_CARRIERS = Object.freeze([
  { code: 'EXPRESS', name: 'Express', prefix: 'exp' },
  { code: 'AHAMOVE', name: 'Ahamove', prefix: 'aha' },
  { code: 'GHTK', name: 'GHTK', prefix: 'ghtk' },
  { code: 'BE', name: 'Be', prefix: 'be' },
  { code: 'GREENSM', name: 'GreenSM', prefix: 'gsm' },
  { code: 'LALAMOVE', name: 'Lalamove', prefix: 'lal' },
]);

const CARRIER_CODES = new Set(SHIPPING_CARRIERS.map((c) => c.code));

const findCarrier = (value) => {
  const key = String(value || '').trim();
  if (!key) return null;
  const upper = key.toUpperCase();
  return (
    SHIPPING_CARRIERS.find((c) => c.code === upper) ||
    SHIPPING_CARRIERS.find((c) => c.name.toUpperCase() === upper) ||
    SHIPPING_CARRIERS.find((c) => c.prefix.toUpperCase() === upper) ||
    null
  );
};

const normalizeCarrierName = (value) => {
  const carrier = findCarrier(value);
  if (carrier) return carrier.name;
  const raw = String(value || '').trim();
  return raw;
};

const isKnownCarrier = (value) => Boolean(findCarrier(value));

const randomDigits = (length) => {
  let out = '';
  while (out.length < length) {
    out += crypto.randomInt(0, 10).toString();
  }
  return out.slice(0, length);
};

const generateTrackingCode = (carrierCode) => {
  const carrier = findCarrier(carrierCode) || SHIPPING_CARRIERS[0];
  return `${carrier.prefix}-${randomDigits(14)}`;
};

const generateUniqueTrackingCode = async (carrierCode, { OrderModel, excludeOrderId } = {}) => {
  const Order = OrderModel || require('../model/Order');
  for (let attempt = 0; attempt < 5; attempt += 1) {
    const code = generateTrackingCode(carrierCode);
    const filter = { 'shipment.trackingCode': code };
    if (excludeOrderId) filter._id = { $ne: excludeOrderId };
    // eslint-disable-next-line no-await-in-loop
    const exists = await Order.exists(filter);
    if (!exists) return code;
  }
  const err = new Error('Không thể tạo mã vận đơn duy nhất, vui lòng thử lại');
  err.statusCode = 409;
  err.code = 'TRACKING_CODE_GENERATION_FAILED';
  throw err;
};

module.exports = {
  SHIPPING_CARRIERS,
  CARRIER_CODES,
  findCarrier,
  isKnownCarrier,
  normalizeCarrierName,
  generateTrackingCode,
  generateUniqueTrackingCode,
};
