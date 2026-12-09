const adminMenu = require('../config/adminMenu');
const { ROLE_LABELS, STAFF_ROLES, canAccessSection } = require('../config/permissions');
const { pendingCount, returnsPendingCount } = require('../services/adminOrderService');
let chatService;
try { chatService = require('../services/chatService'); } catch (e) { chatService = null; }

const PENDING_CACHE_MS = 30 * 1000;

let cachedPending = { value: 0, expiresAt: 0, returns: 0, chat: 0 };

const resolveKey = (pathname) => {
  const normalized = String(pathname || '/').split('?')[0].replace(/\/+$/, '') || '/';
  let best = null;
  let bestLength = -1;

  adminMenu.forEach((group) => {
    group.items.forEach((item) => {
      const href = String(item.href).replace(/\/+$/, '') || '/';
      const matches = normalized === href || normalized.startsWith(`${href}/`);
      if (matches && href.length > bestLength) {
        best = item.key;
        bestLength = href.length;
      }
    });
  });

  if (normalized.startsWith('/admin/users')) return 'accounts';
  return best;
};

const filterMenu = (role) =>
  adminMenu
    .map((group) => ({
      ...group,
      items: group.items.filter(
        (item) => !item.section || canAccessSection(role, item.section),
      ),
    }))
    .filter((group) => group.items.length > 0);

const pageSection = (pathname) => {
  const normalized = String(pathname || '/').split('?')[0].replace(/\/+$/, '') || '/';
  if (normalized.startsWith('/admin/accounts')) return 'accounts';
  let best = null;
  let bestLength = -1;
  adminMenu.forEach((group) => {
    group.items.forEach((item) => {
      if (!item.section) return;
      const href = String(item.href).replace(/\/+$/, '') || '/';
      if ((normalized === href || normalized.startsWith(`${href}/`)) && href.length > bestLength) {
        best = item.section;
        bestLength = href.length;
      }
    });
  });
  return best;
};

function adminLocals(req, res, next) {
  const currentUser = res.locals.currentUser || {};
  const role = currentUser.role || '';

  res.locals.adminMenu = filterMenu(role);
  res.locals.adminActive = resolveKey(req.path);
  res.locals.adminCanViewAccounts = canAccessSection(role, 'accounts.customers');
  res.locals.adminChatWaiting = 0;

  const section = pageSection(req.path);
  res.locals.adminPageRoles = section
    ? STAFF_ROLES.filter((staffRole) => canAccessSection(staffRole, section))
    : STAFF_ROLES.slice();
  res.locals.aswNext = req.originalUrl;

  const now = Date.now();
  const useCache = cachedPending.expiresAt > now;
  const pendingPromise = useCache ? Promise.resolve(cachedPending.value) : pendingCount();
  const returnsPromise = useCache ? Promise.resolve(cachedPending.returns) : returnsPendingCount();

  Promise.all([pendingPromise, returnsPromise])
    .then(async ([adminPending, adminReturnsPending]) => {
      if (!useCache) {
        cachedPending = { value: adminPending, returns: adminReturnsPending, expiresAt: now + PENDING_CACHE_MS };
      }
      res.locals.adminPending = adminPending;
      res.locals.adminReturnsPending = adminReturnsPending;
      let adminChatWaiting = 0;
      try {
        if (chatService) adminChatWaiting = await chatService.countWaitingAdmin();
      } catch (e) { adminChatWaiting = 0; }
      res.locals.adminChatWaiting = adminChatWaiting;
      res.locals.adminUser = {
        id: currentUser.id || '',
        name: currentUser.name || 'Quản trị viên',
        email: currentUser.email || '',
        role,
        roleLabel: ROLE_LABELS[role] || 'Quản trị viên',
      };
      next();
    })
    .catch(() => {
      res.locals.adminPending = 0;
      res.locals.adminReturnsPending = 0;
      res.locals.adminChatWaiting = 0;
      res.locals.adminUser = {
        id: currentUser.id || '',
        name: currentUser.name || 'Quản trị viên',
        email: currentUser.email || '',
        role,
        roleLabel: ROLE_LABELS[role] || 'Quản trị viên',
      };
      next();
    });
}

module.exports = adminLocals;
module.exports.resolveKey = resolveKey;
module.exports.filterMenu = filterMenu;
