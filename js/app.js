'use strict';
/* 起動・リボン・シートの切り替え・設定の保存・通知・共有フォルダの接続 */
const SHEETS = [['cal', '休暇等'], ['lh', '大型連休予定'], ['duty', '当番表'], ['leave', '年次・特別休暇'], ['sum', '集計'], ['alert', '通知'], ['conf', '競合'], ['hist', '履歴'], ['member', 'メンバー'], ['hol', '祝日'], ['set', '設定']];
/* プロパーは全部のシート、協力会社の人は「休暇等」だけ（見せ方の区別で、共有フォルダの中身は隠せない） */
const meOwn = () => { const m = getEnt('member', ui.me); return m ? isOwn(m) : !members().length; }, sheets = () => meOwn() ? SHEETS : SHEETS.slice(0, 1);
/* 利用者は、最初に選んだ人をこのブラウザの localStorage に覚え、変えられないようにする */
const ME_KEY = 'team-calendar-me' + (DEMO ? '-demo' + (DEMO_EMPTY ? '-empty' : '') : '');
const loadMe = () => { try { const x = JSON.parse(localStorage.getItem(ME_KEY)); return x?.team === ui.teamId ? x.id : ''; } catch { return ''; } };
function setMe(id) { ui.me = store.me = id; localStorage.setItem(ME_KEY, JSON.stringify({ team: ui.teamId, id })); }
/* 自分に届く通知。「自分だけ非表示」にしたものを除く */
const myAlerts = () => splitMute(alertsFor(ui.me), ui.mute).on;
/* 書き出すファイル名の頭に、チーム名を付ける */
const fileName = n => [String(cfg().name || '').replace(/[\\/:*?"<>|\s\u0000-\u001f]+/g, ''), n].filter(Boolean).join('_');
/* 競合の知らせも、プロパーだけに出す（協力会社の人は、マスの赤い印の右クリックで選べる） */
const myConflicts = () => meOwn() ? listConflicts() : [];
const CELL_SIZE = { fs: [9, 20, 12], wc: [36, 200, 56], wn: [70, 300, 128] }; // マスの文字・日付の列・名前の列 [最小, 最大, 標準]
const GRID_SHEETS = new Set(['cal', 'lh', 'duty']);
/* この端末だけの設定（表示する人・拡大率など） */
const ui = { sheet: 'cal', me: '', start: '', span: 3, showDefault: true, showNote: true, showTeam: true, showDuty: true, showSum: true, wrap: false, ribbon: true, nameMode: 'disp', fs: 12, wc: 56, wn: 128, hidden: [], zoom: 1, syncSec: 60, osNotify: false, os: {}, osMark: null, bk: { days: 1, keep: 14, last: 0, err: '' }, bkName: '', lh: '', marks: { day: '', ids: [] }, mute: [], teamId: '' };
const VOLATILE = new Set(['sheet', 'start', 'fy', 'holY', 'sumA', 'sumB', 'alertTab', 'lh', 'dutyOld', 'me', 'histQ', 'histBy', 'histM', 'histN', 'muted']);
const saveUi = () => idb.set('ui', Object.fromEntries(Object.entries(ui).filter(([k]) => !VOLATILE.has(k)))).catch(() => {});
let _t = null, _loop = null, _push = null, _lastConf = 0;

/* ---- 描画 ---- */
const rangeOf = s => {
  if (s === 'lh') { const l = curLh(); return l ? [l.from, l.to < l.from ? l.from : l.to] : [today(), today()]; }
  const a = (ui.start || today().slice(0, 7)) + '-01'; return [a, monthEndKey(addMonths(a.slice(0, 7), ui.span - 1))];
};
/* プルダウンや日付の選択を開いているか。開いている間に描き直すと、部品が作り直されて閉じてしまう */
const picking = () => { try { return !!document.querySelector('select:open,input:open'); } catch { return false; } };
let _late = false; // 入力の途中で見送った描き直しがあるか
function refresh() {
  clearTimeout(_t); _t = null; if (picking()) { _t = setTimeout(refresh, 150); return; } // 閉じるまで待つ
  _late = false; const bp = !meOwn(); if (!sheets().some(s => s[0] === ui.sheet)) ui.sheet = 'cal'; const grid = GRID_SHEETS.has(ui.sheet), view = $('#view'), top = $('#gridtop');
  const f = document.activeElement?.dataset?.ed !== undefined ? document.activeElement : null, back = f && [f.dataset.t, f.dataset.id, f.dataset.f], pos = f?.type === 'text' && [f.selectionStart, f.selectionEnd];
  if (f && f.type !== 'checkbox' && f.tagName === 'INPUT' && f.value !== f.defaultValue) { _late = true; return; } // 入力の途中は描き直さない（確定した時に描き直す）
  const css = document.documentElement.style; css.setProperty('--z', ui.zoom); for (const k in CELL_SIZE) { css.setProperty('--' + k, ui[k]); $(`[data-cell=${k}]`).value = ui[k]; } css.setProperty('--rh', Math.max(17, Math.round(ui.fs * 1.75))); $('#names').value = ui.nameMode;
  $('#gridbox').hidden = !grid; view.hidden = grid; $('#fbar').classList.toggle('off', !grid);
  if (grid) { top.innerHTML = ui.sheet === 'lh' ? V.lhTop() : ui.sheet === 'duty' ? V.dutyTop() : ''; top.hidden = ui.sheet === 'cal'; const none = ui.sheet === 'lh' && !curLh(); $('#scroll').hidden = none; if (!none && !G.edit) renderGrid(ui.sheet, ...rangeOf(ui.sheet)); }
  else { const same = view.dataset.s === ui.sheet, y = same ? view.scrollTop : 0, xs = same ? $$('.xw>.xs').map(x => x.scrollLeft) : []; view.innerHTML = V[ui.sheet](); wideTables(view, xs); view.scrollTop = y; view.dataset.s = ui.sheet; }
  if (back) { const x = [...document.querySelectorAll('[data-ed]')].find(x => x.dataset.t === back[0] && x.dataset.id === back[1] && x.dataset.f === back[2]); x?.focus(); if (x && pos) x.setSelectionRange(...pos); }
  const n = { alert: myAlerts().length, conf: listConflicts().length };
  document.body.classList.toggle('bp', bp); document.body.classList.toggle('ribmin', !ui.ribbon); $('#ribpin').textContent = ui.ribbon ? '⌃' : '⌄'; $('#theme').value = themePref;
  $('#tabs').innerHTML = sheets().map(([k, t]) => `<button role="tab" data-sheet="${k}" aria-selected="${k === ui.sheet}" class="${k === ui.sheet ? 'on' : ''}">${t}${n[k] ? `<em class="${k}">${n[k]}</em>` : ''}</button>`).join('');
  navigator.setAppBadge?.(bp ? 0 : n.alert + n.conf).catch?.(() => {});
  const nm = cfg().name; $('#title').textContent = (!nm ? '休暇等カレンダー' : nm.includes('カレンダー') ? nm : nm + '　休暇等カレンダー') + (DEMO ? DEMO_EMPTY ? '（お試し・空のチーム）' : '（お試し）' : '');
  $('#kinds').innerHTML = listEnt('kind').map(k => `<button data-kind="${esc(k.name)}"${k.color ? ` class="kc" style="--k:${esc(k.color)}"` : ''} title="選んだ範囲に「${esc(k.name)}」を入れる">${esc(k.name)}</button>`).join('');
  $$('[data-tgl]').forEach(b => { b.checked = !!ui[b.dataset.tgl]; }); $('#span').value = ui.span; $('#month').value = ui.start || today().slice(0, 7); $('#zoom').value = Math.round(ui.zoom * 100);
  $('[data-cmd=undo]').disabled = !store.undo.length; $('[data-cmd=redo]').disabled = !store.redo.length;
  renderStatus();
}
const refreshSoon = () => { if (!_t) _t = setTimeout(refresh, 0); };
/* ---- 戻る・進む ----
 * ブラウザの履歴に乗せるので、Alt+←・Alt+→、マウスの戻るボタン、ブラウザの ← → がそのまま使える。
 * 移った時だけ1つ進める（シートの切り替え、通知などからマスへ飛んだ時、設定の見出しへ飛んだ時、「今日へ」、月の指定）。入力や、マスの移動では増えない */
const navs = { id: Date.now().toString(36), i: 0, top: 0, at: [], busy: false, skip: false };
const navHere = () => { const s = GRID_SHEETS.has(ui.sheet) ? $('#scroll') : $('#view'); return { sheet: ui.sheet, start: ui.start, lh: ui.lh, fy: ui.fy, holY: ui.holY, alertTab: ui.alertTab, row: rowKey(rowAt(G.r)), key: G.cols[G.c] || '', x: s.scrollLeft, y: s.scrollTop }; };
const navPlace = p => JSON.stringify([p.sheet, p.start, p.lh, GRID_SHEETS.has(p.sheet) ? [p.row, p.key] : '']);
function nav(fn, force = false) {
  if (navs.busy) return fn(); const a = navHere(); let r; navs.busy = true; try { r = fn(); } finally { navs.busy = false; }
  const b = navHere(); if (force || navPlace(a) !== navPlace(b)) { history.replaceState({ nav: navs.i, p: a }, ''); navs.at.length = navs.i; navs.at[navs.i] = a; navs.top = ++navs.i; history.pushState({ nav: navs.i, p: b }, ''); }
  navBtn(); return r;
}
const navBtn = () => { $('[data-cmd=back]').disabled = navs.i < 1; $('[data-cmd=fwd]').disabled = navs.i >= navs.top; };
async function navPop(e) {
  if (navs.skip) { navs.skip = false; return; } const n = e.state?.nav; if (!Number.isInteger(n)) return;
  if ($('dialog[open]') || !$('#load').hidden) { if (n !== navs.i) { navs.skip = true; history.go(navs.i - n); } return; } // 小窓や読み込みの間は動かさない
  if (G.edit) endEdit(true); if (document.activeElement?.dataset?.ed !== undefined) document.activeElement.blur();
  navs.at[navs.i] = navHere(); const p = navs.at[n] || e.state.p; navs.i = n; navs.top = Math.max(navs.top, n); navBtn(); if (!p) return;
  closePop(); $('#menu').hidden = true; for (const k of ['sheet', 'start', 'lh', 'fy', 'holY', 'alertTab']) ui[k] = p[k];
  await slowly(() => {
    refresh(); const grid = GRID_SHEETS.has(ui.sheet), s = grid ? $('#scroll') : $('#view');
    if (grid) { const r = G.rows.findIndex(x => rowKey(x) === p.row), c = G.cols.indexOf(p.key); if (r >= 0 && c >= 0) select(r, c); }
    if (ui.sheet === p.sheet) { s.scrollLeft = p.x; s.scrollTop = p.y; } focusGrid();
  }, p.sheet);
  if (ui.sheet === 'hist') loadHist(); loadSolved();
}
const setSheet = s => nav(() => goSheet(s));
function goSheet(s) { if (G.edit) endEdit(true); if (document.activeElement?.dataset?.ed !== undefined) document.activeElement.blur(); ui.sheet = s; refresh(); focusGrid(); if (ui.sheet === 'hist') loadHist(); loadSolved(); }
/* 競合シートを開いている時だけ、解決した記録を読む */
async function loadSolved() { if (ui.sheet !== 'conf') return; try { hist.done = await hist.solved(); } catch (e) { hist.done = hist.done || []; toast('解決した記録を読めません：' + e.message, 'warn'); } if (ui.sheet === 'conf') refresh(); }
/* 人数×日数が多くて描画に時間がかかる時だけ、読み込み中の表示を出す */
const slowly = (fn, sheet = ui.sheet) => (sheet === 'cal' && ui.span * members().length > 180) || sheet === 'sum' ? loading('表示しています…', async () => fn()) : fn();
async function loadHist(d = 0) {
  const v = hist.view; v.ym = d ? addMonths(v.ym, d) : ui.histM || v.ym || today().slice(0, 7); ui.histM = ''; ui.histN = 0;
  try { await loading('履歴を読み込んでいます…', async () => { v.rows = await hist.read(v.ym); }, { delay: 200 }); } catch (e) { v.rows = v.rows || []; toast('履歴を読めません：' + e.message, 'warn'); } if (ui.sheet === 'hist') refresh();
}
function renderStatus() {
  copyState();
  const s = sync, un = store.dirty.size, bad = [...s.bad.values()].some(n => n > 2);
  const t = s.busy ? '同期中…' : s.status === 'ok' ? `${un ? '書き込み待ち' : '保存済み'}　最終同期 ${fmtAt(s.lastAt).split(' ')[1]}${bad ? '　⚠ 読めないファイルがあります' : ''}` : s.status === 'ask' ? '未接続（変更はこの端末に保存中）' : s.status === 'error' ? '⚠ ' + s.error : '共有フォルダ未設定（この端末だけに保存中）';
  $('#sync').textContent = t; $('#sync').className = 'st-' + s.status; $('#info').textContent = selInfo(); $('#zoomv').textContent = Math.round(ui.zoom * 100) + '%';
  const bar = $('#msgbar'), show = s.status === 'ask' || s.status === 'error'; bar.hidden = !show; if (show) $('#msgtext').textContent = s.status === 'ask' ? '共有フォルダへのアクセスを許可すると、メンバーの更新を読み込めます。' : `共有フォルダを読み書きできません：${s.error}（変更はこの端末に残っています）`;
}

/* ---- 同期 ---- */
async function flush() { if (sync.busy) await sync.busy; if (sync.dir && sync.status !== 'ask') return sync.run(); }
function schedulePush() { clearTimeout(_push); _push = setTimeout(flush, 600); }
function startLoop() { clearInterval(_loop); _loop = setInterval(() => sync.run().then(tick), Math.max(15, num(ui.syncSec, 60)) * 1000); }
async function tick() { if (!_t && !G.edit && ui.day !== today()) { ui.day = today(); refreshSoon(); } checkNotify(); checkOs(); await autoBackup(); }
async function connectDir(dir) {
  if (!await sync.permitted(true, dir)) { toast('フォルダへのアクセスが許可されませんでした', 'warn'); return false; }
  const mk = await readMarker(dir);
  if (mk?.bad) { toast('このフォルダの calendar_for_web.csv は、このアプリのものではありません', 'warn'); return false; }
  if (!mk) {
    if (ui.teamId) { await dlg('チームのフォルダではありません', '<p>選んだフォルダには、チームのデータがありません。</p><p>共有フォルダを引っ越した時は、元のフォルダの中身（calendar_for_web.csv と data フォルダ）をすべてコピーしてから、選び直してください。</p>'); return false; }
    const { v, d } = await dlg('新しいチームを始めます', `<p>「${esc(dir.name)}」には、まだチームのデータがありません。<br>ここを新しい共有フォルダとして使いますか？</p><div class="form"><label>チーム名<input name="n" autocomplete="off" placeholder="例：基盤開発チーム"></label></div><p class="hint">チーム名は、画面の上と、書き出すファイルの名前に使います。後から設定シートで変えられます。</p><p>すでにチームで使っている場合は、キャンセルして正しいフォルダを選んでください。</p>`, [['ok', '新しく始める'], ['', 'キャンセル']]); if (v !== 'ok') return false; const tname = d.querySelector('[name=n]').value.trim();
    ui.teamId = uid('tm'); await writeText(dir, MARKER, toCsv([['app', APP_ID], ['teamId', ui.teamId], ['format', '1'], ['説明', '休暇等カレンダーの共有フォルダの目印です。消さないでください。予定は data フォルダ、Excelで見る用の表は view フォルダにあります。']]));
    commit(seedOps(), { undo: false, via: '' }); if (tname) commit([{ t: 'config', id: 'config', patch: { name: tname } }], { undo: false });
  } else if (mk.teamId !== ui.teamId) {
    if (ui.teamId && !await confirmDlg('別のチームのフォルダです', `今のチームとは別の共有フォルダです。切り替えると、この端末にある今のチームのデータは消えます（元の共有フォルダには残ります）。${store.dirty.size ? '\n\n⚠ まだ共有フォルダに書き込んでいない変更があります。' : ''}`, '切り替える')) return false;
    if (sync.busy) await sync.busy; sync.dir = null; await idb.clearEnts(); await hist.clear(); resetStore(); ui.me = store.me = ''; ui.hidden = []; ui.teamId = mk.teamId;
  }
  if (sync.busy) await sync.busy;
  sync.reset(dir); hist.sig.clear(); sync.markAll(); await hist.markAll(); await idb.set('dir', dir); await saveUi(); await loading('チームのデータを読み込んでいます…', () => sync.run(true)); refresh();
  if (sync.status === 'error') { toast(sync.error, 'warn'); return false; }
  return true;
}
const canFolder = () => !!window.showDirectoryPicker && isSecureContext;
async function pickFolder() {
  if (!canFolder()) { await dlg('このブラウザでは使えません', '<p>共有フォルダの読み書きには、パソコンの <b>Microsoft Edge</b> か <b>Google Chrome</b> が必要です。https または http://localhost のアドレスから開いてください。</p>'); return false; }
  let dir; try { dir = await showDirectoryPicker({ id: 'team-calendar', mode: 'readwrite' }); } catch (e) { if (e.name !== 'AbortError') toast('フォルダを開けません：' + e.message, 'warn'); return false; }
  try { return await connectDir(dir); } catch (e) { toast('接続できません：' + e.message, 'warn'); return false; }
}
async function welcome() {
  while (!ui.teamId) {
    const { v } = await dlg('休暇等カレンダー', `<p>チームの共有フォルダを選ぶと、始められます。</p><ul><li><b>2人目以降の人</b>：チームで使っている共有フォルダを選んでください。</li><li><b>最初の人</b>：共有フォルダに空のフォルダを作って、それを選んでください。今のExcelは、その後に取り込めます。</li></ul><p class="hint">入力した内容は、選んだフォルダとこの端末だけに保存されます。インターネットには送りません。</p>${canFolder() ? '' : '<p class="bad">このブラウザでは共有フォルダを使えません。パソコンの Edge か Chrome で開いてください。</p>'}`, [['pick', '共有フォルダを選ぶ…'], ['demo', 'まず試してみる（お試しデータ）']], { lock: true });
    if (v === 'demo') { location.search = '?demo=1'; return; }
    if (v === 'pick') await pickFolder();
  }
  await firstSteps();
}
async function firstSteps() {
  while (!members().length) {
    const { v } = await dlg('メンバーの登録', '<p>まだメンバーがいません。</p><ul><li><b>ファイルを取り込む</b>：今のExcelや、一式のファイルから、メンバー・班・予定などを<b>全員分まとめて</b>登録します。1人ずつ登録する必要はありません。複数のファイルを同時に選べます。</li><li><b>名簿のひな形を保存</b>：今のExcelを取り込めない時に。名前などを書き込んで、「ファイルを取り込む」で選びます。</li><li><b>自分を登録して始める</b>：まず自分だけを登録し、ほかの人は後から手で足します。</li></ul>', [['xlsx', 'ファイルを取り込む…'], ['tpl', '名簿のひな形を保存'], ['self', '自分を登録して始める…']], { lock: true });
    if (v === 'xlsx') await importFile(); else if (v === 'tpl') { saveRoster(); toast('ひな形を保存しました（ダウンロード フォルダ）。「メンバー」シートに書き込んでください'); } else if (v === 'self') await selfRegister();
  }
  await openWho(); refresh(); checkNotify(); if (!meOwn()) return;
  if (listEnt('team').length && !listEnt('rule').length && (await dlg('出社・テレワークのルール', '<p>班ごとの出社・テレワークのルールが、まだ登録されていません。</p><p>登録するまでは、空欄の日を<b>全員出社</b>とみなすので、「出社する人が少ない」の通知が正しく出ません。</p>', [['ok', 'ルールを設定する'], ['', 'あとで']])).v === 'ok') { setSheet('set'); $('#set-rule').scrollIntoView(); }
}

/* ---- 取り込み ---- */
const pickFiles = accept => new Promise(ok => { const i = document.createElement('input'); i.type = 'file'; i.multiple = true; i.accept = accept; i.onchange = () => ok([...i.files]); i.oncancel = () => ok([]); i.click(); });
async function importFile(files = null) {
  files = files || await pickFiles('.xlsx,.csv'); if (!files.length) return;
  let p; try { p = await loading('ファイルを読んでいます…', async () => planFromFiles(await Promise.all(files.map(async f => ({ name: f.name, buf: await f.arrayBuffer() }))))); } catch (e) { return toast('取り込めません：' + e.message, 'warn'); }
  const i = p.info, some = (l, n = 12) => l.slice(0, n).join('、') + (l.length > n ? ` ほか${l.length - n}` : '');
  const li = [...i.tables.filter(([, s]) => s.add + s.mod).map(([n, s]) => [1, `${n}：追加${s.add}件・変更${s.mod}件`]), [i.members.length, `追加されるメンバー（${i.members.length}人）：${some(i.members)}`], [i.companies.length, `会社を追加：${i.companies.join('、')}`], [i.teams.length, `班を追加：${i.teams.join('、')}`], [i.cells, `予定：${i.cells}件`], [i.over, `<b class="bad">今の内容を置き換えるもの：${i.over}件</b>`], [i.notes.size, `区分にない文字（自由記述に入れます）：${esc([...i.notes].slice(0, 12).join('、'))}${i.notes.size > 12 ? ` ほか${i.notes.size - 12}種類` : ''}`], [i.holidays, `休業日：${i.holidays}件`], [i.lh.length, `大型連休：${esc(i.lh.join('、'))}`], [i.other, `設定：${i.other}件`], [i.skipped.length, `読めなかった行：${i.skipped.length}件`], [i.unread.length, `形式が分からず飛ばしたもの：${esc(i.unread.join('、'))}`]].filter(x => x[0]);
  const warns = i.warns.length ? `<details${i.warns.length < 8 ? ' open' : ''}><summary class="bad">確認してください（${i.warns.length}件）</summary><ul>${i.warns.slice(0, 50).map(w => `<li>${esc(w)}</li>`).join('')}</ul></details>` : '';
  if (!p.ops.length) return dlg('取り込み', `<p>取り込める内容が見つかりませんでした。</p>${warns}<p class="hint">一式のExcel、日付が横に並ぶ表（今のExcelの形）、祝日の表、このアプリが書き出したCSVを取り込めます。</p>`);
  const { v } = await dlg('取り込みの確認', `<p>「${esc(files.map(f => f.name).join('」「'))}」から、次の内容を取り込みます。追加と上書きだけで、今あるものは消しません。予定の空欄は、今の内容を残します。</p><ul>${li.map(([, t]) => `<li>${t.startsWith('<b') || t.includes('自由記述に') || t.startsWith('大型') || t.startsWith('形式') ? t : esc(t)}</li>`).join('')}</ul>${warns}`, [['ok', '取り込む'], ['', 'キャンセル']]);
  if (v === 'ok') { const n = await loading('取り込んでいます…', async () => { const n = commit(p.ops, { via: '取り込み' }); refresh(); return n; }); toast(n ? '取り込みました。間違えた時は「元に戻す」で戻せます' : '今の内容と同じでした'); }
}
const saveRoster = () => download(fileName(`名簿と設定_${stamp()}.xlsx`), writeXlsx(bundleSheets(false)), 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
async function exportDlg() {
  const [a, b] = rangeOf('cal'), { v, d } = await dlg('書き出す', `<div class="picks">${[['bundle', '一式（Excel・1ファイル）', '会社・班・メンバー・区分・ルール・当番・予定など全部。引っ越しや、まとめて直す時に'], ['matrix', '休暇等の表（今のExcelと同じ並び）', '空欄は空欄のまま'], ['full', '休暇等の表（班の既定を入れた形）', '空欄に出社・テレを入れる'], ['long', '予定の一覧（1件1行）', '取り込みで戻せる形。集計にも向く'], ['roster', '名簿と設定（Excel・予定は入れない）', '会社・表示名・管理職などを、表計算ソフトでまとめて直す時や、移行の準備に'], ['members', 'メンバー', ''], ['settings', '設定一式', '区分・ルール・当番・通知の条件など'], ['holidays', '祝日・休業日', '']].map(([k, t, s], i) => `<label class="pick"><input type="radio" name="k" value="${k}"${i ? '' : ' checked'}><b>${t}</b><small>${s}</small></label>`).join('')}</div><p>期間（一式・メンバー・設定以外） <input type="date" name="a" value="${a}">～<input type="date" name="b" value="${b}"></p><p><label><input type="checkbox" name="f"${ui.hidden.length ? ' checked' : ' disabled'}> 表示している人だけにする（休暇等の表）</label></p>`, [['ok', '書き出す'], ['', 'キャンセル']]);
  if (v !== 'ok') return; const q = n => d.querySelector(`[name=${n}]`), k = d.querySelector('[name=k]:checked').value, x = isKey(q('a').value) ? q('a').value : a, y = isKey(q('b').value) ? q('b').value : b, ids = q('f').checked ? members().filter(m => !ui.hidden.includes(m.id)).map(m => m.id) : null;
  if (k === 'bundle') return loading('書き出しています…', async () => download(fileName(`休暇等カレンダー一式_${stamp()}.xlsx`), writeXlsx(bundleSheets()), 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'));
  if (k === 'roster') return loading('書き出しています…', async () => saveRoster());
  const [n, c] = { matrix: () => ['休暇等', matrixCsv(x, y, { ids })], full: () => ['休暇等_既定入り', matrixCsv(x, y, { ids, withDefault: true })], long: () => ['予定一覧', longCsv(x, y)], members: () => ['メンバー', membersCsv()], settings: () => ['設定', settingsCsv()], holidays: () => ['祝日', holidaysCsv(+x.slice(0, 4), +y.slice(0, 4))] }[k](); download(fileName(`${n}_${stamp()}.csv`), c);
}

/* ---- バックアップ ---- */
let _bk = false;
async function autoBackup(force = false) {
  const b = ui.bk; if (_bk || !ui.bkName || DEMO && !force || (!force && (Date.now() - b.last < b.days * 864e5 - 36e5 || sync.status !== 'ok'))) return; _bk = true;
  try { const dir = await idb.get('bkDir'); if (!await sync.permitted(force, dir)) throw new Error('保存先へのアクセスの許可が必要です。「今すぐ保存」を押してください'); await writeBackup(dir, num(b.keep, 14)); b.last = Date.now(); b.err = ''; if (force) toast('バックアップを保存しました'); }
  catch (e) { const m = '前回は保存できませんでした：' + (NOTFOUND(e) ? '保存先が見つかりません' : e.message); if (b.err !== m || force) toast('バックアップ ' + m, 'warn'); b.err = m; }
  _bk = false; await saveUi(); if (ui.sheet === 'set') refreshSoon();
}

/* ---- 通知：画面の中は、新しいものはその場で、残っているものは1日1回まとめて。パソコンの通知は、種類ごとに決めたタイミングで ---- */
async function osNotify(title, body) {
  if (!ui.osNotify || !('Notification' in window) || Notification.permission !== 'granted') return; const o = { body, tag: 'team-calendar', renotify: true, icon: 'icons/icon-192.png' };
  try { const r = await navigator.serviceWorker?.getRegistration(); r ? await r.showNotification(title, o) : new Notification(title, o); } catch { /* 画面内の通知は出ている */ }
}
function checkNotify() {
  if (!ui.me || !meOwn()) return; const l = myAlerts(), mk = ui.marks, first = mk.day !== today(), fresh = first ? l : l.filter(a => !mk.ids.includes(a.key));
  const ids = l.map(a => a.key); if (first || fresh.length || ids.length !== mk.ids.length) { ui.marks = { day: today(), ids }; saveUi(); } if (!fresh.length) return;
  const t = first ? `対応が必要なお知らせ ${l.length}件` : `新しいお知らせ ${fresh.length}件`, b = fresh.slice(0, 3).map(a => `${a.date ? mdw(a.date) + ' ' : ''}${a.title}`).join('\n');
  toast(`${t}：${b.replace(/\n/g, ' ／ ')}`, 'warn', { label: '見る', fn: () => { ui.alertTab = 'me'; setSheet('alert'); } });
}
let _osBoot = true;
const osReset = () => { ui.osMark = { at: Date.now(), ids: osPick(myAlerts(), ui.os, { ids: [], at: Date.now() }).ids }; saveUi(); }; // 今あるものは知らせ済みとし、過ぎた定時の分も出さない
function checkOs() {
  if (!ui.osNotify || !ui.me || !meOwn()) return; if (!ui.osMark) osReset();
  const now = Date.now(), x = osPick(myAlerts(), ui.os, { ...ui.osMark, boot: _osBoot }, now), changed = x.due || x.ids.join() !== ui.osMark.ids.join(); _osBoot = false; ui.osMark = { at: now, ids: x.ids }; if (changed) saveUi();
  if (x.hit.length) osNotify(`対応が必要なお知らせ ${x.hit.length}件`, x.hit.slice(0, 3).map(a => `${a.date ? mdw(a.date) + ' ' : ''}${a.title}`).join('\n') + (x.hit.length > 3 ? `\nほか ${x.hit.length - 3}件` : ''));
}

/* ---- 操作 ---- */
const CMD = {
  /* Ctrl+S：入力途中の内容を確定し、共有フォルダへ書き出してから、全員の更新を読み込む */
  save: async () => {
    if (G.edit) endEdit(true); const f = document.activeElement; if (f?.id === 'fx' && f.value !== cellText(rowAt(G.r), G.cols[G.c])) applyEdits([{ r: G.r, c: G.c, text: f.value }]); if (f?.dataset?.ed !== undefined) f.blur();
    if (!sync.dir) return toast('共有フォルダが未設定です。「データ」タブで選んでください', 'warn');
    clearTimeout(_push); if (sync.busy) await sync.busy; const w = store.dirty.size; sync.seen.clear(); sync.deepAt = 0; const n = await loading('書き出しと読み込みをしています…', () => sync.run(true), { delay: 250, skip: true }); refresh(); if (n === undefined) return; if (ui.sheet === 'hist') loadHist();
    if (sync.status === 'ok') toast(`${w ? '共有フォルダに書き出し、' : ''}チームの更新を読み込みました（${n ? `${n}件の更新` : '新しい更新はありません'}）`); else if (sync.status === 'error') toast('書き出しできません：' + sync.error, 'warn');
  },
  sortMembers: () => { const o = (t, id) => id ? num(getEnt(t, id)?.order, 99) : t === 'company' ? -1 : 99; const l = [...members()].sort((a, b) => o('company', a.company) - o('company', b.company) || o('team', teamOf(a)) - o('team', teamOf(b)) || b.mgr - a.mgr || num(a.order) - num(b.order)); commit(l.map((e, i) => ({ t: 'member', id: e.id, patch: { order: i + 1 } })).filter((x, i) => l[i].order !== i + 1)); },
  hruleDef: async () => { if (await confirmDlg('最初の内容に戻す', '①の、最初から入っている祝日と年末年始休業を、アプリに入っている内容（2026年12月時点の法律）に戻します。\n自分で足した行は残ります。', '戻す') && !commit(hruleSeed())) toast('すでに最初の内容と同じです'); },
  undo: () => undoRedo(false), redo: () => undoRedo(true), clear: clearSel, filter: openFilter, export: exportDlg, import: () => importFile(), folder: pickFolder, who: whoInfo, viewAs: () => demoViewAs(), ribbon: () => { ui.ribbon = !ui.ribbon; ribTmp(false); saveUi(); refresh(); },
  exHist: async () => download(fileName(`編集の履歴_${hist.view.ym}.csv`), hist.toCsv(hist.view.rows || [])),
  copy: () => navigator.clipboard.writeText(copySel()).catch(() => toast('Ctrl+C を使ってください', 'warn')), cut: () => { CMD.copy(); clearSel(); },
  paste: async () => { try { pasteText(await navigator.clipboard.readText()); } catch { toast('Ctrl+V を使ってください', 'warn'); } }, 'copy-left': () => copyTo('left'), 'copy-right': () => copyTo('right'), 'copy-up': () => copyTo('up'), 'copy-down': () => copyTo('down'),
  connect: async () => { await loading('チームの更新を読み込んでいます…', () => sync.run(true), { skip: !!ui.me }); refresh(); if (sync.status === 'ok') await firstSteps(); tick(); }, reload: () => sync.dir ? CMD.save() : pickFolder(),
  back: () => history.back(), fwd: () => history.forward(),
  today: () => nav(() => { ui.start = ''; if (ui.sheet === 'lh') ui.sheet = 'cal'; refresh(); const c = G.cols.indexOf(today()); if (c >= 0) { select(G.r, c); scrollToCell(G.r, Math.max(0, c - 2), true); } }),
  prev: () => { ui.start = addMonths(ui.start || today().slice(0, 7), -1); return slowly(refresh); }, next: () => { ui.start = addMonths(ui.start || today().slice(0, 7), 1); return slowly(refresh); },
  zoomin: () => setZoom(ui.zoom + .1), zoomout: () => setZoom(ui.zoom - .1), exLeave: () => { const fy = ui.fy || fyOf(today()); download(fileName(`年次特別休暇_${fy}年度.csv`), leaveCsv(fy)); },
  osNotify: async () => { if (ui.osNotify && Notification.permission === 'granted') ui.osNotify = false; else { if (!('Notification' in window)) return toast('このブラウザでは使えません', 'warn'); ui.osNotify = await Notification.requestPermission() === 'granted'; if (ui.osNotify) { _osBoot = false; osReset(); } toast(ui.osNotify ? 'アプリを開いている間（最小化も可）、下の表のタイミングで通知します' : 'ブラウザの設定で通知が止められています', ui.osNotify ? '' : 'warn'); } saveUi(); refresh(); },
  osTest: () => osNotify('通知の確認', 'このように、右下などに出ます'), osDef: () => { ui.os = {}; osReset(); refresh(); },
  bkDir: async () => { if (!canFolder()) return toast('このブラウザでは使えません', 'warn'); try { const d = await showDirectoryPicker({ id: 'team-calendar-bk', mode: 'readwrite' }); await idb.set('bkDir', d); ui.bkName = d.name; ui.bk.last = 0; await autoBackup(true); refresh(); } catch (e) { if (e.name !== 'AbortError') toast(e.message, 'warn'); } },
  bkNow: () => autoBackup(true), furi: () => { const r = rowAt(G.r), k = G.cols[G.c]; if (r?.m && !mayEdit(r)) toast(NO_EDIT, 'warn'); else if (r?.m && isFuriOut(k, kindOf(cellOf(r.m.id, k)?.kind))) openFurikae(r.m.id, k); else toast('休日の出勤（振出）のマスを選んでください', 'warn'); },
  duty: () => { if (!meOwn()) return; const r = rowAt(G.r), k = G.cols[G.c]; if (r?.t === 'duty') openDuty(r.d.id, k); else setSheet('duty'); },
  wipe: async () => { if (!await confirmDlg('この端末のデータを消す', `この端末に保存した予定・設定・利用者の選択を消して、最初の画面に戻ります。共有フォルダの内容は消えません。${store.dirty.size && !DEMO ? '\n\n⚠ まだ共有フォルダに書き込んでいない変更があります。それは失われます。' : ''}`, '消す')) return; await hist.clear(); await idb.clearEnts(); localStorage.removeItem(ME_KEY); for (const k of ['ui', 'dir', 'bkDir', 'dirty', 'dev', 'demo']) await idb.del(k); if (DEMO) await wipeDemo(); store.dirty.clear(); location.reload(); },
  demoConflict: () => demoConflict(), story: () => demoStoryDlg(), demoEmpty: async () => { if (await confirmDlg('空のチームで取り込みを試す', 'メンバーのいない、空のチームの画面に移ります。Excelなどの取り込みを、最初から練習できます。\n\n今のお試しデータは残ります。戻る時は、右上の「お試しを終わる」を押してから、もう一度お試しを開いてください。', '空のチームへ移る')) location.search = '?demo=empty'; },
  cellReset: () => { for (const k in CELL_SIZE) ui[k] = CELL_SIZE[k][2]; saveUi(); refresh(); }, dutyOld: () => { ui.dutyOld = !ui.dutyOld; refresh(); }, endDemo: () => { location.search = ''; }
};
function setZoom(z) { ui.zoom = Math.max(.6, Math.min(1.8, Math.round(z * 10) / 10)); saveUi(); refresh(); }
function runAct(a) {
  const x = a.act || {}; if (x.duty) return openDuty(x.duty, x.key); if (x.furi) return openFurikae(x.furi, x.key); if (x.go) return gotoCell('', x.go); if (x.lh) ui.lh = x.lh; if (x.sheet) setSheet(x.sheet);
}
function reorder(t, id, d) { const l = [...listEnt(t)], i = l.findIndex(e => e.id === id), j = i + d; if (j < 0 || j >= l.length) return; [l[i], l[j]] = [l[j], l[i]]; commit(l.map((e, n) => ({ t, id: e.id, patch: { order: n + 1 } })).filter((o, n) => l[n].order !== n + 1)); }
async function onClick(e) {
  const b = e.target.closest('button'); if (!b || b.closest('dialog')) return; const d = b.dataset;
  if (d.rib) { const cur = b.classList.contains('on'); if (!ui.ribbon) ribTmp(!(cur && document.body.classList.contains('ribtmp'))); showRib(d.rib); }
  else if (d.edge) edgeMove(d.edge);
  else if (d.hm) loadHist(+d.hm); else if (d.hmore !== undefined) { ui.histN = (ui.histN || 300) + 1000; refresh(); }
  else if (d.cmd) { if (b.closest('.ribbon')) ribTmp(false); G.rib = !!b.closest('.ribbon'); try { await CMD[d.cmd](); } finally { G.rib = false; } if (b.closest('.ribbon,.title')) focusGrid(); }
  else if (d.kind) { if (GRID_SHEETS.has(ui.sheet)) { fillKind(d.kind); focusGrid(); } }
  else if (d.sheet) await slowly(() => setSheet(d.sheet), d.sheet);
  else if (d.xs) wideMove(b);
  else if (d.goset) nav(() => { if (ui.sheet !== 'set') setSheet('set'); $('#' + d.goset).scrollIntoView({ behavior: 'smooth' }); }, true);
  else if (d.add) { const id = uid(d.add[0]); if (d.add === 'lh') ui.lh = id; commit([{ t: d.add, id, patch: NEW[d.add]() }]); refresh(); const i = document.querySelector(`[data-id="${id}"][data-f=name],[data-id="${id}"]`); i?.focus(); i?.select?.(); }
  else if (d.del !== undefined) { const x = getEnt(d.t, d.id); if (x && await confirmDlg('削除', `「${x.name || '選んだ行'}」を削除しますか？\n${DEL_NOTE[d.t] || ''}`, '削除')) commit([{ t: d.t, id: d.id, patch: { del: true } }]); }
  else if (d.slkind) { const s = getEnt('sleave', d.slkind), k = s && listEnt('kind').find(x => cmpKey(x.name) === cmpKey(s.name)); if (!s) return; if (k?.use) return toast(`区分「${k.name}」は、すでに別の休暇を消化する設定です。「区分」で直してください`, 'warn');
    commit([k ? { t: 'kind', id: k.id, patch: { use: s.id } } : { t: 'kind', id: uid('k'), patch: { ...FIELDS.kind, name: s.name, color: '#ffd6e7', use: s.id, order: Math.max(0, ...listEnt('kind').map(x => num(x.order))) + 1 } }]); toast(`区分「${s.name}」を${k ? 'つなげ' : '作り'}ました。「休暇等」シートで選べます`); }
  else if (d.hyear) { const h = getEnt('holiday', d.hyear); if (h) { commit([{ t: 'hrule', id: uid('h'), patch: { ...NEW.hrule(), name: h.name, mon: +h.date.slice(5, 7), day: +h.date.slice(8), nat: false, from: h.date } }, { t: 'holiday', id: h.id, patch: { del: true } }]); toast(`「${h.name}」を、${mdw(h.date).replace(/\(.*/, '')}の毎年の休みにしました`); } }
  else if (d.mv) reorder(d.t, d.id, +d.mv);
  else if (d.day) { const [id, w] = d.day.split('|'), x = getEnt('duty', id); commit([{ t: 'duty', id, patch: { days: x.days.includes(+w) ? x.days.filter(v => v !== +w) : [...x.days, +w].sort() } }]); }
  else if (d.order) openOrder(d.order); else if (d.move) openMove(d.move);
  else if (d.pat) { const [id, i] = d.pat.split('|'), r = getEnt('rule', id), l = patKinds(), p = [...r.pat]; p[+i] = l[(l.indexOf(p[+i] || '') + 1) % l.length]; commit([{ t: 'rule', id, patch: { pat: Array.from(p, v => v || '') } }]); }
  else if (d.patn) { const [id, n] = d.patn.split('|'), r = getEnt('rule', id), u = r.type === 'weekly' ? 7 : 1; if (+n > 0 && r.pat.length < 56) commit([{ t: 'rule', id, patch: { pat: [...r.pat, ...(u === 7 ? r.pat.slice(-7) : ['office'])] } }]); else if (+n < 0 && r.pat.length > u) commit([{ t: 'rule', id, patch: { pat: r.pat.slice(0, -u) } }]); }
  else if (d.year) { ui.holY = (ui.holY || +today().slice(0, 4)) + +d.year; refresh(); } else if (d.fy) { ui.fy = (ui.fy || fyOf(today())) + +d.fy; refresh(); }
  else if (d.atab) { ui.alertTab = d.atab; refresh(); } else if (d.lh) { ui.lh = d.lh; G.sheet = ''; refresh(); }
  else if (d.act) runAct(allAlerts().find(a => a.id === d.act) || {}); else if (d.ack) { // 全員の通知を止める・再開する
    const get = () => allAlerts().find(x => x.id === d.ack), a = get(); if (!a) return; const stop = !a.ack;
    if (stop && !await sureDlg('全員の通知を止めますか？', `<table class="sheet"><tbody><tr><th class="nm">${a.date ? mdw(a.date) : '通知'}</th><td><b>${esc(a.title)}</b><br>${esc(a.detail)}</td></tr></tbody></table><p>⚠ <b>この件は、まだ解消していません。</b>止めると、<b>管理職を含む全員</b>の一覧とパソコンに出なくなります。</p><p class="hint">自分の一覧から消したいだけの時は、「自分だけ非表示」を使ってください。止めた後に中身が変わると、もう一度通知します。「止めた通知」から、いつでも再開できます。</p>`, '全員の通知を止める')) return;
    const b = get(); if (!b || !!b.ack === stop || (b.ver || '') !== (a.ver || '')) return toast('確認している間に、内容が変わりました。もう一度確かめてください', 'warn');
    commit([{ t: 'ack', id: d.ack, patch: { on: stop, label: a.title, ver: a.ver || '' } }]); }
  else if (d.mute) { // 自分だけ非表示・表示に戻す
    const a = allAlerts().find(x => x.id === d.mute); if (!a) return; const k = muteKey(a), live = new Set(allAlerts().map(muteKey)), hide = !ui.mute.includes(k); ui.mute = ui.mute.filter(x => x !== k && live.has(x)); if (hide) ui.mute.push(k);
    for (const m of [ui.marks, ui.osMark]) if (m) m.ids = hide ? m.ids.filter(x => x !== a.key) : [...m.ids, a.key]; saveUi(); refresh(); // 表示に戻しただけでは、新しいお知らせとして出さない
    if (hide) toast('自分の一覧から隠しました。ほかの人には、これまでどおり出ています', '', { label: '表示に戻す', fn: () => { ui.mute = ui.mute.filter(x => x !== k); for (const m of [ui.marks, ui.osMark]) if (m) m.ids = [...m.ids, a.key]; saveUi(); refresh(); } }); }
  else if (d.go) { const [o, k] = d.go.split('|'); gotoCell(o.startsWith('t-') ? '' : o, k); }
  else if (d.cf) { const [i, j] = d.cf.split('|'); await pickConf(listConflicts()[+i], j); }
  else if (d.cfundo) { const x = hist.done?.[+d.cfundo]; if (x && await confirmDlg('競合の解決を取り消す', `「${x.w}　${x.f}」を、決める前の競合に戻しますか？\n候補：${x.b}`, '取り消して競合に戻す')) cancelConf(x); }
  else if (d.cfall !== undefined) await pickAllConf();
}
function onChange(e) {
  const x = e.target, d = x.dataset; if (x.closest('dialog')) return;
  if (x.type === 'number' && x.value !== '' && (d.ed !== undefined || d.os)) { // 上限・下限を超えた数は、その値に直して知らせる
    const v = +x.value, lo = +x.min || 0, hi = x.max === '' ? Infinity : +x.max; if (v > hi) { x.value = hi; toast(`${hi}までです。${d.why || ''}`, 'warn'); } else if (v < lo) { x.value = lo; toast(`${lo}以上にしてください`, 'warn'); }
  }
  if (d.ed !== undefined) {
    if (d.k === 'date' && x.value && x.value < '1900') return; // 年を打っている途中（0002年など）
    let v = d.k === 'check' ? x.checked : d.k === 'num' ? x.value === '' ? '' : +x.value : x.value; if (typeof FIELDS[d.t][d.f] === 'number' && v !== '') v = +v; if (v === '' && typeof FIELDS[d.t][d.f] === 'number') v = FIELDS[d.t][d.f];
    if (d.f === 'name' && !String(v).trim() && d.t !== 'config') { x.value = x.defaultValue; return toast('名前を入れてください', 'warn'); }
    if (d.f === 'date' && !isKey(v)) { x.value = x.defaultValue; return toast('日付を入れてください', 'warn'); }
    const patch = { [d.f]: v }; if (d.t === 'rule' && d.f === 'type') patch.pat = v === 'weekly' ? ['office', 'office', 'office', 'office', 'office', '', ''] : ['office', 'tele'];
    const old = d.t === 'hrule' && getEnt('hrule', d.id); x.defaultValue = x.value; commit([{ t: d.t, id: d.id, patch }]); refreshSoon();
    if (old && old.from < today().slice(0, 4) && ['name', 'type', 'mon', 'day', 'wk', 'wd', 'nat'].includes(d.f)) toast('過去の年の表示も変わりました。法改正などで途中から変わる時は、元に戻してから、今の行に終了日を入れ、新しい行を足してください', 'warn', { label: '元に戻す', fn: () => undoRedo(false) });
  } else if (d.muted !== undefined) { ui.muted = x.checked; refresh(); } else if (d.tgl) { ui[d.tgl] = x.checked; saveUi(); refresh(); focusGrid(); }
  else if (d.ui) { ui[d.ui] = +x.value; startLoop(); saveUi(); refresh(); }
  else if (d.os) { const [k, f] = d.os.split('|'); if (x.type === 'time' && !x.value) return; ui.os = { ...ui.os, [k]: { ...ui.os[k], [f]: x.type === 'checkbox' ? x.checked : f === 'lead' ? Math.max(0, Math.round(num(x.value))) : x.value } }; osReset(); if (x.type !== 'time') { refresh(); document.querySelector(`[data-os="${d.os}"]`)?.focus(); } }
  else if (d.bk) { ui.bk[d.bk] = Math.max(1, num(x.value, 1)); saveUi(); } else if (d.sum) { ui[d.sum] = x.value; slowly(refresh); } else if (d.hist) { ui[d.hist] = x.value; if (d.hist === 'histM') { if (x.value) loadHist(); } else refresh(); }
  else if (x.id === 'span') { ui.span = +x.value; saveUi(); slowly(refresh); } else if (x.id === 'month' && x.value) { nav(() => { ui.start = x.value; }); slowly(refresh); } else if (d.cell) { const [a, b, s] = CELL_SIZE[d.cell]; ui[d.cell] = Math.max(a, Math.min(b, Math.round(num(x.value, s)))); saveUi(); refresh(); } else if (x.id === 'names') { ui.nameMode = x.value; saveUi(); refresh(); focusGrid(); } else if (x.id === 'theme') { setTheme(x.value); focusGrid(); } else if (x.id === 'zoom') setZoom(+x.value / 100);
}
/* たたんだリボンを、見出しを押した時だけ一時的に出す（エクセルと同じ） */
const showRib = k => { $$('[data-rib]').forEach(x => x.classList.toggle('on', x.dataset.rib === k)); $$('.ribbon>div').forEach(x => { x.hidden = x.id !== 'rib-' + k; }); };
function ribTmp(on) { document.body.classList.toggle('ribtmp', on); if (on) $('.ribbon').style.top = $('.ribtabs').getBoundingClientRect().bottom + 'px'; }
function onKey(e) {
  if (!$('#load').hidden && !$('dialog[open]') && !e.target.closest?.('#load')) { e.preventDefault(); e.stopPropagation(); return; }
  if (e.key === 'Escape') ribTmp(false);
  if (!(e.ctrlKey || e.metaKey)) return; const k = e.key.toLowerCase();
  if (k === 's' || e.code === 'KeyS') { e.preventDefault(); if (!e.repeat && !$('dialog[open]')) CMD.save(); return; } // ブラウザの「ページを保存」は、小窓が開いている時も出さない
  if (e.key === 'F1') { e.preventDefault(); return CMD.ribbon(); }
  if ($('dialog[open]')) return; const typing = document.activeElement?.matches?.('input:not(#ed),textarea') || G.edit;
  if (k === 'z' && !typing) { e.preventDefault(); undoRedo(e.shiftKey); } else if (k === 'y' && !typing) { e.preventDefault(); undoRedo(true); }
  else if (k === 'pagedown' || k === 'pageup') { e.preventDefault(); const l = sheets(), i = l.findIndex(s => s[0] === ui.sheet) + (k === 'pagedown' ? 1 : -1); if (l[i]) setSheet(l[i][0]); }
}

/* ---- 起動 ---- */
async function boot() {
  await idb.open(DEMO ? 'team-calendar-demo' + (DEMO_EMPTY ? '-empty' : '') : 'team-calendar');
  let dev = await idb.get('dev'); if (!dev) { dev = uid('d'); await idb.set('dev', dev); } store.dev = dev;
  hist.io = idb; Object.assign(ui, await idb.get('ui') || {}); const oldMe = ui.me; ui.me = store.me = loadMe(); if (!ui.me && oldMe) setMe(oldMe); for (const { t, e } of await idb.allEnts()) if (TYPES.includes(t) && CRDT.valid(e)) store.ents[t].set(e.id, fixEnt(t, e)); store.rev++;
  for (const f of await idb.get('dirty') || []) f.startsWith('view:') ? sync.view.add(f.slice(5)) : store.dirty.add(f);
  const saveDirty = () => idb.set('dirty', [...store.dirty, ...[...sync.view].map(m => 'view:' + m)]); sync.saveDirty = saveDirty;
  store.persist = l => { idb.putEnts(l).then(saveDirty).catch(e => toast('この端末に保存できません：' + e.message, 'warn')); };
  store.onChange = local => { refreshSoon(); loadSolved(); if (local) schedulePush(); };
  sync.onStatus = renderStatus; sync.onPulled = (n, first) => { const c = myConflicts().length; if (c > _lastConf) toast(`更新の競合が ${c}件 あります`, 'warn', { label: '解決する', fn: () => setSheet('conf') }); else if (!first) toast(`メンバーの更新を取り込みました（${n}件）`); _lastConf = c; loadSolved(); };
  new ResizeObserver(() => $$('.xw').forEach(wideEdge)).observe($('#view'));
  document.addEventListener('click', onClick); document.addEventListener('change', onChange); document.addEventListener('keydown', onKey, true); setupGrid();
  navs.i = navs.top = history.state?.nav || 0; history.replaceState({ nav: navs.i, p: history.state?.p }, ''); addEventListener('popstate', navPop); navBtn(); // 再読み込みの後も、前の分へ戻れる
  $('.ribtabs').addEventListener('dblclick', e => { if (e.target.id !== 'ribpin') CMD.ribbon(); }); document.addEventListener('mousedown', e => { if (!e.target.closest('.ribbon,.ribtabs')) ribTmp(false); });
  document.addEventListener('focusout', e => { if (_late && e.target.dataset?.ed !== undefined) refreshSoon(); });
  document.addEventListener('visibilitychange', () => { if (!document.hidden) sync.run().then(tick); else if (G.edit) endEdit(true); }); addEventListener('online', () => sync.run());
  addEventListener('beforeunload', e => { if (store.dirty.size && sync.dir && !DEMO) e.preventDefault(); });
  document.addEventListener('dragover', e => e.preventDefault()); document.addEventListener('drop', e => { e.preventDefault(); const f = [...e.dataTransfer.files].filter(x => /\.(xlsx|csv)$/i.test(x.name)); if (f.length && ui.teamId && meOwn()) importFile(f); });
  let ins = null; addEventListener('beforeinstallprompt', e => { e.preventDefault(); ins = e; $('#install').hidden = false; }); $('#install').onclick = async () => { await ins?.prompt(); ins = null; $('#install').hidden = true; };
  if ('serviceWorker' in navigator && isSecureContext) navigator.serviceWorker.register('./service-worker.js').catch(() => {});
  $$('.demo-only').forEach(x => { x.hidden = !DEMO || (DEMO_EMPTY && x.classList.contains('full')); });
  if (DEMO) await loading('お試しデータを用意しています…', setupDemo); else sync.dir = await idb.get('dir') || null;
  _lastConf = myConflicts().length; refresh(); await loading('チームの更新を読み込んでいます…', () => sync.run(), { skip: !!ui.me }); refresh(); startLoop();
  if (!ui.teamId) await welcome(); else if ((!DEMO || DEMO_EMPTY) && sync.status === 'ok') await firstSteps();
  await tick(); focusGrid(); setInterval(checkOs, 30000); // 定時の通知は、再読み込みの間隔と関係なく出す
}
/* 同じ端末で2つ開くと、互いの変更を上書きするおそれがあるので、1つだけ動かす */
const start = () => boot().catch(e => { $('#load').hidden = true; console.error(e); dlg('起動できません', `<p>${esc(e.message)}</p><p class="hint">プライベートウィンドウでは、データを保存できないことがあります。</p>`); });
if (navigator.locks) navigator.locks.request('team-calendar' + (DEMO ? '-demo' + (DEMO_EMPTY ? '-empty' : '') : ''), { ifAvailable: true }, l => { if (!l) { $('#load').hidden = true; dlg('ほかの画面で開いています', '<p>このアプリは、1台のパソコンで1つの画面だけで使えます。すでに開いている画面を使うか、そちらを閉じてから「再読み込み」を押してください。</p>', [['ok', '再読み込み']], { lock: true }).then(() => location.reload()); return; } start(); return new Promise(() => {}); }); else start();
