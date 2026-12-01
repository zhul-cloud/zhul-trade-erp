// 收录任务原型（变更 website-index-tracking）。令牌、kit、ui 与 08-一句话规格补写/生成脚本 相同，改那边时同步这里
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
  const tx = (p, content, o) => { const n = Object.assign({ type: 'text', content, fontSize: 14, fontFamily: CN, fill: solid(T.body) }, o || {}); n.name = 'fill=' + n.fill[0].color; return I(p, n); };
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
    tx(hl, title, { fontSize: 18, fontWeight: 500, fill: solid(T.ink) });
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

// ———— 收录任务原型专用组件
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

// 引擎状态：待提交 中性；已提交 / 已推送 信息；推送失败 错误；已收录 成功；超期是提醒，用警告色文字
const STATUS = (T) => ({ 待提交: T.st.neu, 已提交: T.st.info, 已推送: T.st.info, 推送失败: T.st.err, 已收录: T.st.ok });

// ———— 外壳：侧栏 + 顶栏（照 界面改造/销售订单列表.js）
function shell(T, W, H, name, tabs) {
  const U = more(T); const { tx, box, icon, card } = U;
  const root = I(null, { type: 'frame', name, width: W, height: H, layout: 'horizontal', gap: 16, padding: [16, 16, 16, 16], fill: solid(T.page), clipContent: true });
  const side = card(root, { width: 244, height: 'fill_container', layout: 'vertical', gap: 2, padding: [16, 14] });
  const brand = box(side, { layout: 'horizontal', gap: 10, alignItems: 'center', padding: [0, 6, 14, 6] });
  const logo = box(brand, { width: 30, height: 30, cornerRadius: 8, fill: solid(P), layout: 'horizontal', justifyContent: 'center', alignItems: 'center' });
  tx(logo, '烛', { fontSize: 15, fontWeight: 700, fill: solid('#FFFFFF') });
  tx(brand, '烛龙ERP', { fontSize: 20, fontWeight: 700, fill: solid(P) });
  const nav = [['layout-dashboard', '工作台', 'top'], ['megaphone', '运营管理', 'open'], ['', '商品候选'], ['', '资料任务'], ['', '营销任务'], ['', '视频任务'], ['', '发品任务'], ['', '收录任务', 'on'], ['', '素材管理'], ['', '站点管理'], ['briefcase', '销售管理', 'grp'], ['shopping-cart', '采购管理', 'grp'], ['package', '商品管理', 'grp']];
  for (const [ic, l, k] of nav) {
    const isSub = !ic; const on = k === 'on'; const open = k === 'open';
    const row = box(side, { width: 'fill_container', height: 40, layout: 'horizontal', gap: 12, alignItems: 'center', padding: isSub ? [0, 12, 0, 16] : [0, 12, 0, 14], cornerRadius: 8, fill: solid(on ? T.soft : open ? T.navOn : T.card) });
    if (isSub) icon(row, on ? 'circle-dot' : 'circle', 12, on ? P : T.faint);
    else icon(row, ic, 20, open ? P : T.body);
    tx(row, l, { fontSize: 16, fill: solid(on || open ? P : T.body), width: 'fill_container' });
    if (open) icon(row, 'chevron-down', 18, P); else if (k === 'grp') icon(row, 'chevron-right', 18, T.sub);
  }
  const main = box(root, { width: 'fill_container', height: 'fill_container', layout: 'vertical', gap: 16 });
  const top = card(main, { width: 'fill_container', height: 64, layout: 'horizontal', alignItems: 'end', gap: 4, padding: [0, 16] });
  for (const [l, on] of tabs) {
    const t = box(top, { height: 'fill_container', layout: 'vertical', justifyContent: 'end' });
    const tt = box(t, { height: 62, layout: 'horizontal', gap: 6, alignItems: 'center', padding: [0, 16] });
    if (l === '工作台') icon(tt, 'house', 16, T.sub);
    tx(tt, l, { fontWeight: on ? 600 : 500, fill: solid(on ? P : T.sub) });
    if (l !== '工作台') icon(tt, 'x', 14, on ? P : T.sub);
    I(t, { type: 'frame', width: 'fill_container', height: 2, fill: solid(on ? P : T.card) });
  }
  const tools = box(top, { width: 'fill_container', height: 'fill_container', layout: 'horizontal', justifyContent: 'end', alignItems: 'center', gap: 20 });
  icon(tools, T.key === 'light' ? 'sun' : 'moon', 20, T.body, false); icon(tools, 'languages', 20, T.body, false); icon(tools, 'bell', 20, T.body, false);
  const av = box(tools, { width: 36, height: 36, cornerRadius: 18, fill: solid(T.soft), layout: 'horizontal', justifyContent: 'center', alignItems: 'center' });
  tx(av, '林', { fontWeight: 700, fill: solid(P) });
  return { root, main };
}

