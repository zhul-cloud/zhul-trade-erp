// openspec feedback-1211 原型：今日待办主联系人、询盘再下一单、出库改货代、新建 PI 按型号搜索、水单手续费。
// 单独用 op design 生成；令牌取自 src/theme/palette.ts（琥珀主题，浅色、深色），弹窗照现有组件宽度：
// 新建询盘 720、新建 PI 960、上传水单 560、登记到账 600、改货代 520（新）。数据为示意。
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

// ———————————————— A 今日待办：客户卡片加主联系人
function todayPanel(p, C, team) {
  const K = kit(C); const { T, H, V, icon, grow, pill, card, check, textBtn } = K;
  const c = card(p, 1124, { gap: 0, padding: 0, clipContent: true });
  const top = H(c, 12, { width: 'fill_container', height: 56, padding: [0, 20] });
  T(top, '今日待办', { size: 16, weight: 600, color: C.ink });
  T(top, '已逾期 2 · 今天 3 · 本周还有 6', { size: 13, color: C.mute });
  grow(top);
  K.ghostBtn(top, team ? '负责人：全部' : '搜索客户', { h: 32, size: 13, ic: team ? 'users' : 'search' });
  const sec = (t, n) => { const s = H(c, 8, { width: 'fill_container', height: 40, padding: [0, 20], fill: fill(C.head) }); T(s, t, { size: 13, weight: 600, color: C.sub }); T(s, n, { size: 13, color: C.mute }); };
  const custs = [
    { sec: ['已逾期', '2 个客户'], name: 'ADORA INDUSTRIAL S.L.', grade: 'A', star: 4, country: '西班牙', contact: 'Maria Lopez', title: 'Purchasing Manager', owner: '李强', due: '逾期 2 天', overdue: 1, stage: '商机成交 · 报价反馈', docs: 3, src: '系统提醒：报价单 FWQT20261205003 发出 6 天客户未回复', sop: 'SOP 建议：先问客户是否收到报价、对价格有无疑问' },
    { name: 'Müller Automation GmbH', grade: 'S', star: 5, country: '德国', contact: 'Tom Becker', title: '', owner: '周宁', due: '逾期 1 天', overdue: 1, stage: '订单履约 · 已出运', docs: 1, src: '我定的下一步：提醒客户提单已出，确认收货地址', sop: 'SOP 建议：发提单与预计到港日期' },
    { sec: ['今天', '3 个客户'], name: 'Kansai Robotics Co., Ltd.', grade: 'B', star: 3, country: '日本', contact: 'Sato Ken', title: 'Engineer', owner: '王敏', due: '今天', stage: '客户经营 · 复购提醒', docs: 1, src: '系统提醒：按采购规律本周可能补货', sop: 'SOP 建议：问一下下一批需求和数量' },
    { name: 'Électro Industrie SARL', grade: '', star: 2, country: '法国', contact: '', owner: '李强', due: '今天', stage: '主动开发 · 首次触达', docs: 1, src: '我定的下一步：发第二封开发信', sop: 'SOP 建议：换一个产品线切入' },
  ];
  custs.forEach((x, i) => {
    if (x.sec) sec(x.sec[0], x.sec[1]);
    else K.hr(c);
    const row = H(c, 0, { width: 'fill_container', alignItems: 'start' });
    I(row, { type: 'frame', width: 3, height: 116, cornerRadius: 2, fill: fill(x.overdue ? C.red : C.card) });
    const body = V(row, 6, { width: 'fill_container', padding: [12, 20, 12, 12] });
    const h1 = H(body, 8, { width: 'fill_container' });
    check(h1, i === 0);
    T(h1, x.name, { weight: 600, color: C.ink });
    if (x.grade) pill(h1, x.grade, C.neutralSoft, C.sub); else pill(h1, '未成交', C.neutralSoft, C.mute);
    const st = H(h1, 4, { height: 22, padding: [0, 8], cornerRadius: 8, fill: fill(C.orangeSoft) }); icon(st, 'star', 12, C.orangeMain); T(st, x.star + ' / 5', { size: 12, weight: 600, color: C.orange });
    T(h1, x.country, { size: 12, color: C.mute });
    // 新增：主联系人（人形图标区分负责人）
    if (x.contact) {
      const ct = H(h1, 4); icon(ct, 'user-round', 12, C.mute);
      T(ct, x.contact + (x.title ? '（' + x.title + '）' : ''), { size: 12, color: C.sub });
    }
    if (team) T(h1, '· ' + x.owner, { size: 12, color: C.mute });
    grow(h1);
    T(h1, x.due, { weight: 600, color: x.overdue ? C.redInk : C.ink });
    const h2 = H(body, 8, { width: 'fill_container', padding: [0, 0, 0, 24] });
    pill(h2, x.stage, C.neutralSoft, C.sub);
    if (x.docs > 1) T(h2, x.docs + ' 张单据到期 ▾', { size: 12, color: C.mute });
    grow(h2);
    textBtn(h2, '延后', { h: 28, size: 13 });
    K.ghostBtn(h2, '记跟进', { h: 28, size: 13 });
    const h3 = V(body, 2, { padding: [0, 0, 0, 24] });
    T(h3, x.src, { size: 13, color: C.sub });
    T(h3, x.sop, { size: 12, color: C.mute });
  });
  return c;
}

