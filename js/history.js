'use strict';
/* 編集の履歴。commit() のたびに「誰が・いつ・何を・何から何へ」を追記する
 * 共有フォルダには data/history/YYYY-MM_<端末ID>.csv として、自分の端末の分だけを書く（月は、変更した月） */
const HIST_HEAD = ['日時', '変更した人', '種類', '対象', '項目', '変更前', '変更後', '操作', '管理情報（編集しないでください）'];
const X_TABLE = { cell: ['予定', { kind: '区分', text: '自由記述', av: '連休の出社可否', link: '振出日' }], dutyday: ['当番の割り当て', { member: '担当' }], plan: ['年次の計画', { target: '目標', ...Object.fromEntries(Array.from({ length: 12 }, (_, i) => ['m' + i, `${i + 1}か月目`])) }], ack: ['通知の確認', { on: '全員の通知を止める' }] };
const typeLabel = t => X_TABLE[t]?.[0] || TABLES.find(d => d.t === t)?.sheet || t;
const colOf = (t, f) => TABLES.find(d => d.t === t)?.cols.find(c => c[1] === f);
const fieldLabel = (t, f) => f === 'del' ? '削除' : X_TABLE[t]?.[1][f] || colOf(t, f)?.[0] || f;
function valueLabel(t, f, v, e = {}) {
  if (v === '' || v == null) return ''; if (t === 'cell') return f === 'kind' ? store.ents.kind.get(v)?.name || '' : f === 'av' ? AV[v] || '' : String(v);
  if (t === 'dutyday') return v === '-' ? 'なし' : memberName(v); const c = colOf(t, f), x = c ? c[2][0](v, e) : v; return typeof x === 'boolean' ? x ? '○' : '' : String(x?.d || x);
}
function targetLabel(t, e) {
  if (t === 'cell') { const s = splitCell(e.id); return `${ownerName(s.owner)} ${s.date}`; } if (t === 'dutyday') { const s = splitCell(e.id); return `${store.ents.duty.get(s.owner)?.name || ''} ${s.date}`; }
  if (t === 'plan') { const i = e.id.lastIndexOf('-'); return `${memberName(e.id.slice(0, i))} ${e.id.slice(i + 1)}年度`; } return t === 'config' ? 'チーム設定' : t === 'rule' ? valueLabel('rule', 'target', e.target) || '（対象なし）' : e.name || e.label || '';
}
const candLabel = (t, f, v, e) => f === 'del' ? v ? '削除する' : '残す' : valueLabel(t, f, v, e) || (v === true ? 'はい' : v === false ? 'いいえ' : '（空欄）');
/* 履歴に残した競合の候補を読む。形が違えば無視する */
function confOf(t, s) {
  try { const c = JSON.parse(s); return TYPES.includes(t) && (c.f === 'del' || Object.hasOwn(FIELDS[t], c.f)) && Array.isArray(c.c) && c.c.length > 1 && c.c.every(o => o && 'v' in o && Number.isFinite(o.at)) ? { f: c.f, v: c.v, c: c.c.map(o => ({ v: o.v, by: String(o.by || ''), at: o.at })) } : null; } catch { return null; }
}
const isConf = (t, id, f) => { const e = store.ents[t].get(id); return !!e && CRDT.conflictFields(e).includes(f); };
/* 競合の解決を取り消せるか。'' なら取り消せる。それ以外は、できない理由 */
function whyNotUndo({ t, id, c }) {
  const e = store.ents[t].get(id); if (!e || (e.del && c.f !== 'del')) return '削除済み'; if (isConf(t, id, c.f)) return '競合中';
  return CRDT.same(c.f === 'del' ? !!e.del : e[c.f], c.f === 'del' ? !!c.v : c.v) ? '' : 'その後に変更あり';
}
const undoConf = r => whyNotUndo(r) ? 0 : commit([{ t: r.t, id: r.id, patch: {}, x: { [r.c.f]: r.c.c } }], { via: '競合の取り消し' });
const monthOf = at => keyOf(new Date(at)).slice(0, 7);

