'use strict';
/* エクセル風の表。休暇等・大型連休予定・当番表の3つのシートで共通に使う
 * 行の種類：team 班の既定 / kind 区分 / note 自由記述 / av 連休の出社可否 / duty 当番 / sum 集計 */
const G = { rows: [], cols: [], r: 0, c: 0, r2: 0, c2: 0, edit: '', copy: null, pick: -1, items: [], sheet: '', whole: '' }; // whole：行番号・列名・Ctrl+A で、まるごと選んだ時の印（row / col / all）
const colName = i => { let s = ''; for (i++; i; i = Math.floor((i - 1) / 26)) s = String.fromCharCode(65 + (i - 1) % 26) + s; return s; };
const HEAD = 3, LEFT = 2; // 見出しの行数（今日・曜日・日付）と列数（メンバー・班）
const EDITABLE = new Set(['team', 'kind', 'note', 'av', 'duty']);
const rowAt = r => G.rows[r], rect = () => ({ r1: Math.min(G.r, G.r2), r2: Math.max(G.r, G.r2), c1: Math.min(G.c, G.c2), c2: Math.max(G.c, G.c2) });
const shownMembers = (a, b) => members().filter(m => activeIn(m, a, b) && !ui.hidden.includes(m.id));
/* 協力会社の人が変えられるのは、同じ会社の人の予定だけ（班の既定と当番は、プロパーだけ） */
const mayEdit = row => { if (meOwn()) return true; const me = getEnt('member', ui.me); return !!me && !!row?.m && row.m.company === me.company; };
const canEdit = (row, key) => EDITABLE.has(row?.t) && (!row.m || activeOn(row.m, key)) && mayEdit(row);

const cellConf = (o, k) => { const e = cellOf(o, k); return !!e && CRDT.conflictFields(e).length > 0; };

/* ---- 1マスの値 ---- */
function cellText(row, key) { // 編集・コピーで使う、実際に入っている値
  if (row.t === 'sum') return String(sumOf(row.k, key));
  if (row.t === 'duty') return dutyOverride(row.d, key) === '-' ? 'なし' : memberName(dutyMember(row.d, key));
  const e = cellOf(row.t === 'team' ? 't-' + row.id : row.m.id, key); if (!e) return '';
  if (row.t === 'note') return e.text;
  const k = kindOf(e.kind)?.name || '';
  return row.t === 'av' ? AV[e.av] || k : k;
}
const SUMS = { office: '出社', tele: 'テレ', away: '不在', mgr: '管理職在席', ok: '出社可能' };
function sumOf(k, key) {
  if (k === 'ok') return members().filter(m => activeOn(m, key) && cellOf(m.id, key)?.av === 'ok').length;
  if (isOff(key)) return '';
  const st = x => members().filter(m => activeOn(m, key)).filter(m => { const s = statusOf(m, key); return s.am === x || s.pm === x; }).length; // 半日の人も数える
  return k === 'office' ? countsOn(key).office.n : k === 'mgr' ? countsOn(key).mgrWork.n : st(k);
}
const shortages = () => memo('short', () => { const m = new Map(); for (const a of allAlerts()) if (a.id.startsWith('s-') && !a.ack) m.set(a.date, [...(m.get(a.date) || []), { a, target: getEnt('arule', a.rule)?.target || '' }]); return m; });
function cellHtml(row, key) {
  const off = isOff(key), w = dow(key), cls = [], tip = []; if (!mayEdit(row) && EDITABLE.has(row.t)) cls.push('ro'); let text = '', bg = '';
  if (key.endsWith('-01')) cls.push('m1'); if (key === today()) cls.push('td');
  if (off) cls.push(w === 6 && !holidayName(key) ? 'sat' : 'sun');
  if (row.m && !activeOn(row.m, key)) return `<td class="${cls.join(' ')} out" title="在籍期間外"></td>`;
  if (row.t === 'sum') {
    text = sumOf(row.k, key); cls.push('num');
    const hit = (shortages().get(key) || []).filter(x => row.k === 'mgr' ? x.target.startsWith('mgr') : row.k === x.target || (row.k === 'away' && x.target === 'work'));
    if (hit.length) { cls.push('warn'); tip.push(...hit.map(x => x.a.title + '：' + x.a.detail)); }
  } else if (row.t === 'duty') {
    const id = dutyMember(row.d, key); text = shortName(id, ui.nameMode); if (id && text !== memberName(id)) tip.push(memberName(id)); if (dutyOverride(row.d, key)) { cls.push('ovr'); tip.push('手入力で変更された当番'); }
    const bad = id && dutyTrouble(row.d, id, key); if (bad) { cls.push('warn'); tip.push(`${memberName(id)}さんは ${bad}。引き継ぎが必要です`); }
    if (id && id === ui.me) cls.push('mine');
  } else {
    const o = row.t === 'team' ? 't-' + row.id : row.m.id, e = cellOf(o, key), k = kindOf(e?.kind);
    if (e && Object.keys(e.m.x).length && CRDT.conflictFields(e).some(f => row.t === 'note' ? f === 'text' : f !== 'text')) { cls.push('cf'); tip.push('更新が競合しています（右クリック →「競合を解決」で選べます）'); }
    if (row.t === 'note') { text = e?.text || ''; cls.push('note'); if (text) tip.push(text); }
    else if (row.t === 'team') { text = kindOf(teamDefault(row.id, key))?.name || ''; if (k) cls.push('ovr'); cls.push('def'); }
    else {
      if (row.t === 'av' && e?.av) { text = AV[e.av]; cls.push('av-' + e.av); }
      else if (k) { text = k.name; bg = k.color; }
      else if (e?.av) { text = e.av === 'ok' ? '可' : '不可'; cls.push('avs'); tip.push('連休の予定：' + AV[e.av]); }
      else if (ui.showDefault) { text = kindOf(defaultKind(row.m, key))?.name || ''; cls.push('def'); }
      if (row.t === 'kind') {
        const ds = dutiesOf(row.m.id, key); if (ds.length) { cls.push('dty'); tip.push('当番：' + ds.map(d => d.name).join('、')); }
        if (k && isFuriOut(key, k)) { const p = furikae(row.m.id).pair.get(key); tip.push(p ? `振出（振休は ${mdw(p)}）` : '振出（振休が未設定）'); if (!p) cls.push('nofuri'); }
        if (k?.furi === 'comp') { const p = [...furikae(row.m.id).pair].find(x => x[1] === key); if (p) tip.push(`${mdw(p[0])} の振出の振休`); }
        if (e?.text) tip.push(e.text);
      }
    }
  }
  if (bg) cls.push('kc');
  return `<td class="${cls.join(' ')}"${bg ? ` style="--k:${esc(bg)}"` : ''}${tip.length ? ` title="${esc(tip.join('\n'))}"` : ''}>${esc(text)}</td>`;
}

