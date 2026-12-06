/**
 * Sửa title/body của notification bị hỏng dấu tiếng Việt (dấu '?').
 *
 * Chạy:
 *   npm run fix:notifications
 *   npm run fix:notifications:dry
 *
 * - Đọc MONGODB_URI và SEED_CONFIRM từ .env (dotenv).
 * - Chặn database production qua src/utils/seedGuard.js.
 * - Chỉ $set title/body, không xóa và không đổi type/link/data/readAt.
 */
require('dotenv').config();
const mongoose = require('mongoose');
const Notification = require('../src/model/Notification');
const { assertSeedAllowed } = require('../src/utils/seedGuard');

const TEMPLATES = {
  order_new: (code) => ({
    title: 'Đơn hàng mới',
    body: `Có đơn hàng mới ${code}.`,
  }),
  order_confirmed: (code) => ({
    title: 'Đơn hàng đã được xác nhận',
    body: `Đơn ${code} đã được xác nhận.`,
  }),
  order_shipping: (code) => ({
    title: 'Đơn hàng đang được giao',
    body: `Đơn ${code} đang giao.`,
  }),
  order_delivered: (code) => ({
    title: 'Đơn hàng đã giao',
    body: `Đơn ${code} đã được giao thành công.`,
  }),
  order_cancelled_admin: (code) => ({
    title: 'Đơn hàng bị hủy',
    body: `Đơn ${code} đã bị hủy.`,
  }),
  order_cancelled_customer: (code) => ({
    title: 'Khách đã hủy đơn',
    body: `Khách đã hủy đơn ${code}.`,
  }),
  return_requested: (code) => ({
    title: 'Yêu cầu hoàn trả mới',
    body: `Đơn ${code} có yêu cầu hoàn trả mới.`,
  }),
  return_approved: (code) => ({
    title: 'Yêu cầu hoàn trả được duyệt',
    body: `Yêu cầu hoàn trả cho đơn ${code} đã được duyệt.`,
  }),
  return_rejected: (code) => ({
    title: 'Yêu cầu hoàn trả bị từ chối',
    body: `Yêu cầu hoàn trả cho đơn ${code} bị từ chối.`,
  }),
  return_received: (code) => ({
    title: 'Shop đã nhận hàng hoàn',
    body: `Shop đã nhận hàng hoàn cho đơn ${code}.`,
  }),
  return_refunded: (code) => ({
    title: 'Đã hoàn tiền',
    body: `Đơn ${code} đã được hoàn tiền.`,
  }),
  return_pickup_confirmed: (code) => ({
    title: 'Đã xác nhận lịch lấy hàng hoàn',
    body: `Shop đã xác nhận lịch lấy hàng hoàn cho đơn ${code}.`,
  }),
  order_completed: (code) => ({
    title: 'Đơn hàng hoàn tất',
    body: `Đơn ${code} đã hoàn tất.`,
  }),
};

const SUPPORTED_TYPES = Object.keys(TEMPLATES);
const GARBLED_PATTERN = /\?/;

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

const buildReplacement = (notification) => {
  const build = TEMPLATES[notification.type];
  if (!build) return null;

  const data =
    notification.data && typeof notification.data === 'object'
      ? notification.data
      : {};
  const orderCode = String(data.orderCode || '').trim();
  if (!orderCode) return null;

  return build(orderCode);
};

const findGarbledNotifications = async () =>
  Notification.find({
    type: { $in: SUPPORTED_TYPES },
    $or: [{ title: GARBLED_PATTERN }, { body: GARBLED_PATTERN }],
  })
    .select('_id type title body data createdAt')
    .sort({ createdAt: 1, _id: 1 })
    .lean();

const run = async () => {
  const args = parseArgs(process.argv.slice(2));
  const uri = process.env.MONGODB_URI;
  const dbName = assertSeedAllowed({
    uri,
    confirm: process.env.SEED_CONFIRM,
  });

  console.log(`Database muc tieu: ${dbName}`);
  console.log(`Che do: ${args.dryRun ? 'dry-run (khong ghi DB)' : 'ghi DB'}`);

  mongoose.set('autoIndex', false);
  await mongoose.connect(uri, {
    serverSelectionTimeoutMS: 10000,
    socketTimeoutMS: 45000,
    autoIndex: false,
  });

  try {
    const notifications = await findGarbledNotifications();
    const changes = [];
    let skippedMissingCode = 0;

    for (const notification of notifications) {
      const replacement = buildReplacement(notification);
      if (!replacement) {
        skippedMissingCode += 1;
        continue;
      }
      if (
        replacement.title === notification.title &&
        replacement.body === notification.body
      ) {
        continue;
      }
      changes.push({
        id: notification._id,
        type: notification.type,
        orderCode: String(
          (notification.data && notification.data.orderCode) || '',
        ),
        before: { title: notification.title, body: notification.body },
        after: replacement,
      });
    }

    console.log(`Tim thay notification hong: ${notifications.length}`);
    console.log(`Se sua: ${changes.length}`);
    if (skippedMissingCode > 0) {
      console.log(`Bo qua (thieu data.orderCode): ${skippedMissingCode}`);
    }

    if (args.dryRun) {
      console.log('\n=== DANH SACH DU KIEN SUA ===');
      for (const change of changes) {
        console.log(
          `[dry-run] ${change.id} | ${change.type} | ${change.orderCode}`,
        );
        console.log(`  title: ${change.before.title} -> ${change.after.title}`);
        console.log(`  body : ${change.before.body} -> ${change.after.body}`);
      }
      console.log('\nKhong ghi vao database (dry-run).');
      return;
    }

    if (changes.length > 0) {
      const operations = changes.map((change) => ({
        updateOne: {
          filter: { _id: change.id },
          update: {
            $set: {
              title: change.after.title,
              body: change.after.body,
            },
          },
        },
      }));
      await Notification.collection.bulkWrite(operations, { ordered: false });
    }

    console.log('\n=== KET QUA ===');
    console.log(`Da sua: ${changes.length}`);
    for (const change of changes) {
      console.log(
        `${change.id} | ${change.type} | ${change.orderCode} | ${change.after.title}`,
      );
    }
  } finally {
    if (mongoose.connection.readyState !== 0) {
      await mongoose.disconnect();
    }
  }
};

if (require.main === module) {
  run().catch((error) => {
    console.error(`Sua notification that bai: ${error.message}`);
    process.exitCode = 1;
  });
}

module.exports = {
  TEMPLATES,
  SUPPORTED_TYPES,
  parseArgs,
  buildReplacement,
  findGarbledNotifications,
  run,
};
