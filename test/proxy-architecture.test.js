import test from 'node:test';
import assert from 'node:assert/strict';
import { runInNewContext } from 'node:vm';
import { readFile } from 'node:fs/promises';

const [index, browser, sw, ai, css, os, vercel, shells, engine, worker, transport, apps, shellCss, baremux] = await Promise.all([
  readFile(new URL('../public/index.html', import.meta.url), 'utf8'),
  readFile(new URL('../public/js/browser.js', import.meta.url), 'utf8'),
  readFile(new URL('../public/sw.js', import.meta.url), 'utf8'),
  readFile(new URL('../public/js/ai.js', import.meta.url), 'utf8'),
  readFile(new URL('../public/css/os.css', import.meta.url), 'utf8'),
  readFile(new URL('../public/js/os.js', import.meta.url), 'utf8'),
  readFile(new URL('../vercel.json', import.meta.url), 'utf8'),
  readFile(new URL('../public/js/shells.js', import.meta.url), 'utf8'),
  readFile(new URL('../public/hitboy/engine.js', import.meta.url), 'utf8'),
  readFile(new URL('../public/baremux/worker.js', import.meta.url), 'utf8'),
  readFile(new URL('../public/hitboy/transport.mjs', import.meta.url), 'utf8'),
  readFile(new URL('../public/js/apps.js', import.meta.url), 'utf8'),
  readFile(new URL('../public/css/shells.css', import.meta.url), 'utf8'),
  readFile(new URL('../public/baremux/index.js', import.meta.url), 'utf8'),
]);

