'use strict';
/* 共有フォルダとの同期
 *
 *   <共有フォルダ>/
 *     calendar_for_web.csv                  チームの目印（別チームのフォルダとの取り違え防止）
 *     data/calendar/YYYY-MM_<端末ID>.csv    その端末が書き換えた予定（月ごと）
 *     data/settings/<端末ID>.csv            その端末が書き換えた設定・メンバー・当番など
 *     data/history/YYYY-MM_<端末ID>.csv     その端末で行った変更の履歴（history.js）
 *     view/休暇等_YYYY-MM.csv               全員分をまとめた閲覧用（Excelで見るだけ。アプリは読まない）
 *
 * 各端末は自分の端末IDのファイルだけを書き、他の端末のファイルは読むだけ。
 * 同じファイルに2台が書かないので、上書きで人の入力が消えることがない。
 */
const MARKER = 'calendar_for_web.csv', APP_ID = 'team-calendar';
const CAL_HEAD = ['日付', 'メンバー', '区分', '自由記述', '連休の出社可否', '振出日', '管理情報（編集しないでください）'];
const SET_HEAD = ['種別', '名前', '管理情報（編集しないでください）'];
const NOTFOUND = e => e?.name === 'NotFoundError';

async function writeText(dir, name, text) {
  const h = await dir.getFileHandle(name, { create: true }), w = await h.createWritable(); // 閉じるまで本体は変わらない
  try { await w.write(text); await w.close(); } catch (e) { try { await w.abort(); } catch { /* 中断済み */ } throw e; }
}
const subDir = async (dir, path, create) => { for (const p of path.split('/')) dir = await dir.getDirectoryHandle(p, { create }); return dir; };
async function readMarker(dir) {
  try { const m = Object.fromEntries(parseCsv(await (await (await dir.getFileHandle(MARKER)).getFile()).text())); return m.app === APP_ID ? m : { bad: true }; }
  catch (e) { if (NOTFOUND(e)) return null; throw e; }
}
const ownerName = o => o.startsWith('t-') ? teamName(o.slice(2)) + '班の既定' : memberName(o);

