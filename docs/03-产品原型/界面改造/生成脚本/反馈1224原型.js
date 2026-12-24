// openspec feedback-1224 原型：报价后补充新渠道价、审核、报价单取用新成本价；AI 识别铭牌图片与互转；线索的正文图片。
// 单独用 op design 生成；令牌取自 src/theme/palette.ts（琥珀主题，浅色、深色）。数据为示意。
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
  const check = (p, on, dis) => { const b = H(p, 0, { width: 16, height: 16, cornerRadius: 4, justifyContent: 'center', ...(on && !dis ? { fill: fill(C.primary) } : { fill: fill(dis ? C.inset : C.card), stroke: { thickness: 1, align: 'inside', fill: fill(C.control) } }) }); if (on) { const ck = dis ? C.faint : '#FFFFFF'; I(b, { type: 'icon_font', name: 'fill=' + ck, iconFontName: 'check', width: 12, height: 12, fill: fill(ck) }); } return b; };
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


const L = THEMES.light, D = THEMES.dark;
let b;

const lockTone = (C) => (C.key === 'dark' ? ['#23264A', '#A5B4FC'] : ['#E0E7FF', '#3730A3']);
const attr = (C) => (C.key === 'dark' ? ['#1A293D', '#76B0F8'] : ['#DAE9FD', '#0C53B7']);
const cond = (K, C, p, t = '全新原装') => { const [bg, fg] = attr(C); K.pill(p, t, bg, fg); };
const money = (K, C, p, v, w) => K.T(p, v, { weight: 600, color: C.ink, ...(w ? { w } : {}) });

