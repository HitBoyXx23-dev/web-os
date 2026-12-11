import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import WebSocket from 'ws';

test('Wisp endpoint serves HTTP health and accepts WebSocket upgrades', async t => {
  const child = spawn(process.execPath, ['--input-type=module', '-e',
    "import server from './api/wisp.js'; server.listen(0, '127.0.0.1', () => process.stdout.write(String(server.address().port) + '\\n'));"
  ], { cwd: process.cwd(), stdio: ['ignore', 'pipe', 'ignore'] });
  let socket = null;
  t.after(() => {
    if (socket && socket.readyState !== WebSocket.CLOSED) socket.terminate();
    if (!child.killed) child.kill('SIGKILL');
  });

  const port = await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('Wisp server did not report its ephemeral port.')), 5000);
    child.once('error', error => { clearTimeout(timer); reject(error); });
    child.once('exit', code => {
      clearTimeout(timer);
      reject(new Error('Wisp server exited before startup (code ' + code + ').'));
    });
    child.stdout.once('data', chunk => {
      clearTimeout(timer);
      const value = Number(chunk.toString().trim());
      if (Number.isInteger(value) && value > 0) resolve(value);
      else reject(new Error('Wisp server returned an invalid port.'));
    });
  });

  const base = 'http://127.0.0.1:' + port;
  const health = await fetch(base + '/api/wisp');
  assert.equal(health.status, 200);
  assert.deepEqual(await health.json(), { ok: true });

  socket = new WebSocket(base.replace('http:', 'ws:') + '/api/wisp/');
  await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('Wisp WebSocket upgrade timed out.')), 5000);
    socket.once('open', () => { clearTimeout(timer); resolve(); });
    socket.once('error', error => { clearTimeout(timer); reject(error); });
  });
  assert.equal(socket.readyState, WebSocket.OPEN);
});
