// 暂不采购与分批下单原型（OpenSpec purchase-hold-and-batch）。客户、供应商、单号、金额全部是虚构示例。
// build.py 把公共组件（_kit.js、凭证原型.js、37-资金账户、40-汇兑差异 的公共小件）拼在本文件前面。
const Row = (U, p, o) => U.box(p, Object.assign({ width: 'fill_container', layout: 'horizontal', gap: 12, alignItems: 'center' }, o || {}));
const act = (U, T, t) => (x) => U.tx(x, t, { fontSize: 14, fontWeight: 600, fill: solid(LINK(T)) });
const cellBox = (U, T, p, o) => U.box(p, Object.assign({ width: 'fill_container', height: 36, layout: 'horizontal', gap: 6, alignItems: 'center', padding: [0, 10], cornerRadius: 8, stroke: { thickness: 1, fill: solid(T.field) } }, o || {}));
const numIn = (U, T, v, bad) => (x) => { const b = cellBox(U, T, x, { justifyContent: 'end' }); money(U, T, b, v, { fw: bad ? 400 : 600, c: bad ? T.faint : T.ink }); };
const bold = (U, T, v) => (x) => money(U, T, x, v, { fw: 600 });
const sub = (U, T, t, c) => (v) => U.tx(v, t, { fontSize: 12, fill: solid(c || T.sub) });
const HOLD = '暂不采购';

// 侧边栏：销售管理或采购管理展开
function pshell(T, W, H, name, tabs, group, onNav) {
  const U = more(T); const { tx, box, icon, card } = U;
  const root = I(null, { type: 'frame', name, width: W, height: H, layout: 'horizontal', gap: 16, padding: [16, 16, 16, 16], fill: solid(T.page), clipContent: true });
  const side = card(root, { width: 244, height: 'fill_container', layout: 'vertical', gap: 2, padding: [16, 14] });
  const brand = box(side, { layout: 'horizontal', gap: 10, alignItems: 'center', padding: [0, 6, 14, 6] });
  const logo = box(brand, { width: 30, height: 30, cornerRadius: 8, fill: solid(P), layout: 'horizontal', justifyContent: 'center', alignItems: 'center' });
  tx(logo, '烛', { fontSize: 15, fontWeight: 700, fill: solid('#FFFFFF') }); tx(brand, '烛龙ERP', { fontSize: 20, fontWeight: 700, fill: solid(P) });
  const subs = { sale: ['客户跟进', '形式发票', '销售订单', '交付跟进', '销售退货', '售后管理'], buy: ['采购需求', '采购订单', '发货跟踪', '采购退货'] };
  const nav = [['layout-dashboard', '工作台', 'top'], ['briefcase', '销售管理', group === 'sale' ? 'open' : 'grp']];
  if (group === 'sale') for (const s of subs.sale) nav.push(['', s]);
  nav.push(['shopping-cart', '采购管理', group === 'buy' ? 'open' : 'grp']);
  if (group === 'buy') for (const s of subs.buy) nav.push(['', s]);
  nav.push(['warehouse', '仓库管理', 'grp'], ['wallet', '财务管理', 'grp'], ['settings', '系统管理', 'grp']);
  for (const [ic, l, k0] of nav) {
    const isSub = !ic; const on = l === onNav; const open = k0 === 'open';
    const row = box(side, { width: 'fill_container', height: 40, layout: 'horizontal', gap: 12, alignItems: 'center', padding: isSub ? [0, 12, 0, 16] : [0, 12, 0, 14], cornerRadius: 8, fill: solid(on ? T.soft : open ? T.navOn : T.card) });
    if (isSub) icon(row, on ? 'circle-dot' : 'circle', 12, on ? P : T.faint); else icon(row, ic, 20, open ? P : T.body);
    tx(row, l, { fontSize: 16, fill: solid(on || open ? P : T.body), width: 'fill_container' });
    if (open) icon(row, 'chevron-down', 18, P); else if (k0 === 'grp') icon(row, 'chevron-right', 18, T.sub);
  }
  const main = box(root, { width: 'fill_container', height: 'fill_container', layout: 'vertical', gap: 16 });
  const top = card(main, { width: 'fill_container', height: 64, layout: 'horizontal', alignItems: 'end', gap: 4, padding: [0, 16] });
  for (const [l, on] of tabs) {
    const t = box(top, { height: 'fill_container', layout: 'vertical', justifyContent: 'end' });
    const tt = box(t, { height: 62, layout: 'horizontal', gap: 6, alignItems: 'center', padding: [0, 16] });
    if (l === '工作台') icon(tt, 'house', 16, T.sub);
    tx(tt, l, { fontWeight: on ? 600 : 400, fill: solid(on ? P : T.sub) }); if (l !== '工作台') icon(tt, 'x', 14, on ? P : T.sub);
    I(t, { type: 'frame', width: 'fill_container', height: 2, fill: solid(on ? P : T.card) });
  }
  const tools = box(top, { width: 'fill_container', height: 'fill_container', layout: 'horizontal', justifyContent: 'end', alignItems: 'center', gap: 20 });
  icon(tools, T.key === 'light' ? 'sun' : 'moon', 20, T.body, false); icon(tools, 'languages', 20, T.body, false); icon(tools, 'bell', 20, T.body, false);
  const av = box(tools, { width: 36, height: 36, cornerRadius: 18, fill: solid(T.soft), layout: 'horizontal', justifyContent: 'center', alignItems: 'center' }); tx(av, '林', { fontWeight: 700, fill: solid(P) });
  return { root, main };
}