test('VMBox validates missing machines, handles emulator startup failures, and reports offline networking', async () => {
  const vmBox = await readFile(new URL('../public/js/vmbox.js', import.meta.url), 'utf8');
  assert.match(vmBox, /if \(!vm\) return OS\.toast\('That virtual machine no longer exists/);
  assert.match(vmBox, /The VM emulator did not load/);
  assert.match(vmBox, /f\.onerror = \(\) => st\(/);
  assert.match(vmBox, /networkAvailable = vm\.network !== false && t\.net !== 'none'/);
  assert.match(vmBox, /VMBox\.config\(vm, \{ network: networkAvailable \}\)/);
  assert.match(vmBox, /Running · offline/);
  assert.match(vmBox, /if \(vm\.id\.startsWith\('tmp'\)\) return OS\.toast/);
});

test('HitBoy Proxy and Scramjet remain distinct active engines', () => {
  assert.match(browser, /ENGINES: \{ scramjet: 'Scramjet', hitboy: 'HitBoy Proxy' \}/);
  assert.match(browser, /HitBoyProxy\.encode\(url, BASE\)/);
  assert.match(browser, /this\._sj\.encodeUrl\(url\)/);
  assert.match(sw, /HitBoyProxy\.targetOf\(event\.request\.url, BASE, referrerUrl\)/);
  assert.match(sw, /scramjet\.route\(event\)/);
});

test('HitBoy rewriter initializes without Scramjet or Ultraviolet globals', () => {
  const context = { URL };
  runInNewContext(engine, context, { filename: 'hitboy/engine.js', timeout: 1000 });
  assert.equal(typeof context.HitBoyProxy.encode, 'function');
  assert.equal(typeof context.HitBoyProxy.targetOf, 'function');
  assert.equal(typeof context.HitBoyProxy.rewriteResponse, 'function');
  assert.equal(context.ScramjetServiceWorker, undefined);
  assert.equal(context.UVServiceWorker, undefined);
});

test('Ultraviolet is not loaded, routed, or required by the active vendor build', async () => {
  const vendor = await readFile(new URL('../scripts/vendor.js', import.meta.url), 'utf8');
  const packageJson = JSON.parse(await readFile(new URL('../package.json', import.meta.url), 'utf8'));
  assert.equal(vendor.includes('@titaniumnetwork-dev/ultraviolet'), false);
  assert.equal(vendor.includes('uvPath'), false);
  assert.equal(packageJson.dependencies?.['@titaniumnetwork-dev/ultraviolet'], undefined);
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
  assert.match(browser, /const connection = new BareMux\.BareMuxConnection/);
  assert.match(browser, /prepareBareMux\(\)/);
});

test('Assistant redesign is loaded with a cache-busted URL and registered as an app', () => {
  assert.match(index, /js\/ai\.js\?v=assistant-redesign-6/);
  assert.match(index, /css\/os\.css\?v=assistant-ui-6/);
  assert.match(ai, /APPS\.assistant = ALL_APPS\.assistant/);
  assert.match(css, /\.ai-shell/);
  assert.match(os, /const DEFAULT_DOCK = \['browser', 'files', 'terminal', 'games', 'vm', 'store', 'settings'\]/);
  assert.match(os, /id !== 'assistant'/);
  assert.match(shells, /k !== 'assistant'/);
});


test('service worker migration uses a version handshake and waits for control', () => {
  assert.match(sw, /const BUILD = 'novaos-v60'/);
  assert.match(sw, /hitboy:version/);
  assert.match(os, /hitboyWorkerVersion/);
  assert.ok(os.includes('novaos.sw-migration.'));
  assert.match(browser, /Proxy worker is not controlling this page/);
  assert.match(browser, /conn\.getTransport\(\)/);
});

test('Assistant fills the native window body without nested page scrolling', () => {
  assert.ok(css.includes('.win > .body:has(> .ai-shell) { display: flex; overflow: hidden;'));
  assert.ok(css.includes('.ai-shell { width: 100%; flex: 1 1 auto;'));
  assert.match(index, /assistant-redesign-6/);
});


test('HitBoy and Scramjet use separate BareMux clients over the configured shared transport', () => {
  assert.match(browser, /prepareBareMux\(\)/);
  assert.match(os, /await WebProxy\.prepareBareMux\(\)/);
  assert.match(sw, /function getHitBoyClient\(\)/);
  assert.match(sw, /new BareMux\.BareClient\(BASE \+ 'baremux\/worker\.js'\)/);
  assert.match(sw, /const client = getHitBoyClient\(\)/);
  assert.equal(sw.includes('const client = scramjet.client'), false);
  assert.equal(sw.includes('sharedBareClient'), false);
  assert.equal(sw.includes('hitboy:request-baremux-port'), false);
  assert.equal(sw.includes('function pingBareMuxPort'), false);
  assert.match(browser, /await this\.prepareBareMux\(\);[\s\S]*?await navigator\.serviceWorker\.register/);
  assert.match(browser, /new BareMux\.BareMuxConnection\(workerUrl\)/);
});

test('BareMux transport is configured before registering the Scramjet service worker', () => {
  const ready = browser.indexOf('await this.setTransport();');
  const register = browser.indexOf("navigator.serviceWorker.register(BASE + 'sw.js'");
  assert.ok(ready >= 0 && register > ready);
  const bootPrepare = os.indexOf('await WebProxy.setTransport();');
  const bootRegister = os.indexOf("navigator.serviceWorker.register(BASE + 'sw.js'");
  assert.ok(bootPrepare >= 0 && bootRegister > bootPrepare);
});

test('proxy startup waits for controllerchange without missing an already-fired event', () => {
  assert.match(browser, /const onChange = \(\) => \{ if \(navigator\.serviceWorker\.controller\) finish\(\); \}/);
  assert.match(browser, /navigator\.serviceWorker\.addEventListener\('controllerchange', onChange\)/);
  assert.match(browser, /onChange\(\);/);
});

test('service worker activation preserves the separate user-settings cache', () => {
  assert.ok(sw.includes("if (/^novaos-v\\d+$/.test(k) && k !== CACHE && k !== SETTINGS) await caches.delete(k)"));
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
  assert.match(os, /WebProxy\.engine\(\) === 'scramjet' \? 'Scramjet Proxy' : 'HitBoy Proxy'/);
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



test('HitBoy WebSocket proxy reuses a direct SharedWorker BareMux client', () => {
  assert.match(engine, /new BareMux\.BareClient\(originBase \+ 'baremux\/worker\.js'\)/);
  assert.match(engine, /var hbSocketClient = null/);
});



test('browser iframe installs a parent-side right-click guard after load', () => {
  assert.match(browser, /f\.contentDocument\?\.addEventListener\('contextmenu', e => e\.preventDefault\(\), true\)/);
});

test('BareMux SharedWorker explicitly starts its connect port and page preflights ping', () => {
  assert.match(browser, /baremux\/worker\.js\?v=hb-baremux-ping-3/);
  assert.match(browser, /connection\.getInnerPort\(\)/);
  assert.match(browser, /port\.postMessage\(\{ message: \{ type: 'ping' \}, port: channel\.port2 \}/);
  assert.match(browser, /did not answer its ping/);
  assert.match(worker, /self\.addEventListener\("connect"/);
  assert.match(worker, /t\.start\?\.\(\)/);
});

test('BareMux native sendMessage handshake runs before transport initialization', () => {
  assert.ok(browser.includes('await conn.getTransport()'));
  assert.equal(browser.includes('pingBareMux(conn'), false);
  assert.ok(browser.includes('The BareMux worker responded, but transport setup did not finish'));
  assert.ok(index.includes('js/browser.js?v=proxy-stack-v20'));
  assert.ok(sw.includes("const BUILD = 'novaos-v60'"));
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
  assert.match(index, /browser\.js\?v=proxy-stack-v20/);
  assert.match(index, /shells\.js\?v=taskbar-controls-1/);
  assert.match(index, /os\.js\?v=taskbar-controls-1/);
  assert.match(sw, /const BUILD = 'novaos-v60'/);
});

test('Vercel serves COOP and COEP headers across the whole Web-OS origin', () => {
  const config = JSON.parse(vercel);
  const globalHeaders = config.headers.find(rule => rule.source === '/(.*)').headers;
  assert.ok(globalHeaders.some(h => h.key === 'Cross-Origin-Opener-Policy' && h.value === 'same-origin'));
  assert.ok(globalHeaders.some(h => h.key === 'Cross-Origin-Embedder-Policy' && h.value === 'credentialless'));
  assert.match(sw, /if \(req\.mode !== 'navigate' \|\| res\.type === 'opaque'\) return res/);
});

test('HitBoy transport falls back when the primary WebSocket connect throws synchronously', async () => {
  const source = transport
    .replace(/^import .*;\r?\n/gm, '')
    .replace('export default class HitBoyTransport', 'class HitBoyTransport');
  class Primary {
    async init() {}
    connect() { throw new Error('primary sync failure'); }
  }
  class Backup {
    async init() {}
    connect(_url, _protocols, _headers, onopen) {
      onopen('backup-open');
      return [() => {}, () => {}];
    }
  }
  const HitBoyTransport = runInNewContext(source + '\nHitBoyTransport', {
    LibcurlClient: Primary,
    EpoxyTransport: Backup,
    console: { warn() {} },
  });
  const instance = new HitBoyTransport({ wisp: 'wss://relay.example/' });
  const opened = await new Promise((resolve, reject) => {
    instance.connect('wss://target.example/', [], {}, resolve, () => {}, () => {}, reject);
  });
  assert.equal(opened, 'backup-open');
});

test('HitBoy transport reports a synchronous Epoxy fallback failure instead of leaving a pending socket', async () => {
  const source = transport
    .replace(/^import .*;\r?\n/gm, '')
    .replace('export default class HitBoyTransport', 'class HitBoyTransport');
  class Primary {
    async init() {}
    connect() { throw new Error('primary sync failure'); }
  }
  class Backup {
    async init() {}
    connect() { throw new Error('backup sync failure'); }
  }
  const HitBoyTransport = runInNewContext(source + '\nHitBoyTransport', {
    LibcurlClient: Primary,
    EpoxyTransport: Backup,
    console: { warn() {} },
  });
  const instance = new HitBoyTransport({ wisp: 'wss://relay.example/' });
  const error = await new Promise(resolve => {
    instance.connect('wss://target.example/', [], {}, () => {}, () => {}, () => {}, resolve);
  });
  assert.equal(error, 'backup sync failure');
});

test('HitBoy transport retries failed WebSocket connects through Epoxy', () => {
  assert.match(transport, /this\.primary\.connect\(/);
  assert.match(transport, /this\.backupReady\(\)/);
  assert.match(transport, /this\.backup\.connect\(/);
});
test('Taskbar settings expose size, alignment, auto-hide and labels', () => {
  assert.match(apps, /taskbar: \['panel-bottom', 'Taskbar'\]/);
  assert.match(apps, /data-taskbar-size/);
  assert.match(apps, /data-taskbar-align/);
  assert.match(apps, /taskbarAutoHide/);
  assert.match(shells, /dataset\.align/);
  assert.match(shellCss, /#taskbar\.auto-hide/);
});

test('Proxied iframe navigations receive COEP and the browser grants cross-origin-isolated permission', () => {
  assert.match(sw, /isolate\(event\.request, await shield\(event, await hitboyFetch\(event\)\)\)/);
  assert.match(sw, /isolate\(event\.request, await shield\(event, await scramjet\.fetch\(event\)\)\)/);
  assert.match(browser, /encrypted-media; cross-origin-isolated/);
  assert.match(sw, /h\.set\('Cross-Origin-Embedder-Policy', 'credentialless'\)/);
});

test('Embedded browser fullscreen removes zoom transforms and fills the viewport', () => {
  assert.match(css, /\.page-zoom iframe:fullscreen/);
  assert.match(css, /width: 100vw !important/);
  assert.match(css, /height: 100dvh !important/);
  assert.match(css, /transform: none !important/);
  assert.match(browser, /document\.addEventListener\('fullscreenchange', onBrowserFullscreenChange\)/);
  assert.match(browser, /browser-game-fullscreen/);
  assert.match(browser, /frameDoc\?\.addEventListener\('fullscreenchange', syncFrameFullscreen\)/);
  assert.match(browser, /t\.frame\.contentDocument\?\.fullscreenElement/);
  assert.match(css, /\.win\.browser-game-fullscreen > \.titlebar/);
  assert.match(css, /\.browser-game-fullscreen \.toolbar/);
  assert.match(css, /\.browser-game-fullscreen \.tabs/);
  assert.match(css, /iframe:fullscreen,[\s\S]*?position: fixed !important/);
  assert.match(index, /browser\.js\?v=proxy-stack-v20/);
  assert.match(index, /css\/os\.css\?v=assistant-ui-6/);
});


test('Browser home recent history supports per-item removal and clearing all history', () => {
  assert.match(browser, /data-remove-recent=/);
  assert.match(browser, /data-clear-recent/);
  assert.match(browser, /OS\.set\(\{ history: \[\] \}\)/);
  assert.match(css, /\.nt-recent-remove/);
});

test('Proxy engine and transport settings reload the active browser tab in place', () => {
  assert.match(browser, /hitboy:proxy-engine-change/);
  assert.match(browser, /navigate\(cur, cur\.url, true, force\)/);
  assert.match(apps, /new CustomEvent\('hitboy:proxy-engine-change'/);
  assert.match(apps, /detail: \{ engine: d\.engine \}/);
  assert.doesNotMatch(browser, /f\.setAttribute\('allowfullscreen'/);
});

test('Proxy pages show recovery controls instead of leaving a blank white iframe', () => {
  assert.match(browser, /site returned a blank page/);
  assert.match(browser, /browser-loading/);
  assert.match(css, /\.browser-loading/);
  assert.match(browser, /t\.loadTimer = !direct/);
  assert.match(css, /\.page iframe[^}]*background: #0b0d12/);
});

 test('both proxy routes await the HTML response before applying isolation headers', () => {
  assert.ok(sw.includes('isolate(event.request, await shield(event, await hitboyFetch(event)))'));
  assert.ok(sw.includes('isolate(event.request, await shield(event, await scramjet.fetch(event)))'));
});

test('Scramjet WASM script requests use the rewriter bootstrap, not raw binary', () => {
  assert.ok(sw.includes("url.pathname === BASE + 'scram/scramjet.wasm.wasm' && event.request.destination === 'script'"));
  assert.ok(sw.includes('if (scramjetRequest && scramjet.route(event))'));
  assert.ok(os.includes("'Scramjet Proxy' : 'HitBoy Proxy'"));
});

test('Proxy navigation ignores stale frame callbacks and does not treat metadata errors as fetch failures', () => {
  assert.ok(browser.includes('t.frame !== f || t.navigationId !== navigationId'));
  assert.ok(browser.includes('Page metadata unavailable'));
});

test('Assistant has searchable conversations, delete controls and window-aware layout', () => {
  assert.ok(ai.includes('data-delete-chat'));
  assert.ok(ai.includes('ai-chat-search'));
  assert.ok(ai.includes('ai-stop-square'));
  assert.ok(css.includes('@container (max-width: 640px)'));
});

test('Scramjet service worker never routes without a validated config object', () => {
  assert.match(sw, /async function ensureScramjetConfig\(\)/);
  assert.match(sw, /await ensureScramjetConfig\(\);[\s\S]*?scramjet\.route\(event\)/);
  assert.match(sw, /SCRAMJET_DEFAULT_CONFIG/);
});
test('BareMux starts SharedWorker ports before transferring them to service-worker clients', () => {
  assert.match(baremux, /a\.port\.start\?\.\(\);o\.call\(t\.data\.port,a\.port/);
  assert.match(browser, /hb-baremux-ping-3/);
});
test('Proxied popup links are opened as tabs inside the Web-OS browser', () => {
  assert.match(sw, /__hitboyOpenUrl/);
  assert.match(sw, /a\[target=_blank\]/);
  assert.match(browser, /onProxiedOpen/);
  assert.match(browser, /newTab\(destination, owner\.private\)/);
});

test('HitBoy proxy resolves root-relative and module assets using the proxied page referrer', () => {
  assert.match(engine, /function targetOf\(requestUrl, base, referrerUrl\)/);
  assert.match(engine, /const remoteReferrer = targetOf\(referrer\.href, base\)/);
  assert.match(engine, /new URL\(rest, remoteReferrer\)/);
  assert.match(sw, /HitBoyProxy\.targetOf\(event\.request\.url, BASE, referrerUrl\)/);
  assert.match(sw, /self\.clients\.get\(event\.clientId\)/);
  const context = { URL, location: { href: 'https://webos.test/' } };
  runInNewContext(engine, context, { filename: 'hitboy/engine.js', timeout: 1000 });
  const documentUrl = 'https://webos.test/hb/' + encodeURIComponent('https://example.com/dir/page.html');
  const relative = context.HitBoyProxy.targetOf('https://webos.test/hb/assets/app.js', '/', documentUrl);
  const rootRelative = context.HitBoyProxy.targetOf('https://webos.test/hb/%2Fassets%2Froot.js', '/', documentUrl);
  assert.equal(relative.href, 'https://example.com/dir/assets/app.js');
  assert.equal(rootRelative.href, 'https://example.com/assets/root.js');
});

test('HitBoy Proxy WebSockets expose native event-handler properties and stay on the proxy transport', () => {
  assert.match(engine, /socket\.addEventListener\(type, function \(event\)/);
  for (const type of ['open', 'message', 'error', 'close']) {
    assert.ok(engine.includes("Object.defineProperty(socket, 'on' + type"));
  }
  assert.match(engine, /HBWS\.prototype = Object\.create\(BareMux\.BareWebSocket\.prototype\)/);
  assert.match(engine, /typeof socket\.protocols === 'string'/);
  assert.doesNotMatch(engine, /WebSocket bridge unavailable; using the browser connection/);
  assert.match(index, /hitboy\/engine\.js\?v=ws-compat-1/);
  assert.match(sw, /const BUILD = 'novaos-v60'/);
});

test('HitBoy response rewriting proxies HTML assets and preserves document status', async () => {
  const context = { URL, Headers, Response };
  runInNewContext(engine, context, { filename: 'hitboy/engine.js', timeout: 1000 });
  const input = new Response('<html><head></head><body><img src="/img/logo.png"><script src="/app.js"></script><a href="/login">Login</a></body></html>', {
    status: 200, headers: { 'content-type': 'text/html; charset=utf-8', 'content-length': '150' }
  });
  const output = await context.HitBoyProxy.rewriteResponse(input, 'https://example.com/docs/page', 'https://webos.test/', 'document');
  const html = await output.text();
  assert.equal(output.status, 200);
  assert.match(html, /https:\/\/webos\.test\/hb\//);
  assert.match(html, /img%2Flogo\.png|%2Fimg%2Flogo\.png/);
  assert.match(html, /app\.js/);
  assert.match(html, /login/);
  assert.match(html, /baremux\/index\.js/);
  assert.equal(output.headers.get('content-length'), null);
  assert.match(output.headers.get('content-type'), /text\/html/);
});

test('HitBoy response rewriting proxies CSS imports and background assets', async () => {
  const context = { URL, Headers, Response };
  runInNewContext(engine, context, { filename: 'hitboy/engine.js', timeout: 1000 });
  const input = new Response('@import "./theme.css"; .hero{background:url("../img/hero.webp")}', {
    headers: { 'content-type': 'text/css' }
  });
  const output = await context.HitBoyProxy.rewriteResponse(input, 'https://example.com/css/site.css', 'https://webos.test/', 'style');
  const css = await output.text();
  assert.match(css, /hb\//);
  assert.match(css, /theme\.css/);
  assert.match(css, /hero\.webp/);
  assert.match(output.headers.get('content-type'), /text\/css/);
});

test('HitBoy response rewriting keeps redirects inside the proxy route', async () => {
  const context = { URL, Headers, Response };
  runInNewContext(engine, context, { filename: 'hitboy/engine.js', timeout: 1000 });
  const input = new Response(null, { status: 302, headers: { location: '../account/login?next=%2Fhome' } });
  const output = await context.HitBoyProxy.rewriteResponse(input, 'https://example.com/auth/start', 'https://webos.test/', 'document');
  assert.equal(output.status, 302);
  assert.match(output.headers.get('location'), /^https:\/\/webos\.test\/hb\//);
  assert.match(decodeURIComponent(output.headers.get('location')), /https:\/\/example\.com\/account\/login\?next=/);
});

test('HitBoy response rewriting passes binary media bodies through without text conversion', async () => {
  const context = { URL, Headers, Response };
  runInNewContext(engine, context, { filename: 'hitboy/engine.js', timeout: 1000 });
  const bytes = new Uint8Array([0, 1, 2, 255]);
  const input = new Response(bytes, { headers: { 'content-type': 'application/octet-stream' } });
  const output = await context.HitBoyProxy.rewriteResponse(input, 'https://example.com/video.bin', 'https://webos.test/', 'video');
  assert.deepEqual(Array.from(new Uint8Array(await output.arrayBuffer())), [0, 1, 2, 255]);
  assert.equal(output.headers.get('content-type'), 'application/octet-stream');
});

test('HitBoy transport starts in Epoxy-only mode when libcurl initialization fails', async () => {
  const source = transport
    .replace(/^import .*;\r?\n/gm, '')
    .replace('export default class HitBoyTransport', 'class HitBoyTransport');
  class Primary {
    async init() { throw new Error('libcurl unavailable'); }
    async request() { throw new Error('primary must not be called'); }
    connect() { throw new Error('primary must not be called'); }
  }
  class Backup {
    constructor() { this.initCount = 0; }
    async init() { this.initCount++; }
    async request() { return 'epoxy-response'; }
    connect(_url, _protocols, _headers, onopen) {
      onopen('epoxy-open');
      return [() => {}, () => {}];
    }
  }
  const HitBoyTransport = runInNewContext(source + '\nHitBoyTransport', {
    LibcurlClient: Primary,
    EpoxyTransport: Backup,
    console: { warn() {} },
  });
  const instance = new HitBoyTransport({ wisp: 'wss://relay.example/' });
  await instance.init();
  assert.equal(instance.ready, true);
  assert.equal(instance.primaryReady, false);
  assert.equal(await instance.request({ host: 'target.example' }, 'GET', null, {}, null), 'epoxy-response');
  assert.equal(instance.backup.initCount, 1);
});

test('HitBoy transport retries Epoxy initialization after a transient failure', async () => {
  const source = transport
    .replace(/^import .*;\r?\n/gm, '')
    .replace('export default class HitBoyTransport', 'class HitBoyTransport');
  class Primary { async init() {} }
  class Backup {
    constructor() { this.initCount = 0; }
    async init() {
      this.initCount++;
      if (this.initCount === 1) throw new Error('temporary relay failure');
    }
  }
  const HitBoyTransport = runInNewContext(source + '\nHitBoyTransport', {
    LibcurlClient: Primary,
    EpoxyTransport: Backup,
    console: { warn() {} },
  });
  const instance = new HitBoyTransport({ wisp: 'wss://relay.example/' });
  await assert.rejects(instance.backupReady(), /temporary relay failure/);
  await instance.backupReady();
  assert.equal(instance.backup.initCount, 2);
});

test('HitBoy transport does not retry POST requests after an ambiguous primary failure', async () => {
  const source = transport
    .replace(/^import .*;\r?\n/gm, '')
    .replace('export default class HitBoyTransport', 'class HitBoyTransport');
  class Primary {
    async init() {}
    async request() { throw new Error('connection lost after send'); }
  }
  class Backup {
    constructor() { this.requests = 0; }
    async init() {}
    async request() { this.requests++; return 'must-not-run'; }
  }
  const HitBoyTransport = runInNewContext(source + '\nHitBoyTransport', {
    LibcurlClient: Primary, EpoxyTransport: Backup, console: { warn() {} },
    Blob, ArrayBuffer, URLSearchParams, FormData,
  });
  const instance = new HitBoyTransport({ wisp: 'wss://relay.example/' });
  await instance.init();
  await assert.rejects(instance.request({ host: 'target.example' }, 'POST', 'payment=1', {}, null), /connection lost after send/);
  assert.equal(instance.backup.requests, 0);
});

test('HitBoy transport retries GET requests through Epoxy after a primary failure', async () => {
  const source = transport
    .replace(/^import .*;\r?\n/gm, '')
    .replace('export default class HitBoyTransport', 'class HitBoyTransport');
  class Primary {
    async init() {}
    async request() { throw new Error('primary unavailable'); }
  }
  class Backup {
    constructor() { this.requests = 0; }
    async init() {}
    async request() { this.requests++; return 'fallback-response'; }
  }
  const HitBoyTransport = runInNewContext(source + '\nHitBoyTransport', {
    LibcurlClient: Primary, EpoxyTransport: Backup, console: { warn() {} },
    Blob, ArrayBuffer, URLSearchParams, FormData,
  });
  const instance = new HitBoyTransport({ wisp: 'wss://relay.example/' });
  await instance.init();
  assert.equal(await instance.request({ host: 'target.example' }, 'GET', null, {}, null), 'fallback-response');
  assert.equal(instance.backup.requests, 1);
});

test('HitBoy response rewriting preserves partial-content metadata for media seeking', async () => {
  const context = { URL, Headers, Response };
  runInNewContext(engine, context, { filename: 'hitboy/engine.js', timeout: 1000 });
  const bytes = new Uint8Array([10, 11, 12, 13]);
  const input = new Response(bytes, {
    status: 206,
    headers: {
      'content-type': 'video/mp4',
      'content-range': 'bytes 100-103/1000',
      'accept-ranges': 'bytes',
      'content-length': '4',
      etag: '"media-v1"',
    },
  });
  const output = await context.HitBoyProxy.rewriteResponse(input, 'https://example.com/video.mp4', 'https://webos.test/', 'video');
  assert.equal(output.status, 206);
  assert.equal(output.headers.get('content-range'), 'bytes 100-103/1000');
  assert.equal(output.headers.get('accept-ranges'), 'bytes');
  assert.equal(output.headers.get('etag'), '"media-v1"');
  assert.equal(output.headers.get('content-length'), null);
  assert.deepEqual(Array.from(new Uint8Array(await output.arrayBuffer())), [10, 11, 12, 13]);
});

test('HitBoy service worker forwards range and conditional request validators', () => {
  for (const name of ['range', 'if-range', 'if-none-match', 'if-modified-since', 'if-match', 'if-unmodified-since']) {
    assert.ok(sw.includes("'" + name + "'"), 'missing forwarded request header: ' + name);
  }
  assert.match(sw, /headers\[name\] = value/);
});

test('HitBoy service worker forwards explicit app auth headers without ambient browser credentials', () => {
  for (const name of ['authorization', 'x-api-key', 'x-csrf-token', 'x-xsrf-token', 'x-requested-with']) {
    assert.ok(sw.includes("'" + name + "'"), 'missing app request header: ' + name);
  }
  assert.doesNotMatch(sw, /req\.headers\.get\(['"]cookie['"]\)/);
  assert.doesNotMatch(sw, /headers\.cookie\s*=/);
  assert.doesNotMatch(sw, /headers\.origin\s*=/);
});

test('HitBoy response rewriting never applies remote cookies to the Web-OS origin', async () => {
  const context = { URL, Headers, Response };
  runInNewContext(engine, context, { filename: 'hitboy/engine.js', timeout: 1000 });
  const input = new Response('<html><body>remote page</body></html>', {
    headers: {
      'content-type': 'text/html',
      'set-cookie': 'session=secret; Domain=example.com; Path=/; HttpOnly',
      'clear-site-data': '"cookies", "storage"',
    },
  });
  const output = await context.HitBoyProxy.rewriteResponse(input, 'https://example.com/', 'https://webos.test/', 'document');
  assert.equal(output.headers.get('set-cookie'), null);
  assert.equal(output.headers.get('set-cookie2'), null);
  assert.equal(output.headers.get('clear-site-data'), null);
});

test('HitBoy response header denylist documents isolated remote cookie handling', () => {
  assert.match(engine, /per-remote-origin cookie jar/);
  for (const name of ['set-cookie', 'set-cookie2', 'clear-site-data']) {
    assert.ok(engine.includes("'" + name + "'"), 'missing protected response header: ' + name);
  }
});
