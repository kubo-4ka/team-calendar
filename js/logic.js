'use strict';
/* 休日・既定・在席・当番・休暇・通知の計算（画面には触らない） */

/* ---- 休日 ---- */
/* 決め方ごとに、「祝日のルール」のどの項目を使うか */
const HR_TYPE = { date: '毎年同じ日', nth: '第何○曜日', spring: '春分の日（計算）', autumn: '秋分の日（計算）', sub: '日曜と重なった祝日の振替', between: '祝日にはさまれた日' };
const HR_USE = { mon: ['date', 'nth'], day: ['date'], wk: ['nth'], wd: ['nth'] };
const hrOn = (r, k) => (!r.from || r.from <= k) && (!r.to || k <= r.to);
/* そのルールの、その年の日付。ない年は空（春分・秋分は近似式） */
function hrDate(r, y) {
  const k = (m, d) => { const x = `${y}-${pad(m)}-${pad(d)}`; return isKey(x) ? x : ''; }, eq = b => Math.floor(b + 0.242194 * (y - 1980) - Math.floor((y - 1980) / 4));
  if (r.type === 'date') return k(r.mon, r.day); if (r.type === 'spring') return k(3, eq(20.8431)); if (r.type === 'autumn') return k(9, eq(23.2488)); if (r.type !== 'nth' || !k(r.mon, 1)) return '';
  if (r.wk === 5) { const e = monthEndKey(`${y}-${pad(r.mon)}`); return addKey(e, -((dow(e) - r.wd + 7) % 7)); }
  return k(r.mon, 1 + (r.wd - dow(k(r.mon, 1)) + 7) % 7 + (r.wk - 1) * 7);
}
/* 「祝日のルール」から作る1年分。日付 → { name, rule }。振替とはさまれた日は国民の祝日だけを元にする */
const yearHolidays = year => memo('hy:' + year, () => {
  const m = new Map(), l = listEnt('hrule'), put = (k, r) => { if (k && hrOn(r, k) && !m.has(k)) m.set(k, { name: r.name || '休日', rule: r }); }, special = (t, k) => l.find(r => r.type === t && hrOn(r, k));
  for (const r of l) if (r.nat) put(hrDate(r, year), r);
  const base = [...m.keys()].sort();
  for (const d of base) { const n = addKey(d, 1), r = m.has(addKey(d, 2)) && !m.has(n) && dow(n) !== 0 && special('between', n); if (r) put(n, r); }
  for (const d of base) { if (dow(d) !== 0) continue; let n = addKey(d, 1); while (m.has(n)) n = addKey(n, 1); const r = special('sub', n); if (r) put(n, r); }
  for (const r of l) if (!r.nat) put(hrDate(r, year), r);
  return m;
});
/* ルールの書き間違い */
function hruleCheck() {
  const out = [], l = listEnt('hrule'), y = +today().slice(0, 4);
  for (const r of l) {
    const n = `「${r.name || '（名前なし）'}」`;
    if (r.from && r.to && r.to < r.from) out.push(`${n}は、終了日が開始日より前なので、1日も出ません`);
    else if (HR_USE.mon.includes(r.type) && !Array.from({ length: 8 }, (_, i) => hrDate(r, y + i)).some(Boolean)) out.push(`${n}の日付（${r.mon}月${r.type === 'date' ? r.day + '日' : ''}）は、ありません`);
  }
  for (const [i, a] of l.entries()) for (const b of l.slice(i + 1)) if (a.name && a.name === b.name && a.nat && b.nat && (a.from || '0') <= (b.to || '9999-12-31') && (b.from || '0') <= (a.to || '9999-12-31')) out.push(`「${a.name}」が2つあり、期間が重なっています。前の行の終了日を、次の行の開始日より前にしてください`);
  return out;
}
function holidayInfo(key) {
  const m = memo('hol', () => { const once = new Map(); for (const h of listEnt('holiday')) if (isKey(h.date)) once.set(h.date, h); return once; }), h = m.get(key);
  if (h) return h.work ? { name: '', work: true, own: h } : { name: h.name || '休日', own: h };
  return yearHolidays(+key.slice(0, 4)).get(key) || null;
}
const holidayName = key => holidayInfo(key)?.name || '';
const isOff = key => memo('off:' + key, () => { const h = holidayInfo(key); return h ? !h.work : [0, 6].includes(dow(key)); });
/* 今日から何営業日先か（当日は0） */
function workdaysAhead(key, from = today()) { let n = 0; for (let k = addKey(from, 1); k <= key; k = addKey(k, 1)) if (!isOff(k)) n++; return n; }

