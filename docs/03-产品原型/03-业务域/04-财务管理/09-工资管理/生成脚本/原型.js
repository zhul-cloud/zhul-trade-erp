// 工资管理原型（OpenSpec payroll）。姓名、金额、职级标准、提成比例全部是虚构示例，真实数据不入库。
// build.py 把公共组件（_kit.js、凭证原型.js、37-资金账户、40-汇兑差异 的公共小件）拼在本文件前面。
const GS = { 草稿: 'neu', 已结薪: 'info', 部分发放: 'warn', 已发放: 'ok', 未发放: 'neu', 在职: 'ok', 已离职: 'neu', 启用: 'ok' };
const gst = (U, T, t) => (x) => U.label(x, t, T.st[GS[t]]);
const act = (U, T, t) => (x) => U.tx(x, t, { fontSize: 14, fontWeight: 600, fill: solid(LINK(T)) });
const bold = (U, T, v, o) => (x) => money(U, T, x, v, Object.assign({ fw: 600 }, o || {}));
const mut = (U, T, v) => (x) => money(U, T, x, v, { c: v === '0.00' || v === '—' ? T.faint : T.ink });
const Row = (U, p, o) => U.box(p, Object.assign({ width: 'fill_container', layout: 'horizontal', gap: 12 }, o || {}));
const sub = (U, T, p, t) => U.tx(p, t, { fontSize: 14, fontWeight: 600, fill: solid(T.ink) });
const head = (U, T, p, no, st, by) => { const h = Row(U, p, { alignItems: 'center' }); const v = U.box(h, { width: 'fill_container', layout: 'vertical', gap: 4 }); const t = U.box(v, { layout: 'horizontal', gap: 8, alignItems: 'center' }); H20(U, T, t, no); gst(U, T, st)(t); U.tx(v, by, { fontSize: 13, fill: solid(T.sub) }); return h; };
const TABS = (U, T, p, on) => pageTabs(U, T, p, [['工资表', '', on === 0], ['薪资档案', '', on === 1], ['职级与提成', '', on === 2]]);

const lk = (U, T, v, o) => (x) => money(U, T, x, v, Object.assign({ c: LINK(T), fw: 600 }, o || {}));

// ———— G1 工资表列表
function sheetList(T, name) {
  const { main } = fshell(T, 1440, 900, name, [['工作台', 0], ['工资管理', 1]], '工资管理');
  const U = more(T); const { box, card, primaryBtn } = U;
  const h = Row(U, main, { alignItems: 'center' }); H20(U, T, h, '工资管理'); box(h, { width: 'fill_container' }); primaryBtn(h, '新建工资表', 'plus');
  TABS(U, T, main, 0);
  search(U, T, main, [[230, '月份', '2026-10 ~ 2026-12'], ['fill_container', '事业部', '全部', { sel: 1 }], [200, '状态', '全部 5', { sel: 1 }]]);
  const c = card(main, { width: 'fill_container', layout: 'vertical', gap: 12, padding: [16, 16] }); colBtn(U, T, c, '共 5 条');
  const cols = [{ t: '月份 · 单号', w: 150 }, { t: '事业部', w: 'fill_container' }, { t: '状态', w: 80 }, { t: '人数', w: 50, r: 1, num: 1 }, { t: '应发 CNY', w: 110, r: 1 }, { t: '应扣 CNY', w: 90, r: 1 }, { t: '实发 CNY', w: 110, r: 1 }, { t: '已发放 CNY', w: 110, r: 1 }, { t: '', w: 60, r: 1 }];
  const row = (m, no, bu, s, n, a, d, net, paid, op) => ({ cells: [two(U, T, (v) => U.tx(v, m, { fontWeight: 600, fontFamily: NUM, fill: solid(T.ink) }), (v) => doc(U, T, v, no, 12)), bu, gst(U, T, s), n, mut(U, T, a), mut(U, T, d), bold(U, T, net), mut(U, T, paid), op ? act(U, T, op) : ''] });
  table(U, T, c, cols, [
    row('2026-12', 'GZ20261231001', '阿里国际站事业部', '草稿', '5', '35,220.00', '663.64', '34,556.36', '—', '结薪'),
    row('2026-12', 'GZ20261231002', '中国制造网事业部', '已结薪', '3', '10,500.00', '0.00', '10,500.00', '0.00', '发放'),
    row('2026-11', 'GZ20261130001', '阿里国际站事业部', '部分发放', '5', '23,500.00', '0.00', '23,500.00', '21,500.00', '发放'),
    row('2026-11', 'GZ20261130002', '中国制造网事业部', '已发放', '3', '10,500.00', '204.55', '10,295.45', '10,295.45'),
    row('2026-10', 'GZ20261031001', '阿里国际站事业部', '已发放', '5', '23,500.00', '0.00', '23,500.00', '23,500.00'),
  ], { h: 62 });
  pager(U, T, c, '第 1–5 条，共 5 条');
}

const PEOPLE = [['张三', 'P2 · 全职', '5,000.00', '9,920.00', '14,920.00', '22 / 22', '0.00', '14,920.00'], ['李四', 'P1 · 全职', '4,500.00', '1,800.00', '6,300.00', '19 / 22', '663.64', '5,636.36'], ['王五', 'M3 · 固定总额', '6,000.00', '—', '6,000.00', '全勤', '0.00', '6,000.00'], ['赵六', 'M3 · 固定总额', '6,000.00', '—', '6,000.00', '全勤', '0.00', '6,000.00'], ['钱七', 'T4 · 固定总额', '2,000.00', '—', '2,000.00', '全勤', '0.00', '2,000.00']];

