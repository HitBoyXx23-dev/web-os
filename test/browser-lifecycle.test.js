import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const [browser, wm] = await Promise.all([
  readFile(new URL('../public/js/browser.js', import.meta.url), 'utf8'),
  readFile(new URL('../public/js/wm.js', import.meta.url), 'utf8'),
]);

test('browser releases the selected page when its window is minimized', () => {
  assert.match(browser, /win\.onMinimize = \(\) => \{ if \(cur\) \{ pauseTabWork\(cur\); suspendTab\(cur, true\); \} \};/);
  assert.match(wm, /w\.onMinimize\?\.\(\)/);
  assert.match(browser, /const suspendTab = \(t, force = false\)/);
});

test('restoring a minimized browser resumes a suspended tab', () => {
  assert.match(wm, /if \\(wasMinimized\\) \\{[\\s\\S]*?w\\.onRestore\\?\\.\\(\\)/);
  assert.match(browser, /win\.onRestore = \(\) => \{ if \(cur\?\.suspended\) resumeTab\(cur\); \};/);
  assert.match(browser, /const resumeTab = t =>/);
});

test('browser suspends pages when the containing browser tab is backgrounded', () => {
  assert.match(browser, /document\.addEventListener\('visibilitychange', onDocumentVisibility\)/);
  assert.match(browser, /document\.removeEventListener\('visibilitychange', onDocumentVisibility\)/);
});

test('YouTube media sources are detached when a tab is suspended', () => {
  assert.match(browser, /media\.removeAttribute\('src'\); media\.load\(\)/);
  assert.match(browser, /t\.ytCtl\?\.abort\(\); t\.ytCtl = null;/);
});
