const test = require('node:test');
const assert = require('node:assert/strict');
const { Types } = require('mongoose');

process.env.JWT_SECRET = 'test-jwt-secret-at-least-32-characters-long';
process.env.NODE_ENV = 'test';

const { createFakeUserModel, installFakeUserModel } = require('./support/fakeUserModel');
const { installFakeModel } = require('./support/fakeCartModels');

const fakeUserModel = createFakeUserModel();
installFakeUserModel(fakeUserModel);

const stores = { notification: [], cart: [], phone: [], conversation: [], message: [], order: [] };

function match(row, filter = {}) {
  return Object.keys(filter).every((key) => {
    const cond = filter[key];
    const val = row[key];
    if (cond && typeof cond === 'object' && !Array.isArray(cond)) {
      if (cond.$in) return cond.$in.some((id) => String(id) === String(val));
      if (cond.$ne !== undefined) return String(val) !== String(cond.$ne);
    }
    return String(val) === String(cond);
  });
}

function makeModel(store) {
  return {
    async deleteMany(filter = {}) {
      let count = 0;
      for (let i = store.length - 1; i >= 0; i -= 1) {
        if (match(store[i], filter)) { store.splice(i, 1); count += 1; }
      }
      return { deletedCount: count };
    },
    find(filter = {}) {
      const rows = store.filter((row) => match(row, filter));
      return { select() { return this; }, lean() { return Promise.resolve(rows); } };
    },
  };
}

installFakeModel('../../src/model/Notification', makeModel(stores.notification));
installFakeModel('../../src/model/Cart', makeModel(stores.cart));
installFakeModel('../../src/model/PhoneVerification', makeModel(stores.phone));
installFakeModel('../../src/model/ChatConversation', makeModel(stores.conversation));
installFakeModel('../../src/model/ChatMessage', makeModel(stores.message));
installFakeModel('../../src/model/Order', makeModel(stores.order));

const adminUserService = require('../src/services/adminUserService');

const PASSWORD_HASH = '$2a$10$abcdefghijklmnopqrstuv';
let counter = 0;
const seedUser = (overrides = {}) => {
  counter += 1;
  return fakeUserModel.create({
    _id: new Types.ObjectId().toString(),
    name: `Nguoi Dung ${counter}`,
    email: `purge-${counter}@example.com`,
    password: PASSWORD_HASH,
    role: 'customer',
    status: 'active',
    isDeleted: false,
    ...overrides,
  });
};

test.beforeEach(() => {
  fakeUserModel.users.length = 0;
  Object.keys(stores).forEach((key) => { stores[key].length = 0; });
});

test('P8-2: xoa mem roi xoa vinh vien thanh cong, don du lieu ca nhan, giu don hang', async () => {
  const actor = await seedUser({ role: 'admin' });
  const target = await seedUser({ role: 'customer', isDeleted: true, status: 'blocked' });

  stores.notification.push({ user: target._id });
  stores.cart.push({ user: target._id });
  stores.phone.push({ user: target._id });
  const convoId = new Types.ObjectId();
  stores.conversation.push({ _id: convoId, customer: target._id });
  stores.message.push({ conversation: convoId, text: 'hello' });
  stores.order.push({ code: 'ORD-20260101-AAAAAA', user: target._id });

  const result = await adminUserService.permanentDeleteUser({ targetUserId: target._id, actor });

  assert.equal(result.purged, true);
  assert.equal(result.cleanup.notifications, 1);
  assert.equal(result.cleanup.carts, 1);
  assert.equal(result.cleanup.phoneVerifications, 1);
  assert.equal(result.cleanup.chatConversations, 1);
  assert.equal(result.cleanup.chatMessages, 1);
  assert.equal(fakeUserModel.users.some((u) => String(u._id) === String(target._id)), false);
  assert.equal(stores.order.length, 1, 'don hang duoc giu lai');
});

test('P8-2: chan xoa vinh vien tai khoan chua xoa mem', async () => {
  const actor = await seedUser({ role: 'admin' });
  const target = await seedUser({ role: 'customer' });

  await assert.rejects(
    () => adminUserService.permanentDeleteUser({ targetUserId: target._id, actor }),
    (err) => err && err.statusCode === 400,
  );
  assert.equal(fakeUserModel.users.some((u) => String(u._id) === String(target._id)), true);
});

test('P8-2: chan tu xoa vinh vien chinh minh', async () => {
  const admin = await seedUser({ role: 'admin' });

  await assert.rejects(
    () => adminUserService.permanentDeleteUser({ targetUserId: admin._id, actor: admin }),
    (err) => err && err.statusCode === 403,
  );
});

test('P8-2: chan xoa vinh vien quan tri vien cuoi cung', async () => {
  const actor = await seedUser({ role: 'admin' });
  const target = await seedUser({ role: 'admin', isDeleted: true, status: 'blocked' });
  for (let i = fakeUserModel.users.length - 1; i >= 0; i -= 1) {
    if (String(fakeUserModel.users[i]._id) !== String(target._id)) fakeUserModel.users.splice(i, 1);
  }

  await assert.rejects(
    () => adminUserService.permanentDeleteUser({ targetUserId: target._id, actor }),
    (err) => err && err.statusCode === 409,
  );
});
