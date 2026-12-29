// openspec feedback-1229 原型：缺货退款与取消型号、抵扣余额、采购单取消未发货的型号、修改国内快递、超期未到货、应付未付、客户筛选、按单号查找。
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

const kv = (K, C, p, k, v, o = {}) => { const r = K.H(p, 12, { width: 'fill_container' }); K.T(r, k, { size: 13, color: C.mute }); K.grow(r); K.T(r, v, { size: 13, weight: o.bold === false ? 400 : 600, color: o.color || C.ink }); };
const box = (K, C, p, gap = 6) => K.V(p, gap, { width: 'fill_container', padding: [12, 14], cornerRadius: 8, fill: fill(C.inset) });
const sect = (K, C, p, t) => K.T(p, t, { weight: 600, color: C.ink });
const radio = (K, C, p, on, t) => { const r = K.H(p, 8); const d = K.H(r, 0, { width: 16, height: 16, cornerRadius: 8, justifyContent: 'center', ...(on ? { fill: fill(C.primary) } : { fill: fill(C.card), stroke: { thickness: 1, align: 'inside', fill: fill(C.control) } }) }); if (on) I(d, { type: 'ellipse', width: 6, height: 6, fill: fill('#FFFFFF') }); K.T(r, t, { color: C.ink }); };
function table(K, C, p, cols, rows, o = {}) {
  const t = K.V(p, 0, { width: 'fill_container', cornerRadius: 8, clipContent: true, stroke: { thickness: 1, align: 'inside', fill: fill(C.hairline) } });
  const cellOf = (r, w, right) => K.V(r, 2, { width: w || 'fill_container', alignItems: right ? 'end' : 'start' });
  const h = K.H(t, 12, { width: 'fill_container', height: 38, padding: [0, 14], fill: fill(C.head) });
  cols.forEach(([n, w, r]) => K.T(cellOf(h, w, r), n, { size: 12, weight: 600, color: C.mute }));
  rows.forEach((row) => { K.hr(t); const r = K.H(t, 12, { width: 'fill_container', padding: [10, 14] }); row.forEach((v, i) => { const c = cellOf(r, cols[i][1], cols[i][2]); if (typeof v === 'function') v(c); else (Array.isArray(v) ? v : [v]).forEach((x, k) => K.T(c, x, { size: k ? 12 : 14, weight: !k && i === 0 ? 600 : 400, color: k ? C.mute : C.ink })); }); });
}
const numBox = (K, C, v, dis) => (c) => { const b2 = K.H(c, 0, { width: 'fill_container', height: 32, padding: [0, 11], cornerRadius: 6, fill: fill(dis ? C.inset : C.card), stroke: { thickness: 1, align: 'inside', fill: fill(C.control) } }); K.T(b2, v, { color: dis || v === '0' ? C.faint : C.ink }); };

