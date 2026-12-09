const express = require('express');
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const multer = require('multer');
const { authenticate, optionalAuthenticate } = require('../middleware/authenticate');
const { csrfProtection } = require('../middleware/csrf');
const asyncHandler = require('../utils/asyncHandler');
const ErrorResponse = require('../utils/appError');
const reviewService = require('../services/reviewService');
const { findBannedWords } = require('../config/bannedWords');
const {
  getReviewMediaLimits,
  ALLOWED_REVIEW_MIMES,
  detectReviewMime,
  isAllowedImageMime,
  isAllowedVideoMime,
  extForMime,
  REVIEW_UPLOAD_DIR,
  REVIEW_UPLOAD_PUBLIC_PREFIX,
} = require('../config/reviewMedia');

const router = express.Router();

const TEMP_DIR = path.join(REVIEW_UPLOAD_DIR, '.tmp');

function ensureDir(dir) {
  fs.mkdirSync(dir, { recursive: true });
}

function safeUnlink(filePath) {
  try {
    if (filePath && fs.existsSync(filePath)) fs.unlinkSync(filePath);
  } catch (error) {
    // best effort
  }
}

function cleanupFiles(files) {
  (Array.isArray(files) ? files : []).forEach((file) => {
    if (file && file.path) safeUnlink(file.path);
  });
}

function collectUploadedFiles(req) {
  if (!req || !req.files) return [];
  if (Array.isArray(req.files)) return req.files;
  return Object.keys(req.files).reduce((all, key) => {
    const value = req.files[key];
    if (Array.isArray(value)) return all.concat(value);
    if (value) all.push(value);
    return all;
  }, []);
}

function reviewError(message, code, field, statusCode = 400) {
  const error = new ErrorResponse(message, statusCode);
  error.code = code;
  if (field) error.field = field;
  return error;
}

const storage = multer.diskStorage({
  destination(req, file, cb) {
    try {
      ensureDir(TEMP_DIR);
      cb(null, TEMP_DIR);
    } catch (error) {
      cb(error);
    }
  },
  filename(req, file, cb) {
    const unique = `${Date.now()}-${crypto.randomBytes(8).toString('hex')}`;
    cb(null, unique + '.tmp');
  },
});

function fileFilter(req, file, cb) {
  const mime = String(file.mimetype || '').toLowerCase();
  if (!ALLOWED_REVIEW_MIMES.includes(mime)) {
    return cb(reviewError(
      'Chỉ chấp nhận ảnh JPG, PNG, WEBP hoặc video MP4, WEBM',
      'REVIEW_FILE_TYPE',
      file.fieldname,
    ));
  }
  cb(null, true);
}

function makeUpload() {
  const limits = getReviewMediaLimits();
  const maxFileSize = Math.max(limits.imageMaxBytes, limits.videoMaxBytes);
  const maxFiles = limits.maxImages + limits.maxVideos;
  return multer({
    storage,
    fileFilter,
    limits: {
      fileSize: maxFileSize,
      files: maxFiles,
    },
  });
}

function uploadReviewMedia(req, res, next) {
  const upload = makeUpload();
  const limits = getReviewMediaLimits();
  const fields = [
    { name: 'images', maxCount: limits.maxImages },
    { name: 'video', maxCount: limits.maxVideos },
    // Giữ tương thích client cũ dùng một danh sách "media".
    { name: 'media', maxCount: maxFilesForLegacy(limits) },
  ];

  upload.fields(fields)(req, res, (error) => {
    const files = collectUploadedFiles(req);
    if (!error) return next();

    // Dọn file tạm nếu multer đã ghi dở.
    cleanupFiles(files);

    // Multer errors
    if (error.code === 'LIMIT_FILE_SIZE') {
      const mime = String((error.file && error.file.mimetype) || '').toLowerCase();
      const fieldName = String(error.field || (error.file && error.file.fieldname) || '');
      const isVideo = fieldName === 'video' || mime.startsWith('video/');
      const maxMb = Math.round((isVideo ? limits.videoMaxBytes : limits.imageMaxBytes) / (1024 * 1024));
      return next(reviewError(
        `${isVideo ? 'Mỗi video' : 'Mỗi ảnh'} tối đa ${maxMb}MB`,
        'REVIEW_FILE_TOO_LARGE',
        fieldName,
      ));
    }
    if (error.code === 'LIMIT_FILE_COUNT' || error.code === 'LIMIT_UNEXPECTED_FILE') {
      return next(reviewError(
        `Chỉ được tải lên tối đa ${limits.maxImages} ảnh và ${limits.maxVideos} video`,
        'REVIEW_FILE_COUNT',
        error.field,
      ));
    }
    if (error instanceof ErrorResponse) return next(error);
    return next(reviewError('Không thể tải tệp lên. Vui lòng thử lại.', 'REVIEW_UPLOAD_FAILED'));
  });
}

