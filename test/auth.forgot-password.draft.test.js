const test = require('node:test');
const assert = require('node:assert/strict');

/**
 * P9 task 3: bản nháp biểu mẫu không được lưu mật khẩu/token.
 * Test chạy form-draft.js thật trong một DOM tối giản để kiểm tra dữ liệu
 * thực sự ghi xuống storage.
 */

const createStorage = () => {
  const data = new Map();
  return {
    get length() {
      return data.size;
    },
    key(index) {
      return Array.from(data.keys())[index] || null;
    },
    getItem(key) {
      return data.has(key) ? data.get(key) : null;
    },
    setItem(key, value) {
      data.set(key, String(value));
    },
    removeItem(key) {
      data.delete(key);
    },
  };
};

const storage = createStorage();

global.window = {
  localStorage: storage,
  sessionStorage: storage,
  document: {
    readyState: 'complete',
    hidden: false,
    body: { getAttribute: () => '' },
    querySelectorAll: () => [],
    querySelector: () => null,
    addEventListener: () => {},
  },
  location: { pathname: '/reset-password' },
  addEventListener: () => {},
  setTimeout,
  clearTimeout,
  Event: class {
    constructor(type, options) {
      this.type = type;
      this.bubbles = Boolean(options && options.bubbles);
    }
  },
};

require('../src/public/js/form-draft.js');

const FormDraft = global.window.FormDraft;

const field = (name, type, value, extra = {}) => ({
  name,
  type,
  value,
  dataset: extra.dataset || {},
  closest: () => null,
  getAttribute: (attr) => (extra.attributes && extra.attributes[attr]) || null,
  dispatchEvent: () => {},
  addEventListener: () => {},
});

const makeForm = (elements, dataset) => ({
  id: 'p9Form',
  method: 'post',
  dataset,
  elements,
  addEventListener: () => {},
  querySelector: () => null,
  getAttribute: () => null,
});

test('P9-D1: field mật khẩu, token, xác nhận mật khẩu đều bị coi là nhạy cảm', () => {
  assert.equal(FormDraft.isSensitiveElement(field('newPassword', 'password', 'Secret123')), true);
  assert.equal(FormDraft.isSensitiveElement(field('confirmPassword', 'password', 'Secret123')), true);
  assert.equal(FormDraft.isSensitiveElement(field('token', 'hidden', 'a'.repeat(64))), true);
  assert.equal(
    FormDraft.isSensitiveElement(field('resetToken', 'text', 'a'.repeat(64), { dataset: { noDraft: '' } })),
    true,
  );
  assert.equal(FormDraft.isSensitiveElement(field('email', 'email', 'user@example.com')), false);
});

test('P9-D2: form reset có data-draft="off" thì không được attach', () => {
  const form = makeForm([field('newPassword', 'password', 'Secret123')], { draft: 'off' });
  assert.equal(FormDraft.attachForm(form), null);
});

test('P9-D3: form quên mật khẩu tắt draft nên không lưu email/SĐT/mật khẩu', () => {
  const form = makeForm(
    [
      field('email', 'email', 'user@example.com'),
      field('phone', 'tel', '0912345678'),
      field('newPassword', 'password', 'Secret123'),
      field('confirmPassword', 'password', 'Secret123'),
    ],
    { draft: 'off' },
  );

  assert.equal(FormDraft.attachForm(form), null);
  assert.equal(storage.length, 0);
});

test('P9-D4: dù form còn field thường, mật khẩu và token vẫn không vào nháp', () => {
  const form = makeForm(
    [
      field('email', 'email', 'user@example.com'),
      field('newPassword', 'password', 'Secret123'),
      field('confirmPassword', 'password', 'Secret123'),
      field('token', 'hidden', 'b'.repeat(64), { dataset: { noDraft: '' } }),
    ],
    { draftKey: 'generic-p9', draftSilent: '1' },
  );

  const api = FormDraft.attachForm(form);
  assert.ok(api);
  api.persist();

  const raw = storage.getItem(api.key);
  assert.ok(raw);
  const saved = JSON.parse(raw);

  assert.deepEqual(Object.keys(saved.data), ['email']);
  assert.equal(raw.includes('Secret123'), false);
  assert.equal(raw.includes('b'.repeat(64)), false);
});