/* ---- メンバー ---- */
const members = () => listEnt('member');
const activeOn = (m, key) => (!m.from || m.from <= key) && (!m.to || key <= m.to);
const activeIn = (m, a, b) => (!m.from || m.from <= b) && (!m.to || a <= m.to);
const memberName = id => store.ents.member.get(id)?.name || (id ? '（不明）' : '');
/* 表に出す短い名前。mode: full フルネーム / last 苗字だけ / disp 表示名（未登録なら苗字。同じ苗字の人がいればフルネーム） */
const surname = m => m.name.trim().split(/[\s　]+/)[0];
const surnameCount = () => memo('surname', () => { const c = new Map(); for (const m of members()) c.set(surname(m), (c.get(surname(m)) || 0) + 1); return c; });
const shortOf = (m, mode) => mode === 'full' ? m.name : mode === 'last' ? surname(m) : m.disp.trim() || (surnameCount().get(surname(m)) > 1 ? m.name : surname(m));
const shortName = (id, mode) => { const m = store.ents.member.get(id); return m ? shortOf(m, mode) : memberName(id); };
const teamName = id => store.ents.team.get(id)?.name || '';
const companyName = id => store.ents.company.get(id)?.name || '';
/* 自社（プロパー）か。年次・特別休暇・大型連休の管理は、自社の人だけを対象にする */
const isOwn = m => { const c = m.company && getEnt('company', m.company); return !c || c.own; };
/* その日の班。班変更の履歴があれば、その日より前の最後に変わった班 */
const movesOf = m => m.moves.map(x => x.split('|')).filter(x => isKey(x[0])).sort((a, b) => a[0] < b[0] ? -1 : 1);
const teamOf = (m, key = today()) => m.moves.length ? movesOf(m).filter(x => x[0] <= key).at(-1)?.[1] ?? m.team : m.team;
/* 範囲の指定：'' 全体 / own 自社 / c-会社ID / 班ID */
const inGroup = (m, g, key) => !g || (g === 'own' ? isOwn(m) : g.startsWith('c-') ? m.company === g.slice(2) : teamOf(m, key) === g);
const groupName = g => !g ? '全体' : g === 'own' ? 'プロパー' : g.startsWith('c-') ? companyName(g.slice(2)) : teamName(g) + '班';
const unitName = (m, key) => teamName(teamOf(m, key)) || companyName(m.company); // 表の「班」の列。班がなければ会社名
const kindOf = id => store.ents.kind.get(id) || null;

/* ---- 出社・テレワークの既定 ---- */
function ruleKind(r, key) {
  if (!r.pat.length) return '';
  if (r.type === 'weekly') { // 週パターン。開始日のある週を1週目とし、週数分を繰り返す（月曜始まり）
    const weeks = Math.max(1, Math.floor(r.pat.length / 7)), mon = k => addKey(k, -((dow(k) + 6) % 7));
    return r.pat[(Math.floor(dayDiff(mon(r.from), key) / 7) % weeks) * 7 + (dow(key) + 6) % 7] || '';
  }
  // 勤務日ごと：開始日から数えた勤務日の順番で繰り返す（休日は数えない）
  const c = memo('ruleseq:' + r.id, () => ({ at: addKey(r.from, -1), n: 0, map: new Map() }));
  while (c.at < key) { c.at = addKey(c.at, 1); c.map.set(c.at, c.n); if (!isOff(c.at)) c.n++; }
  return r.pat[c.map.get(key) % r.pat.length] || '';
}
function ruleFor(target, key) {
  const l = memo('rules:' + target, () => listEnt('rule').filter(r => r.target === target && isKey(r.from)).sort((a, b) => a.from < b.from ? 1 : -1));
  const r = l.find(x => x.from <= key && (!x.to || key <= x.to));
  return r ? ruleKind(r, key) : '';
}
const teamRule = (tid, key) => isOff(key) || !tid ? '' : ruleFor('t-' + tid, key);
/* 班の既定。班の行に直接入れた日（不定期）があれば、それを優先する */
const teamDefault = (tid, key) => cellOf('t-' + tid, key)?.kind || teamRule(tid, key);
const defaultKind = (m, key) => isOff(key) ? '' : ruleFor(m.id, key) || (m.company && ruleFor('c-' + m.company, key)) || teamDefault(teamOf(m, key), key);

/* その日の午前・午後の居場所：office / tele / away / off（休日） */
function statusOf(m, key) {
  return memo(`st:${m.id}:${key}`, () => {
    const off = isOff(key), d = kindOf(defaultKind(m, key)), k = kindOf(cellOf(m.id, key)?.kind);
    const base = h => off ? 'off' : d && d[h] !== 'base' ? d[h] : 'office'; // 既定が未設定なら出社とみなす
    const half = h => k && k[h] !== 'base' ? (off && k[h] === 'away' && !k.work ? 'off' : k[h]) : base(h);
    return { am: half('am'), pm: half('pm') };
  });
}
/* 人数。午前と午後で違う時は、少ない方を採る（午後だけ誰もいない日にも気付けるように） */
function countsOn(key, team = '') {
  return memo(`cnt:${key}:${team}`, () => {
    const l = members().filter(m => activeOn(m, key) && inGroup(m, team, key)), mg = l.filter(m => m.mgr);
    const c = (list, ok) => { const a = list.filter(m => ok(statusOf(m, key).am)).length, p = list.filter(m => ok(statusOf(m, key).pm)).length; return { n: Math.min(a, p), am: a, pm: p }; };
    const off = s => s === 'office', wk = s => s === 'office' || s === 'tele';
    return { total: l.length, mgr: mg.length, office: c(l, off), work: c(l, wk), mgrOffice: c(mg, off), mgrWork: c(mg, wk) };
  });
}
const TARGETS = { office: '出社人数', work: '在席人数（出社＋テレ）', mgrOffice: '管理職の出社人数', mgrWork: '管理職の在席人数（出社＋テレ）' };