// ---------- A 我的询价：已报给客户的型号 ----------
function quoteLine(K, C, p, q) {
  const { T, H, icon, grow, pill } = K;
  const r = H(p, 12, { width: 'fill_container', padding: [8, 12], cornerRadius: 10, fill: fill(C.inset) });
  if (q.none) { T(r, '无货 · 暂时缺货', { size: 13, color: C.mute }); return; }
  money(K, C, r, q.price, 92);
  cond(K, C, r);
  T(r, q.shop, { size: 13 }); T(r, q.lead, { size: 13 });
  if (q.rec) pill(r, '推荐', C.greenSoft, C.greenInk);
  if (q.extra) pill(r, '报价后补充', C.neutralSoft, C.sub);
  if (q.wait) pill(r, '待审核', C.orangeSoft, C.orange);
  grow(r);
  if (q.used) T(r, q.used + ' 已取用', { size: 12, color: C.mute });
  if (q.del) icon(r, 'trash-2', 16, C.mute);
}
function itemCard(p, C, o) {
  const K = kit(C); const { T, H, V, icon, pill, grow } = K; const [lb, lf] = lockTone(C);
  const c = K.card(p, 860);
  const h = H(c, 10, { width: 'fill_container' }); T(h, o.m, { size: 16, weight: 600, color: C.ink }); T(h, o.q, { color: C.sub }); pill(h, '已报给客户，回价只读', lb, lf); grow(h);
  if (!o.blocked && !o.back) K.ghostBtn(h, '补充新渠道', { h: 24, size: 13, ic: 'plus' });
  const l = V(c, 6, { width: 'fill_container' }); T(l, '已提交', { size: 12, color: C.mute });
  o.quotes.forEach((q) => quoteLine(K, C, l, q));
  if (o.manual) T(l, '成本价由采购负责人指定，需要时请负责人改选', { size: 12, color: C.sub });
  if (o.back) {
    const bk = V(c, 6, { width: 'fill_container' });
    const n = H(bk, 8, { width: 'fill_container' }); icon(n, 'triangle-alert', 14, C.orange); T(n, '补充的报价被退回：' + o.back.why, { size: 13, color: C.ink }); T(n, '王敏 · 12-24 11:05', { size: 12, color: C.mute }); grow(n);
    if (!o.blocked) K.ghostBtn(n, '修改', { h: 24, size: 13 });
    quoteLine(K, C, bk, o.back.q);
  }
  if (o.blocked) T(c, o.blocked, { size: 12, color: C.mute });
}
function items(p, C) {
  const v = I(p, { type: 'frame', layout: 'vertical', gap: 16 });
  itemCard(v, C, { m: '6ES7214-1AG40-0XB0', q: '2 PCS', quotes: [{ price: 'CNY 520.00', shop: '淘宝 · 工控老店', lead: '现货' }, { price: 'CNY 460.00', shop: '1688 · 华东自动化', lead: '2-3天', rec: 1, extra: 1, del: 1 }] });
  itemCard(v, C, { m: '6ES7223-1PL32-0XB0', q: '4 PCS', quotes: [{ price: 'CNY 310.00', shop: '淘宝 · 工控老店', lead: '现货' }, { price: 'CNY 288.00', shop: '供应商 · 上海博恒', lead: '1-2周', rec: 1, extra: 1, used: 'FWQT20261224001' }] });
  itemCard(v, C, { m: '6EP1333-2BA20', q: '2 PCS', quotes: [{ none: 1 }] });
  itemCard(v, C, { m: '3RT2026-1AP00', q: '6 PCS', manual: 1, quotes: [{ price: 'CNY 96.00', shop: '淘宝 · 工控老店', lead: '现货' }, { price: 'CNY 88.00', shop: '1688 · 华东自动化', lead: '2-3天', rec: 1, extra: 1, del: 1 }] });
  itemCard(v, C, { m: 'E3Z-D61', q: '10 PCS', blocked: '已开 PI FWPI20261224001，新谈的价格请在采购订单上修改', quotes: [{ price: 'CNY 205.00', shop: '1688 · 欧姆龙授权', lead: '现货', rec: 1 }] });
}
function partTime(p, C) {
  const v = I(p, { type: 'frame', layout: 'vertical', gap: 16 });
  itemCard(v, C, { m: '6ES7214-1AG40-0XB0', q: '2 PCS', quotes: [{ price: 'CNY 520.00', shop: '淘宝 · 工控老店', lead: '现货' }, { price: 'CNY 460.00', shop: '1688 · 华东自动化', lead: '2-3天', extra: 1, wait: 1, del: 1 }] });
  itemCard(v, C, { m: '6ES7223-1PL32-0XB0', q: '4 PCS', back: { why: '店铺不可靠，换个渠道', q: { price: 'CNY 188.00', shop: '闲鱼 · 个人卖家', lead: '现货', extra: 1 } }, quotes: [{ price: 'CNY 310.00', shop: '淘宝 · 工控老店', lead: '现货' }] });
  itemCard(v, C, { m: 'E3Z-D61', q: '10 PCS', back: { why: '截图看不清', q: { price: 'CNY 188.00', shop: '闲鱼 · 个人卖家', lead: '现货', extra: 1 } }, blocked: '已开 PI FWPI20261224001，新谈的价格请在采购订单上修改', quotes: [{ price: 'CNY 205.00', shop: '1688 · 欧姆龙授权', lead: '现货' }] });
}
function entry(K, C, p, o) {
  const { T, H, V, icon, grow } = K;
  const c = V(p, 12, { width: 'fill_container', padding: [12, 16, 16, 16], cornerRadius: 14, stroke: { thickness: o.rec ? 2 : 1, align: 'inside', fill: fill(o.rec ? C.primary : C.hairline) } });
  const h = H(c, 10, { width: 'fill_container' });
  if (!o.part) { if (o.rec) { const b2 = H(h, 4, { height: 24, padding: [0, 10], cornerRadius: 12, fill: fill(C.primarySoft) }); icon(b2, 'check', 12, C.ink); T(b2, '推荐报价', { size: 12, weight: 600, color: C.ink }); } else { const b2 = H(h, 4, { height: 24, padding: [0, 10], cornerRadius: 12, stroke: { thickness: 1, align: 'inside', fill: fill(C.control) } }); icon(b2, 'star', 12, C.sub); T(b2, '设为推荐', { size: 12, color: C.ink }); } }
  T(h, o.ch + (o.shop ? ' · ' + o.shop : ''), { size: 13, color: C.mute }); grow(h); if (o.del) icon(h, 'trash-2', 16, C.mute);
  const r = H(c, 12, { width: 'fill_container', alignItems: 'start' });
  K.field(r, '渠道', o.ch, { w: 100, sel: 1 }); K.field(r, '店铺 / 供应商', o.shop || '店铺名称', { ph: !o.shop }); K.field(r, '单价', o.price || '如 18.50', { w: 150, prefix: 'CNY', ph: !o.price, err: o.err }); K.field(r, '含税', '不含税', { w: 90, sel: 1 }); K.field(r, '运费', '包邮', { w: 84, sel: 1 }); K.field(r, '货况', '全新原装', { w: 110, sel: 1 }); K.field(r, '货期', o.lead || '选择货期', { w: 100, sel: 1, ph: !o.lead });
  const r2 = H(c, 16, { width: 'fill_container', alignItems: 'start' }); K.field(r2, '备注', '店家原话、商品链接、需要提醒的情况', { ph: 1 }); K.field(r2, '附件 0 / 5', '上传或粘贴', { w: 200, ph: 1 });
}
function supplement(p, C, o = {}) {
  const K = kit(C); const { T, H, icon, grow } = K;
  const M = K.modal(p, '补充新渠道 · ' + (o.m || '6ES7214-1AG40-0XB0'), 960);
  if (o.manual) K.note(M.b, '成本价由采购负责人指定，需要时请负责人改选', { tw: 700 });
  if (o.part) K.note(M.b, '提交后由采购负责人审核，通过前业务员看不到', { tw: 700 });
  if (o.part) entry(K, C, M.b, { ch: '闲鱼', shop: '个人卖家', price: '188.00', lead: '现货', part: 1 });
  else if (o.err) entry(K, C, M.b, { ch: '1688', rec: 1, shop: '华东自动化', err: '请填写单价' });
  else entry(K, C, M.b, { ch: '1688', shop: '华东自动化', price: '460.00', lead: '2-3天', rec: 1, del: o.two });
  if (o.two) entry(K, C, M.b, { ch: '淘宝', price: '', del: 1 });
  const a = H(M.b, 6, { width: 'fill_container', height: 36, cornerRadius: 8, justifyContent: 'center', stroke: { thickness: 1, align: 'inside', fill: fill(C.control), dashPattern: [4, 3] } }); icon(a, 'plus', 14, C.sub); T(a, '再加一条报价', { weight: 500, color: C.ink });
  grow(M.f); K.ghostBtn(M.f, '取消'); K.primaryBtn(M.f, '提交');
}

