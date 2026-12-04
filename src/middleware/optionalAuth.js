const User = require('../model/User');
const { ACCESS_COOKIE, verifyToken } = require('../services/tokenService');

const extractAccessToken = (req) => {
  const cookieToken = req.cookies ? req.cookies[ACCESS_COOKIE] : undefined;
  if (cookieToken) return cookieToken;
  const header = req.headers.authorization;
  if (header && header.startsWith('Bearer ')) return header.slice('Bearer '.length).trim();
  return null;
};

module.exports = async function optionalAuth(req, res, next) {
  try {
    const token = extractAccessToken(req);
    if (!token) return next();
    const payload = verifyToken(token);
    if (!payload || payload.type === 'refresh') return next();
    const user = await User.findById(payload.sub);
    if (!user || user.isDeleted || user.status !== 'active') return next();
    if (Number(payload.ver || 0) !== Number(user.tokenVersion || 0)) return next();
    req.user = user;
    req.auth = payload;
  } catch (e) {
    // ignore invalid/expired token
  }
  return next();
};
