// 订单利润与资金归属原型（OpenSpec order-profit-detail）。客户、业务员、单号、金额、账户全部是虚构示例。
// build.py 把公共组件（_kit.js、凭证原型.js、37-资金账户、40-汇兑差异 的公共小件）拼在本文件前面。
const Row = (U, p, o) => U.box(p, Object.assign({ width: 'fill_container', layout: 'horizontal', gap: 12, alignItems: 'center' }, o || {}));
const act = (U, T, t) => (x) => U.tx(x, t, { fontSize: 14, fontWeight: 600, fill: solid(LINK(T)) });
const m = (U, T, v, o) => (x) => money(U, T, x, v, o);
const lk = (U, T, t) => (x) => doc(U, T, x, t, 13);
const gap8 = (U) => (x) => U.box(x, { width: 1, height: 1 });
const FINAL = '最终'; const EST = '暂估';
const stat = (U, T, p, s) => U.label(p, s, s === FINAL ? T.st.ok : T.st.warn);
const soSearch = (U, T, p, w) => { const f = U.box(p, { width: w, height: 36, layout: 'horizontal', gap: 8, alignItems: 'center', padding: [0, 12], cornerRadius: 8, fill: solid(T.card), stroke: { thickness: 1, fill: solid(T.field) } }); U.icon(f, 'search', 16, T.faint); U.tx(f, '输入销售单号，查一单利润', { fontSize: 14, fill: solid(T.faint), width: 'fill_container' }); };

// 一步计算：标题、右侧合计，下面是来源表格
function step(U, T, p, title, total, right) {
  const c = U.card(p, { width: 'fill_container', layout: 'vertical', gap: 12, padding: [18, 20, 14, 20] });
  const h = Row(U, c); U.tx(h, title, { fontSize: 16, fontWeight: 600, fill: solid(T.ink), width: 'fill_container' });
  if (right) right(h); money(U, T, h, total, { fs: 16, fw: 600, c: signedC(T, total) });
  return c;
}

