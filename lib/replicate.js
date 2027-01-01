const MODELS = {
  'flux-schnell': { id: 'black-forest-labs/flux-schnell', kind: 'image', input: prompt => ({ prompt, aspect_ratio: '1:1', num_outputs: 1, num_inference_steps: 4 }) },
  'minimax-image-01': { id: 'minimax/image-01', kind: 'image', input: prompt => ({ prompt, aspect_ratio: '1:1', number_of_images: 1, prompt_optimizer: true }) },
  'minimax-video-01': { id: 'minimax/video-01', kind: 'video', input: (prompt, image) => ({ prompt, prompt_optimizer: true, ...(image ? { first_frame_image: image } : {}) }) },
};
const send = (res, status, data, type = 'application/json') => {
  const body = Buffer.isBuffer(data) ? data : Buffer.from(JSON.stringify(data));
  res.writeHead(status, { 'content-type': type, 'content-length': body.length, 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' });
  res.end(body);
};
const tokenFrom = req => String(req.body?.token || req.headers.authorization?.replace(/^Bearer\s+/i, '') || '').trim();
const validToken = token => /^r8_[A-Za-z0-9_-]{20,}$/.test(token);
async function replicate(url, token, options = {}) {
  return fetch(url, { ...options, headers: { authorization: 'Bearer ' + token, accept: 'application/json', ...(options.body ? { 'content-type': 'application/json' } : {}), ...(options.headers || {}) } });
}
export async function handleReplicate(req, res) {
  const body = req.body && typeof req.body === 'object' ? req.body : {};
  const action = String(body.action || req.query?.action || (req.method === 'POST' ? 'start' : req.method === 'DELETE' ? 'cancel' : 'poll'));
  const token = tokenFrom(req);
  if (!validToken(token)) return send(res, 400, { error: 'Add a valid Replicate API token in Assistant → Models & tools.' });
  if (action === 'start') {
    const modelKey = String(body.model || '');
    const model = MODELS[modelKey];
    const prompt = String(body.prompt || '').replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, 2000);
    if (!model || !prompt) return send(res, 400, { error: 'Choose a supported model and enter a prompt.' });
    if (model.kind === 'image' && body.image) return send(res, 400, { error: 'This image model currently accepts text prompts only.' });
    let image = String(body.image || '');
    if (image && (!/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/i.test(image) || image.length > 8_000_000)) return send(res, 400, { error: 'The reference image must be a JPEG, PNG or WebP under 6 MB.' });
    try {
      const response = await replicate('https://api.replicate.com/v1/models/' + model.id + '/predictions', token, {
        method: 'POST', headers: { prefer: 'wait=20' }, body: JSON.stringify({ input: model.input(prompt, image) }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok || !data.id) return send(res, response.status === 401 ? 401 : 502, { error: data.detail || data.error || 'Replicate could not start the model.' });
      return send(res, 202, { id: data.id, status: data.status || 'starting', model: modelKey });
    } catch (error) { return send(res, 502, { error: 'Could not connect to Replicate. Try again.' }); }
  }
  if (action === 'cancel') {
    const cancelId = String(req.query?.id || body.id || '');
    if (!/^[A-Za-z0-9_-]{8,64}$/.test(cancelId)) return send(res, 400, { error: 'Invalid generation request.' });
    try {
      const canceled = await replicate('https://api.replicate.com/v1/predictions/' + cancelId + '/cancel', token, { method: 'POST' });
      if (!canceled.ok && canceled.status !== 409) return send(res, 502, { error: 'Could not cancel generation.' });
      return send(res, 200, { ok: true });
    } catch { return send(res, 502, { error: 'Could not cancel generation.' }); }
  }
  if (action !== 'poll') return send(res, 400, { error: 'Unknown media action.' });
  const id = String(req.query?.id || body.id || '');
  const modelKey = String(req.query?.model || body.model || '');
  const model = MODELS[modelKey];
  if (!model || !/^[A-Za-z0-9_-]{8,64}$/.test(id)) return send(res, 400, { error: 'Invalid generation request.' });
  try {
    const response = await replicate('https://api.replicate.com/v1/predictions/' + id, token);
    const data = await response.json().catch(() => ({}));
    if (!response.ok) return send(res, response.status === 401 ? 401 : 502, { error: data.detail || 'Could not check generation status.' });
    if (data.status === 'failed' || data.status === 'canceled') return send(res, 502, { status: data.status, error: data.error || 'The model did not finish generation.' });
    if (data.status !== 'succeeded') return send(res, 202, { status: data.status || 'processing', pending: true });
    const output = Array.isArray(data.output) ? data.output[0] : data.output;
    if (typeof output !== 'string') return send(res, 502, { error: 'The model returned an unsupported output.' });
    const fileUrl = new URL(output);
    if (fileUrl.protocol !== 'https:' || !(fileUrl.hostname === 'replicate.delivery' || fileUrl.hostname.endsWith('.replicate.delivery'))) return send(res, 502, { error: 'The model returned an untrusted file location.' });
    const file = await fetch(fileUrl, { headers: { accept: model.kind === 'video' ? 'video/mp4,video/*' : 'image/*' } });
    const type = file.headers.get('content-type') || '';
    if (!file.ok || !(model.kind === 'video' ? type.startsWith('video/') : type.startsWith('image/'))) return send(res, 502, { error: 'The generated file could not be downloaded.' });
    const bytes = Buffer.from(await file.arrayBuffer());
    if (bytes.length > 80 * 1024 * 1024) return send(res, 502, { error: 'The generated file is too large to import.' });
    return send(res, 200, bytes, type.split(';')[0]);
  } catch (error) { return send(res, 502, { error: 'Could not retrieve the generated media.' }); }
}
