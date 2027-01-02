// HitBoy Web-OS service worker (scope: the site root).
// 1. HitBoy Proxy (public/hitboy/engine.js, this site's own rewriter)
// 2. Scramjet (separate page engine)
// 4. Offline cache for the OS itself.
importScripts('scram/scramjet.all.js');
importScripts('baremux/index.js');
importScripts('hitboy/engine.js?v=ws-compat-1');

const { ScramjetServiceWorker } = $scramjetLoadWorker();
const scramjet = new ScramjetServiceWorker();
let scramjetConfigPending = null;
const SCRAMJET_DEFAULT_CONFIG = {
  prefix: new URL('scramjet/', self.location).pathname,
  globals: { wrapfn: '$scramjet$wrap', wrappropertybase: '$scramjet__', wrappropertyfn: '$scramjet$prop', cleanrestfn: '$scramjet$clean', importfn: '$scramjet$import', rewritefn: '$scramjet$rewrite', metafn: '$scramjet$meta', setrealmfn: '$scramjet$setrealm', pushsourcemapfn: '$scramjet$pushsourcemap', trysetfn: '$scramjet$tryset', templocid: '$scramjet$temploc', tempunusedid: '$scramjet$tempunused' },
  files: { wasm: new URL('scram/scramjet.wasm.wasm', self.location).pathname, all: new URL('scram/scramjet.all.js', self.location).pathname, sync: new URL('scram/scramjet.sync.js', self.location).pathname },
  flags: { serviceworkers: false, syncxhr: false, strictRewrites: true, rewriterLogs: false, captureErrors: true, cleanErrors: false, scramitize: false, sourcemaps: true, destructureRewrites: false, interceptDownloads: false, allowInvalidJs: true, allowFailedIntercepts: true },
  siteFlags: {}, codec: { encode: value => value ? encodeURIComponent(value) : value, decode: value => value ? decodeURIComponent(value) : value }
};
async function ensureScramjetConfig() {
  const valid = () => !!(scramjet.config && typeof scramjet.config.prefix === 'string' && scramjet.config.files && typeof scramjet.config.files.wasm === 'string');
  if (valid()) return scramjet.config;
  if (!scramjetConfigPending) scramjetConfigPending = (async () => {
    for (let attempt = 0; attempt < 5; attempt++) {
      try { await scramjet.loadConfig(); } catch (error) { console.warn('[Web-OS service worker] Scramjet config read failed:', error); }
      if (valid()) return scramjet.config;
      await new Promise(resolve => setTimeout(resolve, 100 * (attempt + 1)));
    }
    // The service worker can start before the page controller finishes writing IndexedDB.
    scramjet.config = SCRAMJET_DEFAULT_CONFIG;
    console.warn('[Web-OS service worker] Using built-in Scramjet v1 defaults until controller config arrives.');
    return scramjet.config;
  })().finally(() => { scramjetConfigPending = null; });
  return scramjetConfigPending;
}

const BUILD = 'novaos-v60';
const CACHE = 'novaos-v60';
const CACHE_MAX_ENTRIES = 180;
const BASE = new URL('./', self.location).pathname;
// Small core needed to boot offline, including the HitBoy rewriter; everything else is cached the first time it's used.
const SHELL = ['', 'index.html', 'css/os.css', 'css/shells.css', 'manifest.webmanifest',
  ...['icons', 'fs', 'wm', 'games', 'dos', 'browser', 'apps', 'vmbox', 'fatimg', 'runners', 'catalog', 'catalog-data', 'chat', 'ai', 'generate', 'code', 'friendslop', 'live', 'doodle', 'games2', 'games3d', 'linux', 'users', 'setup', 'shells', 'os', 'arrange'].map(f => `js/${f}.js`),
  'scram/scramjet.all.js', 'baremux/index.js', 'baremux/worker.js', 'hitboy/engine.js'].map(p => BASE + p);

self.addEventListener('install', e => {
  self.skipWaiting();
  // Fail installation if the offline shell cannot be cached completely. The browser
  // then keeps the previous active worker and its cache instead of activating a
  // partially populated replacement.
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL)));
});
self.addEventListener('activate', e => e.waitUntil((async () => {
  for (const k of await caches.keys()) if (/^novaos-v\d+$/.test(k) && k !== CACHE && k !== SETTINGS) await caches.delete(k);
  await self.clients.claim();
})()));

