// 月度费用原型（OpenSpec monthly-expense）。名称、金额、账户全部是虚构示例。
// build.py 把公共组件（_kit.js、凭证原型.js、37-资金账户、40-汇兑差异 的公共小件）拼在本文件前面。
const Row = (U, p, o) => U.box(p, Object.assign({ width: 'fill_container', layout: 'horizontal', gap: 12, alignItems: 'center' }, o || {}));
const act = (U, T, t) => (x) => U.tx(x, t, { fontSize: 14, fontWeight: 600, fill: solid(LINK(T)) });
const bold = (U, T, v, o) => (x) => money(U, T, x, v, Object.assign({ fw: 600 }, o || {}));
const sec = (U, T, p, t, s) => { U.tx(p, t, { fontSize: 14, fontWeight: 600, fill: solid(T.ink) }); if (s) U.tx(p, s, { fontSize: 13, fill: solid(T.sub), width: 'fill_container' }); else U.box(p, { width: 'fill_container', height: 1 }); };
// 表格内的输入与下拉：高 36
const cellBox = (U, T, p, o) => U.box(p, Object.assign({ width: 'fill_container', height: 36, layout: 'horizontal', gap: 6, alignItems: 'center', padding: [0, 10], cornerRadius: 8, stroke: { thickness: 1, fill: solid(T.field) } }, o || {}));
const amtIn = (U, T, v, ph) => (x) => { const b = cellBox(U, T, x, { justifyContent: 'end' }); money(U, T, b, v, { fw: ph ? 400 : 600, c: ph ? T.faint : T.ink }); };
const selIn = (U, T, v, ph) => (x) => { const b = cellBox(U, T, x); U.tx(b, v, { fontSize: 13, width: 'fill_container', fill: solid(ph ? T.faint : T.ink) }); U.icon(b, 'chevron-down', 16, T.sub); };
const dash = (U, T) => (x) => U.tx(x, '—', { fill: solid(T.faint) });

const AUTO = '自动付款'; const PAID = '之前已付';
const ROWS = [
  ['12月份房租', '房租', '国际站事业部', '房东', '2,000.00', '2,000.00', AUTO, '对公账户 A'],
  ['12月份房租', '房租', '制造网事业部', '房东', '800.00', '800.00', AUTO, '对公账户 A'],
  ['12月份水电费', '水电', '国际站事业部', '物业', '463.20', '518.60', AUTO, '对公账户 A'],
  ['国际站平台费', '平台费', '国际站事业部', '国际站平台', '3,000.00', '3,000.00', PAID],
  ['制造网月租', '平台费', '制造网事业部', '制造网平台', '2,500.00', '2,500.00', PAID],
  ['直通车推广费', '营销费', '国际站事业部', '国际站平台', '6,000.00', '6,500.00', AUTO, '平台账户 B'],
  ['CRM 使用费', 'CRM 系统', '公共', 'CRM 服务商', '1,800.00', '1,800.00', PAID],
];

