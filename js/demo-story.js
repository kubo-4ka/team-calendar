'use strict';
/* お試しデータ：プロパーA班・B班（各10人前後）と協力会社3社（各5人前後）が、2年間運用してきたチーム。
 * 出来事は「今日」を基準に置き、乱数の種は固定なので、同じ日に作れば同じデータになる */
function demoStory() {
  let seed = 20261229; const rnd = () => { seed = seed + 0x6D2B79F5 | 0; let x = Math.imul(seed ^ seed >>> 15, 1 | seed); x = x + Math.imul(x ^ x >>> 7, 61 | x) ^ x; return ((x ^ x >>> 14) >>> 0) / 4294967296; };
  const pick = l => l[Math.floor(rnd() * l.length)], int = (a, b) => a + Math.floor(rnd() * (b - a + 1)), some = (l, n) => { l = [...l]; const o = []; while (l.length && o.length < n) o.push(l.splice(Math.floor(rnd() * l.length), 1)[0]); return o; };
  const t = today(), S = addMonths(t.slice(0, 7), -24) + '-01', END = monthEndKey(addMonths(t.slice(0, 7), 3)), Y = k => +k.slice(0, 4), next = (md, from) => { const k = `${Y(from)}-${md}`; return k > from ? k : `${Y(from) + 1}-${md}`; };
  const apr1 = next('04-01', addKey(S, 25)), oct1 = next('10-01', apr1), apr2 = next('04-01', apr1), prev = k => addKey(k, -1);
  const wd = n => { let k = t; while (n > 0) { k = addKey(k, 1); if (!isOff(k)) n--; } return k; }, work = (a, b) => keysBetween(a < S ? S : a, b > END ? END : b, 900).filter(k => !isOff(k)), near = k => { while (isOff(k)) k = addKey(k, 1); return k; };
  const rel1 = (() => { let k = addKey(oct1, -3); while (dow(k) !== 6) k = addKey(k, -1); return k; })(), rel2 = (() => { let k = addKey(t, -24); while (dow(k) !== 6) k = addKey(k, -1); return k; })(); // 2つの案件のリリース日（土曜）
  const pk1 = addKey(rel1, -45), pk2 = addKey(rel2, -50);

  /* ---- 会社・班・人 ---- */
  const ops = [{ t: 'config', id: 'config', patch: { name: '基盤開発チーム', annual: 12, lag: 2 } }, { t: 'team', id: 'A', patch: { name: 'A', order: 1 } }, { t: 'team', id: 'B', patch: { name: 'B', order: 2 } }, ...['X', 'Y', 'Z'].map((c, i) => ({ t: 'company', id: c, patch: { name: c + '社', order: i + 1 } }))];
  [['bpoff', '休暇', '#ffe0cc', 'BP休暇'], ['infect', '感染症', '#f3b8c8', 'インフル,コロナ'], ['childcare', '育休', '#d5ebe6', '育児休業'], ['mourning', '忌引', '#d9d9d9', '']].forEach(([id, name, color, alias], i) => ops.push({ t: 'kind', id, patch: { ...FIELDS.kind, name, color, alias, order: 20 + i } }));
  // [名前, 会社, 班, 在籍開始, 在籍終了, 年次の取り方(1=目標どおり), 管理職, 班変更]
  const P = [
    ['青木 健一', '', 'A', '', '', .55, 1], ['石井 美咲', '', 'A', '', '', 1.15], ['上田 直樹', '', 'A', '', '', .8], ['江口 由香', '', 'A', '', '', 1.05], ['岡本 大輔', '', 'A', '', '', .7, 0, [oct1 + '|B']], ['加藤 彩', '', 'A', '', '', 1.1], ['木村 翔太', '', 'A', '', prev(apr2), .9], ['久保 恵子', '', 'A', '', '', 1.25], ['小林 拓也', '', 'A', '', '', .3], ['斉藤 真理', '', 'A', '', '', 1], ['前田 陽菜', '', 'A', apr1, '', .9], ['山口 沙織', '', 'A', apr2, '', .95],
    ['佐々木 浩', '', 'B', '', prev(apr1), .6, 1], ['藤原 隆', '', 'B', apr1, '', .65, 1], ['清水 麻衣', '', 'B', '', '', 1.1], ['鈴木 健太', '', 'B', '', '', .85], ['高橋 理沙', '', 'B', '', '', 1], ['田中 誠', '', 'B', '', '', .35], ['千葉 亜希', '', 'B', '', '', 1.05, 0, [apr2 + '|A']], ['中村 亮', '', 'B', '', '', .9], ['西田 奈々', '', 'B', '', '', 1.2], ['野口 修', '', 'B', '', prev(oct1), .8], ['橋本 優子', '', 'B', '', '', 1], ['松本 蓮', '', 'B', oct1, '', .8], ['森 悠斗', '', 'B', apr2, '', .9],
    ['浅野 望', 'X', '', '', '', .9], ['飯田 剛', 'X', '', '', '', .5], ['内田 さゆり', 'X', '', '', '', 1.2], ['遠藤 司', 'X', '', '', '', .8], ['大野 恵', 'X', '', '', '', 1], ['片山 涼', 'X', '', addMonths(rel1.slice(0, 7), -2) + '-01', monthEndKey(addMonths(rel1.slice(0, 7), 1)), .4], ['川口 純', 'X', '', addMonths(rel1.slice(0, 7), -2) + '-01', monthEndKey(addMonths(rel1.slice(0, 7), 1)), .4], ['菊池 舞', 'X', '', addMonths(rel1.slice(0, 7), -1) + '-01', monthEndKey(addMonths(rel1.slice(0, 7), 2)), .5],
    ['工藤 仁', 'Y', '', '', '', .7], ['後藤 千夏', 'Y', '', '', '', 1.1], ['坂本 勇', 'Y', '', '', '', .6], ['島田 葵', 'Y', '', '', '', 1], ['杉山 武', 'Y', '', '', '', .9], ['加藤 美穂', 'Y', '', addMonths(pk2.slice(0, 7), -1) + '-01', monthEndKey(addMonths(t.slice(0, 7), 1)), .5], ['中村 学', 'Y', '', addMonths(pk2.slice(0, 7), 0) + '-01', monthEndKey(addMonths(t.slice(0, 7), 1)), .5],
    ['谷口 徹', 'Z', '', '', prev(oct1), .8], ['平野 楓', 'Z', '', oct1, '', .9], ['土屋 彩花', 'Z', '', '', '', 1.1], ['中島 渉', 'Z', '', '', '', .7], ['永井 梢', 'Z', '', '', '', 1], ['新田 豊', 'Z', '', '', prev(apr1), .6], ['原田 圭', 'Z', '', apr1, '', .9]
  ].map(([name, company, team, from, to, eager, mgr, moves], i) => ({ id: 'p' + pad(i + 1), name, company, team, from, to, eager, mgr: !!mgr, moves: moves || [], order: i + 1, tele: company ? pick([0, .01, .04, .08, .16]) : 0, day: int(1, 5) }));
  for (const { eager, tele, day, id, ...patch } of P.map(p => ({ ...p, disp: { '加藤 彩': '加藤(彩)', '加藤 美穂': '加藤(美)', '中村 亮': '中村亮', '中村 学': '中村学' }[p.name] || '' }))) ops.push({ t: 'member', id, patch });
  const who = n => P.find(p => p.name.startsWith(n)), team = (p, k) => p.company ? p.company : teamOf(p, k), on = k => P.filter(p => activeOn(p, k)), own = P.filter(p => !p.company), bps = P.filter(p => p.company);

  /* ---- 予定：先に入れたものを優先する（force で上書き） ---- */
  const cells = new Map(), has = (p, k) => cells.has(cellId(p.id, k)), at = (k, lead) => { const x = utcOf(k) - lead * 864e5 + int(0, 540) * 6e4, n = Date.now() - 36e5; if (x <= n) return x; const d = new Date(n - int(1, 21) * 864e5); return d.setHours(int(9, 18), int(0, 59), 0, 0); };
  const put = (p, k, kind, text = '', { force = false, lead = int(3, 25), ...x } = {}) => { if (!activeOn(p, k) || k < S || k > END || (has(p, k) && !force)) return false; cells.set(cellId(p.id, k), { patch: { ...(kind ? { kind } : {}), ...(text ? { text } : {}), ...x }, by: p.id, at: at(k, lead) }); return true; };
  const run = (p, k, n, kind, text, o) => { k = near(k); for (let i = 0; i < n; i++) { put(p, k, kind, i ? '' : text, o); k = near(addKey(k, 1)); } };
  const teamDay = (tm, k, kind) => cells.set(cellId('t-' + tm, k), { patch: { kind }, by: own.find(p => p.mgr && activeOn(p, k)).id, at: at(k, 1) });
  const story = [[S, `運用開始。プロパー20人（A班10・B班10）と、協力会社3社15人。プロパーは曜日で出社とテレワークを分け、協力会社は出社が基本`]];

  // 長い休み・人の動き
  { const p = who('野口'); let k = p.to; for (let n = 0; n < 12; k = addKey(k, -1)) if (!isOff(k)) { put(p, k, 'annual', n === 11 ? '年次消化' : ''); n++; } put(p, near(addKey(p.to, -21)), '', '最終出社・送別会'); }
  { const p = who('木村'); let k = p.to; for (let n = 0; n < 8; k = addKey(k, -1)) if (!isOff(k)) { put(p, k, 'annual', n === 7 ? '年次消化' : ''); n++; } }
  { const a = addKey(oct1, 45), b = addKey(a, 200); for (const k of work(a, b)) put(who('高橋'), k, 'childcare', k === near(a) ? '育児休業（開始）' : ''); story.push([a, '高橋さんが育児休業に入る（約半年）'], [near(addKey(b, 1)), '高橋さんが復職']); }
  { const a = near(addKey(apr2, 70)); run(who('上田'), a, 20, 'childcare', '育児休業'); story.push([a, '上田さんが1か月の育児休業']); }
  run(who('前田'), apr1, 20, 'training', '新入社員研修'); run(who('森'), apr2, 20, 'training', '新入社員研修'); run(who('橋本'), addKey(apr1, 88), 3, 'mourning', '忌引', { lead: 0 });
  story.push([apr1, '佐々木課長が転出し、藤原課長が着任。新人の前田さんがA班に配属。Z社は新田さんから原田さんに交代。出社ルールを「勤務日ごとに班で交互」に変更'], [oct1, '野口さんが退職、松本さんが中途入社。岡本さんがA班からB班へ変更。Z社は谷口さんから平野さんに交代'], [apr2, '木村さんが退職。山口さんが他部署からA班へ、新人の森さんがB班へ。千葉さんがB班からA班へ変更']);

  // 感染症の流行：冬ごとに、違う班から広がる
  let w = 0; for (let y = Y(S); y <= Y(t); y++) {
    const a = `${y}-01-${y % 2 ? '19' : '26'}`; if (a < S || addKey(a, 25) > t) continue; const [tm, co] = w++ % 2 ? ['B', 'Z'] : ['A', 'X'], l = [...some(on(a).filter(p => team(p, a) === tm && !has(p, near(a))), 5), ...some(on(a).filter(p => p.company === co), 3), ...some(on(a).filter(p => !p.company && team(p, a) !== tm), 2)]; let k = near(a);
    l.forEach((p, i) => { run(p, k, int(3, 5), p.company ? 'absence' : 'infect', 'インフルエンザ', { force: true, lead: 0 }); if (i % 3) k = near(addKey(k, int(1, 2))); }); for (const d of work(addKey(a, 5), addKey(a, 18))) { teamDay('A', d, 'tele'); teamDay('B', d, 'tele'); }
    story.push([a, `インフルエンザが${tm}班と${co}社で流行。2週間、プロパーは全員テレワークに切り替え`]);
  }
  for (let y = Y(S); y <= Y(t); y++) { const k = near(`${y}-09-${y % 2 ? '10' : '14'}`); if (k < S || k > t) continue; teamDay('A', k, 'tele'); teamDay('B', k, 'tele'); bps.forEach(p => put(p, k, rnd() < .8 ? 'tele' : 'bpoff', '台風', { lead: 0 })); story.push([k, '台風のため、協力会社も含めてテレワーク']); }

  // 案件の繁忙期：休日出勤と夜間のリリース。落ち着いてから振休を取る
  const busy = (tm, a, rel) => {
    const l = own.filter(p => activeOn(p, rel) && team(p, rel) === tm && !p.mgr && !has(p, addKey(rel, -5)) && !p.name.startsWith('前田')), outs = [];
    for (const k of keysBetween(a, addKey(rel, -7))) if (dow(k) === 6) for (const p of some(l, k > addKey(rel, -28) ? 4 : 2)) if (put(p, k, 'office', pick(['追い込み', '結合試験', '性能試験', '不具合対応']), { lead: 2 })) outs.push([p, k]);
    for (const p of some(l, 5)) if (put(p, rel, 'night', 'リリース作業')) outs.push([p, rel]); for (const p of some(l.filter(p => !has(p, rel)), 2)) if (put(p, addKey(rel, 1), 'office', 'リリース後の監視')) outs.push([p, addKey(rel, 1)]);
    for (const k of work(addKey(rel, -14), rel)) teamDay(tm, k, 'office');
    let n = 0; for (const [p, o] of outs) { if (rel === rel2 && o >= rel && ++n === outs.length - outs.findIndex(x => x[1] >= rel)) continue; for (let i = 0; i < 40; i++) { const k = near(addKey(o > rel ? o : rel, 3 + Math.floor(i / 2) + int(0, 16))); if (put(p, k, 'furikyu', '', { link: o, lead: 5 })) break; } } // 最後の1人だけ、振休がまだ決まっていない
  };
  busy('A', pk1, rel1); busy('B', pk2, rel2);
  story.push([pk1, 'A班の「基幹刷新」案件が繁忙期に。X社を3人増員し、休日出勤が増えて年次が取れない時期が続く'], [rel1, '「基幹刷新」リリース。翌月は振休と、遅れていた年次の消化が集中'], [pk2, 'B班の「認証基盤」案件が繁忙期に。Y社を2人増員'], [rel2, '「認証基盤」リリース。増員した2人は来月末で契約終了']);

  // 大型連休の出社可否
  const lhs = []; for (let y = Y(S); y <= Y(END) + 1; y++) for (const [a, b, n] of [[`${y - 1}-12-29`, `${y}-01-04`, `${y}年 年末年始`], [`${y}-04-29`, `${y}-05-06`, `${y}年 GW`]]) if (a >= S && b <= END) lhs.push([a, b, n]);
  const now = lhs.find(l => l[1] >= t); lhs.forEach(([a, b, name], i) => { ops.push({ t: 'lh', id: 'lh' + (i + 1), patch: { ...FIELDS.lh, name, from: a, to: b, due: addKey(a, -10) } }); const lazy = now?.[0] === a ? [who('小林').id, who('田中').id, who('森').id] : []; for (const p of own) { const ok = rnd(); for (const k of keysBetween(a, b)) if (isOff(k) && !lazy.includes(p.id)) put(p, k, '', '', { av: rnd() < (p.mgr ? .8 : ok * .7) ? 'ok' : 'ng', lead: int(12, 25) }); } });

  // 夏季休暇（A班は、案件の年だけ秋に取る）
  for (let y = Y(S); y <= Y(t); y++) for (const p of own) { const late = y === Y(rel1) && team(p, rel1) === 'A', a = late ? addKey(rel1, int(12, 50)) : `${y}-${pick(['07-2' + int(0, 9), '08-0' + int(3, 9), '08-1' + int(0, 7), '08-2' + int(0, 8), '09-0' + int(1, 9)])}`; if (a < S || a > addKey(t, 40) || (p.from && a < p.from)) continue; const n = p.eager < .4 ? int(0, 2) : 3; run(p, a, n, 'summer', pick(['帰省', '旅行', '', '', ''])); }

  // 年次：人ごとの取り方の差、季節、案件の忙しさを反映する
  const WHY = ['通院', '子の学校行事', '役所', '免許の更新', '家族の用事', '引っ越し', '帰省', '歯科', '参観日', '私用', 'コンサート', '車検', '旅行', '保育園の行事'];
  const load = (p, k) => { const tm = team(p, k); return (tm === 'A' && k >= pk1 && k <= rel1) || (tm === 'B' && k >= pk2 && k <= rel2) ? .15 : (tm === 'A' && k > rel1 && k < addKey(rel1, 60)) || (tm === 'B' && k > rel2) ? 1.8 : 1; };
  const SEASON = [.8, .9, 1.4, .7, 1, .9, .9, 1, .9, 1.1, 1.1, 1.4], bridge = k => (isOff(addKey(k, -1)) ? 2 : 1) * (isOff(addKey(k, 1)) ? 2.2 : 1);
  for (const p of P) {
    let acc = rnd(); for (let ym = S.slice(0, 7); ym <= addMonths(t.slice(0, 7), 2); ym = addMonths(ym, 1)) {
      const ks = work(ym + '-01', monthEndKey(ym)).filter(k => activeOn(p, k) && (!p.from || k > addKey(p.from, 75)) && !has(p, k)); if (!ks.length) continue; const mid = ks[Math.floor(ks.length / 2)];
      acc += (p.company ? .8 : 1) * p.eager * SEASON[+ym.slice(5) - 1] * load(p, mid) * (ym > t.slice(0, 7) ? .45 : 1) * (.25 + rnd() * 1.5);
      while (acc >= .5 && ks.length) { const half = acc < 1 || rnd() < .22; let r = rnd() * ks.reduce((s, k) => s + bridge(k), 0), i = 0; while ((r -= bridge(ks[i])) > 0 && i < ks.length - 1) i++; const [k] = ks.splice(i, 1); put(p, k, p.company ? 'bpoff' : half ? pick(['am', 'pm']) : 'annual', rnd() < (half ? .6 : .25) ? pick(WHY) : '', { lead: pick([0, 1, 5, 9, 14, 30]) }); acc -= half && !p.company ? .5 : 1; if (half && p.company) acc += .3; }
    }
  }
  // 協力会社のテレワークは、本人が入れる
  for (const p of bps) for (const k of work(S, addKey(t, 25))) if (rnd() < p.tele * (dow(k) === p.day ? 3.5 : .4)) put(p, k, 'tele', rnd() < .12 ? pick(['配送の受け取り', '通院のため', '体調を考慮', '子の看護']) : '', { lead: int(0, 7) });
  // 研修・出張・ひとこと
  for (const p of own) for (let ym = S.slice(0, 7); ym <= addMonths(t.slice(0, 7), 1); ym = addMonths(ym, 1)) {
    const ks = work(ym + '-01', monthEndKey(ym)); if (rnd() < (p.mgr ? .75 : .08)) put(p, pick(ks), 'trip', pick(['大阪', '名古屋', '福岡', '仙台', '札幌'])); if (rnd() < .09) run(p, pick(ks), int(1, 3), 'training', pick(['クラウド研修', 'セキュリティ研修', '管理職研修', 'リーダー研修', 'DB研修'])); if (ym.endsWith('-11')) put(p, pick(ks), '', '健康診断 AM');
    if (rnd() < .3) put(p, pick(ks), '', pick(['客先訪問 PM', '採用面接 14時～', 'ベンダー打合せ', '顧客定例 10時～', '監査対応', '半期面談', '勉強会の講師', '15時早退', '10時出社', '棚卸し']));
  }

  // これからの数週間：気付きたい日を用意する
  const few = wd(3), thin = wd(4), nomgr = wd(5); on(few).forEach((p, i) => { if (i % 5) put(p, few, 'tele', i % 5 === 1 ? 'ビルの停電点検' : '', { force: true, lead: 8 }); });
  own.filter(p => !p.mgr).slice(0, 16).forEach((p, i) => put(p, thin, 'training', i ? '' : '全社研修', { force: true, lead: 20 })); put(who('青木'), nomgr, 'trip', '大阪 役員報告', { force: true }); put(who('藤原'), nomgr, 'annual', '', { force: true });
  story.push([few, 'ビルの停電点検で、出社する人が少ない（通知の例）'], [thin, '全社研修と重なり、体制が薄い（通知の例）'], [nomgr, '管理職が2人とも不在（通知の例）']);

  // 時間休は自由記述に書く
  for (const p of own) for (let ym = S.slice(0, 7); ym <= addMonths(t.slice(0, 7), 1); ym = addMonths(ym, 1)) if (rnd() < .3) put(p, pick(work(ym + '-01', monthEndKey(ym))), '', '時間休 ' + pick(['9-10時', '10-12時', '13-14時', '15-17時', '16-17時']));

  /* ---- ルール・通知・当番 ---- */
  const wk = s => [...s].map(c => c === '出' ? 'office' : c === 'テ' ? 'tele' : ''), rule = (id, target, from, to, type, pat, order) => ops.push({ t: 'rule', id, patch: { target, from, to, type, pat, order } });
  rule('rA1', 't-A', S, prev(apr1), 'weekly', wk('出テ出テ出－－'), 1); rule('rB1', 't-B', S, prev(apr1), 'weekly', wk('テ出テ出テ－－'), 2); rule('rA2', 't-A', apr1, '', 'daily', ['office', 'tele'], 3); rule('rB2', 't-B', apr1, '', 'daily', ['tele', 'office'], 4); ['X', 'Y', 'Z'].forEach((c, i) => rule('r' + c, 'c-' + c, S, '', 'daily', ['office'], 5 + i));
  [['a1', { max: 10 }], ['a3', { max: 70 }], ['a4', { ...FIELDS.arule, name: 'プロパーの出社が少ない', target: 'office', team: 'own', max: 3, order: 4 }]].forEach(([id, patch]) => ops.push({ t: 'arule', id, patch }));
  const ids = (...n) => n.map(x => who(x).id), dut = (id, name, days, unit, a, b, x = {}) => [[S, prev(apr2), a, 1], [apr2, '', b, 2]].forEach(([from, to, members, n]) => ops.push({ t: 'duty', id: id + n, patch: { ...FIELDS.duty, name, days, unit, members, from, to, order: n * 10 + num(id.slice(1)), ...x } })), WD5 = [1, 2, 3, 4, 5];
  dut('d1', '朝会の司会', WD5, 'week', ids('石井', '清水', '上田', '鈴木', '江口', '中村', '木村', '西田', '小林', '橋本'), ids('石井', '清水', '前田', '鈴木', '江口', '松本', '千葉', '西田', '小林', '橋本', '山口'));
  dut('d2', '電話番', WD5, 'occ', ids('浅野', '工藤', '土屋', '飯田', '後藤', '中島', '遠藤', '坂本', '永井'), ids('浅野', '工藤', '土屋', '飯田', '後藤', '中島', '遠藤', '島田', '平野', '原田'), { office: true });
  dut('d3', '鍵当番（開錠）', WD5, 'week', ids('谷口', '大野', '杉山', '内田', '平野'), ids('平野', '大野', '杉山', '原田'), { office: true }); dut('d4', '障害の一次受け', WD5, 'week', ids('田中', '岡本', '加藤', '野口', '久保', '斉藤'), ids('田中', '岡本', '加藤', '高橋', '久保', '斉藤', '中村'));
  dut('d5', '定例会の議事録', [3], 'occ', ids('前田', '鈴木', '加藤', '高橋', '斉藤', '橋本'), ids('森', '前田', '松本', '山口', '橋本', '加藤')); dut('d6', '週報のまとめ', [5], 'occ', ids('久保', '清水', '江口', '千葉'), ids('久保', '清水', '江口', '千葉', '西田')); dut('d7', 'サーバー点検', [1], 'occ', ids('中村', '田中', '小林', '上田'), ids('中村', '田中', '小林', '上田', '松本'));
  dut('d8', '共用部の清掃', [5], 'occ', ids('内田', '島田', '永井', '大野', '杉山', '新田'), ids('内田', '島田', '永井', '大野', '杉山', '原田'), { every: 2, office: true });
  ops.push({ t: 'duty', id: 'd9', patch: { ...FIELDS.duty, name: '月次報告（不定期）', days: [], from: S, order: 29 } }); for (let ym = S.slice(0, 7), i = 0; ym <= t.slice(0, 7); ym = addMonths(ym, 1), i++) { const k = work(ym + '-01', monthEndKey(ym)).at(-2), l = on(k).filter(p => p.mgr); ops.push({ t: 'dutyday', id: 'd9_' + k, patch: { member: l[i % l.length].id } }); }
  ops.push({ t: 'plan', id: `${who('久保').id}-${fyOf(t)}`, patch: { target: 15, m4: 3, m8: 2 } });
  return { ops, cells, story: story.map(([k, x]) => [near(k), x]).filter(x => x[0] <= END).sort((a, b) => a[0] < b[0] ? -1 : 1), me: who('青木').id, from: S };
}
/* 不在と重なった当番のうち、過去の分は、手の空いていた人が代わったことにする */
function demoDutySwaps(from) {
  const ops = [], t = today(), n = {}; for (const k of keysBetween(from, prevWork(t), 900)) for (const d of listEnt('duty')) { const m = dutyMember(d, k); if (!m || !dutyTrouble(d, m, k)) continue; const l = d.members.filter(x => x !== m && !dutyTrouble(d, x, k)), all = l.length ? l : members().filter(x => activeOn(x, k) && !dutyTrouble(d, x.id, k)).map(x => x.id); if (!all.length) { ops.push({ t: 'dutyday', id: dutyDayId(d, k), patch: { member: '-' } }); continue; } const s = all.sort((a, b) => (n[a] || 0) - (n[b] || 0))[0]; n[s] = (n[s] || 0) + 1; ops.push({ t: 'dutyday', id: dutyDayId(d, k), patch: { member: s } }); }
  return ops;
}
const prevWork = k => { do k = addKey(k, -1); while (isOff(k)); return k; };
/* まとめて書く。変更した人と時刻も、それらしく残す */
function applyDemoStory(s) {
  const me = store.me, out = []; const w = (t, id, patch, at) => { const e = writeEnt(t, id, patch, at); if (e) out.push([t, e]); }, t0 = utcOf(s.from);
  for (const o of s.ops) w(o.t, o.id, o.patch, t0); for (const [id, c] of s.cells) { store.me = c.by; w('cell', id, c.patch, c.at); }
  store.me = s.me; for (const o of demoDutySwaps(s.from)) w(o.t, o.id, o.patch, utcOf(splitCell(o.id).date) - 864e5); store.me = me; return out;
}
