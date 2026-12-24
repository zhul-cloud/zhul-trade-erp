// 汇兑差异与成本调整确认原型（OpenSpec fx-difference-confirm）。
// build.py 把 30-业务凭证/生成脚本-收付款 的 _kit.js、凭证原型.js（到出图前）与 37-资金账户 原型.js 的公共小件（到 A1 前）拼在本文件前面。
const doc = (U, T, p, t, fs) => U.tx(p, t, { fontFamily: NUM, fontSize: fs || 14, fontWeight: 600, fill: solid(LINK(T)) });
const signedC = (T, v) => (String(v).startsWith('−') ? T.st.err[0] : String(v).startsWith('+') ? T.st.ok[0] : T.ink);
const sg = (U, T, v, o) => (x) => money(U, T, x, v, Object.assign({ c: signedC(T, v), fw: 600 }, o || {}));
const two = (U, T, a, s, o) => (x) => { o = o || {}; const v = U.box(x, { layout: 'vertical', gap: 2, alignItems: o.r ? 'end' : 'start' }); if (typeof a === 'function') a(v); else U.tx(v, a, { fontSize: 14, fontFamily: o.num ? NUM : CN, fontWeight: o.fw || 400, fill: solid(o.c || T.ink) }); if (typeof s === 'function') s(v); else if (s) U.tx(v, s, { fontSize: 12, fontFamily: o.num ? NUM : CN, fill: solid(T.sub) }); };
const alertTx = (U, T, t, tone) => (v) => { const r = U.box(v, { layout: 'horizontal', gap: 4, alignItems: 'center' }); U.icon(r, 'triangle-alert', 12, tone[0]); U.tx(r, t, { fontSize: 12, fill: solid(tone[0]) }); };
const ST = { 待确认: 'warn', 已确认: 'ok', 已生效: 'ok', 已作废: 'neu', 已取消: 'neu', 有效: 'ok' };
const stp = (U, T, t) => (x) => U.label(x, t, T.st[ST[t]]);
const H20 = (U, T, p, t) => U.tx(p, t, { fontSize: 20, fontWeight: 600, fill: solid(T.ink) });
const pageTabs = (U, T, p, items) => { const r = U.box(p, { width: 'fill_container', layout: 'horizontal', gap: 24 }); for (const [t, n, on] of items) { const c = U.box(r, { layout: 'vertical', gap: 8 }); const h = U.box(c, { layout: 'horizontal', gap: 6, alignItems: 'center' }); U.tx(h, t, { fontSize: 14, fontWeight: on ? 600 : 400, fill: solid(on ? P : T.sub) }); if (n) { const b = U.box(h, { layout: 'horizontal', padding: [1, 7], cornerRadius: 9, fill: solid(T.st.warn[1]) }); U.tx(b, n, { fontSize: 12, fontFamily: NUM, fill: solid(T.st.warn[0]) }); } I(c, { type: 'frame', width: 'fill_container', height: 2, fill: solid(on ? P : T.page) }); } return r; };
// 搜索条件区：状态放在下拉里
const search = (U, T, p, items) => { const c = U.card(p, { width: 'fill_container', layout: 'horizontal', gap: 12, alignItems: 'center', padding: [16, 20] }); for (const [w, pre, v, o] of items) U.field(c, w, pre, v, o); U.box(c, { width: 1, height: 1 }); U.btn(c, '重置', null, { h: 40 }); const b = U.box(c, { layout: 'horizontal', gap: 6, alignItems: 'center', height: 40, padding: [0, 16], cornerRadius: 8, fill: solid(P) }); U.icon(b, 'search', 16, '#FFFFFF'); U.tx(b, '查询', { fontWeight: 600, fill: solid('#FFFFFF') }); return c; };
const colBtn = (U, T, p, n) => { const r = U.box(p, { width: 'fill_container', layout: 'horizontal', alignItems: 'center', gap: 12 }); U.tx(r, n, { fontSize: 13, fill: solid(T.sub), width: 'fill_container' }); U.btn(r, '列', 'columns-3', { h: 32, fs: 13 }); return r; };
const pager = (U, T, p, t) => { const r = U.box(p, { width: 'fill_container', layout: 'horizontal', justifyContent: 'end', alignItems: 'center', gap: 12, padding: [4, 4] }); U.tx(r, t, { fontSize: 13, fill: solid(T.sub) }); const b = U.box(r, { width: 32, height: 32, cornerRadius: 8, layout: 'horizontal', justifyContent: 'center', alignItems: 'center', stroke: { thickness: 1, fill: solid(P) } }); U.tx(b, '1', { fontSize: 13, fontFamily: NUM, fill: solid(P) }); U.tx(r, '20 条 / 页', { fontSize: 13, fill: solid(T.sub) }); };
const equation = (U, T, p, parts) => { const e = U.box(p, { width: 'fill_container', layout: 'horizontal', alignItems: 'center', gap: 16 }); for (const x of parts) { if (typeof x === 'string') { U.tx(e, x, { fontSize: 20, fill: solid(T.faint) }); continue; } const b = U.box(e, { width: 'fill_container', layout: 'vertical', gap: 4 }); U.tx(b, x[0], { fontSize: 13, fill: solid(T.sub) }); U.tx(b, x[1], { fontSize: x[3] ? 24 : 20, fontWeight: 600, fontFamily: NUM, fill: solid(x[2] || T.ink) }); } return e; };
const facts = (U, T, p, list) => { const r = U.box(p, { width: 'fill_container', layout: 'horizontal', gap: 12, padding: [12, 16], cornerRadius: 8, fill: solid(T.tonal) }); for (const [k, v, c] of list) { const b = U.box(r, { width: 'fill_container', layout: 'vertical', gap: 2 }); U.tx(b, k, { fontSize: 12, fill: solid(T.sub) }); U.tx(b, v, { fontSize: 14, fontWeight: 600, fontFamily: NUM, fill: solid(c || T.ink) }); } return r; };
const sect = (U, T, p, t, o) => { const c = U.card(p, Object.assign({ width: 'fill_container', layout: 'vertical', gap: 16, padding: [20, 20] }, o || {})); U.tx(c, t, { fontSize: 16, fontWeight: 600, fill: solid(T.ink) }); return c; };
const banner = (U, T, p, tone, title, text) => { const b = U.box(p, { width: 'fill_container', layout: 'horizontal', gap: 12, alignItems: 'start', padding: [14, 16], cornerRadius: 8, fill: solid(tone[1]) }); U.icon(b, 'triangle-alert', 18, tone[0]); const v = U.box(b, { width: 'fill_container', layout: 'vertical', gap: 4 }); U.tx(v, title, { fontSize: 14, fontWeight: 600, fill: solid(T.ink) }); U.tx(v, text, { fontSize: 13, fill: solid(T.body), width: 'fill_container', textGrowth: 'fixed-width', lineHeight: 1.5 }); return b; };
const related = (U, T, p, rows) => { const c = sect(U, T, p, '关联单据', { gap: 12 }); for (const [k, n, s] of rows) { const r = U.box(c, { width: 'fill_container', layout: 'horizontal', gap: 8, alignItems: 'center', padding: [10, 12], cornerRadius: 8, fill: solid(T.tonal) }); const v = U.box(r, { width: 'fill_container', layout: 'vertical', gap: 2 }); U.tx(v, k, { fontSize: 12, fill: solid(T.sub) }); doc(U, T, v, n, 13); if (s) stp(U, T, s)(r); U.icon(r, 'chevron-right', 14, T.faint, false); } };
const logs = (U, T, p, rows) => { const c = sect(U, T, p, '操作日志', { gap: 14 }); for (const [a, b] of rows) { const v = U.box(c, { width: 'fill_container', layout: 'vertical', gap: 3 }); U.tx(v, a, { fontSize: 13, fill: solid(T.ink), width: 'fill_container', textGrowth: 'fixed-width', lineHeight: 1.5 }); U.tx(v, b, { fontSize: 12, fill: solid(T.faint) }); } };
const files = (U, T, p, names) => { const c = sect(U, T, p, '备注与附件', { gap: 12 }); const n = U.box(c, { width: 'fill_container', layout: 'horizontal', padding: [10, 12], cornerRadius: 8, fill: solid(T.tonal) }); U.tx(n, '添加备注', { fontSize: 13, fill: solid(T.sub), width: 'fill_container' }); U.icon(n, 'pencil', 14, T.sub); const r = U.box(c, { layout: 'horizontal', gap: 12 }); for (const f of names) { const b = U.box(r, { layout: 'horizontal', gap: 8, alignItems: 'center', height: 40, padding: [0, 12], cornerRadius: 8, stroke: { thickness: 1, fill: solid(T.field) } }); U.icon(b, 'file-text', 16, T.sub); U.tx(b, f, { fontSize: 13, fill: solid(T.ink) }); } U.btn(r, '上传附件', 'upload', { h: 40, fs: 13 }); };