/* ---- 描画 ---- */
function gridRows(sheet, a, b) {
  const ms = shownMembers(a, b), dut = listEnt('duty').filter(d => (!d.to || d.to >= a) && (!d.from || d.from <= b)); // 期間の合わない当番は出さない
  if (sheet === 'lh') return [...ms.filter(isOwn).map(m => ({ t: 'av', m })), { t: 'sum', k: 'ok' }];
  if (sheet === 'duty') return dut.map(d => ({ t: 'duty', d }));
  const rows = [];
  if (ui.showTeam) for (const t of listEnt('team')) rows.push({ t: 'team', id: t.id });
  for (const m of ms) { rows.push({ t: 'kind', m }); if (ui.showNote) rows.push({ t: 'note', m }); }
  if (ui.showSum) for (const k of ['office', 'tele', 'away', 'mgr']) rows.push({ t: 'sum', k });
  if (ui.showDuty && meOwn()) for (const d of dut) rows.push({ t: 'duty', d });
  return rows;
}
function renderGrid(sheet, a, b) {
  const old = G.cols[G.c], same = G.sheet === sheet;
  $('#grid').classList.toggle('wrap', !!ui.wrap);
  G.cols = keysBetween(a, b); G.rows = gridRows(sheet, a, b); G.sheet = sheet;
  if (!same || !G.cols.includes(old)) { const i = G.cols.indexOf(today()); G.c = G.c2 = Math.max(0, i); G.r = G.r2 = Math.max(0, G.rows.findIndex(r => r.m && r.m.id === ui.me)); }
  G.r = Math.min(G.r, Math.max(0, G.rows.length - 1)); G.r2 = Math.min(G.r2, Math.max(0, G.rows.length - 1)); G.c2 = Math.min(G.c2, G.cols.length - 1); G.c = Math.min(G.c, G.cols.length - 1);
  const cc = k => (k.endsWith('-01') ? 'm1 ' : '') + (k === today() ? 'td ' : '') + (isOff(k) ? dow(k) === 6 && !holidayName(k) ? 'sat' : 'sun' : '');
  const hd = k => holidayName(k) ? ` data-hd="${k}"` : ''; // 祝日の見出し。マウスを乗せると名前が出る
  const ref = today() < a ? a : today() > b ? b : today(), unit = m => unitName(m, ref);
  const filtered = ui.hidden.length > 0, conf = new Set(G.rows.filter(r => r.t === 'note').map(r => r.m.id));
  const h = [], head = [`<colgroup><col class="w0"><col class="w1"><col class="w2">${'<col class="wd">'.repeat(G.cols.length)}</colgroup><thead>`,
    `<tr class="abc"><th class="l0"></th><th class="l1">A</th><th class="l2">B</th>${G.cols.map((_, i) => `<th data-ch="${i}">${colName(i + LEFT)}</th>`).join('')}</tr>`,
    `<tr><th class="l0">1</th><th class="l1 h"></th><th class="l2 h">${sheet === 'lh' ? '' : '<button class="edge" data-edge="prev" tabindex="-1" title="前の月を表示します（「表示」タブの「期間」の ◀ と同じ）">◀</button>'}</th>${G.cols.map(k => `<th class="h hn ${cc(k)}"${hd(k)}${k === today() && holidayName(k) ? ` aria-label="今日 ${esc(holidayName(k))}"` : ''}>${k === today() ? holidayName(k) ? '<u>今日</u>' : '今日' : esc(holidayName(k))}</th>`).join('')}</tr>`,
    `<tr><th class="l0">2</th><th class="l1 h"></th><th class="l2 h"></th>${G.cols.map(k => `<th class="h ${cc(k)}"${hd(k)}>${WD[dow(k)]}</th>`).join('')}</tr>`,
    `<tr><th class="l0">3</th><th class="l1 h">メンバー${sheet === 'duty' ? '' : `<button class="flt${filtered ? ' on' : ''}" data-cmd="filter" title="表示する人を選ぶ">${filtered ? '⧩' : '▼'}</button>`}</th><th class="l2 h">班/社</th>${G.cols.map(k => `<th class="h ${cc(k)}"${hd(k)}>${md(k)}</th>`).join('')}</tr></thead>`].join('');
  G.rows.forEach((row, i) => {
    let left = '';
    if (row.m && row.t !== 'note') left = `<th class="l1${row.m.id === ui.me ? ' me' : ''}"${conf.has(row.m.id) ? ' rowspan="2"' : ''} title="${esc(row.m.name)}">${esc(shortOf(row.m, ui.nameMode))}${row.m.mgr ? '<small>（管理職）</small>' : ''}</th><th class="l2"${conf.has(row.m.id) ? ' rowspan="2"' : ''} title="${esc([companyName(row.m.company), teamName(teamOf(row.m, ref)) && teamName(teamOf(row.m, ref)) + '班', ...movesOf(row.m).map(x => `${x[0]}から${teamName(x[1])}班`)].filter(Boolean).join('\n'))}">${esc(unit(row.m))}</th>`;
    else if (row.t === 'team') left = `<th class="l1 s">班の既定</th><th class="l2 s">${esc(teamName(row.id))}</th>`;
    else if (row.t === 'duty') left = `<th class="l1 s" title="${esc(row.d.name)}">${sheet === 'duty' ? '' : '当番：'}${esc(row.d.name)}</th><th class="l2 s"></th>`;
    else if (row.t === 'sum') left = `<th class="l1 s">${SUMS[row.k]}（人）</th><th class="l2 s"></th>`;
    const pm = G.rows[i - 1]?.m, first = i && G.rows[i - 1].t !== row.t && !(row.m && pm), gsep = row.m && pm && pm !== row.m && unit(pm) !== unit(row.m);
    h.push(`<tr class="r-${row.t}${first ? ' sec' : ''}${gsep ? ' gsep' : ''}"><th class="l0" data-rh="${i}">${i + HEAD + 1}</th>${left}${G.cols.map(k => cellHtml(row, k)).join('')}</tr>`);
  });
  const tb = $('#grid').tBodies[0]; // 枠が同じなら、変わった行だけを差し替える（人数が多い時に、入力を重くしないため）
  if (tb && G.head === head && G.html?.length === h.length && tb.rows.length === h.length) h.forEach((x, i) => { if (x !== G.html[i]) tb.rows[i].outerHTML = x; });
  else $('#grid').innerHTML = `${head}<tbody>${h.join('')}</tbody>`;
  G.head = head; G.html = h;
  $('#grid').style.width = `calc((80px + var(--wn) * 1px + ${G.cols.length} * var(--wc) * 1px) * var(--z))`;
  $('#next').hidden = sheet === 'lh'; edgeState();
  $('#grid-empty').hidden = G.rows.some(r => r.m || r.t === 'duty');
  if (!same) scrollToCell(G.r, Math.max(0, G.c - 2), true);
  drawSel();
}
const tdAt = (r, c) => { const tr = $('#grid').tBodies[0]?.rows[r]; return tr?.cells[c + (G.rows[r].t === 'note' ? 1 : 3)]; };
function posOf(td) { const p = { r: td.parentElement.sectionRowIndex }; p.c = td.cellIndex - (G.rows[p.r].t === 'note' ? 1 : 3); return p; }
function drawSel() {
  const sel = $('#sel'), ed = $('#ed'), q = rect(), a = tdAt(q.r1, q.c1), b = tdAt(q.r2, q.c2), cur = tdAt(G.r, G.c);
  sel.hidden = !a || !b; if (!a || !b || !cur) { ed.hidden = true; return; } ed.hidden = false;
  Object.assign(sel.style, { left: a.offsetLeft - 1 + 'px', top: a.offsetTop - 1 + 'px', width: b.offsetLeft + b.offsetWidth - a.offsetLeft + 1 + 'px', height: b.offsetTop + b.offsetHeight - a.offsetTop + 1 + 'px' });
  sel.classList.toggle('multi', a !== b);
  Object.assign(ed.style, { left: cur.offsetLeft + 'px', top: cur.offsetTop + 'px', minWidth: cur.offsetWidth + 'px', height: cur.offsetHeight + 'px', width: G.edit ? Math.max(cur.offsetWidth, 130) + 'px' : cur.offsetWidth + 'px' });
  const dd = $('#dd'); dd.hidden = !!G.edit || !canEdit(rowAt(G.r), G.cols[G.c]) || rowAt(G.r).t === 'note'; Object.assign(dd.style, { left: cur.offsetLeft + cur.offsetWidth + 'px', top: cur.offsetTop + 'px', height: cur.offsetHeight + 'px' });
  $$('#grid .hl').forEach(e => e.classList.remove('hl'));
  const hd = $('#grid').tHead.rows[0].cells; for (let c = q.c1; c <= q.c2; c++) hd[c + 3]?.classList.add('hl');
  for (let r = q.r1; r <= q.r2; r++) $('#grid').tBodies[0].rows[r].cells[0].classList.add('hl');
  const row = rowAt(G.r), key = G.cols[G.c];
  $('#namebox').textContent = colName(G.c + LEFT) + (G.r + HEAD + 1);
  if (document.activeElement !== $('#fx')) $('#fx').value = cellText(row, key);
  renderStatus();
}
/* ステータスバー：選択範囲の集計と、最後に変えた人 */
function selInfo() {
  if (!GRID_SHEETS.has(ui.sheet) || !G.rows.length) return '';
  const q = rect(), cnt = new Map(); let n = 0;
  for (let r = q.r1; r <= q.r2; r++) for (let c = q.c1; c <= q.c2; c++) { const t = G.rows[r].t === 'sum' ? '' : cellText(G.rows[r], G.cols[c]); if (t) { n++; if (G.rows[r].t !== 'note') cnt.set(t, (cnt.get(t) || 0) + 1); } }
  if (q.r1 !== q.r2 || q.c1 !== q.c2) return `データの個数: ${n}　${[...cnt].slice(0, 6).map(([k, v]) => `${k}: ${v}`).join('　')}`;
  const row = rowAt(G.r), key = G.cols[G.c], e = row.m && cellOf(row.m.id, key), at = e && CRDT.updatedAt(e); if (!at) return mdw(key);
  const d = Object.values(e.m.d).sort((a, b) => b[2] - a[2])[0];
  return `${mdw(key)}　最終更新: ${memberName(d[3]) || '（不明）'} ${fmtAt(at)}`;
}
function scrollToCell(r, c, leftmost = false) {
  const s = $('#scroll'), td = tdAt(r, c); if (!td) return;
  const hd = $('#grid').tHead, L = [0, 1, 2].reduce((w, i) => w + hd.rows[0].cells[i].offsetWidth, 0), H = hd.offsetHeight;
  if (leftmost || td.offsetLeft - s.scrollLeft < L) s.scrollLeft = td.offsetLeft - L; else if (td.offsetLeft + td.offsetWidth > s.scrollLeft + s.clientWidth) s.scrollLeft = td.offsetLeft + td.offsetWidth - s.clientWidth + 18;
  if (td.offsetTop - s.scrollTop < H) s.scrollTop = td.offsetTop - H; else if (td.offsetTop + td.offsetHeight > s.scrollTop + s.clientHeight) s.scrollTop = td.offsetTop + td.offsetHeight - s.clientHeight + 4;
}
/* 表の左右の端。端まで動かした時だけ ◀ ▶ を出す（▶ は表の右の余白にあるので、端まで行くと見える） */
const edgeState = () => { const s = $('#scroll'); s.classList.toggle('atl', s.scrollLeft <= 1); };
const blink = (el, ms = 1800) => { if (!el) return; el.classList.remove('blink'); void el.offsetWidth; el.classList.add('blink'); setTimeout(() => el.classList.remove('blink'), ms); };
/* 端の ◀ ▶：「表示」タブを開き、そこにある同じボタンを押したことにする。続きの日がすぐ見えるように動かす */
async function edgeMove(dir) {
  const r = G.r, last = G.cols.at(-1), first = G.cols[0], tmp = !ui.ribbon, s = $('#scroll'); showRib('view'); if (tmp) ribTmp(true);
  const b = $(`#rib-view [data-cmd=${dir}]`); blink(b); await CMD[dir]();
  const key = dir === 'next' ? addKey(last, 1) : addKey(first, -1), c = G.cols.indexOf(key); if (c < 0) return;
  select(r, c); if (dir === 'next') scrollToCell(r, Math.max(0, c - 2), true); else s.scrollLeft = Math.max(0, s.scrollLeft + tdAt(r, c).getBoundingClientRect().right - s.getBoundingClientRect().left - s.clientWidth + 2 * tdAt(r, c).offsetWidth);
  if (tmp) setTimeout(() => { if (!$('.ribbon').matches(':hover')) ribTmp(false); }, 3000);
}
function select(r, c, ext = false) {
  r = Math.max(0, Math.min(G.rows.length - 1, r)); c = Math.max(0, Math.min(G.cols.length - 1, c));
  if (ext) { G.r2 = r; G.c2 = c; } else { G.whole = ''; G.r = G.r2 = r; G.c = G.c2 = c; }
  closePop(); drawSel(); scrollToCell(r, c); focusGrid();
}
const focusGrid = () => { if (GRID_SHEETS.has(ui.sheet)) $('#ed').focus({ preventScroll: true }); };
const gotoCell = (mid, key) => nav(() => goCell(mid, key));
function goCell(mid, key) { // 通知などから、その人・その日のマスへ移る
  if (!(key >= rangeOf('cal')[0] && key <= rangeOf('cal')[1])) { ui.start = key.slice(0, 7); saveUi(); }
  if (mid && ui.hidden.includes(mid)) { ui.hidden = ui.hidden.filter(x => x !== mid); saveUi(); }
  setSheet('cal'); const c = G.cols.indexOf(key), r = Math.max(0, G.rows.findIndex(x => mid ? x.m?.id === mid : x.m)); select(r, c); scrollToCell(r, Math.max(0, c - 3), true);
}

