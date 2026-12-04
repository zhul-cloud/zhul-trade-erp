// 12-04 反馈第三批原型（第 6 条：赢单输单自动统计；第 7 条：渠道投入产出）。
// build.py 把 30-业务凭证/生成脚本-收付款 的 _kit.js、凭证原型.js（去掉末尾出图调用）与本文件拼起来。

const lab = (U, T, p, t, req) => { const l = U.box(p, { layout: 'horizontal', gap: 2 }); if (req) U.tx(l, '*', { fontSize: 13, fill: solid(T.st.err[0]) }); U.tx(l, t, { fontSize: 13, fill: solid(T.sub) }); return l; };
const scrim = (T, name, w, h, o) => I(null, Object.assign({ type: 'frame', name, width: w || 860, height: h || 760, layout: 'vertical', justifyContent: 'center', alignItems: 'center', fill: solid(SCRIM[T.key]) }, o || {}));
const sel = (U, T, p, v, o) => { o = o || {}; const s = U.box(p, { width: 'fill_container', height: 40, layout: 'horizontal', gap: 8, alignItems: 'center', padding: [0, 12], cornerRadius: 8, stroke: { thickness: o.focus ? 1.5 : 1, fill: solid(o.focus ? P : T.field) } }); U.tx(s, v, { fontSize: 14, fill: solid(o.ph ? T.faint : T.ink) }); U.box(s, { width: 'fill_container' }); U.icon(s, 'chevron-down', 18, T.sub); return s; };
const segBar = (U, T, p, items, on, h) => { const s = U.box(p, { layout: 'horizontal', padding: [3, 3], cornerRadius: 8, fill: solid(T.key === 'light' ? '#EDEFF2' : '#262626') }); for (const t of items) { const it = U.box(s, { layout: 'horizontal', alignItems: 'center', height: h || 30, padding: [0, 14], cornerRadius: 6, fill: solid(t === on ? T.card : (T.key === 'light' ? '#EDEFF2' : '#262626')), effects: t === on && T.key === 'light' ? SH : [] }); U.tx(it, t, { fontSize: 13, fontWeight: t === on ? 600 : 400, fill: solid(t === on ? T.ink : T.sub) }); } return s; };
const tabsRow = (U, T, p, items) => { const tabs = U.box(p, { width: 'fill_container', layout: 'horizontal', gap: 24 }); for (const [t, n, on, warn] of items) { const it = U.box(tabs, { layout: 'vertical', gap: 8 }); const tl = U.box(it, { layout: 'horizontal', gap: 6, alignItems: 'center' }); U.tx(tl, t, { fontSize: 14, fontWeight: on ? 600 : 400, fill: solid(on ? P : T.body) }); if (n) { if (warn) U.label(tl, n, T.st.warn); else U.tx(tl, n, { fontSize: 13, fontFamily: NUM, fill: solid(on ? P : T.faint) }); } I(it, { type: 'frame', width: 'fill_container', height: 2, fill: solid(on ? P : T.card) }); } return tabs; };