// ———— H1 结汇管理 · 汇兑差异页签（数据取自 2026-12-23 生产核对）
function diffList(T, name) {
  const { main } = fshell(T, 1440, 960, name, [['工作台', 0], ['结汇管理', 1]], '结汇管理');
  const U = more(T); const { box, card, tx, primaryBtn, btn } = U;
  const h = box(main, { width: 'fill_container', layout: 'horizontal', alignItems: 'center', gap: 12 }); H20(U, T, h, '结汇管理'); box(h, { width: 'fill_container' }); primaryBtn(h, '登记结汇', 'plus');
  pageTabs(U, T, main, [['结汇单'], ['待结汇'], ['汇兑差异', '3', 1]]);
  search(U, T, main, [[250, '', '搜索单号或订单', { ph: 1, search: 1 }], [170, '状态', '全部 6', { sel: 1 }], [250, '日期', '2026-12-01 ~ 12-31'], ['fill_container', '事业部', '全部', { sel: 1 }]]);
  const c = card(main, { width: 'fill_container', layout: 'vertical', gap: 12, padding: [16, 16] });
  const bar = box(c, { width: 'fill_container', layout: 'horizontal', gap: 12, alignItems: 'center', padding: [8, 12], cornerRadius: 8, fill: solid(T.soft) });
  tx(bar, '已选 2 张', { fontSize: 13, fontWeight: 600, fill: solid(T.ink) }); tx(bar, '计入汇兑损益合计', { fontSize: 13, fill: solid(T.sub) }); money(U, T, bar, '+689.74', { fs: 13, fw: 600, c: T.st.ok[0] }); box(bar, { width: 'fill_container' }); btn(bar, '取消选择', null, { h: 32, fs: 13 }); const cb = box(bar, { layout: 'horizontal', alignItems: 'center', height: 32, padding: [0, 12], cornerRadius: 8, fill: solid(P) }); tx(cb, '确认 2 张', { fontSize: 13, fontWeight: 600, fill: solid('#FFFFFF') });
  const cols = [{ t: '', w: 20 }, { t: '差异单号 · 日期', w: 150 }, { t: '来源单号', w: 130 }, { t: '结汇 USD', w: 86, r: 1 }, { t: '实际入账 · 账面 CNY', w: 'fill_container', r: 1 }, { t: '计入汇兑损益 CNY', w: 122, r: 1 }, { t: '偏离', w: 84, r: 1 }, { t: '状态', w: 66 }, { t: '', w: 56 }];
  const row = (sel0, no, d, jh, bu, usd, inn, book, diff, dev, s, big) => ({ bg: sel0 === 1 ? T.head : T.card, cells: [
    (x) => { if (s === '待确认') U.check(x, sel0 === 1, big); }, two(U, T, (v) => doc(U, T, v, no), d), two(U, T, (v) => doc(U, T, v, jh), bu), (x) => money(U, T, x, usd), two(U, T, inn, book, { num: 1, r: 1 }), sg(U, T, diff),
    big ? two(U, T, (v) => money(U, T, v, dev, { fw: 600, c: T.st.err[0] }), alertTx(U, T, '偏离过大', T.st.err), { r: 1 }) : (x) => money(U, T, x, dev, { c: T.sub }), stp(U, T, s),
    (x) => { if (s === '待确认') tx(x, '确认', { fontSize: 14, fontWeight: 600, fill: solid(LINK(T)) }); }] });
  colBtn(U, T, c, '共 6 条');
  table(U, T, c, cols, [
    row(1, 'HD20261223006', '2026-12-16', 'JH20261223006', '阿里国际站', '8,400.00', '56,263.20', '56,005.32', '+257.88', '+0.46%', '待确认'),
    row(0, 'HD20261223005', '2026-12-14', 'JH20261223005', '阿里国际站', '2,178.79', '11,186.56', '14,526.64', '−3,340.08', '−22.99%', '待确认', 1),
    row(1, 'HD20261223003', '2026-12-23', 'JH20261223003', '阿里国际站', '11,896.95', '79,752.39', '79,320.53', '+431.86', '+0.54%', '待确认'),
    row(0, 'HD20261223002', '2026-12-16', 'JH20261223002', '阿里国际站', '4,326.20', '28,994.19', '28,844.07', '+150.12', '+0.52%', '已确认'),
    row(0, 'HD20261223001', '2026-12-14', 'JH20261223001', '阿里国际站', '9,458.86', '63,140.73', '63,065.06', '+75.67', '+0.12%', '已确认'),
    row(0, 'HD20261208002', '2026-12-08', 'JH20261208002', '中国制造网', '16,386.40', '109,189.13', '107,330.92', '+1,858.21', '+1.73%', '已确认'),
  ], { h: 62 });
  pager(U, T, c, '第 1–6 条，共 6 条');
}

