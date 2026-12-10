const bcrypt = require('bcryptjs');
const User = require('../model/User');
const UnlockRequest = require('../model/UnlockRequest');
const notificationService = require('./notificationService');
const { buildAuditEvent, publishAuditEvent, AUDIT_ACTIONS, TARGET_TYPES } = require('./auditEvent');
const { findBannedWords } = require('../config/bannedWords');
const ErrorResponse = require('../utils/appError');

const HOUR_24 = 24 * 60 * 60 * 1000;

function maskUnlockRequest(req) {
  if (!req) return null;
  return {
    id: String(req._id),
    email: req.email,
    phone: req.phone || '',
    status: req.status,
    message: req.message,
    adminNote: req.adminNote || '',
    createdAt: req.createdAt,
    handledAt: req.handledAt || null,
    handledBy: req.handledBy
      ? { id: String(req.handledBy._id || req.handledBy), name: req.handledBy.name || '' }
      : null,
  };
}

async function findBlockedUserByCredentials(email, password) {
  const normalizedEmail = String(email || '').trim().toLowerCase();
  const user = await User.findOne({ email: normalizedEmail }).select(
    '+password name email phone status isDeleted blockedReasonCode blockedReasonText blockedAt tokenVersion'
  );
  if (!user || user.isDeleted) {
    throw new ErrorResponse('Email hoặc mật khẩu không đúng', 401);
  }
  const matched = await bcrypt.compare(String(password ?? ''), user.password);
  if (!matched) {
    throw new ErrorResponse('Email hoặc mật khẩu không đúng', 401);
  }
  if (user.status !== 'blocked') {
    const err = new ErrorResponse('Tài khoản này hiện không bị khóa.', 400);
    err.code = 'ACCOUNT_NOT_BLOCKED';
    throw err;
  }
  return user;
}

async function createUnlockRequest({ email, password, phone, message, actorIp }) {
  const user = await findBlockedUserByCredentials(email, password);
  if (!user || user.isDeleted) {
    throw new ErrorResponse('Tài khoản này hiện không khả dụng.', 400);
  }

  const normalizedPhone = String(phone || '').trim();
  if (user.phone) {
    if (!normalizedPhone) {
      throw new ErrorResponse('Vui lòng nhập số điện thoại đã đăng ký.', 400, {
        details: [{ field: 'phone', message: 'Vui lòng nhập số điện thoại đã đăng ký.' }],
      });
    }
    if (normalizedPhone !== String(user.phone).trim()) {
      throw new ErrorResponse('Số điện thoại không khớp với tài khoản.', 400, {
        details: [{ field: 'phone', message: 'Số điện thoại không khớp với tài khoản đã đăng ký.' }],
      });
    }
  }

  // Lọc từ ngữ xúc phạm / không phù hợp
  const banned = findBannedWords(String(message || ''));
  if (banned.length > 0) {
    throw new ErrorResponse('Nội dung giải trình chứa từ ngữ không phù hợp. Vui lòng chỉnh sửa lại.', 400, {
      details: [{ field: 'message', message: 'Nội dung giải trình chứa từ ngữ không phù hợp. Vui lòng chỉnh sửa lại.' }],
    });
  }

  // 1 yêu cầu pending / tài khoản
  const pending = await UnlockRequest.findOne({ user: user._id, status: 'pending' }).lean();
  if (pending) {
    throw new ErrorResponse('Bạn đã có yêu cầu mở khóa đang chờ duyệt. Vui lòng chờ quản trị viên xử lý.', 409, {
      code: 'UNLOCK_REQUEST_PENDING',
      data: { request: maskUnlockRequest(pending) },
    });
  }

  // 24h sau từ chối
  const latestRejected = await UnlockRequest.findOne({ user: user._id, status: 'rejected' }).sort({ handledAt: -1, createdAt: -1 }).lean();
  if (latestRejected && latestRejected.handledAt) {
    const waitUntil = new Date(new Date(latestRejected.handledAt).getTime() + HOUR_24);
    if (waitUntil.getTime() > Date.now()) {
      const waitHours = Math.ceil((waitUntil.getTime() - Date.now()) / (60 * 60 * 1000));
      throw new ErrorResponse(`Yêu cầu mở khóa trước đó đã bị từ chối. Vui lòng thử lại sau khoảng ${waitHours} giờ.`, 429, {
        code: 'UNLOCK_REQUEST_COOLDOWN',
        data: { waitUntil, request: maskUnlockRequest(latestRejected) },
      });
    }
  }

  const request = await UnlockRequest.create({
    user: user._id,
    email: user.email,
    phone: normalizedPhone,
    message: String(message || '').trim(),
    status: 'pending',
  });

  // Thông báo cho admin/staff quản lý tài khoản
  try {
    await notificationService.notifyStaff({
      section: 'accounts',
      actorId: user._id,
      type: 'account_unlock_request',
      title: 'Yêu cầu mở khóa tài khoản',
      body: `${user.email} đã gửi yêu cầu mở khóa tài khoản.`,
      link: '/admin/accounts?tab=locked',
      dedupeKey: `unlock-request:${request._id}:pending`,
    });
  } catch (_) {
    // không chặn luồng chính
  }

  await publishAuditEvent(
    buildAuditEvent({
      actor: { id: user._id, role: user.role, email: user.email },
      action: AUDIT_ACTIONS.USER_UNLOCK_REQUEST_CREATE,
      target: { type: TARGET_TYPES.USER, id: String(user._id) },
      before: { status: user.status },
      after: { unlockRequestId: String(request._id), status: 'pending' },
      meta: { reason: 'user_submitted_unlock_request', ip: actorIp || '' },
    })
  );

  return maskUnlockRequest(request);
}