// ———————————————— B 询盘再下一单
function inquiryHeader(p, C, st) {
  const K = kit(C); const { T, H, V, icon, grow, pill, card, primaryBtn, textBtn } = K;
  const c = card(p, 1124, { gap: 8 });
  const r = H(c, 10, { width: 'fill_container' });
  T(r, st === 'cancelled' ? 'IQ20261108006' : 'IQ20261020003', { size: 20, weight: 600, color: C.ink });
  if (st === 'cancelled') pill(r, '已取消', C.neutralSoft, C.mute); else pill(r, '已成交', C.greenSoft, C.greenInk);
  grow(r);
  textBtn(r, '再下一单', { ic: 'copy-plus', color: C.link });
  if (st !== 'cancelled') textBtn(r, '编辑', { ic: 'pencil', color: C.link });
  const mo = H(r, 0, { width: 36, height: 36, justifyContent: 'center', cornerRadius: 18 }); icon(mo, 'ellipsis', 18, C.sub);
  if (st !== 'cancelled') primaryBtn(r, '再报一张');
  T(c, 'ACROBOT TECHNOLOGIES LTD · 老客户 · 王敏 · ' + (st === 'cancelled' ? '2026-11-08 09:40' : '2026-10-20 10:12') + ' 创建', { size: 13, color: C.mute });
  if (st !== 'cancelled') {
    const tip = H(c, 6, { padding: [8, 12], cornerRadius: 8, fill: fill(C.tip) });
    T(tip, '照这张询盘的型号新建一张询盘，下一步可以改型号和数量', { size: 12, color: C.tipInk });
  }
  return c;
}

function reorderModal(p, C, o = {}) {
  const K = kit(C); const { T, H, V, icon, grow, pill, field, note } = K;
  const M = K.modal(p, '再下一单', 720);
  note(M.b, '将带入 IQ20261020003 的 5 个型号，下一步可以改型号、数量，删行或加行', { ic: 'copy-plus', icColor: C.link, tw: 600 });
  const g1 = H(M.b, 16, { width: 'fill_container', alignItems: 'start' });
  field(g1, '客户', 'ACROBOT TECHNOLOGIES LTD', { req: 1, disabled: 1 });
  field(g1, '来源', '阿里巴巴国际站', { req: 1, sel: 1 });
  const g2 = H(M.b, 16, { width: 'fill_container', alignItems: 'start' });
  field(g2, '询盘日期', '2026-12-13', { req: 1, date: 1 });
  field(g2, '报价截止', '2026-12-13', { req: 1, date: 1 });
  const ur = V(g2, 6, { width: 120 }); const ul = H(ur, 4); T(ul, '紧急', { size: 13, weight: 500, color: C.sub });
  const sw = H(ur, 0, { width: 44, height: 22, cornerRadius: 11, padding: [0, 2], fill: fill(C.track) }); I(sw, { type: 'ellipse', width: 18, height: 18, fill: fill('#FFFFFF') });
  const g3 = H(M.b, 16, { width: 'fill_container', alignItems: 'start' });
  field(g3, '询盘等级', 'A 级 · 重点', { req: 1, sel: 1, w: 220 });
  field(g3, '关联商机', '', { sel: 1, custom: (inp) => {
    T(inp, o.ended ? 'OPP20261202004' : 'OPP20261012001', { color: C.ink });
    pill(inp, o.ended ? '初步沟通' : '已报价', C.infoSoft, C.info);
    T(inp, o.ended ? '补货 PLC' : 'PLC 改造项目', { color: C.sub });
  }, below: o.ended ? (fw) => T(fw, '原询盘的商机已赢单，默认选了这个客户最近一条进行中的商机；创建后商机推进到「有效商机」', { size: 12, color: C.mute, w: 430 }) : null });
  field(M.b, '询盘内容（选填）', '客户这次要补的货、改动的地方，可以写在这里', { ph: 1, area: 1 });
  const at = H(M.b, 8, { width: 'fill_container', height: 44, padding: [0, 14], cornerRadius: 8, stroke: { thickness: 1, align: 'inside', fill: fill(C.control) } });
  icon(at, 'paperclip', 16, C.mute); T(at, '附件（选填）：点击或拖入客户这次发来的文件', { size: 13, color: C.mute });
  grow(M.f); K.ghostBtn(M.f, '取消'); K.primaryBtn(M.f, '提交并确认型号');
  return M.m;
}

