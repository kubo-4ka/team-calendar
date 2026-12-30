'use strict';
/* データの保持。1件ごとに CRDT の版情報 m を持つ（crdt.js）。
 * すべての変更は commit() を通す（元に戻す・この端末への保存・共有フォルダへの書き出しの対象になる） */
const TYPES = ['config', 'company', 'member', 'team', 'kind', 'rule', 'hrule', 'holiday', 'duty', 'dutyday', 'lh', 'sleave', 'plan', 'arule', 'ack', 'cell'];
/* 項目と初期値。共有フォルダから来た値の型が違う時は、この初期値に直す */
const FIELDS = {
  config: { name: '', fyStart: 4, annual: 10, lag: 1, furiDays: 30, lhLead: 20, slLead: 30, slPre: 60 },
  // own: 自社（プロパー）と同じ扱いにして、年次・特別休暇・大型連休の管理対象にする
  company: { name: '', order: 0, own: false },
  // team は最初の班。moves は班の変更の履歴で、'YYYY-MM-DD|班ID' の並び。company が空なら自社。disp は表に出す短い名前
  member: { name: '', disp: '', mgr: false, company: '', team: '', moves: [], order: 0, from: '', to: '', annual: '' },
  team: { name: '', order: 0 },
  // am/pm: office 出社 / tele テレワーク / away 不在 / base 既定どおり。work: 休日に入れたら振出とみなす。furi: out 振出 / comp 振休
  kind: { name: '', alias: '', order: 0, color: '', am: 'away', pm: 'away', work: false, furi: '', use: '', amount: 1 },
  rule: { target: '', from: '', to: '', type: 'daily', pat: [], order: 0 },
  // 毎年の休み。type: 決め方（logic.js の HR_TYPE）。wk: 第何（5 は最後）、wd: 曜日。nat: 国民の祝日か（振替の元になる）。from～to の間だけ表に出る
  hrule: { name: '', type: 'date', mon: 1, day: 1, wk: 1, wd: 1, nat: true, from: '', to: '9999-12-31', order: 0 },
  holiday: { date: '', name: '', work: false, note: '' }, // その日だけの追加・変更。hrule より優先
  duty: { name: '', order: 0, days: [], unit: 'occ', every: 1, members: [], from: '', to: '', lead: 7, office: false },
  dutyday: { member: '' },
  lh: { name: '', from: '', to: '', due: '' },
  // 特別休暇。取れる期間は毎年くり返す：fm月fd日～tm月td日（月が0なら年度の始め／終わり）。from～to は、この決まりが有効な間
  sleave: { name: '', target: 1, fm: 0, fd: 1, tm: 0, td: 31, from: '', to: '9999-12-31', order: 0 },
  plan: { target: '', m0: '', m1: '', m2: '', m3: '', m4: '', m5: '', m6: '', m7: '', m8: '', m9: '', m10: '', m11: '' },
  arule: { name: '', on: true, target: 'office', team: '', max: 1, unit: 'n', lead: 7, to: 'all', order: 0 },
  ack: { on: false, label: '', ver: '' },
  cell: { kind: '', text: '', av: '', link: '' }
};
const LWW = new Set(['order', 'ver']); // ack の ver（確認した時の中身の印）と、 並び順だけは、競合にせず新しい方を採る
const store = { dev: '', rev: 0, ents: {}, undo: [], redo: [], onChange: null, persist: null, dirty: new Set() };
const resetStore = () => { for (const t of TYPES) store.ents[t] = new Map(); store.undo = []; store.redo = []; store.dirty.clear(); store.rev++; };
resetStore();

const memo = (() => { let rev = -1, day = '', m = new Map(); return (k, fn) => { const d = today(); if (rev !== store.rev || day !== d) { rev = store.rev; day = d; m = new Map(); } if (!m.has(k)) m.set(k, fn()); return m.get(k); }; })();
const getEnt = (t, id) => { const e = store.ents[t].get(id); return e && !e.del ? e : null; };
const listEnt = t => memo('list:' + t, () => [...store.ents[t].values()].filter(e => !e.del).sort((a, b) => num(a.order) - num(b.order) || (a.id < b.id ? -1 : 1)));
const cfg = () => getEnt('config', 'config') || FIELDS.config;
/* カレンダーの1マス。id = 持ち主_日付（持ち主はメンバーID、班の行なら t-班ID） */
const cellId = (owner, key) => `${owner}_${key}`;
const cellOf = (owner, key) => store.ents.cell.get(cellId(owner, key)) || null;
const splitCell = id => { const i = id.lastIndexOf('_'); return { owner: id.slice(0, i), date: id.slice(i + 1) }; };
const fileOf = (t, id) => t === 'cell' ? 'cal:' + splitCell(id).date.slice(0, 7) : 'set';

