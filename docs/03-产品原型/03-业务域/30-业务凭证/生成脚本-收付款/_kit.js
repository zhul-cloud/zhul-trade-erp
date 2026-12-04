const CN = 'Noto Sans SC';
const NUM = 'Public Sans';
const MONO = 'Roboto Mono';
const solid = (c) => [{ type: 'solid', color: c }];
const P = '#FDA92D';
const SH = [{ type: 'shadow', offsetX: 0, offsetY: 3, blur: 1, spread: -2, color: 'rgba(145,158,171,0.2)' }, { type: 'shadow', offsetX: 0, offsetY: 2, blur: 2, spread: 0, color: 'rgba(145,158,171,0.14)' }, { type: 'shadow', offsetX: 0, offsetY: 1, blur: 5, spread: 0, color: 'rgba(145,158,171,0.12)' }];
const LIGHT = { key: 'light', page: '#F4F6F8', card: '#FFFFFF', head: '#F9FAFB', line: '#E5E8EB', field: '#D4D6D9', ink: '#212B36', body: '#3E4750', sub: '#637381', faint: '#919EAB', navOn: '#EDEEEF', soft: '#FEF5E6', tonal: '#F7F8FA', shadow: SH, stroke: null,
  st: { ok: ['#22C55E', '#E5F8EC'], warn: ['#FFAB00', '#FFF5E0'], info: ['#00B8D9', '#E0F6FA'], err: ['#FF5630', '#FFEBE6'], neu: ['#637381', '#ECEEF0'] } };
const DARK = { key: 'dark', page: '#0A0A0A', card: '#1A1A1A', head: '#222222', line: '#2A2A2A', field: '#4A4A4A', ink: '#F5F5F5', body: '#E0E0E0', sub: '#A0A0A0', faint: '#6E6E6E', navOn: '#2C2C2C', soft: '#3E311D', tonal: '#232323', shadow: [], stroke: { thickness: 1, fill: solid('#2A2A2A') },
  st: { ok: ['#22C55E', '#1B3525'], warn: ['#FFAB00', '#3F3116'], info: ['#00B8D9', '#163339'], err: ['#FF5630', '#3F241E'], neu: ['#A0A0A0', '#2F2F2F'] } };
// 货物进度条：图表系列色（2026-11-20 用户确认）
const G = { shipped: '#2E9A62', handed: '#2F9E99', inWh: '#3B82F6', transit: '#B87A14', pendShip: '#E8664A', pendBuy: '#7A8794' };

function mkIcon(p, n, s, c, inline) {
  const node = { type: 'icon_font', name: 'fill=' + c, iconFontName: n, width: s, height: s, fill: solid(c) };
  if (inline === false) return I(p, node);
  const w = I(p, { type: 'frame', name: 'icon', width: s, height: s + 2, layout: 'vertical', justifyContent: 'end' });
  return I(w, node);
}