function reorderConfirm(p, C) {
  const K = kit(C); const { T, H, V, icon, grow, pill, card, primaryBtn, textBtn, check, note } = K;
  const root = V(p, 16, { width: 1124 });
  const hd = H(root, 10, { width: 'fill_container' });
  const tv = V(hd, 2); T(tv, '再下一单：确认型号', { size: 20, weight: 600, color: C.ink });
  const sr = H(tv, 6); T(sr, 'IQ20261213001 · ACROBOT TECHNOLOGIES LTD · 阿里巴巴国际站 · 2026-12-13 · 来源单号', { size: 13, color: C.mute }); T(sr, 'IQ20261020003', { size: 13, weight: 600, color: C.ink });
  grow(hd);
  textBtn(hd, '稍后再确认', { color: C.link });
  primaryBtn(hd, '生成询价任务', 'check');
  const c = card(root, 'fill_container', { gap: 0, padding: 0, clipContent: true });
  const bar = H(c, 10, { width: 'fill_container', height: 52, padding: [0, 20] });
  T(bar, '型号明细', { size: 16, weight: 600, color: C.ink });
  T(bar, '已从 IQ20261020003 带入 5 行 · 3 行有可复用的历史价', { size: 13, color: C.mute });
  grow(bar); textBtn(bar, '加一行', { ic: 'plus', color: C.link, h: 32, size: 13 });
  const cols = [['#', 44], ['品牌 / 品类', 190], ['型号 / 订货号', 300], ['数量 / 生命周期', 170], ['价格来源', 'fill_container'], ['', 56]];
  const hr = H(c, 0, { width: 'fill_container', height: 44, fill: fill(C.head) });
  cols.forEach(([t, w]) => { const x = H(hr, 0, { width: w, padding: [0, 12] }); T(x, t, { size: 13, color: C.mute }); });
  const rows = [
    ['1', 'Siemens', 'PLC', '6ES7214-1AG40-0XB0', '', '5', '原询盘 2', '复用 11-02 询价 · CNY 1,860.00', 1],
    ['2', 'Siemens', '扩展模块', '6ES7223-1PL32-0XB0', '', '4', '', '复用 11-02 询价 · CNY 1,120.00', 1],
    ['3', 'Omron', '光电传感器', 'E3Z-D61', '真实型号', '20', '', '复用 10-28 询价 · CNY 96.00', 1],
    ['4', 'Schneider', '变频器', 'ATV320U15N4B', '', '2', '', '没有可复用的价格，确认后生成询价任务', 0],
    ['5', 'Mitsubishi', '伺服', 'HG-KR43J', '', '1', '', '没有可复用的价格，确认后生成询价任务', 0],
  ];
  rows.forEach((r) => {
    K.hr(c);
    const row = H(c, 0, { width: 'fill_container', height: 76 });
    const cell = (w) => V(row, 2, { width: w, padding: [0, 12], justifyContent: 'center' });
    let x = cell(44); T(x, r[0], { color: C.mute });
    x = cell(190); T(x, r[1], { color: C.ink }); T(x, r[2], { size: 12, color: C.mute });
    x = cell(300); const mr = H(x, 6); const mi = H(mr, 0, { width: 196, height: 32, padding: [0, 11], cornerRadius: 6, stroke: { thickness: 1, align: 'inside', fill: fill(C.control) } }); T(mi, r[3], { color: C.ink });
    if (r[4]) pill(mr, r[4], C.neutralSoft, C.mute);
    T(x, '订货号 —', { size: 12, color: C.mute });
    x = cell(170); const qi = H(x, 0, { width: 90, height: 32, padding: [0, 11], cornerRadius: 6, stroke: { thickness: 1, align: 'inside', fill: fill(r[0] === '1' ? C.primary : C.control) } }); T(qi, r[5], { color: C.ink });
    T(x, r[6] ? '在产 · ' + r[6] + ' → 5' : '在产', { size: 12, color: C.mute });
    x = cell('fill_container'); T(x, r[7], { size: 13, color: r[8] ? C.greenInk : C.mute });
    x = cell(56); icon(x, 'trash-2', 16, C.mute);
  });
  return root;
}

