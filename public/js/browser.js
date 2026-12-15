// Proxy browser. HitBoy Proxy (public/hitboy/engine.js) and Scramjet are different page engines.
// The connection (libcurl.js, with Epoxy if that connection fails) carries either engine over Wisp.
// Also the App Store catalog.
const BASE = location.pathname.replace(/[^/]*$/, '');

// BareMuxConnection registers BareMux's official getPort responder for Scramjet's service worker.
const WebProxy = {
  _ready: null, _sj: null, _connection: null, _bareMuxPending: null, _transportKey: null, _transportPending: null,
  ENGINES: { scramjet: 'Scramjet', hitboy: 'HitBoy Proxy' },
  TRANSPORTS: { hitboy: 'Automatic', libcurl: 'libcurl only', epoxy: 'Epoxy only' },
  engine() { return this.ENGINES[OS.cfg.engine] ? OS.cfg.engine : 'scramjet'; },
  // HitBoy and Scramjet are the only page engines. Legacy UV paths are not routed.
  engineFor(url) {
    if (this.engine() === 'scramjet') return 'scramjet';
    if (url) {
      try {
        const h = new URL(url).hostname.replace(/^www\./, '').replace(/^m\./, '');
        // Keep the chosen engine for YouTube; the user can explicitly switch engines.
        if (/(^|\.)pornhub\.com$/.test(h)) return 'scramjet';
        if (/retrora\.(lol|org)$/.test(h)) return 'scramjet';
        if (h.endsWith('quenq.com') || /^(vel\.gg|nfscrb\.xyz|nfsu2\.xyz|outbreakweb\.com|eaglercraft\.com|wasm\.rip|webports\.org|playgta5\.com|inxanitylabs\.com)$/.test(h)) return 'scramjet';
        if (/\.(github\.io|pages\.dev)$/.test(h)) return 'scramjet';
      } catch (e) {}
    }
    return 'hitboy';
  },
  transport() { return this.TRANSPORTS[OS.cfg.transport] ? OS.cfg.transport : 'hitboy'; },
  supported() { return location.protocol !== 'file:' && 'serviceWorker' in navigator && typeof SharedWorker !== 'undefined' && typeof WebSocket !== 'undefined' && self.BareMux && self.HitBoyProxy && self.$scramjetLoadController; },
  _auto: null,
  ownWisp() { return (location.protocol === 'https:' ? 'wss://' : 'ws://') + location.host + BASE + 'api/wisp/'; },
  wispUrl() { return this._auto || this.ownWisp(); },
  relays() { return [this.ownWisp()]; },
  async pickRelay() {
    const url = this.ownWisp();
    if (!await this.probe(url)) throw new Error('The Wisp relay is not reachable. Check the /api/wisp WebSocket endpoint and redeploy before using the proxy.');
    return url;
  },
  // Resolves true if a WebSocket to url opens within ms.
  probe(url, ms = 3000) {
    return new Promise(res => {
      let ws; const done = ok => { clearTimeout(t); try { ws.close(); } catch (e) {} res(ok); };
      const t = setTimeout(() => done(false), ms);
      try { ws = new WebSocket(url); ws.onopen = () => done(true); ws.onerror = () => done(false); } catch (e) { done(false); }
    });
  },
  ready() {
    if (!this.supported()) return Promise.reject(new Error(location.protocol === 'file:'
      ? 'The proxy needs HitBoy Web-OS to be served over http(s), not opened as a file.'
      : !('serviceWorker' in navigator) ? 'This browser does not support service workers.'
      : typeof SharedWorker === 'undefined' ? 'This browser does not support SharedWorker, which the BareMux network bridge requires.'
      : typeof WebSocket === 'undefined' ? 'This browser does not support WebSockets, which the Wisp relay requires.'
      : 'The proxy components did not load. Refresh Web-OS and try again.'));
    return this._ready ||= (async () => {
      const { ScramjetController } = $scramjetLoadController();
      this._sj = new ScramjetController({
        prefix: BASE + 'scramjet/',
        files: { wasm: BASE + 'scram/scramjet.wasm.wasm', all: BASE + 'scram/scramjet.all.js', sync: BASE + 'scram/scramjet.sync.js' },
      });
      await this._sj.init();
      // BareMux documentation requires the transport to be set before the service worker is ready.
      // This also starts the SharedWorker and verifies its ping before Scramjet's worker exists.
      await this.prepareBareMux();
      await this.setTransport();
      await navigator.serviceWorker.register(BASE + 'sw.js', { scope: BASE, updateViaCache: 'none' });
      await navigator.serviceWorker.ready;
      if (!navigator.serviceWorker.controller) {
        await new Promise((resolve, reject) => {
          let settled = false;
          const finish = error => {
            if (settled) return;
            settled = true;
            clearTimeout(timer);
            navigator.serviceWorker.removeEventListener('controllerchange', onChange);
            error ? reject(error) : resolve();
          };
          const onChange = () => { if (navigator.serviceWorker.controller) finish(); };
          const timer = setTimeout(() => finish(new Error('The updated HitBoy service worker did not take control. Check the active registration and reload the page.')), 15000);
          navigator.serviceWorker.addEventListener('controllerchange', onChange);
          // controllerchange may fire between the initial check and listener registration.
          onChange();
        });
      }
      if (!navigator.serviceWorker.controller) throw new Error('Proxy worker is not controlling this page.');
      this.syncAdblock();
    })().catch(e => { this._ready = null; throw e; });
  },
  // Tell the service worker whether to block ads and trackers on proxied pages.
  syncAdblock() { navigator.serviceWorker?.ready.then(r => r.active?.postMessage({ hitboy: 'adblock', on: OS.cfg.adblock !== false })).catch(() => {}); },
  // Forget proxied sites' cookies and storage (fixes sites stuck in login or bot-check loops).
  async clearData() {
    for (const db of ['$scramjet', '__op']) await new Promise(res => { const r = indexedDB.deleteDatabase(db); r.onsuccess = r.onerror = r.onblocked = res; });
    try { localStorage.removeItem('novaos.pxSites'); } catch (e) {}
  },
  // Create the page-side BareMux responder before the service worker starts.
  // Scramjet's BareClient asks uncontrolled and controlled tabs for a "getPort"
  // MessagePort during service-worker initialization.
  prepareBareMux() {
    if (this._connection) return Promise.resolve(this._connection);
    if (this._bareMuxPending) return this._bareMuxPending;
    const promise = (async () => {
      const workerUrl = BASE + 'baremux/worker.js?v=hb-baremux-ping-3';
      const workerCheck = new AbortController();
      const workerTimer = setTimeout(() => workerCheck.abort(), 5000);
      try {
        const response = await fetch(workerUrl, { cache: 'no-store', credentials: 'same-origin', signal: workerCheck.signal });
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        const contentType = response.headers.get('content-type') || '';
        if (!/(javascript|ecmascript)/i.test(contentType)) throw new Error(`unexpected content type "${contentType || 'missing'}"`);
      } catch (error) {
        const reason = error.name === 'AbortError' ? 'request timed out' : error.message;
        throw new Error(`BareMux worker script is unavailable at ${workerUrl} (${reason}). Check the deployment's public/baremux/worker.js asset and JavaScript MIME type.`);
      } finally { clearTimeout(workerTimer); }
      if (!this._connection) {
        const connection = new BareMux.BareMuxConnection(workerUrl);
        // BareMux v2 retries a dead SharedWorker port recursively. Probe it once here
        // so a blocked or non-starting worker produces a useful error instead of a log storm.
        const port = connection.getInnerPort();
        const channel = new MessageChannel();
        await new Promise((resolve, reject) => {
          let settled = false;
          const finish = error => {
            if (settled) return;
            settled = true;
            clearTimeout(timer);
            channel.port1.onmessage = null;
            channel.port1.close();
            if (error) reject(error); else resolve();
          };
          const timer = setTimeout(() => finish(new Error(
            'BareMux SharedWorker started but did not answer its ping. Check browser SharedWorker support, worker-src CSP, and extensions that block workers.'
          )), 5000);
          channel.port1.onmessage = event => {
            if (event.data?.type === 'pong') finish();
            else if (event.data?.type === 'error') finish(new Error('BareMux SharedWorker ping failed: ' + (event.data.error || 'unknown worker error')));
          };
          channel.port1.start?.();
          try { port.postMessage({ message: { type: 'ping' }, port: channel.port2 }, [channel.port2]); }
          catch (error) { finish(new Error('Could not message the BareMux SharedWorker: ' + error.message)); }
        });
        this._connection = connection;
      }
      return this._connection;
    })().finally(() => { this._bareMuxPending = null; });
    this._bareMuxPending = promise;
    return promise;
  },
  setTransport() {
    const key = this.transport() + '|' + this.ownWisp();
    if (this._transportKey === key) return Promise.resolve();
    if (this._transportPending?.key === key) return this._transportPending.promise;
    const promise = (async () => {
    let timer;
    try {
      this._auto = await this.pickRelay();
      const conn = await this.prepareBareMux();
      // Verify the worker itself before asking it to import a transport. This separates
      // SharedWorker startup failures from slow or failed transport-module loading.
      // BareMux's own sendMessage performs its ping and reconnect handling.
      await conn.getTransport();
      const setup = (async () => {
        // HitBoy Proxy transport: libcurl.js first, Epoxy automatically for sites that fail there.
        if (this.transport() === 'hitboy') await conn.setTransport(BASE + 'hitboy/transport.mjs', [{ wisp: this.wispUrl() }]);
        else if (this.transport() === 'libcurl') await conn.setTransport(BASE + 'libcurl/index.mjs', [{ websocket: this.wispUrl() }]);
        else await conn.setTransport(BASE + 'epoxy/index.mjs', [{ wisp: this.wispUrl() }]);
        const activeTransport = await conn.getTransport();
        if (!activeTransport) throw new Error('BareMux did not confirm an active network transport.');
      })();
      await Promise.race([setup, new Promise((_, reject) => {
        timer = setTimeout(() => reject(new Error('The BareMux worker responded, but transport setup did not finish. Check the transport module and its imports.')), 25000);
      })]);
      this._transportKey = key;
    } catch (error) {
      try { this._connection?.worker?.port?.close?.(); } catch (e) {}
      this._connection = null;
      this._transportKey = null;
      throw error;
    } finally {
      clearTimeout(timer);
    }
    })().finally(() => { if (this._transportPending?.promise === promise) this._transportPending = null; });
    this._transportPending = { key, promise };
    return promise;
  },
  encode(url, eng = this.engineFor(url)) {
    if (eng === 'scramjet') return this._sj.encodeUrl(url);
    return HitBoyProxy.encode(url, BASE);
  },
  // Real URL behind a proxied path+query, from whichever engine served it.
  decode(path) {
    try {
      const hit = HitBoyProxy.targetOf(location.origin + path, BASE);
      if (hit) return hit.href;
    } catch (e) {}
    if (this._sj && path.startsWith(BASE + 'scramjet/')) { try { return this._sj.decodeUrl(location.origin + path); } catch (e) {} }
    return null;
  },
};

