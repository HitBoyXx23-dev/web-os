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
const MEDIA_MODELS = [
  ['photo', 'Photo', 'Natural light, sharp detail'],
  ['illustration', 'Illustration', 'Clean shapes, soft color'],
  ['poster', 'Poster', 'Bold graphic composition'],
  ['pixel', 'Pixel', 'Crisp pixel art'],
  ['uncensored', 'Uncensored', 'Photo, safety filter off'],
  ['uncensored-anime', 'Uncensored anime', 'Anime, safety filter off'],
  ['moss', 'MOSS', 'MOSS-Image. Can take a few minutes'],
  ['flat2d', 'Flat 2D', 'Flat cartoon. Uses an attached picture'],
  ['nova', 'Nova Anime', 'Anime. Can use an attached picture'],
  ['juggernaut', 'Juggernaut', 'Photo. Can use an attached picture'],
  ['dreamshaper', 'Dreamshaper', 'Painted. Can use an attached picture'],
  ['realistic', 'Realistic', 'Photo. Can use an attached picture'],
  ['deliberate', 'Deliberate', 'Photo. Can use an attached picture'],
  ['toon', 'Toon', 'Cartoon. Can use an attached picture'],
  ['western', 'Western', 'TV cartoon. Can use an attached picture'],
  ['ghibli', 'Ghibli', 'Soft paint. Can use an attached picture'],
  ['counterfeit', 'Counterfeit', 'Anime. Can use an attached picture'],
];
const AI_PROVIDERS = [['local', 'On this device'], ['site', 'On this site'], ['claude', 'Claude'], ['image', 'Image'], ['video', 'Video']];
const AI_SYSTEM = 'You are the assistant built into HitBoy Web-OS, a desktop that runs in a web browser. Be helpful, friendly and concise. Use Markdown for code.';