// ———— 收录任务列表
// view: submit（Google 待提交，勾选 3 条）/ confirm（待确认收录）
const SUBMIT_ROWS = [
  { path: '/products/siemens-6es7214-1ag40-0xb0/', lang: '英文', type: '商品页', prod: ['Siemens', '6ES7214-1AG40-0XB0'], eng: 'Google', st: '待提交', on: '11-28 14:02', sel: 1 },
  { path: '/brands/delta/', lang: '英文', type: '品牌页', prod: null, eng: 'Google', st: '待提交', on: '11-28 14:02', sel: 1 },
  { path: '/products/delta-dop-107eg/', lang: '英文', type: '商品页', prod: ['Delta', 'DOP-107EG'], eng: 'Google', st: '待提交', on: '11-28 14:02', sel: 1 },
  { path: '/categories/servo-drives/', lang: '英文', type: '品类页', prod: null, eng: 'Google', st: '待提交', on: '11-27 21:40' },
  { path: '/products/abb-s202-c63/', lang: '英文', type: '商品页', prod: ['ABB', 'S202-C63'], eng: 'Google', st: '待提交', on: '11-27 21:40' },
  { path: '/products/schneider-electric-atv320u15n4b/', lang: '英文', type: '商品页', prod: ['Schneider Electric', 'ATV320U15N4B'], eng: 'Google', st: '待提交', on: '11-27 21:40' },
  { path: '/products/omron-e3z-d61/', lang: '英文', type: '商品页', prod: ['OMRON', 'E3Z-D61'], eng: 'Google', st: '待提交', on: '11-26 10:12' },
];
const CONFIRM_ROWS = [
  { path: '/products/yaskawa-sgdxw-5r5a40a0002/', lang: '英文', type: '商品页', prod: ['Yaskawa', 'SGDXW-5R5A40A0002'], eng: 'Google', st: '已提交', late: 15, note: '已发现，尚未编入索引', at: '11-16 10:20 · 林熙' },
  { path: '/products/yaskawa-sgdxw-5r5a40a0002/', lang: '英文', type: '商品页', prod: ['Yaskawa', 'SGDXW-5R5A40A0002'], eng: 'Bing', st: '已推送', late: 14, at: '11-17 21:40 · 自动推送' },
  { path: '/ru/products/yaskawa-sgdxw-5r5a40a0002/', lang: '俄文', type: '商品页', prod: ['Yaskawa', 'SGDXW-5R5A40A0002'], eng: 'Yandex', st: '已推送', at: '11-17 21:40 · 自动推送' },
  { path: '/products/siemens-6es7153-1aa03-0xb0/', lang: '英文', type: '商品页', prod: ['Siemens', '6ES7153-1AA03-0XB0'], eng: 'Google', st: '已提交', note: '已抓取，尚未编入索引', at: '11-29 16:05 · 林熙' },
  { path: '/brands/allen-bradley/', lang: '英文', type: '品牌页', prod: null, eng: 'Google', st: '已提交', note: 'Google 还不知道这个网址', at: '11-30 11:48 · 周宁' },
  { path: '/products/allen-bradley-2198-e4020-ers/', lang: '英文', type: '商品页', prod: ['Allen-Bradley', '2198-E4020-ERS'], eng: 'Bing', st: '已推送', at: '11-30 11:40 · 自动推送' },
];

