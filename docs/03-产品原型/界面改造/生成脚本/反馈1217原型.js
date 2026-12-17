// openspec feedback-1217 原型：新建 PI 列出已成交的报价单（第 5 条）。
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
} catch (e) {
  I(null, { type: 'text', name: 'SCRIPT-ERROR', content: 'SCRIPT-ERROR ' + String(e && e.stack || e), fontSize: 14 });
}
