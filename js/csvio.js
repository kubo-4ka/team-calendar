'use strict';
/* CSV・Excelの取り込み、書き出し、バックアップ */

/* ---- 書き出し ---- */
/* エクセルと同じ並び（1人2行：区分と自由記述）。withDefault なら空欄に班の既定を入れる */
function matrixCsv(a, b, { ids = null, withDefault = false } = {}) {
  const keys = keysBetween(a, b), rows = [['', '', '', ...keys.map(holidayName)], ['', '', '', ...keys.map(k => WD[dow(k)])], ['メンバー', '班', '行', ...keys.map(k => k.replaceAll('-', '/'))]];
  for (const m of members().filter(m => activeIn(m, a, b) && (!ids || ids.includes(m.id)))) {
    const nm = m.name + (m.mgr ? '（管理職）' : '');
    rows.push([nm, teamName(teamOf(m, b)) || companyName(m.company), '区分', ...keys.map(k => { const c = cellOf(m.id, k); return kindOf(c?.kind)?.name || AV[c?.av] || (withDefault && activeOn(m, k) && kindOf(defaultKind(m, k))?.name) || ''; })]);
    rows.push([nm, teamName(teamOf(m, b)) || companyName(m.company), '自由記述', ...keys.map(k => cellOf(m.id, k)?.text || '')]);
  }
  for (const d of listEnt('duty')) rows.push([d.name, '', '当番', ...keys.map(k => memberName(dutyMember(d, k)))]);
  return toCsv(rows);
}
const LONG_HEAD = ['日付', 'メンバーID', 'メンバー', '班', '区分', '自由記述', '連休の出社可否', '振出日'];
function longRows(a = '0000', b = '9999') {
  const rows = [LONG_HEAD];
  for (const [o, l] of cellsByOwner()) for (const c of l) if (c.date >= a && c.date <= b) rows.push([c.date, o, ownerName(o), store.ents.member.has(o) ? teamName(teamOf(store.ents.member.get(o), c.date)) : '', kindOf(c.e.kind)?.name || '', c.e.text, AV[c.e.av] || '', c.e.link]);
  return [rows[0], ...rows.slice(1).sort((x, y) => x[0] < y[0] ? -1 : x[0] > y[0] ? 1 : 0)];
}
const longCsv = (a, b) => toCsv(longRows(a, b));
const membersCsv = () => toCsv(tableRows(TABLES.find(d => d.t === 'member')).map(r => r.map(v => v?.d || v)));
const holidaysCsv = (y0, y1) => { const rows = [['日付', '名称']]; for (const k of keysBetween(`${y0}-01-01`, `${y1}-12-31`, 4000)) if (holidayName(k)) rows.push([k.replaceAll('-', '/'), holidayName(k)]); return toCsv(rows); };
function leaveCsv(fy) {
  const sl = sleavesOf(fy), ms = fyMonths(fy);
  return toCsv([['メンバー', '班', '年次目標', '取得済', '予定', '未計画', '計画との差（先月末）', '今後の必要数/月', ...ms.flatMap(m => [m + ' 計画', m + ' 実績・予定']), ...sl.flatMap(s => [s.name + ' 既定日数', s.name + ' 取得済', s.name + ' 予定'])],
    ...members().filter(m => isOwn(m) && activeIn(m, ...fyRange(fy))).map(m => { const a = annual(m, fy); return [m.name, teamName(teamOf(m)), a.target, a.taken, a.future, a.short, a.gap, a.need, ...ms.flatMap((_, i) => [round1(a.plan[i]), a.real[i]]), ...sl.flatMap(s => { const x = special(m, s, fy); return [x.target, x.taken, x.future]; })]; })]);
}
const SETTINGS_HEAD = ['種別', 'ID', '名前', '内容'];
const plainOf = (t, e) => Object.fromEntries(Object.keys(FIELDS[t]).map(f => [f, e[f]]));
const settingsCsv = () => toCsv([SETTINGS_HEAD, ...TYPES.filter(t => t !== 'cell' && t !== 'ack').flatMap(t => listEnt(t).map(e => [t, e.id, e.name || '', JSON.stringify(plainOf(t, e))]))]);

