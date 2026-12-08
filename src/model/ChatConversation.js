const mongoose = require('mongoose');

const chatConversationSchema = new mongoose.Schema(
  {
    customer: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null, index: true },
    guestId: { type: String, default: '', trim: true, maxlength: 120, index: true },
    status: {
      type: String,
      enum: ['bot', 'waiting_admin', 'admin_active', 'closed'],
      default: 'bot',
      index: true,
    },
    assignedTo: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    botMuted: { type: Boolean, default: false },
    unreadByStaff: { type: Number, default: 0, min: 0 },
    unreadByCustomer: { type: Number, default: 0, min: 0 },
    lastMessageAt: { type: Date, default: Date.now, index: true },
    lastMessagePreview: { type: String, default: '', trim: true, maxlength: 200 },
    orderCode: { type: String, default: '', trim: true, maxlength: 40 },
    botFailCount: { type: Number, default: 0, min: 0 },
  },
  { timestamps: true },
);

chatConversationSchema.index({ status: 1, lastMessageAt: -1 });

module.exports = mongoose.models.ChatConversation || mongoose.model('ChatConversation', chatConversationSchema);
