// openspec feedback-1223（A）、feedback-1223-flow（B）原型：平台收款转余额、验收照片、从报价单添加型号；
// 公海认领、型号实物图、询盘自动确认。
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

// 去向选项：选中为主题色描边，不能选的降低不透明度并写原因
function methods(K, C, p, on, platform) {
  const { T, H, V } = K;
  const g = H(p, 10, { width: 'fill_container', alignItems: 'start' });
  [['原路退回平台', '退到客户付款的平台'], ['银行汇款', '打到客户的银行账户'], ['转客户余额', '留给客户下一单抵扣']].forEach(([t, s], i) => {
    const dis = platform && i === 1;
    const c = V(g, 2, { width: 'fill_container', padding: [10, 12], cornerRadius: 12, fill: fill(C.inset), stroke: { thickness: i === on ? 2 : 1, align: 'inside', fill: fill(i === on ? C.primary : C.hairline) } });
    T(c, t, { weight: 600, color: dis ? C.faint : C.ink }); T(c, dis ? '平台收款的订单不能用' : s, { size: 12, color: C.mute });
  });
}

function refund(p, C) {
  const K = kit(C); const { T, H, V } = K;
  const M = K.modal(p, '登记售后退款', 640);
  const r1 = H(M.b, 12, { width: 'fill_container', alignItems: 'start' });
  K.field(r1, '销售订单', 'SO20261218004 · Nordic Drives AB', { req: 1, sel: 1, vw: 230 }); K.field(r1, '退款日期', '2026-12-23', { req: 1, date: 1 });
  const r2 = H(M.b, 12, { width: 'fill_container', alignItems: 'start' });
  K.field(r2, '退款原因', '质量问题', { req: 1, sel: 1 }); K.field(r2, '退款金额', '200.00', { req: 1, prefix: 'USD', below: (f) => T(f, '最多还能退 USD 500.00', { size: 12, color: C.mute }) });
  const v = V(M.b, 8, { width: 'fill_container' });
  const gl = H(v, 4); T(gl, '*', { size: 13, color: C.redInk }); T(gl, '去向', { size: 13, weight: 500, color: C.sub }); methods(K, C, v, 2, 1);
  K.note(v, '先确认平台上没有进行中的退款，避免退两次', { ic: 'triangle-alert', icColor: C.orangeMain, bg: C.orangeSoft, tw: 520 });
  K.note(M.b, '按到账汇率 7.100000 折算并锁定 CNY 1,420.00', { tw: 520 });
  K.field(M.b, '凭证（选填）', '点击或粘贴上传图片、PDF', { ph: 1 });
  K.grow(M.f); K.ghostBtn(M.f, '取消'); K.primaryBtn(M.f, '登记退款');
}

function withdraw(p, C) {
  const K = kit(C); const { T, H, V, icon } = K;
  const M = K.modal(p, '转给客户', 560);
  const s = H(M.b, 8, { width: 'fill_container', padding: [12, 14], cornerRadius: 10, fill: fill(C.inset) }); T(s, 'Nordic Drives AB', { weight: 600, color: C.ink }); K.grow(s); T(s, '可用余额', { size: 12, color: C.mute }); T(s, 'USD 200.00', { weight: 700, color: C.ink });
  const n = V(M.b, 8, { width: 'fill_container', padding: [12, 14], cornerRadius: 10, fill: fill(C.orangeSoft) });
  const h = H(n, 8); icon(h, 'triangle-alert', 16, C.orangeMain); T(h, '余额里有平台收款转入的退款', { weight: 600, color: C.ink });
  T(n, '客户要退现金时，建议先作废退款单，再原路退回平台。', { size: 13, w: 470 });
  const l = H(n, 8, { width: 'fill_container' }); T(l, 'TK20261223001', { weight: 600, color: C.ink }); T(l, 'SO20261218004', { size: 13, color: C.sub }); K.grow(l); T(l, 'USD 200.00', { weight: 600, color: C.ink });
  const r1 = H(M.b, 12, { width: 'fill_container', alignItems: 'start' });
  K.field(r1, '转出金额', '200.00', { req: 1, prefix: 'USD' }); K.field(r1, '转出日期', '2026-12-23', { req: 1, date: 1 });
  const r2 = H(M.b, 12, { width: 'fill_container', alignItems: 'start' });
  K.field(r2, '转出方式', '银行汇款', { req: 1, sel: 1 }); K.field(r2, '实际转出人民币', '1,420.00', { req: 1, prefix: 'CNY' });
  K.grow(M.f); K.ghostBtn(M.f, '取消'); K.primaryBtn(M.f, '转出');
}

