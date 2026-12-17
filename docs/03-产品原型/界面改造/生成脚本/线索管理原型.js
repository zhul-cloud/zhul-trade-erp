// openspec lead-intake 原型：线索管理列表、线索详情（原文与识别结果并排）、收信设置、准确率、各种状态。
// 单独用 op design 生成；令牌取自 src/theme/palette.ts（琥珀主题）。页面按 1366 宽、侧栏展开的内容区（1074）画；
// 抽屉按 1366×768 视口画。客户、业务员、联系方式都是虚构的示意数据。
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

// ———————————————— 公共小件
const ext = (C) => {
  const K = kit(C); const { T, H, V, icon } = K;
  const selChip = (p, t, on) => { const b = H(p, 4, { height: 30, padding: [0, 12], cornerRadius: 15, fill: fill(on ? C.primarySoft : C.neutralSoft) }); if (on) icon(b, 'check', 14, C.primary); T(b, t, { size: 13, weight: on ? 600 : 400, color: on ? C.primary : C.sub }); return b; };
  const textBtn = (p, t, ic, o = {}) => { const b = H(p, 6, { height: 36, padding: [0, 10] }); if (ic) icon(b, ic, 16, o.color || C.link); T(b, t, { size: 14, weight: 500, color: o.color || C.link }); return b; };
  const field = (p, label, v, o = {}) => {
    const g = V(p, 6, { width: 'fill_container' }); const l = H(g, 6);
    if (o.req) T(l, '*', { size: 13, color: C.red }); T(l, label, { size: 13, color: C.mute }); if (o.tag) K.pill(l, o.tag, C.neutralSoft, C.mute);
    const b = H(g, 6, { width: 'fill_container', height: 36, padding: [0, 12], cornerRadius: 8, fill: fill(C.card), ...K.line(o.focus ? C.primary : o.err ? C.red : C.control) });
    T(b, v, { size: 14, color: o.ph ? C.faint : C.ink }); K.grow(b); if (o.sel) icon(b, 'chevron-down', 14, C.mute); if (o.suffix) T(b, o.suffix, { size: 13, color: C.mute });
    if (o.note) T(g, o.note, { size: 12, color: o.noteColor || C.mute });
    return g;
  };
  const two = (p) => H(p, 16, { width: 'fill_container', alignItems: 'start' });
  const radio = (p, on) => { const r = H(p, 0, { width: 16, height: 16, cornerRadius: 8, justifyContent: 'center', fill: fill(on ? C.primary : C.card), ...(on ? {} : K.line(C.control)) }); if (on) I(r, { type: 'frame', width: 6, height: 6, cornerRadius: 3, fill: fill('#FFFFFF') }); return r; };
  const option = (p, title, sub, on) => { const b = H(p, 10, { width: 'fill_container', padding: [10, 14], cornerRadius: 8, fill: fill(C.inset), stroke: { thickness: on ? 2 : 1, align: 'inside', fill: fill(on ? C.primary : C.hairline) } }); radio(b, on); const v = V(b, 2, { width: 'fill_container' }); T(v, title, { weight: 600, color: C.ink }); if (sub) T(v, sub, { size: 12, color: C.mute }); return b; };
  const callout = (p, ic, t, o = {}) => { const b = H(p, 8, { width: 'fill_container', padding: [10, 12], cornerRadius: 8, alignItems: 'start', fill: fill(o.bg || C.inset) }); icon(b, ic, 16, o.color || C.mute); T(b, t, { size: 13, color: C.sub, w: o.w || 'fill_container' }); return b; };
  return { ...K, selChip, textBtn, field, two, radio, option, callout };
};

