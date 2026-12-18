import { readdir } from 'node:fs/promises';
import { spawnSync } from 'node:child_process';
import { resolve, relative } from 'node:path';

const roots = ['api', 'lib', 'scripts', 'public/js', 'test'];
const files = [];
async function walk(dir) {
  let entries;
  try { entries = await readdir(dir, { withFileTypes: true }); }
  catch (error) { if (error.code === 'ENOENT') return; throw error; }
  for (const entry of entries) {
    const path = resolve(dir, entry.name);
    if (entry.isDirectory()) await walk(path);
    else if (/\.(?:m?js|cjs)$/.test(entry.name)) files.push(path);
  }
}
for (const root of roots) await walk(root);
for (const file of ['server.js', 'party.js', 'public/sw.js', 'public/hitboy/engine.js', 'public/hitboy/transport.mjs']) files.push(resolve(file));
let failed = false;
let checked = 0;
for (const file of [...new Set(files)].sort()) {
  const result = spawnSync(process.execPath, ['--check', file], { encoding: 'utf8' });
  checked++;
  if (result.error || result.status !== 0) {
    failed = true;
    process.stderr.write(`\nSyntax error: ${relative(process.cwd(), file)}\n${result.error?.message || result.stderr || result.stdout || `Process exited with status ${result.status}, signal ${result.signal ?? 'none'}`}`);
  }
}
if (failed) process.exitCode = 1;
else console.log(`Syntax check passed for ${checked} JavaScript files.`);
