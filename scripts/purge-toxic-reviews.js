/**
 * Quét toàn bộ đánh giá đã lưu và xóa những bình luận chứa từ ngữ không phù hợp.
 *
 *   node scripts/purge-toxic-reviews.js
 *
 * Chạy lại nhiều lần vẫn an toàn (chỉ xóa bình luận vi phạm).
 */
require('dotenv').config();

const Review = require('../src/model/Review');
const { containsBannedWords } = require('../src/config/bannedWords');

async function purgeToxicReviews({ log = console.log } = {}) {
  const cursor = Review.find({ comment: { $exists: true, $nin: ['', null] } })
    .select('_id comment')
    .lean()
    .cursor();

  const badIds = [];
  let scanned = 0;

  for await (const review of cursor) {
    scanned += 1;
    if (!review || !review.comment) continue;
    if (containsBannedWords(review.comment)) {
      badIds.push(review._id);
    }
  }

  let deleted = 0;
  if (badIds.length > 0) {
    const result = await Review.deleteMany({ _id: { $in: badIds } });
    deleted = result.deletedCount || 0;
  }

  log(`[purge-toxic-reviews] đã quét ${scanned} đánh giá, xóa ${deleted} đánh giá vi phạm`);
  return { scanned, deleted };
}

async function main() {
  const { connectDB, disconnectDB } = require('../src/config/db');
  await connectDB();
  try {
    await purgeToxicReviews();
  } finally {
    await disconnectDB();
  }
}

if (require.main === module) {
  main().catch((error) => {
    console.error(`[purge-toxic-reviews] thất bại: ${error.message}`);
    process.exitCode = 1;
  });
}

module.exports = { purgeToxicReviews, main };