// ---------- A1 部分取消：确认步骤里抵扣已有退款 ----------
function cancelConfirm(p, C, on) {
  const K = kit(C); const { T, H, V, icon, grow, pill } = K;
  const M = K.modal(p, '确认部分取消', 640);
  const s = box(K, C, M.b); kv(K, C, s, '6AV2128-3KB06-0AX0', '取消 1 个（1 → 0）'); kv(K, C, s, '原因', '供应商缺货'); kv(K, C, s, '订单合计', 'USD 2,695.33 → USD 1,325.33');
  const w = V(M.b, 8, { width: 'fill_container' }); sect(K, C, w, '抵扣已有退款');
  const r = H(w, 12, { width: 'fill_container', padding: [12, 14], cornerRadius: 8, stroke: { thickness: 1, align: 'inside', fill: fill(on ? C.primary : C.control) }, ...(on ? { fill: fill(C.primarySoft) } : {}) });
  K.check(r, on); const d = V(r, 2); T(d, 'TK20261209001', { weight: 600, color: C.ink }); T(d, '2026-12-09 · 少发 · 转客户余额', { size: 12, color: C.mute }); grow(r); const e = V(r, 2, { alignItems: 'end' }); T(e, 'USD 1,370.00', { weight: 600, color: C.ink }); T(e, '可抵', { size: 12, color: C.mute });
  if (on) { const q = box(K, C, M.b); kv(K, C, q, '抵扣退款', 'USD 1,370.00'); kv(K, C, q, '抵扣后待处理多收', 'USD 0.00'); }
  else K.note(M.b, '这张订单已退过 USD 1,370.00。如果就是退这些型号的钱，请勾选，避免重复退款；不勾选会产生待处理多收 USD 1,370.00', { bg: C.orangeSoft, ic: 'triangle-alert', icColor: C.orange });
  const u = V(M.b, 8, { width: 'fill_container' }); sect(K, C, u, '采购与库存会这样处理');
  const l = H(u, 10, { width: 'fill_container' }); T(l, '1', { size: 12, color: C.mute }); const lt = V(l, 2); T(lt, '已下单 PO20261205009'); T(lt, '由采购员决定取消或保留', { size: 12, color: C.mute }); grow(l); pill(l, '减少 1 个', C.orangeSoft, C.orange);
  T(M.f, '确认后不能撤回', { size: 12, color: C.mute }); grow(M.f); K.ghostBtn(M.f, '上一步'); K.primaryBtn(M.f, '部分取消');
}
// ---------- A2 申请退款：选不再发货的型号 ----------
function refund(p, C, ship) {
  const K = kit(C); const { T, H, V, grow } = K;
  const M = K.modal(p, '申请退款', 640);
  const s = box(K, C, M.b); kv(K, C, s, 'SO20261204002 · 已到账', 'USD 2,695.33'); kv(K, C, s, '最多还能申请', 'USD 2,695.33');
  const r1 = H(M.b, 12, { width: 'fill_container', alignItems: 'start' }); K.field(r1, '原因', '少发', { req: 1, sel: 1 }); K.field(r1, '金额（USD）', ship ? '50.00' : '1,370.00', { req: 1 });
  const w = V(M.b, 10, { width: 'fill_container' }); const q = H(w, 4); T(q, '*', { size: 13, color: C.redInk }); T(q, '还没出库的型号', { size: 13, weight: 500, color: C.sub });
  const rr = H(w, 24); radio(K, C, rr, !ship, '有型号不再发货'); radio(K, C, rr, ship, '只退钱，型号照常发货');
  if (!ship) { table(K, C, w, [['型号'], ['单价', 110, 1], ['最多可取消', 90, 1], ['取消数量', 120]], [[['6AV2128-3KB06-0AX0', 'Siemens'], 'USD 1,370.00', '1', numBox(K, C, '1')], [['6ES7155-6AU01-0BN0', 'Siemens'], 'USD 150.00', '4', numBox(K, C, '0')]]); T(w, '财务执行退款时一起取消，提交后订单先不变', { size: 12, color: C.mute }); }
  const g = V(M.b, 6, { width: 'fill_container' }); T(g, '建议去向', { size: 13, weight: 500 }); const gg = H(g, 10, { width: 'fill_container' }); ['原路退回平台', '银行汇款', '转客户余额'].forEach((t, i) => { const c = V(gg, 2, { width: 'fill_container', padding: [10, 12], cornerRadius: 8, stroke: { thickness: i === 2 ? 2 : 1, align: 'inside', fill: fill(i === 2 ? C.primary : C.hairline) } }); T(c, t, { weight: 600, color: C.ink }); T(c, ['退回客户付款的平台', '财务按银行汇款退回', '留作下一单抵扣'][i], { size: 12, color: C.mute }); });
  grow(M.f); K.ghostBtn(M.f, '取消'); K.primaryBtn(M.f, '提交申请');
}
// ---------- A3 执行表单与订单收款卡、成本明细 ----------
function sideCards(p, C) {
  const K = kit(C); const { T, H, V, icon, grow, pill } = K;
  const v = V(p, 16, { width: 360 });
  const c = K.card(v, 360); const h = H(c, 8, { width: 'fill_container' }); T(h, '收款', { size: 16, weight: 600, color: C.ink }); pill(h, '部分到账', C.orangeSoft, C.orange);
  const a = H(c, 6, { alignItems: 'end' }); T(a, '已到账', { size: 13 }); T(a, 'USD 2,400.33', { size: 20, weight: 700, color: C.ink }); T(a, '/ USD 2,695.33', { size: 13, color: C.mute });
  const tr = H(c, 0, { width: 'fill_container', height: 6, cornerRadius: 3, fill: fill(C.track) }); I(tr, { type: 'frame', width: 285, height: 6, cornerRadius: 3, fill: fill(C.primary) });
  T(c, '剩余 USD 295.00', { size: 12 });
  const u = H(c, 8, { width: 'fill_container', padding: [10, 12], cornerRadius: 8, fill: fill(C.inset) }); icon(u, 'wallet', 16, C.mute); T(u, '客户可用余额 USD 295.00', { size: 13, color: C.ink }); grow(u); K.ghostBtn(u, '抵扣余额', { h: 24, size: 13 });
  const c2 = K.card(v, 360); const h2 = H(c2, 8); T(h2, '收款', { size: 16, weight: 600, color: C.ink }); pill(h2, '已到账', C.greenSoft, C.greenInk);
  const a2 = H(c2, 6, { alignItems: 'end' }); T(a2, '已到账', { size: 13 }); T(a2, 'USD 2,695.33', { size: 20, weight: 700, color: C.ink });
  kv(K, C, c2, '缺货退款', '−USD 1,370.00'); kv(K, C, c2, '订单合计', 'USD 1,325.33');
  const c3 = K.card(v, 360); T(c3, '成本与毛利', { size: 16, weight: 600, color: C.ink });
  kv(K, C, c3, '收入', 'CNY 8,520.21'); T(c3, '缺货退款 CNY 9,134.20（TK20261209001）已从收入扣除', { size: 12, color: C.mute, w: 320 }); kv(K, C, c3, '货物成本', 'CNY 7,694.85'); K.hr(c3); kv(K, C, c3, '毛利', 'CNY 825.36', { color: C.greenInk });
}
// ---------- B1 采购单取消未发货的型号 ----------
function poCancel(p, C) {
  const K = kit(C); const { T, H, V, grow } = K;
  const M = K.modal(p, '取消未发货的型号', 720);
  K.note(M.b, '只用于供应商已退款、会退款或还没付款的型号');
  table(K, C, M.b, [['型号'], ['订购', 50, 1], ['已发', 50, 1], ['单价', 110, 1], ['取消数量', 130]], [[['6AV2128-3KB06-0AX0', '来源订单已减少 1 个'], '1', '0', 'CNY 8,000.00', numBox(K, C, '1')], ['6ES7155-6AU01-0BN0', '4', '4', 'CNY 800.00', (c) => K.T(c, '已全部发货', { size: 13, color: C.mute })], ['6ES7131-6BH01-0BA0', '1', '1', 'CNY 2,800.00', (c) => K.T(c, '已全部发货', { size: 13, color: C.mute })]]);
  K.field(M.b, '取消原因', '供应商缺货，款已退回', { req: 1 });
  const s = box(K, C, M.b); kv(K, C, s, '采购合计', 'CNY 13,630.00 → CNY 5,630.00'); kv(K, C, s, '已付款', 'CNY 13,630.00'); kv(K, C, s, '供应商欠款', 'CNY 8,000.00', { color: C.orange }); T(s, '应付单会标「待退款」，收到后由财务登记供应商退款', { size: 12, color: C.mute });
  grow(M.f); K.ghostBtn(M.f, '返回'); const d = H(M.f, 6, { height: 36, padding: [0, 16], cornerRadius: 8, fill: fill(C.red) }); T(d, '取消型号', { weight: 600, color: '#FFFFFF' });
}
// ---------- B2 修改国内快递 ----------
function courier(p, C, o = {}) {
  const K = kit(C); const { H, V, grow } = K;
  const M = K.modal(p, '修改国内快递', 560);
  if (!o.lock && !o.closed) K.note(M.b, 'OB20261214001、OB20261214002 是同一票快递，会一起更新');
  const a = H(M.b, 12, { width: 'fill_container', alignItems: 'start' }); K.field(a, '快递公司', '顺丰', { req: 1, sel: 1 }); K.field(a, '快递单号', 'SF1428803921');
  const b2 = H(M.b, 12, { width: 'fill_container', alignItems: 'start' }); K.field(b2, '运费', '80.00', { req: 1, prefix: 'CNY', disabled: o.lock }); K.field(b2, '垫付人', '陈志强', { req: 1, sel: 1, disabled: o.lock });
  if (o.lock) K.note(M.b, '这票快递的运费已在报销单 BX20261220001 里，要改请先撤回报销单', { ic: 'lock' });
  K.field(M.b, '寄出日期', o.closed ? '2026-11-28' : '2026-12-14', { req: 1, date: 1, disabled: o.closed });
  if (o.closed) K.note(M.b, '2026-11 库存已结账，要改寄出日期请先撤销结账', { ic: 'lock' });
  grow(M.f); K.ghostBtn(M.f, '取消'); K.primaryBtn(M.f, '保存');
}
function courierCard(p, C) {
  const K = kit(C); const { T, H, V, grow } = K; const c = K.card(p, 560); const h = H(c, 8, { width: 'fill_container' }); T(h, '国内快递', { size: 16, weight: 600, color: C.ink }); grow(h); K.textBtn(h, '修改', { h: 28, size: 13, ic: 'pencil', color: C.link });
  const g = H(c, 24, { width: 'fill_container', alignItems: 'start' }); [['快递 · 单号', '顺丰 SF1428803921'], ['运费', 'CNY 80.00（本单 CNY 60.00）'], ['垫付人', '陈志强'], ['寄出日期', '2026-12-14']].forEach(([k, v]) => { const x = V(g, 2); T(x, k, { size: 12, color: C.mute }); T(x, v, { size: 13, color: C.ink }); });
}
// ---------- C 列表与工作台 ----------
function lists(p, C) {
  const K = kit(C); const { T, H, V, icon, grow, pill } = K; const v = V(p, 24, { width: 1100 });
  const sel = (q, t, w, ic) => { const s = H(q, 8, { width: w, height: 36, padding: [0, 12], cornerRadius: 8, fill: fill(C.card), stroke: { thickness: 1, align: 'inside', fill: fill(C.control) } }); if (ic) icon(s, ic, 16, C.mute); T(s, t, { color: C.faint }); if (!ic) { grow(s); icon(s, 'chevron-down', 14, C.mute); } };
  const a = K.card(v, 1100); T(a, '发货跟踪', { size: 18, weight: 600, color: C.ink }); const f = H(a, 10, { width: 'fill_container' }); sel(f, '搜索采购单号、快递单号', 280, 'search'); sel(f, '在途', 150); const q = H(f, 6, { height: 32, padding: [0, 12], cornerRadius: 8, fill: fill(C.primarySoft), stroke: { thickness: 1, align: 'inside', fill: fill(C.primary) } }); T(q, '超期未到货', { size: 13, weight: 600, color: C.ink }); T(q, '1', { size: 13, weight: 600, color: C.redInk });
  table(K, C, a, [['发货单', 180], ['采购单', 170], ['快递'], ['预计到货', 160], ['状态', 90]], [['SD20261106001', 'PO20261105003', '顺丰 SF1500021188', (c) => { K.T(c, '2026-11-08', { color: C.redInk }); K.T(c, '已超期 51 天', { size: 12, color: C.redInk }); }, (c) => pill(c, '在途', C.infoSoft || C.neutralSoft, C.info || C.sub)]]);
  const m = K.card(v, 1100); const mh = H(m, 8); T(mh, '资金', { size: 16, weight: 600, color: C.ink }); T(mh, '截至今天', { size: 12, color: C.mute }); const g = H(m, 12, { width: 'fill_container' });
  [['应收未收', 'CNY 86,420.00', '没有逾期'], ['应付未付', 'CNY 23,381.56', '共 5 张，没有逾期'], ['本月到期应付', 'CNY 8,200.00', '没有逾期'], ['账户余额', 'CNY 412,006.31', '6 个账户']].forEach(([k, n, s], i) => { const x = V(g, 4, { width: 'fill_container', padding: [14, 16], cornerRadius: 10, fill: fill(C.inset) }); T(x, k, { size: 13, color: C.sub }); T(x, n, { size: 20, weight: 700, color: C.ink }); T(x, s, { size: 12, color: C.mute }); });
  const cu = K.card(v, 1100); T(cu, '客户管理 · 筛选', { size: 16, weight: 600, color: C.ink }); const cf = H(cu, 10, { width: 'fill_container' }); sel(cf, '客户名称', 200, 'search'); sel(cf, '主要联系人姓名、电话、邮箱', 320, 'search'); sel(cf, '客户编码', 150, 'search'); sel(cf, '国家', 130); 
  const sr = K.card(v, 1100); const sh = H(sr, 10, { width: 'fill_container' }); T(sh, '采购订单', { size: 18, weight: 600, color: C.ink }); grow(sh); const sw = H(sh, 0, { height: 32, padding: 3, cornerRadius: 8, fill: fill(C.track) }); const on = H(sw, 0, { height: 26, padding: [0, 12], cornerRadius: 6, fill: fill(C.card) }); T(on, '我的', { size: 13, weight: 600, color: C.ink }); const of = H(sw, 0, { height: 26, padding: [0, 12] }); T(of, '全部', { size: 13, color: C.mute });
  const sf = H(sr, 10); const ss = H(sf, 8, { width: 280, height: 36, padding: [0, 12], cornerRadius: 8, fill: fill(C.card), stroke: { thickness: 1, align: 'inside', fill: fill(C.control) } }); icon(ss, 'search', 16, C.mute); T(ss, 'PO20261223004', { color: C.ink }); T(sf, '按单号查找，已包含全部', { size: 13, color: C.sub });
}
b = board('A1 部分取消抵扣退款-浅色', L, 1400); cancelConfirm(b, L, true); cancelConfirm(b, L, false);
b = board('A2 申请退款选型号-浅色', L, 1400); refund(b, L, false); refund(b, L, true);
b = board('A3 订单收款与成本-浅色', L, 440, { page: 1 }); sideCards(b, L);
b = board('B1 采购单取消未发货型号-浅色', L, 800); poCancel(b, L);
b = board('B2 修改国内快递-浅色', L, 1832); { const q = I(b, { type: 'frame', layout: 'vertical', gap: 24 }); courier(q, L); courierCard(q, L); } courier(b, L, { lock: 1 }); courier(b, L, { closed: 1 });
b = board('C1 列表与工作台-浅色', L, 1180, { page: 1 }); lists(b, L);
b = board('D1 深色', D, 2160); cancelConfirm(b, D, false); poCancel(b, D); courier(b, D, { lock: 1 });
} catch (e) { I(null, { type: 'text', name: 'ERR', content: String(e && e.stack || e) }); }