// ---------- A3 审核 ----------
function review(p, C) {
  const K = kit(C); const { T, H, V, icon, grow, pill } = K;
  const v = V(p, 16, { width: 772 });
  const bar = H(v, 10, { width: 'fill_container' }); T(bar, '已选 2 个型号', { size: 13, color: C.mute }); grow(bar); K.ghostBtn(bar, '退回所选', { h: 32 }); const db = H(bar, 6, { height: 32, padding: [0, 14], cornerRadius: 8, fill: fill(C.track) }); icon(db, 'check', 14, C.faint); T(db, '通过所选（2）', { weight: 600, color: C.faint });
  { const tp = H(v, 0, { width: 'fill_container' }); grow(tp); const t = H(tp, 0, { padding: [6, 10], cornerRadius: 6, fill: fill(C.tip) }); T(t, '所选有 1 个型号已开 PI，只能退回', { size: 12, color: C.tipInk }); }
  [{ m: '6ES7214-1AG40-0XB0', q: '2 PCS', price: 'CNY 460.00' }, { m: 'E3Z-D61', q: '10 PCS', price: 'CNY 188.00', now: 'CNY 205.00', no: '已开 PI FWPI20261224001，不能通过，只能退回' }].forEach((o) => {
    const c = V(v, 8, { width: 'fill_container', padding: [14, 16], cornerRadius: 12, fill: fill(C.card), stroke: { thickness: 1, align: 'inside', fill: fill(o.no ? C.hairline : C.primaryLine) } });
    const h = H(c, 10, { width: 'fill_container' }); K.check(h, true); T(h, o.m, { weight: 600, color: C.ink }); T(h, o.q); pill(h, '报价后补充', C.neutralSoft, C.sub); grow(h); pill(h, '待审核', C.orangeSoft, C.orange);
    T(c, '王敏 12-24 10:20 提交', { size: 12, color: C.mute });
    const s = H(c, 6); T(s, '当前成本价', { size: 13, color: C.mute }); T(s, o.now || 'CNY 520.00', { size: 13, weight: 600, color: C.ink });
    if (o.no) { const n = H(c, 6); icon(n, 'triangle-alert', 14, C.orange); T(n, o.no, { size: 12, color: C.orange }); }
    const r = H(c, 10, { width: 'fill_container', padding: [8, 12], cornerRadius: 10, fill: fill(o.no ? C.inset : C.primarySoft) });
    if (!o.no) { const d = H(r, 0, { width: 16, height: 16, cornerRadius: 8, justifyContent: 'center', fill: fill(C.primary) }); I(d, { type: 'ellipse', width: 6, height: 6, fill: fill('#FFFFFF') }); }
    money(K, C, r, o.price, 90); cond(K, C, r); T(r, '2-3天', { size: 13 }); T(r, '1688 · 华东自动化', { size: 13 }); grow(r); if (!o.no) { pill(r, '推荐', C.greenSoft, C.greenInk); T(r, '作废', { size: 12, color: C.mute }); }
  });
}

