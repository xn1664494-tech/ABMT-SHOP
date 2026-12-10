/**
 * Contract su kien audit. buildAuditEvent giu nguyen 7 field; publisher duoc
 * bao boi fail-open co log de loi ghi audit khong lam business mutation fail.
 */
const AUDIT_ACTIONS = Object.freeze({
  ADMIN_ROLE_CHANGED: 'admin.user.role.changed',
  ADMIN_USER_STATUS_CHANGED: 'admin.user.status.changed',
  ADMIN_STAFF_CREATED: 'admin.staff.created',
  ADMIN_USER_UPDATED: 'admin.user.updated',
  ADMIN_USER_DELETED: 'admin.user.deleted',
  ADMIN_USER_RESTORED: 'admin.user.restored',
  ADMIN_USER_PURGED: 'admin.user.purged',
  ADMIN_USER_PASSWORD_RESET: 'admin.user.password_reset',
  USER_UNLOCK_REQUEST_CREATE: 'user.unlock_request.create',
  USER_UNLOCK_REQUEST_REVIEW: 'user.unlock_request.review',
  ADMIN_USER_REVEALED: 'user.reveal',
  ADMIN_ROLE_PERMISSIONS_UPDATED: 'admin.role_permissions.updated',
  ADMIN_ORDER_STATUS_CHANGED: 'admin.order.status.changed',
  ADMIN_ORDER_RETURN_APPROVED: 'admin.order.return.approved',
  ADMIN_ORDER_RETURN_REJECTED: 'admin.order.return.rejected',
  CUSTOMER_ORDER_RETURN_REQUESTED: 'customer.order.return.requested',
  SYSTEM_ORDER_EXPIRED: 'system.order.expired',
  ADMIN_PRODUCT_CREATED: 'admin.product.created',
  ADMIN_PRODUCT_UPDATED: 'admin.product.updated',
  ADMIN_PRODUCT_DELETED: 'admin.product.deleted',
  ADMIN_PRODUCT_RESTORED: 'admin.product.restored',
  ADMIN_PRODUCT_DUPLICATED: 'admin.product.duplicated',
  ADMIN_PRODUCT_BULK: 'admin.product.bulk',
});

const TARGET_TYPES = Object.freeze({
  USER: 'User',
  ORDER: 'Order',
  PRODUCT: 'Product',
});

/**
 * @param {{
 *   actorId: string,
 *   actorRole: string,
 *   action: string,
 *   targetType: string,
 *   targetId: string,
 *   before: object,
 *   after: object,
 * }} input
 */
const buildAuditEvent = ({
  actorId,
  actorRole,
  action,
  targetType,
  targetId,
  before,
  after,
}) => ({
  actorId: String(actorId),
  actorRole,
  action,
  targetType,
  targetId: String(targetId),
  before,
  after,
});

// No-op mac dinh. App wiring (khong chay trong env test) thay the bang
// AuditLog publisher; khong doi hanh vi buildAuditEvent cua T5-1-3.
const noopPublisher = async () => {};
let publisher = noopPublisher;

const setAuditPublisher = (fn) => {
  publisher = typeof fn === 'function' ? fn : noopPublisher;
};

// Fail-open co log: audit khong duoc lam business operation fail sau khi DB da ghi.
// Chi log metadata + message; khong log before/after vi co the chua du lieu nhay cam.
const logAuditFailure = (event, error) => {
  const message =
    error && typeof error.message === 'string'
      ? error.message.slice(0, 200)
      : String(error);
  console.error(
    JSON.stringify({
      level: 'error',
      scope: 'audit',
      action: event && event.action,
      targetType: event && event.targetType,
      targetId: event && event.targetId,
      actorId: event && event.actorId,
      actorRole: event && event.actorRole,
      message,
    })
  );
};

const publishAuditEvent = async (event) => {
  try {
    return await publisher(event);
  } catch (error) {
    logAuditFailure(event, error);
    return undefined;
  }
};

module.exports = {
  AUDIT_ACTIONS,
  TARGET_TYPES,
  buildAuditEvent,
  publishAuditEvent,
  setAuditPublisher,
};