function tags(K, C, p, files) {
  const { T, H, V, icon } = K;
  const w = V(p, 0, { width: 'fill_container', padding: [4, 12], cornerRadius: 10, fill: fill(C.inset) });
  files.forEach((f, i) => {
    if (i) K.hr(w);
    const box = V(w, 10, { width: 'fill_container', padding: [9, 0] });
    const r = H(box, 10, { width: 'fill_container' }); icon(r, f.video ? 'video' : 'image', 14, C.mute);
    T(r, f.n, { size: 13, color: C.ink, w: 210 }); T(r, f.t, { size: 12, weight: f.part ? 600 : 400, color: f.part ? C.ink : C.mute }); K.grow(r);
    T(r, f.open ? '收起' : '改', { size: 13, weight: 500, color: C.sub }); icon(r, f.open ? 'chevron-up' : 'chevron-down', 14, C.mute);
    if (f.open) {
      const g = V(box, 8, { width: 'fill_container', padding: [0, 0, 2, 24] });
      [['6ES7214-1AG40-0XB0', 1], ['6ES7223-1PL32-0XB0', 1], ['6EP1333-2BA20', 1], ['E3Z-D61', 0], ['24V5630', 0], ['MR-J4-40A', 0], ['FX5U-32MT/ES', 0], ['GT2107-WTBD', 0]].reduce((rows, x, k) => { if (k % 3 === 0) rows.push([]); rows[rows.length - 1].push(x); return rows; }, []).forEach((row) => {
        const rr = H(g, 12, { width: 'fill_container' });
        row.forEach(([m, on]) => { const c = H(rr, 8, { width: 180 }); K.check(c, on); T(c, m, { size: 13, color: C.ink }); });
      });
    }
  });
}

function accept(p, C) {
  const K = kit(C); const { T, H, V, icon } = K;
  const c = card(K, p, 720);
  const h = H(c, 8, { width: 'fill_container' }); icon(h, 'camera', 16, C.mute); T(h, '验收照片与视频', { weight: 600, color: C.ink }); T(h, '选填', { size: 12, color: C.mute }); K.grow(h); T(h, '4 / 48', { size: 13, weight: 600, color: C.ink }); icon(h, 'info', 14, C.mute);
  const g = H(c, 10);
  ['image', 'image', 'image', 'video'].forEach((ic) => { const t = V(g, 0, { width: 84, height: 84, cornerRadius: 10, justifyContent: 'center', alignItems: 'center', fill: fill(C.track) }); icon(t, ic, 22, C.mute); });
  const add = V(g, 4, { width: 84, height: 84, cornerRadius: 10, justifyContent: 'center', alignItems: 'center', stroke: { thickness: 1, align: 'inside', fill: fill(C.control), dashPattern: [4, 3] } }); icon(add, 'plus', 18, C.mute); T(add, '上传', { size: 12, color: C.mute });
  const v = V(c, 8, { width: 'fill_container' });
  T(v, '图里有哪些型号', { size: 13, weight: 500, color: C.sub });
  tags(K, C, v, [{ n: '到货外箱.jpg', t: '全部 8 个型号' }, { n: 'PLC 铭牌.jpg', t: '3 / 8 个型号', part: 1, open: 1 }, { n: '整批摆放.jpg', t: '全部 8 个型号' }, { n: '开箱视频.mp4', t: '全部 8 个型号', video: 1 }]);
}
function card(K, p, w) { return K.card(p, w); }

