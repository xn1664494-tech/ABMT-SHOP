/**
 * Xóa field deprecated `district` khỏi addresses (User) và shippingAddress (Order).
 *
 * Chạy:
 *   npm run fix:address-district -- --dry-run
 *   npm run fix:address-district
 *
 * Cần MONGODB_URI và SEED_CONFIRM=<dbName>. Chặn database production qua src/utils/seedGuard.js.
 * Script chỉ chạy khi được gọi rõ ràng; không tự chạy trên DB.
 */
'use strict';

require('dotenv').config();

const mongoose = require('mongoose');
const User = require('../src/model/User');
const Order = require('../src/model/Order');
const { assertSeedAllowed } = require('../src/utils/seedGuard');

const parseArgs = (argv = []) => {
  const parsed = { dryRun: false };
  for (const arg of argv) {
    if (arg === '--dry-run') {
      parsed.dryRun = true;
      continue;
    }
    throw new Error(`Tham so khong hop le: ${arg}. Chi dung --dry-run.`);
  }
  return parsed;
};

const run = async () => {
  const { dryRun } = parseArgs(process.argv.slice(2));
  const uri = process.env.MONGODB_URI;
  const dbName = assertSeedAllowed({
    uri,
    confirm: process.env.SEED_CONFIRM,
  });

  console.log(`Database muc tieu: ${dbName}`);
  console.log(`Che do: ${dryRun ? 'dry-run (khong ghi DB)' : 'ghi DB'}`);

  mongoose.set('autoIndex', false);
  await mongoose.connect(uri, {
    serverSelectionTimeoutMS: 10000,
    socketTimeoutMS: 45000,
    autoIndex: false,
  });

  try {
    const userFilter = { 'addresses.district': { $exists: true } };
    const orderFilter = { 'shippingAddress.district': { $exists: true } };

    if (dryRun) {
      const userMatches = await User.countDocuments(userFilter).setOptions({ includeDeleted: true });
      const orderMatches = await Order.countDocuments(orderFilter).setOptions({ includeDeleted: true });
      console.log(`User addresses.district: ${userMatches} document(s) would be updated`);
      console.log(`Order shippingAddress.district: ${orderMatches} document(s) would be updated`);
      return;
    }

    const userResult = await User.updateMany(
      userFilter,
      { $unset: { 'addresses.$[addr].district': '' } },
      { arrayFilters: [{ 'addr.district': { $exists: true } }] },
    );
    const orderResult = await Order.updateMany(
      orderFilter,
      { $unset: { 'shippingAddress.district': '' } },
    );

    console.log(`User addresses.district: ${userResult.modifiedCount || 0} document(s) modified`);
    console.log(`Order shippingAddress.district: ${orderResult.modifiedCount || 0} document(s) modified`);
  } finally {
    await mongoose.disconnect();
  }
};

if (require.main === module) {
  run().catch((error) => {
    console.error(error && error.message ? error.message : error);
    process.exitCode = 1;
  });
}

module.exports = { parseArgs, run };
