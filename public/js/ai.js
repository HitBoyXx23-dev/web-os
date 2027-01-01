// Assistant: an AI chat app. Runs a small open model on this device with WebLLM (WebGPU; free, private,
// works offline once downloaded), or Claude with your own Anthropic API key (official SDK, straight from
// the browser - the key is stored only in this browser).
const WEBLLM = 'https://esm.run/@mlc-ai/web-llm@0.2.85';
const ANTHROPIC_SDK = 'https://cdn.jsdelivr.net/npm/@anthropic-ai/sdk@0.128.0/+esm';
const LOCAL_MODELS = [
  ['Llama-3.2-1B-Instruct-q4f16_1-MLC', 'Llama 3.2 1B', 'about 0.9 GB · fastest'],
  ['Qwen2.5-1.5B-Instruct-q4f16_1-MLC', 'Qwen 2.5 1.5B', 'about 1.1 GB'],
  ['Llama-3.2-3B-Instruct-q4f16_1-MLC', 'Llama 3.2 3B', 'about 2.3 GB · smarter'],
  ['Phi-3.5-mini-instruct-q4f16_1-MLC', 'Phi 3.5 mini', 'about 2.2 GB'],
  ['Qwen2.5-Coder-0.5B-Instruct-q4f16_1-MLC', 'Qwen Coder 0.5B', 'about 0.9 GB · code'],
  ['Qwen2.5-Coder-1.5B-Instruct-q4f16_1-MLC', 'Qwen Coder 1.5B', 'about 1.6 GB · code'],
  ['gemma-2-2b-it-q4f16_1-MLC', 'Gemma 2 2B', 'about 1.9 GB'],
  ['gemma3-1b-it-q4f16_1-MLC', 'Gemma 3 1B', 'about 1.0 GB'],
  ['SmolLM2-1.7B-Instruct-q4f16_1-MLC', 'SmolLM2 1.7B', 'about 1.8 GB'],
  ['Hermes-3-Llama-3.2-3B-q4f16_1-MLC', 'Hermes 3 3B', 'about 2.3 GB'],
  ['DeepSeek-R1-Distill-Qwen-1.5B-q4f16_1-MLC', 'DeepSeek R1 1.5B', 'about 1.6 GB · reasons'],
  ['Qwen2.5-Math-1.5B-Instruct-q4f16_1-MLC', 'Qwen Math 1.5B', 'about 1.6 GB · math'],
];
const SITE_MODELS = [
  ['coder', 'Qwen Coder 3B', 'Code, on this site'],
  ['llama', 'Llama 3.2 3B', 'Chat, on this site'],
  ['mistral', 'Mistral Nemo 12B', 'Longer answers, on this site'],
  ['qwen', 'Qwen 0.8B', 'Fast, on this site'],
];
const IMAGE_MODELS = [
  ['flux-schnell', 'FLUX.1 Schnell', 'Fast, high-quality text-to-image · Replicate'],
  ['minimax-image-01', 'MiniMax Image-01', 'Detailed image generation · Replicate'],
];
const VIDEO_MODELS = [
  ['minimax-video-01', 'MiniMax Video-01', 'Real 6-second AI video · text-to-video and image-to-video'],
];
const VIDEO_MOTIONS = [
  ['cinematic', 'Cinematic zoom', 'Slow push-in with a gentle ease'],
  ['pan-left', 'Pan left', 'A smooth horizontal camera move'],
  ['pan-right', 'Pan right', 'A smooth horizontal camera move'],
  ['zoom-out', 'Pull back', 'A slow cinematic reveal'],
];
const AI_PROVIDERS = [['local', 'On this device'], ['site', 'On this site'], ['claude', 'Claude'], ['image', 'Image models'], ['video', 'Video models']];
const AI_SYSTEM = 'You are the assistant built into HitBoy Web-OS, a desktop that runs in a web browser. Be helpful, friendly and concise. Use Markdown for code.';