// ———— G2 草稿详情 / G5 部分发放
function sheetDetail(T, name, paying) {
  const { main } = fshell(T, 1440, paying ? 1100 : 1080, name, [['工作台', 0], ['工资管理', 0], ['GZ20261231001', 1]], '工资管理');
  const U = more(T); const { box, card, tx, btn, primaryBtn } = U;
  const h = head(U, T, main, '2026-12 工资 · 阿里国际站事业部', paying ? '部分发放' : '草稿', paying ? 'GZ20261231001 · 陈静 · 2026-12-31 17:20 结薪' : 'GZ20261231001 · 陈静 · 2026-12-31 16:40 创建');
  btn(h, '导出', 'download'); btn(h, '更多', 'ellipsis'); if (!paying) primaryBtn(h, '结薪');
  const s = card(main, { width: 'fill_container', layout: 'vertical', gap: 0, padding: [18, 24] });
  equation(U, T, s, paying ? [['实发合计 CNY', '34,556.36'], '−', ['已发放 2 人', '12,000.00'], '=', ['还要发 3 人', '22,556.36', null, 1]] : [['工资 CNY', '23,500.00'], '+', ['提成', '11,720.00'], '−', ['应扣', '663.64'], '=', ['实发合计', '34,556.36', null, 1]]);
  const c = card(main, { width: 'fill_container', layout: 'vertical', gap: 12, padding: [16, 16] });
  if (paying) {
    const bar = Row(U, c, { alignItems: 'center', padding: [8, 12], cornerRadius: 8, fill: solid(T.soft) });
    tx(bar, '已选 2 人', { fontSize: 13, fontWeight: 600, fill: solid(T.ink) }); tx(bar, '实发合计', { fontSize: 13, fill: solid(T.sub) }); money(U, T, bar, 'CNY 20,556.36', { fs: 13, fw: 600 }); box(bar, { width: 'fill_container' }); btn(bar, '取消选择', null, { h: 32, fs: 13 });
    const b = box(bar, { layout: 'horizontal', alignItems: 'center', height: 32, padding: [0, 12], cornerRadius: 8, fill: solid(P) }); tx(b, '登记发放', { fontSize: 13, fontWeight: 600, fill: solid('#FFFFFF') });
    const cols = [{ t: '', w: 20 }, { t: '姓名 · 职级', w: 'fill_container' }, { t: '应发 CNY', w: 120, r: 1 }, { t: '应扣 CNY', w: 90, r: 1 }, { t: '实发 CNY', w: 110, r: 1 }, { t: '发放', w: 80 }, { t: '付款日期 · 账户', w: 170 }, { t: '付款单', w: 130 }, { t: '', w: 60 }];
    table(U, T, c, cols, PEOPLE.map((p, i) => { const paid = i === 2 || i === 3; const on = i < 2; return { bg: on ? T.head : T.card, cells: [(x) => { if (!paid) U.check(x, on); }, two(U, T, p[0], p[1], { fw: 600 }), i < 2 ? two(U, T, p[4], (v) => { const k = box(v, { layout: 'horizontal', gap: 4 }); tx(k, '提成', { fontSize: 12, fill: solid(T.sub) }); lk(U, T, p[3], { fs: 12 })(k); }, { num: 1, r: 1 }) : mut(U, T, p[4]), mut(U, T, p[6]), bold(U, T, p[7]), gst(U, T, paid ? '已发放' : '未发放'), paid ? two(U, T, '2026-12-31', '个人账户 A', { num: 1 }) : (x) => tx(x, '—', { fill: solid(T.faint) }), paid ? (x) => doc(U, T, x, 'PY20261231004', 13) : (x) => tx(x, '—', { fill: solid(T.faint) }), act(U, T, '工资条')] }; }), { h: 60 });
  } else {
    const bar = Row(U, c, { alignItems: 'center' }); sub(U, T, bar, '逐人明细'); tx(bar, '应到 22 天 · 本季度提成已计算', { fontSize: 13, fill: solid(T.sub), width: 'fill_container' }); btn(bar, '改应到天数', 'calendar', { h: 32, fs: 13 }); btn(bar, '重新计算', 'refresh-cw', { h: 32, fs: 13 });
    const cols = [{ t: '姓名 · 职级', w: 'fill_container' }, { t: '工资 CNY', w: 100, r: 1 }, { t: '提成 CNY', w: 100, r: 1 }, { t: '应发 CNY', w: 106, r: 1 }, { t: '出勤 · 天', w: 84, r: 1 }, { t: '应扣 CNY', w: 156, r: 1 }, { t: '实发 CNY', w: 106, r: 1 }, { t: '', w: 56, r: 1 }];
    const rows = PEOPLE.map((p, i) => ({ cells: [two(U, T, p[0], p[1], { fw: 600 }), mut(U, T, p[2]), i === 0 ? two(U, T, lk(U, T, p[3]), (v) => tx(v, '含 3 单未结算', { fontSize: 12, fill: solid(T.st.warn[0]) }), { num: 1, r: 1 }) : i === 1 ? lk(U, T, p[3]) : mut(U, T, p[3]), mut(U, T, p[4]), (x) => tx(x, p[5], { fontFamily: i < 2 ? NUM : CN, fill: solid(i === 1 ? T.st.warn[0] : T.ink) }), i === 1 ? two(U, T, p[6], '缺勤 613.64 · 其他 50.00', { num: 1, r: 1 }) : mut(U, T, p[6]), bold(U, T, p[7]), act(U, T, '修改')] }));
    rows.push({ bg: T.head, cells: [(x) => tx(x, '合计 5 人', { fontWeight: 600, fill: solid(T.ink) }), bold(U, T, '23,500.00'), bold(U, T, '11,720.00'), bold(U, T, '35,220.00'), '', bold(U, T, '663.64'), bold(U, T, '34,556.36'), ''] });
    table(U, T, c, cols, rows, { h: 60 });
  }
  const g = Row(U, main, { gap: 16, alignItems: 'start' }); const l = box(g, { width: 'fill_container', layout: 'vertical', gap: 16 }); const r = box(g, { width: 420, layout: 'vertical', gap: 16 });
  if (paying) { related(U, T, l, [['费用单 · 计入 2026-12 经营成本', 'FE20261231008'], ['应付单', 'AP20261231006'], ['付款单 · 2 人', 'PY20261231004']]); logs(U, T, r, [['登记发放：2 人', '陈静 · 12-31 17:32'], ['结薪：5 人，生成 FE20261231008', '陈静 · 12-31 17:20'], ['修改：李四 其他扣款', '陈静 · 12-31 16:52'], ['新建工资表', '陈静 · 12-31 16:40']]); }
  else { files(U, T, l, []); logs(U, T, r, [['修改：李四 其他扣款', '陈静 · 12-31 16:52'], ['新建工资表：带出 5 人', '陈静 · 12-31 16:40']]); }
}

