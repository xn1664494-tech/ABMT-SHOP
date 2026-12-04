const crypto = require('crypto');
const {
  ACCESS_COOKIE,
  REFRESH_COOKIE,
  refreshCookieOptions,
  verifyToken,
  ttlToMs,
} = require('./tokenService');

const VAULT_COOKIE = 'accountVault';
const MAX_ACCOUNTS = Math.max(2, parseInt(process.env.VAULT_MAX_ACCOUNTS, 10) || 6);
const ALGORITHM = 'aes-256-gcm';
const IV_LENGTH = 12;

/**
 * Khóa mã hóa vault:
 * - production: bắt buộc ACCOUNT_VAULT_SECRET
 * - dev/test: suy ra từ JWT_SECRET để chạy được ngay
 */
const getVaultKey = () => {
  if (process.env.NODE_ENV === 'production') {
    const secret = process.env.ACCOUNT_VAULT_SECRET;
    if (!secret || secret.length < 16) {
      throw new Error('ACCOUNT_VAULT_SECRET (toi thieu 16 ky tu) la bat buoc o production');
    }
    return crypto.createHash('sha256').update(secret).digest();
  }

  const jwtSecret = process.env.JWT_SECRET;
  if (!jwtSecret) {
    throw new Error('Thieu JWT_SECRET trong bien moi truong');
  }
  return crypto.createHash('sha256').update(`account-vault:${jwtSecret}`).digest();
};

const encode = (value) => Buffer.from(JSON.stringify(value), 'utf8').toString('base64url');

const encrypt = (accounts) => {
  const iv = crypto.randomBytes(IV_LENGTH);
  const cipher = crypto.createCipheriv(ALGORITHM, getVaultKey(), iv);
  const ciphertext = Buffer.concat([
    cipher.update(JSON.stringify(accounts), 'utf8'),
    cipher.final(),
  ]);
  const tag = cipher.getAuthTag();
  return [
    iv.toString('base64url'),
    tag.toString('base64url'),
    ciphertext.toString('base64url'),
  ].join('.');
};

const decrypt = (raw) => {
  if (typeof raw !== 'string') return [];
  const parts = raw.split('.');
  if (parts.length !== 3) return [];

  try {
    getVaultKey();
    const iv = Buffer.from(parts[0], 'base64url');
    const tag = Buffer.from(parts[1], 'base64url');
    const ciphertext = Buffer.from(parts[2], 'base64url');
    if (iv.length !== IV_LENGTH) return [];

    const decipher = crypto.createDecipheriv(ALGORITHM, getVaultKey(), iv);
    decipher.setAuthTag(tag);
    const plain = Buffer.concat([
      decipher.update(ciphertext),
      decipher.final(),
    ]).toString('utf8');

    const parsed = JSON.parse(plain);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item) => item && typeof item.id === 'string' && typeof item.refreshToken === 'string',
    ).slice(0, MAX_ACCOUNTS);
  } catch (error) {
    return [];
  }
};

const readVault = (req) => {
  if (!req || !req.cookies) return [];
  return decrypt(req.cookies[VAULT_COOKIE]);
};

const vaultCookieOptions = () => ({
  ...refreshCookieOptions(),
  maxAge: ttlToMs(process.env.JWT_REFRESH_EXPIRES_IN || '7d'),
});

const writeVault = (res, accounts) => {
  try {
    res.cookie(VAULT_COOKIE, encrypt(accounts), vaultCookieOptions());
  } catch (error) {
    // Vault là tiện ích phụ: lỗi cấu hình/khóa không được làm đăng nhập thất bại.
    console.error('[accountVault] cannot persist vault:', error.message);
  }
};

const activeIdFromRequest = (req) => {
  const cookies = (req && req.cookies) || {};
  for (const name of [ACCESS_COOKIE, REFRESH_COOKIE]) {
    const token = cookies[name];
    if (!token) continue;
    try {
      const payload = verifyToken(token);
      if (payload && payload.sub) return String(payload.sub);
    } catch (error) {
      // Token cũ/hỏng: bỏ qua, chuyển sang cookie còn lại.
    }
  }
  return '';
};

/**
 * Thêm/cập nhật tài khoản vào vault.
 * - Mặc định: quá MAX_ACCOUNTS thì bỏ tài khoản cũ nhất (không bỏ tài khoản đang dùng).
 * - rejectIfFull: ném lỗi rõ ràng khi đầy và đang thêm tài khoản mới.
 */
const saveAccount = (req, res, user, refreshToken, options = {}) => {
  const accounts = readVault(req);
  const id = String(user.id || user._id);
  const existingIndex = accounts.findIndex((item) => item.id === id);
  const entry = {
    id,
    name: user.name || '',
    email: user.email || '',
    role: user.role || '',
    refreshToken,
    addedAt: existingIndex >= 0 ? accounts[existingIndex].addedAt : Date.now(),
  };

  const isNew = existingIndex < 0;
  if (isNew && accounts.length >= MAX_ACCOUNTS && options.rejectIfFull) {
    const err = new Error(`Danh sách tài khoản đã đầy (tối đa ${MAX_ACCOUNTS}). Vui lòng gỡ bớt tài khoản.`);
    err.statusCode = 409;
    err.code = 'ACCOUNT_VAULT_FULL';
    throw err;
  }

  if (existingIndex >= 0) accounts[existingIndex] = entry;
  else accounts.push(entry);

  if (accounts.length > MAX_ACCOUNTS) {
    const activeId = activeIdFromRequest(req);
    const removable = accounts
      .filter((item) => item.id !== activeId)
      .sort((left, right) => Number(left.addedAt || 0) - Number(right.addedAt || 0));
    const removeIds = new Set(removable.slice(0, accounts.length - MAX_ACCOUNTS).map((item) => item.id));
    const kept = accounts.filter((item) => !removeIds.has(item.id));
    writeVault(res, kept.slice(0, MAX_ACCOUNTS));
    return kept.slice(0, MAX_ACCOUNTS);
  }

  writeVault(res, accounts);
  return accounts;
};

const removeAccount = (req, res, userId) => {
  const id = String(userId || '');
  const accounts = readVault(req).filter((item) => item.id !== id);
  writeVault(res, accounts);
  return accounts;
};

const clearVault = (res) => {
  res.clearCookie(VAULT_COOKIE, refreshCookieOptions());
};

module.exports = {
  VAULT_COOKIE,
  MAX_ACCOUNTS,
  readVault,
  saveAccount,
  removeAccount,
  clearVault,
  encode,
};