// ---------- A4 报价单 ----------
const chg = (K, C, p, up, t) => { const c = up ? C.redInk : C.greenInk; const x = K.H(p, 4); K.icon(x, up ? 'trending-up' : 'trending-down', 14, c); K.T(x, t, { size: 12, color: c }); return x; };
function quoteEdit(p, C) {
  const K = kit(C); const { T, H, V, icon, grow } = K;
  const c = V(p, 0, { width: 1040, cornerRadius: 10, fill: fill(C.card), effects: C.shadow, clipContent: true, ...(C.stroke ? { stroke: C.stroke } : {}) });
  const bar = H(c, 10, { width: 'fill_container', padding: [14, 20] }); T(bar, '型号明细', { size: 16, weight: 600, color: C.ink }); grow(bar);
  const nb = H(c, 10, { width: 'fill_container', padding: [0, 20, 14, 20] });
  const n = H(nb, 10, { width: 'fill_container', padding: [8, 8, 8, 14], cornerRadius: 8, fill: fill(C.inset) }); icon(n, 'refresh-cw', 16, C.mute); T(n, '4 个型号有新成本价，其中 1 个涨价、1 个货况不同', { size: 13, color: C.sub }); grow(n); K.ghostBtn(n, '全部取用', { h: 24, size: 13 });
  const cols = [['型号', 220], ['数量', 80, 1], ['采购成本价', 200, 1], ['定价方式', 190], ['售价', 160], ['净利润', 130, 1]];
  const cell = (r, w, right, gap = 2) => V(r, gap, { width: w, padding: [0, right ? 16 : 12, 0, right ? 0 : 0], alignItems: right ? 'end' : 'start' });
  const hd = H(c, 0, { width: 'fill_container', height: 40, padding: [0, 20], fill: fill(C.head) }); cols.forEach(([t, w, r]) => T(cell(hd, w, r), t, { size: 13, weight: 600, color: C.mute }));
  const box = (q, t, dis) => { const b2 = H(q, 4, { width: 'fill_container', height: 24, padding: [0, 8], cornerRadius: 6, fill: fill(C.card), stroke: { thickness: 1, align: 'inside', fill: fill(C.control) } }); T(b2, t, { size: 13, color: dis ? C.faint : C.ink }); };
  const row = (o, i) => {
    if (i) K.hr(c);
    const r = H(c, 0, { width: 'fill_container', padding: [14, 20], alignItems: 'start' });
    const a = cell(r, 220); T(a, o.m, { weight: 600, color: C.ink }); T(a, 'Siemens · PLC', { size: 12, color: C.mute });
    T(cell(r, 80, 1), o.q);
    const s = cell(r, 200, 1); T(s, o.cost || '无货', { color: o.cost ? C.ink : C.mute });
    const l2 = H(s, 8);
    if (o.was) { T(l2, '原 ' + o.was, { size: 12, color: C.mute }); T(l2, '撤销', { size: 12, weight: 500, color: C.link }); }
    else { if (o.same) T(l2, '成本价不变', { size: 12, color: C.sub }); else if (o.first) T(l2, o.next, { size: 12, color: C.sub }); else chg(K, C, l2, o.up, o.next); T(l2, '取用', { size: 12, weight: 500, color: C.link }); }
    (o.diff || []).forEach((t) => T(s, t, { size: 12, color: C.sub }));
    const d = cell(r, 190, 0, 4); if (o.mode) { T(d, o.mode, { size: 12, color: C.sub }); box(d, o.rate); } else T(d, '无货 · 不报价，填售价可改为报价', { size: 12, color: C.mute, w: 170 });
    const e = cell(r, 160, 0, 4); box(e, o.price || '不报价', !o.price); if (o.cny) T(e, o.cny, { size: 12, color: C.mute });
    T(cell(r, 130, 1), o.profit || '—', { color: o.profit ? C.ink : C.faint });
  };
  [{ m: '6ES7214-1AG40-0XB0', q: '2', cost: 'CNY 460.00', was: 'CNY 520.00', mode: '毛利率', rate: '15.75 %', price: 'USD 78.00', cny: 'CNY 546.00', profit: 'USD 24.57' },
    { m: '6ES7223-1PL32-0XB0', q: '4', cost: 'CNY 310.00', next: 'CNY 288.00', diff: ['全新原装 → 二手', '现货 → 1-2周'], mode: '毛利率', rate: '20 %', price: 'USD 55.36', cny: 'CNY 387.50', profit: 'USD 44.30' },
    { m: '6EP1333-2BA20', q: '2', cost: 'CNY 820.00', next: 'CNY 860.00', up: 1, mode: '加价', rate: '+ CNY 180.00', price: 'USD 142.86', cny: 'CNY 1,000.00', profit: 'USD 51.43' },
    { m: '3RT2026-1AP00', q: '6', cost: 'CNY 96.00', same: 1, diff: ['现货 → 2-3天'], mode: '毛利率', rate: '25 %', price: 'USD 18.29', cny: 'CNY 128.00', profit: 'USD 27.43' },
    { m: 'E3Z-D81', q: '10', first: 1, next: 'CNY 205.00' }].forEach(row);
  const ts = H(p, 0, { width: 1040, justifyContent: 'center' }); const t = H(ts, 8, { padding: [9, 14], cornerRadius: 8, fill: fill(C.card), effects: C.modalShadow, ...(C.stroke ? { stroke: C.stroke } : {}) }); icon(t, 'circle-x', 16, C.redInk); T(t, '6ES7214-1AG40-0XB0：采购成本价又更新了，请按最新的成本价重新取用', { color: C.ink });
}
function quoteView(p, C) {
  const K = kit(C); const { T, H, V, icon, grow, pill } = K;
  const v = V(p, 16, { width: 1040 });
  const c = K.card(v, 1040);
  const h = H(c, 10, { width: 'fill_container' }); T(h, 'FWQT20261224002', { size: 18, weight: 700, color: C.ink }); pill(h, '已发送', C.infoSoft, C.key === 'dark' ? C.info : '#006C9C'); T(h, 'Rev.1', { size: 13, color: C.mute }); grow(h); K.ghostBtn(h, '更多', { ic: 'ellipsis' }); K.ghostBtn(h, '导出'); K.primaryBtn(h, '开 PI');
  const n = H(v, 10, { width: 1040, padding: [8, 12], cornerRadius: 8, fill: fill(C.infoSoft) }); icon(n, 'info', 16, C.info);
  T(n, '采购有新成本价：6ES7214-1AG40-0XB0 CNY 520.00 → CNY 460.00；6EP1333-2BA20 CNY 820.00 → CNY 860.00；E3Z-D81 无货 → CNY 205.00', { color: C.ink, w: 880 }); grow(n); K.ghostBtn(n, '出新版本', { h: 24, size: 13 });
}