// ———— G3 修改单人工资
function editLine(T, name, low) {
  const U = more(T); const { box, tx, btn, primaryBtn } = U; const root = scrim(T, name, 960, 1160);
  const { b, f } = U.modal(root, '李四 · 2026-12', 760, 'P1 初级专员 · 全职 · 阿里国际站事业部');
  const F = (r, l, v, req) => U.field(fieldCol(U, T, r, 'fill_container', l, req), 'fill_container', '', v);
  sub(U, T, b, '工资 CNY'); const a = Row(U, b); F(a, '基本工资', '3,000.00'); F(a, '管理津贴', '0.00'); F(a, '加班津贴', '600.00'); F(a, '资历津贴', '0.00');
  const a2 = Row(U, b, { alignItems: 'end' }); F(a2, '保密工资', '400.00'); F(a2, '全勤奖', '200.00'); F(a2, '绩效奖金', low ? '0.00' : '300.00'); const t = box(a2, { width: 'fill_container', height: 40, layout: 'horizontal', justifyContent: 'end', alignItems: 'center', gap: 8 }); tx(t, '工资合计', { fontSize: 13, fill: solid(T.sub) }); money(U, T, t, low ? '4,200.00' : '4,500.00', { fw: 600, fs: 16 });
  const pf = Row(U, b, { alignItems: 'center', gap: 16, padding: [12, 16], cornerRadius: 8, fill: solid(T.tonal) }); const pl = box(pf, { width: 'fill_container', layout: 'vertical', gap: 4 }); tx(pl, '绩效达标', { fontSize: 14, fontWeight: 600, fill: solid(T.ink) });
  const pr = box(pl, { layout: 'horizontal', gap: 6, alignItems: 'center' }); tx(pr, '12 月业绩', { fontSize: 13, fill: solid(T.sub) }); money(U, T, pr, low ? '84,000.00' : '108,000.00', { fs: 13 }); tx(pr, '÷ 目标', { fontSize: 13, fill: solid(T.sub) }); money(U, T, pr, '120,000.00', { fs: 13 }); tx(pr, '=', { fontSize: 13, fill: solid(T.sub) }); money(U, T, pr, low ? '70.0%' : '90.0%', { fs: 13, fw: 600 }); tx(pr, low ? '，不到 75%，还差 6,000.00' : '，达到 75%，发满 300.00', { fontSize: 13, fill: solid(low ? T.st.warn[0] : T.sub) });
  U.sw(pf, !low);
  const q = Row(U, b, { alignItems: 'center' }); sub(U, T, q, '第四季度提成'); box(q, { width: 'fill_container' }); btn(q, '手工修改', 'pencil', { h: 32, fs: 13 });
  const k = box(b, { width: 'fill_container', layout: 'vertical', gap: 10, padding: [14, 16], cornerRadius: 8, fill: solid(T.tonal) });
  equation(U, T, k, [['季度销售额', '300,000.00'], '×', ['提成比例', '0.60%'], '=', ['提成 CNY', '1,800.00']]);
  const e = box(k, { layout: 'horizontal', gap: 8 }); tx(e, '档位 1.00%，公司利润点 18.50% 低于 20%，减 0.40%', { fontSize: 13, fill: solid(T.sub) }); tx(e, '查看提成详情', { fontSize: 13, fontWeight: 600, fill: solid(LINK(T)) });
  const o = Row(U, b); U.field(fieldCol(U, T, o, 170, '其他应发 CNY'), 'fill_container', '', '0.00'); U.field(fieldCol(U, T, o, 'fill_container', '发放原因'), 'fill_container', '', '填了其他应发时必填', { ph: 1 });
  sub(U, T, b, '出勤与扣款'); const d = Row(U, b); F(d, '应到天数', '22'); F(d, '实际出勤', '19'); F(d, '缺勤扣款 CNY', low ? '572.73' : '613.64'); F(d, '其他扣款 CNY', '50.00');
  F(Row(U, b), '扣款原因', '工牌遗失补办', 1);
  const d2 = Row(U, b); F(d2, '代扣社保 CNY', '0.00'); F(d2, '代扣公积金 CNY', '0.00'); F(d2, '代扣个税 CNY', '0.00');
  tx(f, '实发', { fontSize: 13, fill: solid(T.sub) }); money(U, T, f, low ? 'CNY 5,377.27' : 'CNY 5,636.36', { fs: 20, fw: 600 }); box(f, { width: 'fill_container' }); btn(f, '取消'); primaryBtn(f, '保存');
}

