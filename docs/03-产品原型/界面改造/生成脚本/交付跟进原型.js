// openspec sales-shipping-workbench 原型（第 2 版，按 UI 评审修改）：交付跟进列表、到货清单抽屉、发货清单抽屉、状态、导出版式。
// 单独用 op design 生成；令牌取自 src/theme/palette.ts（琥珀主题）。列表按 1366 宽、侧栏展开的内容区（1074）画；
// 抽屉按 1366×768 视口画：右侧 960 宽、标题栏和页脚固定、中间滚动。全部图共用下面同一份示意数据。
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

// ———————————————— 列表页
function listPage(p, C, tab, o = {}) {
  const K = kit(C); const { T, H, V, icon, grow, card, ghostBtn, bar, alert, table } = K;
  const root = V(p, 16, { width: 1074 });
  T(root, '交付跟进', { size: 22, weight: 600, color: C.ink });
  const tabs = H(root, 24, { width: 'fill_container', height: 40, alignItems: 'end' });
  const tb = (t, on) => { const x = V(tabs, 8, { height: 40, justifyContent: 'end' }); T(x, t, { size: 14, weight: on ? 600 : 500, color: on ? C.ink : C.mute }); I(x, { type: 'frame', width: 'fill_container', height: 2, fill: fill(on ? C.primary : C.canvas) }); };
  tb(o.empty ? '到货 0' : '到货 4', tab === 'arrival'); tb('发货 3', tab === 'ship');
  const fc = card(root, 'fill_container', { padding: [14, 16], gap: 0 });
  const fr = H(fc, 12, { width: 'fill_container' });
  K.input(fr, 308, tab === 'arrival' ? '订单号、PI 号、客户、型号' : '出库单号、订单号、客户、型号', { ph: 1, ic: 'search' });
  K.input(fr, 148, tab === 'arrival' ? (o.empty ? '有新到货' : '有新到货 · 4') : '待发清单 · 3', { prefix: '状态', sel: 1 });
  grow(fr);
  ghostBtn(fr, '重置', { h: 32, size: 13 });
  K.primaryBtn(fr, '查询', null, { h: 32, size: 13 });
  const mc = card(root, 'fill_container', { padding: 0, gap: 0, clipContent: true });
  const ops = H(mc, 8, { width: 'fill_container', height: 52, padding: [0, 16] });
  T(ops, o.empty ? '共 0 张' : tab === 'arrival' ? '共 4 张' : '共 3 张', { size: 13, color: C.mute });
  grow(ops);
  ghostBtn(ops, '列', { ic: 'columns-3', h: 30, size: 13, pad: 10 });
  const action = (x, t) => { const b = H(x, 0, { height: 30, padding: [0, 12], cornerRadius: 6, fill: fill(C.card), ...K.line(C.control) }); T(b, t, { size: 13, weight: 500, color: C.ink }); };
  const two = (x, a, b, o2 = {}) => { T(x, a, { size: o2.size || 14, weight: o2.weight || 400, color: o2.color || C.ink }); if (b) T(x, b, { size: 12, color: C.mute }); };
  if (o.empty) {
    const e = V(mc, 8, { width: 'fill_container', height: 240, justifyContent: 'center', alignItems: 'center' });
    icon(e, 'circle-check', 32, C.green);
    T(e, '新到的货都已告知客户', { size: 15, weight: 600, color: C.ink });
    T(e, '有货验收入库后会出现在这里', { size: 13, color: C.mute });
    const l = H(e, 4); T(l, '查看已告知的 12 张', { size: 13, weight: 500, color: C.link }); icon(l, 'arrow-right', 14, C.link);
    return root;
  }
  if (tab === 'arrival') {
    const rows = [
      ['SO20261205003', '2026-12-05 · 期货', 'ACROBOT TECHNOLOGIES LTD', '老客户 · 印度 · Raj Mehta', 84, 130, '新到 44 件', ' · 到齐 5 · 部分 1 · 未到 2', '12-08', '已到 40 件', 'FWPI20261203002'],
      ['SO20261202001', '2026-12-02 · 现货', 'Müller Automation GmbH', '老客户 · 德国 · Tom Becker', 12, 12, '新到 12 件', ' · 已全部到货', '', '', 'FWPI20261201004'],
      ['SO20261128007', '2026-11-28 · 期货', 'Kansai Robotics Co., Ltd.', '新客户 · 日本 · Sato Ken', 30, 45, '新到 18 件', ' · 到齐 2 · 部分 1 · 未到 1', '12-02', '已到 12 件', 'FWPI20261126001'],
      ['SO20261126004', '2026-11-26 · 期货', 'Électro Industrie SARL', '老客户 · 法国', 6, 20, '新到 6 件', ' · 部分 1 · 未到 3', '', '', 'FWPI20261125003'],
    ];
    const cols = [['订单号 · 销售日期', 168], ['客户', 'fill_container'], ['到货', 250], ['上次到货清单', 124], ['来源单号', 156], ['', 112]];
    table(mc, cols, rows.map((r) => (k, x) => {
      if (k === 0) two(x, r[0], r[1], { weight: 600, color: C.link });
      if (k === 1) two(x, r[2], r[3], { weight: 500 });
      if (k === 2) { const l1 = H(x, 8); bar(l1, 64, r[4] / r[5]); T(l1, '已到 ' + r[4] + ' / ' + r[5] + ' 件', { size: 13, color: C.ink }); const l2 = H(x, 0); T(l2, r[6], { size: 12, weight: 600, color: C.primary }); T(l2, r[7], { size: 12, color: C.mute }); }
      if (k === 3) { if (r[8]) two(x, r[8], r[9], { size: 13 }); else T(x, '—', { size: 13, color: C.faint }); }
      if (k === 4) T(x, r[10], { size: 13, color: C.link });
      if (k === 5) action(x, '到货清单');
    }), { hl: o.hover ? 0 : -1 });
  } else {
    const rows = [
      ['OB20261210004', '2026-12-10 · 已交货代', 'ACROBOT TECHNOLOGIES LTD', '老客户 · 印度 · Raj Mehta', 'SO20261205003', '3 箱', '86.50 kg', '已拍 2 / 3 箱', '缺合照', '—', ''],
      ['OB20261209002', '2026-12-09 · 已打包', 'Müller Automation GmbH', '老客户 · 德国 · Tom Becker', 'SO20261202001', '1 箱', '12.40 kg', '已拍 0 / 1 箱', '2 张未归箱', '—', ''],
      ['OB20261206001', '2026-12-06 · 已打包', 'Kansai Robotics Co., Ltd.', '新客户 · 日本 · Sato Ken', 'SO20261128007', '2 箱', '41.00 kg', '已拍 2 / 2 箱', '', '12-06', '打包后又改过'],
    ];
    const cols = [['出库单号 · 日期', 176], ['客户', 'fill_container'], ['订单号', 140], ['箱数 · 毛重', 104], ['箱照', 132], ['上次发货清单', 128], ['', 112]];
    table(mc, cols, rows.map((r) => (k, x) => {
      if (k === 0) two(x, r[0], r[1], { weight: 600, color: C.link });
      if (k === 1) two(x, r[2], r[3], { weight: 500 });
      if (k === 2) T(x, r[4], { size: 13, color: C.link });
      if (k === 3) two(x, r[5], r[6], { size: 13 });
      if (k === 4) { T(x, r[7], { size: 13, color: C.ink }); if (r[8]) alert(x, 'triangle-alert', r[8], C.orange); }
      if (k === 5) { T(x, r[9], { size: 13, color: r[9] === '—' ? C.faint : C.ink }); if (r[10]) alert(x, 'triangle-alert', r[10], C.orange); }
      if (k === 6) action(x, '发货清单');
    }));
  }
  return root;
}

