// 每日复盘原型（OpenSpec daily-review）：负责人复盘、已完成、业务员视图、处理弹窗、复盘设置、今日待办的复盘安排。
// build.py 把 _kit.js、凭证原型.js、线索第二期原型.js、聊天上传的小工具与本文件拼起来。人名、公司、单号、对话均为虚构。

const TABS = [['工作台', 0], ['每日复盘', 1]];
const inkOf = (T, k) => INK[T.key][k];
const dot = (U, T, p) => U.tx(p, '·', { fontSize: 13, fill: solid(T.faint) });
const wrap = (U, p, o) => U.box(p, Object.assign({ width: 'fill_container', layout: 'vertical' }, o || {}));
const line = (U, p, o) => U.box(p, Object.assign({ width: 'fill_container', layout: 'horizontal', alignItems: 'center', gap: 8 }, o || {}));

// ———— 页头：标题、日期、更新、设置
function head(U, T, p, o) {
  const { tx, icon, box } = U;
  const h = line(U, p, { height: 40, gap: 12 });
  tx(h, '每日复盘', { fontSize: 20, fontWeight: 600, fill: solid(T.ink) });
  const d = box(h, { layout: 'horizontal', gap: 4, alignItems: 'center' });
  U.iconBtn(d, 'chevron-left', { bg: T.page, c: T.body });
  const dd = box(d, { height: 36, layout: 'horizontal', gap: 8, alignItems: 'center', padding: [0, 12], cornerRadius: 8, fill: solid(T.card), stroke: { thickness: 1, fill: solid(T.field) } });
  icon(dd, 'calendar', 16, T.sub); tx(dd, '12-25 周五', { fontSize: 14, fill: solid(T.ink) });
  U.iconBtn(d, 'chevron-right', { bg: T.page, c: T.faint });
  tx(h, o.sub || '', { fontSize: 13, fill: solid(T.sub), width: 'fill_container' });
  if (o.lead) { if (o.lead !== 'done') U.textBtn(h, '更新', 'refresh-cw', T.body); U.textBtn(h, '复盘设置', 'settings', T.body); }
}

// ———— 人员：参加复盘的一组，单独看的另一组
function people(U, T, p, list, solo) {
  const { tx, icon, box, card } = U;
  const r = line(U, p, { gap: 12, height: 60 });
  const one = ([n, s, on]) => {
    const c = card(r, Object.assign({ width: 'fill_container', height: 60, layout: 'horizontal', gap: 10, alignItems: 'center', padding: [0, 16] }, on ? { stroke: { thickness: 2, fill: solid(P) } } : {}));
    tx(c, n, { fontSize: 14, fontWeight: 600, fill: solid(T.ink), width: 'fill_container' });
    if (s === 'done') { icon(c, 'circle-check', 16, inkOf(T, 'ok')); tx(c, '已完成', { fontSize: 13, fill: solid(T.sub) }); }
    else if (s === 0) tx(c, '正常', { fontSize: 13, fill: solid(T.sub) });
    else { tx(c, String(s), { fontSize: 16, fontWeight: 600, fontFamily: NUM, fill: solid(T.ink) }); tx(c, '条待处理', { fontSize: 13, fill: solid(T.sub) }); }
  };
  list.forEach(one);
  box(r, { width: 1, height: 32, fill: solid(T.key === 'light' ? '#D3D8DD' : T.line) });
  tx(r, '单独看', { fontSize: 13, fill: solid(T.sub) });
  solo.forEach(one);
}

// ———— 一步：左侧序号，标题后跟一句结论
function step(U, T, p, n, title, say, tone, o) {
  o = o || {}; const { tx, box, icon } = U;
  const s = box(p, { width: 'fill_container', layout: 'horizontal', gap: 14, alignItems: 'start', padding: [18, 20] });
  const c = box(s, { width: 26, height: 26, cornerRadius: 13, layout: 'horizontal', justifyContent: 'center', alignItems: 'center', fill: solid(T.st.neu[1]) });
  if (tone === 'ok') icon(c, 'check', 14, inkOf(T, 'ok'), false); else tx(c, String(n), { fontSize: 13, fontWeight: 600, fontFamily: NUM, fill: solid(T.body) });
  const m = wrap(U, s, { gap: 10 });
  const h = line(U, m, { height: 26, gap: 10 });
  tx(h, title, { fontSize: 16, fontWeight: 600, fill: solid(T.ink) });
  tx(h, say, { fontSize: 14, fill: solid(T.sub), width: 'fill_container' });
  if (o.note) tx(h, o.note, { fontSize: 12, fill: solid(T.sub) });
  return m;
}