async function getLatestUnlockRequestByEmail(email) {
  const normalizedEmail = String(email || '').trim().toLowerCase();
  if (!normalizedEmail) return null;
  const latest = await UnlockRequest.findOne({ email: normalizedEmail })
    .sort({ createdAt: -1 })
    .populate('handledBy', 'name')
    .lean();
  return latest;
}

async function getUnlockRequestStatus({ email, password }) {
  const user = await findBlockedUserByCredentials(email, password);
  const latest = await UnlockRequest.findOne({ user: user._id })
    .sort({ createdAt: -1 })
    .populate('handledBy', 'name')
    .lean();
  return {
    account: {
      email: user.email,
      status: user.status,
      blockedReasonCode: user.blockedReasonCode || '',
      blockedReasonText: user.blockedReasonText || '',
      blockedAt: user.blockedAt || null,
    },
    request: maskUnlockRequest(latest),
  };
}

async function listUnlockRequests({ status = 'pending' } = {}) {
  const filter = {};
  if (status) filter.status = status;
  const items = await UnlockRequest.find(filter)
    .sort({ createdAt: -1 })
    .populate('user', 'name email role status blockedReasonText blockedAt')
    .populate('handledBy', 'name email')
    .lean();
  return items.map((item) => ({
    ...maskUnlockRequest(item),
    user: item.user
      ? {
          id: String(item.user._id),
          name: item.user.name || '',
          email: item.user.email || '',
          role: item.user.role || '',
          status: item.user.status || '',
          blockedReasonText: item.user.blockedReasonText || '',
          blockedAt: item.user.blockedAt || null,
        }
      : null,
  }));
}

async function reviewUnlockRequest({ requestId, action, adminNote, actor }) {
  const request = await UnlockRequest.findById(requestId);
  if (!request) throw new ErrorResponse('Yêu cầu mở khóa không tồn tại.', 404);
  if (request.status !== 'pending') {
    throw new ErrorResponse('Yêu cầu này đã được xử lý.', 409, { data: { request: maskUnlockRequest(request) } });
  }

  const user = await User.findById(request.user).select('+password name email role status blockedReasonCode blockedReasonText blockedAt tokenVersion isDeleted');
  if (!user) throw new ErrorResponse('Tài khoản không tồn tại.', 404);

  const note = String(adminNote || '').trim();
  if (action === 'reject' && !note) {
    throw new ErrorResponse('Vui lòng nhập lý do từ chối.', 400, {
      details: [{ field: 'adminNote', message: 'Vui lòng nhập lý do từ chối.' }],
    });
  }

  const now = new Date();
  request.status = action === 'approve' ? 'approved' : 'rejected';
  request.adminNote = note;
  request.handledBy = actor._id;
  request.handledAt = now;
  await request.save();

  if (action === 'approve') {
    const before = {
      status: user.status,
      blockedReasonCode: user.blockedReasonCode || '',
      blockedReasonText: user.blockedReasonText || '',
      blockedAt: user.blockedAt || null,
    };
    user.status = 'active';
    user.blockedReasonCode = '';
    user.blockedReasonText = '';
    user.blockedAt = null;
    user.blockedBy = null;
    await user.save();

    await publishAuditEvent(
      buildAuditEvent({
        actor: { id: actor._id, role: actor.role, email: actor.email },
        action: AUDIT_ACTIONS.ADMIN_USER_STATUS_UPDATE,
        target: { type: TARGET_TYPES.USER, id: String(user._id) },
        before,
        after: {
          status: 'active',
          blockedReasonCode: '',
          blockedReasonText: '',
          blockedAt: null,
        },
        meta: { reason: 'unlock_request_approved', unlockRequestId: String(request._id) },
      })
    );
  }

  await publishAuditEvent(
    buildAuditEvent({
      actor: { id: actor._id, role: actor.role, email: actor.email },
      action: AUDIT_ACTIONS.USER_UNLOCK_REQUEST_REVIEW,
      target: { type: TARGET_TYPES.USER, id: String(user._id) },
      before: { unlockRequestStatus: 'pending' },
      after: { unlockRequestStatus: request.status, adminNote: request.adminNote || '' },
      meta: { unlockRequestId: String(request._id), action },
    })
  );

  try {
    await notificationService.notify({
      userId: user._id,
      actorId: actor._id,
      type: action === 'approve' ? 'account_unlock_approved' : 'account_unlock_rejected',
      title: action === 'approve' ? 'Yêu cầu mở khóa đã được duyệt' : 'Yêu cầu mở khóa bị từ chối',
      body:
        action === 'approve'
          ? 'Tài khoản của bạn đã được mở khóa. Bạn có thể đăng nhập lại.'
          : `Yêu cầu mở khóa của bạn đã bị từ chối.${request.adminNote ? ' Lý do: ' + request.adminNote : ''}`,
      link: '/login',
      dedupeKey: `unlock-request:${request._id}:${request.status}`,
    });
  } catch (_) {
    // không chặn luồng chính
  }

  return maskUnlockRequest(request);
}

module.exports = {
  createUnlockRequest,
  getLatestUnlockRequestByEmail,
  getUnlockRequestStatus,
  listUnlockRequests,
  reviewUnlockRequest,
};