// ———— G4 结薪确认 / 重复登记拦截
function settle(T, name, blocked) {
  const U = more(T); const { box, tx, btn, primaryBtn } = U; const root = scrim(T, name, 820, blocked ? 560 : 700);
  const { b, f } = U.modal(root, '结薪', 600, '2026-12 · 阿里国际站事业部 · 5 人');
  equation(U, T, b, [['应发 CNY', '35,220.00'], '−', ['应扣', '663.64'], '=', ['实发合计', '34,556.36', null, 1]]);
  if (blocked) {
    banner(U, T, b, T.st.err, '2026-12 已有手工登记的人员工资', '请先作废下面这张费用单，避免工资重复计入成本。');
    const r = Row(U, b, { alignItems: 'center', padding: [10, 12], cornerRadius: 8, fill: solid(T.tonal) }); const v = box(r, { width: 'fill_container', layout: 'vertical', gap: 2 }); doc(U, T, v, 'FE20261215002', 14); tx(v, '12 月份人员工资 · 2026-12-15', { fontSize: 12, fill: solid(T.sub) }); money(U, T, r, 'CNY 20,000.00', { fw: 600 });
    box(f, { width: 'fill_container' }); btn(f, '取消'); U.disabledBtn(f, '确认结薪'); return;
  }
  const w = box(b, { width: 'fill_container', layout: 'vertical', gap: 10, padding: [14, 16], cornerRadius: 8, fill: solid(T.tonal) });
  tx(w, '和上月相比', { fontSize: 13, fontWeight: 600, fill: solid(T.ink) });
  for (const [n, y, v] of [['张三', '季度提成', '+9,920.00'], ['李四', '季度提成 1,800.00，扣款 663.64', '+1,136.36']]) { const r = Row(U, w, { alignItems: 'center' }); tx(r, n, { fontSize: 13, fontWeight: 600, fill: solid(T.ink) }); tx(r, y, { fontSize: 13, fill: solid(T.sub), width: 'fill_container' }); money(U, T, r, v, { fs: 13, fw: 600 }); }
  note(U, T, b, 'triangle-alert', '张三的提成含 3 单未结算订单，结薪后不再重算', T.st.warn);
  tx(b, '工资表会锁定，34,556.36 计入阿里国际站事业部 2026-12 的经营成本，并生成应付单。发放前可以撤销。', { fontSize: 13, fill: solid(T.sub), width: 'fill_container', textGrowth: 'fixed-width', lineHeight: 1.6 });
  box(f, { width: 'fill_container' }); btn(f, '取消'); primaryBtn(f, '确认结薪');
}

// ———— G6 登记发放
function pay(T, name) {
  const U = more(T); const { box, tx, btn, primaryBtn } = U; const root = scrim(T, name, 820, 720);
  const { b, f } = U.modal(root, '登记发放', 600, '2026-12 · 阿里国际站事业部');
  const c = box(b, { width: 'fill_container', layout: 'vertical', gap: 12, padding: [14, 16], cornerRadius: 8, fill: solid(T.tonal) });
  for (const [n, a, v] of [['张三', '银行卡 **** 1234', '14,920.00'], ['李四', '支付宝 **** 5678', '5,636.36']]) { const r = Row(U, c, { alignItems: 'center' }); const q = box(r, { width: 'fill_container', layout: 'vertical', gap: 2 }); tx(q, n, { fontWeight: 600, fill: solid(T.ink) }); tx(q, a, { fontSize: 12, fill: solid(T.sub) }); money(U, T, r, v, { fw: 600 }); }
  I(c, { type: 'frame', width: 'fill_container', height: 1, fill: solid(T.line) }); const s = Row(U, c, { alignItems: 'center' }); tx(s, '合计 2 人', { width: 'fill_container', fill: solid(T.sub) }); money(U, T, s, 'CNY 20,556.36', { fs: 20, fw: 600 });
  const r = Row(U, b); sel(U, T, fieldCol(U, T, r, 'fill_container', '付款账户', 1), '个人账户 A', { right: 'CNY' }); sel(U, T, fieldCol(U, T, r, 'fill_container', '付款日期', 1), '2026-12-31', { ic: 'calendar' });
  const p = fieldCol(U, T, b, 'fill_container', '转账凭证'); btn(p, '上传凭证', 'upload', { h: 40 });
  note(U, T, b, 'lock', '付款单只写「员工工资」和合计，不带姓名和凭证');
  box(f, { width: 'fill_container' }); btn(f, '取消'); primaryBtn(f, '确认已转账');
}

