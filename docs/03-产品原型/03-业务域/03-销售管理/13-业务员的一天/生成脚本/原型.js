// 业务员的一天原型（OpenSpec salesperson-day）：今天重点、聊完的结果页、电话与不联系、复盘、设置、团队视图。
// build.py 把前几期的组件和 12-每日复盘/原型.js（去掉末尾出图调用）与本文件拼起来。人名、公司、单号、对话均为虚构。

const EV = { chat: ['有聊天', 'message-square-text', 'ok'], doc: ['有单据', 'file-check', 'ok'], tel: ['电话', 'phone', 'ok'], oral: ['只有口头记录', 'circle-alert', 'warn'], none: ['没做', 'circle-x', 'err'] };
const evi = (U, T, p, k, t) => { const [n, ic, c] = EV[k]; const b = U.box(p, { layout: 'horizontal', gap: 6, alignItems: 'center' }); U.icon(b, ic, 16, inkOf(T, c)); U.tx(b, t || n, { fontSize: 13, fill: solid(T.body) }); return b; };
const sbtn = (U, p, t, ic) => { const b = U.box(p, { layout: 'horizontal', gap: 6, alignItems: 'center', height: 32, padding: [0, 14], cornerRadius: 8, fill: solid(P) }); if (ic) U.icon(b, ic, 16, '#FFFFFF'); U.tx(b, t, { fontSize: 13, fontWeight: 600, fill: solid('#FFFFFF') }); };
const mini2 = (U, T, p, t) => U.tx(p, t, { fontSize: 13, fontWeight: 600, fill: solid(T.sub) });
const cell2 = (U, T, p, t, build, w) => { const c = wrap(U, p, Object.assign({ gap: 10 }, w ? { width: w } : {})); mini2(U, T, c, t); build(c); return c; };
const sheet = (T, name, h, w) => I(null, { type: 'frame', name, width: w || 1200, height: h, layout: 'vertical', gap: 28, padding: [32, 32], fill: solid(T.page) });
const row2 = (U, p) => U.box(p, { width: 'fill_container', layout: 'horizontal', gap: 28, alignItems: 'start' });

// ———— 今天重点里的一位客户
function focus(U, T, p, o) {
  const { tx, icon, box } = U;
  const r = box(p, { width: 'fill_container', layout: 'horizontal', gap: 14, alignItems: 'start', padding: [16, 0] });
  const c = box(r, { width: 26, height: 26, cornerRadius: 13, layout: 'horizontal', justifyContent: 'center', alignItems: 'center', fill: solid(T.st.neu[1]) }); tx(c, String(o.i), { fontSize: 13, fontWeight: 600, fontFamily: NUM, fill: solid(T.body) });
  const m = wrap(U, r, { gap: 8 });
  const l1 = line(U, m, { height: 26, gap: 10 }); tx(l1, o.n, { fontSize: 16, fontWeight: 600, fill: solid(T.ink) }); if (o.doc) tx(l1, o.doc, { fontSize: 13, fontFamily: NUM, fill: solid(T.body) }); if (o.amt) tx(l1, o.amt, { fontSize: 14, fontWeight: 600, fontFamily: NUM, fill: solid(T.ink) }); grow(U, l1); tx(l1, o.by, { fontSize: 12, fill: solid(T.sub) });
  const l2 = line(U, m, { gap: 6 }); tx(l2, o.why, { fontSize: 13, fill: solid(inkOf(T, o.hot)) }); if (o.more) { dot(U, T, l2); tx(l2, o.more, { fontSize: 13, fill: solid(T.sub) }); }
  const g = line(U, m, { gap: 10, alignItems: 'start', padding: [10, 12], cornerRadius: 8, fill: solid(T.tonal) }); tx(g, '怎么聊', { fontSize: 13, fontWeight: 600, fill: solid(T.ink), width: 44 }); para(U, g, o.how, T.body, 13);
  if (o.ready) { const a = line(U, m, { gap: 10, height: 34 }); evi(U, T, a, 'chat', '点评好了，待确认'); grow(U, a); sbtn(U, a, '看结果'); return; }
  const a = line(U, m, { gap: 8, height: 34 }); (o.main ? sbtn(U, a, '上传聊天', 'upload') : U.btn(a, '上传聊天', 'upload', { h: 32, fs: 13 })); U.btn(a, '写一条英文消息', 'sparkles', { h: 32, fs: 13 }); U.btn(a, '电话沟通', 'phone', { h: 32, fs: 13 }); grow(U, a); U.textBtn(a, '今天不联系', null, T.sub);
}
const doneRow = (U, T, p, n, k, d) => { const r = line(U, p, { height: 48, gap: 14 }); const c = U.box(r, { width: 26, height: 26, cornerRadius: 13, layout: 'horizontal', justifyContent: 'center', alignItems: 'center', fill: solid(T.st.neu[1]) }); U.icon(c, 'check', 14, inkOf(T, 'ok')); U.tx(r, n, { fontSize: 14, fontWeight: 600, fill: solid(T.ink) }); U.tx(r, d, { fontSize: 13, fill: solid(T.sub), width: 'fill_container' }); evi(U, T, r, k); };
const others = (U, T, p, n) => { const c = U.card(p, { width: 'fill_container', height: 56, layout: 'horizontal', gap: 10, alignItems: 'center', padding: [0, 20] }); U.tx(c, '其他到期', { fontSize: 14, fontWeight: 600, fill: solid(T.ink) }); U.tx(c, n + ' 位，有空再处理', { fontSize: 13, fill: solid(T.sub), width: 'fill_container' }); U.tx(c, '展开', { fontSize: 13, fill: solid(T.body) }); U.icon(c, 'chevron-down', 16, T.sub); };

