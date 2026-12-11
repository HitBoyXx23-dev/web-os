import { readdir } from 'node:fs/promises';
import { spawnSync } from 'node:child_process';
import { resolve, relative } from 'node:path';

const roots = ['api', 'lib', 'scripts', 'public/js'];
const skip = new Set(['public/js/vendor']);
const files = [];
async function walk(dir) {
  let entries;
  try { entries = await readdir(dir, { withFileTypes: true }); }
  catch (error) { if (error.code === 'ENOENT') return; throw error; }
  for (const entry of entries) {
    const path = resolve(dir, entry.name);
    const rel = relative(process.cwd(), path).replaceAll('\\\\', '/');
    if (entry.isDirectory()) {
      if (!skip.has(rel)) await walk(path);
    } else if (/\\.(?:m?js|cjs)$/.test(entry.name)) files.push(path);
  }
}
for (const root of roots) await walk(root);
for (const file of ['server.js', 'party.js']) files.push(resolve(file));
let failed = false;
for (const file of [...new Set(files)].sort()) {
  const result = spawnSync(process.execPath, ['--check', file], { encoding: 'utf8' });
  if (result.status !== 0) {
    failed = true;
    process.stderr.write(`\\nSyntax error: ${relative(process.cwd(), file)}\\n${result.stderr || result.stdout}`);
  }
}
if (failed) process.exitCode = 1;
else console.log(`Syntax check passed for ${new Set(files).size} JavaScript files.`);
