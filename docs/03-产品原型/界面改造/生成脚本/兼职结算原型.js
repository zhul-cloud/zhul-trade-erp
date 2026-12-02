// openspec part-time-sourcing-settlement 原型：财务管理 → 兼职结算（待结算 / 每日 / 结算单）、结算弹窗、单价设置、结算单详情。
// 单独用 op design 生成；令牌取自 src/theme/palette.ts（浅色、深色），内容宽 1060 按本机 1366 带侧栏；列表骨架照「列表页统一规范」，详情照 DocColumns（主栏 + 侧栏 340）。数据为示意。
const F = 'Public Sans';
const fill = (c) => [{ type: 'solid', color: c }];
const THEMES = {
  light: { key: 'light', canvas: '#F4F6F8', scrim: '#8D9298', card: '#FFFFFF', inset: '#F7F8FA', head: '#F9FAFB', track: '#E9ECEF', hairline: '#E5E8EB', control: '#D3D5D8', ink: '#212B36', sub: '#3E4750', mute: '#637381', faint: '#919EAB', green: '#118D57', greenSoft: '#DCF6E5', orange: '#B76E00', orangeMain: '#FFAB00', orangeSoft: '#FFF2D6', red: '#B71D18', neutralSoft: '#ECEEF0', primary: '#FDA92D', primaryLine: '#FED08A', link: '#B76E00', primarySoft: '#FFF5E6', chart: '#FDA92D', chartSoft: '#FEDEAE',
    shadow: [{ type: 'shadow', offsetX: 0, offsetY: 12, blur: 24, spread: -4, color: 'rgba(145,158,171,0.12)' }],
    modalShadow: [{ type: 'shadow', offsetX: 0, offsetY: 24, blur: 38, spread: 3, color: 'rgba(145,158,171,0.14)' }, { type: 'shadow', offsetX: 0, offsetY: 9, blur: 46, spread: 8, color: 'rgba(145,158,171,0.12)' }], stroke: null },
  dark: { key: 'dark', canvas: '#0A0A0A', scrim: '#050505', card: '#1A1A1A', inset: '#232323', head: '#222222', track: '#262626', hairline: '#2A2A2A', control: '#4A4A4A', ink: '#F5F5F5', sub: '#E0E0E0', mute: '#A0A0A0', faint: '#6E6E6E', green: '#22C55E', greenSoft: '#1B3525', orange: '#FFAB00', orangeMain: '#FFAB00', orangeSoft: '#3F3116', red: '#FF6A47', neutralSoft: '#2F2F2F', primary: '#FDA92D', primaryLine: '#7A5A2A', link: '#FDA92D', primarySoft: '#3E311D', chart: '#FDA92D', chartSoft: '#7A5A2A',
    shadow: [], modalShadow: [], stroke: { thickness: 1, align: 'inside', fill: fill('#2A2A2A') } },
};
const W = 1060;