// 条目右侧的操作：没处理给「加到明天」和更多；处理了写结果和撤销；只读只写结果
function acts(U, T, r, a) {
  if (!a) return;
  if (a === 'todo') { U.btn(r, '加到明天', null, { h: 32, fs: 13 }); U.iconBtn(r, 'ellipsis', { c: T.body }); return; }
  U.icon(r, a.t === '暂不处理' ? 'minus' : 'check', 14, a.t === '暂不处理' ? T.sub : inkOf(T, 'ok')); U.tx(r, a.t, { fontSize: 13, fill: solid(T.body) });
  if (a.undo) U.textBtn(r, '撤销', null, T.sub);
}
// 条目：第一行客户与金额，第二行为什么要处理
function item(U, T, p, o) {
  const { tx } = U;
  U.hr(p);
  const r = line(U, p, { gap: 12, height: 56 });
  const m = wrap(U, r, { gap: 4 });
  const l1 = line(U, m); tx(l1, o.n, { fontSize: 14, fontWeight: 600, fill: solid(T.ink) });
  if (o.doc) tx(l1, o.doc, { fontSize: 13, fontFamily: NUM, fill: solid(T.body) });
  if (o.tag) U.label(l1, o.tag, T.st.neu.slice(0, 1).concat(T.st.neu[1]));
  const l2 = line(U, m, { gap: 6 }); tx(l2, o.why, { fontSize: 13, fill: solid(o.hot ? inkOf(T, o.hot) : T.sub) });
  if (o.more) { dot(U, T, l2); tx(l2, o.more, { fontSize: 13, fill: solid(T.sub), width: 'fill_container' }); }
  if (o.amt) tx(r, o.amt, { fontSize: 14, fontWeight: 600, fontFamily: NUM, fill: solid(T.ink) });
  const ar = o.amt ? U.box(r, { width: 150, layout: 'horizontal', gap: 10, alignItems: 'center', justifyContent: 'end' }) : r;
  if (o.act) o.act(ar); else acts(U, T, ar, o.a);
}
const moreLine = (U, T, p, t) => { U.hr(p); const r = line(U, p, { height: 28, gap: 6 }); U.tx(r, t, { fontSize: 13, fill: solid(T.body) }); U.icon(r, 'chevron-down', 14, T.sub); };

// 数字块：名称、数字、补充
function nums(U, T, p, list) {
  const { tx } = U;
  const g = line(U, p, { gap: 12, alignItems: 'start' });
  for (const [k, v, d] of list) {
    const c = wrap(U, g, { gap: 4, padding: [10, 14], cornerRadius: 8, fill: solid(T.tonal) });
    const l = line(U, c, { alignItems: 'end' }); tx(l, k, { fontSize: 13, fill: solid(T.sub), width: 'fill_container' }); tx(l, v, { fontSize: 18, fontWeight: 600, fontFamily: NUM, fill: solid(T.ink) });
    tx(c, d, { fontSize: 12, fontFamily: CN, fill: solid(T.sub) });
  }
}

// ———— 点评一位客户：四项结果、原文、建议、负责人认可
function talk(U, T, p, o) {
  const { tx, icon, box } = U;
  U.hr(p);
  const h = line(U, p, { gap: 10, height: 32 });
  tx(h, o.n, { fontSize: 14, fontWeight: 600, fill: solid(T.ink) }); tx(h, o.say, { fontSize: 13, fill: solid(T.sub), width: 'fill_container' });
  if (o.judge === 'todo') { tx(h, 'AI 判断得对吗', { fontSize: 12, fill: solid(T.sub) }); U.btn(h, '对', null, { h: 28, fs: 13 }); U.btn(h, '不对', null, { h: 28, fs: 13 }); }
  else if (o.judge) { icon(h, 'check', 14, inkOf(T, 'ok')); tx(h, o.judge, { fontSize: 13, fill: solid(T.sub) }); }
  const cs = line(U, p, { gap: 20 });
  for (const [t, k] of o.checks) { const c = box(cs, { layout: 'horizontal', gap: 6, alignItems: 'center' }); icon(c, k === 1 ? 'circle-check' : k === 0 ? 'circle-x' : 'circle-minus', 16, k === 1 ? inkOf(T, 'ok') : k === 0 ? inkOf(T, 'err') : T.faint); tx(c, t, { fontSize: 13, fill: solid(k === 0 ? T.ink : T.body), fontWeight: k === 0 ? 600 : 400 }); }
  if (!o.quote) return;
  const q = wrap(U, p, { gap: 8, padding: [12, 14], cornerRadius: 8, fill: solid(T.tonal) });
  for (const [w, x, t] of o.quote) { const r = line(U, q, { gap: 10 }); tx(r, w, { fontSize: 13, fill: solid(T.sub), width: 30 }); tx(r, x, { fontSize: 13, fontFamily: NUM, fill: solid(T.ink), width: 'fill_container' }); tx(r, t, { fontSize: 12, fontFamily: NUM, fill: solid(T.sub) }); }
  U.hr(q);
  const g = line(U, q, { gap: 10, alignItems: 'start' }); tx(g, '建议', { fontSize: 13, fontWeight: 600, fill: solid(T.ink), width: 30 });
  const gm = wrap(U, g, { gap: 4 }); para(U, gm, o.tip, T.body, 13); para(U, gm, o.en, T.ink, 13, { fontFamily: NUM });
}