/* ---- 書き換え ---- */
const NO_EDIT = '変えられるのは、自分の会社の人の予定だけです';
/* edits: [{r, c, text}] を1回の操作としてまとめて反映する */
/* 自由記述への追記。今ある文字は消さず、半角スペースを空けて後ろに足す（同じ文がすでにあれば足さない） */
const addText = (old, s) => !old ? s : ` ${old} `.includes(` ${s} `) ? old : `${old} ${s}`;
function applyEdits(edits, { follow = true } = {}) {
  const map = new Map(), moved = [], bad = new Set(), offUse = new Set(); let outs = [], ng = 0;
  const put = (t, id, patch) => { const k = t + id; map.has(k) ? Object.assign(map.get(k).patch, patch) : map.set(k, { t, id, patch }); };
  for (const { r, c, text } of edits) {
    const row = rowAt(r), key = G.cols[c], s = String(text ?? '').trim(); if (!row || !key || !canEdit(row, key)) { if (row && EDITABLE.has(row.t) && !mayEdit(row)) ng++; continue; }
    if (row.t === 'duty') {
      const id = dutyDayId(row.d, key); if (!s) { put('dutyday', id, { member: '' }); continue; }
      if (s === 'なし' || s === '-') { put('dutyday', id, { member: '-' }); continue; }
      const m = findMember(s); if (!m) { bad.add(s); continue; } put('dutyday', id, { member: m.id === dutyRegular(row.d, key) ? '' : m.id }); continue;
    }
    if (row.t === 'team') { const k = s && findKind(s); if (s && !k) { bad.add(s); continue; } put('cell', cellId('t-' + row.id, key), { kind: k ? k.id : '' }); continue; }
    const id = cellId(row.m.id, key);
    if (row.t === 'note') { put('cell', id, { text: s }); continue; }
    if (!s) { put('cell', id, row.t === 'av' ? { av: '', kind: '', link: '' } : { kind: '', link: '' }); continue; }
    const av = parseAv(s); if (av) { put('cell', id, row.t === 'av' ? { av, kind: '' } : { av }); continue; }
    const e = parseEntry(s);
    if (e.kind) { const k = kindOf(e.kind); if (k.use && isOff(key) && G.sheet !== 'lh') offUse.add(k.name); put('cell', id, { kind: e.kind, ...(k.furi === 'comp' ? {} : { link: '' }) }); if (isFuriOut(key, k) && !isFuriOut(key, kindOf(cellOf(row.m.id, key)?.kind))) outs.push([row.m, key]); }
    if (e.text) { const old = map.get('cell' + id)?.patch.text ?? cellOf(row.m.id, key)?.text ?? ''; put('cell', id, { text: addText(old, e.text) }); if (!e.kind) moved.push(e.text); }
  }
  const n = commit([...map.values()]);
  if (ng) toast(NO_EDIT, 'warn');
  if (bad.size) toast(`登録されていない値です：${[...bad].slice(0, 3).join('、')}`, 'warn');
  if (moved.length) toast(`区分にない文字なので、自由記述に入れました：${moved.slice(0, 2).join('、')}${ui.showNote ? '' : '（「表示」タブで自由記述の行を出せます）'}`);
  if (n && offUse.size) toast(`休日に入れた「${[...offUse].join('」「')}」は、取った日数に数えません`);
  if (n && follow) afterEdit([...map.values()], outs);
  return n;
}
/* 入力の直後の案内：振出→振休、不在→当番の引き継ぎ */
function afterEdit(ops, outs) {
  const open = outs.filter(([m, k]) => furikae(m.id).open.includes(k)); if (open.length) { openFurikae(open[0][0].id, open[0][1]); return; }
  for (const { t, id } of ops) {
    if (t !== 'cell') continue; const { owner, date } = splitCell(id); if (date < today() || !getEnt('member', owner)) continue;
    const d = dutiesOf(owner, date).find(x => dutyTrouble(x, owner, date)); if (d && meOwn()) { toast(`${mdw(date)} は「${d.name}」の当番です。代わりの人を決めてください`, 'warn', { label: '代わりを選ぶ', fn: () => openDuty(d.id, date) }); return; }
  }
}
/* 消せるものが選んだ範囲にあるか。無ければ理由を返す */
function clearWhy() {
  if (!GRID_SHEETS.has(ui.sheet) || !rowAt(G.r) || !G.cols[G.c]) return '表のマスを選ぶと使えます';
  const q = rect(); let some = false, sum = true;
  for (let r = q.r1; r <= q.r2; r++) { const row = G.rows[r]; if (!EDITABLE.has(row.t)) continue; sum = false; for (let c = q.c1; c <= q.c2; c++) { const k = G.cols[c]; if (!(row.t === 'duty' ? dutyOverride(row.d, k) : cellText(row, k))) continue; if (canEdit(row, k)) return ''; some = true; } }
  if (some) return mayEdit(rowAt(G.r)) ? '在籍期間外なので、消せません' : NO_EDIT; if (sum) return '集計の行は消せません';
  if (rowAt(G.r).t === 'kind' && cellOf(rowAt(G.r).m.id, G.cols[G.c])?.av) return '「可」「不可」は「大型連休予定」シートの内容なので、そちらのシートで消してください';
  return rowAt(G.r).t === 'duty' ? '順番どおりの当番なので、消すものがありません' : `空欄なので、消すものがありません${ui.showDefault && ['kind', 'av'].includes(rowAt(G.r).t) || rowAt(G.r).t === 'team' ? '（薄い斜めの字は班の既定で、入力された予定ではありません）' : ''}`;
}
function clearSel() { const q = rect(), l = []; for (let r = q.r1; r <= q.r2; r++) for (let c = q.c1; c <= q.c2; c++) l.push({ r, c, text: '' }); return applyAsk(l, { title: n => `${n}の予定を消しますか？`, yes: '消す', what: '消した後' }); }
/* 何人分もまとめて、すでに入っている予定を変える時は、中身を見せて確かめる（always は、別の人へ写すドラッグ。空欄へ写す時も確かめる）。変えたら true
 * 1人分の変更と、空欄に入れるだけの時は、エクセルと同じくそのまま反映する */