// ———————————————— 列表
const ROWS = [
  ['Marco Ruiz', '国家待补', '阿里巴巴国际站', '新询盘', '6ES7 972-0BA12-0XA0 × 1', '建客户、商机和询盘', '新客户', '李娜', '10:24', '12 分钟前'],
  ['Gulf Star Trading LLC', '阿曼 · Omar Nasser', '独立站', '新询盘', '3RT2026-1AP00 × 3', '建询盘', '已有客户', '陈晨', '10:02', '34 分钟前'],
  ['Carlos Mendes', '巴西', '阿里巴巴国际站', '新询盘', 'FX3U-48MR/ES-A × 2', '请选择客户', '疑似重复 · 1 个同名', '王芳', '09:41', '55 分钟前'],
  ['Delta Industrial', '波兰 · Anna Kowalska', '独立站', '新询盘', 'ATV320U15N4B × 10', '建询盘', '公海客户', '', '09:15', '1 小时前'],
  ['Snapline Supplies', '南非 · Peter van Dyk', '中国制造网', '客户回复', '询问报价是否还有效', '只提醒负责人', '已有客户', '陈晨', '08:50', '2 小时前'],
  ['Hassan Ali', '埃及', '独立站', '新询盘', '想了解变频器代理合作', '建客户和商机', '新客户', '', '08:32', '2 小时前'],
  ['RFQ list December', '邮件标题', '独立站', '未识别', '—', '请人工填写', '识别失败', '', '08:05', '2 小时前'],
];
function listPage(p, C, o = {}) {
  const K = ext(C); const { T, H, V, icon, grow, card, ghostBtn, table } = K;
  const root = V(p, 16, { width: 1074 });
  const h = H(root, 4, { width: 'fill_container' });
  T(h, '线索管理', { size: 22, weight: 600, color: C.ink });
  grow(h);
  if (!o.sales) {
    const st = H(h, 6, { padding: [0, 8] }); I(st, { type: 'frame', width: 8, height: 8, cornerRadius: 4, fill: fill(C.green) }); T(st, '1 分钟前收信', { size: 13, color: C.mute });
    K.textBtn(h, '准确率', 'chart-column'); K.textBtn(h, '收信设置', 'mail');
    const sw = H(h, 0, { height: 36, padding: 3, cornerRadius: 8, fill: fill(C.track) });
    ['我的', '全部'].forEach((t, i) => { const x = H(sw, 0, { height: 30, padding: [0, 14], cornerRadius: 6, ...(i ? { fill: fill(C.key === 'dark' ? '#3A3A3A' : '#FFFFFF') } : {}) }); T(x, t, { size: 13, weight: i ? 600 : 400, color: i ? C.ink : C.mute }); });
  }
  const fc = card(root, 'fill_container', { padding: [14, 16], gap: 0 });
  const fr = H(fc, 12, { width: 'fill_container' });
  K.input(fr, 290, '客户、邮箱、型号', { ph: 1, ic: 'search' });
  K.input(fr, 164, o.ignored ? '建议忽略 · 3' : o.empty ? '待处理' : o.sales ? '待处理 · 1' : '待处理 · 7', { prefix: '状态', sel: 1 });
  K.input(fr, 148, '全部', { prefix: '渠道', sel: 1 });
  K.input(fr, 148, '全部', { prefix: '类型', sel: 1 });
  grow(fr);
  ghostBtn(fr, '重置', { h: 32, size: 13 }); K.primaryBtn(fr, '查询', null, { h: 32, size: 13 });
  const mc = card(root, 'fill_container', { padding: 0, gap: 0, clipContent: true });
  const ops = H(mc, 10, { width: 'fill_container', height: 52, padding: [0, 16] });
  if (o.empty) {
    T(ops, '共 0 条', { size: 13, color: C.mute });
    const e = V(mc, 8, { width: 'fill_container', height: 240, justifyContent: 'center', alignItems: 'center' });
    icon(e, 'circle-check', 32, C.green); T(e, '线索都已处理', { size: 15, weight: 600, color: C.ink });
    const l = H(e, 4); T(l, '查看全部', { size: 13, weight: 500, color: C.link }); icon(l, 'arrow-right', 14, C.link);
    return root;
  }
  if (o.ignored) {
    T(ops, '已选 3 条', { size: 13, weight: 600, color: C.ink }); T(ops, '取消选择', { size: 13, color: C.link }); grow(ops); ghostBtn(ops, '忽略', { h: 30, size: 13 });
    const ig = [['Canton Fair 2027 booth offer', 'expo@fair.example', '广告', '10:12'], ['Your weekly store report', '阿里巴巴国际站', '平台通知', '09:30'], ['Payment reminder: logistics invoice', 'billing@cargo.example', '其他', '08:47']];
    table(mc, [['标题', 'fill_container'], ['发件人', 210], ['类型', 110], ['收到', 90], ['', 100]], ig.map((r) => (k, x) => {
      if (k === 0) { const l = H(x, 12); const c = H(l, 0, { width: 16, height: 16, cornerRadius: 4, justifyContent: 'center', fill: fill(C.primary) }); icon(c, 'check', 12, '#FFFFFF'); T(l, r[0], { color: C.ink }); }
      if (k === 1) T(x, r[1], { size: 13 }); if (k === 2) T(x, r[2], { size: 13 }); if (k === 3) T(x, r[3], { size: 13, color: C.mute });
      if (k === 4) T(x, '转待处理', { size: 13, weight: 500, color: C.link });
    }), { rowH: 48 });
    return root;
  }
  const rows = o.sales ? ROWS.slice(0, 1) : ROWS;
  T(ops, '共 ' + rows.length + ' 条', { size: 13, color: C.mute });
  if (!o.sales) { K.selChip(ops, '未分配 3'); K.selChip(ops, '疑似重复 1'); K.selChip(ops, '未识别 1'); }
  grow(ops); ghostBtn(ops, '列', { ic: 'columns-3', h: 30, size: 13, pad: 10 });
  table(mc, [['客户', 208], ['渠道 · 类型', 148], ['需求', 'fill_container'], ['建议', 188], ['负责人', 92], ['收到', 104], ['', 88]], rows.map((r) => (k, x) => {
    const warn = r[5].startsWith('请');
    if (k === 0) { T(x, r[0], { weight: 600, color: C.ink }); T(x, r[1], { size: 12, color: r[1] === '国家待补' ? C.orange : C.mute }); }
    if (k === 1) { T(x, r[2], { size: 13, color: C.ink }); T(x, r[3], { size: 12, color: C.mute }); }
    if (k === 2) T(x, r[4], { size: 14, color: r[4] === '—' ? C.faint : C.ink });
    if (k === 3) { if (warn) K.alert(x, 'triangle-alert', r[5], C.orange); else T(x, r[5], { size: 13, weight: 500, color: C.ink }); T(x, r[6], { size: 12, color: C.mute }); }
    if (k === 4) T(x, r[7] || '未分配', { size: 13, color: r[7] ? C.ink : C.orange });
    if (k === 5) { T(x, r[8], { size: 13, color: C.ink }); T(x, r[9], { size: 12, color: C.mute }); }
    if (k === 6) ghostBtn(x, '处理', { h: 30, size: 13, pad: 14 });
  }), { hl: o.hover ? 0 : -1 });
  return root;
}