// ———— P1 / P2 订单利润
function profit(T, name, est) {
  const { main } = fshell(T, 1440, est ? 1290 : 1230, name, [['工作台', 0], ['利润统计', 0], ['SO20261205003 利润', 1]], '利润统计');
  const U = more(T); const { box, tx, btn, card, icon } = U;
  const h = Row(U, main); const v = box(h, { width: 'fill_container', layout: 'vertical', gap: 4 });
  const t = box(v, { layout: 'horizontal', gap: 8, alignItems: 'center' }); H20(U, T, t, 'SO20261205003'); stat(U, T, t, est ? EST : FINAL);
  tx(v, 'Nordic Automation Ltd · 业务员 张三 · 销售日期 2026-12-05 · USD 3,250.00', { fontSize: 13, fill: solid(T.sub) });
  soSearch(U, T, h, 240); btn(h, '查看订单');

  const s = card(main, { width: 'fill_container', layout: 'vertical', gap: 16, padding: [18, 24] });
  equation(U, T, s, est
    ? [['收入 CNY', '21,287.50'], '−', ['实际成本', '16,943.50'], '=', ['毛利', '4,344.00'], '+', ['汇兑差异', '+288.60', T.st.ok[0]], '=', ['暂估利润', '4,632.60', null, 1]]
    : [['收入 CNY', '21,287.50'], '−', ['实际成本', '16,943.50'], '=', ['毛利', '4,344.00'], '+', ['汇兑差异', '+482.35', T.st.ok[0]], '=', ['最终利润', '4,826.35', null, 1]]);
  facts(U, T, s, est
    ? [['毛利率', '20.41%'], ['暂估利润率', '21.47%'], ['收款', 'USD 3,250.00 已收齐'], ['已结汇', 'USD 1,950.00 / 3,200.00', T.st.warn[0]]]
    : [['毛利率', '20.41%'], ['最终利润率', '22.17%'], ['收款', 'USD 3,250.00 已收齐'], ['已结汇', 'USD 3,200.00 / 3,200.00']]);
  if (est) {
    const w = Row(U, main, { padding: [12, 16], cornerRadius: 8, fill: solid(T.st.warn[1]), gap: 10 }); icon(w, 'triangle-alert', 16, T.st.warn[0]);
    tx(w, '还差 2 项才是最终结果：USD 1,250.00 还没结汇 · 国际运费还没对账', { fill: solid(T.ink), width: 'fill_container' });
  }

  const a = step(U, T, main, '收入', '21,287.50');
  table(U, T, a, [{ t: '收款单号', w: 150 }, { t: '日期 · 收款方式', w: 'fill_container' }, { t: '客户付款 USD', w: 140, r: 1 }, { t: '下单汇率', w: 130, r: 1 }, { t: '收入 CNY', w: 150, r: 1 }], [
    { cells: [lk(U, T, 'SK20261206001'), '12-06 · 信用保障', m(U, T, '2,000.00'), m(U, T, '6.550000', { c: T.sub }), m(U, T, '13,100.00', { fw: 600 })] },
    { cells: [lk(U, T, 'SK20261215002'), '12-15 · 银行转账', m(U, T, '1,250.00'), m(U, T, '6.550000', { c: T.sub }), m(U, T, '8,187.50', { fw: 600 })] }], { h: 48 });

  const c = step(U, T, main, '实际成本', '16,943.50', (x) => segBar(U, T, x, ['按成本项', '按型号'], '按成本项', 26));
  const cost = (k, src, note0, val) => ({ cells: [k, (x) => { for (const n of src) doc(U, T, x, n, 13); }, (x) => (Array.isArray(note0) ? U.label(x, note0[0], T.st.warn) : tx(x, note0, { fontSize: 13, fill: solid(T.sub) })), m(U, T, val, { fw: 600 })] });
  table(U, T, c, [{ t: '成本项', w: 150 }, { t: '来源单据', w: 330 }, { t: '说明', w: 'fill_container' }, { t: '金额 CNY', w: 150, r: 1 }], [
    cost('采购货款', ['PO20261206002', 'PO20261207001'], '9,800.00 + 5,460.00', '15,260.00'),
    cost('国内运费', ['KD20261209003'], '供应商发到仓库', '86.00'),
    cost('国际运费', ['CY20261212001'], est ? ['还没对账'] : '已对账', '1,120.00'),
    cost('费用单', ['FE20261212004'], '出口报关费', '150.00'),
    cost('收款手续费', ['SK20261206001'], '平台扣 USD 50.00 × 6.550000', '327.50')], { h: 48 });

  const f = step(U, T, main, '汇兑差异', est ? '+288.60' : '+482.35');
  const cols = [{ t: '收款单号', w: 130 }, { t: '结汇单号 · 日期', w: 'fill_container' }, { t: '到账 USD', w: 90, r: 1 }, { t: '结汇汇率 · 下单汇率', w: 140, r: 1 }, { t: '实际换回 CNY', w: 110, r: 1 }, { t: '账面 CNY', w: 100, r: 1 }, { t: '差异 CNY', w: 90, r: 1 }, { t: '', w: 4 }, { t: '差异单', w: 150 }];
  const fx = (sk, jh, d, usd, r, act0, book, diff, hd) => ({ cells: [lk(U, T, sk), two(U, T, (x) => doc(U, T, x, jh, 13), d), m(U, T, usd), two(U, T, r, '6.550000', { num: 1, r: 1 }), m(U, T, act0), m(U, T, book, { c: T.sub }), sg(U, T, diff), gap8(U), two(U, T, (x) => doc(U, T, x, hd, 13), '已确认')] });
  const rows = [fx('SK20261206001', 'JH20261210001', '12-10', '1,950.00', '6.698000', '13,061.10', '12,772.50', '+288.60', 'HD20261210001')];
  if (est) rows.push({ cells: [lk(U, T, 'SK20261215002'), (x) => U.label(x, '还没结汇', T.st.warn), m(U, T, '1,250.00'), two(U, T, '—', '6.550000', { num: 1, r: 1, c: T.faint }), m(U, T, '—', { c: T.faint }), m(U, T, '8,187.50', { c: T.sub }), m(U, T, '—', { c: T.faint }), gap8(U), (x) => tx(x, '—', { fill: solid(T.faint) })] });
  else rows.push(fx('SK20261215002', 'JH20261220003', '12-20', '1,250.00', '6.705000', '8,381.25', '8,187.50', '+193.75', 'HD20261220003'));
  table(U, T, f, cols, rows, { h: 60 });
}