// ———————————————— C 销售出库改货代
function outboundHeader(p, C, state) {
  const K = kit(C); const { T, H, V, icon, grow, pill, card, primaryBtn, textBtn } = K;
  const c = card(p, 1124, { gap: 8 });
  const r = H(c, 10, { width: 'fill_container' });
  T(r, 'OB20261207004', { size: 20, weight: 600, color: C.ink });
  const locked = state.startsWith('lock');
  if (state === 'pending') pill(r, '待打包', C.neutralSoft, C.sub);
  else pill(r, '已交货代', C.greenSoft, C.greenInk);
  grow(r);
  if (state === 'pending') textBtn(r, '修改通知', { ic: 'pencil', color: C.link });
  textBtn(r, '改货代', { ic: 'truck', color: locked ? C.faint : C.link });
  const mo = H(r, 0, { width: 36, height: 36, justifyContent: 'center', cornerRadius: 18 }); icon(mo, 'ellipsis', 18, C.sub);
  if (state === 'pending') primaryBtn(r, '打包');
  T(c, '来源单号 SO20261205002 · PRIME CONTROLS LLC · 艾莎 12-07 15:19 创建', { size: 13, color: C.mute });
  const g = H(c, 40, { width: 'fill_container', padding: [8, 0, 0, 0] });
  const kv = (k, v) => { const x = V(g, 2); T(x, k, { size: 12, color: C.mute }); T(x, v, { color: C.ink }); };
  kv('货代', 'YC/AL/AMJID/BTM/AIR');
  kv('发货来源', '发货通知');
  if (state !== 'pending') { kv('箱数', '2 箱'); kv('计费重', '18.60 kg'); }
  const tips = { 'lock-ship': '已放进出运单 SH20261210001，先从出运单里移出再改货代', 'lock-waybill': '快递 顺丰 SF1428806617 上还有 OB20261208003，请仓库先撤销交货代再改', 'lock-closed': '交货代在 2026-11，库存已结账，先撤销结账再改' };
  if (tips[state]) {
    const tw = H(c, 0, { width: 'fill_container', justifyContent: 'end' });
    const tip = H(tw, 6, { padding: [8, 12], cornerRadius: 8, fill: fill(C.tip) });
    T(tip, tips[state], { size: 12, color: C.tipInk });
  }
  return c;
}

function forwarderModal(p, C, kind) {
  const K = kit(C); const { T, H, V, icon, grow, pill, field, note } = K;
  const M = K.modal(p, '改货代 · ' + (kind === 'group' ? 'OB20261203001' : 'OB20261207004'), 520);
  const cur = H(M.b, 8, { width: 'fill_container', padding: [10, 14], cornerRadius: 8, fill: fill(C.inset) });
  T(cur, '当前货代', { size: 13, color: C.mute }); T(cur, kind === 'group' ? '深圳捷运国际物流' : 'YC/AL/AMJID/BTM/AIR', { size: 13, weight: 600, color: C.ink });
  if (kind === 'open') {
    const w = V(M.b, 4, { width: 'fill_container' });
    field(w, '新货代', '请选择', { req: 1, sel: 1, ph: 1, focus: 1 });
    const pop = V(w, 0, { width: 'fill_container', padding: 4, cornerRadius: 8, fill: fill(C.card), effects: C.modalShadow.length ? C.modalShadow : [], ...(C.stroke ? { stroke: C.stroke } : {}) });
    const grp = (t) => { const g = H(pop, 0, { width: 'fill_container', height: 30, padding: [0, 12] }); T(g, t, { size: 12, color: C.mute }); };
    const opt = (a, hint, o2 = {}) => { const r = H(pop, 6, { width: 'fill_container', height: 34, padding: [0, 12], cornerRadius: 4, ...(o2.hover ? { fill: fill(C.inset) } : {}) }); T(r, a, { color: o2.dis ? C.faint : C.ink }); grow(r); if (hint) T(r, hint, { size: 12, color: C.mute }); };
    grp('客户指定');
    opt('PRIME CONTROLS · DHL 账号取件', '上门取件 · DHL');
    grp('公司货代');
    opt('深圳市中锦成国际货运代理有限公司', '', { hover: 1 });
    opt('深圳捷运国际物流', '');
    opt('YC/AL/AMJID/BTM/AIR', '当前', { dis: 1 });
    return M.m;
  }
  field(M.b, '新货代', '深圳市中锦成国际货运代理有限公司', { req: 1, sel: 1, focus: kind === 'handed' });
  field(M.b, '原因', '客户改用中锦成，发通知时选错了', { req: 1, area: 1 });
  if (kind === 'handed') note(M.b, '已交货代：快递 顺丰 SF1428803921 的寄往货代、调到货代仓的库存一起改到新货代', { ic: 'package-check', tw: 420 });
  if (kind === 'group') note(M.b, 'OB20261203001、OB20261203002 合并打包，会一起改', { ic: 'boxes', tw: 420 });
  grow(M.f); K.ghostBtn(M.f, '取消'); K.primaryBtn(M.f, '改货代');
  return M.m;
}