// 单选卡片：标题 + 一句结果
const choice = (U, T, p, t, s, on) => {
  const c = U.box(p, { width: 'fill_container', height: 88, layout: 'horizontal', gap: 10, alignItems: 'start', padding: [12, 14], cornerRadius: 8, fill: solid(on ? T.soft : T.card), stroke: { thickness: on ? 1.5 : 1, fill: solid(on ? P : T.field) } });
  U.icon(c, on ? 'circle-dot' : 'circle', 16, on ? P : T.faint);
  const v = U.box(c, { width: 'fill_container', layout: 'vertical', gap: 4 }); U.tx(v, t, { fontWeight: 600, fill: solid(T.ink) });
  U.tx(v, s, { fontSize: 13, fill: solid(T.sub), width: 'fill_container', textGrowth: 'fixed-width', lineHeight: 1.5 });
};
const kvs = (U, T, p, rows) => { const w = U.box(p, { width: 'fill_container', layout: 'vertical', gap: 8, padding: [12, 16], cornerRadius: 8, fill: solid(T.tonal) }); for (const [k, v] of rows) { const r = Row(U, w); U.tx(r, k, { fontSize: 13, fill: solid(T.sub), width: 'fill_container' }); money(U, T, r, v, { fs: 13, fw: 600 }); } };

// ———— H1 / H1b 转成订单
function convert(T, name, later) {
  const U = more(T); const { box, btn, primaryBtn } = U; const root = scrim(T, name, 820, later ? 860 : 740);
  const { b, f } = U.modal(root, '转成订单 · PI20261230002', 600);
  kvs(U, T, b, [['合计（Rev.1）', 'USD 3,250.00'], ['已到账', 'USD 0.00'], ['水单', '无']]);
  const g = fieldCol(U, T, b, 'fill_container', '客户还没有付款，要现在采购吗', 1);
  const r = Row(U, g, { alignItems: 'start' });
  choice(U, T, r, HOLD, '先建订单，采购看不到。收到水单或到账后，自动通知采购。', !later);
  choice(U, T, r, '先采购后收款', '订单生成后，采购马上可以下单。', later);
  if (later) { const q = fieldCol(U, T, b, 'fill_container', '先采购的原因', 1); U.area(q, '老客户，产线停机着急要货，1 月 5 日前付款', { count: '22 / 200' }); }
  sel(U, T, fieldCol(U, T, b, 'fill_container', '销售日期', 1), '2026-12-30', { ic: 'calendar' });
  U.area(fieldCol(U, T, b, 'fill_container', '备注'), '', { ph: '选填' });
  btn(b, '上传附件', 'upload'); box(f, { width: 'fill_container' }); btn(f, '取消'); primaryBtn(f, '转成订单');
}