// ———————————————— 详情
function mailCard(p, C, w) {
  const K = ext(C); const { T, H, V, icon, grow, card } = K;
  const c = card(p, w, { gap: 14 });
  const h = H(c, 8, { width: 'fill_container' }); T(h, '邮件原文', { size: 16, weight: 600, color: C.ink }); grow(h); T(h, '今天 10:24', { size: 13, color: C.mute });
  const m = V(c, 6, { width: 'fill_container' });
  [['主题', 'Marco Ruiz sent you an inquiry'], ['发件人', '阿里巴巴国际站'], ['收件人', '李娜、王芳']].forEach(([a, b]) => { const r = H(m, 12); T(r, a, { size: 13, color: C.mute, w: 44 }); T(r, b, { size: 13, color: C.ink }); });
  K.hr(c);
  const para = (t) => T(c, t, { size: 14, w: 'fill_container' });
  const mark = (t, strong) => { const r = H(c, 0, { padding: [2, 6], cornerRadius: 4, fill: fill(C.primarySoft), ...(strong ? K.line(C.primary) : {}) }); T(r, t, { size: 14, weight: 600, color: C.ink }); };
  mark('Hi Lina Li,');
  para('You have received a new inquiry from a buyer.');
  const bi = V(c, 4, { width: 'fill_container', padding: 12, cornerRadius: 8, fill: fill(C.inset) });
  T(bi, 'Buyer: Marco Ruiz', { size: 14 }); T(bi, 'Country / Region: —', { size: 14 }); T(bi, 'Shipping address: Valencia, Spain', { size: 14 });
  para('Hello, I am looking for this part:');
  mark('6ES7 972-0BA12-0XA0, 1 piece', 1);
  para('Please send me your best price and delivery time to Spain. Thank you.');
  const t = H(c, 6); icon(t, 'image-off', 14, C.mute); T(t, '邮件里的外部图片没有加载', { size: 12, color: C.mute });
  return c;
}
// 详情骨架（UI 评审 2026-12-17）：页头只留「重新识别」；左侧原文吸顶，右侧按「处理方式、需求、客户信息」排；
// 忽略、只分配、主按钮都在吸底操作条，左边写还差什么或确认后会怎样
function detailFrame(p, C, o) {
  const K = ext(C); const { T, H, V, icon, grow } = K;
  const root = V(p, 16, { width: 1074 });
  const back = H(root, 6, { height: 32, padding: [0, 12], cornerRadius: 16, fill: fill(C.primarySoft) }); icon(back, 'arrow-left', 14, C.link); T(back, '返回 线索管理', { size: 13, weight: 500, color: C.link });
  const h = H(root, 8, { width: 'fill_container' }); const v = V(h, 4);
  const l = H(v, 10); T(l, o.name, { size: 22, weight: 600, color: C.ink }); K.pill(l, '待处理', C.orangeSoft, C.orange);
  T(v, o.sub, { size: 13, color: C.mute }); grow(h); K.textBtn(h, '重新识别', 'refresh-cw');
  const cols = H(root, 16, { width: 'fill_container', alignItems: 'start' });
  o.mail(cols);
  o.right(V(cols, 16, { width: 628 }));
  const f = H(root, 8, { width: 'fill_container', height: 64, padding: [0, 20], cornerRadius: 10, fill: fill(C.card), effects: C.shadow, ...K.edge });
  if (o.lack) { T(f, '还差：', { size: 13, color: C.mute }); T(f, o.lack, { size: 13, weight: 600, color: C.orange }); } else if (o.say) T(f, o.say, { size: 13, color: C.mute });
  grow(f); K.ghostBtn(f, '忽略'); if (o.assign) K.ghostBtn(f, o.assign);
  if (o.lack) { const x = H(f, 0, { height: 36, padding: [0, 16], cornerRadius: 8, fill: fill(C.neutralSoft) }); T(x, o.btn, { weight: 600, color: C.faint }); } else K.primaryBtn(f, o.btn);
  return root;
}
const sect = (K, C, r, title, gap) => { const a = K.card(r, 'fill_container', { gap: gap || 14 }); K.T(a, title, { size: 16, weight: 600, color: C.ink }); return a; };
const matchBox = (K, C, a, ic, name, sub, act) => { const m = K.H(a, 10, { width: 'fill_container', padding: [12, 14], cornerRadius: 8, fill: fill(C.inset) }); K.icon(m, ic, 18, C.mute); const v = K.V(m, 2, { width: 'fill_container' }); K.T(v, name, { weight: 600, color: C.ink }); K.T(v, sub, { size: 12, color: C.mute }); if (act) K.T(m, act, { size: 13, weight: 500, color: C.link }); };
const demandCard = (K, C, r, t, on) => { const c = sect(K, C, r, '需求', 12); const bx = K.V(c, 0, { width: 'fill_container', padding: [10, 12], cornerRadius: 8, fill: fill(C.card), ...K.line(on ? C.primary : C.control) }); K.T(bx, t, { size: 14, color: C.ink, w: 'fill_container' }); };
// 只读值：标签在上、值在下，没有输入框
const plain = (K, C, p, label, v, note) => { const g = K.V(p, 6, { width: 'fill_container' }); K.T(g, label, { size: 13, color: C.mute }); const b = K.H(g, 0, { height: 36 }); K.T(b, v, { size: 14, weight: 500, color: C.ink }); if (note) K.T(g, note, { size: 12, color: C.mute }); };
const infoCard = (K, C, r, v) => {
  const b = sect(K, C, r, '客户信息');
  const one = (t, label, x, o = {}) => K.field(t, label, x || '未识别', { ph: !x, ...o });
  const t2 = K.two(b); one(t2, '联系人', v.contact, { req: 1 }); one(t2, '公司', v.company);
  const t3 = K.two(b); one(t3, '国家/地区', v.country, { sel: 1, note: v.countryNote, noteColor: C.orange }); one(t3, '邮箱', v.email);
  const t4 = K.two(b); one(t4, '电话', v.phone); one(t4, 'WhatsApp', v.whatsapp);
};
function detailPage(p, C) {
  const K = ext(C);
  return detailFrame(p, C, { name: 'Marco Ruiz', sub: '阿里巴巴国际站 · 新询盘 · 12 分钟前收到', btn: '建客户、商机和询盘', assign: '只分配给 李娜', say: '询盘建好后 AI 自动解析型号',
    mail: (c) => mailCard(c, C, 430),
    right: (r) => {
      const a = sect(K, C, r, '处理方式');
      matchBox(K, C, a, 'user-plus', '新客户', '只按姓名查过，没有同名；没有联系方式，可能查不出重复', '选择已有客户');
      const t = K.two(a); K.field(t, '动作', '建客户、商机和询盘', { req: 1, sel: 1 }); K.field(t, '负责人', '李娜', { req: 1, sel: 1, note: '邮件称呼是 Hi Lina Li' });
      demandCard(K, C, r, '6ES7 972-0BA12-0XA0 × 1，问价格和到西班牙的交期', 1);
      infoCard(K, C, r, { contact: 'Marco Ruiz', countryNote: '收货地址在西班牙，请核对；也可先建单再补' });
    } });
}
function plainMail(p, C, o) {
  const K = ext(C); const { T, H, V, icon, grow } = K;
  const c = K.card(p, 430, { gap: 14 });
  const h = H(c, 8, { width: 'fill_container' }); T(h, '邮件原文', { size: 16, weight: 600, color: C.ink }); grow(h); T(h, o.time, { size: 13, color: C.mute });
  const m = V(c, 6, { width: 'fill_container' });
  o.head.forEach(([a, b, warn]) => { const r = H(m, 12); T(r, a, { size: 13, color: C.mute, w: 44 }); T(r, b, { size: 13, color: C.ink }); if (warn) K.pill(r, warn, C.orangeSoft, C.orange); });
  if (o.warn) K.callout(c, 'triangle-alert', o.warn, { color: C.orange, bg: C.orangeSoft, w: 336 });
  K.hr(c); o.body.forEach((t) => T(c, t, { size: 14, w: 'fill_container' }));
  if (o.files) { K.hr(c); T(c, '附件 ' + o.files.length, { size: 13, weight: 600, color: C.ink }); o.files.forEach(([ic, n, sz, act]) => { const r = H(c, 8, { width: 'fill_container', height: 24 }); icon(r, ic, 16, C.mute); T(r, n, { size: 13, color: C.ink }); T(r, sz, { size: 12, color: C.mute }); grow(r); T(r, act, { size: 13, weight: act === '查看' ? 500 : 400, color: act === '查看' ? C.link : C.mute }); }); }
}
// P1 业务员（陈晨）打开自己客户的新询盘：负责人只读，客户信息是对照卡
function ownCustomer(p, C) {
  const K = ext(C); const { T, H, V } = K;
  detailFrame(p, C, { name: 'Gulf Star Trading LLC', sub: '独立站 · 新询盘 · 34 分钟前收到', btn: '建询盘', say: '询盘建好后 AI 自动解析型号',
    mail: (c) => plainMail(c, C, { time: '今天 10:02', head: [['主题', 'Request for quotation'], ['发件人', 'omar@gulfstar.example'], ['收件人', 'info@example.com']], body: ['Dear team,', 'Please quote 3RT2026-1AP00, 3 pcs, delivery to Muscat.', 'Omar Nasser', 'Gulf Star Trading LLC · +968 0000 1234'] }),
    right: (r) => {
      const a = sect(K, C, r, '处理方式');
      matchBox(K, C, a, 'user-check', 'Gulf Star Trading LLC', '已有客户 · 发件邮箱一致 · 上次询盘 2026-11-20', '更换客户');
      const t = K.two(a); K.field(t, '动作', '建询盘', { req: 1, sel: 1 }); plain(K, C, t, '负责人', '陈晨');
      demandCard(K, C, r, '3RT2026-1AP00 × 3，交货到马斯喀特');
      const b = sect(K, C, r, '客户信息', 8); T(b, '只作对照，不会改动客户档案', { size: 12, color: C.mute });
      K.table(b, [['', 110], ['邮件里', 'fill_container'], ['客户档案', 'fill_container']], [['联系人', 'Omar Nasser', 'Omar Nasser'], ['国家/地区', '阿曼', '阿曼'], ['邮箱', 'omar@gulfstar.example', 'o***@gulfstar.example'], ['电话', '+968 0000 1234', '—']].map((x) => (k, c) => T(c, x[k], { size: 13, color: k ? (x[k] === '—' ? C.faint : C.ink) : C.mute })), { boxed: 1, rowH: 44, headH: 36 });
    } });
}
// P2 业务员（李娜）选中了张伟的客户
function suspectChosen(p, C) {
  const K = ext(C); const { T, H, V } = K;
  detailFrame(p, C, { name: 'Carlos Mendes', sub: '阿里巴巴国际站 · 新询盘 · 55 分钟前收到', btn: '建询盘', say: '询盘建好后 AI 自动解析型号',
    mail: (c) => plainMail(c, C, { time: '今天 09:41', head: [['主题', 'Carlos Mendes sent you an inquiry'], ['发件人', '阿里巴巴国际站'], ['收件人', '李娜']], body: ['Buyer: Carlos Mendes', 'Country / Region: Brazil', 'Hello, I need FX3U-48MR/ES-A, 2 units. Price please.'] }),
    right: (r) => {
      const a = sect(K, C, r, '处理方式');
      T(a, '是不是同一个客户？', { size: 13, color: C.mute });
      const opt = (title, l1, l2, on) => { const b = H(a, 10, { width: 'fill_container', padding: [10, 14], cornerRadius: 8, fill: fill(C.inset), stroke: { thickness: on ? 2 : 1, align: 'inside', fill: fill(on ? C.primary : C.hairline) } }); K.radio(b, on); const v = V(b, 2, { width: 'fill_container' }); T(v, title, { weight: 600, color: C.ink }); if (l1) T(v, l1, { size: 12, color: C.sub }); if (l2) T(v, l2, { size: 12, color: C.mute }); if (l1) T(b, '打开', { size: 13, weight: 500, color: C.link }); };
      opt('Mendes Automação', 'Carlos Mendes · 巴西 · c***@mendes.example · ****5521', '同渠道有同名联系人 · 负责人 张伟 · 上次询盘 2026-08-14', 1);
      opt('Carlos Mendes', 'Carlos Mendes · 葡萄牙 · ****0937', '同渠道有同名联系人 · 负责人 王芳 · 没有询盘', 0);
      opt('都不是，按新客户处理', '', '', 0);
      K.callout(a, 'info', '该客户由 张伟 负责，确认后线索和询盘都归 张伟。');
      const t = K.two(a); K.field(t, '动作', '建询盘', { req: 1, sel: 1 }); plain(K, C, t, '负责人', '张伟');
      demandCard(K, C, r, 'FX3U-48MR/ES-A × 2，问价格');
    } });
}
// P3 分配人：发件人未验证、带附件、未分配
function unverified(p, C) {
  const K = ext(C);
  detailFrame(p, C, { name: 'Alibaba Buyer Team', sub: '未识别渠道 · 新询盘 · 1 小时前收到', btn: '建客户、商机和询盘', lack: '来源渠道、负责人',
    mail: (c) => plainMail(c, C, { time: '今天 09:15', head: [['主题', 'New order request'], ['发件人', 'service@ali-buyer.example', '未验证'], ['收件人', 'info@example.com']], warn: '名字像阿里巴巴，但不是平台地址发来的。先到平台后台核对，不要点邮件里的链接。', body: ['We need ATV320U15N4B, 10 pcs. See attached list.'], files: [['file-text', 'purchase-list.pdf', '182 KB', '查看'], ['file', 'drawing.zip', '2.4 MB', '到邮箱里看']] }),
    right: (r) => {
      const a = sect(K, C, r, '处理方式');
      matchBox(K, C, a, 'user-plus', '新客户', '按邮箱、姓名查过，没有相同的', '选择已有客户');
      const t = K.two(a); K.field(t, '动作', '建客户、商机和询盘', { req: 1, sel: 1 }); K.field(t, '负责人', '请选择业务员', { req: 1, sel: 1, ph: 1 });
      const t1 = K.two(a); K.field(t1, '来源渠道', '请选择', { req: 1, sel: 1, ph: 1 }); K.V(t1, 0, { width: 'fill_container' });
      demandCard(K, C, r, 'ATV320U15N4B × 10');
      infoCard(K, C, r, { contact: 'Alibaba Buyer Team', countryNote: 'IP 在波兰，仅供参考' });
    } });
}
// P4 状态选「全部」：「建议」换成「结果」，待处理的仍显示建议，已忽略的可恢复
function allList(p, C) {
  const K = ext(C); const { T, H, V, grow, card, ghostBtn } = K;
  const root = V(p, 16, { width: 1074 });
  const h = H(root, 4, { width: 'fill_container' }); T(h, '线索管理', { size: 22, weight: 600, color: C.ink }); grow(h);
  const st = H(h, 6, { padding: [0, 8] }); I(st, { type: 'frame', width: 8, height: 8, cornerRadius: 4, fill: fill(C.green) }); T(st, '收信正常 · 1 分钟前检查', { size: 13, color: C.mute }); K.textBtn(h, '准确率', 'chart-column'); K.textBtn(h, '收信设置', 'mail');
  const fc = card(root, 'fill_container', { padding: [14, 16], gap: 0 }); const fr = H(fc, 12, { width: 'fill_container' });
  K.input(fr, 290, '客户、邮箱、型号', { ph: 1, ic: 'search' }); K.input(fr, 164, '全部', { prefix: '状态', sel: 1 }); K.input(fr, 148, '全部', { prefix: '渠道', sel: 1 }); K.input(fr, 148, '全部', { prefix: '类型', sel: 1 });
  T(fr, '更多筛选', { size: 13, weight: 500, color: C.link }); grow(fr); ghostBtn(fr, '重置', { h: 32, size: 13 }); K.primaryBtn(fr, '查询', null, { h: 32, size: 13 });
  const mc = card(root, 'fill_container', { padding: 0, gap: 0, clipContent: true });
  const ops = H(mc, 10, { width: 'fill_container', height: 52, padding: [0, 16] }); T(ops, '共 46 条', { size: 13, color: C.mute }); grow(ops); ghostBtn(ops, '列', { ic: 'columns-3', h: 30, size: 13, pad: 10 });
  const rows = [
    ['Petra Novak', '发件人', '—', '—', '—', ['识别中', 'n'], '', '—', '10:35', '刚刚', ''],
    ['Gulf Star Trading LLC', '阿曼 · Omar Nasser', '独立站', '新询盘', '3RT2026-1AP00 × 3', ['已建单', 'g'], 'IQ20261217008 · 陈晨 10:31', '陈晨', '10:02', '34 分钟前', ''],
    ['Marco Ruiz', '国家待补', '阿里巴巴国际站', '新询盘', '6ES7 972-0BA12-0XA0 × 1', ['待处理', 'o'], '建议建客户、商机和询盘', '李娜', '10:24', '12 分钟前', '处理'],
    ['Canton Fair 2027 booth offer', '邮件标题', '—', '广告', '—', ['已忽略', 'n'], '广告 · 周明 09:20', '—', '08:12', '2 小时前', '恢复'],
    ['Snapline Supplies', '南非 · Peter van Dyk', '中国制造网', '客户回复', '询问报价是否还有效', ['已提醒', 'g'], '周明 09:12', '陈晨', '08:50', '2 小时前', ''],
  ];
  const tone = { o: [C.orangeSoft, C.orange], g: [C.greenSoft, C.greenInk], n: [C.neutralSoft, C.mute] };
  K.table(mc, [['客户', 208], ['渠道 · 类型', 140], ['需求', 'fill_container'], ['结果', 210], ['负责人', 110], ['收到', 100], ['', 88]], rows.map((r) => (k, x) => {
    if (k === 0) { T(x, r[0], { weight: 600, color: C.ink }); T(x, r[1], { size: 12, color: r[1] === '国家待补' ? C.orange : C.mute }); }
    if (k === 1) { T(x, r[2], { size: 13, color: r[2] === '—' ? C.faint : C.ink }); if (r[3] !== '—') T(x, r[3], { size: 12, color: C.mute }); }
    if (k === 2) T(x, r[4], { color: r[4] === '—' ? C.faint : C.ink });
    if (k === 3) { K.pill(x, r[5][0], ...tone[r[5][1]]); if (r[6]) T(x, r[6], { size: 12, color: C.mute }); }
    if (k === 4) T(x, r[7] || '未分配', { size: 13, color: r[7] === '—' ? C.faint : r[7] ? C.ink : C.orange });
    if (k === 5) { T(x, r[8], { size: 13, color: C.ink }); T(x, r[9], { size: 12, color: C.mute }); }
    if (k === 6 && r[10] === '处理') ghostBtn(x, '处理', { h: 30, size: 13, pad: 14 }); if (k === 6 && r[10] === '恢复') T(x, '恢复', { size: 13, weight: 500, color: C.link });
  }));
}
// P5 收信异常（分配人看到的页头提示）与没有设置邮箱
function mailboxStates(p, C) {
  const K = ext(C); const { T, H, V, icon, grow, card } = K;
  const part = (title) => { const v = V(p, 16, { width: 1074 }); T(v, title, { size: 14, weight: 600, color: C.mute }); const h = H(v, 4, { width: 'fill_container' }); T(h, '线索管理', { size: 22, weight: 600, color: C.ink }); grow(h); return [v, h]; };
  let [v, h] = part('收信异常：分配人在页头看到');
  const st = H(h, 6, { padding: [0, 8] }); I(st, { type: 'frame', width: 8, height: 8, cornerRadius: 4, fill: fill(C.red) }); T(st, '1 个邮箱收信异常', { size: 13, color: C.redInk }); K.textBtn(h, '准确率', 'chart-column'); K.textBtn(h, '收信设置', 'mail');
  const a = H(v, 8, { width: 'fill_container', height: 44, padding: [0, 16], cornerRadius: 8, fill: fill(C.redSoft) }); icon(a, 'circle-x', 16, C.red); T(a, 'sales@example.com 密码失效，12-16 18:20 以后没有收到邮件；更新密码后自动补收。', { size: 13, color: C.redInk }); grow(a); T(a, '更新密码', { size: 13, weight: 600, color: C.redInk });
  [v, h] = part('还没有设置邮箱');
  const e = card(v, 'fill_container', { height: 240, justifyContent: 'center', alignItems: 'center', gap: 10 }); icon(e, 'mail', 32, C.faint); T(e, '还没有收信邮箱', { size: 15, weight: 600, color: C.ink }); T(e, '添加后，新到的客户邮件会自动变成线索', { size: 13, color: C.mute }); K.primaryBtn(e, '添加邮箱');
}

