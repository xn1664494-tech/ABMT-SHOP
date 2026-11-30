/**
 * Seed nhân sự cho môi trường phát triển:
 *   hr@gmail.com / hr123456  (role hr,  "Nhân sự 01")
 *   pr@gmail.com / pr123456  (role pr,  "Truyền thông 01")
 *
 * Chạy: SEED_CONFIRM=1 npm run seed:staff
 * - Upsert theo email (idempotent), không xóa bản ghi khác.
 * - Dùng chung cách băm mật khẩu với seed.js: bcrypt.hash(password, 10).
 * - Chỉ cho phép NODE_ENV !== 'production'.
 */
require('dotenv').config();

if (process.env.NODE_ENV === 'production') {
  console.error('seed:staff chi duoc chay o moi truong phat trien.');
  process.exit(1);
}

const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');
const User = require('../src/model/User');

const STAFF = [
  { email: 'hr@gmail.com', password: 'hr123456', role: 'hr', name: 'Nhân sự 01' },
  { email: 'pr@gmail.com', password: 'pr123456', role: 'pr', name: 'Truyền thông 01' },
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
  if (process.env.SEED_CONFIRM !== '1') {
    throw new Error('Yeu cau SEED_CONFIRM=1 de chay seed:staff.');
  }

  const uri = process.env.MONGODB_URI;
  if (!uri) {
    throw new Error('Thieu MONGODB_URI trong .env');
  }

  await connectWithRetry(uri);
  await User.init();

  for (const staff of STAFF) {
    const passwordHash = await bcrypt.hash(staff.password, 10);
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
