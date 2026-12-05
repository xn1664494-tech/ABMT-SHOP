/**
 * Backfill shipment info for orders missing carrier or trackingCode.
 *
 *   node scripts/backfillShipping.js
 *
 * Idempotent: orders that already have both shipment.carrier and shipment.trackingCode are skipped.
 * Does NOT run automatically.
 */
require('dotenv').config();

const Order = require('../src/model/Order');
const { SHIPPING_CARRIERS, generateUniqueTrackingCode, normalizeCarrierName } = require('../src/config/shippingCarriers');

const TARGET_STATUSES = ['shipping', 'delivered', 'completed'];

function pickRandomCarrier() {
  return SHIPPING_CARRIERS[Math.floor(Math.random() * SHIPPING_CARRIERS.length)];
}

async function backfillShipping({ log = console.log } = {}) {
  const cursor = Order.find({
    status: { $in: TARGET_STATUSES },
    $or: [
      { 'shipment.carrier': { $in: [null, ''] } },
      { 'shipment.trackingCode': { $in: [null, ''] } },
      { shipment: null },
    ],
  }).cursor();

  let updated = 0;
  let skipped = 0;
  let failed = 0;

  for await (const order of cursor) {
    try {
      const carrierRaw = order.shipment && order.shipment.carrier ? String(order.shipment.carrier).trim() : '';
      const trackingRaw = order.shipment && order.shipment.trackingCode ? String(order.shipment.trackingCode).trim() : '';
      if (carrierRaw && trackingRaw) {
        skipped += 1;
        continue;
      }

      const carrier = carrierRaw ? normalizeCarrierName(carrierRaw) : pickRandomCarrier().name;
      let trackingCode = trackingRaw;
      if (!trackingCode) {
        trackingCode = await generateUniqueTrackingCode(carrier, { OrderModel: Order, excludeOrderId: order._id });
      }

      const res = await Order.updateOne(
        {
          _id: order._id,
          $or: [
            { 'shipment.carrier': { $in: [null, ''] } },
            { 'shipment.trackingCode': { $in: [null, ''] } },
            { shipment: null },
          ],
        },
        {
          $set: {
            'shipment.carrier': carrier,
            'shipment.trackingCode': trackingCode,
          },
        },
      );
      if (res && res.modifiedCount) updated += 1;
      else skipped += 1;
    } catch (err) {
      failed += 1;
      log(`[backfill-shipping] failed ${order && order.code ? order.code : order && order._id}: ${err.message}`);
    }
  }

  const summary = { updated, skipped, failed };
  log(`[backfill-shipping] updated=${updated} skipped=${skipped} failed=${failed}`);
  return summary;
}

async function main() {
  const { connectDB, disconnectDB } = require('../src/config/db');
  await connectDB();
  try {
    await backfillShipping();
  } finally {
    await disconnectDB();
  }
}

if (require.main === module) {
  main().catch((error) => {
    console.error(`[backfill-shipping] that bai: ${error.message}`);
    process.exitCode = 1;
  });
}

module.exports = { backfillShipping, main };