// ———————————————— 详情里「处理方式」的其他情况
function variants(p, C) {
  const K = ext(C); const { T, H, V, icon, grow, card } = K;
  const offBtn = (p2, t) => { const b = H(p2, 0, { height: 36, padding: [0, 16], cornerRadius: 8, fill: fill(C.neutralSoft) }); T(b, t, { weight: 600, color: C.faint }); };
  const cell = (row, title, name, btn, o = {}) => {
    const v = V(row, 10, { width: 560 }); T(v, title, { size: 14, weight: 600, color: C.mute });
    const h = H(v, 10, { width: 'fill_container', height: 40 }); T(h, name, { size: 20, weight: 600, color: C.ink }); if (o.done) K.pill(h, '已建单', C.greenSoft, C.greenInk); else K.pill(h, '待处理', C.orangeSoft, C.orange);
    grow(h); if (o.why) T(h, o.why, { size: 12, color: C.mute }); if (o.ghost) K.ghostBtn(h, btn); else if (o.off) offBtn(h, btn); else K.primaryBtn(h, btn);
    const c = card(v, 'fill_container', { gap: 14 }); if (!o.done) T(c, '处理方式', { size: 16, weight: 600, color: C.ink }); return c;
  };
  const match = (c, ic, name, sub, act) => { const m = H(c, 10, { width: 'fill_container', padding: [12, 14], cornerRadius: 8, fill: fill(C.inset) }); icon(m, ic, 18, C.mute); const mv = V(m, 2, { width: 'fill_container' }); T(mv, name, { weight: 600, color: C.ink }); T(mv, sub, { size: 12, color: C.mute }); if (act) T(m, act, { size: 13, weight: 500, color: C.link }); };
  const row = () => H(p, 24, { alignItems: 'start' });
  let r = row();
  let c = cell(r, '疑似重复：必须先选是不是同一个客户', 'Carlos Mendes', '建询盘', { off: 1, why: '先选客户' });
  K.option(c, 'Carlos Mendes · 巴西', '同渠道同名 · 负责人 王芳 · 2026-08-14 登记', 0); K.option(c, '都不是，按新客户处理', '', 0);
  c = cell(r, '公海客户：由分配人指定负责人', 'Delta Industrial', '建询盘', { off: 1, why: '先选负责人' });
  match(c, 'users', 'Delta Industrial', '公海客户 · 签名邮箱一致 · 上次询盘 2025-11-06', '更换客户');
  let t = K.two(c); K.field(t, '动作', '建询盘', { req: 1, sel: 1 }); K.field(t, '负责人', '请选择业务员', { req: 1, sel: 1, ph: 1, focus: 1, note: '确认后客户移出公海，归这位业务员' });
  r = row();
  c = cell(r, '已有客户回复：只提醒，不建单', 'Snapline Supplies', '提醒陈晨');
  match(c, 'user-check', 'Snapline Supplies', '已有客户 · 公司名和国家一致 · 负责人 陈晨', '更换客户');
  t = K.two(c); K.field(t, '动作', '只提醒负责人', { req: 1, sel: 1 }); K.field(t, '负责人', '陈晨', { sel: 1 });
  c = cell(r, '未识别：对照原文人工填写', 'RFQ list December', '确认', { off: 1, why: '先选动作' });
  K.callout(c, 'triangle-alert', 'AI 没有识别出内容。点「重新识别」再试，或对照邮件原文填写。', { color: C.orange, bg: C.orangeSoft });
  t = K.two(c); K.field(t, '动作', '请选择', { req: 1, sel: 1, ph: 1 }); K.field(t, '负责人', '请选择业务员', { req: 1, sel: 1, ph: 1 });
  r = row();
  c = cell(r, '确认时发现客户刚被别人登记', 'Youssef Adel', '改用这个客户');
  K.callout(c, 'triangle-alert', '这个邮箱已经登记为客户 Nile Drives（负责人 张伟），没有建单。', { color: C.orange, bg: C.orangeSoft });
  c = cell(r, '已建单：列出单号，接着看下一条', 'Marco Ruiz', '下一条待处理 · 6', { done: 1, ghost: 1 });
  const h = H(c, 8, { width: 'fill_container' }); icon(h, 'circle-check', 18, C.green); T(h, '建好的单据', { size: 16, weight: 600, color: C.ink }); grow(h); T(h, '李娜 · 今天 10:38', { size: 13, color: C.mute });
  [['客户', 'Marco Ruiz', '国家待补'], ['商机', 'OP20261217003', ''], ['询盘', 'IQ20261217008', 'AI 解析中']].forEach(([a, b2, s], i) => { if (i) K.hr(c); const l = H(c, 12, { width: 'fill_container', height: 24 }); T(l, a, { color: C.mute, w: 40 }); T(l, b2, { weight: 600, color: C.link }); grow(l); if (s) K.pill(l, s, i ? C.neutralSoft : C.orangeSoft, i ? C.mute : C.orange); });
}