/* ---- 振出と振休の対応 ---- */
const cellsByOwner = () => memo('byOwner', () => { const m = new Map(); for (const e of store.ents.cell.values()) { if (!e.kind && !e.text && !e.av) continue; const s = splitCell(e.id); if (!m.has(s.owner)) m.set(s.owner, []); m.get(s.owner).push({ ...s, e }); } for (const l of m.values()) l.sort((a, b) => a.date < b.date ? -1 : 1); return m; });
const isFuriOut = (key, k) => !!k && (k.furi === 'out' || (k.work && isOff(key)));
function furikae(mid) {
  return memo('furi:' + mid, () => {
    const l = cellsByOwner().get(mid) || [], outs = l.filter(c => isFuriOut(c.date, kindOf(c.e.kind))).map(c => c.date), comps = l.filter(c => kindOf(c.e.kind)?.furi === 'comp');
    const pair = new Map(), rest = [];
    for (const c of comps) if (c.e.link && outs.includes(c.e.link) && !pair.has(c.e.link)) pair.set(c.e.link, c.date); else rest.push(c.date);
    for (const o of outs) if (!pair.has(o) && rest.length) pair.set(o, rest.shift()); // 対応の指定がない振休は、古い振出から順に当てる
    return { pair, open: outs.filter(o => !pair.has(o)), spare: rest };
  });
}

/* ---- 当番 ---- */
const dutyDayId = (d, key) => `${d.id}_${key}`;
function dutyOccurs(d, key) {
  if (!d.days.length || !isKey(d.from) || key < d.from || (d.to && key > d.to) || !d.days.includes(dow(key))) return false;
  if (holidayName(key)) return false; // 祝日は飛ばす。土日は曜日に選んだ時だけ対象
  const w = Math.floor((dayDiff(d.from, key) + (dow(d.from) + 6) % 7) / 7);
  return w % Math.max(1, num(d.every, 1)) === 0;
}
/* 規則どおりの担当。交代の回数を開始日から数え、在籍していない人は次の人へ送る */
function dutyRegular(d, key) {
  if (!dutyOccurs(d, key) || !d.members.length) return '';
  const c = memo('dutyseq:' + d.id, () => ({ at: addKey(d.from, -1), n: -1, last: '', map: new Map() }));
  while (c.at < key) {
    c.at = addKey(c.at, 1); if (!dutyOccurs(d, c.at)) continue;
    const g = d.unit === 'month' ? c.at.slice(0, 7) : d.unit === 'week' ? addKey(c.at, -((dow(c.at) + 6) % 7)) : c.at;
    if (g !== c.last) { c.last = g; c.n++; }
    c.map.set(c.at, c.n);
  }
  for (let i = 0, n = c.map.get(key); i < d.members.length; i++) { const m = getEnt('member', d.members[(n + i) % d.members.length]); if (m && activeOn(m, key)) return m.id; }
  return '';
}
const dutyOverride = (d, key) => getEnt('dutyday', dutyDayId(d, key))?.member || '';
const dutyMember = (d, key) => { const o = dutyOverride(d, key); return o === '-' ? '' : o || dutyRegular(d, key); };
const dutiesOf = (mid, key) => memo(`dof:${key}`, () => listEnt('duty').map(d => [d, dutyMember(d, key)])).filter(x => x[1] === mid).map(x => x[0]);
/* 当番を務められない理由。問題なければ '' */
function dutyTrouble(d, mid, key) {
  const m = getEnt('member', mid); if (!m) return '担当者が未登録';
  if (!activeOn(m, key)) return '在籍期間外';
  const s = statusOf(m, key), k = kindOf(cellOf(mid, key)?.kind)?.name;
  if (s.am === 'away' || s.pm === 'away') return k || '不在';
  if (d.office && (s.am === 'tele' || s.pm === 'tele')) return 'テレワーク（出社が必要な当番）';
  return '';
}

