// openspec fee-type-dictionary 原型（BUS-114）：报价单 / PI / 销售订单费用行选类型 + 对客名称，PI 详情显示中文名，
// 采购订单费用行选类型（按「添加费用 / 添加优惠」各自只列同方向的类型），字典管理里两个费用类型字典。
// 单独用 op design 生成；令牌与公共小部件同「反馈1211原型.js」（取自 src/theme/palette.ts，琥珀主题）。数据为示意。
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

const ATTR = { light: { blue: ['#0C53B7', '#DAE9FD'], purple: ['#6A1FC7', '#EDDEFF'] }, dark: { blue: ['#76B0F8', '#1A293D'], purple: ['#C493FF', '#2D1E3F'] } };
const dirTone = (C, dir) => ATTR[C.key][dir === 2 ? 'purple' : 'blue'];
const board = (name, C, w, o = {}) => I(null, { type: 'frame', name, width: w, layout: o.v ? 'vertical' : 'horizontal', gap: 32, padding: 40, alignItems: 'start', fill: fill(o.page ? C.canvas : C.scrim) });

// 无标签的输入框 / 下拉：高 32
function ctl(K, C, p, value, o = {}) {
  const { T, H, icon, grow } = K;
  const border = o.err ? C.red : o.focus ? C.primary : C.control;
  const b = H(p, 6, { width: o.w || 'fill_container', height: 32, padding: [0, 11], cornerRadius: 6, clipContent: true, fill: fill(o.disabled ? C.inset : C.card), stroke: { thickness: 1, align: 'inside', fill: fill(border) } });
  if (o.prefix) T(b, o.prefix, { color: C.mute });
  T(b, value, { color: o.ph ? C.faint : C.ink });
  if (o.sub) T(b, o.sub, { size: 12, color: C.mute });
  if (o.sel) { grow(b); icon(b, o.open ? 'chevron-up' : 'chevron-down', 16, C.mute); }
  return b;
}

// 带前缀标签的输入框（antd addonBefore）
function addonCtl(K, C, p, addon, value, o = {}) {
  const { T, H } = K;
  const border = o.err ? C.red : C.control;
  const b = H(p, 0, { width: o.w || 'fill_container', height: 32, cornerRadius: 6, clipContent: true, stroke: { thickness: 1, align: 'inside', fill: fill(border) } });
  const a = H(b, 2, { height: 32, padding: [0, 11], fill: fill(C.inset) }); T(a, '*', { size: 13, color: C.redInk }); T(a, addon, { size: 13, color: C.sub });
  I(b, { type: 'frame', width: 1, height: 32, fill: fill(border) });
  const v = H(b, 0, { width: 'fill_container', height: 32, padding: [0, 11], fill: fill(C.card) }); T(v, value, { color: o.ph ? C.faint : C.ink });
  return b;
}

// ———————————————— A 销售单据费用行（报价单、PI、手动订单、费用订单、修改订单费用共用）
const SALES = [
  { label: '运费', en: 'Shipping Cost' },
  { label: '银行手续费', en: 'Bank Charge' },
  { label: '保险费', en: 'Insurance', mine: 1 },
  { label: '其他', en: '' },
];

function feeRow(K, C, p, f) {
  const { T, H, V, icon } = K;
  const wrap = V(p, 6, { width: 'fill_container' });
  const r = H(wrap, 8, { width: 'fill_container' });
  ctl(K, C, r, f.type, { w: 128, sel: 1, open: f.open, focus: f.open });
  ctl(K, C, r, f.name || (f.type === '代收款' ? '如 Other Charges' : '对客名称'), { ph: !f.name });
  ctl(K, C, r, f.amount, { w: 128, prefix: f.cur || 'USD' });
  const del = H(r, 0, { width: 32, height: 32, justifyContent: 'center' }); icon(del, 'trash-2', 16, C.mute);
  if (f.type === '其他') {
    const r2 = H(wrap, 8, { width: 'fill_container', alignItems: 'start' });
    const c = V(r2, 4, { width: 'fill_container' });
    addonCtl(K, C, c, '中文名', f.cn || '系统里显示的名称，如 包装费', { ph: !f.cn, err: f.err });
    if (f.err) T(c, '请填写费用名称', { size: 12, color: C.redInk });
    H(r2, 0, { width: 168 });
  }
  return wrap;
}