function maxFilesForLegacy(limits) {
  return limits.maxImages + limits.maxVideos;
}

function readMagic(filePath) {
  const fd = fs.openSync(filePath, 'r');
  try {
    const buf = Buffer.alloc(16);
    const bytesRead = fs.readSync(fd, buf, 0, 16, 0);
    return buf.slice(0, bytesRead);
  } finally {
    fs.closeSync(fd);
  }
}

function validateAndMoveFiles(files, { orderId }) {
  const limits = getReviewMediaLimits();
  const rawList = Array.isArray(files) ? files : [];
  // Bỏ qua file rỗng do input file trống trong multipart (trình duyệt gửi part rỗng).
  const emptyFiles = rawList.filter((file) => !file || !file.originalname || Number(file.size) === 0);
  cleanupFiles(emptyFiles);
  const list = rawList.filter((file) => file && file.originalname && Number(file.size) > 0);

  let imageCount = 0;
  let videoCount = 0;
  const prepared = [];

  for (const file of list) {
    const declaredMime = String(file.mimetype || '').toLowerCase();
    const header = readMagic(file.path);
    const detectedMime = detectReviewMime(header);
    const size = Number(file.size) || 0;

    if (!detectedMime) {
      throw reviewError('Tệp tải lên không đúng định dạng ảnh hoặc video hợp lệ', 'REVIEW_FILE_TYPE', file.fieldname);
    }
    if (!isAllowedImageMime(detectedMime) && !isAllowedVideoMime(detectedMime)) {
      // e.g. GIF detected -> not allowed
      throw reviewError('Chỉ chấp nhận ảnh JPG, PNG, WEBP hoặc video MP4, WEBM', 'REVIEW_FILE_TYPE', file.fieldname);
    }
    const jpegAlias = declaredMime === 'image/pjpeg' && detectedMime === 'image/jpeg';
    if (declaredMime !== detectedMime && !jpegAlias) {
      throw reviewError('Loại tệp khai báo không khớp với nội dung tệp thực tế', 'REVIEW_FILE_TYPE', file.fieldname);
    }

    const fieldName = String(file.fieldname || '');
    const kind = isAllowedImageMime(detectedMime) ? 'image' : 'video';

    if (fieldName === 'images' && kind !== 'image') {
      throw reviewError('Ô images chỉ chấp nhận ảnh JPG, PNG, WEBP', 'REVIEW_FILE_TYPE', fieldName);
    }
    if (fieldName === 'video' && kind !== 'video') {
      throw reviewError('Ô video chỉ chấp nhận video MP4, WEBM', 'REVIEW_FILE_TYPE', fieldName);
    }

    if (kind === 'image') {
      imageCount += 1;
      if (imageCount > limits.maxImages) {
        throw reviewError(`Chỉ được tải lên tối đa ${limits.maxImages} ảnh`, 'REVIEW_FILE_COUNT', fieldName);
      }
      if (size > limits.imageMaxBytes) {
        throw reviewError(`Mỗi ảnh tối đa ${Math.round(limits.imageMaxBytes / (1024 * 1024))}MB`, 'REVIEW_FILE_TOO_LARGE', fieldName);
      }
    } else {
      videoCount += 1;
      if (videoCount > limits.maxVideos) {
        throw reviewError(`Chỉ được tải lên tối đa ${limits.maxVideos} video`, 'REVIEW_FILE_COUNT', fieldName);
      }
      if (size > limits.videoMaxBytes) {
        throw reviewError(`Mỗi video tối đa ${Math.round(limits.videoMaxBytes / (1024 * 1024))}MB`, 'REVIEW_FILE_TOO_LARGE', fieldName);
      }
    }

    prepared.push({ file, kind, mime: detectedMime, size, ext: extForMime(detectedMime) });
  }

  // Move to final location
  const finalDir = path.join(REVIEW_UPLOAD_DIR, String(orderId));
  ensureDir(finalDir);
  const savedPaths = [];
  const media = [];

  try {
    for (const item of prepared) {
      const name = `${Date.now()}-${crypto.randomBytes(8).toString('hex')}${item.ext}`;
      const dest = path.join(finalDir, name);
      fs.renameSync(item.file.path, dest);
      savedPaths.push(dest);
      media.push({
        type: item.kind,
        url: `${REVIEW_UPLOAD_PUBLIC_PREFIX}/${String(orderId)}/${name}`.replace(/\\/g, '/'),
        mime: item.mime,
        size: item.size,
      });
    }
  } catch (error) {
    // cleanup saved and any remaining temp
    savedPaths.forEach(safeUnlink);
    prepared.forEach((p) => safeUnlink(p.file.path));
    throw new ErrorResponse('Không thể lưu tệp đính kèm đánh giá. Vui lòng thử lại.', 500);
  }

  return { media, savedPaths };
}