// ———— 右侧：明日计划
function plan(U, T, p, o) {
  const { tx, icon, box, card } = U;
  const c = card(p, { width: 296, layout: 'vertical', gap: 12, padding: [18, 18] });
  const h = line(U, c); tx(h, '明日计划', { fontSize: 16, fontWeight: 600, fill: solid(T.ink) }); tx(h, '周一 12-28', { fontSize: 13, fill: solid(T.sub), width: 'fill_container' });
  tx(h, o.list.length + ' / 3', { fontSize: 13, fontFamily: NUM, fill: solid(T.sub) });
  for (const [k, t, w, d] of o.list) {
    const i = wrap(U, c, { gap: 6, padding: [12, 12], cornerRadius: 8, fill: solid(T.tonal) });
    const l = line(U, i, { height: 20 }); tx(l, k, { fontSize: 12, fill: solid(T.sub) }); if (d) tx(l, d, { fontSize: 12, fill: solid(inkOf(T, 'warn')) }); grow(U, l);
    if (!o.read) { icon(l, 'pencil', 14, T.sub); icon(l, 'x', 16, T.sub); }
    para(U, i, t, T.ink, 14, { lineHeight: 1.45 }); if (w) tx(i, w, { fontSize: 12, fill: solid(T.sub) });
  }
  if (!o.list.length) para(U, c, o.empty, T.sub, 13);
  if (o.read) { U.hr(c); para(U, c, o.read, T.sub, 12); if (o.reopen) U.btn(c, '重新打开', 'rotate-ccw', { h: 32, fs: 13 }); return; }
  if (o.list.length < 3) { const a = line(U, c, { height: 40, justifyContent: 'center', gap: 6, cornerRadius: 8, stroke: { thickness: 1, fill: solid(T.field), dashPattern: [4, 4] } }); icon(a, 'plus', 16, T.body); tx(a, '加一件', { fontSize: 13, fill: solid(T.body) }); }
  U.hr(c);
  tx(c, o.left, { fontSize: 12, fill: solid(T.sub) });
  const b = box(c, { width: 'fill_container', height: 40, layout: 'horizontal', justifyContent: 'center', alignItems: 'center', cornerRadius: 8, fill: solid(P), effects: T.key === 'light' ? SH : [] }); tx(b, o.main || '完成，看下一位', { fontWeight: 600, fill: solid('#FFFFFF') });
  if (!o.main) { const b2 = box(c, { width: 'fill_container', height: 36, layout: 'horizontal', justifyContent: 'center', alignItems: 'center', cornerRadius: 8 }); tx(b2, '只完成这份', { fontSize: 14, fill: solid(T.body) }); }
}

function verdict(U, T, p, t, by) {
  const c = U.card(p, { width: 'fill_container', layout: 'horizontal', gap: 12, alignItems: 'center', padding: [16, 20] });
  para(U, c, t, T.ink, 16, { fontWeight: 600 });
  if (by) U.tx(c, by, { fontSize: 12, fill: solid(T.sub) });
}

const TEAM = [['林晓', 6, 1], ['陈舟', 4], ['周宁', 0], ['何宇', 'done']];
const SOLO = [['许言', 9]];
const PLAN = [['催付款', '问 Nordic Pump 付款安排，拿到具体日期', 'Nordic Pump AS', '第 2 天'], ['跟进客户', '给 Atlas Controls 结论：有明确型号就转询盘，没有就转培育', 'Atlas Controls']];

