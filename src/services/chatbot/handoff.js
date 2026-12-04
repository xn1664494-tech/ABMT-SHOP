const knowledge = require('../../config/chatbotKnowledge');

function isBusinessHours(date = new Date()) {
  // Asia/Ho_Chi_Minh is UTC+7, no DST. Server may run in other timezone.
  const utcMs = date.getTime() + date.getTimezoneOffset() * 60000;
  const local = new Date(utcMs + 7 * 60 * 60000);
  const hour = local.getHours();
  const minute = local.getMinutes();
  const total = hour * 60 + minute;
  return total >= 8 * 60 && total <= 21 * 60;
}

function buildHandoffReply(reason) {
  const open = isBusinessHours();
  const base = open
    ? 'Mình đã chuyển bạn đến nhân viên hỗ trợ. Thời gian phản hồi dự kiến trong giờ làm việc là khoảng 5-15 phút.'
    : 'Hiện ngoài giờ làm việc (08:00-21:00). Mình đã ghi nhận yêu cầu của bạn, nhân viên sẽ phản hồi sớm nhất trong giờ làm việc. Bạn vẫn có thể để lại lời nhắn tại đây.';
  const tail = ` Nếu cần gấp, bạn có thể gọi hotline ${knowledge.hotline} hoặc email ${knowledge.email}.`;
  return {
    text: base + tail,
    meta: { intent: 'handoff', reason: reason || 'requested', businessHours: open },
  };
}

module.exports = { isBusinessHours, buildHandoffReply };
