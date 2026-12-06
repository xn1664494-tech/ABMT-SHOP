/**
 * Seed tồn kho ngẫu nhiên cho biến thể sản phẩm.
 *
 * Chạy:
 *   npm run seed:inventory
 *   npm run seed:inventory:dry
 *   node scripts/seed-random-inventory.js --only-empty
 *
 * - Đọc MONGODB_URI và SEED_CONFIRM từ .env (dotenv).
 * - Chỉ xử lý sản phẩm chưa bị xóa mềm (isDeleted != true).
 * - Gán stock ngẫu nhiên đều trong khoảng [10, 200] cho từng SKU.
 * - Chỉ $set variants[i].stock theo chỉ số, không chạy validator/save().
 */
require('dotenv').config();
const mongoose = require('mongoose');
const Product = require('../src/model/Products');
const { assertSeedAllowed } = require('../src/utils/seedGuard');

const MIN_STOCK = 10;
const MAX_STOCK = 200;

const parseArgs = (argv = []) => {
  const parsed = { dryRun: false, onlyEmpty: false };

  for (const arg of argv) {
    if (arg === '--dry-run') {
      parsed.dryRun = true;
      continue;
    }
    if (arg === '--only-empty') {
      parsed.onlyEmpty = true;
      continue;
    }
    throw new Error(
      `Tham so khong hop le: ${arg}. Chi dung --dry-run va --only-empty.`,
    );
  }

  return parsed;
};

// Số nguyên ngẫu nhiên trong [MIN_STOCK, MAX_STOCK], phân bố đều.
const randomStock = () =>
  MIN_STOCK + Math.floor(Math.random() * (MAX_STOCK - MIN_STOCK + 1));

const buildPlan = (products, { onlyEmpty = false } = {}) => {
  const updates = [];
  const assignments = [];
  const affectedProductIds = new Set();

  for (const product of products) {
    const variants = Array.isArray(product.variants) ? product.variants : [];
    const set = {};

    variants.forEach((variant, index) => {
      const currentStock = Number(variant.stock) || 0;
      if (onlyEmpty && currentStock > 0) return;

      const stock = randomStock();
      set[`variants.${index}.stock`] = stock;
      assignments.push({
        productId: String(product._id),
        variantIndex: index,
        sku: variant.sku || '',
        previousStock: currentStock,
        stock,
      });
      affectedProductIds.add(String(product._id));
    });

    if (Object.keys(set).length > 0) {
      updates.push({ productId: product._id, set });
    }
  }

  return { updates, assignments, affectedProductCount: affectedProductIds.size };
};

const summarize = (assignments) => {
  if (assignments.length === 0) {
    return { count: 0, min: 0, max: 0, average: 0, outOfRange: 0 };
  }

  let min = assignments[0].stock;
  let max = assignments[0].stock;
  let sum = 0;
  let outOfRange = 0;

  for (const item of assignments) {
    min = Math.min(min, item.stock);
    max = Math.max(max, item.stock);
    sum += item.stock;
    if (item.stock < MIN_STOCK || item.stock > MAX_STOCK) outOfRange += 1;
  }

  return {
    count: assignments.length,
    min,
    max,
    average: Number((sum / assignments.length).toFixed(2)),
    outOfRange,
  };
};

const run = async () => {
  const args = parseArgs(process.argv.slice(2));
  const uri = process.env.MONGODB_URI;
  const dbName = assertSeedAllowed({
    uri,
    confirm: process.env.SEED_CONFIRM,
  });

  console.log(`Database muc tieu: ${dbName}`);
  console.log(
    `Che do: ${args.dryRun ? 'dry-run (khong ghi DB)' : 'ghi DB'} | Pham vi: ${
      args.onlyEmpty ? 'chi SKU stock <= 0' : 'tat ca SKU'
    }`,
  );

  mongoose.set('autoIndex', false);
  await mongoose.connect(uri, {
    serverSelectionTimeoutMS: 10000,
    socketTimeoutMS: 45000,
    autoIndex: false,
  });

  try {
    const products = await Product.find({ isDeleted: { $ne: true } })
      .select('_id name variants')
      .lean();

    const { updates, assignments, affectedProductCount } = buildPlan(products, {
      onlyEmpty: args.onlyEmpty,
    });
    const stats = summarize(assignments);

    if (!args.dryRun && updates.length > 0) {
      // Dùng native bulkWrite để chỉ $set đúng các trường stock theo chỉ số:
      // bỏ qua timestamps, validator và middleware của Mongoose.
      const operations = updates.map(({ productId, set }) => ({
        updateOne: {
          filter: { _id: productId },
          update: { $set: set },
        },
      }));
      await Product.collection.bulkWrite(operations, { ordered: false });
    }

    console.log('\n=== TONG KET ===');
    if (args.dryRun) console.log('(Du kien, chua ghi vao database)');
    console.log(`Tong san pham da quet: ${products.length}`);
    console.log(`So san pham: ${affectedProductCount}`);
    console.log(`SKU da cap nhat: ${stats.count}`);
    console.log(`Stock nho nhat: ${stats.min}`);
    console.log(`Stock lon nhat: ${stats.max}`);
    console.log(`Stock trung binh: ${stats.average}`);
    console.log(`SKU ngoai khoang ${MIN_STOCK}-${MAX_STOCK}: ${stats.outOfRange}`);

    if (stats.outOfRange !== 0) {
      throw new Error('Phat hien stock ngoai khoang cho phep.');
    }
  } finally {
    if (mongoose.connection.readyState !== 0) {
      await mongoose.disconnect();
    }
  }
};

if (require.main === module) {
  run().catch((error) => {
    console.error(`Seed ton kho that bai: ${error.message}`);
    process.exitCode = 1;
  });
}

module.exports = {
  MIN_STOCK,
  MAX_STOCK,
  parseArgs,
  randomStock,
  buildPlan,
  summarize,
  run,
};
