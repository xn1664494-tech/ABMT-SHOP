/**
 * T1-2-3: xac minh ket noi MongoDB that (khong dung MongoMemoryServer).
 * - Chi chap nhan database co ten chua "test" de tranh vo tinh chay tren DB that.
 * - Log duoc lam sach: khong in URI, host hay thong tin dang nhap.
 * - Ket noi that bai -> exit 1.
 *
 * Chay: MONGODB_URI="mongodb://127.0.0.1:27017/abmt_shop_test" node scripts/verify-connect-db.js
 */
const fs = require('fs');
const path = require('path');

const OUTPUT_DIR = path.join(__dirname, '..', 'docs', 'reports', 'artifacts', 'T1-2-3');
const OUTPUT_FILE = path.join(OUTPUT_DIR, 'connect-db.log');

const getDbName = (uri) => {
  const match = /^mongodb(?:\+srv)?:\/\/[^/]+\/([^?]*)/.exec(uri || '');
  return match ? decodeURIComponent(match[1] || '') : '';
};

const getHost = (uri) => {
  const match = /^mongodb(?:\+srv)?:\/\/(?:[^@/]+@)?([^/?,]+)/.exec(uri || '');
  return match ? match[1] : '';
};

const sanitize = (text, uri) => {
  const host = getHost(uri);
  const hostname = host.split(':')[0];
  let out = String(text);
  if (uri) out = out.split(uri).join('[REDACTED_URI]');
  out = out.replace(/mongodb(?:\+srv)?:\/\/[^\s"']+/g, '[REDACTED_URI]');
  if (host) out = out.split(host).join('[REDACTED_HOST]');
  if (hostname) out = out.split(hostname).join('[REDACTED_HOST]');
  return out;
};

(async () => {
  const uri = process.env.MONGODB_URI;
  const dbName = getDbName(uri);
  const lines = [];

  const original = { log: console.log, warn: console.warn, error: console.error };
  const capture = (...args) => {
    lines.push(
      args
        .map((arg) => (arg && arg.stack ? arg.stack : String(arg)))
        .join(' '),
    );
  };
  console.log = capture;
  console.warn = capture;
  console.error = capture;

  let exitCode = 0;

  if (!uri) {
    lines.push('FAIL: MONGODB_URI chua duoc thiet lap.');
    exitCode = 1;
  } else if (!dbName || !/test/i.test(dbName)) {
    lines.push('FAIL: ten database phai chua "test" (tu choi chay tren DB that).');
    exitCode = 1;
  } else {
    const mongoose = require('mongoose');
    const connectDB = require('../src/config/db');

    lines.push(`T1-2-3: kiem tra ket noi MongoDB (database="${dbName}").`);

    try {
      const connection = await connectDB();
      lines.push(`PASS: ket noi thanh cong. readyState=${connection.readyState}.`);
      await mongoose.disconnect();
      lines.push('PASS: da ngat ket noi sach.');
    } catch (error) {
      lines.push(`FAIL: ket noi that bai (${(error && error.name) || 'Error'}).`);
      exitCode = 1;
    }
  }

  console.log = original.log;
  console.warn = original.warn;
  console.error = original.error;

  const report = `${lines.map((line) => sanitize(line, uri)).join('\n')}\n`;
  fs.mkdirSync(OUTPUT_DIR, { recursive: true });
  fs.writeFileSync(OUTPUT_FILE, report, 'utf8');
  process.stdout.write(report);
  process.exit(exitCode);
})();