// ———— H2 销售订单详情
function order(T, name) {
  const { main } = pshell(T, 1440, 1000, name, [['工作台', 0], ['销售订单', 0], ['SO20261230004', 1]], 'sale', '销售订单');
  const U = more(T); const { box, tx, btn, primaryBtn, icon, label } = U;
  const h = Row(U, main); const v = box(h, { width: 'fill_container', layout: 'vertical', gap: 4 }); const t = box(v, { layout: 'horizontal', gap: 8, alignItems: 'center' }); H20(U, T, t, 'SO20261230004'); label(t, HOLD, T.st.warn);
  tx(v, 'Nordic Automation Ltd · PI20261230002 · 业务员 张三 · 2026-12-30 15:20 创建', { fontSize: 13, fill: solid(T.sub) });
  U.textBtn(h, '修改订单', 'pencil', LINK(T)); btn(h, '更多', 'ellipsis'); primaryBtn(h, '通知采购', 'send');
  const w = Row(U, main, { padding: [12, 16], cornerRadius: 8, fill: solid(T.st.warn[1]), gap: 10 }); icon(w, 'triangle-alert', 16, T.st.warn[0]);
  tx(w, '采购还看不到这张订单。收到水单或到账后，会自动通知采购。', { fill: solid(T.ink), width: 'fill_container' }); act(U, T, '去 PI 上传水单')(w);
  const g = Row(U, main, { gap: 16, alignItems: 'start' }); const l = box(g, { width: 'fill_container', layout: 'vertical', gap: 16 }); const r = box(g, { width: 340, layout: 'vertical', gap: 16 });
  const c = sect(U, T, l, '订单信息');
  for (const line of [[['客户', 'Nordic Automation Ltd'], ['销售日期', '2026-12-30'], ['现货 / 期货', '现货']], [['合计', 'USD 3,250.00'], ['汇率', '6.550000'], ['折合人民币', 'CNY 21,287.50']]]) { const x = Row(U, c, { gap: 16 }); for (const [k, q] of line) { const y = box(x, { width: 'fill_container', layout: 'vertical', gap: 4 }); tx(y, k, { fontSize: 13, fill: solid(T.sub) }); tx(y, q, { fontWeight: 600, fontFamily: /\d/.test(q) ? NUM : CN, fill: solid(T.ink) }); } }
  const p = sect(U, T, r, '收款'); const pr = Row(U, p); tx(pr, '已到账', { fontSize: 13, fill: solid(T.sub), width: 'fill_container' }); money(U, T, pr, 'USD 0.00 / 3,250.00', { fw: 600 });
  const ps = Row(U, p); tx(ps, '收款状态', { fontSize: 13, fill: solid(T.sub), width: 'fill_container' }); label(ps, '未付款', T.st.neu);
  const m = sect(U, T, main, '型号明细');
  const cols = [{ t: '#', w: 24 }, { t: '型号 · 品牌 · 品类', w: 'fill_container' }, { t: '数量', w: 60, r: 1 }, { t: '单价 USD', w: 100, r: 1 }, { t: '小计 USD', w: 110, r: 1 }, { t: '', w: 8 }, { t: '进度', w: 110 }, { t: '采购员', w: 90 }];
  table(U, T, m, cols, [['1', '6ES7214-1AG40-0XB0', '西门子 · PLC', '10', '185.00', '1,850.00'], ['2', 'MR-JE-40A', '三菱 · 伺服驱动器', '5', '210.00', '1,050.00'], ['3', 'E3Z-D61', '欧姆龙 · 光电传感器', '10', '35.00', '350.00']].map((x) => ({ cells: [x[0], two(U, T, x[1], x[2], { fw: 600 }), (y) => money(U, T, y, x[3]), (y) => money(U, T, y, x[4]), bold(U, T, x[5]), (y) => U.box(y, { width: 1, height: 1 }), (y) => label(y, HOLD, T.st.warn), '李四'] })), { h: 60 });
  const lg = sect(U, T, main, '操作日志', { gap: 6 }); tx(lg, 'PI 转成销售订单：暂不采购，等收款', { fontSize: 13, fill: solid(T.ink) }); tx(lg, '张三 · 12-30 15:20', { fontSize: 12, fill: solid(T.sub) });
}

