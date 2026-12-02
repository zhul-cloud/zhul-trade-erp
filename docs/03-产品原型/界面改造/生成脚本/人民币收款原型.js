// openspec rmb-wallet-receipt 原型：外币 PI 用人民币账户（支付宝、微信、人民币银行卡）收款。
// 单独用 op design 生成；令牌取自 src/theme/palette.ts（浅色、深色），弹窗照现有 ConfirmReceiptModal（宽 600，标签在上）。
// 字段文字取自 pages/sales/pi/dialogs.tsx、receiptDialogs.tsx、finance/receipts；数据为示意。
const F = 'Public Sans';
const fill = (c) => [{ type: 'solid', color: c }];
const THEMES = {
  light: { key: 'light', canvas: '#F4F6F8', scrim: '#8D9298', card: '#FFFFFF', inset: '#F7F8FA', head: '#F9FAFB', track: '#E9ECEF', hairline: '#E5E8EB', control: '#D3D5D8', ink: '#212B36', sub: '#3E4750', mute: '#637381', faint: '#919EAB', green: '#118D57', greenSoft: '#DCF6E5', orange: '#B76E00', orangeMain: '#FFAB00', orangeSoft: '#FFF2D6', red: '#B71D18', redSoft: '#FFE4DE', neutralSoft: '#ECEEF0', primary: '#FDA92D', primaryLine: '#FED08A', link: '#B76E00', primarySoft: '#FFF5E6', tip: '#212B36',
    shadow: [{ type: 'shadow', offsetX: 0, offsetY: 12, blur: 24, spread: -4, color: 'rgba(145,158,171,0.12)' }],
    modalShadow: [{ type: 'shadow', offsetX: 0, offsetY: 24, blur: 38, spread: 3, color: 'rgba(145,158,171,0.14)' }, { type: 'shadow', offsetX: 0, offsetY: 9, blur: 46, spread: 8, color: 'rgba(145,158,171,0.12)' }], stroke: null },
  dark: { key: 'dark', canvas: '#0A0A0A', scrim: '#050505', card: '#1A1A1A', inset: '#232323', head: '#222222', track: '#262626', hairline: '#2A2A2A', control: '#4A4A4A', ink: '#F5F5F5', sub: '#E0E0E0', mute: '#A0A0A0', faint: '#6E6E6E', green: '#22C55E', greenSoft: '#1B3525', orange: '#FFAB00', orangeMain: '#FFAB00', orangeSoft: '#3F3116', red: '#FF6A47', redSoft: '#3F241E', neutralSoft: '#2F2F2F', primary: '#FDA92D', primaryLine: '#7A5A2A', link: '#FDA92D', primarySoft: '#3E311D', tip: '#2C2C2C',
    shadow: [], modalShadow: [], stroke: { thickness: 1, align: 'inside', fill: fill('#2A2A2A') } },
};

