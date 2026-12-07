const mongoose = require('mongoose');
const { ORDER_CODE_REGEX, buildOrderCode } = require('../utils/orderCode');

const ORDER_STATUSES = Object.freeze([
  'pending',
  'confirmed',
  'shipping',
  'delivered',
  'completed',
  'return_requested',
  'returned',
  'cancelled',
]);

const ORDER_STATUS_FLOW = Object.freeze({
  pending: ['confirmed', 'cancelled'],
  confirmed: ['shipping', 'cancelled'],
  shipping: ['delivered'],
  // Khách xác nhận nhận hàng hoặc gửi yêu cầu hoàn trả trong thời hạn.
  delivered: ['completed', 'return_requested'],
  completed: ['return_requested'],
  // Admin duyệt -> returned; admin từ chối -> quay lại completed.
  return_requested: ['returned', 'completed'],
  returned: [],
  cancelled: [],
});

/**
 * Thời hạn yêu cầu hoàn trả (ngày) tính từ lúc giao hàng.
 * Đặt tại model để service, validator và view dùng chung một nguồn.
 */
const RETURN_WINDOW_DAYS = 7;

/** Hạn gửi hàng về sau khi shop duyệt (ngày). */
const RETURN_SHIP_DEADLINE_DAYS = 3;

/** Lý do hoàn trả theo chuẩn sàn. */
const RETURN_REASON_CODES = Object.freeze([
  'defective',
  'wrong_size',
  'wrong_item',
  'not_as_described',
  'missing_item',
  'other',
]);

/** Số ảnh bằng chứng tối đa cho một yêu cầu hoàn trả. */
const RETURN_IMAGE_MAX = 6;

/** Hai cách gửi hàng về. */
const RETURN_METHODS = Object.freeze(['pickup', 'dropoff']);

/** Đơn vị vận chuyển hỗ trợ khi tự gửi hàng. */
const RETURN_CARRIERS = Object.freeze([
  'GHTK',
  'GHN',
  'Viettel Post',
  'J&T',
  'VNPost',
  'Khác',
]);

/** Tiến trình hoàn trả nằm trong returnRequest.status (order.status chỉ có 2 trạng thái). */
const RETURN_STATUSES = Object.freeze([
  'pending',
  'approved',
  'shipping_back',
  'received',
  'refunded',
  'rejected',
  'cancelled',
  'expired',
]);

/** Bảng chuyển trạng thái returnRequest (một chiều, không chuyển trùng). */
const RETURN_STATUS_FLOW = Object.freeze({
  pending: ['approved', 'rejected', 'cancelled', 'expired'],
  approved: ['shipping_back', 'cancelled', 'expired'],
  shipping_back: ['received'],
  received: ['refunded', 'rejected'],
  refunded: [],
  rejected: [],
  cancelled: [],
  expired: [],
});

const PAYMENT_METHODS = Object.freeze(['cod', 'bank_transfer']);
const PAYMENT_STATUSES = Object.freeze(['unpaid', 'paid', 'refunded']);

const SHIPPING_FEE = 30000;
const FREE_SHIPPING_THRESHOLD = 500000;

const calculateShippingFee = (subtotal) =>
  subtotal >= FREE_SHIPPING_THRESHOLD ? 0 : SHIPPING_FEE;

/**
 * Địa chỉ giao hàng là snapshot tại thời điểm đặt, không tham chiếu Address.
 */