// ———— F1 / F2 / F4 / F5 主页面
function review(T, name, mode) {
  const lead = mode === 'lead'; const done = mode === 'done'; const own = mode === 'own'; const ro = !lead;
  WHO = own ? '林' : '张'; const { main } = sshell(T, 1366, own ? 1750 : 1830, name, TABS, '每日复盘'); const U = more(T); const { card, box, tx } = U;
  head(U, T, main, { sub: '统计 12-24 17:30 至 12-25 17:30', lead: own ? 0 : done ? 'done' : 1 });
  if (!own) people(U, T, main, done ? [['林晓', 'done', 1], ['陈舟', 4], ['周宁', 0], ['何宇', 'done']] : TEAM, SOLO);
  const body = box(main, { width: 'fill_container', height: 'fill_container', layout: 'horizontal', gap: 16, alignItems: 'start' });
  const L = wrap(U, body, { gap: 16 });
  verdict(U, T, L, '今天没有新订单。先处理 1 张过期没付的 PI，再给 1 条满 7 天的新商机定结论。');
  const c = card(L, { width: 'fill_container', layout: 'vertical' });
  const A = (t) => (lead ? 'todo' : t ? { t } : null);

  const s1 = step(U, T, c, 1, '检查承诺', '2 件，做了 1 件');
  item(U, T, s1, { n: '给 Delta Automation 报价', why: '10:42 已发出报价单', more: 'QT20261225003', act: (r) => { U.icon(r, 'circle-check', 16, inkOf(T, 'ok')); tx(r, '做了', { fontSize: 13, fill: solid(T.body) }); } });
  item(U, T, s1, { n: '催 Nordic Pump 付款', why: '没有到账，也没有跟进记录', hot: 'err', act: (r) => { acts(U, T, r, { t: '已顺延到明天', undo: lead }); } });
  U.hr(c);
  const s2 = step(U, T, c, 2, '查看成果', '没有新订单');
  nums(U, T, s2, [['新订单', '0', '—'], ['到账', '1', 'USD 1,200.00 · 约 ¥7,860.00'], ['新 PI', '1', 'USD 860.00 · 约 ¥5,633.00']]);
  U.hr(c);
  const s3 = step(U, T, c, 3, '推进大单', '4 位客户要推进', '', { note: '报价 USD 5,000 以上，PI 不限金额' });
  item(U, T, s3, { n: 'Nordic Pump AS', doc: 'PI20261218002', why: '过了预计付款日 3 天', hot: 'err', more: '上次跟进 12-21，快速跟进：客户没回复', amt: 'USD 3,460.00', a: { t: '已在明日计划' } });
  item(U, T, s3, { n: 'Lagos Power Ltd', doc: 'PI20261221004', why: '4 天没跟进', hot: 'warn', more: '12-21 发出后没有跟进记录', amt: 'USD 640.00', a: A('张敏介入') });
  item(U, T, s3, { n: 'Gulf Star Trading LLC', doc: 'QT20261221001', why: '4 天没跟进', hot: 'warn', more: '卡点：价格', amt: 'USD 12,800.00', a: A('暂不处理') });
  moreLine(U, T, s3, '还有 1 位');
  U.hr(c);
  const s4 = step(U, T, c, 4, '跟进新客', '1 条商机要定结论，1 张询盘该报价了');
  nums(U, T, s4, [['新商机 · 待判断', '4', '已处理 3 · 转询盘 2 · 已报价 1'], ['满 7 天的商机', '6', '有效 3 · 无效 2 · 待定 1'], ['新询盘', '5', '待报价 1 · 等回价 2 · 已报价 2']]);
  item(U, T, s4, { n: 'Atlas Controls', tag: 'S2 需求确认', why: '满 7 天，请给结论', hot: 'err', more: '跟进 2 次，客户没给型号', a: lead ? { t: '已加到明天', undo: 1 } : { t: '已加到明天' } });
  item(U, T, s4, { n: 'Snapline Supplies', doc: 'IQ20261224006', why: '采购回价 26 小时，还没报价', hot: 'warn', more: '3 个型号', a: A('张敏介入') });
  item(U, T, s4, { n: 'Marta Lindqvist', tag: 'S1 新商机', why: '登记后没有处理记录', hot: 'warn', more: '阿里巴巴国际站 · 晚登记 2 天', a: A('暂不处理') });
  U.hr(c);
  const s5 = step(U, T, c, 5, '点评聊天', '1 位聊得有问题，2 位缺聊天', '', { note: 'AI 判断，仅供参考' });
  talk(U, T, s5, { n: 'Horizon Packaging', say: '客户嫌贵，直接降了价', judge: lead ? 'todo' : '负责人认可', checks: [['问清需求', 1], ['讲清价值', 0], ['守住价格', 0], ['约定下步', 1]],
    quote: [['客户', 'Too high. My other supplier offers 105.', '12-25 10:52'], ['我们', 'OK, I can give you 106.', '12-25 10:55']],
    tip: '先问清对方报的是不是全新原装、含不含质保，再谈价格。', en: 'Is that price for new and original units, with a 12-month warranty?' });
  item(U, T, s5, { n: '缺聊天 2 位', why: 'Atlas Controls、Baltic Foods', more: '没有聊天，无法判断', act: (r) => { if (lead) acts(U, T, r, 'todo'); else if (own) U.btn(r, '上传聊天', 'upload', { h: 32, fs: 13 }); } });

  if (lead) plan(U, T, body, { list: PLAN, left: '还有 6 条没处理，也可以直接完成' });
  else plan(U, T, body, { list: PLAN, read: '张敏 · 12-25 18:06 完成', reopen: done });
}

// ———— F3 没有需要处理的
function calm(T, name) {
  WHO = '张'; const { main } = sshell(T, 1366, 768, name, TABS, '每日复盘'); const U = more(T); const { card, box } = U;
  head(U, T, main, { sub: '统计 12-24 17:30 至 12-25 17:30', lead: 1 });
  people(U, T, main, [['林晓', 'done'], ['陈舟', 'done'], ['周宁', 0, 1], ['何宇', 'done']], SOLO);
  const body = box(main, { width: 'fill_container', height: 'fill_container', layout: 'horizontal', gap: 16, alignItems: 'start' });
  const L = wrap(U, body, { gap: 16 });
  verdict(U, T, L, '新签 1 单 USD 2,350.00，没有需要处理的。');
  const c = card(L, { width: 'fill_container', layout: 'vertical' });
  step(U, T, c, 1, '检查承诺', '2 件都做了', 'ok'); U.hr(c);
  const s2 = step(U, T, c, 2, '查看成果', '新签 1 单', 'ok'); nums(U, T, s2, [['新订单', '1', 'USD 2,350.00 · 约 ¥15,392.50'], ['到账', '1', 'USD 2,350.00 · 约 ¥15,392.50'], ['新 PI', '0', '—']]); U.hr(c);
  step(U, T, c, 3, '推进大单', '正常，2 位客户都在 2 天内跟过', 'ok'); U.hr(c);
  step(U, T, c, 4, '跟进新客', '正常，新商机 1 条、新询盘 2 张都处理了', 'ok'); U.hr(c);
  step(U, T, c, 5, '点评聊天', '正常，1 位聊得好', 'ok', { note: 'AI 判断，仅供参考' });
  plan(U, T, body, { list: [], empty: '没有要安排的，可以直接完成，也可以自己加。', left: '没有待处理的' });
}

