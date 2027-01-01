# Assistant redesign

## Interface
- Workspace sidebar with new chat, recent conversations, and model controls.
- Multiple locally persisted conversations, migrating the previous single-chat history on first launch.
- Centered reading column, quiet assistant messages, distinct user bubbles, and a unified composer.
- Copy-response actions and responsive layout for narrower windows.
- Model selection in a dedicated settings panel.

## Models and media

- Text chat uses WebLLM with WebGPU in the browser.
- Image generation uses Hugging Face Diffusers.js with Bonsai Image (FLUX.2 Klein, Apache-2.0, approximately 3.9 GB).
- Video generation uses Hugging Face Diffusers.js with Wan 2.1 T2V 1.3B (Apache-2.0, approximately 6.7 GB). It creates real generated video frames and exports them as MP4 with WebCodecs. The current integration is text-to-video; image-to-video is not advertised until a compatible I2V checkpoint is integrated.
- All inference runs locally on the user's GPU through WebGPU. No provider API keys, Replicate, Anthropic, or server-side inference are used by the Assistant.
- The first use downloads model weights from Hugging Face and caches them in browser IndexedDB. Prompts and generated media are not uploaded to an inference server. The model download itself requires an internet connection; cached models can be reused later.
- CPU weight offload is enabled to reduce peak GPU memory use, with slower generation as the trade-off. Model sizes are large and not suitable for every GPU.
- Generated media is saved into the Web-OS virtual Files system under Pictures or Videos.

## Storage
- Conversations are saved in `novaos.aiChats`, with the active chat in `novaos.aiActiveChat`.
- Existing `novaos.aiChat` history is migrated into the first saved conversation.
- Up to 30 conversations and 40 messages per conversation are retained locally.


## Proxy engine separation
- HitBoy Proxy is the project's own `/hb/` page engine in `public/hitboy/engine.js`, with its own URL format and HTML/CSS/DOM URL rewriting.
- Scramjet remains the independent Scramjet implementation under `/scramjet/`, loaded from the vendored Scramjet package.
- Ultraviolet is not an active engine and is no longer imported or routed by the OS. Legacy `/uv/` routes are not used.
- HitBoy's custom transport adapter is `public/hitboy/transport.mjs`; it currently uses BareMux/Wisp and the libcurl/Epoxy transport libraries for network carriage. Those are transport dependencies, not the HitBoy page-rewriting engine.
- The BareMux connection is retained by `WebProxy` so it remains reachable while the service worker uses its SharedWorker port.


## Worker migration and Assistant window sizing (2026-12-11)
- The root service worker originally identified itself as `novaos-v34` through a MessageChannel version handshake.
- Startup unregisters legacy UV-scoped service workers and replaces a root worker that does not answer the current version handshake, then reloads once to discard the old controller.
- Proxy startup now waits up to 10 seconds for the new root service worker to control the page before setting up BareMux. It verifies that BareMux reports an active transport.
- The Assistant window body is a flex container with hidden overflow so the redesigned sidebar, chat log, and composer receive the full app viewport rather than relying on an overflowing auto-height body.
- The unused Ultraviolet npm dependency has been removed. The old `public/uv/` files are retained temporarily for compatibility with tabs still running the previous deployment; the active OS does not import or route them.


## Direct BareMux bridge (2026-12-11)
- The service worker no longer uses BareMux's default `clients.matchAll() -> getPort -> Promise.any()` discovery path, which allowed stale tabs to return invalid ports.
- On demand, the service worker asks open Web-OS pages for a dedicated MessagePort connected to the named `bare-mux-worker` SharedWorker. The first valid response is wrapped with `new BareMux.BareClient(port)`.
- A dead service-worker instance can recreate the bridge on the next proxied request. Stale tabs time out independently and do not block a healthy page from responding.

- The direct-port bridge originally shipped as service-worker build `novaos-v35`, forcing clients already on the earlier v34 worker to replace it and reload. The activation cleanup now preserves the separate `hitboy-settings` cache instead of deleting saved proxy preferences.

- Before creating a service-worker-side `BareClient`, the direct port is ping-validated with a bounded MessageChannel handshake. Nonresponsive ports are discarded and another active page can supply a fresh one.

- Scramjet v1 also bundles a separate BareMux client internally. Its service-worker fetch path now receives the same validated direct-port `BareClient` as HitBoy Proxy, avoiding a second independent all-tabs discovery loop inside `scramjet.all.js`.

- The Scramjet direct-client integration is shipped in service-worker build `novaos-v36`, forcing clients on v35 to replace the worker and reload.

- The v37 bridge closes invalid SharedWorker ports and any healthy candidate that loses the race to the first responsive tab, preventing unused connections from accumulating when multiple Web-OS tabs are open.

- The v38 bridge also closes a candidate port when the ping itself throws, not only when it times out or returns an invalid response. A regression test now protects the separate settings cache from activation cleanup.


## Account, setup and boot reliability

- Setup now lets the user choose a custom username independently of their display name, and the add-account screen has the same editable username field.
- Account creation validates username format and uniqueness, persists the account, and reports browser-storage failures rather than silently continuing with an unsaved account. Password changes also report persistence errors.
- Existing setup configurations that never recorded an explicit boot-menu choice are migrated to skip GRUB by default. The boot-menu preference is now explicitly recorded when selected in Setup or Settings.
- Settings switches are full-row labels, so clicking the description as well as the switch changes the setting. The native switch remains directly clickable.
- An intentionally empty account list remains empty; it no longer revives a stale legacy account entry.


## Offline cache safety

- The service worker now refuses to activate a new build if its complete offline shell cannot be added to the new cache. This leaves the previous active worker and cache available rather than silently replacing them with an incomplete shell.
- Runtime cache growth is capped at 180 entries. Older entries are evicted first when the cap is exceeded; the dedicated user-settings cache remains separate.


## Browser resource and proxy diagnostics

- The browser now pauses and suspends its active page when its OS window is minimized or the containing browser tab becomes hidden. Restoring the window reloads a suspended page. YouTube video/audio sources are detached when suspended to release network and media resources.
- Settings → Proxy → Run test now probes actual service-worker page routes through both HitBoy Proxy and Scramjet for Discord, YouTube, and Spotify, in addition to the existing YouTube video endpoint and broader transport checks. Engine probes have a 12-second timeout and report the engine and site separately.


## Scramjet-first proxy startup and Vercel diagnostics

- Scramjet is now the default page engine for users without a saved engine preference. An explicitly selected engine remains respected.
- Proxy transport initialization is idempotent: concurrent startup callers share one pending setup, and already-configured transport is not configured again. Changing the connection transport still applies the new setting.
- Desktop startup and the proxy diagnostics no longer invoke a second transport initialization after `WebProxy.ready()`; that method already initializes the controller, service worker, and transport.
- The new-tab and Settings status labels now identify Scramjet and say the relay is reachable/initialized, rather than claiming that an arbitrary website fetch has succeeded.
