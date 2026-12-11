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
