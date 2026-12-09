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
const { containsBannedWords } = require('../config/bannedWords');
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
    return cb(new ErrorResponse('Chỉ chấp nhận tệp ảnh JPG, PNG, WEBP hoặc video MP4, WEBM', 400));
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
  upload.array('media', getReviewMediaLimits().maxImages + getReviewMediaLimits().maxVideos)(req, res, (error) => {
    const files = Array.isArray(req.files) ? req.files : [];
    if (!error) return next();

    // Dọn file tạm nếu multer đã ghi dở.
    cleanupFiles(files);

    // Multer errors
    if (error.code === 'LIMIT_FILE_SIZE') {
      const limits = getReviewMediaLimits();
      return next(new ErrorResponse(
        `Tệp vượt quá dung lượng cho phép (tối đa ${Math.round(limits.imageMaxBytes / (1024 * 1024))}MB/ảnh, ${Math.round(limits.videoMaxBytes / (1024 * 1024))}MB/video)`,
        400,
      ));
    }
    if (error.code === 'LIMIT_FILE_COUNT' || error.code === 'LIMIT_UNEXPECTED_FILE') {
      const limits = getReviewMediaLimits();
      return next(new ErrorResponse(`Chỉ được tải lên tối đa ${limits.maxImages} ảnh và ${limits.maxVideos} video`, 400));
    }
    if (error instanceof ErrorResponse) return next(error);
    return next(new ErrorResponse('Không thể tải tệp lên. Vui lòng thử lại.', 400));
  });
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
      throw new ErrorResponse('Tệp tải lên không đúng định dạng ảnh hoặc video hợp lệ', 400);
    }
    if (!isAllowedImageMime(detectedMime) && !isAllowedVideoMime(detectedMime)) {
      // e.g. GIF detected -> not allowed
      throw new ErrorResponse('Chỉ chấp nhận tệp ảnh JPG, PNG, WEBP hoặc video MP4, WEBM', 400);
    }
    const jpegAlias = declaredMime === 'image/pjpeg' && detectedMime === 'image/jpeg';
    if (declaredMime !== detectedMime && !jpegAlias) {
      throw new ErrorResponse('Loại tệp khai báo không khớp với nội dung tệp thực tế', 400);
    }

    const kind = isAllowedImageMime(detectedMime) ? 'image' : 'video';
    if (kind === 'image') {
      imageCount += 1;
      if (imageCount > limits.maxImages) {
        throw new ErrorResponse(`Chỉ được tải lên tối đa ${limits.maxImages} ảnh`, 400);
      }
      if (size > limits.imageMaxBytes) {
        throw new ErrorResponse(`Mỗi ảnh tối đa ${Math.round(limits.imageMaxBytes / (1024 * 1024))}MB`, 400);
      }
    } else {
      videoCount += 1;
      if (videoCount > limits.maxVideos) {
        throw new ErrorResponse(`Chỉ được tải lên tối đa ${limits.maxVideos} video`, 400);
      }
      if (size > limits.videoMaxBytes) {
        throw new ErrorResponse(`Mỗi video tối đa ${Math.round(limits.videoMaxBytes / (1024 * 1024))}MB`, 400);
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
    const files = Array.isArray(req.files) ? req.files : [];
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
      if (containsBannedWords(comment)) {
        throw new ErrorResponse('Bình luận chứa từ ngữ không phù hợp, vui lòng chỉnh sửa.', 400);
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
  asyncHandler(async (req, res) => {
    const { productId } = req.params;
    const { rating, hasComment, hasMedia, page, limit } = req.query;

    const [summary, list] = await Promise.all([
      reviewService.getProductReviewSummary(productId),
      reviewService.listProductReviews({ productId, rating, hasComment, hasMedia, page, limit }),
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

module.exports = router;
