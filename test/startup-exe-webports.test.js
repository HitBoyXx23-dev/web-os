import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const [users, os, sw, index, css, catalog, webports, runners] = await Promise.all([
  readFile(new URL('../public/js/users.js', import.meta.url), 'utf8'),
  readFile(new URL('../public/js/os.js', import.meta.url), 'utf8'),
  readFile(new URL('../public/sw.js', import.meta.url), 'utf8'),
  readFile(new URL('../public/index.html', import.meta.url), 'utf8'),
  readFile(new URL('../public/css/os.css', import.meta.url), 'utf8'),
  readFile(new URL('../public/js/catalog.js', import.meta.url), 'utf8'),
  readFile(new URL('../data/game-url-lists/webports.json', import.meta.url), 'utf8'),
  readFile(new URL('../public/js/runners.js', import.meta.url), 'utf8'),
]);

test('existing local accounts go straight to their lock screen, not the boot menu', () => {
  assert.match(users, /const users = Users\.list\(\);[\s\S]*?if \(users\.length\) \{[\s\S]*?Greeter\.show\(preferred\.user\)/);
  assert.match(users, /No local account: always show the boot menu/);
});

test('desktop login has a short entrance animation with reduced-motion support', () => {
  assert.match(os, /classList\.add\('desktop-enter'\)/);
  assert.match(css, /@keyframes hitboy-desktop-enter/);
  assert.match(css, /prefers-reduced-motion: reduce/);
});

test('native browser context menus are blocked and blank desktop clicks do not create an item menu', () => {
  assert.match(os, /addEventListener\('contextmenu', e => e\.preventDefault\(\), true\)/);
  assert.match(os, /if \(!i\) return;[\s\S]*?this\.menu\(\$\('#ctx-menu'\), items/);
});

test('Assistant JS and CSS assets use the same cache-busted redesign version', () => {
  assert.match(index, /css\/os\.css\?v=assistant-redesign-5/);
  assert.match(index, /js\/ai\.js\?v=assistant-redesign-5/);
});

test('service worker and page migration handshake use the same fresh cache version', () => {
  assert.match(sw, /const BUILD = 'novaos-v43'/);
  assert.match(sw, /const CACHE = 'novaos-v42'/);
  assert.match(os, /const HITBOY_SW_BUILD = 'novaos-v42'/);
});

test('Geometry Dash and experimental GTA V are listed in the Webports category', () => {
  const rows = JSON.parse(webports);
  assert.ok(rows.some(g => g.name === 'Geometry Dash (WASM, experimental)' && g.url === 'https://yoylecakefake.github.io/geometrydash/'));
  assert.ok(rows.some(g => g.name === 'GTA V (experimental WebAssembly)' && g.url === 'https://hammadshakeelai.github.io/gta5-web/'));
  assert.match(catalog, /const GAME_CATS = \[[^\]]*'Webports'/);
});

test('Run app distinguishes DOS MZ, Windows PE32, and unsupported 64-bit executables', () => {
  assert.match(runners, /function exeFormat\(bytes\)/);
  assert.match(runners, /machine === 0x014C \? 'win32'/);
  assert.match(runners, /machine === 0x8664 \? 'win64'/);
  assert.match(runners, /format === 'dos' \? \['dos'\] : format === 'win32' \? \['win98'\]/);
  assert.match(runners, /built-in v86 emulator is a 32-bit x86 PC/);
});

test('Vercel build regenerates the curated games and app catalogs from source lists', async () => {
  const config = JSON.parse(await readFile(new URL('../vercel.json', import.meta.url), 'utf8'));
  assert.equal(config.buildCommand, 'npm run games && npm run apps');
});