const shippingAddressSchema = new mongoose.Schema(
  {
    label: { type: String, trim: true, maxlength: 50 },
    fullName: {
      type: String,
      required: [true, 'Tên người nhận là bắt buộc'],
      trim: true,
      maxlength: [80, 'Tên người nhận tối đa 80 ký tự'],
    },
    phone: {
      type: String,
      required: [true, 'Số điện thoại giao hàng là bắt buộc'],
      trim: true,
      match: [/^(0|\+84)[0-9]{9,10}$/, 'Số điện thoại giao hàng không hợp lệ'],
    },
    province: {
      type: String,
      required: [true, 'Tỉnh/thành phố là bắt buộc'],
      trim: true,
      maxlength: [100, 'Tỉnh/thành phố tối đa 100 ký tự'],
    },
    // deprecated - không còn dùng; giữ field cho dữ liệu cũ nhưng không ghi giá trị mới.
    district: {
      type: String,
      trim: true,
      maxlength: [100, 'Truong deprecated toi da 100 ky tu'],
    },
    ward: {
      type: String,
      required: [true, 'Phường/xã là bắt buộc'],
      trim: true,
      maxlength: [100, 'Phường/xã tối đa 100 ký tự'],
    },
    provinceCode: { type: String, trim: true, maxlength: 20 },
    wardCode: { type: String, trim: true, maxlength: 20 },
    detail: {
      type: String,
      required: [true, 'Địa chỉ chi tiết là bắt buộc'],
      trim: true,
      maxlength: [200, 'Địa chỉ chi tiết tối đa 200 ký tự'],
    },
    isDefault: { type: Boolean, default: false },
  },
  { _id: false },
);

/**
 * Dòng hàng là snapshot tại thời điểm đặt; không đọc lại Product/Variant.
 */
const orderItemSchema = new mongoose.Schema(
  {
    product: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Product',
      required: [true, 'Sản phẩm trong đơn hàng là bắt buộc'],
    },
    name: {
      type: String,
      required: [true, 'Tên sản phẩm trong đơn hàng là bắt buộc'],
      trim: true,
      maxlength: [120, 'Tên sản phẩm trong đơn hàng tối đa 120 ký tự'],
    },
    image: { type: String, trim: true, default: '' },
    sku: {
      type: String,
      required: [true, 'SKU trong đơn hàng là bắt buộc'],
      trim: true,
      uppercase: true,
    },
    size: { type: String, trim: true, uppercase: true },
    color: { type: String, trim: true },
    unitPrice: {
      type: Number,
      required: [true, 'Đơn giá là bắt buộc'],
      min: [0, 'Đơn giá không được âm'],
      validate: {
        validator: Number.isInteger,
        message: 'Đơn giá phải là số nguyên (VND)',
      },
    },
    qty: {
      type: Number,
      required: [true, 'Số lượng là bắt buộc'],
      min: [1, 'Số lượng phải lớn hơn 0'],
      validate: {
        validator: Number.isInteger,
        message: 'Số lượng phải là số nguyên',
      },
    },
    lineTotal: {
      type: Number,
      required: [true, 'Thành tiền dòng hàng là bắt buộc'],
      min: [0, 'Thành tiền không được âm'],
      validate: {
        validator: Number.isInteger,
        message: 'Thành tiền phải là số nguyên (VND)',
      },
    },
  },
  { _id: false },
);

const statusHistorySchema = new mongoose.Schema(
  {
    status: {
      type: String,
      required: true,
      enum: {
        values: ORDER_STATUSES,
        message: 'Trạng thái lịch sử không hợp lệ',
      },
    },
    at: { type: Date, default: Date.now },
    by: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    note: { type: String, trim: true, maxlength: 500, default: '' },
    actor: {
      type: String,
      enum: {
        values: ['customer', 'admin', 'carrier', 'system'],
        message: 'Actor lịch sử không hợp lệ',
      },
      default: 'system',
    },
    // PR-2 gửi actorRole trong payload nhưng schema cũ chưa có field này.
    actorRole: { type: String, trim: true, default: '' },
  },
  { _id: false },
);

const shipmentSchema = new mongoose.Schema(
  {
    carrier: { type: String, trim: true, default: '' },
    trackingCode: { type: String, trim: true, default: '' },
    shippedAt: { type: Date, default: null },
    deliveredAt: { type: Date, default: null },
  },
  { _id: false },
);

