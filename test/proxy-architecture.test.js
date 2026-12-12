import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const [index, browser, sw, ai, css, os, vercel, shells] = await Promise.all([
  readFile(new URL('../public/index.html', import.meta.url), 'utf8'),
  readFile(new URL('../public/js/browser.js', import.meta.url), 'utf8'),
  readFile(new URL('../public/sw.js', import.meta.url), 'utf8'),
  readFile(new URL('../public/js/ai.js', import.meta.url), 'utf8'),
  readFile(new URL('../public/css/os.css', import.meta.url), 'utf8'),
  readFile(new URL('../public/js/os.js', import.meta.url), 'utf8'),
  readFile(new URL('../vercel.json', import.meta.url), 'utf8'),
  readFile(new URL('../public/js/shells.js', import.meta.url), 'utf8'),
]);

test('HitBoy Proxy and Scramjet remain distinct active engines', () => {
  assert.match(browser, /ENGINES: \{ scramjet: 'Scramjet', hitboy: 'HitBoy Proxy' \}/);
  assert.match(browser, /HitBoyProxy\.encode\(url, BASE\)/);
  assert.match(browser, /this\._sj\.encodeUrl\(url\)/);
  assert.match(sw, /HitBoyProxy\.targetOf\(event\.request\.url, BASE\)/);
  assert.match(sw, /scramjet\.route\(event\)/);
});

test('Ultraviolet is not loaded or routed by the active OS', () => {
  assert.equal(index.includes('uv/uv.bundle.js'), false);
  assert.equal(index.includes('uv/uv.config.js'), false);
  assert.equal(sw.includes('UVServiceWorker'), false);
  assert.equal(sw.includes('__uv$config'), false);
  assert.equal(sw.includes('uv.route'), false);
  assert.equal(browser.includes('__uv$config'), false);
  assert.equal(browser.includes("eng === 'uv'"), false);
});

