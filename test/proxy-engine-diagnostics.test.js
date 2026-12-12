import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const browser = await readFile(new URL('../public/js/browser.js', import.meta.url), 'utf8');

test('proxy diagnostics exercise both real page-engine routes', () => {
  assert.match(browser, /await Promise\.all\(\['hitboy', 'scramjet'\]/);
  assert.match(browser, /WebProxy\.encode\(url, engine\)/);
  assert.match(browser, /fetch\(route, \{ signal: ctl\.signal, headers: \{ accept: 'text\/html' \} \}\)/);
});

test('proxy diagnostics cover Discord, YouTube and Spotify in both engines', () => {
  const start = browser.indexOf('await Promise.all([\'hitboy\', \'scramjet\']');
  const end = browser.indexOf('const client = new BareMux.BareClient', start);
  const diagnostics = browser.slice(start, end);
  for (const host of ['discord.com', 'www.youtube.com', 'open.spotify.com']) assert.ok(diagnostics.includes(host), host);
  assert.match(browser, /\['Spotify', 'https:\/\/open\.spotify\.com\/'\]/);
});

test('engine diagnostic requests have a bounded timeout and report engine-specific failures', () => {
  assert.match(browser, /setTimeout\(\(\) => ctl\.abort\(\), 12000\)/);
  assert.match(browser, /finally \{ clearTimeout\(timer\); \}/);
  assert.match(browser, /\$\{engineName\(engine\)\} · \$\{name\}/);
});

test('GTA V and WebPorts are probed through both page engines', () => {
  for (const host of ['gta5-87g.pages.dev', 'playgta5.com', 'www.inxanitylabs.com', 'wasm.rip']) assert.ok(browser.includes(host), host);
  assert.match(browser, /await Promise\.all\(\['hitboy', 'scramjet'\]/);
});