function kit(T) {
  const tx = (p, content, o) => { const n = Object.assign({ type: 'text', content, fontSize: 14, fontFamily: CN, fill: solid(T.body) }, o || {}); if (n.fontWeight === 500) n.fontWeight = n.fontSize >= 16 ? 600 : 400; n.name = 'fill=' + n.fill[0].color; return I(p, n); };
  const box = (p, o) => I(p, Object.assign({ type: 'frame', width: 'fit_content', height: 'fit_content' }, o || {}));
  const icon = (p, n, s, c, inline) => mkIcon(p, n, s, c, inline);
  const hr = (p) => I(p, { type: 'frame', width: 'fill_container', height: 1, fill: solid(T.line) });
  const card = (p, o) => box(p, Object.assign({ fill: solid(T.card), cornerRadius: 10, effects: T.shadow }, T.stroke ? { stroke: T.stroke } : {}, o));
  const label = (p, t, tone, ic) => { const b = box(p, { layout: 'horizontal', gap: 4, alignItems: 'center', padding: [3, 8], cornerRadius: 4, fill: solid(tone[1]) }); if (ic) icon(b, ic, 12, tone[0]); tx(b, t, { fontSize: 12, fill: solid(tone[0]) }); return b; };
  const primaryBtn = (p, t, ic) => { const b = box(p, { layout: 'horizontal', gap: 6, alignItems: 'center', height: 36, padding: [0, 16], cornerRadius: 8, fill: solid(P), effects: T.key === 'light' ? SH : [] }); if (ic) icon(b, ic, 18, '#FFFFFF'); tx(b, t, { fontWeight: 500, fill: solid('#FFFFFF') }); return b; };
  // 次要按钮：PrimeDash 文字按钮；disabled 用禁用灰
  const textBtn = (p, t, ic, c) => { const col = c || P; const b = box(p, { layout: 'horizontal', gap: 6, alignItems: 'center', height: 36, padding: [0, 10], cornerRadius: 8 }); if (ic) icon(b, ic, 18, col); tx(b, t, { fontWeight: 500, fill: solid(col) }); return b; };
  // 卡片标题：18/500，可带帮助图标、标签、右侧内容
  const cardHead = (p, title, o) => {
    o = o || {};
    const h = box(p, { width: 'fill_container', layout: 'horizontal', gap: 8, alignItems: 'center' });
    tx(h, title, { fontSize: 18, fontWeight: 500, fill: solid(T.ink) });
    if (o.help) icon(h, 'info', 14, T.sub);
    for (const l of o.labels || []) label(h, l[0], l[1], l[2]);
    const r = box(h, { width: 'fill_container', layout: 'horizontal', justifyContent: 'end', alignItems: 'center', gap: 8 });
    return r;
  };
  // 「标签：数值」行：PrimeDash Price & Taxes，行高 52、14px、底部分隔线
  const kv = (p, k, v, o) => {
    o = o || {};
    const r = box(p, { width: 'fill_container', height: o.h || 44, layout: 'horizontal', alignItems: 'center', gap: 12, padding: [0, 4] });
    tx(r, k, { fill: solid(T.sub), width: o.kw || 96 });
    const vv = box(r, { width: 'fill_container', layout: 'horizontal', gap: 8, alignItems: 'center', justifyContent: o.right ? 'end' : 'start' });
    if (typeof v === 'string') tx(vv, v, Object.assign({ fontFamily: o.num ? NUM : CN, fill: solid(T.ink) }, o.v || {}));
    else v(vv);
    if (!o.last) hr(p);
    return vv;
  };
  return { tx, box, icon, hr, card, label, primaryBtn, textBtn, cardHead, kv };
}


// ———— 登记到账弹窗（照 PrimeDash Dialog：宽 600、圆角 8、标题 18/500、内容内边距 20；字段按项目规范标签在上）
// 字段与文字取自 pages/sales/pi/dialogs.tsx 的 ConfirmReceiptModal、receiptDialogs.tsx 的 PaymentMethodSelect 与 FxEstimateHint

const SCRIM = { light: '#8D9298', dark: '#050505' };
const MODAL_SH = [{ type: 'shadow', offsetX: 0, offsetY: 11, blur: 15, spread: -7, color: 'rgba(145,158,171,0.2)' }, { type: 'shadow', offsetX: 0, offsetY: 24, blur: 38, spread: 3, color: 'rgba(145,158,171,0.14)' }, { type: 'shadow', offsetX: 0, offsetY: 9, blur: 46, spread: 8, color: 'rgba(145,158,171,0.12)' }];

