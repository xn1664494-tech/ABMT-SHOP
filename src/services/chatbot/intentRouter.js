const knowledge = require('../../config/chatbotKnowledge');

const ORDER_CODE_RE = /\b(ORD-\d{8}-\d{6})\b/i;

function normalize(text) {
  return String(text || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/[^a-z0-9\s\-]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function includesAny(text, keywords) {
  return keywords.some((k) => text.includes(normalize(k)));
}

function extractOrderCode(text) {
  const m = String(text || '').match(ORDER_CODE_RE);
  return m ? m[1].toUpperCase() : null;
}

function extractProductQuery(text) {
  const raw = String(text || '').trim();
  const patterns = [
    /(?:tìm|tim|co|có|mua|xem|can|cần|muốn|muon)\s+(.+)/i,
    /(.+)\s+(?:còn không|con khong|còn ko|con ko|còn hàng|con hang)/i,
  ];
  for (const p of patterns) {
    const m = raw.match(p);
    if (m && m[1]) {
      const q = m[1].replace(/[?.!]/g, '').trim();
      if (q.length >= 2) return q.slice(0, 80);
    }
  }
  return null;
}

function detectIntent(message) {
  const raw = String(message || '').trim();
  const text = normalize(raw);
  const orderCode = extractOrderCode(raw);

  if (!text) return { intent: 'empty', confidence: 1, orderCode: null };
  if (includesAny(text, knowledge.handoffKeywords) || text === 'gap nhan vien') {
    return { intent: 'handoff', confidence: 1, orderCode };
  }
  if (includesAny(text, knowledge.sensitiveKeywords)) {
    return { intent: 'sensitive_handoff', confidence: 1, orderCode };
  }
  if (includesAny(text, ['xin chao', 'chao shop', 'hello', 'alo']) || /(^|s)(chao|hi|hey)(s|$)/.test(text)) {
    return { intent: 'greeting', confidence: 0.95, orderCode };
  }
  if (orderCode || (includesAny(text, ['tra cuu don', 'don hang', 'ma don', 'tinh trang don', 'kiem tra don']) && (orderCode || /\bord\b/.test(text) || text.includes('don')))) {
    return { intent: 'order_lookup', confidence: orderCode ? 0.99 : 0.8, orderCode };
  }
  if (includesAny(text, ['huy don', 'huy mon', 'huy gio hang', 'huy don hang', 'huy don cua'])) {
    return { intent: 'cancel_order', confidence: 0.9, orderCode };
  }
  if (includesAny(text, ['ma giam', 'voucher', 'khuyen mai', 'giam gia', 'discount'])) {
    return { intent: 'voucher', confidence: 0.85, orderCode };
  }
  if (includesAny(text, ['phi van chuyen', 'phi ship', 'ship bao nhieu', 'mien phi van chuyen', 'freeship'])) {
    return { intent: 'shipping', confidence: 0.95, orderCode };
  }
  if (includesAny(text, ['thanh toan', 'chuyen khoan', 'cod', 'tra tien'])) {
    return { intent: 'payment', confidence: 0.95, orderCode };
  }
  if (includesAny(text, ['doi tra', 'hoan tra', 'tra hang', 'doi hang', 'bao hanh'])) {
    return { intent: 'return_policy', confidence: 0.95, orderCode };
  }
  if (includesAny(text, ['size', 'chon size', 'kich co', 'bang size'])) {
    return { intent: 'size_guide', confidence: 0.95, orderCode };
  }
  if (includesAny(text, ['gio lam viec', 'lien he', 'hotline', 'so dien thoai', 'email', 'dia chi'])) {
    return { intent: 'contact', confidence: 0.95, orderCode };
  }
  if (includesAny(text, ['con hang', 'ton kho', 'con size', 'con mau', 'het hang'])) {
    return { intent: 'stock_check', confidence: 0.8, orderCode, productQuery: extractProductQuery(raw) || raw.slice(0, 80) };
  }
  const productQuery = extractProductQuery(raw);
  if (productQuery && includesAny(text, ['tim', 'co', 'mua', 'xem', 'can', 'muon', 'ao', 'quan', 'vay', 'giay', 'tui', 'phu kien'])) {
    return { intent: 'product_search', confidence: 0.75, orderCode, productQuery };
  }
  return { intent: 'unknown', confidence: 0.2, orderCode, productQuery: productQuery || null };
}

module.exports = { detectIntent, extractOrderCode, normalize };
