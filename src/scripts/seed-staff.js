/**
 * Seed nhân sự cho môi trường phát triển:
 *   hr@gmail.com (role hr, "Nhân sự 01")
 *   pr@gmail.com (role pr, "Truyền thông 01")
 *
 * Chạy: SEED_CONFIRM=<dbName> SEED_HR_PASSWORD=<pass> SEED_PR_PASSWORD=<pass> npm run seed:staff
 * - Upsert theo email (idempotent), không xóa bản ghi khác.
 * - Dùng chung cách băm mật khẩu với seed.js: bcrypt.hash(password, 10).
 * - Chỉ cho phép NODE_ENV !== 'production' và từ chối database production.
 */
require('dotenv').config();

if (process.env.NODE_ENV === 'production') {
  console.error('seed:staff chi duoc chay o moi truong phat trien.');
  process.exit(1);
}

const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');
const User = require('../src/model/User');
const { assertSeedAllowed } = require('../utils/seedGuard');

const STAFF = [
  { email: 'hr@gmail.com', passwordEnv: 'SEED_HR_PASSWORD', role: 'hr', name: 'Nhân sự 01' },
  { email: 'pr@gmail.com', passwordEnv: 'SEED_PR_PASSWORD', role: 'pr', name: 'Truyền thông 01' },
];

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
      console.warn(`Ket noi MongoDB that bai (lan ${attempt}/${maxRetries}), thu lai...`);
      await sleep(retryDelayMs);
    }
  }
};

const run = async () => {
  const dbName = assertSeedAllowed({
    uri: process.env.MONGODB_URI,
    confirm: process.env.SEED_CONFIRM,
  });

  const passwords = STAFF.map((staff) => String(process.env[staff.passwordEnv] || ''));
  if (passwords.some((password) => password.length < 12)) {
    throw new Error('Yeu cau SEED_HR_PASSWORD va SEED_PR_PASSWORD toi thieu 12 ky tu.');
  }

  const uri = process.env.MONGODB_URI;
  console.log(`seed:staff database muc tieu: ${dbName}`);

  await connectWithRetry(uri);
  await User.init();

  for (const [index, staff] of STAFF.entries()) {
    const passwordHash = await bcrypt.hash(passwords[index], 10);
    const user = await User.findOneAndUpdate(
      { email: staff.email },
      {
        $set: {
          name: staff.name,
          password: passwordHash,
          role: staff.role,
          status: 'active',
          phoneVerified: true,
          isDeleted: false,
          deletedAt: null,
        },
        $setOnInsert: { addresses: [], tokenVersion: 0 },
      },
      { new: true, upsert: true, runValidators: true, setDefaultsOnInsert: true },
    );
    console.log(`Upsert ${staff.email} -> ${user.role} (${user.status})`);
  }
};

run()
  .then(async () => {
    await mongoose.disconnect();
    console.log('seed:staff hoan tat.');
  })
  .catch(async (error) => {
    console.error('seed:staff that bai:', error.message);
    await mongoose.disconnect();
    process.exitCode = 1;
  });
