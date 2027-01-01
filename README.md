# HitBoy Web-OS

A desktop OS that runs in the browser: GRUB boot menu, boot splash (press Esc for the systemd log), a login screen with user accounts, a choice of desktops (Windows 11/10, macOS, GNOME/Ubuntu, KDE, a text-only console, or your own mix), quick settings, a notification center, real app icons, windows you can drag, resize and snap, light and dark themes, a real file system, and it installs as an app and works offline.

## Run it
```bash
npm install
npm start          # http://localhost:8080
```
`npm start` serves `public/` and this site's server, so the proxy browser, virtual machines, live chat and image and video generation work at `http://localhost:8080`.

## Deploy
Import the repo on **Vercel** and deploy. `vercel.json` serves `public/` and runs the server in `api/` on the same site: the proxy, VM networking, live chat, multiplayer, and image and video generation all use that deployment automatically. There is nothing to paste into Settings.

## Windows 11 in VMBox

**Not supported by the current VM engine yet.** VMBox's built-in v86 engine emulates a 32-bit x86 PC. Windows 11 x64 requires a 64-bit-capable PC emulator, UEFI firmware, a suitable virtual disk controller, and a virtual TPM 2.0 device (or a documented setup path that handles the Windows 11 requirements). Adding a Windows 11 ISO to the existing v86 machine does not make it bootable.

The Ubuntu 24.04 experiment uses container2wasm for a Linux userspace. It is not a general-purpose x86-64 PC emulator and cannot boot Windows installers.

A real Windows 11 VMBox backend needs a separate x86-64 system-emulation path, preferably a maintained WebAssembly build of QEMU with UEFI firmware, disk image support, keyboard/video input, snapshots, and a network adapter. Browser deployment must provide cross-origin isolation (COOP/COEP) if the chosen build requires SharedArrayBuffer. Expect substantial download size and much slower performance than native virtualization. For practical performance, a remote QEMU/KVM host with a browser-based console is the alternative; that requires a server with hardware virtualization and a properly licensed Windows installation.

The custom-image wizard now explicitly explains why a detected Windows 11 x64 ISO cannot boot in v86. Do not label Windows 11 as supported until a real installer has booted, completed setup, restarted from its virtual disk, and passed input, display, storage, and network checks.

### Assistant redesign

See [`docs/assistant-redesign.md`](docs/assistant-redesign.md) for the new workspace, saved conversations, model controls, and the distinction between motion clips and true video generation.

### Browser Fixes & Page Optimization

See [`docs/browser-fixes-and-page-optimization.md`](docs/browser-fixes-and-page-optimization.md) for YouTube playback stability, lower-decode-cost video selection, Pornhub proxy routing, and the Clear Browsing History control.

### Run Windows 11 through VMBox

VMBox now includes a **Windows 11 (Remote QEMU/KVM)** machine entry. It connects
to a separately deployed Windows host instead of trying to boot Windows 11 in
the 32-bit v86 emulator. See
[`infra/windows11/README.md`](infra/windows11/README.md) for the Docker Compose
deployment, KVM host checks, persistent storage, and private SSH-tunnel setup.
Create the remote VM entry in VMBox and use **Connect**; enter the HTTPS host URL
or `http://localhost:8006` when using the documented SSH tunnel. The remote
console currently opens in a separate browser tab; VMBox does not yet manage
the remote machine's lifecycle or embed its console.