function monthly(T, name, reg) {
  const { main } = fshell(T, 1440, 1080, name, [['工作台', 0], ['费用管理', 0], ['月度费用', 1]], '费用管理');
  const U = more(T); const { box, card, tx, btn, primaryBtn } = U;
  const h = Row(U, main); H20(U, T, h, '月度费用');
  const m = box(h, { width: 150 }); sel(U, T, m, '2026-12', { ic: 'calendar' }); box(h, { width: 'fill_container' });
  primaryBtn(h, reg ? '提交 6 项' : '提交 7 项');
  const s = card(main, { width: 'fill_container', layout: 'vertical', gap: 0, padding: [18, 24] });
  equation(U, T, s, reg ? [['自动付款 CNY', '7,818.60'], '+', [PAID, '7,300.00'], '+', ['稍后付', '0.00'], '=', ['本次登记', '15,118.60', null, 1]] : [['自动付款 CNY', '9,818.60'], '+', [PAID, '7,300.00'], '+', ['稍后付', '0.00'], '=', ['本次登记', '17,118.60', null, 1]]);
  const c = card(main, { width: 'fill_container', layout: 'vertical', gap: 12, padding: [16, 16] });
  const bar = Row(U, c); sec(U, T, bar, '固定费用', '按 11 月带出'); tx(bar, '付款日期', { fontSize: 13, fill: solid(T.sub) }); const d = box(bar, { width: 150 }); sel(U, T, d, '2026-12-31', { ic: 'calendar' }); btn(bar, '添加一行', 'plus', { h: 40 });
  const cols = [{ t: '', w: 16 }, { t: '费用 · 类别', w: 'fill_container' }, { t: '事业部', w: 110 }, { t: '收款方', w: 100 }, { t: '11 月 CNY', w: 84, r: 1 }, { t: '12 月 CNY', w: 120, r: 1 }, { t: '付款', w: 124 }, { t: '付款账户', w: 150 }, { t: '', w: 18 }];
  table(U, T, c, cols, ROWS.map((r, i) => {
    const done = reg && i === 0; const f = done ? { c: T.faint } : {};
    return { cells: [(x) => U.check(x, !done), done ? two(U, T, r[0], (v) => { const k = box(v, { layout: 'horizontal', gap: 6, alignItems: 'center' }); U.label(k, '已登记', T.st.neu); doc(U, T, k, 'FE20261215003', 12); }, { fw: 600, c: T.sub }) : two(U, T, r[0], r[1], { fw: 600 }), (x) => tx(x, r[2], { fill: solid(done ? T.faint : T.ink) }), (x) => tx(x, r[3], { fill: solid(done ? T.faint : T.ink) }), (x) => money(U, T, x, r[4], { c: done ? T.faint : T.sub }), amtIn(U, T, r[5], done), selIn(U, T, r[6], done), r[7] ? selIn(U, T, r[7], done) : dash(U, T), (x) => U.icon(x, 'pencil', 16, T.sub)] };
  }), { h: 60 });
  const o = card(main, { width: 'fill_container', layout: 'vertical', gap: 4, padding: [16, 20] });
  tx(o, '不在这里登记', { fontSize: 14, fontWeight: 600, fill: solid(T.ink) });
  for (const [k, t, v, a] of [['人员工资', '由工资表结薪生成', '', '工资管理'], ['其他支出', '12 月已登记 12 笔', '1,680.00', '查看'], ['按月分摊', '域名与证书年费，每月自动计入', '100.00', '查看']]) {
    const r = Row(U, o, { height: 34 }); tx(r, k, { width: 90, fill: solid(T.ink) }); tx(r, t, { fontSize: 13, fill: solid(T.sub), width: 'fill_container' }); if (v) money(U, T, r, v); const w = box(r, { width: 70, layout: 'horizontal', justifyContent: 'end' }); act(U, T, a)(w);
  }
}

function confirm(T, name) {
  const U = more(T); const { box, tx, btn, primaryBtn } = U; const root = scrim(T, name, 820, 620);
  const { b, f } = U.modal(root, '提交 2026-12 月度费用', 600, '生成 7 张费用单，发生日期 2026-12-31');
  equation(U, T, b, [['自动付款 CNY', '9,818.60'], '+', [PAID, '7,300.00'], '=', ['计入 12 月成本', '17,118.60', null, 1]]);
  const w = box(b, { width: 'fill_container', layout: 'vertical', gap: 10, padding: [14, 16], cornerRadius: 8, fill: solid(T.tonal) });
  tx(w, '将登记 3 笔付款 · 2026-12-31', { fontSize: 13, fontWeight: 600, fill: solid(T.ink) });
  for (const [p, a, v] of [['房东 · 2 项', '对公账户 A', '2,800.00'], ['物业', '对公账户 A', '518.60'], ['国际站平台', '平台账户 B', '6,500.00']]) { const r = Row(U, w); tx(r, p, { width: 150, fill: solid(T.ink) }); tx(r, a, { fontSize: 13, fill: solid(T.sub), width: 'fill_container' }); money(U, T, r, v, { fw: 600 }); btn(r, '传截图', 'upload', { h: 30, fs: 12 }); }
  tx(b, '截图可以以后在付款单里补传。', { fontSize: 13, fill: solid(T.sub) });
  box(f, { width: 'fill_container' }); btn(f, '返回修改'); primaryBtn(f, '确认提交');
}