// ———————————————— D 新建 PI 按型号搜索
function piModal(p, C, o = {}) {
  const K = kit(C); const { T, H, V, icon, grow, pill, check } = K;
  const M = K.modal(p, '新建 PI · 从报价单挑型号', 960);
  const g = H(M.b, 16, { width: 'fill_container', alignItems: 'start' });
  const left = V(g, 8, { width: 280 });
  const s = H(left, 8, { width: 'fill_container', height: 32, padding: [0, 11], cornerRadius: 6, stroke: { thickness: 1, align: 'inside', fill: fill(C.primary) } });
  icon(s, 'search', 14, C.mute); T(s, '6ES7214', { color: C.ink }); grow(s); icon(s, 'circle-x', 14, C.faint);
  T(left, '只列出有「已发送 / 部分成交」报价单的客户', { size: 12, color: C.mute });
  const cust = (n, sub, on) => { const b = V(left, 2, { width: 'fill_container', padding: [10, 12], cornerRadius: 10, fill: fill(C.inset), stroke: { thickness: on ? 2 : 1, align: 'inside', fill: fill(on ? C.link : C.hairline) } }); const h = H(b, 6); T(h, n, { weight: 600, color: C.ink }); if (on) icon(h, 'circle-check', 14, C.link); T(b, sub, { size: 12, color: C.mute }); };
  cust('ACROBOT TECHNOLOGIES LTD', '英国 · 2 张报价单含这个型号', 1);
  cust('Müller Automation GmbH', '德国 · 1 张报价单含这个型号');
  const right = V(g, 12, { width: 'fill_container' });
  T(right, 'ACROBOT TECHNOLOGIES LTD 的报价单（按发送时间从新到旧），可以跨多张报价单挑型号', { size: 13, color: C.sub });
  if (o.kept) {
    const kp = H(right, 8, { width: 'fill_container', padding: [10, 14], cornerRadius: 8, fill: fill(C.inset) });
    icon(kp, 'list-checks', 16, C.mute); T(kp, '另有 1 个已选型号不在当前结果中：E3Z-D61 × 20（FWQT20261102001）', { size: 13, color: C.sub }); grow(kp); T(kp, '展开', { size: 13, weight: 500, color: C.link });
  }
  const tri = (pp, state) => { if (state === 'some') { const b = H(pp, 0, { width: 16, height: 16, cornerRadius: 4, justifyContent: 'center', fill: fill(C.card), stroke: { thickness: 1, align: 'inside', fill: fill(C.primary) } }); I(b, { type: 'frame', width: 8, height: 8, cornerRadius: 1, fill: fill(C.primary) }); return b; } return check(pp, state === 'all'); };
  const quote = (no, sent, total, lines) => {
    const q = V(right, 8, { width: 'fill_container', padding: 14, cornerRadius: 10, fill: fill(C.card), stroke: { thickness: 1, align: 'inside', fill: fill(C.hairline) } });
    const h = H(q, 8, { width: 'fill_container' });
    T(h, no, { weight: 600, color: C.ink }); pill(h, '已发送', C.infoSoft, C.info); T(h, sent + ' 发送', { size: 12, color: C.mute });
    grow(h); T(h, total, { size: 13, color: C.sub });
    const open = lines.filter((l) => !l.inPi); const on = open.filter((l) => l.on).length;
    const sa = H(q, 6); tri(sa, on === 0 ? 'none' : on === open.length ? 'all' : 'some'); T(sa, '全选', { size: 12, color: C.sub });
    lines.forEach((l) => {
      const r = H(q, 10, { width: 'fill_container', padding: [8, 10], cornerRadius: 10, fill: fill(l.on ? C.primarySoft : C.inset), stroke: { thickness: 1, align: 'inside', fill: fill(l.on ? C.primaryLine : C.hairline) } });
      const c0 = H(r, 0, { width: 24 }); check(c0, l.on);
      const mv = V(r, 2, { width: 'fill_container' });
      const mr = H(mv, 0);
      if (l.hit) { const mk = H(mr, 0, { padding: [0, 1], cornerRadius: 3, fill: fill(C.primaryLine) }); T(mk, l.m.slice(0, 7), { weight: 600, color: C.ink }); T(mr, l.m.slice(7), { weight: 600, color: C.ink }); }
      else T(mr, l.m, { weight: 600, color: C.ink });
      T(mv, l.b, { size: 12, color: C.mute });
      if (l.inPi) pill(mv, '已在 FWPI20261108001 中', C.orangeSoft, C.orange);
      const qi = H(r, 0, { width: 96, height: 24, padding: [0, 7], cornerRadius: 4, fill: fill(l.on ? C.card : C.inset), stroke: { thickness: 1, align: 'inside', fill: fill(C.control) } }); T(qi, l.q, { size: 13, color: l.on ? C.ink : C.faint });
      const c3 = H(r, 0, { width: 110, justifyContent: 'end' }); T(c3, 'USD ' + l.p, { size: 13, color: C.sub });
      const c4 = H(r, 0, { width: 120, justifyContent: 'end' }); T(c4, 'USD ' + l.a, { weight: 600, color: C.ink });
    });
  };
  const all = !!o.all;
  quote('FWQT20261105002', '11-05 10:20', 'USD 4,360.00', [
    { m: '6ES7214-1AG40-0XB0', b: 'Siemens · PLC', hit: 1, on: 1, q: '2', p: '286.00', a: '572.00' },
    { m: '6ES7223-1PL32-0XB0', b: 'Siemens · 扩展模块', on: all, q: '4', p: '172.00', a: '688.00' },
    { m: '6ES7232-4HD32-0XB0', b: 'Siemens · 扩展模块', on: all, q: '2', p: '198.00', a: '396.00' },
    { m: '6ES7972-0BA42-0XA0', b: 'Siemens · 通讯配件', on: 0, inPi: 1, q: '6', p: '34.00', a: '204.00' },
    { m: '6EP1333-2BA20', b: 'Siemens · 电源', on: all, q: '2', p: '125.00', a: '250.00' },
  ]);
  quote('FWQT20261020004', '10-20 15:02', 'USD 1,144.00', [
    { m: '6ES7214-1AG40-0XB0', b: 'Siemens · PLC', hit: 1, on: 0, q: '4', p: '286.00', a: '1,144.00' },
  ]);
  const sum = H(M.f, 8, { width: 'fill_container' });
  const n = all ? (o.kept ? 5 : 4) : (o.kept ? 2 : 1);
  T(sum, '已选 ' + n + ' 个型号', { color: C.sub });
  T(sum, all ? (o.kept ? 'USD 3,826.00' : 'USD 1,906.00') : (o.kept ? 'USD 2,492.00' : 'USD 572.00'), { weight: 700, color: C.ink });
  K.ghostBtn(M.f, '取消'); K.primaryBtn(M.f, '生成草稿 PI');
  return M.m;
}