// ———— H2 差异单详情 · 偏离过大
function diffDetail(T, name) {
  const { main } = fshell(T, 1440, 1110, name, [['工作台', 0], ['结汇管理', 0], ['HD20261223005', 1]], '结汇管理');
  const U = more(T); const { box, tx, primaryBtn, btn } = U;
  const h = box(main, { width: 'fill_container', layout: 'horizontal', alignItems: 'center', gap: 12 });
  const hv = box(h, { width: 'fill_container', layout: 'vertical', gap: 4 }); const t = box(hv, { layout: 'horizontal', gap: 8, alignItems: 'center' }); H20(U, T, t, 'HD20261223005'); stp(U, T, '待确认')(t);
  const by = box(hv, { layout: 'horizontal', gap: 6, alignItems: 'center' }); tx(by, '来源单号', { fontSize: 13, fill: solid(T.sub) }); doc(U, T, by, 'JH20261223005', 13); tx(by, '· 阿里国际站事业部 · 结汇日期 2026-12-14 · 2026-12-23 10:08 生成', { fontSize: 13, fill: solid(T.sub) });
  btn(h, '查看结汇单'); primaryBtn(h, '确认');
  banner(U, T, main, T.st.err, '结汇汇率比账面低 22.99%，先核对银行水单', '本次 5.134299，账面平均 6.667300。结汇单录错时，请作废结汇单重新登记，这张差异单会一起作废。');
  const g = box(main, { width: 'fill_container', layout: 'horizontal', gap: 16, alignItems: 'start' });
  const l = box(g, { width: 'fill_container', layout: 'vertical', gap: 16 }); const r = box(g, { width: 288, layout: 'vertical', gap: 16 });
  const a = sect(U, T, l, '差异金额 CNY');
  equation(U, T, a, [['实际入账', '11,186.56'], '−', ['账面人民币', '14,526.64'], '=', ['计入汇兑损益', '−3,340.08', T.st.err[0], 1]]);
  facts(U, T, a, [['汇率差额', '−3,340.08', T.st.err[0]], ['结汇手续费', '0.00'], ['结汇金额', 'USD 2,178.79'], ['结汇汇率 · 账面平均', '5.1343 · 6.6673']]);
  const m = sect(U, T, l, '收款单明细');
  const cols = [{ t: '收款单号', w: 130 }, { t: '订单 · 客户', w: 'fill_container' }, { t: '分摊 USD', w: 76, r: 1 }, { t: '记账汇率', w: 72, r: 1 }, { t: '实际 · 账面 CNY', w: 112, r: 1 }, { t: '差额 CNY', w: 86, r: 1 }];
  const row = (sk, so, cu, usd, inn, book, d) => ({ cells: [(x) => doc(U, T, x, sk, 13), two(U, T, (v) => doc(U, T, v, so, 13), cu), (x) => money(U, T, x, usd), (x) => money(U, T, x, '6.667300', { c: T.sub }), two(U, T, inn, book, { num: 1, r: 1 }), sg(U, T, d)] });
  table(U, T, m, cols, [row('SK20261216006', 'SO20261216005', '客户 A', '1,598.25', '8,205.89', '10,656.01', '−2,450.12'), row('SK20261216007', 'SO20261216006', '客户 B', '166.84', '856.61', '1,112.37', '−255.76'), row('SK20261217001', 'SO20261216001', '客户 C', '413.70', '2,124.06', '2,758.26', '−634.20'),
    { bg: T.head, cells: [(x) => tx(x, '合计', { fontWeight: 600, fill: solid(T.ink) }), '', (x) => money(U, T, x, '2,178.79', { fw: 600 }), '', two(U, T, '11,186.56', '14,526.64', { num: 1, r: 1, fw: 600 }), sg(U, T, '−3,340.08')] }], { h: 60 });
  tx(m, '这些差额不影响订单的收入、成本和毛利。', { fontSize: 13, fill: solid(T.sub) });
  files(U, T, l, ['结汇水单 12-14.pdf']);
  related(U, T, r, [['结汇单', 'JH20261223005', '有效'], ['收款单', 'SK20261216006', '有效'], ['收款单', 'SK20261216007', '有效'], ['收款单', 'SK20261217001', '有效']]);
  logs(U, T, r, [['生成汇兑差异：计入 −3,340.08，偏离 −22.99%', '系统 · 12-23 10:08']]);
}

