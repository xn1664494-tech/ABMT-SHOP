const crypto = require('crypto');
const fs = require('fs/promises');
const path = require('path');
const multer = require('multer');
const ErrorResponse = require('../utils/appError');

const UPLOAD_DIR = path.join(__dirname, '..', 'public', 'uploads', 'products');
const MAX_FILE_SIZE = 2 * 1024 * 1024;
const MIME_TO_EXT = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
};
const EXT_TO_MIME = {
  jpg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
};

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_FILE_SIZE, files: 1 },
  fileFilter(req, file, cb) {
    if (!MIME_TO_EXT[file.mimetype]) {
      return cb(
        new ErrorResponse('Chỉ chấp nhận ảnh JPEG, PNG hoặc WebP', 400),
      );
    }
    return cb(null, true);
  },
});

/**
 * Xác định loại ảnh thật từ magic bytes, không tin Content-Type/đuôi file.
 * Trả về 'jpg' | 'png' | 'webp' | null.
 */
const detectImageType = (buffer) => {
  if (!Buffer.isBuffer(buffer) || buffer.length === 0) return null;

  if (
    buffer.length >= 3 &&
    buffer[0] === 0xff &&
    buffer[1] === 0xd8 &&
    buffer[2] === 0xff
  ) {
    return 'jpg';
  }

  if (
    buffer.length >= 8 &&
    buffer
      .subarray(0, 8)
      .equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))
  ) {
    return 'png';
  }

  if (
    buffer.length >= 12 &&
    buffer.toString('ascii', 0, 4) === 'RIFF' &&
    buffer.toString('ascii', 8, 12) === 'WEBP'
  ) {
    return 'webp';
  }

  return null;
};

const parseSingleImage = (req, res, next) => {
  upload.single('image')(req, res, (error) => {
    if (!error) return next();

    if (error instanceof multer.MulterError) {
      if (error.code === 'LIMIT_FILE_SIZE') {
        return next(new ErrorResponse('Ảnh tối đa 2MB', 413));
      }
      return next(new ErrorResponse('Tệp tải lên không hợp lệ', 400));
    }

    return next(error);
  });
};

const uploadProductImage = async (req, res, next) => {
  try {
    if (!req.file) {
      throw new ErrorResponse('Vui lòng chọn ảnh để tải lên', 400);
    }

    const detected = detectImageType(req.file.buffer);
    if (!detected) {
      throw new ErrorResponse(
        'Nội dung tệp không phải ảnh JPEG, PNG hoặc WebP hợp lệ',
        400,
      );
    }

    if (EXT_TO_MIME[detected] !== req.file.mimetype) {
      throw new ErrorResponse('Loại ảnh không khớp với nội dung tệp', 400);
    }

    await fs.mkdir(UPLOAD_DIR, { recursive: true });

    const fileName = `${crypto.randomBytes(16).toString('hex')}.${detected}`;
    const filePath = path.join(UPLOAD_DIR, fileName);
    await fs.writeFile(filePath, req.file.buffer, { flag: 'wx' });

    const url = `/uploads/products/${fileName}`;
    return res.status(201).json({
      success: true,
      message: 'Đã tải ảnh sản phẩm lên',
      url,
      data: { url },
    });
  } catch (error) {
    return next(error);
  }
};

module.exports = {
  UPLOAD_DIR,
  MAX_FILE_SIZE,
  detectImageType,
  parseSingleImage,
  uploadProductImage,
};