// ———————————————— 抽屉外壳（1366×768 视口，右侧 960，标题与页脚固定）
function viewport(name, C) {
  const b = board(name, C, 1366, { h: 768, pad: 0, gap: 0 });
  I(b, { type: 'frame', width: 406, height: 768, fill: fill(C.scrim) });
  return b;
}
function drawer(p, C, title, sub, bodyH) {
  const K = kit(C); const { T, H, V, icon } = K;
  const d = V(p, 0, { width: 960, height: 768, fill: fill(C.card), effects: C.drawerShadow, ...(C.edge ? K.line(C.edge) : {}) });
  const h = H(d, 8, { width: 'fill_container', height: 72, padding: [0, 24] });
  const tv = V(h, 2, { width: 'fill_container' });
  T(tv, title, { size: 18, weight: 600, color: C.ink });
  T(tv, sub, { size: 13, color: C.mute });
  icon(h, 'x', 18, C.mute);
  K.hr(d);
  const b = V(d, 16, { width: 'fill_container', height: 768 - 72 - 66 - 2, padding: [20, 24], clipContent: true });
  K.hr(d);
  const f = H(d, 8, { width: 'fill_container', height: 66, padding: [0, 24] });
  return { d, b, f };
}
function summaryStrip(p, C, items) {
  const K = kit(C); const { T, H, V } = K;
  const sm = H(p, 0, { width: 'fill_container', height: 64, cornerRadius: 8, fill: fill(C.inset) });
  items.forEach(([n, v, sub, hl], i) => {
    if (i) I(sm, { type: 'frame', width: 1, height: 32, fill: fill(C.hairline) });
    const x = V(sm, 2, { width: 'fill_container', padding: [0, 16] }); T(x, n, { size: 12, color: C.mute });
    const r = H(x, 6); T(r, v, { size: 16, weight: 600, color: hl ? C.primary : C.ink }); if (sub) T(r, sub, { size: 12, color: C.mute });
  });
}
const secHead = (K, C, p, t, n, o = {}) => { const s = K.H(p, 8, { width: 'fill_container' }); if (o.chev) K.icon(s, o.chev, 16, C.mute); K.T(s, t, { size: 15, weight: 600, color: C.ink }); K.T(s, n, { size: 13, color: C.mute }); if (o.right) { K.grow(s); o.right(s); } return s; };