// ———— G7 导出
function exportDlg(T, name) {
  const U = more(T); const { box, tx, btn, primaryBtn } = U; const root = scrim(T, name, 780, 600);
  const { b, f } = U.modal(root, '导出', 560, '2026-12 · 阿里国际站事业部');
  const a = fieldCol(U, T, b, 'fill_container', '内容'); segBar(U, T, a, ['整张工资表', '个人工资条'], '个人工资条', 34);
  const m = fieldCol(U, T, b, 'fill_container', '人员 · 已选 5 人'); const r = box(m, { layout: 'horizontal', gap: 8 }); for (const n of ['张三', '李四', '王五', '赵六', '钱七']) chip(U, T, r, n, 1);
  const k = fieldCol(U, T, b, 'fill_container', '格式'); segBar(U, T, k, ['PDF', 'Excel', '图片'], 'PDF', 34);
  note(U, T, b, 'lock', '打包下载 5 个文件，每个文件只含本人的数据');
  box(f, { width: 'fill_container' }); btn(f, '取消'); primaryBtn(f, '导出', 'download');
}

// ———— G8 工资条版式（导出文件，不随主题变化）
function slip(T, name) {
  const U = more(T); const { box, tx } = U;
  const root = I(null, { type: 'frame', name, width: 900, height: 660, layout: 'vertical', padding: [48, 56], gap: 20, fill: solid('#FFFFFF') });
  const h = Row(U, root, { alignItems: 'end' }); const v = box(h, { width: 'fill_container', layout: 'vertical', gap: 6 }); tx(v, '工资条', { fontSize: 26, fontWeight: 700, fill: solid(T.ink) }); tx(v, '示例科技有限公司 · 阿里国际站事业部', { fontSize: 13, fill: solid(T.sub) }); const q = box(h, { layout: 'vertical', gap: 6, alignItems: 'end' }); tx(q, '2026 年 12 月', { fontSize: 16, fontWeight: 600, fill: solid(T.ink) }); tx(q, '李四 · P1 初级专员', { fontSize: 13, fill: solid(T.sub) });
  I(root, { type: 'frame', width: 'fill_container', height: 2, fill: solid(T.ink) });
  const g = Row(U, root, { gap: 48, alignItems: 'start' });
  const col = (t, rows, tot) => { const c = box(g, { width: 'fill_container', layout: 'vertical', gap: 12 }); sub(U, T, c, t); for (const [k, x] of rows) { const r = Row(U, c); tx(r, k, { width: 'fill_container', fontSize: 13, fill: solid(T.sub) }); money(U, T, r, x, { fs: 13 }); } I(c, { type: 'frame', width: 'fill_container', height: 1, fill: solid(T.line) }); const r = Row(U, c); tx(r, tot[0], { width: 'fill_container', fontWeight: 600, fill: solid(T.ink) }); money(U, T, r, tot[1], { fw: 600 }); };
  col('应发 CNY', [['基本工资', '3,000.00'], ['加班津贴', '600.00'], ['保密工资', '400.00'], ['全勤奖', '200.00'], ['绩效奖金', '300.00'], ['季度提成（300,000.00 × 0.60%）', '1,800.00']], ['应发合计', '6,300.00']);
  col('应扣 CNY', [['缺勤扣款（应到 22 天，出勤 19 天）', '613.64'], ['其他扣款（工牌遗失补办）', '50.00'], ['代扣社保', '0.00'], ['代扣公积金', '0.00'], ['代扣个税', '0.00']], ['应扣合计', '663.64']);
  const n = Row(U, root, { alignItems: 'center', padding: [18, 20], cornerRadius: 8, fill: solid(T.tonal) }); const w = box(n, { width: 'fill_container', layout: 'vertical', gap: 4 }); tx(w, '实发工资', { fontWeight: 600, fill: solid(T.ink) }); tx(w, '伍仟陆佰叁拾陆元叁角陆分', { fontSize: 13, fill: solid(T.sub) }); money(U, T, n, 'CNY 5,636.36', { fs: 26, fw: 700 });
  const z = Row(U, root); tx(z, '签收：', { width: 'fill_container', fontSize: 13, fill: solid(T.sub) }); tx(z, '日期：', { width: 200, fontSize: 13, fill: solid(T.sub) });
}

// ———— G9 薪资档案
function staff(T, name) {
  const { main } = fshell(T, 1440, 900, name, [['工作台', 0], ['工资管理', 1]], '工资管理');
  const U = more(T); const { box, card, tx, primaryBtn } = U;
  const h = Row(U, main, { alignItems: 'center' }); H20(U, T, h, '工资管理'); box(h, { width: 'fill_container' }); primaryBtn(h, '新建员工', 'plus');
  TABS(U, T, main, 1);
  search(U, T, main, [['fill_container', '', '搜索姓名', { ph: 1, search: 1 }], [230, '事业部', '全部', { sel: 1 }], [180, '状态', '在职 5', { sel: 1 }]]);
  const c = card(main, { width: 'fill_container', layout: 'vertical', gap: 12, padding: [16, 16] }); colBtn(U, T, c, '共 5 人');
  const cols = [{ t: '姓名 · 系统账号', w: 140 }, { t: '事业部 · 职级', w: 'fill_container' }, { t: '计薪方式', w: 90 }, { t: '每月工资 CNY', w: 120, r: 1 }, { t: '提成', w: 70 }, { t: '收款账户', w: 150 }, { t: '状态', w: 60 }, { t: '', w: 44 }];
  const row = (n, ac, bu, g, m, a, q, p) => ({ cells: [two(U, T, n, ac, { fw: 600 }), Array.isArray(bu) ? two(U, T, bu[0], bu[1]) : two(U, T, bu, g), m, Array.isArray(a) ? (x) => { const v = box(x, { layout: 'vertical', gap: 2, alignItems: 'end' }); money(U, T, v, a[0]); money(U, T, v, a[1]); } : mut(U, T, a), (x) => tx(x, q ? '参与' : '—', { fill: solid(q ? T.ink : T.faint) }), p, gst(U, T, '在职'), act(U, T, '修改')] });
  table(U, T, c, cols, [
    row('张三', '已关联', '阿里国际站事业部', 'P2 中级专员', '按职级', '5,000.00', 1, '银行卡 **** 1234'),
    row('李四', '已关联', '阿里国际站事业部', 'P1 初级专员', '按职级', '4,500.00', 1, '支付宝 **** 5678'),
    row('王五', '已关联', ['阿里国际站 · M3', '中国制造网 · M3'], '', '固定总额', ['6,000.00', '4,000.00'], 0, '银行卡 **** 2468'),
    row('赵六', '已关联', '阿里国际站事业部', 'M3 组长', '固定总额', '6,000.00', 0, '银行卡 **** 1357'),
    row('钱七', '无账号', '阿里国际站事业部', 'T4', '固定总额', '2,000.00', 0, '微信 **** 8642'),
  ], { h: 62 });
  pager(U, T, c, '第 1–5 条，共 5 条');
}