// Minimal, safe Markdown: escape everything, then add code blocks, inline code, bold and line breaks.
const aiMd = t => esc(t).replace(/```(\w*)\n?([\s\S]*?)(```|$)/g, (m, l, c) => `<pre><code>${c}</code></pre>`)
  .replace(/`([^`\n]+)`/g, '<code>$1</code>').replace(/\*\*([^*\n]+)\*\*/g, '<b>$1</b>').replace(/\n/g, '<br>').replace(/<pre><code>([\s\S]*?)<\/code><\/pre>/g, (m, c) => `<pre><code>${c.replace(/<br>/g, '\n')}</code></pre>`);

APPS.assistant = ALL_APPS.assistant = { name: 'Assistant', icon: { mono: 'AI', bg: '#7c3aed' }, cat: 'Apps', w: 820, h: 620, run(body, win) {
  const cfg = () => ({ provider: localStorage.getItem('novaos.aiProvider') || 'local', model: localStorage.getItem('novaos.aiModel') || LOCAL_MODELS[0][0], key: localStorage.getItem('novaos.aiKey') || '', replicateKey: localStorage.getItem('novaos.replicateKey') || '' });
  let msgs = [];
  try {
    const saved = JSON.parse(localStorage.getItem('novaos.aiChat') || '[]');
    if (Array.isArray(saved)) msgs = saved.filter(m => m && (m.role === 'user' || m.role === 'assistant') && typeof m.content === 'string').slice(-40);
  } catch (e) { localStorage.removeItem('novaos.aiChat'); }
  let busy = false, abort = null, engine = null, engineModel = null, requestId = 0;
  body.innerHTML = `<div class="ai-shell">
    <aside class="ai-sidebar">
      <div class="ai-brand"><span class="ai-brand-mark">✳</span><span>Web-OS <b>Assistant</b></span></div>
      <button class="ai-new" data-a="new">${glyph('plus', 15)}<span>New chat</span><kbd>Ctrl K</kbd></button>
      <div class="ai-side-label">Workspace</div>
      <button class="ai-side-link on" type="button" data-a="chats"><span>◫</span> Chats</button>
      <button class="ai-side-link" type="button" data-a="settings"><span>⚙</span> Models & tools</button>
      <div class="ai-side-label ai-history-label">Recent</div>
      <input class="ai-chat-search" type="search" placeholder="Search chats" aria-label="Search conversations"><nav class="ai-chat-list"></nav>
      <div class="ai-side-foot"><span class="ai-avatar">HB</span><span><b>HitBoy Web-OS</b><small>Personal workspace</small></span></div>
    </aside>
    <section class="ai-main">
      <header class="ai-head"><button type="button" class="icon-btn" data-a="sidebar" aria-label="Toggle chat sidebar">☰</button><div class="ai-head-title"><b>Assistant</b><span class="ai-who small muted"></span></div><span class="grow"></span>
        <button class="ai-model-trigger" data-a="settings" title="Choose a model">${glyph('settings', 14)}<span class="ai-model-name">Model</span></button>
        <button class="ghost small ai-new-mobile" data-a="new" title="New chat">${glyph('plus', 15)}</button>
      </header>
      <div class="ai-settings hidden"></div><div class="ai-log"></div>
      <form class="ai-send"><div class="ai-pending" hidden></div>
        <div class="ai-composer-wrap"><div class="ai-compose">
          <button type="button" class="icon-btn" data-a="file" title="Attach an image">${glyph('image')}</button>
          <input class="ai-file" type="file" accept="image/*" multiple hidden>
          <textarea aria-label="Message Assistant" rows="1" placeholder="Message Assistant…"></textarea>
          <button class="primary ai-send-button" data-a="send" aria-label="Send message" title="Send message">${glyph('up', 16)}</button>
        </div><div class="ai-compose-hint">Enter to send · Shift + Enter for a new line</div></div>
      </form>
    </section>
  </div>`;
  const $a = s => body.querySelector(s), log = $a('.ai-log'), ta = $a('textarea');
  let pending = [];
  const CHAT_KEY = 'novaos.aiChats';
  const chatTitle = list => (list.find(m => m.role === 'user' && m.content.trim())?.content || 'New chat').replace(/\s+/g, ' ').slice(0, 42);
  let chats = [];
  try {
    const stored = JSON.parse(localStorage.getItem(CHAT_KEY) || '[]');
    if (Array.isArray(stored)) chats = stored.filter(c => c && typeof c.id === 'string' && Array.isArray(c.messages)).slice(0, 30);
  } catch (e) { chats = []; }
  let activeChatId = localStorage.getItem('novaos.aiActiveChat') || '';
  if (chats.length) {
    const active = chats.find(c => c.id === activeChatId) || chats[0];
    activeChatId = active.id;
    msgs = active.messages.filter(m => m && (m.role === 'user' || m.role === 'assistant') && typeof m.content === 'string').slice(-40);
  } else {
    activeChatId = 'chat-' + Date.now().toString(36);
    chats = [{ id: activeChatId, title: chatTitle(msgs), updatedAt: Date.now(), messages: msgs.slice(-40) }];
  }
  const renderChatList = () => {
    const nav = $a('.ai-chat-list');
    if (!nav) return;
    const query = ($a('.ai-chat-search')?.value || '').trim().toLowerCase();
    nav.innerHTML = chats.filter(c => !query || (c.title || '').toLowerCase().includes(query)).sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0)).map(c =>
      `<div class="ai-chat-row"><button class="ai-chat-item ${c.id === activeChatId ? 'active' : ''}" data-chat="${esc(c.id)}" title="${esc(c.title || 'New chat')}"><span class="ai-chat-dot"></span><span>${esc(c.title || 'New chat')}</span></button><button type="button" class="ai-chat-delete" data-delete-chat="${esc(c.id)}" aria-label="Delete conversation" title="Delete conversation">×</button></div>`
    ).join('') || '<p class="ai-no-chats">Your conversations will appear here.</p>';
  };
  const save = () => {
    try {
      const current = chats.find(c => c.id === activeChatId) || { id: activeChatId };
      current.messages = msgs.slice(-40);
      current.title = chatTitle(msgs);
      current.updatedAt = Date.now();
      if (!chats.some(c => c.id === activeChatId)) chats.unshift(current);
      chats = chats.sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0)).slice(0, 30);
      localStorage.setItem('novaos.aiChat', JSON.stringify(msgs.slice(-40)));
      localStorage.setItem(CHAT_KEY, JSON.stringify(chats));
      localStorage.setItem('novaos.aiActiveChat', activeChatId);
      renderChatList();
    } catch (e) { OS.toast('Chat history could not be saved. Browser storage may be full.'); }
  };
  const newConversation = () => {
    activeChatId = 'chat-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5);
    msgs = [];
    chats.unshift({ id: activeChatId, title: 'New chat', updatedAt: Date.now(), messages: [] });
    chats = chats.slice(0, 30);
    save(); draw();
  };
  const historyForClaude = () => {
    const history = msgs.slice(0, -1).filter(m => m && (m.role === 'user' || m.role === 'assistant'))
      .map(m => ({ role: m.role, content: claudeContent(m) }))
      .filter(m => Array.isArray(m.content) ? m.content.length > 0 : !!m.content.trim());
    while (history.length && history[0].role !== 'user') history.shift();
    while (history.length > 1 && history.at(-1).role === 'assistant') history.pop();
    return history;
  };
  const mediaUrls = [];
  const modelName = c => {
    const list = c.provider === 'image' ? IMAGE_MODELS : c.provider === 'video' ? VIDEO_MODELS : c.provider === 'site' ? SITE_MODELS : LOCAL_MODELS;
    return (list.find(m => m[0] === c.model) || list[0])[1];
  };
  const who = () => {
    const c = cfg();
    $a('.ai-who').textContent = c.provider === 'claude' ? '· Claude Opus 5.5 (your API key)'
      : c.provider === 'image' ? '· Image · ' + modelName(c)
      : c.provider === 'video' ? '· Video · ' + modelName(c)
      : c.provider === 'site' ? '· ' + modelName(c) + ' on this site'
      : '· ' + modelName(c) + ' on this device';
    $a('.ai-model-name').textContent = c.provider === 'claude' ? 'Claude' : modelName(c);
    ta.placeholder = c.provider === 'image' ? 'Describe an image…' : c.provider === 'video' ? 'Describe a scene to animate…' : 'Message Assistant…';
  };
  const mediaHtml = m => {
    if (!m.media || !FS.exists(m.media.path)) return '';
    const blob = FS.blob(m.media.path); if (!blob) return '';
    const url = URL.createObjectURL(blob); mediaUrls.push(url);
    return m.media.kind === 'video' ? `<video class="ai-media" src="${url}" controls></video>` : `<img class="ai-media" alt="" src="${url}">`;
  };
  const shotsHtml = m => (m.images || []).map(p => {
    if (!FS.exists(p)) return '';
    const blob = FS.blob(p); if (!blob) return '';
    const url = URL.createObjectURL(blob); mediaUrls.push(url);
    return `<img class="ai-media" alt="" src="${url}">`;
  }).join('');
  const draw = () => {
    mediaUrls.splice(0).forEach(u => URL.revokeObjectURL(u));
    const c = cfg();
    const ideas = c.provider === 'image' ? GEN_IMAGE_IDEAS : c.provider === 'video' ? GEN_VIDEO_IDEAS : ['Explain how a web proxy works', 'Write a Python script that renames files', 'Give me 5 co-op game ideas', 'Help me study for a biology test'];
    log.innerHTML = msgs.length ? msgs.map((m, i) => `<div class="ai-msg ${m.role}"><div class="ai-msg-content">${m.role === 'user' ? esc(m.content).replace(/\n/g, '<br>') + shotsHtml(m) : aiMd(m.content) + mediaHtml(m)}</div>${m.role === 'assistant' && m.content && m.content !== '…' ? `<div class="ai-msg-actions"><button type="button" data-copy-msg="${i}" title="Copy response">${glyph('file', 13)}<span>Copy</span></button></div>` : ''}</div>`).join('')
      : `<div class="ai-empty">${tile({ mono: 'AI', bg: '#7c3aed' }, 56)}<h3>How can I help?</h3><p class="muted">Ask questions, write code, explore ideas, or create images. Choose a model from the top-right menu, or start a fresh conversation from the sidebar.</p>
        <div class="ai-ideas">${ideas.map(t => `<button data-idea="${esc(t)}">${esc(t)}</button>`).join('')}</div></div>`;
    renderChatList();
    log.scrollTop = 1e9;
  };
  const drawPending = () => {
    const box = $a('.ai-pending');
    box.hidden = !pending.length;
    box.innerHTML = pending.map((p, i) => `<span class="ai-chip"><img alt="" src="${p.url}"><button type="button" data-drop="${i}" title="Remove">${glyph('close', 12)}</button></span>`).join('');
  };
  const addFiles = async files => {
    for (const file of files) {
      if (pending.length >= 4) { OS.toast('Up to 4 pictures.'); break; }
      if (!file.type.startsWith('image/') && !/\.(png|jpe?g|gif|webp|bmp)$/i.test(file.name || '')) { OS.toast('Attach a picture.'); continue; }
      if (file.size > 12 * 1048576) { OS.toast('That picture is over 12 MB.'); continue; }
      try {
        const bmp = await createImageBitmap(file);
        const max = 1568, scale = Math.min(1, max / Math.max(bmp.width, bmp.height));
        const w = Math.max(1, Math.round(bmp.width * scale)), h = Math.max(1, Math.round(bmp.height * scale));
        const canvas = document.createElement('canvas'); canvas.width = w; canvas.height = h;
        canvas.getContext('2d').drawImage(bmp, 0, 0, w, h); bmp.close();
        const blob = await new Promise(res => canvas.toBlob(res, 'image/jpeg', 0.86));
        if (!blob) throw new Error('empty');
        const bytes = new Uint8Array(await blob.arrayBuffer());
        const name = ((file.name || 'picture').replace(/\.\w+$/, '').replace(/[^\w .-]+/g, '').trim().slice(0, 40) || 'picture') + '.jpg';
        pending.push({ name, bytes, url: URL.createObjectURL(blob) });
      } catch (e) { OS.toast('That picture could not be read.'); }
    }
    drawPending();
  };
  const settings = () => {
    const c = cfg(), box = $a('.ai-settings');
    const models = c.provider === 'image' ? IMAGE_MODELS : c.provider === 'video' ? VIDEO_MODELS : c.provider === 'site' ? SITE_MODELS : c.provider === 'local' ? LOCAL_MODELS : null;
    box.innerHTML = `<div class="ai-settings-title"><div><b>Choose a model</b><small>Switch between local, hosted and creative tools.</small></div><button class="icon-btn" data-a="settings-close" title="Close">${glyph('close', 14)}</button></div>
      <div class="seg">${AI_PROVIDERS.map(([k, n]) => `<button data-prov="${k}" class="${c.provider === k ? 'on' : ''}">${n}</button>`).join('')}</div>
      ${models ? `<div class="ai-models">${models.map(([id, n, d]) => `<label><input type="radio" name="aim" value="${id}" ${c.model === id ? 'checked' : ''}><b>${n}</b><small>${d}</small></label>`).join('')}</div>
        ${(c.provider === 'image' || c.provider === 'video') ? `<label class="field ai-replicate-key">Replicate API token<input type="password" class="ai-replicate-key-input" placeholder="r8_…" value="${esc(c.replicateKey)}" autocomplete="off"></label><p class="small muted">Your token is kept in this browser and sent only to this Web-OS server for the generation request. It is not stored on the server. Replicate usage is billed to your account. <a href="https://replicate.com/account/api-tokens" target="_blank" rel="noopener">Get an API token</a>.</p>${c.provider === 'video' ? '<p class="small muted">MiniMax Video-01 generates a real 6-second video. Add a reference picture above to use image-to-video.</p>' : '<p class="small muted">FLUX.1 Schnell and MiniMax Image-01 are real hosted image-generation models.</p>'}` : `<p class="small muted">${c.provider === 'local' ? 'Runs on your device using WebGPU. Models download once and are cached. Requires several GB of free memory; local models cannot currently read attached pictures.' : 'Hosted text models on this site. No model download required; public queue times may vary.'}</p>`}`
      : `<label class="field">Anthropic API key<input type="password" class="ai-key" placeholder="sk-ant-…" value="${esc(c.key)}" autocomplete="off"></label>
        <p class="small muted">Uses Claude Opus 5.5. Get a key at console.anthropic.com. The key is stored only in this browser. Usage is billed to your Anthropic account. Attached pictures are sent with the message so Claude can see them.</p>`}`;
  };
  const push = (role, content) => { msgs.push({ role, content }); draw(); return msgs[msgs.length - 1]; };
  const setBusy = b => { busy = b; const btn = $a('[data-a=send]'); btn.innerHTML = b ? '<span class="ai-stop-square"></span>' : glyph('up', 16); btn.title = b ? 'Stop response' : 'Send message'; btn.setAttribute('aria-label', btn.title); $a('.ai-shell').classList.toggle('ai-busy', b); };

  const runLocal = async (out, render) => {
    if (msgs.at(-2)?.images?.length) throw new Error('This model runs on this device and cannot see pictures. Switch to Claude, or describe the picture for Image or Video.');
    if (!navigator.gpu) throw new Error('This browser has no WebGPU, so models can\'t run on this device. Use Chrome or Edge, or switch to Claude in Model.');
    let cancelled = false;
    abort = () => { cancelled = true; engine?.interruptGenerate?.(); };
    const c = cfg(), webllm = await import(WEBLLM);
    if (cancelled) throw new DOMException('Aborted', 'AbortError');
    if (!engine || engineModel !== c.model) {
      if (engine) await engine.unload?.();
      engine = null; engineModel = null;
      engine = await webllm.CreateMLCEngine(c.model, { initProgressCallback: p => { out.content = `_${p.text}_`; render(); } });
      engineModel = c.model;
    }
    if (cancelled) throw new DOMException('Aborted', 'AbortError');
    out.content = '';
    const history = msgs.slice(0, -1).slice(-12).map(m => ({ role: m.role, content: m.content || (m.images?.length ? '(a picture was attached)' : '') }));
    const stream = await engine.chat.completions.create({ messages: [{ role: 'system', content: AI_SYSTEM }, ...history], stream: true, temperature: .7 });
    abort = () => engine.interruptGenerate();
    for await (const ch of stream) { out.content += ch.choices[0]?.delta?.content || ''; render(); }
  };
  const runClaude = async (out, render) => {
    const c = cfg(); if (!c.key) throw new Error('Add your Anthropic API key in Model first.');
    let cancelled = false, stream = null;
    abort = () => { cancelled = true; stream?.abort(); };
    const { default: Anthropic } = await import(ANTHROPIC_SDK);
    if (cancelled) throw new DOMException('Aborted', 'AbortError');
    const client = new Anthropic({ apiKey: c.key, dangerouslyAllowBrowser: true });
    // Server-side fallback: if Claude Opus 5.5 declines, the API retries on a fallback model in the same call.
    const messages = historyForClaude().slice(-30);
    while (messages.length && messages[0].role !== 'user') messages.shift();
    if (!messages.length || messages[0].role !== 'user') throw new Error('Start a new chat message before using Claude.');
    stream = client.beta.messages.stream({
      model: 'claude-opus-5-5', max_tokens: 16000, system: AI_SYSTEM,
      output_config: { effort: 'medium' }, betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default',
      messages,
    });
    if (cancelled) { stream.abort(); throw new DOMException('Aborted', 'AbortError'); }
    out.content = '';
    for await (const ev of stream) {
      if (cancelled) break;
      if (ev.type === 'content_block_delta' && ev.delta.type === 'text_delta') { out.content += ev.delta.text; render(); }
    }
    if (cancelled) throw new DOMException('Aborted', 'AbortError');
    const final = await stream.finalMessage();
    if (final.stop_reason === 'refusal') out.content += (out.content ? '\n\n' : '') + "_Claude declined to answer this one._";
  };
  const b64 = bytes => { let bin = ''; for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000)); return btoa(bin); };
  const claudeContent = m => {
    const images = (m.images || []).flatMap(p => {
      const bytes = FS.bytes(p), mime = FS.stat(p)?.mime || '';
      if (!bytes || !/^image\/(jpeg|png|gif|webp)$/.test(mime)) return [];
      return [{ type: 'image', source: { type: 'base64', media_type: mime, data: b64(bytes) } }];
    });
    if (!images.length) return m.content || '';
    return [...images, { type: 'text', text: m.content || 'What is in this picture?' }];
  };
  const runSite = async (out, render) => {
    if (msgs.at(-2)?.images?.length) throw new Error('The on-site text models cannot view pictures. Switch to Claude or describe the picture in your message.');
    const ctl = new AbortController(); abort = () => ctl.abort();
    out.content = 'Writing…'; render();
    const style = SITE_MODELS.some(m => m[0] === cfg().model) ? cfg().model : SITE_MODELS[0][0];
    const turns = msgs.slice(0, -1).slice(-8).map(m => `${m.role === 'user' ? 'User' : 'Assistant'}: ${m.content || (m.images?.length ? '(a picture was attached)' : '')}`);
    const prompt = `${AI_SYSTEM}\n\nConversation:\n${turns.join('\n')}\nAssistant:`;
    out.content = await fetchText(prompt, style, ctl.signal);
  };
  const runMedia = async (out, render) => {
    const c = cfg(), video = c.provider === 'video';
    if (!c.replicateKey) throw new Error('Add your Replicate API token in Models & tools before generating media.');
    const selected = (video ? VIDEO_MODELS : IMAGE_MODELS).find(m => m[0] === c.model) || (video ? VIDEO_MODELS[0] : IMAGE_MODELS[0]);
    const ask = (msgs.at(-2).content || '').trim() || (video ? 'A cinematic nature scene' : 'A detailed landscape');
    const ctl = new AbortController();
    let activePredictionId = '';
    const cancelRemote = () => fetch(BASE + 'api/media?id=' + encodeURIComponent(activePredictionId) + '&action=cancel', { method: 'DELETE', headers: { authorization: 'Bearer ' + c.replicateKey } }).catch(() => {});
    abort = () => { ctl.abort(); if (activePredictionId) cancelRemote(); };
    const attachedPath = msgs.at(-2)?.images?.[0];
    const attachedBytes = attachedPath ? FS.bytes(attachedPath) : null;
    let imageData = '';
    if (video && attachedBytes) {
      let bitmap;
      try {
        bitmap = await createImageBitmap(new Blob([attachedBytes], { type: FS.stat(attachedPath)?.mime || 'image/jpeg' }));
        const scale = Math.min(1, 768 / Math.max(bitmap.width, bitmap.height));
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.round(bitmap.width * scale));
        canvas.height = Math.max(1, Math.round(bitmap.height * scale));
        canvas.getContext('2d').drawImage(bitmap, 0, 0, canvas.width, canvas.height);
        let compressed = await new Promise(resolve => canvas.toBlob(resolve, 'image/jpeg', 0.68));
        if (compressed && compressed.size > 180 * 1024) compressed = await new Promise(resolve => canvas.toBlob(resolve, 'image/jpeg', 0.48));
        if (!compressed || compressed.size > 190 * 1024) throw new Error('Reference picture is too large after compression.');
        imageData = 'data:image/jpeg;base64,' + b64(new Uint8Array(await compressed.arrayBuffer()));
      } finally { bitmap?.close(); }
    }
    out.content = video ? 'Starting MiniMax Video-01…' : 'Starting image generation…'; render();
    const start = await fetch(BASE + 'api/media', {
      method: 'POST', signal: ctl.signal, headers: { 'content-type': 'application/json', authorization: 'Bearer ' + c.replicateKey },
      body: JSON.stringify({ action: 'start', model: selected[0], prompt: ask, ...(video && imageData ? { image: imageData } : {}) }),
    });
    const started = await start.json().catch(() => ({}));
    if (!start.ok || !started.id) throw new Error(started.error || 'The model could not start this generation.');
    activePredictionId = started.id;
    let resultBlob = null, status = 'starting', attempts = 0;
    while (attempts++ < 180) {
      if (ctl.signal.aborted) throw new DOMException('Aborted', 'AbortError');
      await new Promise((resolve, reject) => {
        const timer = setTimeout(resolve, 4000);
        ctl.signal.addEventListener('abort', () => { clearTimeout(timer); reject(new DOMException('Aborted', 'AbortError')); }, { once: true });
      });
      out.content = (video ? 'Generating real video' : 'Generating image') + ' · ' + Math.min(99, Math.round(attempts / 180 * 100)) + '%'; render();
      const poll = await fetch(BASE + 'api/media?id=' + encodeURIComponent(started.id) + '&model=' + encodeURIComponent(selected[0]), { signal: ctl.signal, headers: { authorization: 'Bearer ' + c.replicateKey } });
      const type = poll.headers.get('content-type') || '';
      if (poll.ok && type.startsWith(video ? 'video/' : 'image/')) { resultBlob = await poll.blob(); status = 'succeeded'; break; }
      const data = type.includes('application/json') ? await poll.json().catch(() => ({})) : {};
      if (data.status) status = data.status;
      if (!poll.ok && poll.status !== 202) throw new Error(data.error || 'The model failed to generate media.');
      if (status === 'failed' || status === 'canceled') throw new Error(data.error || 'The model did not complete generation.');
    }
    if (!resultBlob) throw new Error('Generation is taking longer than expected. Try again.');
    const ext = video ? '.mp4' : (resultBlob.type.includes('png') ? '.png' : '.webp');
    const base = (ask.replace(/[^\\w .-]+/g, '').trim().slice(0, 40) || (video ? 'video' : 'image')) + ext;
    const path = FS.freeName(video ? '/Videos' : '/Pictures', base);
    FS.writeBytes(path, new Uint8Array(await resultBlob.arrayBuffer()), resultBlob.type || (video ? 'video/mp4' : 'image/webp'));
    out.media = { kind: video ? 'video' : 'image', path };
    out.content = (video ? 'Video saved to ' : 'Image saved to ') + path;
  };
  const send = async text => {
    text = text.trim();
    if (busy || (!text && !pending.length)) return;
    const currentRequest = ++requestId;
    const shots = pending.splice(0);
    shots.forEach(p => URL.revokeObjectURL(p.url));
    drawPending();
    let images = [];
    try {
      images = shots.map(p => {
        const path = FS.freeName('/Pictures', p.name);
        FS.writeBytes(path, p.bytes, 'image/jpeg');
        return path;
      });
    } catch (e) {
      OS.toast('The attachment could not be saved. Check available storage.');
      setBusy(false);
      return;
    }
    msgs.push({ role: 'user', content: text, ...(images.length ? { images } : {}) }); draw();
    const out = push('assistant', '…'); setBusy(true);
    const el = () => log.lastElementChild;
    const render = () => {
      if (currentRequest !== requestId || !el()) return;
      const content = el().querySelector('.ai-msg-content');
      if (content) content.innerHTML = aiMd(out.content || '…');
      log.scrollTop = 1e9;
    };
    try {
      const provider = cfg().provider;
      await (provider === 'claude' ? runClaude : provider === 'site' ? runSite : provider === 'image' || provider === 'video' ? runMedia : runLocal)(out, render);
    } catch (e) {
      const m = e?.status === 401 ? 'That API key was rejected. Check it in Model.' : e?.status === 429 ? 'Rate limited — wait a moment and try again.' : e?.name === 'AbortError' || /abort/i.test(e?.message) ? '' : (e?.message || String(e));
      const statusLine = /^(Making the picture…|Making the clip…|Recording the clip…|Creating a motion clip from a generated still…|Rendering the motion clip…|Drawing\\. This can take a few minutes\\.|Writing…|…)$/;
      if (!m && statusLine.test(out.content)) out.content = '';
      if (m) out.content = (out.content && !statusLine.test(out.content) && !out.content.startsWith('Making ') ? out.content + '\n\n' : '') + '⚠️ ' + m;
    }
    if (currentRequest !== requestId) return;
    if (!out.content || out.content === '…') {
      const index = msgs.indexOf(out);
      if (index >= 0) msgs.splice(index, 1);
    }
    abort = null; setBusy(false); draw(); save();
  };

  body.onclick = e => {
    const a = e.target.closest('[data-a]')?.dataset.a;
    if (a === 'sidebar') $a('.ai-shell').classList.toggle('ai-sidebar-hidden');
    if (a === 'chats') { $a('.ai-settings').classList.add('hidden'); $a('.ai-shell').classList.remove('ai-sidebar-hidden'); }
    const del = e.target.closest('[data-delete-chat]');
    if (del) {
      if (busy) return OS.toast('Stop the response before deleting a chat.');
      if (!confirm('Delete this conversation?')) return;
      const id = del.dataset.deleteChat;
      chats = chats.filter(c => c.id !== id);
      if (id === activeChatId) {
        const next = chats[0];
        if (!next) { newConversation(); return; }
        activeChatId = next.id; msgs = next.messages.slice(-40);
      }
      save(); draw(); return;
    }
    if (a === 'new') {
      save();
      requestId++;
      abort?.(); abort = null; setBusy(false);
      pending.splice(0).forEach(p => URL.revokeObjectURL(p.url));
      drawPending(); newConversation();
    }
    if (a === 'settings-close') $a('.ai-settings').classList.add('hidden');
    const chatItem = e.target.closest('[data-chat]');
    if (chatItem && chatItem.dataset.chat !== activeChatId) {
      save();
      requestId++; abort?.(); abort = null; setBusy(false);
      const selected = chats.find(c => c.id === chatItem.dataset.chat);
      if (selected) {
        activeChatId = selected.id;
        msgs = selected.messages.slice(-40);
        localStorage.setItem('novaos.aiActiveChat', activeChatId);
        draw(); save();
      }
    }
    const copyButton = e.target.closest('[data-copy-msg]');
    if (copyButton) {
      const message = msgs[Number(copyButton.dataset.copyMsg)];
      if (message) navigator.clipboard?.writeText(message.content || '').then(() => OS.toast('Copied.')).catch(() => OS.toast('Could not copy this response.'));
    }
    if (a === 'file') $a('.ai-file').click();
    const drop = e.target.closest('[data-drop]'); if (drop) { const [gone] = pending.splice(+drop.dataset.drop, 1); if (gone) URL.revokeObjectURL(gone.url); drawPending(); }
    if (a === 'settings') { $a('.ai-settings').classList.toggle('hidden'); settings(); }
    if (a === 'send' && busy) { e.preventDefault(); abort?.(); }
    const p = e.target.closest('[data-prov]'); if (p) {
      localStorage.setItem('novaos.aiProvider', p.dataset.prov);
      const list = p.dataset.prov === 'image' ? IMAGE_MODELS : p.dataset.prov === 'video' ? VIDEO_MODELS : p.dataset.prov === 'site' ? SITE_MODELS : p.dataset.prov === 'local' ? LOCAL_MODELS : null;
      if (list && !list.some(m => m[0] === localStorage.getItem('novaos.aiModel'))) localStorage.setItem('novaos.aiModel', list[0][0]);
      settings(); who(); if (!msgs.length) draw();
    }
    const i = e.target.closest('[data-idea]'); if (i) send(i.dataset.idea);
  };
  $a('.ai-chat-search').oninput = renderChatList;
  body.onchange = e => {
    if (e.target.name === 'aim') { localStorage.setItem('novaos.aiModel', e.target.value); who(); }
    if (e.target.classList.contains('ai-motion')) localStorage.setItem('novaos.aiMotion', e.target.value);
    if (e.target.classList.contains('ai-key')) { localStorage.setItem('novaos.aiKey', e.target.value.trim()); }
    if (e.target.classList.contains('ai-replicate-key-input')) { localStorage.setItem('novaos.replicateKey', e.target.value.trim()); }
  };
  const onAssistantKey = e => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
      e.preventDefault();
      save();
      requestId++; abort?.(); abort = null; setBusy(false);
      newConversation();
      ta.focus();
    }
  };
  body.addEventListener('keydown', onAssistantKey);
  $a('.ai-file').onchange = e => { addFiles([...e.target.files]); e.target.value = ''; };
  $a('.ai-send').ondragover = e => e.preventDefault();
  $a('.ai-send').ondrop = e => { e.preventDefault(); addFiles([...e.dataTransfer.files]); };
  $a('.ai-send').onsubmit = e => { e.preventDefault(); if (busy) return; const t = ta.value; ta.value = ''; ta.style.height = ''; send(t); };
  ta.onpaste = e => { const files = [...(e.clipboardData?.files || [])].filter(f => f.type.startsWith('image/')); if (files.length) { e.preventDefault(); addFiles(files); } };
  ta.onkeydown = e => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); $a('.ai-send').requestSubmit(); } };
  ta.oninput = () => { ta.style.height = ''; ta.style.height = Math.min(160, ta.scrollHeight) + 'px'; };
  win.cleanup.push(() => { requestId++; save(); pending.splice(0).forEach(p => URL.revokeObjectURL(p.url)); body.removeEventListener('keydown', onAssistantKey); abort?.(); engine?.unload?.(); mediaUrls.splice(0).forEach(u => URL.revokeObjectURL(u)); });
  who(); draw(); setTimeout(() => ta.focus());
} };