// ---------- B 铭牌图片 ----------
function tile(K, C, p, name, o = {}) {
  const { T, H, V, icon } = K;
  const f = V(p, 6, { width: 112 });
  const im = I(f, { type: 'frame', layout: 'none', width: 112, height: 84, cornerRadius: 10, fill: fill(C.track) });
  const ic = I(im, { type: 'frame', x: 44, y: 30, width: 24, height: 26, layout: 'vertical' }); icon(ic, o.doc ? 'file-text' : 'image', 22, C.mute);
  if (o.ai) { const t = I(im, { type: 'frame', x: 6, y: 6, height: 20, padding: [0, 6], cornerRadius: 6, layout: 'horizontal', gap: 4, alignItems: 'center', fill: fill('#4A4A4A') }); T(t, 'AI 识别', { size: 12, color: '#FFFFFF' }); }
  if (o.more) { const t = I(im, { type: 'frame', x: 82, y: 54, width: 24, height: 24, cornerRadius: 12, layout: 'horizontal', justifyContent: 'center', alignItems: 'center', fill: fill(C.card), stroke: { thickness: 1, align: 'inside', fill: fill(C.control) } }); I(t, { type: 'icon_font', name: 'fill=' + C.sub, iconFontName: 'ellipsis-vertical', width: 14, height: 14, fill: fill(C.sub) }); }
  if (o.sel) { const s = H(f, 4, { width: 'fill_container', height: 24, padding: [0, 8], cornerRadius: 6, fill: fill(C.card), stroke: { thickness: 1, align: 'inside', fill: fill(o.warn ? C.orangeMain : C.control) } }); T(s, o.sel, { size: 12, color: C.ink }); K.grow(s); icon(s, 'chevron-down', 12, C.mute); return; }
  T(f, name, { size: 12, color: C.sub }); if (o.sub) T(f, o.sub, { size: 12, color: o.warn ? C.orange : C.mute });
}
function menu(K, C, p, rows, w = 236) {
  const { T, H, V, icon } = K;
  const m = V(p, 0, { width: w, padding: 6, cornerRadius: 10, fill: fill(C.card), effects: C.modalShadow, ...(C.stroke ? { stroke: C.stroke } : {}) });
  rows.forEach((x) => { if (!x) { const s = V(m, 0, { width: 'fill_container', padding: [4, 0] }); K.hr(s); return; } const r = V(m, 0, { width: 'fill_container', padding: [7, 10], cornerRadius: 6, ...(x.on ? { fill: fill(C.primarySoft) } : {}) }); T(r, x.t, { size: x.head ? 12 : 14, color: x.dis ? C.faint : x.head ? C.mute : x.red ? C.redInk : C.ink }); if (x.dis) T(r, x.dis, { size: 12, color: C.sub }); });
}
function nameplates(p, C) {
  const K = kit(C); const { T, H, V, pill, grow } = K;
  const v = V(p, 16, { width: 860 });
  const c = K.card(v, 860); const h = H(c, 8, { width: 'fill_container' }); T(h, '解析确认页 · 铭牌图片', { size: 16, weight: 600, color: C.ink }); pill(h, '已对应 2', C.greenSoft, C.greenInk); pill(h, '未对应 1', C.orangeSoft, C.orange); 
  const g = H(c, 16, { alignItems: 'start' }); tile(K, C, g, 'motor-1.jpg', { ai: 1, more: 1, sel: '第 1 行' }); tile(K, C, g, 'motor-2.jpg', { ai: 1, more: 1, sel: '第 2 行' }); tile(K, C, g, 'label.png', { more: 1, sel: '未对应型号', warn: 1 });
  const o = K.card(v, 860); T(o, '原始内容', { size: 16, weight: 600, color: C.ink }); T(o, 'Please quote the motors in the photos.'); const g2 = H(o, 16, { alignItems: 'start' }); tile(K, C, g2, 'card.jpg', { more: 1 }); tile(K, C, g2, 'photo-5.jpg', { more: 1 }); tile(K, C, g2, 'list.pdf', { doc: 1 });
  const d = K.card(v, 860); const dh = H(d, 8, { width: 'fill_container' }); T(dh, '询盘详情 · 铭牌图片 3', { size: 16, weight: 600, color: C.ink }); grow(dh); T(dh, '点图片右下角的「···」改对应型号', { size: 12, color: C.mute }); pill(dh, '采购能看到', C.neutralSoft, C.sub);
  [['1 · MOTOR-90L', 'Siemens · 电机', 'motor-1.jpg', 1], ['2 · MOTOR-112M', 'Siemens · 电机', 'motor-2.jpg', 1], ['未对应型号', '采购会在任务顶部看到', 'label.png', 0]].forEach(([t, s, f, ai]) => { const gp = V(d, 10, { width: 'fill_container', padding: [12, 14], cornerRadius: 12, fill: fill(ai ? C.inset : C.orangeSoft) }); const gh = H(gp, 8); T(gh, t, { weight: 600, color: ai ? C.ink : C.orange }); T(gh, s, { size: 12, color: C.mute }); tile(K, C, gp, f, { ai, more: 1 }); });
}
function menus(p, C) {
  const K = kit(C); const v = K.V(p, 24, { width: 440 });
  const r = K.H(v, 16, { alignItems: 'start' });
  menu(K, C, r, [{ t: '改对应到', head: 1 }, { t: '1 · MOTOR-90L', on: 1 }, { t: '2 · MOTOR-112M' }, { t: '未对应型号' }, null, { t: '转为询盘附件' }, { t: '删除这张图', red: 1 }]);
  const mv = K.V(r, 12); menu(K, C, mv, [{ t: '转为铭牌图片' }], 180); menu(K, C, mv, [{ t: '转为铭牌图片', dis: '铭牌图片已满 20 个' }], 180); menu(K, C, mv, [{ t: '转为询盘附件' }], 180);
  const M = K.modal(v, '转为铭牌图片？', 440); K.T(M.b, '采购能看到铭牌图片，请确认没有客户信息', { w: 390 }); { const im = K.V(M.b, 0, { width: 320, height: 200, cornerRadius: 10, justifyContent: 'center', alignItems: 'center', fill: fill(C.track) }); K.icon(im, 'image', 28, C.mute); } K.grow(M.f); K.ghostBtn(M.f, '取消'); K.primaryBtn(M.f, '转为铭牌图片');
}
function mailFiles(p, C) {
  const K = kit(C); const { T, H, icon, pill, grow } = K; const c = K.card(p, 520);
  T(c, '附件 3', { size: 13, weight: 600, color: C.ink });
  [['motor-1.jpg', '71 KB', 1], ['inline-1.png', '128 KB', 1, 1], ['notes.docx', '2 KB', 0]].forEach(([n, s, see, inl]) => { const r = H(c, 8, { width: 'fill_container' }); icon(r, inl ? 'image' : see ? 'file-text' : 'file', 16, C.sub); T(r, n, { size: 13, color: C.ink }); if (inl) pill(r, '正文图片', C.neutralSoft, C.sub); T(r, s, { size: 12, color: C.mute }); grow(r); T(r, see ? '查看' : '到邮箱里看', { size: 13, weight: see ? 600 : 400, color: see ? C.ink : C.mute }); });
}