// POST /api/reviews - tạo đánh giá (multipart)
router.post(
  '/',
  authenticate,
  csrfProtection,
  uploadReviewMedia,
  asyncHandler(async (req, res) => {
    const files = collectUploadedFiles(req);
    try {
      const userId = req.user._id || req.user.id;
      const payload = {
        orderId: req.body.orderId,
        productId: req.body.productId,
        sku: req.body.sku,
        rating: req.body.rating,
        comment: req.body.comment,
      };

      // Validate eligibility first (before moving files) to avoid orphan files.
      const { order, item } = await reviewService.assertReviewEligibility({
        userId,
        orderId: payload.orderId,
        productId: payload.productId,
        sku: payload.sku,
      });

      const rating = Number(payload.rating);
      if (!Number.isInteger(rating) || rating < 1 || rating > 5) {
        throw new ErrorResponse('Vui lòng chọn số sao từ 1 đến 5', 422);
      }
      const comment = String(payload.comment || '').trim();
      const { maxCommentLength } = getReviewMediaLimits();
      if (comment.length > maxCommentLength) {
        throw new ErrorResponse(`Nội dung đánh giá tối đa ${maxCommentLength} ký tự`, 400);
      }
      const violations = findBannedWords(comment);
      if (violations.length > 0) {
        const error = new ErrorResponse('Bình luận chứa từ ngữ không phù hợp.', 400);
        error.code = 'PROFANITY';
        error.field = 'comment';
        error.violations = violations;
        error.details = [{ field: 'comment', message: error.message, violations }];
        throw error;
      }

      const { media, savedPaths } = validateAndMoveFiles(files, { orderId: order._id });

      try {
        const Review = require('../model/Review');
        const review = await Review.create({
          user: userId,
          product: payload.productId,
          order: order._id,
          variantSku: String(item.sku || payload.sku).trim().toUpperCase(),
          variantSize: String(item.size || '').trim().toUpperCase(),
          variantColor: String(item.color || '').trim(),
          productName: String(item.name || '').trim(),
          rating,
          comment,
          media,
          status: 'visible',
        });

        return res.status(201).json({
          success: true,
          message: 'Gửi đánh giá thành công',
          data: { id: String(review._id) },
        });
      } catch (error) {
        savedPaths.forEach(safeUnlink);
        if (error && error.code === 11000) {
          throw new ErrorResponse('Bạn đã đánh giá sản phẩm này trong đơn hàng này rồi', 409);
        }
        throw error;
      }
    } catch (error) {
      cleanupFiles(files);
      throw error;
    }
  })
);

// GET /api/reviews/product/:productId - danh sách + tổng hợp (public)
router.get(
  '/product/:productId',
  optionalAuthenticate,
  asyncHandler(async (req, res) => {
    const { productId } = req.params;
    const { rating, hasComment, hasMedia, page, limit } = req.query;
    const currentUserId = req.user ? String(req.user._id || req.user.id || '') : '';
    const isAdmin = Boolean(req.user && req.user.role === 'admin');

    const [summary, list] = await Promise.all([
      reviewService.getProductReviewSummary(productId),
      reviewService.listProductReviews({
        productId,
        rating,
        hasComment,
        hasMedia,
        page,
        limit,
        currentUserId,
        isAdmin,
      }),
    ]);

    return res.status(200).json({
      success: true,
      data: {
        summary,
        items: list.items,
        pagination: list.pagination,
      },
    });
  })
);