// 从报价单添加型号：搜索 + 分页；已选跨页保留，底部可展开移除
function addItems(p, C, o = {}) {
  const K = kit(C); const { T, H, V, icon, grow, pill, check } = K;
  const M = K.modal(p, '从报价单添加型号', 760);
  const s = H(M.b, 8, { width: 'fill_container', height: 36, padding: [0, 12], cornerRadius: 8, stroke: { thickness: 1, align: 'inside', fill: fill(o.kw ? C.primary : C.control) } });
  icon(s, 'search', 16, C.mute); T(s, o.kw || '搜索型号或报价单号', { color: o.kw ? C.ink : C.faint }); grow(s); if (o.kw) icon(s, 'circle-x', 14, C.faint);
  if (o.empty) {
    const e = V(M.b, 8, { width: 'fill_container', padding: [56, 0], alignItems: 'center' }); icon(e, 'search-x', 28, C.faint); T(e, '没有含「9ZZZ」的 USD 报价单', { weight: 600, color: C.ink }); K.ghostBtn(e, '清空搜索', { h: 32 });
  } else {
    T(M.b, o.kw ? '3 张 USD 报价单含「' + o.kw + '」' : 'Nordic Drives AB 的 USD 报价单，共 802 张', { size: 13, color: C.mute });
    const quote = (no, st, sent, lines) => {
      const q = V(M.b, 0, { width: 'fill_container', padding: [12, 14], cornerRadius: 10, fill: fill(C.inset) });
      const h = H(q, 8, { width: 'fill_container', padding: [0, 0, 6, 0] }); T(h, no, { weight: 600, color: C.ink }); pill(h, st, st === '已成交' ? C.greenSoft : C.infoSoft, st === '已成交' ? C.greenInk : C.info); grow(h); T(h, sent + ' 发送', { size: 12, color: C.mute });
      lines.forEach((l) => {
        const r = H(q, 10, { width: 'fill_container', padding: [7, 0] }); check(r, l.on || l.inThis, l.inThis);
        const m = H(r, 0, { width: 230 }); const n = o.kw && l.m.startsWith(o.kw) ? o.kw.length : 0;
        if (n) { const mk = H(m, 0, { padding: [0, 1], cornerRadius: 3, fill: fill(C.primaryLine) }); T(mk, l.m.slice(0, n), { weight: 600, color: C.ink }); }
        T(m, l.m.slice(n), { weight: 600, color: l.inThis ? C.faint : C.ink });
        T(r, l.b, { size: 13, color: C.mute, w: 120 }); if (l.inThis) T(r, '已在这张 PI 中', { size: 12, color: C.mute }); grow(r);
        T(r, l.q + ' × USD ' + l.p, { size: 13, color: l.inThis ? C.faint : C.sub });
      });
    };
    quote('FWQT20261210003', '已发送', '2026-12-10 10:20', [{ m: '6ES7214-1AG40-0XB0', b: 'Siemens', q: 2, p: '286.00', on: 1 }, { m: '6ES7223-1PL32-0XB0', b: 'Siemens', q: 4, p: '172.00' }]);
    quote('FWQT20261118002', '已成交', '2026-11-18 09:41', [{ m: '6ES7214-1HG40-0XB0', b: 'Siemens', q: 1, p: '298.00', inThis: 1 }, { m: 'E3Z-D61', b: 'Omron', q: 10, p: '32.00' }]);
    if (!o.kw) {
      const pg = H(M.b, 6, { width: 'fill_container', justifyContent: 'end' }); icon(pg, 'chevron-left', 16, C.faint);
      ['1', '2', '3', '…', '81'].forEach((t, i) => { const x = H(pg, 0, { width: 28, height: 28, cornerRadius: 14, justifyContent: 'center', ...(i === 0 ? { fill: fill(C.primary) } : {}) }); T(x, t, { size: 13, weight: i ? 400 : 600, color: i ? C.ink : '#FFFFFF' }); });
      icon(pg, 'chevron-right', 16, C.mute);
    }
  }
  if (o.open) {
    const w = V(M.b, 0, { width: 'fill_container', padding: [6, 14], cornerRadius: 10, stroke: { thickness: 1, align: 'inside', fill: fill(C.hairline) } });
    [['6ES7214-1AG40-0XB0', 'FWQT20261210003', '2 × USD 286.00'], ['6EP1333-2BA20', 'FWQT20261203001', '2 × USD 125.00']].forEach(([m, q, a], i) => { if (i) K.hr(w); const r = H(w, 10, { width: 'fill_container', padding: [8, 0] }); T(r, m, { weight: 600, color: C.ink, w: 200 }); T(r, q, { size: 12, color: C.mute }); grow(r); T(r, a, { size: 13 }); icon(r, 'x', 14, C.mute); });
  }
  const n = o.empty ? 2 : 2;
  const sel = H(M.f, 6); T(sel, '已选 ' + n + ' 个型号', { weight: 600, color: C.ink }); icon(sel, o.open ? 'chevron-down' : 'chevron-up', 14, C.mute);
  grow(M.f); K.ghostBtn(M.f, '取消'); K.primaryBtn(M.f, '添加 ' + n + ' 个型号');
}