// ———— H3 确认弹窗 · 偏离过大要写原因
function confirmDiff(T, name) {
  const U = more(T); const { box, tx, btn, primaryBtn } = U;
  const root = scrim(T, name, 860, 640);
  const { b, f } = U.modal(root, '确认汇兑差异', 560, 'HD20261223005 · 来自 JH20261223005');
  equation(U, T, b, [['实际入账 CNY', '11,186.56'], '−', ['账面人民币 CNY', '14,526.64'], '=', ['计入汇兑损益', '−3,340.08', T.st.err[0]]]);
  banner(U, T, b, T.st.err, '汇率偏离 −22.99%，达到 2% 上限', '请先对照银行水单。录错时不要确认，改为作废结汇单重新登记。');
  const c = fieldCol(U, T, b, 'fill_container', '偏离原因', 1); U.area(c, '', { ph: '例如：银行按协议汇率结算，已核对水单', count: '0 / 200', err: '汇率偏离过大，请填写原因' });
  tx(b, '确认后计入 2026-12 的汇兑损益，不影响订单毛利。', { fontSize: 13, fill: solid(T.sub) });
  box(f, { width: 'fill_container' }); btn(f, '取消'); primaryBtn(f, '确认差异');
}

// ———— H4 登记结汇 · 保存前的差异预览与偏离提示
function fxWarn(T, name) {
  const U = more(T); const { box, icon, tx, btn } = U;
  const root = scrim(T, name, 900, 900);
  const { b, f } = U.modal(root, '登记结汇', 680);
  const r = box(b, { width: 'fill_container', layout: 'horizontal', gap: 12, alignItems: 'end' });
  sel(U, T, fieldCol(U, T, r, 'fill_container', '转出账户', 1), '阿里巴巴', { right: 'USD' }); const mid = box(r, { width: 32, height: 40, layout: 'horizontal', justifyContent: 'center', alignItems: 'center' }); icon(mid, 'arrow-right', 18, T.faint, false); sel(U, T, fieldCol(U, T, r, 'fill_container', '入账账户', 1), '兴业个人卡', { right: 'CNY' });
  const r1 = box(b, { width: 'fill_container', layout: 'horizontal', gap: 12 }); sel(U, T, fieldCol(U, T, r1, 'fill_container', '所属事业部', 1), '阿里国际站事业部'); sel(U, T, fieldCol(U, T, r1, 200, '结汇日期', 1), '2026-12-14', { ic: 'calendar' });
  const r2 = box(b, { width: 'fill_container', layout: 'horizontal', gap: 12 });
  U.field(fieldCol(U, T, r2, 'fill_container', '结汇金额', 1), 'fill_container', 'USD', '2,178.79'); U.field(fieldCol(U, T, r2, 'fill_container', '手续费'), 'fill_container', 'USD', '0.00'); U.field(fieldCol(U, T, r2, 'fill_container', '结汇汇率', 1), 'fill_container', '', '5.134299');
  U.field(fieldCol(U, T, b, 'fill_container', '实际入账人民币', 1), 'fill_container', 'CNY', '11,186.56');
  facts(U, T, b, [['分摊到', '3 笔收款单'], ['账面平均汇率', '6.667300'], ['账面人民币', '14,526.64'], ['预计汇兑损益', '−3,340.08', T.st.err[0]]]);
  banner(U, T, b, T.st.err, '结汇汇率比账面低 22.99%', '请核对结汇金额和实际入账人民币是否与银行水单一致。');
  const k = box(b, { layout: 'horizontal', gap: 8, alignItems: 'center' }); U.check(k, false); tx(k, '已核对银行水单，金额和汇率无误', { fontSize: 14, fill: solid(T.ink) });
  box(f, { width: 'fill_container' }); btn(f, '取消'); U.disabledBtn(f, '保存');
}

