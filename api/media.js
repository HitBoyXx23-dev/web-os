import { handleReplicate } from '../lib/replicate.js';

export default async function handler(req, res) {
  if (req.method === 'POST' && (!req.body || typeof req.body !== 'object')) {
    const chunks = [];
    for await (const chunk of req) chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
    try { req.body = JSON.parse(Buffer.concat(chunks).toString('utf8')); } catch { req.body = {}; }
  }
  return handleReplicate(req, res);
}
