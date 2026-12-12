/**
 * Tao nhanh mot tai khoan admin.
 *
 * Chay:
 *   node scripts/create-admin.js <ten> <email> <mat-khau>
 *   node scripts/create-admin.js "Admin 02" admin02@abmtshop.vn 123456
 *
 * Yeu cau MONGODB_URI trong .env.
 */
require('dotenv').config();
const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');
const User = require('../src/model/User');

const BCRYPT_ROUNDS = 10;

const [, , nameArg, emailArg, passwordArg] = process.argv;
const name = (nameArg || 'admin').trim();
const email = (emailArg || 'admin02@abmtshop.vn').trim().toLowerCase();
const password = passwordArg || '123456';

const maskUri = (uri) =>
  uri ? uri.replace(/:\/\/([^:]+):([^@]+)@/, '://$1:****@') : '(trong)';

const run = async () => {
  const uri = process.env.MONGODB_URI;
  if (!uri) throw new Error('Thieu MONGODB_URI trong .env');

  if (password.length < 6) {
    throw new Error('Mat khau phai co it nhat 6 ky tu');
  }

  console.log(`Database: ${maskUri(uri)}`);
  await mongoose.connect(uri, {
    serverSelectionTimeoutMS: 10000,
    socketTimeoutMS: 45000,
  });

  try {
    const existing = await User.findOne({ email }).lean();
    if (existing) {
      throw new Error(`Email "${email}" da ton tai (role: ${existing.role})`);
    }

    const passwordHash = await bcrypt.hash(password, BCRYPT_ROUNDS);
    const admin = await User.create({
      name,
      email,
      password: passwordHash,
      role: 'admin',
      status: 'active',
    });

    console.log('Tao tai khoan admin thanh cong:');
    console.log(`  id    : ${admin._id}`);
    console.log(`  name  : ${admin.name}`);
    console.log(`  email : ${admin.email}`);
    console.log(`  role  : ${admin.role}`);
    console.log(`  status: ${admin.status}`);
  } finally {
    await mongoose.disconnect();
  }
};

run().catch((error) => {
  console.error('Tao tai khoan admin that bai:', error.message);
  process.exit(1);
});
