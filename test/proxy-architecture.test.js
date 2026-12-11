import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const [index, browser, sw, ai, css, os] = await Promise.all([
  readFile(new URL('../public/index.html', import.meta.url), 'utf8'),
  readFile(new URL('../public/js/browser.js', import.meta.url), 'utf8'),
  readFile(new URL('../public/sw.js', import.meta.url), 'utf8'),
  readFile(new URL('../public/js/ai.js', import.meta.url), 'utf8'),
  readFile(new URL('../public/css/os.css', import.meta.url), 'utf8'),
  readFile(new URL('../public/js/os.js', import.meta.url), 'utf8'),
]);

test('HitBoy Proxy and Scramjet remain distinct active engines', () => {
  assert.match(browser, /ENGINES: \{ hitboy: 'HitBoy Proxy', scramjet: 'Scramjet' \}/);
  assert.match(browser, /HitBoyProxy\.encode\(url, BASE\)/);
  assert.match(browser, /this\._sj\.encodeUrl\(url\)/);
  assert.match(sw, /HitBoyProxy\.targetOf\(event\.request\.url, BASE\)/);
  assert.match(sw, /scramjet\.route\(event\)/);
});

test('Ultraviolet is not loaded or routed by the active OS', () => {
  assert.doesNotMatch(index, /uv\\/(?:uv\\.bundle|uv\\.config|uv\\.sw)/);
  assert.doesNotMatch(sw, /UVServiceWorker|__uv\\$config|uv\\.route|uv\\/uv\\.bundle/);
  assert.doesNotMatch(browser, /__uv\\$config|eng === 'uv'/);
});

test('HitBoy keeps its BareMux connection alive', () => {
  assert.match(browser, /_connection: null/);
  assert.match(browser, /this\._connection \|\| \(this\._connection = new BareMux\.BareMuxConnection/);
});

test('Assistant redesign is loaded with a cache-busted URL and registered as an app', () => {
  assert.match(index, /js\/ai\.js\?v=assistant-redesign-3/);
  assert.match(index, /css\/os\.css\?v=assistant-redesign-3/);
  assert.match(ai, /APPS\.assistant = ALL_APPS\.assistant/);
  assert.match(css, /\.ai-shell/);
  assert.match(os, /const DEFAULT_DOCK = \['assistant'/);
});
