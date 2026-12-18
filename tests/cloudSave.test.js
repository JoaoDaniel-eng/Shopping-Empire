import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { compareSaves, normalizeCode } from '../src/systems/cloudSave.js';

process.env.PORT = '0';
const { createAppServer } = await import('../server/index.js');
const server = createAppServer();
let base;
before(async () => {
  await new Promise((resolve) => server.listen(0, resolve));
  base = `http://127.0.0.1:${server.address().port}`;
});
after(() => server.close());

test('normalizeCode aceita com/sem hífen e rejeita incompleto', () => {
  assert.equal(normalizeCode('abcd-efgh-jklm'), 'ABCD-EFGH-JKLM');
  assert.equal(normalizeCode('abcdefghjklm'), 'ABCD-EFGH-JKLM');
  assert.equal(normalizeCode('abc'), null);
});

test('compareSaves nunca decide pelo jogador', () => {
  assert.equal(compareSaves(1000, null), 'sem-nuvem');
  assert.equal(compareSaves(1000, { clientUpdatedAt: 999999 }), 'nuvem-mais-nova');
  assert.equal(compareSaves(999999, { clientUpdatedAt: 1000 }), 'local-mais-novo');
  assert.equal(compareSaves(100000, { clientUpdatedAt: 101000 }), 'iguais');
});

test('fluxo completo: registrar, enviar, baixar, apagar', async () => {
  const reg = await fetch(`${base}/api/cloud/register`, { method: 'POST' });
  assert.equal(reg.status, 201);
  const { code } = await reg.json();
  assert.match(code, /^[A-Z0-9]{4}-[A-Z0-9]{4}-[A-Z0-9]{4}$/);

  const missing = await fetch(`${base}/api/cloud/save`, { headers: { 'x-player-code': code } });
  assert.equal(missing.status, 404);

  const save = { version: 20, money: 12345, updatedAt: 1700000000000 };
  const put = await fetch(`${base}/api/cloud/save`, {
    method: 'PUT',
    headers: { 'x-player-code': code, 'Content-Type': 'application/json' },
    body: JSON.stringify({ save, clientUpdatedAt: save.updatedAt }),
  });
  assert.equal(put.status, 200);

  const got = await fetch(`${base}/api/cloud/save`, { headers: { 'x-player-code': code } });
  assert.equal(got.status, 200);
  const record = await got.json();
  assert.equal(record.save.money, 12345);
  assert.equal(record.saveVersion, 20);
  assert.equal(record.clientUpdatedAt, 1700000000000);

  const del = await fetch(`${base}/api/cloud/save`, {
    method: 'DELETE', headers: { 'x-player-code': code },
  });
  assert.equal((await del.json()).removed, true);
  const gone = await fetch(`${base}/api/cloud/save`, { headers: { 'x-player-code': code } });
  assert.equal(gone.status, 404);
});

test('validação: código inválido, save inválido e health', async () => {
  const badCode = await fetch(`${base}/api/cloud/save`, { headers: { 'x-player-code': 'x' } });
  assert.equal(badCode.status, 400);

  const reg = await (await fetch(`${base}/api/cloud/register`, { method: 'POST' })).json();
  const badSave = await fetch(`${base}/api/cloud/save`, {
    method: 'PUT',
    headers: { 'x-player-code': reg.code, 'Content-Type': 'application/json' },
    body: JSON.stringify({ save: { version: 'dezoito' }, clientUpdatedAt: 1 }),
  });
  assert.equal(badSave.status, 400);

  const health = await (await fetch(`${base}/health`)).json();
  assert.equal(health.ok, true);
  assert.equal(health.service, 'shopping-empire');
});
