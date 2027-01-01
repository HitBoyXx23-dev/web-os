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
  assert.match(index, /css\/os\.css\?v=assistant-ui-6/);
  assert.match(index, /js\/ai\.js\?v=assistant-redesign-6/);
});

test('service worker and page migration handshake use the same fresh cache version', () => {
  assert.match(sw, /const BUILD = 'novaos-v59'/);
  assert.match(sw, /const CACHE = 'novaos-v59'/);
  assert.match(os, /const HITBOY_SW_BUILD = 'novaos-v59'/);
  assert.ok(index.includes('js/vmbox.js?v=vmbox-runtime-2'));
});

test('Working GTA V and WebPorts destinations are listed without experimental labels', () => {
  const rows = JSON.parse(webports);
  assert.ok(rows.some(g => g.name === 'Geometry Dash (WASM)' && g.url === 'https://yoylecakefake.github.io/geometrydash/'));
  assert.ok(rows.some(g => g.name === 'GTA V (GTA5 87G)' && g.url === 'https://gta5-87g.pages.dev/'));
  assert.ok(rows.some(g => g.name === 'GTA V (PlayGTA5)' && g.url === 'https://playgta5.com/'));
  assert.ok(rows.some(g => g.url === 'https://www.inxanitylabs.com/games'));
  assert.ok(rows.some(g => g.name === 'WebPorts.org' && g.url === 'https://webports.org/'));
  assert.ok(rows.some(g => g.name === 'WebPorts via WASM.RIP' && g.url === 'https://wasm.rip/https://webports.org/'));
  assert.ok(rows.some(g => g.url === 'https://github.com/genizy/web-port'));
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

test('Retired GTA V port is absent from curated catalog', () => {
  assert.doesNotMatch(catalog, /hammadshakeelai\.github\.io\/gta5-web/);
});
