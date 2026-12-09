const test = require('node:test');
const assert = require('node:assert/strict');
const mongoose = require('mongoose');

process.env.JWT_SECRET = 'test-jwt-secret-at-least-32-characters-long';
process.env.NODE_ENV = 'test';
process.env.CHATBOT_LLM = 'off';

const { installFakeModel } = require('./support/fakeCartModels');

function makeStore() { return []; }
function match(row, filter) {
  return Object.keys(filter || {}).every((k) => {
    if (k === '$or') {
      return (filter.$or || []).some((sub) => match(row, sub));
    }
    const cond = filter[k];
    const val = row[k];
    if (cond instanceof RegExp) return cond.test(String(val || ''));
    if (cond && typeof cond === 'object' && !Array.isArray(cond)) {
      if (cond.$ne !== undefined) return String(val) !== String(cond.$ne);
      if (cond.$in) return cond.$in.map(String).includes(String(val));
      if (cond.$gt !== undefined) return Number(val) > Number(cond.$gt);
      if (cond.$regex) { const rx = cond.$regex instanceof RegExp ? cond.$regex : new RegExp(cond.$regex, cond.$options || ''); return rx.test(String(val || '')); }
    }
    if (cond === null) return val == null;
    return String(val) === String(cond);
  });
}

function makeModel(store, name) {
  return {
    _store: store,
    async create(doc) {
      const row = { _id: new mongoose.Types.ObjectId().toString(), createdAt: new Date(), updatedAt: new Date(), ...doc };
      store.push(row);
      return { ...row, save: async function(){ Object.assign(row, this); return this; }, toObject(){ return { ...row }; } };
    },
    find(filter = {}) {
      let rows = store.filter((r) => {
        if (filter.$or) return filter.$or.some((f) => match(r, f)) && Object.keys(filter).filter(k=>k!=='$or').every((k)=>match(r,{[k]:filter[k]}));
        return match(r, filter);
      });
      const q = {
        sort(spec) { const k = Object.keys(spec)[0]; const dir = spec[k]; rows.sort((a,b)=> (new Date(a[k]||0) - new Date(b[k]||0)) * dir); return q; },
        limit(n) { rows = rows.slice(0,n); return q; },
        skip(n) { rows = rows.slice(n); return q; },
        select() { return q; },
        populate() { return q; },
        lean() { return Promise.resolve(rows.map(r=>({ ...r }))); },
        then(res,rej){ return q.lean().then(res,rej); },
        catch(rej){ return q.lean().catch(rej); }
      };
      return q;
    },
    findOne(filter={}) {
      const q = this.find(filter);
      const origLean = q.lean;
      q.lean = () => origLean().then(rows => rows[0] || null);
      q.then = (res,rej)=>q.lean().then(res,rej);
      q.catch = (rej)=>q.lean().catch(rej);
      return q;
    },
    async findById(id) {
      const row = store.find((r) => String(r._id) === String(id));
      if (!row) return null;
      return { ...row, save: async function(){ Object.assign(row, this); return this; }, lean: async()=>({ ...row }) };
    },
    async findOneAndUpdate() { return null; },
    async updateOne(filter, update) {
      const row = store.find((r) => match(r, filter));
      if (row && update.$set) Object.assign(row, update.$set);
      return { modifiedCount: row ? 1 : 0 };
    },
    async countDocuments(filter={}) { return store.filter((r)=>match(r,filter)).length; },
    async aggregate() { return []; },
  };
}

const convStore = makeStore();
const msgStore = makeStore();
const orderStore = makeStore();
const productStore = makeStore();
const userStore = makeStore();

installFakeModel('../../src/model/ChatConversation', makeModel(convStore, 'ChatConversation'));
installFakeModel('../../src/model/ChatMessage', makeModel(msgStore, 'ChatMessage'));
installFakeModel('../../src/model/Order', makeModel(orderStore, 'Order'));
installFakeModel('../../src/model/Products', makeModel(productStore, 'Product'));
installFakeModel('../../src/model/User', makeModel(userStore, 'User'));
installFakeModel('../../src/model/Notification', { async create(){ return {}; }, find(){ return { select(){return this;}, lean(){return Promise.resolve([]);}, sort(){return this;}, limit(){return this;}, then(r,j){return Promise.resolve([]).then(r,j);} }; }, findOne(){ return { select(){return this;}, lean(){return Promise.resolve(null);}, then(r,j){return Promise.resolve(null).then(r,j);} }; }, async countDocuments(){ return 0; }, async findOneAndUpdate(){ return null; }, async updateMany(){ return { modifiedCount:0 }; } });