function salesFeeCard(p, C, o = {}) {
  const K = kit(C); const { T, H, V, icon, grow, card } = K;
  const c = card(p, o.w || 560, { gap: 10, ...(o.abs ? { x: 0, y: 0 } : {}) });
  const h = H(c, 8, { width: 'fill_container' });
  T(h, o.title || '费用与折扣', { size: 16, weight: 600, color: C.ink }); icon(h, 'info', 14, C.mute);
  grow(h); const add = H(h, 4); icon(add, 'plus', 14, C.link); T(add, '加费用行', { size: 14, weight: 500, color: C.link });
  const hd = H(c, 8, { width: 'fill_container' });
  T(hd, '类型', { size: 12, color: C.mute, w: 128 });
  const hn = H(hd, 4, { width: 'fill_container' }); T(hn, '对客名称', { size: 12, color: C.mute }); T(hn, o.doc === 'quote' ? '· 印在报价单上' : '· 印在 PI 上', { size: 12, color: C.faint });
  T(hd, '金额', { size: 12, color: C.mute, w: 128 }); H(hd, 0, { width: 32 });
  for (const f of o.rows) { feeRow(K, C, c, f); if (f.open) salesDropdown(c, C, { collect: o.collectOpt }); }
  if (o.discount) {
    K.hr(c);
    const d = H(c, 8, { width: 'fill_container' });
    T(d, '折扣', { size: 14, weight: 500, color: C.ink, w: 128 });
    ctl(K, C, d, '按比例', { w: 128, sel: 1 }); ctl(K, C, d, '5', { w: 96, sub: '%' });
  }
  if (o.collect) {
    const n = H(c, 8, { width: 'fill_container', padding: [10, 14], cornerRadius: 8, fill: fill(C.inset), alignItems: 'start' });
    icon(n, 'info', 16, C.mute);
    T(n, '代收款：客户请我们多收、收到后转回给客户的钱。按对客名称导出为普通费用行，不计入销售额和毛利；PI 收齐后扣除客户承担的平台手续费，自动转入客户余额。', { size: 12, color: C.sub, w: 470 });
  }
  return c;
}

function salesDropdown(p, C, o = {}) {
  const K = kit(C); const { T, H, V, grow } = K;
  const m = V(p, 2, { width: 280, padding: 4, cornerRadius: 8, fill: fill(C.card), effects: C.modalShadow, ...(C.stroke ? { stroke: C.stroke } : {}) });
  const opt = (label, en, on, hover) => { const r = H(m, 8, { width: 'fill_container', height: 32, padding: [0, 12], cornerRadius: 6, ...(on ? { fill: fill(C.primarySoft) } : hover ? { fill: fill(C.inset) } : {}) }); T(r, label, { weight: on ? 600 : 400, color: C.ink }); grow(r); if (en) T(r, en, { size: 12, color: C.mute }); return r; };
  SALES.forEach((s, i) => opt(s.label, s.en || '手填名称', i === 0, i === 2));
  if (o.collect) { K.hr(m); opt('代收款', '收到后转回客户', 0, 0); }
  return m;
}

function piReadCard(p, C) {
  const K = kit(C); const { T, H, V, card, grow } = K;
  const c = card(p, 560, { gap: 10 });
  T(c, '费用与折扣', { size: 16, weight: 600, color: C.ink });
  const row = (label, en, v, tag) => { const r = H(c, 8, { width: 'fill_container' }); T(r, label, { color: C.sub }); if (tag) K.pill(r, tag, C.neutralSoft, C.mute); if (en) T(r, en, { size: 12, color: C.mute }); grow(r); T(r, v, { weight: 500, color: C.ink }); };
  row('运费', 'Shipping Cost by DHL', 'USD 85.00');
  row('银行手续费', 'Bank Charge', 'USD 30.00');
  row('包装费', 'Packing Charge', 'USD 20.00');
  row('代收款', 'Other Charges', 'USD 50.00', '代收');
  row('− 折扣（5%）', '', 'USD 66.75');
  return c;
}