// ———— H3 通知采购
function release(T, name) {
  const U = more(T); const { box, tx, btn, primaryBtn } = U; const root = scrim(T, name, 820, 560);
  const { b, f } = U.modal(root, '通知采购 · SO20261230004', 560, '3 个型号会进入采购需求，并通知采购员 李四');
  note(U, T, b, 'triangle-alert', '客户还没有付款。通知后订单会标为「先采购后收款」。', T.st.warn);
  U.area(fieldCol(U, T, b, 'fill_container', '先采购的原因', 1), '客户已确认 1 月 5 日付款，型号货期紧', { count: '20 / 200' });
  tx(b, '通知后不能改回「暂不采购」。', { fontSize: 13, fill: solid(T.sub) });
  box(f, { width: 'fill_container' }); btn(f, '取消'); primaryBtn(f, '通知采购');
}

// ———— H4 销售订单列表
function list(T, name) {
  const { main } = pshell(T, 1440, 800, name, [['工作台', 0], ['销售订单', 1]], 'sale', '销售订单');
  const U = more(T); const { box, card, primaryBtn, label } = U;
  const h = Row(U, main); H20(U, T, h, '销售订单'); box(h, { width: 'fill_container' }); segBar(U, T, h, ['我的', '全部'], '全部'); primaryBtn(h, '新建销售订单', 'plus');
  search(U, T, main, [['fill_container', '关键词', '编号、客户、型号', { ph: 1, search: 1 }], [230, '订单状态', HOLD + ' 3', { sel: 1 }], [280, '销售日期', '2026-12-01 ~ 2026-12-31', {}]]);
  const c = card(main, { width: 'fill_container', layout: 'vertical', gap: 12, padding: [16, 16] }); colBtn(U, T, c, '共 3 条');
  const cols = [{ t: '订单编号 · 销售日期', w: 170 }, { t: '客户', w: 'fill_container' }, { t: '订单状态', w: 130 }, { t: '合计 · 收款', w: 130 }, { t: '货物', w: 100 }, { t: '采购员', w: 80 }, { t: '来源单号', w: 130 }, { t: '', w: 110, r: 1 }];
  table(U, T, c, cols, [['SO20261230004', '12-30 · 现货', 'Nordic Automation Ltd', '挪威 · 业务员 张三', '', 'USD 3,250.00', '李四', 'PI20261230002'], ['SO20261229003', '12-29 · 期货', 'Baltic Drives OÜ', '爱沙尼亚 · 业务员 张三', '', 'USD 1,480.00', '王五', 'PI20261228001'], ['SO20261222006', '12-22 · 现货', 'Sahara Controls SARL', '摩洛哥 · 业务员 赵六', '已放 8 天', 'USD 920.00', '李四', '手动创建']].map((x) => ({ cells: [two(U, T, (v) => doc(U, T, v, x[0], 13), x[1], { num: 1 }), two(U, T, x[2], x[3], { fw: 600 }), two(U, T, (v) => label(v, HOLD, T.st.warn), x[4] ? alertTx(U, T, x[4], T.st.warn) : ''), two(U, T, x[5], '未付款', { fw: 600, num: 1 }), (y) => U.tx(y, '—', { fill: solid(T.faint) }), x[6], x[7].startsWith('PI') ? (y) => doc(U, T, y, x[7], 13) : x[7], act(U, T, '通知采购')] })), { h: 64 });
  pager(U, T, c, '第 1–3 条，共 3 条');
}

