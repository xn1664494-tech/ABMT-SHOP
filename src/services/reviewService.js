const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const mongoose = require('mongoose');
const Review = require('../model/Review');
const Order = require('../model/Order');
const Product = require('../model/Products');
const ErrorResponse = require('../utils/appError');
const { findBannedWords } = require('../config/bannedWords');
const {
  REVIEW_UPLOAD_DIR,
  REVIEW_UPLOAD_PUBLIC_PREFIX,
  getReviewMediaLimits,
  detectReviewMime,
  isAllowedImageMime,
  isAllowedVideoMime,
  extForMime,
} = require('../config/reviewMedia');

const ELIGIBLE_ORDER_STATUSES = Object.freeze(['delivered', 'completed']);

function isValidObjectId(value) {
  return mongoose.Types.ObjectId.isValid(String(value || ''));
}

function toIdString(value) {
  if (!value) return '';
  if (typeof value === 'string') return value;
  if (value._id) return String(value._id);
  return String(value);
}

function normalizeComment(value) {
  if (value === undefined || value === null) return '';
  return String(value).trim();
}

function assertComment(comment) {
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
  return comment;
}

function pickEligibleOrderItem(order, { productId, sku }) {
  const items = Array.isArray(order.items) ? order.items : [];
  const match = items.find((item) => {
    const sameProduct = toIdString(item.product) === String(productId);
    const sameSku = String(item.sku || '').trim().toUpperCase() === String(sku || '').trim().toUpperCase();
    return sameProduct && sameSku;
  });
  return match || null;
}

async function assertReviewEligibility({ userId, orderId, productId, sku }) {
  if (!userId) {
    throw new ErrorResponse('Vui lòng đăng nhập để đánh giá sản phẩm', 401);
  }
  if (!isValidObjectId(orderId) || !isValidObjectId(productId) || !sku) {
    throw new ErrorResponse('Thông tin đánh giá không hợp lệ', 400);
  }

  const order = await Order.findById(orderId).lean();
  if (!order) {
    throw new ErrorResponse('Không tìm thấy đơn hàng', 404);
  }
  if (toIdString(order.user) !== String(userId)) {
    throw new ErrorResponse('Bạn không có quyền đánh giá đơn hàng này', 403);
  }
  if (!ELIGIBLE_ORDER_STATUSES.includes(order.status)) {
    throw new ErrorResponse('Chỉ có thể đánh giá khi đơn hàng đã được giao hoặc hoàn tất', 403);
  }

  const item = pickEligibleOrderItem(order, { productId, sku });
  if (!item) {
    throw new ErrorResponse('Sản phẩm này không thuộc đơn hàng đã mua', 403);
  }

  const existing = await Review.findOne({
    order: order._id,
    product: productId,
    variantSku: String(item.sku || '').trim().toUpperCase(),
  }).select('_id').lean();
  if (existing) {
    throw new ErrorResponse('Bạn đã đánh giá sản phẩm này trong đơn hàng này rồi', 409);
  }

  return { order, item };
}