// ———— S1 商机列表：快到 20 天的显示倒计时；超期系统自动输单（原因「超期未确认」），在「待补原因」里补填真实原因
function oppList(T, name) {
  const { main } = fshell(T, 1440, 640, name, [['工作台', 0], ['商机管理', 1]], '销售管理');
  const U = more(T); const { tx, box, card, icon, primaryBtn } = U;
  const head = box(main, { width: 'fill_container', layout: 'horizontal', alignItems: 'center' });
  tx(head, '商机管理', { fontSize: 20, fontWeight: 600, fill: solid(T.ink) }); box(head, { width: 'fill_container' }); primaryBtn(head, '登记商机', 'plus');
  const c = card(main, { width: 'fill_container', layout: 'vertical', gap: 12, padding: [12, 16, 16, 16] });
  tabsRow(U, T, c, [['进行中', '142'], ['待补原因', '6', 1, 1], ['赢单', ''], ['输单', ''], ['无效', ''], ['全部', '']]);
  const note = box(c, { width: 'fill_container', layout: 'horizontal', gap: 8, alignItems: 'center', padding: [8, 12], cornerRadius: 8, fill: solid(T.tonal) });
  icon(note, 'info', 14, T.faint); tx(note, '首次接触满 20 天还没有赢单或输单的商机，系统自动记为输单（超期未确认）；请补上真实原因，统计才准。', { fontSize: 13, fill: solid(T.sub) });
  const cols = [{ t: '商机', w: 150 }, { t: '客户', w: 210 }, { t: '来源渠道', w: 120 }, { t: '首次接触', w: 80 }, { t: '停在阶段', w: 90 }, { t: '自动输单', w: 120 }, { t: '业务员', w: 70 }, { t: '操作', w: 'fill_container' }];
  const two = (a, s) => (x) => { const v = box(x, { layout: 'vertical', gap: 2 }); tx(v, a, { fontSize: 14, fill: solid(T.ink) }); if (s) tx(v, s, { fontSize: 12, fill: solid(T.faint) }); };
  const ops = (x) => U.textBtn(x, '补填原因');
  const auto = (d) => (x) => { const v = box(x, { layout: 'vertical', gap: 2 }); pill(U, T, v, '超期未确认', T.st.warn); tx(v, d, { fontSize: 12, fill: solid(T.faint) }); };
  table(U, T, c, cols, [
    { cells: [two('OPP2026111400031'), two('Tecno Automation S.A.', '智利'), '阿里巴巴国际站', '11-14', '已报价', auto('12-04 自动'), '林熙', ops] },
    { cells: [two('OPP2026111300027'), two('Ural Electro', '俄罗斯'), '中国制造网', '11-13', '报价反馈', auto('12-03 自动'), '周宁', ops] },
    { cells: [two('OPP2026111000018'), two('Delta Controls LLC', '美国'), '独立站', '11-10', '需求确认', auto('11-30 自动'), '林熙', ops] },
  ], { h: 64 });
}

// ———— S2 补填输单原因：把「超期未确认」换成真实原因；也可以改成赢单（客户其实成交了，走收款自动赢单）或重新打开
function fillReason(T, name) {
  const U = more(T); const { tx, box, icon, btn, primaryBtn } = U;
  const root = scrim(T, name, 860, 720);
  const { b, f } = U.modal(root, '补填输单原因', 600, 'OPP2026111400031 · Tecno Automation S.A. · 停在「已报价」');
  const w = box(b, { width: 'fill_container', layout: 'horizontal', gap: 8, padding: [10, 12], cornerRadius: 8, fill: solid(T.tonal) });
  icon(w, 'clock', 14, T.faint); tx(w, '12-04 首次接触满 20 天，系统自动记为输单。12-01 已提醒业务员。', { fontSize: 13, fill: solid(T.sub), width: 'fill_container' });
  const r = box(b, { width: 'fill_container', layout: 'vertical', gap: 8 }); lab(U, T, r, '输单原因', 1);
  const grid = box(r, { width: 'fill_container', layout: 'horizontal', gap: 8 });
  const grid2 = box(r, { width: 'fill_container', layout: 'horizontal', gap: 8 });
  const reasons = ['价格', '技术', '付款', '交期', '信任', '预算', '选择了竞争对手'];
  const reasons2 = ['内部审批', '项目延期', '无回复', '无货源', '客户取消', '其他'];
  const chip = (p, t, on) => { const k = box(p, { layout: 'horizontal', alignItems: 'center', height: 32, padding: [0, 12], cornerRadius: 8, fill: solid(on ? T.soft : T.card), stroke: { thickness: on ? 1.5 : 1, fill: solid(on ? P : T.field) } }); tx(k, t, { fontSize: 13, fontWeight: on ? 600 : 400, fill: solid(on ? P : T.body) }); };
  reasons.forEach((t) => chip(grid, t, t === '价格')); reasons2.forEach((t) => chip(grid2, t, false));
  const n = box(b, { width: 'fill_container', layout: 'vertical', gap: 6 }); lab(U, T, n, '说明（选填）'); U.field(n, 'fill_container', '', '客户反馈比本地代理贵 12%');
  const k = box(b, { width: 'fill_container', layout: 'horizontal', gap: 8, alignItems: 'center' }); U.check(k, true); tx(k, '转入客户培育，60 天后提醒再跟进', { fontSize: 14, fill: solid(T.body) });
  U.textBtn(f, '客户还在谈，重新打开', 'rotate-ccw', T.sub); box(f, { width: 'fill_container' }); btn(f, '取消'); primaryBtn(f, '保存原因');
}