function kit(C) {
  const T = (p, content, o = {}) => I(p, { type: 'text', name: 'fill=' + (o.color || C.sub), content, fontFamily: F, fontSize: o.size || 14, fontWeight: o.weight || 400, lineHeight: 1.5, fill: fill(o.color || C.sub), ...(o.w ? { width: o.w, textGrowth: 'fixed-width' } : {}) });
  const H = (p, gap = 6, o = {}) => I(p, { type: 'frame', layout: 'horizontal', gap, alignItems: 'center', ...o });
  const V = (p, gap = 0, o = {}) => I(p, { type: 'frame', layout: 'vertical', gap, ...o });
  const icon = (p, n, s, c) => I(p, { type: 'icon_font', name: 'fill=' + c, iconFontName: n, width: s, height: s, fill: fill(c) });
  const pill = (p, text, bg, fg) => { const b = H(p, 4, { height: 22, padding: [0, 8], cornerRadius: 4, fill: fill(bg) }); T(b, text, { size: 12, weight: 600, color: fg }); return b; };
  const card = (p, w, o = {}) => V(p, 12, { width: w, padding: 20, cornerRadius: 10, fill: fill(C.card), effects: C.shadow, ...(C.stroke ? { stroke: C.stroke } : {}), ...o });
  const primaryBtn = (p, t, ic) => { const b = H(p, 6, { height: 36, padding: [0, 16], cornerRadius: 8, fill: fill(C.primary) }); if (ic) icon(b, ic, 16, '#FFFFFF'); T(b, t, { weight: 600, color: '#FFFFFF' }); return b; };
  const smallPrimary = (p, t) => { const b = H(p, 0, { height: 28, padding: [0, 12], cornerRadius: 6, fill: fill(C.primary) }); T(b, t, { size: 13, weight: 600, color: '#FFFFFF' }); return b; };
  const textBtn = (p, t, c, ic) => { const b = H(p, 4, { height: 36, padding: [0, 10], cornerRadius: 8 }); if (ic) icon(b, ic, 16, c || C.sub); T(b, t, { weight: 500, color: c || C.sub }); return b; };
  const outlineBtn = (p, t, ic) => { const b = H(p, 6, { height: 36, padding: [0, 14], cornerRadius: 8, stroke: { thickness: 1, align: 'inside', fill: fill(C.control) } }); if (ic) icon(b, ic, 16, C.sub); T(b, t, { weight: 500, color: C.ink }); return b; };
  const input = (p, w, text, o = {}) => { const b = H(p, 6, { width: w, height: 32, padding: [0, 11], cornerRadius: 6, fill: fill(C.card), stroke: { thickness: 1, align: 'inside', fill: fill(o.focus ? C.primary : C.control) } }); if (o.prefix) T(b, o.prefix, { size: 13, color: C.mute }); T(b, text, { size: 13, color: o.ph ? C.faint : C.ink }); if (o.sel || o.date) { H(b, 0, { width: 'fill_container' }); icon(b, o.sel ? 'chevron-down' : 'calendar', 14, C.mute); } return b; };
  const field = (p, label, value, o = {}) => {
    const fw = V(p, 6, { width: o.w || 'fill_container' });
    const lb = H(fw, 4); if (o.req) T(lb, '*', { size: 13, color: C.red }); T(lb, label, { size: 13, weight: 500, color: C.sub });
    input(fw, 'fill_container', value, o);
    if (o.hint) T(fw, o.hint, { size: 12, color: C.mute });
    return fw;
  };
  const modal = (p, title, w = 600) => {
    const m = V(p, 0, { width: w, cornerRadius: 8, fill: fill(C.card), effects: C.modalShadow, ...(C.stroke ? { stroke: C.stroke } : {}) });
    const h = H(m, 8, { width: 'fill_container', padding: [20, 20, 4, 24] });
    T(h, title, { size: 18, weight: 600, color: C.ink, w: w - 90 }); icon(h, 'x', 18, C.mute);
    const b = V(m, 16, { width: 'fill_container', padding: [16, 24, 8, 24] });
    const f = H(m, 8, { width: 'fill_container', padding: [12, 20, 20, 24] });
    return { m, b, f };
  };
  return { T, H, V, icon, pill, card, primaryBtn, smallPrimary, textBtn, outlineBtn, input, field, modal };
}

const page = (name, C) => I(null, { type: 'frame', name, layout: 'vertical', gap: 16, padding: 32, width: W + 64, fill: fill(C.canvas) });
const board = (name, C, w) => I(null, { type: 'frame', name, width: w, layout: 'horizontal', gap: 32, padding: 40, alignItems: 'start', fill: fill(C.scrim) });

// 页头：标题 + 右侧汇总（1–2 个指标写在标题同一行）+ 单价设置；下面是下划线页签
function header(K, C, root, tab) {
  const { T, H, V, icon, outlineBtn } = K;
  const hd = H(root, 24, { width: W });
  T(hd, '兼职结算', { size: 20, weight: 600, color: C.ink });
  H(hd, 0, { width: 'fill_container' });
  const m = (k, v) => { const b = H(hd, 8); T(b, k, { size: 13, color: C.mute }); T(b, v, { size: 16, weight: 600, color: C.ink }); };
  m('待结算', '31 件');
  m('金额', 'CNY 93.00');
  outlineBtn(hd, '计件单价 ¥3.00', 'settings-2');
  const tw = V(root, 0, { width: W });
  const tabs = H(tw, 24, { width: W, height: 40, alignItems: 'end' });
  [['待结算 2', 0], ['每日', 1], ['结算单', 2]].forEach(([t, i]) => {
    const on = i === tab;
    const b = V(tabs, 0, { height: 40, justifyContent: 'end' });
    const lab = V(b, 0, { height: 38, justifyContent: 'center' });
    T(lab, t, { weight: on ? 600 : 400, color: on ? C.ink : C.mute });
    I(b, { type: 'frame', width: 'fill_container', height: 2, cornerRadius: 1, ...(on ? { fill: fill(C.primary) } : {}) });
  });
  I(tw, { type: 'frame', width: W, height: 1, fill: fill(C.hairline) });
}