// ———— G11 修改员工（一人两个岗位）
function staffEdit(T, name) {
  const U = more(T); const { box, tx, btn, primaryBtn } = U; const root = scrim(T, name, 960, 900);
  const { b, f } = U.modal(root, '修改员工', 760, '王五');
  const S = (r, l, v, req, o) => sel(U, T, fieldCol(U, T, r, 'fill_container', l, req), v, o); const F = (r, l, v, req, o) => U.field(fieldCol(U, T, r, 'fill_container', l, req), 'fill_container', '', v, o);
  const a = Row(U, b); F(a, '姓名', '王五', 1); S(a, '系统账号', '王五'); S(a, '全职 / 兼职', '全职', 1); S(a, '入职日期', '2025-05-01', 1, { ic: 'calendar' });
  const h = Row(U, b, { alignItems: 'center' }); sub(U, T, h, '岗位'); tx(h, '每个岗位单独计薪、单独出工资条', { fontSize: 13, fill: solid(T.sub), width: 'fill_container' }); btn(h, '添加岗位', 'plus', { h: 32, fs: 13 });
  for (const [bu, amt, m] of [['阿里国际站事业部', '6,000.00', '2025-05'], ['中国制造网事业部', '4,000.00', '2026-10']]) { const r = Row(U, b, { alignItems: 'end', padding: [14, 16], cornerRadius: 8, fill: solid(T.tonal) }); sel(U, T, fieldCol(U, T, r, 190, '事业部', 1), bu); S(r, '职级', 'M3 组长', 1); S(r, '计薪方式', '固定总额', 1); F(r, '每月合计 CNY', amt, 1); S(r, '开始月份', m, 1); }
  const k = Row(U, b, { alignItems: 'center' }); sub(U, T, k, '收款账户'); 
  const p = Row(U, b); S(p, '收款方式', '银行卡', 1); F(p, '户名', '王五', 1); F(p, '账号', '**** 2468', 1); F(p, '开户行', '示例银行');
  note(U, T, b, 'lock', '账号加密保存，只显示后四位；要改请重新输入完整账号');
  box(f, { width: 'fill_container' }); btn(f, '取消'); primaryBtn(f, '保存');
}