// ———— P3 利润统计
function stats(T, name) {
  const { main } = fshell(T, 1440, 900, name, [['工作台', 0], ['利润统计', 1]], '利润统计');
  const U = more(T); const { box, tx, card, icon } = U;
  const h = Row(U, main); H20(U, T, h, '利润统计'); box(h, { width: 'fill_container' }); soSearch(U, T, h, 280);
  const q = card(main, { width: 'fill_container', layout: 'horizontal', gap: 12, alignItems: 'center', padding: [16, 20] });
  U.field(q, 280, '统计期间', '2026-12-01 ~ 12-31'); U.field(q, 'fill_container', '业务员', '全部', { sel: 1 }); U.field(q, 'fill_container', '事业部', '全公司', { sel: 1 }); U.field(q, 'fill_container', '利润状态', '全部', { sel: 1 });
  const s = card(main, { width: 'fill_container', layout: 'vertical', gap: 16, padding: [18, 24] });
  equation(U, T, s, [['收入 CNY', '37,007.50'], '−', ['实际成本', '29,473.50'], '=', ['毛利', '7,534.00'], '+', ['汇兑差异', '+434.15', T.st.ok[0]], '=', ['结汇后利润', '7,968.15', null, 1]]);
  facts(U, T, s, [['毛利率', '20.36%'], ['订单数', '3'], ['已是最终结果', '2 单'], ['暂估', '1 单', T.st.warn[0]]]);
  const c = card(main, { width: 'fill_container', layout: 'vertical', gap: 12, padding: [16, 16] });
  segBar(U, T, c, ['按月份', '按业务员', '按客户'], '按业务员');
  const g = [{ t: '业务员', w: 'fill_container' }, { t: '订单数', w: 60, r: 1 }, { t: '收入', w: 110, r: 1 }, { t: '实际成本', w: 110, r: 1 }, { t: '毛利 · 毛利率', w: 110, r: 1 }, { t: '汇兑差异', w: 90, r: 1 }, { t: '结汇后利润', w: 120, r: 1 }, { t: '暂估', w: 50, r: 1 }];
  const gr = (ic, n, k, a, b, p, r, d, e, z) => ({ cells: [(x) => { icon(x, ic, 16, T.sub, false); tx(x, n, { fontWeight: 600, fill: solid(T.ink) }); }, m(U, T, k), m(U, T, a), m(U, T, b), two(U, T, p, r, { num: 1, r: 1 }), sg(U, T, d), m(U, T, e, { fw: 600 }), m(U, T, z, { c: z === '0' ? T.faint : T.st.warn[0] })] });
  const oc = [{ t: '订单 · 销售日期', w: 130 }, { t: '客户', w: 'fill_container' }, { t: '收入', w: 90, r: 1 }, { t: '实际成本', w: 90, r: 1 }, { t: '毛利 · 毛利率', w: 100, r: 1 }, { t: '汇兑差异', w: 80, r: 1 }, { t: '结汇后利润', w: 90, r: 1 }, { t: '', w: 2 }, { t: '利润状态', w: 130 }, { t: '', w: 64, r: 1 }];
  const first = gr('chevron-down', '张三', '2', '30,981.50', '24,353.50', '6,628.00', '21.39%', '+482.35', '7,110.35', '1');
  first.after = (t) => { const w = box(t, { width: 'fill_container', layout: 'vertical', padding: [8, 12, 12, 12], fill: solid(T.tonal) }); table(U, T, w, oc, [
    ['SO20261205003', '2026-12-05', 'Nordic Automation Ltd', '挪威 · 老客户', '21,287.50', '16,943.50', '4,344.00', '20.41%', '+482.35', '4,826.35', FINAL, '已全部结汇'],
    ['SO20261218002', '2026-12-18', 'Baltic Drives OÜ', '爱沙尼亚 · 新客户', '9,694.00', '7,410.00', '2,284.00', '23.56%', '—', '2,284.00', EST, '还没结汇']].map((x) => ({ cells: [two(U, T, (v) => doc(U, T, v, x[0], 13), x[1], { num: 1 }), two(U, T, x[2], x[3], { fw: 600 }), m(U, T, x[4]), m(U, T, x[5]), two(U, T, x[6], x[7], { num: 1, r: 1 }), x[8] === '—' ? m(U, T, '—', { c: T.faint }) : sg(U, T, x[8]), m(U, T, x[9], { fw: 600 }), gap8(U), two(U, T, (v) => stat(U, T, v, x[10]), x[11]), act(U, T, '利润明细')] })), { h: 64 }); };
  table(U, T, c, g, [first, gr('chevron-right', '李四', '1', '6,026.00', '5,120.00', '906.00', '15.03%', '−48.20', '857.80', '0')], { h: 60 });
}