// ———— H5 手动创建订单（只画变化的部分）
function manual(T, name) {
  const U = more(T); const { box, tx, btn, primaryBtn } = U; const root = scrim(T, name, 1040, 620);
  const { b, f } = U.modal(root, '新建销售订单', 860, '手动创建');
  const a = Row(U, b); sel(U, T, fieldCol(U, T, a, 'fill_container', '客户', 1), 'Sahara Controls SARL'); sel(U, T, fieldCol(U, T, a, 120, '币种', 1), 'USD'); sel(U, T, fieldCol(U, T, a, 180, '销售日期', 1), '2026-12-30', { ic: 'calendar' });
  const g = Row(U, b, { alignItems: 'end' }); const q = fieldCol(U, T, g, 'fit_content', '采购', 1); segBar(U, T, q, ['建单后就采购', HOLD], HOLD, 32); const z = box(g, { height: 38, layout: 'horizontal', alignItems: 'center' }); tx(z, '收到水单、到账，或点「通知采购」后，采购才会看到', { fontSize: 13, fill: solid(T.sub) });
  const cols = [{ t: '型号', w: 'fill_container' }, { t: '数量', w: 80, r: 1 }, { t: '单价 USD', w: 110, r: 1 }, { t: '采购成本价 CNY', w: 130, r: 1 }, { t: '采购员', w: 120 }];
  const cs = (v) => (x) => { const y = cellBox(U, T, x); tx(y, v, { fontSize: 13, width: 'fill_container', fill: solid(T.ink) }); U.icon(y, 'chevron-down', 16, T.sub); };
  table(U, T, b, cols, [{ cells: [cs('E3Z-D61'), numIn(U, T, '20'), numIn(U, T, '35.00'), numIn(U, T, '128.00'), cs('李四')] }, { cells: [cs('MR-JE-40A'), numIn(U, T, '1'), numIn(U, T, '220.00'), numIn(U, T, '980.00'), cs('李四')] }], { h: 56 });
  btn(b, '添加型号', 'plus'); const s = box(f, { width: 'fill_container', layout: 'horizontal', gap: 8, alignItems: 'center' }); tx(s, '合计', { fontSize: 13, fill: solid(T.sub) }); money(U, T, s, 'USD 920.00', { fs: 16, fw: 600 }); btn(f, '取消'); primaryBtn(f, '创建订单');
}

