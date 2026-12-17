// openspec feedback-1217 原型：A 为新建 PI 列出已成交的报价单（第 5 条），B 为第二批（第 1、6、7、8 条）。
// 单独用 op design 生成；令牌取自 src/theme/palette.ts（琥珀主题，浅色、深色），弹窗宽 960 照现有组件。数据为示意。
try {
const F = 'Public Sans';
const fill = (c) => [{ type: 'solid', color: c }];
const THEMES = {
  light: { key: 'light', canvas: '#F4F6F8', scrim: '#868788', card: '#FFFFFF', inset: '#F7F8FA', head: '#F9FAFB', track: '#E9ECEF', hairline: '#E5E8EB', control: '#D3D5D8', ink: '#212B36', sub: '#3E4750', mute: '#637381', faint: '#919EAB', green: '#22C55E', greenInk: '#0F8350', greenSoft: '#DCF6E5', orange: '#B76E00', orangeMain: '#FFAB00', orangeSoft: '#FFF2D6', red: '#FF5630', redInk: '#B71D18', redSoft: '#FFE4DE', neutralSoft: '#ECEEF0', primary: '#FDA92D', link: '#FDA92D', primarySoft: '#FFF5E6', primaryLine: '#FEDDAB', info: '#00B8D9', infoSoft: '#D6F4F9', tip: '#212B36', tipInk: '#FFFFFF',
    shadow: [{ type: 'shadow', offsetX: 0, offsetY: 0, blur: 2, spread: 0, color: 'rgba(145,158,171,0.2)' }, { type: 'shadow', offsetX: 0, offsetY: 12, blur: 24, spread: -4, color: 'rgba(145,158,171,0.12)' }],
    modalShadow: [{ type: 'shadow', offsetX: 0, offsetY: 24, blur: 38, spread: 3, color: 'rgba(145,158,171,0.14)' }, { type: 'shadow', offsetX: 0, offsetY: 9, blur: 46, spread: 8, color: 'rgba(145,158,171,0.12)' }], stroke: null },
  dark: { key: 'dark', canvas: '#0A0A0A', scrim: '#050505', card: '#1A1A1A', inset: '#232323', head: '#222222', track: '#262626', hairline: '#2A2A2A', control: '#4A4A4A', ink: '#F5F5F5', sub: '#E0E0E0', mute: '#A0A0A0', faint: '#6E6E6E', green: '#22C55E', greenInk: '#22C55E', greenSoft: '#1B3525', orange: '#FFAB00', orangeMain: '#FFAB00', orangeSoft: '#3F3116', red: '#FF6A47', redInk: '#FF6A47', redSoft: '#3F241E', neutralSoft: '#2F2F2F', primary: '#FDA92D', link: '#FDA92D', primarySoft: '#3E311D', primaryLine: '#755322', info: '#00B8D9', infoSoft: '#163339', tip: '#2C2C2C', tipInk: '#F5F5F5',
    shadow: [], modalShadow: [], stroke: { thickness: 1, align: 'inside', fill: fill('#2A2A2A') } },
};

function kit(C) {
  const T = (p, content, o = {}) => I(p, { type: 'text', name: 'fill=' + (o.color || C.sub), content, fontFamily: F, fontSize: o.size || 14, fontWeight: o.weight || 400, lineHeight: 1.5, fill: fill(o.color || C.sub), ...(o.w ? { width: o.w, textGrowth: 'fixed-width' } : {}) });
  const H = (p, gap = 6, o = {}) => I(p, { type: 'frame', layout: 'horizontal', gap, alignItems: 'center', ...o });
  const V = (p, gap = 0, o = {}) => I(p, { type: 'frame', layout: 'vertical', gap, ...o });
  const icon = (p, n, s, c) => { const w = I(p, { type: 'frame', width: s, height: s + 2, layout: 'vertical', justifyContent: 'end' }); return I(w, { type: 'icon_font', name: 'fill=' + c, iconFontName: n, width: s, height: s, fill: fill(c) }); };
  const grow = (p) => H(p, 0, { width: 'fill_container' });
  const pill = (p, text, bg, fg, ic) => { const b = H(p, 4, { height: 22, padding: [0, 8], cornerRadius: 4, fill: fill(bg) }); if (ic) icon(b, ic, 12, fg); T(b, text, { size: 12, weight: 600, color: fg }); return b; };
  const card = (p, w, o = {}) => V(p, 12, { width: w, padding: 20, cornerRadius: 10, fill: fill(C.card), effects: C.shadow, ...(C.stroke ? { stroke: C.stroke } : {}), ...o });
  const primaryBtn = (p, t, ic) => { const b = H(p, 6, { height: 36, padding: [0, 16], cornerRadius: 8, fill: fill(C.primary) }); if (ic) icon(b, ic, 16, '#FFFFFF'); T(b, t, { weight: 600, color: '#FFFFFF' }); return b; };
  const ghostBtn = (p, t, o = {}) => { const b = H(p, 6, { height: o.h || 36, padding: [0, 14], cornerRadius: 8, stroke: { thickness: 1, align: 'inside', fill: fill(C.control) } }); if (o.ic) icon(b, o.ic, 14, C.sub); T(b, t, { size: o.size || 14, weight: 500, color: C.ink }); return b; };
  const textBtn = (p, t, o = {}) => { const b = H(p, 6, { height: o.h || 36, padding: [0, o.pad === undefined ? 12 : o.pad], cornerRadius: 8, ...(o.bg ? { fill: fill(o.bg) } : {}) }); if (o.ic) icon(b, o.ic, 16, o.color || C.sub); T(b, t, { size: o.size || 14, weight: 500, color: o.color || C.sub }); return b; };
  const check = (p, on, dis) => { const b = H(p, 0, { width: 16, height: 16, cornerRadius: 4, justifyContent: 'center', ...(on ? { fill: fill(C.primary) } : { fill: fill(dis ? C.inset : C.card), stroke: { thickness: 1, align: 'inside', fill: fill(C.control) } }) }); if (on) I(b, { type: 'icon_font', name: 'fill=#FFFFFF', iconFontName: 'check', width: 12, height: 12, fill: fill('#FFFFFF') }); return b; };
  const modal = (p, title, w = 600) => {
    const m = V(p, 0, { width: w, cornerRadius: 8, fill: fill(C.card), effects: C.modalShadow, ...(C.stroke ? { stroke: C.stroke } : {}) });
    const h = H(m, 8, { width: 'fill_container', padding: [20, 20, 4, 24] });
    T(h, title, { size: 18, weight: 600, color: C.ink, w: w - 90 });
    icon(h, 'x', 18, C.mute);
    const b = V(m, 16, { width: 'fill_container', padding: [16, 24, 8, 24] });
    const f = H(m, 8, { width: 'fill_container', padding: [12, 20, 20, 24] });
    return { m, b, f };
  };
  // 表单项：标签在上，控件高 32；err 时红框并在下方写原因
  const field = (p, label, value, o = {}) => {
    const fw = V(p, 6, { width: o.w || 'fill_container' });
    const lb = H(fw, 4);
    if (o.req) T(lb, '*', { size: 13, color: C.redInk });
    T(lb, label, { size: 13, weight: 500, color: C.sub });
    if (o.help) icon(lb, 'info', 14, C.mute);
    if (o.tag) pill(lb, o.tag, C.neutralSoft, C.mute);
    const border = o.err ? C.red : o.focus ? C.primary : C.control;
    const inp = H(fw, 8, { width: 'fill_container', height: o.area ? 64 : 32, padding: [0, 11], cornerRadius: 6, clipContent: true, fill: fill(o.disabled ? C.inset : C.card), stroke: { thickness: 1, align: 'inside', fill: fill(border) }, ...(o.area ? { alignItems: 'start', padding: [6, 11] } : {}) });
    if (o.prefix) T(inp, o.prefix, { color: C.mute });
    if (o.custom) o.custom(inp); else T(inp, value, { color: o.ph ? C.faint : o.disabled ? C.mute : C.ink, ...(o.vw ? { w: o.vw } : {}) });
    if (o.sel || o.date) { grow(inp); icon(inp, o.sel ? 'chevron-down' : 'calendar', 16, C.mute); }
    if (o.err) T(fw, o.err, { size: 12, color: C.redInk });
    if (o.below) o.below(fw);
    return fw;
  };
  const hr = (p) => I(p, { type: 'frame', width: 'fill_container', height: 1, fill: fill(C.hairline) });
  const note = (p, t, o = {}) => { const n = H(p, 8, { width: 'fill_container', padding: [10, 14], cornerRadius: 8, fill: fill(o.bg || C.inset), alignItems: 'start' }); icon(n, o.ic || 'info', 16, o.icColor || C.mute); const tv = V(n, 2, { width: 'fill_container' }); T(tv, t, { size: 13, weight: o.bold ? 600 : 400, color: o.bold ? C.ink : C.sub, w: o.tw || 480 }); if (o.sub) T(tv, o.sub, { size: 12, color: C.mute, w: o.tw || 480 }); return n; };
  return { T, H, V, icon, grow, pill, card, primaryBtn, ghostBtn, textBtn, check, modal, field, hr, note };
}

const board = (name, C, w, o = {}) => I(null, { type: 'frame', name, width: w, layout: o.v ? 'vertical' : 'horizontal', gap: 32, padding: 40, alignItems: 'start', fill: fill(o.page ? C.canvas : C.scrim) });

// 新建 PI：已成交的报价单和其他报价单一起按发送时间排，型号同样可以勾选；要改价时点「复制为新报价单」（用户 2026-12-17 定）
function piModal(p, C, o = {}) {
  const K = kit(C); const { T, H, V, icon, grow, pill, check } = K;
  const M = K.modal(p, '新建 PI · 从报价单挑型号', 960);
  const g = H(M.b, 16, { width: 'fill_container', alignItems: 'start' });
  const left = V(g, 8, { width: 280 });
  const s = H(left, 8, { width: 'fill_container', height: 32, padding: [0, 11], cornerRadius: 6, stroke: { thickness: 1, align: 'inside', fill: fill(o.kw ? C.primary : C.control) } });
  icon(s, 'search', 14, C.mute); T(s, o.kw || '搜索客户名称或型号', { color: o.kw ? C.ink : C.faint }); grow(s); if (o.kw) icon(s, 'circle-x', 14, C.faint);
  const cust = (n, sub, on) => { const b = V(left, 2, { width: 'fill_container', padding: [10, 12], cornerRadius: 10, fill: fill(C.inset), stroke: { thickness: on ? 2 : 1, align: 'inside', fill: fill(on ? C.link : C.hairline) } }); const h = H(b, 6); T(h, n, { weight: 600, color: C.ink }); if (on) icon(h, 'circle-check', 14, C.link); T(b, sub, { size: 12, color: C.mute }); };
  if (o.onlyWon) {
    cust('Nordic Drives AB', '瑞典 · 1 张报价单含这个型号', 1);
  } else {
    cust('Nordic Drives AB', '瑞典 · 3 张报价单', 1);
    cust('Example Automation GmbH', '德国 · 1 张报价单');
    cust('Sample Controls Ltd', '英国 · 1 张报价单');
  }
  const right = V(g, 12, { width: 'fill_container' });
  const money = (r, l) => { const c3 = H(r, 0, { width: 110, justifyContent: 'end' }); T(c3, 'USD ' + l.p, { size: 13, color: C.sub }); const c4 = H(r, 0, { width: 120, justifyContent: 'end' }); T(c4, 'USD ' + l.a, { weight: 600, color: C.ink }); };
  const model = (mr, l, color) => {
    if (!l.hit) { T(mr, l.m, { weight: 600, color }); return; }
    const n = o.kw.length; const mk = H(mr, 0, { padding: [0, 1], cornerRadius: 3, fill: fill(C.primaryLine) }); T(mk, l.m.slice(0, n), { weight: 600, color });
    if (l.m.length > n) T(mr, l.m.slice(n), { weight: 600, color });
  };
  const quote = (no, sent, total, lines, won) => {
    const q = V(right, 8, { width: 'fill_container', padding: 14, cornerRadius: 10, fill: fill(C.card), stroke: { thickness: 1, align: 'inside', fill: fill(C.hairline) } });
    const h = H(q, 8, { width: 'fill_container' });
    T(h, no, { weight: 600, color: C.ink }); if (won) pill(h, '已成交', C.greenSoft, C.greenInk || C.green); else pill(h, '已发送', C.infoSoft, C.info); T(h, sent + ' 发送', { size: 12, color: C.mute });
    grow(h); T(h, total, { size: 13, color: C.sub }); if (won) K.ghostBtn(h, '复制为新报价单', { h: 24, size: 13, ic: 'copy' });
    const sa = H(q, 6); check(sa, lines.every((l) => l.on)); T(sa, '全选', { size: 12, color: C.sub });
    lines.forEach((l) => {
      const r = H(q, 10, { width: 'fill_container', padding: [8, 10], cornerRadius: 10, fill: fill(l.on ? C.primarySoft : C.inset), stroke: { thickness: 1, align: 'inside', fill: fill(l.on ? C.primaryLine : C.hairline) } });
      const c0 = H(r, 0, { width: 24 }); check(c0, l.on);
      const mv = V(r, 2, { width: 'fill_container' }); model(H(mv, 0), l, C.ink); T(mv, l.b, { size: 12, color: C.mute });
      const qi = H(r, 0, { width: 96, height: 24, padding: [0, 7], cornerRadius: 4, fill: fill(l.on ? C.card : C.inset), stroke: { thickness: 1, align: 'inside', fill: fill(C.control) } }); T(qi, l.q, { size: 13, color: l.on ? C.ink : C.faint });
      money(r, l);
    });
  };
  if (!o.onlyWon) {
    T(right, 'Nordic Drives AB 的报价单（按发送时间从新到旧），可以跨多张报价单挑型号', { size: 13, color: C.sub });
    quote('FWQT20261210003', '12-10 10:20', 'USD 1,260.00', [
      { m: '6ES7214-1AG40-0XB0', b: 'Siemens · PLC', on: 1, q: '2', p: '286.00', a: '572.00' },
      { m: '6ES7223-1PL32-0XB0', b: 'Siemens · 扩展模块', on: 1, q: '4', p: '172.00', a: '688.00' },
    ]);
    quote('FWQT20261203001', '12-03 15:02', 'USD 250.00', [
      { m: '6EP1333-2BA20', b: 'Siemens · 电源', on: 0, q: '2', p: '125.00', a: '250.00' },
    ]);
  }
  quote('FWQT20261118002', '11-18 09:41', 'USD 1,180.00', [
    { m: '24V5630', b: 'Generic · 开关电源', hit: o.onlyWon, on: 1, q: '10', p: '86.00', a: '860.00' },
    { m: 'E3Z-D61', b: 'Omron · 传感器', on: 0, q: '10', p: '32.00', a: '320.00' },
  ], 1);
  const sum = H(M.f, 8, { width: 'fill_container' });
  T(sum, o.onlyWon ? '已选 1 个型号' : '已选 3 个型号', { color: C.sub });
  T(sum, o.onlyWon ? 'USD 860.00' : 'USD 2,120.00', { weight: 700, color: C.ink });
  K.ghostBtn(M.f, '取消');
K.primaryBtn(M.f, '生成草稿 PI');
  return M.m;
}

function copyConfirm(p, C) {
  const K = kit(C); const { T, H, V, icon } = K;
  const m = V(p, 12, { width: 416, padding: [24, 24, 20, 24], cornerRadius: 8, fill: fill(C.card), effects: C.modalShadow, ...(C.stroke ? { stroke: C.stroke } : {}) });
  const h = H(m, 10, { width: 'fill_container', alignItems: 'start' }); icon(h, 'triangle-alert', 20, C.orangeMain);
  const v = V(h, 6, { width: 'fill_container' }); T(v, '去新报价单会放弃已选的 3 个型号', { size: 16, weight: 600, color: C.ink, w: 330 });
  T(v, '要保留，就先生成这张 PI，再回来复制。', { size: 14, color: C.sub, w: 330 });
  const f = H(m, 8, { width: 'fill_container', justifyContent: 'end' }); K.ghostBtn(f, '取消', { h: 32 }); const b = H(f, 0, { height: 32, padding: [0, 15], cornerRadius: 8, fill: fill(C.primary) }); T(b, '复制并打开', { weight: 600, color: '#FFFFFF' });
  return m;
}

let b;
const L = THEMES.light, D = THEMES.dark;
b = board('A1 新建PI-列出已成交-浅色', L, 1530); piModal(b, L); copyConfirm(b, L);
b = board('A2 新建PI-按型号搜只有已成交-浅色', L, 1040); piModal(b, L, { kw: '24V5630', onlyWon: 1 });
b = board('A3 新建PI-列出已成交-深色', D, 1040); piModal(b, D);

// ---------------------------------------------------------------- 第二批：出运实际重量、询价记录报价、应付通知、我的 / 全部
// 分段控件：选中项为主题色浅底（ScopeSwitch、通知分类同款）
const seg = (K, C, p, items, on) => { const s = K.H(p, 4, { height: 36, padding: [4, 4], cornerRadius: 8, fill: fill(C.track) }); items.forEach((t, i) => { const x = K.H(s, 0, { height: 28, padding: [0, 12], cornerRadius: 6, ...(i === on ? { fill: fill(C.card) } : {}) }); K.T(x, t, { size: 14, weight: i === on ? 600 : 400, color: i === on ? C.ink : C.mute }); }); return s; };

// 第 1 条：登记出运加「实际重量（kg）」
function shipModal(p, C, pickup) {
  const K = kit(C); const { T, H, V, icon } = K;
  const M = K.modal(p, (pickup ? '登记出运 · SH20261217002' : '登记出运 · SH20261217001'), 640);
  const w = V(M.b, 6, { width: 'fill_container' });
  const lb = H(w, 4); T(lb, '*', { size: 13, color: C.redInk }); T(lb, '交给谁', { size: 13, weight: 500, color: C.sub });
  const g = H(w, 10, { width: 'fill_container', alignItems: 'start' });
  [['我们的货代', '我们安排国际运输，填运单与国际运费，进货代对账'], ['客户的货代', '客户安排国际运输，我们只送到货代，不进对账']].forEach(([t, d], i) => {
    const on = pickup ? i === 1 : i === 0;
    const c = H(g, 10, { width: 'fill_container', padding: [10, 12], cornerRadius: 10, alignItems: 'start', ...(on ? { fill: fill(C.primarySoft) } : {}), stroke: { thickness: 1, align: 'inside', fill: fill(on ? C.primary : C.hairline) } });
    const r = H(c, 0, { width: 16, height: 16, cornerRadius: 8, justifyContent: 'center', stroke: { thickness: on ? 5 : 1, align: 'inside', fill: fill(on ? C.primary : C.control) } });
    const v = V(c, 2, { width: 'fill_container' }); T(v, t, { weight: 600, color: C.ink }); T(v, d, { size: 12, color: C.sub, w: 232 });
  });
  const row1 = H(M.b, 12, { width: 'fill_container', alignItems: 'start' });
  K.field(row1, '承运商', 'DHL', { req: !pickup, sel: 1 }); K.field(row1, '运单号', pickup ? '' : '1234567890', { req: !pickup });
  const row2 = H(M.b, 12, { width: 'fill_container', alignItems: 'start' });
  K.field(row2, pickup ? '取件日期' : '出运日期', '2026-12-17', { req: 1, date: 1 });
  K.field(row2, '实际重量（kg）', '12.80', { focus: !pickup, below: (f) => T(f, '装箱毛重 12.40 kg', { size: 12, color: C.mute }) });
  if (!pickup) K.field(row2, '实际运费（CNY）', '860.00', { req: 1, prefix: 'CNY' });
  const fs = V(M.b, 6, { width: 'fill_container' }); T(fs, '面单', { size: 13, weight: 500, color: C.sub }); K.ghostBtn(fs, '上传面单', { ic: 'upload', h: 32 });
  const n = H(M.b, 6, { width: 'fill_container', alignItems: 'start' }); icon(n, 'info', 14, C.mute);
  T(n, pickup ? '客户用自己的快递账号约快递上门取件，没有运费，不进对账；确认后订单型号变「已出运」。' : '运费按计费重分到箱（体积系数 5000），再按货值分到型号行；确认后订单型号变「已出运」。月底与货代对账时可以按账单调整。', { size: 12, color: C.mute, w: 560 });
  K.grow(M.f); K.ghostBtn(M.f, '取消'); K.primaryBtn(M.f, pickup ? '确认已取件' : '出运', pickup ? undefined : 'ship');
  return M.m;
}
// 出运单详情的表头：加「实际重量」一格
function shipHead(p, C) {
  const K = kit(C); const { T, H, V } = K;
  const c = K.card(p, 640, { gap: 16 });
  const h = H(c, 8, { width: 'fill_container' }); T(h, 'SH20261217001', { size: 18, weight: 700, color: C.ink }); K.pill(h, '已出运', C.greenSoft, C.greenInk); K.grow(h); K.ghostBtn(h, '修改运单与运费', { h: 32, ic: 'pencil' });
  [[['货代', '示例货代（体积系数 5000）'], ['承运商 · 运单号', 'DHL 1234567890'], ['出运日期', '2026-12-17']], [['实际重量', '12.80 kg'], ['运费', 'CNY 860.00'], ['对账', '未对账']]].forEach((r) => {
    const g = H(c, 16, { width: 'fill_container', alignItems: 'start' });
    r.forEach(([k, v]) => { const x = V(g, 4, { width: 'fill_container' }); T(x, k, { size: 12, color: C.mute }); T(x, v, { size: 14, color: C.ink, weight: 500 }); });
  });
  return c;
}

// 第 6 条：询价记录展开后，每条有价的记录可以直接报价
function priceHistory(p, C) {
  const K = kit(C); const { T, H, V, icon, grow } = K;
  const pg = V(p, 16, { width: 1066 });
  const ph = H(pg, 6); T(ph, '询价记录', { size: 20, weight: 700, color: C.ink }); icon(ph, 'info', 16, C.mute);
  const fc = H(K.card(pg, 1066, { padding: 16 }), 12, { width: 'fill_container' });
  const inp = (w, ic, t, ph2, lab) => { const s = H(fc, 8, { width: w, height: 40, padding: [0, 12], cornerRadius: 8, stroke: { thickness: 1, align: 'inside', fill: fill(C.control) } }); if (ic) icon(s, ic, 16, C.mute); if (lab) T(s, lab, { color: C.sub }); T(s, t, { color: ph2 ? C.faint : C.ink }); if (lab && !ic) { grow(s); icon(s, 'chevron-down', 16, C.mute); } return s; };
  inp(330, 'search', '6ES7214'); inp('fill_container', '', '如 三菱', 1, '品牌'); inp(140, '', '有价', 0, '回价'); inp(140, '', '全部', 0, '货况'); K.ghostBtn(fc, '重置', { h: 40 }); const q = H(fc, 0, { height: 40, padding: [0, 16], cornerRadius: 8, fill: fill(C.primary) }); T(q, '查询', { weight: 600, color: '#FFFFFF' });
  const mc = K.card(pg, 1066, { gap: 12 }); T(mc, '共 1 个型号', { color: C.ink, weight: 500 });
  const tb = V(mc, 0, { width: 'fill_container' });
  const cols = [['fill_container', 0], [140, 1], [140, 1], [90, 1], [190, 0]];
  const row = (cells, head) => { const r = H(tb, 0, { width: 'fill_container', padding: [head ? 11 : 12, 12], ...(head ? { fill: fill(C.head), cornerRadius: 8 } : {}) }); const ex = H(r, 0, { width: 32 }); if (!head) icon(ex, 'chevron-down', 16, C.mute); cells.forEach((f, i) => { const c = V(r, 2, { width: cols[i][0], padding: [0, 8], alignItems: cols[i][1] ? 'end' : 'start' }); if (head) T(c, f, { size: 13, weight: 500, color: C.mute }); else f(c); }); };
  row(['品牌 / 型号', '最低价（CNY）', '最高价（CNY）', '记录数', '最近询价'], 1);
  row([(c) => { T(c, '6ES7214-1AG40-0XB0', { weight: 600, color: C.ink }); T(c, 'Siemens · PLC', { size: 12, color: C.mute }); }, (c) => T(c, '2,640.00', { weight: 700, color: C.ink }), (c) => T(c, '2,980.00'), (c) => T(c, '3'), (c) => T(c, '2026-12-11 · 6 天前', { size: 12, color: C.mute })]);
  const sub = V(tb, 0, { width: 'fill_container', padding: [4, 12, 8, 44], fill: fill(C.inset), cornerRadius: 8 });
  const sw = [100, 90, 'fill_container', 100, 70, 160, 130, 60];
  const sr = (cells, head, last) => { const r = H(sub, 12, { width: 'fill_container', padding: [head ? 8 : 10, 0] }); cells.forEach((f, i) => { const c = H(r, 6, { width: sw[i], justifyContent: i === 7 ? 'end' : 'start' }); if (typeof f === 'string') T(c, f, { size: head ? 12 : 13, color: head ? C.mute : C.sub }); else f(c); }); if (!last) K.hr(sub); };
  sr(['单价（CNY）', '货况', '渠道 · 含税', '交期 / 备注', '询价人', '询价日期', '来源', '操作'], 1);
  const quote = (c) => { const b = H(c, 0, { height: 28, padding: [0, 11], cornerRadius: 6, fill: fill(C.card), stroke: { thickness: 1, align: 'inside', fill: fill(C.control) } }); T(b, '报价', { size: 13, weight: 500, color: C.ink }); };
  const link = (t) => (c) => T(c, t, { size: 12, color: C.ink });
  const age = (t, old) => (c) => T(c, t, { size: 12, color: old ? C.orange : C.mute });
  const price = (t) => (c) => T(c, t, { weight: 700, color: C.ink });
  const cond = (t) => (c) => K.pill(c, t, C.neutralSoft, C.sub);
  sr([price('2,640.00'), cond('全新原装'), '示例供应商甲 · 不含税', '3-5 天', '采购甲', age('2026-12-11 · 6 天前'), link('IQ20261211002'), quote]);
  sr([price('2,980.00'), cond('全新原装'), '示例供应商乙 · 含税 13%', '现货', '采购乙', age('2026-08-20 · 119 天前', 1), link('IQ20260820005'), quote]);
  sr([(c) => T(c, '无货', { weight: 600, color: C.mute }), '', '示例供应商丙', '已停产', '采购甲', age('2026-08-02 · 137 天前', 1), link('IQ20260802001'), ''], 0, 1);
  return pg;
}
function quoteModal(p, C, o = {}) {
  const K = kit(C); const { T, H, V, icon } = K;
  const M = K.modal(p, '文字报价 · 6ES7214-1AG40-0XB0', 720);
  const src = V(M.b, 4, { width: 'fill_container', padding: [12, 14], cornerRadius: 8, fill: fill(C.inset) });
  const s1 = H(src, 8, { width: 'fill_container' }); T(s1, '询价 CNY 2,640.00', { weight: 600, color: C.ink }); K.pill(s1, '全新原装', C.neutralSoft, C.sub); T(s1, '不含税 · 采购货期 3-5 天', { size: 13, color: C.sub });
  T(src, '2026-12-11 · 6 天前 · 采购甲', { size: 12, color: C.mute });
  const r1 = H(M.b, 12, { width: 'fill_container', alignItems: 'start' });
  K.field(r1, '毛利率（%）', o.pct || '10', { focus: !o.low }); K.field(r1, '币种', 'USD', { sel: 1 });
  K.field(r1, '单价', o.price || '417.34', { prefix: '$' }); K.field(r1, '数量', '1');
  const calc = V(M.b, 6, { width: 'fill_container' });
  const c1 = H(calc, 8); T(c1, 'CNY 2,640.00 ÷ (1 − ' + (o.pct || '10') + '%) ÷ 汇率 7.028600', { size: 12, color: C.mute });
  const c2 = H(calc, 8); if (o.low) T(c2, '低于「全新原装」红线 10%', { size: 12, color: C.redInk });
  const r2 = H(M.b, 12, { width: 'fill_container', alignItems: 'start' });
  K.field(r2, '报价货况', '全新原装', { sel: 1 }); K.field(r2, '报价货期', '按采购货期顺延', { sel: 1 }); 
  const t = V(M.b, 6, { width: 'fill_container' }); T(t, '发给客户的文字', { size: 13, weight: 500, color: C.sub });
  const ta = V(t, 0, { width: 'fill_container', height: 84, padding: [10, 12], cornerRadius: 8, fill: fill(C.card), stroke: { thickness: 1, align: 'inside', fill: fill(C.control) } });
  T(ta, '6ES7214-1AG40-0XB0 Siemens 1 ' + (o.price ? '$' + o.price : '$417.34') + ' 5-7 days Brand New 12 months warranty time', { size: 13, color: C.ink, w: 640 });
  if (o.copied) { const ok = H(M.b, 8, { width: 'fill_container', padding: [10, 14], cornerRadius: 8, fill: fill(C.greenSoft) }); icon(ok, 'circle-check', 16, C.greenInk); T(ok, '已复制，可以粘贴给客户了', { size: 13, color: C.greenInk }); }
  else T(M.b, '只生成文字，不留报价单；客户要下单时再新建报价单', { size: 12, color: C.mute });
  K.grow(M.f); K.ghostBtn(M.f, '关闭'); K.primaryBtn(M.f, '复制', 'copy');
  return M.m;
}

// 第 7 条：应付到期通知（财务接收人的通知抽屉）
function notifyDrawer(p, C, o = {}) {
  const K = kit(C); const { T, H, V, icon, grow } = K;
  const d = V(p, 0, { width: 440, height: 720, fill: fill(C.card), effects: C.modalShadow, ...(C.stroke ? { stroke: C.stroke } : {}) });
  const h = H(d, 8, { width: 'fill_container', height: 56, padding: [0, 24] }); icon(h, 'x', 18, C.mute); T(h, '通知', { size: 16, weight: 600, color: C.ink }); grow(h); T(h, '全部已读', { size: 14, weight: 500, color: C.link }); K.hr(d);
  const b = V(d, 10, { width: 'fill_container', padding: [12, 24] });
  seg(K, C, b, [o.done ? '待处理 2' : '待处理 3', '全部'], o.done ? 1 : 0);
  const item = (n) => {
    const r = H(b, 12, { width: 'fill_container', padding: 14, cornerRadius: 10, alignItems: 'start', ...(n.done ? { opacity: 0.6 } : {}), fill: fill(C.card), stroke: { thickness: 1, align: 'inside', fill: fill(C.hairline) } });
    const ic = H(r, 0, { width: 36, height: 36, cornerRadius: 10, justifyContent: 'center', fill: fill(C.orangeSoft) }); I(ic, { type: 'icon_font', name: 'fill=' + C.orange, iconFontName: 'wallet', width: 16, height: 16, fill: fill(C.orange) });
    const v = V(r, 4, { width: 'fill_container' }); const t = H(v, 6, { width: 'fill_container' }); T(t, n.node, { size: 12, color: C.mute });
    const chip = (x, bg, fg) => { const z = H(t, 0, { height: 20, padding: [0, 8], cornerRadius: 10, fill: fill(bg) }); T(z, x, { size: 12, color: fg }); };
    if (n.done) chip('已处理', C.inset, C.mute); else chip('待办', C.orangeSoft, C.orange); if (n.urgent) chip('紧急', C.redSoft, C.redInk);
    grow(t); T(t, n.time, { size: 12, color: C.mute }); if (!n.done) I(t, { type: 'frame', width: 6, height: 6, cornerRadius: 3, fill: fill(C.red) });
    T(v, n.title, { weight: 600, color: C.ink, w: 312 }); T(v, n.text, { size: 12, color: C.sub, w: 312 });
  };
  T(b, '今天', { size: 12, color: C.mute });
  const od = { node: '应付到期', urgent: !o.done, done: o.done, time: o.done ? '10:26' : '09:00', title: 'AP20261203004 有款逾期未付', text: '示例供应商甲 · 第 1 期 30% · CNY 3,600.00 · 12-15 到期' };
  item(od);
  item({ node: '应付到期', time: '09:00', title: 'AP20261116002 今天到期', text: '示例供应商乙 · 第 2 期 70% · CNY 8,400.00' });
  item({ node: '付款水单待登记', time: '08:42', title: 'FWPI20261216004 客户付款待登记', text: 'Example Automation GmbH · USD 1,260.00' });
  return d;
}

// 第 8 条：列表页头的「我的 / 全部」，以销售订单为例
function scopeList(p, C, all) {
  const K = kit(C); const { T, H, V, icon, grow } = K;
  const pg = V(p, 16, { width: 1066 });
  const ph = H(pg, 12, { width: 'fill_container' }); T(ph, '销售订单', { size: 20, weight: 700, color: C.ink }); grow(ph); seg(K, C, ph, ['我的', '全部'], all ? 1 : 0); K.primaryBtn(ph, '新建销售订单', 'plus');
  const fc = H(K.card(pg, 1066, { padding: 16 }), 12, { width: 'fill_container' });
  const inp = (w, ic, t, ph2, lab, chev) => { const s = H(fc, 8, { width: w, height: 40, padding: [0, 12], cornerRadius: 8, stroke: { thickness: 1, align: 'inside', fill: fill(C.control) } }); if (ic) icon(s, ic, 16, C.mute); if (lab) T(s, lab, { color: C.sub }); T(s, t, { color: ph2 ? C.faint : C.ink }); if (chev) { grow(s); icon(s, 'chevron-down', 16, C.mute); } return s; };
  inp(all ? 250 : 300, 'search', '编号、客户/联系人、型号', 1); inp(130, '', '全部', 0, '状态', 1); if (all) inp(140, '', '全部', 0, '业务员', 1); inp('fill_container', '', '2026-09-17 → 2026-12-17', 0, '下单日期'); K.ghostBtn(fc, '重置', { h: 40 }); const q = H(fc, 0, { height: 40, padding: [0, 16], cornerRadius: 8, fill: fill(C.primary) }); T(q, '查询', { weight: 600, color: '#FFFFFF' });
  const mc = K.card(pg, 1066, { gap: 12 }); T(mc, all ? '共 186 张' : '共 24 张', { color: C.ink, weight: 500 });
  const tb = V(mc, 0, { width: 'fill_container' });
  const ws = all ? [190, 'fill_container', 110, 110, 150, 170] : [190, 'fill_container', 110, 150, 170];
  const row = (cells, head, last) => { const r = H(tb, 0, { width: 'fill_container', padding: [head ? 11 : 12, 8], ...(head ? { fill: fill(C.head), cornerRadius: 8 } : {}) }); cells.forEach((f, i) => { const right = ws[i] === 150; const c = V(r, 2, { width: ws[i], padding: [0, 8], alignItems: right ? 'end' : 'start' }); if (head) T(c, f, { size: 13, weight: 500, color: C.mute }); else f(c); }); if (!head && !last) K.hr(tb); };
  row(all ? ['编号 · 下单日期', '客户', '状态', '业务员', '金额', '型号'] : ['编号 · 下单日期', '客户', '状态', '金额', '型号'], 1);
  const mk = (no, d, cu, cs, st, ow, am, md, last) => { const cs0 = [(c) => { T(c, no, { weight: 600, color: C.ink }); T(c, d, { size: 12, color: C.mute }); }, (c) => { T(c, cu, { color: C.ink }); T(c, cs, { size: 12, color: C.mute }); }, (c) => K.pill(c, st, st === '已出运' ? C.greenSoft : C.infoSoft, st === '已出运' ? C.greenInk : C.info)]; if (all) cs0.push((c) => T(c, ow)); cs0.push((c) => T(c, am, { weight: 600, color: C.ink }), (c) => T(c, md, { weight: 600, color: C.ink })); row(cs0, 0, last); };
  mk('SO20261216003', '2026-12-16', 'Nordic Drives AB', '老客户 · 瑞典', '采购中', '业务员甲', 'USD 2,120.00', '24V5630');
  if (all) mk('SO20261216001', '2026-12-16', 'Example Automation GmbH', '新客户 · 德国', '采购中', '业务员乙', 'USD 1,260.00', '6ES7214-1AG40-0XB0');
  mk('SO20261210002', '2026-12-10', 'Sample Controls Ltd', '老客户 · 英国', '已出运', '业务员甲', 'USD 860.00', 'E3Z-D61', 1);
  return pg;
}
// 名下没有单据时的空状态：直接给「看全部」
function scopeEmpty(p, C) {
  const K = kit(C); const { T, V, icon } = K;
  const c = K.card(p, 520, { gap: 8, alignItems: 'center', padding: [48, 20] });
  icon(c, 'inbox', 40, C.faint); T(c, '你名下还没有销售订单', { size: 16, weight: 600, color: C.ink }); T(c, '「全部」里有 186 张', { size: 13, color: C.mute }); K.ghostBtn(c, '看全部', { h: 32 });
  return c;
}

b = board('B1 登记出运-实际重量-浅色', L, 1392); shipModal(b, L); { const v = kit(L).V(b, 32, { width: 640 }); shipHead(v, L); shipModal(v, L, 1); }
b = board('B2 询价记录-每条记录可报价-浅色', L, 1146, { page: 1 }); priceHistory(b, L);
b = board('B3 按询价记录生成文字报价-浅色', L, 1552); quoteModal(b, L); quoteModal(b, L, { copied: 1 });
b = board('B4 应付到期通知-浅色', L, 992); notifyDrawer(b, L); notifyDrawer(b, L, { done: 1 });
b = board('B5 我的与全部-浅色', L, 1146, { v: 1, page: 1 }); scopeList(b, L); scopeList(b, L, 1); scopeEmpty(b, L);
b = board('B6 第二批-深色', D, 1912); shipModal(b, D); quoteModal(b, D, { low: 1, pct: '8', price: '408.27' }); notifyDrawer(b, D);
b = board('B7 询价记录与我的全部-深色', D, 1146, { v: 1, page: 1 }); priceHistory(b, D); scopeList(b, D, 1);
} catch (e) {
  I(null, { type: 'text', name: 'SCRIPT-ERROR', content: 'SCRIPT-ERROR ' + String(e && e.stack || e), fontSize: 14 });
}