function switchConfirm(p, C) {
  const K = kit(C); const { T, H, V, icon } = K;
  const m = V(p, 12, { width: 416, padding: [24, 24, 20, 24], cornerRadius: 8, fill: fill(C.card), effects: C.modalShadow, ...(C.stroke ? { stroke: C.stroke } : {}) });
  const h = H(m, 10, { width: 'fill_container', alignItems: 'start' }); icon(h, 'triangle-alert', 20, C.orangeMain);
  const v = V(h, 6, { width: 'fill_container' }); T(v, '换客户会清空已选的 2 个型号', { size: 16, weight: 600, color: C.ink, w: 330 });
  T(v, '一张 PI 只能开一个客户的型号。要保留，就先用 ACROBOT 的型号生成 PI，再给 Müller Automation 开。', { size: 14, color: C.sub, w: 330 });
  const f = H(m, 8, { width: 'fill_container', justifyContent: 'end' }); K.ghostBtn(f, '取消', { h: 32 }); const b = H(f, 0, { height: 32, padding: [0, 15], cornerRadius: 8, fill: fill(C.primary) }); T(b, '换客户', { weight: 600, color: '#FFFFFF' });
  return m;
}

// ———————————————— E 水单手续费
function slipModal(p, C, o = {}) {
  const K = kit(C); const { T, H, V, icon, grow, field } = K;
  const M = K.modal(p, '上传付款水单', 560);
  T(M.b, '水单只表示客户说已经付款，不计入到账金额；财务确认到账后才算收到钱。有水单即可转成销售订单。', { size: 13, color: C.sub, w: 512 });
  const dz = H(M.b, 10, { width: 'fill_container', height: 56, padding: [0, 14], cornerRadius: 8, fill: fill(C.inset), stroke: { thickness: 1, align: 'inside', fill: fill(C.control) } });
  icon(dz, 'file-image', 18, C.mute); T(dz, o.cny ? 'alipay-1212.png' : 'TT-slip-1212.pdf', { color: C.ink }); grow(dz); icon(dz, 'trash-2', 14, C.mute);
  const g1 = H(M.b, 12, { width: 'fill_container', alignItems: 'start' });
  field(g1, '付款金额', '1,000.00', { req: 1, prefix: 'USD', below: (fw) => T(fw, '合计 USD 1,000.00', { size: 12, color: C.mute }) });
  field(g1, '付款日期', '2026-12-12', { req: 1, date: 1 });
  const g2 = H(M.b, 12, { width: 'fill_container', alignItems: 'start' });
  field(g2, '付款方式', o.cny ? '支付宝' : '银行转账', { sel: 1 });
  if (o.cny) field(g2, '客户实付人民币（选填）', '7,150.00', { prefix: 'CNY', below: (fw) => T(fw, '财务登记到账时带出', { size: 12, color: C.mute }) });
  else V(g2, 0, { width: 'fill_container' });
  const g3 = H(M.b, 12, { width: 'fill_container', alignItems: 'start' });
  const feeOpts = { prefix: o.cny ? 'CNY' : 'USD', focus: 1, help: 1, below: o.cny ? (fw) => T(fw, '客户付的是人民币，按人民币填', { size: 12, color: C.mute }) : null };
  if (o.err) Object.assign(feeOpts, { err: '手续费不能大于付款金额', focus: 0 });
  field(g3, '手续费（选填）', o.cny ? '7.15' : o.err ? '1,200.00' : '25.00', feeOpts);
  field(g3, '说明（选填）', '如 定金 50%、尾款', { ph: 1 });
  grow(M.f); K.ghostBtn(M.f, '取消'); K.primaryBtn(M.f, '上传');
  return M.m;
}