b = board('A1 平台收款转客户余额-浅色', L, 1392); refund(b, L); withdraw(b, L);
b = board('A2 验收照片与型号标注-浅色', L, 800, { page: 1 }); accept(b, L);
b = board('A3 从报价单添加型号-浅色', L, 1632); addItems(b, L, { kw: '6ES7214', open: 1 }); addItems(b, L);
b = board('A4 从报价单添加型号-没有结果-浅色', L, 840); addItems(b, L, { kw: '9ZZZ', empty: 1 });
b = board('A5 第一批-深色', D, 2264); refund(b, D); accept(b, D); addItems(b, D, { kw: '6ES7214', open: 1 });

// B1 选到公海客户：选择框里标「公海」、认领确认；快速创建命中公海客户
function pickPool(p, C) {
  const K = kit(C); const { T, H, V, icon, grow, pill } = K;
  const M = K.modal(p, '新建询盘单', 600);
  K.field(M.b, '客户', 'delta', { req: 1, focus: 1, sel: 1 });
  const d = V(M.b, 0, { width: 'fill_container', padding: 4, cornerRadius: 10, fill: fill(C.card), effects: C.modalShadow, ...(C.stroke ? { stroke: C.stroke } : {}) });
  [['Delta Automation Ltd', '英国', 0], ['Delta Industrial', '泰国', 1]].forEach(([n, c, pool]) => {
    const r = H(d, 8, { width: 'fill_container', padding: [9, 12], cornerRadius: 6, ...(pool ? { fill: fill(C.inset) } : {}) });
    T(r, n, { color: C.ink, weight: pool ? 600 : 400 }); T(r, c, { size: 12, color: C.mute }); grow(r); if (pool) pill(r, '公海', C.neutralSoft, C.sub);
  });
  const r1 = H(M.b, 12, { width: 'fill_container', alignItems: 'start' });
  K.field(r1, '来源', '请选择', { req: 1, sel: 1, ph: 1 }); K.field(r1, '询盘日期', '2026-12-23', { req: 1, date: 1 });
  K.field(M.b, '询盘内容', '粘贴客户发来的文字', { ph: 1, area: 1 });
  grow(M.f); K.ghostBtn(M.f, '取消'); K.primaryBtn(M.f, '提交并开始 AI 解析');
}
function claimBox(p, C, o = {}) {
  const K = kit(C); const { T, H, V, icon, grow } = K;
  const M = K.modal(p, o.title || 'Delta Industrial 在公海', 440);
  const g = V(M.b, 8, { width: 'fill_container', padding: [12, 14], cornerRadius: 10, fill: fill(C.inset) });
  [['上一任负责人', '张伟'], ['放入公海', '2026-11-02'], ['原因', '长期无回复：半年内邮件都没回']].forEach(([k, v]) => { const r = H(g, 12, { width: 'fill_container', alignItems: 'start' }); T(r, k, { size: 13, color: C.mute, w: 88 }); T(r, v, { size: 13, color: C.ink, w: 270 }); });
  T(M.b, o.text || (o.readonly ? '你不能认领客户，请联系业务员认领后再操作。' : '认领后由你负责，客户转到你的事业部。'), { color: C.sub, w: 390 });
  grow(M.f); if (o.readonly) K.primaryBtn(M.f, '知道了'); else { K.ghostBtn(M.f, '取消'); K.primaryBtn(M.f, o.ok || '认领并继续'); }
}

