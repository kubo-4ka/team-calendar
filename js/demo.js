'use strict';
/* お試し：ブラウザの中の仮のフォルダを共有フォルダに見立てる。?demo=1 は2年分のサンプル、?demo=empty は空のチーム（取り込みの練習用） */
const DEMO_VER = 14, DEMO_DIR = 'team-calendar-demo' + (DEMO_EMPTY ? '-empty' : '');
const demoRoot = () => navigator.storage.getDirectory();
async function wipeDemo() { try { await (await demoRoot()).removeEntry(DEMO_DIR, { recursive: true }); } catch { /* なければ何もしない */ } }
/* 仮のフォルダを作れない環境（プライベートウィンドウなど）では、メモリの上に作る。閉じると消えるが、予定は IndexedDB に残る */
function memFolder(name) {
  const m = new Map(); let ver = 0; const nf = () => new DOMException('not found', 'NotFoundError');
  const file = n => ({ kind: 'file', name: n, getFile: async () => { const f = m.get(n); return { lastModified: f.v, size: f.text.length, text: async () => f.text }; }, createWritable: async () => { let b = ''; return { write: async t => { b += t; }, close: async () => { m.set(n, { text: b, v: ++ver }); }, abort: async () => {} }; } });
  return { kind: 'directory', name, getDirectoryHandle: async (n, { create } = {}) => { if (!m.has(n)) { if (!create) throw nf(); m.set(n, memFolder(n)); } return m.get(n); }, getFileHandle: async (n, { create } = {}) => { if (!m.has(n) && !create) throw nf(); return file(n); }, entries: async function* () { for (const [n, x] of [...m]) yield [n, x.kind ? x : file(n)]; } };
}
async function setupDemo() {
  let dir = null; const ok = await idb.get('demo') === DEMO_VER;
  if (!ok) { await wipeDemo(); await idb.clearEnts(); await hist.clear(); localStorage.removeItem(ME_KEY); resetStore(); }
  try { dir = await (await demoRoot()).getDirectoryHandle(DEMO_DIR, { create: true }); } catch (e) { console.warn('仮のフォルダをメモリの上に作ります', e); dir = memFolder(DEMO_DIR); }
  const mark = () => writeText(dir, MARKER, toCsv([['app', APP_ID], ['teamId', DEMO_DIR]]));
  if (ok && !dir.queryPermission) { await mark(); if (!DEMO_EMPTY) await demoHistory(dir, ui.story[0][0]); sync.markAll(); await hist.markAll(); }
  if (!ok) {
    await mark(); ui.teamId = DEMO_DIR; ui.hidden = []; ui.me = store.me = ''; ui.wrap = false; ui.marks = { day: '', ids: [] };
    commit(seedOps(), { undo: false, via: '' });
    if (!DEMO_EMPTY) {
      const s = demoStory(); setMe(s.me); ui.showNote = true; ui.story = s.story; await idb.putEnts(applyDemoStory(s)); await idb.set('dirty', [...store.dirty]);
      { await demoHistory(dir, s.from); sync.reset(dir); const l = [...s.cells].filter(([id, c]) => splitCell(id).date > today() && c.patch.kind === 'annual').slice(0, 2); for (const [i, [id]] of l.entries()) await demoWrite(id, { kind: i ? 'trip' : 'pm' }); } // 競合の例
    }
    await idb.set('demo', DEMO_VER); await saveUi();
  }
  sync.reset(dir);
}
/* 別の人の端末が、こちらの変更を見ずに書いたことにする */
async function demoWrite(id, patch, who = '') {
  const e = fixEnt('cell', { id, m: CRDT.meta() }), { owner, date } = splitCell(id), by = who || members().find(m => m.id !== owner && m.id !== ui.me && activeOn(m, today()))?.id || ''; CRDT.write(e, patch, { dev: 'demo' + Date.now().toString(36), by, at: Date.now() - 60000 });
  await writeText(await subDir(sync.dir, 'data/calendar', true), `${date.slice(0, 7)}_demo${uid('')}.csv`, toCsv([CAL_HEAD, [date, '', '', '', '', '', JSON.stringify({ e })]]));
}
/* 競合の練習：説明 → 例を作る → その場で選ぶ */
async function demoConflict() {
  const me = getEnt('member', ui.me), other = members().find(m => m.id !== ui.me && m.mgr && activeOn(m, today())) || members().find(m => m.id !== ui.me && activeOn(m, today())); if (!me || !other || !sync.dir) return toast('この環境では試せません', 'warn');
  let k = addKey(today(), 7); while (isOff(k) || !activeOn(me, k) || cellOf(me.id, k)?.kind) k = addKey(k, 1); const id = cellId(me.id, k);
  const { v } = await dlg('競合を試す', `<p><b>競合とは</b>：2人が、お互いの変更をまだ見ていない間に、<b>同じ人の同じ日</b>を違う内容に変えることです。</p><p>ボタンを押すと、次の例を作ります。</p><table class="sheet"><tbody><tr><th class="nm">あなたの端末</th><td>${esc(me.name)}さんの ${mdw(k)} を「<b>年次</b>」にする</td></tr><tr><th class="nm">${esc(other.name)}さんの端末</th><td>同じマスを、ほぼ同時に「<b>出張</b>」にする</td></tr></tbody></table><p>この後、どちらを残すかを選ぶ小窓が出ます。本番でも、読み込んだ時に競合があれば知らせます。</p>`, [['ok', '例を作って試す'], ['', 'やめる']]); if (v !== 'ok') return;
  await loading('競合の例を作っています…', async () => { if (sync.busy) await sync.busy; commit([{ t: 'cell', id, patch: { kind: 'annual' } }]); await demoWrite(id, { kind: 'trip' }, other.id); await sync.run(); });
  gotoCell(me.id, k); if (!await openConf(id)) toast('右上の赤い印が、競合しているマスです。右クリック →「競合を解決」で選べます');
}
/* 立場を変えて試す（本番では、利用者は変えられない） */
async function demoViewAs() {
  const l = members().filter(m => activeOn(m, today())), pick = [l.find(m => isOwn(m) && m.mgr), l.find(m => isOwn(m) && !m.mgr), ...listEnt('company').map(c => l.find(m => m.company === c.id))].filter(Boolean);
  const { v, d } = await dlg('立場を変えて試す', `<p>プロパーは全部のシート、協力会社の人は「休暇等」シートだけが見えます。本番では、最初に選んだ利用者から変えられません。</p><div class="picks">${pick.map(m => `<label class="pick"><input type="radio" name="m" value="${m.id}"${m.id === ui.me ? ' checked' : ''}><b>${esc(whoText(m))}</b></label>`).join('')}</div>`, [['ok', 'この人として見る'], ['', 'キャンセル']]);
  const id = d.querySelector('[name=m]:checked')?.value; if (v === 'ok' && id) { setMe(id); store.undo = []; store.redo = []; ui.marks = { day: '', ids: [] }; ui.mute = []; setSheet('cal'); CMD.today(); checkNotify(); }
}
/* 2年分の履歴を、データに残した「誰がいつ」から作る。ときどき、書き直した跡も入れる */
async function demoHistory(dir, from) {
  const out = new Map(), t0 = utcOf(from), mgr = ui.me, now = Date.now(); let i = 0; const add = x => { if (x.at > now) return; const ym = monthOf(x.at); if (!out.has(ym)) out.set(ym, []); out.get(ym).push({ byName: memberName(x.by), v: '入力', ...x }); };
  for (const t of TYPES) for (const e of store.ents[t].values()) {
    if (!X_TABLE[t]) { if (e.from > from) add({ at: utcOf(e.from) - 14 * 864e5, by: mgr, t, id: e.id, w: targetLabel(t, e), f: '（追加）', b: '', a: Object.keys(FIELDS[t]).filter(f => f !== 'order' && !CRDT.same(e[f], FIELDS[t][f])).map(f => `${fieldLabel(t, f)}：${valueLabel(t, f, e[f], e)}`).join('、') }); continue; }
    if (t !== 'cell' && t !== 'dutyday') continue; const w = targetLabel(t, e);
    for (const f in e.m.d) { const [, , at, by] = e.m.d[f], a = valueLabel(t, f, e[f], e), b = t === 'cell' && f === 'kind' && ++i % 17 === 0 && a !== 'テレ' ? 'テレ' : '', x = { by: by || mgr, t, id: e.id, w, f: fieldLabel(t, f) }; if (b) add({ ...x, at: Math.max(t0, at - (1 + i % 5) * 864e5), b: '', a: b }); add({ ...x, at, b, a }); }
  }
  const d = await subDir(dir, 'data/history', true); for (const [ym, l] of out) await writeText(d, `${ym}_demolog.csv`, hist.toCsv(l.sort((a, b) => a.at - b.at)));
}
const demoStoryDlg = () => dlg('お試しデータのあらすじ', `<p>プロパー（A班・B班）と協力会社3社のチームが、2年間使ってきたというデータです。日付を押すと、その時期の表に移ります。人名・会社名は架空です。</p><table class="sheet"><tbody>${(ui.story || []).map(([k, t]) => `<tr><td><button type="button" data-jump="${k}">${k.replaceAll('-', '/')}</button></td><td>${esc(t)}</td></tr>`).join('')}</tbody></table>`, [['ok', '閉じる']], { init: (d, close) => { d.onclick = e => { const k = e.target.dataset.jump; if (k) { close(''); gotoCell('', k); } }; } });