function kit(C) {
  const T = (p, content, o = {}) => I(p, { type: 'text', name: 'fill=' + (o.color || C.sub), content, fontFamily: F, fontSize: o.size || 14, fontWeight: o.weight || 400, lineHeight: 1.5, fill: fill(o.color || C.sub), ...(o.w ? { width: o.w, textGrowth: 'fixed-width' } : {}) });
  const H = (p, gap = 6, o = {}) => I(p, { type: 'frame', layout: 'horizontal', gap, alignItems: 'center', ...o });
  const V = (p, gap = 0, o = {}) => I(p, { type: 'frame', layout: 'vertical', gap, ...o });
  const icon = (p, n, s, c) => I(p, { type: 'icon_font', name: 'fill=' + c, iconFontName: n, width: s, height: s, fill: fill(c) });
  const pill = (p, text, bg, fg, ic) => { const b = H(p, 4, { height: 22, padding: [0, 8], cornerRadius: 4, fill: fill(bg) }); if (ic) icon(b, ic, 12, fg); T(b, text, { size: 12, weight: 600, color: fg }); return b; };
  const card = (p, w, o = {}) => V(p, 12, { width: w, padding: 20, cornerRadius: 10, fill: fill(C.card), effects: C.shadow, ...(C.stroke ? { stroke: C.stroke } : {}), ...o });
  const primaryBtn = (p, t) => { const b = H(p, 0, { height: 36, padding: [0, 16], cornerRadius: 8, fill: fill(C.primary) }); T(b, t, { weight: 600, color: '#FFFFFF' }); return b; };
  const textBtn = (p, t, c) => { const b = H(p, 0, { height: 36, padding: [0, 12], cornerRadius: 8 }); T(b, t, { weight: 500, color: c || C.sub }); return b; };
  // 弹窗：宽 600、圆角 8、标题 18/600，内容 24 边距
  const modal = (p, title, w = 600) => {
    const m = V(p, 0, { width: w, cornerRadius: 8, fill: fill(C.card), effects: C.modalShadow, ...(C.stroke ? { stroke: C.stroke } : {}) });
    const h = H(m, 8, { width: 'fill_container', padding: [20, 20, 4, 24] });
    T(h, title, { size: 18, weight: 600, color: C.ink, w: w - 90 });
    icon(h, 'x', 18, C.mute);
    const b = V(m, 16, { width: 'fill_container', padding: [16, 24, 8, 24] });
    const f = H(m, 8, { width: 'fill_container', padding: [12, 20, 20, 24] });
    return { m, b, f };
  };
  // 表单项：标签在上，输入框高 32（antd 默认），描边控件色，聚焦主题色
  const field = (p, label, value, o = {}) => {
    const fw = V(p, 6, { width: o.w || 'fill_container' });
    const lb = H(fw, 4);
    if (o.req) T(lb, '*', { size: 13, color: C.red });
    T(lb, label, { size: 13, weight: 500, color: C.sub });
    if (o.help) icon(lb, 'info', 14, C.mute);
    const inp = H(fw, 8, { width: 'fill_container', height: 32, padding: [0, 11], cornerRadius: 6, fill: fill(C.card), stroke: { thickness: 1, align: 'inside', fill: fill(o.focus ? C.primary : o.warn ? C.orangeMain : C.control) } });
    if (o.prefix) T(inp, o.prefix, { color: C.mute });
    T(inp, value, { color: o.ph ? C.faint : C.ink, w: o.inner || undefined });
    if (o.after) o.after(inp);
    if (o.sel || o.date) { H(inp, 0, { width: 'fill_container' }); icon(inp, o.sel ? 'chevron-down' : 'calendar', 16, C.mute); }
    return fw;
  };
  return { T, H, V, icon, pill, card, primaryBtn, textBtn, modal, field };
}

const screen = (name, C, w = 1366, h = 900) => I(null, { type: 'frame', name, width: w, height: h, layout: 'horizontal', gap: 32, padding: 40, justifyContent: 'center', alignItems: 'center', fill: fill(C.scrim) });
const board = (name, C, w) => I(null, { type: 'frame', name, width: w, layout: 'horizontal', gap: 32, padding: 40, alignItems: 'start', fill: fill(C.scrim) });

// 收款概况：合计、已到账、剩余
function summary(K, C, b, rows) {
  const s = K.H(b, 12, { width: 'fill_container', padding: [12, 16], cornerRadius: 8, fill: fill(C.inset) });
  for (const [k, v] of rows) { const c = K.V(s, 2, { width: 'fill_container' }); K.T(c, k, { size: 12, color: C.mute }); K.T(c, v, { size: 16, weight: 700, color: C.ink }); }
}

// 折合汇率行：通栏、卡内浅灰；偏离超过 5% 时整行改为橙色提醒
function rateLine(K, C, p, o) {
  const { T, H, V, icon } = K;
  if (o.warn) {
    const w = V(p, 4, { width: 'fill_container', padding: [10, 14], cornerRadius: 8, fill: fill(C.orangeSoft) });
    const h = H(w, 8); icon(h, 'triangle-alert', 16, C.orangeMain);
    T(h, '折合汇率 ' + o.rate + ' 与系统汇率 7.100000 相差 ' + o.diff + '，请核对金额', { size: 13, weight: 600, color: C.ink });
    T(w, '确认没填错也可以保存；人民币按实收金额入账，不走结汇', { size: 12, color: C.mute });
    return w;
  }
  const w = H(p, 8, { width: 'fill_container', padding: [10, 14], cornerRadius: 8, fill: fill(C.inset) });
  T(w, '折合汇率', { size: 13, color: C.mute });
  T(w, o.rate, { size: 13, weight: 600, color: C.ink });
  T(w, '· 系统汇率 7.100000（相差 ' + o.diff + '）', { size: 13, color: C.mute });
  H(w, 0, { width: 'fill_container' });
  T(w, '不走结汇', { size: 12, color: C.mute });
  return w;
}

