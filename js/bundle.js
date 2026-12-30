'use strict';
/* 一式の書き出し・取り込み。1シート＝1種類の表で、ほかの表のものは名前で指す（人が読めて、手でも直せる形）
 * 表の定義はここだけにあり、書き出しと取り込みの両方で使う */
const PLACES = { office: '出社', tele: 'テレ', away: '不在', base: '既定どおり' };
const T = { // 値の種類ごとの [書き出し, 読み取り]
  s: [v => v, x => x], b: [v => v ? '○' : '', x => /^(○|〇|1|true|yes|はい|有)$/i.test(x)], d: [v => isKey(v) ? { d: v } : '', (x, c, raw) => x ? toDateKey(raw) || c.warn(`日付として読めません「${x}」`) : ''],
  n: [v => v, (x, c, raw, f) => x === '' ? f : Number.isFinite(+x) ? +x : c.warn(`数字として読めません「${x}」`)], days: [v => v.map(d => WD[d]).join(''), x => [...x].map(w => WD.indexOf(w)).filter(i => i >= 0).sort()],
  team: [v => teamName(v), (x, c) => c.team(x)], co: [v => companyName(v), (x, c) => c.company(x)],
  mv: [v => v.map(x => x.split('|')).map(([k, t]) => `${k}→${teamName(t) || 'なし'}`).join('、'), (x, c) => x.split(/[、,]/).filter(s => s.trim()).map(s => { const [k, t] = s.split(/→|->/), d = toDateKey(k); return d ? `${d}|${/^(なし)?$/.test((t || '').trim()) ? '' : c.team(t)}` : c.warn(`班変更の形式が違います「${s}」`); }).filter(Boolean)],
  use: [v => v === 'annual' ? '年次' : getEnt('sleave', v)?.name || '', (x, c) => !x ? '' : cmpKey(x) === '年次' ? 'annual' : c.find('sleave', x) || c.warn(`特別休暇「${x}」がありません`)],
  grp: [v => v === '' ? '全体' : v === 'own' ? 'プロパー' : v.startsWith('c-') ? '会社:' + companyName(v.slice(2)) : '班:' + teamName(v), (x, c) => c.group(x)],
  tgt: [v => v.startsWith('t-') ? '班:' + teamName(v.slice(2)) : v.startsWith('c-') ? '会社:' + companyName(v.slice(2)) : '人:' + memberName(v), (x, c) => { const g = c.group(x, true); return g && !g.startsWith('m:') && !g.startsWith('c-') ? 't-' + g : g?.startsWith('m:') ? g.slice(2) : g; }],
  pat: [(v, e) => { const l = v.map(k => kindOf(k)?.name || '－'); if (e.type !== 'weekly') return l.join('・'); const w = []; for (let i = 0; i < l.length; i += 7) w.push(l.slice(i, i + 7).join('・')); return w.join(' / '); }, (x, c) => x.split(/[・→\/]/).map(s => s.trim()).filter(Boolean).map(s => /^[－\-―]$/.test(s) ? '' : c.find('kind', s) || c.warn(`区分「${s}」がありません`) || '')],
  mem: [v => memberName(v), (x, c) => c.ref(x)], mems: [v => v.map(memberName).join('→'), (x, c) => x.split(/→|->|、|,/).filter(s => s.trim()).map(s => c.ref(s)).filter(Boolean)]
};
/* 祝日のルールで、決め方に関係のない項目は空で書き出す。日付は 9999-12-31 や 2000年より前も読む */
const HU = (f, [w, r]) => [(v, e) => e.type && !HR_USE[f].includes(e.type) ? '' : w(v, e), (x, ...a) => x === '' ? undefined : r(x, ...a)];
const HD = [T.d[0], (x, c, raw) => typeof raw === 'number' && raw >= 10000 && raw <= 2958465 ? utcKey(Date.UTC(1899, 11, 30) + Math.floor(raw) * 864e5) : T.d[1](x, c, raw)];
/* 特別休暇の期間。月が空なら、年度の始め／終わり */
const MZ = [v => v || '', (x, c) => x === '' ? 0 : +x >= 1 && +x <= 12 ? Math.floor(+x) : c.warn(`月が読めません「${x}」`)], DZ = f => [(v, e) => e.name !== undefined && !e[f] ? '' : v, (x, c) => x === '' ? undefined : +x >= 1 && +x <= 31 ? Math.floor(+x) : c.warn(`日が読めません「${x}」`)];
const WK = [v => v === 5 ? '最後' : v, (x, c) => x === '' ? 1 : /最後|最終/.test(x) ? 5 : /[1-5]/.test(x.normalize('NFKC')) ? +/[1-5]/.exec(x.normalize('NFKC'))[0] : c.warn(`第何週かが読めません「${x}」`)], WDAY = [v => WD[v], (x, c) => x === '' ? 1 : WD.includes(x[0]) ? WD.indexOf(x[0]) : c.warn(`曜日が読めません「${x}」`)];
const E = o => [v => o[v] ?? '', (x, c) => { const k = Object.keys(o).find(k => cmpKey(o[k]) === cmpKey(x)); return k ?? c.warn(`「${x}」は選べません（${Object.values(o).filter(Boolean).join('・')}）`); }];
/* need: この見出しがそろっていれば、この種類の表とみなす。並びは取り込む順（指される側が先） */
const TABLES = [
  { t: 'config', sheet: 'チーム設定', need: ['チーム名', '年度の始まり'], cols: [['チーム名', 'name', T.s], ['年度の始まり', 'fyStart', T.n], ['年次の目標', 'annual', T.n], ['年次の遅れの通知（日）', 'lag', T.n], ['振休の期限（日）', 'furiDays', T.n], ['連休の通知（日前）', 'lhLead', T.n], ['特別休暇の通知（日前）', 'slLead', T.n], ['特別休暇の予定を促す（期間の日前）', 'slPre', T.n]] },
  { t: 'company', sheet: '会社', need: ['会社名'], cols: [['会社名', 'name', T.s], ['自社と同じ管理', 'own', T.b], ['表示順', 'order', T.n]] },
  { t: 'team', sheet: '班', need: ['班名'], cols: [['班名', 'name', T.s], ['表示順', 'order', T.n]] },
  { t: 'sleave', sheet: '特別休暇', need: ['特別休暇名'], cols: [['特別休暇名', 'name', T.s], ['既定日数', 'target', T.n], ['期間の始まり（月）', 'fm', MZ], ['期間の始まり（日）', 'fd', DZ('fm')], ['期間の終わり（月）', 'tm', MZ], ['期間の終わり（日）', 'td', DZ('tm')], ['開始日', 'from', HD], ['終了日', 'to', HD], ['表示順', 'order', T.n]] },
  { t: 'kind', sheet: '区分', need: ['区分名', '午前', '午後'], cols: [['区分名', 'name', T.s], ['別名', 'alias', T.s], ['色', 'color', T.s], ['午前', 'am', E(PLACES)], ['午後', 'pm', E(PLACES)], ['休日出勤', 'work', T.b], ['振替', 'furi', E({ '': '', out: '振出', comp: '振休' })], ['消化する休暇', 'use', T.use], ['日数', 'amount', T.n], ['表示順', 'order', T.n]] },
  { t: 'member', sheet: 'メンバー', need: ['名前', '在籍開始'], cols: [['名前', 'name', T.s], ['表示名', 'disp', T.s], ['会社', 'company', T.co], ['班', 'team', T.team], ['班変更', 'moves', T.mv], ['管理職', 'mgr', T.b], ['在籍開始', 'from', T.d], ['在籍終了', 'to', T.d], ['年次目標', 'annual', T.n], ['表示順', 'order', T.n]] },
  { t: 'hrule', sheet: '祝日のルール', need: ['祝日名', '決め方'], cols: [['祝日名', 'name', T.s], ['決め方', 'type', E(HR_TYPE)], ['月', 'mon', HU('mon', T.n)], ['日', 'day', HU('day', T.n)], ['第何', 'wk', HU('wk', WK)], ['曜日', 'wd', HU('wd', WDAY)], ['開始日', 'from', HD], ['終了日', 'to', HD], ['国民の祝日', 'nat', T.b], ['表示順', 'order', T.n]] },
  { t: 'holiday', sheet: '休業日', need: ['名称', '日付', '勤務日にする'], cols: [['日付', 'date', T.d], ['名称', 'name', T.s], ['勤務日にする', 'work', T.b], ['備考', 'note', T.s]] },
  { t: 'rule', sheet: '出社ルール', need: ['対象', '方式', '並び'], cols: [['対象', 'target', T.tgt], ['開始日', 'from', T.d], ['終了日', 'to', T.d], ['方式', 'type', E({ daily: '勤務日ごと', weekly: '週パターン' })], ['並び', 'pat', T.pat], ['表示順', 'order', T.n]] },
  { t: 'arule', sheet: '通知の条件', need: ['通知の文', '数える対象'], cols: [['通知の文', 'name', T.s], ['有効', 'on', T.b], ['数える対象', 'target', E(TARGETS)], ['範囲', 'team', T.grp], ['これ以下', 'max', T.n], ['単位', 'unit', E({ n: '人', '%': '%' })], ['何営業日前から', 'lead', T.n], ['通知先', 'to', E({ all: '全員', mgr: '管理職' })], ['表示順', 'order', T.n]] },
  { t: 'lh', sheet: '大型連休', need: ['連休名'], cols: [['連休名', 'name', T.s], ['始まり', 'from', T.d], ['終わり', 'to', T.d], ['回答期限', 'due', T.d]] },
  { t: 'duty', sheet: '当番', need: ['当番名', '交代', '順番'], cols: [['当番名', 'name', T.s], ['曜日', 'days', T.days], ['何週ごと', 'every', T.n], ['交代', 'unit', E({ occ: '当番の日ごと', week: '週ごと', month: '月ごと' })], ['順番', 'members', T.mems], ['開始日', 'from', T.d], ['終了日', 'to', T.d], ['出社が必要', 'office', T.b], ['通知（営業日前）', 'lead', T.n], ['表示順', 'order', T.n]] }
];
const DUTYDAY_HEAD = ['日付', '当番名', '担当'], PLAN_HEAD = ['メンバー', '年度', '目標', ...Array.from({ length: 12 }, (_, i) => `${i + 1}か月目`)];

