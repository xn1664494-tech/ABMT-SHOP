const RolePermission = require('../model/RolePermission');
const ErrorResponse = require('../utils/appError');
const {
  ALL_SECTION_KEYS,
  CAPABILITIES,
  STAFF_ROLES,
  getDefaultRoleSections,
  refreshRolePermissionsCache,
  invalidateRolePermissionsCache,
} = require('../config/permissions');
const {
  AUDIT_ACTIONS,
  TARGET_TYPES,
  buildAuditEvent,
  publishAuditEvent,
} = require('./auditEvent');

const normalizeMatrix = (input) => {
  const out = {};
  for (const role of STAFF_ROLES) {
    const roleInput = input && input[role] && typeof input[role] === 'object' ? input[role] : {};
    const sections = {};
    for (const section of ALL_SECTION_KEYS) {
      const raw = roleInput[section];
      if (raw === '*') {
        sections[section] = '*';
      } else if (Array.isArray(raw)) {
        const caps = raw.filter((c) => CAPABILITIES.includes(c));
        if (caps.length) sections[section] = Array.from(new Set(caps));
      }
    }
    out[role] = sections;
  }
  // admin luôn đủ quyền
  out.admin = ALL_SECTION_KEYS.reduce((acc, s) => { acc[s] = '*'; return acc; }, {});
  return out;
};

const getMatrix = async () => {
  await refreshRolePermissionsCache({ force: true });
  const rows = await RolePermission.find({ role: { $in: STAFF_ROLES } }).lean();
  const defaults = getDefaultRoleSections();
  const matrix = {};
  for (const role of STAFF_ROLES) {
    const row = rows.find((r) => r.role === role);
    matrix[role] = normalizeMatrix({ [role]: (row && row.sections) || defaults[role] || {} })[role];
  }
  matrix.admin = ALL_SECTION_KEYS.reduce((acc, s) => { acc[s] = '*'; return acc; }, {});
  return { roles: STAFF_ROLES, sections: ALL_SECTION_KEYS, capabilities: CAPABILITIES, matrix };
};

const updateMatrix = async ({ matrix, actor }) => {
  if (!actor || actor.role !== 'admin') {
    throw new ErrorResponse('Chi quan tri vien duoc cap nhat phan quyen', 403);
  }
  const normalized = normalizeMatrix(matrix || {});

  // Không cho tự bỏ quyền accounts của admin - admin đã bị ép full ở normalize.
  const before = await getMatrix();

  for (const role of STAFF_ROLES) {
    await RolePermission.findOneAndUpdate(
      { role },
      { $set: { role, sections: normalized[role], updatedBy: actor._id || actor.id } },
      { upsert: true, new: true },
    );
  }

  invalidateRolePermissionsCache();
  await refreshRolePermissionsCache({ force: true });

  await publishAuditEvent(
    buildAuditEvent({
      actorId: actor._id || actor.id,
      actorRole: actor.role,
      action: AUDIT_ACTIONS.ADMIN_ROLE_PERMISSIONS_UPDATED,
      targetType: TARGET_TYPES.USER,
      targetId: String(actor._id || actor.id),
      before: before.matrix,
      after: normalized,
    }),
  );

  return getMatrix();
};

module.exports = { getMatrix, updateMatrix };