function fixEnt(t, e) {
  for (const [f, d] of Object.entries(FIELDS[t])) {
    const v = e[f], ok = Array.isArray(d) ? Array.isArray(v) && v.every(x => typeof x !== 'object') : typeof d === 'number' || (f === 'annual' || t === 'plan') ? (typeof v === 'number' && Number.isFinite(v)) || v === d : typeof v === typeof d;
    if (!ok) e[f] = Array.isArray(d) ? [] : d;
  }
  if (e.color && !/^#[0-9a-f]{6}$/i.test(e.color)) e.color = '';
  return e;
}
/* x: { 項目: 候補 } を渡すと、その項目は競合中に戻す */
function writeEnt(t, id, patch, at = Date.now(), x = {}) {
  let e = store.ents[t].get(id);
  if (!e) { e = fixEnt(t, { id, m: CRDT.meta() }); store.ents[t].set(id, e); }
  const n = CRDT.write(e, Object.fromEntries(Object.entries(patch).filter(([f]) => !x[f])), { dev: store.dev, by: store.me || '', at });
  for (const f in x) { CRDT.reopen(e, f, x[f], store.dev); n.push(f); }
  if (n.length) { store.dirty.add(fileOf(t, id)); store.rev++; }
  return n.length ? e : null;
}
/* ops: [{t, id, patch, x}] をまとめて1つの操作として反映する */
function commit(ops, { undo = true, via = '入力' } = {}) { // via: 履歴に残す操作の名前。空なら履歴に残さない
  const back = [], fwd = [], touched = [], log = [];
  for (const { t, id, patch, x = {} } of ops) {
    const old = store.ents[t].get(id), isNew = !old && t !== 'cell', before = {}, cf = {}; // cf: この操作で解決される競合の候補
    const p = isNew || old?.del ? { ...patch, ...(patch.del === undefined && old?.del ? { del: false } : {}) } : patch;
    for (const f of new Set([...Object.keys(p), ...Object.keys(x)])) before[f] = old ? (old[f] ?? (f === 'del' ? false : FIELDS[t][f])) : FIELDS[t][f];
    for (const f in p) { const l = old?.m.x[f]; if (l && !x[f] && !LWW.has(f) && CRDT.distinct(l).length > 1) cf[f] = l; }
    const e = writeEnt(t, id, p, undefined, x); if (!e) continue;
    touched.push([t, e]); log.push({ t, e, isNew, before, p, cf, x });
    back.push({ t, id, patch: isNew ? { del: true } : before, x: cf }); fwd.push({ t, id, patch: isNew ? { ...p, del: false } : p, x });
  }
  if (!touched.length) return 0;
  if (undo) { store.undo.push({ back: back.reverse(), fwd }); if (store.undo.length > 200) store.undo.shift(); store.redo = []; }
  if (via) hist.record(log, via);
  store.persist?.(touched); store.onChange?.(true);
  return touched.length;
}
function undoRedo(redo) {
  const u = (redo ? store.redo : store.undo).pop(); if (!u) return false;
  (redo ? store.undo : store.redo).push(u);
  commit(redo ? u.fwd : u.back, { undo: false, via: redo ? 'やり直し' : '元に戻す' });
  return true;
}
/* 共有フォルダから読んだ1件を取り込む。変化があれば true */
function mergeEnt(t, e) {
  if (!TYPES.includes(t) || !CRDT.valid(e) || (t === 'cell' && !isKey(splitCell(e.id).date))) return false;
  const old = store.ents[t].get(e.id), out = fixEnt(t, old ? CRDT.merge(old, e) : e);
  if (old && CRDT.same(old, out)) return false;
  store.ents[t].set(e.id, out); store.rev++;
  store.persist?.([[t, out]]);
  return true;
}
const listConflicts = () => memo('conf', () => TYPES.flatMap(t => [...store.ents[t].values()].filter(e => !e.del || CRDT.conflictFields(e).includes('del')).flatMap(e => CRDT.conflictFields(e, LWW).map(f => ({ t, e, f, cand: CRDT.distinct(e.m.x[f]) })))));

/* ---- 新しいチームの初期設定。ID固定なので、2人が同時に始めても二重にならない ---- */
const KIND_SEED = [
  ['office', '出社', '', '#e2f0d9', 'office', 'office', true], ['tele', 'テレ', 'テレワーク,在宅', '#ddebf7', 'tele', 'tele', true],
  ['annual', '年次', '年休,有休,年次休暇', '#ffd9b3', 'away', 'away', false, '', 'annual', 1], ['am', 'AM半休', 'AM休,午前半休', '#ffe9b8', 'away', 'base', false, '', 'annual', .5], ['pm', 'PM半休', 'PM休,午後半休', '#ffe9b8', 'base', 'away', false, '', 'annual', .5],
  ['summer', '夏季休暇', '夏休', '#ffcfd8', 'away', 'away', false, '', 'summer', 1],
  ['furide', '振出', '振替出勤', '#c9e7c1', 'office', 'office', true, 'out'], ['furikyu', '振休', '振替休日,代休', '#e4d7f0', 'away', 'away', false, 'comp'],
  ['training', '研修', '', '#fff2cc', 'away', 'away', true], ['trip', '出張', '', '#fce4d6', 'away', 'away', true], ['night', '夜勤', '', '#d0cee2', 'away', 'away', true], ['absence', '欠勤', '', '#e0e0e0', 'away', 'away', false]
];
/* 祝日のルール（2026年12月時点の祝日法）。開始日は、今の名前と日付になった日 */
const HRULE_SEED = [
  ['h0101', '元日', '1948-07-20', { mon: 1, day: 1 }], ['h01m2', '成人の日', '2000-01-01', { type: 'nth', mon: 1, wk: 2 }], ['h0211', '建国記念の日', '1966-12-09', { mon: 2, day: 11 }], ['h0223', '天皇誕生日', '2019-05-01', { mon: 2, day: 23 }],
  ['hspring', '春分の日', '1948-07-20', { type: 'spring' }], ['h0429', '昭和の日', '2007-01-01', { mon: 4, day: 29 }], ['h0503', '憲法記念日', '1948-07-20', { mon: 5, day: 3 }], ['h0504', 'みどりの日', '2007-01-01', { mon: 5, day: 4 }], ['h0505', 'こどもの日', '1948-07-20', { mon: 5, day: 5 }],
  ['h07m3', '海の日', '2003-01-01', { type: 'nth', mon: 7, wk: 3 }], ['h0811', '山の日', '2016-01-01', { mon: 8, day: 11 }], ['h09m3', '敬老の日', '2003-01-01', { type: 'nth', mon: 9, wk: 3 }], ['hautumn', '秋分の日', '1948-07-20', { type: 'autumn' }],
  ['h10m2', 'スポーツの日', '2020-01-01', { type: 'nth', mon: 10, wk: 2 }], ['h1103', '文化の日', '1948-07-20', { mon: 11, day: 3 }], ['h1123', '勤労感謝の日', '1948-07-20', { mon: 11, day: 23 }],
  ['hsub', '振替休日', '2007-01-01', { type: 'sub' }], ['hbetween', '国民の休日', '1985-12-27', { type: 'between' }],
  ...[[12, 30], [12, 31], [1, 2], [1, 3]].map(([mon, day]) => [`c${pad(mon)}${pad(day)}`, '年末年始休業', '2000-01-01', { mon, day, nat: false }])
];
const hruleSeed = () => HRULE_SEED.map(([id, name, from, x], i) => ({ t: 'hrule', id, patch: { ...FIELDS.hrule, name, from, ...x, order: i + 1 } }));
function seedOps() {
  const ops = [{ t: 'config', id: 'config', patch: { ...FIELDS.config } }];
  KIND_SEED.forEach(([id, name, alias, color, am, pm, work, furi = '', use = '', amount = 1], i) => ops.push({ t: 'kind', id, patch: { name, alias, color, am, pm, work, furi, use, amount, order: i + 1 } }));
  ops.push({ t: 'sleave', id: 'summer', patch: { ...FIELDS.sleave, name: '夏季休暇', target: 3, order: 1 } });
  ops.push(...hruleSeed());
  [['a1', '出社する人が少ない', 'office', 1, 'n'], ['a2', '管理職が不在', 'mgrWork', 0, 'n'], ['a3', '体制が薄い（在席が少ない）', 'work', 50, '%']].forEach(([id, name, target, max, unit], i) => ops.push({ t: 'arule', id, patch: { ...FIELDS.arule, name, target, max, unit, order: i + 1 } }));
  return ops;
}

/* ---- この端末への保存（IndexedDB） ---- */
const idb = {
  db: null,
  open: name => new Promise((ok, ng) => { const r = indexedDB.open(name, 1); r.onupgradeneeded = () => { r.result.createObjectStore('kv'); r.result.createObjectStore('ents'); }; r.onsuccess = () => { idb.db = r.result; ok(); }; r.onerror = () => ng(r.error); }),
  tx: (s, mode, fn) => new Promise((ok, ng) => { const tx = idb.db.transaction(s, mode), out = fn(tx.objectStore(s)); tx.oncomplete = () => ok(out?.result); tx.onerror = tx.onabort = () => ng(tx.error); }),
  get: k => idb.tx('kv', 'readonly', o => o.get(k)), set: (k, v) => idb.tx('kv', 'readwrite', o => o.put(v, k)), del: k => idb.tx('kv', 'readwrite', o => o.delete(k)),
  putEnts: l => idb.tx('ents', 'readwrite', o => { for (const [t, e] of l) o.put({ t, e }, t + '|' + e.id); }), allEnts: () => idb.tx('ents', 'readonly', o => o.getAll()), clearEnts: () => idb.tx('ents', 'readwrite', o => { o.clear(); })
};
