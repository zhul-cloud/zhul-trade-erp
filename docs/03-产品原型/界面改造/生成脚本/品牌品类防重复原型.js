// openspec brand-category-dedupe 原型：新建品牌、品类时的重复与相似校验，候选审核与并入时确认别名。绘图工具取自 反馈1215原型.js。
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


const req = (K, C, p, label) => { const h = K.H(p, 4); K.T(h, '*', { size: 14, color: C.red }); K.T(h, label, { size: 14, color: C.ink }); };
const radio = (K, C, p, label, on) => { const h = K.H(p, 8); const o = K.H(h, 0, { width: 16, height: 16, cornerRadius: 8, justifyContent: 'center', fill: fill(on ? C.primary : C.card), ...(on ? {} : K.line(C.control)) }); if (on) I(o, { type: 'frame', width: 6, height: 6, cornerRadius: 3, fill: fill('#FFFFFF') }); K.T(h, label, { size: 14, color: C.ink }); return h; };
const check = (K, C, p, label, on) => { const h = K.H(p, 8); const o = K.H(h, 0, { width: 16, height: 16, cornerRadius: 4, justifyContent: 'center', fill: fill(on ? C.primary : C.card), ...(on ? {} : K.line(C.control)) }); if (on) K.icon(o, 'check', 12, '#FFFFFF'); K.T(h, label, { size: 14, color: C.ink }); return h; };
const modal = (p, C, title, w, ok, dim, draw, foot) => {
  const K = kit(C); const m = K.V(p, 0, { width: w, cornerRadius: 8, fill: fill(C.card), effects: C.shadow, ...K.edge });
  const h = K.H(m, 8, { width: 'fill_container', padding: [16, 24] }); K.T(h, title, { size: 16, weight: 600, color: C.ink }); K.grow(h); K.icon(h, 'x', 16, C.mute);
  const b = K.V(m, 16, { width: 'fill_container', padding: [4, 24, 16, 24] }); draw(K, b);
  const f = K.H(m, 8, { width: 'fill_container', padding: [12, 24, 20, 24] }); if (foot) K.T(f, foot, { size: 12, color: C.mute }); K.grow(f); K.ghostBtn(f, '取消'); K.primaryBtn(f, ok, null, { dim });
  return m;
};
const field = (K, C, p, label, v, o = {}) => { const c = K.V(p, 6, { width: 'fill_container' }); if (o.req) req(K, C, c, label); else K.T(c, label, { size: 14, color: C.ink }); const i = K.input(c, 'fill_container', v, o); if (o.err) { i; } return c; };
// 相似清单：一行一个已有项，右侧「用这个」
const similarBox = (K, C, p, title, rows, act) => {
  const b = K.V(p, 0, { width: 'fill_container', cornerRadius: 8, clipContent: true, fill: fill(C.card), ...K.line(C.hairline) });
  const h = K.H(b, 6, { width: 'fill_container', padding: [10, 12], fill: fill(C.orangeSoft) }); K.icon(h, 'triangle-alert', 14, C.orange); K.T(h, title, { size: 13, weight: 600, color: C.ink });
  rows.forEach((r, i) => { if (i) K.hr(b); const x = K.H(b, 8, { width: 'fill_container', padding: [10, 12] }); const l = K.V(x, 2, { width: 'fill_container' }); K.T(l, r[0], { size: 14, weight: 600, color: C.ink }); K.T(l, r[1], { size: 12, color: C.mute }); K.ghostBtn(x, act, { h: 28, pad: 10, size: 13 }); });
  return b;
};
const errLine = (K, C, p, text, act) => { const h = K.H(p, 6, { width: 'fill_container' }); K.icon(h, 'circle-x', 14, C.redInk); K.T(h, text, { size: 13, color: C.redInk }); K.grow(h); if (act) K.T(h, act, { size: 13, weight: 600, color: C.ink }); };
const errInput = (K, C, p, label, v) => { const c = K.V(p, 6, { width: 'fill_container' }); req(K, C, c, label); const b = K.H(c, 0, { width: 'fill_container', height: 32, padding: [0, 10], cornerRadius: 6, fill: fill(C.card), ...K.line(C.red) }); K.T(b, v, { size: 14, color: C.ink }); return c; };