function validateUploadedFiles(files) {
  const list = Array.isArray(files) ? files : [];
  const { imageMaxBytes, videoMaxBytes, maxImages, maxVideos } = getReviewMediaLimits();

  const images = list.filter((f) => String(f.mimetype || '').startsWith('image/'));
  const videos = list.filter((f) => String(f.mimetype || '').startsWith('video/'));
  const unknown = list.filter((f) => {
    const m = String(f.mimetype || '');
    return !m.startsWith('image/') && !m.startsWith('video/');
  });

  if (unknown.length > 0) {
    throw new ErrorResponse('Chỉ chấp nhận tệp ảnh JPG, PNG, WEBP hoặc video MP4, WEBM', 400);
  }
  if (images.length > maxImages) {
    throw new ErrorResponse(`Chỉ được tải lên tối đa ${maxImages} ảnh`, 400);
  }
  if (videos.length > maxVideos) {
    throw new ErrorResponse(`Chỉ được tải lên tối đa ${maxVideos} video`, 400);
  }

  const accepted = [];

  for (const file of list) {
    const declaredMime = String(file.mimetype || '').toLowerCase();
    const detectedMime = detectReviewMime(file.buffer);
    const size = Number(file.size || (file.buffer ? file.buffer.length : 0));

    if (!detectedMime) {
      throw new ErrorResponse('Tệp tải lên không đúng định dạng ảnh hoặc video hợp lệ', 400);
    }

    const isImage = isAllowedImageMime(detectedMime);
    const isVideo = isAllowedVideoMime(detectedMime);

    if (!isImage && !isVideo) {
      // Includes GIF/SVG/other detected types.
      throw new ErrorResponse('Chỉ chấp nhận tệp ảnh JPG, PNG, WEBP hoặc video MP4, WEBM', 400);
    }

    // MIME declared by client must match detected signature category/type.
    if (declaredMime !== detectedMime) {
      // Allow common jpeg alias only when bytes are jpeg.
      const jpegAlias = declaredMime === 'image/pjpeg' && detectedMime === 'image/jpeg';
      if (!jpegAlias) {
        throw new ErrorResponse('Loại tệp khai báo không khớp với nội dung tệp thực tế', 400);
      }
    }

    if (isImage && size > imageMaxBytes) {
      throw new ErrorResponse(`Mỗi ảnh tối đa ${Math.round(imageMaxBytes / (1024 * 1024))}MB`, 400);
    }
    if (isVideo && size > videoMaxBytes) {
      throw new ErrorResponse(`Mỗi video tối đa ${Math.round(videoMaxBytes / (1024 * 1024))}MB`, 400);
    }

    accepted.push({
      kind: isImage ? 'image' : 'video',
      mime: detectedMime,
      size,
      buffer: file.buffer,
      ext: extForMime(detectedMime),
    });
  }

  return accepted;
}

function ensureDir(dir) {
  fs.mkdirSync(dir, { recursive: true });
}

function randomName(ext) {
  return `${Date.now()}-${crypto.randomBytes(8).toString('hex')}${ext}`;
}

function removeFiles(paths) {
  for (const filePath of paths) {
    try {
      if (filePath && fs.existsSync(filePath)) fs.unlinkSync(filePath);
    } catch (error) {
      // Best-effort cleanup.
    }
  }
}

async function persistReviewMedia(files, { orderId }) {
  const validated = validateUploadedFiles(files);
  if (validated.length === 0) return { media: [], savedPaths: [] };

  const folder = path.join(REVIEW_UPLOAD_DIR, String(orderId));
  ensureDir(folder);

  const savedPaths = [];
  const media = [];

  try {
    for (const file of validated) {
      const filename = randomName(file.ext);
      const absPath = path.join(folder, filename);
      fs.writeFileSync(absPath, file.buffer);
      savedPaths.push(absPath);
      media.push({
        type: file.kind,
        url: `${REVIEW_UPLOAD_PUBLIC_PREFIX}/${String(orderId)}/${filename}`.replace(/\\/g, '/'),
        mime: file.mime,
        size: file.size,
      });
    }
  } catch (error) {
    removeFiles(savedPaths);
    throw new ErrorResponse('Không thể lưu tệp đính kèm đánh giá. Vui lòng thử lại.', 500);
  }

  return { media, savedPaths };
}