// ———————————————— 到货清单抽屉
function arrivalDrawer(p, C, o = {}) {
  const K = kit(C); const { T, H, V, icon, grow, photo, input, alert, table } = K;
  const { b, f } = drawer(p, C, '到货清单 · SO20261205003', 'ACROBOT TECHNOLOGIES LTD · PI FWPI20261203002 · 上次导出 12-08 15:20');
  summaryStrip(b, C, [['上次导出后新到', '44 件', '', 1], ['已到', '84 / 130 件'], ['型号', '8 个', '到齐 5 · 部分 1 · 未到 2']]);
  const pending = ITEMS.filter((x) => x.a < x.q);
  secHead(K, C, b, '还没到齐', '3 个型号 · 给客户的日期 = 推算日期 + 风险天数', { chev: 'chevron-down' });
  table(b, [['型号 · 品牌', 'fill_container'], ['订购', 56, 'r'], ['已到', 56, 'r'], ['未到', 56, 'r'], ['照片', 96], ['推算日期', 196], ['风险天数', 96], ['给客户的日期', 148]], pending.map((x) => (k, cell) => {
    if (k === 0) { T(cell, x.m, { weight: 600, color: C.ink }); T(cell, x.b + ' · ' + x.c, { size: 12, color: C.mute }); }
    if (k === 1) T(cell, String(x.q), { color: C.ink });
    if (k === 2) T(cell, String(x.a), { color: x.a ? C.ink : C.faint });
    if (k === 3) T(cell, String(x.q - x.a), { weight: 600, color: C.ink });
    if (k === 4) { if (x.ph) { const r = H(cell, 4); for (let i = 0; i < x.ph; i++) photo(r, 36); } else T(cell, '—', { color: C.faint }); }
    if (k === 5) { T(cell, x.late ? '已超时' : x.base, { size: 13, color: x.late ? C.redInk : C.ink }); T(cell, x.basis, { size: 12, color: C.mute }); }
    if (k === 6) input(cell, 72, x.late ? '—' : String(x.buf), { suffix: '天', focus: x.no === 6 && !o.dirty, ph: !!x.late });
    if (k === 7) { if (x.late) { input(cell, 124, '手填日期', { date: 1, ph: 1 }); alert(cell, 'triangle-alert', '不填写 TBC', C.orange); } else { T(cell, x.final, { weight: 600, color: C.ink }); T(cell, '改为手填', { size: 12, color: C.link }); } }
  }), { boxed: 1, rowH: 68 });
  secHead(K, C, b, '已到货', '5 个型号 · 80 件', { chev: 'chevron-down' });
  table(b, [['型号 · 品牌', 'fill_container'], ['订购', 56, 'r'], ['已到', 56, 'r'], ['照片（给客户看的）', 260]], ITEMS.filter((x) => x.a === x.q).slice(0, 3).map((x) => (k, cell) => {
    if (k === 0) { T(cell, x.m, { weight: 600, color: C.ink }); T(cell, x.b + ' · ' + x.c + (x.cm ? ' · 客户型号 ' + x.cm : ''), { size: 12, color: C.mute }); }
    if (k === 1) T(cell, String(x.q), { color: C.ink });
    if (k === 2) T(cell, String(x.a), { color: C.ink });
    if (k === 3) { const r = H(cell, 6); for (let i = 0; i < x.ph; i++) photo(r, 44); T(r, x.src, { size: 12, color: C.mute }); }
  }), { boxed: 1, rowH: 64 });
  // 页脚
  const lf = H(f, 6); icon(lf, 'history', 16, C.mute); T(lf, '导出记录 2', { size: 13, weight: 500, color: C.sub });
  grow(f);
  if (o.exporting) { T(f, '正在生成 PDF…', { size: 13, color: C.mute }); K.ghostBtn(f, '导出 Excel', { ic: 'sheet' }); K.primaryBtn(f, '导出中', 'loader', { dim: 1 }); return; }
  const w = H(f, 4); icon(w, 'triangle-alert', 14, C.orange); T(w, '1 个型号没有日期，清单上写 TBC', { size: 13, color: C.orange });
  K.ghostBtn(f, '导出 Excel', { ic: 'sheet' });
  K.primaryBtn(f, '导出 PDF', 'download');
}