// ———— H6 结薪确认
function settle(T, name) {
  const U = more(T); const { box, tx, btn, primaryBtn, check } = U; const root = scrim(T, name, 860, 760);
  const { b, f } = U.modal(root, '结薪', 640, '2026-12 · 国际站事业部 · 5 人');
  equation(U, T, b, [['应发 CNY', '35,220.00'], '−', ['应扣', '663.64'], '=', ['实发合计', '34,556.36', null, 1]]);
  const w = box(b, { width: 'fill_container', layout: 'vertical', gap: 10, padding: [14, 16], cornerRadius: 8, fill: solid(T.st.warn[1]) });
  const t = Row(U, w, { gap: 8 }); U.icon(t, 'triangle-alert', 16, T.st.warn[0]); tx(t, '3 张未收款、暂不采购的订单已算进业绩', { fontWeight: 600, fill: solid(T.ink), width: 'fill_container' }); money(U, T, t, 'CNY 37,007.50', { fw: 600 });
  for (const [n, no, d, v] of [['张三', 'SO20261230004', '12-30 · Nordic Automation Ltd', '21,287.50'], ['张三', 'SO20261229003', '12-29 · Baltic Drives OÜ', '9,694.00'], ['赵六', 'SO20261222006', '12-22 · Sahara Controls SARL', '6,026.00']]) { const r = Row(U, w); tx(r, n, { fontSize: 13, fontWeight: 600, width: 40, fill: solid(T.ink) }); doc(U, T, r, no, 13); tx(r, d, { fontSize: 13, fill: solid(T.body), width: 'fill_container' }); money(U, T, r, v, { fs: 13, fw: 600 }); }
  tx(w, '不想计入的，先返回工资表修改这个人的销售额。', { fontSize: 13, fill: solid(T.body) });
  const k = Row(U, b, { gap: 8 }); check(k, true); tx(k, '已核对，这 3 张照常计入业绩和提成', { fill: solid(T.ink) });
  tx(b, '结薪后这些订单如果取消，业绩和提成不会重算，差额在以后的工资表里用「其他扣款」处理。', { fontSize: 13, fill: solid(T.sub), width: 'fill_container', textGrowth: 'fixed-width', lineHeight: 1.6 });
  box(f, { width: 'fill_container' }); btn(f, '取消'); primaryBtn(f, '确认结薪');
}

// ———— B1 草稿采购订单
const PO = [['6ES7214-1AG40-0XB0', '西门子 · PLC', '10', '980.00', '9,800.00', 'SO20261215003', 'Nordic Automation Ltd', 1], ['6ES7231-4HD32-0XB0', '西门子 · 模拟量模块', '100', '320.00', '32,000.00', 'SO20261218002', 'Baltic Drives OÜ', 1], ['6SL3210-1KE21-3AF1', '西门子 · 变频器', '4', '', '—', 'SO20261220005', 'Sahara Controls SARL', 0], ['6AV2123-2GB03-0AX0', '西门子 · 触摸屏', '6', '1,150.00', '6,900.00', 'SO20261221001', 'Nordic Automation Ltd', 0]];
function draft(T, name) {
  const { main } = pshell(T, 1440, 900, name, [['工作台', 0], ['采购订单', 0], ['草稿采购订单 · 华东工控', 1]], 'buy', '采购订单');
  const U = more(T); const { box, tx, btn, primaryBtn, label, check } = U;
  const h = Row(U, main); const v = box(h, { width: 'fill_container', layout: 'vertical', gap: 4 }); const t = box(v, { layout: 'horizontal', gap: 8, alignItems: 'center' }); H20(U, T, t, '草稿采购订单 · 华东工控'); label(t, '草稿', T.st.neu);
  tx(v, '来自 4 张销售订单 · 李四 · 公司对公付款 · 2026-12-15 创建', { fontSize: 13, fill: solid(T.sub) }); btn(h, '保存草稿'); btn(h, '更多', 'ellipsis'); btn(h, '整单下单', 'check');
  const s = U.card(main, { width: 'fill_container', layout: 'vertical', padding: [18, 24] }); equation(U, T, s, [['货款 CNY', '48,700.00'], '+', ['运费', '120.00'], '−', ['优惠', '0.00'], '=', ['合计', '48,820.00', null, 1]]);
  const c = U.card(main, { width: 'fill_container', layout: 'vertical', gap: 12, padding: [20, 20] });
  const bar = Row(U, c, { height: 36 }); tx(bar, '4 个型号', { fontSize: 16, fontWeight: 600, fill: solid(T.ink), width: 'fill_container' }); tx(bar, '已选 2 个', { fill: solid(T.sub) }); btn(bar, '移除'); btn(bar, '改到其他供应商'); primaryBtn(bar, '先下这些', 'split');
  const cols = [{ t: '', w: 16 }, { t: '型号 · 品牌 · 品类', w: 'fill_container' }, { t: '数量', w: 90, r: 1 }, { t: '单价 CNY', w: 120, r: 1 }, { t: '小计 CNY', w: 110, r: 1 }, { t: '', w: 8 }, { t: '来源单号 · 客户', w: 180 }, { t: '', w: 110, r: 1 }];
  table(U, T, c, cols, PO.map((x) => ({ bg: x[7] ? T.soft : T.card, cells: [(y) => check(y, x[7]), two(U, T, x[0], x[1], { fw: 600 }), numIn(U, T, x[2]), numIn(U, T, x[3] || '待填单价', !x[3]), bold(U, T, x[4]), (y) => U.box(y, { width: 1, height: 1 }), two(U, T, (z) => doc(U, T, z, x[5], 13), x[6]), act(U, T, '改到其他供应商')] })), { h: 64 });
}

