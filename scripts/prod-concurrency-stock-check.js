const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const mongoose = require('mongoose');
const request = require('supertest');

const REQUESTS = 20;
const RUN_ID = `t8-2-2-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`;
const MARKER = `PROD-CHECK-T8-2-2-${RUN_ID}`;
const ARTIFACT_DIR = path.resolve(__dirname, '../docs/reports/artifacts/T8-2-2');
const RESULTS_JSON = path.join(ARTIFACT_DIR, 'results.json');
const RESULTS_HTML = path.join(ARTIFACT_DIR, 'results.html');
const TERMINAL_LOG = path.join(ARTIFACT_DIR, 'terminal.log');
const logLines = [];

const sanitize = (value) => {
  let text = String(value === undefined || value === null ? '' : value);
  text = text.replace(/mongodb(\+srv)?:\/\/[^\s"'`]+/gi, '<redacted-uri>');
  text = text.replace(/\b(?:password|passwd|pwd|secret|token)=([^\s&"']+)/gi, '$1=<redacted>');
  return text;
};

const log = (line = '') => {
  const safe = sanitize(line);
  logLines.push(safe);
  try {
    fs.mkdirSync(ARTIFACT_DIR, { recursive: true });
    fs.writeFileSync(TERMINAL_LOG, `${logLines.join('\n')}\n`, 'utf8');
  } catch (error) {
    console.error(`Không ghi được terminal.log: ${sanitize(error.message)}`);
  }
  console.log(safe);
};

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
    throw new Error('Yêu cầu --confirm-production để chạy production concurrency check.');
  }
  if (!args.dbName) {
    throw new Error('Yêu cầu --db-name=<dbName> khớp tên database trong MONGODB_URI.');
  }
  if (env.PROD_CONCURRENCY_CONFIRM !== '1') {
    throw new Error('Yêu cầu PROD_CONCURRENCY_CONFIRM=1.');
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
  if (!env.JWT_SECRET) {
    throw new Error('Thiếu JWT_SECRET trong biến môi trường (không tự sinh secret).');
  }
  if (!env.APP_ORIGIN) {
    throw new Error('Thiếu APP_ORIGIN trong biến môi trường.');
  }

  return { uri: env.MONGODB_URI, dbName };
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
      log(`WARN: kết nối MongoDB thất bại (${attempt}/${maxRetries}): ${error.message}`);
      await sleep(retryDelayMs);
    }
  }
};

const createReport = (config) => ({
  task: 'T8-2-2',
  name: 'Production Atlas concurrency stock check',
  runId: RUN_ID,
  generatedAt: new Date().toISOString(),
  scope: 'Kiểm tra code ứng dụng trên Atlas production (NODE_ENV=test chỉ để bỏ CSRF), chưa phải kiểm tra trên server đã deploy.',
  prerequisite: 'Chỉ chạy khi chưa có khách thật; category thử isVisible=false, product thử isActive=true/isDeleted=false nhưng có marker riêng và tồn tại ngắn.',
  environment: {
    provider: 'unknown',
    topology: 'unknown',
    mongoVersion: 'unknown',
    replicaSet: null,
    nodeVersion: process.version,
    dbName: config.dbName,
  },
  config: { requests: REQUESTS, marker: MARKER, nodeEnvAtRuntime: 'test' },
  createdIds: { categoryIds: [], productIds: [], userIds: [], cartIds: [], orderIds: [] },
  checks: {
    successCount: 0,
    conflictCount: 0,
    statuses: [],
    stockAfter: null,
    orderCount: 0,
    timings: { minMs: null, maxMs: null, avgMs: null },
    samples: [],
    verdict: 'FAIL',
  },
  cleanup: { status: 'NOT_RUN', deleted: {}, errors: [], remainingIds: null },
  verdict: 'FAIL',
});

const collectEnvironment = async (uri, environment) => {
  environment.provider = /mongodb\.net/i.test(uri)
    ? 'MongoDB Atlas'
    : /127\.0\.0\.1|localhost/i.test(uri)
      ? 'self-hosted (localhost)'
      : 'self-hosted';

  try {
    const adminDb = mongoose.connection.db.admin();
    const buildInfo = await adminDb.command({ buildInfo: 1 });
    environment.mongoVersion = buildInfo.version || 'unknown';

    let hello = null;
    try {
      hello = await adminDb.command({ hello: 1 });
    } catch (error) {
      hello = await adminDb.command({ isMaster: 1 });
    }

    if (hello && hello.msg === 'isdbgrid') {
      environment.topology = 'sharded';
    } else if (hello && hello.setName) {
      environment.topology = 'replicaSet';
      environment.replicaSet = hello.setName;
    } else {
      environment.topology = 'standalone';
    }
  } catch (error) {
    log(`WARN: không đọc được thông tin MongoDB: ${sanitize(error.message)}`);
  }
};

const makeSku = () => {
  const token = crypto.randomBytes(3).toString('hex').toUpperCase().slice(0, 5);
  return `SP-AO-${String(Date.now()).slice(-3)}-PRODC-K${token}T822`;
};

const address = () => ({
  fullName: 'Nguyen Van A',
  phone: '0912345678',
  province: 'Ha Noi',
  district: 'Cau Giay',
  ward: 'Dich Vong',
  detail: '1 Nguyen Trai',
});

const seedTemporaryData = async (models, report) => {
  const { User, Category, Product, Cart } = models;

  const category = await Category.create({
    name: `[T8-2-2 PROD CHECK] ${RUN_ID}`,
    slug: `prod-check-t8-2-2-${RUN_ID}`,
    isVisible: false,
    isDeleted: false,
  });
  report.createdIds.categoryIds.push(String(category._id));
  log(`CREATED categoryId=${category._id}`);

  const sku = makeSku();
  const product = await Product.create({
    name: `[T8-2-2 PROD CHECK] ${RUN_ID}`,
    slug: `prod-check-t8-2-2-${RUN_ID}`,
    category: category._id,
    description: `Temporary production check ${RUN_ID}`,
    basePrice: 199000,
    images: ['https://example.com/prod-check.jpg'],
    variants: [{ sku, size: 'M', color: 'DEN', stock: 1, price: 199000 }],
    isActive: true,
    isDeleted: false,
  });
  report.createdIds.productIds.push(String(product._id));
  log(`CREATED productId=${product._id} sku=${sku}`);

  const users = await User.create(
    Array.from({ length: REQUESTS }, (_, index) => ({
      name: `${MARKER} user ${index + 1}`,
      email: `prod-check-${RUN_ID}-${index + 1}@example.com`,
      password: `no-login-${RUN_ID}`,
      phone: '0912345678',
      phoneVerified: true,
      role: 'customer',
      status: 'active',
      isDeleted: false,
    })),
  );
  report.createdIds.userIds.push(...users.map((user) => String(user._id)));
  log(`CREATED userIds=[${report.createdIds.userIds.join(',')}]`);

  const carts = await Cart.insertMany(
    users.map((user) => ({
      user: user._id,
      items: [{ product: product._id, sku, size: 'M', color: 'DEN', qty: 1, unitPrice: 199000 }],
    })),
  );
  report.createdIds.cartIds.push(...carts.map((cart) => String(cart._id)));
  log(`CREATED cartIds=[${report.createdIds.cartIds.join(',')}]`);

  return { product, sku, users };
};

const timed = async (fn) => {
  const startedAt = Date.now();
  try {
    const response = await fn();
    return {
      status: response.status,
      ms: Date.now() - startedAt,
      orderId: response.body && response.body.data && response.body.data.id
        ? String(response.body.data.id)
        : null,
      error: null,
    };
  } catch (error) {
    return { status: 'ERR', ms: Date.now() - startedAt, orderId: null, error: sanitize(error.message) };
  }
};

const runCheck = async ({ app, signAccessToken, models, product, users, report }) => {
  const { Product, Order } = models;

  const results = await Promise.all(
    users.map((user) =>
      timed(() =>
        request(app)
          .post('/api/orders')
          .set('Cookie', [
            `accessToken=${signAccessToken({
              _id: user._id,
              role: user.role,
              tokenVersion: user.tokenVersion,
            })}`,
          ])
          .send({ address: address(), paymentMethod: 'cod' }),
      ),
    ),
  );

  const responseOrderIds = results.map((result) => result.orderId).filter(Boolean);
  report.createdIds.orderIds = [...new Set(responseOrderIds)];
  log(`DISCOVERED responseOrderIds=[${report.createdIds.orderIds.join(',')}]`);

  const statuses = results.map((result) => result.status);
  const successCount = statuses.filter((status) => status === 201).length;
  const conflictCount = statuses.filter((status) => status === 409).length;
  const times = results.map((result) => result.ms);

  const fresh = await Product.findById(product._id).lean();
  const stockAfter = fresh && fresh.variants[0] ? fresh.variants[0].stock : null;

  const foundOrders = await Order.find({ user: { $in: users.map((user) => user._id) } })
    .select('_id')
    .lean();
  report.createdIds.orderIds = [...new Set([...report.createdIds.orderIds, ...foundOrders.map((order) => String(order._id))])];
  log(`DISCOVERED allOrderIds=[${report.createdIds.orderIds.join(',')}]`);

  const orderCount = foundOrders.length;
  const verdict =
    successCount === 1 &&
    conflictCount === REQUESTS - 1 &&
    stockAfter === 0 &&
    orderCount === 1
      ? 'PASS'
      : 'FAIL';

  report.checks = {
    successCount,
    conflictCount,
    statuses,
    stockAfter,
    orderCount,
    timings: {
      minMs: Math.min(...times),
      maxMs: Math.max(...times),
      avgMs: Math.round(times.reduce((sum, value) => sum + value, 0) / times.length),
    },
    samples: results.map((result, index) => ({
      index,
      status: result.status,
      ms: result.ms,
      error: result.error || undefined,
    })),
    verdict,
  };

  log(
    `CHECK requests=${REQUESTS} 201=${successCount} 409=${conflictCount} stockAfter=${stockAfter} ` +
      `orderCount=${orderCount} avg=${report.checks.timings.avgMs}ms max=${report.checks.timings.maxMs}ms -> ${verdict}`,
  );
  report.checks.samples.slice(0, 5).forEach((sample) => {
    log(`  sample#${sample.index} status=${sample.status} ms=${sample.ms}`);
  });
};

const cleanup = async (models, report) => {
  const { Order, Cart, Product, Category, User } = models;
  const pending = {
    orders: [...report.createdIds.orderIds],
    carts: [...report.createdIds.cartIds],
    products: [...report.createdIds.productIds],
    categories: [...report.createdIds.categoryIds],
    users: [...report.createdIds.userIds],
  };
  const steps = [
    ['orders', Order],
    ['carts', Cart],
    ['products', Product],
    ['categories', Category],
    ['users', User],
  ];

  report.cleanup.status = 'RUNNING';
  for (const [key, Model] of steps) {
    if (!pending[key].length) {
      report.cleanup.deleted[key] = 0;
      continue;
    }
    try {
      const result = await Model.deleteMany({ _id: { $in: pending[key] } });
      report.cleanup.deleted[key] = result.deletedCount;
      pending[key] = [];
      log(`CLEANUP ${key}: deleted=${result.deletedCount}`);
    } catch (error) {
      report.cleanup.errors.push(`${key}: ${sanitize(error.message)}`);
      log(`ERROR cleanup ${key}: ${sanitize(error.message)}`);
    }
  }

  if (report.cleanup.errors.length) {
    report.cleanup.status = 'FAILED';
    report.cleanup.remainingIds = pending;
    log(`WARN: dọn dẹp chưa xong. runId=${RUN_ID}`);
    Object.entries(pending).forEach(([key, ids]) => {
      if (ids.length) log(`  cần dọn tay ${key}=[${ids.join(',')}]`);
    });
  } else {
    report.cleanup.status = 'OK';
  }
};

const escapeHtml = (value) =>
  String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');

const renderHtml = (report) => {
  const checks = report.checks;
  const environment = report.environment;
  return `<!DOCTYPE html>
<html lang="vi">
<head>
<meta charset="UTF-8">
<title>T8-2-2 - Production concurrency stock check</title>
<style>
  body { font-family: system-ui, -apple-system, Segoe UI, Roboto, sans-serif; margin: 32px; color: #1f2933; }
  h1 { margin: 0 0 4px; font-size: 22px; }
  .meta { color: #52606d; font-size: 14px; margin-bottom: 20px; }
  table { border-collapse: collapse; width: 100%; max-width: 960px; }
  th, td { border: 1px solid #d9e2ec; padding: 8px 10px; text-align: left; font-size: 14px; }
  th { background: #f0f4f8; }
  .pass { color: #0b7a3b; font-weight: 700; }
  .fail { color: #a4262c; font-weight: 700; }
  .box { max-width: 960px; background: #f8fafc; border: 1px solid #e1e8ed; border-radius: 8px; padding: 12px 16px; margin-bottom: 20px; font-size: 14px; }
  code { background: #eef2f6; padding: 1px 5px; border-radius: 4px; }
</style>
</head>
<body>
  <h1>ABMT SHOP - T8-2-2 Production concurrency stock check</h1>
  <div class="meta">runId: <code>${escapeHtml(report.runId)}</code> | sinh lúc: ${escapeHtml(report.generatedAt)} | không chứa URI/credential</div>
  <div class="box">
    <div><strong>Phạm vi:</strong> ${escapeHtml(report.scope)}</div>
    <div><strong>Điều kiện:</strong> ${escapeHtml(report.prerequisite)}</div>
    <div><strong>MongoDB:</strong> ${escapeHtml(environment.provider)} | ${escapeHtml(environment.topology)} | v${escapeHtml(environment.mongoVersion)} | replicaSet: ${escapeHtml(environment.replicaSet || 'không có')} | dbName: ${escapeHtml(environment.dbName)}</div>
    <div><strong>Node:</strong> ${escapeHtml(environment.nodeVersion)} | <strong>Cấu hình:</strong> ${report.config.requests} request đồng thời</div>
    <div><strong>Kết quả kiểm tra:</strong> <span class="${checks.verdict === 'PASS' ? 'pass' : 'fail'}">${checks.verdict}</span> | <strong>Dọn dẹp:</strong> <span class="${report.cleanup.status === 'OK' ? 'pass' : 'fail'}">${escapeHtml(report.cleanup.status)}</span></div>
    <div><strong>Kết luận:</strong> <span class="${report.verdict === 'PASS' ? 'pass' : 'fail'}">${report.verdict}</span></div>
  </div>
  <table>
    <thead>
      <tr><th>Request</th><th>201</th><th>409</th><th>Tồn kho sau</th><th>Số đơn</th><th>avg/max (ms)</th><th>Kết quả</th></tr>
    </thead>
    <tbody>
      <tr>
        <td>${checks.statuses.length}</td>
        <td>${checks.successCount}</td>
        <td>${checks.conflictCount}</td>
        <td>${checks.stockAfter === null ? 'unknown' : checks.stockAfter}</td>
        <td>${checks.orderCount}</td>
        <td>${checks.timings.avgMs === null ? 'n/a' : `${checks.timings.avgMs} / ${checks.timings.maxMs}`}</td>
        <td><span class="${checks.verdict === 'PASS' ? 'pass' : 'fail'}">${checks.verdict}</span></td>
      </tr>
    </tbody>
  </table>
  <p class="meta">Thời gian chỉ để tham khảo, không dùng làm điều kiện assert.</p>
</body>
</html>
`;
};

const writeArtifacts = (report) => {
  fs.mkdirSync(ARTIFACT_DIR, { recursive: true });
  fs.writeFileSync(RESULTS_JSON, `${JSON.stringify(report, null, 2)}\n`, 'utf8');
  fs.writeFileSync(RESULTS_HTML, renderHtml(report), 'utf8');
  log(`Đã ghi: ${path.relative(process.cwd(), RESULTS_JSON)}`);
  log(`Đã ghi: ${path.relative(process.cwd(), RESULTS_HTML)}`);
  log(`Đã ghi: ${path.relative(process.cwd(), TERMINAL_LOG)}`);
};

const main = async () => {
  const config = validateConfig(parseArgs(process.argv.slice(2)), process.env);
  const report = createReport(config);

  log('=== ABMT SHOP - T8-2-2 Production concurrency stock check ===');
  log(`runId=${RUN_ID} marker=${MARKER} dbName=${config.dbName} node=${process.version}`);
  log(`scope: ${report.scope}`);
  log(`prerequisite: ${report.prerequisite}`);

  let models = null;
  let connected = false;

  try {
    process.env.NODE_ENV = 'test';
    process.env.JWT_ACCESS_EXPIRES_IN = process.env.JWT_ACCESS_EXPIRES_IN || '15m';
    process.env.JWT_REFRESH_EXPIRES_IN = process.env.JWT_REFRESH_EXPIRES_IN || '7d';
    process.env.AUTH_RATE_LIMIT_MAX = process.env.AUTH_RATE_LIMIT_MAX || '10000';
    mongoose.set('autoIndex', false);

    const app = require('../src/app');
    const { signAccessToken } = require('../src/services/tokenService');
    models = {
      User: require('../src/model/User'),
      Category: require('../src/model/Category'),
      Product: require('../src/model/Products'),
      Order: require('../src/model/Order'),
      Cart: require('../src/model/Cart'),
    };

    await connectWithRetry(config.uri);
    connected = true;

    await collectEnvironment(config.uri, report.environment);
    const environment = report.environment;
    log(`MongoDB: ${environment.provider} | ${environment.topology} | v${environment.mongoVersion} | replicaSet=${environment.replicaSet || 'none'}`);
    log(`Cấu hình: ${REQUESTS} request đồng thời, NODE_ENV=test để bỏ CSRF`);

    const seeded = await seedTemporaryData(models, report);
    await runCheck({ app, signAccessToken, models, product: seeded.product, users: seeded.users, report });
  } catch (error) {
    report.error = sanitize(error.stack || error.message);
    log(`ERROR: ${report.error}`);
  } finally {
    if (connected && models) {
      try {
        await cleanup(models, report);
      } catch (error) {
        report.cleanup.status = 'FAILED';
        report.cleanup.errors.push(`unexpected: ${sanitize(error.message)}`);
        log(`ERROR cleanup không mong đợi: ${sanitize(error.message)}`);
      }
    }

    if (mongoose.connection.readyState !== 0) {
      try {
        await mongoose.disconnect();
      } catch (error) {
        log(`WARN: disconnect thất bại: ${sanitize(error.message)}`);
      }
    }

    report.verdict =
      !report.error && report.checks.verdict === 'PASS' && report.cleanup.status === 'OK'
        ? 'PASS'
        : 'FAIL';
    log('');
    log(`KẾT LUẬN: ${report.verdict} | checks=${report.checks.verdict} | cleanup=${report.cleanup.status}`);
    writeArtifacts(report);
  }

  if (report.verdict !== 'PASS') {
    process.exitCode = 1;
  }
};

if (require.main === module) {
  main().catch((error) => {
    console.error(`[T8-2-2] ${sanitize(error.message)}`);
    process.exitCode = 1;
  });
}

module.exports = {
  parseArgs,
  validateConfig,
  sanitize,
  renderHtml,
  cleanup,
  main,
};