// ———————————————— 发货清单抽屉
function shipDrawer(p, C) {
  const K = kit(C); const { T, H, V, icon, grow, photo, addTile, alert, table } = K;
  const { b, f } = drawer(p, C, '发货清单 · OB20261210004', 'ACROBOT TECHNOLOGIES LTD · SO20261205003 · 已交货代 · 12-10 打包');
  summaryStrip(b, C, [['箱数', '3'], ['总毛重', '86.50 kg'], ['总净重', '81.20 kg'], ['总体积', '0.216 m³'], ['出运', '未出运']]);
  // 照片提醒 + 未归箱紧跟其后
  const w = V(b, 10, { width: 'fill_container', padding: [12, 14], cornerRadius: 8, fill: fill(C.orangeSoft) });
  const wh = H(w, 8, { width: 'fill_container' }); icon(wh, 'triangle-alert', 16, C.orange); T(wh, '第 3 箱还没有箱照，还没有整批合照 · 有 2 张未归箱的照片', { size: 13, weight: 500, color: C.ink });
  const uw = H(w, 12, { padding: [0, 0, 0, 24] });
  [0, 1].forEach((k) => { const c = V(uw, 6, { alignItems: 'center' }); const ph = photo(c, 64); if (!k) { const m = H(c, 4, { height: 26, padding: [0, 8], cornerRadius: 6, fill: fill(C.card), ...K.line(C.control) }); T(m, '归到', { size: 12, color: C.ink }); icon(m, 'chevron-down', 12, C.mute); } else T(c, '仓库打包时上传', { size: 12, color: C.mute }); });
  // 合照
  secHead(K, C, b, '整批合照', '多箱时拍一张全部打包好的照片');
  const gw = H(b, 8); addTile(gw, 72, '上传');
  // 箱子：三张等高
  secHead(K, C, b, '逐箱', '3 箱');
  const bw = H(b, 12, { width: 'fill_container', alignItems: 'start' });
  BOXES.forEach((x) => {
    const c = V(bw, 8, { width: 'fill_container', height: 196, padding: 14, cornerRadius: 8, fill: fill(C.inset) });
    const h = H(c, 8, { width: 'fill_container' }); T(h, '第 ' + x.no + ' 箱', { size: 14, weight: 600, color: C.ink }); grow(h); if (!x.ph) alert(h, 'triangle-alert', '缺箱照', C.orange);
    T(c, x.dim + ' cm · 毛重 ' + x.gw + ' · 净重 ' + x.nw + ' kg', { size: 12, color: C.mute });
    x.items.forEach(([n, q]) => { const it = ITEMS[n - 1]; const r = H(c, 0, { width: 'fill_container' }); T(r, it.m, { size: 13, color: C.sub }); grow(r); T(r, '× ' + q, { size: 13, color: C.ink }); });
    grow(c);
    const pw = H(c, 8);
    for (let k = 0; k < x.ph; k++) photo(pw, 56);
    addTile(pw, 56, x.ph ? '' : '上传');
  });
  // 按型号（订单全部型号，没在这一批的本次为 0）
  secHead(K, C, b, '按型号', '订单全部 8 个型号');
  const shipped = { 1: 20, 2: 20, 3: 30, 4: 6, 5: 4, 6: 4 };
  table(b, [['型号 · 品牌', 'fill_container'], ['订购', 90, 'r'], ['本次', 90, 'r'], ['累计已发', 100, 'r'], ['剩余未发', 100, 'r']], ITEMS.map((x) => (k, cell) => {
    const s = shipped[x.no] || 0; const rem = x.q - s;
    if (k === 0) { T(cell, x.m, { weight: 600, color: C.ink }); T(cell, x.b, { size: 12, color: C.mute }); }
    if (k === 1) T(cell, String(x.q), { color: C.ink });
    if (k === 2) T(cell, String(s), { color: s ? C.ink : C.faint });
    if (k === 3) T(cell, String(s), { color: s ? C.ink : C.faint });
    if (k === 4) T(cell, String(rem), { weight: rem ? 600 : 400, color: rem ? C.ink : C.faint });
  }), { boxed: 1, rowH: 52 });
  const lf = H(f, 6); icon(lf, 'history', 16, C.mute); T(lf, '导出记录', { size: 13, weight: 500, color: C.sub });
  grow(f);
  K.ghostBtn(f, '导出 Excel', { ic: 'sheet' });
  K.primaryBtn(f, '导出 PDF', 'download');
}

