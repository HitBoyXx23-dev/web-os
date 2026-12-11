import test from 'node:test';
import assert from 'node:assert/strict';
import WebSocket from 'ws';
import wispServer from '../api/wisp.js';

test('Wisp endpoint serves HTTP health and accepts WebSocket upgrades', async t => {
  await new Promise((resolve, reject) => {
    wispServer.once('error', reject);
    wispServer.listen(0, '127.0.0.1', resolve);
  });
  t.after(async () => {
    if (!wispServer.listening) return;
    await new Promise(resolve => wispServer.close(resolve));
  });

  const address = wispServer.address();
  const base = `http://127.0.0.1:${address.port}`;
  const health = await fetch(base + '/api/wisp');
  assert.equal(health.status, 200);
  assert.deepEqual(await health.json(), { ok: true });

  const socket = new WebSocket(base.replace('http:', 'ws:') + '/api/wisp/');
  t.after(() => { if (socket.readyState === WebSocket.OPEN || socket.readyState === WebSocket.CONNECTING) socket.close(); });
  await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('Wisp WebSocket upgrade timed out.')), 5000);
    socket.once('open', () => { clearTimeout(timer); resolve(); });
    socket.once('error', error => { clearTimeout(timer); reject(error); });
  });
  assert.equal(socket.readyState, WebSocket.OPEN);
});
