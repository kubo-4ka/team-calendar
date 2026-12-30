const test = require('node:test'), assert = require('node:assert/strict'), fs = require('fs'), path = require('path');
const { device, memDir, clock } = require('./harness');
const T0 = clock.t, setDay = (y, m, d) => { clock.t = new Date(y, m - 1, d, 9).getTime(); };
function base(name = 'devA') { // Excelのサンプルと同じ6人・2班
  const d = device(name);
  d.run(`commit(seedOps()); commit([{t:'team',id:'A',patch:{name:'A'}},{t:'team',id:'B',patch:{name:'B'}},
    ...[['m1','担当1',true,'A'],['m2','担当2',false,'A'],['m3','担当3',false,'A'],['m4','担当4',true,'B'],['m5','担当5',false,'B'],['m6','担当6',false,'B']].map(([id,name,mgr,team],i)=>({t:'member',id,patch:{...FIELDS.member,name,mgr,team,order:i+1}})),
    {t:'rule',id:'rA',patch:{target:'t-A',from:'2026-12-01',to:'',type:'daily',pat:['tele','office']}},{t:'rule',id:'rB',patch:{target:'t-B',from:'2026-12-01',to:'',type:'daily',pat:['office','tele']}}]);
    var set=(m,k,p)=>commit([{t:'cell',id:cellId(m,k),patch:p}]);`);
  return d;
}
test('祝日の計算が2026・2027年の一覧と一致する', () => {
  const d = device('x'); d.run(`commit(seedOps()); var jpHolidays=y=>new Map([...yearHolidays(y)].filter(([,h])=>h.rule.nat))`);
  assert.deepEqual(d.j(`[...jpHolidays(2026).keys()].sort()`), ['01-01', '01-12', '02-11', '02-23', '03-20', '04-29', '05-03', '05-04', '05-05', '05-06', '07-20', '08-11', '09-21', '09-22', '09-23', '10-12', '11-03', '11-23'].map(x => '2026-' + x));
  assert.deepEqual(d.j(`[...jpHolidays(2027).keys()].sort()`), ['01-01', '01-11', '02-11', '02-23', '03-21', '03-22', '04-29', '05-03', '05-04', '05-05', '07-19', '08-11', '09-20', '09-23', '10-11', '11-03', '11-23'].map(x => '2027-' + x));
});
test('祝日のルール：終了日の翌日から出なくなり、過去は残る。書き出して読み戻せる', async () => {
  const d = base(), n = k => d.run(`holidayName('${k}')`), set = (id, patch, t = 'hrule') => d.run(`commit([{t:'${t}',id:'${id}',patch:${JSON.stringify(patch)}}])`);
  assert.equal(n('2027-01-02'), '年末年始休業'); assert.equal(n('2027-01-01'), '元日'); assert.equal(n('2027-03-22'), '振替休日'); assert.equal(n('2026-09-22'), '国民の休日'); assert.equal(n('2019-02-23'), ''); assert.equal(n('2030-08-11'), '山の日'); assert.equal(n('2030-08-12'), '振替休日');
  set('h0811', { to: '2028-12-31' }); set('new', { name: '海と山の日', type: 'nth', mon: 8, wk: 5, wd: 5, nat: true, from: '2029-01-01', to: '9999-12-31' }); // 法改正の例
  assert.equal(n('2028-08-11'), '山の日'); assert.equal(n('2029-08-11'), ''); assert.equal(n('2030-08-12'), ''); assert.equal(n('2028-08-25'), ''); assert.equal(n('2029-08-31'), '海と山の日'); assert.equal(n('9998-08-28'), '海と山の日');
  set('hsub', { to: '2027-12-31' }); assert.equal(n('2027-03-22'), '振替休日'); assert.equal(n('2029-02-12'), ''); // 2029/2/11は日曜
  set('d1', { date: '2027-01-01', name: '特別勤務', work: true }, 'holiday'); assert.equal(d.run(`isOff('2027-01-01')`), false); assert.deepEqual(d.j('hruleCheck()'), []);
  const w = d.j('Object.fromEntries(Array.from({length:12},(_,i)=>2027+i).flatMap(y=>[...yearHolidays(y)].map(([k,h])=>[k,h.name])))'), e = device('devB'); e.run('commit(seedOps())'); e.ctx.__b = Buffer.from(d.run('writeXlsx(bundleSheets(false))')); e.ctx.__b = e.ctx.__b.buffer.slice(e.ctx.__b.byteOffset, e.ctx.__b.byteOffset + e.ctx.__b.length);
  await e.run(`planFromFiles([{name:'a.xlsx',buf:__b}]).then(p=>{globalThis.W=p.info.warns;commit(p.ops)})`); assert.deepEqual(e.j('W'), []);
  assert.deepEqual(e.j('Object.fromEntries(Array.from({length:12},(_,i)=>2027+i).flatMap(y=>[...yearHolidays(y)].map(([k,h])=>[k,h.name])))'), w); assert.equal(e.run(`getEnt('hrule','h0811').to+getEnt('hrule','h0101').from+getEnt('hrule','h0101').to`), '2028-12-311948-07-209999-12-31'); assert.equal(e.j(`listEnt('hrule')`).length, d.j(`listEnt('hrule')`).length);
  set('h0503', { to: '2000-01-01', from: '2001-01-01' }); set('h0505', { mon: 2, day: 30 }); set('new', { name: '元日' }); assert.equal(d.j('hruleCheck()').length, 3);
});
test('特別休暇：期間は毎年くり返し、不足・超過・期限間際を本人と管理職に別々の文で知らせる', async () => {
  const d = base(), sp = (m, y) => d.j(`special(getEnt('member','${m}'),sleavesOf(${y})[0],${y})`), al = m => d.j(`alertsFor('${m}').filter(a=>'pq'.includes(a.id[0])).map(a=>a.id.split('-').slice(0,2).join('-')+' '+a.title)`), on = (m, ...k) => k.forEach(x => d.run(`set('${m}','${x}',{kind:'summer'})`)), sl = (id, p) => d.run(`commit([{t:'sleave',id:'${id}',patch:${JSON.stringify(p)}}])`);
  sl('summer', { fm: 7, fd: 1, tm: 9, td: 31 }); d.run(`commit([{t:'company',id:'x',patch:{name:'X社'}},{t:'member',id:'bp',patch:{...FIELDS.member,name:'BP',company:'x'}}])`);
  assert.deepEqual(d.j(`[2026,2027].map(y=>slWindow(getEnt('sleave','summer'),y))`), [{ from: '2026-07-01', to: '2026-09-30' }, { from: '2027-07-01', to: '2027-09-30' }]); assert.deepEqual(d.j(`slWindow({fm:12,fd:1,tm:5,td:31},2026)`), { from: '2026-12-01', to: '2027-05-31' }); assert.deepEqual(d.j(`slWindow({fm:0,tm:0},2026)`), { from: '2026-04-01', to: '2027-03-31' });
  on('m2', '2027-08-02', '2027-08-03', '2027-08-04'); on('m3', '2027-08-02', '2027-08-03', '2027-08-04', '2027-08-05'); on('m5', '2027-08-02', '2027-09-16', '2027-09-17');
  setDay(2027, 4, 30); assert.deepEqual(al('m6'), []); setDay(2027, 5, 2); assert.deepEqual(al('m6'), ['p-s 夏季休暇の予定が足りません']); assert.ok(d.j(`allAlerts()`).find(a => a.id.startsWith('p-s-m6')).detail.includes('7/1(木)～9/30(木)に取る休暇です')); // 期間の60日前から
  d.run(`commit([{t:'config',id:'config',patch:{slPre:0}}])`); assert.deepEqual(al('m6'), []); d.run(`commit([{t:'config',id:'config',patch:{slPre:60}}])`); assert.equal(d.run(`slStart({fm:0,tm:0},2027)`), '2027-04-01');
  setDay(2027, 2, 1); sl('apr', { name: '4月の休暇', target: 1, fm: 4, fd: 1, tm: 4, td: 31, to: '9999-12-31' }); d.run(`commit([{t:'kind',id:'apr',patch:{name:'4月の休暇',use:'apr'}}])`); assert.deepEqual(al('m6'), ['p-s 4月の休暇の予定が足りません']); sl('apr', { del: true }); d.run(`commit([{t:'kind',id:'apr',patch:{del:true}}])`); // 次の年度の期間も、前もって知らせる
  setDay(2027, 7, 1); assert.deepEqual(al('m6'), ['p-s 夏季休暇の予定が足りません']); assert.deepEqual(al('m2'), []); assert.deepEqual(al('bp'), []); assert.deepEqual(al('m3'), ['p-o 夏季休暇が既定日数より1日多い']);
  assert.deepEqual(al('m1').sort(), ['p-om 夏季休暇が既定日数より1日多い：担当3さん', 'p-s 夏季休暇の予定が足りません', 'p-sm 夏季休暇の予定が足りない人：3人']); const id1 = d.j(`allAlerts().map(a=>a.id)`).find(x => x.startsWith('p-s-m6')); setDay(2027, 8, 2); assert.ok(!d.j(`allAlerts().map(a=>a.id)`).includes(id1)); // 月が変わると改めて出す
  setDay(2027, 9, 1); assert.deepEqual(al('m6'), ['q-s 夏季休暇の期限が近く、予定が足りません']); assert.deepEqual(al('m5'), ['q-k 夏季休暇を、予定どおり確実に取ってください']); assert.deepEqual(al('m2'), []);
  const g = al('m1'); assert.ok(g.includes('q-sm 夏季休暇の期限が近く、予定が不足：担当6さん')); assert.ok(g.includes('q-km 夏季休暇がこれからの人：1人')); assert.ok(!g.some(x => x.includes('担当1さん')) && g.includes('q-s 夏季休暇の期限が近く、予定が足りません'));
  d.run(`set('m5','2027-09-17',{kind:''})`); assert.deepEqual(al('m5'), ['q-s 夏季休暇の期限が近く、予定が足りません']); d.run(`set('m5','2027-09-17',{kind:'summer'})`); setDay(2027, 9, 17); assert.deepEqual(al('m5'), []); setDay(2027, 10, 1); assert.deepEqual(al('m6'), []);
  sl('summer', { to: '2028-03-31' }); sl('new', { name: '夏季休暇', target: 5, fm: 6, fd: 1, tm: 10, td: 31, from: '2028-04-01', to: '9999-12-31' }); on('m2', '2028-06-01');
  assert.deepEqual([sp('m2', 2027).target, sp('m2', 2027).total, sp('m2', 2028).target, sp('m2', 2028).total, sp('m2', 2028).from], [3, 3, 5, 1, '2028-06-01']); assert.deepEqual(d.j('sleaveCheck()'), []);
  const e = device('devB'); e.run('commit(seedOps())'); const b = Buffer.from(d.run('writeXlsx(bundleSheets(false))')); e.ctx.__b = b.buffer.slice(b.byteOffset, b.byteOffset + b.length); await e.run(`planFromFiles([{name:'a.xlsx',buf:__b}]).then(p=>{globalThis.W=p.info.warns;commit(p.ops)})`); assert.deepEqual(e.j('W'), []); const pl = `listEnt('sleave').map(s=>JSON.stringify(plainOf('sleave',s)))`; assert.deepEqual(e.j(pl), d.j(pl));
  sl('x', { ...{ name: '記念日休暇', from: '2028-04-01', to: '2027-01-01' } }); sl('new', { from: '2028-03-01' }); assert.equal(d.j('sleaveCheck()').length, 3); clock.t = T0;
});
test('勤務日ごとの交互：休日は数えない。不定期の指定が優先', () => {
  const d = base(); assert.deepEqual(d.j(`['2026-12-01','2026-12-02','2026-12-04','2026-12-05','2026-12-07'].map(k=>teamDefault('A',k))`), ['tele', 'office', 'office', '', 'tele']);
  d.run(`set('t-A','2026-12-07',{kind:'office'})`); assert.equal(d.run(`statusOf(getEnt('member','m1'),'2026-12-07').am`), 'office');
});
test('週パターン：2週で交代', () => {
  const d = base(); d.run(`commit([{t:'rule',id:'w',patch:{target:'m1',from:'2026-12-02',to:'',type:'weekly',pat:['office','office','office','office','office','','','tele','tele','tele','tele','tele','','']}}])`);
  assert.deepEqual(d.j(`['2026-12-02','2026-12-07','2026-12-14'].map(k=>defaultKind(getEnt('member','m1'),k))`), ['office', 'tele', 'office']);
});
test('Excelの注記どおり、出社0人・管理職不在・体制薄いを事前に検知する', () => {
  setDay(2026, 12, 1); const d = base();
  d.run(`['m4','m5','m6'].forEach(m=>set(m,'2026-12-07',{kind:'tele'})); set('m1','2026-12-15',{kind:'trip'}); set('m4','2026-12-15',{kind:'annual'}); ['m1','m2','m3','m6'].forEach(m=>set(m,'2026-12-24',{kind:'annual'}))`);
  const at = () => d.j(`allAlerts().filter(a=>a.id.startsWith('s-')).map(a=>a.id)`);
  assert.deepEqual(at(), ['s-a1-2026-12-07-0']);
  setDay(2026, 12, 9); assert.ok(at().includes('s-a2-2026-12-15-0'));
  setDay(2026, 12, 17); assert.ok(at().includes('s-a3-2026-12-24-2'));
  clock.t = T0;
});
test('半休：午後だけ出社0人でも気付ける', () => {
  const d = base(); d.run(`commit([{t:'member',id:'m2',patch:{to:'2026-11-30'}},{t:'member',id:'m3',patch:{to:'2026-11-30'}}]); set('m1','2026-12-02',{kind:'pm'})`);
  assert.deepEqual(d.j(`countsOn('2026-12-02').office`), { n: 0, am: 1, pm: 0 });
});
test('時間休は自由記述に入り、区分も人数も変わらない', () => {
  const d = base(), k = '2026-12-02'; assert.deepEqual(d.j(`['時間休','時間休 10-12時'].map(x=>parseEntry(x))`), [{ kind: null, text: '時間休' }, { kind: null, text: '時間休 10-12時' }]);
  d.run(`set('m1','${k}',{kind:'tele'})`); const a = d.j(`countsOn('${k}')`); d.run(`set('m1','${k}',{text:'時間休 10-12時'})`); assert.deepEqual(d.j(`countsOn('${k}')`), a);
});
test('振出と振休：休日の出社は振出とみなし、未設定を検知する', () => {
  const d = base(); d.run(`set('m2','2026-12-05',{kind:'night'}); set('m2','2026-12-08',{kind:'furikyu'}); set('m2','2026-12-13',{kind:'office'})`);
  assert.deepEqual(d.j(`furikae('m2').open`), ['2026-12-13']);
  d.run(`set('m2','2026-12-08',{link:'2026-12-13'})`); assert.deepEqual(d.j(`furikae('m2').open`), ['2026-12-05']);
});
test('当番：交代・祝日は飛ばす・不在なら本人と管理職へ通知', () => {
  setDay(2026, 12, 1); const d = base();
  d.run(`commit([{t:'duty',id:'d1',patch:{...FIELDS.duty,name:'朝会司会',days:[1],unit:'occ',members:['m1','m2','m3'],from:'2026-12-01',lead:5}}])`);
  assert.deepEqual(d.j(`['2026-12-07','2026-12-14','2026-12-21','2026-12-28','2026-12-08'].map(k=>dutyMember(getEnt('duty','d1'),k))`), ['m1', 'm2', 'm3', 'm1', '']);
  assert.equal(d.run(`dutyMember(getEnt('duty','d1'),'2027-01-11')`), ''); // 成人の日
  d.run(`set('m1','2026-12-07',{kind:'annual'})`);
  assert.deepEqual(d.j(`['m1','m4','m2'].map(m=>alertsFor(m).some(a=>a.id.startsWith('d-')))`), [true, true, false]);
  d.run(`commit([{t:'dutyday',id:'d1_2026-12-07',patch:{member:'m5'}}])`); assert.equal(d.j(`allAlerts().filter(a=>a.id.startsWith('d-'))`).length, 0);
  clock.t = T0;
});
test('確認済み：確認した後に中身が変わったら、元の内容に戻った時も含めて、もう一度知らせる', () => {
  const d = base(), k = '2026-12-07', ids = (m, p) => d.j(`alertsFor('${m}').filter(a=>a.id.startsWith('${p}')).map(a=>a.key)`), ack = p => d.run(`allAlerts().filter(a=>a.id.startsWith('${p}')&&!a.ack).forEach(a=>commit([{t:'ack',id:a.id,patch:{on:true,label:a.title,ver:a.ver||''}}]))`), set = (m, x, p) => d.run(`set('${m}','${x}',${JSON.stringify(p)})`), none = p => { for (const m of ['m1', 'm2', 'm3', 'm5']) assert.deepEqual(ids(m, p), []); };
  d.run(`commit([{t:'duty',id:'x',patch:{...FIELDS.duty,name:'朝会',days:[1],lead:9,from:'2026-12-01',members:['m2']}}])`);
  set('m2', k, { kind: 'annual' }); assert.equal(ids('m2', 'd-').length, 1); ack('d-'); none('d-'); set('m2', k, { text: 'メモ' }); none('d-');
  for (const kind of ['am', 'annual']) { set('m2', k, { kind: 'office' }); none('d-'); set('m2', k, { kind }); assert.equal(ids('m2', 'd-').length, 1); assert.equal(ids('m1', 'd-').length, 1); assert.deepEqual(ids('m3', 'd-'), []); assert.ok(ids('m2', 'd-')[0].includes('~')); ack('d-'); none('d-'); }
  d.run(`commit([{t:'lh',id:'L',patch:{name:'冬',from:'2026-12-05',to:'2026-12-06',due:'2026-12-01'}}])`); ack('l-'); none('l-');
  for (const x of ['05', '06']) set('m2', '2026-12-' + x, { av: 'ng' }); assert.deepEqual(['m1', 'm2', 'm3'].map(m => ids(m, 'l-').length), [1, 0, 1]); const key = ids('m3', 'l-'); set('m3', '2026-12-05', { av: 'ng' }); assert.deepEqual(ids('m3', 'l-'), key); // 続けて変わっても、知らせるのは1回
  ack('l-'); none('l-'); set('m2', '2026-12-06', { av: '' }); assert.equal(ids('m2', 'l-').length, 1);
  set('m5', '2026-12-05', { kind: 'office' }); ack('f-'); none('f-'); set('m5', '2026-12-08', { kind: 'furikyu', link: '2026-12-05' }); set('m5', '2026-12-08', { kind: '', link: '' }); assert.equal(ids('m5', 'f-').length, 1);
  const t = '2026-12-03', s = () => ids('m1', `s-z-${t}`); d.run(`commit([{t:'arule',id:'z',patch:{...FIELDS.arule,name:'在席',target:'work',max:5,lead:9}}])`); set('m3', t, { kind: 'annual' }); assert.equal(s().length, 1); ack('s-z'); assert.deepEqual(s(), []); set('m3', t, { kind: '' }); assert.deepEqual(s(), []); set('m3', t, { kind: 'annual' }); assert.equal(s().length, 1);
});
test('自分だけ非表示：中身が変わるまで自分の一覧から外れ、ほかの人には出たまま', () => {
  const d = base(), k = '2026-12-07', my = (m, mute) => d.j(`(()=>{const x=splitMute(alertsFor('${m}'),${JSON.stringify(mute)}),f=l=>l.filter(a=>a.id.startsWith('d-')).length;return [f(x.on),f(x.off)]})()`);
  d.run(`commit([{t:'duty',id:'x',patch:{...FIELDS.duty,name:'朝会',days:[1],lead:9,from:'2026-12-01',members:['m2']}}]);set('m2','${k}',{kind:'annual'})`);
  const mute = d.j(`allAlerts().filter(a=>a.id.startsWith('d-')).map(muteKey)`); assert.deepEqual([my('m2', []), my('m2', mute), my('m1', [])], [[1, 0], [0, 1], [1, 0]]);
  d.run(`set('m2','${k}',{kind:'office'});set('m2','${k}',{kind:'annual'})`); assert.deepEqual(my('m2', mute), [1, 0]);
});
test('確認済み：ほかの端末で変わっても、全員に改めて届き、再同期では増えない', async () => {
  const nas = memDir(), a = base('devA'), b = device('devB'); nas.files.set('calendar_for_web.csv', { text: '', v: 1 }); for (const x of [a, b]) x.connect(nas); a.run(`commit([{t:'duty',id:'x',patch:{...FIELDS.duty,name:'朝会',days:[1],lead:9,from:'2026-12-01',members:['m2']}}]);set('m2','2026-12-07',{kind:'annual'})`);
  const key = x => x.j(`alertsFor('m2').filter(a=>a.id.startsWith('d-')).map(a=>a.key)`); await a.sync(); await b.sync(); assert.equal(key(b).length, 1);
  b.run(`allAlerts().filter(a=>a.id.startsWith('d-')).forEach(a=>commit([{t:'ack',id:a.id,patch:{on:true,label:'',ver:a.ver}}]))`); await b.sync(); await a.sync(); assert.deepEqual([key(a), key(b)], [[], []]);
  a.run(`set('m2','2026-12-07',{kind:'office'});set('m2','2026-12-07',{kind:'annual'})`); await a.sync(); await b.sync(); const k = key(b); assert.equal(k.length, 1); assert.deepEqual(key(a), k); for (const x of [a, b, a]) await x.sync(); assert.deepEqual([key(a), key(b)], [k, k]);
});
test('閲覧用CSV：同時に編集しても全員分がそろう。書けない時は残して、次の同期で作り直す', async () => {
  const nas = memDir(), a = base('devA'), b = device('devB'); nas.files.set('calendar_for_web.csv', { text: '', v: 1 }); for (const x of [a, b]) x.connect(nas); await a.sync(); await b.sync();
  const set = (x, m, t) => x.run(`commit([{t:'cell',id:cellId('${m}','2026-12-02'),patch:{text:'${t}'}}])`), view = () => nas.dirs.get('view').files.get('休暇等_2026-12.csv');
  set(a, 'm1', 'NOTE_A'); set(b, 'm2', 'NOTE_B'); await Promise.all([a.sync(), b.sync()]); await a.sync(); await b.sync(); assert.deepEqual(view().text.match(/NOTE_./g), ['NOTE_A', 'NOTE_B']);
  const v = view().v; for (const x of [a, b, a]) await x.sync(); assert.equal(view().v, v); // 同じ内容なら書かない
  const dir = nas.dirs.get('view'), get = dir.getFileHandle; dir.getFileHandle = async (...x) => { const h = await get(...x); return { ...h, createWritable: async () => { throw new Error('使用中'); } }; };
  set(a, 'm3', 'NOTE_C'); await a.sync(); assert.equal(view().v, v); assert.equal(a.run('sync.view.size'), 1); assert.equal(a.run('store.dirty.size'), 0); dir.getFileHandle = get; await a.sync(); assert.equal(view().text.match(/NOTE_./g).length, 3); assert.equal(a.run('sync.view.size'), 0);
  a.run(`commit([{t:'member',id:'m1',patch:{name:'改名 太郎'}}])`); await a.sync(); assert.ok(view().text.includes('改名 太郎'));
});
test('年次の予実：計画との差と、今後の必要数', () => {
  const d = base(); // 11/30時点（4月始まり）。計画12日=月1日
  d.run(`commit([{t:'member',id:'m2',patch:{annual:12}}]); set('m2','2026-06-01',{kind:'annual'}); set('m2','2026-07-01',{kind:'am'}); set('m2','2026-12-24',{kind:'annual'})`);
  const a = d.j(`annual(getEnt('member','m2'),2026)`);
  assert.equal(a.taken, 1.5); assert.equal(a.future, 1); assert.equal(a.past, 7); assert.equal(a.gap, -5.5); assert.equal(a.need, 2.1);
  assert.ok(d.j(`allAlerts().map(a=>a.id)`).includes('y-m2-2026-11'));
});
test('入力の解釈：区分＋自由記述に分ける', () => {
  const d = base(); assert.deepEqual(d.j(`['年休','ＰＭ半休 通院','顧客訪問','テレ','研修報告'].map(x=>parseEntry(x))`), [{ kind: 'annual', text: null }, { kind: 'pm', text: '通院' }, { kind: null, text: '顧客訪問' }, { kind: 'tele', text: null }, { kind: null, text: '研修報告' }]);
});
test('元に戻す・やり直し', () => {
  const d = base(); d.run(`set('m1','2026-12-01',{kind:'annual'}); set('m1','2026-12-01',{kind:'trip'}); undoRedo(false)`); const k = () => d.run(`cellOf('m1','2026-12-01').kind`);
  assert.equal(k(), 'annual'); d.run('undoRedo(false)'); assert.equal(k(), ''); d.run('undoRedo(true);undoRedo(true)'); assert.equal(k(), 'trip');
});
test('2台の同期：別項目は両方残り、同じ項目の同時変更だけ競合になる', async () => {
  const nas = memDir(), a = base('devA'), b = device('devB'); b.run(`var set=(m,k,p)=>commit([{t:'cell',id:cellId(m,k),patch:p}])`); a.connect(nas); b.connect(nas);
  nas.files.set('calendar_for_web.csv', { text: '', v: 1 });
  await a.sync(); await b.sync(); assert.equal(b.j('members()').length, 6);
  a.run(`set('m1','2026-12-01',{kind:'annual'})`); b.run(`set('m1','2026-12-01',{text:'メモ'}); set('m2','2026-12-01',{kind:'trip'})`); a.run(`set('m2','2026-12-01',{kind:'training'})`);
  for (const x of [a, b, a, b]) await x.sync();
  for (const x of [a, b]) { assert.equal(x.run(`cellOf('m1','2026-12-01').kind+cellOf('m1','2026-12-01').text`), 'annualメモ'); assert.equal(x.j('listConflicts()').length, 1); }
  assert.equal(a.run(`cellOf('m2','2026-12-01').kind`), b.run(`cellOf('m2','2026-12-01').kind`));
  b.run(`set('m2','2026-12-01',{kind:'trip'})`); for (const x of [b, a]) await x.sync();
  assert.equal(a.j('listConflicts()').length, 0); assert.equal(a.run(`cellOf('m2','2026-12-01').kind`), 'trip');
  const cal = [...(await nas.getDirectoryHandle('data')).dirs.get('calendar').files.keys()]; assert.deepEqual(cal.sort(), ['2026-12_devA.csv', '2026-12_devB.csv']);
});
test('4台が同時に同じマスを変えても、候補が一度に全部並び、1回選べば全員そろう', async () => {
  const nas = memDir(), a = base('devA'); nas.files.set('calendar_for_web.csv', { text: '', v: 1 }); a.connect(nas); await a.sync();
  const l = [a]; for (const n of ['devB', 'devC', 'devD', 'devE']) { const x = device(n); x.run(`var set=(m,k,p)=>commit([{t:'cell',id:cellId(m,k),patch:p}])`); x.connect(nas); await x.sync(); l.push(x); }
  const vals = ['annual', 'trip', 'training', 'tele', 'trip'], cand = x => x.j('listConflicts().map(c=>c.cand.map(v=>v.v).sort())'), kind = x => x.run(`cellOf('m1','2026-12-01').kind`);
  l.forEach((x, i) => x.run(`set('m1','2026-12-01',{kind:'${vals[i]}'})`));
  await Promise.all(l.map(x => x.sync())); for (const x of l) await x.sync(); // 本当に同時に書いてから、読み直す
  for (const x of l) assert.deepEqual(cand(x), [['annual', 'tele', 'training', 'trip']]); // 同じ内容の2人は1つにまとまる
  assert.equal(new Set(l.map(kind)).size, 1); // 選ぶ前も、全員に同じものが見える
  l[2].run(`set('m1','2026-12-01',{kind:'training'})`); await l[2].sync(); for (const x of l) await x.sync();
  for (const x of l) { assert.deepEqual(cand(x), []); assert.equal(kind(x), 'training'); }
});
test('競合の解決が同時に重なった時は、選んだものどうしだけがもう一度競合になる', async () => {
  const nas = memDir(), a = base('devA'); nas.files.set('calendar_for_web.csv', { text: '', v: 1 }); a.connect(nas); await a.sync();
  const l = [a]; for (const n of ['devB', 'devC']) { const x = device(n); x.run(`var set=(m,k,p)=>commit([{t:'cell',id:cellId(m,k),patch:p}])`); x.connect(nas); await x.sync(); l.push(x); }
  ['annual', 'trip', 'tele'].forEach((v, i) => l[i].run(`set('m1','2026-12-01',{kind:'${v}'})`)); for (let i = 0; i < 2; i++) for (const x of l) await x.sync();
  l[0].run(`set('m1','2026-12-01',{kind:'annual'})`); l[1].run(`set('m1','2026-12-01',{kind:'trip'})`); for (let i = 0; i < 2; i++) for (const x of l) await x.sync();
  for (const x of l) assert.deepEqual(x.j('listConflicts().map(c=>c.cand.map(v=>v.v).sort())'), [['annual', 'trip']]);
});
test('競合の解決を取り消すと、全員の画面で同じ候補の競合に戻り、選び直せる', async () => {
  const nas = memDir(), a = base('devA'); nas.files.set('calendar_for_web.csv', { text: '', v: 1 }); a.connect(nas); await a.sync();
  const l = [a]; for (const n of ['devB', 'devC']) { const x = device(n); x.run(`var set=(m,k,p)=>commit([{t:'cell',id:cellId(m,k),patch:p}])`); x.connect(nas); await x.sync(); l.push(x); }
  const all = async () => { for (let i = 0; i < 2; i++) for (const x of l) await x.sync(); }, cand = x => x.j('listConflicts().map(c=>c.cand.map(v=>v.v+v.at))'), kind = x => x.run(`cellOf('m1','2026-12-01').kind`);
  for (const [i, v] of ['annual', 'trip', 'tele'].entries()) { clock.t += 60000; l[i].run(`set('m1','2026-12-01',{kind:'${v}'})`); } await all(); const before = cand(a); assert.equal(before[0].length, 3);
  clock.t += 60000; l[1].run(`commit([{t:'cell',id:cellId('m1','2026-12-01'),patch:{kind:'tele'}}],{via:'競合の解決'})`); await all(); // 仮に出ていたものと同じ内容を選んでも、記録は残る
  for (const x of l) assert.deepEqual(cand(x), []);
  await a.run(`hist.solved().then(r=>{globalThis.S=r})`); const r = a.j('S'); assert.equal(r.length, 1); assert.equal(r[0].v, '競合の解決'); assert.equal(r[0].c.c.length, 3); assert.equal(a.run('whyNotUndo(S[0])'), '');
  clock.t += 60000; a.run('undoConf(S[0])'); await all(); for (const x of l) assert.deepEqual(cand(x), before); assert.equal(a.run('whyNotUndo(S[0])'), '競合中'); // 決めた人とは別の端末から取り消す
  l[2].run(`set('m1','2026-12-01',{kind:'annual'})`); await all(); for (const x of l) { assert.deepEqual(cand(x), []); assert.equal(kind(x), 'annual'); }
  assert.equal(a.run('whyNotUndo(S[0])'), 'その後に変更あり'); assert.equal(a.run('undoConf(S[0])'), 0); assert.equal(kind(a), 'annual');
  l[2].run('undoRedo(false)'); await all(); for (const x of l) assert.deepEqual(cand(x), before); // Ctrl+Z でも競合に戻る
  l[2].run('undoRedo(true)'); await all(); for (const x of l) { assert.deepEqual(cand(x), []); assert.equal(kind(x), 'annual'); }
  clock.t = T0;
});
test('協力会社の人には通知しない。班変更の列は、前の見出し「異動」でも取り込める', async () => {
  const d = base(); d.run(`commit([{t:'company',id:'x',patch:{name:'X社'}},{t:'member',id:'p1',patch:{name:'BP1',company:'x',mgr:true}}])`);
  assert.ok(d.j(`alertsFor('m1')`).length > 0); assert.equal(d.j(`alertsFor('p1')`).length, 0);
  for (const [i, h] of ['班変更', '異動'].entries()) { d.ctx.__b = new TextEncoder().encode(`名前,班,${h},在籍開始\n新人${i},A,2026-12-07→B,2026-12-01\n`).buffer; await d.run(`planFromFile('m.csv',__b).then(p=>commit(p.ops))`); assert.deepEqual(d.j(`findMember('新人${i}').moves`), ['2026-12-07|B']); }
});
test('名前の出し方：フルネーム・苗字・表示名。取り込みでは表示名でも見つかる', () => {
  const d = base(); d.run(`commit([['k1','加藤 友三郎','加藤(友)'],['k2','加藤 高明',''],['k3','鈴木 貫太郎',''],['k4','福田 康夫','福田康']].map(([id,name,disp])=>({t:'member',id,patch:{...FIELDS.member,name,disp}})))`);
  const n = m => d.j(`['k1','k2','k3','k4'].map(i=>shortName(i,'${m}'))`);
  assert.deepEqual(n('full'), ['加藤 友三郎', '加藤 高明', '鈴木 貫太郎', '福田 康夫']); assert.deepEqual(n('last'), ['加藤', '加藤', '鈴木', '福田']);
  assert.deepEqual(n('disp'), ['加藤(友)', '加藤 高明', '鈴木', '福田康']);
  assert.deepEqual(d.j(`['加藤 高明','加藤(友)','鈴木','加藤','福田康'].map(x=>findMember(x)?.id||'')`), ['k2', 'k1', 'k3', '', 'k4']);
});
test('壊れたファイルがあっても、ほかの人の分は取り込める', async () => {
  const nas = memDir(), a = base('devA'), b = device('devB'); nas.files.set('calendar_for_web.csv', { text: '', v: 1 }); a.connect(nas); await a.sync();
  nas.dirs.get('data').dirs.get('settings').files.set('devX.csv', { text: '管理情報\n"{こわれ', v: 99 }); b.connect(nas); await b.sync(); assert.equal(b.j('members()').length, 6); assert.equal(b.run('sync.bad.size'), 1);
});
test('書き込みに失敗した変更は残り、次回書き込む', async () => {
  const nas = memDir(), a = base('devA'); nas.files.set('calendar_for_web.csv', { text: '', v: 1 }); a.connect(nas); await a.sync();
  const cal = await (await nas.getDirectoryHandle('data')).getDirectoryHandle('calendar', { create: true }), org = cal.getFileHandle; cal.getFileHandle = async () => { throw new Error('使用中'); };
  a.run(`set('m1','2026-12-01',{kind:'annual'})`); await assert.rejects(a.sync()); assert.ok(a.run(`store.dirty.has('cal:2026-12')`)); cal.getFileHandle = org; await a.sync(); assert.ok(cal.files.has('2026-12_devA.csv'));
});
test('書き出し→取り込みで元に戻る（予定・設定）', async () => {
  const a = base('devA'), b = device('devB'); a.run(`set('m1','2026-12-01',{kind:'annual',text:'=1+1,"x"'}); set('t-A','2026-12-03',{kind:'office'}); set('m2','2026-12-31',{av:'ng'})`);
  const enc = s => new TextEncoder().encode(s).buffer;
  for (const [n, c] of [['s.csv', 'settingsCsv()'], ['c.csv', 'longCsv()']]) { b.ctx.__b = enc(a.run(c)); await b.run(`planFromFile('${n}',__b).then(p=>commit(p.ops))`); }
  assert.equal(b.run('longCsv()'), a.run('longCsv()')); assert.equal(b.run('settingsCsv()'), a.run('settingsCsv()'));
  assert.ok(a.run('longCsv()').includes(`"'=1+1,""x"""`));
});
test('エクセル形式のCSVも取り込める（年のない日付）', async () => {
  const d = base(); d.ctx.__b = new TextEncoder().encode('メンバー,班,12/30,12/31,1/1,1/4\n新人（管理職）,C,出社可能,出社不可,,年次\n担当2,A,,,,PM半休 通院\n').buffer;
  await d.run(`planFromFile('x.csv',__b).then(p=>{commit(p.ops);globalThis.inf=p.info})`);
  const m = d.j(`findMember('新人')`); assert.equal(m.mgr, true); assert.equal(d.run(`cellOf('${m.id}','2027-01-04').kind+cellOf('${m.id}','2026-12-31').av`), 'annualng'); assert.equal(d.run(`cellOf('m2','2027-01-04').text`), '通院'); assert.equal(d.j('lhList()').length, 1);
});
test('班変更：日付の前後で班が変わり、人数と既定も追従する', () => {
  const d = base(); d.run(`commit([{t:'member',id:'m2',patch:{moves:['2026-12-07|B']}}])`);
  assert.deepEqual(d.j(`['2026-12-04','2026-12-07'].map(k=>teamOf(getEnt('member','m2'),k)+defaultKind(getEnt('member','m2'),k)+countsOn(k,'B').total)`), ['Aoffice3', 'Boffice4']);
});
test('会社：協力会社は会社のルールに従い、年次と連休の管理から外れる', () => {
  const d = base(); d.run(`commit([{t:'company',id:'x',patch:{name:'X社'}},{t:'member',id:'p1',patch:{name:'BP1',company:'x'}},{t:'rule',id:'rx',patch:{target:'c-x',from:'2026-01-01',type:'daily',pat:['office']}},{t:'lh',id:'l1',patch:{name:'連休',from:'2026-12-04',to:'2026-12-06'}}])`);
  assert.equal(d.run(`defaultKind(getEnt('member','p1'),'2026-12-02')`), 'office'); const a = d.j(`allAlerts().map(a=>a.id+JSON.stringify(a.to))`);
  assert.ok(a.some(x => x.startsWith('y-m1')) && !a.some(x => x.startsWith('y-p1'))); assert.ok(!a.find(x => x.startsWith('l-l1')).includes('p1'));
  assert.equal(d.run(`countsOn('2026-12-02','own').total+':'+countsOn('2026-12-02','c-x').total`), '6:1');
});
test('移行：今のExcel → 名簿を直す → 本番に「名簿と設定」と今のExcelを同時に取り込む', async () => {
  const xls = (...rows) => new TextEncoder().encode(rows.map(r => r.join(',')).join('\n') + '\n').buffer, H = ['メンバー', '班', '2026/12/1', '2026/12/2', '2026/12/3'];
  const old = xls(H, ['加藤(友)（管理職）', 'A', '年次', '', ''], ['加藤高', 'A', '', 'テレ', ''], ['山田', 'X社', '', '', '出張']);
  const a = device('devA'); a.run('commit(seedOps())'); a.ctx.__b = old; await a.run(`planFromFile('old.csv',__b).then(p=>commit(p.ops))`); assert.equal(a.j('members()').length, 3); assert.equal(a.run(`findMember('加藤(友)').mgr`), true);
  const s = a.j(`(()=>{const s=bundleSheets(false);const m=s.find(x=>x.name==='メンバー').rows,h=m[0],at=n=>h.indexOf(n);const set=(n,o)=>{const r=m.find(r=>r[at('名前')]===n);for(const k in o)r[at(k)]=o[k]};set('加藤(友)',{名前:'加藤 友三郎',表示名:'加藤(友)'});set('加藤高',{名前:'加藤 高明',表示名:'加藤高'});set('山田',{名前:'山田 太郎',表示名:'山田',会社:'X社',班:''});return s})()`);
  assert.ok(!s.some(x => x.name === '予定'));
  const b = device('devB'); b.run('commit(seedOps())'); b.ctx.__s = s; b.ctx.__n = old; await b.run(`planFromFiles([{name:'old.csv',buf:__n},{name:'r.xlsx',buf:writeXlsx(__s).buffer}]).then(p=>{globalThis.I=p.info;commit(p.ops)})`);
  assert.deepEqual(b.j(`members().map(m=>[m.name,m.disp,companyName(m.company),teamName(m.team),m.mgr])`), [['加藤 友三郎', '加藤(友)', '', 'A', true], ['加藤 高明', '加藤高', '', 'A', false], ['山田 太郎', '山田', 'X社', '', false]]);
  assert.deepEqual(b.j('I.warns'), []); assert.equal(b.run(`['加藤 友三郎|2026-12-01','加藤 高明|2026-12-02','山田 太郎|2026-12-03'].map(x=>x.split('|')).map(([n,k])=>cellOf(findMember(n).id,k).kind).join()`), 'annual,tele,trip');
});
test('一式のExcel：書き出して空のチームに取り込むと、すべて元どおりになる', async () => {
  const a = base('devA'), b = device('devB');
  a.run(`commit([{t:'company',id:'x',patch:{name:'X社',order:1}},{t:'member',id:'p1',patch:{name:'BP1',company:'x',order:7,from:'2026-04-01'}},{t:'member',id:'m2',patch:{moves:['2026-12-07|B']}},{t:'rule',id:'rx',patch:{target:'c-x',from:'2026-01-01',type:'weekly',pat:['office','office','tele','office','office','','']}},
    {t:'duty',id:'d1',patch:{...FIELDS.duty,name:'朝会',days:[1,3],unit:'week',members:['m1','p1'],from:'2026-12-01'}},{t:'dutyday',id:'d1_2026-12-07',patch:{member:'m5'}},{t:'dutyday',id:'d1_2026-12-09',patch:{member:'-'}},{t:'plan',id:'m1-2026',patch:{target:12,m0:2}},{t:'arule',id:'a9',patch:{name:'X社',team:'c-x',max:2}},{t:'lh',id:'l1',patch:{name:'年末',from:'2026-12-29',to:'2027-01-04',due:'2026-12-10'}}]);
    set('m1','2026-12-01',{kind:'annual',text:'<a>&"改\\n行"'}); set('t-A','2026-12-03',{kind:'office'}); set('m2','2026-12-31',{av:'ng'}); set('m2','2026-12-05',{kind:'office'}); set('m2','2026-12-10',{kind:'furikyu',link:'2026-12-05'})`);
  b.ctx.__b = a.run('writeXlsx(bundleSheets())').buffer; await b.run(`planFromFile('i.xlsx',__b).then(p=>{globalThis.inf={...p.info,notes:[...p.info.notes]};commit(p.ops)})`);
  assert.deepEqual(b.j('inf.warns'), []); assert.deepEqual(b.j('inf.unread'), []); assert.deepEqual(b.j('longRows()'), a.j('longRows()'));
  const s = d => d.j(`parseCsv(settingsCsv())`).map(r => r.join('|')).sort(); assert.deepEqual(s(b), s(a));
  await b.run(`planFromFile('i.xlsx',__b).then(p=>{globalThis.n=commit(p.ops)})`); assert.equal(b.run('n'), 0, '2回目は変化なし');
});
test('一式でない取り込み：足りない参照は、飛ばして知らせる', async () => {
  const d = base(), enc = s => new TextEncoder().encode(s).buffer; d.ctx.__f = [{ name: '当番.csv', buf: enc('当番名,曜日,交代,順番,開始日\n鍵当番,月,週ごと,担当1→いない人→担当2,2026-12-01\n') }, { name: '変更.csv', buf: enc('日付,当番名,担当\n2026-12-07,鍵当番,担当3\n2026-12-14,ない当番,担当3\n') }];
  await d.run(`planFromFiles(__f.reverse()).then(p=>{globalThis.inf=p.info;commit(p.ops)})`); const du = d.j(`listEnt('duty')[0]`);
  assert.deepEqual(du.members, ['m1', 'm2']); assert.equal(d.run(`dutyMember(listEnt('duty')[0],'2026-12-07')`), 'm3'); assert.equal(d.j('inf.warns').length, 2);
});
test('お試しデータ：どの時期に作っても、2年分が矛盾なくできる', () => {
  for (const [y, m, dd] of [[2026, 12, 29], [2027, 4, 1], [2027, 8, 15], [2028, 2, 29]]) {
    setDay(y, m, dd); const d = device('x'); d.run(`commit(seedOps(),{undo:false}); var s=demoStory(); store.me=s.me; applyDemoStory(s)`);
    const r = d.j(`({now:['own','A','B','c-X','c-Y','c-Z'].map(g=>countsOn(today(),g).total),cells:store.ents.cell.size,out:[...s.cells.keys()].filter(id=>{const c=splitCell(id),m=getEnt('member',c.owner);return m&&!activeOn(m,c.date)}).length,
      furi:members().flatMap(m=>furikae(m.id).open).length,late:listEnt('duty').flatMap(d=>keysBetween(s.from,addKey(today(),-1),900).filter(k=>{const x=dutyMember(d,k);return x&&dutyTrouble(d,x,k)})).length,al:allAlerts().map(a=>a.id.slice(0,4)),ann:members().filter(m=>isOwn(m)&&activeOn(m,today())).map(m=>annual(m,fyOf(today())-1).taken)})`);
    if (process.env.V) console.log(y, m, JSON.stringify(r));
    assert.ok(r.now[1] >= 9 && r.now[2] >= 9 && r.now[3] === 5 && r.now[5] === 5, String(r.now)); assert.ok(r.cells > 1500); assert.equal(r.out, 0); assert.ok(r.furi >= 1 && r.furi <= 4, 'furi ' + r.furi); assert.ok(r.late <= 3, 'late ' + r.late);
    for (const a of ['s-a1', 's-a2', 's-a3']) assert.ok(r.al.includes(a), a);
  }
  clock.t = T0;
});
const TD = path.join(__dirname, '../testdata'), load = p => { const b = fs.readFileSync(path.join(TD, p)); return { name: path.basename(p), buf: b.buffer.slice(b.byteOffset, b.byteOffset + b.length) }; };
test('testdata：READMEに書いた結果になる（Excel・CSV・間違い入り）', async () => {
  const mk = async l => { const d = device('x'); d.run('commit(seedOps())'); return { d, imp: async l => { d.ctx.__f = l; await d.run(`planFromFiles(__f).then(p=>{globalThis.inf={...p.info,notes:[...p.info.notes]};commit(p.ops)})`); return d.j('inf'); } }; };
  const a = await mk(), i = await a.imp([load('1_一式.xlsx')]); assert.deepEqual(i.warns, []); assert.deepEqual(i.unread, []); assert.deepEqual(i.notes, ['来客対応']); assert.equal(i.members.length, 8);
  const c = await mk(); const ic = await c.imp(fs.readdirSync(path.join(TD, '1_一式（CSV）')).reverse().map(f => load('1_一式（CSV）/' + f))); assert.deepEqual(ic.warns, []);
  const norm = d => d.j(`longRows().slice(1).map(r=>[r[0],...r.slice(2)].join('|')).sort()`); assert.deepEqual(norm(c.d), norm(a.d));
  const at = (n, k, x) => a.d.run(`(()=>{const m=findMember('${n}'),k='2027-01-${k}';return ${x}})()`);
  assert.equal(at('テスト 三奈', 18, 'teamName(teamOf(m,k))'), '乙'); assert.equal(at('テスト 三奈', 20, 'special(m,listEnt("sleave").find(s=>s.name==="リフレッシュ休暇"),2026).total'), 1); assert.equal(at('協力 六花', 13, 'kindOf(cellOf(m.id,k).kind).name+(isOff("2027-01-22"))'), 'テレtrue');
  assert.equal(at('テスト 二葉', 16, 'furikae(m.id).pair.get(k)'), '2027-01-19'); assert.equal(at('協力 七海', 13, 'dutiesOf(m.id,k).map(d=>d.name).join()'), '鍵当番');
  const j = await a.imp([load('2_予定だけ（今のExcelの形）.xlsx')]); assert.deepEqual(j.members, ['テスト 九美']); assert.equal(j.over, 1); assert.equal(at('テスト 一郎', 14, 'kindOf(cellOf(m.id,k).kind).name+cellOf(m.id,k).text'), '年次大阪');
  const n = a.d.j('store.ents.cell.size'), e = await a.imp([load('3_間違いを含む.xlsx')]); assert.equal(e.warns.length, 7, e.warns.join('\n')); assert.deepEqual(e.unread, ['メモ']); assert.deepEqual(e.notes, ['ワーケーション']); assert.equal(a.d.j('store.ents.cell.size'), n + 1); if (process.env.V) console.log(e.warns.join('\n'));
});
test('Shift_JIS のCSVも読める', async () => {
  const d = base(); d.ctx.__b = Uint8Array.from([0x93, 0xfa, 0x95, 0x74, 0x2c, 0x83, 0x81, 0x83, 0x93, 0x83, 0x6f, 0x81, 0x5b, 0x2c, 0x8b, 0xe6, 0x95, 0xaa, 0x0a, ...Buffer.from('2026/12/1,'), 0x92, 0x53, 0x93, 0x96, 0x31, 0x2c, 0x94, 0x4e, 0x8e, 0x9f, 0x0a]).buffer; // 日付,メンバー,区分 / 担当1,年次
  await d.run(`planFromFile('s.csv',__b).then(p=>commit(p.ops))`); assert.equal(d.run(`cellOf('m1','2026-12-01').kind`), 'annual');
});
test('履歴：誰が何を何に変えたかが、月ごとに全員分たまる', async () => {
  const nas = memDir(), a = base('devA'), b = device('devB'); nas.files.set('calendar_for_web.csv', { text: '', v: 1 }); a.connect(nas); await a.sync(); b.connect(nas); await b.sync();
  a.run(`store.me='m1'; set('m1','2026-12-01',{kind:'annual',text:'=通院'}); set('m1','2026-12-01',{kind:'am'}); undoRedo(false)`); await a.sync();
  b.run(`store.me='m4'; commit([{t:'team',id:'C',patch:{name:'C'}}]); commit([{t:'team',id:'C',patch:{del:true}}])`); await b.sync(); await a.sync();
  const l = await a.run(`hist.read('2026-11')`), s = l.map(x => [x.byName, x.w, x.f, x.b, x.a, x.v].join('|'));
  assert.ok(s.includes('担当1|担当1 2026-12-01|自由記述||=通院|入力')); assert.ok(s.includes('担当1|担当1 2026-12-01|区分|年次|AM半休|入力')); assert.ok(s.includes('担当1|担当1 2026-12-01|区分|AM半休|年次|元に戻す'));
  assert.ok(s.some(x => x.startsWith('担当4|C|（追加）||班名：C'))); assert.ok(s.includes('担当4|C|（削除）|||入力')); assert.equal((await a.run(`hist.read('2026-10')`)).length, 0);
  assert.deepEqual((await b.run(`hist.read()`)).length, l.length, 'どの端末から見ても同じ件数'); assert.deepEqual([...nas.dirs.get('data').dirs.get('history').files.keys()].sort(), ['2026-11_devA.csv', '2026-11_devB.csv']);
  a.run(`commit([{t:'team',id:'A',patch:{order:9}}])`); assert.equal((await a.run('hist.read()')).length, l.length, '並び順だけの変更は残さない');
});
test('旧い書き方「班の規定」のファイルも取り込める', async () => {
  const d = base(); for (const [w, day] of [['規定', 3], ['既定', 4]]) { d.ctx.__b = new TextEncoder().encode(`日付,メンバー,区分\n2026/12/${day},A班の${w},出社\n`).buffer; await d.run(`planFromFile('a.csv',__b).then(p=>commit(p.ops))`); assert.equal(d.run(`cellOf('t-A','2026-12-0${day}').kind`), 'office'); }
});
const X = process.env.SAMPLE_XLSX || path.join(__dirname, '../../tmp/休暇等カレンダーイメージ.xlsx');
test('実際のExcelを取り込める', { skip: !fs.existsSync(X) }, async () => {
  const d = device('x'); d.run('commit(seedOps())'); const b = fs.readFileSync(X); d.ctx.__b = b.buffer.slice(b.byteOffset, b.byteOffset + b.length);
  await d.run(`planFromFile('x.xlsx',__b).then(p=>{commit(p.ops);globalThis.inf={...p.info,notes:[...p.info.notes]}})`);
  const i = d.j('inf'); assert.deepEqual(i.members, ['担当1', '担当2', '担当3', '担当4', '担当5', '担当6']); assert.deepEqual(i.notes, []); assert.deepEqual(i.unread, []); assert.equal(i.lh.length, 1);
  assert.equal(d.run(`kindOf(cellOf(findMember('担当4').id,'2026-12-15').kind).name`), '年次'); assert.equal(d.run(`findMember('担当1').mgr`), true); assert.equal(d.run(`cellOf(findMember('担当2').id,'2026-12-29').av`), 'ng');
});
test('バックアップ：世代数を超えた分だけ消し、ほかのフォルダは残す', async () => {
  const d = base(), dir = memDir(); d.ctx.__b = dir; await dir.getDirectoryHandle('大事なフォルダ', { create: true });
  for (let i = 0; i < 4; i++) { clock.t += 1000; await d.run('writeBackup(__b,2)'); } clock.t = T0;
  assert.equal(dir.dirs.size, 3); assert.ok(dir.dirs.has('大事なフォルダ'));
});
test('通知の相関チェック：①の日数が②の上限になり、見逃す組み合わせを知らせる', () => {
  const d = base(), ck = (k, saved = {}) => d.j(`osCheck('${k}',${JSON.stringify(saved)})`), set = (t, id, patch) => d.run(`commit([{t:'${t}',id:'${id}',patch:${JSON.stringify(patch)}}])`), timed = rep => ({ now: false, start: false, rep, at: '12:00' });
  d.run(`commit(['arule','lh','sleave'].flatMap(t=>listEnt(t).map(r=>({t,id:r.id,patch:{del:true}}))))`);
  assert.match(ck('s').off, /有効な条件がない/);
  set('arule', 'r1', { name: 'A', on: true, target: 'work', team: '', max: 1, unit: 'n', lead: 5 }); assert.equal(ck('s').cap, 5); assert.equal(ck('s').warn, '');
  assert.match(ck('s', { s: timed('first') }).warn, /見逃す/); assert.equal(ck('s', { s: timed('work') }).warn, ''); assert.equal(ck('s', { s: { ...timed('first'), now: true } }).warn, '');
  assert.equal(ck('s', { s: timed('week') }).warn, ''); set('arule', 'r2', { name: 'B', on: true, target: 'work', max: 1, unit: 'n', lead: 2 }); assert.equal(ck('s').cap, 5); assert.match(ck('s', { s: timed('week') }).warn, /2営業日前/);
  assert.match(ck('s', { s: timed('') }).off, /パソコンには出ません/);
  set('config', 'config', { lag: 0 }); assert.match(ck('y').off, /通知しない/); set('config', 'config', { lag: 999 }); assert.ok(d.j('alertCheck()').some(x => x.includes('年次の目標')));
  const y = +d.run('today()').slice(0, 4) + 1; set('lh', 'x', { name: '連休', from: `${y}-06-28`, to: `${y}-06-30`, due: `${y}-06-20` });
  assert.match(ck('l', { l: timed('first') }).warn, /連休/); assert.equal(ck('l', { l: timed('week') }).warn, ''); set('lh', 'x', { due: '' }); assert.match(ck('l', { l: timed('first') }).warn, /連休/); set('config', 'config', { lhLead: 30 }); assert.equal(ck('l', { l: timed('first') }).warn, '');
  set('arule', 'r1', { max: 99 }); assert.ok(d.j('alertCheck()').some(x => x.includes('「A」') && x.includes('毎日')));
});
test('パソコンの通知：定時は決めた日時に1回だけ、閉じていた月の分は次に開いた時に出す', () => {
  const d = base(), at = (...a) => new Date(2026, ...a).getTime(), slot = (rep, now, t = '12:00') => { const x = d.run(`osSlot('${rep}','${t}',${now})`); return x ? new Date(x).toLocaleString('sv') : ''; };
  assert.equal(slot('work', at(11, 1, 11, 59)), ''); assert.equal(slot('work', at(11, 1, 12, 0)), '2026-12-01 12:00:00'); assert.equal(slot('work', at(11, 5, 13)), ''); assert.equal(slot('day', at(11, 5, 13)), '2026-12-05 12:00:00');
  assert.equal(slot('week', at(11, 9, 9)), '2026-12-07 12:00:00'); assert.equal(slot('week', at(11, 7, 9)), '2026-11-30 12:00:00');
  assert.equal(slot('first', at(10, 2, 9)), '2026-10-01 12:00:00'); assert.equal(slot('first', at(10, 2, 13)), '2026-11-02 12:00:00'); // 11/1は日曜
  assert.equal(slot('last', at(10, 30, 9)), '2026-10-30 12:00:00'); assert.equal(slot('both', at(11, 1, 13)), '2026-12-01 12:00:00'); assert.equal(slot('', at(11, 1, 13)), '');
  const pick = (saved, st, now) => d.j(`osPick([{id:'s-1',date:'2026-12-02'},{id:'s-2',date:'2026-12-25'},{id:'y-1',date:''}],${JSON.stringify(saved)},${JSON.stringify(st)},${now})`), ids = x => x.hit.map(a => a.id);
  const x = pick({}, { ids: [], at: at(10, 30, 9) }, at(10, 30, 9, 1)); assert.deepEqual(ids(x), ['s-1']); assert.deepEqual(x.ids, ['s-1', 'y-1']); // 7営業日より先は、まだ出さない
  assert.deepEqual(ids(pick({}, { ids: x.ids, at: at(10, 30, 9) }, at(10, 30, 11))), []); assert.deepEqual(ids(pick({}, { ids: x.ids, at: at(10, 30, 11) }, at(10, 30, 12))), ['s-1']); assert.deepEqual(ids(pick({}, { ids: x.ids, at: at(10, 30, 12) }, at(10, 30, 12, 1))), []);
  assert.deepEqual(ids(pick({}, { ids: x.ids, at: at(9, 30, 9) }, at(10, 30, 9))), ['y-1']); assert.deepEqual(ids(pick({}, { ids: x.ids, at: at(10, 30, 11), boot: true }, at(10, 30, 11, 1))), ['s-1']);
  assert.deepEqual(ids(pick({ s: { now: false, start: false, rep: '' }, y: { rep: 'work', at: '09:30' } }, { ids: [], at: at(10, 30, 9) }, at(10, 30, 10))), ['y-1']);
});
test('同じドメインのほかのアプリと混ざらない：アプリのID、保存するものの名前、消すキャッシュ', async () => {
  const fs = require('fs'), path = require('path'), root = path.join(__dirname, '..'), rd = f => fs.readFileSync(path.join(root, f), 'utf8');
  assert.equal(new URL(JSON.parse(rd('manifest.webmanifest')).id, 'https://example.github.io').pathname, '/team-calendar/');
  const js = fs.readdirSync(path.join(root, 'js')).map(f => rd('js/' + f)).join('\n'); assert.doesNotMatch(js, /(local|session)Storage\.clear|caches\.|deleteDatabase|\.unregister\(/);
  for (const m of js.matchAll(/localStorage\.\w+\(([^,)]+)/g)) assert.match(m[1], /^(ME_KEY|'team-calendar-)/);
  const on = {}, gone = [], names = ['team-calendar-v0.0.1', 'task-clock-team-v1.7.2', 'tokei-v3', 'cy-v3'];
  const caches = { keys: async () => [...names, cur], delete: async k => gone.push(k) }, cur = 'team-calendar-v' + /VER = '([^']+)'/.exec(rd('service-worker.js'))[1];
  new Function('self', 'caches', 'location', rd('service-worker.js'))({ addEventListener: (k, f) => { on[k] = f; }, clients: { claim: async () => {} } }, caches, { origin: 'https://example.github.io' });
  let p; on.activate({ waitUntil: x => { p = x; } }); await p; assert.deepEqual(gone, ['team-calendar-v0.0.1']);
});
