const path = require('path');
const fs = require('fs');
const express = require('express');

/**
 * T7-3-1: o production, neu co ban minify (.min.css/.min.js) thi phuc vu ban do
 * cho dung URL goc (/css/app.css, /js/form-draft.js). Nho vay khong phai sua view.
 * Dev (NODE_ENV != production) giu nguyen duong dan va file goc.
 */
function serveMinifiedInProduction(req, res, next) {
  if (process.env.NODE_ENV !== 'production') return next();
  if (req.method !== 'GET' && req.method !== 'HEAD') return next();
  const match = /^\/(css|js)\/([^/]+)\.(css|js)$/.exec(req.path);
  if (match) {
    const minFile = path.join(__dirname, '..', 'public', match[1], match[2] + '.min.' + match[3]);
    if (fs.existsSync(minFile)) {
      req.url = req.url.replace(/\.(css|js)(\?|$)/, '.min.$1$2');
    }
  }
  next();
}

// Cấu hình EJS view engine và static files
const ONE_HOUR_SECONDS = 3600;
const THIRTY_DAYS_SECONDS = 30 * 24 * 60 * 60;
// Anh/font it doi ten nen giu lau hon css/js (css/js ten co dinh -> maxAge ngan + ETag).
const LONG_LIVED_EXTENSIONS = new Set([
  '.png', '.jpg', '.jpeg', '.gif', '.svg', '.webp', '.ico',
  '.woff', '.woff2', '.ttf', '.eot',
]);

function configViewEngine(app) {
  app.set('view engine', 'ejs');
  app.set('views', path.join(__dirname, '..', 'views'));
  app.use(serveMinifiedInProduction);
  // T7-3-3: cau hinh static tai MOT cho duy nhat (server.js khong con mount trung).
  // Lua chon (a): css/js max-age ngan (1 gio) + ETag; anh/font max-age dai (30 ngay).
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
