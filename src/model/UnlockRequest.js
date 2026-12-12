const mongoose = require('mongoose');

const unlockRequestSchema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    email: { type: String, required: true, trim: true, lowercase: true },
    phone: { type: String, trim: true, default: '' },
    message: { type: String, required: true, trim: true, maxlength: 500 },
    status: {
      type: String,
      enum: ['pending', 'approved', 'rejected'],
      default: 'pending',
      index: true,
    },
    adminNote: { type: String, trim: true, maxlength: 500, default: '' },
    handledBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    handledAt: { type: Date, default: null },
  },
  { timestamps: true }
);

unlockRequestSchema.index({ user: 1, status: 1, createdAt: -1 });
unlockRequestSchema.index({ createdAt: -1 });

module.exports = mongoose.models.UnlockRequest || mongoose.model('UnlockRequest', unlockRequestSchema);