function today(T, name) {
  WHO = '林'; const { main } = sshell(T, 1366, 900, name, [['工作台', 0], ['客户跟进', 1]], '客户跟进'); const U = more(T); const { tx, icon, box, card, hr } = U;
  const h = line(U, main, { height: 40 }); tx(h, '客户跟进', { fontSize: 20, fontWeight: 600, fill: solid(T.ink), width: 'fill_container' }); U.btn(h, '记一次跟进', 'pencil');
  const b = line(U, main, { gap: 12 });
  for (const [ic, t, n, d, on] of [['calendar-check', '今日待办', '2', '其他到期 38', 1], ['compass', '主动开发', '6', '找人触达 4'], ['handshake', '商机成交', '41', '报价后 24'], ['package', '订单履约', '9', '采购中 5'], ['message-square', '售后评价', '4', '签收 2'], ['trending-up', '客户经营', '18', '复购机会 3']]) {
    const c = card(b, Object.assign({ width: 'fill_container', height: 100, layout: 'vertical', gap: 6, padding: [12, 12] }, on ? { stroke: { thickness: 2, fill: solid(P) } } : {}));
    const l = line(U, c, { gap: 6 }); icon(l, ic, 16, on ? P : T.sub); tx(l, t, { fontSize: 14, fontWeight: 600, fill: solid(T.ink) });
    const v = line(U, c, { gap: 5, alignItems: 'end' }); tx(v, n, { fontSize: 20, fontWeight: 600, fontFamily: NUM, fill: solid(T.ink) }); tx(v, '位客户', { fontSize: 12, fill: solid(T.sub) }); tx(c, d, { fontSize: 12, fill: solid(T.sub) });
  }
  const c = card(main, { width: 'fill_container', layout: 'vertical', padding: [18, 20, 8, 20] });
  const t = line(U, c, { height: 28, gap: 10 }); tx(t, '今天重点', { fontSize: 16, fontWeight: 600, fill: solid(T.ink) }); tx(t, '3 位，做了 1 位', { fontSize: 13, fill: solid(T.sub), width: 'fill_container' });
  focus(U, T, c, { i: 1, n: 'Nordic Pump AS', doc: 'PI20261218002', amt: 'USD 3,460.00', by: '张敏定的 · 第 2 天', why: '过了预计付款日 3 天', hot: 'err', more: '上次说财务在走流程', how: '问清付款卡在哪一步，要一个具体日期；已经付了就要水单。', main: 1 }); hr(c);
  focus(U, T, c, { i: 2, n: 'Gulf Star Trading LLC', doc: 'QT20261221001', amt: 'USD 12,800.00', by: '系统挑的', why: '4 天没跟进', hot: 'warn', more: '卡点：价格', how: '先问对方比的是不是全新原装、含不含质保，再问目标价，不要直接降价。' }); hr(c);
  doneRow(U, T, c, 'Delta Automation', 'doc', '10:42 发出报价单 QT20261228003');
  others(U, T, main, 38);
}

// 重新生成英文：选填想补充的内容；版本可前后切换
const pager = (U, T, p, n, all) => { if (all < 2) return; const g = U.box(p, { layout: 'horizontal', gap: 4, alignItems: 'center' }); U.icon(g, 'chevron-left', 16, n > 1 ? T.body : T.faint); U.tx(g, n + ' / ' + all, { fontSize: 13, fontFamily: NUM, fill: solid(T.sub) }); U.icon(g, 'chevron-right', 16, n < all ? T.body : T.faint); };
const regen = (U, T, p, v, busy) => { const r = line(U, p, { gap: 8, height: 40 }); const w = U.box(r, { width: 'fill_container', layout: 'vertical' }); sel(U, T, w, v || '想补充什么？中文就行，可不填', { ph: !v, noArrow: 1 }); U.btn(r, busy ? '正在生成' : '重新生成', busy ? 'loader-circle' : 'refresh-cw', { h: 40, fs: 13, c: busy ? T.faint : null }); };