// ———— F6 各种状态
function states(T, name) {
  const U = more(T); const { tx, box, icon, card } = U;
  const root = I(null, { type: 'frame', name, width: 1200, height: 960, layout: 'vertical', gap: 24, padding: [32, 32], fill: solid(T.page) });
  const row = () => box(root, { width: 'fill_container', layout: 'horizontal', gap: 24, alignItems: 'start' });
  const cell = (p, t, build) => { const c = wrap(U, p, { gap: 10 }); tx(c, t, { fontSize: 13, fontWeight: 600, fill: solid(T.sub) }); build(c); };
  const empty = (c, ic, h, d, btns) => { const k = card(c, { width: 'fill_container', height: 230, layout: 'vertical', gap: 10, padding: [20, 24], alignItems: 'center', justifyContent: 'center' }); const ib = box(k, { width: 44, height: 44, cornerRadius: 22, layout: 'horizontal', justifyContent: 'center', alignItems: 'center', fill: solid(T.st.neu[1]) }); icon(ib, ic, 22, T.sub, false); tx(k, h, { fontSize: 16, fontWeight: 600, fill: solid(T.ink) }); para(U, k, d, T.sub, 13, { textAlign: 'center' }); if (btns) { const b = box(k, { layout: 'horizontal', gap: 8, padding: [6, 0, 0, 0] }); btns(b); } };
  const a = row();
  cell(a, '还没选参加人员', (c) => empty(c, 'users', '先选谁参加复盘', '选好后，每天 17:30 自动整理', (b) => U.primaryBtn(b, '去设置')));
  cell(a, '今天还没到时间', (c) => empty(c, 'clock', '今天的复盘 17:30 整理好', '好了会通知你', (b) => U.btn(b, '看昨天的')));
  cell(a, '不是复盘日', (c) => empty(c, 'calendar', '12-27 周日不复盘', '周末发生的事算进周一', (b) => U.btn(b, '看周五的')));
  const d = row();
  const mini = (c, build) => { const k = card(c, { width: 'fill_container', layout: 'vertical' }); build(k); };
  cell(d, 'AI 还在检查聊天：前四步已经可以看', (c) => mini(c, (k) => { const m = step(U, T, k, 5, '点评聊天', '正在检查 2 位客户的聊天'); const l = line(U, m, { height: 32 }); icon(l, 'loader-circle', 16, T.sub); tx(l, '大约 1 分钟，可以先看前面几步', { fontSize: 13, fill: solid(T.sub) }); }));
  cell(d, 'AI 没有完成', (c) => mini(c, (k) => { const m = step(U, T, k, 5, '点评聊天', 'AI 检查没有完成'); const l = line(U, m, { height: 32 }); icon(l, 'circle-alert', 16, inkOf(T, 'warn')); tx(l, '前四步不受影响', { fontSize: 13, fill: solid(T.sub), width: 'fill_container' }); U.btn(l, '重试', 'refresh-cw', { h: 32, fs: 13 }); }));
  const e = row();
  cell(e, '更新后，已经解决的条目', (c) => mini(c, (k) => { const m = step(U, T, k, 3, '推进大单', '1 位已解决'); item(U, T, m, { n: 'Lagos Power Ltd', doc: 'PI20261221004', why: '17:52 已到账', amt: 'USD 640.00', act: (r) => { icon(r, 'circle-check', 16, inkOf(T, 'ok')); tx(r, '已解决', { fontSize: 13, fill: solid(T.body) }); } }); }));
  cell(e, '另一位负责人已经完成了', (c) => mini(c, (k) => { const l = line(U, k, { padding: [16, 20], gap: 10 }); icon(l, 'circle-check', 18, inkOf(T, 'ok')); tx(l, '李航 18:02 已完成这份复盘', { fontSize: 14, fill: solid(T.ink), width: 'fill_container' }); U.btn(l, '看结果', null, { h: 32, fs: 13 }); }));
  const o = row();
  cell(o, '业务员先看到五步，计划等负责人完成', (c) => mini(c, (k) => { const l = wrap(U, k, { padding: [16, 20], gap: 6 }); tx(l, '明日计划', { fontSize: 16, fontWeight: 600, fill: solid(T.ink) }); tx(l, '张敏完成复盘后显示', { fontSize: 13, fill: solid(T.sub) }); }));
  cell(o, '没有加载出来', (c) => mini(c, (k) => { const l = line(U, k, { padding: [20, 20], gap: 10 }); icon(l, 'circle-alert', 18, inkOf(T, 'err')); tx(l, '复盘没有加载出来', { fontSize: 14, fill: solid(T.ink), width: 'fill_container' }); U.btn(l, '重试', 'refresh-cw', { h: 32, fs: 13 }); }));
  const g = row();
  cell(g, '通知负责人', (c) => mini(c, (k) => { const l = line(U, k, { padding: [14, 20], gap: 10 }); icon(l, 'bell', 18, T.sub); const m = wrap(U, l, { gap: 4 }); tx(m, '4 人待复盘，19 条需要处理', { fontSize: 14, fontWeight: 600, fill: solid(T.ink) }); tx(m, '12-25 周五 · 17:31', { fontSize: 12, fill: solid(T.sub) }); }));
  cell(g, '通知业务员', (c) => mini(c, (k) => { const l = line(U, k, { padding: [14, 20], gap: 10 }); icon(l, 'bell', 18, T.sub); const m = wrap(U, l, { gap: 4 }); tx(m, '张敏给你定了 2 件明日计划', { fontSize: 14, fontWeight: 600, fill: solid(T.ink) }); tx(m, '12-25 周五 · 18:06', { fontSize: 12, fill: solid(T.sub) }); }));
}

