'use strict';
/* 表以外のシート（年次・集計・通知・競合・メンバー・祝日・設定）と、案内の画面 */

/* ---- 小さな部品 ---- */
function toast(msg, cls = '', act = null) {
  for (const t of $$('#toasts .toast')) if (t.firstChild.textContent === msg) t.remove(); // 同じ文は重ねない
  const d = document.createElement('div'); d.className = 'toast ' + cls; d.innerHTML = `<span>${esc(msg)}</span>`;
  if (act) { const b = document.createElement('button'); b.textContent = act.label; b.onclick = () => { d.remove(); act.fn(); }; d.append(b); }
  $('#toasts').append(d); setTimeout(() => d.remove(), act ? 12000 : 5000);
}
/* 選択肢のある小窓。押したボタンの値を返す（閉じた時は ''） */
function dlg(title, html, buttons = [['ok', 'OK']], { cls = '', init = null, lock = false } = {}) {
  return new Promise(ok => {
    const d = document.createElement('dialog'); d.className = cls;
    d.innerHTML = `<form method="dialog"><header>${esc(title)}${lock ? '' : '<button data-close aria-label="閉じる" type="button">✕</button>'}</header><div class="body">${html}</div><footer>${buttons.map(([v, l], i) => `<button value="${v}" type="submit" class="${i || !v ? '' : 'pri'}">${esc(l)}</button>`).join('')}</footer></form>`;
    d.addEventListener('click', e => { if (e.target.dataset.close !== undefined) d.close(''); }); d.addEventListener('cancel', e => { if (lock) e.preventDefault(); });
    d.addEventListener('close', () => { d.remove(); ok({ v: d.returnValue, d }); focusGrid(); });
    document.body.append(d); d.returnValue = ''; d.showModal(); init?.(d, v => d.close(v)); (d.querySelector('[autofocus]') || d.querySelector('footer .pri') || d.querySelector('footer button'))?.focus();
  });
}
/* 時間のかかる処理の間、画面を覆って知らせる。delay を付けると、それより早く終わった時は出さない。skip なら「待たずに使う」を出す */
const painted = () => new Promise(r => { requestAnimationFrame(() => setTimeout(r, 0)); setTimeout(r, 100); });
let _ld = 0;
async function loading(msg, fn, { delay = 0, skip = false } = {}) {
  const el = $('#load'), sk = $('#loadskip'), show = () => { $('#loadmsg').textContent = msg; el.hidden = false; }; let t1 = 0, t2 = 0; _ld++;
  if (delay) t1 = setTimeout(show, delay); else { show(); await painted(); }
  try { const p = fn(); if (!skip) return await p; return await Promise.race([p, new Promise(r => { t2 = setTimeout(() => { sk.hidden = false; if (!$('dialog[open]')) sk.focus(); sk.onclick = () => r(); }, 3000); })]); }
  finally { clearTimeout(t1); clearTimeout(t2); sk.hidden = true; if (!--_ld) el.hidden = true; }
}
const confirmDlg = async (title, text, yes = 'OK') => (await dlg(title, `<p>${esc(text).replace(/\n/g, '<br>')}</p>`, [['ok', yes], ['', 'キャンセル']])).v === 'ok';
const opt = (l, v) => l.map(([k, t]) => `<option value="${esc(k)}"${String(k) === String(v) ? ' selected' : ''}>${esc(t)}</option>`).join('');

/* 横に長い表：続きがある側の端に、影と ◀ ▶ を出す。ボタンは縦に動かしても見える所に残る */
function wideTables(view, xs = []) {
  view.style.setProperty('--toc', ($('.toc', view)?.offsetHeight || 0) + 'px');
  $$('table.sheet').filter(t => view.contains(t)).forEach((t, i) => {
    let x = t.parentElement; if (!x.classList.contains('xs')) { x = document.createElement('div'); x.className = 'xs'; t.replaceWith(x); x.append(t); }
    const w = document.createElement('div'); w.className = 'xw'; x.replaceWith(w); w.append(x);
    w.insertAdjacentHTML('beforeend', '<div class="xe l"><button data-xs="-1" tabindex="-1" title="左に続きがあります">◀</button></div><div class="xe r"><button data-xs="1" tabindex="-1" title="右に続きがあります">▶</button></div>');
    x.scrollLeft = xs[i] || 0; x.addEventListener('scroll', () => wideEdge(w), { passive: true });
  });
  $$('.xw').forEach(wideEdge);
}
const wideName = x => $('tbody tr>.nm:first-child', x)?.offsetWidth || 0; // 左に固定する名前の列の幅
function wideEdge(w) {
  const x = w.firstChild, max = x.scrollWidth - x.clientWidth, st = w.style;
  st.setProperty('--nx', wideName(x) + 'px'); st.setProperty('--sb', x.offsetHeight - x.clientHeight + 'px');
  w.classList.toggle('l', x.scrollLeft > 1); w.classList.toggle('r', x.scrollLeft < max - 1);
}
function wideMove(b) { const x = b.closest('.xw').firstChild; x.scrollBy({ left: b.dataset.xs * Math.max(80, (x.clientWidth - wideName(x)) * .8), behavior: 'smooth' }); }

/* 編集できる表。data-ed の入力欄は、変えるとすぐ保存される */
function field(t, e, c) {
  const a = `data-ed data-t="${t}" data-id="${esc(e.id)}" data-f="${c.f}" data-k="${c.k || 'text'}" aria-label="${esc(c.h || c.f)}"`, v = e[c.f];
  if (c.k === 'html') return c.html(e);
  if (c.k === 'check') return `<input type="checkbox" ${a}${v ? ' checked' : ''}>`;
  if (c.k === 'sel') return `<select ${a}>${opt(typeof c.o === 'function' ? c.o(e) : c.o, v)}</select>`;
  return `<input type="${c.k === 'num' ? 'number' : c.k === 'date' ? 'date' : c.k === 'color' ? 'color' : 'text'}" ${a} value="${esc(v)}"${c.k === 'date' ? ' max="9999-12-31"' : ''}${c.k === 'num' ? ` step="${c.step || 1}" min="0"${c.max === undefined ? '' : ` max="${typeof c.max === 'function' ? c.max(e) : c.max}"`}${c.why ? ` data-why="${esc(c.why)}"` : ''}` : ''}${c.ph ? ` placeholder="${esc(typeof c.ph === 'function' ? c.ph(e) : c.ph)}"` : ''}>`;
}
function edTable(t, rows, cols, { move = false, del = true, add = '' } = {}) {
  return `<table class="sheet"><thead><tr><th class="n"></th>${cols.map(c => `<th style="${c.w ? `width:${c.w}px` : ''}"${c.tip ? ` title="${esc(c.tip)}"` : ''}>${esc(c.h)}</th>`).join('')}${move || del ? '<th></th>' : ''}</tr></thead><tbody>
  ${rows.map((e, i) => `<tr><th class="n">${i + 1}</th>${cols.map(c => `<td class="k-${c.k || 'text'}">${field(t, e, c)}</td>`).join('')}${move || del ? `<td class="ops">${move ? `<button data-mv="-1" data-t="${t}" data-id="${esc(e.id)}" title="上へ">↑</button><button data-mv="1" data-t="${t}" data-id="${esc(e.id)}" title="下へ">↓</button>` : ''}${del ? `<button data-del data-t="${t}" data-id="${esc(e.id)}" title="削除">✕</button>` : ''}</td>` : ''}</tr>`).join('')}
  </tbody></table>${add ? `<button class="add" data-add="${t}">＋ ${esc(add)}</button>` : ''}`;
}
const teamOpts = () => [['', '（なし）'], ...listEnt('team').map(t => [t.id, t.name])], coOpts = () => [['', '自社'], ...listEnt('company').map(c => [c.id, c.name])];
const groupOpts = () => [['', '全体'], ['own', 'プロパー'], ...listEnt('team').map(t => [t.id, t.name + '班']), ...listEnt('company').map(c => ['c-' + c.id, c.name])];
const kindChip = id => { const k = kindOf(id); return `<span class="chip${k?.color ? ' kc' : ''}" style="--k:${esc(k?.color || '')}">${esc(k?.name || '―')}</span>`; };