function footer(K, C, f, ok) {
  const { T, H, icon, textBtn, primaryBtn } = K;
  const n = H(f, 6, { width: 'fill_container' }); icon(n, 'lock', 14, C.mute); T(n, '到账记录保存后不能修改，登记错误时作废后重新登记', { size: 12, color: C.mute });
  textBtn(f, '取消'); primaryBtn(f, ok || '登记');
}

const accountAfter = (K, C, tag) => (inp) => { K.T(inp, tag, { size: 12, color: C.mute }); };

// ———— 登记到账：人民币收款（收款账户、对应水单提到最前；金额跟着账户币种变）
function rmbDialog(p, C, o = {}) {
  const K = kit(C); const { H, T, V, icon, field } = K;
  const M = K.modal(p, '登记到账');
  summary(K, C, M.b, [['合计', 'USD 1,000.00'], ['已到账', 'USD 0.00'], ['剩余', 'USD 1,000.00']]);
  const g1 = H(M.b, 16, { width: 'fill_container', alignItems: 'start' });
  field(g1, '收款账户', '支付宝 138****8866（对私）', { req: 1, sel: 1, after: accountAfter(K, C, '人民币') });
  field(g1, '对应水单（选填）', '12-01 USD 1,000.00 · 实付 ¥7,150.00', { sel: 1 });
  const g2 = H(M.b, 16, { width: 'fill_container', alignItems: 'start' });
  const cny = field(g2, '实收人民币', o.cny || '7,150.00', { req: 1, help: 1, prefix: 'CNY', focus: !o.warn, warn: o.warn });
  T(cny, '账上实际到的钱', { size: 12, color: C.mute });
  const usd = field(g2, '抵扣金额', '1,000.00', { req: 1, help: 1, prefix: 'USD' });
  const ok = H(usd, 4); icon(ok, 'circle-check', 14, C.green); T(ok, '本次到账后结清', { size: 12, weight: 600, color: C.green });
  rateLine(K, C, M.b, o.warn ? { warn: 1, rate: '6.000000', diff: '15.49%' } : { rate: '7.150000', diff: '0.70%' });
  const g3 = H(M.b, 16, { width: 'fill_container', alignItems: 'start' });
  field(g3, '到账日期', '2026-12-02', { req: 1, date: 1 });
  field(g3, '付款方式', '支付宝', { sel: 1 });
  field(M.b, '说明（选填）', '', { ph: 1 });
  footer(K, C, M.f);
  return M.m;
}

// ———— 普通外币到账：字段顺序与人民币收款一致（账户、水单在前）
function usdDialog(p, C) {
  const K = kit(C); const { H, T, icon, field } = K;
  const M = K.modal(p, '登记到账');
  summary(K, C, M.b, [['合计', 'USD 12,860.00'], ['已到账', 'USD 3,858.00'], ['剩余', 'USD 9,002.00']]);
  const g1 = H(M.b, 16, { width: 'fill_container', alignItems: 'start' });
  field(g1, '收款账户', '中国银行 ****6688', { req: 1, sel: 1, after: accountAfter(K, C, '默认') });
  field(g1, '对应水单（选填）', '11-23 USD 9,002.00 · 尾款', { sel: 1 });
  const g2 = H(M.b, 16, { width: 'fill_container', alignItems: 'start' });
  const am = field(g2, '到账金额（银行实收）', '9,002.00', { req: 1, help: 1, prefix: 'USD', focus: 1 });
  const ok = H(am, 4); icon(ok, 'circle-check', 14, C.green); T(ok, '本次到账后结清', { size: 12, weight: 600, color: C.green });
  field(g2, '到账日期', '2026-11-24', { req: 1, date: 1 });
  const g3 = H(M.b, 16, { width: 'fill_container', alignItems: 'start' });
  field(g3, '付款方式', '银行转账', { sel: 1 });
  field(g3, '说明（选填）', '', { ph: 1 });
  footer(K, C, M.f);
  return M.m;
}

