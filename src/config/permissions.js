/**
 * Ma trận phân quyền theo section cho nhân sự (admin/hr/pr).
 * - ROLE_SECTIONS_DEFAULT: mặc định (seed/lấy từ cấu hình) khi DB chưa có hoặc DB lỗi.
 * - Cache bộ nhớ: đọc từ DB, TTL ngắn + vô hiệu khi sửa.
 * - canAccessSection/can giữ API sync (đọc cache, fallback mặc định).
 */

const SECTIONS = [
  'dashboard',
  'products',
  'categories',
  'orders',
  'accounts.customers',
  'accounts.staff',
  'chat',
  'notifications',
  'reports',
];

const ALL = SECTIONS.reduce((acc, section) => {
  acc[section] = '*';
  return acc;
}, {});

const VIEW = ['view'];
const STAFF_VIEW_TOGGLE = ['view', 'toggleStatus'];

const ROLE_SECTIONS_DEFAULT = {
  admin: { ...ALL },
  hr: {
    dashboard: VIEW,
    'accounts.customers': VIEW,
    'accounts.staff': STAFF_VIEW_TOGGLE,
    notifications: VIEW,
  },
  pr: {
    dashboard: VIEW,
    products: '*',
    categories: '*',
    notifications: VIEW,
    chat: '*',
  },
};

const STAFF_ROLES = ['admin', 'hr', 'pr'];

const ROLE_LABELS = {
  admin: 'Quản trị viên',
  hr: 'Nhân sự',
  pr: 'Truyền thông',
  customer: 'Khách hàng',
};

const SECTION_ALIASES = {
  accounts: ['accounts.customers', 'accounts.staff'],
  // Trang/API tồn kho nằm trong nhóm quyền sản phẩm.
  inventory: ['products'],
};

const SECTION_LABELS = {
  dashboard: 'Tổng quan',
  products: 'Sản phẩm',
  categories: 'Danh mục',
  orders: 'Đơn hàng',
  'accounts.customers': 'Tài khoản - Khách hàng',
  'accounts.staff': 'Tài khoản - Nhân sự',
  chat: 'Chat',
  notifications: 'Thông báo',
  reports: 'Báo cáo',
};

const CAPABILITIES = ['view', 'create', 'update', 'delete', 'export'];

const expandSections = (section) => SECTION_ALIASES[section] || [section];

const clone = (obj) => JSON.parse(JSON.stringify(obj));

let cache = {
  roleSections: clone(ROLE_SECTIONS_DEFAULT),
  loadedAt: 0,
  ttlMs: 30 * 1000,
};

const normalizeSections = (sections) => {
  const src = sections && typeof sections === 'object' ? sections : {};
  const out = {};
  for (const key of SECTIONS) {
    const val = src[key];
    if (val === '*') {
      out[key] = '*';
    } else if (Array.isArray(val)) {
      out[key] = val.filter((c) => CAPABILITIES.includes(c));
    }
  }
  return out;
};

const getRoleSections = () => cache.roleSections;

const getDefaultRoleSections = () => clone(ROLE_SECTIONS_DEFAULT);

const invalidateRolePermissionsCache = () => {
  cache.loadedAt = 0;
};

const setRoleSectionsCache = (roleSections) => {
  const next = clone(ROLE_SECTIONS_DEFAULT);
  for (const role of STAFF_ROLES) {
    if (roleSections && roleSections[role]) {
      next[role] = normalizeSections(roleSections[role]);
    }
  }
  // admin luôn đủ quyền
  next.admin = { ...ALL };
  cache.roleSections = next;
  cache.loadedAt = Date.now();
};

const refreshRolePermissionsCache = async ({ force = false } = {}) => {
  if (!force && cache.loadedAt && Date.now() - cache.loadedAt < cache.ttlMs) {
    return cache.roleSections;
  }
  try {
    const RolePermission = require('../model/RolePermission');
    const rows = await RolePermission.find({ role: { $in: STAFF_ROLES } }).lean();
    if (!rows || rows.length === 0) {
      // seed defaults nếu chưa có
      await Promise.all(
        STAFF_ROLES.map((role) =>
          RolePermission.updateOne(
            { role },
            { $setOnInsert: { role, sections: ROLE_SECTIONS_DEFAULT[role] || {} } },
            { upsert: true },
          ),
        ),
      );
      const seeded = await RolePermission.find({ role: { $in: STAFF_ROLES } }).lean();
      const map = {};
      seeded.forEach((r) => { map[r.role] = r.sections || {}; });
      setRoleSectionsCache(map);
      return cache.roleSections;
    }
    const map = {};
    rows.forEach((r) => { map[r.role] = r.sections || {}; });
    setRoleSectionsCache(map);
    return cache.roleSections;
  } catch (error) {
    // DB lỗi: fallback cache/default hiện có, không crash
    if (!cache.loadedAt) {
      cache.roleSections = clone(ROLE_SECTIONS_DEFAULT);
    }
    return cache.roleSections;
  }
};

const canAccessSection = (role, section) => {
  const permissions = getRoleSections()[role];
  if (!permissions) return false;
  return expandSections(section).some((key) =>
    Object.prototype.hasOwnProperty.call(permissions, key),
  );
};

const can = (role, section, action) => {
  const permissions = getRoleSections()[role];
  if (!permissions) return false;

  return expandSections(section).some((key) => {
    if (!Object.prototype.hasOwnProperty.call(permissions, key)) return false;
    const capabilities = permissions[key];
    return capabilities === '*' || (Array.isArray(capabilities) && capabilities.includes(action));
  });
};

module.exports = {
  SECTIONS,
  ALL_SECTION_KEYS: SECTIONS,
  CAPABILITIES,
  SECTION_LABELS,
  ROLE_SECTIONS: ROLE_SECTIONS_DEFAULT, // backward compat
  ROLE_SECTIONS_DEFAULT,
  STAFF_ROLES,
  ROLE_LABELS,
  canAccessSection,
  can,
  getRoleSections,
  getDefaultRoleSections,
  refreshRolePermissionsCache,
  invalidateRolePermissionsCache,
  setRoleSectionsCache,
};