// ———— 聊完的结果页：左边点评，右边英文回复和跟进
function result(T, name, open) {
  const W = open ? 1240 : 900; const root = I(null, { type: 'frame', name, width: W, height: open ? 740 : 800, layout: 'vertical', justifyContent: 'center', alignItems: 'center', fill: solid(SCRIM[T.key]) }); const U = more(T); const { tx, icon, box } = U;
  const { b, f } = U.modal(root, 'Gulf Star Trading LLC', open ? 1120 : 660, '聊天已保存 14 条 · WhatsApp · 12-28');
  const g = box(b, { width: 'fill_container', layout: 'horizontal', gap: 28, alignItems: 'start' });
  const quote = (p, list) => { const q = wrap(U, p, { gap: 6, padding: [10, 12], cornerRadius: 8, fill: solid(T.tonal) }); for (const [w, x] of list) { const r = line(U, q, { gap: 10, alignItems: 'start' }); tx(r, w, { fontSize: 13, fill: solid(T.sub), width: 30 }); para(U, r, x, T.ink, 13, { fontFamily: NUM }); } };
  if (open) {
    const L = wrap(U, g, { width: 440, gap: 14 });
    const h = line(U, L, { height: 24 }); tx(h, '这次聊得怎么样', { fontSize: 14, fontWeight: 600, fill: solid(T.ink), width: 'fill_container' }); tx(h, 'AI 判断，仅供参考', { fontSize: 12, fill: solid(T.sub) });
    const a = wrap(U, L, { gap: 8 }); const a1 = line(U, a, { gap: 8 }); icon(a1, 'circle-check', 16, inkOf(T, 'ok')); tx(a1, '做得好：问清了型号和数量', { fontSize: 14, fontWeight: 600, fill: solid(T.ink) });
    quote(a, [['我们', 'Is it ATV320U15N4B, 10 pcs, for replacement or a new project?']]);
    U.hr(L);
    const d = wrap(U, L, { gap: 8 }); const d1 = line(U, d, { gap: 8 }); icon(d1, 'circle-arrow-up', 16, inkOf(T, 'warn')); tx(d1, '最该改：客户一说贵就降价', { fontSize: 14, fontWeight: 600, fill: solid(T.ink) });
    quote(d, [['客户', 'Too high. My other supplier offers 105.'], ['我们', 'OK, I can give you 106.']]);
    para(U, d, '下次先问 105 是不是全新原装、含不含质保，再谈价格。', T.body, 14);
    const e = line(U, L, { height: 32 }); U.textBtn(e, '说得不对', 'message-circle-x', T.sub);
    box(g, { width: 1, height: 402, fill: solid(T.line) });
  }
  const R = wrap(U, g, { gap: 12 });
  const h2 = line(U, R, { height: 28 }); tx(h2, '可以这样回客户', { fontSize: 14, fontWeight: 600, fill: solid(T.ink), width: 'fill_container' }); pager(U, T, h2, 1, 1); U.btn(h2, '复制', 'copy', { h: 28, fs: 13 });
  const q = wrap(U, R, { gap: 8, padding: [12, 14], cornerRadius: 8, fill: solid(T.tonal) });
  para(U, q, 'Is the 105 offer for new and original units with warranty? Ours are new, with [warranty]. If you can confirm 10 pcs this week, tell me your target price and I will check what we can do.', T.ink, 14, { fontFamily: NUM });
  para(U, q, '问清对方报价的条件，请客户给目标价。[ ] 里的内容请先补上。', T.sub, 13);
  regen(U, T, R);
  box(R, { width: 1, height: 2 });
  tx(R, '跟进已经填好', { fontSize: 14, fontWeight: 600, fill: solid(T.ink) });
  const kv = (k, v) => { const r = line(U, R, { gap: 12, alignItems: 'start' }); tx(r, k, { fontSize: 13, fill: solid(T.sub), width: 60 }); para(U, r, v, T.ink, 14); };
  kv('聊了什么', '客户要 10 台 ATV320U15N4B，嫌贵，说另一家报 USD 105。'); kv('卡点', '价格');
  const n = line(U, R, { gap: 12 }); const n1 = fieldCol(U, T, n, 'fill_container', '下一步', 1); sel(U, T, n1, '问清 USD 105 是不是全新原装', { noArrow: 1 }); const n2 = fieldCol(U, T, n, 150, '什么时候', 1); sel(U, T, n2, '明天', { ic: 'calendar' });
  if (!open) note(U, T, R, 'info', '点评由负责人查看');
  tx(f, '', { width: 'fill_container' }); U.btn(f, '改其他内容'); U.primaryBtn(f, '确认');
}

