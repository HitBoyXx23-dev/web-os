// HitBoy Proxy transport: carries proxied traffic over Wisp with end-to-end encrypted TLS, using two TLS
// stacks. Requests go through libcurl.js first; if a site's connection fails there (for example
// "SSL connect error"), the request is retried with Epoxy (rustls), and that site keeps using Epoxy.
// WebSockets use libcurl.js. Loaded by bare-mux: setTransport('/hitboy/transport.mjs', [{ wisp }]).
import LibcurlClient from '../libcurl/index.mjs';
import EpoxyTransport from '../epoxy/index.mjs';

// Bodies we can send a second time (streams can only be read once).
const replayable = body => body == null || typeof body === 'string' || body instanceof ArrayBuffer || ArrayBuffer.isView(body) || body instanceof Blob || body instanceof URLSearchParams || body instanceof FormData;

export default class HitBoyTransport {
  ready = false;
  constructor(opts) {
    this.wisp = opts.wisp;
    this.primary = new LibcurlClient({ websocket: opts.wisp });
    this.backup = new EpoxyTransport({ wisp: opts.wisp });
    this.useBackup = new Set(); // hosts that only work over Epoxy
    this.primaryReady = false;
  }
  async init() {
    try {
      await this.primary.init();
      this.primaryReady = true;
    } catch (error) {
      console.warn('[HitBoy Proxy] libcurl initialization failed; starting Epoxy fallback:', error?.message || error);
      await this.backupReady();
    }
    this.ready = true;
  }
  backupReady() {
    if (!this._backup) {
      this._backup = this.backup.init().catch(error => {
        this._backup = null;
        throw error;
      });
    }
    return this._backup;
  }
  async meta() {}
  async request(remote, method, body, headers, signal) {
    if (this.primaryReady && !this.useBackup.has(remote.host)) {
      try { return await this.primary.request(remote, method, body, headers, signal); }
      catch (err) {
        const retryableMethod = /^(GET|HEAD|OPTIONS)$/i.test(method);
        if (signal?.aborted || !retryableMethod || !replayable(body)) throw err;
        console.warn(`[HitBoy Proxy] ${remote.host}: ${err.message} — retrying with Epoxy`);
      }
    }
    await this.backupReady();
    const res = await this.backup.request(remote, method, body, headers, signal);
    this.useBackup.add(remote.host);
    return res;
  }
  connect(url, protocols, requestHeaders, onopen, onmessage, onclose, onerror) {
    let active = null, opened = false, failedOver = false, closed = false;
    const backup = () => {
      if (failedOver || closed) return;
      failedOver = true;
      console.warn('[HitBoy Proxy] WebSocket connection failed in libcurl.js; retrying with Epoxy.');
      this.backupReady().then(() => {
        if (closed) return;
        try {
          active = this.backup.connect(url, protocols, requestHeaders,
            value => { opened = true; onopen(value); },
            data => onmessage(data),
            (code, reason) => { if (!closed) onclose(code, reason); },
            error => { if (!closed) onerror(error || 'Epoxy WebSocket connection failed'); }
          );
        } catch (error) {
          if (!closed) onerror(error?.message || 'Epoxy WebSocket fallback failed');
        }
      }).catch(error => { if (!closed) onerror(error?.message || 'Epoxy WebSocket fallback failed'); });
    };
    try {
      if (!this.primaryReady) {
        backup();
        return [data => { if (active && !closed) return active[0](data); }, (code, reason) => { closed = true; if (active) return active[1](code, reason); }];
      }
      const primary = this.primary.connect(url, protocols, requestHeaders,
        value => { if (!failedOver && !closed) { opened = true; onopen(value); } },
        data => { if (!failedOver && !closed) onmessage(data); },
        (code, reason) => { if (!failedOver && !closed) { if (!opened) backup(); else onclose(code, reason); } },
        error => { if (!failedOver && !closed) { if (!opened) backup(); else onerror(error); } }
      );
      active = primary;
    } catch (error) {
      backup();
    }
    return [
      data => { if (active && !closed) return active[0](data); },
      (code, reason) => { closed = true; if (active) return active[1](code, reason); }
    ];
  }
}