// 登记商机查重命中公海客户：抽屉顶部的提示
function dupPool(p, C) {
  const K = kit(C); const { T, H, V, icon } = K;
  const c = V(p, 16, { width: 560, padding: 24, cornerRadius: 8, fill: fill(C.card), effects: C.modalShadow });
  T(c, '登记商机', { size: 18, weight: 600, color: C.ink });
  const n = H(c, 10, { width: 'fill_container', padding: 14, cornerRadius: 12, alignItems: 'start', fill: fill(C.orangeSoft) }); icon(n, 'triangle-alert', 18, C.orange);
  const v = V(n, 6, { width: 'fill_container' }); T(v, '该客户在公海，不用重复登记', { weight: 600, color: C.orange });
  T(v, '该客户（Delta Industrial）在公海，上一任负责人：张伟，放入原因：长期无回复', { size: 13, w: 440 });
  T(v, '认领并新建询盘', { weight: 600, color: C.ink });
  K.field(c, '联系邮箱', 'buyer@delta.example', { err: '与已有客户相同' });
}
// 认领时已被别人认领：提示后留在原表单，客户没有选中
function failed(p, C) {
  const K = kit(C); const { T, H, V, icon } = K;
  const w = V(p, 16, { width: 440, alignItems: 'center' });
  const m = H(w, 8, { height: 40, padding: [0, 16], cornerRadius: 8, fill: fill(C.card), effects: C.modalShadow }); icon(m, 'circle-x', 16, C.red); T(m, '已被 赵敏 认领', { color: C.ink });
  const c = V(w, 14, { width: 440, padding: 24, cornerRadius: 8, fill: fill(C.card), effects: C.modalShadow });
  T(c, '新建询盘单', { size: 18, weight: 600, color: C.ink }); K.field(c, '客户', '搜索客户名称或联系人', { req: 1, sel: 1, ph: 1 }); K.field(c, '询盘内容', '6ES7214-1AG40-0XB0 x 2', { area: 1 });
}