function listPage(T, W, name, view) {
  const H = view === 'submit' ? 940 : 880;
  const { main } = shell(T, W, H, name, [['工作台', 0], ['发品任务', 0], ['收录任务', 1]]);
  const U = more(T); const { tx, box, icon, card, label, hr, field, btn, iconBtn, check } = U;
  const narrow = W < 1400;
  // 页头：标题 + 一项指标（同一行右侧）+ 导入追踪表
  const head = box(main, { width: 'fill_container', layout: 'horizontal', gap: 8, alignItems: 'center' });
  tx(head, '收录任务', { fontSize: 20, fontWeight: 600, fill: solid(T.ink) });
  icon(head, 'info', 16, T.sub);
  const hr2 = box(head, { width: 'fill_container', layout: 'horizontal', justifyContent: 'end', alignItems: 'center', gap: 20 });
  const met = box(hr2, { layout: 'horizontal', gap: 6, alignItems: 'center' });
  tx(met, '今天 Google 已提交', { fontSize: 13, fill: solid(T.sub) }); icon(met, 'info', 12, T.sub);
  tx(met, view === 'submit' ? '12' : '12', { fontSize: 16, fontWeight: 600, fontFamily: NUM, fill: solid(T.ink) });
  btn(hr2, '导入追踪表', 'file-up');

  // 页签 + 搜索区拼成一张卡（ViewTabs 做卡头）
  const fc = card(main, { width: 'fill_container', layout: 'vertical' });
  const tb = box(fc, { width: 'fill_container', height: 48, layout: 'horizontal', alignItems: 'end', gap: 28, padding: [0, 20] });
  const tabs = [['Google 待提交', '151', 'submit'], ['待确认收录', '470', 'confirm'], ['推送失败', '3'], ['超期未收录', '6'], ['已收录', '21'], ['全部', '']];
  for (const [l, n, k] of tabs) {
    const on = k === view;
    const t = box(tb, { height: 'fill_container', layout: 'vertical', justifyContent: 'end' });
    const tt = box(t, { height: 46, layout: 'horizontal', gap: 6, alignItems: 'center' });
    tx(tt, l, { fontWeight: on ? 600 : 400, fill: solid(on ? T.ink : T.sub) });
    if (n) tx(tt, n, { fontFamily: NUM, fontWeight: on ? 600 : 400, fill: solid(on ? P : T.sub) });
    I(t, { type: 'frame', width: 'fill_container', height: 2, fill: solid(on ? P : T.card) });
  }
  hr(fc);
  const fr = box(fc, { width: 'fill_container', layout: 'horizontal', gap: 12, alignItems: 'center', padding: [16, 20] });
  field(fr, narrow ? 240 : 300, '', '链接、型号', { search: 1, ph: 1, help: 1 });
  field(fr, narrow ? 150 : 170, '站点', 'Fouwell', { sel: 1 });
  field(fr, narrow ? 150 : 170, '搜索引擎', view === 'submit' ? 'Google' : '全部', { sel: 1 });
  const bs = box(fr, { width: 'fill_container', layout: 'horizontal', justifyContent: 'end', gap: 8, alignItems: 'center' });
  const mb = box(bs, { layout: 'horizontal', gap: 6, alignItems: 'center', height: 36, padding: [0, 8], cornerRadius: 8 }); icon(mb, 'sliders-horizontal', 18, P); tx(mb, '更多筛选', { fontWeight: 500, fill: solid(P) });
  btn(bs, '重置');
  U.primaryBtn(bs, '查询');

  // 主卡：操作行 + 表格
  const mc = card(main, { width: 'fill_container', height: 'fill_container', layout: 'vertical', clipContent: true });
  const act = box(mc, { width: 'fill_container', height: 56, layout: 'horizontal', alignItems: 'center', gap: 12, padding: [0, 20] });
  if (view === 'submit') {
    const sc = box(act, { layout: 'horizontal', gap: 8, alignItems: 'center', height: 36, padding: [0, 12], cornerRadius: 8, fill: solid(T.soft) });
    tx(sc, '已选 3 条', { fontWeight: 600, fill: solid(P) }); tx(sc, '·', { fill: solid(T.sub) }); tx(sc, '取消选择', { fill: solid(T.sub) });
    const ar = box(act, { width: 'fill_container', layout: 'horizontal', justifyContent: 'end', gap: 8, alignItems: 'center' });
    btn(ar, '复制链接', 'copy');
    U.primaryBtn(ar, '标为已提交', 'check');
    box(ar, { width: 8 });
    btn(ar, '列', 'columns-3');
  } else {
    tx(act, '共 470 条', { fill: solid(T.sub) });
    const ar = box(act, { width: 'fill_container', layout: 'horizontal', justifyContent: 'end', gap: 8, alignItems: 'center' });
    btn(ar, '列', 'columns-3');
  }
  // 列：复选、链接（站点 · 语言 · 页面类型）、商品、搜索引擎、状态（超期天数、最近检查）、提交或推送，宽屏补「上线时间」；操作固定在右
  const cols = [['', 48], ['链接', narrow ? 300 : 330], ['商品', narrow ? 190 : 210], ['搜索引擎', 96], ['状态', narrow ? 196 : 210], [view === 'submit' ? '上线时间' : '提交或推送', 130]];
  const table = box(mc, { width: 'fill_container', layout: 'horizontal' });
  const scroll = box(table, { width: 'fill_container', layout: 'vertical', clipContent: true });
  const fixed = box(table, { width: 136, layout: 'vertical', fill: solid(T.card), effects: [{ type: 'shadow', offsetX: -6, offsetY: 0, blur: 8, spread: -4, color: T.key === 'light' ? 'rgba(145,158,171,0.35)' : 'rgba(0,0,0,0.6)' }] });
  const hdr = box(scroll, { width: 'fill_container', layout: 'horizontal', height: 48, alignItems: 'center', fill: solid(T.head), padding: [0, 0, 0, 20] });
  cols.forEach(([c, w], i) => { const hc = box(hdr, { width: i === 0 ? 28 : w, layout: 'horizontal', gap: 4, alignItems: 'center' }); if (i === 0) check(hc, false); else tx(hc, c, { fontWeight: 500, fill: solid(T.ink) }); if (c === '状态') icon(hc, 'info', 14, T.sub); });
  const fh = box(fixed, { width: 'fill_container', height: 48, layout: 'horizontal', alignItems: 'center', padding: [0, 16], fill: solid(T.head) }); tx(fh, '操作', { fontWeight: 500, fill: solid(T.ink) });
  const ROWH = 64;
  const rows = view === 'submit' ? SUBMIT_ROWS : CONFIRM_ROWS;
  const ST = STATUS(T);
  for (const r of rows) {
    I(scroll, { type: 'frame', width: 'fill_container', height: 1, fill: solid(T.line) });
    I(fixed, { type: 'frame', width: 'fill_container', height: 1, fill: solid(T.line) });
    const rf = r.sel ? T.soft : T.card;
    const row = box(scroll, { width: 'fill_container', layout: 'horizontal', height: ROWH, alignItems: 'center', padding: [0, 0, 0, 20], fill: solid(rf) });
    let c = box(row, { width: 28 }); check(c, !!r.sel);
    c = box(row, { width: cols[1][1], layout: 'vertical', gap: 3 });
    tx(c, r.path, { fontSize: 13, fontFamily: MONO, fill: solid(T.ink) });
    tx(c, `Fouwell · ${r.lang} · ${r.type}`, { fontSize: 12, fill: solid(T.sub) });
    c = box(row, { width: cols[2][1], layout: 'vertical', gap: 3 });
    if (r.prod) { tx(c, r.prod[0], { fontSize: 12, fill: solid(T.sub) }); tx(c, r.prod[1], { fontSize: 13, fontFamily: MONO, fontWeight: 600, fill: solid(T.ink) }); }
    else tx(c, '—', { fill: solid(T.faint) });
    c = box(row, { width: cols[3][1] }); tx(c, r.eng, { fontFamily: NUM, fill: solid(T.body) });
    c = box(row, { width: cols[4][1], layout: 'vertical', gap: 4 });
    const sl = box(c, { layout: 'horizontal', gap: 8, alignItems: 'center' });
    label(sl, r.st, ST[r.st]);
    if (r.late) { const lt = box(sl, { layout: 'horizontal', gap: 4, alignItems: 'center' }); icon(lt, 'clock-alert', 12, T.st.warn[0]); tx(lt, `超期 ${r.late} 天`, { fontSize: 12, fontWeight: 600, fill: solid(T.st.warn[0]) }); }
    if (r.note) tx(c, r.note, { fontSize: 12, fill: solid(T.sub) });
    c = box(row, { width: cols[5][1], layout: 'vertical', gap: 3 });
    if (view === 'submit') tx(c, r.on, { fontSize: 13, fontFamily: NUM, fill: solid(T.body) });
    else { const [t1, t2] = r.at.split(' · '); tx(c, t1, { fontSize: 13, fontFamily: NUM, fill: solid(T.body) }); tx(c, t2, { fontSize: 12, fill: solid(T.sub) }); }
    const fr2 = box(fixed, { width: 'fill_container', height: ROWH, layout: 'horizontal', alignItems: 'center', gap: 8, padding: [0, 12], fill: solid(rf) });
    iconBtn(fr2, 'copy', { bg: rf }); iconBtn(fr2, 'external-link', { bg: rf }); iconBtn(fr2, 'ellipsis', { bg: rf });
  }
  hr(mc);
  const ft = box(mc, { width: 'fill_container', height: 56, layout: 'horizontal', alignItems: 'center', gap: 12, padding: [0, 20] });
  tx(ft, '每页条数', { fill: solid(T.body) });
  const ps = box(ft, { width: 80, height: 36, layout: 'horizontal', alignItems: 'center', padding: [0, 12], cornerRadius: 8, stroke: { thickness: 1, fill: solid(T.field) } }); tx(ps, '50', { width: 'fill_container', fontFamily: NUM, fill: solid(T.body) }); icon(ps, 'chevron-down', 18, T.sub);
  const pr = box(ft, { width: 'fill_container', layout: 'horizontal', justifyContent: 'end', alignItems: 'center', gap: 4 });
  tx(pr, view === 'submit' ? '1-50 共 151 条' : '1-50 共 470 条', { fontFamily: NUM, fill: solid(T.body) });
  box(pr, { width: 16 });
  for (const [ic, dis] of [['chevron-first', 1], ['chevron-left', 1], ['chevron-right', 0], ['chevron-last', 0]]) { const b = box(pr, { width: 36, height: 36, cornerRadius: 18, layout: 'horizontal', justifyContent: 'center', alignItems: 'center' }); icon(b, ic, 20, dis ? T.faint : T.body, false); }
}