function result(T, name) {
  const U = more(T); const { box, tx, btn, primaryBtn } = U; const root = scrim(T, name, 820, 700);
  const { b, f } = U.modal(root, '2026-12 月度费用已登记', 600, '7 张费用单 · 3 张付款单 · CNY 17,118.60');
  const list = (title, rows) => { tx(b, title, { fontSize: 13, fontWeight: 600, fill: solid(T.ink) }); const w = box(b, { width: 'fill_container', layout: 'vertical', gap: 8, padding: [12, 16], cornerRadius: 8, fill: solid(T.tonal) }); for (const [n, t, v, l] of rows) { const r = Row(U, w); const k = box(r, { width: 130 }); doc(U, T, k, n, 13); tx(r, t, { fontSize: 13, fill: solid(T.ink) }); if (l) U.label(r, l, T.st.warn); box(r, { width: 'fill_container' }); money(U, T, r, v, { fs: 13, fw: 600 }); } };
  list('费用单', [['FE20261231001', '12月份房租 · 国际站', '2,000.00'], ['FE20261231002', '12月份房租 · 制造网', '800.00'], ['FE20261231003', '12月份水电费', '518.60'], ['FE20261231004', '国际站平台费', '3,000.00'], ['FE20261231005', '制造网月租', '2,500.00'], ['FE20261231006', '直通车推广费', '6,500.00'], ['FE20261231007', 'CRM 使用费', '1,800.00']]);
  list('付款单', [['PY20261231001', '房东', '2,800.00', '未传截图'], ['PY20261231002', '物业', '518.60', '未传截图'], ['PY20261231003', '国际站平台', '6,500.00']]);
  box(f, { width: 'fill_container' }); btn(f, '关闭'); primaryBtn(f, '查看经营统计');
}

function create(T, name) {
  const U = more(T); const { box, tx, btn, primaryBtn } = U; const root = scrim(T, name, 900, 740);
  const { b, f } = U.modal(root, '新建费用单', 720);
  const S = (r, l, v, o, q) => sel(U, T, fieldCol(U, T, r, 'fill_container', l, q === undefined ? 1 : q), v, o); const F = (r, l, v, o, q) => U.field(fieldCol(U, T, r, 'fill_container', l, q === undefined ? 1 : q), 'fill_container', '', v, o);
  const a = Row(U, b); F(a, '名称', '制造网月租'); S(a, '费用类别', '平台费');
  const c = Row(U, b); S(c, '发生日期', '2026-12-31', { ic: 'calendar' }); S(c, '所属事业部', '制造网事业部');
  const d = Row(U, b); F(d, '金额 CNY', '2,500.00'); F(d, '分摊月数', '1');
  const e = Row(U, b); F(e, '收款方', '制造网平台'); box(e, { width: 'fill_container', height: 1 });
  const g = fieldCol(U, T, b, 'fill_container', '付款方式', 1); segBar(U, T, g, ['公司对公', '员工垫付', '私对私', '账户扣款', PAID], PAID, 32);
  note(U, T, b, 'info', '只计入成本，不生成应付和付款单。新缴的年费请选实际付款方式，并填分摊月数。', T.st.info);
  box(f, { width: 'fill_container' }); btn(f, '取消'); primaryBtn(f, '保存');
}