const SEARCH_ENGINES = { duckduckgo: ['DuckDuckGo', 'https://duckduckgo.com/?q='], google: ['Google', 'https://www.google.com/search?q='], bing: ['Bing', 'https://www.bing.com/search?q='],
  brave: ['Brave', 'https://search.brave.com/search?q='], startpage: ['Startpage', 'https://www.startpage.com/do/search?q='] };
// Turn whatever was typed into a URL (or a search).
function toUrl(v) {
  v = v.trim();
  if (/^https?:\/\//i.test(v)) return v;
  if (/^[\w-]+(\.[\w-]+)+(:\d+)?(\/.*)?$/.test(v)) return 'https://' + v;
  return (SEARCH_ENGINES[OS.cfg.search] || SEARCH_ENGINES.duckduckgo)[1] + encodeURIComponent(v);
}

const QUICK_LINKS = [
  { name: 'Google', mono: 'G', bg: '#4285f4', url: 'https://www.google.com' },
  { name: 'YouTube', img: 'youtube', mono: 'YT', bg: '#dc2626', url: 'https://www.youtube.com' },
  { name: 'Discord', img: 'discord', mono: 'Dc', bg: '#5865f2', url: 'https://discord.com/app' },
  { name: 'Reddit', img: 'reddit', mono: 'R', bg: '#ff4500', url: 'https://www.reddit.com' },
  { name: 'Poki', mono: 'Po', bg: '#0ea5e9', url: 'https://poki.com' },
  { name: 'Wikipedia', img: 'wikipedia', mono: 'W', bg: '#3f3f46', url: 'https://en.wikipedia.org' },
];
const hostOf = u => { try { return new URL(u).hostname.replace(/^www\./, ''); } catch (e) { return u; } };
// Watch, Shorts, embed, live and youtu.be links. The homepage and search stay as normal pages.
function youtubeId(url) {
  try {
    const u = new URL(url);
    const host = u.hostname.replace(/^www\./, '').replace(/^m\./, '');
    if (host === 'youtu.be') {
      const id = (u.pathname.split('/').filter(Boolean)[0] || '').replace(/[^-\w].*$/, '');
      return /^[\w-]{11}$/.test(id) ? id : null;
    }
    if (host === 'youtube.com' || host === 'youtube-nocookie.com' || host === 'music.youtube.com') {
      if (u.pathname === '/watch') {
        const id = u.searchParams.get('v') || '';
        return /^[\w-]{11}$/.test(id) ? id : null;
      }
      const m = u.pathname.match(/^\/(?:shorts|embed|live|v)\/([\w-]{11})/);
      return m ? m[1] : null;
    }
  } catch (e) {}
  return null;
}
const monoOf = u => { const h = hostOf(u); return h.charAt(0).toUpperCase() + (h.charAt(1) || ''); };

// opts: { url, single, title } — single = app mode (no tab strip).
function BrowserApp(body, win, opts = {}) {
  body.innerHTML = `<div class="fill browser">
    <div class="tabs"><div class="tablist"></div><button class="icon-btn newtab" title="New tab (Ctrl+T)">${glyph('plus')}</button></div>
    <div class="toolbar">
      <button class="icon-btn bk" title="Back">${glyph('back')}</button><button class="icon-btn fw" title="Forward">${glyph('forward')}</button>
      <button class="icon-btn rl" title="Reload (Ctrl+R)">${glyph('reload')}</button><button class="icon-btn hm" title="Home">${glyph('home')}</button>
      <div class="omni"><span class="omni-site muted" title="Site"></span><input class="u" spellcheck="false" placeholder="Search or enter address"><button class="badge px" title="Proxy options"></button></div>
      <button class="icon-btn hist" title="Recent pages">${glyph('search', 14)}</button>
      <button class="icon-btn zm-out" title="Zoom out">−</button><button class="icon-btn zm-lbl small muted" title="Page zoom">100%</button><button class="icon-btn zm-in" title="Zoom in">+</button>
      <button class="icon-btn bm" title="Bookmark this page">${glyph('star')}</button><button class="icon-btn pop" title="Open in about:blank tab">${glyph('external')}</button>
    </div>
    <div class="loadbar"></div>
    <div class="bmbar"></div>
    <div class="grow pages"></div></div>`;
  if (opts.single) body.querySelector('.tabs').style.display = 'none';
  const $b = s => body.querySelector(s);
  const u = $b('.u'), pages = $b('.pages'), bar = $b('.loadbar');
  const tabs = []; let cur = null;
  const proxyOn = () => OS.cfg.proxy !== false;
  const loading = on => { bar.style.opacity = 1; bar.style.width = on ? '70%' : '100%'; if (!on) setTimeout(() => { bar.style.opacity = 0; bar.style.width = 0; }, 300); };

  const ZOOM_STEPS = [75, 90, 100, 110, 125, 150];
  const engineName = eng => eng === 'scramjet' ? 'Scramjet' : 'HitBoy Proxy';
  const secureUrl = url => { try { return new URL(url).protocol === 'https:'; } catch (e) { return false; } };
  const renderOmniSite = () => {
    const box = $b('.omni-site');
    if (!box) return;
    const url = cur?.url || '';
  if (!url.startsWith('http')) { box.innerHTML = glyph('search', 14); box.title = 'Search'; return; }
    box.innerHTML = secureUrl(url) ? glyph('lock', 14) : glyph('web', 14);
    box.title = secureUrl(url) ? hostOf(url) + ' · secure' : hostOf(url);
  };
  const applyZoom = t => {
    const z = t.zoom || 100;
    const lbl = $b('.zm-lbl');
    if (lbl) lbl.textContent = z + '%';
    if (!t.frame) return;
    const inner = t.frame.parentElement;
    if (inner) inner.style.setProperty('--br-zoom', String(z / 100));
  };
  const bumpZoom = d => {
    if (!cur) return;
    const i = ZOOM_STEPS.indexOf(cur.zoom || 100);
    const next = ZOOM_STEPS[Math.min(ZOOM_STEPS.length - 1, Math.max(0, (i < 0 ? 2 : i) + d))];
    cur.zoom = next;
    applyZoom(cur);
  };
  const showFailNotice = (t, url, plain) => {
    const other = (t.engine || WebProxy.engineFor(url)) === 'scramjet' ? 'hitboy' : 'scramjet';
    clearTimeout(t.loadTimer); clearTimeout(t.blankTimer);
    t.loading = false;
    t.frame?.remove();
    t.frame = null;
    if (t === cur) loading(false);
    t.el.innerHTML = `<div class="notice"><h3>Page did not load</h3><p class="muted">The proxy could not fetch this site. Try again, switch engines, or load without the proxy.</p>
      ${plain ? `<p class="small muted">${esc(String(plain).slice(0, 200))}</p>` : ''}
      <div class="row"><button class="primary" data-act="retry">Try again</button><button data-act="other">Open with ${engineName(other)}</button><button data-act="direct">Load without proxy</button></div></div>`;
    t.el.querySelector('[data-act=retry]').onclick = () => navigate(t, url, true, t.engine || WebProxy.engineFor(url));
    t.el.querySelector('[data-act=other]').onclick = () => { OS.set({ engine: other }); navigate(t, url, true, other); };
    t.el.querySelector('[data-act=direct]').onclick = () => { OS.set({ proxy: false }); renderPx(); navigate(t, url, true, 'direct'); };
  };
  const renderPx = () => {
    const b = $b('.px'), on = proxyOn() && !(cur && cur.direct);
    const eng = on && cur && cur.engine ? cur.engine : WebProxy.engine();
    b.innerHTML = glyph('shield', 12) + (on ? engineName(eng) : 'Direct');
    b.classList.toggle('on', on);
    b.title = 'Proxy options';
  };
  const renderBookmarks = () => {
    const bms = OS.cfg.bookmarks || [];
    $b('.bmbar').innerHTML = bms.map((b, i) => `<button data-i="${i}" title="${esc(b.url)}">${esc(b.title.slice(0, 28))}</button>`).join('');
    $b('.bmbar').style.display = bms.length ? '' : 'none';
    $b('.bm').classList.toggle('on', !!cur && bms.some(b => b.url === cur.url));
  };
  const renderTabs = () => {
    $b('.tablist').innerHTML = tabs.map((t, i) => `<div class="tab${t === cur ? ' on' : ''}${t.private ? ' private' : ''}${t.loading ? ' loading' : ''}${t.suspended ? ' paused' : ''}" data-i="${i}" title="${esc(t.title || 'New Tab')}${t.private ? ' (private)' : ''}${t.suspended ? ' · paused to save resources' : ''}"><span>${t.private ? 'Private · ' : ''}${esc(t.title || 'New Tab')}</span><button class="tx" data-x="${i}">${glyph('close', 12)}</button></div>`).join('');
    if (cur) WM.setTitle(win, opts.single ? (opts.title || 'Browser') : (cur.title || 'New Tab') + ' — Browser');
  };
  const homeHtml = () => {
    const engine = (SEARCH_ENGINES[OS.cfg.search] || SEARCH_ENGINES.duckduckgo)[0];
    const recent = (OS.cfg.history || []).slice(0, 10);
    const recentBlock = recent.length ? `<div class="nt-recent"><div class="nt-recent-head"><p class="small muted">Recent</p><button type="button" class="ghost small" data-clear-recent>Clear all</button></div><div class="nt-recent-list">${recent.map(h =>
      `<div class="nt-recent-item"><button type="button" class="ghost small" data-url="${esc(h.url)}" title="${esc(h.url)}">${esc((h.title || hostOf(h.url)).slice(0, 42))}</button><button type="button" class="nt-recent-remove" data-remove-recent="${esc(h.url)}" title="Remove from recent" aria-label="Remove ${esc(h.title || hostOf(h.url))}">×</button></div>`).join('')}</div></div>` : '';
    return `<div class="newtab-page"><div class="nt-brand"><span style="color:var(--accent)">${document.getElementById('mark-tpl').innerHTML.replace('class="mark"', 'class="mark" style="width:30px;height:30px"')}</span>${esc(engine)}</div>
    <div class="nt-q">${glyph('search', 18)}<input placeholder="Search with ${esc(engine)} or type an address" spellcheck="false"></div>
    <div class="shortcuts">${[...QUICK_LINKS, ...(OS.cfg.bookmarks || []).map(b => ({ name: b.title, url: b.url }))].slice(0, 16).map(l =>
      `<div class="app-cell" data-url="${esc(l.url)}" title="${esc(l.url)}">${tile(l.img ? realIcon(l.img) : { mono: l.mono || monoOf(l.url), bg: l.bg || '#52525b' }, 40)}<span style="max-width:84px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(l.name)}</span></div>`).join('')}</div>
    ${recentBlock}
    <div class="status-line"><span class="dot"></span><span class="nt-status">${proxyOn() ? `Connecting to ${engineName(WebProxy.engine())}…` : 'Proxy is off. Sites load directly.'}</span></div></div>`;
  };

  // Background pages are allowed a short grace period, then their iframe is
  // destroyed to release WebGL/canvas/GPU resources. The URL is kept and the
  // page is reloaded when selected again. Media and Web Animations pause at once.
  const suspendTab = (t, force = false) => {
    if (!t || (t === cur && !force)) return;
    clearTimeout(t.suspendTimer);
    t.suspendTimer = setTimeout(() => {
      if ((t === cur && !force) || !tabs.includes(t)) return;
      t.ytCtl?.abort(); t.ytCtl = null;
      try {
        const frame = t.frame;
        const doc = frame?.contentDocument;
        if (doc) {
          t.restoreScroll = [frame.contentWindow.scrollX || 0, frame.contentWindow.scrollY || 0];
          doc.querySelectorAll('video,audio').forEach(media => { try { media.pause(); } catch (e) {} });
        }
      } catch (e) {}
      t.el.querySelectorAll('video,audio').forEach(media => { try { media.pause(); } catch (e) {} });
      if (t.frame) {
        t.frame.onload = null;
        t.frame.remove();
        t.frame = null;
        t.pausedAnimations = [];
        t.suspended = true;
        renderTabs();
      } else if (t.url && t.el.querySelector('.ytplay')) {
        t.el.querySelectorAll('video,audio').forEach(media => {
          try { media.pause(); media.removeAttribute('src'); media.load(); } catch (e) {}
        });
        t.el.innerHTML = '<div class="notice"><p class="muted">Tab paused to save system resources. Select this tab to resume.</p></div>';
        t.suspended = true;
      }
    }, 8000);
  };
  const pauseTabWork = t => {
    if (!t || t === cur) return;
    try {
      const doc = t.frame?.contentDocument;
      if (doc) {
        doc.querySelectorAll('video,audio').forEach(media => { try { media.pause(); } catch (e) {} });
        t.pausedAnimations = doc.getAnimations({ subtree: true }).filter(a => a.playState === 'running');
        t.pausedAnimations.forEach(a => { try { a.pause(); } catch (e) {} });
      }
    } catch (e) {}
    t.el.querySelectorAll('video,audio').forEach(media => { try { media.pause(); } catch (e) {} });
  };
  const resumeTab = t => {
    if (!t || !t.suspended || !t.url || !tabs.includes(t)) return;
    const url = t.url;
    const force = t.pageWanted ? 'page' : t.direct ? 'direct' : t.engine;
    t.suspended = false;
    navigate(t, url, true, force);
  };
  const select = t => {
    const previous = cur;
    if (previous && previous !== t) {
      pauseTabWork(previous);
      suspendTab(previous);
    }
    clearTimeout(t.suspendTimer);
    cur = t;
    tabs.forEach(x => x.el.style.display = x === t ? '' : 'none');
    u.value = t.url || '';
    renderTabs(); renderBookmarks(); renderPx(); renderOmniSite(); applyZoom(t);
    if (t.suspended && t.url) {
      resumeTab(t);
    } else if (t.pausedAnimations?.length) {
      t.pausedAnimations.forEach(a => { try { a.play(); } catch (e) {} });
      t.pausedAnimations = [];
    }
  };
  // priv: a private tab — nothing it visits is saved to history.
  const newTab = (url, priv) => {
    const el = document.createElement('div'); el.className = 'page'; pages.appendChild(el);
    const t = { el, url: '', title: priv ? 'Private Tab' : 'New Tab', frame: null, private: !!priv, zoom: 100, loading: false, suspended: false, suspendTimer: null }; tabs.push(t); select(t);
    url ? navigate(t, url) : home(t);
    return t;
  };
  // Keep target=_blank and window.open navigation inside this Web-OS browser.
  const onProxiedOpen = event => {
    if (event.origin !== location.origin || !event.data || typeof event.data.__hitboyOpenUrl !== 'string') return;
    const owner = tabs.find(tab => tab.frame && tab.frame.contentWindow === event.source);
    if (!owner || !/^https?:\/\//i.test(event.data.__hitboyOpenUrl)) return;
    try {
      const parsed = new URL(event.data.__hitboyOpenUrl);
      const destination = WebProxy.decode(parsed.pathname + parsed.search + parsed.hash) || parsed.href;
      if (!/^https?:$/.test(new URL(destination).protocol)) return;
      newTab(destination, owner.private);
    } catch (error) { console.warn('[Web-OS browser] Ignored invalid popup URL:', error); }
  };
  window.addEventListener('message', onProxiedOpen);
  win.cleanup.push(() => window.removeEventListener('message', onProxiedOpen));
  const closeTab = t => {
    clearTimeout(t.suspendTimer);
    t.ytCtl?.abort();
    t.frame?.remove();
    const i = tabs.indexOf(t); t.el.remove(); tabs.splice(i, 1);
    if (!tabs.length) return opts.single ? WM.close(win.id) : newTab();
    if (cur === t) select(tabs[Math.max(0, i - 1)]); else renderTabs();
  };
  const home = t => {
    clearTimeout(t.suspendTimer);
    t.ytCtl?.abort(); t.ytCtl = null;
    t.suspended = false;
    t.url = ''; t.title = 'New Tab'; t.frame = null; t.el.innerHTML = homeHtml();
    const q = t.el.querySelector('.nt-q input');
    q.onkeydown = e => e.key === 'Enter' && q.value.trim() && navigate(t, toUrl(q.value));
    t.el.querySelector('.shortcuts').onclick = e => { const c = e.target.closest('[data-url]'); if (c) navigate(t, c.dataset.url); };
    t.el.querySelector('.nt-recent-list')?.addEventListener('click', e => {
      const remove = e.target.closest('[data-remove-recent]');
      if (remove) {
        e.preventDefault(); e.stopPropagation();
        const url = remove.dataset.removeRecent;
        OS.set({ history: (OS.cfg.history || []).filter(h => h.url !== url) });
        remove.closest('.nt-recent-item')?.remove();
        if (!t.el.querySelector('.nt-recent-list')?.children.length) t.el.querySelector('.nt-recent')?.remove();
        return;
      }
      const b = e.target.closest('[data-url]');
      if (b) navigate(t, b.dataset.url);
    });
    t.el.querySelector('[data-clear-recent]')?.addEventListener('click', () => {
      OS.set({ history: [] });
      t.el.querySelector('.nt-recent')?.remove();
    });
    if (proxyOn()) OS.proxyStatus().then(([ok, m]) => { const s = t.el.querySelector('.nt-status'); if (s) { s.textContent = m; s.previousElementSibling.className = 'dot ' + (ok ? 'ok' : 'bad'); } });
    if (t === cur) { u.value = ''; renderTabs(); renderBookmarks(); setTimeout(() => q.focus()); }
  };
  const findVideo = (doc, depth = 0) => {
    if (!doc || depth > 4) return null;
    const video = doc.querySelector('video');
    if (video) return video;
    for (const frame of doc.querySelectorAll('iframe')) {
      try { const inner = findVideo(frame.contentDocument, depth + 1); if (inner) return inner; } catch (e) {}
    }
    return null;
  };
  const youtubeBlocked = (t, ctl) => new Promise(resolve => {
    const start = performance.now();
    const tick = () => {
      if (ctl.signal.aborted) return resolve(false);
      let doc = null;
      try { doc = t.frame?.contentDocument; } catch (e) {}
      if (doc) {
        const video = findVideo(doc);
        if (video && (video.currentTime > 0.2 || (video.readyState >= 2 && video.duration > 0 && !/not a bot/i.test(doc.documentElement?.innerHTML || '')))) {
          video.muted = false;
          video.play?.().catch(() => {});
          return resolve(false);
        }
        const blob = (doc.body?.innerText || '') + '\n' + (doc.documentElement?.innerHTML || '').slice(0, 250000);
        if (/confirm you.?re not a bot|sign in to confirm|unusual traffic from|There was an error loading/i.test(blob)) return resolve(true);
      }
      if (performance.now() - start > 8000) resolve(!doc || !findVideo(doc));
      else setTimeout(tick, 400);
    };
    tick();
  });
  // The watch page is the real YouTube page. This server's address often gets "Sign in to confirm you're not a bot",
  // and then the same video plays here from the file YouTube (or a mirror) hands back.
  const playYouTube = async (t, url, id, because) => {
    t.ytCtl?.abort();
    const ctl = new AbortController(); t.ytCtl = ctl;
    t.direct = false; t.url = url; t.title = 'YouTube'; t.frame = null; t.engine = null;
    if (t === cur) { u.value = url; renderTabs(); renderBookmarks(); renderPx(); }
    loading(true);
    t.el.innerHTML = `<div class="ytplay"><div class="ytstage"><video controls playsinline preload="metadata" muted></video><div class="ytwait">Finding a playable video…</div></div>
      <div class="ytmeta"><b class="yttitle">YouTube</b><span class="ytauthor muted small"></span>${because ? `<span class="muted small ytwhy">${esc(because)}</span>` : ''}<button type="button" class="ghost small" data-yt="sound">Sound on</button><button type="button" class="ghost small" data-yt="page">Open YouTube page</button></div></div>`;
    const video = t.el.querySelector('video'), wait = t.el.querySelector('.ytwait'), audio = document.createElement('audio');
    video.preload = 'metadata';
    audio.hidden = true; audio.preload = 'none'; audio.muted = true;
    t.el.querySelector('.ytplay').appendChild(audio);
    t.el.querySelector('[data-yt=page]').onclick = () => navigate(t, url, false, 'page');
    const soundButton = t.el.querySelector('[data-yt=sound]');
    soundButton.onclick = () => {
      if (audio.src) {
        audio.muted = !audio.muted;
        soundButton.textContent = audio.muted ? 'Sound on' : 'Mute';
        if (!audio.muted && !video.paused) audio.play().catch(() => {});
      } else {
        video.muted = !video.muted;
        soundButton.textContent = video.muted ? 'Sound on' : 'Mute';
      }
    };
    const fail = msg => {
      if (ctl.signal.aborted || !tabs.includes(t)) return;
      loading(false); wait.hidden = false; wait.textContent = msg;
      let actions = t.el.querySelector('.yt-recovery');
      if (!actions) {
        actions = document.createElement('div'); actions.className = 'yt-recovery';
        actions.innerHTML = '<button type="button" data-retry>Retry video</button><button type="button" data-page>Open YouTube page</button><button type="button" data-external>Open YouTube externally</button>';
        t.el.querySelector('.ytmeta')?.appendChild(actions);
        actions.querySelector('[data-retry]').onclick = () => playYouTube(t, url, id, '');
        actions.querySelector('[data-page]').onclick = () => navigate(t, url, false, 'page');
        actions.querySelector('[data-external]').onclick = () => window.open(url, '_blank', 'noopener,noreferrer');
      }
    };
    const request = new AbortController();
    const abortRequest = () => request.abort();
    ctl.signal.addEventListener('abort', abortRequest, { once: true });
    const timeout = setTimeout(() => request.abort(), 18000);
    try {
      const r = await fetch(BASE + 'api/youtube?v=' + encodeURIComponent(id), { signal: request.signal, headers: { accept: 'application/json' } });
      const data = await r.json().catch(() => ({}));
      if (ctl.signal.aborted) return;
      if (!r.ok || !data.video) throw new Error(data.error || 'This video has no playable file.');
      t.title = data.title || 'YouTube';
      t.el.querySelector('.yttitle').textContent = t.title;
      t.el.querySelector('.ytauthor').textContent = [data.author, data.quality].filter(Boolean).join(' · ');
      if (t === cur) renderTabs();
      video.muted = !!data.audio;
      soundButton.hidden = !data.audio;
      if (data.audio) {
        audio.src = data.audio;
        const sync = () => {
          if (audio.readyState < 1) return;
          try { if (Math.abs((audio.currentTime || 0) - (video.currentTime || 0)) > 0.5) audio.currentTime = video.currentTime; } catch (e) {}
        };
        video.addEventListener('play', () => {
          sync();
          if (!audio.muted) audio.play().catch(() => {});
        });
        video.addEventListener('pause', () => audio.pause());
        video.addEventListener('ended', () => audio.pause());
        video.addEventListener('seeking', sync);
        video.addEventListener('timeupdate', sync);
        video.addEventListener('ratechange', () => { audio.playbackRate = video.playbackRate || 1; });
        audio.addEventListener('loadedmetadata', sync, { once: true });
        video.addEventListener('volumechange', () => { audio.volume = video.volume; });
      }
      video.onloadedmetadata = () => { if (!ctl.signal.aborted) { wait.hidden = true; loading(false); } };
      video.onerror = () => fail('The video stream could not be decoded. Try the YouTube page or open it externally.');
      video.src = data.video;
      video.load();
      if (!t.private) addHistory(t.url, t.title);
      setTimeout(() => {
        if (!ctl.signal.aborted && video.readyState === 0 && !video.error) fail('The video is taking too long to load. Try again or open the YouTube page.');
      }, 12000);
    } catch (e) {
      if (ctl.signal.aborted) return;
      fail(request.signal.aborted ? 'The video lookup timed out. Try again or open the YouTube page.' : (e.message || 'The video did not load.'));
    } finally {
      clearTimeout(timeout);
      ctl.signal.removeEventListener('abort', abortRequest);
    }
  };
  const openYouTube = async (t, url, id) => {
    t.ytCtl?.abort();
    const ctl = new AbortController(); t.ytCtl = ctl;
    if (!proxyOn()) return playYouTube(t, url, id, '');
    if (!t.pageWanted) {
      return playYouTube(t, url, id, 'Plays as a video file so the bot check does not interrupt playback. Use Open the YouTube page for the full site.');
    }
    await navigate(t, url, false, 'ytpage');
    if (ctl.signal.aborted) return;
    if (await youtubeBlocked(t, ctl)) {
      if (!ctl.signal.aborted) return playYouTube(t, url, id, 'YouTube asked this server to sign in, so the video is playing here.');
    } else if (!ctl.signal.aborted) t.pageWanted = false;
  };
  // force: 'hitboy' or 'scramjet' picks the page engine, 'direct' skips the proxy,
  // 'page' opens a YouTube watch page and leaves it there, 'ytpage' is the same load used before the file fallback.
  const navigate = async (t, url, retry, force) => {
    const navigationId = t.navigationId = (t.navigationId || 0) + 1;
    clearTimeout(t.suspendTimer);
    clearTimeout(t.loadTimer); clearTimeout(t.blankTimer);
    t.frame?.remove(); t.frame = null;
    t.suspended = false;
    if (!retry) t.retried = false;
    if (force !== 'ytpage') { t.ytCtl?.abort(); t.ytCtl = null; }
    if (force === 'page' || force === 'ytpage') t.pageWanted = true; else t.pageWanted = false;
    const vid = ['page', 'ytpage', 'direct', 'file', 'hitboy', 'scramjet'].includes(force) ? null : youtubeId(url);
    if (vid) return openYouTube(t, url, vid);
    const direct = force === 'direct' || !proxyOn(); t.direct = direct;
    t.url = url; t.title = hostOf(url);
    t.loading = true;
    renderTabs();
    let src = url;
    loading(true);
    if (!direct) {
      const pendingEngine = force === 'scramjet' || force === 'hitboy' ? force : WebProxy.engineFor(url);
      t.el.innerHTML = `<div class="browser-loading"><span class="spinner"></span><b>Connecting with ${engineName(pendingEngine)}</b><span class="muted small">Preparing the proxy connection…</span></div>`;
      try {
        await WebProxy.ready();
        if (t.navigationId !== navigationId || !tabs.includes(t)) return;
        if (t !== cur) {
          t.loading = false;
          t.suspended = true;
          loading(false);
          renderTabs();
          return;
        }
        t.engine = force === 'scramjet' || force === 'hitboy' ? force : WebProxy.engineFor(url);
        src = WebProxy.encode(url, t.engine);
      }
      catch (e) {
        t.loading = false;
        loading(false);
        t.el.innerHTML = `<div class="notice"><h3>Can't reach the proxy</h3><p class="muted">${esc(e.message)}</p>
          <p class="muted">This site's server didn't answer. Refresh, or turn the proxy off and load the page directly.</p>
          <div class="row"><button class="primary" data-act="settings">Open proxy settings</button><button data-act="direct">Load directly</button></div></div>`;
        t.el.querySelector('[data-act=settings]').onclick = () => OS.launch('settings', 'proxy');
        t.el.querySelector('[data-act=direct]').onclick = () => { OS.set({ proxy: false }); renderPx(); navigate(t, url); };
        return;
      }
    }
    if (t === cur) { u.value = url; renderTabs(); renderBookmarks(); renderPx(); }
    t.el.innerHTML = '<div class="page-zoom"></div>';
    const wrap = t.el.firstChild;
    const f = document.createElement('iframe');
    f.dataset.engine = t.engine || '';
    f.setAttribute('allow', 'autoplay; fullscreen; clipboard-write; gamepad; encrypted-media; cross-origin-isolated');
    f.setAttribute('sandbox', 'allow-scripts allow-same-origin allow-forms allow-popups allow-popups-to-escape-sandbox allow-modals allow-pointer-lock allow-downloads allow-presentation');
    // The allow attribute already grants fullscreen; the legacy boolean attribute
    // is redundant and triggers Chromium's "allow takes precedence" warning.
    f.src = src; wrap.appendChild(f); t.frame = f;
    applyZoom(t);
    t.loadTimer = !direct && setTimeout(() => {
      if (t.frame !== f || !t.loading) return;
      let plain = '';
      try { plain = f.contentDocument?.body?.innerText?.trim() || ''; } catch (e) {}
      showFailNotice(t, url, plain || 'The proxy did not finish loading this page.');
    }, /(^|\.)spotify\.com$/.test(new URL(url).hostname) ? 60000 : 30000);
    f.onerror = () => {
      if (t.frame === f) showFailNotice(t, url, 'The browser could not load the proxied page.');
    };
    f.onload = () => {
      if (t.frame !== f || t.navigationId !== navigationId) return;
      clearTimeout(t.loadTimer);
      // The proxy rewrites remote pages onto this origin, so install the guard from
      // the parent even when the remote site's CSP blocks inline injected scripts.
      try {
        f.contentDocument?.addEventListener('contextmenu', e => e.preventDefault(), true);
        const frameDoc = f.contentDocument;
        // Proxied pages share this origin, so observe fullscreen changes inside
        // the game's own document as well as the outer browser document.
        const syncFrameFullscreen = () => onBrowserFullscreenChange();
        frameDoc?.addEventListener('fullscreenchange', syncFrameFullscreen);
        frameDoc?.addEventListener('webkitfullscreenchange', syncFrameFullscreen);
      } catch (e) {}
      if (t.restoreScroll) {
        const [sx, sy] = t.restoreScroll;
        t.restoreScroll = null;
        try { f.contentWindow.scrollTo(sx, sy); } catch (e) {}
      }
      t.loading = false;
      loading(false);
      try { // same-origin when proxied: read the real URL and title
        const real = WebProxy.decode(f.contentWindow.location.pathname + f.contentWindow.location.search + f.contentWindow.location.hash);
        if (real) t.url = real;
        const plain = (f.contentDocument?.body?.innerText || '').trim();
        if (/^There was an error loading this page\./.test(plain)) { showFailNotice(t, url, plain); return; }
        t.title = f.contentDocument.title || hostOf(t.url);
        renderOmniSite();
        const clicked = youtubeId(t.url);
        if (clicked && !t.pageWanted) return openYouTube(t, t.url, clicked);
        // links that try to open new windows open as new tabs instead
        f.contentWindow.open = (href) => { if (href) { const target = new URL(href, t.url); newTab(WebProxy.decode(target.pathname + target.search + target.hash) || target.href, t.private); } return null; };
      } catch (e) {
        t.loading = false;
        // A site may navigate or install a protected window.open during startup.
        // Metadata inspection failures alone do not mean the network request failed.
        console.debug('Page metadata unavailable', e);
      }
      if (t === cur) { u.value = t.url; renderBookmarks(); renderPx(); renderOmniSite(); } renderTabs();
      if (!t.private) addHistory(t.url, t.title);
      // Some proxy failures resolve as a successful but completely empty document.
      // Give SPA/game bootstraps time to mount before presenting recovery actions.
      if (!direct) t.blankTimer = setTimeout(() => {
        if (t.frame !== f || !tabs.includes(t)) return;
        try {
          const doc = f.contentDocument, pageBody = doc?.body;
          if (!pageBody) return showFailNotice(t, url, 'The proxy returned an empty document.');
          const visibleContent = pageBody.innerText?.trim() ||
            pageBody.querySelector('canvas,video,iframe,svg,img,object,embed,main,[role="main"]') ||
            pageBody.children.length > 1 ||
            (pageBody.innerHTML || '').trim().length > 1200;
          if (!visibleContent) showFailNotice(t, url, 'The site returned a blank page. Try the other proxy engine or load it directly.');
        } catch (e) {}
      }, /(^|\.)spotify\.com$/.test(new URL(url).hostname) ? 45000 : 15000);
    };
  };
  const onProxyEngineChange = e => {
    if (!cur?.url) return;
    // Apply engine/transport changes to the current tab instead of opening a new one.
    const requested = e.detail?.engine;
    const force = !proxyOn() ? 'direct' : (WebProxy.ENGINES[requested] ? requested : undefined);
    navigate(cur, cur.url, true, force);
  };
  window.addEventListener('hitboy:proxy-engine-change', onProxyEngineChange);
  win.cleanup.push(() => window.removeEventListener('hitboy:proxy-engine-change', onProxyEngineChange));

  const addHistory = (url, title) => {
    const h = (OS.cfg.history || []).filter(x => x.url !== url); h.unshift({ url, title, at: Date.now() }); OS.set({ history: h.slice(0, 100) });
  };

  u.onkeydown = e => { if (e.key === 'Enter' && u.value.trim()) navigate(cur, toUrl(u.value)); };
  u.onfocus = () => u.select();
  $b('.bk').onclick = () => { try { cur.frame.contentWindow.history.back(); } catch (e) {} };
  $b('.fw').onclick = () => { try { cur.frame.contentWindow.history.forward(); } catch (e) {} };
  $b('.rl').onclick = () => cur.url ? navigate(cur, cur.url) : home(cur);
  $b('.hm').onclick = () => home(cur);
  $b('.newtab').onclick = () => newTab();
  $b('.tablist').onclick = e => { const x = e.target.closest('[data-x]'); if (x) return closeTab(tabs[x.dataset.x]); const el = e.target.closest('.tab'); if (el) select(tabs[el.dataset.i]); };
  $b('.tablist').onauxclick = e => { const el = e.target.closest('.tab'); if (el && e.button === 1) closeTab(tabs[el.dataset.i]); };
  $b('.tablist').oncontextmenu = e => {
    const el = e.target.closest('.tab');
    if (!el) return;
    e.preventDefault();
    const t = tabs[el.dataset.i];
    if (!t) return;
    const r = el.getBoundingClientRect();
    OS.menu($('#ctx-menu'), [
      ['plus', 'New tab', () => newTab()],
      ...(t.url ? [['reload', 'Reload', () => navigate(t, t.url, true)], ['file', 'Duplicate tab', () => newTab(t.url, t.private)]] : []),
      '-', ['close', 'Close tab', () => closeTab(t)],
    ], r.left, r.bottom + 2);
  };
  $b('.bm').onclick = () => {
    if (!cur.url) return; let bms = OS.cfg.bookmarks || [];
    bms = bms.some(b => b.url === cur.url) ? bms.filter(b => b.url !== cur.url) : [...bms, { url: cur.url, title: cur.title || cur.url }];
    OS.set({ bookmarks: bms }); renderBookmarks();
  };
  $b('.bmbar').onclick = e => { const b = e.target.closest('button'); if (b) navigate(cur, OS.cfg.bookmarks[b.dataset.i].url); };
  // Proxy menu: on/off, open the same page in the other engine, load without the proxy, copy the address, private tab.
  $b('.px').onclick = e => {
    const r = e.currentTarget.getBoundingClientRect(), on = proxyOn(), page = cur.url && cur.url.startsWith('http');
    const other = cur.engine === 'scramjet' ? 'hitboy' : 'scramjet';
    OS.menu($('#ctx-menu'), [
      ['shield', on ? 'Turn proxy off' : 'Turn proxy on', () => { OS.set({ proxy: !on }); renderPx(); if (cur.url) navigate(cur, cur.url); else home(cur); }],
      ...(page && on ? [['reload', 'Open this page with ' + engineName(other), () => { OS.set({ engine: other }); navigate(cur, cur.url, true, other); }],
        ['external', 'Load this page without the proxy', () => navigate(cur, cur.url, false, 'direct')]] : []),
      ...(page ? [['file', 'Copy page address', () => navigator.clipboard?.writeText(cur.url).then(() => OS.toast('Address copied'))]] : []),
      '-', ['user', 'New private tab', () => newTab(undefined, true)], ['settings', 'Proxy settings…', () => OS.launch('settings', 'proxy')],
    ], r.left, r.bottom + 4);
  };
  $b('.pop').onclick = async () => {
    if (!cur.url) return;
    let url = cur.url;
    if (proxyOn()) { try { await WebProxy.ready(); url = location.origin + WebProxy.encode(cur.url); } catch (e) {} }
    OS.openBlank(url);
  };
  $b('.zm-in').onclick = () => bumpZoom(1);
  $b('.zm-out').onclick = () => bumpZoom(-1);
  $b('.hist').onclick = e => {
    const r = e.currentTarget.getBoundingClientRect();
    const items = (OS.cfg.history || []).slice(0, 14);
    OS.menu($('#ctx-menu'), [
      ['trash', 'Clear browsing history', () => {
        OS.set({ history: [] });
        tabs.filter(t => !t.url).forEach(home);
        OS.toast('Browsing history cleared.');
      }],
      ...(items.length ? ['-', ...items.map(h => ['web', (h.title || hostOf(h.url)).slice(0, 36), () => navigate(cur, h.url)])] : ['-', ['web', 'No recent pages', () => {}]]),
    ], r.left - 40, r.bottom + 4);
  };
  body.tabIndex = -1;
  body.addEventListener('keydown', e => {
    if (WM.focused() !== win) return;
    if (e.ctrlKey && e.key.toLowerCase() === 'l') { e.preventDefault(); u.focus(); u.select(); }
    else if (e.ctrlKey && e.key.toLowerCase() === 't' && !opts.single) { e.preventDefault(); newTab(); }
    else if (e.ctrlKey && e.key.toLowerCase() === 'w' && !opts.single && tabs.length > 1) { e.preventDefault(); closeTab(cur); }
    else if (e.ctrlKey && e.key.toLowerCase() === 'r') { e.preventDefault(); cur?.url ? navigate(cur, cur.url, true) : home(cur); }
    else if (e.ctrlKey && (e.key === '=' || e.key === '+')) { e.preventDefault(); bumpZoom(1); }
    else if (e.ctrlKey && e.key === '-') { e.preventDefault(); bumpZoom(-1); }
  });
  win.el.addEventListener('mousedown', () => body.focus({ preventScroll: true }));
  win.onMinimize = () => { if (cur) { pauseTabWork(cur); suspendTab(cur, true); } };
  win.onRestore = () => { if (cur?.suspended) resumeTab(cur); };
  // Games request fullscreen from inside their iframe. The browser's document
  // promotes that iframe to the fullscreen top layer; track it so window chrome
  // and zoom controls can stay out of the way and restore cleanly on Escape.
  const onBrowserFullscreenChange = () => {
    const active = document.fullscreenElement || document.webkitFullscreenElement;
    const gameTab = tabs.find(t => {
      if (!t.frame) return false;
      if (active === t.frame) return true;
      // A proxied page can expose its own fullscreen element in the child document.
      // Check it too, so event ordering between nested documents cannot hide the game.
      try {
        const inner = t.frame.contentDocument?.fullscreenElement || t.frame.contentDocument?.webkitFullscreenElement;
        return !!inner;
      } catch (e) { return false; }
    });
    win.el.classList.toggle('browser-game-fullscreen', !!gameTab);
    for (const t of tabs) t.el?.classList.toggle('game-fullscreen', t === gameTab);
  };
  document.addEventListener('fullscreenchange', onBrowserFullscreenChange);
  document.addEventListener('webkitfullscreenchange', onBrowserFullscreenChange);
  const onDocumentVisibility = () => {
    if (document.hidden) { if (cur) { pauseTabWork(cur); suspendTab(cur, true); } }
    else if (cur?.suspended) resumeTab(cur);
  };
  document.addEventListener('visibilitychange', onDocumentVisibility);
  win.cleanup.push(() => {
    document.removeEventListener('visibilitychange', onDocumentVisibility);
    document.removeEventListener('fullscreenchange', onBrowserFullscreenChange);
    document.removeEventListener('webkitfullscreenchange', onBrowserFullscreenChange);
    for (const t of tabs) {
      clearTimeout(t.suspendTimer);
      t.ytCtl?.abort();
      t.frame?.remove();
    }
  });
  renderPx(); newTab(opts.url);
}

// App Store catalog: web apps that open through the proxy browser in app mode.
const STORE = [
  { id: 'youtube', img: 'youtube', name: 'YouTube', mono: 'YT', bg: '#dc2626', desc: 'Videos and music', url: 'https://www.youtube.com', cat: 'Entertainment' },
  { id: 'spotify', img: 'spotify', name: 'Spotify', mono: 'Sp', bg: '#16a34a', desc: 'Music and podcasts', url: 'https://open.spotify.com', cat: 'Entertainment' },
  { id: 'twitch', img: 'gnome-twitch', name: 'Twitch', mono: 'Tw', bg: '#7c3aed', desc: 'Live streams', url: 'https://www.twitch.tv', cat: 'Entertainment' },
  { id: 'soundcloud', img: 'soundcloud', name: 'SoundCloud', mono: 'SC', bg: '#ea580c', desc: 'Independent music', url: 'https://soundcloud.com', cat: 'Entertainment' },
  { id: 'discord', img: 'discord', name: 'Discord', mono: 'Dc', bg: '#5865f2', desc: 'Chat with friends', url: 'https://discord.com/app', cat: 'Social' },
  { id: 'reddit', img: 'reddit', name: 'Reddit', mono: 'R', bg: '#ff4500', desc: 'Communities', url: 'https://www.reddit.com', cat: 'Social' },
  { id: 'tiktok', img: 'tiktok', name: 'TikTok', mono: 'Tk', bg: '#18181b', desc: 'Short videos', url: 'https://www.tiktok.com', cat: 'Social' },
  { id: 'poki', name: 'Poki', mono: 'Po', bg: '#0ea5e9', desc: 'Browser games', url: 'https://poki.com', cat: 'Games' },
  { id: 'crazygames', name: 'CrazyGames', mono: 'CG', bg: '#9333ea', desc: 'Browser games', url: 'https://www.crazygames.com', cat: 'Games' },
  { id: 'coolmath', name: 'Coolmath Games', mono: 'CM', bg: '#0284c7', desc: 'Puzzle and logic games', url: 'https://www.coolmathgames.com', cat: 'Games' },
  { id: 'scratch', img: 'scratch', name: 'Scratch', mono: 'Sc', bg: '#f59e0b', desc: 'Make games and animations', url: 'https://scratch.mit.edu', cat: 'Create' },
  { id: 'github', img: 'github-desktop', name: 'GitHub', mono: 'GH', bg: '#27272a', desc: 'Code hosting', url: 'https://github.com', cat: 'Create' },
  { id: 'vscode', img: 'visual-studio-code', name: 'VS Code', mono: 'VS', bg: '#0078d4', desc: 'Code editor', url: 'https://vscode.dev', cat: 'Create' },
  { id: 'photopea', img: 'gimp', name: 'Photopea', mono: 'Pp', bg: '#0d9488', desc: 'Photo editor', url: 'https://www.photopea.com', cat: 'Create' },
  { id: 'wikipedia', img: 'wikipedia', name: 'Wikipedia', mono: 'W', bg: '#3f3f46', desc: 'Encyclopedia', url: 'https://en.wikipedia.org', cat: 'Tools' },
  { id: 'gtranslate', img: 'google-translate', name: 'Translate', mono: 'Tr', bg: '#2563eb', desc: 'Translate text', url: 'https://translate.google.com', cat: 'Tools' },
];
const storeIcon = s => s.icon || (s.img ? realIcon(s.img) : s.fav ? favIcon(s.url) : { mono: s.mono, bg: s.bg });
const storeApp = s => ({ name: s.name, icon: storeIcon(s), cat: 'Installed', w: 1000, h: 680, run: (b, w) => BrowserApp(b, w, { url: s.url, single: true, title: s.name }) });

// Settings → Proxy → Test: checks this site's server, then loads a few well-known sites through the proxy and explains failures.
async function proxyTest(out) {
  const row = (name, ok, note) => out.insertAdjacentHTML('beforeend', `<div class="pt-row"><span class="dot ${ok === null ? '' : ok ? 'ok' : 'bad'}"></span><b>${esc(name)}</b><span class="muted small">${esc(note)}</span></div>`);
  out.innerHTML = '';
  const u = WebProxy.ownWisp();
  { const t0 = performance.now(), ok = await WebProxy.probe(u, 4000); row('This site', ok, ok ? `connected in ${Math.round(performance.now() - t0)} ms` : 'no answer'); }
  try { await WebProxy.ready(); } catch (e) { return row('Proxy', false, e.message); }
  row('Server', null, location.host);
  {
    const t0 = performance.now();
    try {
      const r = await fetch(BASE + 'api/youtube?v=jNQXAC9IVRw');
      const data = await r.json();
      const ms = Math.round(performance.now() - t0);
      row('YouTube videos', !!(r.ok && data.video), r.ok && data.video ? `plays in the browser · ${ms} ms` : (data.error || 'no playable video'));
    } catch (e) { row('YouTube videos', false, e.message); }
  }
  const blocked = (t, r) => r.status === 403 || r.status === 429 || /Just a moment|cf-chl|blocked by network security|Access Denied/i.test(t);
  // Exercise the actual service-worker page routes, not just BareMux's raw fetch.
  // This catches regressions in each engine's URL encoder and fetch handler.
  const fetchEngineProbe = async (engine, name, url) => {
    const ctl = new AbortController(), timer = setTimeout(() => ctl.abort(), 12000);
    const started = performance.now();
    try {
      const route = WebProxy.encode(url, engine);
      const r = await fetch(route, { signal: ctl.signal, headers: { accept: 'text/html' } });
      const text = await r.text();
      const ms = Math.round(performance.now() - started);
      if (blocked(text, r)) row(`${engineName(engine)} · ${name}`, false, `the site blocked this server (HTTP ${r.status})`);
      else row(`${engineName(engine)} · ${name}`, r.ok && /text\/html/i.test(r.headers.get('content-type') || ''), `HTTP ${r.status} · ${ms} ms`);
    } catch (e) { row(`${engineName(engine)} · ${name}`, false, e.name === 'AbortError' ? 'timed out after 12 seconds' : e.message.slice(0, 120)); }
    finally { clearTimeout(timer); }
  };
  await Promise.all(['hitboy', 'scramjet'].flatMap(engine => [
    ['Discord', 'https://discord.com/'], ['YouTube', 'https://www.youtube.com/'], ['Spotify', 'https://open.spotify.com/'],
    ['GTA V · 87G', 'https://gta5-87g.pages.dev/'], ['GTA V · PlayGTA5', 'https://playgta5.com/'],
    ['Inxanity Labs', 'https://www.inxanitylabs.com/games'], ['WebPorts', 'https://wasm.rip/https://webports.org/'],
  ].map(([name, url]) => fetchEngineProbe(engine, name, url))));
  const client = new BareMux.BareClient((await WebProxy.prepareBareMux()).getInnerPort());
  const tests = [
    ['Google', 'https://www.google.com/'], ['Wikipedia', 'https://en.wikipedia.org/wiki/Main_Page'],
    ['Discord', 'https://discord.com/'], ['Spotify', 'https://open.spotify.com/'], ['Twitch', 'https://www.twitch.tv/'], ['Poki', 'https://poki.com/'], ['GitHub', 'https://github.com/'],
    ['Reddit', 'https://www.reddit.com/'], ['TikTok', 'https://www.tiktok.com/'], ['Crunchyroll', 'https://www.crunchyroll.com/'],
    ['GTA V · 87G', 'https://gta5-87g.pages.dev/'], ['Inxanity Labs', 'https://www.inxanitylabs.com/games'], ['WebPorts', 'https://wasm.rip/https://webports.org/'],
  ];
  for (const [name, url, check] of tests) {
    const t0 = performance.now();
    try {
      const r = await Promise.race([client.fetch(url), new Promise((_, no) => setTimeout(() => no(new Error('timed out')), 15000))]);
      const text = await r.text(), ms = Math.round(performance.now() - t0), extra = check?.(text, r);
      if (extra) row(name, false, extra);
      else if (blocked(text, r)) row(name, false, `the site blocked this server (HTTP ${r.status})`);
      else row(name, r.status < 400, `HTTP ${r.status} · ${ms} ms`);
    } catch (e) { row(name, false, /handshake|eof|reset|closed/i.test(e.message) ? 'the site or this server closed the connection' : e.message.slice(0, 120)); }
  }
}