// ———— B2 先下这些
function batch(T, name) {
  const U = more(T); const { box, tx, btn, primaryBtn, check } = U; const root = scrim(T, name, 940, 720);
  const { b, f } = U.modal(root, '先下这些 · 华东工控', 720, '生成一张新的采购订单，其余型号留在草稿');
  const cols = [{ t: '型号', w: 'fill_container' }, { t: '草稿数量', w: 80, r: 1 }, { t: '这次下单', w: 90, r: 1 }, { t: '留在草稿', w: 80, r: 1 }, { t: '单价 CNY', w: 100, r: 1 }, { t: '小计 CNY', w: 110, r: 1 }];
  table(U, T, b, cols, [{ cells: [two(U, T, PO[0][0], PO[0][5], { fw: 600 }), (x) => money(U, T, x, '10'), numIn(U, T, '10'), (x) => money(U, T, x, '0', { c: T.faint }), (x) => money(U, T, x, '980.00'), bold(U, T, '9,800.00')] }, { cells: [two(U, T, PO[1][0], PO[1][5], { fw: 600 }), (x) => money(U, T, x, '100'), numIn(U, T, '60'), (x) => money(U, T, x, '40', { fw: 600 }), (x) => money(U, T, x, '320.00'), bold(U, T, '19,200.00')] }], { h: 60 });
  const k = Row(U, b, { gap: 8, padding: [12, 16], cornerRadius: 8, fill: solid(T.tonal) }); check(k, false); tx(k, '运费 120.00 算在这一批', { fill: solid(T.ink), width: 'fill_container' }); tx(k, '不勾选就留在草稿', { fontSize: 13, fill: solid(T.sub) });
  const d = Row(U, b); sel(U, T, fieldCol(U, T, d, 'fill_container', '下单日期', 1), '2026-12-30', { ic: 'calendar' }); sel(U, T, fieldCol(U, T, d, 'fill_container', '预计发货日期', 1), '2027-01-05', { ic: 'calendar' });
  tx(b, '付款条件、付款方式和开票设置与草稿相同，下单后可以改。', { fontSize: 13, fill: solid(T.sub) });
  const s = box(f, { width: 'fill_container', layout: 'horizontal', gap: 8, alignItems: 'center' }); tx(s, '2 个型号，合计', { fontSize: 13, fill: solid(T.sub) }); money(U, T, s, 'CNY 29,000.00', { fs: 16, fw: 600 }); btn(f, '取消'); primaryBtn(f, '下单');
}

convert(LIGHT, 'H1 转成订单'); convert(LIGHT, 'H1b 转成订单', 1);
order(LIGHT, 'H2 销售订单详情'); order(DARK, 'H2d 销售订单详情');
release(LIGHT, 'H3 通知采购'); list(LIGHT, 'H4 销售订单列表'); manual(LIGHT, 'H5 手动创建订单'); settle(LIGHT, 'H6 结薪确认');
draft(LIGHT, 'B1 草稿采购订单'); draft(DARK, 'B1d 草稿采购订单'); batch(LIGHT, 'B2 先下这些');
