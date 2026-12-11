# Assistant redesign

## Interface
- Workspace sidebar with new chat, recent conversations, and model controls.
- Multiple locally persisted conversations, migrating the previous single-chat history on first launch.
- Centered reading column, quiet assistant messages, distinct user bubbles, and a unified composer.
- Copy-response actions and responsive layout for narrower windows.
- Model selection in a dedicated settings panel.

## Models and media
- Existing local WebGPU, on-site Horde text, Claude API, and image-generation paths remain in place.
- Motion Clip is named accurately. The current pipeline generates a still image and records a short WebM with a selectable camera move (cinematic zoom, pan left, pan right, pull back).
- This is not true text-to-video generation. No video foundation-model endpoint is currently connected, so the UI explicitly says so instead of presenting image models as video models.
- Generated images and clips continue to be stored in the Web-OS virtual Files system.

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