// ———— F7 处理一条：没做到的承诺、更多菜单、改计划、判无效、换人跟、AI 判断不对
function handle(T, name) {
  const U = more(T); const { tx, box, icon, card } = U;
  const root = I(null, { type: 'frame', name, width: 1200, height: 1080, layout: 'vertical', gap: 28, padding: [32, 32], fill: solid(T.page) });
  const row = () => box(root, { width: 'fill_container', layout: 'horizontal', gap: 28, alignItems: 'start' });
  const cell = (p, t, build, w) => { const c = wrap(U, p, Object.assign({ gap: 10 }, w ? { width: w } : {})); tx(c, t, { fontSize: 13, fontWeight: 600, fill: solid(T.sub) }); build(c); };
  const a = row();
  cell(a, '没做到的承诺：顺延或取消', (c) => { const k = card(c, { width: 'fill_container', layout: 'vertical' }); const m = step(U, T, k, 1, '检查承诺', '2 件，1 件没做，1 件待确认');
    item(U, T, m, { n: '催 Nordic Pump 付款', why: '没有到账，也没有跟进记录', hot: 'err', act: (r) => { U.btn(r, '顺延', null, { h: 32, fs: 13 }); U.textBtn(r, '取消', null, T.body); U.textBtn(r, '其实做了', null, T.body); } });
    item(U, T, m, { n: '整理包装机行业的常用型号', why: '系统判断不了，请确认', act: (r) => { U.btn(r, '做了', null, { h: 32, fs: 13 }); U.btn(r, '没做', null, { h: 32, fs: 13 }); } }); });
  cell(a, '新商机的更多操作', (c) => U.menu(c, [['user-check', '我来介入', { hover: 1 }], ['user-round', '换人跟'], ['eye-off', '暂不处理'], '-', ['ban', '判无效', { c: inkOf(T, 'err') }]], 200), 200);
  const b = row();
  const inner = (c, title, w) => U.modal(c, title, w);
  cell(b, '加到明天：带好内容，可以改', (c) => { const { b: m, f } = inner(c, '加到明天', 520);
    const k = fieldCol(U, T, m, 'fill_container', '做什么'); segBar(U, T, k, ['报价', '催付款', '跟进客户', '补聊天', '其他'], '催付款');
    const w = fieldCol(U, T, m, 'fill_container', '具体内容', 1); U.area(w, '问 Lagos Power 什么时候付款，拿到付款凭证', { count: '27 / 200' });
    const r = line(U, m, { gap: 16 }); const c1 = fieldCol(U, T, r, 'fill_container', '客户', 1); sel(U, T, c1, 'Lagos Power Ltd'); const c2 = fieldCol(U, T, r, 'fill_container', '哪天做', 1); sel(U, T, c2, '12-28 周一', { ic: 'calendar', noArrow: 1 });
    grow(U, f); U.btn(f, '取消'); U.primaryBtn(f, '加到明天'); }, 520);
  cell(b, '判无效', (c) => { const { b: m, f } = inner(c, '判无效 · Atlas Controls', 520);
    const k = fieldCol(U, T, m, 'fill_container', '原因', 1); const r = line(U, k, { gap: 8 }); ['同行套价', '垃圾询盘', '联系不上', '需求不符', '其他'].forEach((x) => chip(U, T, r, x, x === '需求不符'));
    const w = fieldCol(U, T, m, 'fill_container', '说明'); U.area(w, '', { ph: '选填，业务员能看到' });
    para(U, m, '商机会结束，不再提醒跟进。判错了可以重新打开。', T.sub, 13);
    tx(f, '业务员 林晓', { fontSize: 13, fill: solid(T.sub), width: 'fill_container' }); U.btn(f, '取消'); U.primaryBtn(f, '判无效'); }, 520);
  const d = row();
  cell(d, '换人跟', (c) => { const { b: m, f } = inner(c, '换人跟 · Atlas Controls', 520);
    const k = fieldCol(U, T, m, 'fill_container', '交给谁', 1); sel(U, T, k, '陈舟');
    note(U, T, m, 'info', '以后由陈舟跟进这位客户。已有单据还算林晓的。');
    grow(U, f); U.btn(f, '取消'); U.primaryBtn(f, '转给陈舟'); }, 520);
  cell(d, 'AI 判断不对', (c) => { const { b: m, f } = inner(c, 'AI 哪里判断不对', 520);
    const w = fieldCol(U, T, m, 'fill_container', '说明'); U.area(w, '这位是老朋友介绍的，价格之前就谈过', { count: '18 / 200' });
    tx(f, '业务员能看到', { fontSize: 13, fill: solid(T.sub), width: 'fill_container' }); U.btn(f, '取消'); U.primaryBtn(f, '保存'); }, 520);
}