const tableRows = d => [['ID', ...d.cols.map(c => c[0])], ...listEnt(d.t).map(e => [e.id, ...d.cols.map(([, f, c]) => c[0](e[f], e))])];
/* plans: 予定も入れるか。入れないものは「名簿と設定」（移行の準備や、メンバーをまとめて直す時に使う） */
function bundleSheets(plans = true) {
  const out = [{ name: '読んでください', rows: [[plans ? '休暇等カレンダー　一式データ' : '休暇等カレンダー　名簿と設定（予定は入っていません）'], ...(plans ? [] : [['■ メンバーをまとめて登録・修正する時は、「メンバー」シートだけを直せば大丈夫です。'], ['　名前：「加藤 友三郎」のように、苗字と名前の間を空ける　／　表示名：表に出す短い名前（例：加藤(友)）。空でもよい'], ['　会社：協力会社の人だけ、会社名を書く（自社は空）。新しい会社・班は、自動で登録される　／　管理職：○'], ['　在籍開始・在籍終了：空でもよい（見出しの列は消さないでください）']]), ['このファイルを「データ」タブの「取り込み」で選ぶと、全部の表をまとめて取り込みます。'], ['表どうしは名前でつながっています。名前を直す時は、ほかのシートの同じ名前も直してください。'], ['■ 今お使いのカレンダーや名簿からの変換には、生成AIを活用してみてください。'], ['　このファイル（見本）と今のファイルを渡して「見本と同じシート名・見出し・書き方に直して」と頼むと、手作業を減らせます。'], ['　渡す前に、氏名などの個人情報を入れてよいか、社内のルールを確かめてください。変換した結果は、取り込みの確認画面でも件数と読めない行を確かめられます。'], ['行を消しても、取り込み先のデータは消えません（追加と上書きだけをします）。'], ['ID列は、同じ人・同じ設定かどうかを見分けるためのものです。新しい行では空のままにしてください。']], plain: true }];
  for (const d of TABLES) out.push({ name: d.sheet, rows: tableRows(d) });
  const dd = [...store.ents.dutyday.values()].filter(e => !e.del && e.member).map(e => ({ ...splitCell(e.id), e })).filter(x => getEnt('duty', x.owner) && isKey(x.date)).sort((a, b) => a.date < b.date ? -1 : 1);
  out.push({ name: '当番の変更', rows: [DUTYDAY_HEAD, ...dd.map(x => [{ d: x.date }, getEnt('duty', x.owner).name, x.e.member === '-' ? 'なし' : memberName(x.e.member)])] });
  out.push({ name: '年次計画', rows: [PLAN_HEAD, ...listEnt('plan').map(p => { const i = p.id.lastIndexOf('-'); return [memberName(p.id.slice(0, i)), +p.id.slice(i + 1), p.target, ...Array.from({ length: 12 }, (_, n) => p['m' + n])]; }).filter(r => r[0])] });
  if (plans) out.push({ name: '予定', rows: longRows().map((r, i) => i ? [{ d: r[0] }, ...r.slice(1, 7), isKey(r[7]) ? { d: r[7] } : ''] : r) });
  return out;
}

