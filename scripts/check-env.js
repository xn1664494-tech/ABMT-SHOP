/**
 * Kiểm tra biến môi trường bắt buộc mà KHÔNG in giá trị bí mật.
 * Cách dùng: node scripts/check-env.js
 */
require('dotenv').config();
const { MIN_JWT_SECRET_LENGTH } = require('../src/config/jwtSecret');

// minLength > 0 nghĩa là giá trị phải đủ mạnh, không chỉ "có mặt".
const REQUIRED = [
  { name: 'MONGODB_URI' },
  { name: 'JWT_SECRET', minLength: MIN_JWT_SECRET_LENGTH },
];

const OPTIONAL = [
  'NODE_ENV',
  'PORT',
  'DB_MAX_RETRIES',
  'DB_RETRY_DELAY_MS',
  'JWT_ACCESS_EXPIRES_IN',
  'JWT_REFRESH_EXPIRES_IN',
  'APP_ORIGIN',
  'AUTH_RATE_LIMIT_WINDOW_MS',
  'AUTH_RATE_LIMIT_MAX',
];

let failed = false;

const report = (name, minLength = 0) => {
  const value = String(process.env[name] || '').trim();
  if (!value) {
    failed = true;
    console.log(`- ${name}: MISSING`);
    return;
  }
  const tooShort = minLength > 0 && value.length < minLength;
  if (tooShort) failed = true;
  const note = tooShort ? ` - can toi thieu ${minLength}` : '';
  console.log(`- ${name}: SET (${value.length} ky tu)${note}`);
};

console.log('Bien moi truong bat buoc:');
REQUIRED.forEach(({ name, minLength }) => report(name, minLength));

console.log('\nBien moi truong tuy chon:');
OPTIONAL.forEach((name) => report(name));

const uri = process.env.MONGODB_URI;
if (uri && /^mongodb(\+srv)?:\/\//.test(uri)) {
  const scheme = uri.startsWith('mongodb+srv://') ? 'mongodb+srv' : 'mongodb';
  console.log(`\nMONGODB_URI: scheme=${scheme}, dinh dang hop le`);
} else if (uri) {
  failed = true;
  console.log('\nMONGODB_URI: SAI DINH DANG');
}

if (failed) {
  console.error('\nThieu hoac sai cau hinh bat buoc. Xem .env.example.');
  process.exit(1);
}

console.log('\nCau hinh bat buoc da san sang.');