// ———— F1 资金余额：页面照旧，右上角加「全公司 / 各事业部」切换
function balance(T, name, unit) {
  const { main } = shell(T, 1440, unit === '全公司' ? 990 : 700, name, [['工作台', 0], ['资金余额', 1]], 'fin', '资金余额');
  const U = more(T); const { tx, box, card, icon, primaryBtn, textBtn } = U;
  const head = Row(U, main, { gap: 8 }); H20(U, T, head, '资金余额'); box(head, { width: 'fill_container' });
  segBar(U, T, head, ['全公司', '阿里国际站事业部', '中国制造网事业部'], unit);
  const dt = box(head, { width: 160, height: 36, layout: 'horizontal', alignItems: 'center', gap: 8, padding: [0, 12], cornerRadius: 8, fill: solid(T.card), stroke: { thickness: 1, fill: solid(T.field) } }); icon(dt, 'calendar', 16, T.sub); tx(dt, '截至 2026-12-30', { fontSize: 14, fill: solid(T.ink) });
  textBtn(head, '对账', 'scale'); primaryBtn(head, '登记转账', 'arrow-left-right');
  const all = [['平台', '阿里巴巴', '阿里国际站事业部', 'USD', 12000, 6.55], ['平台', '中国制造网', '中国制造网事业部', 'USD', 3000, 6.55], ['个人', '示例个人卡 A', '阿里国际站事业部', 'CNY', 28000, 1], ['个人', '示例个人卡 B', '中国制造网事业部', 'CNY', 18000, 1], ['公司', '示例公司户', '全部事业部', 'CNY', 90000, 1]];
  const list = all.filter((x) => unit === '全公司' || x[2] === unit);
  const sum = (l) => fmt(l.reduce((n, x) => n + x[4] * x[5], 0));
  const kp = Row(U, main, { gap: 16 });
  const kpi = (k, v, s, c) => { const b = card(kp, { width: 'fill_container', layout: 'horizontal', gap: 14, alignItems: 'center', padding: [16, 20] }); if (c) catBlock(U, T, b, c, 40); else { const w = box(b, { width: 40, height: 40, cornerRadius: 8, layout: 'horizontal', justifyContent: 'center', alignItems: 'center', fill: solid(T.soft) }); icon(w, 'wallet', 20, P, false); } const v0 = box(b, { layout: 'vertical', gap: 4 }); tx(v0, k, { fontSize: 13, fill: solid(T.sub) }); tx(v0, '¥ ' + v, { fontSize: 22, fontWeight: 600, fontFamily: NUM, fill: solid(T.ink) }); tx(v0, s, { fontSize: 12, fill: solid(T.faint) }); };
  kpi('合计（折人民币）', sum(list), '按今日系统汇率 USD 6.5500');
  const cols = [{ t: '账户', w: 320 }, { t: '币种', w: 70 }, { t: '余额', w: 160, r: 1 }, { t: '折人民币', w: 150, r: 1 }, { t: '', w: 24 }, { t: '上次对账', w: 'fill_container' }, { t: '操作', w: 90 }];
  const cats = ['平台', '个人', '公司'].map((c) => [c, list.filter((x) => x[0] === c)]);
  for (const [c, l] of cats) kpi(c, sum(l), l.length + ' 个账户', c);
  for (const [c, l] of cats) {
    if (!l.length) continue;
    const g = card(main, { width: 'fill_container', layout: 'vertical', gap: 8, padding: [14, 16, 12, 16] });
    const h = Row(U, g, { gap: 10, padding: [0, 4] }); catBlock(U, T, h, c, 24); tx(h, c, { fontSize: 16, fontWeight: 600, fill: solid(T.ink), width: 'fill_container' }); tx(h, '小计', { fontSize: 13, fill: solid(T.sub) }); money(U, T, h, '¥ ' + sum(l), { fw: 600 });
    table(U, T, g, cols, l.map((x) => ({ cells: [acct(U, T, x[1], x[2]), x[3], m(U, T, fmt(x[4]), { fw: 600 }), m(U, T, fmt(x[4] * x[5]), { c: T.sub }), (y) => box(y, { width: 24, height: 1 }), (y) => tx(y, '未对账', { fill: solid(T.faint) }), (y) => { act(U, T, '流水')(y); act(U, T, '对账')(y); }] })), { h: 56 });
  }
}