// ———————————————— B 采购订单其他费用与优惠
function poFees(p, C, o = {}) {
  const K = kit(C); const { T, H, V, icon, grow, card, pill } = K;
  const c = card(p, 1124, { gap: 10, ...(o.abs ? { x: 0, y: 0 } : {}) });
  const h = H(c, 6); T(h, '其他费用与优惠', { weight: 600, color: C.ink }); icon(h, 'info', 14, C.mute);
  const row = (dir, type, name, amount, open) => {
    const w = V(c, 6);
    const r = H(w, 8);
    const tone = dirTone(C, dir);
    pill(r, dir === 2 ? '优惠' : '费用', tone[1], tone[0]);
    ctl(K, C, r, type, { w: 160, sel: 1, open, focus: open });
    ctl(K, C, r, amount, { w: 160, prefix: 'CNY' });
    const del = H(r, 0, { width: 32, height: 32, justifyContent: 'center' }); icon(del, 'trash-2', 16, C.mute);
    if (name !== null) { const r2 = H(w, 8); H(r2, 0, { width: 44 }); addonCtl(K, C, r2, '名称', name || '如 平台返现', { w: 328, ph: !name }); }
    return r;
  };
  row(1, '运费', null, '30.00');
  row(1, '信用卡手续费', null, '12.50');
  row(2, '供应商优惠', null, '5.00', o.open);
  if (o.open) { const d = H(c, 0, { padding: [0, 0, 4, 0] }); H(d, 0, { width: 52 }); poDropdown(d, C); }
  row(2, '平台优惠', null, '60.00');
  row(2, '其他优惠', '店铺满减', '10.00');
  const b = H(c, 8);
  for (const t of ['添加费用', '添加优惠']) { const x = H(b, 4, { height: 24, padding: [0, 8], cornerRadius: 6, stroke: { thickness: 1, align: 'inside', dashPattern: [4, 3], fill: fill(C.control) } }); icon(x, 'plus', 12, C.sub); T(x, t, { size: 13, color: C.ink }); }
  return c;
}

function poDropdown(p, C, x, y) {
  const K = kit(C); const { T, H, V } = K;
  const m = V(p, 2, { width: 200, padding: 4, cornerRadius: 8, fill: fill(C.card), effects: C.modalShadow, ...(C.stroke ? { stroke: C.stroke } : {}) });
  [['供应商优惠', 1], ['平台优惠', 0], ['信用卡优惠', 0], ['其他优惠', 0]].forEach(([t, on]) => { const r = H(m, 8, { width: 'fill_container', height: 32, padding: [0, 12], cornerRadius: 6, ...(on ? { fill: fill(C.primarySoft) } : {}) }); T(r, t, { weight: on ? 600 : 400, color: C.ink }); });
  return m;
}

function poRead(p, C) {
  const K = kit(C); const { T, H, V, icon, card } = K;
  const c = card(p, 1124, { gap: 8 });
  const h = H(c, 6); T(h, '其他费用与优惠', { weight: 600, color: C.ink });
  const box = V(c, 8, { width: 360 });
  for (const [l, v] of [['+ 运费', '¥30.00'], ['+ 信用卡手续费', '¥12.50'], ['− 供应商优惠', '¥5.00'], ['− 平台优惠', '¥60.00'], ['− 店铺满减', '¥10.00']]) { const r = H(box, 8, { width: 'fill_container' }); T(r, l, { color: C.sub }); K.grow(r); T(r, v, { weight: 500, color: C.ink }); }
  return c;
}