// Preserve cross-origin isolation on same-origin document navigations, including
// service-worker cache hits. Vercel also sends these headers at the CDN layer.
function isolate(req, res) {
  if (req.mode !== 'navigate' || res.type === 'opaque') return res;
  const h = new Headers(res.headers);
  h.set('Cross-Origin-Opener-Policy', 'same-origin');
  h.set('Cross-Origin-Embedder-Policy', 'credentialless');
  h.set('Origin-Agent-Cluster', '?1');
  return new Response(res.body, { status: res.status, statusText: res.statusText, headers: h });
}

// Network first so updates show up immediately; fall back to the cache when offline.
async function shell(req) {
  try {
    const res = await fetch(req);
    const type = res.headers.get('content-type') || '';
    const heavy = +(res.headers.get('content-length') || 0) > 2 * 1024 * 1024 || /^(video|audio)\//.test(type);
    if (res.ok && res.status === 200 && !req.headers.has('range') && !heavy) {
      const copy = res.clone();
      caches.open(CACHE).then(async c => {
        await c.put(req, copy);
        const keys = await c.keys();
        const excess = keys.length - CACHE_MAX_ENTRIES;
        if (excess > 0) await Promise.all(keys.slice(0, excess).map(key => c.delete(key)));
      }).catch(() => {});
    }
    return res;
  } catch (err) {
    const hit = await caches.match(req, { ignoreSearch: true }) || (req.mode === 'navigate' && await caches.match(BASE + 'index.html'));
    if (hit) return hit;
    throw err;
  }
}

// Ad and tracker blocking for proxied pages (Settings → Proxy). Conservative list: ad networks and analytics only.
const AD_HOSTS = new Set(['doubleclick.net', 'googlesyndication.com', 'googleadservices.com', 'google-analytics.com', 'googletagservices.com', 'adservice.google.com',
  'adnxs.com', 'adsrvr.org', 'advertising.com', 'amazon-adsystem.com', 'criteo.com', 'criteo.net', 'taboola.com', 'outbrain.com', 'pubmatic.com',
  'rubiconproject.com', 'openx.net', 'casalemedia.com', 'scorecardresearch.com', 'quantserve.com', 'moatads.com', 'adsafeprotected.com', 'doubleverify.com',
  '2mdn.net', 'adform.net', 'smartadserver.com', 'yieldmo.com', 'sharethrough.com', 'teads.tv', 'media.net', 'bidswitch.net', '3lift.com', 'sovrn.com',
  'lijit.com', 'indexww.com', 'contextweb.com', 'gumgum.com', 'zedo.com', 'popads.net', 'popcash.net', 'propellerads.com', 'adsterra.com', 'exoclick.com',
  'juicyads.com', 'hotjar.com', 'clarity.ms', 'bat.bing.com', 'analytics.tiktok.com', 'ads-twitter.com', 'analytics.twitter.com', 'adroll.com', 'chartbeat.com',
  'ads.yahoo.com', 'adtechus.com', 'serving-sys.com', 'mathtag.com', 'adcolony.com', 'unityads.unity3d.com', 'onesignal.com', 'pushcrew.com']);
const blockedHost = h => { for (let d = h; d.includes('.'); d = d.slice(d.indexOf('.') + 1)) if (AD_HOSTS.has(d)) return true; return false; };
const SETTINGS = 'hitboy-settings';
let adblock = true;
const settingsReady = caches.open(SETTINGS).then(c => c.match('/__adblock')).then(r => r ? r.text() : '1').then(v => { adblock = v !== '0'; }).catch(() => {});
self.addEventListener('message', e => {
  if (e.data?.type === 'hitboy:version') {
    e.ports?.[0]?.postMessage(BUILD);
    return;
  }
  if (e.data?.hitboy !== 'adblock') return;
  adblock = !!e.data.on; caches.open(SETTINGS).then(c => c.put('/__adblock', new Response(adblock ? '1' : '0'))).catch(() => {});
});
// The real address behind a proxied request.
// HitBoy: /hb/<absolute URL>. Scramjet: /scramjet/<encoded URL>.
function proxiedTarget(url, referrerUrl) {
  try {
    const hit = self.HitBoyProxy && HitBoyProxy.targetOf(url.href, BASE, referrerUrl);
    if (hit) return hit;
    if (url.pathname.startsWith(BASE + 'scramjet/')) return new URL(decodeURIComponent(url.pathname.slice(BASE.length + 9)));
  } catch (e) {}
  return null;
}