/* ---- xlsx の読み取り（値だけ）。戻り値 [{name, rows}] ---- */
async function readXlsx(buf) {
  const dv = new DataView(buf), u8 = new Uint8Array(buf); let p = u8.length - 22;
  while (p >= 0 && dv.getUint32(p, true) !== 0x06054b50) p--;
  if (p < 0) throw new Error('Excelファイル（.xlsx）として読めません');
  const files = new Map(); let o = dv.getUint32(p + 16, true);
  for (let i = dv.getUint16(p + 10, true); i > 0 && dv.getUint32(o, true) === 0x02014b50; i--) {
    const nl = dv.getUint16(o + 28, true); files.set(new TextDecoder().decode(u8.subarray(o + 46, o + 46 + nl)), { m: dv.getUint16(o + 10, true), size: dv.getUint32(o + 20, true), raw: dv.getUint32(o + 24, true), at: dv.getUint32(o + 42, true) });
    o += 46 + nl + dv.getUint16(o + 30, true) + dv.getUint16(o + 32, true);
  }
  const text = async n => {
    const f = files.get(n); if (!f) return '';
    if (f.raw > 5e7) throw new Error('ファイルが大きすぎます');
    const s = f.at + 30 + dv.getUint16(f.at + 26, true) + dv.getUint16(f.at + 28, true), d = u8.slice(s, s + f.size);
    return f.m === 0 ? new TextDecoder().decode(d) : new Response(new Blob([d]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).text();
  };
  const un = s => s.replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16))).replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(+d)).replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&');
  const attr = (s, n) => new RegExp(`(?:^|\\s)${n}="([^"]*)"`).exec(s)?.[1] ?? '';
  const ts = s => [...s.replace(/<rPh[\s\S]*?<\/rPh>/g, '').matchAll(/<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/g)].map(m => un(m[1])).join(''); // rPh はふりがな
  const shared = [...(await text('xl/sharedStrings.xml')).matchAll(/<si>([\s\S]*?)<\/si>|<si\/>/g)].map(m => ts(m[1] || ''));
  const rels = new Map([...(await text('xl/_rels/workbook.xml.rels')).matchAll(/<Relationship\s([^>]*)>/g)].map(m => [attr(m[1], 'Id'), attr(m[1], 'Target')])), out = [];
  for (const s of (await text('xl/workbook.xml')).matchAll(/<sheet\s([^>]*)>/g)) {
    const t = rels.get(attr(s[1], 'r:id')) || '', xml = await text(t.startsWith('/') ? t.slice(1) : 'xl/' + t), rows = [];
    for (const m of xml.matchAll(/<c\s([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
      const ref = /^([A-Z]+)(\d+)$/.exec(attr(m[1], 'r')); if (!ref || !m[2]) continue;
      const c = [...ref[1]].reduce((a, x) => a * 26 + x.charCodeAt(0) - 64, 0) - 1, r = +ref[2] - 1, type = attr(m[1], 't'), v = /<v(?:\s[^>]*)?>([\s\S]*?)<\/v>/.exec(m[2])?.[1];
      if (r > 5000 || c > 2000) continue;
      (rows[r] ||= [])[c] = type === 's' ? shared[+v] ?? '' : type === 'inlineStr' ? ts(m[2]) : v == null ? '' : type === '' || type === 'n' ? +v : un(v);
    }
    out.push({ name: un(attr(s[1], 'name')), rows: Array.from(rows, r => Array.from(r || [], v => v ?? '')) });
  }
  return out;
}

/* ---- 取り込み ---- */
function toDateKey(v, near = '') {
  if (typeof v === 'number') return v >= 36526 && v < 73051 ? utcKey(Date.UTC(1899, 11, 30) + Math.floor(v) * 864e5) : '';
  const s = String(v ?? '').normalize('NFKC').trim(); let m = /^(\d{4})[-\/.年](\d{1,2})[-\/.月](\d{1,2})日?(?:\s|\(|$)/.exec(s), k;
  if (m) { k = `${m[1]}-${pad(m[2])}-${pad(m[3])}`; return isKey(k) ? k : ''; }
  m = /^(\d{1,2})[\/月](\d{1,2})日?(?:\s|\(|$)/.exec(s); if (!m) return '';
  // 年のない日付は、基準日にいちばん近い年とみなす
  const base = near || today();
  return [-1, 0, 1].map(d => `${+base.slice(0, 4) + d}-${pad(m[1])}-${pad(m[2])}`).filter(isKey).sort((a, b) => Math.abs(dayDiff(base, a)) - Math.abs(dayDiff(base, b)))[0] || '';
}
/* 取り込む内容を組み立てる。ここでは何も書き換えない（確認画面を出してから commit する）
 * 同じファイルの中で新しく作るものも、名前で引けるように reg に覚えておく */
function importPlan() {
  const ops = [], byId = new Map(), reg = new Map(), info = { members: [], teams: [], companies: [], cells: 0, over: 0, holidays: 0, lh: [], notes: new Set(), other: 0, tables: [], skipped: [], warns: [], unread: [] };
  let where = '';
  const warn = m => { if (info.warns.length < 200) info.warns.push((where ? where + '：' : '') + m); return null; };
  const add = (t, id, patch) => { const k = t + '|' + id; if (byId.has(k)) Object.assign(byId.get(k), patch); else { byId.set(k, patch); ops.push({ t, id, patch }); } return id; };
  const nkey = (t, n) => { const k = cmpKey(n); return t === 'team' ? k.replace(/班$/, '') || k : k; };
  const remember = (t, n, id) => reg.set(t + '|' + nkey(t, n), id);
  const aliases = (a, id) => { for (const n of String(a || '').split(/[,、，]/)) if (cmpKey(n) && !reg.has('kind|' + cmpKey(n))) remember('kind', n, id); };
  const find = (t, n) => { const k = nkey(t, n); if (!k) return ''; if (reg.has(t + '|' + k)) return reg.get(t + '|' + k); if (t === 'kind') { const h = findKind(n); if (h) return h.id; } const l = listEnt(t), hit = l.find(e => nkey(t, e.name) === k); if (hit || t !== 'member') return hit?.id || ''; const s = l.filter(e => cmpKey(e.disp) === k); return s.length === 1 ? s[0].id : ''; }; // 今のExcelの短い名前は、表示名でも照合する
  const nextOrder = (() => { const c = {}; return t => (c[t] ??= Math.max(0, ...listEnt(t).map(e => num(e.order)))) && ++c[t] || (c[t] = 1); })();
  const make = (t, n, extra, list) => { const id = uid(t[0]) + reg.size; remember(t, n, id); add(t, id, { ...FIELDS[t], name: n, order: nextOrder(t), ...extra }); list.push(n); return id; };
  const team = n => { n = String(n ?? '').trim(); return !n ? '' : find('team', n) || make('team', n, {}, info.teams); };
  const company = n => { n = String(n ?? '').trim(); return !n || ['自社', 'プロパー'].includes(n) ? '' : find('company', n) || make('company', n, {}, info.companies); };
  const cleanName = s => String(s ?? '').replace(/[（(]\s*管理職\s*[)）]/, '').trim();
  const memberId = (raw, unit = '') => { const n = cleanName(raw); if (!n) return ''; const u = String(unit ?? '').trim(), co = u && !find('team', u) && find('company', u); return find('member', n) || make('member', n, { mgr: /[（(]\s*管理職\s*[)）]/.test(raw), ...(co ? { company: co } : { team: team(u) }) }, info.members); };
  const ref = n => find('member', cleanName(n)) || warn(`メンバー「${cleanName(n)}」がいません`);
  const group = (x, who) => { const s = x.trim(), [, p, n] = /^(班|会社|人)[:：](.+)$/.exec(s) || ['', '', s]; if (!who && (!s || s === '全体')) return ''; if (!who && s === 'プロパー') return 'own'; const t = p !== '会社' && p !== '人' && find('team', n), c = p !== '班' && p !== '人' && find('company', n), m = who && !['班', '会社'].includes(p) && find('member', n); return t || (c && 'c-' + c) || (m && 'm:' + m) || warn(`「${s}」という班・会社${who ? '・人' : ''}がありません`); };
  const ctx = { warn, team, company, find, ref, group };
  const cell = (owner, key, patch) => { const id = cellId(owner, key), old = store.ents.cell.get(id); for (const f in patch) { if (old && old[f] && old[f] !== patch[f]) info.over++; if (!old || old[f] !== patch[f]) info.cells++; } add('cell', id, patch); };
  const holiday = (key, name) => { if (holidayName(key) || byId.has('holiday|d' + key)) return; info.holidays++; add('holiday', 'd' + key, { ...FIELDS.holiday, date: key, name }); };
  const entry = (owner, key, text, isNote) => {
    const s = String(text ?? '').trim(); if (!s) return; if (isNote) return cell(owner, key, { text: s });
    if (cmpKey(s) === '祝日' && !find('kind', s)) return holiday(key, '休業日'); // 祝日は区分ではなく休日として登録
    const av = parseAv(s); if (av) return cell(owner, key, { av });
    const e = parseEntry(s, n => { const id = find('kind', n); return id ? { id } : null; }); if (e.kind) cell(owner, key, { kind: e.kind }); if (e.text) { cell(owner, key, { text: e.text }); if (!e.kind) info.notes.add(e.text); }
  };
  const col = (h, n) => h.indexOf(n), rowsOf = (rows, hi) => rows.slice(hi + 1).map((r, i) => [r, hi + i + 2]).filter(([r]) => r.some(v => String(v ?? '').trim()));
  const P = {
    ops, info,
    /* bundle.js の TABLES で決めた表。空の列は「変えない」、空のマスは「空にする」 */
    table(d, rows, hi, title) {
      const h = rows[hi].map(v => String(v).trim()), idc = Math.max(col(h, 'ID'), d.t === 'member' ? col(h, 'メンバーID') : -1), st = { add: 0, mod: 0, same: 0 }, todo = [], seen = new Set();
      for (const [r, no] of rowsOf(rows, hi)) { // 先に全員の名前を登録し、次に中身を読む（同じ表の中の順番に左右されないように）
        const name = String(r[col(h, d.cols[0][0])] ?? '').trim(), raw = idc >= 0 ? String(r[idc] ?? '').trim() : '', gid = /^[A-Za-z0-9-]{1,40}$/.test(raw) ? raw : ''; if (!name && d.t !== 'config') { where = `${title} ${no}行目`; warn(`「${d.cols[0][0]}」が空なので飛ばしました`); continue; }
        let id = d.t === 'config' ? 'config' : (gid && getEnt(d.t, gid) ? gid : '');
        const named = !['config', 'holiday', 'hrule', 'sleave', 'rule'].includes(d.t);
        if (!id && named) { const f = find(d.t, name); if (f && !(gid && seen.has(f))) id = f; }
        if (!id && d.t === 'holiday') { const k = toDateKey(r[col(h, '日付')]); if (k) id = gid || 'd' + k; }
        if (!id && !gid && ['hrule', 'sleave'].includes(d.t)) { const i = col(h, '開始日'), k = i < 0 ? '' : HD[1](String(r[i] ?? '').trim(), { warn: () => '' }, r[i]); id = listEnt(d.t).find(x => cmpKey(x.name) === cmpKey(name) && !seen.has(x.id) && (i < 0 || x.from === k))?.id || ''; } // 同じ名前で期間の違う行があるので、開始日も見る
        if (!id) id = gid || uid(d.t[0]) + todo.length;
        if (named) { if (seen.has(id)) { where = `${title} ${no}行目`; warn(`「${name}」が2回出てきます。後の行を使います`); } remember(d.t, name, id); } if (d.t === 'sleave' && !reg.has('sleave|' + cmpKey(name))) remember('sleave', name, id); seen.add(id); todo.push([r, no, id, name]);
      }
      for (const [r, no, id, name] of todo) {
        where = `${title} ${no}行目（${name}）`; const old = getEnt(d.t, id), patch = {};
        for (const [hd, f, c] of d.cols) { const i = f === 'moves' && col(h, hd) < 0 ? col(h, '異動') : col(h, hd); if (i < 0) continue; const x = String(r[i] ?? '').trim(), v = c[1](x, ctx, r[i], FIELDS[d.t][f]); if (v !== null && v !== undefined) patch[f] = v; }
        if (!old && ((d.t === 'holiday' && !patch.date) || (d.t === 'rule' && (!patch.target || !patch.from)))) { warn('必要な項目が読めないので飛ばしました'); continue; }
        if (d.t === 'member' && col(h, '管理職') < 0) delete patch.mgr; if (!old && FIELDS[d.t].order !== undefined && patch.order === undefined) patch.order = nextOrder(d.t);
        const full = fixEnt(d.t, { ...FIELDS[d.t], ...(old || {}), ...patch }); for (const f in patch) patch[f] = full[f];
        st[!old ? 'add' : Object.keys(patch).every(f => CRDT.same(old[f], patch[f])) ? 'same' : 'mod']++; add(d.t, id, patch);
        if (d.t === 'kind') aliases(patch.alias, id); if (d.t === 'member' && cmpKey(patch.disp) && !find('member', patch.disp)) remember('member', patch.disp, id);
        if (d.t === 'member' && !old) info.members.push(name);
      }
      where = ''; info.tables.push([title, st]); return true;
    },
    dutyday(rows, hi, title) {
      const h = rows[hi].map(String), st = { add: 0, mod: 0, same: 0 };
      for (const [r, no] of rowsOf(rows, hi)) { where = `${title} ${no}行目`; const k = toDateKey(r[col(h, '日付')]), n = String(r[col(h, '当番名')] ?? '').trim(), w = String(r[col(h, '担当')] ?? '').trim(); if (!k) { warn('日付が読めないので飛ばしました'); continue; } const d = find('duty', n); if (!d) { warn(`当番「${n}」がないので飛ばしました`); continue; } const m = w === 'なし' ? '-' : w ? ref(w) : ''; if (m === null) continue; const id = `${d}_${k}`, o = getEnt('dutyday', id)?.member || ''; st[o === m ? 'same' : o ? 'mod' : 'add']++; add('dutyday', id, { member: m }); }
      where = ''; info.tables.push([title, st]); return true;
    },
    plan(rows, hi, title) {
      const h = rows[hi].map(String), st = { add: 0, mod: 0, same: 0 }, N = v => v === '' || v == null || !Number.isFinite(+v) ? '' : +v;
      for (const [r, no] of rowsOf(rows, hi)) { where = `${title} ${no}行目`; const m = ref(String(r[0] ?? '')), y = +r[col(h, '年度')]; if (!m) continue; if (!(y > 1999 && y < 2200)) { warn('年度が読めないので飛ばしました'); continue; } const id = `${m}-${y}`, p = { target: N(r[col(h, '目標')]) }; for (let i = 0; i < 12; i++) p['m' + i] = N(r[col(h, `${i + 1}か月目`)]); st[getEnt('plan', id) ? 'mod' : 'add']++; add('plan', id, p); }
      where = ''; info.tables.push([title, st]); return true;
    },
    /* エクセルと同じ形（見出しに日付が横に並ぶ表） */
    matrix(rows, title = '') {
      const h = rows.findIndex(r => r.filter(v => toDateKey(v)).length >= 3); if (h < 0) return false;
      let prev = ''; const cols = rows[h].map(v => { const k = toDateKey(v, prev); if (k) prev = k; return k; }), first = cols.findIndex(Boolean), head = rows[h].slice(0, first).map(cmpKey);
      const nc = Math.max(0, head.indexOf('メンバー')), tc = Math.max(head.indexOf('班'), head.indexOf('班/社')), rc = head.indexOf('行'); let avs = 0, used = 0;
      for (const r of rows.slice(h + 1)) {
        if (!String(r[nc] ?? '').trim()) { if (used) break; continue; }
        const kind = rc >= 0 ? cmpKey(r[rc]) : ''; if (kind === '当番') continue;
        const id = memberId(r[nc], tc >= 0 ? r[tc] : ''); if (!id) continue; used++;
        cols.forEach((k, c) => { if (k) { if (parseAv(r[c])) avs++; entry(id, k, r[c], kind === '自由記述'); } });
      }
      const ks = cols.filter(Boolean).sort(), lhs = [...listEnt('lh'), ...ops.filter(o => o.t === 'lh').map(o => o.patch)];
      if (avs && !lhs.some(l => l.from <= ks.at(-1) && ks[0] <= l.to)) make('lh', `${ks[0].slice(0, 4)}年 ${title || '大型連休'}`, { from: ks[0], to: ks.at(-1) }, info.lh);
      return used > 0;
    },
    /* 祝日の表（名称・日付の列。内閣府の syukujitsu.csv も可） */
    holidays(rows) {
      let hit = 0; for (const r of rows) { const c = r.findIndex(v => toDateKey(v)); if (c < 0 || r.filter(v => toDateKey(v)).length !== 1) continue; const n = [r[c - 1], r[c + 1]].find(v => typeof v === 'string' && v.trim() && !toDateKey(v)); if (n) { hit++; const k = toDateKey(r[c]); if (k >= addKey(today(), -800)) holiday(k, n.trim()); } }
      return hit > 0;
    },
    long(rows, hi, title) {
      const h = rows[hi].map(String), g = (r, n) => col(h, n) < 0 ? '' : String(r[col(h, n)] ?? '').trim(), dt = (r, n) => col(h, n) < 0 ? '' : toDateKey(r[col(h, n)]);
      for (const [r, no] of rowsOf(rows, hi)) {
        where = `${title} ${no}行目`; const k = dt(r, '日付'), oid = g(r, 'メンバーID'), nm = g(r, 'メンバー'); if (!k) { warn(`日付が読めないので飛ばしました「${g(r, '日付')}」`); continue; }
        const tm = /^(.*?)班?の[既規]定$/.exec(nm), known = oid && (oid.startsWith('t-') ? getEnt('team', oid.slice(2)) || byId.has('team|' + oid.slice(2)) : getEnt('member', oid) || byId.has('member|' + oid)), tid = !known && tm && find('team', tm[1]);
        const o = known ? oid : tm ? tid && 't-' + tid : memberId(nm, g(r, '班')); if (!o) { warn(`「${nm}」が分からないので飛ばしました`); continue; }
        entry(o, k, g(r, '区分')); entry(o, k, g(r, '自由記述'), true); const av = parseAv(g(r, '連休の出社可否')); if (av) cell(o, k, { av }); const l = dt(r, '振出日'); if (l) cell(o, k, { link: l });
      }
      where = ''; return true;
    },
    settings(rows) {
      for (const r of rows.slice(1)) { let x; try { x = JSON.parse(r[3]); } catch { warn(`設定「${r[2]}」が読めません`); continue; } if (!FIELDS[r[0]] || r[0] === 'cell' || !/^[\w-]{1,64}$/.test(r[1])) continue; const patch = {}; for (const f in FIELDS[r[0]]) if (f in x) patch[f] = x[f]; add(r[0], r[1], { ...fixEnt(r[0], { ...FIELDS[r[0]], ...patch }), del: false }); if (x.name && r[0] !== 'config') remember(r[0], x.name, r[1]); if (r[0] === 'kind') aliases(x.alias, r[1]); info.other++; }
      return true;
    }
  };
  return P;
}
/* 表の種類を見出しから見分ける。戻り値 [取り込む順, 実行する関数] */
function classify(p, rows, title) {
  if ((rows[0] || []).join() === SETTINGS_HEAD.join()) return [0, () => p.settings(rows)];
  for (let hi = 0; hi < Math.min(6, rows.length); hi++) {
    const h = rows[hi].map(v => String(v).trim()), has = l => l.every(x => h.includes(x)), i = TABLES.findIndex(d => has(d.need));
    if (has(PLAN_HEAD.slice(0, 3))) return [92, () => p.plan(rows, hi, title)];
    if (i >= 0) return [i + 1, () => p.table(TABLES[i], rows, hi, title)];
    if (has(DUTYDAY_HEAD)) return [91, () => p.dutyday(rows, hi, title)];
    if (has(['日付', 'メンバー', '区分'])) return [81, () => p.long(rows, hi, title)];
  }
  return [80, () => p.matrix(rows, title) || p.holidays(rows)];
}
/* 複数のファイル・シートを、指される側（会社・班・区分・メンバー）から順にまとめて読む */
async function planFromFiles(files) {
  const p = importPlan(), tabs = [];
  for (const { name, buf } of files) { const base = name.replace(/\.[^.]+$/, ''); if (/\.xlsx$/i.test(name)) for (const s of await readXlsx(buf)) { if (s.rows.some(r => r.length) && !/^(読んでください|説明)/.test(s.name)) tabs.push([s.rows, s.name]); } else tabs.push([parseCsv(decodeText(buf)), base]); }
  for (const [title, [, run]] of tabs.map(([r, t]) => [t, classify(p, r, t)]).sort((a, b) => a[1][0] - b[1][0])) if (!run()) p.info.unread.push(title);
  return p;
}
const planFromFile = (name, buf) => planFromFiles([{ name, buf }]);

/* ---- 定期バックアップ（設定した端末だけが行う） ---- */
const BK_RE = /^calendar_backup_\d{8}_\d{6}$/;
async function writeBackup(dir, keep) {
  const name = 'calendar_backup_' + stamp(), d = await dir.getDirectoryHandle(name, { create: true });
  await writeText(d, 'calendar.csv', longCsv()); await writeText(d, 'settings.csv', settingsCsv()); await writeText(d, 'members.csv', membersCsv());
  const olds = []; for await (const [n, h] of dir.entries()) if (h.kind === 'directory' && BK_RE.test(n)) olds.push(n);
  for (const n of olds.sort().slice(0, Math.max(0, olds.length - Math.max(1, keep)))) await dir.removeEntry(n, { recursive: true }); // 消すのは、このアプリが作った名前のフォルダだけ
  return name;
}