const REACTION_TYPES = require('../model/Review').REACTION_TYPES || ['👍', '❤️', '😂', '😮', '😢'];
const { buildAuditEvent, publishAuditEvent } = require('../services/auditEvent');

function reviewMediaFilePath(url) {
  const value = String(url || '');
  const prefix = REVIEW_UPLOAD_PUBLIC_PREFIX + '/';
  if (value.indexOf(prefix) !== 0) return null;

  const relative = value.slice(prefix.length);
  const root = path.resolve(REVIEW_UPLOAD_DIR);
  const fullPath = path.resolve(root, relative);
  const rootKey = root.toLowerCase();
  const fullKey = fullPath.toLowerCase();
  if (fullKey === rootKey || fullKey.indexOf(rootKey + path.sep.toLowerCase()) !== 0) return null;
  return fullPath;
}

function reactionCountsFor(review, viewerId) {
  const reactionCounts = REACTION_TYPES.reduce((acc, type) => {
    acc[type] = 0;
    return acc;
  }, {});
  const reactions = Array.isArray(review.reactions) ? review.reactions : [];
  reactions.forEach((reaction) => {
    if (reaction && Object.prototype.hasOwnProperty.call(reactionCounts, reaction.type)) {
      reactionCounts[reaction.type] += 1;
    }
  });
  const own = viewerId
    ? reactions.find((reaction) => reaction && String(reaction.user) === String(viewerId)) || null
    : null;
  return { reactionCounts, userReaction: own ? own.type : '' };
}

function currentReviewUserId(req) {
  return String((req.user && (req.user._id || req.user.id)) || '');
}

function isAdminReq(req) {
  return Boolean(req.user && req.user.role === 'admin');
}

function throwReplyProfanity(violations) {
  const error = new ErrorResponse('Phản hồi chứa từ ngữ không phù hợp.', 400);
  error.code = 'PROFANITY';
  error.field = 'content';
  error.violations = violations;
  error.details = [{ field: 'content', message: error.message, violations }];
  throw error;
}

// Xóa bình luận: tác giả hoặc admin. Các reaction/phản hồi embedded bị xóa kèm review.
router.delete(
  '/:reviewId',
  authenticate,
  csrfProtection,
  asyncHandler(async (req, res) => {
    const Review = require('../model/Review');
    const reviewId = String(req.params.reviewId || '').trim();
    if (!reviewId) throw new ErrorResponse('Không tìm thấy bình luận', 404);

    const review = await Review.findById(reviewId);
    if (!review) throw new ErrorResponse('Không tìm thấy bình luận', 404);

    const userId = currentReviewUserId(req);
    const authorId = toReviewId(review.user);
    const isAdmin = isAdminReq(req);
    const isAuthor = userId && authorId === userId;
    if (!isAuthor && !isAdmin) throw new ErrorResponse('Bạn không có quyền xóa bình luận này', 403);

    const productId = String(review.product || '');
    const mediaPaths = (Array.isArray(review.media) ? review.media : [])
      .map((item) => reviewMediaFilePath(item && item.url))
      .filter(Boolean);
    const snapshot = typeof review.toObject === 'function' ? review.toObject() : { ...review };

    await review.deleteOne();
    mediaPaths.forEach((filePath) => safeUnlink(filePath));

    if (isAdmin) {
      await publishAuditEvent(buildAuditEvent({
        actorId: userId,
        actorRole: req.user.role || 'admin',
        action: 'review.deleted',
        targetType: 'Review',
        targetId: reviewId,
        before: {
          reviewId,
          productId,
          authorId,
          orderId: toReviewId(review.order),
          rating: review.rating,
          createdAt: review.createdAt,
          deletedByAdmin: true,
          reactionsCount: Array.isArray(review.reactions) ? review.reactions.length : 0,
          repliesCount: Array.isArray(review.replies) ? review.replies.length : 0,
        },
        after: {},
      }));
    }

    const summary = await reviewService.getProductReviewSummary(productId);

    return res.status(200).json({
      success: true,
      message: 'Đã xóa bình luận',
      data: { id: reviewId, reviewId, summary, snapshotDeleted: Boolean(snapshot._id || snapshot.id) },
    });
  })
);

function toReviewId(value) {
  if (!value) return '';
  if (typeof value === 'string') return value;
  if (value._id) return String(value._id);
  return String(value);
}