/* ---- 休暇の予実 ---- */
const fyOf = key => { const y = +key.slice(0, 4), s = num(cfg().fyStart, 4); return +key.slice(5, 7) >= s ? y : y - 1; };
const fyMonths = fy => Array.from({ length: 12 }, (_, i) => addMonths(`${fy}-${pad(num(cfg().fyStart, 4))}`, i));
const fyRange = fy => { const m = fyMonths(fy); return [m[0] + '-01', monthEndKey(m[11])]; };
function usage(mid, use, a, b) {
  return (cellsByOwner().get(mid) || []).filter(c => c.date >= a && c.date <= b && !isOff(c.date)).map(c => ({ date: c.date, k: kindOf(c.e.kind) })).filter(x => typeof use === 'function' ? use(x.k?.use) : x.k?.use === use).map(x => ({ date: x.date, n: num(x.k.amount, 1) }));
}
const sumN = l => l.reduce((s, x) => s + x.n, 0);
function annual(m, fy) {
  return memo(`ann:${m.id}:${fy}`, () => {
    const t = today(), months = fyMonths(fy), [a, b] = fyRange(fy), p = getEnt('plan', `${m.id}-${fy}`) || FIELDS.plan, target = num(p.target, num(m.annual, num(cfg().annual)));
    const act = months.map(ym => activeIn(m, ym + '-01', monthEndKey(ym))), use = usage(m.id, 'annual', a, b);
    const fixed = months.reduce((s, _, i) => s + num(p['m' + i]), 0), auto = months.filter((_, i) => p['m' + i] === '' && act[i]).length;
    const plan = months.map((_, i) => p['m' + i] !== '' ? num(p['m' + i]) : act[i] && auto ? Math.max(0, target - fixed) / auto : 0);
    const real = months.map(ym => sumN(use.filter(u => u.date.startsWith(ym)))), taken = sumN(use.filter(u => u.date <= t)), total = sumN(use);
    const past = months.filter(ym => monthEndKey(ym) < t).length, left = months.filter((ym, i) => monthEndKey(ym) >= t && act[i]).length;
    const planCum = plan.slice(0, past).reduce((s, v) => s + v, 0), realCum = real.slice(0, past).reduce((s, v) => s + v, 0);
    return { target, plan, real, manual: months.map((_, i) => p['m' + i] !== ''), taken, future: total - taken, total, remain: Math.max(0, target - taken), short: Math.max(0, target - total), past, left, gap: round1(realCum - planCum), need: left ? round1(Math.max(0, target - taken) / left) : 0, avg: past ? round1(realCum / past) : 0 };
  });
}
/* その年度の、取れる期間。12月～翌5月のように年度をまたいでもよい。ない日（2/31など）は月末にする */
function slWindow(s, fy) {
  const [a, b] = fyRange(fy), next = (from, m, d) => { for (let y = +from.slice(0, 4); ; y++) { const ym = `${y}-${pad(m)}`, e = monthEndKey(ym), k = `${ym}-${pad(d)}`, x = k > e ? e : k; if (x >= from) return x; } };
  const from = s.fm ? next(a, s.fm, s.fd) : a; return { from, to: s.tm ? next(from, s.tm, s.td) : b };
}
/* その年度に使う特別休暇。同じ名前の決まりが2つ当てはまる時は、開始日の新しい方 */
const sleavesOf = fy => memo('sl:' + fy, () => { const l = listEnt('sleave').filter(s => { const w = slWindow(s, fy); return (!s.from || s.from <= w.to) && (!s.to || w.from <= s.to); }); return l.filter(s => !l.some(x => x !== s && x.name === s.name && (x.from || '') > (s.from || ''))); });
/* 区分の「消化する休暇」が、この休暇か。決まりが変わって行を分けた時のため、名前でも照合する */
const slUse = (s, use) => !!use && (use === s.id || store.ents.sleave.get(use)?.name === s.name);
const slKinds = s => listEnt('kind').filter(k => slUse(s, k.use));
function special(m, s, fy) {
  const { from, to } = slWindow(s, fy), u = usage(m.id, x => slUse(s, x), from, to), t = today(), target = num(s.target), taken = sumN(u.filter(x => x.date <= t)), total = sumN(u);
  return { from, to, target, taken, future: total - taken, total, short: Math.max(0, target - total), over: Math.max(0, total - target), days: u.filter(x => x.date > t).map(x => x.date), used: u.map(x => x.date) };
}
function sleaveCheck() {
  const out = [], l = listEnt('sleave');
  for (const s of l) { if (s.from && s.to && s.to < s.from) out.push(`「${s.name}」は、終了日が開始日より前なので、使われません`); if (!slKinds(s).length) out.push(`「${s.name}」に対応する区分がないため、取った日数を数えられません。「区分を作る」を押してください`); }
  l.forEach((a, i) => l.slice(i + 1).forEach(b => { if (a.name === b.name && (a.from || '0') <= (b.to || '9999-12-31') && (b.from || '0') <= (a.to || '9999-12-31')) out.push(`「${a.name}」が2つあり、開始日～終了日が重なっています。前の行の終了日を、次の行の開始日より前にしてください`); }));
  return out;
}
/* 予定の不足・超過を知らせ始める日。取れる期間が始まる slPre 日前（すぐ前の期間とつながっている時は、期間に入ってから） */
const slStart = (s, fy) => { const { from } = slWindow(s, fy); return slWindow(s, fy - 1).to >= addKey(from, -1) ? from : addKey(from, -num(cfg().slPre, 60)); };
/* 特別休暇の通知。p 予定の不足・超過（月ごと）／ q 期限が近いのに、既定日数をまだ取り終えていない
 * 本人向け（own）と管理職向けで文を変える。管理職向けは、数が多くなるものを1件にまとめる */