const PROXY_PREFIXES = [BASE + 'hb/', BASE + 'scramjet/'];
const proxyPath = path => PROXY_PREFIXES.some(p => path.startsWith(p));
// Proxied pages are same-origin with the desktop, so a framed site can reach the real top window.
// Hide that window: top stays inside the proxy, and parent does too when the parent is the desktop.
const FRAME_GUARD = `<script>(function(){try{var w=window,base=new URL("./",w.location).pathname,marks=[base+"hb/",base+"scramjet/"];function proxied(win){try{var p=String(win.location.pathname);for(var i=0;i<marks.length;i++)if(p.indexOf(marks[i])===0)return true;}catch(e){}return false;}if(!proxied(w))return;var osParent=w;try{var p=w;while(p.parent&&p.parent!==p&&proxied(p.parent))p=p.parent;osParent=p.parent;}catch(e){}function openInOS(url){try{var u=new URL(url,w.location.href);if(u.protocol!=="http:"&&u.protocol!=="https:")return;osParent.postMessage({__hitboyOpenUrl:u.href},location.origin);}catch(e){}}try{w.open=function(url){if(url)openInOS(url);return null;};}catch(e){}w.addEventListener("click",function(e){var a=e.target&&e.target.closest&&e.target.closest("a[target=_blank],area[target=_blank]");if(!a)return;e.preventDefault();e.stopImmediatePropagation();openInOS(a.href);},true);w.addEventListener("contextmenu",function(e){e.preventDefault();},true);var topProxy=w;try{var p=w;while(p.parent&&p.parent!==p&&proxied(p.parent))p=p.parent;topProxy=p;}catch(e){}try{Object.defineProperty(w,"top",{configurable:true,get:function(){return topProxy;}});}catch(e){}try{if(w.parent&&!proxied(w.parent))Object.defineProperty(w,"parent",{configurable:true,get:function(){return w;}});}catch(e){}}catch(e){}})();</script>`;

const HB_UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

// HitBoy owns a separate BareClient instance. Both engines share the configured
// BareMux transport and Wisp relay, but HitBoy does not depend on Scramjet's controller
// or its private client state to fetch documents and assets.
let hitboyClient = null;
function getHitBoyClient() {
  if (!hitboyClient) {
    if (!self.BareMux?.BareClient) throw new Error('BareMux is unavailable in the service worker.');
    hitboyClient = new BareMux.BareClient(BASE + 'baremux/worker.js');
  }
  return hitboyClient;
}
async function hitboyFetch(event) {
  let referrerUrl = event.request.referrer || '';
  if (!referrerUrl && event.clientId) {
    try { referrerUrl = (await self.clients.get(event.clientId))?.url || ''; } catch (e) {}
  }
  const target = HitBoyProxy.targetOf(event.request.url, BASE, referrerUrl);
  if (!target) return new Response('HitBoy Proxy could not resolve this asset URL. Reload the proxied page and try again.', { status: 400, headers: { 'content-type': 'text/plain; charset=utf-8' } });
  const req = event.request;
  const headers = { 'user-agent': HB_UA, accept: req.headers.get('accept') || '*/*', 'accept-language': req.headers.get('accept-language') || 'en-US,en;q=0.9' };
  // Preserve byte-range and cache validators for streaming, seeking, and resumable transfers.
  for (const name of ['range', 'if-range', 'if-none-match', 'if-modified-since', 'if-match', 'if-unmodified-since']) {
    const value = req.headers.get(name);
    if (value) headers[name] = value;
  }
  // Forward application-level credentials explicitly supplied by the proxied page.
  // Never forward the Web-OS origin's ambient Cookie, Origin, Host, or browser security headers.
  for (const name of ['authorization', 'x-api-key', 'x-csrf-token', 'x-xsrf-token', 'x-requested-with']) {
    const value = req.headers.get(name);
    if (value) headers[name] = value;
  }
  const ctype = req.headers.get('content-type'); if (ctype) headers['content-type'] = ctype;
  try { headers.referer = target.origin + '/'; } catch (e) {}
  let body;
  if (req.method !== 'GET' && req.method !== 'HEAD') body = await req.arrayBuffer();
  let lastErr;
  for (let attempt = 0; attempt < 6; attempt++) {
    try {
      const client = getHitBoyClient();
      const res = await client.fetch(target.href, { method: req.method, headers, body, redirect: 'follow' });
      const finalURL = res.finalURL || target.href;
      return HitBoyProxy.rewriteResponse(res, finalURL, self.location.origin + BASE, req.destination);
    } catch (err) {
      lastErr = err;
      const msg = String(err?.message || err);
      if (!/bare|transport|MessagePort|timeout/i.test(msg)) throw err;
      await new Promise(r => setTimeout(r, 350));
    }
  }
  throw lastErr;
}