// ———— 今天重点的各种状态
function focusStates(T, name) {
  const U = more(T); const { tx, icon, card, hr } = U; const root = sheet(T, name, 1100);
  const K = (c, build) => { const k = card(c, { width: 'fill_container', layout: 'vertical', padding: [14, 20] }); build(k); };
  const one = (k, ic, col, t, d, act) => { const l = line(U, k, { height: 48, gap: 12 }); icon(l, ic, 18, col); const m = wrap(U, l, { gap: 3 }); tx(m, t, { fontSize: 14, fontWeight: 600, fill: solid(T.ink) }); if (d) tx(m, d, { fontSize: 13, fill: solid(T.sub) }); if (act) act(l); };
  const a = row2(U, root);
  cell2(U, T, a, '都做完了', (c) => { K(c, (k) => { one(k, 'circle-check', inkOf(T, 'ok'), '今天的重点都做完了', '3 位都有聊天或单据'); }); others(U, T, c, 38); });
  cell2(U, T, a, '今天没有要重点跟的', (c) => K(c, (k) => one(k, 'coffee', T.sub, '今天没有重点客户', '可以处理其他到期的 12 位')));
  const b = row2(U, root);
  cell2(U, T, b, '点评还在准备，可以先做别的', (c) => K(c, (k) => one(k, 'loader-circle', T.sub, 'Gulf Star Trading LLC', '聊天已保存，正在写点评和回复')));
  cell2(U, T, b, '点评好了，还没确认', (c) => K(c, (k) => one(k, 'message-square-text', inkOf(T, 'ok'), 'Gulf Star Trading LLC', '点评好了，待确认', (l) => sbtn(U, l, '看结果'))));
  const d = row2(U, root);
  cell2(U, T, d, 'AI 没有完成：聊天照样算数', (c) => K(c, (k) => one(k, 'circle-alert', inkOf(T, 'warn'), '点评没有完成', '聊天已保存。可以重试，也可以自己填跟进', (l) => { U.btn(l, '自己填', null, { h: 32, fs: 13 }); U.btn(l, '重试', 'refresh-cw', { h: 32, fs: 13 }); })));
  cell2(U, T, d, '上传的是以前的聊天', (c) => K(c, (k) => one(k, 'circle-alert', inkOf(T, 'warn'), '最近一条是 12-22 发的', '今天还没联系，这位客户还不算做了', (l) => U.btn(l, '再传', 'upload', { h: 32, fs: 13 }))));
  const x = row2(U, root);
  cell2(U, T, x, '展开其他到期', (c) => K(c, (k) => { const h = line(U, k, { height: 32, gap: 10 }); tx(h, '其他到期', { fontSize: 14, fontWeight: 600, fill: solid(T.ink) }); tx(h, '38 位，有空再处理', { fontSize: 13, fill: solid(T.sub), width: 'fill_container' }); tx(h, '收起', { fontSize: 13, fill: solid(T.body) }); icon(h, 'chevron-up', 16, T.sub);
    for (const [n, d, w] of [['Orion Textile', '报价后 · 问客户对报价的反馈', '逾期 2 天'], ['Lagos Power Ltd', 'PI 后 · 确认付款时间', '逾期 1 天'], ['Baltic Drives', '采购中 · 告诉客户预计发货日', '今天']]) { hr(k); const l = line(U, k, { height: 52, gap: 12 }); const m = wrap(U, l, { gap: 3 }); tx(m, n, { fontSize: 14, fontWeight: 600, fill: solid(T.ink) }); tx(m, d, { fontSize: 13, fill: solid(T.sub) }); tx(l, w, { fontSize: 13, fill: solid(w === '今天' ? T.sub : inkOf(T, 'warn')) }); U.btn(l, '记跟进', null, { h: 32, fs: 13 }); } }));
  cell2(U, T, x, '今天不联系的客户', (c) => K(c, (k) => one(k, 'calendar-clock', T.sub, 'Gulf Star Trading LLC', '今天不联系：客户约了 12-31 周四', (l) => U.textBtn(l, '改', null, T.body))));
  const e = row2(U, root);
  cell2(U, T, e, '对重点客户点「快速跟进」', (c) => { const { b: m, f } = U.modal(c, '这位是今天的重点客户', 554); para(U, m, '可以保存，但只算口头记录。有聊天或客户原话，才算做了。', T.body, 14); tx(f, '', { width: 'fill_container' }); U.btn(f, '仍然保存'); U.primaryBtn(f, '上传聊天', 'upload'); });
  cell2(U, T, e, '复制英文时还有没补的内容', (c) => { const { b: m, f } = U.modal(c, '还有 1 处没补上', 554); para(U, m, 'Ours are new, with [warranty].', T.ink, 14, { fontFamily: NUM }); const x = fieldCol(U, T, m, 'fill_container', '质保多久', 1); sel(U, T, x, '例如 12-month warranty', { ph: 1, noArrow: 1 }); tx(f, '', { width: 'fill_container' }); U.btn(f, '取消'); U.primaryBtn(f, '补上并复制'); });
}