function sleaveAlerts(add) {
  const t = today(), lead = num(cfg().slLead, 30), ym = t.slice(0, 7), act = { sheet: 'leave' }, names = l => l.map(([m, x]) => `${m.name}さん（${x}）`).join('、');
  for (const fy of [fyOf(t) - 1, fyOf(t), fyOf(t) + 1]) for (const s of sleavesOf(fy)) {
    const w = slWindow(s, fy); if (t < slStart(s, fy) || t > w.to || num(s.target) <= 0 || !slKinds(s).length) continue;
    const pre = t < w.from, near = !pre && dayDiff(t, w.to) <= lead, end = mdw(w.to), span = pre ? `${mdw(w.from)}～${end}に取る休暇です（まだ期間の前です）` : `${end}までに取る休暇です`, key = `${s.id}-${w.to}`, short = [], sure = [];
    for (const m of members()) {
      if (!isOwn(m) || !activeOn(m, t) || !activeIn(m, w.from, w.to)) continue; const x = special(m, s, fy), ver = hashOf([x.used, cleared(m.id).filter(c => c[0] >= w.from && c[0] <= w.to)]), have = `既定日数${x.target}日に対して、取得済み${x.taken}日・予定${x.future}日`, own = (id, sev, title, detail) => add(id, sev, w.to, title, detail, [m.id], act, '', { own: true, ver }), mgr = (id, sev, title, detail) => add(id, sev, w.to, title, detail, 'mgr', act, '', { about: m.id, ver });
      if (x.over) { own(`p-o-${m.id}-${key}-${x.total}`, 'mid', `${s.name}が既定日数より${x.over}日多い`, `${have}です。多い分は、年次などほかの区分にするか、予定を見直してください`); mgr(`p-om-${m.id}-${key}-${x.total}`, 'mid', `${s.name}が既定日数より${x.over}日多い：${m.name}さん`, `${have}です。多い分の扱いを、本人と確かめてください`); }
      else if (near && x.short) { own(`q-s-${m.id}-${key}`, 'high', `${s.name}の期限が近く、予定が足りません`, `期限は${end}。${have}で、あと${x.short}日足りません。早めに予定を入れてください`); mgr(`q-sm-${m.id}-${key}`, 'high', `${s.name}の期限が近く、予定が不足：${m.name}さん`, `期限は${end}。${have}で、あと${x.short}日足りません。予定を入れてもらってください`); }
      else if (near && x.future) { const d = x.days.map(mdw).join('、'); sure.push([m, d]); own(`q-k-${m.id}-${key}`, 'low', `${s.name}を、予定どおり確実に取ってください`, `予定は${d}。取り終えると、既定日数の${x.target}日になります。もし予定を変える時は、期限の${end}までに入れ直してください`); }
      else if (x.short) { short.push([m, `あと${x.short}日`]); own(`p-s-${m.id}-${key}-${ym}`, 'low', `${s.name}の予定が足りません`, `${span}。${have}で、あと${x.short}日分の予定がありません。仕事の調整ができるうちに、予定を入れてください`); }
    }
    if (short.length) add(`p-sm-${key}-${ym}`, 'low', w.to, `${s.name}の予定が足りない人：${short.length}人`, `${span}。早めに予定を入れてもらってください。${names(short)}`, 'mgr', act, '', { ver: hashOf(short.map(([m, x]) => [m.id, x])) });
    if (sure.length) add(`q-km-${key}`, 'low', w.to, `${s.name}がこれからの人：${sure.length}人`, `予定は入っています。期限の${end}までに、確実に取ってもらってください。予定を変える時は、期限までに入れ直しが必要です。${names(sure)}`, 'mgr', act, '', { ver: hashOf(sure.map(([m]) => m.id)) });
  }
}

/* ---- 大型連休 ---- */
const lhList = () => memo('lhs', () => listEnt('lh').filter(l => isKey(l.from) && isKey(l.to)).sort((a, b) => a.from < b.from ? -1 : 1));
/* 回答がまだの日：休日なのに出社可否が空、または勤務日なのに区分が空 */
const lhMissing = (l, m) => keysBetween(l.from, l.to, 60).filter(k => { const c = cellOf(m.id, k); return activeOn(m, k) && isOff(k) && !c?.av && !c?.kind; });

/* ---- 通知 ---- 
 * to: 'all' プロパー全員 / 'mgr' 管理職 / [メンバーID] その人と管理職。own: 本人だけ（管理職には別の文で出す）/ about: 管理職向けのうち、本人には出さないもの */
/* 全員の通知を止める（ack）のは、止めた時の中身（ver）に対してだけ効く。中身が変われば、解除して改めて知らせる。
 * 年次→出社→年次のように元へ戻った時も気付けるよう、値だけでなく「いつの変更か」（最後に変えた端末と番号）も比べる */
