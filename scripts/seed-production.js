const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');

const MIN_PASSWORD_LENGTH = 12;

const maskUri = (uri) =>
  String(uri || '')
    .replace(/:\/\/([^:]+):([^@]+)@/, '://$1:****@')
    .replace(/\?.*$/, '?<redacted>');

const databaseNameOf = (uri) => {
  try {
    const withoutParams = String(uri).split('?')[0];
    const afterScheme = withoutParams.replace(/^mongodb(\+srv)?:\/\//, '');
    const afterAt = afterScheme.includes('@')
      ? afterScheme.slice(afterScheme.lastIndexOf('@') + 1)
      : afterScheme;
    const slash = afterAt.indexOf('/');
    return slash >= 0 ? decodeURIComponent(afterAt.slice(slash + 1)) : '';
  } catch (error) {
    return '';
  }
};

const parseArgs = (argv = []) => {
  const parsed = { confirmProduction: false, dbName: '' };

  for (const arg of argv) {
    if (arg === '--confirm-production') {
      parsed.confirmProduction = true;
      continue;
    }
    if (arg.startsWith('--db-name=')) {
      parsed.dbName = arg.slice('--db-name='.length).trim();
      continue;
    }
    throw new Error(`Tham số không hợp lệ: ${arg}. Chỉ dùng --confirm-production và --db-name=<dbName>.`);
  }

  return parsed;
};

const validateConfig = (args, env) => {
  if (!args.confirmProduction) {
    throw new Error('Yêu cầu --confirm-production để seed production.');
  }
  if (!args.dbName) {
    throw new Error('Yêu cầu --db-name=<dbName> khớp tên database trong MONGODB_URI.');
  }
  if (!env.MONGODB_URI) {
    throw new Error('Thiếu MONGODB_URI trong biến môi trường (phải truyền rõ).');
  }

  const dbName = databaseNameOf(env.MONGODB_URI);
  if (!dbName) {
    throw new Error('Không xác định được dbName từ MONGODB_URI.');
  }
  if (dbName !== args.dbName) {
    throw new Error(`dbName trong MONGODB_URI ("${dbName}") không khớp --db-name ("${args.dbName}").`);
  }
  if (env.PROD_SEED_CONFIRM !== dbName) {
    throw new Error(`Yêu cầu PROD_SEED_CONFIRM="${dbName}" để xác nhận đúng database production.`);
  }
  if (!env.PROD_ADMIN_EMAIL) {
    throw new Error('Yêu cầu PROD_ADMIN_EMAIL (không có default).');
  }

  const email = String(env.PROD_ADMIN_EMAIL).trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw new Error('PROD_ADMIN_EMAIL không hợp lệ.');
  }
  if (!env.PROD_ADMIN_PASSWORD) {
    throw new Error('Yêu cầu PROD_ADMIN_PASSWORD trong biến môi trường (không nhận qua CLI).');
  }
  if (String(env.PROD_ADMIN_PASSWORD).length < MIN_PASSWORD_LENGTH) {
    throw new Error(`PROD_ADMIN_PASSWORD phải có ít nhất ${MIN_PASSWORD_LENGTH} ký tự.`);
  }

  const name = String(env.PROD_ADMIN_NAME || 'admin').trim().slice(0, 80) || 'admin';

  return {
    uri: env.MONGODB_URI,
    dbName,
    email,
    name,
    password: String(env.PROD_ADMIN_PASSWORD),
  };
};

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const connectWithRetry = async (uri) => {
  const maxRetries = Number(process.env.DB_MAX_RETRIES) || 5;
  const retryDelayMs = Number(process.env.DB_RETRY_DELAY_MS) || 3000;

  for (let attempt = 1; attempt <= maxRetries; attempt += 1) {
    try {
      await mongoose.connect(uri, {
        serverSelectionTimeoutMS: 10000,
        socketTimeoutMS: 45000,
        maxPoolSize: 10,
        autoIndex: false,
      });
      return;
    } catch (error) {
      if (attempt === maxRetries) throw error;
      console.warn(`Kết nối MongoDB thất bại (${attempt}/${maxRetries}): ${error.message}. Thử lại sau ${retryDelayMs}ms`);
      await sleep(retryDelayMs);
    }
  }
};

const seedAdmin = async ({ config, log = console.log }) => {
  mongoose.set('autoIndex', false);
  await connectWithRetry(config.uri);

  try {
    const User = require('../src/model/User');
    const indexes = await User.collection.indexes();
    const hasUniqueEmail = indexes.some(
      (index) => index.unique && index.key && Object.keys(index.key).length === 1 && index.key.email === 1,
    );
    if (!hasUniqueEmail) {
      throw new Error('User collection chưa có unique index email. Chạy npm run db:indexes:prod trước.');
    }

    const existingQuery = User.exists({ email: config.email });
    existingQuery.setOptions({ includeDeleted: true });
    const existed = await existingQuery;

    const passwordHash = await bcrypt.hash(config.password, 10);
    const updateQuery = User.findOneAndUpdate(
      { email: config.email },
      {
        $set: {
          name: config.name,
          email: config.email,
          password: passwordHash,
          role: 'admin',
          status: 'active',
          isDeleted: false,
          deletedAt: null,
        },
        $setOnInsert: {
          tokenVersion: 0,
          addresses: [],
          phoneVerified: false,
        },
      },
      { upsert: true, new: true, runValidators: true, setDefaultsOnInsert: true },
    );
    updateQuery.setOptions({ includeDeleted: true });
    const admin = await updateQuery;

    const at = new Date().toISOString();
    const action = existed ? 'updated' : 'created';
    log(`[T8-2-2] db=${config.dbName} uri=${maskUri(config.uri)}`);
    log(`[T8-2-2] adminEmail=${config.email} action=${action} userId=${admin._id} at=${at}`);

    return { action, adminEmail: config.email, userId: String(admin._id), dbName: config.dbName, at };
  } finally {
    if (mongoose.connection.readyState !== 0) {
      await mongoose.disconnect();
    }
  }
};

const main = async () => {
  const config = validateConfig(parseArgs(process.argv.slice(2)), process.env);
  await seedAdmin({ config });
};

if (require.main === module) {
  main().catch((error) => {
    console.error(`[T8-2-2] seed production thất bại: ${error.message}`);
    process.exitCode = 1;
  });
}

module.exports = { parseArgs, validateConfig, seedAdmin, main };