// ———— 收款账户下拉：同币种一组、人民币一组；其他事业部仍收在底部
function accountDropdown(p, C) {
  const K = kit(C); const { H, V, T, icon, field } = K;
  const w = V(p, 4, { width: 340 });
  field(w, '收款账户', '支付宝 138****8866（对私）', { req: 1, sel: 1, focus: 1, after: accountAfter(K, C, '人民币') });
  const pop = V(w, 0, { width: 'fill_container', padding: 4, cornerRadius: 8, fill: fill(C.card), effects: C.modalShadow, ...(C.stroke ? { stroke: C.stroke } : {}) });
  const grp = (t) => { const g = H(pop, 0, { width: 'fill_container', height: 32, padding: [0, 12] }); T(g, t, { size: 12, color: C.mute }); };
  const opt = (a, hint, on) => { const r = H(pop, 6, { width: 'fill_container', height: 34, padding: [0, 12], cornerRadius: 4, ...(on ? { fill: fill(C.primarySoft) } : {}) }); T(r, a, { size: 14, weight: on ? 600 : 400, color: C.ink }); H(r, 0, { width: 'fill_container' }); if (hint) T(r, hint, { size: 12, color: C.mute }); };
  grp('福州事业部 · USD');
  opt('中国银行 ****6688', '默认');
  opt('招商银行 ****2201', '');
  grp('人民币收款（客户付人民币时选）');
  opt('支付宝 138****8866（对私）', '', true);
  opt('微信 138****8866（对私）', '');
  opt('招商银行 ****1234（对私）', '');
  I(pop, { type: 'frame', width: 'fill_container', height: 1, fill: fill(C.hairline) });
  const more = H(pop, 4, { height: 32, padding: [0, 12] }); icon(more, 'chevron-down', 14, C.link); T(more, '显示其他事业部账户（2）', { size: 13, color: C.link });
  return w;
}

// ———— 偏离确认框（提交时）
function deviationConfirm(p, C) {
  const K = kit(C); const { H, V, T, icon, textBtn, primaryBtn } = K;
  const cf = V(p, 12, { width: 416, padding: [20, 24], cornerRadius: 8, fill: fill(C.card), effects: C.modalShadow, ...(C.stroke ? { stroke: C.stroke } : {}) });
  const h = H(cf, 10); icon(h, 'circle-alert', 20, C.orangeMain); T(h, '折合汇率与系统汇率相差 15.49%', { size: 16, weight: 600, color: C.ink });
  T(cf, '实收 CNY 6,000.00 抵扣 USD 1,000.00，折合 6.000000；系统汇率 7.100000。确认金额没填错吗？', { color: C.sub, w: 368 });
  const b = H(cf, 8, { width: 'fill_container', justifyContent: 'end' }); textBtn(b, '返回修改'); primaryBtn(b, '确认保存');
  return cf;
}

// ———— 上传水单：付款方式选微信、支付宝时多一项「客户实付人民币」
function slipDialog(p, C) {
  const K = kit(C); const { H, V, T, icon, field } = K;
  const M = K.modal(p, '上传付款水单');
  const up = V(M.b, 4, { width: 'fill_container', height: 96, padding: 16, cornerRadius: 8, fill: fill(C.inset), alignItems: 'center', justifyContent: 'center', stroke: { thickness: 1, align: 'inside', dashPattern: [4, 3], fill: fill(C.control) } });
  icon(up, 'image', 20, C.mute); T(up, '支付宝付款截图.png', { size: 13, color: C.ink });
  const g1 = H(M.b, 12, { width: 'fill_container', alignItems: 'start' });
  const am = field(g1, '付款金额', '1,000.00', { req: 1, prefix: 'USD' });
  T(am, '合计 USD 1,000.00', { size: 12, color: C.mute });
  field(g1, '付款日期', '2026-12-01', { req: 1, date: 1 });
  const g2 = H(M.b, 12, { width: 'fill_container', alignItems: 'start' });
  field(g2, '付款方式', '支付宝', { sel: 1 });
  const cny = field(g2, '客户实付人民币（选填）', '7,150.00', { prefix: 'CNY', focus: 1 });
  T(cny, '财务登记到账时带出', { size: 12, color: C.mute });
  field(M.b, '说明（选填）', '如 定金 50%、尾款', { ph: 1 });
  const f = M.f; H(f, 0, { width: 'fill_container' }); K.textBtn(f, '取消'); K.primaryBtn(f, '上传');
  return M.m;
}