const stampOf = (t, id, f) => { const d = store.ents[t].get(id)?.m.d[f]; return d ? d[0] + ':' + d[1] : ''; };
const cleared = mid => memo('cleared', () => { const m = new Map(); for (const e of store.ents.cell.values()) if (!e.kind && e.m.d.kind) { const { owner, date } = splitCell(e.id); if (!m.has(owner)) m.set(owner, []); m.get(owner).push([date, stampOf('cell', e.id, 'kind')]); } for (const l of m.values()) l.sort(); return m; }).get(mid) || []; // 区分を消したマス
function allAlerts() {
  return memo('alerts', () => {
    const t = today(), out = [], add = (id, sev, date, title, detail, to, act = null, rule = '', x = {}) => out.push({ id, sev, date, title, detail, to, act, rule, ...x, ...ackOf(id, x.ver) });
    const ackOf = (id, ver = '') => { const k = getEnt('ack', id); return !k?.on ? { ack: null, key: id } : k.ver === ver ? { ack: store.ents.ack.get(id), key: id } : { ack: null, key: `${id}~${stampOf('ack', id, 'ver')}` }; }; // key: 知らせ済みかを見分ける名前。確認済みが外れた時は、新しいお知らせとして扱う
    const rules = listEnt('arule').filter(r => r.on), duties = listEnt('duty'), maxLead = Math.max(0, ...rules.map(r => num(r.lead)), ...duties.map(d => num(d.lead)));
    let ahead = 0;
    for (let k = t, i = 0; i < 200; i++, k = addKey(k, 1)) {
      const off = isOff(k); if (i && !off) ahead++; if (ahead > maxLead) break;
      if (!off) for (const r of rules) {
        if (ahead > num(r.lead)) continue;
        const c = countsOn(k, r.team), base = r.target.startsWith('mgr') ? c.mgr : c.total, v = c[r.target]; if (!v || !base) continue;
        if (!(r.unit === '%' ? v.n * 100 <= num(r.max) * base : v.n <= num(r.max))) continue;
        const who = members().filter(m => activeOn(m, k) && inGroup(m, r.team, k) && (!r.target.startsWith('mgr') || m.mgr)).filter(m => { const s = statusOf(m, k), bad = x => r.target.endsWith('ffice') ? x !== 'office' : x === 'away'; return bad(s.am) || bad(s.pm); });
        add(`s-${r.id}-${k}-${v.n}`, v.n === 0 ? 'high' : 'mid', k, `${r.team ? groupName(r.team) + '：' : ''}${r.name || TARGETS[r.target]}`, `${TARGETS[r.target]} ${v.am === v.pm ? `${v.n}人` : `午前${v.am}人・午後${v.pm}人`}／${base}人中　（${who.slice(0, 12).map(m => `${m.name}:${kindOf(cellOf(m.id, k)?.kind)?.name || kindOf(defaultKind(m, k))?.name || ''}`).join('、')}${who.length > 12 ? ` ほか${who.length - 12}人` : ''}）`, r.to === 'mgr' ? 'mgr' : 'all', { go: k }, r.id, { ver: hashOf(who.map(m => { const e = store.ents.cell.get(cellId(m.id, k)); if (!e?.m.d.kind) return ''; const df = kindOf(defaultKind(m, k)), s = h => df && df[h] !== 'base' ? df[h] : 'office', ok = h => r.target.endsWith('ffice') ? s(h) === 'office' : s(h) !== 'away'; return !e.kind || ok('am') || ok('pm') ? stampOf('cell', e.id, 'kind') : ''; }).filter(Boolean)) }); // ver: 既定なら居るはずの人の、不在などの入力
      }
      for (const d of duties) {
        if (ahead > num(d.lead)) continue;
        const mid = dutyMember(d, k); if (!mid) continue;
        const why = dutyTrouble(d, mid, k);
        if (why) add(`d-${d.id}-${k}-${mid}`, ahead <= 1 ? 'high' : 'mid', k, `当番「${d.name}」の引き継ぎが必要`, `当番の${memberName(mid)}さんは ${why}`, [mid], { duty: d.id, key: k }, '', { ver: hashOf([why, stampOf('cell', cellId(mid, k), 'kind'), stampOf('dutyday', dutyDayId(d, k), 'member'), cellOf(mid, k)?.kind ? '' : stampOf('cell', cellId('t-' + teamOf(getEnt('member', mid) || FIELDS.member, k), k), 'kind')]) });
      }
    }
    for (const m of members()) {
      if (m.to && m.to < t) continue;
      for (const o of furikae(m.id).open) { const late = dayDiff(o, t) > num(cfg().furiDays, 30); add(`f-${m.id}-${o}`, late ? 'high' : 'mid', o, `振休が未設定：${m.name}さん`, `${mdw(o)} の振出（${kindOf(cellOf(m.id, o).kind)?.name}）に対応する振休がありません${late ? `（${num(cfg().furiDays, 30)}日を過ぎています）` : ''}`, [m.id], { furi: m.id, key: o }, '', { ver: hashOf([stampOf('cell', cellId(m.id, o), 'kind'), cleared(m.id), (cellsByOwner().get(m.id) || []).filter(c => !c.e.link && c.e.m.d.link).map(c => stampOf('cell', c.e.id, 'link'))]) }); }
      if (!isOwn(m)) continue;
      const fy = fyOf(t), a = annual(m, fy), lag = num(cfg().lag, 1);
      if (a.target && a.remain && a.past && lag > 0 && -a.gap >= lag) add(`y-${m.id}-${t.slice(0, 7)}`, 'low', '', `年次の取得が計画より遅れ：${m.name}さん`, `先月末までの実績は計画より ${round1(-a.gap)}日 少ない（平均 ${a.avg}日/月）。目標 ${a.target}日には、残り${a.left}か月で毎月 ${a.need}日 必要${a.future ? `（予定登録済み ${a.future}日）` : ''}`, [m.id], { sheet: 'leave' });
    }
    sleaveAlerts(add);
    for (const l of lhList()) {
      if (l.to < t || (isKey(l.due) ? dayDiff(t, l.due) > 7 : dayDiff(t, l.from) > num(cfg().lhLead, 20))) continue;
      const miss = members().filter(m => isOwn(m) && activeIn(m, l.from, l.to) && lhMissing(l, m).length);
      if (miss.length) add(`l-${l.id}`, 'mid', isKey(l.due) ? l.due : l.from, `「${l.name}」の出社可否が未回答`, `${isKey(l.due) ? `期限 ${mdw(l.due)}。` : ''}未回答：${miss.map(m => m.name).join('、')}`, miss.map(m => m.id), { sheet: 'lh', lh: l.id }, '', { ver: hashOf(miss.map(m => [m.id, lhMissing(l, m).map(k => [k, stampOf('cell', cellId(m.id, k), 'av'), stampOf('cell', cellId(m.id, k), 'kind')])])) });
    }
    const s = { high: 0, mid: 1, low: 2 };
    return out.sort((x, y) => (x.date || '9') < (y.date || '9') ? -1 : (x.date || '9') > (y.date || '9') ? 1 : s[x.sev] - s[y.sev]);
  });
}
/* 自分だけ非表示（この端末の設定 ui.mute）。中身が変わると印（ver）が変わるので、また出る */
const muteKey = a => `${a.id}|${a.ver || ''}`;
const splitMute = (l, mute) => { const m = new Set(mute || []); return { on: l.filter(a => !m.has(muteKey(a))), off: l.filter(a => m.has(muteKey(a))) }; };
/* 協力会社の人には通知しない */
function alertsFor(meId) { const me = getEnt('member', meId); if (me && !isOwn(me)) return []; return allAlerts().filter(a => !a.ack && (a.to === 'all' || (me && a.about !== meId && ((me.mgr && !a.own) || (Array.isArray(a.to) && a.to.includes(meId)))))); }