const hist = {
  own: new Map(), sig: new Map(), q: Promise.resolve(), view: { ym: '', rows: null }, done: null,
  io: (() => { const m = new Map(); return { get: async k => m.get(k), set: async (k, v) => { m.set(k, v); }, del: async k => { m.delete(k); } }; })(), // 画面では IndexedDB に替える
  /* rows: commit() が実際に変えたもの [{t, e, isNew, before, p, cf, x}]。競合を解決した時は、取り消せるように候補も残す（c） */
  record(rows, via) {
    const at = Date.now(), who = { at, by: store.me || '', byName: memberName(store.me) }, l = [];
    for (const { t, e, isNew, before, p, cf = {}, x: re = {} } of rows) {
      const x = { ...who, t, id: e.id, w: targetLabel(t, e), v: via };
      if (isNew && !X_TABLE[t]) { l.push({ ...x, f: '（追加）', b: '', a: Object.keys(p).filter(f => f !== 'order' && f !== 'del' && !CRDT.same(p[f], FIELDS[t][f])).map(f => `${fieldLabel(t, f)}：${valueLabel(t, f, p[f], e)}`).join('、') }); continue; }
      for (const f in re) l.push({ ...x, f: fieldLabel(t, f), b: candLabel(t, f, before[f], e), a: '（競合に戻す）' });
      for (const f in p) {
        if (re[f]) continue;
        if (cf[f]) { const c = CRDT.distinct(cf[f]).map(({ v, by, at }) => ({ v, by, at })); l.push({ ...x, f: fieldLabel(t, f), b: c.map(o => candLabel(t, f, o.v, e)).join(' ⇔ '), a: candLabel(t, f, p[f], e), c: { f, v: p[f], c } }); continue; }
        if (LWW.has(f) || CRDT.same(before[f], p[f]) || (f === 'del' && !before.del && !p.del)) continue; l.push(f === 'del' ? { ...x, f: p.del ? '（削除）' : '（復元）', b: '', a: '' } : { ...x, f: fieldLabel(t, f), b: valueLabel(t, f, before[f], e), a: valueLabel(t, f, p[f], e) });
      }
    }
    if (l.length) this.add(l);
  },
  add(l) {
    const ym = monthOf(l[0].at); store.dirty.add('log:' + ym);
    this.q = this.q.then(async () => { const a = await this.mine(ym); a.push(...l); await this.io.set('log:' + ym, a); const ms = await this.io.get('logMonths') || []; if (!ms.includes(ym)) await this.io.set('logMonths', [...ms, ym]); }).catch(e => console.warn('履歴を保存できません', e));
  },
  async mine(ym) { if (!this.own.has(ym)) this.own.set(ym, await this.io.get('log:' + ym) || []); return this.own.get(ym); },
  toCsv: l => toCsv([HIST_HEAD, ...l.map(x => [`${keyOf(new Date(x.at))} ${fmtAt(x.at).split(' ')[1]}`, x.byName, typeLabel(x.t), x.w, x.f, x.b, x.a, x.v, `${x.at}|${x.by}|${x.t}|${x.id}${x.c ? '|' + JSON.stringify(x.c) : ''}`])]),
  parse(text) { const u = s => /^'[=+\-@\t]/.test(s) ? s.slice(1) : s; return parseDelimited(text).slice(1).flatMap(r => { const [at, by, t, id, ...z] = String(r[8] || '').split('|'), c = z.length ? confOf(t, z.join('|')) : null; return Number.isFinite(+at) && id ? [{ at: +at, by, byName: r[1], t, id, w: u(r[3]), f: u(r[4]), b: u(r[5]), a: u(r[6]), v: r[7], ...(c ? { c } : {}) }] : []; }); },
  async csv(ym) { await this.q; return this.toCsv(await this.mine(ym)); },
  /* 全員分を新しい順に。ym が空なら全期間 */
  async read(ym = '') {
    await this.q; const out = []; for (const m of await this.io.get('logMonths') || []) if (!ym || m === ym) out.push(...await this.mine(m));
    if (sync.dir && await sync.permitted(false)) try {
      const jobs = []; for await (const [name, h] of (await subDir(sync.dir, 'data/history', false)).entries()) if (h.kind === 'file' && /^\d{4}-\d{2}_.+\.csv$/.test(name) && (!ym || name.startsWith(ym)) && !name.endsWith('_' + store.dev + '.csv')) jobs.push([name, h]);
      for (const [name, h] of jobs) { const f = await h.getFile(), sig = f.lastModified + ':' + f.size; let c = this.sig.get(name); if (c?.sig !== sig) { c = { sig, rows: this.parse(await f.text()) }; this.sig.set(name, c); } out.push(...c.rows); }
    } catch (e) { if (!NOTFOUND(e)) throw e; }
    return out.map((x, i) => [x, i]).sort((a, b) => b[0].at - a[0].at || b[1] - a[1]).map(x => x[0]);
  },
  /* 競合を解決した記録。直近3か月分を新しい順に */
  async solved() { const m = today().slice(0, 7), out = []; for (const d of [0, -1, -2]) out.push(...(await this.read(addMonths(m, d))).filter(x => x.c)); return out; },
  async markAll() { for (const m of await this.io.get('logMonths') || []) store.dirty.add('log:' + m); },
  async clear() { await this.q; for (const m of await this.io.get('logMonths') || []) await this.io.del('log:' + m); await this.io.del('logMonths'); this.own.clear(); this.sig.clear(); this.done = null; this.view = { ym: '', rows: null }; }
};
