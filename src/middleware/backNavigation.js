const { resolveBackFallback } = require('../config/backMap');

/**
 * Gan fallback cho nut "Quay lai" vao res.locals de partial back-button.ejs
 * render duoc ca khi JavaScript chua chay.
 */
function backNavigation(req, res, next) {
  res.locals.backFallback = resolveBackFallback(req.path || req.originalUrl || '/');
  next();
}

module.exports = { backNavigation };
