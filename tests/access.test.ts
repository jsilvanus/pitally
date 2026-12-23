import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from '../src/server.js';
import { decide, readAccessKeys, readEnforceMode, routeLevel, levelFromAuthorization } from '../src/access.js';

const KEYS = {
  PITALLY_KEY_VIEW: 'key-view',
  PITALLY_KEY_CONTENT_CREATION: 'key-content',
  PITALLY_KEY_OPERATE: 'key-operate',
  PITALLY_KEY_SETUP: 'key-setup',
  PITALLY_KEY_ADMIN: 'key-admin',
};

function appFor(mode: 'off' | 'log' | 'on') {
  const built = createServer({ access: { mode, keys: readAccessKeys(KEYS, 'PITALLY') } });
  const close = async () => { await built.app.close(); await built.manager.destroy(); };
  return Object.assign(built.app, { closeAll: close });
}

const bearer = (key: string) => ({ authorization: `Bearer ${key}` });

test('pitally access: flag, keys, classes', () => {
  assert.equal(readEnforceMode({}, 'PITALLY'), 'off');
  const keys = readAccessKeys(KEYS, 'PITALLY');
  assert.equal(levelFromAuthorization('Bearer key-setup', keys), 'setup');
  assert.equal(routeLevel('POST', '/api/v1/lights/:id/cue'), 'operate');
  assert.equal(routeLevel('POST', '/api/v1/direct/udp'), 'admin');
  assert.equal(decide('POST', '/api/v1/lights', 'Bearer key-operate', keys).status, 403);
});

test('pitally access off: open as before', async (t) => {
  const app = appFor('off');
  t.after(() => app.closeAll());
  assert.equal((await app.inject({ method: 'GET', url: '/api/v1/lights' })).statusCode, 200);
});

test('pitally access log: refused requests are still served', async (t) => {
  const app = appFor('log');
  t.after(() => app.closeAll());
  const res = await app.inject({ method: 'GET', url: '/api/v1/lights' });
  assert.equal(res.statusCode, 200);
});

test('pitally access on: levels enforced, health open', async (t) => {
  const app = appFor('on');
  t.after(() => app.closeAll());
  assert.equal((await app.inject({ method: 'GET', url: '/health' })).statusCode, 200);
  assert.equal((await app.inject({ method: 'GET', url: '/api/v1/lights' })).statusCode, 401);
  assert.equal((await app.inject({ method: 'GET', url: '/api/v1/lights', headers: bearer('key-view') })).statusCode, 200);
  assert.equal((await app.inject({ method: 'POST', url: '/api/v1/lights', headers: bearer('key-operate'), payload: {} })).statusCode, 403);
  assert.equal((await app.inject({ method: 'POST', url: '/api/v1/direct/udp', headers: bearer('key-setup'), payload: {} })).statusCode, 403);
  const ok = await app.inject({ method: 'POST', url: '/api/v1/lights', headers: bearer('key-setup'), payload: {} });
  assert.notEqual(ok.statusCode, 401);
  assert.notEqual(ok.statusCode, 403);
});