// B2 我的询价：型号卡片底部的实物图区
function photos(K, C, p, o) {
  const { T, H, V, icon, grow } = K;
  K.hr(p);
  const w = V(p, 10, { width: 'fill_container' });
  const h = H(w, 8, { width: 'fill_container' }); T(h, '实物图', { size: 13, weight: 600, color: C.ink }); T(h, o.n + ' / 20', { size: 12, color: C.mute });
  if (o.can && o.n) icon(h, 'info', 14, C.mute);
  const g = H(w, 8);
  const addTile = () => { const add = V(g, 2, { width: o.n ? 64 : 160, height: 64, cornerRadius: 8, justifyContent: 'center', alignItems: 'center', stroke: { thickness: 1, align: 'inside', fill: fill(C.control), dashPattern: [4, 3] } }); icon(add, 'plus', 16, C.mute); T(add, o.n ? '上传' : '上传或粘贴实物图', { size: 12, color: C.mute }); };
  for (let i = 0; i < Math.min(o.n, 10); i += 1) { const t = V(g, 0, { width: 64, height: 64, cornerRadius: 8, justifyContent: 'center', alignItems: 'center', fill: fill(C.track) }); icon(t, 'image', 18, C.mute); }
  if (o.can && o.n < 20) addTile();
  if (o.can && !o.n) T(w, '业务员可以直接发给客户，不要带供应商名称、店铺水印和联系方式', { size: 12, color: C.mute });
  if (o.n > 10) { const t = V(g, 0, { width: 64, height: 64, cornerRadius: 8, justifyContent: 'center', alignItems: 'center', fill: fill(C.inset) }); T(t, '+' + (o.n - 10), { weight: 600, color: C.sub }); }
  if (o.full) T(w, '已满 20 张，删掉自己传的才能再传', { size: 12, color: C.mute });
}
function taskCard(p, C, m, q, tag, price, o) {
  const K = kit(C); const { T, H, V, grow, pill } = K;
  const c = K.card(p, 860);
  const h = H(c, 10, { width: 'fill_container' }); T(h, m, { size: 16, weight: 600, color: C.ink }); T(h, q, { color: C.sub }); pill(h, tag[0], tag[1], tag[2]);
  const r = H(c, 16, { width: 'fill_container', padding: [10, 14], cornerRadius: 8, fill: fill(C.inset) }); T(r, price, { weight: 600, color: C.ink }); T(r, '含税 · 现货 3 天', { size: 13 }); if (o.quote) { T(r, '回价附件', { size: 12, color: C.mute }); for (let i = 0; i < 2; i += 1) { const t = V(r, 0, { width: 32, height: 32, cornerRadius: 6, justifyContent: 'center', alignItems: 'center', fill: fill(C.track) }); K.icon(t, 'file-text', 14, C.mute); } } grow(r); T(r, '江晓晞 12-22 16:20', { size: 12, color: C.mute });
  photos(K, C, c, o);
}
function tasks(p, C) {
  const v = I(p, { type: 'frame', layout: 'vertical', gap: 16 });
  const lock = ['已报给客户，回价只读', C.key === 'dark' ? '#23264A' : '#E0E7FF', C.key === 'dark' ? '#A5B4FC' : '#3730A3'];
  taskCard(v, C, '6ES7231-4HD32-0XB0', '1 PCS', ['已回价', C.greenSoft, C.greenInk], 'CNY 960.00', { n: 1, can: 1, quote: 1 });
  taskCard(v, C, '6ES7214-1AG40-0XB0', '2 PCS', lock, 'CNY 1,860.00', { n: 3, can: 1 });
  taskCard(v, C, '6ES7223-1PL32-0XB0', '4 PCS', lock, 'CNY 1,120.00', { n: 0, can: 1 });
  taskCard(v, C, '6EP1333-2BA20', '2 PCS', lock, 'CNY 820.00', { n: 20, can: 1, full: 1 });
  taskCard(v, C, 'E3Z-D61', '10 PCS', ['询盘已取消', C.neutralSoft, C.mute], 'CNY 205.00', { n: 2 });
}

