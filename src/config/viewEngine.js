const path = require('path');
const fs = require('fs');
const express = require('express');

/**
 * Phục vụ asset tĩnh cho admin/shop.
 * - Không phải production: luôn dùng file gốc (không dùng .min.*).
 * - Production: chỉ dùng .min.* khi tồn tại và mới hơn file gốc (so mtime).
 *   Nếu bản min cũ hơn file gốc thì phục vụ file gốc để tránh "sửa rồi mà không đổi".
 */
function serveMinifiedInProduction(req, res, next) {
  if (process.env.NODE_ENV !== 'production') return next();
  if (req.method !== 'GET' && req.method !== 'HEAD') return next();
  const match = /^\/(css|js)\/([^/]+)\.(css|js)$/.exec(req.path);
  if (match) {
    const dir = path.join(__dirname, '..', 'public', match[1]);
    const srcFile = path.join(dir, match[2] + '.' + match[3]);
    const minFile = path.join(dir, match[2] + '.min.' + match[3]);
    if (fs.existsSync(minFile)) {
      try {
        const minStat = fs.statSync(minFile);
        const srcStat = fs.existsSync(srcFile) ? fs.statSync(srcFile) : null;
        // Chỉ dùng min khi min mới hơn hoặc bằng file gốc.
        if (!srcStat || minStat.mtimeMs >= srcStat.mtimeMs) {
          req.url = req.url.replace(/\.(css|js)(\?|$)/, '.min.$1$2');
        }
      } catch (_err) {
        // Fallback an toàn: giữ file gốc.
      }
    }
  }
  next();
}

// Cấu hình EJS view engine và static files
const ONE_HOUR_SECONDS = 3600;
const THIRTY_DAYS_SECONDS = 30 * 24 * 60 * 60;
// Ảnh/font ít đổi tên nên giữ lâu hơn css/js (css/js tên cố định -> maxAge ngắn + ETag).
const LONG_LIVED_EXTENSIONS = new Set([
  '.png', '.jpg', '.jpeg', '.gif', '.svg', '.webp', '.ico',
  '.woff', '.woff2', '.ttf', '.eot',
]);

function configViewEngine(app) {
  app.set('view engine', 'ejs');
  app.set('views', path.join(__dirname, '..', 'views'));
  app.use(serveMinifiedInProduction);
  // T7-3-3: cấu hình static tại MỘT chỗ duy nhất (server.js không còn mount trùng).
  // Lựa chọn (a): css/js max-age ngắn (1 giờ) + ETag; ảnh/font max-age dài (30 ngày).
  app.use(
    express.static(path.join(__dirname, '..', 'public'), {
      etag: true,
      setHeaders(res, filePath) {
        const ext = path.extname(filePath).toLowerCase();
        if (ext === '.css' || ext === '.js') {
          res.setHeader('Cache-Control', 'public, max-age=' + ONE_HOUR_SECONDS);
        } else if (LONG_LIVED_EXTENSIONS.has(ext)) {
          res.setHeader('Cache-Control', 'public, max-age=' + THIRTY_DAYS_SECONDS);
        }
      },
    })
  );
}

module.exports = configViewEngine;
module.exports.serveMinifiedInProduction = serveMinifiedInProduction;