function confirmModal(p, C, o = {}) {
  const K = kit(C); const { T, H, V, icon, grow, field, note } = K;
  const M = K.modal(p, '登记到账', 600);
  const s = H(M.b, 12, { width: 'fill_container', padding: [12, 16], cornerRadius: 8, fill: fill(C.inset) });
  for (const [k, v] of [['合计', 'USD 1,000.00'], ['已到账', 'USD 0.00'], ['剩余', 'USD 1,000.00']]) { const c = V(s, 2, { width: 'fill_container' }); T(c, k, { size: 12, color: C.mute }); T(c, v, { size: 16, weight: 700, color: C.ink }); }
  const g1 = H(M.b, 16, { width: 'fill_container', alignItems: 'start' });
  field(g1, '收款账户', '中国银行 ****6688', { req: 1, sel: 1 });
  field(g1, '对应水单（选填）', o.deposit ? '12-10 USD 300.00 · 定金' : '12-12 USD 1,000.00', { sel: 1, below: (fw) => T(fw, o.deposit ? '水单手续费 USD 15.00' : '水单手续费 USD 25.00', { size: 12, color: C.mute }) });
  const g2 = H(M.b, 16, { width: 'fill_container', alignItems: 'start' });
  field(g2, '到账金额（银行实收）', o.deposit ? '285.00' : '975.00', { req: 1, help: 1, prefix: 'USD', below: (fw) => {
    if (o.deposit) T(fw, '本次到账后还差 USD 700.00', { size: 12, color: C.sub });
    else if (o.over) T(fw, '本次到账后还差 USD 25.00', { size: 12, color: C.sub });
    else { const ok = H(fw, 4); icon(ok, 'circle-check', 14, C.green); T(ok, '本次到账后结清', { size: 12, weight: 600, color: C.greenInk }); }
  } });
  const feeOpts = { prefix: 'USD', help: 1, tag: '水单填写' };
  if (o.over) Object.assign(feeOpts, { tag: '', err: '手续费不能超过 USD 25.00（本次到账后剩余）' });
  field(g2, '手续费（选填）', o.over ? '60.00' : o.deposit ? '15.00' : '25.00', feeOpts);
  const g3 = H(M.b, 16, { width: 'fill_container', alignItems: 'start' });
  field(g3, '到账日期', '2026-12-13', { req: 1, date: 1 });
  field(g3, '付款方式', '银行转账', { sel: 1 });
  field(M.b, '说明（选填）', '', { ph: 1 });
  const n = H(M.f, 6, { width: 'fill_container' }); icon(n, 'lock', 14, C.mute); T(n, '到账记录保存后不能修改，登记错误时作废后重新登记', { size: 12, color: C.mute });
  K.ghostBtn(M.f, '取消'); K.primaryBtn(M.f, '登记');
  return M.m;
}

// 没有水单手续费、差额在上限内：「差额填为手续费」快捷按钮
function quickFill(p, C) {
  const K = kit(C); const { T, H, V, icon, grow, field } = K;
  const w = V(p, 10, { width: 552, padding: 20, cornerRadius: 10, fill: fill(C.card), ...(C.stroke ? { stroke: C.stroke } : {}), effects: C.shadow });
  T(w, '没有水单手续费时（剩余 USD 1,333.65）', { size: 13, weight: 600, color: C.ink });
  const g = H(w, 16, { width: 'fill_container', alignItems: 'start' });
  field(g, '到账金额（银行实收）', '1,308.65', { req: 1, prefix: 'USD', focus: 1, below: (fw) => { T(fw, '本次到账后还差 USD 25.00', { size: 12, color: C.sub }); const q = H(fw, 4); icon(q, 'wand-sparkles', 12, C.link); T(q, '差额 USD 25.00 填为手续费', { size: 12, weight: 500, color: C.link }); } });
  field(g, '手续费（选填）', '', { prefix: 'USD', ph: 1 });
  return w;
}