const cancelSchema = new mongoose.Schema(
  {
    // Mã lý do hủy (customer/admin) để tra nhãn; `reason` giữ chuỗi hiển thị
    // đầy đủ (nhãn + nội dung "Khác") cho dữ liệu/UI cũ.
    reasonCode: { type: String, trim: true, default: '' },
    note: { type: String, trim: true, maxlength: 300, default: '' },
    reason: { type: String, trim: true, maxlength: 500, default: '' },
    by: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    at: { type: Date, default: null },
  },
  { _id: false },
);

const stockRestoreLineSchema = new mongoose.Schema(
  {
    key: { type: String, required: true },
    productId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Product',
      required: true,
    },
    variantSku: { type: String, required: true },
    qty: { type: Number, required: true, min: 1 },
    restoredAt: { type: Date, default: null },
  },
  { _id: false },
);

/**
 * Yêu cầu hoàn trả của khách. Field mặc định null để không phá dữ liệu đơn cũ;
 * chỉ được ghi khi chuyển sang return_requested.
 */
const returnTimelineSchema = new mongoose.Schema(
  {
    status: {
      type: String,
      enum: { values: RETURN_STATUSES, message: 'Trạng thái tiến trình không hợp lệ' },
      required: true,
    },
    at: { type: Date, default: Date.now },
    by: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    note: { type: String, trim: true, maxlength: 500, default: '' },
  },
  { _id: false },
);

const returnRequestSchema = new mongoose.Schema(
  {
    reasonCode: {
      type: String,
      enum: { values: RETURN_REASON_CODES, message: 'Mã lý do không hợp lệ' },
      default: 'other',
    },
    reason: {
      type: String,
      required: [true, 'Lý do hoàn trả là bắt buộc'],
      trim: true,
      maxlength: [2000, 'Lý do hoàn trả tối đa 2000 ký tự'],
    },
    // Ảnh bằng chứng: URL nội bộ đã upload (tối đa RETURN_IMAGE_MAX = 6).
    images: { type: [String], default: [] },
    requestedAt: { type: Date, default: null },
    requestedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    status: {
      type: String,
      enum: {
        values: RETURN_STATUSES,
        message: 'Trạng thái yêu cầu hoàn trả không hợp lệ',
      },
      default: 'pending',
    },
    method: {
      type: String,
      enum: { values: RETURN_METHODS, message: 'Cách gửi hàng không hợp lệ' },
      default: null,
    },
    pickup: {
      date: { type: Date, default: null },
      note: { type: String, trim: true, maxlength: 500, default: '' },
      address: { type: String, trim: true, maxlength: 300, default: '' },
      carrier: { type: String, trim: true, default: '' },
      trackingCode: { type: String, trim: true, default: '' },
    },
    dropoff: {
      carrier: { type: String, trim: true, default: '' },
      trackingCode: { type: String, trim: true, default: '' },
      handedOverAt: { type: Date, default: null },
    },
    approvedAt: { type: Date, default: null },
    shipDeadlineAt: { type: Date, default: null },
    receivedAt: { type: Date, default: null },
    inspection: {
      result: {
        type: String,
        enum: { values: ['ok', 'damaged', 'wrong_item'], message: 'Kết quả kiểm tra không hợp lệ' },
        default: null,
      },
      note: { type: String, trim: true, maxlength: 500, default: '' },
      restock: { type: Boolean, default: false },
    },
    refund: {
      amount: { type: Number, default: null },
      at: { type: Date, default: null },
      by: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    },
    adminNote: { type: String, trim: true, maxlength: 500, default: '' },
    rejectReason: { type: String, trim: true, maxlength: 500, default: '' },
    resolvedAt: { type: Date, default: null },
    resolvedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    timeline: { type: [returnTimelineSchema], default: [] },
  },
  { _id: false },
);

/**
 * Schema đơn hàng theo data dictionary T2-2-1 (orders).
 * Không soft-delete: orders giữ lại để audit.
 */