async function shield(event, res) {
  const dest = event.request.destination;
  const type = res.headers.get('content-type') || '';
  if ((dest !== 'document' && dest !== 'iframe') || !type.includes('text/html') || !res.body) return res;
  const headers = new Headers(res.headers);
  headers.delete('content-length');
  headers.delete('x-frame-options');
  if (+(res.headers.get('content-length') || 0) > 8 * 1024 * 1024) return new Response(res.body, { status: res.status, statusText: res.statusText, headers });
  let html; try { html = await res.text(); } catch (e) { return new Response('There was an error loading this page.', { status: 502, headers: { 'content-type': 'text/plain; charset=utf-8' } }); }
  const out = /<head[^>]*>/i.test(html) ? html.replace(/<head[^>]*>/i, m => m + FRAME_GUARD) : FRAME_GUARD + html;
  return new Response(out, { status: res.status, statusText: res.statusText, headers });
}

self.addEventListener('fetch', event => {
  // Requests to other sites (APIs, CDNs) go straight to the network; proxy routes are always on this origin.
  let url; try { url = new URL(event.request.url); } catch (e) { return; }
  if (url.origin !== location.origin) return;
  event.respondWith((async () => {
    try {
      await settingsReady;
      if (adblock && event.request.destination !== 'document') {
        const target = proxiedTarget(url, event.request.referrer);
        let referrer = null; try { referrer = proxiedTarget(new URL(event.request.referrer), ''); } catch (e) {}
        const mediaHost = h => /(^|\.)(youtube\.com|youtu\.be|googlevideo\.com|ytimg\.com|ggpht\.com|gstatic\.com|twitch\.tv|spotify\.com|retrora\.lol|retrora\.org|quenq\.com|vel\.gg|nfscrb\.xyz|nfsu2\.xyz|outbreakweb\.com|eaglercraft\.com|chiikabu\.github\.io|froydinger\.github\.io|pages\.dev|phoboslab\.org|crashbash\.app|isle\.pizza|crishoux\.com|xproger\.info)$/.test(h);
        const videoSite = referrer && mediaHost(referrer.hostname);
        if (target && blockedHost(target.hostname) && !mediaHost(target.hostname) && !videoSite) return new Response(null, { status: 204 });
      }
      if (url.pathname.startsWith(BASE + 'hb/')) {
        try { return isolate(event.request, await shield(event, await hitboyFetch(event))); }
        catch (err) { console.error('[HitBoy proxy]', err); return new Response('There was an error loading this page.', { status: 502, headers: { 'content-type': 'text/plain; charset=utf-8' } }); }
      }
      // Scramjet v1 loads the raw WASM binary in its worker, but injects the
      // same URL as a script in rewritten documents. Its fetch handler converts
      // that script request into the self.WASM bootstrap.
      const scramjetRequest = url.pathname.startsWith(BASE + 'scramjet/') ||
        (url.pathname === BASE + 'scram/scramjet.wasm.wasm' && event.request.destination === 'script');
      if (scramjetRequest) await ensureScramjetConfig();
      if (scramjetRequest && scramjet.route(event)) {
        // Use Scramjet's own BareClient, initialized after the page's official getPort responder.
        return isolate(event.request, await shield(event, await scramjet.fetch(event)));
      }
      if (url.pathname.startsWith(BASE + 'api/')) return fetch(event.request);
      if (url.pathname.includes('/image/')) return fetch(event.request);
      if (proxyPath(url.pathname)) return new Response('There was an error loading this page.', { status: 502, headers: { 'content-type': 'text/plain; charset=utf-8' } });
      if (event.request.method === 'GET' && !url.pathname.endsWith('/wisp/')) return isolate(event.request, await shell(event.request));
      return fetch(event.request);
    } catch (e) {
      console.error('[Web-OS service worker]', e);
      if (proxyPath(url.pathname)) return new Response('There was an error loading this page.', { status: 502, headers: { 'content-type': 'text/plain; charset=utf-8' } });
      try { return await fetch(event.request); } catch (err) { return new Response('Offline', { status: 503 }); }
    }
  })());
});