// ———— T1 费用单：平台费、营销费可以指定获客渠道；年费按分摊月数平摊到每个月
function expenseForm(T, name) {
  const U = more(T); const { tx, box, icon, btn, primaryBtn } = U;
  const root = scrim(T, name, 860, 780);
  const { b, f } = U.modal(root, '新增费用', 640);
  const r1 = box(b, { width: 'fill_container', layout: 'horizontal', gap: 12 });
  const a = box(r1, { width: 'fill_container', layout: 'vertical', gap: 6 }); lab(U, T, a, '费用名称', 1); U.field(a, 'fill_container', '', '中国制造网 2026 年会员费');
  const c = box(r1, { width: 200, layout: 'vertical', gap: 6 }); lab(U, T, c, '费用类别', 1); sel(U, T, c, '平台费');
  const r2 = box(b, { width: 'fill_container', layout: 'horizontal', gap: 12 });
  const ch = box(r2, { width: 'fill_container', layout: 'vertical', gap: 6 }); lab(U, T, ch, '获客渠道'); sel(U, T, ch, '中国制造网', { focus: 1 });
  tx(ch, '算进这个渠道的获客投入，用于商机统计的投入产出', { fontSize: 12, fill: solid(T.sub) });
  const am = box(r2, { width: 200, layout: 'vertical', gap: 6 }); lab(U, T, am, '分摊月数', 1); U.field(am, 'fill_container', '', '12');
  const r3 = box(b, { width: 'fill_container', layout: 'horizontal', gap: 12 });
  const m1 = box(r3, { width: 'fill_container', layout: 'vertical', gap: 6 }); lab(U, T, m1, '金额', 1); U.field(m1, 'fill_container', 'CNY', '63,800.00');
  const m2 = box(r3, { width: 200, layout: 'vertical', gap: 6 }); lab(U, T, m2, '发生日期', 1); U.field(m2, 'fill_container', '', '2026-01-05');
  const s = box(b, { width: 'fill_container', layout: 'horizontal', gap: 8, padding: [10, 12], cornerRadius: 8, fill: solid(T.tonal) });
  icon(s, 'calendar-range', 14, T.faint); tx(s, '2026-01 到 2026-12 每月 CNY 5,316.67（最后一个月 5,316.63）', { fontSize: 13, fontFamily: NUM, fill: solid(T.body) });
  const r4 = box(b, { width: 'fill_container', layout: 'horizontal', gap: 12 });
  const p1 = box(r4, { width: 'fill_container', layout: 'vertical', gap: 6 }); lab(U, T, p1, '收款方', 1); sel(U, T, p1, '其他 · 焦点科技');
  const p2 = box(r4, { width: 'fill_container', layout: 'vertical', gap: 6 }); lab(U, T, p2, '所属事业部', 1); sel(U, T, p2, '福唯事业部');
  U.field(b, 'fill_container', '', '备注（选填）', { ph: 1 });
  box(f, { width: 'fill_container' }); btn(f, '取消'); primaryBtn(f, '保存');
}