// 搜索条件区（一行）
function filters(K, C, root, items) {
  const { H, V, input, outlineBtn, primaryBtn, T } = K;
  const f = H(root, 12, { width: W, padding: [16, 20], cornerRadius: 10, fill: fill(C.card), effects: C.shadow, ...(C.stroke ? { stroke: C.stroke } : {}) });
  for (const [w, prefix, v, o] of items) input(f, w, v, { prefix, ...(o || {}) });
  H(f, 0, { width: 'fill_container' });
  outlineBtn(f, '重置'); primaryBtn(f, '查询');
}

// 表格工具
function table(K, C, parent, cols, rows, o = {}) {
  const { H, V, T } = K;
  if (!o.noHead) {
    const hr = H(parent, 0, { width: 'fill_container', height: 40, fill: fill(C.head) });
    cols.forEach(([t, w, r]) => { const x = H(hr, 0, { width: w, padding: [0, 12], justifyContent: r ? 'end' : 'start' }); T(x, t, { size: 13, color: C.mute }); });
  }
  rows.forEach((row, k) => {
    if (k > 0 || o.noHead) I(parent, { type: 'frame', width: 'fill_container', height: 1, fill: fill(C.hairline) });
    const tr = H(parent, 0, { width: 'fill_container', height: o.h || 60, ...(row.bg ? { fill: fill(row.bg) } : {}) });
    cols.forEach(([, w, r], i) => {
      const c = V(tr, 2, { width: w, padding: [0, 12], justifyContent: 'center', alignItems: r ? 'end' : 'start' });
      const v = row.cells[i];
      if (typeof v === 'function') v(c); else if (v != null) T(c, v, { color: C.ink });
    });
  });
}