// ———— 电话沟通、今天不联系、说得不对、写英文
function dialogs(T, name) {
  const U = more(T); const { tx } = U; const root = sheet(T, name, 1480);
  const a = row2(U, root);
  cell2(U, T, a, '电话沟通：写客户原话', (c) => { const { b, f } = U.modal(c, '电话沟通 · Nordic Pump AS', 554);
    segBar(U, T, b, ['电话', '当面'], '电话');
    const w = fieldCol(U, T, b, 'fill_container', '客户原话怎么说', 1); U.area(w, '老板周三回来签字，周四付 30% 定金', { count: '18 / 500' });
    const r = line(U, b, { gap: 12 }); const n1 = fieldCol(U, T, r, 'fill_container', '下一步', 1); sel(U, T, n1, '周四上午要水单', { noArrow: 1 }); const n2 = fieldCol(U, T, r, 160, '什么时候', 1); sel(U, T, n2, '12-31 周四', { ic: 'calendar', noArrow: 1 });
    tx(f, '原话会显示在复盘里', { fontSize: 13, fill: solid(T.sub), width: 'fill_container' }); U.btn(f, '取消'); U.primaryBtn(f, '保存'); });
  cell2(U, T, a, '今天不联系：选个原因', (c) => { const { b, f } = U.modal(c, '今天不联系 · Gulf Star Trading LLC', 554);
    const w = fieldCol(U, T, b, 'fill_container', '原因', 1); const r = line(U, w, { gap: 8 }); ['客户约了别的时间', '客户已回绝', '今天来不及', '其他'].forEach((x, i) => chip(U, T, r, x, i === 0));
    const d = fieldCol(U, T, b, 200, '约在哪天', 1); sel(U, T, d, '12-31 周四', { ic: 'calendar', noArrow: 1 });
    para(U, b, '周四之前不再提醒这位客户。', T.sub, 13); tx(f, '', { width: 'fill_container' }); U.btn(f, '取消'); U.primaryBtn(f, '确定'); });
  const d = row2(U, root);
  cell2(U, T, d, '写一条英文消息', (c) => { const { b, f } = U.modal(c, '发给 Nordic Pump AS', 554);
    U.area(b, 'Hi Lars, could you let me know where the payment for PI20261218002 stands? If your finance team needs anything from us, I can send it today. Which day should we expect the transfer?');
    const z = line(U, b, { height: 20 }); tx(z, '问付款卡在哪一步，请对方给出日期。', { fontSize: 13, fill: solid(T.sub), width: 'fill_container' }); pager(U, T, z, 1, 1); regen(U, T, b); tx(f, '复制后自己发给客户', { fontSize: 13, fill: solid(T.sub), width: 'fill_container' }); U.primaryBtn(f, '复制', 'copy'); });
  cell2(U, T, d, '说得不对', (c) => { const { b, f } = U.modal(c, '哪里说得不对', 554); const w = fieldCol(U, T, b, 'fill_container', '说明', 1); U.area(w, '105 是上个月谈好的老价格，不是临时降的', { count: '20 / 200' }); tx(f, '由张敏判断，结果会告诉你', { fontSize: 13, fill: solid(T.sub), width: 'fill_container' }); U.btn(f, '取消'); U.primaryBtn(f, '提交'); });
  const g = row2(U, root);
  const reply = (c, en, cn, n, all) => { const k = U.card(c, { width: 'fill_container', layout: 'vertical', gap: 12, padding: [18, 20] }); const h = line(U, k, { height: 28 }); tx(h, '可以这样回客户', { fontSize: 14, fontWeight: 600, fill: solid(T.ink), width: 'fill_container' }); pager(U, T, h, n, all); U.btn(h, '复制', 'copy', { h: 28, fs: 13 }); const q = wrap(U, k, { gap: 8, padding: [12, 14], cornerRadius: 8, fill: solid(T.tonal) }); para(U, q, en, T.ink, 14, { fontFamily: NUM }); para(U, q, cn, T.sub, 13); return k; };
  const OLD = ['Is the 105 offer for new and original units with warranty? Ours are new, with [warranty]. If you can confirm 10 pcs this week, tell me your target price and I will check what we can do.', '问清对方报价的条件，请客户给目标价。[ ] 里的内容请先补上。'];
  cell2(U, T, g, '填了想说的，正在重新生成', (c) => { const k = reply(c, OLD[0], OLD[1], 1, 1); regen(U, T, k, '质保 12 个月，满 10 台可以包邮', 1); });
  cell2(U, T, g, '新的一条已写进去，可以切回上一条', (c) => { const k = reply(c, 'Is the 105 offer for new and original units with warranty? Ours are new with a 12-month warranty, and shipping is free for 10 pcs or more. What target price would work for you?', '说明质保 12 个月、满 10 台包邮，再请客户给目标价。', 2, 2); regen(U, T, k); });
  const g2 = row2(U, root);
  cell2(U, T, g2, '没有生成出来', (c) => { const k = reply(c, OLD[0], OLD[1], 1, 1); regen(U, T, k, '质保 12 个月，满 10 台可以包邮'); const e = line(U, k, { gap: 6 }); U.icon(e, 'circle-alert', 14, inkOf(T, 'err')); tx(e, '没有生成出来，请再试一次', { fontSize: 13, fill: solid(inkOf(T, 'err')) }); }, 554);
}