// ———— F2 资金账户：直接去看余额
function accounts(T, name) {
  const { main } = shell(T, 1440, 640, name, [['工作台', 0], ['资金账户', 1]], 'set', '资金账户');
  const U = more(T); const { tx, box, card, icon, primaryBtn, textBtn } = U;
  const head = Row(U, main, { gap: 8 }); H20(U, T, head, '资金账户'); box(head, { width: 'fill_container' }); textBtn(head, '起算日与期初', 'calendar-check'); primaryBtn(head, '新增账户', 'plus');
  const st = card(main, { width: 'fill_container', layout: 'horizontal', gap: 12, alignItems: 'center', padding: [14, 20] });
  icon(st, 'calendar-check', 18, P); tx(st, '余额从 2026-12-30 起算', { fontWeight: 600, fill: solid(T.ink) }); tx(st, '期初余额已录；之后按收付款流水自动变动', { fontSize: 13, fill: solid(T.sub), width: 'fill_container' }); act(U, T, '查看当前余额')(st); icon(st, 'chevron-right', 14, LINK(T));
  const cols = [{ t: '账户', w: 280 }, { t: '用途', w: 120 }, { t: '币种', w: 80 }, { t: '适用事业部', w: 'fill_container' }, { t: '状态', w: 60 }, { t: '操作', w: 80 }];
  const c = card(main, { width: 'fill_container', layout: 'vertical', gap: 8, padding: [14, 16, 12, 16] });
  const h = box(c, { layout: 'horizontal', gap: 10, alignItems: 'center', padding: [0, 4] }); catBlock(U, T, h, '个人', 24); tx(h, '个人', { fontSize: 16, fontWeight: 600, fill: solid(T.ink) });
  table(U, T, c, cols, [['示例个人卡 A', '****0001', '阿里国际站事业部'], ['示例个人卡 B', '****0002', '中国制造网事业部']].map((x) => ({ cells: [acct(U, T, x[0], x[1]), uses(U, T, 1, 1), 'CNY', x[2], (y) => U.label(y, '启用', T.st.ok), act(U, T, '编辑')] })), { h: 60 });
}

profit(LIGHT, 'P1 订单利润'); profit(DARK, 'P1d 订单利润'); profit(LIGHT, 'P2 订单利润', 1); stats(LIGHT, 'P3 利润统计');
balance(LIGHT, 'F1 资金余额', '全公司'); balance(LIGHT, 'F1b 资金余额', '阿里国际站事业部'); accounts(LIGHT, 'F2 资金账户');