async function createReview({ userId, payload, files }) {
  const rating = Number(payload.rating);
  if (!Number.isInteger(rating) || rating < 1 || rating > 5) {
    throw new ErrorResponse('Vui lòng chọn số sao từ 1 đến 5', 400);
  }

  const comment = assertComment(normalizeComment(payload.comment));
  const orderId = String(payload.orderId || '').trim();
  const productId = String(payload.productId || '').trim();
  const sku = String(payload.sku || '').trim().toUpperCase();

  const { order, item } = await assertReviewEligibility({ userId, orderId, productId, sku });
  const { media, savedPaths } = await persistReviewMedia(files, { orderId: order._id });

  try {
    const review = await Review.create({
      user: userId,
      product: productId,
      order: order._id,
      variantSku: String(item.sku || sku).trim().toUpperCase(),
      variantSize: String(item.size || '').trim().toUpperCase(),
      variantColor: String(item.color || '').trim(),
      productName: String(item.name || '').trim(),
      rating,
      comment,
      media,
      status: 'visible',
    });
    return review;
  } catch (error) {
    removeFiles(savedPaths);
    if (error && error.code === 11000) {
      throw new ErrorResponse('Bạn đã đánh giá sản phẩm này trong đơn hàng này rồi', 409);
    }
    throw error;
  }
}

function buildRatingSummary(aggRows, totalCount) {
  const distribution = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };
  let weighted = 0;
  for (const row of aggRows || []) {
    const star = Number(row._id);
    const count = Number(row.count) || 0;
    if (star >= 1 && star <= 5) {
      distribution[star] = count;
      weighted += star * count;
    }
  }
  const count = Number(totalCount) || 0;
  const average = count > 0 ? Math.round((weighted / count) * 10) / 10 : 0;
  return { average, count, distribution };
}

async function getProductReviewSummary(productId) {
  const empty = { average: 0, count: 0, distribution: { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 } };
  if (!isValidObjectId(productId)) return empty;
  if (mongoose.connection.readyState !== 1) return empty;
  try {
    const match = { product: new mongoose.Types.ObjectId(String(productId)), status: 'visible' };
    const rows = await Review.aggregate([
      { $match: match },
      { $group: { _id: '$rating', count: { $sum: 1 } } },
    ]);
    const total = rows.reduce((sum, row) => sum + (Number(row.count) || 0), 0);
    return buildRatingSummary(rows, total);
  } catch (error) {
    return empty;
  }
}

function maskName(name) {
  const raw = String(name || '').trim();
  if (!raw) return 'Người dùng';
  const chars = Array.from(raw);
  if (chars.length === 1) return chars[0] + '***';
  if (chars.length === 2) return chars[0] + '***' + chars[1];
  return chars[0] + '***' + chars[chars.length - 1];
}

function buildReviewFilter({ rating, hasComment, hasMedia }) {
  const filter = {};
  if (rating !== undefined && rating !== null && rating !== '' && rating !== 'all') {
    const ratingNum = Number(rating);
    if (Number.isInteger(ratingNum) && ratingNum >= 1 && ratingNum <= 5) {
      filter.rating = ratingNum;
    }
  }
  if (hasComment === true || hasComment === '1' || hasComment === 'true') {
    filter.comment = { $exists: true, $nin: ['', null] };
  }
  if (hasMedia === true || hasMedia === '1' || hasMedia === 'true') {
    filter['media.0'] = { $exists: true };
  }
  return filter;
}