// ———————————————— 状态：导出记录、导出成功、PDF 失败、关闭确认、未归箱菜单
function states(p, C) {
  const K = kit(C); const { T, H, V, icon, grow, card, hr } = K;
  const col = V(p, 24, { width: 440 });
  // 导出记录
  const c = card(col, 440, { gap: 0, padding: 0 });
  const h = H(c, 8, { width: 'fill_container', padding: [14, 16] }); T(h, '导出记录', { size: 14, weight: 600, color: C.ink });
  [['12-08 15:20 · 周宁', '已到 5/8 个型号 · 40 件', '之后新到 44 件'], ['12-03 09:12 · 周宁', '已到 2/8 个型号 · 16 件', '']].forEach((r, i) => {
    hr(c);
    const row = H(c, 8, { width: 'fill_container', padding: [10, 16] });
    const v = V(row, 2, { width: 'fill_container' }); const t1 = H(v, 6); T(t1, r[0], { size: 13, color: C.ink }); if (!i) K.pill(t1, '最新', C.neutralSoft, C.sub);
    T(v, r[1] + (r[2] ? ' · ' + r[2] : ''), { size: 12, color: C.mute });
    K.ghostBtn(row, '', { ic: 'file-text', h: 30, pad: 8 }); K.ghostBtn(row, '', { ic: 'sheet', h: 30, pad: 8 });
  });
  // 成功提示
  const ok = H(col, 8, { padding: [10, 14], cornerRadius: 8, fill: fill(C.card), effects: C.shadow, ...K.edge }); icon(ok, 'circle-check', 16, C.green); T(ok, '已导出并留档：到货清单 SO20261205003.pdf', { size: 13, color: C.ink });
  // PDF 失败
  const er = H(col, 8, { width: 'fill_container', padding: [10, 14], cornerRadius: 8, fill: fill(C.redSoft), alignItems: 'start' }); icon(er, 'circle-x', 16, C.redInk); const ev = V(er, 2, { width: 'fill_container' }); T(ev, 'PDF 暂时无法生成', { size: 13, weight: 600, color: C.ink }); T(ev, 'Excel 已导出并留档，可以稍后再导出 PDF', { size: 12, color: C.sub });
  // 关闭确认
  const m = card(col, 440, { gap: 12 });
  T(m, '风险天数还没保存', { size: 16, weight: 600, color: C.ink });
  T(m, '改过的风险天数、手填日期在导出时保存。现在关闭，这次的修改不会保留。', { size: 13, color: C.sub, w: 400 });
  const mf = H(m, 8, { width: 'fill_container' }); grow(mf); K.ghostBtn(mf, '仍要关闭', { h: 32, size: 13 }); K.primaryBtn(mf, '继续编辑', null, { h: 32, size: 13 });
  // 未归箱菜单
  const menu = card(col, 200, { gap: 0, padding: [6, 0] });
  ['第 1 箱', '第 2 箱', '第 3 箱 · 缺箱照', '整批合照'].forEach((t, i) => { const r = H(menu, 8, { width: 'fill_container', height: 34, padding: [0, 14], ...(i === 2 ? { fill: fill(C.primarySoft) } : {}) }); T(r, t, { size: 13, color: C.ink }); });
  return col;
}

