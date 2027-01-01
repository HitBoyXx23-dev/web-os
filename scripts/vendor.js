// Copies the proxy client files out of node_modules into public/. Run after upgrading deps.
import { cpSync, mkdirSync } from 'node:fs';
import { scramjetPath } from '@mercuryworkshop/scramjet/path';
import { baremuxPath } from '@mercuryworkshop/bare-mux/node';
import { epoxyPath } from '@mercuryworkshop/epoxy-transport';
import { libcurlPath } from '@mercuryworkshop/libcurl-transport';

const copy = (from, to, files) => { mkdirSync(to, { recursive: true }); for (const f of files) cpSync(`${from}/${f}`, `${to}/${f}`); };
copy(scramjetPath, 'public/scram', ['scramjet.all.js', 'scramjet.sync.js', 'scramjet.wasm.wasm']);
copy(baremuxPath, 'public/baremux', ['index.js', 'worker.js']);
copy(epoxyPath, 'public/epoxy', ['index.mjs']);
copy(libcurlPath, 'public/libcurl', ['index.mjs']);
console.log('Vendored active proxy files into public/{scram,baremux,epoxy,libcurl,hitboy}');