// ———— J1 待结算：按人分组，展开看每一件
function pending(name, C) {
  const K = kit(C); const { T, H, V, icon, card, smallPrimary } = K;
  const root = page(name, C);
  header(K, C, root, 0);
  filters(K, C, root, [[200, '兼职', '全部', { sel: 1 }], [300, '审核通过日期', '2026-11-01 ~ 2026-12-01', { date: 1 }]]);
  const mc = card(root, W, { gap: 0, padding: 0, clipContent: true });
  const op = H(mc, 8, { width: 'fill_container', height: 52, padding: [0, 20] });
  T(op, '共 2 人', { size: 13, color: C.mute });
  const cols = [['兼职', 200], ['件数', 100, 1], ['金额', 140, 1], ['审核通过日期', 220], ['上次结算', 240], ['操作', 160]];
  const two = (a, b, bc) => (c) => { T(c, a, { color: C.ink }); T(c, b, { size: 12, color: bc || C.mute }); };
  const lastJz = (c) => { T(c, 'JZ20261101001', { color: C.link }); T(c, '10-31 · CNY 51.00', { size: 12, color: C.mute }); };
  const person = (nm, open) => (c) => { const h = H(c, 6); icon(h, open ? 'chevron-down' : 'chevron-right', 16, C.mute); T(h, nm, { weight: 600, color: C.ink }); };
  const act = (c) => { T(c, '结算', { weight: 600, color: C.link }); };
  table(K, C, mc, cols, [
    { cells: [person('王小雨', true), '23', 'CNY 69.00', '11-03 ～ 11-30', lastJz, act] },
  ]);
  // 展开行：每一件（卡内浅灰，见「层级与表面」）
  const ex = V(mc, 0, { width: 'fill_container', padding: [8, 20, 12, 44], fill: fill(C.inset) });
  const sub = [['审核通过日期', 130], ['任务编号', 170], ['询盘号', 170], ['品牌 · 品类', 260], ['型号数', 80, 1], ['单价', 100, 1]];
  const sh = H(ex, 0, { width: 'fill_container', height: 36 });
  sub.forEach(([t, w, r]) => { const x = H(sh, 0, { width: w, padding: [0, 12], justifyContent: r ? 'end' : 'start' }); T(x, t, { size: 12, color: C.mute }); });
  [['11-30', 'IQ20261130012A', 'IQ20261130012', 'Siemens · PLC', '5'], ['11-29', 'IQ20261129004B', 'IQ20261129004', 'Omron · 传感器', '2'], ['11-28', 'IQ20261128021A', 'IQ20261128021', 'Schneider Electric · 接触器', '8']].forEach((r) => {
    I(ex, { type: 'frame', width: 'fill_container', height: 1, fill: fill(C.hairline) });
    const tr = H(ex, 0, { width: 'fill_container', height: 40 });
    sub.forEach(([, w, rt], i) => { const x = H(tr, 0, { width: w, padding: [0, 12], justifyContent: rt ? 'end' : 'start' }); const v = i === 5 ? 'CNY 3.00' : r[i]; T(x, v, { size: 13, weight: i === 1 ? 600 : 400, color: i === 1 || i === 2 ? C.link : C.ink }); });
  });
  const more = H(ex, 4, { height: 36, padding: [0, 12] }); T(more, '共 23 件，显示最近 3 件 · 查看全部', { size: 12, color: C.link });
  table(K, C, mc, cols, [
    { cells: [person('李佳', false), '8', 'CNY 24.00', '11-12 ～ 11-29', (c) => T(c, '还没有结算过', { color: C.mute }), act] },
  ], { noHead: true });
  T(root, '待结算按人一行，点姓名展开看每一件；「结算」打开结算弹窗。计件按「一个询价任务、一个兼职」算，审核通过时记下，单价按记下时的。', { size: 12, color: C.mute, w: W });
  return root;
}

// ———— J1b 每日：各人每天的件数与金额
function daily(name, C) {
  const K = kit(C); const { T, H, V, card } = K;
  const root = page(name, C);
  header(K, C, root, 1);
  filters(K, C, root, [[200, '兼职', '全部', { sel: 1 }], [300, '审核通过日期', '2026-11-24 ~ 2026-11-30', { date: 1 }]]);
  const mc = card(root, W, { gap: 0, padding: 0, clipContent: true });
  const op = H(mc, 8, { width: 'fill_container', height: 52, padding: [0, 20] }); T(op, '7 天 · 共 12 件 · CNY 36.00', { size: 13, color: C.mute });
  const cols = [['日期', 220], ['王小雨', 260, 1], ['李佳', 260, 1], ['合计', 320, 1]];
  const c2 = (n, a) => (c) => { if (n === '0') { T(c, '—', { color: C.faint }); return; } T(c, n + ' 件', { color: C.ink }); T(c, a, { size: 12, color: C.mute }); };
  const rows = [['11-30 周日', '2', '1'], ['11-29 周六', '1', '2'], ['11-28 周五', '3', '0'], ['11-27 周四', '0', '1'], ['11-26 周三', '1', '0'], ['11-25 周二', '0', '0'], ['11-24 周一', '1', '0']];
  table(K, C, mc, cols, rows.map(([d, a, b]) => ({ cells: [d, c2(a, 'CNY ' + (a * 3).toFixed(2)), c2(b, 'CNY ' + (b * 3).toFixed(2)), c2(String(+a + +b), 'CNY ' + ((+a + +b) * 3).toFixed(2))] })), { h: 56 });
  const ft = H(mc, 0, { width: 'fill_container', height: 48, fill: fill(C.head) });
  [['合计', 220], ['8 件 · CNY 24.00', 260, 1], ['4 件 · CNY 12.00', 260, 1], ['12 件 · CNY 36.00', 320, 1]].forEach(([t, w, r]) => { const x = H(ft, 0, { width: w, padding: [0, 12], justifyContent: r ? 'end' : 'start' }); T(x, t, { weight: 600, color: C.ink }); });
  return root;
}