// ———— G10 职级与提成
function grades(T, name) {
  const { main } = fshell(T, 1440, 1100, name, [['工作台', 0], ['工资管理', 1]], '工资管理');
  const U = more(T); const { box, card, tx, btn } = U;
  H20(U, T, main, '工资管理'); TABS(U, T, main, 2);
  const c = card(main, { width: 'fill_container', layout: 'vertical', gap: 12, padding: [16, 16] });
  const t = Row(U, c, { alignItems: 'center' }); tx(t, '职级标准 CNY', { fontSize: 16, fontWeight: 600, fill: solid(T.ink) }); tx(t, '修改后只影响新建的工资表', { fontSize: 13, fill: solid(T.sub), width: 'fill_container' }); btn(t, '新增职级', 'plus', { h: 32, fs: 13 });
  const cols = [{ t: '职级 · 职务', w: 'fill_container' }, { t: '基本工资', w: 88, r: 1 }, { t: '津贴', w: 80, r: 1 }, { t: '保密工资', w: 80, r: 1 }, { t: '固定薪资', w: 90, r: 1 }, { t: '全勤奖', w: 74, r: 1 }, { t: '绩效上限', w: 80, r: 1 }, { t: '薪资上限', w: 90, r: 1 }, { t: '月业绩目标', w: 100, r: 1 }, { t: '', w: 56, r: 1 }];
  const row = (g, n, ...v) => ({ cells: [two(U, T, g, n, { fw: 600 }), mut(U, T, v[0]), mut(U, T, v[1]), mut(U, T, v[2]), bold(U, T, v[3]), mut(U, T, v[4]), mut(U, T, v[5]), bold(U, T, v[6]), mut(U, T, v[7]), act(U, T, '修改')] });
  table(U, T, c, cols, [row('M3', '组长', '3,000.00', '1,200.00', '800.00', '5,000.00', '200.00', '1,200.00', '6,400.00', '200,000.00'), row('P2', '中级专员', '3,000.00', '600.00', '500.00', '4,100.00', '200.00', '700.00', '5,000.00', '150,000.00'), row('P1', '初级专员', '3,000.00', '600.00', '400.00', '4,000.00', '200.00', '300.00', '4,500.00', '120,000.00'), row('P0', '销售助理', '3,000.00', '600.00', '200.00', '3,800.00', '200.00', '200.00', '4,200.00', '—')], { h: 58 });
  const pm = Row(U, c, { alignItems: 'center', gap: 12, padding: [12, 16], cornerRadius: 8, fill: solid(T.tonal) }); tx(pm, '绩效达标线', { fontWeight: 600, fill: solid(T.ink) }); money(U, T, pm, '75%', { fw: 600 }); tx(pm, '当月业绩达到目标的 75% 就发满绩效；没有设目标的默认达标', { fontSize: 13, fill: solid(T.sub), width: 'fill_container' }); act(U, T, '修改')(pm);
  const q = card(main, { width: 'fill_container', layout: 'vertical', gap: 12, padding: [16, 16] });
  const u = Row(U, q, { alignItems: 'center' }); tx(u, '季度提成', { fontSize: 16, fontWeight: 600, fill: solid(T.ink) }); tx(u, '2026 年第四季度起生效 · 比例只看季度销售额，与职级无关', { fontSize: 13, fill: solid(T.sub), width: 'fill_container' }); btn(u, '历史规则', 'history', { h: 32, fs: 13 }); btn(u, '修改规则', 'pencil', { h: 32, fs: 13 });
  const g = Row(U, q, { gap: 16, alignItems: 'start' }); const l = box(g, { width: 'fill_container', layout: 'vertical' });
  table(U, T, l, [{ t: '季度销售额 CNY', w: 'fill_container' }, { t: '全职', w: 90, r: 1, num: 1 }, { t: '兼职', w: 90, r: 1, num: 1 }], [{ cells: ['50 万（含）以上', '2.00%', '4.00%'] }, { cells: ['20 万（含）至 50 万', '1.00%', '2.00%'] }, { cells: ['20 万以下', '0.00%', '0.00%'] }], { h: 48 });
  const r = box(g, { width: 380, layout: 'vertical', gap: 14, padding: [18, 20], cornerRadius: 8, fill: solid(T.tonal) }); sub(U, T, r, '公司利润点低于 20% 时');
  for (const [k, v] of [['全职比例减', '0.40%'], ['兼职比例减', '0.80%']]) { const x = Row(U, r); tx(x, k, { width: 'fill_container', fill: solid(T.sub) }); money(U, T, x, v, { fw: 600 }); }
  tx(r, '利润点取本季度全公司净利率，与经营统计一致。', { fontSize: 13, fill: solid(T.sub), width: 'fill_container', textGrowth: 'fixed-width', lineHeight: 1.5 });
}

// ———— G12 提成详情（系统值 / 手工改过比例）
function commissionDetail(T, name, manual) {
  const U = more(T); const { box, tx, btn } = U; const root = scrim(T, name, 960, manual ? 720 : 960);
  const { b, f } = U.modal(root, '李四 · 第四季度提成', 760, '2026-10 至 2026-12 · 全职 · 阿里国际站事业部');
  equation(U, T, b, [['季度销售额 CNY', '300,000.00'], '×', ['提成比例', manual ? '1.00%' : '0.60%'], '=', ['季度提成 CNY', manual ? '3,000.00' : '1,800.00', null, 1]]);
  const w = box(b, { width: 'fill_container', layout: 'vertical', gap: 10, padding: [14, 16], cornerRadius: 8, fill: solid(T.tonal) });
  const line = (k, d, v, st) => { const r = Row(U, w, { alignItems: 'center' }); tx(r, k, { fontSize: 13, fill: solid(T.sub), width: 84 }); tx(r, d, { fontSize: 13, fill: solid(T.ink), width: 'fill_container' }); money(U, T, r, v, { fs: 13, fw: st ? 600 : 400 }); };
  line('销售额档位', '20 万（含）至 50 万，全职', '1.00%'); line('公司利润点', '18.50%，低于 20%', '−0.40%');
  if (manual) { line('系统比例', '', '0.60%'); U.hr(w); line('手工改为', '原因：试用期约定比例', '1.00%', 1); } else { U.hr(w); line('采用比例', '', '0.60%', 1); }
  const t = box(b, { width: 'fill_container', layout: 'vertical', cornerRadius: 8, clipContent: true });
  const hd = Row(U, t, { height: 40, alignItems: 'center', padding: [0, 16], fill: solid(T.head) });
  for (const [k, wd, r] of [['月份', 'fill_container', 0], ['订单', 60, 1], ['销售额 CNY', 130, 1], ['提成 CNY', 110, 1]]) tx(hd, k, { fontSize: 13, fill: solid(T.sub), width: wd, textAlign: r ? 'right' : 'left' });
  const mrow = (m, n, s, c, open) => { const r = Row(U, t, { height: 48, alignItems: 'center', padding: [0, 16] }); const l = box(r, { width: 'fill_container', layout: 'horizontal', gap: 8, alignItems: 'center' }); U.icon(l, open ? 'chevron-down' : 'chevron-right', 16, T.sub); tx(l, m, { fontWeight: 600, fill: solid(T.ink) }); for (const [v, wd, bo] of [[n, 60], [s, 130], [c, 110, 1]]) { const x = box(r, { width: wd, layout: 'horizontal', justifyContent: 'end' }); money(U, T, x, v, { fw: bo ? 600 : 400 }); } U.hr(t); };
  const C = manual ? ['900.00', '1,020.00', '1,080.00'] : ['540.00', '612.00', '648.00'];
  mrow('10 月', '7', '90,000.00', C[0]); mrow('11 月', '6', '102,000.00', C[1]); mrow('12 月', '5', '108,000.00', C[2], !manual);
  if (!manual) {
    const o = box(t, { width: 'fill_container', layout: 'vertical', padding: [0, 16, 8, 40], fill: solid(T.tonal) });
    const oh = Row(U, o, { height: 36, alignItems: 'center' });
    for (const [k, wd, r] of [['销售订单', 'fill_container', 0], ['销售日期', 100, 0], ['收入', 100, 1], ['退款', 90, 1], ['计入', 110, 1]]) tx(oh, k, { fontSize: 12, fill: solid(T.sub), width: wd, textAlign: r ? 'right' : 'left' });
    for (const [no, d, a, rf, v, un] of [['SO20261203002', '2026-12-03', '32,000.00', '—', '32,000.00'], ['SO20261209001', '2026-12-09', '28,500.00', '—', '28,500.00'], ['SO20261215004', '2026-12-15', '21,500.00', '1,500.00', '20,000.00'], ['SO20261222001', '2026-12-22', '15,500.00', '—', '15,500.00', 1], ['SO20261228003', '2026-12-28', '12,000.00', '—', '12,000.00']]) {
      const r = Row(U, o, { height: 36, alignItems: 'center' }); const l = box(r, { width: 'fill_container', layout: 'horizontal', gap: 8, alignItems: 'center' }); doc(U, T, l, no, 13); if (un) U.label(l, '未结算', T.st.warn);
      tx(r, d, { fontSize: 13, fontFamily: NUM, fill: solid(T.ink), width: 100 });
      for (const [q, wd] of [[a, 100], [rf, 90], [v, 110]]) { const x = box(r, { width: wd, layout: 'horizontal', justifyContent: 'end' }); money(U, T, x, q, { fs: 13, c: q === '—' ? T.faint : T.ink }); }
    }
  }
  const tot = Row(U, t, { height: 48, alignItems: 'center', padding: [0, 16], fill: solid(T.head) }); tx(tot, '合计', { fontWeight: 600, fill: solid(T.ink), width: 'fill_container' });
  for (const [v, wd] of [['18', 60], ['300,000.00', 130], [manual ? '3,000.00' : '1,800.00', 110]]) { const x = box(tot, { width: wd, layout: 'horizontal', justifyContent: 'end' }); money(U, T, x, v, { fw: 600 }); }
  box(f, { width: 'fill_container' }); btn(f, '关闭');
}