// Minimal, safe Markdown: escape everything, then add code blocks, inline code, bold and line breaks.
const aiMd = t => esc(t).replace(/```(\w*)\n?([\s\S]*?)(```|$)/g, (m, l, c) => `<pre><code>${c}</code></pre>`)
  .replace(/`([^`\n]+)`/g, '<code>$1</code>').replace(/\*\*([^*\n]+)\*\*/g, '<b>$1</b>').replace(/\n/g, '<br>').replace(/<pre><code>([\s\S]*?)<\/code><\/pre>/g, (m, c) => `<pre><code>${c.replace(/<br>/g, '\n')}</code></pre>`);

APPS.assistant = ALL_APPS.assistant = { name: 'Assistant', icon: { mono: 'AI', bg: '#7c3aed' }, cat: 'Apps', w: 820, h: 620, run(body, win) {
  const cfg = () => ({ provider: localStorage.getItem('novaos.aiProvider') || 'local', model: localStorage.getItem('novaos.aiModel') || LOCAL_MODELS[0][0], key: localStorage.getItem('novaos.aiKey') || '' });
  let msgs = [];
  try {
    const saved = JSON.parse(localStorage.getItem('novaos.aiChat') || '[]');
    if (Array.isArray(saved)) msgs = saved.filter(m => m && (m.role === 'user' || m.role === 'assistant') && typeof m.content === 'string').slice(-40);
  } catch (e) { localStorage.removeItem('novaos.aiChat'); }
  let busy = false, abort = null, engine = null, engineModel = null, requestId = 0;
  body.innerHTML = `<div class="ai"><header class="ai-head"><b>Assistant</b><span class="ai-who small muted"></span><span class="grow"></span>
      <button class="ghost small" data-a="new">${glyph('plus', 14)}New chat</button><button class="ghost small" data-a="settings">${glyph('settings', 14)}Model</button></header>
    <div class="ai-settings hidden"></div><div class="ai-log"></div>
    <form class="ai-send"><div class="ai-pending" hidden></div><div class="ai-compose"><button type="button" class="icon-btn" data-a="file" title="Attach a picture">${glyph('image')}</button>
      <input class="ai-file" type="file" accept="image/*" multiple hidden><textarea rows="1" placeholder="Ask anything…"></textarea><button class="primary" data-a="send">Send</button></div></form></div>`;
  const $a = s => body.querySelector(s), log = $a('.ai-log'), ta = $a('textarea');
  let pending = [];
  const save = () => {
    try { localStorage.setItem('novaos.aiChat', JSON.stringify(msgs.slice(-40))); }
    catch (e) { OS.toast('Chat history could not be saved. Browser storage may be full.'); }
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
    const list = c.provider === 'image' || c.provider === 'video' ? MEDIA_MODELS : c.provider === 'site' ? SITE_MODELS : LOCAL_MODELS;
    return (list.find(m => m[0] === c.model) || list[0])[1];
  };
  const who = () => {
    const c = cfg();
    $a('.ai-who').textContent = c.provider === 'claude' ? '· Claude Opus 5.5 (your API key)'
      : c.provider === 'image' ? '· Image · ' + modelName(c)
      : c.provider === 'video' ? '· Video · ' + modelName(c)
      : c.provider === 'site' ? '· ' + modelName(c) + ' on this site'
      : '· ' + modelName(c) + ' on this device';
    ta.placeholder = c.provider === 'image' ? 'Describe a picture…' : c.provider === 'video' ? 'Describe a clip…' : 'Ask anything…';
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
    log.innerHTML = msgs.length ? msgs.map(m => `<div class="ai-msg ${m.role}">${m.role === 'user' ? esc(m.content).replace(/\n/g, '<br>') + shotsHtml(m) : aiMd(m.content) + mediaHtml(m)}</div>`).join('')
      : `<div class="ai-empty">${tile({ mono: 'AI', bg: '#7c3aed' }, 56)}<h3>How can I help?</h3><p class="muted">Chat on this device or on this site, or switch to Claude, Image, or Video in <b>Model</b>. Attach a picture with the button below. Pictures save to Pictures and clips save to Videos.</p>
        <div class="ai-ideas">${ideas.map(t => `<button data-idea="${esc(t)}">${esc(t)}</button>`).join('')}</div></div>`;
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
    const models = c.provider === 'image' || c.provider === 'video' ? MEDIA_MODELS : c.provider === 'site' ? SITE_MODELS : c.provider === 'local' ? LOCAL_MODELS : null;
    box.innerHTML = `<div class="seg">${AI_PROVIDERS.map(([k, n]) => `<button data-prov="${k}" class="${c.provider === k ? 'on' : ''}">${n}</button>`).join('')}</div>
      ${models ? `<div class="ai-models">${models.map(([id, n, d]) => `<label><input type="radio" name="aim" value="${id}" ${c.model === id ? 'checked' : ''}><b>${n}</b><small>${d}</small></label>`).join('')}</div>
        <p class="small muted">${c.provider === 'local' ? 'Downloaded once, then cached. Needs a browser with WebGPU (Chrome, Edge, recent Safari/Firefox) and a few GB of free memory. This model cannot see attached pictures.' : c.provider === 'site' ? 'Runs on this site. Nothing to download. A reply can take a minute.' : 'Made on this site from the description you type. The result is saved in Files. Flat 2D and the other Horde looks can use an attached picture. MOSS follows the words. These can take a few minutes. A video clip is a short move of that picture.'}</p>`
      : `<label class="field">Anthropic API key<input type="password" class="ai-key" placeholder="sk-ant-…" value="${esc(c.key)}" autocomplete="off"></label>
        <p class="small muted">Uses Claude Opus 5.5. Get a key at console.anthropic.com. The key is stored only in this browser — don't save it on a shared computer. Usage is billed to your Anthropic account. Attached pictures are sent with the message so Claude can see them.</p>`}`;
  };
  const push = (role, content) => { msgs.push({ role, content }); draw(); return msgs[msgs.length - 1]; };
  const setBusy = b => { busy = b; $a('[data-a=send]').textContent = b ? 'Stop' : 'Send'; };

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
    if (video && typeof MediaRecorder === 'undefined') throw new Error('This browser cannot record a clip.');
    const style = MEDIA_MODELS.some(m => m[0] === c.model) ? c.model : 'photo';
    const size = video ? GEN_SIZES.wide : GEN_SIZES.square;
    const ctl = new AbortController(); abort = () => ctl.abort();
    const horde = !!HORDE_IMAGE[style];
    out.content = horde ? 'Drawing. This can take a few minutes.' : video ? 'Making the clip…' : 'Making the picture…'; render();
    const ask = (msgs.at(-2).content || '').trim() || 'A picture';
    let picture;
    if (horde) {
      const shot = msgs.at(-2)?.images?.[0];
      const bytes = shot ? FS.bytes(shot) : null;
      const attachedBlob = bytes ? new Blob([bytes], { type: 'image/jpeg' }) : null;
      picture = await fetchHorde(ask, style, size, attachedBlob, ctl.signal);
    } else {
      const seed = Math.floor(Math.random() * 1e9);
      picture = await fetchPicture(genSrc(ask, { style, width: size[0], height: size[1], seed }), ctl.signal);
    }
    let blob = picture.blob;
    try {
      if (video) { out.content = 'Recording the clip…'; render(); blob = await recordClip([picture.frame], ctl.signal); }
    } finally { picture.frame.close(); }
    const base = (ask.replace(/[^\w .-]+/g, '').trim().slice(0, 40) || (video ? 'clip' : 'picture')) + (video ? '.webm' : '.jpg');
    const path = FS.freeName(video ? '/Videos' : '/Pictures', base);
    FS.writeBytes(path, new Uint8Array(await blob.arrayBuffer()), blob.type || (video ? 'video/webm' : 'image/jpeg'));
    out.media = { kind: video ? 'video' : 'image', path };
    out.content = 'Saved to ' + path;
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
      el().innerHTML = aiMd(out.content || '…');
      log.scrollTop = 1e9;
    };
    try {
      const provider = cfg().provider;
      await (provider === 'claude' ? runClaude : provider === 'site' ? runSite : provider === 'image' || provider === 'video' ? runMedia : runLocal)(out, render);
    } catch (e) {
      const m = e?.status === 401 ? 'That API key was rejected. Check it in Model.' : e?.status === 429 ? 'Rate limited — wait a moment and try again.' : e?.name === 'AbortError' || /abort/i.test(e?.message) ? '' : (e?.message || String(e));
      const statusLine = /^(Making the picture…|Making the clip…|Recording the clip…|Drawing\. This can take a few minutes\.|Writing…|…)$/;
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
    if (a === 'new') {
      requestId++;
      abort?.(); abort = null; setBusy(false);
      msgs = [];
      pending.splice(0).forEach(p => URL.revokeObjectURL(p.url));
      drawPending(); save(); draw();
    }
    if (a === 'file') $a('.ai-file').click();
    const drop = e.target.closest('[data-drop]'); if (drop) { const [gone] = pending.splice(+drop.dataset.drop, 1); if (gone) URL.revokeObjectURL(gone.url); drawPending(); }
    if (a === 'settings') { $a('.ai-settings').classList.toggle('hidden'); settings(); }
    if (a === 'send' && busy) { e.preventDefault(); abort?.(); }
    const p = e.target.closest('[data-prov]'); if (p) {
      localStorage.setItem('novaos.aiProvider', p.dataset.prov);
      const list = p.dataset.prov === 'image' || p.dataset.prov === 'video' ? MEDIA_MODELS : p.dataset.prov === 'site' ? SITE_MODELS : p.dataset.prov === 'local' ? LOCAL_MODELS : null;
      if (list && !list.some(m => m[0] === localStorage.getItem('novaos.aiModel'))) localStorage.setItem('novaos.aiModel', list[0][0]);
      settings(); who(); if (!msgs.length) draw();
    }
    const i = e.target.closest('[data-idea]'); if (i) send(i.dataset.idea);
  };
  body.onchange = e => {
    if (e.target.name === 'aim') { localStorage.setItem('novaos.aiModel', e.target.value); who(); }
    if (e.target.classList.contains('ai-key')) { localStorage.setItem('novaos.aiKey', e.target.value.trim()); }
  };
  $a('.ai-file').onchange = e => { addFiles([...e.target.files]); e.target.value = ''; };
  $a('.ai-send').ondragover = e => e.preventDefault();
  $a('.ai-send').ondrop = e => { e.preventDefault(); addFiles([...e.dataTransfer.files]); };
  $a('.ai-send').onsubmit = e => { e.preventDefault(); if (busy) return; const t = ta.value; ta.value = ''; ta.style.height = ''; send(t); };
  ta.onpaste = e => { const files = [...(e.clipboardData?.files || [])].filter(f => f.type.startsWith('image/')); if (files.length) { e.preventDefault(); addFiles(files); } };
  ta.onkeydown = e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); $a('.ai-send').requestSubmit(); } };
  ta.oninput = () => { ta.style.height = ''; ta.style.height = Math.min(160, ta.scrollHeight) + 'px'; };
  win.cleanup.push(() => { abort?.(); engine?.unload?.(); });
  who(); draw(); setTimeout(() => ta.focus());
} };
