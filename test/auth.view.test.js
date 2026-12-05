const test = require('node:test');
const assert = require('node:assert/strict');

process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = 'test-jwt-secret-at-least-32-characters-long';

const { installFakeModel } = require('./support/fakeCartModels');

const emptyQuery = () => ({
  select() {
    return this;
  },
  sort() {
    return this;
  },
  limit() {
    return this;
  },
  lean() {
    return Promise.resolve([]);
  },
  then(resolve, reject) {
    return Promise.resolve([]).then(resolve, reject);
  },
  catch(reject) {
    return Promise.resolve([]).catch(reject);
  },
});

installFakeModel('../../src/model/Category', {
  find() {
    return emptyQuery();
  },
  findOne() {
    return emptyQuery();
  },
});

const request = require('supertest');
const app = require('../src/app');

test('T3-4-1 view: /login render form va an khoi loi khi khong co loi', async () => {
  const res = await request(app).get('/login');

  assert.equal(res.status, 200);
  assert.match(res.text, /id="loginForm"/);
  assert.match(res.text, /name="email"/);
  assert.match(res.text, /name="password"/);
  assert.match(res.text, /id="loginError"[^>]*hidden/);
});

test('T3-4-1 view: /login hien thi loi tu query va escape HTML', async () => {
  const res = await request(app)
    .get('/login')
    .query({ error: '<script>alert(1)</script>', email: 'user@example.com' });

  assert.equal(res.status, 200);
  assert.doesNotMatch(res.text, /<script>alert\(1\)<\/script>/);
  assert.match(res.text, /&lt;script&gt;alert\(1\)&lt;\/script&gt;/);
  assert.doesNotMatch(res.text, /id="loginError"[^>]*hidden/);
  assert.match(res.text, /id="loginEmail"[^>]*value="user@example.com"/);
});

test('T3-4-1 view: /login giu next an toan va loai next nguy hiem', async () => {
  const safe = await request(app).get('/login').query({ next: '/profile' });
  assert.match(safe.text, /name="next" value="\/profile"/);

  const unsafe = await request(app).get('/login').query({ next: '//evil.example' });
  assert.match(unsafe.text, /name="next" value=""/);
  assert.doesNotMatch(unsafe.text, /evil\.example/);
});

test('T3-4-1 view: /register render day du truong va khoi loi', async () => {
  const res = await request(app).get('/register');

  assert.equal(res.status, 200);
  assert.match(res.text, /id="registerForm"/);
  assert.match(res.text, /name="name"/);
  assert.match(res.text, /name="email"/);
  assert.match(res.text, /name="password"/);
  assert.match(res.text, /name="confirmPassword"/);
  assert.match(res.text, /id="registerError"/);
});