// ———— J1c 结算单列表（单据页统一规范：单号 · 日期、对方、状态、金额、进度/明细、来源单号）
function settlements(name, C) {
  const K = kit(C); const { T, H, V, card, pill, icon } = K;
  const root = page(name, C);
  header(K, C, root, 2);
  filters(K, C, root, [[260, '关键词', '单号、兼职姓名', { ph: 1 }], [200, '状态', '全部', { sel: 1 }], [300, '付款日期', '开始 ~ 结束', { date: 1, ph: 1 }]]);
  const mc = card(root, W, { gap: 0, padding: 0, clipContent: true });
  const op = H(mc, 8, { width: 'fill_container', height: 52, padding: [0, 20] }); T(op, '共 3 张', { size: 13, color: C.mute }); H(op, 0, { width: 'fill_container' });
  const lb = H(op, 4, { height: 28, padding: [0, 8] }); icon(lb, 'columns-3', 16, C.sub); T(lb, '列', { size: 13, color: C.sub });
  const cols = [['单号 · 付款日期', 190], ['兼职', 150], ['状态', 100], ['金额', 140, 1], ['件数 · 结算期间', 200], ['生成的费用单', 180], ['操作', 100]];
  const two = (a, b, o = {}) => (c) => { T(c, a, { weight: o.b ? 600 : 400, color: o.link ? C.link : C.ink }); T(c, b, { size: 12, color: C.mute }); };
  const st = (t, bg, fg) => (c) => pill(c, t, bg, fg);
  const acts = (c) => { const h = H(c, 4); const b = H(h, 0, { width: 32, height: 32, cornerRadius: 16, justifyContent: 'center' }); icon(b, 'eye', 18, C.sub); };
  table(K, C, mc, cols, [
    { cells: [two('JZ20261201002', '2026-12-01', { b: 1, link: 1 }), '李佳', st('有效', C.greenSoft, C.green), 'CNY 24.00', two('8 件', '11-12 ～ 11-29'), two('FE20261201004', '人员工资', { link: 1 }), acts] },
    { cells: [two('JZ20261201001', '2026-12-01', { b: 1, link: 1 }), '王小雨', st('有效', C.greenSoft, C.green), 'CNY 69.00', two('23 件', '11-03 ～ 11-30'), two('FE20261201003', '人员工资', { link: 1 }), acts] },
    { cells: [two('JZ20261101001', '2026-10-31', { b: 1, link: 1 }), '王小雨', st('已作废', C.neutralSoft, C.mute), (c) => T(c, 'CNY 51.00', { color: C.faint }), two('17 件', '10-08 ～ 10-31'), two('FE20261031002', '人员工资 · 已作废', { link: 1 }), acts] },
  ]);
  return root;
}

// ———— 结算弹窗
function settleDialog(p, C) {
  const K = kit(C); const { T, H, V, icon, field, modal, textBtn, primaryBtn } = K;
  const M = modal(p, '结算 · 王小雨');
  const g0 = H(M.b, 16, { width: 'fill_container', alignItems: 'end' });
  field(g0, '结算到', '2026-11-30', { req: 1, date: 1, w: 240 });
  const s = H(g0, 16, { width: 'fill_container', height: 54, padding: [8, 16], cornerRadius: 8, fill: fill(C.inset) });
  const kv = (k, v) => { const c = V(s, 2); T(c, k, { size: 12, color: C.mute }); T(c, v, { size: 16, weight: 700, color: C.ink }); };
  kv('件数', '23'); kv('金额', 'CNY 69.00');
  const per = V(s, 2); T(per, '期间', { size: 12, color: C.mute }); T(per, '11-03 ～ 11-30', { size: 13, color: C.ink });
  const g1 = H(M.b, 16, { width: 'fill_container', alignItems: 'start' });
  field(g1, '付款日期', '2026-12-01', { req: 1, date: 1 });
  field(g1, '我方付款账户', '招商银行 · 张总 ****1234（对私）', { req: 1, sel: 1 });
  const g2 = H(M.b, 16, { width: 'fill_container', alignItems: 'start' });
  field(g2, '对方收款方式', '支付宝', { req: 1, sel: 1 });
  field(g2, '户名', '王小雨', { req: 1 });
  field(M.b, '账号', '138 0000 1234', { req: 1, hint: '按上次结算（JZ20261101001）带出，可以改' });
  const up = V(M.b, 6, { width: 'fill_container' });
  const lb = H(up, 4); T(lb, '*', { size: 13, color: C.red }); T(lb, '转账凭证', { size: 13, weight: 500, color: C.sub });
  const files = H(up, 8);
  const th = V(files, 4, { width: 88, height: 88, cornerRadius: 8, fill: fill(C.inset), justifyContent: 'center', alignItems: 'center', stroke: { thickness: 1, align: 'inside', fill: fill(C.hairline) } }); icon(th, 'image', 22, C.mute); T(th, '支付宝转账.png', { size: 11, color: C.mute });
  const add = V(files, 4, { width: 88, height: 88, cornerRadius: 8, justifyContent: 'center', alignItems: 'center', stroke: { thickness: 1, align: 'inside', dashPattern: [4, 3], fill: fill(C.control) } }); icon(add, 'plus', 18, C.mute); T(add, '上传', { size: 12, color: C.mute });
  field(M.b, '备注（选填）', '', { ph: 1 });
  const n = H(M.f, 6, { width: 'fill_container' }); icon(n, 'receipt', 14, C.mute); T(n, '保存后生成私对私费用单（人员工资 · 公共）', { size: 12, color: C.mute });
  textBtn(M.f, '取消'); primaryBtn(M.f, '结算');
  return M.m;
}