// ———————————————— 菜单、忽略弹窗
function misc(p, C) {
  const K = ext(C); const { T, H, V, icon, grow, card } = K;
  const side = V(p, 10); T(side, '菜单位置', { size: 14, weight: 600, color: C.mute });
  const s = card(side, 244, { padding: 14, gap: 2 });
  const g = H(s, 10, { width: 'fill_container', height: 40, padding: [0, 12], cornerRadius: 8, fill: fill('#EDEEEF') }); icon(g, 'briefcase', 20, C.primary); T(g, '销售管理', { weight: 500, color: C.primary }); grow(g); icon(g, 'chevron-down', 16, C.primary);
  ['客户跟进', '线索管理', '商机管理', '客户管理', '询盘管理'].forEach((t) => { const on = t === '线索管理'; const r = H(s, 14, { width: 'fill_container', height: 40, padding: [0, 18], cornerRadius: 8, ...(on ? { fill: fill(C.primarySoft) } : {}) }); I(r, { type: 'frame', width: 8, height: 8, cornerRadius: 4, fill: fill(on ? C.primary : C.card), ...(on ? {} : K.line(C.faint)) }); T(r, t, { weight: on ? 600 : 400, color: on ? C.primary : C.sub }); grow(r); if (on) { const n = H(r, 0, { height: 20, padding: [0, 7], cornerRadius: 10, fill: fill(C.red) }); T(n, '7', { size: 12, weight: 600, color: '#FFFFFF' }); } });
  const mv = V(p, 10); T(mv, '忽略弹窗', { size: 14, weight: 600, color: C.mute });
  const m = card(mv, 480, { padding: 0, gap: 0, effects: C.drawerShadow });
  const h = H(m, 8, { width: 'fill_container', height: 56, padding: [0, 24] }); T(h, '忽略线索 · Marco Ruiz', { size: 16, weight: 600, color: C.ink }); grow(h); icon(h, 'x', 18, C.mute);
  const b = V(m, 12, { width: 'fill_container', padding: [8, 24, 20, 24] }); const l = H(b, 4); T(l, '*', { size: 13, color: C.red }); T(l, '原因', { size: 13, color: C.mute });
  const ch = H(b, 8); ['广告', '平台通知', '重复', '无效询盘', '其他'].forEach((t, i) => K.selChip(ch, t, i === 3));
  K.field(b, '说明', '选填', { ph: 1 });
  const f = H(m, 8, { width: 'fill_container', height: 64, padding: [0, 24] }); T(f, '忽略后可以恢复', { size: 12, color: C.mute }); grow(f); K.ghostBtn(f, '取消'); K.primaryBtn(f, '忽略');
}

