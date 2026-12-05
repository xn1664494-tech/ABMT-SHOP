'use strict';

// T7-1-2: kiem tra middleware loai bo toan tu NoSQL ($ne, $gt, $where...) va
// key chua dau cham. Khong phu thuoc DB.

const test = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
const request = require('supertest');

const nosqlSanitize = require('../src/middleware/nosqlSanitize');

const runMiddleware = (req) => {
  let called = false;
  nosqlSanitize(req, {}, () => {
    called = true;
  });
  assert.equal(called, true, 'middleware phai goi next()');
  return req;
};

test('T7-1-2: loai bo toan tu $ va key chua dau cham trong body', () => {
  const req = {
    body: {
      email: 'a@example.com',
      $where: 'this.password',
      'profile.name': 'x',
      nested: { $ne: null, keep: 1 },
      list: [{ $gt: 1, ok: true }],
    },
  };

  runMiddleware(req);

  assert.deepEqual(req.body, {
    email: 'a@example.com',
    nested: { keep: 1 },
    list: [{ ok: true }],
  });
});

test('T7-1-2: loai bo toan tu trong query (Express 5 getter read-only)', () => {
  const req = {
    query: { q: 'ao', $where: '1', 'a.b': 2, page: '1' },
  };

  runMiddleware(req);

  assert.deepEqual(req.query, { q: 'ao', page: '1' });
});

test('T7-1-2: lam sach params va validatedQuery, giu du lieu hop le', () => {
  const req = {
    body: { name: 'Ao thun' },
    params: { id: 'abc', $bad: 'x' },
    validatedQuery: { q: 'ao', $gt: 1 },
  };

  runMiddleware(req);

  assert.deepEqual(req.body, { name: 'Ao thun' });
  assert.deepEqual(req.params, { id: 'abc' });
  assert.deepEqual(req.validatedQuery, { q: 'ao' });
});

test('T7-1-2: khong loi khi body/params/query undefined', () => {
  assert.doesNotThrow(() => runMiddleware({}));
});

test('T7-1-2: request that qua Express loai bo operator trong body', async () => {
  const app = express();
  app.use(express.json());
  app.use(nosqlSanitize);
  app.post('/probe', (req, res) => res.json({ body: req.body }));

  const res = await request(app)
    .post('/probe')
    .send({ email: { $ne: null }, ok: 1 });

  assert.equal(res.status, 200);
  // $ne bị xóa -> còn object rỗng (không match tất cả), an toàn hơn xóa cả key email.
  assert.deepEqual(res.body.body, { email: {}, ok: 1 });
});
