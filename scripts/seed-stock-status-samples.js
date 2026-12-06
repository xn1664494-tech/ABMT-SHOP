/**
 * Seed ngẫu nhiên 6 sản phẩm để thử trạng thái tồn kho:
 * - 3 sản phẩm đầu: toàn bộ biến thể stock = 0 (Hết hàng).
 * - 3 sản phẩm sau: mỗi biến thể stock ngẫu nhiên 1..5 (Sắp hết hàng).
 *
 * Chạy:
 *   SEED_CONFIRM=<dbName> npm run seed:stock-samples
 *   SEED_CONFIRM=<dbName> npm run seed:stock-samples:dry
 *   SEED_CONFIRM=<dbName> npm run seed:stock-samples -- --exclude=slug-test-1,slug-test-2
 *
 * Chỉ $set variants[i].stock, không dùng save(), không xóa và không đổi
 * trường nào khác. Không kích hoạt thông báo.
 */
require('dotenv').config();
const mongoose = require('mongoose');
const Product = require('../src/model/Products');
const { assertSeedAllowed } = require('../src/utils/seedGuard');

const SAMPLE_SIZE = 6;
const OUT_OF_STOCK_COUNT = 3;
const LOW_STOCK_MIN = 1;
const LOW_STOCK_MAX = 5;

const printUsage = () => {
  console.log('Cách dùng: node scripts/seed-stock-status-samples.js [--dry-run] [--exclude=slug1,slug2]');
};

const parseExclude = (value) => String(value || '')
  .split(',')
  .map((slug) => slug.trim().toLowerCase())
  .filter(Boolean);

const parseArgs = (argv) => {
  const args = { dryRun: false, exclude: [] };

  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    if (arg === '--dry-run') {
      args.dryRun = true;
    } else if (arg === '--exclude' && argv[index + 1] && !argv[index + 1].startsWith('--')) {
      args.exclude = parseExclude(argv[index + 1]);
      index += 1;
    } else if (arg.startsWith('--exclude=')) {
      args.exclude = parseExclude(arg.slice('--exclude='.length));
    } else if (arg === '--help' || arg === '-h') {
      printUsage();
      process.exit(0);
    }
  }

  return args;
};

const randomInt = (min, max) => Math.floor(Math.random() * (max - min + 1)) + min;

const shuffle = (list) => {
  const result = list.slice();
  for (let index = result.length - 1; index > 0; index -= 1) {
    const swapWith = Math.floor(Math.random() * (index + 1));
    [result[index], result[swapWith]] = [result[swapWith], result[index]];
  }
  return result;
};

const buildPlans = (products, exclude) => {
  const excluded = new Set(exclude);
  const eligible = products.filter((product) => {
    const slug = String(product.slug || '').toLowerCase();
    return !excluded.has(slug)
      && Array.isArray(product.variants)
      && product.variants.length > 0;
  });

  if (eligible.length < SAMPLE_SIZE) {
    throw new Error(`Cần ít nhất ${SAMPLE_SIZE} sản phẩm hợp lệ, chỉ tìm thấy ${eligible.length}.`);
  }

  return shuffle(eligible).slice(0, SAMPLE_SIZE).map((product, index) => {
    const group = index < OUT_OF_STOCK_COUNT ? 'out' : 'low';
    return {
      product,
      group,
      variants: product.variants.map((variant) => ({
        sku: variant.sku,
        size: variant.size,
        color: variant.color,
        stock: group === 'out' ? 0 : randomInt(LOW_STOCK_MIN, LOW_STOCK_MAX),
      })),
    };
  });
};

const formatVariantStock = (variants) => variants
  .map((variant) => `${variant.sku}=${variant.stock}`)
  .join(', ');

const printReport = ({ dbName, dryRun, exclude, plans }) => {
  console.log(`Database: ${dbName}`);
  console.log(`Chế độ: ${dryRun ? 'DRY-RUN (không ghi DB)' : 'GHI DB'}`);
  if (exclude.length) {
    console.log(`Loại trừ slug: ${exclude.join(', ')}`);
  }
  console.log('');
  console.log('STT | Nhóm      | Sản phẩm | Slug | SKU | Stock từng SKU');

  plans.forEach((plan, index) => {
    console.log(
      `${String(index + 1).padStart(3, ' ')} | `
      + `${plan.group === 'out' ? 'Hết hàng ' : 'Sắp hết  '} | `
      + `${plan.product.name} | ${plan.product.slug} | ${plan.variants.length} | `
      + `${formatVariantStock(plan.variants)}`,
    );
  });

  const outSkus = plans
    .filter((plan) => plan.group === 'out')
    .reduce((total, plan) => total + plan.variants.length, 0);
  const lowSkus = plans
    .filter((plan) => plan.group === 'low')
    .reduce((total, plan) => total + plan.variants.length, 0);

  console.log('');
  console.log(`Tổng SKU hết hàng: ${outSkus}`);
  console.log(`Tổng SKU sắp hết: ${lowSkus}`);
};

const writePlans = async (plans) => {
  const operations = [];

  plans.forEach((plan) => {
    plan.variants.forEach((variant) => {
      operations.push({
        updateOne: {
          filter: {
            _id: plan.product._id,
            'variants.sku': variant.sku,
          },
          update: { $set: { 'variants.$.stock': variant.stock } },
        },
      });
    });
  });

  // Dùng raw collection để không bị Mongoose tự thêm updatedAt: chỉ stock đổi.
  const result = await Product.collection.bulkWrite(operations, { ordered: false });
  console.log('');
  console.log(`Đã cập nhật ${result.modifiedCount}/${operations.length} biến thể.`);
};

const run = async () => {
  const args = parseArgs(process.argv.slice(2));
  const uri = process.env.MONGODB_URI;
  const dbName = assertSeedAllowed({
    uri,
    confirm: process.env.SEED_CONFIRM,
  });

  await mongoose.connect(uri, { serverSelectionTimeoutMS: 10000 });

  try {
    const products = await Product.find({
      isDeleted: { $ne: true },
      'variants.0': { $exists: true },
    }).select('name slug variants').lean();

    const plans = buildPlans(products, args.exclude);
    printReport({ dbName, dryRun: args.dryRun, exclude: args.exclude, plans });

    if (!args.dryRun) {
      await writePlans(plans);
    }
  } finally {
    await mongoose.disconnect();
  }
};

run().catch((error) => {
  console.error(`Lỗi seed tồn kho: ${error && error.message ? error.message : error}`);
  process.exitCode = 1;
});