function ui(T) {
  const K = kit(T);
  const { tx, box, icon } = K;
  const modal = (p, title, w, sub) => {
    const m = box(p, Object.assign({ width: w || 600, layout: 'vertical', cornerRadius: 8, fill: solid(T.card), effects: T.key === 'light' ? MODAL_SH : [] }, T.stroke ? { stroke: T.stroke } : {}));
    const h = box(m, { width: 'fill_container', layout: 'horizontal', alignItems: 'start', padding: [20, 20, 4, 24] });
    const hl = box(h, { width: 'fill_container', layout: 'vertical', gap: 4 });
    tx(hl, title, { fontSize: 16, fontWeight: 600, fill: solid(T.ink) });
    if (sub) tx(hl, sub, { fontSize: 13, fill: solid(T.sub) });
    const x = box(h, { width: 32, height: 32, cornerRadius: 16, layout: 'horizontal', justifyContent: 'center', alignItems: 'center' }); icon(x, 'x', 18, T.sub, false);
    const b = box(m, { width: 'fill_container', layout: 'vertical', gap: 16, padding: [16, 24, 8, 24] });
    const f = box(m, { width: 'fill_container', layout: 'horizontal', alignItems: 'center', gap: 8, padding: [12, 20, 20, 24] });
    return { m, b, f };
  };
  // 描边按钮（次要操作，跟主题色）
  const outlineBtn = (p, t, ic, o) => { o = o || {}; const b = box(p, { layout: 'horizontal', gap: 6, alignItems: 'center', height: o.h || 32, padding: [0, 12], cornerRadius: 8, stroke: { thickness: 1, fill: solid(o.c || P) } }); if (ic) icon(b, ic, 16, o.c || P); tx(b, t, { fontSize: 13, fontWeight: 500, fill: solid(o.c || P) }); return b; };
  const disabledBtn = (p, t) => { const d = box(p, { layout: 'horizontal', alignItems: 'center', height: 36, padding: [0, 16], cornerRadius: 8, fill: solid(T.navOn) }); tx(d, t, { fontWeight: 500, fill: solid(T.faint) }); return d; };
  // 多行输入框：可带字数、出错描边
  const area = (p, text, o) => {
    o = o || {};
    const w = box(p, { width: o.w || 'fill_container', layout: 'vertical', gap: 4 });
    const a = box(w, { width: 'fill_container', layout: 'vertical', gap: 6, padding: [10, 12], cornerRadius: 8, stroke: { thickness: o.focus || o.err ? 1.5 : 1, fill: solid(o.err ? T.st.err[0] : o.focus ? P : T.field) } });
    tx(a, text || o.ph || '', { fontSize: o.fs || 14, fill: solid(text ? T.ink : T.faint), width: 'fill_container', textGrowth: 'fixed-width', lineHeight: 1.5 });
    if (o.count) tx(a, o.count, { fontSize: 12, fontFamily: NUM, fill: solid(T.faint), width: 'fill_container', textAlign: 'right' });
    if (o.err) { const e = box(w, { layout: 'horizontal', gap: 4, alignItems: 'center' }); icon(e, 'circle-x', 12, T.st.err[0]); tx(e, o.err, { fontSize: 12, fill: solid(T.st.err[0]) }); }
    return w;
  };
  const check = (p, on, dis) => { const b = box(p, { width: 16, height: 16, cornerRadius: 4, layout: 'horizontal', justifyContent: 'center', alignItems: 'center', fill: solid(on ? P : (dis ? T.navOn : T.card)), stroke: on ? undefined : { thickness: 1, fill: solid(T.field) } }); if (on) icon(b, 'check', 12, '#FFFFFF', false); return b; };
  const langSwitch = (p, on) => {
    const s = box(p, { layout: 'horizontal', padding: [3, 3], cornerRadius: 8, fill: solid(T.key === 'light' ? '#EDEFF2' : '#262626') });
    for (const [k, t] of [['en', 'English'], ['ru', 'Русский']]) {
      const it = box(s, { layout: 'horizontal', alignItems: 'center', height: 28, padding: [0, 12], cornerRadius: 6, fill: solid(k === on ? T.card : (T.key === 'light' ? '#EDEFF2' : '#262626')), effects: k === on && T.key === 'light' ? SH : [] });
      tx(it, t, { fontSize: 13, fontWeight: k === on ? 600 : 400, fill: solid(k === on ? T.ink : T.sub) });
    }
    return s;
  };
  return Object.assign({}, K, { modal, outlineBtn, disabledBtn, area, check, langSwitch });
}