// ———— 认领到账：外币 PI 也列人民币到账；选中人民币的要填抵扣金额
function claimDialog(p, C) {
  const K = kit(C); const { H, V, T, icon, pill, field } = K;
  const M = K.modal(p, '认领到账 · FWPI20261201003', 620);
  T(M.b, '财务先登记了这些到账，还没找到对应的 PI。选一笔认领到这张 PI（列出 USD 与人民币到账）：', { size: 13, color: C.sub, w: 572 });
  const item = (amt, date, line, on, rmb) => {
    const r = V(M.b, 4, { width: 'fill_container', padding: [10, 12], cornerRadius: 12, fill: fill(on ? C.primarySoft : C.inset), stroke: { thickness: 1, align: 'inside', fill: fill(on ? C.primaryLine : C.hairline) } });
    const h = H(r, 8);
    const dot = H(h, 0, { width: 16, height: 16, cornerRadius: 8, justifyContent: 'center', stroke: { thickness: on ? 5 : 1, align: 'inside', fill: fill(on ? C.primary : C.control) }, fill: fill(C.card) });
    T(h, amt, { weight: 700, color: C.ink }); T(h, date + ' 到账', { size: 12, color: C.mute });
    if (rmb) pill(h, '人民币', C.neutralSoft, C.mute);
    T(r, line, { size: 12, color: C.sub });
    return r;
  };
  item('USD 667.00', '2026-11-28', 'ACROBOT TECHNOLOGIES · 中国银行 ****6688 · 银行转账', false);
  const sel = item('CNY 3,550.00', '2026-12-01', '付款人未填 · 支付宝 138****8866（对私）· 支付宝', true, true);
  const g = H(sel, 12, { width: 'fill_container', alignItems: 'start', padding: [8, 0, 0, 24] });
  const off = field(g, '抵扣金额', '500.00', { req: 1, prefix: 'USD', focus: 1, w: 220 });
  T(off, 'PI 剩余 USD 500.00', { size: 12, color: C.mute });
  const rt = K.V(g, 2, { padding: [26, 0, 0, 0] });
  T(rt, '折合汇率 7.100000', { size: 13, weight: 600, color: C.ink });
  T(rt, '系统汇率 7.100000（相差 0.00%）', { size: 12, color: C.mute });
  const n = H(M.b, 6); icon(n, 'info', 14, C.mute); T(n, '认领后按正常到账计入 PI；认领错了请总经理在「收款管理」取消认领。', { size: 12, color: C.mute });
  const f = M.f; H(f, 0, { width: 'fill_container' }); K.textBtn(f, '取消'); K.primaryBtn(f, '认领');
  return M.m;
}