// ———— T2 商机统计 · 投入产出：按年看每个渠道投入多少、来多少商机、成交多少、毛利多少、ROI
function roi(T, name) {
  const { main } = fshell(T, 1440, 900, name, [['工作台', 0], ['商机统计', 1]], '销售管理');
  const U = more(T); const { tx, box, card, icon } = U;
  const head = box(main, { width: 'fill_container', layout: 'horizontal', alignItems: 'center', gap: 12 });
  tx(head, '商机统计', { fontSize: 20, fontWeight: 600, fill: solid(T.ink) }); box(head, { width: 'fill_container' });
  segBar(U, T, head, ['商机数量', '投入产出'], '投入产出');
  const f = box(head, { width: 120, height: 36, layout: 'horizontal', alignItems: 'center', gap: 8, padding: [0, 12], cornerRadius: 8, fill: solid(T.card), stroke: { thickness: 1, fill: solid(T.field) } }); tx(f, '2026 年', { fontSize: 14, fill: solid(T.ink), width: 'fill_container' }); icon(f, 'chevron-down', 16, T.sub);
  const kp = box(main, { width: 'fill_container', layout: 'horizontal', gap: 16 });
  const kpi = (k, v, s, hi) => { const b = card(kp, { width: 'fill_container', layout: 'vertical', gap: 6, padding: [16, 20] }); tx(b, k, { fontSize: 13, fill: solid(T.sub) }); tx(b, v, { fontSize: 24, fontWeight: 600, fontFamily: NUM, fill: solid(hi ? P : T.ink) }); tx(b, s, { fontSize: 12, fill: solid(T.faint) }); };
  kpi('获客投入', 'CNY 226,600', '平台费、营销费；含未分渠道 12,000');
  kpi('商机', '1,792', '有效 902 · 赢单 112');
  kpi('成交毛利', 'CNY 652,900', '138 个订单 · 收入 3,118,400');
  kpi('ROI', '2.88', '毛利 ÷ 投入；每投 1 元带来 2.88 元毛利', 1);
  const c = card(main, { width: 'fill_container', layout: 'vertical', gap: 12, padding: [16, 16] });
  const ch = box(c, { width: 'fill_container', layout: 'horizontal', alignItems: 'center', gap: 6 });
  tx(ch, '按渠道', { fontSize: 16, fontWeight: 600, fill: solid(T.ink) }); icon(ch, 'circle-help', 14, T.faint);
  box(ch, { width: 'fill_container' }); tx(ch, '商机按首次接触的月份归属；客户 12 个月内的订单（含复购）都算这个渠道', { fontSize: 12, fill: solid(T.faint) });
  const cols = [{ t: '渠道', w: 140 }, { t: '投入', w: 110, r: 1, num: 1 }, { t: '商机', w: 60, r: 1, num: 1 }, { t: '赢单', w: 60, r: 1, num: 1 }, { t: '赢单率', w: 70, r: 1, num: 1 }, { t: '每个商机成本', w: 100, r: 1, num: 1 }, { t: '订单', w: 50, r: 1, num: 1 }, { t: '毛利', w: 110, r: 1, num: 1 }, { t: '毛利 − 投入', w: 110, r: 1, num: 1 }, { t: 'ROI', w: 'fill_container', r: 1 }];
  const roiCell = (v, tone) => (x) => { if (v === '—') { tx(x, '—', { fontSize: 14, fill: solid(T.faint) }); return; } tx(x, v, { fontSize: 14, fontWeight: 600, fontFamily: NUM, fill: solid(tone === 'bad' ? T.st.err[0] : T.ink) }); };
  const name0 = (t, link0) => (x) => { tx(x, t, { fontSize: 14, fontWeight: 500, fill: solid(link0 ? (T.key === 'light' ? '#0C53B7' : '#76B0F8') : T.ink) }); };
  table(U, T, c, cols, [
    { cells: [name0('阿里巴巴国际站', 1), '146,000', '1,634', '96', '5.9%', '89.35', '118', '520,400', '374,400', roiCell('3.56')] },
    { cells: [name0('中国制造网', 1), '63,800', '77', '9', '11.7%', '828.57', '14', '96,300', '32,500', roiCell('1.51')] },
    { cells: [name0('独立站', 1), '4,800', '27', '3', '11.1%', '177.78', '4', '18,200', '13,400', roiCell('3.79')] },
    { cells: [name0('展会'), '0', '0', '0', '—', '—', '0', '0', '0', roiCell('—')] },
    { cells: [name0('主动开发', 1), '0', '10', '2', '20.0%', '—', '2', '18,000', '18,000', roiCell('—')] },
    { cells: [name0('未分渠道', 0), '12,000', '—', '—', '—', '—', '—', '—', '−12,000', roiCell('—')] },
    { cells: [(x) => tx(x, '合计', { fontSize: 14, fontWeight: 600, fill: solid(T.ink) }), '226,600', '1,792', '112', '6.3%', '126.45', '138', '652,900', '426,300', roiCell('2.88')], bg: T.head },
  ], { h: 48 });
  tx(c, '投入取费用管理里指定了获客渠道的费用（按分摊月数平摊到每月）；毛利取订单成本明细，含已结算和预估。没有投入的渠道不算 ROI。', { fontSize: 12, fill: solid(T.faint), width: 'fill_container', textGrowth: 'fixed-width' });
}