## What's inside
- **Setup** — the first boot runs a setup wizard: choose your desktop, theme, account and options (proxy, boot menu, desktop icons, tab disguise). Run it again from **Settings → System** or with `setup` in the terminal.
- **Desktop styles** — pick one in setup or in **Settings → Desktop**: HitBoy (the original desktop), Windows 11, Windows 10, macOS, Ubuntu, GNOME, KDE Plasma, or **Command line**. The command line is text only: it boots with text messages to a `login:` prompt, and no windows, pop-ups or desktop appear (`startx` starts a desktop, `lock`, `logout`, `reboot` and `poweroff` work as on Linux). **Hybrid** mixes the parts freely (top bar, taskbar or dock, launcher, window buttons), with 12 themes (Arch, Ubuntu Yaru, Catppuccin, Nord, Dracula, Gruvbox, Hyprland/Wayland-style glass…), corner radius and transparency. The terminal has `desktops`, `startx` and `theme`.
- **Live Chat** — chat rooms with an online list, and **Go live** to stream your screen, camera or a Recorder scene to people in the room (peer-to-peer WebRTC). Uses this site's server, including on Vercel, and reconnects if the connection drops. Your **login username** (account password) is separate from your **name in this room**: pick it in Live Chat, HitBoy Live, Doodle Duel and Scrap Shift before you join or go live. Names are unique per room (a duplicate becomes "Sam 2"). They are stored in the browser as `novaos.nick.chat`, `novaos.nick.live`, `novaos.nick.game` (legacy `novaos.nick` still works).
- **HitBoy Live** — a streaming app: see who's live, watch with chat beside the video, or **Go live** with your screen (stream a game), camera or a Recorder scene. Streams can be listed publicly or shared by link. Video goes peer-to-peer from the streamer to each viewer.
- **Doodle Duel** — a multiplayer draw-and-guess party game for 2–10 players: the drawer picks a word, everyone else races to guess it in chat ("close!" hints, letter hints over time, points for speed), three rounds, podium at the end.
- **Public rooms** — Doodle Duel and Scrap Shift rooms (and HitBoy Live streams) can be listed so others can join without a code (`GET /party/rooms?app=game|live`).
- **Scrap Shift** — a co-op "friendslop" game for up to 8 friends: search a dark, randomly built facility with flashlights, haul scrap to the ship and meet the quota before the shift ends, while monsters hunt you: a Lurker that chases, a Statue that only moves when nobody is looking at it, and a Hoarder that steals loose scrap for its nest and attacks if you get close or hit it. Swing your shovel (Space) to stun monsters — or shove friends. Each shift is a new facility theme, with a scoreboard at the end, and a **ship shop** between shifts: spend the team's bonus on a brighter flashlight, a bigger backpack, running shoes, overtime or a teleporter that revives dead crewmates. Proximity chat, emotes, solo mode.
- **Assistant** — AI chat on this device with [WebLLM](https://webllm.mlc.ai) (needs WebGPU; free and private), on this site, or Claude Opus 5.5 with your own Anthropic API key (stored only in your browser). On-device models include the coder, Gemma, SmolLM, Hermes, DeepSeek, and math models; site text models are Qwen Coder 3B, Llama 3.2 3B, Mistral Nemo 12B, and Qwen 0.8B; image looks are Flat 2D, Nova Anime, Juggernaut, Dreamshaper, Realistic, Deliberate, Toon, Western, Ghibli, and Counterfeit, plus MOSS; a video clip is a short move of that picture; Flat 2D and the other Horde looks (not MOSS) can use an attached picture. Image and Video also include **Uncensored** and **Uncensored anime**, which turn the safety filter off, and save to Pictures or Videos. Attach a picture from the paperclip button, a paste, or a drop; it stays in the chat (saved under Pictures). Claude can look at it. The on-device model cannot see pictures.
- **Image and video generation** — in the Assistant, pick the Image or Video provider, describe a picture or a short clip and this site's server makes it (there are no separate Image and Video apps). Pictures save to Pictures, clips save to Videos. Looks include Photo, Illustration, Poster, Pixel, uncensored photo and anime, Flat 2D, Nova Anime, Juggernaut, Dreamshaper, Realistic, Deliberate, Toon, Western, Ghibli, Counterfeit, and MOSS. A video clip is a short move of that picture. Flat 2D and the other Horde looks (not MOSS) can use an attached picture. No key and no server address to enter.
- **Move apps** — drag desktop icons anywhere (they snap to a grid, swap places and stay put), drag apps along the dock or taskbar to reorder them, and drag apps from the app grid or Start menu onto the desktop (adds a shortcut) or the dock (pins it). Right-click the desktop for **Arrange Icons**, or an icon for **Remove from Desktop**.
- **HitBoy sites** — [HitBoyFlix](https://hitboyflix.vercel.app), [HitBoyStream](https://hitboystream.vercel.app) and [NaviAnime](https://navianime.vercel.app) come installed on the desktop, are in the App Store, and are at the top of Movies.
- **Run** — opens programs and game files with the right emulator: DOS `.exe`/`.com`/`.bat` and `.zip`s in DOSBox; Windows programs in a Windows 98 virtual machine with your files on drive D:; Flash `.swf` in [Ruffle](https://ruffle.rs); Python `.py` in [Pyodide](https://pyodide.org); console games you own (`.nes`, `.sfc`, `.gba`, `.md`, `.n64`…) in [EmulatorJS](https://emulatorjs.org); `.iso`/`.img` in VMBox. Also available from **Files → Run…**. Modern 64-bit Windows apps can't run in a browser.
- **VMBox** — a VirtualBox-style virtual machine manager (powered by [v86](https://github.com/copy/v86)). Create machines from templates or your own ISO / hard-disk / floppy image, set memory and networking, and run them in windows with Pause, Reset, Ctrl+Alt+Del, Save State, Screenshot and Full Screen. VMBox emulates a 32-bit x86 PC: Windows 9x/2000/XP-era systems, 32-bit Linux (i386/i686), DOS, BSD, ReactOS, Haiku and more boot; 64-bit-only ISOs (most current Linux and Windows releases) can't, and VMBox warns you when an image looks 64-bit. Memory up to 2 GB. Templates include:
  - **Ubuntu 18.04 LTS** — real Ubuntu (Ubuntu's own 4.15 kernel and packages), boots in seconds from a snapshot, internet and `apt` work through this site's server. Built from the official `i386/ubuntu:bionic` image by `scripts/build-ubuntu18.sh` (hosted in this repo).
  - **Ubuntu 24.04 LTS** — real x86-64 Ubuntu via [container2wasm](https://github.com/ktock/container2wasm); slower, terminal only, no network, opens in its own tab (it needs cross-origin isolation). Its image is built on GitHub: run the **Build Ubuntu 24.04** workflow in the Actions tab once (about 30–60 min), it commits the image, then redeploy.
  - **Arch Linux** (Arch Linux 32, boots in seconds), Tiny Core, Damn Small Linux, Android 1.6, **Windows 98** (boots in seconds), Windows 95/2000/NT 4/3.0/1.01, FreeBSD, OpenBSD, NetBSD, ReactOS, Haiku, SerenityOS, BeOS, KolibriOS, 9front, MS-DOS and FreeDOS — streamed on demand from the v86 project's public image host.
- **HitBoy Proxy browser** — tabbed browser with two page engines. **HitBoy Proxy** (`public/hitboy/engine.js`) is this site's own rewriter: it fetches the page over Wisp and rewrites links, scripts' requests, and styles so they stay on this site. **Scramjet** is a separate engine that rewrites scripts, which sites such as Discord and Spotify need. A YouTube watch, Shorts, or youtu.be link opens the real watch page through whichever engine is selected. If that page says "Sign in to confirm you're not a bot" (this server's address trips that check), the same video plays here from a normal video file. **Open the YouTube page** still loads the site itself. Traffic goes over [Wisp](https://github.com/MercuryWorkshop/wisp-js) through the HitBoy transport (`public/hitboy/transport.mjs`), end-to-end encrypted: it uses libcurl.js and automatically switches a site to Epoxy (rustls) when its connection fails there (e.g. "SSL connect error"). Choose the page engine (HitBoy Proxy or Scramjet) and connection (Automatic, libcurl only, Epoxy only, or None to turn the proxy off) in **Settings → Proxy**. The proxy uses this site's server automatically. Blocks well-known ads and trackers on proxied pages (toggle in Settings → Proxy). The proxy button in the address bar names the engine that is actually on: turn the proxy on/off, open the page with the other engine, load a page without the proxy, copy the address, and **private tabs** (nothing saved to history). Choose the search engine (DuckDuckGo, Google, Bing, Brave, Startpage) and clear proxied sites' cookies in Settings → Proxy. Bookmarks, history, new-tab page, open-in-about:blank.
- **Linux** — a quick x86 Linux terminal (Buildroot, kernel 6.8) with an [xterm.js](https://xtermjs.org) terminal, internet through this site's server, and your Home folder shared at `/mnt` (press **Save /mnt to Home** to copy changes back).
- **Classic DOS games** — Doom, Wolfenstein 3D and Commander Keen (episode 1 shareware releases) running in [js-dos](https://js-dos.com).
- **Games** — 220+ real games in categories with search: built-ins (Snake, 2048, Minesweeper, classic DOS shareware, Pixel Quest, Star Blaster, Arena Strike, Lost Isles, Doodle Duel, Scrap Shift) plus web games from their official sites — multiplayer (Minecraft Classic, Krunker, Shell Shockers, Slither.io, Bloxd.io, TETR.IO, Lichess, Skribbl.io…), action, racing, sports, puzzle, idle, strategy and sandbox. The hub shows an honest count (no filler titles). Web games open through the proxy; add your own by URL. Catalog rebuilt with `npm run games` from curated lists in `catalog.js`, `catalog-data.js`, and `data/game-url-lists/`.
- **New built-in games** (no internet needed after the first load): **Pixel Quest** (2D platformer, 3 worlds, slimes to stomp, best times), **Star Blaster** (2D shoot-'em-up with power-ups and a boss every 5 waves), **Arena Strike** (3D first-person shooter: waves of drones, ammo/health drops, reload, sprint/jump) and **Lost Isles** (3D third-person adventure on a generated island with a day–night cycle: talk to the Keeper, find 5 crystals with the compass, restore the shrine). 3D games use [three.js](https://threejs.org).
- **Movies** — thousands of public-domain films from the [Internet Archive](https://archive.org) (classics, comedy, noir, sci-fi & horror, silent films, cartoons, open movies like Big Buck Bunny), with search, plus links to free ad-supported services (Tubi, Pluto TV, Plex, Kanopy).
- **Recorder** — an OBS-style recorder: add screens/windows/tabs and cameras as sources, mix in the microphone (pick the devices, mute each source, live level meter), choose a layout (screen + camera picture-in-picture, side by side, screen or camera only), a text overlay and 480p–1080p60 quality, then record (with pause/resume) to Videos or download the file — or stream the scene live through Live Chat. WebM, with an MP4 fallback where the browser needs it.
- **Files** — stored in IndexedDB (binary files, no 5 MB limit). Upload, drag and drop from your computer, download, rename, Open With, image/PDF viewer.
- **Code Studio** — write and run code: Python ([Pyodide](https://pyodide.org), with NumPy and other packages downloaded on import), JavaScript and TypeScript (in a Web Worker, top-level await), Lua 5.4 ([wasmoon](https://github.com/ceifa/wasmoon)), SQL ([sql.js](https://sql.js.org) SQLite, results as tables) and HTML/CSS/JS with a live preview. Stop button for runaway code, examples, open/save in Files (Files → right-click → Open in Code Studio).
- **Text Editor** — CodeMirror with syntax highlighting for HTML, CSS, JS, JSON, Python, Markdown and shell, plus live **Preview** for HTML files.
- **App Store** — 10,000+ web apps in categories with search (curated list plus a lazy-loaded library under `public/catalog/`, built with `npm run apps`): ChatGPT, Claude, Gemini, YouTube, Discord, Spotify, HTML5 games and more; they open through the proxy.
- **More apps** — Terminal, Paint (saves into Pictures), Calculator, Videos, System Monitor, Settings.
- **Accounts** — first boot asks you to create an account; add more with "Not listed?" on the login screen and manage them in Settings → Users. Passwords are hashed and stored only in your browser — they keep casual users out, they are not real security.
- **Shortcuts** — `Ctrl+Space` app grid · ``Alt+` `` switch windows · `Alt+W` close window · `Alt+T` terminal · `Alt+L` lock.
- **Privacy** — tab disguise (title + icon), about:blank launcher, panic key.

## Proxy architecture and independence

HitBoy Proxy is a first-party page rewriter in `public/hitboy/engine.js`, with its own URL handling, HTML/CSS rewriting and browser runtime hooks. It is not a renamed Scramjet or Ultraviolet rewriter. Scramjet remains a separately selectable engine; Ultraviolet is not active.

The current service worker still obtains its network client from Scramjet. Both engines share BareMux and Wisp networking, and the HitBoy transport adapter uses libcurl and Epoxy. These are third-party dependencies, not a fully first-party network stack. Do not describe the current implementation as independent of Scramjet at every layer.

The next architectural milestone is to remove the Scramjet network-client dependency while preserving explicit engine selection, transport permission boundaries and failure handling. Test the HitBoy engine with Scramjet unavailable, and verify origin isolation before treating remote pages as trusted or claiming complete independence. The standalone rewriter test does not establish that end-to-end network traffic works without Scramjet.

## Getting the most sites to work
The proxy, virtual machines and live features use this site's server. On Vercel that server is the deployment itself. **Settings → Proxy → Proxy test** checks that a YouTube video has a playable file, then loads well-known sites through the proxy and explains a failure when a site blocks the server (Reddit, Cloudflare checks).

In **Settings → Proxy**, **HitBoy Proxy** and **Scramjet** are different page engines. HitBoy Proxy does not use Scramjet or Ultraviolet to rewrite the page, but currently shares Scramjet's network client. The address bar names the engine that loaded the tab.

## Maintenance
- `npm run vendor` copies the active proxy client files (Scramjet, bare-mux, epoxy, libcurl) from `node_modules` into `public/`. Ultraviolet is legacy and is not part of the active browser stack. Re-run after upgrading those packages.
- `npm run dos-bundles` rebuilds `public/dos/*.jsdos` from the original shareware archives.
- `npm run games` rebuilds `public/games/manifest-index.json` and chunked `games-*.json` from curated URL lists only. Optional: `npm run games:feed` snapshots GameMonetize's publisher feed to `catalog-gamemonetize.json`; merge it with `npm run games -- --feed` only when you want those embeddable HTML5 titles in the manifest.
- `scripts/build-ubuntu18.sh` rebuilds Ubuntu 18.04 (`images/ubuntu18/Dockerfile`) into `public/vm/ubuntu18/`: an ext4 disk split into 1 MB zstd chunks that load on demand, plus a snapshot taken after login (`scripts/build-state.mjs`). Needs Docker, `mke2fs`, `pip install zstandard`.
- `scripts/build-ubuntu24.sh` (also run by `.github/workflows/build-ubuntu24.yml`) builds Ubuntu 24.04 (`images/ubuntu24/Dockerfile`) with container2wasm into `public/vm/ubuntu24/image/`.
- `public/sw.js` is the single service worker: it serves HitBoy Proxy and Scramjet and caches the OS for offline use. `public/uv/uv.config.js` is HitBoy Web-OS's own and only answers old `/uv/` links.

## Credits
- Icons: [Papirus icon theme](https://github.com/PapirusDevelopmentTeam/papirus-icon-theme) (GPL-3.0). Product logos are trademarks of their owners.
- Scramjet, bare-mux, epoxy, libcurl-transport and wisp-js by [Mercury Workshop](https://github.com/MercuryWorkshop); Ultraviolet by Titanium Network.
- [v86](https://github.com/copy/v86) by Fabian Hemmer (BSD-2-Clause); BIOS, the Buildroot image and the VMBox template images (Arch, Windows, BSDs, …) come from the v86 project.
- [container2wasm](https://github.com/ktock/container2wasm) (Apache-2.0) and [browser_wasi_shim](https://github.com/bjorn3/browser_wasi_shim) for Ubuntu 24.04. Ubuntu is a trademark of Canonical Ltd.; Windows is a trademark of Microsoft.
- [js-dos](https://js-dos.com) / DOSBox. Doom and Wolfenstein 3D shareware © id Software; Commander Keen shareware © id Software / Apogee — distributed unmodified as permitted by their shareware licences.
- [CodeMirror](https://codemirror.net) and [xterm.js](https://xtermjs.org) (MIT), loaded from cdnjs. [Ruffle](https://ruffle.rs), [Pyodide](https://pyodide.org), [EmulatorJS](https://emulatorjs.org) and [fflate](https://github.com/101arrowz/fflate), loaded from jsDelivr.
- Web games, apps and streaming services belong to their owners and are opened from their official sites. Films come from the Internet Archive's public-domain collections. Site icons come from Google's favicon service.