const sync = {
  dir: null, status: 'none', error: '', lastAt: 0, first: true, deepAt: 0, busy: null, seen: new Map(), bad: new Map(),
  view: new Set(), // 作り直す必要がある閲覧用の月。書けなかった分は残り、次の同期で作り直す
  onStatus: null, onPulled: null, saveDirty: null,

  parse(path, text) {
    const rows = parseDelimited(text), cal = path.startsWith('data/calendar/'); let n = 0;
    const col = (rows[0] || []).findIndex(h => h.startsWith('管理情報')); if (col < 0) throw new Error('見出しがありません');
    for (const r of rows.slice(1)) { if (!r[col]) continue; const x = JSON.parse(r[col]); if (mergeEnt(cal ? 'cell' : x.t, x.e)) { n++; this.viewAdd(cal ? 'cell' : x.t, x.e.id); } }
    return n;
  },
  /* 変わったものが出る、閲覧用の月。名前や当番の決まりは今月から先だけ作り直す */
  viewAdd(t, id) {
    if (t === 'cell') { if (!splitCell(id).owner.startsWith('t-')) this.view.add(splitCell(id).date.slice(0, 7)); return; }
    if (t === 'dutyday') return void this.view.add(id.slice(-10, -3));
    if (['member', 'team', 'company', 'kind', 'duty', 'hrule', 'holiday'].includes(t)) this.view.add('now');
  },
  /* 閲覧用を作り直す。同じ内容なら書かない（全端末が書き直して、共有フォルダが混むのを防ぐ） */
  async writeViews() {
    if (this.view.delete('now')) { const cur = today().slice(0, 7); for (const id of store.ents.cell.keys()) { const m = splitCell(id).date.slice(0, 7); if (m >= cur) this.view.add(m); } }
    for (const m of [...this.view].sort().reverse().slice(0, 6)) {
      try {
        const dir = await subDir(this.dir, 'view', true), name = `休暇等_${m}.csv`, text = matrixCsv(m + '-01', monthEndKey(m)), bare = s => s.replace(/^\ufeff/, '');
        let old = null; try { old = await (await (await dir.getFileHandle(name)).getFile()).text(); } catch (e) { if (!NOTFOUND(e)) throw e; }
        if (old === null || bare(old) !== bare(text)) await writeText(dir, name, text);
        this.view.delete(m);
      } catch { /* 誰かがExcelで開いている時など。次の同期でもう一度作る */ }
    }
  },
  calCsv(ym) {
    const l = [...store.ents.cell.values()].filter(e => e.m.vv[store.dev] && splitCell(e.id).date.startsWith(ym)).sort((a, b) => a.id < b.id ? -1 : 1);
    return toCsv([CAL_HEAD, ...l.map(e => { const s = splitCell(e.id); return [s.date, ownerName(s.owner), kindOf(e.kind)?.name || '', e.text, AV[e.av] || '', e.link, JSON.stringify({ e })]; })]);
  },
  setCsv() { return toCsv([SET_HEAD, ...TYPES.filter(t => t !== 'cell').flatMap(t => [...store.ents[t].values()].filter(e => e.m.vv[store.dev]).map(e => [t, e.name || e.label || e.id, JSON.stringify({ t, e })]))]); },

  async pull() {
    const deep = this.first || Date.now() - this.deepAt > 36e5, recent = addMonths(today().slice(0, 7), -1); let n = 0;
    for (const p of ['data/settings', 'data/calendar']) {
      let d; try { d = await subDir(this.dir, p, false); } catch (e) { if (NOTFOUND(e)) { await this.dir.getFileHandle(MARKER); continue; } throw e; }
      for await (const [name, h] of d.entries()) {
        if (h.kind !== 'file' || !name.endsWith('.csv')) continue;
        if (name.endsWith(store.dev + '.csv') && !this.first) continue;
        if (!deep && p.endsWith('calendar') && name.slice(0, 7) < recent) continue; // 過去の月は1時間に1回だけ確かめる
        const path = p + '/' + name;
        try {
          const f = await h.getFile(), sig = f.lastModified + ':' + f.size;
          if (this.seen.get(path) === sig) continue;
          n += this.parse(path, await f.text()); this.seen.set(path, sig); this.bad.delete(path);
        } catch (e) { this.bad.set(path, (this.bad.get(path) || 0) + 1); console.warn('読めないファイル', path, e); } // 書き込み途中なら次回読める
      }
    }
    if (deep) this.deepAt = Date.now();
    this.first = false;
    return n;
  },
  async push() {
    for (const f of [...store.dirty]) {
      store.dirty.delete(f);
      try {
        if (f.startsWith('log:')) await writeText(await subDir(this.dir, 'data/history', true), `${f.slice(4)}_${store.dev}.csv`, await hist.csv(f.slice(4)));
        else if (f === 'set') await writeText(await subDir(this.dir, 'data/settings', true), store.dev + '.csv', this.setCsv());
        else await writeText(await subDir(this.dir, 'data/calendar', true), `${f.slice(4)}_${store.dev}.csv`, this.calCsv(f.slice(4)));
      } catch (e) { store.dirty.add(f); throw e; }
      if (f.startsWith('cal:')) this.view.add(f.slice(4)); else if (f === 'set') this.view.add('now');
    }
    await this.writeViews();
    await this.saveDirty?.();
  },
  async permitted(ask, dir = this.dir) {
    if (!dir?.queryPermission) return !!dir;
    const o = { mode: 'readwrite' };
    if (await dir.queryPermission(o) === 'granted') return true;
    try { return ask && await dir.requestPermission(o) === 'granted'; } catch { return false; }
  },
  async cycle(ask) {
    if (!this.dir) { this.status = 'none'; return 0; }
    if (!await this.permitted(ask)) { this.status = 'ask'; return 0; }
    const was = this.first, n = await this.pull();
    if (n) { store.onChange?.(false); this.onPulled?.(n, was); }
    await this.push();
    this.status = 'ok'; this.error = ''; this.lastAt = Date.now();
    return n;
  },
  run(ask = false) {
    if (this.busy) return this.busy;
    this.busy = this.cycle(ask).catch(e => { this.status = 'error'; this.error = NOTFOUND(e) ? '共有フォルダが見つかりません（ネットワークを確認してください）' : e.message || String(e); return 0; }).finally(() => { this.busy = null; this.onStatus?.(); });
    this.onStatus?.();
    return this.busy;
  },
  markAll() { for (const t of TYPES) for (const e of store.ents[t].values()) if (e.m.vv[store.dev]) store.dirty.add(fileOf(t, e.id)); },
  reset(dir) { this.dir = dir; this.first = true; this.seen.clear(); this.bad.clear(); this.view.clear(); }
};