// ———— 复盘：检查承诺带凭据、最该谈、明天想跟
function review2(T, name, own) {
  WHO = own ? '林' : '张'; const { main } = sshell(T, 1366, own ? 1060 : 1450, name, TABS, '每日复盘'); const U = more(T); const { tx, box, card, hr, icon } = U;
  const h = line(U, main, { height: 40, gap: 12 }); tx(h, '每日复盘', { fontSize: 20, fontWeight: 600, fill: solid(T.ink) }); const dd = box(h, { height: 36, layout: 'horizontal', gap: 8, alignItems: 'center', padding: [0, 12], cornerRadius: 8, fill: solid(T.card), stroke: { thickness: 1, fill: solid(T.field) } }); icon(dd, 'calendar', 16, T.sub); tx(dd, '12-28 周一', { fontSize: 14, fill: solid(T.ink) }); tx(h, '统计 12-25 17:30 至 12-28 17:30', { fontSize: 13, fill: solid(T.sub), width: 'fill_container' }); if (!own) { U.textBtn(h, '更新', 'refresh-cw', T.body); U.textBtn(h, '复盘设置', 'settings', T.body); }
  if (!own) people(U, T, main, TEAM, SOLO);
  const body = box(main, { width: 'fill_container', height: 'fill_container', layout: 'horizontal', gap: 16, alignItems: 'start' });
  const L = wrap(U, body, { gap: 16 });
  const v = card(L, { width: 'fill_container', layout: 'vertical', gap: 12, padding: [16, 20] });
  para(U, v, '重点客户 3 位，做了 2 位。Nordic Pump 的付款还没有结果。', T.ink, 16, { fontWeight: 600 });
  hr(v); const th = line(U, v, { height: 22 }); const LIST = [['1', '催 Nordic Pump 付款，连续 2 天没做', '只点了快速跟进，没有聊天'], ['2', '守住价格，2 位客户没做到', '12-24 Horizon Packaging · 12-28 Gulf Star']]; tx(th, '最该谈', { fontSize: 14, fontWeight: 600, fill: solid(T.ink) });
  for (const [i, t, d] of (own ? LIST.slice(0, 1) : LIST)) { const r = line(U, v, { height: 44, gap: 12 }); tx(r, i, { fontSize: 14, fontWeight: 600, fontFamily: NUM, fill: solid(T.sub), width: 12 }); const m = wrap(U, r, { gap: 3 }); tx(m, t, { fontSize: 14, fontWeight: 600, fill: solid(T.ink) }); tx(m, d, { fontSize: 13, fill: solid(T.sub) }); U.textBtn(r, '看依据', null, T.body); }
  const c = card(L, { width: 'fill_container', layout: 'vertical' });
  const s1 = step(U, T, c, 1, '检查承诺', '3 位，做了 2 位');
  item(U, T, s1, { n: '催 Nordic Pump 付款', tag: '张敏定的', why: '没做', hot: 'err', more: '16:58 快速跟进：没回复', act: (r) => { evi(U, T, r, 'oral'); if (!own) { U.btn(r, '顺延', null, { h: 32, fs: 13 }); U.iconBtn(r, 'ellipsis', { c: T.body }); } } });
  item(U, T, s1, { n: '跟进 Gulf Star 的报价', tag: '系统挑的', why: '做了', more: '14 条聊天，客户说另一家报 USD 105', act: (r) => { evi(U, T, r, 'chat'); U.textBtn(r, '看聊天', null, T.body); } });
  item(U, T, s1, { n: '给 Delta Automation 报价', tag: '自己提的', why: '做了', more: 'QT20261228003', act: (r) => { evi(U, T, r, 'doc'); U.textBtn(r, '看单据', null, T.body); } });
  hr(c); const s2 = step(U, T, c, 2, '查看成果', '没有新订单'); nums(U, T, s2, [['新订单', '0', '—'], ['到账', '0', '—'], ['新 PI', '1', 'USD 860.00 · 约 ¥5,633.00']]);
  hr(c); const s3 = step(U, T, c, 3, '推进大单', '1 位客户要推进'); item(U, T, s3, { n: 'Lagos Power Ltd', doc: 'PI20261221004', why: '5 天没跟进', hot: 'warn', more: '有 1 次口头记录', amt: own ? null : 'USD 640.00', act: (r) => { if (own) U.tx(r, 'USD 640.00', { fontSize: 14, fontWeight: 600, fontFamily: NUM, fill: solid(T.ink) }); else { U.icon(r, 'check', 14, inkOf(T, 'ok')); U.tx(r, '已在明日计划', { fontSize: 13, fill: solid(T.body) }); } } });
  hr(c); step(U, T, c, 4, '跟进新客', '正常，新商机 2 条都处理了', 'ok');
  hr(c); const s5 = step(U, T, c, 5, '点评聊天', own ? '由负责人查看' : '1 位有要改的地方', '', own ? {} : { note: 'AI 判断，仅供参考' });
  if (!own) { talk(U, T, s5, { n: 'Gulf Star Trading LLC', say: '客户一说贵就降价', judge: 'todo', checks: [['问清需求', 1], ['讲清价值', 2], ['守住价格', 0], ['约定下步', 1]], quote: [['客户', 'Too high. My other supplier offers 105.', '12-28 10:52'], ['我们', 'OK, I can give you 106.', '12-28 10:55']], tip: '先问 105 是不是全新原装、含不含质保，再谈价格。', en: 'Is the 105 offer for new and original units with warranty?' }); const o = line(U, s5, { gap: 10 }); icon(o, 'message-circle-x', 16, inkOf(T, 'warn')); tx(o, '林晓说得不对：105 是上个月谈好的老价格', { fontSize: 13, fill: solid(T.body) }); }
  // 右侧
  const R = wrap(U, body, { width: 296, gap: 16 });
  const w = card(R, { width: 296, layout: 'vertical', gap: 12, padding: [18, 18] });
  const wh = line(U, w); tx(wh, own ? '明天想跟谁' : '林晓想跟', { fontSize: 16, fontWeight: 600, fill: solid(T.ink), width: 'fill_container' }); tx(wh, '1 / 3', { fontSize: 13, fontFamily: NUM, fill: solid(T.sub) });
  const wi = wrap(U, w, { gap: 6, padding: [12, 12], cornerRadius: 8, fill: solid(T.tonal) }); const wl = line(U, wi); tx(wl, 'Gulf Star Trading LLC', { fontSize: 14, fontWeight: 600, fill: solid(T.ink), width: 'fill_container' }); if (own) { icon(wl, 'pencil', 14, T.sub); icon(wl, 'x', 16, T.sub); } para(U, wi, '客户答应明天给目标价', T.body, 13);
  if (own) { const a = line(U, w, { height: 40, justifyContent: 'center', gap: 6, cornerRadius: 8, stroke: { thickness: 1, fill: solid(T.field) } }); icon(a, 'plus', 16, T.body); tx(a, '加一位', { fontSize: 13, fill: solid(T.body) }); para(U, w, '最后由张敏定。没定的话，明天先按这里来。', T.sub, 12); const p2 = card(R, { width: 296, layout: 'vertical', gap: 6, padding: [18, 18] }); tx(p2, '明日计划', { fontSize: 16, fontWeight: 600, fill: solid(T.ink) }); tx(p2, '张敏完成复盘后显示', { fontSize: 13, fill: solid(T.sub) }); }
  else { const a = line(U, wi, { height: 32 }); U.btn(a, '加入计划', 'plus', { h: 28, fs: 13 }); plan2(U, T, R); }
}
function plan2(U, T, p) {
  const { tx, icon, box, card } = U; const c = card(p, { width: 296, layout: 'vertical', gap: 12, padding: [18, 18] });
  const h = line(U, c); tx(h, '明日计划', { fontSize: 16, fontWeight: 600, fill: solid(T.ink) }); tx(h, '周二 12-29', { fontSize: 13, fill: solid(T.sub), width: 'fill_container' }); tx(h, '2 / 3', { fontSize: 13, fontFamily: NUM, fill: solid(T.sub) });
  for (const [k, t, d] of [['催付款', '问 Nordic Pump 付款卡在哪，拿到日期', '第 3 天'], ['催付款', '催 Lagos Power 付款 PI20261221004']]) { const i = wrap(U, c, { gap: 6, padding: [12, 12], cornerRadius: 8, fill: solid(T.tonal) }); const l = line(U, i, { height: 20 }); tx(l, k, { fontSize: 12, fill: solid(T.sub) }); if (d) tx(l, d, { fontSize: 12, fill: solid(inkOf(T, 'warn')) }); grow(U, l); icon(l, 'pencil', 14, T.sub); icon(l, 'x', 16, T.sub); para(U, i, t, T.ink, 14, { lineHeight: 1.45 }); }
  U.hr(c); const b = box(c, { width: 'fill_container', height: 40, layout: 'horizontal', justifyContent: 'center', alignItems: 'center', cornerRadius: 8, fill: solid(P) }); tx(b, '完成，看下一位', { fontWeight: 600, fill: solid('#FFFFFF') }); const b2 = box(c, { width: 'fill_container', height: 32, layout: 'horizontal', justifyContent: 'center', alignItems: 'center' }); tx(b2, '只完成这份', { fontSize: 14, fill: solid(T.body) });
}

