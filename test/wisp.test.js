import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import WebSocket from 'ws';

test('Wisp endpoint serves HTTP health and accepts WebSocket upgrades', async t => {
  const port = 30000 + (process.pid % 20000);
  const child = spawn(process.execPath, ['--input-type=module', '-e',
    `import server from './api/wisp.js'; server.listen(${port}, '127.0.0.1');`
  ], { cwd: process.cwd(), stdio: 'ignore' });
  let socket = null;
  t.after(() => {
    if (socket && socket.readyState !== WebSocket.CLOSED) socket.terminate();
    if (!child.killed) child.kill('SIGKILL');
  });

  const base = `http://127.0.0.1:${port}`;
  let health;
  for (let attempt = 0; attempt < 40; attempt++) {
    try {
      health = await fetch(base + '/api/wisp');
      if (health.ok) break;
    } catch (error) {}
    await new Promise(resolve => setTimeout(resolve, 100));
  }
  assert.ok(health?.ok, 'Wisp HTTP health endpoint did not start.');
  assert.deepEqual(await health.json(), { ok: true });

  socket = new WebSocket(base.replace('http:', 'ws:') + '/api/wisp/');
  await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('Wisp WebSocket upgrade timed out.')), 5000);
    socket.once('open', () => { clearTimeout(timer); resolve(); });
    socket.once('error', error => { clearTimeout(timer); reject(error); });
  });
  assert.equal(socket.readyState, WebSocket.OPEN);
});