// ———— K1 成本调整列表 · 新增状态
function adjustList(T, name) {
  const { main } = fshell(T, 1440, 860, name, [['工作台', 0], ['成本调整', 1]], '成本调整');
  const U = more(T); const { box, card, tx, btn } = U;
  const h = box(main, { width: 'fill_container', layout: 'horizontal', alignItems: 'center', gap: 12 }); H20(U, T, h, '成本调整'); tx(h, '合计达到 500 元，或单位成本变化达到 5% 且合计满 100 元时，需要确认', { fontSize: 13, fill: solid(T.sub) }); box(h, { width: 'fill_container' }); btn(h, '导出', 'download');
  search(U, T, main, [[240, '', '搜索单号、型号或批次', { ph: 1, search: 1 }], [170, '状态', '全部 4', { sel: 1 }], [170, '月份', '全部', { sel: 1 }], ['fill_container', '触发原因', '全部', { sel: 1 }]]);
  const e = card(main, { width: 'fill_container', layout: 'horizontal', gap: 24, alignItems: 'center', padding: [18, 24] });
  equation(U, T, box(e, { width: 'fill_container', layout: 'horizontal' }), [['已生效 · 在库', '+320.75', T.st.ok[0]], '+', ['销售成本', '0.00'], '+', ['其他出库', '0.00'], '=', ['合计 CNY', '+320.75', T.st.ok[0]]]);
  I(e, { type: 'frame', width: 1, height: 44, fill: solid(T.line) }); const w = box(e, { width: 170, layout: 'vertical', gap: 4 }); tx(w, '待确认 1 张，未计入', { fontSize: 13, fill: solid(T.sub) }); tx(w, '−592.10', { fontSize: 20, fontWeight: 600, fontFamily: NUM, fill: solid(T.st.err[0]) });
  const c = card(main, { width: 'fill_container', layout: 'vertical', gap: 12, padding: [16, 16] }); colBtn(U, T, c, '共 4 条');
  const cols = [{ t: '调整单号 · 日期', w: 160 }, { t: '状态', w: 72 }, { t: '来源单号 · 原因', w: 160 }, { t: '首个型号 · 批次', w: 'fill_container' }, { t: '单位成本变化', w: 110, r: 1 }, { t: '调整合计 CNY', w: 130, r: 1 }, { t: '', w: 56 }];
  const row = (no, d, s, src, why, mo, n, pct, amt, sp, big) => ({ cells: [two(U, T, (v) => doc(U, T, v, no), d), stp(U, T, s), src ? two(U, T, (v) => doc(U, T, v, src), why) : two(U, T, '—', why), two(U, T, mo, n), (x) => money(U, T, x, pct, { c: big ? T.st.warn[0] : T.sub, fw: big ? 600 : 400 }), two(U, T, (v) => sg(U, T, amt)(v), sp, { r: 1 }), (x) => { if (s === '待确认') tx(x, '确认', { fontWeight: 600, fill: solid(LINK(T)) }); }] });
  table(U, T, c, cols, [row('CA20261208001', '2026-12-08', '已生效', '来源单号 1', '采购订单费用', '示例型号 D', '1 个批次', '0.41%', '+2.75', '在库 +2.75'), row('CA20261207002', '待确认后定', '待确认', '来源单号 2', '采购订单费用', '示例型号 A', '3 个批次', '8.65%', '−592.10', '在库 −592.10', 1), row('CA20261207001', '2026-12-07', '已生效', '来源单号 2', '采购订单费用', '示例型号 A', '3 个批次', '4.52%', '+296.05', '在库 +296.05'), row('CA20261121001', '2026-11-21', '已生效', '', '成本口径升级', '示例型号 C', '3 个批次', '15.38%', '+21.95', '在库 +21.95')], { h: 62 });
  pager(U, T, c, '第 1–4 条，共 4 条');
}