// ———— 通用组件
function more(T) {
  const U = ui(T); const { tx, box, icon, label, hr } = U;
  const sw = (p, on) => { const s = box(p, { width: 36, height: 20, cornerRadius: 10, layout: 'horizontal', alignItems: 'center', justifyContent: on ? 'end' : 'start', padding: [0, 2], fill: solid(on ? P : T.field) }); I(s, { type: 'ellipse', width: 16, height: 16, fill: solid('#FFFFFF') }); return s; };
  // 输入框：名称作前缀（列表搜索区写法）
  const field = (p, w, pre, v, o) => {
    o = o || {};
    const f = box(p, { width: w, height: 40, layout: 'horizontal', gap: 8, alignItems: 'center', padding: [0, 12], cornerRadius: 8, stroke: { thickness: 1, fill: solid(T.field) } });
    if (o.search) icon(f, 'search', 18, T.faint);
    if (pre) tx(f, pre, { fontSize: 14, fill: solid(T.sub) });
    tx(f, v, { fontSize: 14, width: 'fill_container', fontFamily: o.mono ? MONO : CN, fill: solid(o.ph ? T.faint : T.ink) });
    if (o.sel) icon(f, 'chevron-down', 18, T.sub);
    if (o.help) icon(f, 'info', 16, T.faint);
    return f;
  };
  // 默认按钮（中性描边）
  const btn = (p, t, ic, o) => { o = o || {}; const b = box(p, { layout: 'horizontal', gap: 6, alignItems: 'center', height: o.h || 36, padding: [0, 14], cornerRadius: 8, stroke: { thickness: 1, fill: solid(o.c || T.field) } }); if (ic) icon(b, ic, 16, o.c || T.body); tx(b, t, { fontSize: o.fs || 14, fontWeight: 500, fill: solid(o.c || T.body) }); return b; };
  const iconBtn = (p, n, o) => { o = o || {}; const b = box(p, { width: 32, height: 32, cornerRadius: 16, layout: 'horizontal', justifyContent: 'center', alignItems: 'center', fill: solid(o.on ? T.navOn : (o.bg || T.card)) }); icon(b, n, 18, o.c || T.sub, false); return b; };
  const tip = (p, t, w) => { const b = box(p, Object.assign({ layout: 'horizontal', padding: [5, 10], cornerRadius: 6, fill: solid('#000000') }, w ? { width: w } : {}, T.key === 'dark' ? { stroke: { thickness: 1, fill: solid('#3A3A3A') } } : {})); tx(b, t, Object.assign({ fontSize: 12, lineHeight: 1.5, fill: solid('#FFFFFF') }, w ? { width: 'fill_container', textGrowth: 'fixed-width' } : {})); return b; };
  // 下拉菜单（RowActions 的 more）
  const menu = (p, items, w) => {
    const m = box(p, Object.assign({ width: w || 200, layout: 'vertical', padding: [6, 6], cornerRadius: 10, fill: solid(T.key === 'light' ? T.card : '#222222'), effects: T.key === 'light' ? MODAL_SH : [] }, T.stroke ? { stroke: T.stroke } : {}));
    for (const it of items) {
      if (it === '-') { box(m, { width: 'fill_container', height: 1, fill: solid(T.line) }); continue; }
      const [ic, t, o] = it; const oo = o || {};
      const r = box(m, { width: 'fill_container', layout: 'horizontal', gap: 10, alignItems: 'center', padding: [8, 10], cornerRadius: 6, fill: solid(oo.hover ? T.navOn : (T.key === 'light' ? T.card : '#222222')) });
      icon(r, ic, 16, oo.dis ? T.faint : (oo.c || T.body));
      const tc = box(r, { width: 'fill_container', layout: 'vertical', gap: 2 });
      tx(tc, t, { fontSize: 14, fill: solid(oo.dis ? T.faint : (oo.c || T.ink)) });
      if (oo.reason) tx(tc, oo.reason, { fontSize: 12, fill: solid(T.faint) });
    }
    return m;
  };
  return Object.assign({}, U, { sw, field, btn, iconBtn, tip, menu });
}