// ———— F8 完成复盘：还有没处理的、计划满了、全部完成
function finish(T, name) {
  const U = more(T); const { tx, box, icon, card } = U;
  const root = I(null, { type: 'frame', name, width: 1200, height: 660, layout: 'vertical', gap: 28, padding: [32, 32], fill: solid(T.page) });
  const row = () => box(root, { width: 'fill_container', layout: 'horizontal', gap: 28, alignItems: 'start' });
  const cell = (p, t, build, w) => { const c = wrap(U, p, Object.assign({ gap: 10 }, w ? { width: w } : {})); tx(c, t, { fontSize: 13, fontWeight: 600, fill: solid(T.sub) }); build(c); };
  const a = row();
  cell(a, '还有没处理的条目', (c) => { const { b, f } = U.modal(c, '还有 6 条没处理，直接完成吗', 520); para(U, b, '明天还有问题的会再列出来。2 件明日计划会发给林晓。', T.body, 14); grow(U, f); U.btn(f, '再看看'); U.primaryBtn(f, '直接完成'); }, 520);
  cell(a, '明日计划已经有 3 件', (c) => { const k = card(c, { width: 'fill_container', layout: 'horizontal', gap: 10, alignItems: 'center', padding: [16, 20] }); icon(k, 'circle-alert', 18, inkOf(T, 'warn')); tx(k, '最多 3 件，请先删掉一件', { fontSize: 14, fill: solid(T.ink) }); }, 520);
  cell(root, '最后一位完成后', (c) => { const k = card(c, { width: 'fill_container', layout: 'vertical', gap: 14, padding: [22, 24] });
    const h = line(U, k, { gap: 10 }); icon(h, 'circle-check', 20, inkOf(T, 'ok'), false); tx(h, '今天复盘完了', { fontSize: 16, fontWeight: 600, fill: solid(T.ink), width: 'fill_container' }); tx(h, '不含单独看的许言', { fontSize: 12, fill: solid(T.sub) });
    const cols = [{ t: '业务员', w: 'fill_container' }, { t: '上次承诺', w: 120 }, { t: '新订单', w: 90, r: 1, num: 1 }, { t: '新商机', w: 90, r: 1, num: 1 }, { t: '明日计划', w: 110, r: 1, num: 1 }];
    table(U, T, k, cols, [['林晓', '做了 1 / 2', '0', '4', '2'], ['陈舟', '做了 3 / 3', '1', '2', '3'], ['周宁', '做了 2 / 2', '1', '1', '0'], ['何宇', '做了 1 / 1', '0', '3', '2']].map((x) => ({ cells: x }))); });
}

// ———— F9 复盘设置：右侧抽屉
function setup(T, name) {
  const U = more(T); const { tx, box, icon, hr } = U;
  const root = I(null, { type: 'frame', name, width: 1366, height: 900, layout: 'horizontal', fill: solid(SCRIM[T.key]), clipContent: true });
  box(root, { width: 'fill_container', height: 'fill_container' });
  const d = box(root, { width: 640, height: 'fill_container', layout: 'vertical', fill: solid(T.card) });
  const h = box(d, { width: 'fill_container', height: 60, layout: 'horizontal', alignItems: 'center', gap: 12, padding: [0, 24] }); icon(h, 'x', 18, T.sub, false); tx(h, '复盘设置', { fontSize: 16, fontWeight: 600, fill: solid(T.ink) }); hr(d);
  const b = box(d, { width: 'fill_container', height: 'fill_container', layout: 'vertical', gap: 10, padding: [20, 24] });
  const sec = (t, s) => { const l = line(U, b, { height: 24 }); tx(l, t, { fontSize: 14, fontWeight: 600, fill: solid(T.ink) }); if (s) tx(l, s, { fontSize: 13, fill: solid(T.sub) }); };
  sec('谁参加', '4 人参加，1 人单独看');
  for (const [n, dep, on] of [['林晓', '业务一部', '参加'], ['陈舟', '业务一部', '参加'], ['周宁', '业务一部', '参加'], ['何宇', '业务二部', '参加'], ['许言', '业务二部', '单独看'], ['赵青', '业务二部', '不参加']]) { const r = line(U, b, { height: 44, gap: 10 }); tx(r, n, { fontSize: 14, fill: solid(T.ink) }); tx(r, dep, { fontSize: 13, fill: solid(T.sub), width: 'fill_container' }); segBar(U, T, r, ['参加', '单独看', '不参加'], on); hr(b); }
  box(b, { width: 'fill_container', height: 6 });
  sec('什么时候');
  const r1 = line(U, b, { gap: 16 }); const c1 = fieldCol(U, T, r1, 150, '每天几点整理'); sel(U, T, c1, '17:30', { ic: 'clock', noArrow: 1 });
  const c2 = fieldCol(U, T, r1, 'fill_container', '哪几天复盘'); const w = line(U, c2, { height: 40, gap: 6 }); ['一', '二', '三', '四', '五', '六', '日'].forEach((x, i) => { const k = box(w, { width: 40, height: 36, cornerRadius: 8, layout: 'horizontal', justifyContent: 'center', alignItems: 'center', fill: solid(i < 5 ? T.soft : T.st.neu[1]) }); tx(k, x, { fontSize: 14, fontWeight: i < 5 ? 600 : 400, fill: solid(i < 5 ? P : T.body) }); });
  box(b, { width: 'fill_container', height: 6 });
  sec('什么情况要提醒我');
  const num = (p, l, v, u) => { const c = fieldCol(U, T, p, 'fill_container', l); sel(U, T, c, v, { noArrow: 1, sub: u }); };
  const r2 = line(U, b, { gap: 16 }); num(r2, '报价金额达到', '5,000.00', 'USD'); num(r2, '报价几天没跟进', '2', '天');
  const r3 = line(U, b, { gap: 16 }); num(r3, 'PI 几天没跟进（不限金额）', '2', '天'); num(r3, '新商机连续看', '7', '天');
  hr(d); const f = box(d, { width: 'fill_container', height: 64, layout: 'horizontal', alignItems: 'center', gap: 8, padding: [0, 24] }); tx(f, '从下一次整理开始生效', { fontSize: 13, fill: solid(T.sub), width: 'fill_container' }); U.btn(f, '取消'); U.primaryBtn(f, '保存');
}