// Reaction: mỗi user tối đa 1 reaction / review; POST đặt/đổi, DELETE bỏ reaction.
router.post(
  '/:reviewId/reactions',
  authenticate,
  csrfProtection,
  asyncHandler(async (req, res) => {
    const Review = require('../model/Review');
    const reviewId = String(req.params.reviewId || '').trim();
    const type = String((req.body && req.body.type) || '').trim();
    if (!REACTION_TYPES.includes(type)) throw new ErrorResponse('Loại reaction không hợp lệ', 400);

    const review = await Review.findById(reviewId);
    if (!review) throw new ErrorResponse('Không tìm thấy bình luận', 404);

    const userId = currentReviewUserId(req);
    if (!review.reactions) review.reactions = [];
    const existing = review.reactions.find((reaction) => reaction && String(reaction.user) === userId);
    if (existing) existing.type = type;
    else review.reactions.push({ user: userId, type });

    await review.save();
    return res.status(200).json({ success: true, data: reactionCountsFor(review, userId) });
  })
);

router.delete(
  '/:reviewId/reactions',
  authenticate,
  csrfProtection,
  asyncHandler(async (req, res) => {
    const Review = require('../model/Review');
    const reviewId = String(req.params.reviewId || '').trim();
    const review = await Review.findById(reviewId);
    if (!review) throw new ErrorResponse('Không tìm thấy bình luận', 404);

    const userId = currentReviewUserId(req);
    review.reactions = (review.reactions || []).filter((reaction) => reaction && String(reaction.user) !== userId);
    await review.save();
    return res.status(200).json({ success: true, data: reactionCountsFor(review, userId) });
  })
);

// Phản hồi 1 cấp, tối đa 500 ký tự và 50 phản hồi / bình luận.
router.post(
  '/:reviewId/replies',
  authenticate,
  csrfProtection,
  asyncHandler(async (req, res) => {
    const Review = require('../model/Review');
    const reviewId = String(req.params.reviewId || '').trim();
    const content = String((req.body && (req.body.content || req.body.text)) || '').trim();
    if (!content) throw new ErrorResponse('Vui lòng nhập nội dung phản hồi.', 400);
    if (content.length > 500) throw new ErrorResponse('Phản hồi tối đa 500 ký tự', 400);

    const violations = findBannedWords(content);
    if (violations.length > 0) throwReplyProfanity(violations);

    const review = await Review.findById(reviewId);
    if (!review) throw new ErrorResponse('Không tìm thấy bình luận', 404);
    if (!review.replies) review.replies = [];
    if (review.replies.length >= 50) throw new ErrorResponse('Mỗi bình luận tối đa 50 phản hồi', 400);

    const userId = currentReviewUserId(req);
    review.replies.push({
      user: userId,
      content,
      isAdmin: isAdminReq(req),
    });
    await review.save();

    const reply = review.replies[review.replies.length - 1];
    return res.status(201).json({
      success: true,
      message: 'Đã gửi phản hồi',
      data: { id: String(reply._id || ''), replyId: String(reply._id || '') },
    });
  })
);

router.delete(
  '/:reviewId/replies/:replyId',
  authenticate,
  csrfProtection,
  asyncHandler(async (req, res) => {
    const Review = require('../model/Review');
    const reviewId = String(req.params.reviewId || '').trim();
    const replyId = String(req.params.replyId || '').trim();
    const review = await Review.findById(reviewId);
    if (!review) throw new ErrorResponse('Không tìm thấy bình luận', 404);

    let reply = null;
    if (review.replies && typeof review.replies.id === 'function') reply = review.replies.id(replyId);
    if (!reply) reply = (review.replies || []).find((item) => item && String(item._id) === replyId) || null;
    if (!reply) throw new ErrorResponse('Không tìm thấy phản hồi', 404);

    const userId = currentReviewUserId(req);
    const replyUserId = toReviewId(reply.user);
    const canDelete = userId && (replyUserId === userId || isAdminReq(req));
    if (!canDelete) throw new ErrorResponse('Bạn không có quyền xóa phản hồi này', 403);

    if (review.replies && typeof review.replies.pull === 'function') review.replies.pull(replyId);
    else review.replies = (review.replies || []).filter((item) => item && String(item._id) !== replyId);
    await review.save();

    return res.status(200).json({ success: true, message: 'Đã xóa phản hồi', data: { id: replyId } });
  })
);

module.exports = router;