const brandSame = (p, C) => modal(p, C, '新增品牌', 560, '保存', true, (K, b) => {
  const c = errInput(K, C, b, '品牌名称', 'LS-Electric'); errLine(K, C, c, '品牌库已有「LS Electric」，不能重复新建', '查看已有品牌');
  field(K, C, b, '别名', '输入后回车', { ph: 1 });
});
const brandSimilar = (p, C, done) => modal(p, C, '新增品牌', 560, '保存', !done, (K, b) => {
  const c = K.V(b, 8, { width: 'fill_container' }); field(K, C, c, '品牌名称', 'Bauer', { req: 1 });
  similarBox(K, C, c, '品牌库里有相似的品牌，先确认是不是同一个', [['Baumer', '拼写接近 · 已有 42 个商品']], '设为它的别名');
  const n = K.V(b, 8, { width: 'fill_container' }); check(K, C, n, '不是同一品牌，仍要新建', done);
  if (done) field(K, C, n, '区别说明', 'Bauer 是德国减速电机厂家，Baumer 做传感器', { req: 1 });
  field(K, C, b, '别名', '输入后回车', { ph: 1 });
});
const candidateBrand = (p, C) => { const K = kit(C); const d = K.V(p, 12, { width: 560, padding: 24, cornerRadius: 12, fill: fill(C.card), effects: C.shadow, ...K.edge });
  const h = K.H(d, 8); K.T(h, '品牌', { size: 14, weight: 600, color: C.ink }); K.pill(h, '待确认品牌：Schneider Elec', C.orangeSoft, C.orange);
  const r = K.H(d, 24); radio(K, C, r, '设为已有品牌的别名', false); radio(K, C, r, '新建品牌', true);
  K.input(d, 'fill_container', 'Schneider Elec', {});
  similarBox(K, C, d, '品牌库里有相似的品牌，先确认是不是同一个', [['Schneider Electric', '名称包含 · 已有 318 个商品']], '设为它的别名');
  check(K, C, d, '不是同一品牌，仍要新建', false);
  K.hr(d); const f = K.H(d, 8, { width: 'fill_container' }); K.T(f, '确认品牌后才能通过建档', { size: 12, color: C.mute }); K.grow(f); K.ghostBtn(f, '驳回'); K.primaryBtn(f, '通过建档', null, { dim: 1 });
};
const mergeAlias = (p, C) => modal(p, C, '并入已有商品 · SV004iG5A-4', 560, '并入', false, (K, b) => {
  const c = K.V(b, 6, { width: 'fill_container' }); req(K, C, c, '并入到'); K.input(c, 'fill_container', 'LS Electric / SV004iG5A-4', { sel: 1 });
  const a = K.V(b, 10, { width: 'fill_container', padding: 14, cornerRadius: 8, fill: fill(C.inset) });
  const t = K.H(a, 4); K.T(t, '*', { color: C.red }); K.T(t, '「LS INDUSTRIAL SYSTEMS」是 LS Electric 的另一种写法吗？', { size: 14, weight: 600, color: C.ink });
  radio(K, C, a, '是，同一品牌', true); K.T(a, '记为 LS Electric 的别名，以后的单据和素材都归到 LS Electric', { size: 12, color: C.mute });
  radio(K, C, a, '不是，这条候选的品牌填错了', false); K.T(a, '只并入这个型号，不加别名', { size: 12, color: C.mute });
  field(K, C, b, '并入原因', '选填，如：写法不同的同一型号', { ph: 1 });
}, '并入后不能撤销');
const categorySame = (p, C) => modal(p, C, '新增细分品类', 520, '保存', true, (K, b) => {
  field(K, C, b, '上级品类', '伺服与运动 Servo & Motion', { sel: 1 }); field(K, C, b, '品类编码', 'servo_motors', { req: 1 });
  const c = errInput(K, C, b, '中文名称', '伺服电机'); errLine(K, C, c, '「伺服与运动」下已有「伺服电机」，不能重复新建', '查看已有品类');
  field(K, C, b, '英文名称', 'Servo Motor', { req: 1 });
});
const categorySimilar = (p, C) => modal(p, C, '新增细分品类', 520, '保存', true, (K, b) => {
  field(K, C, b, '上级品类', '伺服与运动 Servo & Motion', { sel: 1 }); field(K, C, b, '品类编码', 'ac_servo_motor', { req: 1 });
  const c = K.V(b, 8, { width: 'fill_container' }); field(K, C, c, '中文名称', '交流伺服电机', { req: 1 });
  similarBox(K, C, c, '同一上级下有相似的品类，先确认是不是同一个', [['伺服电机 Servo Motors', '名称包含 · 已有 86 个商品']], '查看');
  check(K, C, c, '不是同一品类，仍要新建', false);
  field(K, C, b, '英文名称', 'AC Servo Motors', { req: 1 });
});

const L = THEMES.light; const D = THEMES.dark; let b;
b = board('P1 新增品牌-名称相同-浅色', L, 720, { pad: 80 }); brandSame(b, L);
b = board('P2 新增品牌-相似待确认-浅色', L, 720, { pad: 80 }); brandSimilar(b, L, false);
b = board('P3 新增品牌-已确认不同-浅色', L, 720, { pad: 80 }); brandSimilar(b, L, true);
b = board('P4 候选审核-新建品牌相似-浅色', L, 624, { page: 1 }); candidateBrand(b, L);
b = board('P5 候选并入-确认别名-浅色', L, 720, { pad: 80 }); mergeAlias(b, L);
b = board('P6 新增品类-名称相同-浅色', L, 680, { pad: 80 }); categorySame(b, L);
b = board('P7 新增品类-相似待确认-浅色', L, 680, { pad: 80 }); categorySimilar(b, L);
b = board('P8 新增品牌-相似待确认-深色', D, 720, { pad: 80 }); brandSimilar(b, D, false);
b = board('P9 候选并入-确认别名-深色', D, 720, { pad: 80 }); mergeAlias(b, D);
} catch (e) {
  I(null, { type: 'text', name: 'SCRIPT-ERROR', content: 'SCRIPT-ERROR ' + String(e && e.stack || e), fontSize: 14 });
}