// ———— 行操作与权限的几种状态
function rowStates(T, name) {
  const U = more(T); const { tx, box, icon, card, label, menu, tip, iconBtn, btn } = U;
  const root = I(null, { type: 'frame', name, width: 1200, height: 560, layout: 'horizontal', gap: 24, padding: [24, 24], fill: solid(T.page) });
  const col = (t, w) => { const c = card(root, { width: w, height: 'fill_container', layout: 'vertical', gap: 14, padding: [18, 20] }); tx(c, t, { fontSize: 13, fontWeight: 600, fill: solid(T.sub) }); return c; };
  const ST = STATUS(T);
  // ① Google 已提交的行：「更多」菜单
  let c = col('① Google 已提交：更多菜单', 360);
  let r = box(c, { layout: 'horizontal', gap: 8, alignItems: 'center' });
  label(r, '已提交', ST['已提交']); tx(r, '11-29 16:05 · 林熙', { fontSize: 12, fontFamily: NUM, fill: solid(T.sub) });
  r = box(c, { width: 'fill_container', layout: 'horizontal', gap: 8, justifyContent: 'end' });
  iconBtn(r, 'copy'); iconBtn(r, 'external-link'); iconBtn(r, 'ellipsis', { on: 1 });
  menu(c, [['circle-check', '标为已收录'], ['undo-2', '撤销提交', { reason: '回到待提交' }], '-', ['message-square-text', '备注']], 240);
  tx(c, '「打开」图标去 Search Console 的网址检查页；悬停显示「打开 Search Console」', { fontSize: 12, fill: solid(T.faint), width: 'fill_container', textGrowth: 'fixed-width', lineHeight: 1.5 });
  // ② Bing 推送失败：悬停看原因 + 菜单
  c = col('② Bing 推送失败：原因与重新推送', 380);
  const tc = box(c, { layout: 'vertical', gap: 6 });
  tip(tc, 'IndexNow 返回 429（请求太频繁）· 11-30 21:40', 300);
  r = box(tc, { layout: 'horizontal', gap: 8, alignItems: 'center' });
  label(r, '推送失败', ST['推送失败'], 'circle-x');
  r = box(c, { width: 'fill_container', layout: 'horizontal', gap: 8, justifyContent: 'end' });
  iconBtn(r, 'copy'); iconBtn(r, 'external-link'); iconBtn(r, 'ellipsis', { on: 1 });
  menu(c, [['send', '重新推送', { c: T.ink }], ['circle-check', '标为已收录'], '-', ['message-square-text', '备注']], 240);
  // ③ 已收录：撤销；④ 只有查看权限
  c = col('③ 已收录 / ④ 只能看', 'fill_container');
  r = box(c, { layout: 'horizontal', gap: 8, alignItems: 'center' });
  label(r, '已收录', ST['已收录'], 'circle-check'); tx(r, '12-01 09:02 · 自动检查', { fontSize: 12, fontFamily: NUM, fill: solid(T.sub) });
  menu(c, [['undo-2', '撤销收录', { reason: '回到已提交' }], ['message-square-text', '备注']], 240);
  box(c, { width: 'fill_container', height: 1, fill: solid(T.line) });
  tx(c, '只有「收录任务」菜单权限：能复制、能打开检查工具，没有「更多」', { fontSize: 12, fill: solid(T.sub), width: 'fill_container', textGrowth: 'fixed-width', lineHeight: 1.5 });
  r = box(c, { width: 'fill_container', layout: 'horizontal', gap: 8 });
  iconBtn(r, 'copy'); iconBtn(r, 'external-link'); box(r, { width: 32, height: 32 });
  tx(c, '批量操作也一样：没有处理权限时，勾选后只有「复制链接」', { fontSize: 12, fill: solid(T.sub), width: 'fill_container', textGrowth: 'fixed-width', lineHeight: 1.5 });
  r = box(c, { layout: 'horizontal', gap: 8 }); btn(r, '复制链接', 'copy');
}