const rowKey = r => [r?.t, r?.m?.id || r?.d?.id || r?.id || ''].join('|');
async function applyAsk(l, { title, yes, what = '変えた後', always = false }) {
  const ok = l.filter(e => canEdit(rowAt(e.r), G.cols[e.c])), who = new Set(ok.map(e => rowKey(rowAt(e.r)).split('|')[1])), x = copyDiff({ ok }, what);
  if (!x.n || !(always || (who.size > 1 && x.over))) { applyEdits(l); return true; } if ($('dialog[open]')) return false;
  const now = () => JSON.stringify([ui.sheet, ok.map(e => [rowKey(rowAt(e.r)), G.cols[e.c], rowAt(e.r) ? cellText(rowAt(e.r), G.cols[e.c]) : ''])]), was = now(), name = who.size > 1 ? `${who.size}人分` : rowTitle(rowAt(ok[0].r)), t = title(name);
  if (!(x.over ? await sureDlg(t, x.html, yes) : (await dlg(t, x.html, [['ok', yes], ['', 'やめる']])).v === 'ok')) return false;
  if (now() !== was) { toast('確認している間に、表の内容が変わりました。もう一度操作してください', 'warn'); return false; }
  applyEdits(l); return true;
}
function fillKind(name) { const q = rect(), l = []; for (let r = q.r1; r <= q.r2; r++) if (['kind', 'team', 'av'].includes(G.rows[r].t)) for (let c = q.c1; c <= q.c2; c++) l.push({ r, c, text: name }); if (!l.length && G.rows[G.r]?.t === 'note') l.push({ r: G.r - 1, c: G.c, text: name }); if (l.length) return applyAsk(l, { title: n => `${n}の予定を「${name}」にしますか？`, yes: '置き換える' }); toast('区分の行を選んでください', 'warn'); }