async function listProductReviews({
  productId,
  rating,
  hasComment,
  hasMedia,
  page = 1,
  limit = 10,
  currentUserId = null,
  isAdmin = false,
}) {
  const safeLimit = Math.min(50, Math.max(1, Number(limit) || 10));
  const empty = { items: [], pagination: { page: 1, limit: safeLimit, total: 0, totalPages: 0 } };
  if (!isValidObjectId(productId)) return empty;
  if (mongoose.connection.readyState !== 1) return empty;

  const safePage = Math.max(1, Number(page) || 1);
  const skip = (safePage - 1) * safeLimit;

  const base = { product: new mongoose.Types.ObjectId(String(productId)), status: 'visible' };
  const extra = buildReviewFilter({ rating, hasComment, hasMedia });
  const filter = { ...base, ...extra };

  try {
    const [rows, total] = await Promise.all([
      Review.find(filter)
        .sort({ createdAt: -1, _id: -1 })
        .skip(skip)
        .limit(safeLimit)
        .populate('user', 'name')
        .populate('replies.user', 'name')
        .lean(),
      Review.countDocuments(filter),
    ]);

    const viewerId = currentUserId ? String(currentUserId) : '';
    const reactionTypes = Review.REACTION_TYPES || ['👍', '❤️', '😂', '😮', '😢'];

    const items = rows.map((row) => {
      const reviewId = String(row._id);
      const reviewUserId = toIdString(row.user);
      const reactions = Array.isArray(row.reactions) ? row.reactions : [];
      const reactionCounts = reactionTypes.reduce((acc, type) => {
        acc[type] = 0;
        return acc;
      }, {});
      reactions.forEach((reaction) => {
        if (reaction && Object.prototype.hasOwnProperty.call(reactionCounts, reaction.type)) {
          reactionCounts[reaction.type] += 1;
        }
      });
      const ownReaction = viewerId
        ? (reactions.find((reaction) => reaction && toIdString(reaction.user) === viewerId && reactionTypes.includes(reaction.type)) || {}).type || ''
        : '';

      const replies = (Array.isArray(row.replies) ? row.replies : []).map((reply) => {
        const replyId = String(reply._id || '');
        const replyUserId = toIdString(reply.user);
        const replyAuthorName = reply.user && reply.user.name ? maskName(reply.user.name) : 'Người dùng';
        return {
          id: replyId,
          content: reply.content || '',
          authorName: replyAuthorName,
          isAdmin: Boolean(reply.isAdmin),
          createdAt: reply.createdAt,
          canDelete: Boolean(viewerId && (replyUserId === viewerId || isAdmin)),
        };
      });

      return {
        id: reviewId,
        authorName: maskName(row.user && row.user.name),
        rating: row.rating,
        comment: row.comment || '',
        variantSize: row.variantSize || '',
        variantColor: row.variantColor || '',
        productName: row.productName || '',
        createdAt: row.createdAt,
        media: (Array.isArray(row.media) ? row.media : []).map((m) => ({
          type: m.type,
          url: m.url,
          mime: m.mime,
        })),
        reactions: reactionCounts,
        reactionCounts,
        userReaction: ownReaction,
        replies,
        canDelete: Boolean(viewerId && (reviewUserId === viewerId || isAdmin)),
        isAuthor: Boolean(viewerId && reviewUserId === viewerId),
        isAdmin,
        isLoggedIn: Boolean(viewerId),
      };
    });

    return {
      items,
      pagination: {
        page: safePage,
        limit: safeLimit,
        total,
        totalPages: total > 0 ? Math.ceil(total / safeLimit) : 0,
      },
    };
  } catch (error) {
    return empty;
  }
}

async function findExistingReview({ orderId, productId, sku }) {
  if (!isValidObjectId(orderId) || !isValidObjectId(productId) || !sku) return null;
  if (mongoose.connection.readyState !== 1) return null;
  try {
    return await Review.findOne({
      order: orderId,
      product: productId,
      variantSku: String(sku || '').trim().toUpperCase(),
    }).select('_id').lean();
  } catch (error) {
    return null;
  }
}

async function getReviewedItemKeysForOrder(orderId) {
  if (!isValidObjectId(orderId)) return new Set();
  if (mongoose.connection.readyState !== 1) return new Set();
  try {
    const rows = await Review.find({ order: orderId }).select('product variantSku').lean();
    const set = new Set();
    rows.forEach((row) => {
      const key = `${toIdString(row.product)}::${String(row.variantSku || '').toUpperCase()}`;
      set.add(key);
    });
    return set;
  } catch (error) {
    return new Set();
  }
}

function makeReviewItemKey(productId, sku) {
  return `${String(productId || '')}::${String(sku || '').toUpperCase()}`;
}

module.exports = {
  ELIGIBLE_ORDER_STATUSES,
  assertReviewEligibility,
  validateUploadedFiles,
  persistReviewMedia,
  createReview,
  getProductReviewSummary,
  listProductReviews,
  maskName,
  buildReviewFilter,
  findExistingReview,
  getReviewedItemKeysForOrder,
  makeReviewItemKey,
  removeFiles,
};