// ———— 站点详情：左栏「收录跟踪」设置，右栏「收录」卡片
function sitePage(T, name, err) {
  const U = more(T); const { tx, box, icon, card, label, hr, sw, field, btn, outlineBtn } = U;
  const root = I(null, { type: 'frame', name, width: 1200, height: 640, layout: 'vertical', gap: 16, padding: [24, 24], fill: solid(T.page) });
  const h = box(root, { width: 'fill_container', layout: 'vertical', gap: 4 });
  tx(h, 'Fouwell', { fontSize: 20, fontWeight: 600, fill: solid(T.ink) });
  tx(h, 'https://fouwell.com', { fontSize: 13, fontFamily: NUM, fill: solid(T.sub) });
  const cols = box(root, { width: 'fill_container', layout: 'horizontal', gap: 16, alignItems: 'start' });
  // 左栏
  const L = card(cols, { width: 'fill_container', layout: 'vertical', gap: 14, padding: [20, 24] });
  const lh = box(L, { width: 'fill_container', layout: 'horizontal', gap: 8, alignItems: 'center' });
  tx(lh, '收录跟踪', { fontSize: 18, fontWeight: 500, fill: solid(T.ink) }); icon(lh, 'info', 14, T.sub);
  const th = box(L, { width: 'fill_container', layout: 'horizontal', gap: 16, padding: [8, 12], cornerRadius: 6, fill: solid(T.head) });
  for (const [t, w] of [['搜索引擎', 90], ['跟踪', 48], ['链接语言', 150], ['提交方式', 'fill_container']]) tx(th, t, { fontSize: 13, fontWeight: 500, fill: solid(T.sub), width: w });
  const chips = (p, ls) => { const b = box(p, { width: 150, height: 36, layout: 'horizontal', gap: 4, alignItems: 'center', padding: [0, 6], cornerRadius: 8, stroke: { thickness: 1, fill: solid(T.field) } }); for (const l of ls) { const ch = box(b, { layout: 'horizontal', gap: 4, alignItems: 'center', height: 24, padding: [0, 6], cornerRadius: 4, fill: solid(T.st.neu[1]) }); tx(ch, l, { fontSize: 12, fill: solid(T.body) }); icon(ch, 'x', 12, T.sub); } return b; };
  const eng = (n, ls, fn) => {
    const r = box(L, { width: 'fill_container', layout: 'horizontal', gap: 16, alignItems: 'start', padding: [4, 12] });
    const nb = box(r, { width: 90, height: 36, layout: 'horizontal', alignItems: 'center' }); tx(nb, n, { fontFamily: NUM, fontWeight: 600, fill: solid(T.ink) });
    const sb = box(r, { width: 48, height: 36, layout: 'horizontal', alignItems: 'center' }); sw(sb, true);
    chips(r, ls);
    const o = box(r, { width: 'fill_container', layout: 'vertical', gap: 8 });
    fn(o);
    hr(L);
  };
  eng('Google', ['英文'], (o) => {
    tx(o, '人工在 Search Console 提交', { fill: solid(T.body), height: 36 });
    const g = box(o, { width: 'fill_container', layout: 'vertical', gap: 6 });
    tx(g, 'Search Console 资源', { fontSize: 13, fontWeight: 500, fill: solid(T.body) });
    field(g, 'fill_container', '', 'sc-domain:fouwell.com', { mono: 1 });
    const g2 = box(o, { width: 'fill_container', layout: 'vertical', gap: 6 });
    const gl = box(g2, { layout: 'horizontal', gap: 4, alignItems: 'center' }); tx(gl, '服务账号密钥（选填，用于每天自动查收录）', { fontSize: 13, fontWeight: 500, fill: solid(T.body) }); icon(gl, 'info', 14, T.sub);
    const f = field(g2, 'fill_container', '', '留空表示不改', { ph: 1 });
    const ok = box(f, { layout: 'horizontal', gap: 4, alignItems: 'center', padding: [2, 8], cornerRadius: 4, fill: solid(T.st.ok[1]) }); icon(ok, 'lock', 12, T.st.ok[0]); tx(ok, '已配置 · erp-index@fouwell-erp…', { fontSize: 12, fill: solid(T.st.ok[0]) });
  });
  eng('Bing', ['英文'], (o) => { tx(o, '发布时用 IndexNow 自动推送', { fill: solid(T.body), height: 36 }); });
  eng('Yandex', ['俄文'], (o) => { tx(o, '发布时用 IndexNow 自动推送', { fill: solid(T.body), height: 36 }); });
  tx(L, '改设置只影响以后发布的链接，已有记录不变', { fontSize: 12, fill: solid(T.sub) });

  // 右栏
  const R = card(cols, { width: 380, layout: 'vertical', gap: 14, padding: [20, 20] });
  const rh = box(R, { width: 'fill_container', layout: 'horizontal', gap: 8, alignItems: 'center' });
  tx(rh, '收录', { fontSize: 18, fontWeight: 500, fill: solid(T.ink) });
  const rl = box(rh, { width: 'fill_container', layout: 'horizontal', justifyContent: 'end' }); const go = box(rl, { layout: 'horizontal', gap: 4, alignItems: 'center' }); tx(go, '去收录任务', { fontSize: 13, fontWeight: 500, fill: solid(P) }); icon(go, 'arrow-right', 14, P);
  const tb = box(R, { width: 'fill_container', layout: 'vertical', cornerRadius: 8, fill: solid(T.tonal), padding: [6, 12] });
  const trow = (cells, head) => { const r = box(tb, { width: 'fill_container', layout: 'horizontal', height: 34, alignItems: 'center' }); cells.forEach((v, i) => { const w = i === 0 ? 'fill_container' : 64; const cc = box(r, { width: w, layout: 'horizontal', justifyContent: i === 0 ? 'start' : 'end' }); tx(cc, v, { fontSize: head ? 12 : 14, fontFamily: NUM, fontWeight: head ? 500 : (i === 0 ? 500 : 600), fill: solid(head ? T.sub : (i === 3 && v !== '0' ? T.st.warn[0] : T.ink)) }); }); };
  trow(['', '已收录', '未收录', '超期'], 1);
  trow(['Google', '21', '193', '4']);
  trow(['Bing', '0', '214', '2']);
  trow(['Yandex', '0', '214', '0']);
  const ac = box(R, { width: 'fill_container', layout: 'vertical', gap: 4 });
  tx(ac, 'Google 自动查收录', { fontSize: 13, fontWeight: 500, fill: solid(T.body) });
  if (err) {
    const e = box(ac, { width: 'fill_container', layout: 'horizontal', gap: 6, alignItems: 'start' });
    icon(e, 'circle-x', 14, T.st.err[0]);
    tx(e, '今天 09:00 停止：服务账号没有 sc-domain:fouwell.com 的权限。到 Search Console 把它加为这个资源的用户', { fontSize: 13, fill: solid(T.st.err[0]), width: 'fill_container', textGrowth: 'fixed-width', lineHeight: 1.5 });
  } else {
    tx(ac, '今天 09:00 查了 200 条，新收录 3 条', { fontSize: 13, fill: solid(T.sub) });
  }
  hr(R);
  const bb = box(R, { width: 'fill_container', layout: 'horizontal', gap: 8 });
  btn(bb, '导入追踪表', 'file-up', { h: 32, fs: 13 }); btn(bb, '补生成收录记录', 'list-restart', { h: 32, fs: 13 });
  tx(R, '补生成：按站点地图给还没有记录的链接生成，已有的不动', { fontSize: 12, fill: solid(T.faint), width: 'fill_container', textGrowth: 'fixed-width', lineHeight: 1.5 });
}