// 单价设置（小弹窗）与并发提示
function priceDialog(p, C) {
  const K = kit(C); const { T, H, V, icon, field, modal, textBtn, primaryBtn } = K;
  const M = modal(p, '计件单价', 420);
  field(M.b, '每个询价任务', '3.00', { req: 1, prefix: 'CNY', focus: 1 });
  const n = H(M.b, 6, { width: 'fill_container', padding: [10, 12], cornerRadius: 8, fill: fill(C.inset) }); icon(n, 'info', 14, C.mute);
  T(n, '只影响之后审核通过的任务；已记下的计件按原价', { size: 13, color: C.mute });
  H(M.f, 0, { width: 'fill_container' }); textBtn(M.f, '取消'); primaryBtn(M.f, '保存');
  return M.m;
}

// ———— 结算单详情（DocColumns：主栏基本信息 → 明细 → 备注与附件；侧栏关联单据、操作日志）
function detail(name, C) {
  const K = kit(C); const { T, H, V, icon, card, pill, textBtn, outlineBtn } = K;
  const root = page(name, C);
  const hd = H(root, 12, { width: W });
  const ht = V(hd, 4, { width: 'fill_container' });
  const t1 = H(ht, 10); T(t1, 'JZ20261201001', { size: 20, weight: 600, color: C.ink }); pill(t1, '有效', C.greenSoft, C.green);
  const t2 = H(ht, 6); T(t2, '王小雨 · 来源单号 — · 张总 · 2026-12-01 10:20', { size: 13, color: C.mute });
  const mb = H(hd, 4, { height: 36, padding: [0, 12], cornerRadius: 8, stroke: { thickness: 1, align: 'inside', fill: fill(C.control) } }); T(mb, '更多', { weight: 500, color: C.ink }); icon(mb, 'chevron-down', 16, C.sub);
  const cols = H(root, 16, { width: W, alignItems: 'start' });
  const main = V(cols, 16, { width: 'fill_container' });
  const side = V(cols, 16, { width: 340 });
  // 基本信息
  const b = card(main, 'fill_container', { gap: 12 });
  T(b, '基本信息', { size: 16, weight: 600, color: C.ink });
  const grid = H(b, 16, { width: 'fill_container', alignItems: 'start' });
  const colA = V(grid, 10, { width: 'fill_container' }); const colB = V(grid, 10, { width: 'fill_container' });
  const kv = (p, k, v) => { const r = V(p, 2); T(r, k, { size: 12, color: C.mute }); T(r, v, { color: C.ink }); };
  kv(colA, '结算期间', '2026-11-03 ～ 2026-11-30'); kv(colA, '件数 · 金额', '23 件 · CNY 69.00'); kv(colA, '付款日期', '2026-12-01');
  kv(colB, '我方付款账户', '招商银行 · 张总 ****1234（对私）'); kv(colB, '对方收款账户', '支付宝 · 王小雨 · 138****1234'); kv(colB, '费用', '人员工资 · 公共');
  // 明细
  const d = card(main, 'fill_container', { gap: 0, padding: 0, clipContent: true });
  const dh = H(d, 8, { width: 'fill_container', height: 52, padding: [0, 20] }); T(dh, '计件明细', { size: 16, weight: 600, color: C.ink }); T(dh, '23 件', { size: 12, color: C.mute });
  const sub = [['审核通过日期', 110], ['任务编号 · 询盘号', 200], ['品牌 · 品类', 180, 0], ['型号数', 70, 1], ['单价', 104, 1]];
  const two = (a, b2) => (c) => { T(c, a, { weight: 600, color: C.link }); T(c, b2, { size: 12, color: C.mute }); };
  table(K, C, d, sub, [
    { cells: ['11-30', two('IQ20261130012A', 'IQ20261130012'), 'Siemens · PLC', '5', 'CNY 3.00'] },
    { cells: ['11-29', two('IQ20261129004B', 'IQ20261129004'), 'Omron · 传感器', '2', 'CNY 3.00'] },
    { cells: ['11-28', two('IQ20261128021A', 'IQ20261128021'), 'Schneider · 接触器', '8', 'CNY 3.00'] },
  ], { h: 56 });
  const more = H(d, 4, { height: 44, padding: [0, 20] }); T(more, '共 23 件 · 第 1 / 3 页', { size: 12, color: C.mute });
  // 备注与附件
  const a = card(main, 'fill_container', { gap: 10 });
  T(a, '附件与备注', { size: 16, weight: 600, color: C.ink });
  const files = H(a, 8);
  const th = V(files, 4, { width: 88, height: 88, cornerRadius: 8, fill: fill(C.inset), justifyContent: 'center', alignItems: 'center', stroke: { thickness: 1, align: 'inside', fill: fill(C.hairline) } }); icon(th, 'image', 22, C.mute); T(th, '支付宝转账.png', { size: 11, color: C.mute });
  T(a, '备注：11 月计件', { size: 13, color: C.sub });
  // 侧栏：关联单据、操作日志
  const r = card(side, 'fill_container', { gap: 10 });
  T(r, '关联单据', { size: 16, weight: 600, color: C.ink });
  const link = (k, v, s) => { const l = V(r, 2); T(l, k, { size: 12, color: C.mute }); const h = H(l, 6); T(h, v, { weight: 600, color: C.link }); if (s) T(h, s, { size: 12, color: C.mute }); };
  link('生成的费用单', 'FE20261201003', '人员工资 · CNY 69.00'); link('私对私付款单', 'PY20261201006', '已付');
  const lg = card(side, 'fill_container', { gap: 10 });
  T(lg, '操作日志', { size: 16, weight: 600, color: C.ink });
  [['12-01 10:20', '张总', '结算 23 件 CNY 69.00，生成费用单 FE20261201003'], ['12-01 10:21', '张总', '上传附件 支付宝转账.png']].forEach(([t, u, x]) => { const l = V(lg, 2); T(l, t + ' · ' + u, { size: 12, color: C.mute }); T(l, x, { size: 13, color: C.ink, w: 300 }); });
  T(root, '「更多」里是「作废」：私对私付款未作废时提示「请先在付款单里作废这笔私对私付款」；作废后费用单一起作废，这 23 件回到待结算。', { size: 12, color: C.mute, w: W });
  return root;
}

pending('J1 兼职结算-待结算-浅色', THEMES.light);
pending('J2 兼职结算-待结算-深色', THEMES.dark);
daily('J1b 兼职结算-每日-浅色', THEMES.light);
settlements('J1c 兼职结算-结算单-浅色', THEMES.light);
let s = board('J3 结算弹窗与单价设置-浅色', THEMES.light, 1180); settleDialog(s, THEMES.light); priceDialog(s, THEMES.light);
s = board('J4 结算弹窗与单价设置-深色', THEMES.dark, 1180); settleDialog(s, THEMES.dark); priceDialog(s, THEMES.dark);
detail('J5 兼职结算单详情-浅色', THEMES.light);
detail('J6 兼职结算单详情-深色', THEMES.dark);