const NEW = {
  member: () => ({ name: '新しいメンバー', order: Math.max(0, ...members().map(m => num(m.order))) + 1, team: listEnt('team')[0]?.id || '' }),
  company: () => ({ name: '新しい会社', order: listEnt('company').length + 1 }), team: () => ({ name: '新しい班', order: listEnt('team').length + 1 }), kind: () => ({ ...FIELDS.kind, name: '新しい区分', color: '#eeeeee', order: listEnt('kind').length + 1 }),
  rule: () => ({ target: listEnt('team')[0] ? 't-' + listEnt('team')[0].id : '', from: today().slice(0, 8) + '01', type: 'daily', pat: ['office', 'tele'], order: listEnt('rule').length + 1 }),
  hrule: () => ({ ...FIELDS.hrule, name: '新しい休み', from: today().slice(0, 4) + '-01-01', order: Math.max(0, ...listEnt('hrule').map(r => num(r.order))) + 1 }), holiday: () => ({ date: today(), name: '休業日' }), duty: () => ({ name: '新しい当番', days: [1], from: today(), order: listEnt('duty').length + 1 }),
  lh: () => ({ name: '新しい連休', from: today(), to: addKey(today(), 6) }), sleave: () => ({ ...FIELDS.sleave, name: '新しい特別休暇', from: fyRange(fyOf(today()))[0], order: listEnt('sleave').length + 1 }), arule: () => ({ name: '新しい通知', order: listEnt('arule').length + 1 })
};
const DEL_NOTE = { member: '名簿から消すと、カレンダーや集計にも出なくなります。退職や、別の部署へ移った場合は、消さずに「在籍終了」に日付を入れてください。', kind: 'この区分を入力済みのマスの表示は残りますが、新しく選べなくなります。', team: 'この班に入っている人は、班なしになります。', company: 'この会社の人は、自社の扱いになります。', duty: 'この当番の過去の割り当ても表示されなくなります。', sleave: '過去の年度の集計からも消えます。これから先だけなくす時は、削除せずに「終了日」を入れてください。', hrule: '過去の年からも消えます。これから先だけなくす時は、削除せずに「終了日」を入れてください。' };
/* 祝日のルールの「いつ」の欄。決め方によって入れるものが変わる */
const MD = [31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
const slDef = e => `<span class="hrd">${[['fm', 'fd', '年度の始め', '始まり'], ['tm', 'td', '年度の終わり', '終わり']].map(([m, d, z, h]) => field('sleave', e, { f: m, h: `期間の${h}（月）`, k: 'sel', o: [[0, z], ...seq(12, '月')] }) + (e[m] ? field('sleave', e[d] >= MD[e[m] - 1] ? { ...e, [d]: 31 } : e, { f: d, h: `期間の${h}（日）`, k: 'sel', o: [...seq(MD[e[m] - 1] - 1, '日'), [31, '末日']] }) : '')).join('<b>～</b>')}</span>`;
const slKind = e => { const l = slKinds(e); return l.length ? `<span class="kinds">${esc(l.map(k => k.name).join('、'))}</span>` : `<button data-slkind="${esc(e.id)}" title="この休暇を「休暇等」シートに入れるための区分を用意します">区分を作る</button>`; };
const seq = (n, u) => Array.from({ length: n }, (_, i) => [i + 1, i + 1 + u]);
const hrDef = e => `<span class="hrd">${[{ f: 'type', h: '決め方', o: Object.entries(HR_TYPE) }, { f: 'mon', h: '月', o: seq(12, '月') }, { f: 'day', h: '日', o: seq(31, '日') }, { f: 'wk', h: '第何', o: [...[1, 2, 3, 4].map(n => [n, '第' + n]), [5, '最後の']] }, { f: 'wd', h: '曜日', o: WD.map((w, i) => [i, w + '曜']) }].filter(c => !HR_USE[c.f] || HR_USE[c.f].includes(e.type)).map(c => field('hrule', e, { ...c, k: 'sel' })).join('')}</span>`;

/* ---- 各シート ---- */
const V = {
  member: () => `<h2>メンバー</h2><p class="hint">在籍期間の外の日は、カレンダーで灰色になり、人数にも数えません。年次目標が空なら、チームの目標（${cfg().annual}日）を使います。年次・特別休暇・大型連休の管理は、自社（プロパー）の人だけが対象です。班が変わった時は「班変更」で日付を入れると、過去の表示や集計は元の班のまま残ります。<br><b>表示名</b>は、表に出す短い名前です（例：加藤(友)、福田康）。空なら苗字を使い、同じ苗字の人がいる時はフルネームにします（薄い字が、今の表示）。苗字は、名前の空白より前の部分です。</p><div class="bar"><button data-cmd="sortMembers">会社・班の順に並べ直す</button></div>
    ${edTable('member', members(), [{ f: 'name', h: '名前', w: 150 }, { f: 'disp', h: '表示名', w: 100, ph: m => shortOf(m, 'disp'), tip: '表に出す短い名前。空なら苗字（同じ苗字の人がいればフルネーム）' }, { f: 'mgr', h: '管理職', k: 'check', w: 56 }, { f: 'company', h: '所属会社', k: 'sel', o: coOpts, w: 110 }, { f: 'team', h: '班', k: 'html', html: m => `<span class="mv">${m.moves.length ? esc([teamName(m.team) || 'なし', ...movesOf(m).map(x => `${teamName(x[1]) || 'なし'}(${x[0].slice(2).replaceAll('-', '/')})`)].join('→')) : field('member', m, { f: 'team', h: '班', k: 'sel', o: teamOpts })}<button data-move="${esc(m.id)}">班変更…</button></span>`, w: 170 }, { f: 'from', h: '在籍開始', k: 'date', w: 130 }, { f: 'to', h: '在籍終了', k: 'date', w: 130 }, { f: 'annual', h: '年次目標(日/年度)', k: 'num', step: .5, w: 120, ph: String(cfg().annual) }], { move: true, add: 'メンバーを追加' })}
    <h2>会社（協力会社など）</h2><p class="hint">自社の登録は不要です。グループ会社などで、自社と同じように年次や連休を管理したい時は「自社と同じ管理」に印を付けます。</p>${edTable('company', listEnt('company'), [{ f: 'name', h: '会社名', w: 170 }, { f: 'own', h: '自社と同じ管理', k: 'check', w: 100 }], { move: true, add: '会社を追加' })}
    <h2>班</h2>${edTable('team', listEnt('team'), [{ f: 'name', h: '班名', w: 150 }], { move: true, add: '班を追加' })}`,

  hol: () => {
    const y = ui.holY || +today().slice(0, 4), own = [...listEnt('holiday')].sort((a, b) => a.date < b.date ? -1 : 1);
    const all = keysBetween(`${y}-01-01`, `${y}-12-31`).filter(k => holidayName(k));
    return `<h2>祝日・休業日</h2><div class="cols"><div><h3>① 毎年の休み（祝日・会社の休み）</h3><p class="hint">開始日から終了日までの間だけ、カレンダーに出ます。終了日が 9999/12/31 のものは、ずっと続きます。</p>
      <p class="hint"><b>法改正で名前や日付が変わる時</b>：今の行の「終了日」を入れ、変わった後の内容で新しい行を足します。今の行を直接書き換えると、過去の年の表示も変わります。<b>なくなる時</b>は「終了日」だけを入れます。</p>
      ${hruleCheck().map(x => `<p class="chk">⚠ ${esc(x)}</p>`).join('')}${edTable('hrule', listEnt('hrule'), [{ f: 'name', h: '名称', w: 150 }, { f: 'type', h: '決め方', k: 'html', html: hrDef, w: 330 }, { f: 'from', h: '開始日', k: 'date', w: 126 }, { f: 'to', h: '終了日', k: 'date', w: 126 }, { f: 'nat', h: '国民の祝日', k: 'check', w: 78, tip: '印のあるものだけが、振替と、はさまれた日の元になります' }], { move: true, add: '毎年の休みを追加' })}
      <button class="add" data-cmd="hruleDef">最初の内容に戻す…</button><p class="hint">春分・秋分は計算による予測です（正式な日付は、前の年の2月に国が発表します）。違った時は、下の②で直してください。</p>
      <h3 class="sep">② その日だけの追加・変更</h3><p class="hint">1回だけの休業日や、その年だけ祝日が動く時に使います。①より優先します。「勤務日にする」は、祝日や土日を出勤日として扱います。</p>
      ${edTable('holiday', own, [{ f: 'date', h: '日付', k: 'date', w: 130 }, { f: 'name', h: '名称', w: 160 }, { f: 'work', h: '勤務日にする', k: 'check', w: 90 }, { f: 'note', h: '備考', w: 140 }, { f: '', h: '', k: 'html', w: 110, html: e => e.work ? '' : `<button data-hyear="${esc(e.id)}" title="①に移し、毎年の休みにします">毎年の休みにする</button>` }], { add: '休業日を追加' })}</div>
      <div><h3>カレンダーに出る休み（確認用）</h3><div class="bar"><button data-year="-1">◀</button><b>${y}年（令和${y - 2018}年）</b><button data-year="1">▶</button></div>
      <table class="sheet"><thead><tr><th class="n"></th><th style="width:120px">名称</th><th style="width:76px">日付</th><th style="width:90px">種類</th></tr></thead><tbody>${all.map((k, i) => `<tr><th class="n">${i + 1}</th><td>${esc(holidayName(k))}</td><td>${mdw(k)}</td><td>${holidayInfo(k).own ? 'その日だけ' : holidayInfo(k).rule.nat ? '国民の祝日' : '会社の休み'}</td></tr>`).join('')}</tbody></table></div></div>`;
  },

  leave: () => {
    const fy = ui.fy || fyOf(today()), ms = fyMonths(fy), sl = sleavesOf(fy), list = members().filter(m => isOwn(m) && activeIn(m, ...fyRange(fy)) && !ui.hidden.includes(m.id)), cur = today().slice(0, 7), tot = { t: 0, k: 0, f: 0, p: Array(12).fill(0), r: Array(12).fill(0) }, lag = num(cfg().lag, 1), d1 = v => v ? round1(v) : '';
    const body = list.map(m => {
      const a = annual(m, fy); tot.t += a.target; tot.k += a.taken; tot.f += a.future; a.plan.forEach((v, i) => { tot.p[i] += v; tot.r[i] += a.real[i]; });
      const late = a.remain && a.past && lag > 0 && -a.gap >= lag;
      return `<tr><th class="nm" rowspan="2" title="${esc(m.name)}">${esc(shortOf(m, ui.nameMode))}</th><td rowspan="2" class="num"><input type="number" step="0.5" min="0" data-ed data-t="plan" data-id="${m.id}-${fy}" data-f="target" data-k="num" value="${esc(getEnt('plan', `${m.id}-${fy}`)?.target ?? '')}" placeholder="${num(m.annual, cfg().annual)}" aria-label="目標"></td><td rowspan="2" class="num"><b>${a.taken}</b></td><td rowspan="2" class="num">${a.future || ''}</td><td rowspan="2" class="num${a.short ? ' warn' : ' good'}">${a.short || '達成'}</td><td rowspan="2" class="num${late ? ' bad' : ''}">${a.past ? (a.gap > 0 ? '+' : '') + a.gap : '―'}</td><td rowspan="2" class="num">${a.past ? a.avg : '―'}</td><td rowspan="2" class="num">${a.need}</td><td class="lab">計画</td>${ms.map((ym, i) => `<td class="num${ym === cur ? ' td' : ''}"><input type="number" step="0.5" min="0" data-ed data-t="plan" data-id="${m.id}-${fy}" data-f="m${i}" data-k="num" value="${a.manual[i] ? a.plan[i] : ''}" placeholder="${round1(a.plan[i])}" aria-label="${ym}の計画"></td>`).join('')}${sl.map(s => { const x = special(m, s, fy); return `<td rowspan="2" class="num${x.over ? ' warn' : x.short ? '' : ' good'}" title="${mdw(x.from)}～${mdw(x.to)}${x.over ? `　既定日数より${x.over}日多い` : ''}">${x.taken}${x.future ? `<small>＋${x.future}</small>` : ''} / ${x.target}</td>`; }).join('')}</tr>
        <tr><td class="lab">実績</td>${ms.map((ym, i) => `<td class="num${ym === cur ? ' td' : ''}${ym > cur ? ' fut' : a.real[i] < a.plan[i] - .01 && ym < cur ? ' warn' : ''}">${d1(a.real[i])}</td>`).join('')}</tr>`;
    }).join('');
    return `<h2>年次・特別休暇の予実（プロパー）</h2><div class="bar"><button data-fy="-1">◀</button><b>${fy}年度（${ms[0].replace('-', '/')}～${ms[11].replace('-', '/')}）</b><button data-fy="1">▶</button><button data-cmd="exLeave">CSVに書き出す</button><button data-goset="set-leave">特別休暇の種類・日数・期間を決める…</button></div>
      <p class="hint">「休暇等」シートの入力から自動で集計します（休日に入れた分は数えません）。計画の空欄は、目標の残りを各月に均等に割った値（薄い字）です。実績の列は、今月より先は登録済みの予定です。「計画との差」は先月末までの累計で、${lag}日以上遅れると本人と管理職に通知します（目標より多く取っても、通知しません）。</p>
      <div class="xs"><table class="sheet leave"><thead><tr><th>メンバー</th><th>目標</th><th>取得済</th><th>予定</th><th title="目標まで、まだ予定も入っていない日数">未計画</th><th>計画との差</th><th>平均/月</th><th title="目標を達成するために、残りの月で必要な平均日数">必要/月</th><th></th>${ms.map(m => `<th class="${m === cur ? 'td' : ''}">${+m.slice(5)}月</th>`).join('')}${sl.map(s => { const w = slWindow(s, fy); return `<th title="取得済＋予定 / 既定日数">${esc(s.name)}<br><small>${md(w.from)}～${md(w.to)}</small></th>`; }).join('')}</tr></thead><tbody>${body}
      <tr class="tot"><th class="nm">チーム合計</th><td class="num">${round1(tot.t)}</td><td class="num">${tot.k}</td><td class="num">${tot.f}</td><td colspan="4" class="num">達成率 ${tot.t ? Math.round(tot.k / tot.t * 100) : 0}%（予定込み ${tot.t ? Math.round((tot.k + tot.f) / tot.t * 100) : 0}%）</td><td class="lab">計画/実績</td>${ms.map((_, i) => `<td class="num">${round1(tot.p[i])}/${tot.r[i]}</td>`).join('')}${sl.map(() => '<td></td>').join('')}</tr></tbody></table></div>`;
  },

  sum: () => {
    const a = ui.sumA || today().slice(0, 7), b = ui.sumB && ui.sumB >= a ? ui.sumB : a, keys = keysBetween(a + '-01', monthEndKey(b), 1200), ks = listEnt('kind'), list = members().filter(m => activeIn(m, keys[0], keys.at(-1)) && !ui.hidden.includes(m.id));
    const rows = list.map(m => { const c = { office: 0, tele: 0, away: 0 }, n = {}; let d = 0, notes = 0; for (const k of keys) { if (!activeOn(m, k)) continue; if (!isOff(k)) d++; const s = statusOf(m, k); for (const h of [s.am, s.pm]) if (h in c) c[h] += .5; const e = cellOf(m.id, k); if (e?.kind) n[e.kind] = (n[e.kind] || 0) + 1; if (e?.text) notes++; } return { m, d, c, n, notes, duty: keys.reduce((s, k) => s + dutiesOf(m.id, k).length, 0) }; });
    const cell = v => `<td class="num">${v || ''}</td>`;
    return `<h2>集計</h2><div class="bar"><input type="month" data-sum="sumA" value="${a}" aria-label="開始月">～<input type="month" data-sum="sumB" value="${b}" aria-label="終了月"></div><p class="hint">出社・テレ・不在は、空欄を班の既定として数えた日数です（半休は0.5日）。区分ごとの列は、入力されたマスの数です。</p>
      <div class="xs"><table class="sheet"><thead><tr><th style="width:130px">メンバー</th><th>会社</th><th>班</th><th>勤務日</th><th>出社 計</th><th>テレ 計</th><th>不在 計</th><th>出社率</th>${ks.map(k => `<th class="kc" style="--k:${esc(k.color || '#eeeeee')}">${esc(k.name)}</th>`).join('')}<th>自由記述</th><th>当番</th></tr></thead><tbody>${rows.map(r => `<tr><th class="nm" title="${esc(r.m.name)}">${esc(shortOf(r.m, ui.nameMode))}</th><td>${esc(companyName(r.m.company) || '自社')}</td><td>${esc(teamName(teamOf(r.m, keys.at(-1) < today() ? keys.at(-1) : today())))}</td>${cell(r.d)}${cell(r.c.office)}${cell(r.c.tele)}${cell(r.c.away)}<td class="num">${r.c.office + r.c.tele ? Math.round(r.c.office / (r.c.office + r.c.tele) * 100) + '%' : ''}</td>${ks.map(k => cell(r.n[k.id])).join('')}${cell(r.notes)}${cell(r.duty)}</tr>`).join('')}
      <tr class="tot"><th class="nm">合計</th><td></td><td></td>${cell(rows.reduce((s, r) => s + r.d, 0))}${['office', 'tele', 'away'].map(k => cell(rows.reduce((s, r) => s + r.c[k], 0))).join('')}<td></td>${ks.map(k => cell(rows.reduce((s, r) => s + (r.n[k.id] || 0), 0))).join('')}${cell(rows.reduce((s, r) => s + r.notes, 0))}${cell(rows.reduce((s, r) => s + r.duty, 0))}</tr></tbody></table></div>`;
  },

  alert: () => {
    const f = ui.alertTab || 'me', mine = splitMute(alertsFor(ui.me), ui.mute), my = new Set([...mine.on, ...mine.off]), off = new Set(mine.off), S = { high: '重要', mid: '注意', low: '確認' };
    const l = f === 'me' ? ui.muted ? alertsFor(ui.me) : mine.on : allAlerts().filter(a => f === 'ack' ? a.ack : !a.ack && !a.own);
    const by = a => { const d = [a.ack.m.d.on, a.ack.m.d.ver].filter(Boolean).sort((x, y) => y[2] - x[2])[0]; return d ? `<br><small>${esc(memberName(d[3]) || '利用者未設定')}さんが ${fmtAt(d[2])} に止めました</small>` : ''; };
    return `<h2>通知</h2><div class="bar seg">${[['me', '自分に関係する通知'], ['all', '全員分'], ['ack', '止めた通知']].map(([k, t]) => `<button data-atab="${k}" class="${f === k ? 'on' : ''}">${t}</button>`).join('')}<button data-goset="set-alert">① 何を知らせるか…</button><button data-goset="set-os">② いつパソコンに出すか…</button></div>
      <p class="hint">管理職には全員分の通知が届きます（特別休暇は、管理職向けの文で届きます）。協力会社の人には、通知は出ません。<br><b>自分だけ非表示</b>：自分の一覧とパソコンの通知に出なくなります。ほかの人には出たままです。<b>全員の通知を止める</b>：全員に出なくなります。対応が済んだ件や、このままでよいと決めた件に使います。<br>どちらも、後で中身（人数・予定・担当・未回答の人など）が変わった時は、もう一度出ます。</p>
      ${f === 'me' && mine.off.length ? `<p><label><input type="checkbox" data-muted${ui.muted ? ' checked' : ''}> 非表示にした通知も見せる（${mine.off.length}件）</label></p>` : ''}
      ${l.length ? `<table class="sheet alerts"><thead><tr><th style="width:52px"></th><th style="width:90px">日付</th><th style="width:260px">内容</th><th>詳細</th><th style="width:210px"></th></tr></thead><tbody>${l.map(a => `<tr${off.has(a) ? ' class="muted"' : ''}><td class="sev ${a.sev}">${S[a.sev]}</td><td>${mdw(a.date)}</td><td><b>${esc(a.title)}</b>${a.ack ? by(a) : ''}</td><td class="wrap">${esc(a.detail)}</td><td class="ops"><button data-act="${esc(a.id)}">${a.act?.duty ? '代わりを選ぶ' : a.act?.furi ? '振休を設定' : '開く'}</button>${a.ack ? `<button data-ack="${esc(a.id)}">全員の通知を再開する</button>` : `${my.has(a) ? `<button data-mute="${esc(a.id)}">${off.has(a) ? '表示に戻す' : '自分だけ非表示'}</button>` : ''}<button data-ack="${esc(a.id)}">全員の通知を止める…</button>`}</td></tr>`).join('')}</tbody></table>` : `<p class="none">${f === 'ack' ? '止めた通知はありません。' : '通知はありません。'}</p>`}`;
  },

  conf: () => {
    const l = listConflicts();
    return `<h2>競合の解決</h2><p class="hint">お互いの変更を見ないまま、同じ項目を違う内容に変えると、ここに出ます。3人以上が重なった時も、全部の候補が一度に並びます。残すものを選んでください。選ぶまでは、新しい方（★）が表に出ています。「休暇等」シートでは、右上が赤いマスを右クリックしても選べます。</p>
      ${l.length ? `<div class="bar"><button data-cfall>すべて新しい方（★）にする</button></div>${l.map(confHtml).join('')}` : '<p class="none">競合はありません。</p>'}
      <h2>解決した競合（直近3か月）</h2><p class="hint">「取り消す」を押すと、全員の画面で競合に戻り、もう一度選べます。決めた後に誰かがそのマスを変えていた時は、取り消せません（今の内容を守るため）。</p>${solvedHtml()}`;
  },

  hist: () => {
    const v = hist.view, q = cmpKey(ui.histQ), by = ui.histBy || '', all = v.rows || [], l = all.filter(x => (!by || x.by === by) && (!q || cmpKey([x.byName, typeLabel(x.t), x.w, x.f, x.b, x.a, x.v].join(' ')).includes(q))), n = ui.histN || 300;
    const who = [...new Map(all.map(x => [x.by, x.byName])).entries()].sort((a, b) => a[1] < b[1] ? -1 : 1);
    return `<h2>編集の履歴（プロパーだけに表示）</h2><div class="bar"><button data-hm="-1">◀</button><input type="month" data-hist="histM" value="${v.ym}" aria-label="変更した月"><button data-hm="1">▶</button><select data-hist="histBy" aria-label="変更した人">${opt([['', '変更した人：全員'], ...who.map(([k, t]) => [k, t || '（不明）'])], by)}</select><input type="search" data-hist="histQ" value="${esc(ui.histQ || '')}" placeholder="名前・日付・内容で探す" aria-label="探す"><button data-hm="0">読み込み直す</button><button data-cmd="exHist">CSVに書き出す</button></div>
      <p class="hint">変更した月ごとに、新しい順で出します。1マスだけの履歴は、「休暇等」シートのマスを右クリックして「変更の履歴」で見られます。</p>
      ${l.length ? `${histTable(l.slice(0, n), true)}<p>${l.length}件${l.length > n ? `のうち、新しい${n}件を表示 <button data-hmore>もっと見る</button>` : ''}</p>` : `<p class="none">${v.rows ? 'この条件に合う履歴はありません。' : '読み込んでいます…'}</p>`}`;
  },

  set: () => {
    const place = [['office', '出社'], ['tele', 'テレ'], ['away', '不在'], ['base', '既定どおり']], bk = ui.bk;
    const c = { id: 'config', ...cfg() }, cf = (f, h, k = 'num', x = {}) => `<label>${esc(h)}${field('config', c, { f, h, k, ...x })}</label>`;
    return `<nav class="toc">${[['set-me', 'この端末'], ['set-team', 'チーム'], ['set-leave', '休暇の日数と期間'], ['set-rule', '出社・テレワークのルール'], ['set-kind', '区分（イベント名）'], ['set-ntf', '通知'], ['set-bk', 'バックアップ']].map(([i, t]) => `<button data-goset="${i}">${t}</button>`).join('')}</nav>
    <h2 id="set-me">この端末の設定</h2><div class="form"><label>利用者<button data-cmd="who">${esc(memberName(ui.me) || '（未選択）')}</button></label><label>自動の再読み込み<select data-ui="syncSec">${opt([[15, '15秒ごと'], [30, '30秒ごと'], [60, '1分ごと'], [180, '3分ごと'], [300, '5分ごと'], [600, '10分ごと']], ui.syncSec)}</select></label></div>
    <div class="form"><label>共有フォルダ<b>${esc(sync.dir?.name || '（未設定）')}</b></label><button data-cmd="folder">${sync.dir ? '選び直す…' : '選ぶ…'}</button><button data-cmd="wipe">この端末のデータを消して最初から…</button></div>
    <h2 id="set-team">チームの設定（全員に共通）</h2><div class="form">${cf('name', 'チーム名', 'text')}${cf('fyStart', '年度の始まり', 'sel', { o: Array.from({ length: 12 }, (_, i) => [i + 1, i + 1 + '月']) })}</div>
    <h2 id="set-leave">休暇の日数と期間（プロパーが対象）</h2><div class="form">${cf('annual', '年次の目標（日/年度）', 'num', { step: .5 })}</div><p class="hint">人によって変える時は、「メンバー」シートの年次目標に入れます。目標より多く取っても、通知しません。</p>
    <h3>特別休暇（夏季休暇など、決まった期間に決まった日数を取る休暇）</h3><p class="hint"><b>既定日数</b>は、会社が決めた、全員が取る日数です。予定がこれより少なくても多くても通知します。<b>取れる期間</b>は毎年くり返します。<b>開始日・終了日</b>は、この決まりが有効な間です（9999/12/31 はずっと）。日数や期間が変わる時は、今の行に終了日を入れ、同じ名称で新しい行を足すと、過去の年度の集計が残ります。予定の不足や期限の通知は、<button class="link" data-goset="set-ntf">通知</button>で決めます。</p>
    ${sleaveCheck().map(x => `<p class="chk">⚠ ${esc(x)}</p>`).join('')}${edTable('sleave', listEnt('sleave'), [{ f: 'name', h: '名称', w: 160 }, { f: 'target', h: '既定日数', k: 'num', step: .5, w: 76, max: 366 }, { f: 'fm', h: '取れる期間（毎年）', k: 'html', html: slDef, w: 330 }, { f: 'from', h: '開始日', k: 'date', w: 126 }, { f: 'to', h: '終了日', k: 'date', w: 126 }, { f: '', h: '対応する区分', k: 'html', html: slKind, w: 130, tip: '「休暇等」シートでこの区分を入れると、この休暇を取った日として数えます' }], { move: true, add: '特別休暇を追加' })}
    <h2 id="set-rule">出社・テレワークのルール</h2><p class="hint">空欄の日は、ここの既定どおりとみなします。<b>勤務日ごとに交互</b>は、開始日を1番目として並びを繰り返します（休日は数えません）。<b>週パターン</b>は、開始日のある週を1週目として繰り返します。マスを押すと切り替わります。<b>不定期</b>の日は、「休暇等」シートの「班の既定」の行に直接入れてください（ルールより優先）。ルールを途中で変える時は、開始日の新しい行を足します。</p>
    ${edTable('rule', listEnt('rule'), [{ f: 'target', h: '対象', k: 'sel', w: 130, o: () => [['', '（選択）'], ...listEnt('team').map(t => ['t-' + t.id, t.name + '班']), ...listEnt('company').map(c => ['c-' + c.id, c.name]), ...members().map(m => [m.id, m.name])] }, { f: 'from', h: '開始日', k: 'date', w: 130 }, { f: 'to', h: '終了日', k: 'date', w: 130 }, { f: 'type', h: '方式', k: 'sel', w: 140, o: [['daily', '勤務日ごとに交互'], ['weekly', '週パターン']] }, { f: 'pat', h: '並び', k: 'html', html: patHtml }], { add: 'ルールを追加' })}
    <h2 id="set-kind">区分（イベント名）</h2><p class="hint">午前・午後の居場所で、出社人数や不在を数えます。「休日出勤」に印のある区分を休日に入れると、振休の設定を案内します。別名で入力しても、この名前に直ります。<br><b>時間休は、区分ではなく自由記述に書いてください</b>（例：時間休 10-12時）。</p>
    <div class="xs">${edTable('kind', listEnt('kind'), [{ f: 'name', h: '名称', w: 110 }, { f: 'alias', h: '別名（, で区切る）', w: 170 }, { f: 'color', h: '色', k: 'color', w: 44 }, { f: 'am', h: '午前', k: 'sel', o: place, w: 90 }, { f: 'pm', h: '午後', k: 'sel', o: place, w: 90 }, { f: 'work', h: '休日出勤', k: 'check', w: 64 }, { f: 'furi', h: '振替', k: 'sel', o: [['', '―'], ['out', '振出'], ['comp', '振休']], w: 70 }, { f: 'use', h: '消化する休暇', k: 'sel', o: e => [['', '―'], ['annual', '年次'], ...listEnt('sleave').filter((s, i, l) => s.id === e?.use || !l.some((x, j) => x.name === s.name && (x.id === e?.use || (j < i && !l.some(y => y.id === e?.use && y.name === s.name))))).map(s => [s.id, s.name])], w: 120 }, { f: 'amount', h: '日数', k: 'num', step: .5, w: 56 }], { move: true, add: '区分を追加' })}</div>
    <h2 id="set-ntf">通知</h2><p class="hint">①に当てはまったものが、全員の「通知」シートに並びます。その中から、②で選んだタイミングで、自分のパソコンに出ます。通知が届くのはプロパーの人だけです（協力会社の人には出ません）。</p>
    <h3 id="set-alert">① 何を知らせるか（チーム全員に共通）</h3><p class="hint">「何営業日前から」「何人（または在籍者の何%）以下なら」通知するかを決めます。半休がある日は、午前・午後の少ない方で判定します。当番の不在は、当番ごとに「当番表」シートの「何営業日前に通知」で決めます。</p>
    ${edTable('arule', listEnt('arule'), [{ f: 'on', h: '有効', k: 'check', w: 44 }, { f: 'name', h: '通知の文', w: 220 }, { f: 'target', h: '数える対象', k: 'sel', o: Object.entries(TARGETS), w: 210 }, { f: 'team', h: '範囲', k: 'sel', o: groupOpts, w: 110 }, { f: 'max', h: 'これ以下', k: 'num', w: 66, max: e => e.unit === '%' ? 99 : 999, why: '100%にすると、毎日通知されます' }, { f: 'unit', h: '単位', k: 'sel', o: [['n', '人'], ['%', '%']], w: 56 }, { f: 'lead', h: '何営業日前から', k: 'num', w: 100, max: 60 }, { f: 'to', h: '通知先', k: 'sel', o: [['all', 'プロパー全員'], ['mgr', '管理職だけ']], w: 110 }], { add: '条件を追加' })}
    ${alertCheck().map(x => `<p class="chk">⚠ ${esc(x)}</p>`).join('')}
    <div class="form">${cf('lag', '年次が計画より何日遅れたら通知（0で通知しない）', 'num', { step: .5, max: lagMax(), why: '年次の目標より大きくすると、通知されることがありません' })}${cf('furiDays', '振休が未設定のまま何日過ぎたら「重要」', 'num', { max: 365 })}${cf('lhLead', '大型連休の未回答を何日前から通知（回答期限があれば期限の7日前から）', 'num', { max: 180 })}${cf('slPre', '特別休暇の予定を、取れる期間の何日前から促すか（0なら期間に入ってから）', 'num', { max: 365 })}${cf('slLead', '特別休暇の期限が近い、とみなす日数（日前から）', 'num', { max: 365 })}</div>
    <p class="hint"><b>特別休暇</b>は、取れる期間が始まる前から、予定の不足・超過を月ごとに知らせます（年度全体など、1年中取れるものは期間に入ってから）。期限が近づくと、予定が足りない人には予定を入れるよう、予定がある人には確実に取るよう、本人と管理職に別々の文で知らせます。種類・日数・期間は<button class="link" data-goset="set-leave">休暇の日数と期間</button>で決めます。</p>
    ${osHtml()}
    <h2 id="set-bk">定期バックアップ（この端末で行う）</h2><p class="hint">チームで1～2人が設定すれば十分です。アプリを開いている間に、全員分の予定と設定をCSVで保存します。戻す時は「データ」タブの「取り込み」で、settings.csv、calendar.csv の順に選びます（後から入れた予定は消えません）。</p>
    <div class="form"><label>保存先<b>${esc(ui.bkName || '（未設定）')}</b></label><button data-cmd="bkDir">選ぶ…</button><label>間隔<select data-bk="days">${opt([[1, '毎日'], [7, '毎週'], [30, '30日ごと']], bk.days)}</select></label><label>残す数<input type="number" min="1" data-bk="keep" value="${bk.keep}"></label><button data-cmd="bkNow"${ui.bkName ? '' : ' disabled'}>今すぐ保存</button><span>${bk.err ? `<b class="bad">${esc(bk.err)}</b>` : bk.last ? '前回 ' + fmtAt(bk.last) : ''}</span></div>`;
  },

  dutyTop: () => `<h2>当番表</h2><p class="hint">下の表の担当は、その日だけ変えられます（<span class="ovr-s">青い字</span>が変更した日）。担当の人が不在の日は赤くなり、本人と管理職に通知します。曜日を1つも選ばない当番は「不定期」になり、下の表に直接入れます。</p>
    ${listEnt('duty').some(d => d.to && d.to < today()) ? `<div class="bar"><button data-cmd="dutyOld">${ui.dutyOld ? '終了した当番を隠す' : '終了した当番も出す'}</button></div>` : ''}${edTable('duty', listEnt('duty').filter(d => ui.dutyOld || !d.to || d.to >= today()), [{ f: 'name', h: '当番名', w: 140 }, { f: 'days', h: '曜日', k: 'html', html: d => `<span class="days">${[1, 2, 3, 4, 5, 6, 0].map(w => `<button data-day="${esc(d.id)}|${w}" class="${d.days.includes(w) ? 'on' : ''}">${WD[w]}</button>`).join('')}</span>` }, { f: 'every', h: '何週ごと', k: 'num', w: 66 }, { f: 'unit', h: '交代', k: 'sel', o: [['occ', '当番の日ごと'], ['week', '週ごと'], ['month', '月ごと']], w: 110 }, { f: 'members', h: '順番', k: 'html', html: d => `<button data-order="${esc(d.id)}" class="link">${d.members.length ? esc(d.members.map(x => shortName(x, ui.nameMode)).join('→')) : '順番を決める…'}</button>` }, { f: 'from', h: '開始日', k: 'date', w: 125 }, { f: 'to', h: '終了日', k: 'date', w: 125 }, { f: 'office', h: '出社が必要', k: 'check', w: 76 }, { f: 'lead', h: '何営業日前に通知', k: 'num', w: 112, max: 60 }], { move: true, add: '当番を追加' })}`,
  lhTop: () => { const l = lhList(), cur = l.find(x => x.id === ui.lh) || curLh(); return `<h2>大型連休予定</h2><p class="hint">「出社可能」「出社不可」のほか、「年次」などの区分も入れられます。区分は「休暇等」シートと共通なので、二重に入れる必要はありません。</p><div class="bar seg">${l.map(x => `<button data-lh="${esc(x.id)}" class="${x.id === cur?.id ? 'on' : ''}">${esc(x.name)}</button>`).join('')}</div>${edTable('lh', cur ? [cur] : [], [{ f: 'name', h: '名称', w: 200 }, { f: 'from', h: '始まり', k: 'date', w: 130 }, { f: 'to', h: '終わり', k: 'date', w: 130 }, { f: 'due', h: '回答期限', k: 'date', w: 130 }], { add: '連休を追加' })}`; }
};
/* パソコンの通知：種類ごとのタイミング。この端末だけの設定 */
function osHtml() {
  const on = ui.osNotify && window.Notification?.permission === 'granted';
  const row = ([k, name]) => { const c = osConf(k, ui.os), q = osCheck(k, ui.os), over = q.cap !== null && c.lead > q.cap, ck = (f, h) => `<td class="ck"><input type="checkbox" data-os="${k}|${f}" aria-label="${name}：${h}"${c[f] ? ' checked' : ''}></td>`;
    return `<tr><th class="nm">${name}</th>${ck('now', '見つけた時')}${ck('start', 'アプリを開いた時')}<td><select data-os="${k}|rep" aria-label="${name}：定時">${opt(OS_REP, c.rep)}</select></td><td><input type="time" data-os="${k}|at" value="${esc(c.at)}" aria-label="${name}：時刻"${c.rep ? '' : ' disabled'}></td><td>${c.lead === undefined ? '' : `<input type="number" min="0" max="${q.cap ?? 60}" data-why="①で決めた日数より早くはできません。早くしたい時は、先に①${k === 'd' ? '（「当番表」シートの「何営業日前に通知」）' : ''}を増やしてください" data-os="${k}|lead" value="${over ? q.cap : c.lead}" aria-label="${name}：何営業日前から"> 営業日前から${q.cap === null ? '' : `<small>（${q.cap}まで）</small>`}`}</td></tr>${q.off || q.warn || over ? `<tr class="chkr"><td colspan="6">${[q.off && `<span class="hint">${esc(q.off)}</span>`, q.warn && `<span class="chk">⚠ ${esc(q.warn)}</span>`, over && `<span class="hint">この端末の設定は${c.lead}営業日前ですが、①に合わせて${q.cap}営業日前にしています</span>`].filter(Boolean).join('<br>')}</td></tr>` : ''}`; };
  return `<h3 id="set-os">② いつパソコンに出すか（この端末だけ）</h3><div class="form"><label>パソコンの通知<button data-cmd="osNotify">${on ? '使っています（押すと止める）' : '使う'}</button></label><button data-cmd="osTest"${on ? '' : ' disabled'}>試しに出す</button><button data-cmd="osDef">タイミングを最初の設定に戻す</button></div>
    <p class="hint">種類ごとに、いつ出すかを選びます。アプリを開いている間（最小化も可）だけ出ます。定時に閉じていた時、週・月の分は次に開いた時に出し、勤務日ごと・毎日の分はその日のうちに開いた時だけ出します。</p>
    <table class="sheet os"><thead><tr><th>種類</th><th>見つけた時</th><th>アプリを開いた時</th><th>定時</th><th>時刻</th><th>対象の日</th></tr></thead><tbody>${OS_KINDS.map(row).join('')}</tbody></table>
    <p class="hint">「対象の日」は、①で決めた日数が上限です（当番は「当番表」シートの「何営業日前に通知」）。①を減らすと、ここも自動で合わせます。</p>`;
}
const curLh = () => { const l = lhList(); return l.find(x => x.id === ui.lh) || l.find(x => x.to >= today()) || l.at(-1); };
function patHtml(r) {
  const btn = (i) => { const k = kindOf(r.pat[i]); return `<button data-pat="${esc(r.id)}|${i}"${k?.color ? ` class="kc" style="--k:${esc(k.color)}"` : ''}>${esc(k?.name || '―')}</button>`; }, wk = r.type === 'weekly', n = wk ? Math.max(1, Math.floor(r.pat.length / 7)) : r.pat.length;
  const ctl = `<span class="pn"><button data-patn="${esc(r.id)}|-1" title="減らす">－</button><button data-patn="${esc(r.id)}|1" title="増やす">＋</button>${wk ? '週' : '日'}</span>`;
  return wk ? `<div class="pat">${Array.from({ length: n }, (_, w) => `<div><small>${w + 1}週目</small>${[0, 1, 2, 3, 4, 5, 6].map(d => `<span><small>${'月火水木金土日'[d]}</small>${btn(w * 7 + d)}</span>`).join('')}</div>`).join('')}${ctl}</div>` : `<div class="pat"><div>${r.pat.map((_, i) => btn(i)).join('→')}→<small>くり返し</small>${ctl}</div></div>`;
}
/* 並びのマスを押した時に切り替わる候補（出社・テレとその類） */
const patKinds = () => ['', ...listEnt('kind').filter(k => !k.furi && ['office', 'tele'].includes(k.am) && ['office', 'tele'].includes(k.pm)).map(k => k.id)];

const histTable = (l, go) => `<table class="sheet"><thead><tr><th style="width:120px">日時</th><th style="width:110px">変更した人</th><th style="width:110px">種類</th><th style="width:210px">対象</th><th style="width:100px">項目</th><th style="width:150px">変更前</th><th style="width:210px">変更後</th><th style="width:76px">操作</th></tr></thead><tbody>${l.map(x => { const s = go && x.t === 'cell' && splitCell(x.id); return `<tr><td>${keyOf(new Date(x.at)).slice(0, 4)}/${fmtAt(x.at)}</td><td>${esc(x.byName || '（不明）')}</td><td>${esc(typeLabel(x.t))}</td><td>${s ? `<button class="link" data-go="${esc(s.owner)}|${s.date}">${esc(x.w)}</button>` : esc(x.w)}</td><td>${esc(x.f)}</td><td class="wrap">${esc(x.b) || '<span class="hint">（空欄）</span>'}</td><td class="wrap">${esc(x.a) || '<span class="hint">（空欄）</span>'}</td><td>${esc(x.v)}</td></tr>`; }).join('')}</tbody></table>`;
/* 競合1件分。シートと小窓の両方で使う */
function confHtml({ t, e, f, cand }, i) {
  const s = t === 'cell' && splitCell(e.id), show = v => t === 'arule' || v === '' || v == null ? valueLabel(t, f, v, e) || '（空欄）' : v === true ? 'はい' : v === false ? 'いいえ' : valueLabel(t, f, v, e) || '（空欄）';
  return `<section class="conf"><h3>${s ? esc(`${ownerName(s.owner)}　${mdw(s.date)}`) : esc(`${typeLabel(t)}「${targetLabel(t, e)}」`)}　${esc(fieldLabel(t, f))}${s ? `<button type="button" data-go="${esc(s.owner)}|${s.date}">表で見る</button>` : ''}</h3><div class="cands">${cand.map((c, j) => `<div class="cand"><b>${esc(show(c.v))}</b><small>${j === 0 ? '★ ' : ''}${esc(memberName(c.by) || '（利用者未設定）')}さん　${fmtAt(c.at)}</small><button type="button" data-cf="${i}|${j}">こちらを残す</button></div>`).join('')}${f === 'text' && cand.every(c => c.v) ? `<div class="cand"><b>${esc(cand.map(c => c.v).join(' ／ '))}</b><small>${cand.length > 2 ? '全部' : '両方'}をつなげる</small><button type="button" data-cf="${i}|both">${cand.length > 2 ? '全部' : '両方'}残す</button></div>` : ''}</div></section>`;
}
const confName = (t, e, f) => { const s = t === 'cell' && splitCell(e.id); return `${s ? `${ownerName(s.owner)}　${mdw(s.date)}` : `${typeLabel(t)}「${targetLabel(t, e)}」`}　${fieldLabel(t, f)}`; };
/* 押し間違い・連打で決まらないように、決めるボタンは少しの間押せず、最初は「やめる」を選んでおく */
const sureDlg = async (title, html, yes) => (await dlg(title, html, [['ok', yes], ['', 'やめる']], { init: d => { const [ok, no] = d.querySelectorAll('footer button'); ok.disabled = true; no.autofocus = true; setTimeout(() => { ok.disabled = false; }, 700); } })).v === 'ok';
const nowConf = c => listConflicts().find(x => x.t === c.t && x.e.id === c.e.id && x.f === c.f && CRDT.same(x.cand.map(o => o.v), c.cand.map(o => o.v)));
/* 選んだ内容を確かめてから決める。決めたら true */
async function pickConf(c, j) {
  if (!c) return false; const { t, e, f, cand } = c, v = j === 'both' ? cand.map(x => x.v).join(' ／ ') : cand[+j].v, L = x => candLabel(t, f, x, e), lost = j === 'both' ? [] : cand.filter((_, i) => i !== +j);
  if (!await sureDlg('この内容に決めますか？', `<p>${esc(confName(t, e, f))}</p><table class="sheet"><tbody><tr><th class="nm">残す</th><td><b>${esc(L(v))}</b></td></tr>${lost.length ? `<tr><th class="nm">残さない</th><td>${lost.map(x => `${esc(L(x.v))}<small>（${esc(memberName(x.by) || '利用者未設定')}さん）</small>`).join('<br>')}</td></tr>` : ''}</tbody></table><p class="hint">決めた後でも、取り消して選び直せます。</p>`, 'この内容に決める')) return false;
  if (!nowConf(c)) { toast('確認している間に、内容が変わりました。もう一度選んでください', 'warn'); return false; }
  commit([{ t, id: e.id, patch: { [f]: v } }], { via: '競合の解決' });
  toast(`「${L(v)}」に決めました`, '', { label: '取り消す', fn: () => cancelConf({ t, id: e.id, c: { f, v, c: cand } }) }); return true;
}
async function pickAllConf() {
  const l = listConflicts(); if (!l.length || !await sureDlg('すべて新しい方に決めますか？', `<p>${l.length}件の競合を、まとめて新しい方（★）に決めます。</p><table class="sheet"><tbody>${l.map(c => `<tr><th class="nm">${esc(confName(c.t, c.e, c.f))}</th><td><b>${esc(candLabel(c.t, c.f, c.cand[0].v, c.e))}</b></td></tr>`).join('')}</tbody></table><p class="hint">決めた後でも、下の一覧から1件ずつ取り消せます。</p>`, `${l.length}件をまとめて決める`)) return;
  const ok = l.filter(nowConf); commit(ok.map(c => ({ t: c.t, id: c.e.id, patch: { [c.f]: c.cand[0].v } })), { via: '競合の解決' }); toast(ok.length < l.length ? `${ok.length}件を決めました。残りは、確認している間に内容が変わりました` : `${ok.length}件を決めました`);
}
function cancelConf(r) { const no = whyNotUndo(r); if (no) return toast(`取り消せません（${no}）`, 'warn'); undoConf(r); toast('競合に戻しました。もう一度選べます'); }
/* 競合シートの下に出す、解決した記録。同じ項目を何度か解決した時は、最後の1回だけ取り消せる */
function solvedHtml() {
  const l = hist.done; if (!l) return '<p class="hint">読み込んでいます…</p>'; if (!l.length) return '<p class="none">この3か月に解決した競合はありません。</p>'; const seen = new Set();
  return `<table class="sheet"><thead><tr><th style="width:120px">決めた日時</th><th style="width:110px">決めた人</th><th style="width:220px">対象</th><th style="width:90px">項目</th><th style="width:240px">候補</th><th style="width:150px">残した内容</th><th style="width:140px"></th></tr></thead><tbody>${l.map((x, i) => { const k = [x.t, x.id, x.c.f].join('|'), old = seen.has(k), no = old ? '選び直し済み' : whyNotUndo(x); seen.add(k); return `<tr><td>${keyOf(new Date(x.at)).slice(0, 4)}/${fmtAt(x.at)}</td><td>${esc(x.byName || '（不明）')}</td><td>${esc(x.w)}</td><td>${esc(x.f)}</td><td class="wrap">${esc(x.b)}</td><td class="wrap"><b>${esc(x.a)}</b></td><td class="ops">${no ? `<span class="hint">${no}</span>` : `<button data-cfundo="${i}">取り消す</button>`}</td></tr>`; }).join('')}</tbody></table>`;
}
/* マスの競合を、その場で選ぶ。戻り値は、選んだら true */
async function openConf(id) {
  const l = listConflicts().filter(c => c.t === 'cell' && c.e.id === id); if (!l.length) return false; let done = false;
  await dlg('どれを残しますか？', `<p>お互いの変更を見ないまま、同じマスが${Math.max(...l.map(c => c.cand.length))}通りの内容に変えられました。残すものを選んでください。</p>${l.map(confHtml).join('')}`, [['', 'あとで']], { init: d => { d.querySelectorAll('[data-go]').forEach(b => b.remove()); d.addEventListener('click', async e => { const x = e.target.dataset.cf, box = e.target.closest('.conf'); if (!x) return; const [i, j] = x.split('|'); if (!await pickConf(l[+i], j)) { if (!nowConf(l[+i])) d.close(''); return; } done = true; box.remove(); if (!d.querySelector('.conf')) d.close(''); }); } });
  return done;
}
async function openCellHist(t, id, title) {
  let l; try { l = await loading('履歴を読み込んでいます…', async () => (await hist.read()).filter(x => x.t === t && x.id === id)); } catch (e) { return toast('履歴を読めません：' + e.message, 'warn'); }
  await dlg(`変更の履歴：${title}`, l.length ? `<div class="xs">${histTable(l)}</div>` : '<p>このマスの変更は、まだ記録されていません。</p>', [['', '閉じる']], { cls: 'wide' });
}

/* ---- 案内の画面 ---- */
async function openFurikae(mid, key) {
  const m = getEnt('member', mid); if (!m) return; const cur = furikae(mid).pair.get(key) || '';
  const cand = keysBetween(addKey(key < today() ? today() : key, 1), addKey(key < today() ? today() : key, 45)).filter(k => !isOff(k) && activeOn(m, k) && !cellOf(mid, k)?.kind).slice(0, 15);
  const chips = cand.map(k => { const c = countsOn(k), duty = dutiesOf(mid, k); const st = statusOf(m, k); return `<label class="day${duty.length ? ' dim' : ''}"><input type="radio" name="d" value="${k}"><b>${mdw(k)}</b><small>出社${c.office.n - (st.am === 'office' ? 1 : 0)}人・在席${c.work.n - 1}人${duty.length ? '・当番' : ''}</small></label>`; }).join('');
  const { v, d } = await dlg('振休の設定', `<p><b>${esc(m.name)}</b>さんの <b>${mdw(key)}</b> は振出（休日の出勤）です。対応する振休の日を選んでください。${cur ? `<br>今の振休：${mdw(cur)}` : ''}</p><div class="daygrid">${chips}</div><p><label>ほかの日を指定 <input type="date" name="x"></label></p><p class="hint">人数は、その日に休んだ場合の残りの人数です。</p>`, [['ok', '振休を設定'], ['later', 'あとで決める']], { init: x => { x.querySelector('[name=x]').oninput = () => x.querySelectorAll('[name=d]').forEach(r => { r.checked = false; }); } });
  if (v !== 'ok') { if (v === 'later') toast('振休が決まるまで「通知」に残ります'); return; }
  const k = d.querySelector('[name=x]').value || d.querySelector('[name=d]:checked')?.value; if (!isKey(k)) return toast('日付が選ばれていません', 'warn');
  if (isOff(k)) return toast(`${mdw(k)} は休日です。勤務日を選んでください`, 'warn'); if (!activeOn(m, k)) return toast('在籍期間外の日です', 'warn');
  const comp = listEnt('kind').find(x => x.furi === 'comp'); if (!comp) return toast('設定の「区分」で、振替が「振休」の区分を登録してください', 'warn');
  const had = kindOf(cellOf(mid, k)?.kind); if (had && had.furi !== 'comp' && !await confirmDlg('振休の設定', `${mdw(k)} には「${had.name}」が入っています。振休に置き換えますか？`, '置き換える')) return;
  const ops = [{ t: 'cell', id: cellId(mid, k), patch: { kind: comp.id, link: key } }]; if (cur && cur !== k) ops.push({ t: 'cell', id: cellId(mid, cur), patch: { kind: '', link: '' } });
  commit(ops); toast(`${mdw(k)} に振休を入れました`); afterEdit(ops, []);
}
async function openDuty(did, key) {
  const du = getEnt('duty', did); if (!du) return; const cur = dutyMember(du, key), near = keysBetween(addKey(key, -30), addKey(key, 30));
  const row = m => { const bad = dutyTrouble(du, m.id, key), n = near.filter(k => dutyMember(du, k) === m.id).length; return `<label class="pick${bad ? ' dim' : ''}"><input type="radio" name="m" value="${esc(m.id)}"${m.id === cur ? ' checked' : ''}><b>${esc(m.name)}</b><small>${bad ? esc(bad) : 'できます'}　前後30日の担当 ${n}回</small></label>`; };
  const list = members().filter(m => activeOn(m, key)).sort((a, b) => !!dutyTrouble(du, a.id, key) - !!dutyTrouble(du, b.id, key)), reg = dutyRegular(du, key);
  const { v, d } = await dlg(`${mdw(key)}「${du.name}」の担当`, `<div class="picks">${list.map(row).join('')}<label class="pick"><input type="radio" name="m" value="-"${dutyOverride(du, key) === '-' ? ' checked' : ''}><b>この日は当番なし</b></label></div>${reg ? `<p class="hint">順番どおりなら ${esc(memberName(reg))}さんです。</p>` : ''}<p class="chk pickwarn" role="status" hidden></p>`, [['ok', '決定'], ['', 'キャンセル']], { init: d => {
    const show = () => { const id = d.querySelector('[name=m]:checked')?.value, bad = id && id !== '-' && dutyTrouble(du, id, key), w = d.querySelector('.pickwarn'); w.hidden = !bad; w.textContent = bad ? `⚠ ${memberName(id)}さんは、この日「${bad}」です。${id === cur ? '' : '交代しても、'}引き継ぎが必要なままで、通知は消えません。` : ''; d.querySelector('footer button').textContent = bad && id !== cur ? 'それでも決める' : '決定'; };
    d.addEventListener('change', show); show();
  } });
  const m = d.querySelector('[name=m]:checked')?.value; if (v === 'ok' && m) commit([{ t: 'dutyday', id: dutyDayId(du, key), patch: { member: m === reg ? '' : m } }]); else return;
  const bad = m !== '-' && m !== cur && dutyTrouble(du, m, key); if (bad) toast(`${memberName(m)}さんに交代しましたが、まだ解消していません（${bad}）`, 'warn');
}
async function openOrder(did) {
  const du = getEnt('duty', did); if (!du) return; let l = [...du.members.filter(x => getEnt('member', x))];
  const draw = d => { const rest = members().filter(m => !l.includes(m.id)); d.querySelector('.ord').innerHTML = `<ol>${l.map((x, i) => `<li>${esc(memberName(x))}<span><button type="button" data-o="${i}|-1">↑</button><button type="button" data-o="${i}|1">↓</button><button type="button" data-o="${i}|x">✕</button></span></li>`).join('')}</ol><p>${rest.map(m => `<button type="button" data-a="${esc(m.id)}">＋ ${esc(m.name)}</button>`).join(' ')}</p>`; };
  const { v } = await dlg(`「${du.name}」の順番`, '<p class="hint">開始日の当番が1番目の人です。並びを変えると、過去の日の担当も変わります。過去を残したい時は、今の当番に終了日を入れて、新しい当番を追加してください。</p><div class="ord"></div>', [['ok', '決定'], ['', 'キャンセル']], { init: d => { draw(d); d.querySelector('.ord').onclick = e => { const b = e.target.closest('button'); if (!b) return; if (b.dataset.a) l.push(b.dataset.a); else { const [i, a] = b.dataset.o.split('|'), n = +i; if (a === 'x') l.splice(n, 1); else { const j = n + +a; if (j >= 0 && j < l.length) [l[n], l[j]] = [l[j], l[n]]; } } draw(d); }; } });
  if (v === 'ok') commit([{ t: 'duty', id: did, patch: { members: l } }]);
}
async function openMove(id) {
  const m = getEnt('member', id); if (!m) return; const mv = movesOf(m), T = v => opt(teamOpts(), v);
  const row = (k, t) => `<p class="mvr"><input type="date" value="${k}" aria-label="変わる日"> から <select aria-label="新しい班">${T(t)}</select> <button type="button" data-x>✕</button></p>`;
  const { v, d } = await dlg(`${m.name}さんの班変更`, `<p>最初の班 <select name="t0">${T(m.team)}</select></p><div class="mvs">${mv.map(x => row(x[0], x[1])).join('')}${mv.length ? '' : row('', '')}</div><p><button type="button" data-more>＋ 班変更を追加</button></p><p class="hint">退職や別の部署へ移る時は、班変更ではなく、メンバーシートの「在籍終了」に日付を入れてください。日付が空の行は無視します。</p>`, [['ok', '決定'], ['', 'キャンセル']], { init: x => { x.onclick = e => { if (e.target.dataset.x !== undefined) e.target.closest('p').remove(); if (e.target.dataset.more !== undefined) x.querySelector('.mvs').insertAdjacentHTML('beforeend', row('', '')); }; } });
  if (v === 'ok') commit([{ t: 'member', id, patch: { team: d.querySelector('[name=t0]').value, moves: [...d.querySelectorAll('.mvr')].map(p => [p.querySelector('input').value, p.querySelector('select').value]).filter(x => isKey(x[0])).sort((a, b) => a[0] < b[0] ? -1 : 1).map(x => x.join('|')) } }]);
}
async function openFilter() {
  const { v, d } = await dlg('表示する人', `<p><button type="button" data-all="1">すべて選ぶ</button> <button type="button" data-all="0">すべて外す</button> ${groupOpts().slice(1).map(([g, n]) => `<button type="button" data-tm="${esc(g)}">${esc(n)}だけ</button>`).join(' ')} <button type="button" data-tm="mgr">管理職だけ</button></p><div class="checks">${members().filter(m => activeIn(m, ...rangeOf(ui.sheet === 'lh' ? 'lh' : 'cal')) || ui.hidden.includes(m.id)).map(m => `<label><input type="checkbox" value="${esc(m.id)}"${ui.hidden.includes(m.id) ? '' : ' checked'}> ${esc(m.name)} <small>${esc(unitName(m))}</small></label>`).join('')}</div><p class="hint">この端末の表示だけが変わります。人数の集計や通知は、表示していない人も含みます。</p>`, [['ok', 'OK'], ['', 'キャンセル']], { init: x => { x.onclick = e => { const b = e.target.dataset; if (b.all) x.querySelectorAll('.checks input').forEach(i => { i.checked = b.all === '1'; }); if (b.tm) x.querySelectorAll('.checks input').forEach(i => { const m = getEnt('member', i.value); i.checked = b.tm === 'mgr' ? m.mgr : inGroup(m, b.tm); }); }; } });
  if (v === 'ok') { ui.hidden = [...d.querySelectorAll('.checks input:not(:checked)')].map(i => i.value); saveUi(); refresh(); }
}
const whoText = m => `${m.name}（${[isOwn(m) ? 'プロパー' : '', unitName(m), m.mgr ? '管理職' : ''].filter(Boolean).join('・')}）`;
/* 最初の1回だけ、自分を選ぶ。選んだ後は変えられない */
async function openWho() {
  while (!getEnt('member', ui.me)) {
    const list = members().filter(m => !m.to || m.to >= today()); if (!list.length) return selfRegister();
    const gs = [...new Set(list.map(m => unitName(m)))];
    const { v, d } = await dlg('あなたはどなたですか？', `<p>一覧から自分を選んでください。変更した人の記録などに使います。</p>${gs.map(g => `<h3>${esc(g || '班なし')}</h3><div class="checks">${list.filter(m => unitName(m) === g).map(m => `<label class="pick"><input type="radio" name="m" value="${esc(m.id)}"><b>${esc(m.name)}</b>${m.mgr ? '<small>管理職</small>' : ''}</label>`).join('')}</div>`).join('')}<p class="hint">一覧にいない時は、先に使い始めたプロパーの人に「メンバー」シートへの登録を頼み、「一覧を読み込み直す」を押してください。</p>`, [['ok', 'この人として始める'], ['again', '一覧を読み込み直す']], { lock: true });
    if (v === 'again') { await loading('一覧を読み込んでいます…', () => sync.run(true)); continue; }
    const m = getEnt('member', d.querySelector('[name=m]:checked')?.value); if (!m) { toast('名前を選んでください', 'warn'); continue; }
    if (await sureWho(m)) setMe(m.id);
  }
}
const sureWho = m => confirmDlg('この内容で始めますか？', `利用者：${whoText(m)}\n\nこれ以降、この端末での変更は、この人のものとして記録します。始めた後は、利用者を変えられません。`, 'この人として始める');
/* 最初の1人が、自分を登録して始める */
async function selfRegister() {
  const { v, d } = await dlg('自分を登録する', '<div class="form"><label>あなたの名前<input name="n" autofocus autocomplete="off"></label><label>管理職<input type="checkbox" name="g"></label></div><p class="hint">プロパーとして登録します。ほかの人は、この後「メンバー」シートで登録してください。</p>', [['ok', '登録して始める'], ['', '戻る']], { init: (x, close) => { x.querySelector('[name=n]').onkeydown = e => { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); close('ok'); } }; } });
  const n = d.querySelector('[name=n]').value.trim(); if (v !== 'ok') return; if (!n) return toast('名前を入れてください', 'warn');
  const m = { ...FIELDS.member, name: n, mgr: d.querySelector('[name=g]').checked, order: members().length + 1 }; if (!await sureWho(m)) return; const id = uid('m'); setMe(id); commit([{ t: 'member', id, patch: m }]); setSheet('member'); toast('続けて、班・会社・メンバーを登録してください');
}
async function whoInfo() {
  const m = getEnt('member', ui.me); if (!m) return firstSteps();
  if ((await dlg('この端末の利用者', `<p><b>${esc(whoText(m))}</b></p><p>利用者は変えられません。間違えて選んだ時や、パソコンを別の人に渡す時は、この端末のデータを消して最初からやり直してください（共有フォルダの内容は消えません）。</p>`, [['', '閉じる'], ['wipe', 'この端末のデータを消す…']])).v === 'wipe') await CMD.wipe();
}