// ———— 导入追踪表弹窗：a 选择文件；b 预览
function importModal(T, name, step) {
  const U = more(T); const { tx, box, icon, label, field, btn } = U;
  const root = I(null, { type: 'frame', name, width: 840, height: step === 'pick' ? 520 : 720, layout: 'vertical', alignItems: 'center', justifyContent: 'center', fill: solid(SCRIM[T.key]) });
  const { b, f } = U.modal(root, '导入追踪表', 640, 'llm-wiki 的 GSC、Bing、Yandex 索引追踪表（Markdown）');
  const row = box(b, { width: 'fill_container', layout: 'horizontal', gap: 12 });
  const g1 = box(row, { width: 200, layout: 'vertical', gap: 6 }); tx(g1, '搜索引擎', { fontSize: 13, fontWeight: 500, fill: solid(T.body) }); field(g1, 'fill_container', '', 'Google', { sel: 1 });
  const g2 = box(row, { width: 'fill_container', layout: 'vertical', gap: 6 }); tx(g2, '站点', { fontSize: 13, fontWeight: 500, fill: solid(T.body) }); field(g2, 'fill_container', '', 'Fouwell', { sel: 1 });
  if (step === 'pick') {
    const d = box(b, { width: 'fill_container', height: 150, layout: 'vertical', gap: 8, alignItems: 'center', justifyContent: 'center', cornerRadius: 8, fill: solid(T.tonal), stroke: { thickness: 1, dashPattern: [5, 4], fill: solid(T.field) } });
    icon(d, 'file-up', 28, T.sub, false);
    tx(d, '拖入或点击选择 .md 文件', { fill: solid(T.ink) });
    tx(d, '按列名识别 URL、类型、提交状态或收录确认状态、日期、备注', { fontSize: 12, fill: solid(T.sub) });
    const fs = box(f, { width: 'fill_container' }); tx(fs, '可以重复导入；已收录的不会改回未收录', { fontSize: 12, fill: solid(T.sub) });
    btn(f, '取消'); U.disabledBtn(f, '预览');
    return;
  }
  const fl = box(b, { width: 'fill_container', layout: 'horizontal', gap: 8, alignItems: 'center', padding: [10, 12], cornerRadius: 8, fill: solid(T.tonal) });
  icon(fl, 'file-text', 16, T.sub); tx(fl, 'GSC索引提交追踪表.md', { fill: solid(T.ink) }); tx(fl, '214 行', { fontSize: 12, fontFamily: NUM, fill: solid(T.sub) });
  const fr = box(fl, { width: 'fill_container', layout: 'horizontal', justifyContent: 'end' }); tx(fr, '重新选择', { fontSize: 13, fontWeight: 500, fill: solid(P) });
  // 汇总：算式（更新 + 新建 + 不变 + 跳过 = 表里的行）
  const sm = box(b, { width: 'fill_container', layout: 'horizontal', gap: 0, cornerRadius: 8, stroke: { thickness: 1, fill: solid(T.line) } });
  const cell = (k, v, sub, c, last) => { const cc = box(sm, { width: 'fill_container', layout: 'vertical', gap: 2, padding: [10, 14] }); tx(cc, k, { fontSize: 12, fill: solid(T.sub) }); tx(cc, v, { fontSize: 18, fontWeight: 600, fontFamily: NUM, fill: solid(c || T.ink) }); if (sub) tx(cc, sub, { fontSize: 12, fill: solid(T.sub) }); if (!last) I(sm, { type: 'frame', width: 1, height: 'fill_container', fill: solid(T.line) }); };
  cell('更新', '63', '已提交 42 · 已收录 21');
  cell('新建', '0', '没有记录的链接');
  cell('不变', '149', '未提交，已是待提交');
  cell('跳过', '2', '见下方', T.st.warn[0], 1);
  tx(b, '跳过的行', { fontSize: 13, fontWeight: 600, fill: solid(T.ink) });
  const lst = box(b, { width: 'fill_container', layout: 'vertical', cornerRadius: 8, stroke: { thickness: 1, fill: solid(T.line) } });
  const sk = (n, u, why, last) => { const r = box(lst, { width: 'fill_container', layout: 'horizontal', gap: 12, alignItems: 'center', padding: [10, 12] }); tx(r, n, { fontSize: 12, fontFamily: NUM, fill: solid(T.faint), width: 44 }); tx(r, u, { fontSize: 13, fontFamily: MONO, fill: solid(T.ink), width: 'fill_container' }); label(r, why, T.st.warn); if (!last) box(lst, { width: 'fill_container', height: 1, fill: solid(T.line) }); };
  sk('第 37 行', 'https://fouwell-drives.com/products/abb-acs580/', '不是这个站点的网址');
  sk('第 118 行', 'https://fouwell.com/brands/keyence/', '状态「待定」对应不上', 1);
  const fs = box(f, { width: 'fill_container' }); tx(fs, '已收录的不会改回未收录', { fontSize: 12, fill: solid(T.sub) });
  btn(f, '取消'); U.primaryBtn(f, '导入 63 条');
}