// ———————————————— 抽屉
function drawer(name, C, w, title) {
  const K = ext(C); const { T, H, V, icon } = K;
  const outer = board(name, C, 1366, { pad: 0, gap: 0, v: 1 }); const bd = H(outer, 0, { width: 1366, height: 768, alignItems: 'start' });
  I(bd, { type: 'frame', width: 1366 - w, height: 768, fill: fill(C.scrim) });
  const d = V(bd, 0, { width: w, height: 768, fill: fill(C.card), effects: C.drawerShadow });
  const h = H(d, 12, { width: 'fill_container', height: 60, padding: [0, 24] }); icon(h, 'x', 18, C.mute); T(h, title, { size: 16, weight: 600, color: C.ink });
  K.hr(d);
  return { K, d, b: V(d, 16, { width: 'fill_container', height: 640, padding: [20, 24] }) };
}
// 收信设置：收信邮箱（每个邮箱的收取范围）与平台通知地址（2026-12-17 用户提出按发件地址过滤）
const MAILS = [['info@example.com', 'green', '正常', '1 分钟前检查 · 今天 31 封', '全部邮件', '编辑'], ['kevin@example.com', 'green', '正常', '1 分钟前检查 · 今天 6 封', '只收平台通知', '编辑'], ['sales@example.com', 'red', '登录失败，请检查专用密码', '最近成功 12-16 18:20', '只收平台通知', '更新密码']];
const mailItem = (K, C, p, m) => {
  const { T, H, V, icon } = K; const err = m[1] === 'red';
  const x = H(p, 12, { width: 'fill_container', padding: [14, 16], cornerRadius: 10, fill: fill(C.inset) }); icon(x, 'mail', 20, C.mute);
  const v = V(x, 4, { width: 'fill_container' }); const n = H(v, 8); T(n, m[0], { weight: 600, color: C.ink }); K.pill(n, m[4], C.neutralSoft, C.sub);
  const s = H(v, 6); I(s, { type: 'frame', width: 8, height: 8, cornerRadius: 4, fill: fill(C[m[1]]) }); T(s, m[2], { size: 12, color: err ? C.redInk : C.sub }); T(s, '· ' + m[3], { size: 12, color: C.mute });
  T(x, m[5], { size: 13, weight: 500, color: C.link }); const sw = H(x, 0, { width: 36, height: 20, padding: 2, cornerRadius: 10, justifyContent: 'end', fill: fill(C.primary) }); I(sw, { type: 'frame', width: 16, height: 16, cornerRadius: 8, fill: fill('#FFFFFF') });
};
const secTitle = (K, C, p, t, sub, act, ic) => { const h = K.H(p, 8, { width: 'fill_container', height: 28 }); K.T(h, t, { size: 14, weight: 600, color: C.ink }); if (sub) K.T(h, sub, { size: 12, color: C.mute }); K.grow(h); if (act) { const a = K.H(h, 4); if (ic) K.icon(a, ic, 14, C.link); K.T(a, act, { size: 13, weight: 500, color: C.link }); } };
const PLATS = [['阿里巴巴国际站', 'feedback@email.alibaba.com'], ['中国制造网', 'en_notification@made-in-china.com']];
// 近 7 天没收的平台邮件：平台换了通知地址时能发现，并能直接加入
const skipped = (K, C, b) => {
  const { T, H, V } = K; const y = V(b, 4, { width: 'fill_container' });
  secTitle(K, C, y, '没收的平台邮件', '近 7 天 · 如有询盘通知，点「加入」以后就会收');
  const x = V(y, 0, { width: 'fill_container', padding: [4, 16], cornerRadius: 10, fill: fill(C.inset) });
  [['阿里巴巴国际站', 'notice@service.alibaba.com', '9 封', '今天 08:12'], ['中国制造网', 'promotion@made-in-china.com', '5 封', '12-16 10:05']].forEach((r, k) => {
    if (k) K.hr(x); const w = H(x, 12, { width: 'fill_container', height: 44 });
    T(w, r[0], { size: 13, color: C.mute, w: 112 }); T(w, r[1], { size: 14, color: C.ink, w: 'fill_container' }); T(w, r[2], { size: 13, color: C.sub, w: 44, align: 'right' }); T(w, r[3], { size: 12, color: C.mute, w: 76, align: 'right' }); const j = H(w, 0, { padding: [0, 0, 0, 8] }); T(j, '加入', { size: 13, weight: 500, color: C.link });
  });
};
function mailSettings(C, name) {
  const { K, b } = drawer(name, C, 640, '收信设置'); const { T, H, V } = K;
  const a = V(b, 12, { width: 'fill_container' }); secTitle(K, C, a, '收信邮箱', '', '添加邮箱', 'plus'); MAILS.forEach((m) => mailItem(K, C, a, m));
  const p = V(b, 4, { width: 'fill_container', padding: [8, 0, 0, 0] }); secTitle(K, C, p, '平台通知地址', '平台邮件只收这些地址发来的', '修改');
  const t = V(p, 0, { width: 'fill_container', padding: [4, 16], cornerRadius: 10, fill: fill(C.inset) });
  PLATS.forEach((r, k) => { if (k) K.hr(t); const w = H(t, 12, { width: 'fill_container', height: 44 }); T(w, r[0], { size: 13, color: C.mute, w: 112 }); T(w, r[1], { size: 14, color: C.ink, w: 'fill_container' }); });
  skipped(K, C, V(b, 0, { width: 'fill_container', padding: [8, 0, 0, 0] }));
}
// C3 添加邮箱：选收取范围
function mailForm(C) {
  const { K, b } = drawer('C3 收信设置-添加邮箱-浅色-1366x768', C, 640, '收信设置'); const { T, H, V, icon, grow } = K;
  secTitle(K, C, b, '收信邮箱'); mailItem(K, C, b, MAILS[0]);
  const f = V(b, 14, { width: 'fill_container', padding: 16, cornerRadius: 10, fill: fill(C.card), ...K.line(C.hairline) });
  T(f, '添加邮箱', { size: 14, weight: 600, color: C.ink });
  const t0 = K.two(f); K.field(t0, '邮箱地址', 'kevin@example.com', { req: 1 }); K.field(t0, '专用密码', '••••••••••••••••', { req: 1, note: '不是登录密码，加密保存，之后不再显示' });
  const t1 = K.two(f); K.field(t1, '收信服务器', 'imap.example.com', { req: 1 }); const pt = V(t1, 6, { width: 'fill_container' }); T(pt, '端口', { size: 13, color: C.mute }); T(H(pt, 0, { height: 36 }), '993（加密）', { color: C.ink });
  const g = V(f, 6, { width: 'fill_container' }); const l = H(g, 6); T(l, '*', { size: 13, color: C.red }); T(l, '收取范围', { size: 13, color: C.mute });
  const o = H(g, 12, { width: 'fill_container' }); K.option(o, '全部邮件', '公共邮箱：客户会直接写来', false); K.option(o, '只收平台通知', '个人邮箱：其他邮件不读取内容', true);
  K.callout(f, 'info', '从启用时开始收新邮件，不补收以前的；不会改动邮箱里的邮件。');
  const a = H(f, 8, { width: 'fill_container' }); const ok = H(a, 4); icon(ok, 'circle-check', 14, C.green); T(ok, '连接成功', { size: 13, color: C.greenInk }); grow(a); K.ghostBtn(a, '取消'); K.ghostBtn(a, '测试连接'); K.primaryBtn(a, '保存并启用');
}
// C4 修改平台通知地址：一个平台可以有多个地址；地址须属于该平台
function platformForm(C) {
  const { K, b } = drawer('C4 收信设置-平台通知地址-浅色-1366x768', C, 640, '收信设置'); const { T, H, V, icon, grow } = K;
  const a = V(b, 12, { width: 'fill_container' }); secTitle(K, C, a, '收信邮箱', '', '添加邮箱', 'plus'); MAILS.slice(0, 2).forEach((m) => mailItem(K, C, a, m));
  const f = V(b, 14, { width: 'fill_container', padding: 16, cornerRadius: 10, fill: fill(C.card), ...K.line(C.hairline) });
  T(f, '平台通知地址', { size: 14, weight: 600, color: C.ink });
  const tagBox = (label, tags, o = {}) => {
    const g = V(f, 6, { width: 'fill_container' }); const l = H(g, 6); T(l, '*', { size: 13, color: C.red }); T(l, label, { size: 13, color: C.mute });
    const x = H(g, 6, { width: 'fill_container', height: 40, padding: [0, 8], cornerRadius: 8, fill: fill(C.card), ...K.line(o.err ? C.red : C.control) });
    tags.forEach((t) => { const c = H(x, 6, { height: 26, padding: [0, 8], cornerRadius: 6, fill: fill(C.neutralSoft) }); T(c, t, { size: 13, color: C.ink }); icon(c, 'x', 12, C.mute); }); grow(x);
    if (o.err) T(g, o.err, { size: 12, color: C.redInk });
  };
  tagBox('阿里巴巴国际站', ['feedback@email.alibaba.com']); tagBox('中国制造网', ['en_notification@made-in-china.com', 'notice@example.com'], { err: 'notice@example.com 不是中国制造网的邮箱，地址须以 made-in-china.com 结尾' });
  const z = H(f, 8, { width: 'fill_container' }); T(z, '输入地址后按回车，可以填多个', { size: 12, color: C.mute }); grow(z); K.ghostBtn(z, '取消'); K.primaryBtn(z, '保存');
}
function accuracy(C) {
  const { K, b } = drawer('C2 准确率-浅色-1366x768', C, 800, '建议准确率'); const { T, H, V, grow } = K;
  const h = H(b, 8, { width: 'fill_container' }); T(h, '建议没有被人修改的比例', { size: 13, color: C.mute }); grow(h); K.input(h, 240, '2026-12-01 ~ 2026-12-31', { date: 1 });
  const rows = [['中国制造网', 40, '97.5%', '100.0%', '97.5%', 95], ['阿里巴巴国际站', 86, '93.0%', '90.7%', '95.3%', 83.7], ['独立站', 24, '83.3%', '87.5%', '90.0%', 75], ['合计', 150, '92.7%', '92.7%', '95.2%', 85.3]];
  K.table(b, [['渠道', 'fill_container'], ['已处理', 80, 'r'], ['动作', 90, 'r'], ['客户', 90, 'r'], ['负责人', 90, 'r'], ['三项都没改', 200, 'r']], rows.map((r) => (k, x) => {
    if (k === 0) T(x, r[0], { weight: 500, color: C.ink });
    if (k > 0 && k < 5) T(x, String(r[k]), { color: r[k] === '—' ? C.faint : C.ink });
    if (k === 5) { if (r[5] < 0) T(x, '—', { color: C.faint }); else { const l = H(x, 10); K.bar(l, 80, r[5] / 100); T(l, r[5].toFixed(1) + '%', { weight: 600, color: C.ink }); } }
  }), { boxed: 1, rowH: 52 });
}

