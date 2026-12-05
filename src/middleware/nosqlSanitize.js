'use strict';

// T7-1-2: chan NoSQL operator injection ($ne, $gt, $where, ...) va key chua
// dau cham (vd "profile.name") truoc khi du lieu vao query/update cua Mongoose.
// Khong dung express-mongo-sanitize vi Express 5 khong cho gan de req.query.

const MAX_DEPTH = 10;

const isObject = (value) => value !== null && typeof value === 'object';

/**
 * Tra ve ban sao da loai bo key bat dau bang '$' hoac chua '.'.
 * - De quy cho object/array long nhau.
 * - Giu nguyen primitive.
 */
const sanitizeValue = (value, depth = 0) => {
  if (depth > MAX_DEPTH || !isObject(value)) return value;

  if (Array.isArray(value)) {
    return value.map((item) => sanitizeValue(item, depth + 1));
  }

  const clean = {};
  for (const key of Object.keys(value)) {
    if (key.startsWith('$') || key.includes('.')) continue;
    clean[key] = sanitizeValue(value[key], depth + 1);
  }
  return clean;
};

const sanitizeInPlace = (req, key) => {
  if (!isObject(req[key])) return;
  req[key] = sanitizeValue(req[key]);
};

/**
 * Middleware sanitize NoSQL:
 * - req.body/req.params/req.validatedQuery: gan ban da lam sach.
 * - req.query: Express 5 dinh nghia getter chi doc tren prototype
 *   (configurable), nen tao own property de shadow cho request nay.
 */
const nosqlSanitize = (req, res, next) => {
  sanitizeInPlace(req, 'body');
  sanitizeInPlace(req, 'params');
  sanitizeInPlace(req, 'validatedQuery');

  try {
    const sanitizedQuery = sanitizeValue(req.query);
    Object.defineProperty(req, 'query', {
      value: sanitizedQuery,
      writable: true,
      enumerable: true,
      configurable: true,
    });
  } catch (error) {
    // Moi truong khong cho override: body/params van duoc bao ve.
  }

  return next();
};

module.exports = nosqlSanitize;
module.exports.sanitizeValue = sanitizeValue;