function rmbFee(p, C) {
  const K = kit(C); const { T, H, V, icon, field } = K;
  const w = V(p, 10, { width: 552, padding: 20, cornerRadius: 10, fill: fill(C.card), ...(C.stroke ? { stroke: C.stroke } : {}), effects: C.shadow });
  T(w, '人民币收款（水单：USD 1,000.00，客户实付 CNY 7,150.00，手续费 CNY 7.15）', { size: 13, weight: 600, color: C.ink, w: 512 });
  const g = H(w, 16, { width: 'fill_container', alignItems: 'start' });
  field(g, '实收人民币', '7,142.85', { req: 1, prefix: 'CNY', below: (fw) => T(fw, '客户实付 CNY 7,150.00 − 水单手续费 CNY 7.15', { size: 12, color: C.mute }) });
  field(g, '抵扣金额', '1,000.00', { req: 1, prefix: 'USD', below: (fw) => { const ok = H(fw, 4); icon(ok, 'circle-check', 14, C.green); T(ok, '本次到账后结清', { size: 12, weight: 600, color: C.greenInk }); } });
  const r = H(w, 8, { width: 'fill_container', padding: [10, 14], cornerRadius: 8, fill: fill(C.inset) });
  T(r, '折合汇率', { size: 13, color: C.mute }); T(r, '7.142850', { size: 13, weight: 600, color: C.ink }); T(r, '· 系统汇率 7.100000（相差 0.60%）', { size: 13, color: C.mute });
  return w;
}

// ———————————————— 画板
const L = THEMES.light; const D = THEMES.dark;
let b = board('A1 今日待办-主联系人-浅色', L, 1204, { page: 1 }); todayPanel(b, L, false);
b = board('A1b 今日待办-团队视图-浅色', L, 1204, { page: 1 }); todayPanel(b, L, true);
b = board('A2 今日待办-主联系人-深色', D, 1204, { page: 1 }); todayPanel(b, D, false);

b = board('B1 再下一单-入口与弹窗-浅色', L, 1204, { v: 1 }); inquiryHeader(b, L, 'won'); reorderModal(b, L);
b = board('B1b 再下一单-原商机已结束与已取消-浅色', L, 1204, { v: 1 }); inquiryHeader(b, L, 'cancelled'); reorderModal(b, L, { ended: 1 });
b = board('B1c 再下一单-确认型号-浅色', L, 1204, { page: 1 }); reorderConfirm(b, L);
b = board('B2 再下一单-入口与弹窗-深色', D, 1204, { v: 1 }); inquiryHeader(b, D, 'won'); reorderModal(b, D);

b = board('C1 改货代-已交货代-浅色', L, 1204, { v: 1 }); outboundHeader(b, L, 'handed'); forwarderModal(b, L, 'handed');
b = board('C1b 改货代-待打包与合并组-浅色', L, 1204, { v: 1 }); outboundHeader(b, L, 'pending'); const cr = I(b, { type: 'frame', layout: 'horizontal', gap: 32, alignItems: 'start' }); forwarderModal(cr, L, 'group'); forwarderModal(cr, L, 'open');
b = board('C1c 改货代-不能改的三种情况-浅色', L, 1204, { v: 1 }); outboundHeader(b, L, 'lock-ship'); outboundHeader(b, L, 'lock-waybill'); outboundHeader(b, L, 'lock-closed');
b = board('C2 改货代-已交货代-深色', D, 1204, { v: 1 }); outboundHeader(b, D, 'handed'); forwarderModal(b, D, 'handed');

b = board('D1 新建PI-按型号搜索-浅色', L, 1040); piModal(b, L);
b = board('D1b 新建PI-全选本单与保留已选-浅色', L, 1530); piModal(b, L, { all: 1, kept: 1 }); switchConfirm(b, L);
b = board('D2 新建PI-按型号搜索-深色', D, 1040); piModal(b, D);

b = board('E1 上传水单-手续费-浅色', L, 1880); slipModal(b, L); slipModal(b, L, { cny: 1 }); slipModal(b, L, { err: 1 });
b = board('E1b 登记到账-手续费-浅色', L, 1340); const e1 = I(b, { type: 'frame', layout: 'vertical', gap: 32 }); confirmModal(e1, L); confirmModal(e1, L, { over: 1 }); const e2 = I(b, { type: 'frame', layout: 'vertical', gap: 32 }); confirmModal(e2, L, { deposit: 1 }); quickFill(e2, L); rmbFee(e2, L);
b = board('E2 上传水单与登记到账-深色', D, 1340); slipModal(b, D, { cny: 1 }); confirmModal(b, D);
} catch (e) {
  I(null, { type: 'text', name: 'SCRIPT-ERROR', content: 'SCRIPT-ERROR ' + String(e && e.stack || e), fontSize: 14 });
}