// ———————————————— C 字典管理
function dictPage(p, C, kind) {
  const K = kit(C); const { T, H, V, icon, grow, card, pill, primaryBtn } = K;
  const wrap = H(p, 16, { width: 1124, alignItems: 'start' });
  const left = card(wrap, 260, { gap: 4, padding: 12 });
  ctl(K, C, left, '搜索字典', { ph: 1 });
  const types = [['付款方式', 'payment_method'], ['费用类别', 'expense_category'], ['销售费用类型', 'sales_fee_type'], ['采购费用类型', 'purchase_fee_type'], ['客户来源', 'customer_source']];
  for (const [n, code] of types) {
    const on = (kind === 'sales' && code === 'sales_fee_type') || (kind === 'purchase' && code === 'purchase_fee_type');
    const r = V(left, 0, { width: 'fill_container', padding: [8, 12], cornerRadius: 6, ...(on ? { fill: fill(C.primarySoft) } : {}) });
    T(r, n, { size: 14, weight: on ? 600 : 400, color: C.ink }); T(r, code, { size: 12, color: C.mute });
  }
  const right = card(wrap, 'fill_container', { gap: 0, padding: 0, clipContent: true });
  const top = H(right, 8, { width: 'fill_container', padding: [16, 20] });
  T(top, kind === 'sales' ? '销售费用类型' : '采购费用类型', { size: 16, weight: 600, color: C.ink });
  grow(top); primaryBtn(top, '新增字典项', 'plus');
  const cols = kind === 'sales'
    ? [['字典项编码', 130], ['字典项名称', 150], ['英文名称', 'fill_container'], ['排序', 60], ['状态', 80], ['操作', 110]]
    : [['字典项编码', 170], ['字典项名称', 150], ['方向', 'fill_container'], ['排序', 60], ['状态', 80], ['操作', 110]];
  const head = H(right, 0, { width: 'fill_container', height: 40, padding: [0, 20], fill: fill(C.head) });
  for (const [t, w] of cols) T(H(head, 0, { width: w }), t, { size: 13, weight: 600, color: C.sub });
  const rows = kind === 'sales'
    ? [['SHIPPING', '运费', 'Shipping Cost', 1], ['BANK_CHARGE', '银行手续费', 'Bank Charge', 2], ['INSURANCE', '保险费', 'Insurance', 3], ['OTHER', '其他', '—', 99, 'lock']]
    : [['SHIPPING', '运费', 1, 1], ['CARD_FEE', '信用卡手续费', 1, 2], ['OTHER_FEE', '其他费用', 1, 9, 'lock'], ['SUPPLIER_DISCOUNT', '供应商优惠', 2, 11], ['PLATFORM_DISCOUNT', '平台优惠', 2, 12], ['CARD_DISCOUNT', '信用卡优惠', 2, 13], ['OTHER_DISCOUNT', '其他优惠', 2, 19, 'lock']];
  for (const r of rows) {
    K.hr(right);
    const row = H(right, 0, { width: 'fill_container', height: 48, padding: [0, 20] });
    I(H(row, 0, { width: cols[0][1] }), { type: 'text', name: 'fill=' + C.sub, content: r[0], fontFamily: 'Consolas', fontSize: 13, lineHeight: 1.5, fill: fill(C.sub) });
    T(H(row, 0, { width: cols[1][1] }), r[1], { color: C.ink });
    const third = H(row, 0, { width: 'fill_container' });
    if (kind === 'sales') T(third, r[2], { color: r[2] === '—' ? C.faint : C.ink });
    else { const tone = dirTone(C, r[2]); pill(third, r[2] === 2 ? '优惠' : '费用', tone[1], tone[0]); }
    T(H(row, 0, { width: 60 }), String(r[3]), { color: C.sub });
    const st = H(row, 6, { width: 80 }); pill(st, '启用', C.greenSoft, C.greenInk);
    const op = H(row, 12, { width: 110 }); T(op, '编辑', { size: 14, weight: 500, color: C.link }); const mo = H(op, 0, { width: 28, height: 28, justifyContent: 'center', cornerRadius: 14, ...(r[4] && r[1] === (kind === 'sales' ? '其他' : '其他优惠') ? { fill: fill(C.inset) } : {}) }); icon(mo, 'ellipsis', 16, C.sub);
  }
  return wrap;
}

// 「其他」行的「更多」菜单：停用、删除置灰，悬停说明原因（RowActions 的 disabledReason）
function moreMenu(p, C, who) {
  const K = kit(C); const { T, H, V, icon } = K;
  const w = H(p, 8, { alignItems: 'start' });
  const m = V(w, 2, { width: 160, padding: 4, cornerRadius: 8, fill: fill(C.card), effects: C.modalShadow, ...(C.stroke ? { stroke: C.stroke } : {}) });
  const r = H(m, 8, { width: 'fill_container', height: 32, padding: [0, 12], cornerRadius: 6, fill: fill(C.inset) }); T(r, '删除', { color: C.faint });
  const tip = V(w, 0, { padding: [6, 10], cornerRadius: 6, fill: fill(C.tip) });
  T(tip, '「' + who + '」用来手填名称，不能删除；编辑里也不能停用', { size: 12, color: C.tipInk });
  return w;
}