// ———— 复盘设置：每人多一个「今天重点」开关，加「点评给谁看」
function setup2(T, name) {
  const U = more(T); const { tx, box, icon, hr } = U;
  const root = I(null, { type: 'frame', name, width: 1366, height: 960, layout: 'horizontal', fill: solid(SCRIM[T.key]), clipContent: true }); box(root, { width: 'fill_container', height: 'fill_container' });
  const d = box(root, { width: 640, height: 'fill_container', layout: 'vertical', fill: solid(T.card) });
  const h = box(d, { width: 'fill_container', height: 60, layout: 'horizontal', alignItems: 'center', gap: 12, padding: [0, 24] }); icon(h, 'x', 18, T.sub, false); tx(h, '复盘设置', { fontSize: 16, fontWeight: 600, fill: solid(T.ink) }); hr(d);
  const b = box(d, { width: 'fill_container', height: 'fill_container', layout: 'vertical', gap: 10, padding: [20, 24] });
  const hd = line(U, b, { height: 24 }); tx(hd, '谁参加', { fontSize: 14, fontWeight: 600, fill: solid(T.ink), width: 'fill_container' }); tx(hd, '今天重点', { fontSize: 13, fill: solid(T.sub) });
  for (const [n, on, fo] of [['林晓', '参加', 1], ['陈舟', '参加', 0], ['周宁', '参加', 0], ['何宇', '参加', 0], ['许言', '单独看', 0], ['赵青', '不参加', null]]) { const r = line(U, b, { height: 44, gap: 10 }); tx(r, n, { fontSize: 14, fill: solid(T.ink), width: 'fill_container' }); segBar(U, T, r, ['参加', '单独看', '不参加'], on); const s = box(r, { width: 72, layout: 'horizontal', justifyContent: 'end' }); if (fo === null) tx(s, '—', { fill: solid(T.faint) }); else U.sw(s, fo); hr(b); }
  para(U, b, '打开后，每天 8:00 给他排最多 3 位重点客户，只有聊天、单据或客户原话才算跟进过。', T.sub, 13);
  box(b, { width: 'fill_container', height: 4 });
  const c = fieldCol(U, T, b, 'fill_container', '聊天点评给谁看'); segBar(U, T, c, ['只给负责人', '也给业务员'], '只给负责人');
  box(b, { width: 'fill_container', height: 4 });
  const r1 = line(U, b, { gap: 16 }); const c1 = fieldCol(U, T, r1, 150, '每天几点整理'); sel(U, T, c1, '17:30', { ic: 'clock', noArrow: 1 }); const c2 = fieldCol(U, T, r1, 'fill_container', '哪几天复盘'); const w = line(U, c2, { height: 40, gap: 6 }); ['一', '二', '三', '四', '五', '六', '日'].forEach((x, i) => { const k = box(w, { width: 40, height: 36, cornerRadius: 8, layout: 'horizontal', justifyContent: 'center', alignItems: 'center', fill: solid(i < 5 ? T.soft : T.st.neu[1]) }); tx(k, x, { fontWeight: i < 5 ? 600 : 400, fill: solid(i < 5 ? P : T.body) }); });
  const num = (p, l, v, u) => { const x = fieldCol(U, T, p, 'fill_container', l); sel(U, T, x, v, { noArrow: 1, sub: u }); };
  const r2 = line(U, b, { gap: 16 }); num(r2, '报价金额达到', '5,000.00', 'USD'); num(r2, '报价几天没跟进', '2', '天'); const r3 = line(U, b, { gap: 16 }); num(r3, 'PI 几天没跟进（不限金额）', '2', '天'); num(r3, '新商机连续看', '7', '天');
  hr(d); const f = box(d, { width: 'fill_container', height: 64, layout: 'horizontal', alignItems: 'center', gap: 8, padding: [0, 24] }); tx(f, '', { width: 'fill_container' }); U.btn(f, '取消'); U.primaryBtn(f, '保存');
}