function reloadChatService() {
  delete require.cache[require.resolve('../src/services/chatService')];
  delete require.cache[require.resolve('../src/services/chatbot/provider')];
  return require('../src/services/chatService');
}

test.beforeEach(() => { convStore.length=0; msgStore.length=0; orderStore.length=0; productStore.length=0; userStore.length=0; process.env.CHATBOT_LLM='off'; });

test('tra cuu don: khach vang lai bi moi dang nhap', async () => {
  const chat = reloadChatService();
  const identity = { userId: null, guestId: 'g1' };
  const res = await chat.handleCustomerMessage({ identity, text: 'tra cứu đơn ORD-20261204-000001' });
  const bot = res.messages.find((m) => m.senderType === 'bot');
  assert.ok(bot);
  assert.match(bot.text, /đăng nhập/);
});

test('tra cuu don: chi tra don cua chinh user', async () => {
  const chat = reloadChatService();
  const userA = new mongoose.Types.ObjectId().toString();
  const userB = new mongoose.Types.ObjectId().toString();
  orderStore.push({ _id: new mongoose.Types.ObjectId().toString(), code: 'ORD-20261204-000001', user: userB, status: 'shipping', paymentMethod: 'cod', paymentStatus: 'unpaid', shipment: { carrier: 'GHN', trackingCode: 'GHN123' } });

  const res = await chat.handleCustomerMessage({ identity: { userId: userA, guestId: '' }, text: 'tra cứu đơn ORD-20261204-000001' });
  const bot = res.messages.find((m) => m.senderType === 'bot');
  assert.match(bot.text, /không tìm thấy/i);

  const res2 = await chat.handleCustomerMessage({ identity: { userId: userB, guestId: '' }, text: 'tra cứu đơn ORD-20261204-000001' });
  const bot2 = res2.messages.find((m) => m.senderType === 'bot');
  assert.match(bot2.text, /Đang giao|Dang giao/);
  assert.match(bot2.text, /GHN123/);
});

test('tim san pham: tra toi da 3 san pham', async () => {
  const chat = reloadChatService();
  for (let i=1;i<=4;i++) {
    productStore.push({ _id: String(i), name: `Áo khoác nam ${i}`, slug: `ao-khoac-nam-${i}`, price: 100000*i, status:'published', isDeleted:false, variants:[{ stock: i===1?0:2, images:[{url:'/img.jpg'}] }] });
  }
  const res = await chat.handleCustomerMessage({ identity: { userId: null, guestId: 'g2' }, text: 'tìm áo khoác nam' });
  const bot = res.messages.find((m) => m.senderType === 'bot');
  assert.ok(bot);
  assert.ok(Array.isArray(bot.meta.products));
  assert.equal(bot.meta.products.length, 3);
  assert.match(bot.text, /Áo khoác nam/);
});

test('handoff trigger: gap nhan vien va tu khoa nhay cam', async () => {
  const chat = reloadChatService();
  const res = await chat.handleCustomerMessage({ identity: { userId: null, guestId: 'g3' }, text: 'Gặp nhân viên' });
  assert.equal(res.handoff, true);
  assert.equal(res.conversation.status, 'waiting_admin');

  const chat2 = reloadChatService();
  const res2 = await chat2.handleCustomerMessage({ identity: { userId: null, guestId: 'g4' }, text: 'tôi muốn khiếu nại lừa đảo' });
  assert.equal(res2.handoff, true);
  assert.equal(res2.conversation.status, 'waiting_admin');
});

test('handoff trigger: bot khong hieu 2 lan lien tiep', async () => {
  const chat = reloadChatService();
  const identity = { userId: null, guestId: 'g5' };
  const r1 = await chat.handleCustomerMessage({ identity, text: 'blabla xyz ???' });
  assert.equal(r1.handoff, false);
  const r2 = await chat.handleCustomerMessage({ identity, text: 'sdkfjhsdkfj ???' });
  assert.equal(r2.handoff, false);
  assert.equal(r2.conversation.status, 'bot');
});

test('may trang thai: assign/release/close va reply staff tu tiep nhan', async () => {
  const chat = reloadChatService();
  const identity = { userId: null, guestId: 'g6' };
  await chat.handleCustomerMessage({ identity, text: 'Gặp nhân viên' });
  const convo = convStore[0];
  assert.equal(convo.status, 'waiting_admin');

  const staff = { _id: new mongoose.Types.ObjectId().toString(), name: 'NV A' };
  const assigned = await chat.assignConversation(convo._id, staff._id);
  assert.equal(assigned.status, 'admin_active');

  const replied = await chat.staffReply({ conversationId: convo._id, staffUser: staff, text: 'Shop hỗ trợ bạn đây.' });
  assert.equal(replied.conversation.status, 'admin_active');

  const released = await chat.releaseConversation(convo._id);
  assert.equal(released.status, 'bot');

  const closed = await chat.closeConversation(convo._id);
  assert.equal(closed.status, 'closed');
});

