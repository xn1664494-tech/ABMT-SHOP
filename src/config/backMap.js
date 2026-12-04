/**
 * Fallback dich cho nut "Quay lai" khi trinh duyet khong co lich su
 * hoac referrer khong hop le (deep link, F5, mo tab moi...).
 *
 * Moi route chi can tra ve mot dich an toan, khong tao vong lap
 * A -> B -> A. Client (back-nav.js) se uu tien referrer / stack
 * truoc khi dung bang nay.
 */

const EXACT_ROUTES = new Map([
  ['/cart', '/catalog'],
  ['/checkout', '/cart'],
  ['/catalog', '/'],
  ['/orders', '/account?tab=orders'],
  ['/account', '/'],
  ['/profile', '/account'],
  ['/address/new', '/account'],
  ['/admin', '/'],
  ['/admin/products', '/admin'],
  ['/admin/categories', '/admin'],
  ['/admin/inventory', '/admin'],
  ['/admin/orders', '/admin'],
  ['/admin/returns', '/admin/orders'],
  ['/admin/accounts', '/admin'],
  ['/admin/users', '/admin/accounts'],
]);

const PATTERN_ROUTES = [
  [/^\/products\/[^/]+\/?$/, '/catalog'],
  [/^\/orders\/[^/]+\/?$/, '/account?tab=orders'],
  [/^\/account\/orders\/[^/]+\/?$/, '/account?tab=orders'],
  [/^\/admin\/orders\/[^/]+\/?$/, '/admin/orders'],
  [/^\/admin\/returns\/[^/]+\/?$/, '/admin/orders'],
  [/^\/admin\/products\/new\/?$/, '/admin/products'],
  [/^\/admin\/products\/[^/]+\/edit\/?$/, '/admin/products'],
];

const normalizePath = (value) => {
  if (typeof value !== 'string' || value === '') {
    return '/';
  }
  let path = value.trim();
  const queryIndex = path.search(/[?#]/);
  if (queryIndex !== -1) {
    path = path.slice(0, queryIndex);
  }
  if (!path.startsWith('/')) {
    path = '/' + path;
  }
  if (path.length > 1 && path.endsWith('/')) {
    path = path.slice(0, -1);
  }
  return path || '/';
};

const resolveBackFallback = (value) => {
  const path = normalizePath(value);

  if (EXACT_ROUTES.has(path)) {
    return EXACT_ROUTES.get(path);
  }

  for (const [pattern, fallback] of PATTERN_ROUTES) {
    if (pattern.test(path)) {
      return fallback;
    }
  }

  // Cac khu vuc khong co dich cu the: quay ve trang chu cua khu vuc do.
  if (path.startsWith('/admin/')) {
    return '/admin';
  }

  return '/';
};

module.exports = {
  EXACT_ROUTES,
  PATTERN_ROUTES,
  normalizePath,
  resolveBackFallback,
};