// ———————————————— 导出版式（A4 纵向，按 1.3 倍画；英文，不含价格）
function docPage(p, kind) {
  const C = THEMES.light; const K = kit(C); const { T, H, V, grow, photo } = K;
  const INK = '#212B36'; const MUTE = '#637381'; const RULE = '#C4CDD5'; const HEAD = '#F4F6F8';
  const pg = V(p, 14, { width: 774, padding: [36, 40], fill: fill('#FFFFFF'), ...K.line('#D3D5D8') });
  const top = H(pg, 12, { width: 'fill_container', alignItems: 'end' });
  const tt = V(top, 0, { width: 'fill_container' }); T(tt, kind === 'arrival' ? 'ORDER STATUS REPORT' : 'PACKING DETAILS', { size: 18, weight: 700, color: INK }); T(tt, (kind === 'arrival' ? 'Ref. SO20261205003' : 'Ref. OB20261210004') + ' · Date: 2026-12-13', { size: 10, color: MUTE });
  I(pg, { type: 'frame', width: 'fill_container', height: 2, fill: fill(INK) });
  const meta = H(pg, 24, { width: 'fill_container', alignItems: 'start' });
  const mcol = (rows) => { const v = V(meta, 3, { width: 'fill_container' }); rows.forEach(([k, val]) => { const r = H(v, 6); T(r, k, { size: 10, color: MUTE, w: 90 }); T(r, val, { size: 10, color: INK }); }); };
  mcol([['Customer', 'ACROBOT TECHNOLOGIES LTD'], ['PI No.', 'FWPI20261203002'], ...(kind === 'arrival' ? [['Status as of', '2026-12-13']] : [['Ship via', 'DHL Express'], ['Tracking No.', 'To be advised']])]);
  mcol([['Prepared by', 'Zhou Ning'], ['Email', 'zhouning@example.com'], ['Phone', '+86 138 0000 0000']]);
  const tbl = (cols, rows, o = {}) => {
    const t = V(pg, 0, { width: 'fill_container', ...K.line(RULE) });
    const cell = (row, [, w, al], hh) => V(row, 1, { width: w, height: hh, padding: [0, 6], justifyContent: 'center', alignItems: al === 'r' ? 'end' : 'start' });
    const h = H(t, 0, { width: 'fill_container', height: 24, fill: fill(HEAD) });
    cols.forEach((c) => T(cell(h, c, 24), c[0], { size: 9, weight: 700, color: '#3E4750' }));
    rows.forEach((r) => { I(t, { type: 'frame', width: 'fill_container', height: 1, fill: fill('#E5E8EB') }); const row = H(t, 0, { width: 'fill_container', height: o.rh || 24, ...(r.total ? { fill: fill(HEAD) } : {}) }); cols.forEach((c, k) => { const v = r.cells[k]; const x = cell(row, c, o.rh || 24); if (typeof v === 'function') v(x); else T(x, String(v), { size: 9, weight: r.total ? 700 : 400, color: v === 'TBC' ? '#B76E00' : INK }); }); });
  };
  if (kind === 'arrival') {
    T(pg, 'Summary: 8 items, 130 pcs — 84 pcs received at our warehouse, 46 pcs pending', { size: 11, weight: 600, color: INK });
    const cols = [['No.', 30], ['Customer P/N', 124], ['Model', 'fill_container'], ['Brand', 70], ['Ordered', 54, 'r'], ['Received', 58, 'r'], ['Pending', 54, 'r'], ['Est. Ready', 74]];
    const row = (x) => ({ cells: [x.no, x.cm || x.m, x.m, x.b, x.q, x.a, x.q - x.a || '—', x.a === x.q ? 'Received' : x.late ? 'TBC' : x.final] });
    T(pg, 'RECEIVED AT OUR WAREHOUSE', { size: 11, weight: 700, color: INK });
    tbl(cols, ITEMS.filter((x) => x.a === x.q).map(row));
    T(pg, 'PARTIALLY RECEIVED / PENDING', { size: 11, weight: 700, color: INK });
    tbl(cols, [...ITEMS.filter((x) => x.a < x.q).map(row), { total: 1, cells: ['', 'Total', '', '', 130, 84, 46, ''] }]);
    T(pg, 'PHOTOS OF RECEIVED GOODS', { size: 11, weight: 700, color: INK });
    const g = H(pg, 10, { width: 'fill_container' });
    ITEMS.filter((x) => x.ph).slice(0, 3).forEach((x) => { const c = V(g, 4, { width: 'fill_container' }); photo(c, 220); T(c, 'No. ' + x.no + ' · ' + (x.cm || x.m), { size: 9, color: MUTE }); });
    T(pg, 'Est. Ready = estimated date the goods are ready at our warehouse; may change. TBC = to be confirmed.', { size: 9, color: MUTE });
  } else {
    T(pg, 'Total: 3 cartons · G.W. 86.50 kg · N.W. 81.20 kg · 0.216 CBM', { size: 11, weight: 600, color: INK });
    const cols = [['Carton', 50], ['Dimensions (cm)', 96], ['G.W. (kg)', 60, 'r'], ['N.W. (kg)', 60, 'r'], ['Contents', 'fill_container'], ['Photo', 92]];
    tbl(cols, BOXES.map((x) => ({ cells: [x.no, x.dim, x.gw, x.nw, (c) => x.items.forEach(([n, q]) => T(c, (ITEMS[n - 1].cm || ITEMS[n - 1].m) + ' × ' + q, { size: 9, color: INK })), (c) => { if (x.ph) photo(c, 72); else T(c, 'Photo not available', { size: 8, color: MUTE }); }] })), { rh: 84 });
    T(pg, 'ITEM SUMMARY', { size: 11, weight: 700, color: INK });
    const shipped = { 1: 20, 2: 20, 3: 30, 4: 6, 5: 4, 6: 4 };
    const cols2 = [['No.', 30], ['Customer P/N', 124], ['Model', 'fill_container'], ['Brand', 70], ['Ordered', 54, 'r'], ['This shipment', 76, 'r'], ['Shipped to date', 86, 'r'], ['Remaining', 62, 'r']];
    tbl(cols2, [...ITEMS.map((x) => { const s = shipped[x.no] || 0; return { cells: [x.no, x.cm || x.m, x.m, x.b, x.q, s, s, x.q - s] }; }), { total: 1, cells: ['', 'Total', '', '', 130, 84, 84, 46] }]);
    T(pg, 'ALL CARTONS', { size: 11, weight: 700, color: INK });
    photo(pg, 200);
  }
  const ft = H(pg, 0, { width: 'fill_container' }); grow(ft); T(ft, 'Page 1 of 1', { size: 9, color: MUTE });
  return pg;
}