// ———————————————— 画板
const L = THEMES.light; const D = THEMES.dark;
let b = board('L1 线索管理-分配人-浅色', L, 1138, { page: 1 }); listPage(b, L, { hover: 1 });
b = board('L2 线索管理-分配人-深色', D, 1138, { page: 1 }); listPage(b, D);
b = board('L3 线索管理-业务员-浅色', L, 1138, { page: 1 }); listPage(b, L, { sales: 1 });
b = board('L4 线索管理-建议忽略-浅色', L, 1138, { page: 1 }); listPage(b, L, { ignored: 1 });
b = board('L5 线索管理-处理完-浅色', L, 1138, { page: 1 }); listPage(b, L, { empty: 1 });
b = board('D1 线索详情-新客户-浅色', L, 1138, { page: 1 }); detailPage(b, L);
b = board('D2 线索详情-新客户-深色', D, 1138, { page: 1 }); detailPage(b, D);
b = board('D3 线索详情-其他情况-浅色', L, 1208, { page: 1, v: 1 }); variants(b, L);
b = board('S1 菜单与忽略弹窗-浅色', L, 840, { page: 1 }); misc(b, L);
mailSettings(L, 'C1 收信设置-浅色-1366x768');
accuracy(L);
// UI 评审补画（2026-12-17）
b = board('P1 线索详情-业务员看已有客户-浅色', L, 1138, { page: 1 }); ownCustomer(b, L);
b = board('P2 线索详情-疑似重复选中后-浅色', L, 1138, { page: 1 }); suspectChosen(b, L);
b = board('P3 线索详情-发件人未验证带附件-浅色', L, 1138, { page: 1 }); unverified(b, L);
b = board('P4 线索管理-状态全部-浅色', L, 1138, { page: 1 }); allList(b, L);
b = board('P5 线索管理-收信异常与未设置-浅色', L, 1138, { page: 1, v: 1 }); mailboxStates(b, L);
// 收件规则（2026-12-17）
mailForm(L);
platformForm(L);
mailSettings(D, 'C5 收信设置-深色-1366x768');
} catch (e) {
  I(null, { type: 'text', name: 'SCRIPT-ERROR', content: 'SCRIPT-ERROR ' + String(e && e.stack || e), fontSize: 14 });
}
