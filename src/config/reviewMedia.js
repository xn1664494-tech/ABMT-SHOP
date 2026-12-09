const path = require('path');

const REVIEW_IMAGE_MAX_BYTES = Number(process.env.REVIEW_IMAGE_MAX_BYTES) || 60 * 1024 * 1024;
const REVIEW_VIDEO_MAX_BYTES = Number(process.env.REVIEW_VIDEO_MAX_BYTES) || 100 * 1024 * 1024;
const REVIEW_MAX_IMAGES = Number(process.env.REVIEW_MAX_IMAGES) || 5;
const REVIEW_MAX_VIDEOS = Number(process.env.REVIEW_MAX_VIDEOS) || 1;
const REVIEW_MAX_COMMENT_LENGTH = 1000;

const REVIEW_UPLOAD_DIR = path.join(__dirname, '..', 'public', 'uploads', 'reviews');
const REVIEW_UPLOAD_PUBLIC_PREFIX = '/uploads/reviews';

const IMAGE_MIME_TO_EXT = Object.freeze({
  'image/jpeg': '.jpg',
  'image/png': '.png',
  'image/webp': '.webp',
});

const VIDEO_MIME_TO_EXT = Object.freeze({
  'video/mp4': '.mp4',
  'video/webm': '.webm',
});

const ALLOWED_IMAGE_MIMES = Object.freeze(Object.keys(IMAGE_MIME_TO_EXT));
const ALLOWED_VIDEO_MIMES = Object.freeze(Object.keys(VIDEO_MIME_TO_EXT));
const ALLOWED_REVIEW_MIMES = Object.freeze([...ALLOWED_IMAGE_MIMES, ...ALLOWED_VIDEO_MIMES]);

function getReviewMediaLimits() {
  return {
    imageMaxBytes: Number(process.env.REVIEW_IMAGE_MAX_BYTES) || REVIEW_IMAGE_MAX_BYTES,
    videoMaxBytes: Number(process.env.REVIEW_VIDEO_MAX_BYTES) || REVIEW_VIDEO_MAX_BYTES,
    maxImages: Number(process.env.REVIEW_MAX_IMAGES) || REVIEW_MAX_IMAGES,
    maxVideos: Number(process.env.REVIEW_MAX_VIDEOS) || REVIEW_MAX_VIDEOS,
    maxCommentLength: REVIEW_MAX_COMMENT_LENGTH,
  };
}

function detectReviewMime(buffer) {
  if (!Buffer.isBuffer(buffer) || buffer.length < 12) return null;
  // JPEG: FF D8 FF
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return 'image/jpeg';
  }
  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buffer[0] === 0x89 && buffer[1] === 0x50 && buffer[2] === 0x4e && buffer[3] === 0x47
    && buffer[4] === 0x0d && buffer[5] === 0x0a && buffer[6] === 0x1a && buffer[7] === 0x0a
  ) {
    return 'image/png';
  }
  // WEBP: RIFF....WEBP
  if (
    buffer.toString('ascii', 0, 4) === 'RIFF'
    && buffer.toString('ascii', 8, 12) === 'WEBP'
  ) {
    return 'image/webp';
  }
  // GIF is explicitly not allowed, but detect it to reject clearly.
  const head6 = buffer.toString('ascii', 0, 6);
  if (head6 === 'GIF87a' || head6 === 'GIF89a') {
    return 'image/gif';
  }
  // MP4: ....ftyp at offset 4
  if (buffer.length >= 8 && buffer.toString('ascii', 4, 8) === 'ftyp') {
    const brand = buffer.toString('ascii', 8, 12);
    // Common MP4 brands.
    const mp4Brands = ['isom', 'iso2', 'iso5', 'iso6', 'avc1', 'mp41', 'mp42', 'M4V ', 'M4VP', 'MSNV', 'NDAS', 'NDSC', 'NDSH', 'NDSM', 'NDSP', 'NDSS', 'NDXC', 'PA64', 'dash'];
    if (mp4Brands.includes(brand) || /^[a-zA-Z0-9 ]{4}$/.test(brand)) {
      return 'video/mp4';
    }
    return 'video/mp4';
  }
  // WEBM/Matroska: 1A 45 DF A3
  if (buffer[0] === 0x1a && buffer[1] === 0x45 && buffer[2] === 0xdf && buffer[3] === 0xa3) {
    return 'video/webm';
  }
  return null;
}

function isAllowedImageMime(mime) {
  return ALLOWED_IMAGE_MIMES.includes(mime);
}

function isAllowedVideoMime(mime) {
  return ALLOWED_VIDEO_MIMES.includes(mime);
}

function extForMime(mime) {
  return IMAGE_MIME_TO_EXT[mime] || VIDEO_MIME_TO_EXT[mime] || '';
}

module.exports = {
  REVIEW_IMAGE_MAX_BYTES,
  REVIEW_VIDEO_MAX_BYTES,
  REVIEW_MAX_IMAGES,
  REVIEW_MAX_VIDEOS,
  REVIEW_MAX_COMMENT_LENGTH,
  REVIEW_UPLOAD_DIR,
  REVIEW_UPLOAD_PUBLIC_PREFIX,
  ALLOWED_IMAGE_MIMES,
  ALLOWED_VIDEO_MIMES,
  ALLOWED_REVIEW_MIMES,
  getReviewMediaLimits,
  detectReviewMime,
  isAllowedImageMime,
  isAllowedVideoMime,
  extForMime,
};
