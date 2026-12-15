// openspec customer-doc-letterhead 原型：单据模板页新增到货清单、发货清单两类；模板在 Excel 里的样子；带公司抬头的两份清单。
// 绘图工具与示意数据取自 交付跟进原型.js；单独用 op design 生成。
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


function docPage(p, kind, o = {}) {
  const C = THEMES.light; const K = kit(C); const { T, H, V, grow, photo } = K;
  const INK = '#212B36'; const MUTE = '#637381'; const RULE = '#C4CDD5'; const HEAD = '#F4F6F8';
  const pg = V(p, 14, { width: 774, padding: [36, 40], fill: fill('#FFFFFF'), ...K.line('#D3D5D8') });
  if (o.lh) {
    const lh = H(pg, 14, { width: 'fill_container', alignItems: 'center' });
    const logo = H(lh, 0, { width: 52, height: 52, cornerRadius: 8, justifyContent: 'center', fill: fill('#1F3A5F') }); T(logo, 'FW', { size: 18, weight: 700, color: '#FFFFFF' });
    const co = V(lh, 1, { width: 'fill_container' }); T(co, 'FUZHOU FOUWELL TECHNOLOGY CO., LTD.', { size: 13, weight: 700, color: INK });
    T(co, 'Room 1203, Building 5, Cangshan District, Fuzhou, Fujian, China', { size: 9, color: MUTE });
    T(co, 'Tel +86 591 0000 0000 · sales@example.com · www.example.com', { size: 9, color: MUTE });
    I(pg, { type: 'frame', width: 'fill_container', height: 1, fill: fill('#1F3A5F') });
  }
  const top = H(pg, 12, { width: 'fill_container', alignItems: 'end' });
  const tt = V(top, 0, { width: 'fill_container' }); T(tt, kind === 'arrival' ? 'ORDER STATUS REPORT' : 'PACKING DETAILS', { size: 18, weight: 700, color: INK }); T(tt, (kind === 'arrival' ? 'Ref. SO20261205003' : 'Ref. OB20261210004') + ' · Date: 2026-12-13', { size: 10, color: MUTE });
  I(pg, { type: 'frame', width: 'fill_container', height: 2, fill: fill(INK) });
  const meta = H(pg, 24, { width: 'fill_container', alignItems: 'start' });
  const mcol = (rows) => { const v = V(meta, 3, { width: 'fill_container' }); rows.forEach(([k, val]) => { const r = H(v, 6); T(r, k, { size: 10, color: MUTE, w: 90 }); T(r, val, { size: 10, color: INK }); }); };
  mcol([['Customer', 'ACROBOT TECHNOLOGIES LTD'], ['PI No.', 'FWPI20261203002'], ...(kind === 'arrival' ? [] : [['Ship via', 'DHL Express'], ['Tracking No.', 'To be advised'], ['Ship date', 'To be advised']])]);
  mcol([['Prepared by', 'Zhou Ning'], ['Email', 'zhouning@example.com'], ['Phone', '+86 138 0000 0000']]);
  const tbl = (cols, rows, o = {}) => {
    const t = V(pg, 0, { width: 'fill_container', ...K.line(RULE) });
    const cell = (row, [, w, al], hh) => V(row, 1, { width: w, height: hh, padding: [0, 6], justifyContent: 'center', alignItems: al === 'r' ? 'end' : 'start' });
    const h = H(t, 0, { width: 'fill_container', height: 24, fill: fill(HEAD) });
    cols.forEach((c) => T(cell(h, c, 24), c[0], { size: 9, weight: 700, color: '#3E4750' }));
    rows.forEach((r) => { I(t, { type: 'frame', width: 'fill_container', height: 1, fill: fill('#E5E8EB') }); const row = H(t, 0, { width: 'fill_container', height: o.rh || 24, ...(r.total ? { fill: fill(HEAD) } : {}) }); cols.forEach((c, k) => { const v = r.cells[k]; const x = cell(row, c, o.rh || 24); if (typeof v === 'function') v(x); else if (v !== '') T(x, String(v), { size: 9, weight: r.total ? 700 : 400, color: v === 'TBC' ? '#B76E00' : INK }); }); });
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
    ITEMS.filter((x) => x.ph).slice(0, 2).forEach((x) => { T(pg, 'No. ' + x.no + ' · ' + (x.cm || x.m) + (x.cm ? ' (' + x.m + ')' : ''), { size: 9, color: INK }); const g = H(pg, 10, { width: 'fill_container' }); for (let k = 0; k < Math.min(3, x.ph); k++) photo(g, 150); });
    T(pg, 'Est. Ready = estimated date the goods are ready at our warehouse; may change. TBC = to be confirmed.', { size: 9, color: MUTE });
  } else {
    T(pg, 'Total: 3 cartons · G.W. 86.50 kg · N.W. 81.20 kg · 0.216 CBM', { size: 11, weight: 600, color: INK });
    T(pg, 'CARTONS', { size: 11, weight: 700, color: INK });
    const cols = [['No.', 40], ['Dimensions (cm)', 96], ['Contents', 'fill_container'], ['G.W. (kg)', 60, 'r'], ['N.W. (kg)', 60, 'r'], ['Photo', 140]];
    tbl(cols, BOXES.map((x) => ({ cells: [x.no, x.dim, (c) => x.items.forEach(([n, q]) => T(c, (ITEMS[n - 1].cm || ITEMS[n - 1].m) + ' × ' + q, { size: 9, color: INK })), x.gw, x.nw, (c) => { if (x.ph) photo(c, 72); else T(c, 'Photo not available', { size: 8, color: MUTE }); }] })), { rh: 84 });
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

// ———————————————— 单据模板页（侧栏展开，内容区 1074）：左类型卡、右版本表；右侧抽屉为占位符说明
function templatePage(p, C, o = {}) {
  const K = kit(C); const { T, H, V, grow, card, primaryBtn, ghostBtn, hr, pill, table, icon } = K;
  const pg = V(p, 16, { width: 1074 });
  const head = H(pg, 8, { width: 'fill_container' }); T(head, '单据模板', { size: 20, weight: 700, color: C.ink }); grow(head);
  ghostBtn(head, '占位符说明', { ic: 'book-open' }); ghostBtn(head, '下载示例模板', { ic: 'download' }); primaryBtn(head, '上传新版本', 'upload');
  const body = H(pg, 16, { width: 'fill_container', alignItems: 'start' });
  const left = V(body, 10, { width: 260 });
  const types = [['报价单 Quotation', 2, 3], ['文字报价', 1, 1], ['形式发票 PI', 3, 3], ['商业发票 CI', 1, 1], ['装箱单 PL', 1, 1], ['到货清单 Order Status', 2, 2], ['发货清单 Packing Details', 1, 1]];
  types.forEach(([n, d, c], i) => {
    const on = i === 5;
    const b = V(left, 2, { width: 'fill_container', padding: [14, 16], cornerRadius: 14, fill: fill(on ? C.primarySoft : C.card), ...K.line(on ? C.primary : C.hairline) });
    T(b, n, { size: 14, weight: 600, color: on ? C.link : C.ink }); T(b, '默认 V' + d + ' · ' + c + ' 个版本', { size: 12, color: C.mute });
  });
  const right = card(body, 'fill_container', { padding: 0, gap: 0, clipContent: true });
  const cols = [['版本', 64], ['说明', 'fill_container'], ['上传', 150], ['状态', 110], ['', 210, 'r']];
  const rows = [
    { v: 'V2', n: '加公司抬头与 Logo', u: '陈晓 · 12-15 10:20', def: 1 },
    { v: 'V1', n: '系统示例（不带公司抬头）', u: '系统', builtin: 1 },
  ];
  table(right, cols, rows.map((r) => (k, c) => {
    if (k === 0) T(c, r.v, { size: 14, weight: 600, color: C.ink });
    if (k === 1) T(c, r.n, { size: 14, color: C.ink });
    if (k === 2) T(c, r.u, { size: 13, color: C.mute });
    if (k === 3) { const h = H(c, 6); pill(h, '启用', C.greenSoft, C.greenInk); if (r.def) pill(h, '默认', C.primarySoft, C.link); }
    if (k === 4) { const h = H(c, 16); T(h, '预览导出', { size: 14, color: C.link }); T(h, '下载', { size: 14, color: C.link }); if (!r.def) T(h, '设为默认', { size: 14, color: C.link }); }
  }), { rowH: 56 });
  return pg;
}

function uploadModal(p, C) {
  const K = kit(C); const { T, H, V, grow, primaryBtn, ghostBtn, icon } = K;
  {
    const m = V(p, 0, { width: 520, cornerRadius: 12, fill: fill(C.card), effects: C.shadow, ...K.edge });
    const mh = H(m, 8, { width: 'fill_container', padding: [16, 20] }); T(mh, '上传到货清单模板', { size: 16, weight: 600, color: C.ink }); grow(mh); icon(mh, 'x', 16, C.mute);
    const mb = V(m, 12, { width: 'fill_container', padding: [4, 20, 16, 20] });
    const f = H(mb, 8, { width: 'fill_container', padding: [10, 12], cornerRadius: 8, fill: fill(C.inset) }); icon(f, 'file-spreadsheet', 16, C.greenInk); T(f, 'fouwell-order-status.xlsx', { size: 14, color: C.ink }); grow(f); T(f, '86 KB', { size: 12, color: C.mute });
    K.input(mb, 'fill_container', '加公司抬头与 Logo');
    const al = V(mb, 6, { width: 'fill_container', padding: [12, 14], cornerRadius: 8, fill: fill(C.redSoft) });
    const ah = H(al, 6); icon(ah, 'circle-alert', 14, C.redInk); T(ah, '模板有 2 处问题，改好后重新选择文件', { size: 14, weight: 600, color: C.redInk });
    T(al, 'B4　不认识的占位符 ${ship.trackingNo}（到货清单没有出运信息）', { size: 13, color: C.ink });
    T(al, '缺少 ${list.body}：在 A 列标出清单正文从哪一行开始', { size: 13, color: C.ink });
    const mf = H(m, 8, { width: 'fill_container', padding: [12, 20] }); grow(mf); ghostBtn(mf, '取消'); primaryBtn(mf, '保存为 V3', null, { dim: 1 });
  }
}

function placeholderPanel(p, C) {
  const K = kit(C); const { T, H, V, grow, icon, hr } = K;
  const d = V(p, 14, { width: 480, padding: 24, cornerRadius: 12, fill: fill(C.card), effects: C.shadow, ...K.edge });
  const h = H(d, 8, { width: 'fill_container' }); T(h, '占位符说明 · 到货清单', { size: 16, weight: 600, color: C.ink }); grow(h); icon(h, 'x', 16, C.mute);
  T(d, '模板只管页头：在 ${list.body} 上方放公司抬头、Logo 和标题，系统从这一行起写表格和照片。正文用 A–H 八列，这几列的列宽由系统设定。', { size: 13, color: C.sub, w: 432 });
  const grp = (title, rows) => { T(d, title, { size: 13, weight: 600, color: C.mute }); const t = V(d, 0, { width: 'fill_container', cornerRadius: 8, clipContent: true, ...K.line(C.hairline) }); rows.forEach(([k, v], i) => { if (i) hr(t); const r = H(t, 12, { width: 'fill_container', padding: [8, 12] }); T(r, k, { size: 13, weight: 500, color: C.ink, w: 170 }); T(r, v, { size: 13, color: C.sub }); }); };
  grp('正文位置（必填，放在 A 列，只能有一个）', [['${list.body}', '清单正文从这一行开始']]);
  grp('页头', [['${doc.ref}', '订单号'], ['${doc.date}', '导出日期'], ['${customer.name}', '客户名称'], ['${pi.no}', 'PI 号'], ['${seller.name}', '业务员姓名'], ['${seller.email}', '业务员邮箱'], ['${seller.phone}', '业务员电话']]);
  T(d, '发货清单另有 ${ship.via}、${ship.trackingNo}、${ship.date}，${doc.ref} 为出库单号。', { size: 12, color: C.mute, w: 432 });
  return d;
}

// Excel 里的模板示意：行号 + A–H 列，页头区域、${list.body} 所在行、下面由系统写
function sheetSketch(p) {
  const C = THEMES.light; const K = kit(C); const { T, H, V } = K;
  const sh = V(p, 0, { width: 774, fill: fill('#FFFFFF'), ...K.line('#C4CDD5') });
  const colW = [36, 92, 92, 92, 92, 92, 92, 92, 92];
  const row = (n, cells, o = {}) => { const r = H(sh, 0, { width: 'fill_container', height: o.h || 26, ...(o.bg ? { fill: fill(o.bg) } : {}) }); colW.forEach((w, i) => { const c = H(r, 0, { width: w, height: o.h || 26, padding: [0, 6], fill: fill(i === 0 ? '#F4F6F8' : (o.bg || '#FFFFFF')), ...K.line('#E5E8EB') }); const v = i === 0 ? String(n) : cells[i - 1]; if (v) T(c, v, { size: 10, color: i === 0 ? '#637381' : (o.ink || '#212B36'), weight: o.bold && i === 1 ? 700 : 400 }); }); };
  row('', ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'], { ink: '#637381' });
  row(1, ['[Logo]', 'FUZHOU FOUWELL TECHNOLOGY CO., LTD.'], { h: 34, bold: 1 });
  row(2, ['', 'Room 1203, Building 5, Fuzhou · Tel +86 591 …']);
  row(3, ['ORDER STATUS REPORT'], { bold: 1 });
  row(4, ['Ref.', '${doc.ref}', '', '', '', 'Date', '${doc.date}']);
  row(5, ['Customer', '${customer.name}', '', '', '', 'Prepared by', '${seller.name}']);
  row(6, ['PI No.', '${pi.no}', '', '', '', 'Email', '${seller.email}']);
  row(7, ['${list.body}', '← 从这一行起由系统写表格与照片'], { bg: '#FFF5E6', ink: '#B76E00' });
  row(8, ['', '（下面的内容导出时会被清掉）'], { ink: '#919EAB' });
  return sh;
}

// ———————————————— 画板
const L = THEMES.light; const D = THEMES.dark;
const grow0 = (p) => I(p, { type: 'frame', width: 'fill_container', height: 1 });
let b = board('A1 单据模板-到货清单-浅色', L, 1138, { page: 1 }); templatePage(b, L);
b = board('A2 单据模板-到货清单-深色', D, 1138, { page: 1 }); templatePage(b, D);
b = board('A3 占位符说明-浅色', L, 544, { page: 1 }); placeholderPanel(b, L);
b = board('A4 上传校验失败-浅色', L, 1138, { pad: 80 }); grow0(b); uploadModal(b, L); grow0(b);
b = board('B1 模板在Excel里的样子', L, 838, { page: 1 }); sheetSketch(b);
b = board('S1 到货清单-带公司抬头', L, 838, { page: 1 }); docPage(b, 'arrival', { lh: 1 });
b = board('S2 发货清单-带公司抬头', L, 838, { page: 1 }); docPage(b, 'ship', { lh: 1 });
} catch (e) {
  I(null, { type: 'text', name: 'SCRIPT-ERROR', content: 'SCRIPT-ERROR ' + String(e && e.stack || e), fontSize: 14 });
}