// B3 询盘详情：型号行的「实物图 3」，点开看全部
function detailRows(p, C) {
  const K = kit(C); const { T, H, V, icon, grow, pill } = K;
  const c = V(p, 0, { width: 760, cornerRadius: 10, fill: fill(C.card), effects: C.shadow, clipContent: true, ...(C.stroke ? { stroke: C.stroke } : {}) });
  const h = H(c, 0, { width: 'fill_container', height: 40, padding: [0, 16], fill: fill(C.head) }); [['型号', 300], ['数量', 90], ['回价', 130], ['采购成本价', 180]].forEach(([t, w]) => T(h, t, { size: 13, weight: 600, color: C.mute, w }));
  [['6ES7214-1AG40-0XB0', 'Siemens', '2 PCS', 'CNY 1,860.00', 3], ['6ES7223-1PL32-0XB0', 'Siemens', '4 PCS', 'CNY 1,120.00', 0]].forEach(([m, br, q, pr, n], i) => {
    if (i) K.hr(c);
    const r = H(c, 0, { width: 'fill_container', padding: [14, 16], alignItems: 'start' });
    const a = V(r, 4, { width: 300 }); T(a, m, { weight: 600, color: C.ink }); T(a, br, { size: 12, color: C.mute });
    if (n) { const l = H(a, 4); icon(l, 'image', 14, C.mute); T(l, '实物图 ' + n, { size: 13, weight: 500, color: C.ink }); }
    const b2 = V(r, 0, { width: 90 }); T(b2, q); const s = V(r, 0, { width: 130 }); pill(s, '已报出', C.key === 'dark' ? '#23264A' : '#E0E7FF', C.key === 'dark' ? '#A5B4FC' : '#3730A3'); const x = V(r, 0, { width: 180 }); T(x, pr, { weight: 600, color: C.ink });
  });
}
function photoModal(p, C) {
  const K = kit(C); const { T, H, V, icon, grow } = K;
  const M = K.modal(p, '实物图 · 6ES7214-1AG40-0XB0', 560);
  const g = H(M.b, 12); [['正面.jpg', '12-23 10:12'], ['铭牌.jpg', '12-23 10:12'], ['包装.jpg', '12-23 10:14']].forEach(([n, t]) => { const f = V(g, 6, { width: 160 }); const im = V(f, 0, { width: 160, height: 120, cornerRadius: 10, justifyContent: 'center', alignItems: 'center', fill: fill(C.track) }); icon(im, 'image', 26, C.mute); const r = H(f, 6, { width: 'fill_container' }); T(r, n, { size: 13, color: C.ink }); grow(r); icon(r, 'download', 14, C.mute); T(f, t, { size: 12, color: C.mute }); });
  grow(M.f); K.ghostBtn(M.f, '关闭'); K.primaryBtn(M.f, '全部下载', 'download');
}