function purchaseItemModal(p, C, builtin) {
  const K = kit(C); const { T, H, V, icon, grow, field } = K;
  const M = K.modal(p, builtin ? '编辑字典项' : '新增字典项', 520);
  field(M.b, '字典项编码', builtin ? 'SUPPLIER_DISCOUNT' : 'PACKING', { req: 1, disabled: builtin });
  field(M.b, '字典项名称', builtin ? '供应商优惠' : '包装费', { req: 1 });
  const fw = V(M.b, 6, { width: 'fill_container' });
  const lb = H(fw, 4); T(lb, '*', { size: 13, color: C.redInk }); T(lb, '方向', { size: 13, weight: 500, color: C.sub });
  const seg = H(fw, 0, { padding: 2, cornerRadius: 8, fill: fill(C.track) });
  const opt = (t, on) => { const o = H(seg, 0, { height: 28, padding: [0, 16], cornerRadius: 6, ...(on ? { fill: fill(C.card), effects: C.shadow } : {}) }); T(o, t, { size: 13, weight: on ? 600 : 400, color: builtin && !on ? C.faint : C.ink }); };
  opt('费用 · 计入合计', !builtin); opt('优惠 · 从合计减去', builtin);
  if (builtin) { const n = H(fw, 4); icon(n, 'lock', 12, C.mute); T(n, '内置项的方向不能改', { size: 12, color: C.mute }); }
  field(M.b, '排序号', builtin ? '11' : '3');
  T(M.b, '是否默认、状态、备注同现有表单；采购费用类型不显示「英文名称」「字典值」「样式标签」', { size: 12, color: C.mute, w: 470 });
  grow(M.f); K.ghostBtn(M.f, '取消'); K.primaryBtn(M.f, '保存');
  return M.m;
}

// ———————————————— 画板
const L = THEMES.light; const D = THEMES.dark;
const H0 = (p) => { const x = I(p, { type: 'frame', layout: 'horizontal', width: 1124, justifyContent: 'end', padding: [0, 40, 0, 0] }); return x; };
const PI_ROWS = [
  { type: '运费', name: 'Shipping Cost by DHL', amount: '85.00' },
  { type: '银行手续费', name: 'Bank Charge', amount: '30.00' },
  { type: '其他', name: 'Packing Charge', cn: '包装费', amount: '20.00' },
  { type: '代收款', name: 'Other Charges', amount: '50.00' },
];
let b = board('A1 PI费用行-编辑-浅色', L, 1204, { page: 1 });
salesFeeCard(b, L, { rows: PI_ROWS, discount: 1, collect: 1 }); piReadCard(b, L);
b = board('A1b PI费用行-选类型与其他未填-浅色', L, 1204, { page: 1 });
salesFeeCard(b, L, { rows: [{ type: '运费', name: 'Shipping Cost', amount: '85.00' }, { type: '运费', name: 'Shipping Cost', amount: '', open: 1 }], collectOpt: 1 });
salesFeeCard(b, L, { title: '费用', doc: 'quote', rows: [{ type: '运费', name: 'Shipping Cost', amount: '120.00' }, { type: '其他', name: 'Packing Fee', cn: '', err: 1, amount: '15.00' }] });
b = board('A2 PI费用行-编辑-深色', D, 1204, { page: 1 });
salesFeeCard(b, D, { rows: PI_ROWS, discount: 1, collect: 1 }); piReadCard(b, D);

b = board('B1 采购订单费用与优惠-浅色', L, 1204, { page: 1, v: 1 });
poFees(b, L, { open: 1 }); poRead(b, L);
b = board('B2 采购订单费用与优惠-深色', D, 1204, { page: 1, v: 1 });
poFees(b, D); poRead(b, D);

b = board('C1 字典管理-销售费用类型-浅色', L, 1204, { page: 1, v: 1 }); dictPage(b, L, 'sales'); const m1 = H0(b); moreMenu(m1, L, '其他');
b = board('C1b 字典管理-采购费用类型-浅色', L, 1204, { page: 1, v: 1 }); dictPage(b, L, 'purchase');
const c1 = I(b, { type: 'frame', layout: 'horizontal', gap: 32 }); purchaseItemModal(c1, L, false); purchaseItemModal(c1, L, true);
b = board('C2 字典管理-销售费用类型-深色', D, 1204, { page: 1 }); dictPage(b, D, 'sales');
} catch (e) {
  I(null, { type: 'text', name: 'SCRIPT-ERROR', content: 'SCRIPT-ERROR ' + String(e && e.stack || e), fontSize: 14 });
}