// ———————————————— 画板
const L = THEMES.light; const D = THEMES.dark;
let b = board('P1 交付跟进-到货-浅色', L, 1138, { page: 1 }); listPage(b, L, 'arrival', { hover: 1 });
b = board('P2 交付跟进-发货-浅色', L, 1138, { page: 1 }); listPage(b, L, 'ship');
b = board('P3 交付跟进-到货-深色', D, 1138, { page: 1 }); listPage(b, D, 'arrival');
b = board('P4 交付跟进-空状态-浅色', L, 1138, { page: 1 }); listPage(b, L, 'arrival', { empty: 1 });
b = viewport('Q1 到货清单抽屉-浅色-1366x768', L); arrivalDrawer(b, L);
b = viewport('Q2 到货清单抽屉-深色-1366x768', D); arrivalDrawer(b, D);
b = viewport('Q3 到货清单-导出中-浅色', L); arrivalDrawer(b, L, { exporting: 1 });
b = viewport('R1 发货清单抽屉-浅色-1366x768', L); shipDrawer(b, L);
b = viewport('R2 发货清单抽屉-深色-1366x768', D); shipDrawer(b, D);
b = board('T1 状态-导出记录与提示-浅色', L, 504, { page: 1 }); states(b, L);
b = board('S1 到货清单PDF版式', L, 838, { page: 1 }); docPage(b, 'arrival');
b = board('S2 发货清单PDF版式', L, 838, { page: 1 }); docPage(b, 'ship');
} catch (e) {
  I(null, { type: 'text', name: 'SCRIPT-ERROR', content: 'SCRIPT-ERROR ' + String(e && e.stack || e), fontSize: 14 });
}