/* ---- パソコンの通知のタイミング（この端末だけの設定） ----
 * 種類は通知の id の頭文字。now 見つけた時 / start アプリを開いた時 / rep・at 定時 / lead 何営業日前から（日付が先にあるものだけ） */
const OS_KINDS = [
  ['s', '出社・在席の人数が少ない', { now: true, start: true, rep: 'work', at: '12:00', lead: 7 }],
  ['d', '当番の引き継ぎが必要', { now: true, start: true, rep: 'work', at: '12:00', lead: 7 }],
  ['l', '大型連休の出社可否が未回答', { now: false, start: false, rep: 'week', at: '12:00' }],
  ['f', '振休が未設定', { now: false, start: false, rep: 'last', at: '12:00' }],
  ['y', '年次の取得が計画より遅れ', { now: false, start: false, rep: 'first', at: '12:00' }],
  ['p', '特別休暇の予定が不足・超過', { now: false, start: false, rep: 'first', at: '12:00' }],
  ['q', '特別休暇の期限が近い（取り終えていない）', { now: true, start: false, rep: 'week', at: '12:00' }]
];
const OS_REP = [['', '定時には出さない'], ['work', '勤務日ごと'], ['day', '毎日（休日も）'], ['week', '毎週（最初の勤務日）'], ['first', '月初（最初の勤務日）'], ['last', '月末（最後の勤務日）'], ['both', '月初と月末']];
const osConf = (k, saved) => ({ ...OS_KINDS.find(x => x[0] === k)?.[2], ...saved?.[k] });
/* 今までに来た定時のうち、いちばん新しいもの（ミリ秒）。勤務日ごと・毎日は今日の分だけ、週・月の分は開いていなかった日の分もさかのぼる */
function osSlot(rep, at, now = Date.now()) {
  if (!rep || !/^\d\d:\d\d$/.test(at || '')) return 0;
  const t = keyOf(new Date(now)), ym = t.slice(0, 7), pm = addMonths(ym, -1), first = (a, b) => keysBetween(a, b).find(k => !isOff(k)), last = (a, b) => keysBetween(a, b).filter(k => !isOff(k)).at(-1);
  const mon = addKey(t, -((dow(t) + 6) % 7)), F = [pm, ym].map(m => first(m + '-01', monthEndKey(m))), L = [pm, ym].map(m => last(m + '-01', monthEndKey(m)));
  const days = { day: [t], work: isOff(t) ? [] : [t], week: [addKey(mon, -7), mon].map(k => first(k, addKey(k, 6))), first: F, last: L, both: [...F, ...L] }[rep] || [];
  return Math.max(0, ...days.filter(Boolean).map(k => new Date(+k.slice(0, 4), +k.slice(5, 7) - 1, +k.slice(8), +at.slice(0, 2), +at.slice(3)).getTime()).filter(x => x <= now));
}
/* 今、パソコンの通知に出すものを選ぶ。st: { ids 前に見た通知, at 前に調べた時刻, boot 開いた直後か }。ids は次に渡すもの */
function osPick(list, saved, st, now = Date.now()) {
  const conf = Object.fromEntries(OS_KINDS.map(([k]) => [k, osConf(k, saved)])), slot = Object.fromEntries(OS_KINDS.map(([k]) => { const s = osSlot(conf[k].rep, conf[k].at, now); return [k, s > st.at ? s : 0]; }));
  const near = list.filter(a => { const c = conf[a.id[0]]; return c && !(c.lead !== undefined && a.date && workdaysAhead(a.date) > num(c.lead)); });
  return { hit: near.filter(a => { const c = conf[a.id[0]]; return slot[a.id[0]] || (st.boot && c.start) || (c.now && !st.ids.includes(a.key || a.id)); }), ids: near.map(a => a.key || a.id), due: Object.values(slot).some(Boolean) };
}