const orderSchema = new mongoose.Schema(
  {
    code: {
      type: String,
      unique: true,
      uppercase: true,
      trim: true,
      match: [ORDER_CODE_REGEX, 'Mã đơn phải có dạng ORD-YYYYMMDD-XXXXXX'],
    },
    user: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: [true, 'Người đặt hàng là bắt buộc'],
    },
    items: {
      type: [orderItemSchema],
      default: [],
      validate: {
        validator: (items) => Array.isArray(items) && items.length > 0,
        message: 'Đơn hàng phải có ít nhất một sản phẩm',
      },
    },
    shippingAddress: {
      type: shippingAddressSchema,
      required: [true, 'Địa chỉ giao hàng là bắt buộc'],
    },
    paymentMethod: {
      type: String,
      required: [true, 'Phương thức thanh toán là bắt buộc'],
      enum: {
        values: PAYMENT_METHODS,
        message: 'Phương thức thanh toán không hợp lệ',
      },
      default: 'cod',
    },
    paymentStatus: {
      type: String,
      enum: {
        values: PAYMENT_STATUSES,
        message: 'Trạng thái thanh toán không hợp lệ',
      },
      default: 'unpaid',
    },
    status: {
      type: String,
      enum: {
        values: ORDER_STATUSES,
        message: 'Trạng thái đơn hàng không hợp lệ',
      },
      default: 'pending',
    },
    statusHistory: {
      type: [statusHistorySchema],
      default: [],
    },
    subtotal: {
      type: Number,
      required: [true, 'Tạm tính là bắt buộc'],
      min: [0, 'Tạm tính không được âm'],
      validate: {
        validator: Number.isInteger,
        message: 'Tạm tính phải là số nguyên (VND)',
      },
    },
    shippingFee: {
      type: Number,
      required: [true, 'Phí vận chuyển là bắt buộc'],
      min: [0, 'Phí vận chuyển không được âm'],
      validate: {
        validator: Number.isInteger,
        message: 'Phí vận chuyển phải là số nguyên (VND)',
      },
    },
    discount: {
      type: Number,
      default: 0,
      min: [0, 'Giảm giá không được âm'],
      validate: {
        validator: Number.isInteger,
        message: 'Giảm giá phải là số nguyên (VND)',
      },
    },
    total: {
      type: Number,
      required: [true, 'Tổng tiền là bắt buộc'],
      min: [0, 'Tổng tiền không được âm'],
      validate: {
        validator: Number.isInteger,
        message: 'Tổng tiền phải là số nguyên (VND)',
      },
    },
    note: { type: String, trim: true, maxlength: [500, 'Ghi chú tối đa 500 ký tự'] },
    shipment: {
      type: shipmentSchema,
      default: undefined,
    },
    adminConfirmedAt: { type: Date, default: null },
    completedAt: { type: Date, default: null },
    cancel: {
      type: cancelSchema,
      default: undefined,
    },
    returnRequest: {
      type: returnRequestSchema,
      default: null,
      description: 'Yêu cầu hoàn trả gần nhất; null với đơn chưa yêu cầu',
    },
    stockRestorePending: {
      type: Boolean,
      description:
        'Đánh dấu đơn cancelled cần hoàn kho cho job đối soát; chỉ set trong CAS hủy chuẩn',
    },
    stockRestoredAt: {
      type: Date,
      default: null,
      description: 'Thời gian hoàn kho, dùng để tránh double-restock khi hủy đơn',
    },
    stockRestoreLines: {
      type: [stockRestoreLineSchema],
      default: [],
      description: 'Đánh dấu từng dòng đã hoàn kho để retry không hoàn trùng',
    },
    expiresAt: {
      type: Date,
      default: null,
      description: 'Thời điểm hết hạn giữ kho của đơn pending/unpaid',
    },
  },
  {
    timestamps: true,
    toJSON: {
      virtuals: true,
      transform(doc, ret) {
        delete ret._id;
        delete ret.__v;
        delete ret.stockRestorePending;
        return ret;
      },
    },
  },
);