b = board('A1 我的询价补充新渠道-浅色', L, 1932, { page: 1 }); items(b, L); supplement(b, L, { two: 1 });
b = board('A2 兼职与负责人指定成本价-浅色', L, 1932, { page: 1 }); partTime(b, L); { const v = I(b, { type: 'frame', layout: 'vertical', gap: 24 }); supplement(v, L, { part: 1, m: '6ES7223-1PL32-0XB0' }); supplement(v, L, { manual: 1, err: 1, m: '3RT2026-1AP00' }); }
b = board('A3 审核报价后补充-浅色', L, 852, { page: 1 }); review(b, L);
b = board('A4 报价单新成本价-浅色', L, 1120, { page: 1, v: 1 }); quoteEdit(b, L); quoteView(b, L);
b = board('B1 铭牌识别与互转-浅色', L, 1412, { page: 1 }); nameplates(b, L); menus(b, L);
b = board('B2 线索正文图片-浅色', L, 600, { page: 1 }); mailFiles(b, L);
b = board('C1 深色-补充与审核', D, 1932, { page: 1 }); items(b, D); { const v = I(b, { type: 'frame', layout: 'vertical', gap: 24 }); supplement(v, D); review(v, D); }
b = board('C2 深色-报价单', D, 1120, { page: 1, v: 1 }); quoteEdit(b, D); quoteView(b, D);
b = board('C3 深色-铭牌', D, 1964, { page: 1 }); nameplates(b, D); menus(b, D); mailFiles(b, D);
} catch (e) { I(null, { type: 'text', name: 'ERR', content: String(e && e.stack || e) }); }