/* ---- コピー・貼り付け（エクセルとの間でも使える） ---- */
/* 薄い字（班の既定）は空欄なので、写すと隣の既定が出て「違うものが貼られた」ように見える。コピー・貼り付けを始めたら消して知らせる */
let _keepDef = false; // 「薄い字を戻す」を押した後は、開き直すまで自動では消さない
function hideDefaults() {
  if (!ui.showDefault || _keepDef || !G.rows.some(r => r.t === 'kind' || r.t === 'av')) return;
  ui.showDefault = false; saveUi(); refresh();
  const btn = !!G.rib, show = () => { showDefBox(btn); toast('コピー・貼り付けの間違いを防ぐため、空欄は空欄のまま見せます（「表示」タブの「空欄に既定の出社／テレを出す」をオフにしました）', '', { label: '薄い字を戻す', fn: () => { _keepDef = true; ui.showDefault = true; saveUi(); refresh(); focusGrid(); } }); };
  setTimeout(() => { const d = $('dialog[open]'); d ? d.addEventListener('close', show, { once: true }) : show(); }); // 確認の小窓が出る時は、閉じてから見せる
}
/* 「表示」タブを開き、外したチェックを点滅で教える。ホームのボタンを押した時は、続けて押せるように元のタブへ戻す（その間は、入れ替わった所を誤って押しても効かない） */
function showDefBox(btn) {
  const tab = $('.ribtabs .on[data-rib]')?.dataset.rib, tmp = !ui.ribbon, v = $('#rib-view'), back = btn && tab !== 'view'; showRib('view'); if (tmp) ribTmp(true);
  blink($('[data-tgl=showDefault]').closest('label')); if (back) v.inert = true;
  setTimeout(() => { v.inert = false; if (back && !v.hidden) showRib(tab); if (tmp && !$('.ribbon').matches(':hover')) ribTmp(false); }, back ? 1900 : 3000);
}
/* 行・列・全体をまるごと選んだ時は、日付の見出し（祝日・曜日・日付）と、左の名前・班も付けて写す。エクセルで何の表か分かるように、日付は年も入れる */
const isWhole = q => (G.whole === 'row' || G.whole === 'all') && q.c1 === 0 && q.c2 === G.cols.length - 1 || (G.whole === 'col' || G.whole === 'all') && q.r1 === 0 && q.r2 === G.rows.length - 1;
const HEAD_L = ['メンバー', '班/社'];
function withHead(q, rows) {
  const cs = G.cols.slice(q.c1, q.c2 + 1), ref = today() < G.cols[0] ? G.cols[0] : today() > G.cols.at(-1) ? G.cols.at(-1) : today();
  const left = r => r.t === 'note' ? ['', ''] : r.m ? [shortOf(r.m, ui.nameMode), unitName(r.m, ref)] : r.t === 'team' ? ['班の既定', teamName(r.id)] : r.t === 'duty' ? [(G.sheet === 'duty' ? '' : '当番：') + r.d.name, ''] : [SUMS[r.k] + '（人）', ''];
  return [['', '', ...cs.map(k => holidayName(k) || '')], ['', '', ...cs.map(k => WD[dow(k)])], [...HEAD_L, ...cs.map(k => k.replaceAll('-', '/'))], ...rows.map((x, i) => [...left(G.rows[q.r1 + i]), ...x])];
}
const tsvCell = v => /[\t\r\n]|^"/.test(v) ? `"${v.replace(/"/g, '""')}"` : v;
function copySel() {
  hideDefaults();
  const q = rect(), rows = []; for (let r = q.r1; r <= q.r2; r++) rows.push(G.cols.slice(q.c1, q.c2 + 1).map(k => cellText(G.rows[r], k)));
  const head = isWhole(q); if (head) copyMsg('日付の見出しと名前も付けてコピーしました');
  G.copy = { text: (head ? withHead(q, rows) : rows).map(r => r.map(tsvCell).join('\t')).join('\r\n'), rows, who: rows.map((_, i) => G.rows[q.r1 + i].m?.id || '') }; return G.copy.text;
}
/* 自分以外の人の予定が変わる貼り付けは、空欄へでも確かめる。同じ人の中で写す時（from＝写し元の人）は、左右のコピーと同じく確かめない */
const pasteAsk = l => ({ title: n => `${n}の予定に貼り付けますか？`, yes: '貼り付ける', what: '貼り付け後', always: l.some(e => { const r = rowAt(e.r), k = G.cols[e.c]; return r?.m && r.m.id !== ui.me && r.m.id !== e.from && canEdit(r, k) && cellText(r, k) !== e.text; }) });
async function pasteText(raw) {
  const own = G.copy && G.copy.text.replace(/\r/g, '') === raw.replace(/\r/g, '').replace(/\n$/, ''), all = own ? null : parseDelimited(raw.replace(/\r?\n$/, ''), '\t');
  const head = !own && all.length > HEAD && HEAD_L.every((x, i) => all[HEAD - 1][i] === x), src = own ? G.copy.rows : head ? all.slice(HEAD).map(r => r.slice(LEFT)) : all; if (!src.length) return; hideDefaults();
  const q = rect(), h = src.length, w = Math.max(...src.map(r => r.length)), l = [];
  if (h === 1 && w === 1) { for (let r = q.r1; r <= q.r2; r++) for (let c = q.c1; c <= q.c2; c++) l.push({ r, c, text: src[0][0], from: own ? G.copy.who[0] : '' }); return applyAsk(l, pasteAsk(l)); }
  // 見出し付きで写したもの（head）は、見出しと名前を除いて、このアプリの並びのまま入れる。ほかのエクセルからの貼り付けは1人1行なので、自由記述の行を飛ばして、同じ種類の行へ順に入れる
  const t = G.rows[q.r1].t, targets = own || head ? G.rows.map((_, i) => i).slice(q.r1) : G.rows.map((x, i) => [x, i]).filter(([x, i]) => i >= q.r1 && x.t === t).map(x => x[1]);
  const H = Math.max(h, own && (q.r2 - q.r1 + 1) % h === 0 ? q.r2 - q.r1 + 1 : h), W = Math.max(w, (q.c2 - q.c1 + 1) % w === 0 ? q.c2 - q.c1 + 1 : w);
  for (let i = 0; i < H && i < targets.length; i++) for (let j = 0; j < W; j++) if (q.c1 + j < G.cols.length) l.push({ r: targets[i], c: q.c1 + j, text: src[i % h][j % w] ?? '', from: own ? G.copy.who[i % h] : '' });
  if (!await applyAsk(l, pasteAsk(l))) return; G.r = q.r1; G.c = q.c1; G.r2 = targets[Math.min(H, targets.length) - 1] ?? q.r1; G.c2 = Math.min(G.cols.length - 1, q.c1 + W - 1); drawSel();
}
/* フィルハンドル：選んだ範囲の並びを、ドラッグした方向へ繰り返す */
async function fillTo(r, c) {
  const q = rect(), l = [], src = (rr, cc) => cellText(G.rows[rr], G.cols[cc]);
  const dc = c > q.c2 ? c - q.c2 : c < q.c1 ? q.c1 - c : 0, dr = r > q.r2 ? r - q.r2 : r < q.r1 ? q.r1 - r : 0; if (!dc && !dr) return; hideDefaults();
  const mod = (a, n) => ((a % n) + n) % n, W = q.c2 - q.c1 + 1; let to;
  if (dc >= dr) { const [a, b] = c > q.c2 ? [q.c2 + 1, c] : [c, q.c1 - 1]; for (let rr = q.r1; rr <= q.r2; rr++) for (let cc = a; cc <= b; cc++) l.push({ r: rr, c: cc, text: src(rr, q.c1 + mod(cc - q.c1, W)) }); applyEdits(l); to = { c: Math.min(q.c1, c), c2: Math.max(q.c2, c), r: q.r1, r2: q.r2 }; }
  else { const [a, b] = r > q.r2 ? [q.r2 + 1, r] : [r, q.r1 - 1], used = {}; for (let rr = a; rr <= b; rr++) { const t = G.rows[rr].t, s = []; for (let x = q.r1; x <= q.r2; x++) if (G.rows[x].t === t) s.push(x); if (!s.length) continue; const i = used[t] = (used[t] ?? -1) + 1; for (let cc = q.c1; cc <= q.c2; cc++) l.push({ r: rr, c: cc, text: src(s[i % s.length], cc) }); } to = { r: Math.min(q.r1, r), r2: Math.max(q.r2, r), c: q.c1, c2: q.c2 };
    if (l.length && !await applyAsk(l, { title: n => `${n}へコピーしますか？`, yes: 'コピーする', what: 'コピー後', always: true })) return drawSel(); } // 上下は別の人なので、「下へコピー」と同じく確かめる
  Object.assign(G, to); drawSel();
}

/* ---- 編集と候補の一覧 ---- */
function choices(row, key) {
  if (row.t === 'duty') return [{ v: '', label: '（順番どおりに戻す）' }, { v: 'なし', label: 'なし' }, ...members().filter(m => activeOn(m, key)).map(m => { const b = dutyTrouble(row.d, m.id, key); return { v: m.name, label: m.name, sub: b, dim: !!b, alias: m.disp }; })];
  const ks = listEnt('kind').map(k => ({ v: k.name, label: k.name, color: k.color, alias: k.alias }));
  return row.t === 'av' ? [{ v: AV.ok, label: AV.ok, color: '#dff3e3' }, { v: AV.ng, label: AV.ng, color: '#f6dede' }, ...ks] : ks;
}
function openPop(filter = '') {
  const row = rowAt(G.r), key = G.cols[G.c]; if (!canEdit(row, key) || row.t === 'note') return closePop();
  const f = cmpKey(filter); G.items = choices(row, key).filter(x => !f || cmpKey(x.label).includes(f) || cmpKey(x.alias).includes(f)); G.pick = f && G.items.length ? 0 : -1;
  if (!G.items.length) return closePop();
  const p = $('#pop'), b = tdAt(G.r, G.c).getBoundingClientRect(); p.innerHTML = G.items.map((x, i) => `<div data-i="${i}" class="${i === G.pick ? 'on' : ''}${x.dim ? ' dim' : ''}"><i${x.color ? ` class="kc" style="--k:${esc(x.color)}"` : ''}></i>${esc(x.label)}${x.sub ? `<small>${esc(x.sub)}</small>` : ''}</div>`).join('') + (row.m ? '<p>時間休は、自由記述へ<br>（例：時間休 10-12時）</p>' : ''); p.hidden = false;
  p.style.left = Math.min(b.left, innerWidth - 220) + 'px'; const h = p.offsetHeight; p.style.top = (b.bottom + h > innerHeight - 30 && b.top > h ? b.top - h : b.bottom) + 'px';
}
function closePop() { $('#pop').hidden = true; G.items = []; G.pick = -1; }
function movePick(d) { G.pick = (G.pick + d + G.items.length) % G.items.length; $$('#pop div').forEach((e, i) => { e.classList.toggle('on', i === G.pick); if (i === G.pick) e.scrollIntoView({ block: 'nearest' }); }); }
function startEdit(mode, keep = true) {
  const row = rowAt(G.r), key = G.cols[G.c], ed = $('#ed'); if (!canEdit(row, key)) { ed.value = ''; toast(row?.t === 'sum' ? '集計の行は入力できません' : mayEdit(row) ? '在籍期間外です' : NO_EDIT, 'warn'); return false; }
  G.edit = mode; ed.classList.add('on'); if (keep) ed.value = cellText(row, key); drawSel(); scrollToCell(G.r, G.c); return true;
}
function endEdit(save, value) {
  const ed = $('#ed'), v = value ?? ed.value; if (!G.edit && value === undefined) return; const { r, c } = G; G.edit = ''; ed.value = ''; ed.classList.remove('on'); closePop();
  if (save && v.trim() !== cellText(rowAt(r), G.cols[c])) applyEdits([{ r, c, text: v }]); else drawSel();
  refreshSoon(); // 編集中に届いた、ほかの人の更新を表に出す
}
function navKey(e) {
  const C = e.ctrlKey || e.metaKey, S = e.shiftKey, cur = S ? [G.r2, G.c2] : [G.r, G.c], go = (dr, dc) => {
    let [r, c] = cur;
    if (!C) { if (dc && !G.cols[c + dc]) blink(dc < 0 ? $('#grid .edge') : $('#next button')); return select(r + dr, c + dc, S); }
    const has = (a, b) => G.rows[a] && G.cols[b] && !!cellText(G.rows[a], G.cols[b]); const start = has(r, c) && has(r + dr, c + dc); // Ctrl+矢印：データの切れ目まで
    do { r += dr; c += dc; } while (r > 0 && c > 0 && r < G.rows.length - 1 && c < G.cols.length - 1 && (start ? has(r + dr, c + dc) : !has(r, c)));
    select(r, c, S);
  };
  const page = Math.max(1, Math.floor($('#scroll').clientHeight / 22) - 5);
  switch (e.key) {
    case 'ArrowUp': go(-1, 0); break; case 'ArrowDown': if (e.altKey) openPop(); else go(1, 0); break; case 'ArrowLeft': go(0, -1); break; case 'ArrowRight': go(0, 1); break;
    case 'Enter': select(G.r + (S ? -1 : 1), G.c); break; case 'Tab': select(G.r, G.c + (S ? -1 : 1)); break;
    case 'Home': select(C ? 0 : cur[0], 0, S); break; case 'End': select(C ? G.rows.length - 1 : cur[0], G.cols.length - 1, S); break;
    case 'PageUp': select(cur[0] - page, cur[1], S); break; case 'PageDown': select(cur[0] + page, cur[1], S); break;
    case 'F2': startEdit('edit'); break; case 'Delete': clearSel(); break; case 'Backspace': startEdit('type', false); break; case 'Escape': closePop(); break;
    default:
      if (!C) return; switch (e.key.toLowerCase()) { case 'a': G.r = 0; G.c = 0; G.r2 = G.rows.length - 1; G.c2 = G.cols.length - 1; G.whole = 'all'; drawSel(); break; case 'd': copyTo('down', true); break; case 'r': copyTo('right', true); break; default: return; }
  }
  e.preventDefault();
}
/* となりへコピー（← → ↑ ↓）。範囲を選んでいる時は、押した向きに、手前の端の内容を反対の端まで入れる。
 * 範囲でない時は、となりのマスへ写して選択も移す（続けて押せる）。Ctrl+D・Ctrl+R（key）なら、エクセルと同じく上・左のマスから写す。
 * 上下は別の人の予定を変えることになるので、必ず中身を見せて確認する */
const copyMsg = (msg, cls = '') => { $$('#toasts .cp').forEach(t => t.remove()); toast(msg, 'cp ' + cls); };
const srcName = l => { const s = [...new Set(l.map(e => e.text).filter(Boolean))]; return s.length ? `「${s.slice(0, 2).join('」「')}」` : '空欄'; };
const rowTitle = row => row.m ? shortOf(row.m, ui.nameMode) + 'さん' : row.d?.name || teamName(row.id) + '班の既定';
const DIR = { left: ['左', '前の勤務日へコピーします'], right: ['右', '次の勤務日へコピーします'], up: ['上', '上の人の同じ日へコピーします（確認の画面が出ます）'], down: ['下', '下の人の同じ日へコピーします（確認の画面が出ます）'] };
/* 何をどこへ写すかを決める。写せない時は why に理由を入れて返す（ボタンを押せなくするのにも使う） */
function copyPlan(dir, key = false) {
  const q = rect(), rows = []; if (!GRID_SHEETS.has(ui.sheet) || !rowAt(q.r1) || !G.cols[q.c1]) return { why: '表のマスを選ぶと使えます' };
  for (let r = q.r1; r <= q.r2; r++) if (EDITABLE.has(G.rows[r]?.t)) rows.push(r);
  if (!rows.length) return { why: '集計の行はコピーできません' };
  const v = dir === 'up' || dir === 'down', d = dir === 'up' || dir === 'left' ? -1 : 1, step = key ? -d : d, l = [], put = (r, c, r0, c0) => l.push({ r, c, text: cellText(G.rows[r0], G.cols[c0]) });
  let where = '', to = null, note = '';
  if (v) {
    const src = {}; for (const r of d > 0 ? rows : [...rows].reverse()) { const t = G.rows[r].t; if (src[t] === undefined) src[t] = r; else for (let c = q.c1; c <= q.c2; c++) put(r, c, src[t], c); }
    if (!l.length) {
      let at = Infinity; for (const t in src) { let r = src[t] + step; while (G.rows[r] && G.rows[r].t !== t) r += step; if (!G.rows[r]) continue; at = Math.min(at, r); for (let c = q.c1; c <= q.c2; c++) key ? put(src[t], c, r, c) : put(r, c, src[t], c); }
      if (!l.length) return { why: `これより${step > 0 ? '下' : '上'}にマスがありません` };
      where = key ? '選んだマス' : rowTitle(G.rows[at]); if (!key) to = { r: at, r2: at + rows.length - 1, c: q.c1, c2: q.c2 };
    }
  } else {
    const c0 = d > 0 ? q.c1 : q.c2, skip = c => G.sheet === 'cal' && !isOff(G.cols[c0]) && isOff(G.cols[c]); // 勤務日の予定は、休日へは写さない
    if (q.c1 !== q.c2) {
      for (let c = c0 + d; c >= q.c1 && c <= q.c2; c += d) { if (skip(c)) note = '（休日は飛ばしました）'; else for (const r of rows) put(r, c, r, c0); }
      if (!l.length) return { why: '選んだ範囲のコピー先が休日だけなので、コピーできません' };
    } else {
      let c = c0 + step; while (G.cols[c] && skip(c)) c += step; if (!G.cols[c]) return { why: `これより${step > 0 ? '右' : '左'}にマスがありません（「表示」タブで期間を変えられます）` };
      for (const r of rows) key ? put(r, c0, r, c) : put(r, c, r, c0);
      where = key ? '選んだマス' : mdw(G.cols[c]); if (!key) to = { c, c2: c, r: q.r1, r2: q.r2 };
    }
  }
  if (l.every(e => !e.text)) return { why: key ? 'コピー元のマスが空欄です' : `空欄なのでコピーできません${ui.showDefault && rows.some(r => G.rows[r].t === 'kind') ? '（薄い斜めの字は班の既定で、入力された予定ではありません）' : ''}` };
  if (l.some(e => !mayEdit(rowAt(e.r)))) return { why: NO_EDIT };
  const ok = l.filter(e => canEdit(rowAt(e.r), G.cols[e.c])); if (!ok.length) return { why: 'コピー先が在籍期間外なので、コピーできません' };
  return { v, to, note, ok, where: where || `${DIR[dir][0]}の${ok.length}マス` };
}
/* 上下のコピーの確認で見せる、今の内容とコピー後。置き換わるマスを先に出す */
const CP_MAX = 10;
function copyDiff(p, what = 'コピー後') {
  const l = p.ok.map(e => ({ ...e, old: cellText(rowAt(e.r), G.cols[e.c]) })).filter(e => e.old !== e.text), over = l.filter(e => e.old).length, T = s => s ? `<b>${esc(s)}</b>` : '（空欄）';
  const tr = e => { const r = rowAt(e.r); return `<tr><th class="nm">${esc(rowTitle(r))} ${mdw(G.cols[e.c])}${r.t === 'note' ? ' 自由記述' : ''}</th><td class="${e.old ? 'over' : ''}">${T(e.old)}</td><td>${T(e.text)}</td></tr>`; };
  return { n: l.length, over, html: `<p>${over ? `⚠ <b>すでに入っている${over}マスの内容が置き換わります。</b>` : '今は空欄です。'}</p><table class="sheet"><thead><tr><th></th><th>今</th><th>${what}</th></tr></thead><tbody>${[...l].sort((a, b) => !a.old - !b.old).slice(0, CP_MAX).map(tr).join('')}</tbody></table>${l.length > CP_MAX ? `<p class="hint">ほか ${l.length - CP_MAX}マス</p>` : ''}` };
}
async function copyTo(dir, key = false) {
  let p = copyPlan(dir, key); if (p.why) return copyMsg(p.why, 'warn'); if ($('dialog[open]')) return; hideDefaults();
  if (p.v) {
    const x = copyDiff(p), title = `${p.where}へコピーしますか？`;
    if (x.n && !(x.over ? await sureDlg(title, x.html, '置き換えてコピー') : (await dlg(title, x.html, [['ok', 'コピーする'], ['', 'やめる']])).v === 'ok')) return;
    p = copyPlan(dir, key); if (p.why || copyDiff(p).html !== x.html) return copyMsg('確認している間に、表の内容が変わりました。もう一度押してください', 'warn');
  }
  if (p.to) Object.assign(G, p.to); const n = applyEdits(p.ok); drawSel(); if (p.to) scrollToCell(G.r, G.c);
  copyMsg(n ? `${srcName(p.ok)}を${p.where}へコピーしました${p.note}` : `${p.where}は、もう同じ内容です`);
}
/* クリアと、写せない向きのボタンは押せなくし、理由をマウスを重ねた時に出す。とても広い範囲では重くなるので、押した時に調べる */
let _cp = 0;
function copyState() {
  if (_cp) return;
  _cp = setTimeout(() => {
    _cp = 0; const q = rect(), big = GRID_SHEETS.has(ui.sheet) && (q.r2 - q.r1 + 1) * (q.c2 - q.c1 + 1) > 2000;
    const cl = $('.ribbon [data-cmd=clear]'), cw = big ? '' : clearWhy(); cl.disabled = !!cw; cl.title = cw || '選んだマスの内容を消します（Delete）';
    for (const d in DIR) { const b = $(`[data-cmd=copy-${d}]`), why = big ? '' : copyPlan(d).why; b.disabled = !!why; b.title = why || `選んだマスの内容を、${DIR[d][1]}。範囲を選んでいる時は、範囲の${DIR[d][0]}の端まで入れます`; }
  }, 30);
}

function setupGrid() {
  const ed = $('#ed'), grid = $('#grid'), scr = $('#scroll'); let drag = '', to = null;
  ed.addEventListener('keydown', e => {
    if (e.altKey && !e.ctrlKey && !e.shiftKey && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) return; // 戻る・進む（nav）。マスは動かさない
    if (e.isComposing || e.keyCode === 229) return; // 日本語入力の変換中は、変換の操作を優先する
    if (!G.edit) { if (!$('#pop').hidden && ['ArrowUp', 'ArrowDown'].includes(e.key)) { e.preventDefault(); return movePick(e.key === 'ArrowUp' ? -1 : 1); } if (!$('#pop').hidden && e.key === 'Enter' && G.pick >= 0) { e.preventDefault(); return endEdit(true, G.items[G.pick].v); } return navKey(e); }
    const pick = G.pick >= 0 && !$('#pop').hidden ? G.items[G.pick].v : undefined, r = G.r, c = G.c;
    if (e.key === 'Enter') { e.preventDefault(); endEdit(true, pick); if (!$('dialog[open]')) select(r + (e.shiftKey ? -1 : 1), c); }
    else if (e.key === 'Tab') { e.preventDefault(); endEdit(true, pick); if (!$('dialog[open]')) select(r, c + (e.shiftKey ? -1 : 1)); }
    else if (e.key === 'Escape') { e.preventDefault(); endEdit(false); }
    else if (['ArrowUp', 'ArrowDown'].includes(e.key) && !$('#pop').hidden) { e.preventDefault(); movePick(e.key === 'ArrowUp' ? -1 : 1); }
    else if (e.key.startsWith('Arrow') && G.edit === 'type') { e.preventDefault(); endEdit(true); if (!$('dialog[open]')) navKey(e); }
  });
  ed.addEventListener('compositionstart', () => { if (!G.edit) startEdit('type', false); });
  ed.addEventListener('input', e => { if (!G.edit && !startEdit('type', false)) return; if (!e.isComposing) openPop(ed.value); else closePop(); });
  ed.addEventListener('compositionend', () => openPop(ed.value));
  ed.addEventListener('blur', () => setTimeout(() => { if (G.edit && document.activeElement !== ed && !$('#pop').matches(':hover')) endEdit(true); }, 0));
  for (const t of ['copy', 'cut']) ed.addEventListener(t, e => { if (G.edit) return; e.preventDefault(); e.clipboardData.setData('text/plain', copySel()); if (t === 'cut') clearSel(); });
  ed.addEventListener('paste', e => { if (G.edit) return; e.preventDefault(); pasteText(e.clipboardData.getData('text/plain')); });
  const tip = $('#tip'), noTip = () => { tip.hidden = true; };
  scr.addEventListener('mouseover', e => {
    const h = e.target.closest('[data-hd]'); if (!h) return noTip();
    const k = h.dataset.hd, b = h.getBoundingClientRect(); tip.textContent = `${k === today() ? '今日 ' : ''}${mdw(k)}　${holidayName(k)}`; tip.hidden = false;
    tip.style.left = Math.max(4, Math.min(innerWidth - tip.offsetWidth - 4, b.left + b.width / 2 - tip.offsetWidth / 2)) + 'px'; tip.style.top = h.closest('thead').getBoundingClientRect().bottom + 4 + 'px';
  });
  scr.addEventListener('mouseleave', noTip); scr.addEventListener('scroll', noTip, { passive: true });
  scr.addEventListener('mousedown', e => {
    if (e.target === ed && G.edit) return; if (e.target.closest('button')) return;
    const box = scr.getBoundingClientRect(); if (e.clientX > box.left + scr.clientWidth || e.clientY > box.top + scr.clientHeight) return; // スクロールバー
    if (e.button === 2 && e.target.closest('#sel,#ed')) return;
    e.preventDefault(); if (G.edit) endEdit(true); if ($('dialog[open]')) return;
    if (e.target.id === 'fill') { drag = 'fill'; to = null; return; }
    const at = document.elementsFromPoint(e.clientX, e.clientY), td = at.find(x => x.tagName === 'TD' && grid.contains(x)), th = at.find(x => x.tagName === 'TH' && grid.contains(x));
    if (th) { if (th.dataset.ch !== undefined) { const c = +th.dataset.ch; if (!e.shiftKey) { G.r = 0; G.c = c; } G.r2 = G.rows.length - 1; G.c2 = c; drag = G.whole = 'col'; } else if (th.matches('.abc .l0')) { G.r = G.c = 0; G.r2 = G.rows.length - 1; G.c2 = G.cols.length - 1; G.whole = 'all'; } else { const r = th.parentElement.parentElement.tagName === 'TBODY' ? th.parentElement.sectionRowIndex : -1; if (r < 0) return; if (!e.shiftKey) { G.r = r; G.c = 0; } G.r2 = r; G.c2 = G.cols.length - 1; drag = G.whole = 'row'; } closePop(); drawSel(); focusGrid(); return; }
    if (!td) return; const p = posOf(td), q = rect(); if (e.button === 2 && p.r >= q.r1 && p.r <= q.r2 && p.c >= q.c1 && p.c <= q.c2) return; select(p.r, p.c, e.shiftKey); drag = e.button === 0 ? 'sel' : '';
  });
  document.addEventListener('mousemove', e => {
    if (!drag) return; const td = document.elementsFromPoint(e.clientX, e.clientY).find(x => x.tagName === 'TD' && grid.contains(x)); if (!td) return; const p = posOf(td);
    if (drag === 'fill') { if (to?.r === p.r && to?.c === p.c) return; to = p; $$('#grid .fillto').forEach(x => x.classList.remove('fillto')); const q = rect(), hz = Math.max(p.c - q.c2, q.c1 - p.c) >= Math.max(p.r - q.r2, q.r1 - p.r); for (let r = hz ? q.r1 : Math.min(q.r1, p.r); r <= (hz ? q.r2 : Math.max(q.r2, p.r)); r++) for (let c = hz ? Math.min(q.c1, p.c) : q.c1; c <= (hz ? Math.max(q.c2, p.c) : q.c2); c++) tdAt(r, c)?.classList.add('fillto'); scrollToCell(p.r, p.c); return; }
    if (p.r === G.r2 && p.c === G.c2) return; if (drag !== 'col') G.r2 = p.r; if (drag !== 'row') G.c2 = p.c; drawSel(); if (drag === 'sel') scrollToCell(p.r, p.c);
  });
  document.addEventListener('mouseup', () => { if (drag === 'fill') { $$('#grid .fillto').forEach(x => x.classList.remove('fillto')); if (to) fillTo(to.r, to.c); } drag = ''; });
  scr.addEventListener('dblclick', e => { if (e.target.closest('th,button')) return; if (!G.edit) startEdit('edit'); });
  $('#dd').addEventListener('mousedown', e => { e.preventDefault(); e.stopPropagation(); $('#pop').hidden ? openPop() : closePop(); focusGrid(); });
  $('#pop').addEventListener('mousedown', e => { e.preventDefault(); const d = e.target.closest('[data-i]'); if (d) { endEdit(true, G.items[+d.dataset.i].v); if (!$('dialog[open]')) focusGrid(); } });
  document.addEventListener('mousedown', e => { if (!e.target.closest('#pop,#dd,#scroll')) closePop(); if (!e.target.closest('#menu')) $('#menu').hidden = true; });
  scr.addEventListener('scroll', () => { edgeState(); if (!G.edit) closePop(); $('#menu').hidden = true; });
  scr.addEventListener('contextmenu', e => {
    e.preventDefault(); const row = rowAt(G.r), key = G.cols[G.c]; if (!row) return; const m = $('#menu'), it = [['cut', '切り取り　Ctrl+X'], ['copy', 'コピー　Ctrl+C'], ['paste', '貼り付け　Ctrl+V'], ['clear', '値のクリア　Delete'], null];
    if (row.m && mayEdit(row) && kindOf(cellOf(row.m.id, key)?.kind) && isFuriOut(key, kindOf(cellOf(row.m.id, key).kind))) it.push(['furi', '対応する振休を設定…']); if (row.t === 'duty') it.push(['duty', '当番の代わりを選ぶ…']); if (row.m && meOwn()) for (const d of dutiesOf(row.m.id, key)) it.push(['duty:' + d.id, `当番「${d.name}」の代わりを選ぶ…`]);
    if (row.m && mayEdit(row) && cellConf(row.m.id, key)) it.unshift(['conf', '競合を解決…'], null); const hid = row.t === 'duty' ? ['dutyday', dutyDayId(row.d, key)] : row.m ? ['cell', cellId(row.m.id, key)] : row.t === 'team' ? ['cell', cellId('t-' + row.id, key)] : null;
    if (meOwn() && hid) it.push(null, ['hist:' + hid.join(':'), '変更の履歴…']);
    if (meOwn()) it.push(['holiday', isOff(key) ? 'この日を勤務日にする' : 'この日を休業日にする']);
    m.innerHTML = it.map(x => x ? `<div data-menu="${x[0]}">${esc(x[1])}</div>` : '<hr>').join(''); m.hidden = false; m.style.left = Math.min(e.clientX, innerWidth - m.offsetWidth - 4) + 'px'; m.style.top = Math.min(e.clientY, innerHeight - m.offsetHeight - 4) + 'px';
  });
  $('#menu').addEventListener('click', e => {
    const a = e.target.dataset.menu; if (!a) return; $('#menu').hidden = true; focusGrid(); const row = rowAt(G.r), key = G.cols[G.c];
    if (a === 'conf') openConf(cellId(row.m.id, key)); else if (a.startsWith('hist:')) { const [, t, id] = a.split(':'); openCellHist(t, id, `${row.d?.name || row.m?.name || teamName(row.id) + '班の既定'} ${mdw(key)}`); }
    else if (CMD[a]) CMD[a](); else if (a === 'furi') openFurikae(row.m.id, key); else if (a === 'duty') openDuty(row.d.id, key); else if (a.startsWith('duty:')) openDuty(a.slice(5), key);
    else if (a === 'holiday') { const own = holidayInfo(key)?.own; commit([own ? { t: 'holiday', id: own.id, patch: { del: true } } : { t: 'holiday', id: 'd' + key, patch: { ...FIELDS.holiday, date: key, name: isOff(key) ? '勤務日' : '休業日', work: isOff(key) } }]); }
  });
  const fx = $('#fx'); fx.addEventListener('keydown', e => { if (e.isComposing) return; if (e.key === 'Enter') { e.preventDefault(); const v = fx.value; fx.blur(); applyEdits([{ r: G.r, c: G.c, text: v }]); if (!$('dialog[open]')) select(G.r + 1, G.c); } else if (e.key === 'Escape') { fx.value = cellText(rowAt(G.r), G.cols[G.c]); focusGrid(); } });
}