orderSchema.pre('validate', function prepareOrder() {
  if (!this.code && this._id) {
    this.code = buildOrderCode({ id: this._id });
  }

  let subtotal = 0;

  for (const item of this.items || []) {
    if (typeof item.unitPrice === 'number' && typeof item.qty === 'number') {
      item.lineTotal = item.unitPrice * item.qty;
    }

    if (Number.isFinite(item.lineTotal)) {
      subtotal += item.lineTotal;
    }
  }

  this.subtotal = subtotal;

  if (this.discount === undefined || this.discount === null) {
    this.discount = 0;
  }

  if (this.shippingFee === undefined || this.shippingFee === null) {
    this.shippingFee = calculateShippingFee(subtotal);
  }

  this.total = this.subtotal + this.shippingFee - this.discount;

  if (this.isNew && (!this.statusHistory || this.statusHistory.length === 0)) {
    this.statusHistory = [
      { status: this.status || 'pending', at: new Date(), by: this.user },
    ];
  }
});

// Lịch sử đơn của khách.
orderSchema.index({ user: 1, createdAt: 1 });

// Admin lọc đơn theo trạng thái.
orderSchema.index({ status: 1, createdAt: 1 });

orderSchema.index({ createdAt: -1, _id: -1 });
orderSchema.index({ user: 1, status: 1 });

// Job hủy đơn quá hạn. Không dùng sparse: đơn legacy thiếu expiresAt vẫn phải
// nằm trong index để migration/job quan sát được sau khi backfill.
orderSchema.index({ status: 1, paymentStatus: 1, expiresAt: 1 });

// Job tự hoàn tất đơn delivered + tìm đơn theo completedAt.
orderSchema.index({ status: 1, completedAt: -1 });

// Lọc yêu cầu hoàn trả theo trạng thái duyệt (đơn cũ returnRequest = null vẫn
// nằm trong index để truy vấn $ne/$in hoạt động đồng nhất).
orderSchema.index({ 'returnRequest.status': 1, updatedAt: -1 });

orderSchema.statics.PENDING_TTL_MINUTES =
  Number(process.env.ORDER_PENDING_TTL_MINUTES) || 30;

orderSchema.statics.ORDER_STATUSES = ORDER_STATUSES;
orderSchema.statics.ORDER_STATUS_FLOW = ORDER_STATUS_FLOW;
orderSchema.statics.PAYMENT_METHODS = PAYMENT_METHODS;
orderSchema.statics.PAYMENT_STATUSES = PAYMENT_STATUSES;
orderSchema.statics.RETURN_WINDOW_DAYS = RETURN_WINDOW_DAYS;
orderSchema.statics.RETURN_SHIP_DEADLINE_DAYS = RETURN_SHIP_DEADLINE_DAYS;
orderSchema.statics.RETURN_REASON_CODES = RETURN_REASON_CODES;
orderSchema.statics.RETURN_IMAGE_MAX = RETURN_IMAGE_MAX;
orderSchema.statics.RETURN_METHODS = RETURN_METHODS;
orderSchema.statics.RETURN_CARRIERS = RETURN_CARRIERS;
orderSchema.statics.RETURN_STATUSES = RETURN_STATUSES;
orderSchema.statics.RETURN_STATUS_FLOW = RETURN_STATUS_FLOW;
orderSchema.statics.canTransitionReturn = (from, to) =>
  (RETURN_STATUS_FLOW[from] || []).includes(to);
orderSchema.statics.SHIPPING_FEE = SHIPPING_FEE;
orderSchema.statics.FREE_SHIPPING_THRESHOLD = FREE_SHIPPING_THRESHOLD;
orderSchema.statics.calculateShippingFee = calculateShippingFee;

// Service gọi trước khi đổi status; MongoDB không tự biết trạng thái cũ.
orderSchema.statics.canTransition = (from, to) =>
  (ORDER_STATUS_FLOW[from] || []).includes(to);

module.exports =
  mongoose.models.Order || mongoose.model('Order', orderSchema);
