// openspec feedback-1215 原型：登记商机地址、无货分析按客户与业务员、清单选图。绘图工具取自 交付跟进原型.js。
try {
const F = 'Public Sans';
const fill = (c) => [{ type: 'solid', color: c }];
const THEMES = {
  light: { key: 'light', canvas: '#F4F6F8', scrim: '#868788', card: '#FFFFFF', inset: '#F7F8FA', head: '#F9FAFB', track: '#E9ECEF', hairline: '#E5E8EB', control: '#D3D5D8', ink: '#212B36', sub: '#3E4750', mute: '#637381', faint: '#919EAB', green: '#22C55E', greenInk: '#0F8350', greenSoft: '#DCF6E5', orange: '#B76E00', orangeMain: '#FFAB00', orangeSoft: '#FFF2D6', red: '#FF5630', redInk: '#B71D18', redSoft: '#FFE4DE', neutralSoft: '#ECEEF0', primary: '#FDA92D', link: '#FDA92D', primarySoft: '#FFF5E6', photo: '#DDE1E6', photoIcon: '#B8C0CA', tip: '#212B36', tipInk: '#FFFFFF',
    shadow: [{ type: 'shadow', offsetX: 0, offsetY: 0, blur: 2, spread: 0, color: 'rgba(145,158,171,0.2)' }, { type: 'shadow', offsetX: 0, offsetY: 12, blur: 24, spread: -4, color: 'rgba(145,158,171,0.12)' }],
    drawerShadow: [{ type: 'shadow', offsetX: -12, offsetY: 0, blur: 38, spread: 0, color: 'rgba(33,43,54,0.16)' }], edge: null },
  dark: { key: 'dark', canvas: '#0A0A0A', scrim: '#050505', card: '#1A1A1A', inset: '#232323', head: '#222222', track: '#262626', hairline: '#2A2A2A', control: '#4A4A4A', ink: '#F5F5F5', sub: '#E0E0E0', mute: '#A0A0A0', faint: '#6E6E6E', green: '#22C55E', greenInk: '#22C55E', greenSoft: '#1B3525', orange: '#FFAB00', orangeMain: '#FFAB00', orangeSoft: '#3F3116', red: '#FF6A47', redInk: '#FF6A47', redSoft: '#3F241E', neutralSoft: '#2F2F2F', primary: '#FDA92D', link: '#FDA92D', primarySoft: '#3E311D', photo: '#33383F', photoIcon: '#555C66', tip: '#2C2C2C', tipInk: '#F5F5F5',
    shadow: [], drawerShadow: [], edge: '#2A2A2A' },
};

// ———————————————— 示意数据（同一张订单 SO20261205003 / PI FWPI20261203002，8 个型号、130 件）
const ITEMS = [
  { no: 1, m: '6ES7214-1AG40-0XB0', cm: 'CPU1214C', b: 'Siemens', c: 'PLC', q: 20, a: 20, ph: 3, src: '验货' },
  { no: 2, m: '6ES7223-1PL32-0XB0', b: 'Siemens', c: '扩展模块', q: 20, a: 20, ph: 3, src: '验货' },
  { no: 3, m: 'E3Z-D61', b: 'Omron', c: '光电传感器', q: 30, a: 30, ph: 2, src: '营销实拍' },
  { no: 4, m: '6ES7231-4HD32-0XB0', b: 'Siemens', c: '模拟量模块', q: 6, a: 6, ph: 3, src: '验货' },
  { no: 5, m: '6ES7232-4HD32-0XB0', b: 'Siemens', c: '模拟量模块', q: 4, a: 4, ph: 1, src: '验货' },
  { no: 6, m: 'ATV320U15N4B', b: 'Schneider', c: '变频器', q: 10, a: 4, ph: 2, src: '验货', base: '2026-12-16', basis: '在途 · 顺丰 预计 12-16 到', buf: 3, final: '2026-12-19' },
  { no: 7, m: 'HG-KR43J', b: 'Mitsubishi', c: '伺服电机', q: 20, a: 0, ph: 0, base: '2026-12-21', basis: '已下单 · 预计 12-18 发货 + 3 天', buf: 5, final: '2026-12-26' },
  { no: 8, m: 'MR-J4-40A', b: 'Mitsubishi', c: '伺服驱动器', q: 20, a: 0, ph: 0, base: '2026-12-11', basis: '在途已超时（预计 12-11）', late: 1 },
];
const BOXES = [
  { no: 1, dim: '55 × 40 × 30', gw: '30.00', nw: '28.40', items: [[1, 20], [2, 20]], ph: 2 },
  { no: 2, dim: '55 × 40 × 30', gw: '28.50', nw: '27.00', items: [[3, 30], [6, 4]], ph: 1 },
  { no: 3, dim: '60 × 40 × 35', gw: '28.00', nw: '25.80', items: [[4, 6], [5, 4]], ph: 0 },
];

function kit(C) {
  const T = (p, content, o = {}) => I(p, { type: 'text', name: 'fill=' + (o.color || C.sub), content, fontFamily: F, fontSize: o.size || 14, fontWeight: o.weight || 400, lineHeight: 1.5, fill: fill(o.color || C.sub), ...(o.w ? { width: o.w, textGrowth: 'fixed-width' } : {}), ...(o.align ? { textAlign: o.align } : {}) });
  const H = (p, gap = 6, o = {}) => I(p, { type: 'frame', layout: 'horizontal', gap, alignItems: 'center', ...o });
  const V = (p, gap = 0, o = {}) => I(p, { type: 'frame', layout: 'vertical', gap, ...o });
  const line = (c) => ({ stroke: { thickness: 1, align: 'inside', fill: fill(c) } });
  const edge = C.edge ? line(C.edge) : {};
  const icon = (p, n, s, c) => { const w = I(p, { type: 'frame', width: s, height: s + 2, layout: 'vertical', justifyContent: 'end' }); return I(w, { type: 'icon_font', name: 'fill=' + c, iconFontName: n, width: s, height: s, fill: fill(c) }); };
  const grow = (p) => H(p, 0, { width: 'fill_container' });
  const card = (p, w, o = {}) => V(p, 12, { width: w, padding: 20, cornerRadius: 10, fill: fill(C.card), effects: C.shadow, ...edge, ...o });
  const primaryBtn = (p, t, ic, o = {}) => { const b = H(p, 6, { height: o.h || 36, padding: [0, 16], cornerRadius: 8, fill: fill(o.dim ? C.primarySoft : C.primary) }); if (ic) icon(b, ic, 16, o.dim ? C.primary : '#FFFFFF'); T(b, t, { size: o.size || 14, weight: 600, color: o.dim ? C.primary : '#FFFFFF' }); return b; };
  const ghostBtn = (p, t, o = {}) => { const b = H(p, 6, { height: o.h || 36, padding: [0, o.pad || 14], cornerRadius: 8, fill: fill(C.card), ...line(C.control) }); if (o.ic) icon(b, o.ic, 14, C.sub); if (t) T(b, t, { size: o.size || 14, weight: 500, color: C.ink }); return b; };
  const hr = (p) => I(p, { type: 'frame', width: 'fill_container', height: 1, fill: fill(C.hairline) });
  const photo = (p, s) => { const f = H(p, 0, { width: s, height: s, cornerRadius: 6, justifyContent: 'center', fill: fill(C.photo) }); icon(f, 'image', Math.max(12, Math.round(s / 4)), C.photoIcon); return f; };
  const addTile = (p, s, t) => { const f = V(p, 2, { width: s, height: s, cornerRadius: 6, justifyContent: 'center', alignItems: 'center', fill: fill(C.card), ...line(C.control) }); icon(f, 'plus', 16, C.mute); if (t) T(f, t, { size: 12, color: C.mute }); return f; };
  const bar = (p, w, ratio) => { const t = H(p, 0, { width: w, height: 6, cornerRadius: 3, fill: fill(C.track) }); if (ratio > 0) I(t, { type: 'frame', width: Math.max(4, Math.round(w * ratio)), height: 6, cornerRadius: 3, fill: fill(C.primary) }); return t; };
  const input = (p, w, v, o = {}) => { const b = H(p, 6, { width: w, height: 32, padding: [0, 10], cornerRadius: 6, fill: fill(C.card), ...line(o.focus ? C.primary : C.control) }); if (o.ic) icon(b, o.ic, 14, C.mute); if (o.prefix) T(b, o.prefix, { size: 13, color: C.mute }); T(b, v, { size: 14, color: o.ph ? C.faint : C.ink }); grow(b); if (o.suffix) T(b, o.suffix, { size: 13, color: C.mute }); if (o.sel) icon(b, 'chevron-down', 14, C.mute); if (o.date) icon(b, 'calendar', 14, C.mute); return b; };
  const alert = (p, ic, t, color) => { const a = H(p, 4); icon(a, ic, 12, color); T(a, t, { size: 12, color }); return a; };
  const pill = (p, text, bg, fg) => { const b = H(p, 4, { height: 20, padding: [0, 6], cornerRadius: 4, fill: fill(bg) }); T(b, text, { size: 12, weight: 600, color: fg }); return b; };
  // 表格：cols = [[名称, 宽或 'fill_container', 'r'?]]；单元格内容用回调画，表头与单元格同一套宽度和对齐
  const table = (p, cols, rows, o = {}) => {
    const t = V(p, 0, { width: 'fill_container', ...(o.boxed ? { cornerRadius: 8, clipContent: true, ...line(C.hairline) } : {}) });
    const cell = (row, [, w, al], hgt) => V(row, 2, { width: w, height: hgt, padding: [0, 12], justifyContent: 'center', alignItems: al === 'r' ? 'end' : 'start' });
    const h = H(t, 0, { width: 'fill_container', height: o.headH || 40, fill: fill(C.head) });
    cols.forEach((c) => T(cell(h, c, o.headH || 40), c[0], { size: 13, weight: 600, color: C.mute }));
    rows.forEach((r, i) => {
      hr(t);
      const row = H(t, 0, { width: 'fill_container', height: o.rowH || 64, ...(o.hl === i ? { fill: fill(C.head) } : {}) });
      cols.forEach((c, k) => r(k, cell(row, c, o.rowH || 64)));
    });
    return t;
  };
  return { T, H, V, icon, grow, card, primaryBtn, ghostBtn, hr, photo, addTile, bar, input, alert, pill, table, line, edge };
}

const board = (name, C, w, o = {}) => I(null, { type: 'frame', name, width: w, ...(o.h ? { height: o.h } : {}), layout: o.v ? 'vertical' : 'horizontal', gap: o.gap === undefined ? 24 : o.gap, padding: o.pad === undefined ? 32 : o.pad, alignItems: 'start', clipContent: !!o.h, fill: fill(o.bg || (o.page ? C.canvas : C.scrim)) });
const mono = (x) => x; // 数字列用等宽数字（实现时 font-variant-numeric: tabular-nums）

// ———————————————— P1 登记商机：「公司」分组加地址（抽屉 560 宽，只画这一组）
function registerCompany(p, C) {
  const K = kit(C); const { T, H, V, grow, input, card } = K;
  const d = V(p, 16, { width: 560, padding: 24, cornerRadius: 12, fill: fill(C.card), effects: C.shadow, ...K.edge });
  const h = H(d, 8, { width: 'fill_container' }); T(h, '公司', { size: 15, weight: 600, color: C.ink }); T(h, '没有公司名可以先空着', { size: 13, color: C.mute });
  const row = H(d, 16, { width: 'fill_container', alignItems: 'start' });
  const f = (parent, label, w, v, o = {}) => { const c = V(parent, 6, { width: w }); T(c, label, { size: 14, color: C.ink }); input(c, 'fill_container', v, o); return c; };
  f(row, '客户名称', 'fill_container', 'Acme Trading GmbH');
  f(row, '官网', 'fill_container', 'acme-trading.de');
  const a = V(d, 6, { width: 'fill_container' }); T(a, '地址', { size: 14, color: C.ink });
  const ta = V(a, 0, { width: 'fill_container', height: 64, padding: [8, 10], cornerRadius: 6, fill: fill(C.card), ...K.line(C.primary) });
  T(ta, 'Hauptstrasse 5, 10115 Berlin', { size: 14, color: C.ink });
  const tip = H(a, 0, { width: 'fill_container' }); T(tip, '英文，会写进客户档案，单据上用', { size: 12, color: C.mute }); grow(tip); T(tip, '28 / 300', { size: 12, color: C.faint });
  const n = V(d, 6, { width: 'fill_container' }); T(n, '需求摘要', { size: 14, color: C.ink }); input(n, 'fill_container', '选填', { ph: 1 });
  return d;
}

// ———————————————— P2 无货分析：客户排行、业务员排行（内容区 1074）
function noStockPage(p, C) {
  const K = kit(C); const { T, H, V, grow, card, table, pill } = K;
  const pg = V(p, 16, { width: 1074 });
  const tabs = H(pg, 4, { padding: 4, cornerRadius: 10, fill: fill(C.track) });
  ['按月份', '按人员', '无货分析', '品牌品类'].forEach((t, i) => { const b = H(tabs, 0, { padding: [6, 14], cornerRadius: 8, ...(i === 2 ? { fill: fill(C.card), effects: C.shadow } : {}) }); T(b, t, { size: 14, weight: i === 2 ? 600 : 400, color: i === 2 ? C.ink : C.mute }); });
  const kpis = H(pg, 16, { width: 'fill_container' });
  [['询价型号', '412', '较上月 +38'], ['无货', '96', '较上月 +11'], ['无货率', '23.3%', '较上月 +0.4'], ['无货最多的品牌', 'Mitsubishi', '21 个']].forEach(([k, v, s]) => { const c = card(kpis, 'fill_container', { gap: 4, padding: 16 }); T(c, k, { size: 13, color: C.mute }); T(c, v, { size: 22, weight: 700, color: C.ink }); T(c, s, { size: 12, color: C.mute }); });
  const row = H(pg, 16, { width: 'fill_container', alignItems: 'start' });
  const c1 = card(row, 'fill_container', { padding: 0, gap: 0, clipContent: true });
  const h1 = H(c1, 8, { width: 'fill_container', padding: [16, 20] }); T(h1, '客户排行', { size: 15, weight: 600, color: C.ink }); T(h1, '按无货数', { size: 13, color: C.mute });
  const cust = [['MECATRONIC SRL', '周宁', 34, 15, 44.1, '¥12,400', '0.8%'], ['ACROBOT TECHNOLOGIES', '陈晓', 28, 9, 32.1, '¥318,600', '21.5%'], ['Nordic Drives AB', '周宁', 12, 8, 66.7, '—', '—'], ['Al Fajr Trading', '林涛', 20, 6, 30.0, '¥96,200', '6.5%'], ['Sample Automation', '陈晓', 9, 5, 55.6, '¥4,100', '0.3%']];
  table(c1, [['客户', 'fill_container'], ['业务员', 64], ['询价型号', 72, 'r'], ['无货', 52, 'r'], ['无货率', 64, 'r'], ['本月成交额', 96, 'r'], ['成交额占比', 84, 'r']], cust.map((r) => (k, c) => {
    if (k === 0) T(c, r[0], { size: 14, weight: 600, color: C.ink });
    if (k === 1) T(c, r[1], { size: 14, color: C.sub });
    if (k === 2) T(c, String(r[2]), { size: 14, color: C.ink });
    if (k === 3) T(c, String(r[3]), { size: 14, weight: 600, color: C.link });
    if (k === 4) T(c, r[4].toFixed(1) + '%', { size: 14, color: r[4] >= 50 ? C.redInk : C.ink });
    if (k === 5) T(c, r[5], { size: 14, color: r[5] === '—' ? C.faint : C.ink });
    if (k === 6) T(c, r[6], { size: 14, color: r[6] === '—' ? C.faint : C.ink });
  }), { rowH: 48 });
  const c2 = card(row, 380, { padding: 0, gap: 0, clipContent: true });
  const h2 = H(c2, 8, { width: 'fill_container', padding: [16, 20] }); T(h2, '业务员排行', { size: 15, weight: 600, color: C.ink });
  const sales = [['周宁', 118, 41, 34.7, 14], ['陈晓', 160, 33, 20.6, 22], ['林涛', 134, 22, 16.4, 17]];
  table(c2, [['业务员', 'fill_container'], ['询价型号', 72, 'r'], ['无货', 52, 'r'], ['无货率', 64, 'r'], ['客户数', 60, 'r']], sales.map((r) => (k, c) => {
    if (k === 0) T(c, r[0], { size: 14, weight: 600, color: C.ink });
    if (k === 1) T(c, String(r[1]), { size: 14, color: C.ink });
    if (k === 2) T(c, String(r[2]), { size: 14, weight: 600, color: C.link });
    if (k === 3) T(c, r[3].toFixed(1) + '%', { size: 14, color: C.ink });
    if (k === 4) T(c, String(r[4]), { size: 14, color: C.ink });
  }), { rowH: 48 });
  T(pg, '成交额：本月订单日期的销售订单本位币金额；占比 = 该客户 ÷ 本月全部客户成交额。', { size: 12, color: C.mute });
  return pg;
}

// ———————————————— 选图弹窗（720 宽）
function pickerModal(p, C, o = {}) {
  const K = kit(C); const { T, H, V, grow, icon, photo, primaryBtn, ghostBtn, pill } = K;
  const m = V(p, 0, { width: 720, cornerRadius: 12, fill: fill(C.card), effects: C.shadow, ...K.edge });
  const mh = H(m, 8, { width: 'fill_container', padding: [16, 24] }); T(mh, '选择照片', { size: 16, weight: 600, color: C.ink }); T(mh, 'No. 1 · CPU1214C（6ES7214-1AG40-0XB0）', { size: 13, color: C.mute }); grow(mh); icon(mh, 'x', 16, C.mute);
  const b = V(m, 16, { width: 'fill_container', padding: [4, 24, 16, 24] });
  const sh = H(b, 8, { width: 'fill_container' }); T(sh, '已选', { size: 14, weight: 600, color: C.ink }); T(sh, '3 / 6 · 拖动调整顺序', { size: 13, color: C.mute }); grow(sh); T(sh, '恢复自动', { size: 14, color: C.link });
  const sel = H(b, 10, { width: 'fill_container', padding: 12, cornerRadius: 10, fill: fill(C.inset) });
  for (let i = 0; i < 3; i++) { const w = V(sel, 0, { width: 96, height: 96 }); photo(w, 96); }
  const add = V(sel, 2, { width: 96, height: 96, cornerRadius: 6, justifyContent: 'center', alignItems: 'center', ...K.line(C.control) }); T(add, '从下面选', { size: 12, color: C.faint });
  const group = (title, n, chosen, auto) => {
    const g = V(b, 8, { width: 'fill_container' });
    const gh = H(g, 8); T(gh, title, { size: 14, weight: 600, color: C.ink }); T(gh, n + ' 张', { size: 13, color: C.mute }); if (auto) pill(gh, '自动带的', C.primarySoft, C.link);
    const r = H(g, 10, { width: 'fill_container' });
    for (let i = 0; i < Math.min(n, 6); i++) { const w = V(r, 0, { width: 96, height: 96, cornerRadius: 6, clipContent: true, ...(chosen.includes(i) ? K.line(C.primary) : {}) }); photo(w, 96); if (chosen.includes(i)) { const ck = H(w, 0, { width: 20, height: 20, cornerRadius: 10, justifyContent: 'center', fill: fill(C.primary) }); icon(ck, 'check', 12, '#FFFFFF'); } }
  };
  group('本单验货', 2, [0, 1], true);
  group('营销实拍', 5, [2], false);
  group('商品档案', 3, [], false);
  const mf = H(m, 8, { width: 'fill_container', padding: [12, 24] }); T(mf, '只列可发客户的图片', { size: 12, color: C.mute }); grow(mf); ghostBtn(mf, '取消'); primaryBtn(mf, '确定');
  return m;
}

// ———————————————— 到货清单抽屉里一个型号的照片格（已改过）
function arrivalPhotoCell(p, C) {
  const K = kit(C); const { T, H, V, grow, photo, pill, icon } = K;
  const c = V(p, 10, { width: 560, padding: 20, cornerRadius: 12, fill: fill(C.card), effects: C.shadow, ...K.edge });
  const h = H(c, 8, { width: 'fill_container' }); T(h, 'No. 1 · CPU1214C', { size: 14, weight: 600, color: C.ink }); pill(h, '已手动选择', C.neutralSoft, C.sub); grow(h); const e = H(h, 4); icon(e, 'images', 14, C.link); T(e, '选择照片', { size: 14, color: C.link });
  const r = H(c, 8); for (let i = 0; i < 3; i++) photo(r, 72);
  const w = H(c, 4); icon(w, 'circle-alert', 12, C.orange); T(w, '有 1 张已不可用（素材里已删除），导出时跳过', { size: 12, color: C.orange });
  return c;
}

// ———————————————— 发货清单型号汇总：商品图列
function shipSummary(p, C) {
  const K = kit(C); const { T, H, V, grow, photo, table, icon } = K;
  const c = V(p, 12, { width: 900, padding: 20, cornerRadius: 12, fill: fill(C.card), effects: C.shadow, ...K.edge });
  const h = H(c, 8, { width: 'fill_container' }); T(h, '型号汇总', { size: 15, weight: 600, color: C.ink }); T(h, '商品图会附在清单的 Item Summary 后面', { size: 13, color: C.mute });
  const rows = [['CPU1214C', 20, 20, 0, 2], ['6ES7223-1PL32-0XB0', 20, 20, 0, 0], ['ATV320U15N4B', 10, 4, 6, 1]];
  table(c, [['型号', 'fill_container'], ['订购', 60, 'r'], ['本次', 60, 'r'], ['剩余', 60, 'r'], ['商品图', 220]], rows.map((r) => (k, x) => {
    if (k === 0) T(x, r[0], { size: 14, weight: 600, color: C.ink });
    if (k === 1 || k === 2) T(x, String(r[k]), { size: 14, color: C.ink });
    if (k === 3) T(x, String(r[3]), { size: 14, color: r[3] ? C.orange : C.ink });
    if (k === 4) { const hh = H(x, 6); for (let i = 0; i < r[4]; i++) photo(hh, 40); const a = H(hh, 4); icon(a, r[4] ? 'pencil' : 'plus', 14, C.link); T(a, r[4] ? '修改' : '选图', { size: 14, color: C.link }); }
  }), { rowH: 56 });
  return c;
}

const L = THEMES.light; const D = THEMES.dark;
let b = board('P1 登记商机-地址-浅色', L, 624, { page: 1 }); registerCompany(b, L);
b = board('P2 无货分析-客户与业务员-浅色', L, 1138, { page: 1 }); noStockPage(b, L);
b = board('P3 无货分析-客户与业务员-深色', D, 1138, { page: 1 }); noStockPage(b, D);
b = board('P4 选图弹窗-浅色', L, 880, { pad: 80 }); pickerModal(b, L);
b = board('P5 选图弹窗-深色', D, 880, { pad: 80 }); pickerModal(b, D);
b = board('P6 到货清单-照片格已改-浅色', L, 624, { page: 1 }); arrivalPhotoCell(b, L);
b = board('P7 发货清单-型号汇总商品图-浅色', L, 964, { page: 1 }); shipSummary(b, L);
} catch (e) {
  I(null, { type: 'text', name: 'SCRIPT-ERROR', content: 'SCRIPT-ERROR ' + String(e && e.stack || e), fontSize: 14 });
}