// ———— K2 成本调整详情 · 待确认
function adjustDetail(T, name) {
  const { main } = fshell(T, 1440, 960, name, [['工作台', 0], ['成本调整', 0], ['CA20261207002', 1]], '成本调整');
  const U = more(T); const { box, tx, primaryBtn } = U;
  const h = box(main, { width: 'fill_container', layout: 'horizontal', alignItems: 'center', gap: 12 });
  const hv = box(h, { width: 'fill_container', layout: 'vertical', gap: 4 }); const t = box(hv, { layout: 'horizontal', gap: 8, alignItems: 'center' }); H20(U, T, t, 'CA20261207002'); stp(U, T, '待确认')(t);
  const by = box(hv, { layout: 'horizontal', gap: 6 }); tx(by, '采购订单费用 · 来源单号', { fontSize: 13, fill: solid(T.sub) }); doc(U, T, by, '来源单号 2', 13); tx(by, '· 系统 · 2026-12-07 生成', { fontSize: 13, fill: solid(T.sub) });
  primaryBtn(h, '确认');
  banner(U, T, main, T.st.warn, '合计达到 500 元上限，单位成本变化 8.65%，也达到 5% 上限', '确认前，库存金额和销售成本仍按原单位成本计算。数字不对时请改正来源单据，这张单会自动更新或取消。');
  const g = box(main, { width: 'fill_container', layout: 'horizontal', gap: 16, alignItems: 'start' });
  const l = box(g, { width: 'fill_container', layout: 'vertical', gap: 16 }); const r = box(g, { width: 288, layout: 'vertical', gap: 16 });
  const a = sect(U, T, l, '调整金额 CNY'); equation(U, T, a, [['在库', '−592.10', T.st.err[0]], '+', ['销售成本', '0.00'], '+', ['其他出库', '0.00'], '=', ['合计', '−592.10', T.st.err[0], 1]]);
  const m = sect(U, T, l, '批次明细');
  const cols = [{ t: '型号 · 批次', w: 'fill_container' }, { t: '单位成本 新 · 原', w: 130, r: 1 }, { t: '变化', w: 80, r: 1 }, { t: '在库数量', w: 76, r: 1, num: 1 }, { t: '调整金额 CNY', w: 120, r: 1 }];
  const row = (mo, ba, n, o, p, q, d, big) => ({ cells: [two(U, T, mo, ba, { fw: 600 }), two(U, T, n, o, { num: 1, r: 1 }), (x) => money(U, T, x, p, { c: big ? T.st.warn[0] : T.sub, fw: big ? 600 : 400 }), q, sg(U, T, d)] });
  table(U, T, m, cols, [row('示例型号 A', '批次 1', '528.00', '578.00', '−8.65%', '6', '−300.00', 1), row('示例型号 B', '批次 2', '1,120.00', '1,170.00', '−4.27%', '4', '−200.00'), row('示例型号 C', '批次 3', '1,407.90', '1,500.00', '−6.14%', '1', '−92.10', 1)], { h: 60 });
  tx(m, '示例数据：批次拆分为演示，合计取自生产。', { fontSize: 12, fill: solid(T.faint) });
  files(U, T, l, []);
  related(U, T, r, [['采购订单', '来源单号 2']]);
  logs(U, T, r, [['生成：采购订单费用，3 个批次，达到上限待确认', '系统 · 2026-12-07']]);
}

diffList(LIGHT, 'H1 汇兑差异');
diffDetail(LIGHT, 'H2 差异详情');
diffDetail(DARK, 'H2d 差异详情');
confirmDiff(LIGHT, 'H3 确认');
fxWarn(LIGHT, 'H4 登记结汇');
adjustList(LIGHT, 'K1 成本调整');
adjustDetail(LIGHT, 'K2 成本调整详情');