/* ---- xlsx の書き出し（値と最低限の書式だけ） ---- */
const crc32 = (() => { const t = Array.from({ length: 256 }, (_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1; return n >>> 0; }); return b => { let c = ~0; for (const x of b) c = t[(c ^ x) & 255] ^ (c >>> 8); return ~c >>> 0; }; })();
function zipStore(files) {
  const enc = new TextEncoder(), parts = [], dir = []; let at = 0;
  const hdr = (sig, n, name, data, crc, extra) => { const h = new DataView(new ArrayBuffer(n)); h.setUint32(0, sig, true); extra(h); return [new Uint8Array(h.buffer), name]; };
  for (const [n, text] of files) {
    const name = enc.encode(n), data = enc.encode(text), crc = crc32(data);
    const set = (h, o) => { h.setUint16(o, 20, true); h.setUint16(o + 2, 0x800, true); h.setUint16(o + 8, 0x5821, true); h.setUint32(o + 10, crc, true); h.setUint32(o + 14, data.length, true); h.setUint32(o + 18, data.length, true); h.setUint16(o + 22, name.length, true); };
    parts.push(...hdr(0x04034b50, 30, name, data, crc, h => set(h, 4)), data); dir.push(...hdr(0x02014b50, 46, name, data, crc, h => { h.setUint16(4, 20, true); set(h, 6); h.setUint32(42, at, true); })); at += 30 + name.length + data.length;
  }
  const size = dir.reduce((s, x) => s + x.length, 0), e = new DataView(new ArrayBuffer(22)); e.setUint32(0, 0x06054b50, true); e.setUint16(8, files.length, true); e.setUint16(10, files.length, true); e.setUint32(12, size, true); e.setUint32(16, at, true);
  const all = [...parts, ...dir, new Uint8Array(e.buffer)], out = new Uint8Array(all.reduce((s, x) => s + x.length, 0)); let p = 0; for (const x of all) { out.set(x, p); p += x.length; } return out;
}
const colLetters = i => { let s = ''; for (i++; i; i = Math.floor((i - 1) / 26)) s = String.fromCharCode(65 + (i - 1) % 26) + s; return s; };
function writeXlsx(sheets) {
  const x = s => String(s).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g, '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])), H = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n', M = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main', R = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships', P = 'http://schemas.openxmlformats.org/package/2006/';
  const wid = v => [...String(v?.d ? '2026-01-01' : v ?? '')].reduce((n, c) => n + (c.charCodeAt(0) > 255 ? 2 : 1), 2);
  const cell = (v, r, c, head) => { const ref = colLetters(c) + (r + 1); if (v === '' || v == null) return ''; if (v.d) return `<c r="${ref}" s="1"><v>${Math.round(utcOf(v.d) / 864e5) + 25569}</v></c>`; if (typeof v === 'number') return `<c r="${ref}"><v>${v}</v></c>`; return `<c r="${ref}" t="inlineStr"${head ? ' s="2"' : ''}><is><t xml:space="preserve">${x(v)}</t></is></c>`; };
  const sheet = s => { const n = Math.max(1, ...s.rows.map(r => r.length)), w = Array.from({ length: n }, (_, c) => s.widths?.[c] || (s.plain ? 90 : Math.min(44, Math.max(6, ...s.rows.slice(0, 300).map(r => wid(r[c])))))), f = s.freeze || [1, 0]; return `${H}<worksheet xmlns="${M}"><sheetViews><sheetView workbookViewId="0">${s.plain ? '' : `<pane${f[1] ? ` xSplit="${f[1]}"` : ''} ySplit="${f[0]}" topLeftCell="${colLetters(f[1])}${f[0] + 1}" activePane="${f[1] ? 'bottomRight' : 'bottomLeft'}" state="frozen"/>`}</sheetView></sheetViews><cols>${w.map((v, i) => `<col min="${i + 1}" max="${i + 1}" width="${v}" customWidth="1"/>`).join('')}</cols><sheetData>${s.rows.map((r, i) => `<row r="${i + 1}">${r.map((v, c) => cell(v, i, c, !s.plain && i < f[0])).join('')}</row>`).join('')}</sheetData></worksheet>`; };
  return zipStore([
    ['[Content_Types].xml', `${H}<Types xmlns="${P}content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>${sheets.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join('')}</Types>`],
    ['_rels/.rels', `${H}<Relationships xmlns="${P}relationships"><Relationship Id="rId1" Type="${R}/officeDocument" Target="xl/workbook.xml"/></Relationships>`],
    ['xl/workbook.xml', `${H}<workbook xmlns="${M}" xmlns:r="${R}"><sheets>${sheets.map((s, i) => `<sheet name="${x(s.name)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('')}</sheets></workbook>`],
    ['xl/_rels/workbook.xml.rels', `${H}<Relationships xmlns="${P}relationships">${sheets.map((_, i) => `<Relationship Id="rId${i + 1}" Type="${R}/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join('')}<Relationship Id="rId${sheets.length + 1}" Type="${R}/styles" Target="styles.xml"/></Relationships>`],
    ['xl/styles.xml', `${H}<styleSheet xmlns="${M}"><fonts count="2"><font><sz val="11"/><name val="Yu Gothic"/></font><font><b/><sz val="11"/><name val="Yu Gothic"/></font></fonts><fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FFE2EFDA"/></patternFill></fill></fills><borders count="1"><border/></borders><cellStyleXfs count="1"><xf/></cellStyleXfs><cellXfs count="3"><xf xfId="0"/><xf numFmtId="14" xfId="0" applyNumberFormat="1"/><xf fontId="1" fillId="2" xfId="0" applyFont="1" applyFill="1"/></cellXfs></styleSheet>`],
    ...sheets.map((s, i) => [`xl/worksheets/sheet${i + 1}.xml`, sheet(s)])
  ]);
}
