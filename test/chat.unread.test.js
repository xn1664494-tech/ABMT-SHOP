const test = require('node:test');
const assert = require('node:assert/strict');
const mongoose = require('mongoose');

process.env.JWT_SECRET = 'test-jwt-secret-at-least-32-characters-long';
process.env.NODE_ENV = 'test';
process.env.CHATBOT_LLM = 'off';

const { installFakeModel } = require('./support/fakeCartModels');

const thenable = (value) => ({
  select() { return this; },
  sort() { return this; },
  limit() { return this; },
  populate() { return this; },
  lean() { return Promise.resolve(value); },
  then(resolve, reject) { return Promise.resolve(value).then(resolve, reject); },
  catch(reject) { return Promise.resolve(value).catch(reject); },
});

const convStore = [];
const msgStore = [];
const notifStore = [];

const fakeChatConversation = {
  async create(doc) {
    const row = { _id: new mongoose.Types.ObjectId().toString(), createdAt: new Date(), ...doc };
    convStore.push(row);
    return row;
  },
  findOne(filter = {}) {
    const row = convStore.find((r) => Object.keys(filter).every((k) => String(r[k]) === String(filter[k]))) || null;
    return thenable(row);
  },
  findById(id) {
    const row = convStore.find((r) => String(r._id) === String(id)) || null;
    if (!row) return Promise.resolve(null);
    return Promise.resolve({ ...row, save: async function () { Object.assign(row, this); return this; } });
  },
  async updateOne(filter, update) {
    const row = convStore.find((r) => String(r._id) === String(filter._id));
    if (!row) return { modifiedCount: 0 };
    Object.assign(row, update.$set || {});
    return { modifiedCount: 1 };
  },
};

const fakeChatMessage = {
  async create(doc) {
    const row = { _id: new mongoose.Types.ObjectId().toString(), createdAt: new Date(), ...doc };
    msgStore.push(row);
    return row;
  },
  find() {
    return thenable([]);
  },
};

function matches(row, filter) {
  return Object.keys(filter).every((key) => {
    const cond = filter[key];
    const val = row[key];
    if (cond && typeof cond === 'object' && !(cond instanceof Date)) {
      if (cond.$regex) {
        const rx = cond.$regex instanceof RegExp ? cond.$regex : new RegExp(cond.$regex, cond.$options || '');
        return rx.test(String(val || ''));
      }
      if (cond.$ne !== undefined) return String(val) !== String(cond.$ne);
    }
    if (cond === null) return val == null;
    return String(val) === String(cond);
  });
}

const fakeNotification = {
  async create(doc) {
    const row = { _id: new mongoose.Types.ObjectId().toString(), createdAt: new Date(), readAt: null, ...doc };
    notifStore.push(row);
    return row;
  },
  findOne() { return thenable(null); },
  async countDocuments(filter = {}) {
    return notifStore.filter((r) => matches(r, filter)).length;
  },
  async updateMany(filter = {}, update = {}) {
    let count = 0;
    notifStore.forEach((r) => {
      if (matches(r, filter)) {
        Object.assign(r, update.$set || {});
        count += 1;
      }
    });
    return { modifiedCount: count };
  },
};

installFakeModel('../../src/model/ChatConversation', fakeChatConversation);
installFakeModel('../../src/model/ChatMessage', fakeChatMessage);
installFakeModel('../../src/model/Notification', fakeNotification);
installFakeModel('../../src/model/Order', {});
installFakeModel('../../src/model/Products', {});
installFakeModel('../../src/model/User', {});

const chatService = require('../src/services/chatService');
const notificationService = require('../src/services/notificationService');

test.beforeEach(() => {
  convStore.length = 0;
  msgStore.length = 0;
  notifStore.length = 0;
});

test('V1: admin tra loi tang so chua doc dung user, mo chat ve 0, user khac khong anh huong', async () => {
  const customer = new mongoose.Types.ObjectId().toString();
  const other = new mongoose.Types.ObjectId().toString();
  const staff = { _id: new mongoose.Types.ObjectId().toString(), name: 'NV A' };
  const convo = await fakeChatConversation.create({
    customer,
    guestId: '',
    status: 'admin_active',
    assignedTo: staff._id,
    unreadByStaff: 0,
    unreadByCustomer: 0,
  });

  await chatService.staffReply({ conversationId: convo._id, staffUser: staff, text: 'Shop tra loi lan 1' });
  await chatService.staffReply({ conversationId: convo._id, staffUser: staff, text: 'Shop tra loi lan 2' });

  assert.equal(await notificationService.countUnread(customer), 2, 'hai lan tra loi = 2 thong bao chua doc');
  assert.equal(await notificationService.countUnread(other), 0, 'user khac khong bi anh huong');

  await chatService.markReadByCustomer(convo._id, customer);
  assert.equal(await notificationService.countUnread(customer), 0, 'mo chat thi ve 0');
  assert.equal(await notificationService.countUnread(other), 0);
});
