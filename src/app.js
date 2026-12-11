const express = require('express');
const ejs = require('ejs');
const compression = require('compression');
const cookieParser = require('cookie-parser');
const routes = require('./routes');
const apiRoutes = require('./routes/api');
const notFound = require('./middleware/404');
const errorHandler = require('./middleware/errorHandler');
const { currentUser } = require('./middleware/currentUser');
const securityHeaders = require('./middleware/securityHeaders');
const nosqlSanitize = require('./middleware/nosqlSanitize');
const configViewEngine = require('./config/viewEngine');
const cancelReasons = require('./config/cancelReasons');
const htmlSafety = require('./utils/htmlSafety');
const { installAuditLogPublisher } = require('./services/auditLogService');

/**
 * T6-1-2: chi cai dat publisher that khi khong chay test. Trong suite DB-free
 * cac test fake model se tu cai publisher cua rieng test, khong roi vao DB that.
 */
if (process.env.NODE_ENV !== 'test') {
  installAuditLogPublisher();
}

const app = express();

/**
 * Cấu hình trust proxy chỉ khi được khai báo tường minh qua biến môi trường.
 * - Không bật mặc định để tránh tin X-Forwarded-For từ client trực tiếp.
 * - Khi chạy sau reverse proxy/TLS termination (ví dụ Render/nginx), đặt
 *   TRUST_PROXY theo đúng hạ tầng (thường là số hop, ví dụ "1").
 * - Giá trị số được chuyển sang Number; giá trị khác (vd "loopback") giữ nguyên
 *   để Express tự xử lý. Không dùng giá trị không rõ ràng.
 */
const configureTrustProxy = (expressApp) => {
  const raw = process.env.TRUST_PROXY;
  if (raw === undefined || raw === null || raw === '') {
    return;
  }

  const normalized = String(raw).trim();
  if (normalized === '' || normalized === '0' || normalized.toLowerCase() === 'false') {
    return;
  }

  const numeric = Number(normalized);
  expressApp.set('trust proxy', Number.isInteger(numeric) ? numeric : normalized);
};

configureTrustProxy(app);

// T7-1-2: dung dich vu escape/safe href tai diem render EJS (khong doi du lieu DB/API).
app.use((req, res, next) => {
  res.locals.escapeHtml = htmlSafety.escapeHtml;
  res.locals.safeHref = htmlSafety.safeHref;
  // Cache-busting cho asset admin/shop: đổi file => đổi URL ?v=mtime.
  const { assetUrl } = require('./utils/assetUrl');
  res.locals.assetUrl = assetUrl;
  next();
});

// T7-1-1: security headers + CSP nonce cho moi request, dat truoc static/routes.
app.use(securityHeaders);

// T7-3-1: nen gzip cho response truoc static va route (khong ho tro brotli).
app.use(compression());

// View engine (EJS) + static files — bổ sung từ nhánh UI
app.engine('ejs', ejs.__express);
app.set('view engine', 'ejs');
configViewEngine(app);

// Danh mục lý do hủy dùng chung cho dialog khách hàng và quản trị viên.
app.locals.cancelReasons = cancelReasons;

// T7-1-3: khai báo tường minh kích thước body (đúng default 100kb của body-parser)
// để cấu hình được kiểm chứng bằng test, không đổi ngưỡng hiện tại.
const BODY_LIMIT = '100kb';
app.use(express.json({ limit: BODY_LIMIT }));
app.use(express.urlencoded({ extended: true, limit: BODY_LIMIT }));
// T7-1-2: chan NoSQL operator injection ngay sau khi parse body.
app.use(nosqlSanitize);
app.use(cookieParser());

// Smoke check: server còn sống (khai báo trước routes để không bị catch-all chặn).
app.get('/health', (req, res) => {
  res.status(200).json({ status: 'ok' });
});

// Routes — API chỉ mount dưới /api, trang HTML mount dưới /
app.use('/api', apiRoutes);
// Middleware nhận biết người dùng hiện tại chỉ cho route trang (EJS), không áp cho /api
app.use(currentUser);
app.use(require('./middleware/navCategories').navCategories);
app.use(require('./middleware/backNavigation').backNavigation);
app.use('/', routes);

// 404 cho route không khớp — sau toàn bộ routes
app.use(notFound);

// Xử lý lỗi tập trung — luôn đặt CUỐI CÙNG
app.use(errorHandler);

module.exports = app;