test('gioi han tan suat: qua 20 tin/phut bi chan', async () => {
  const chat = reloadChatService();
  chat._rateBuckets.clear();
  const identity = { userId: null, guestId: 'g7' };
  for (let i=0;i<20;i++) {
    await chat.handleCustomerMessage({ identity, text: 'xin chào ' + i });
  }
  await assert.rejects(() => chat.handleCustomerMessage({ identity, text: 'tin thứ 21' }), (err) => err && err.statusCode === 429);
});

test('admin: dem so hoi thoai cho nhan vien dang cho qua bot', async () => {
  const chat = reloadChatService();
  assert.equal(await chat.countWaitingAdmin(), 0);
  convStore.push({ _id: new mongoose.Types.ObjectId().toString(), customer: null, guestId: 'g8', status: 'waiting_admin', unreadByStaff: 1, botMuted: true, assignedTo: null, lastMessageAt: new Date(), lastMessagePreview: 'xin chao', createdAt: new Date(), updatedAt: new Date() });
  assert.equal(await chat.countWaitingAdmin(), 1);
  convStore.push({ _id: new mongoose.Types.ObjectId().toString(), customer: null, guestId: 'g8b', status: 'admin_active', unreadByStaff: 0, botMuted: true, assignedTo: new mongoose.Types.ObjectId().toString(), lastMessageAt: new Date(), lastMessagePreview: 'cam on', createdAt: new Date(), updatedAt: new Date() });
  assert.equal(await chat.countWaitingAdmin(), 1);
});

test('admin: loc hon thoai "chua doc" theo so tin chua doc cua nhan vien', async () => {
  const chat = reloadChatService();
  convStore.push({ _id: new mongoose.Types.ObjectId().toString(), customer: null, guestId: 'g9', status: 'bot', unreadByStaff: 0, botMuted: false, assignedTo: null, lastMessageAt: new Date(), lastMessagePreview: 'xin chao', createdAt: new Date(), updatedAt: new Date() });
  convStore.push({ _id: new mongoose.Types.ObjectId().toString(), customer: null, guestId: 'g10', status: 'admin_active', unreadByStaff: 2, botMuted: true, assignedTo: new mongoose.Types.ObjectId().toString(), lastMessageAt: new Date(), lastMessagePreview: 'khach hoi', createdAt: new Date(), updatedAt: new Date() });
  convStore.push({ _id: new mongoose.Types.ObjectId().toString(), customer: null, guestId: 'g11', status: 'closed', unreadByStaff: 0, botMuted: false, assignedTo: null, lastMessageAt: new Date(), lastMessagePreview: 'da đóng', createdAt: new Date(), updatedAt: new Date() });

  const unreadData = await chat.listConversations({ status: 'unread', q: '' });
  assert.equal(unreadData.items.length, 1);
  assert.equal(String(unreadData.items[0].id), String(convStore[1]._id));

  const allData = await chat.listConversations({ status: '', q: '' });
  assert.equal(allData.items.length, 3);
});

test('admin: tim kiem hon thoai theo ten/email khach', async () => {
  const chat = reloadChatService();
  userStore.push({ _id: new mongoose.Types.ObjectId().toString(), name: 'Nguyen Thi An', email: 'an.nguyen@example.com', phone: '0900000001' });
  convStore.push({ _id: new mongoose.Types.ObjectId().toString(), customer: userStore[0]._id, guestId: '', status: 'bot', unreadByStaff: 0, botMuted: false, assignedTo: null, lastMessageAt: new Date(), lastMessagePreview: 'xin chao', createdAt: new Date(), updatedAt: new Date() });
  convStore.push({ _id: new mongoose.Types.ObjectId().toString(), customer: null, guestId: 'g12', status: 'bot', unreadByStaff: 0, botMuted: false, assignedTo: null, lastMessageAt: new Date(), lastMessagePreview: 'xin chao khac', createdAt: new Date(), updatedAt: new Date() });

  const found = await chat.listConversations({ status: '', q: 'nguyen' });
  assert.equal(found.items.length, 1);
  const foundId = String(found.items[0].id);
  assert.equal(foundId, String(convStore[0]._id));
});
