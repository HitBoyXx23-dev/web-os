// HitBoy Web-OS service worker (scope: the site root).
// 1. HitBoy Proxy (public/hitboy/engine.js, this site's own rewriter)
// 2. Scramjet (separate page engine)
// 4. Offline cache for the OS itself.
importScripts('scram/scramjet.all.js');
importScripts('baremux/index.js');
importScripts('hitboy/engine.js');

const { ScramjetServiceWorker } = $scramjetLoadWorker();
const scramjet = new ScramjetServiceWorker();

const BUILD = 'novaos-v45';
const CACHE = 'novaos-v45';
const CACHE_MAX_ENTRIES = 180;
const BASE = new URL('./', self.location).pathname;
// Small core needed to boot offline, including the HitBoy rewriter; everything else is cached the first time it's used.
const SHELL = ['', 'index.html', 'css/os.css', 'css/shells.css', 'manifest.webmanifest',
  ...['icons', 'fs', 'wm', 'games', 'dos', 'browser', 'apps', 'vmbox', 'fatimg', 'runners', 'catalog', 'catalog-data', 'chat', 'ai', 'generate', 'code', 'friendslop', 'live', 'doodle', 'games2', 'games3d', 'linux', 'users', 'setup', 'shells', 'os', 'arrange'].map(f => `js/${f}.js`),
  'scram/scramjet.all.js', 'baremux/index.js', 'hitboy/engine.js'].map(p => BASE + p);

self.addEventListener('install', e => {
  self.skipWaiting();
  // Fail installation if the offline shell cannot be cached completely. The browser
  // then keeps the previous active worker and its cache instead of activating a
  // partially populated replacement.
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL)));
});
self.addEventListener('activate', e => e.waitUntil((async () => {
  for (const k of await caches.keys()) if (k !== CACHE && k !== SETTINGS) await caches.delete(k);
  await self.clients.claim();
})()));

// Pages under vm/ubuntu24/ need cross-origin isolation (SharedArrayBuffer). Static hosts can't set
// headers, so add them here; it's a no-op where the server already sends them.
const ISOLATED = BASE + 'vm/ubuntu24/';
function isolate(req, res) {
  if (!new URL(req.url).pathname.startsWith(ISOLATED) || res.type === 'opaque') return res;
  const h = new Headers(res.headers);
  h.set('Cross-Origin-Opener-Policy', 'same-origin');
  h.set('Cross-Origin-Embedder-Policy', 'require-corp');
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
function proxiedTarget(url) {
  try {
    const hit = self.HitBoyProxy && HitBoyProxy.targetOf(url.href, BASE);
    if (hit) return hit;
    if (url.pathname.startsWith(BASE + 'scramjet/')) return new URL(decodeURIComponent(url.pathname.slice(BASE.length + 9)));
  } catch (e) {}
  return null;
}

const PROXY_PREFIXES = [BASE + 'hb/', BASE + 'scramjet/'];
const proxyPath = path => PROXY_PREFIXES.some(p => path.startsWith(p));
// Proxied pages are same-origin with the desktop, so a framed site can reach the real top window.
// Hide that window: top stays inside the proxy, and parent does too when the parent is the desktop.
const FRAME_GUARD = `<script>(function(){try{var w=window,marks=${JSON.stringify([BASE + 'hb/', BASE + 'scramjet/'])};function proxied(win){try{var p=String(win.location.pathname);for(var i=0;i<marks.length;i++)if(p.indexOf(marks[i])===0)return true;}catch(e){}return false;}if(!proxied(w))return;w.addEventListener("contextmenu",function(e){e.preventDefault();},true);var topProxy=w;try{var p=w;while(p.parent&&p.parent!==p&&proxied(p.parent))p=p.parent;topProxy=p;}catch(e){}try{Object.defineProperty(w,"top",{configurable:true,get:function(){return topProxy;}});}catch(e){}try{if(w.parent&&!proxied(w.parent))Object.defineProperty(w,"parent",{configurable:true,get:function(){return w;}});}catch(e){}}catch(e){}})();</script>`;

const HB_UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
let hbClient = null;
let hbClientPending = null;

function pingBareMuxPort(port, timeout = 1500) {
  const channel = new MessageChannel();
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      channel.port1.close();
      try { port.close(); } catch (e) {}
      reject(new Error('BareMux SharedWorker did not answer its ping.'));
    }, timeout);
    channel.port1.onmessage = event => {
      clearTimeout(timer);
      channel.port1.close();
      if (event.data?.type === 'pong') resolve(true);
      else {
        try { port.close(); } catch (e) {}
        reject(new Error('BareMux SharedWorker returned an invalid ping response.'));
      }
    };
    channel.port1.start();
    try { port.postMessage({ message: { type: 'ping' }, port: channel.port2 }, [channel.port2]); }
    catch (error) {
      clearTimeout(timer);
      channel.port1.close();
      reject(error);
    }
  });
}