// ———— T3 渠道按月明细：点渠道名打开，按商机进来的月份看投入与产出
function channelMonths(T, name) {
  const U = more(T); const { tx, box, icon, hr } = U;
  const root = scrim(T, name, 1100, 860, { justifyContent: 'start', alignItems: 'end' });
  const d = box(root, { width: 820, height: 'fill_container', layout: 'vertical', fill: solid(T.card) });
  const h = box(d, { width: 'fill_container', height: 60, layout: 'horizontal', alignItems: 'center', gap: 10, padding: [0, 24] });
  icon(h, 'x', 18, T.sub, false); tx(h, '中国制造网 · 2026 年按月', { fontSize: 16, fontWeight: 600, fill: solid(T.ink) });
  hr(d);
  const b = box(d, { width: 'fill_container', height: 'fill_container', layout: 'vertical', gap: 16, padding: [16, 24] });
  const kp = box(b, { width: 'fill_container', layout: 'horizontal', gap: 12 });
  for (const [k, v] of [['投入', 'CNY 63,800'], ['商机 / 赢单', '77 / 9'], ['毛利', 'CNY 96,300'], ['ROI', '1.51']]) { const x = box(kp, { width: 'fill_container', layout: 'vertical', gap: 4, padding: [10, 12], cornerRadius: 8, fill: solid(T.tonal) }); tx(x, k, { fontSize: 12, fill: solid(T.sub) }); tx(x, v, { fontSize: 16, fontWeight: 600, fontFamily: NUM, fill: solid(T.ink) }); }
  const cols = [{ t: '月份', w: 80 }, { t: '投入', w: 90, r: 1, num: 1 }, { t: '商机', w: 50, r: 1, num: 1 }, { t: '有效', w: 50, r: 1, num: 1 }, { t: '赢单', w: 50, r: 1, num: 1 }, { t: '订单', w: 50, r: 1, num: 1 }, { t: '毛利', w: 90, r: 1, num: 1 }, { t: '毛利 − 投入', w: 100, r: 1, num: 1 }, { t: 'ROI', w: 'fill_container', r: 1, num: 1 }];
  const rows = [['1 月', '5,316.67', '5', '3', '1', '2', '12,400', '7,083.33', '2.33'], ['2 月', '5,316.67', '4', '2', '0', '0', '0', '−5,316.67', '0.00'], ['3 月', '5,316.67', '8', '4', '1', '1', '6,800', '1,483.33', '1.28'], ['4 月', '5,316.67', '7', '4', '1', '2', '15,900', '10,583.33', '2.99'], ['5 月', '5,316.67', '6', '3', '0', '0', '0', '−5,316.67', '0.00'], ['6 月', '5,316.67', '9', '5', '2', '3', '22,600', '17,283.33', '4.25'], ['7 月', '5,316.67', '7', '4', '1', '2', '14,100', '8,783.33', '2.65'], ['8 月', '5,316.67', '6', '3', '1', '1', '8,300', '2,983.33', '1.56'], ['9 月', '5,316.67', '8', '5', '1', '2', '11,200', '5,883.33', '2.11'], ['10 月', '5,316.67', '7', '4', '1', '1', '5,000', '−316.67', '0.94'], ['11 月', '5,316.67', '6', '3', '0', '0', '0', '−5,316.67', '0.00'], ['12 月', '5,316.63', '4', '1', '0', '0', '0', '−5,316.63', '跟进中']];
  table(U, T, b, cols, rows.map((r) => ({ cells: r.map((v, i) => i === 8 && v === '跟进中' ? (x) => pill(U, T, x, '跟进中', T.st.neu) : v) })), { h: 40 });
  tx(b, '近几个月的商机多数还在跟进，ROI 会随成交继续变化。', { fontSize: 12, fill: solid(T.faint) });
}

oppList(LIGHT, 'S1 商机列表-到期提醒与待补原因-浅色-1440');
fillReason(LIGHT, 'S2 补填输单原因-浅色');
expenseForm(LIGHT, 'T1 费用单-获客渠道-浅色');
roi(LIGHT, 'T2 商机统计-投入产出-浅色-1440');
roi(DARK, 'T2d 商机统计-投入产出-深色-1440');
channelMonths(LIGHT, 'T3 渠道按月明细-浅色');