test('HitBoy keeps its BareMux connection alive', () => {
  assert.match(browser, /_connection: null/);
  assert.match(browser, /this\._connection \|\| \(this\._connection = new BareMux\.BareMuxConnection/);
});

test('Assistant redesign is loaded with a cache-busted URL and registered as an app', () => {
  assert.match(index, /js\/ai\.js\?v=assistant-redesign-5/);
  assert.match(index, /css\/os\.css\?v=assistant-redesign-5/);
  assert.match(ai, /APPS\.assistant = ALL_APPS\.assistant/);
  assert.match(css, /\.ai-shell/);
  assert.match(os, /const DEFAULT_DOCK = \['browser', 'files', 'terminal', 'games', 'vm', 'store', 'settings'\]/);
  assert.match(os, /id !== 'assistant'/);
  assert.match(shells, /k !== 'assistant'/);
});


test('service worker migration uses a version handshake and waits for control', () => {
  assert.match(sw, /const BUILD = 'novaos-v44'/);
  assert.match(sw, /hitboy:version/);
  assert.match(os, /hitboyWorkerVersion/);
  assert.ok(os.includes('novaos.sw-migration.'));
  assert.match(browser, /Proxy worker is not controlling this page/);
  assert.match(browser, /conn\.getTransport\(\)/);
});

test('Assistant fills the native window body without nested page scrolling', () => {
  assert.ok(css.includes('.win > .body:has(> .ai-shell) { display: flex; overflow: hidden;'));
  assert.ok(css.includes('.ai-shell { width: 100%; flex: 1 1 auto;'));
  assert.match(index, /assistant-redesign-5/);
});


test('service worker uses a direct BareMux port bridge instead of all-clients discovery', () => {
  assert.match(sw, /hitboy:request-baremux-port/);
  assert.ok(sw.includes('new BareMux.BareClient(port)'));
  assert.ok(sw.includes('Promise.any(requests.map'));
  assert.equal(sw.includes('new BareMux.BareClient()'), false);
  assert.ok(browser.includes("new SharedWorker(BASE + 'baremux/worker.js', 'bare-mux-worker')"));
  assert.ok(browser.includes('reply.postMessage({ port: bridge.port }, [bridge.port])'));
});


test('proxy startup requires a reachable Wisp relay and has a bounded transport timeout', () => {
  assert.ok(browser.includes("if (!await this.probe(url)) throw new Error"));
  assert.ok(browser.includes('The BareMux worker responded, but transport setup did not finish'));
});


test('BareMux ports are ping-validated before constructing the service-worker client', () => {
  assert.ok(sw.includes('function pingBareMuxPort(port, timeout = 1500)'));
  assert.ok(sw.includes("event.data?.type === 'pong'"));
  assert.ok(sw.includes('await pingBareMuxPort(candidate)'));
});


test('Scramjet service-worker fetches reuse the validated direct BareMux client', () => {
  assert.ok(sw.includes('scramjet.client = await hitboyClient()'));
  assert.ok(sw.includes('Scramjet v1 bundles its own BareMux client'));
});


test('BareMux bridge closes invalid and losing candidate ports', () => {
  assert.ok(sw.includes('try { port.close(); } catch (e) {}'));
  assert.ok(sw.includes('let selectedPort = null'));
  assert.ok(sw.includes('if (selectedPort)'));
  assert.ok(sw.includes('candidate.close()'));
});


test('failed BareMux candidate pings close the candidate before retrying', () => {
  assert.ok(sw.includes('catch (error) { try { candidate.close(); } catch (e) {} throw error; }'));
});

test('service worker activation preserves the separate user-settings cache', () => {
  assert.ok(sw.includes("if (k !== CACHE && k !== SETTINGS) await caches.delete(k)"));
  assert.ok(sw.includes("const SETTINGS = 'hitboy-settings'"));
});


test('offline shell install fails atomically rather than replacing a healthy old cache with a partial one', () => {
  assert.ok(sw.includes('e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL)))'));
  assert.equal(sw.includes('c.addAll(SHELL)).catch(() => {})'), false);
  assert.ok(sw.includes('const CACHE_MAX_ENTRIES = 180'));
  assert.ok(sw.includes('const excess = keys.length - CACHE_MAX_ENTRIES'));
  assert.ok(sw.includes('keys.slice(0, excess).map(key => c.delete(key))'));
});


test('Scramjet is the default engine when no preference has been saved', () => {
  assert.match(browser, /engine\(\) \{ return this\.ENGINES\[OS\.cfg\.engine\] \? OS\.cfg\.engine : 'scramjet'; \}/);
  assert.match(browser, /if \(this\.engine\(\) === 'scramjet'\) return 'scramjet';/);
});

test('proxy initialization configures transport only once even when startup callers overlap', () => {
  assert.match(browser, /if \(this\._transportKey === key\) return Promise\.resolve\(\)/);
  assert.match(browser, /if \(this\._transportPending\?\.key === key\) return this\._transportPending\.promise/);
  assert.match(os, /WebProxy\.ready\(\)\.catch\(\(\) => \{\}\)/);
  assert.doesNotMatch(os, /WebProxy\.ready\(\)\.then\(\(\) => WebProxy\.setTransport\(\)\)/);
  assert.match(browser, /try \{ await WebProxy\.ready\(\); \} catch \(e\) \{ return row\('Proxy', false, e\.message\); \}/);
});

test('proxy status reports the selected engine and relay readiness without claiming a page fetch', () => {
  assert.match(os, /WebProxy\.engine\(\) === 'scramjet' \? 'Scramjet' : 'HitBoy Proxy'/);
  assert.match(os, /Wisp relay is reachable/);
});


test('Vercel enables Fluid Compute for persistent Wisp WebSocket connections', () => {
  const config = JSON.parse(vercel);
  assert.equal(config.fluid, true);
  assert.equal(config.functions['api/wisp.js'].maxDuration, 300);
});

test('proxied pages suppress native right-click menus inside browser iframes', () => {
  assert.match(sw, /addEventListener\("contextmenu",function\(e\)\{e\.preventDefault\(\);\},true\)/);
});

test('BareMux ping starts the transferred SharedWorker port before probing', () => {
  assert.match(browser, /port\.start\?\.\(\)/);
  assert.match(browser, /bridge\.port\.start\(\)/);
});

test('HitBoy WebSocket proxy reuses a direct SharedWorker BareMux client', () => {
  const engine = require('node:fs').readFileSync(new URL('../public/hitboy/engine.js', import.meta.url), 'utf8');
  assert.match(engine, /new BareMux\.BareClient\(originBase \+ 'baremux\/worker\.js'\)/);
  assert.match(engine, /var hbSocketClient = null/);
});

test('BareMux bridge joins the exact SharedWorker instance used by BareMux v2', () => {
  assert.ok(browser.includes("new SharedWorker(BASE + 'baremux/worker.js', 'bare-mux-worker')"));
  assert.match(browser, /Keep the reply channel open until the transferred port is delivered/);
  assert.match(browser, /BareMux v2 uses the fixed "bare-mux-worker" name internally/);
});

test('browser iframe installs a parent-side right-click guard after load', () => {
  assert.match(browser, /f\.contentDocument\?\.addEventListener\('contextmenu', e => e\.preventDefault\(\), true\)/);
});

test('BareMux worker ping is checked separately before transport initialization', () => {
  assert.ok(browser.includes('pingBareMux(conn, timeout = 3000)'));
  assert.ok(browser.includes('await this.pingBareMux(conn)'));
  assert.ok(browser.includes('The BareMux worker responded, but transport setup did not finish'));
  assert.ok(index.includes('js/browser.js?v=proxy-baremux-preflight-1'));
  assert.ok(sw.includes("const BUILD = 'novaos-v44'"));
});


test('Assistant is removed from persisted pins without changing the original taskbar layout', () => {
  assert.match(os, /this\.cfg\.dock = this\.cfg\.dock\.filter\(id => id !== 'assistant'\)/);
  assert.match(os, /DEFAULT_DOCK = \['browser', 'files', 'terminal', 'games', 'vm', 'store', 'settings'\]/);
  assert.match(shells, /k !== 'assistant'/);
  assert.match(shells, /\$\{startBtn\}\$\{search\}<div class="tk-apps">/);
});

test('BareMux worker asset is checked before SharedWorker initialization and cache is refreshed', () => {
  assert.match(browser, /fetch\(workerUrl, \{ cache: 'no-store'/);
  assert.match(browser, /BareMux worker script is unavailable at/);
  assert.match(index, /browser\.js\?v=proxy-baremux-preflight-1/);
  assert.match(index, /shells\.js\?v=taskbar-cleanup-1/);
  assert.match(index, /os\.js\?v=taskbar-cleanup-1/);
  assert.match(sw, /const BUILD = 'novaos-v44'/);
});
