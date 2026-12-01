/**
 * T8-2-1 - Tao/kiem tra index cho production (autoIndex=false).
 *
 * Chay: INDEX_CONFIRM=1 npm run db:indexes:prod
 *   - Dung MONGODB_URI tu env/.env.
 *   - Khong xoa index, khong syncIndexes. Chi createIndexes/init theo schema.
 *   - Idempotent: index da ton tai se duoc MongoDB bo qua.
 */
const { connectDB, disconnectDB } = require('../src/config/db');

const MODELS = [
  require('../src/model/User'),
  require('../src/model/Category'),
  require('../src/model/Products'),
  require('../src/model/Cart'),
  require('../src/model/Order'),
  require('../src/model/Review'),
  require('../src/model/AuditLog'),
  require('../src/model/PhoneVerification'),
  require('../src/model/ProductSalesDaily'),
];

const getModelName = (model) => model.modelName || model.collection?.name || '(unknown)';

const ensureIndexes = async ({ log = console.log } = {}) => {
  const results = [];

  for (const model of MODELS) {
    const name = getModelName(model);
    const startedAt = Date.now();
    await model.createIndexes();
    const indexes = await model.collection.indexes();
    results.push({
      model: name,
      collection: model.collection.name,
      indexCount: indexes.length,
      ms: Date.now() - startedAt,
    });
    log(`[indexes] ${name} (${model.collection.name}): ${indexes.length} indexes`);
  }

  return results;
};

const main = async () => {
  if (process.env.INDEX_CONFIRM !== '1') {
    console.error('Can xac nhan: INDEX_CONFIRM=1 npm run db:indexes:prod');
    process.exitCode = 1;
    return;
  }

  await connectDB();
  try {
    const results = await ensureIndexes();
    console.log(`[indexes] hoan tat ${results.length} models`);
  } finally {
    await disconnectDB();
  }
};

if (require.main === module) {
  main().catch((error) => {
    console.error('[indexes] loi:', error.message);
    process.exitCode = 1;
  });
}

module.exports = { MODELS, ensureIndexes, main };