// ———— 收款单列表（节选）与详情「金额构成」
function records(name, C) {
  const K = kit(C); const { H, V, T, pill, card, icon } = K;
  const root = I(null, { type: 'frame', name, width: 1124, layout: 'vertical', gap: 16, padding: 32, fill: fill(C.canvas) });
  T(root, '收款单', { size: 20, weight: 600, color: C.ink });
  const lc = card(root, 1060, { gap: 0, padding: 0, clipContent: true });
  const sum = H(lc, 16, { width: 'fill_container', padding: [14, 20] });
  T(sum, '线下 2 笔', { size: 13, weight: 600, color: C.ink });
  T(sum, 'USD 毛额 4,000.00 · 实收人民币 CNY 28,450.00', { size: 13, color: C.sub });
  T(sum, '其中未结汇 USD 3,000.00 ≈ CNY 21,300.00', { size: 13, color: C.orange });
  const cols = [['收款单号 · 到账日期', 170], ['客户', 190], ['付款方式', 130], ['到账金额', 150, 1], ['手续费', 70, 1], ['实收', 120, 1], ['实收人民币', 150], ['状态', 80]];
  const hr = H(lc, 0, { width: 'fill_container', height: 40, fill: fill(C.head) });
  cols.forEach(([t, w, r]) => { const x = H(hr, 0, { width: w, padding: [0, 12], justifyContent: r ? 'end' : 'start' }); T(x, t, { size: 13, color: C.mute }); });
  const rows = [
    ['SK20261202002', '2026-12-02', 'PRIME CONTROLS LLC', '支付宝 · 线下', 'USD 1,000.00', '人民币收款 ¥7,150.00', '—', 'USD 1,000.00', 'CNY 7,150.00', '人民币收款 7.150000', C.mute],
    ['SK20261202001', '2026-12-02', 'ACROBOT TECH LTD', '银行转账 · 线下', 'USD 3,000.00', '', '—', 'USD 3,000.00', 'CNY 21,300.00', '未结汇 7.100000', C.orange],
  ];
  rows.forEach((r) => {
    const row = H(lc, 0, { width: 'fill_container', height: 64, stroke: { thickness: 1, align: 'inside', fill: fill(C.hairline) } });
    const cell = (w, right) => V(row, 2, { width: w, padding: [0, 12], justifyContent: 'center', alignItems: right ? 'end' : 'start' });
    let c = cell(170); T(c, r[0], { weight: 600, color: C.link }); T(c, r[1], { size: 12, color: C.mute });
    c = cell(190); T(c, r[2], { color: C.ink, w: 166 });
    c = cell(130); T(c, r[3], { size: 13, color: C.sub, w: 106 });
    c = cell(150, 1); T(c, r[4], { color: C.ink }); if (r[5]) T(c, r[5], { size: 12, color: C.mute });
    c = cell(70, 1); T(c, r[6], { color: C.mute });
    c = cell(120, 1); T(c, r[7], { color: C.ink });
    c = cell(150); T(c, r[8], { weight: 700, color: C.ink }); T(c, r[9], { size: 12, color: r[10] });
    c = cell(80); pill(c, '有效', C.greenSoft, C.green);
  });
  // 详情：金额构成
  const dc = card(root, 520, { gap: 10 });
  T(dc, '金额构成 · SK20261202002', { size: 16, weight: 600, color: C.ink });
  const kv = (k, v, b) => { const r = H(dc, 16, { width: 'fill_container' }); T(r, k, { color: C.sub }); H(r, 0, { width: 'fill_container' }); T(r, v, { weight: b ? 700 : 400, color: C.ink }); };
  kv('收款账户', '支付宝 138****8866（对私）· 人民币');
  kv('实收人民币', 'CNY 7,150.00', 1);
  kv('抵扣金额（计入 PI 已到账）', 'USD 1,000.00', 1);
  kv('折合汇率', '7.150000 · 人民币收款');
  const n = H(dc, 6, { width: 'fill_container', padding: [10, 12], cornerRadius: 8, fill: fill(C.inset) }); icon(n, 'info', 14, C.mute);
  T(n, '人民币收款登记时已确定人民币，不参与结汇，没有结汇分摊', { size: 13, color: C.mute });
  T(root, '列表：人民币收款的到账金额仍按 PI 币种，下方标实收人民币；实收人民币列写「人民币收款」和折合汇率，不算进未结汇。详情不显示结汇分摊。', { size: 12, color: C.mute, w: 1060 });
  return root;
}

// 主画面
let s = screen('R1 登记到账-人民币收款-浅色', THEMES.light); rmbDialog(s, THEMES.light);
s = screen('R2 登记到账-人民币收款-深色', THEMES.dark); rmbDialog(s, THEMES.dark);
// 状态：账户下拉分组、普通外币到账的新顺序、偏离提醒与确认
s = board('R1b 登记到账状态-浅色', THEMES.light, 2120);
accountDropdown(s, THEMES.light);
usdDialog(s, THEMES.light);
const col = I(s, { type: 'frame', layout: 'vertical', gap: 32 });
rmbDialog(col, THEMES.light, { warn: 1, cny: '6,000.00' });
deviationConfirm(col, THEMES.light);
// 上传水单、认领
s = board('R3 上传水单与认领人民币到账-浅色', THEMES.light, 1380);
slipDialog(s, THEMES.light); claimDialog(s, THEMES.light);
s = board('R4 上传水单与认领人民币到账-深色', THEMES.dark, 1380);
slipDialog(s, THEMES.dark); claimDialog(s, THEMES.dark);
records('R5 收款单列表与详情-浅色', THEMES.light);
records('R6 收款单列表与详情-深色', THEMES.dark);