// Ask open Web-OS pages for one direct SharedWorker port. Each page transfers a fresh
// MessagePort from the named SharedWorker; stale tabs simply time out and cannot poison
// the connection selected from another active page.
async function hitboyClient() {
  if (hbClient) return hbClient;
  if (hbClientPending) return hbClientPending;
  hbClientPending = (async () => {
    const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    if (!windows.length) throw new Error('Open HitBoy Web-OS in a browser tab before using the proxy.');
    const requests = windows.map(client => new Promise((resolve, reject) => {
      const channel = new MessageChannel();
      const timer = setTimeout(() => {
        channel.port1.close();
        reject(new Error('No BareMux bridge response from this tab.'));
      }, 1800);
      channel.port1.onmessage = event => {
        clearTimeout(timer);
        channel.port1.close();
        if (event.data?.port) resolve(event.data.port);
        else reject(new Error(event.data?.error || 'The tab did not provide a valid BareMux port.'));
      };
      channel.port1.start();
      try {
        client.postMessage({ type: 'hitboy:request-baremux-port' }, [channel.port2]);
      } catch (error) {
        clearTimeout(timer);
        channel.port1.close();
        reject(error);
      }
    }));
    let port;
    let selectedPort = null;
    try {
      port = await Promise.any(requests.map(async request => {
        const candidate = await request;
        try { await pingBareMuxPort(candidate); }
        catch (error) { try { candidate.close(); } catch (e) {} throw error; }
        if (selectedPort) {
          try { candidate.close(); } catch (e) {}
          throw new Error('Another tab already supplied a healthy BareMux port.');
        }
        selectedPort = candidate;
        return candidate;
      }));
    } catch (error) {
      throw new Error('No active Web-OS tab could provide a responsive BareMux SharedWorker port.', { cause: error });
    }
    hbClient = new BareMux.BareClient(port);
    return hbClient;
  })().finally(() => { hbClientPending = null; });
  return hbClientPending;
}
async function hitboyFetch(event) {
  const target = HitBoyProxy.targetOf(event.request.url, BASE);
  if (!target) return new Response('There was an error loading this page.', { status: 400, headers: { 'content-type': 'text/plain; charset=utf-8' } });
  const req = event.request;
  const headers = { 'user-agent': HB_UA, accept: req.headers.get('accept') || '*/*', 'accept-language': req.headers.get('accept-language') || 'en-US,en;q=0.9' };
  const range = req.headers.get('range'); if (range) headers.range = range;
  const ctype = req.headers.get('content-type'); if (ctype) headers['content-type'] = ctype;
  try { headers.referer = target.origin + '/'; } catch (e) {}
  let body;
  if (req.method !== 'GET' && req.method !== 'HEAD') body = await req.arrayBuffer();
  let lastErr;
  for (let attempt = 0; attempt < 6; attempt++) {
    try {
      const client = await hitboyClient();
      const res = await client.fetch(target.href, { method: req.method, headers, body, redirect: 'follow' });
      const finalURL = res.finalURL || target.href;
      return HitBoyProxy.rewriteResponse(res, finalURL, self.location.origin + BASE, req.destination);
    } catch (err) {
      lastErr = err;
      const msg = String(err?.message || err);
      if (!/bare|transport|MessagePort|timeout/i.test(msg)) throw err;
      hbClient = null;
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
        const target = proxiedTarget(url);
        let referrer = null; try { referrer = proxiedTarget(new URL(event.request.referrer)); } catch (e) {}
        const mediaHost = h => /(^|\.)(youtube\.com|youtu\.be|googlevideo\.com|ytimg\.com|ggpht\.com|gstatic\.com|twitch\.tv|spotify\.com|retrora\.lol|retrora\.org|quenq\.com|vel\.gg|nfscrb\.xyz|nfsu2\.xyz|outbreakweb\.com|eaglercraft\.com|chiikabu\.github\.io|froydinger\.github\.io|pages\.dev|phoboslab\.org|crashbash\.app|isle\.pizza|crishoux\.com|xproger\.info)$/.test(h);
        const videoSite = referrer && mediaHost(referrer.hostname);
        if (target && blockedHost(target.hostname) && !mediaHost(target.hostname) && !videoSite) return new Response(null, { status: 204 });
      }
      if (url.pathname.startsWith(BASE + 'hb/')) {
        try { return shield(event, await hitboyFetch(event)); }
        catch (err) { return new Response('There was an error loading this page.', { status: 502, headers: { 'content-type': 'text/plain; charset=utf-8' } }); }
      }
      await scramjet.loadConfig();
      if (scramjet.route(event)) {
        // Scramjet v1 bundles its own BareMux client, whose default service-worker
        // discovery scans every open tab. Reuse the same validated direct port as HitBoy.
        scramjet.client = await hitboyClient();
        return shield(event, await scramjet.fetch(event));
      }
      if (url.pathname.startsWith(BASE + 'api/')) return fetch(event.request);
      if (url.pathname.startsWith(ISOLATED) && url.pathname.includes('/image/')) return isolate(event.request, await fetch(event.request));
      if (proxyPath(url.pathname)) return new Response('There was an error loading this page.', { status: 502, headers: { 'content-type': 'text/plain; charset=utf-8' } });
      if (event.request.method === 'GET' && !url.pathname.endsWith('/wisp/')) return isolate(event.request, await shell(event.request));
      return fetch(event.request);
    } catch (e) {
      if (proxyPath(url.pathname)) return new Response('There was an error loading this page.', { status: 502, headers: { 'content-type': 'text/plain; charset=utf-8' } });
      try { return await fetch(event.request); } catch (err) { return new Response('Offline', { status: 503 }); }
    }
  })());
});