function detail(T, name) {
  const { main } = fshell(T, 1440, 900, name, [['工作台', 0], ['费用管理', 0], ['FE20261231005', 1]], '费用管理');
  const U = more(T); const { box, tx, btn } = U;
  const h = Row(U, main); const v = box(h, { width: 'fill_container', layout: 'vertical', gap: 4 }); const t = box(v, { layout: 'horizontal', gap: 8, alignItems: 'center' }); H20(U, T, t, 'FE20261231005'); stp(U, T, '有效')(t); tx(v, '制造网平台 · 来源单号 — · 陈静 · 2026-12-31 17:20 创建', { fontSize: 13, fill: solid(T.sub) }); btn(h, '修改', 'pencil'); btn(h, '作废', 'ban');
  const g = Row(U, main, { gap: 16, alignItems: 'start' }); const l = box(g, { width: 'fill_container', layout: 'vertical', gap: 16 }); const r = box(g, { width: 340, layout: 'vertical', gap: 16 });
  const c = sect(U, T, l, '基本信息');
  for (const line of [[['名称', '制造网月租'], ['类别', '平台费'], ['发生日期', '2026-12-31']], [['所属事业部', '制造网事业部'], ['收款方', '制造网平台'], ['付款方式', PAID]], [['金额', 'CNY 2,500.00'], ['', ''], ['', '']]]) { const x = Row(U, c, { gap: 16 }); for (const [k, w] of line) { const q = box(x, { width: 'fill_container', layout: 'vertical', gap: 4 }); if (k) { tx(q, k, { fontSize: 13, fill: solid(T.sub) }); tx(q, w, { fontWeight: 600, fontFamily: /\d/.test(w) ? NUM : CN, fill: solid(T.ink) }); } } }
  const m = sect(U, T, l, '明细', { gap: 8 }); tx(m, '公司费用，不分摊到订单', { fontSize: 13, fill: solid(T.sub) });
  files(U, T, l, []);
  logs(U, T, r, [['登记：CNY 2,500.00，之前已付，收款方 制造网平台（2026-12 月度费用）', '陈静 · 12-31 17:20']]);
}

function list(T, name) {
  const { main } = fshell(T, 1440, 900, name, [['工作台', 0], ['费用管理', 1]], '费用管理');
  const U = more(T); const { box, card, tx, btn, primaryBtn } = U;
  const h = Row(U, main); H20(U, T, h, '费用单'); box(h, { width: 'fill_container' }); btn(h, '月度费用', 'calendar-check'); primaryBtn(h, '新建费用单', 'plus');
  search(U, T, main, [['fill_container', '名称', '全部', { ph: 1 }], [200, '类别', '全部', { sel: 1 }], [200, '付款方式', '全部', { sel: 1 }], [230, '日期', '2026-12', {}]]);
  const c = card(main, { width: 'fill_container', layout: 'vertical', gap: 12, padding: [16, 16] }); colBtn(U, T, c, '共 7 条 · 本月合计 CNY 17,118.60');
  const cols = [{ t: '编号 · 发生日期', w: 150 }, { t: '名称 · 类别', w: 'fill_container' }, { t: '事业部', w: 120 }, { t: '收款方', w: 120 }, { t: '金额 CNY', w: 100, r: 1 }, { t: '付款', w: 130 }, { t: '更新', w: 110 }, { t: '', w: 40, r: 1 }];
  const st = [['公司对公', '已付清'], ['公司对公', '已付清'], ['公司对公', '已付清'], [PAID, ''], [PAID, ''], ['账户扣款', '已付清'], [PAID, '']];
  table(U, T, c, cols, ROWS.map((r, i) => ({ cells: [two(U, T, (v) => doc(U, T, v, 'FE2026123100' + (i + 1), 13), '2026-12-31', { num: 1 }), two(U, T, r[0], r[1], { fw: 600 }), r[2], r[3], bold(U, T, r[5]), two(U, T, st[i][0], st[i][1]), two(U, T, '陈静', '12-31 17:20'), act(U, T, '查看')] })).reverse(), { h: 60 });
  pager(U, T, c, '第 1–7 条，共 7 条');
}

monthly(LIGHT, 'M1 月度费用');
monthly(DARK, 'M1d 月度费用');
monthly(LIGHT, 'M2 有已登记项', 1);
confirm(LIGHT, 'M3 提交确认');
result(LIGHT, 'M4 提交结果');
create(LIGHT, 'M5 新建费用单');
detail(LIGHT, 'M6 费用单详情');
list(LIGHT, 'M7 费用单列表');