// ———— 团队视图：看有凭据的客户，不看次数
function team(T, name) {
  const U = more(T); const { tx, box, card } = U; const root = sheet(T, name, 500); 
  const h = line(U, root, { height: 40 }); tx(h, '客户跟进', { fontSize: 20, fontWeight: 600, fill: solid(T.ink), width: 'fill_container' }); segBar(U, T, h, ['我的', '团队'], '团队'); segBar(U, T, h, ['本周', '上周', '本月'], '本周');
  const c = card(root, { width: 'fill_container', layout: 'vertical', gap: 14, padding: [18, 20] }); tx(c, '按负责人', { fontSize: 16, fontWeight: 600, fill: solid(T.ink) });
  const cols = [{ t: '负责人', w: 'fill_container' }, { t: '商机成交', w: 90, r: 1, num: 1 }, { t: '订单履约', w: 90, r: 1, num: 1 }, { t: '重点做了', w: 110, r: 1, num: 1 }, { t: '跟进客户', w: 90, r: 1, num: 1 }, { t: '有凭据', w: 90, r: 1, num: 1 }, { t: '', w: 170 }];
  const bar = (a, n) => (p) => { const t = box(p, { width: 150, height: 6, cornerRadius: 3, layout: 'horizontal', fill: solid(T.st.neu[1]) }); box(t, { width: Math.round(150 * a / n), height: 6, cornerRadius: 3, fill: solid(P) }); };
  table(U, T, c, cols, [['林晓', '41', '9', '12 / 15', '30', '22', bar(22, 30)], ['陈舟', '28', '6', '—', '34', '9', bar(9, 34)], ['周宁', '13', '4', '—', '18', '5', bar(5, 18)], ['何宇', '35', '7', '—', '26', '8', bar(8, 26)]].map((x) => ({ cells: x })));
  const t = line(U, root, { gap: 10 }); mini2(U, T, t, '悬停在「跟进客户」上'); U.tip(t, '跟进 80 次，其中快速记录 58 次');
}

today(LIGHT, 'S1 今日待办-浅色');
today(DARK, 'S2 今日待办-深色');
result(LIGHT, 'S3 聊完的结果页-浅色', true);
result(LIGHT, 'S4 点评先给负责人-浅色', false);
focusStates(LIGHT, 'S5 各种状态-浅色');
dialogs(LIGHT, 'S6 电话与不联系-浅色');
review2(LIGHT, 'S7 复盘-负责人-浅色', false);
review2(LIGHT, 'S8 复盘-业务员-浅色', true);
setup2(LIGHT, 'S9 复盘设置-浅色');
team(LIGHT, 'S10 团队视图-浅色');
