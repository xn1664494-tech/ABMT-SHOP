/**
 * Ma trận phân quyền theo section cho nhân sự (admin/hr/pr).
 * - ROLE_SECTIONS: role -> (section -> capabilities).
 *   '*' = toàn quyền; mảng = chỉ các action được phép.
 * - Thêm role mới: thêm đúng 1 dòng vào ROLE_SECTIONS.
 * - Section có 2 nhóm con: accounts.customers / accounts.staff.
 */
const SECTIONS = [
  'dashboard',
  'products',
  'categories',
  'orders',
  'accounts.customers',
  'accounts.staff',
];

const ALL = SECTIONS.reduce((acc, section) => {
  acc[section] = '*';
  return acc;
}, {});

const VIEW = ['view'];
const STAFF_VIEW_TOGGLE = ['view', 'toggleStatus'];

const ROLE_SECTIONS = {
  admin: ALL,
  hr: {
    dashboard: VIEW,
    'accounts.customers': VIEW,
    'accounts.staff': STAFF_VIEW_TOGGLE,
  },
  pr: {
    dashboard: VIEW,
    products: '*',
    categories: '*',
  },
};

const STAFF_ROLES = ['admin', 'hr', 'pr'];

const ROLE_LABELS = {
  admin: 'Quản trị viên',
  hr: 'Nhân sự',
  pr: 'Truyền thông',
};

const SECTION_ALIASES = {
  accounts: ['accounts.customers', 'accounts.staff'],
};

const expandSections = (section) => SECTION_ALIASES[section] || [section];

const canAccessSection = (role, section) => {
  const permissions = ROLE_SECTIONS[role];
  if (!permissions) return false;
  return expandSections(section).some((key) =>
    Object.prototype.hasOwnProperty.call(permissions, key)
  );
};

const can = (role, section, action) => {
  const permissions = ROLE_SECTIONS[role];
  if (!permissions) return false;

  return expandSections(section).some((key) => {
    if (!Object.prototype.hasOwnProperty.call(permissions, key)) return false;
    const capabilities = permissions[key];
    return capabilities === '*' || (Array.isArray(capabilities) && capabilities.includes(action));
  });
};

module.exports = {
  SECTIONS,
  ROLE_SECTIONS,
  STAFF_ROLES,
  ROLE_LABELS,
  canAccessSection,
  can,
};
