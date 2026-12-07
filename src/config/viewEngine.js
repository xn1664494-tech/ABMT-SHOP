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
function configViewEngine(app) {
  app.set('view engine', 'ejs');
  app.set('views', path.join(__dirname, '..', 'views'));
  app.use(serveMinifiedInProduction);
  app.use(express.static(path.join(__dirname, '..', 'public')));
}

module.exports = configViewEngine;
module.exports.serveMinifiedInProduction = serveMinifiedInProduction;