// B4 自动确认：设置弹窗、确认页顶部的时间提示、详情标记
function autoSetting(p, C) {
  const K = kit(C); const { T, H, V, icon, grow } = K;
  const one = (value, o = {}) => {
    const v = V(p, 10, { width: 440 });
    const h = H(v, 12, { width: 'fill_container' }); T(h, '询盘管理', { size: 24, weight: 700, color: C.ink }); T(h, '自动确认', { size: 13, color: C.mute }); icon(h, 'info', 14, C.mute); T(h, value, { size: 13, weight: 600, color: C.ink });
    if (!o.readonly) { icon(h, 'pencil', 14, C.link); T(h, '修改', { size: 13, weight: 500, color: C.link }); }
    if (o.tip) { const t = V(v, 6, { width: 400, padding: [10, 12], cornerRadius: 8, fill: fill(C.tip) }); ['AI 解析完成后，到时还没人确认就自动生成询价任务。', '有型号待核实、有内容没解析出来时不自动确认，只提醒负责人；超过 90 天的历史价重新询价。', '只对设置后解析完成的询盘生效，夜间和周末也计时。'].forEach((x) => T(t, x, { size: 12, color: C.tipInk, w: 376 })); }
    if (o.pop) {
      const c = V(v, 10, { width: 332, padding: 16, cornerRadius: 10, fill: fill(C.card), effects: C.modalShadow, ...(C.stroke ? { stroke: C.stroke } : {}) });
      T(c, '修改自动确认时间', { weight: 600, color: C.ink });
      const inp = H(c, 8, { width: 'fill_container', height: 32, padding: [0, 11], cornerRadius: 6, stroke: { thickness: 1, align: 'inside', fill: fill(C.primary) } }); T(inp, '2', { color: C.ink }); grow(inp); T(inp, '小时', { color: C.mute });
      T(c, 'AI 解析完成后多久自动确认，1–72 小时，填 0 关闭', { size: 12, color: C.mute, w: 300 });
      const f = H(c, 8, { width: 'fill_container', justifyContent: 'end' }); K.ghostBtn(f, '取消', { h: 32 }); K.primaryBtn(f, '保存');
    }
  };
  one('关闭', { pop: 1 }); one('2 小时后', { tip: 1 }); one('2 小时后', { readonly: 1 });
}
function confirmHead(p, C) {
  const K = kit(C); const { T, H, V, icon, grow, pill } = K;
  const v = V(p, 24, { width: 860 });
  const head = (t, sub, tag, btns) => { const h = H(v, 12, { width: 'fill_container' }); const l = V(h, 2); const a = H(l, 10); T(a, t, { size: 24, weight: 700, color: C.ink }); if (tag) { pill(a, tag[0], tag[1], tag[2]); pill(a, '自动确认', C.neutralSoft, C.sub); } T(l, sub, { size: 13, color: C.mute }); grow(h); btns(h); return h; };
  const bar = (ic, icc, bg, t, s) => { const n = H(v, 10, { width: 'fill_container', padding: [10, 14], cornerRadius: 8, fill: fill(bg) }); icon(n, ic, 16, icc); T(n, t, { weight: 600, color: C.ink }); T(n, s, { size: 13, color: C.sub }); };
  head('确认解析结果', 'IQ20261223004 · Nordic Drives AB · 邮件 · 2026-12-23', null, (h) => { K.textBtn(h, '重新解析', { ic: 'sparkles' }); K.primaryBtn(h, '生成询价任务', 'check'); });
  bar('clock', C.mute, C.key === 'dark' ? C.inset : C.card, '将在 14:30 自动确认', '正在修改时会往后延');
  bar('clock', C.mute, C.key === 'dark' ? C.inset : C.card, '将在 12-25 14:30 自动确认', '正在修改时会往后延');
  bar('triangle-alert', C.orangeMain, C.orangeSoft, '有 3 个型号待核实，不会自动确认', '到 12-25 14:30 还没确认会提醒负责人');
  K.hr(v);
  head('IQ20261223002', 'Delta Automation Ltd · 阿里国际站 · 2026-12-23', ['询价中', C.infoSoft, C.key === 'dark' ? C.info : '#006C9C'], (h) => { K.ghostBtn(h, '去报价'); });
}

b = board('B1 公海客户认领-浅色', L, 1688); pickPool(b, L); claimBox(b, L); claimBox(b, L, { readonly: 1 });
b = board('B1b 查重命中公海客户与被别人认领-浅色', L, 1608); claimBox(b, L, { ok: '认领并使用' }); dupPool(b, L); failed(b, L);
b = board('B2 我的询价实物图-浅色', L, 940, { page: 1 }); tasks(b, L);
b = board('B3 询盘详情实物图-浅色', L, 840, { page: 1 }); detailRows(b, L);
b = board('B3b 查看实物图-浅色', L, 640); photoModal(b, L);
b = board('B4 自动确认设置-浅色', L, 1464, { page: 1 }); autoSetting(b, L);
b = board('B4b 自动确认时间与标记-浅色', L, 940, { page: 1 }); confirmHead(b, L);
b = board('B5 第二批-深色-认领与设置', D, 1936, { page: 1 }); claimBox(b, D); autoSetting(b, D);
b = board('B5b 第二批-深色-页面', D, 1832, { page: 1 }); tasks(b, D); confirmHead(b, D);
} catch (e) { I(null, { type: 'text', name: 'ERR', content: String(e && e.stack || e) }); }
