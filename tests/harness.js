// 1台分のアプリ（画面なし）を独立した環境で動かす。共有フォルダはメモリ上の偽物を使う
const vm = require('vm'), fs = require('fs'), path = require('path');
const clock = { t: new Date(2026, 10, 30, 9, 0).getTime() }; // 2026/11/30(月)
function device(name) {
  const FakeDate = class extends Date { constructor(...a) { if (a.length) super(...a); else super(clock.t); } static now() { return clock.t; } };
  const ctx = vm.createContext({ console: { ...console, warn() {} }, Date: FakeDate, TextDecoder, TextEncoder, Blob, Response, DecompressionStream, setTimeout, clearTimeout });
  for (const f of ['util', 'crdt', 'store', 'logic', 'bundle', 'history', 'csvio', 'sync', 'demo-story']) vm.runInContext(fs.readFileSync(path.join(__dirname, '../js', f + '.js'), 'utf8'), ctx, { filename: f + '.js' });
  const run = c => vm.runInContext(c, ctx);
  run(`store.dev = ${JSON.stringify(name)}`);
  return { ctx, run, j: c => JSON.parse(run(`JSON.stringify(${c})`) ?? 'null'), connect: d => { ctx.__d = d; run('sync.reset(__d)'); }, sync: async () => { const n = await run('sync.run()'); if (run('sync.status') !== 'ok') throw new Error(run('sync.error')); return n; } };
}
function memDir() {
  const files = new Map(), dirs = new Map(); let ver = 0;
  const nf = () => Object.assign(new Error('not found'), { name: 'NotFoundError' });
  const fh = n => ({ kind: 'file', getFile: async () => { const f = files.get(n); return { lastModified: f.v, size: f.text.length, text: async () => f.text }; }, createWritable: async () => { let b = ''; return { write: async t => { b += t; }, close: async () => { files.set(n, { text: b, v: ++ver }); }, abort: async () => {} }; } });
  return {
    kind: 'directory', files, dirs,
    getDirectoryHandle: async (n, { create } = {}) => { if (!dirs.has(n)) { if (!create) throw nf(); dirs.set(n, memDir()); } return dirs.get(n); },
    getFileHandle: async (n, { create } = {}) => { if (!files.has(n) && !create) throw nf(); return fh(n); },
    removeEntry: async n => { dirs.delete(n); files.delete(n); },
    entries: async function* () { for (const n of [...files.keys()]) yield [n, fh(n)]; for (const [n, d] of [...dirs]) yield [n, d]; }
  };
}
module.exports = { device, memDir, clock };