// ———— 发品详情 → 独立站：上线链接一节带收录情况
function listingLinks(T, name) {
  const U = more(T); const { tx, box, icon, card, label, hr } = U;
  const root = I(null, { type: 'frame', name, width: 760, height: 'fit_content', layout: 'vertical', padding: [24, 24], fill: solid(T.page) });
  const c = card(root, { width: 'fill_container', layout: 'vertical', gap: 12, padding: [20, 24] });
  const h = box(c, { width: 'fill_container', layout: 'horizontal', alignItems: 'center' });
  tx(h, '上线链接', { fontSize: 16, fontWeight: 600, fill: solid(T.ink) });
  const go = box(h, { width: 'fill_container', layout: 'horizontal', justifyContent: 'end' }); const g = box(go, { layout: 'horizontal', gap: 4, alignItems: 'center' }); tx(g, '在收录任务里查看', { fontSize: 13, fontWeight: 500, fill: solid(P) }); icon(g, 'arrow-right', 14, P);
  const ST = STATUS(T);
  const link = (lang, url, engs, last) => {
    const r = box(c, { width: 'fill_container', layout: 'vertical', gap: 8 });
    const t = box(r, { width: 'fill_container', layout: 'horizontal', gap: 10, alignItems: 'center' });
    tx(t, lang, { fontSize: 13, fill: solid(T.sub), width: 40 });
    tx(t, url, { fontSize: 13, fontFamily: MONO, fill: solid(T.ink) }); icon(t, 'external-link', 14, T.sub);
    const e = box(r, { layout: 'horizontal', gap: 16, alignItems: 'center', padding: [0, 0, 0, 50] });
    for (const [n, s, extra] of engs) { const x = box(e, { layout: 'horizontal', gap: 6, alignItems: 'center' }); tx(x, n, { fontSize: 13, fontFamily: NUM, fill: solid(T.body) }); label(x, s, ST[s]); if (extra) tx(x, extra, { fontSize: 12, fontWeight: 600, fill: solid(T.st.warn[0]) }); }
    if (!last) hr(c);
  };
  link('英文', 'https://fouwell.com/products/yaskawa-sgdxw-5r5a40a0002/', [['Google', '已提交', '超期 15 天'], ['Bing', '已推送']]);
  link('俄文', 'https://fouwell.com/ru/products/yaskawa-sgdxw-5r5a40a0002/', [['Yandex', '已收录']], 1);
}


listPage(LIGHT, 1440, 'R1  收录任务 · Google 待提交 · 浅色 · 1440', 'submit');
listPage(DARK, 1440, 'R2  收录任务 · Google 待提交 · 深色 · 1440', 'submit');
listPage(LIGHT, 1366, 'R3  收录任务 · 待确认收录 · 浅色 · 1366', 'confirm');
rowStates(LIGHT, 'R4  行操作与权限 · 浅色');
sitePage(LIGHT, 'R5  站点管理 · 收录设置 · 浅色');
sitePage(DARK, 'R5d 站点管理 · 收录设置 · 自动查询出错 · 深色', true);
importModal(LIGHT, 'R6a 导入追踪表 · 选择文件 · 浅色', 'pick');
importModal(LIGHT, 'R6  导入追踪表 · 预览 · 浅色', 'preview');
listingLinks(LIGHT, 'R7  发品详情 · 上线链接收录情况 · 浅色');