// ———— G13 按职级计薪的员工：单独设月业绩目标
function staffGrade(T, name) {
  const U = more(T); const { box, tx, btn, primaryBtn } = U; const root = scrim(T, name, 960, 700);
  const { b, f } = U.modal(root, '修改员工', 760, '李四');
  const S = (r, l, v, req, o) => sel(U, T, fieldCol(U, T, r, 'fill_container', l, req), v, o); const F = (r, l, v, req, o) => U.field(fieldCol(U, T, r, 'fill_container', l, req), 'fill_container', '', v, o);
  const a = Row(U, b); F(a, '姓名', '李四', 1); S(a, '系统账号', '李四'); S(a, '全职 / 兼职', '全职', 1); S(a, '入职日期', '2026-03-01', 1, { ic: 'calendar' });
  const h = Row(U, b, { alignItems: 'center' }); sub(U, T, h, '岗位'); box(h, { width: 'fill_container' }); btn(h, '添加岗位', 'plus', { h: 32, fs: 13 });
  const p = box(b, { width: 'fill_container', layout: 'vertical', gap: 12, padding: [14, 16], cornerRadius: 8, fill: solid(T.tonal) });
  const r = Row(U, p); S(r, '事业部', '阿里国际站事业部', 1); S(r, '职级', 'P1 初级专员', 1); S(r, '计薪方式', '按职级', 1); S(r, '开始月份', '2026-03', 1);
  const q = Row(U, p, { alignItems: 'end' }); F(q, '月业绩目标 CNY', '按职级 120,000.00', 0, { ph: 1 }); const k = box(q, { width: 'fill_container', height: 40, layout: 'horizontal', gap: 8, alignItems: 'center' }); U.sw(k, true); tx(k, '参与提成', { fill: solid(T.ink) }); box(q, { width: 'fill_container', height: 1 }); box(q, { width: 'fill_container', height: 1 });
  sub(U, T, b, '收款账户');
  const y = Row(U, b); S(y, '收款方式', '支付宝', 1); F(y, '户名', '李四', 1); F(y, '账号', '**** 5678', 1);
  box(f, { width: 'fill_container' }); btn(f, '取消'); primaryBtn(f, '保存');
}

sheetList(LIGHT, 'G1 工资表列表');
sheetDetail(LIGHT, 'G2 工资表草稿');
sheetDetail(DARK, 'G2d 工资表草稿');
editLine(LIGHT, 'G3 修改单人工资');
editLine(LIGHT, 'G3b 绩效未达标', 1);
settle(LIGHT, 'G4 结薪确认');
settle(LIGHT, 'G4b 结薪拦截', 1);
sheetDetail(LIGHT, 'G5 部分发放', 1);
pay(LIGHT, 'G6 登记发放');
exportDlg(LIGHT, 'G7 导出');
slip(LIGHT, 'G8 工资条');
staff(LIGHT, 'G9 薪资档案');
grades(LIGHT, 'G10 职级与提成');
staffEdit(LIGHT, 'G11 修改员工');
commissionDetail(LIGHT, 'G12 提成详情');
commissionDetail(LIGHT, 'G12b 手工改过', 1);
staffGrade(LIGHT, 'G13 按人设目标');