/* 種類ごとの、①で決めた「何営業日前から」。n は通知の元になるものの数 */
const osLeads = k => (k === 's' ? listEnt('arule').filter(r => r.on) : listEnt('duty').filter(d => !d.to || d.to >= today())).map(x => num(x.lead));
/* a～b にある定時の日 */
function osDays(rep, a, b) {
  const all = keysBetween(addKey(a, -40), addKey(b, 40), 800), wk = all.filter(k => !isOff(k)), by = (f, last) => { const m = new Map(); for (const k of wk) if (last || !m.has(f(k))) m.set(f(k), k); return [...m.values()]; }, mon = k => k.slice(0, 7);
  const l = { day: all, work: wk, week: by(k => addKey(k, -((dow(k) + 6) % 7))), first: by(mon), last: by(mon, true), both: [...by(mon), ...by(mon, true)] }[rep] || [];
  return l.filter(k => a <= k && k <= b).sort();
}
/* 定時だけで1日も漏らさないために必要な「何営業日前から」（この先1年で、定時の間がいちばん空く所に合わせる） */
const osNeed = rep => memo('osNeed:' + rep, () => { const t = today(), wk = keysBetween(t, addKey(t, 366), 400).filter(k => !isOff(k)), at = osDays(rep, t, addKey(t, 366)).map(k => wk.indexOf(k)).filter(i => i >= 0); return Math.max(0, ...at.slice(1).map((x, i) => x - at[i] - 1)); });
/* ①（チーム共通）と②（この端末）の食い違い。cap ②の日数の上限 / off 今は通知の元がない理由 / warn 出ない・見逃すおそれ */
function osCheck(k, saved) {
  const c = osConf(k, saved), t = today(), r = { cap: null, off: '', warn: '' }, timed = c.rep && !c.now && !c.start;
  const missed = l => l.filter(x => x.b >= t && !osDays(c.rep, x.a, x.b).length).map(x => `${x.name}（${mdw(x.b)}）`);
  let miss = [];
  if (k === 's' || k === 'd') {
    const l = osLeads(k); if (!l.length) r.off = k === 's' ? '①に有効な条件がないため、出ません' : '当番が登録されていないため、出ません';
    else {
      r.cap = Math.max(...l); const min = Math.min(c.lead, ...l), need = timed ? osNeed(c.rep) : 0;
      if (min < need) r.warn = `定時の間が最大${need}営業日空くのに、${min}営業日前からしか対象にならないものがあり、見逃す日が出ます。定時を増やすか、「見つけた時」にも印を付けてください`;
    }
  } else if (k === 'y') { if (num(cfg().lag, 1) <= 0) r.off = '①で「通知しない（0）」にしているため、出ません'; }
  else if (k === 'l') {
    const l = lhList().filter(x => x.to >= t); if (!l.length) r.off = 'これからの大型連休が登録されていないため、出ません';
    if (timed) miss = missed(l.map(x => isKey(x.due) ? { name: x.name, a: addKey(x.due, -7), b: x.due } : { name: x.name, a: addKey(x.from, -num(cfg().lhLead, 20)), b: x.from }));
  } else if (k === 'p' || k === 'q') {
    const fy = fyOf(t), n = num(cfg().slLead, 30); if (!listEnt('sleave').length) r.off = '特別休暇が登録されていないため、出ません';
    if (timed) miss = missed([fy - 1, fy, fy + 1].flatMap(y => sleavesOf(y).map(s => { const w = slWindow(s, y), x = addKey(w.to, -n), q = x > w.from ? x : w.from; return k === 'q' ? { name: s.name, a: q, b: w.to } : { name: s.name, a: slStart(s, y), b: addKey(q, -1) }; })).filter(x => x.a <= x.b));
  }
  if (miss.length) r.warn = `①の通知の期間に定時が1度も来ないものがあります：${miss.join('、')}。定時を増やすか、「見つけた時」にも印を付けてください`;
  if (!r.off && !c.now && !c.start && !c.rep) r.off = 'パソコンには出ません（「通知」シートには並びます）';
  return r;
}
/* 年次の遅れを通知する日数の上限。目標より大きいと、通知されることがない */
const lagMax = () => Math.max(1, num(cfg().annual), ...members().filter(isOwn).map(m => num(m.annual, cfg().annual)));
/* ①の設定のうち、いつも通知される・通知されることがないもの */
function alertCheck() {
  const t = today(), out = [];
  for (const r of listEnt('arule').filter(r => r.on)) {
    const n = members().filter(m => activeOn(m, t) && inGroup(m, r.team, t) && (!r.target.startsWith('mgr') || m.mgr)).length, nm = `「${r.name || TARGETS[r.target]}」`;
    if (!n) out.push(`${nm}は、範囲に当てはまる人がいないため、通知されません`); else if (r.unit === '%' ? num(r.max) >= 100 : num(r.max) >= n) out.push(`${nm}は、対象が${n}人なので、全員いる日でも毎日通知されます。「これ以下」を${r.unit === '%' ? '99%以下' : `${n - 1}人以下`}にしてください`);
  }
  if (num(cfg().lag, 1) > lagMax()) out.push(`「年次が計画より何日遅れたら」が年次の目標（最大${lagMax()}日）より大きいため、通知されません`);
  return out;
}

/* ---- 入力された文字の解釈 ---- */
function findKind(text) {
  const k = cmpKey(text); if (!k) return null;
  return listEnt('kind').find(x => cmpKey(x.name) === k) || listEnt('kind').find(x => x.alias.split(/[,、，]/).some(a => a && cmpKey(a) === k)) || null;
}
/* 「PM半休 通院」のように、区分＋区切り＋文字なら両方に分ける。区分が見つからなければ全部を自由記述へ */
function parseEntry(text, find = findKind) {
  const s = String(text ?? '').trim(); if (!s) return { kind: '', text: null };
  const k = find(s); if (k) return { kind: k.id, text: null };
  const m = /^([^\s　(（/／・:：]+)[\s　/／・:：]*(.+)$/.exec(s), h = m && m[1] !== s && find(m[1]);
  return h ? { kind: h.id, text: m[2] } : { kind: null, text: s };
}
const parseAv = t => { const k = cmpKey(t); return ['出社可能', '出社可', '可', '○', '〇'].map(cmpKey).includes(k) ? 'ok' : ['出社不可', '不可', '×', '✕'].map(cmpKey).includes(k) ? 'ng' : ''; };
const AV = { ok: '出社可能', ng: '出社不可' };
/* 名前から人を探す。フルネーム → 表示名 → 苗字（その苗字が1人だけの時）の順 */
const findMember = t => { const k = cmpKey(t); if (!k) return null; const one = f => { const l = members().filter(m => cmpKey(f(m)) === k); return l.length === 1 ? l[0] : null; }; return members().find(m => cmpKey(m.name) === k) || one(m => m.disp) || one(surname); };
