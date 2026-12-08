const test = require('node:test');
const assert = require('node:assert/strict');

process.env.JWT_SECRET = 'test-jwt-secret-at-least-32-characters-long';
process.env.JWT_ACCESS_EXPIRES_IN = '15m';
process.env.JWT_REFRESH_EXPIRES_IN = '7d';
process.env.NODE_ENV = 'test';
process.env.APP_ORIGIN = 'http://localhost:3000';
process.env.CHATBOT_LLM = 'off';
delete process.env.ANTHROPIC_API_KEY;

const { detectIntent } = require('../src/services/chatbot/intentRouter');
const { generateReply } = require('../src/services/chatbot/provider');

test('intentRouter: nhan dien y dinh co ban', () => {
  assert.equal(detectIntent('xin chào shop').intent, 'greeting');
  assert.equal(detectIntent('phí ship bao nhiêu').intent, 'shipping');
  assert.equal(detectIntent('thanh toán cod không').intent, 'payment');
  assert.equal(detectIntent('chính sách đổi trả thế nào').intent, 'return_policy');
  assert.equal(detectIntent('cho mình xem size').intent, 'size_guide');
  assert.equal(detectIntent('hotline liên hệ').intent, 'contact');
  assert.equal(detectIntent('gặp nhân viên').intent, 'handoff');
  assert.equal(detectIntent('tôi muốn khiếu nại hoàn tiền gấp').intent, 'sensitive_handoff');
  const order = detectIntent('tra cứu đơn ORD-20261204-000001');
  assert.equal(order.intent, 'order_lookup');
  assert.equal(order.orderCode, 'ORD-20261204-000001');
  assert.equal(detectIntent('tìm áo khoác nam').intent, 'product_search');
  assert.equal(detectIntent('hủy đơn sau khi nhận hàng').intent, 'cancel_order');
  assert.equal(detectIntent('mã giảm giá 10000').intent, 'voucher');
});

test('provider: khong co key/LLM tat thi tra ve disabled', async () => {
  const res = await generateReply({ system: 'sys', messages: [{ role: 'user', content: 'hi' }] });
  assert.equal(res.ok, false);
  assert.equal(res.reason, 'disabled');
});

test('provider: loi/timeout duoc xu ly (mock fetch)', async () => {
  const oldFetch = global.fetch;
  const oldKey = process.env.ANTHROPIC_API_KEY;
  const oldOn = process.env.CHATBOT_LLM;
  process.env.CHATBOT_LLM = 'on';
  process.env.ANTHROPIC_API_KEY = 'test-key';
  try {
    global.fetch = async () => { throw Object.assign(new Error('aborted'), { name: 'AbortError' }); };
    delete require.cache[require.resolve('../src/services/chatbot/provider')];
    const p1 = require('../src/services/chatbot/provider');
    const timeoutRes = await p1.generateReply({ system: 's', messages: [{ role: 'user', content: 'hi' }] });
    assert.equal(timeoutRes.ok, false);
    assert.equal(timeoutRes.reason, 'timeout');

    global.fetch = async () => ({ ok: false, status: 500, text: async () => JSON.stringify({ error: { message: 'server error' } }) });
    delete require.cache[require.resolve('../src/services/chatbot/provider')];
    const p2 = require('../src/services/chatbot/provider');
    const errRes = await p2.generateReply({ system: 's', messages: [{ role: 'user', content: 'hi' }] });
    assert.equal(errRes.ok, false);
    assert.equal(errRes.reason, 'error');
  } finally {
    global.fetch = oldFetch;
    if (oldKey == null) delete process.env.ANTHROPIC_API_KEY; else process.env.ANTHROPIC_API_KEY = oldKey;
    process.env.CHATBOT_LLM = oldOn;
    delete require.cache[require.resolve('../src/services/chatbot/provider')];
  }
});