// ———— F10 今日待办最上方的复盘安排
function todo(T, name) {
  const U = more(T); const { tx, box, icon, card, hr, label } = U;
  const root = I(null, { type: 'frame', name, width: 1138, height: 640, layout: 'vertical', gap: 16, padding: [32, 32], fill: solid(T.page) });
  const h = box(root, { width: 'fill_container', height: 40, layout: 'horizontal', alignItems: 'center' }); tx(h, '客户跟进', { fontSize: 20, fontWeight: 600, fill: solid(T.ink), width: 'fill_container' }); segBar(U, T, h, ['今日待办', '各板块客户'], '今日待办');
  const row = (p, a, b, tag, act) => { const r = line(U, p, { height: 60, gap: 10 }); const m = wrap(U, r, { gap: 4 }); tx(m, a, { fontSize: 14, fontWeight: 600, fill: solid(T.ink) }); tx(m, b, { fontSize: 13, fill: solid(T.sub) }); if (tag) label(r, tag[0], st(T, tag[1])); act(r); };
  const sec = (t, s) => { const c = card(root, { width: 'fill_container', layout: 'vertical', gap: 6, padding: [18, 20] }); const ch = line(U, c); tx(ch, t, { fontSize: 16, fontWeight: 600, fill: solid(T.ink) }); tx(ch, s, { fontSize: 13, fill: solid(T.sub) }); return c; };
  const c = sec('复盘安排', '张敏 12-25 安排，还有 2 件');
  row(c, '问 Nordic Pump 付款安排，拿到具体日期', 'Nordic Pump AS · 催付款', ['第 2 天', 'warn'], (r) => U.btn(r, '记跟进', null, { h: 32, fs: 13 })); hr(c);
  row(c, '补 2 位新客的聊天', 'Atlas Controls、Baltic Foods · 已补 1 位', null, (r) => U.btn(r, '上传聊天', 'upload', { h: 32, fs: 13 })); hr(c);
  const dn = line(U, c, { height: 32, gap: 6 }); icon(dn, 'circle-check', 16, inkOf(T, 'ok')); tx(dn, '已完成 1 件', { fontSize: 13, fill: solid(T.body) }); icon(dn, 'chevron-down', 14, T.sub);
  const e = sec('今天要跟', '2 位客户'); const a1 = (r) => { U.btn(r, '记跟进', null, { h: 32, fs: 13 }); U.iconBtn(r, 'ellipsis'); };
  row(e, 'Gulf Star Trading LLC', '问清 USD 105 是不是全新原装', ['今天', 'warn'], a1); hr(e); row(e, 'Horizon Packaging', '确认样品签收', ['逾期 1 天', 'err'], a1);
}

states(LIGHT, 'F6 各种状态-浅色');
handle(LIGHT, 'F7 处理一条-浅色');
finish(LIGHT, 'F8 完成复盘-浅色');
setup(LIGHT, 'F9 复盘设置-浅色');
todo(LIGHT, 'F10 今日待办的复盘安排-浅色');
review(LIGHT, 'F1 每日复盘-负责人-浅色', 'lead');
review(DARK, 'F2 每日复盘-负责人-深色', 'lead');
calm(LIGHT, 'F3 没有需要处理的-浅色');
review(LIGHT, 'F4 已完成-浅色', 'done');
review(LIGHT, 'F5 业务员看自己的-浅色', 'own');
