const mongoose = require('mongoose');

/**
 * Đánh giá sản phẩm theo dòng hàng trong đơn đã nhận.
 * Không soft-delete: giữ lại để audit.
 *
 * Ràng buộc nghiệp vụ (đã mua + đơn hoàn tất, 1 đánh giá / dòng / đơn)
 * được kiểm tra ở service trước khi tạo.
 */
const reviewMediaSchema = new mongoose.Schema(
  {
    type: {
      type: String,
      enum: {
        values: ['image', 'video'],
        message: 'Loại tệp đính kèm không hợp lệ',
      },
      required: [true, 'Loại tệp đính kèm là bắt buộc'],
    },
    url: {
      type: String,
      required: [true, 'Đường dẫn tệp đính kèm là bắt buộc'],
      trim: true,
    },
    mime: {
      type: String,
      required: [true, 'MIME của tệp đính kèm là bắt buộc'],
      trim: true,
    },
    size: {
      type: Number,
      required: [true, 'Dung lượng tệp đính kèm là bắt buộc'],
      min: [0, 'Dung lượng tệp đính kèm không hợp lệ'],
    },
  },
  { _id: false },
);

const REACTION_TYPES = Object.freeze(['👍', '❤️', '😂', '😮', '😢']);

const reviewReactionSchema = new mongoose.Schema(
  {
    user: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    type: {
      type: String,
      enum: REACTION_TYPES,
      required: true,
    },
  },
  { _id: false },
);

const reviewReplySchema = new mongoose.Schema(
  {
    user: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    content: {
      type: String,
      required: true,
      trim: true,
      maxlength: [500, 'Phản hồi tối đa 500 ký tự'],
    },
    isAdmin: {
      type: Boolean,
      default: false,
    },
    createdAt: {
      type: Date,
      default: Date.now,
    },
  },
);

const reviewSchema = new mongoose.Schema(
  {
    user: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: [true, 'Người đánh giá là bắt buộc'],
    },
    product: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Product',
      required: [true, 'Sản phẩm được đánh giá là bắt buộc'],
    },
    order: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Order',
      required: [true, 'Đơn hàng xác thực là bắt buộc'],
    },
    // Khóa dòng hàng trong đơn (snapshot từ order item).
    variantSku: {
      type: String,
      required: [true, 'SKU biến thể là bắt buộc'],
      trim: true,
      uppercase: true,
    },
    variantSize: {
      type: String,
      trim: true,
      uppercase: true,
      default: '',
    },
    variantColor: {
      type: String,
      trim: true,
      default: '',
    },
    productName: {
      type: String,
      trim: true,
      default: '',
    },
    rating: {
      type: Number,
      required: [true, 'Số sao đánh giá là bắt buộc'],
      min: [1, 'Số sao đánh giá tối thiểu là 1'],
      max: [5, 'Số sao đánh giá tối đa là 5'],
      validate: {
        validator: Number.isInteger,
        message: 'Số sao đánh giá phải là số nguyên',
      },
    },
    comment: {
      type: String,
      trim: true,
      default: '',
      maxlength: [1000, 'Nội dung đánh giá tối đa 1000 ký tự'],
    },
    media: {
      type: [reviewMediaSchema],
      default: [],
    },
    reactions: {
      type: [reviewReactionSchema],
      default: [],
    },
    replies: {
      type: [reviewReplySchema],
      default: [],
    },
    status: {
      type: String,
      enum: {
        values: ['visible', 'hidden'],
        message: 'Trạng thái hiển thị không hợp lệ',
      },
      default: 'visible',
    },
  },
  {
    timestamps: true,
    toJSON: {
      virtuals: true,
      transform(doc, ret) {
        delete ret._id;
        delete ret.__v;
        return ret;
      },
    },
  },
);

// 1 đánh giá / dòng sản phẩm / đơn hàng.
reviewSchema.index({ order: 1, product: 1, variantSku: 1 }, { unique: true });

// Hiển thị đánh giá visible theo sản phẩm, mới nhất trước.
reviewSchema.index({ product: 1, status: 1, createdAt: -1, _id: -1 });
reviewSchema.index({ user: 1, createdAt: -1 });

const Review = mongoose.models.Review || mongoose.model('Review', reviewSchema);

Review.REACTION_TYPES = REACTION_TYPES;

module.exports = Review;
