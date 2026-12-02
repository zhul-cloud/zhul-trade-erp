// 视频进入发品原型（变更 listing-video-entry）。令牌、kit、ui 与 08-一句话规格补写/生成脚本 相同，改那边时同步这里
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

// 引擎状态：待提交 中性；已提交 / 已推送 信息；推送失败 错误；已收录 成功；超期是提醒，用警告色文字

// ———— 外壳：侧栏 + 顶栏（照 界面改造/销售订单列表.js）
function shell(T, W, H, name, tabs) {
  const U = more(T); const { tx, box, icon, card } = U;
  const root = I(null, { type: 'frame', name, width: W, height: H, layout: 'horizontal', gap: 16, padding: [16, 16, 16, 16], fill: solid(T.page), clipContent: true });
  const side = card(root, { width: 244, height: 'fill_container', layout: 'vertical', gap: 2, padding: [16, 14] });
  const brand = box(side, { layout: 'horizontal', gap: 10, alignItems: 'center', padding: [0, 6, 14, 6] });
  const logo = box(brand, { width: 30, height: 30, cornerRadius: 8, fill: solid(P), layout: 'horizontal', justifyContent: 'center', alignItems: 'center' });
  tx(logo, '烛', { fontSize: 15, fontWeight: 700, fill: solid('#FFFFFF') });
  tx(brand, '烛龙ERP', { fontSize: 20, fontWeight: 700, fill: solid(P) });
  const nav = [['layout-dashboard', '工作台', 'top'], ['megaphone', '运营管理', 'open'], ['', '商品候选'], ['', '资料任务'], ['', '营销任务'], ['', '视频任务'], ['', '发品任务', 'on'], ['', '收录任务'], ['', '素材管理'], ['', '站点管理'], ['briefcase', '销售管理', 'grp'], ['shopping-cart', '采购管理', 'grp'], ['package', '商品管理', 'grp']];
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


// ———— 本原型的状态色：资料待补是「还没到发布这一步」，用中性灰；待发布、内容有更新为警告色；已发布成功色；待确认上线信息色；已取消中性
const LS = (T) => ({ 资料待补: T.st.neu, 待发布: T.st.warn, 发布中: T.st.info, 已上线待确认: T.st.info, 待确认上线: T.st.info, 已发布: T.st.ok, 已取消: T.st.neu, 内容有更新: T.st.warn });
// 发品方式两类无好坏之分：主题色深浅（实拍发品深、型号发品浅）
function matTag(U, T, p, full) {
  const { box, tx, icon } = U;
  const b = box(p, { layout: 'horizontal', gap: 4, alignItems: 'center', padding: [3, 8], cornerRadius: 4, fill: solid(full ? P : T.soft) });
  icon(b, full ? 'camera' : 'file-text', 12, full ? '#FFFFFF' : '#B8740F');
  tx(b, full ? '实拍发品' : '型号发品', { fontSize: 12, fontWeight: 500, fill: solid(full ? '#FFFFFF' : '#B8740F') });
  return b;
}

// ———— 发品任务列表
const ROWS = [
  { b: 'Siemens', m: '6ES7214-1AG40-0XB0', n: 'CPU 1214C DC/DC/DC', cat: 'PLC 与控制器', st: '资料待补', full: 1, pl: [['阿里', '资料待补'], ['中制', '资料待补'], ['独立站 · Fouwell', '资料待补'], ['社媒', '资料待补']], c: ['11-30 16:20', '系统'], u: ['11-30 16:20', '系统'] },
  { b: 'OMRON', m: 'E3Z-D61', n: '光电传感器 漫反射型', cat: '传感器', st: '资料待补', full: 1, pl: [['阿里', '已发布'], ['中制', '资料待补'], ['独立站 · Fouwell', '资料待补'], ['社媒', '资料待补']], c: ['11-08 11:20', '李娜'], u: ['11-30 15:02', '系统'] },
  { b: 'Yaskawa', m: 'SGD7S-2R8A00A', n: 'Σ-7 伺服驱动器 400W', cat: '伺服驱动器', st: '待发布', full: 1, pl: [['阿里', '待发布'], ['中制', '待发布'], ['独立站 · Fouwell', '待发布'], ['社媒', '资料待补']], c: ['11-26 14:02', '系统'], u: ['11-29 10:40', '林熙'] },
  { b: 'Schneider Electric', m: 'ATV320U15N4B', n: 'Altivar 320 变频器 1.5kW', cat: '变频器', st: '待发布', full: 0, pl: [['阿里', '已发布'], ['独立站 · Fouwell', '待发布']], c: ['11-20 10:05', '李娜'], u: ['11-26 18:20', '李娜'] },
  { b: 'ABB', m: 'S202-C63', n: 'S200 系列微型断路器 2P C63', cat: '断路器', st: '已发布', full: 0, pl: [['阿里', '已发布'], ['独立站 · Fouwell', '已发布']], c: ['11-12 09:44', '王磊'], u: ['11-25 06:00', '系统'] },
];
const ROWS_NEED = [
  ROWS[0], ROWS[1],
  { b: 'Delta', m: 'DOP-107EG', n: '7 寸人机界面 以太网', cat: '人机界面', st: '资料待补', full: 1, pl: [['阿里', '资料待补'], ['中制', '资料待补'], ['独立站 · Fouwell', '资料待补'], ['社媒', '资料待补']], c: ['11-29 21:48', '系统'], u: ['11-29 21:48', '系统'] },
  { b: 'Mitsubishi', m: 'MR-J4-20A', n: '伺服放大器 200W', cat: '伺服驱动器', st: '资料待补', full: 1, pl: [['阿里', '已发布'], ['独立站 · Fouwell', '资料待补']], c: ['11-19 15:31', '王磊'], u: ['11-28 17:12', '系统'] },
];

function listPage(T, W, name, view) {
  const rows = view === 'need' ? ROWS_NEED : ROWS;
  const H = view === 'need' ? 860 : 920;
  const { main } = shell(T, W, H, name, [['工作台', 0], ['视频任务', 0], ['发品任务', 1]]);
  const U = more(T); const { tx, box, icon, card, label, hr, field, btn, iconBtn, check } = U;
  const ST = LS(T);
  const head = box(main, { width: 'fill_container', layout: 'horizontal', gap: 8, alignItems: 'center' });
  tx(head, '发品任务', { fontSize: 20, fontWeight: 600, fill: solid(T.ink) });
  icon(head, 'info', 16, T.sub);
  // 搜索区：关键词、状态、素材；品牌、品类收进更多筛选
  const fc = card(main, { width: 'fill_container', layout: 'horizontal', gap: 12, alignItems: 'center', padding: [16, 20] });
  field(fc, 300, '', '型号、名称', { search: 1, ph: 1 });
  field(fc, 200, '状态', view === 'need' ? '资料待补 · 18' : '全部 · 412', { sel: 1 });
  field(fc, 180, '发品方式', view === 'need' ? '实拍发品' : '全部', { sel: 1 });
  const bs = box(fc, { width: 'fill_container', layout: 'horizontal', justifyContent: 'end', gap: 8, alignItems: 'center' });
  const mb = box(bs, { layout: 'horizontal', gap: 6, alignItems: 'center', height: 36, padding: [0, 8], cornerRadius: 8 }); icon(mb, 'sliders-horizontal', 18, P); tx(mb, '更多筛选', { fontWeight: 500, fill: solid(P) });
  btn(bs, '重置');
  U.primaryBtn(bs, '查询');

  const mc = card(main, { width: 'fill_container', height: 'fill_container', layout: 'vertical', clipContent: true });
  const act = box(mc, { width: 'fill_container', height: 56, layout: 'horizontal', alignItems: 'center', gap: 12, padding: [0, 20] });
  tx(act, view === 'need' ? '共 18 条' : '共 412 条', { fill: solid(T.sub) });
  const ar = box(act, { width: 'fill_container', layout: 'horizontal', justifyContent: 'end', gap: 8, alignItems: 'center' });
  btn(ar, '列', 'columns-3');
  const cols = [['', 48], ['商品', 280], ['品类', 120], ['状态', 110], ['发品方式', 110], ['各平台', 'fill']];
  const table = box(mc, { width: 'fill_container', layout: 'horizontal' });
  const scroll = box(table, { width: 'fill_container', layout: 'vertical', clipContent: true });
  const fixed = box(table, { width: 80, layout: 'vertical', fill: solid(T.card), effects: [{ type: 'shadow', offsetX: -6, offsetY: 0, blur: 8, spread: -4, color: T.key === 'light' ? 'rgba(145,158,171,0.35)' : 'rgba(0,0,0,0.6)' }] });
  const hdr = box(scroll, { width: 'fill_container', layout: 'horizontal', height: 48, alignItems: 'center', fill: solid(T.head), padding: [0, 0, 0, 20] });
  cols.forEach(([c, w], i) => { const hc = box(hdr, { width: i === 0 ? 28 : (w === 'fill' ? 'fill_container' : w), layout: 'horizontal', gap: 4, alignItems: 'center' }); if (i === 0) check(hc, false); else tx(hc, c, { fontWeight: 500, fill: solid(T.ink) }); if (c === '发品方式') icon(hc, 'info', 14, T.sub); });
  const fh = box(fixed, { width: 'fill_container', height: 48, layout: 'horizontal', alignItems: 'center', padding: [0, 16], fill: solid(T.head) }); tx(fh, '操作', { fontWeight: 500, fill: solid(T.ink) });
  const ROWH = 92;
  for (const r of rows) {
    I(scroll, { type: 'frame', width: 'fill_container', height: 1, fill: solid(T.line) });
    I(fixed, { type: 'frame', width: 'fill_container', height: 1, fill: solid(T.line) });
    const row = box(scroll, { width: 'fill_container', layout: 'horizontal', height: ROWH, alignItems: 'center', padding: [0, 16, 0, 20], fill: solid(T.card) });
    let c = box(row, { width: 28 }); check(c, false);
    c = box(row, { width: cols[1][1], layout: 'vertical', gap: 3, padding: [0, 16, 0, 0] });
    const t1 = box(c, { layout: 'horizontal', gap: 4 });
    tx(t1, r.b + ' ·', { fontWeight: 600, fill: solid(T.ink) }); tx(t1, r.m, { fontWeight: 600, fill: solid(T.ink) });
    tx(c, r.n, { fontSize: 12, fill: solid(T.sub) });
    c = box(row, { width: cols[2][1] }); tx(c, r.cat, { fill: solid(T.body) });
    c = box(row, { width: cols[3][1] }); label(c, r.st, ST[r.st]);
    c = box(row, { width: cols[4][1] }); matTag(U, T, c, r.full);
    c = box(row, { width: 'fill_container', layout: 'horizontal', gap: 6, alignItems: 'center' });
    // 平台标签两个一行
    const lines = [r.pl.slice(0, 2), r.pl.slice(2)].filter((x) => x.length);
    const col = box(c, { layout: 'vertical', gap: 6 });
    for (const ln of lines) { const l = box(col, { layout: 'horizontal', gap: 6 }); for (const [p, s] of ln) label(l, p + ' ' + s, ST[s]); }
    const fr2 = box(fixed, { width: 'fill_container', height: ROWH, layout: 'horizontal', alignItems: 'center', justifyContent: 'center', fill: solid(T.card) });
    iconBtn(fr2, 'eye', { bg: T.card });
  }
  hr(mc);
  const ft = box(mc, { width: 'fill_container', height: 56, layout: 'horizontal', alignItems: 'center', gap: 12, padding: [0, 20] });
  tx(ft, '每页条数', { fill: solid(T.body) });
  const ps = box(ft, { width: 80, height: 36, layout: 'horizontal', alignItems: 'center', padding: [0, 12], cornerRadius: 8, stroke: { thickness: 1, fill: solid(T.field) } }); tx(ps, '20', { width: 'fill_container', fontFamily: NUM, fill: solid(T.body) }); icon(ps, 'chevron-down', 18, T.sub);
  const pr = box(ft, { width: 'fill_container', layout: 'horizontal', justifyContent: 'end', alignItems: 'center', gap: 4 });
  tx(pr, view === 'need' ? '1-18 共 18 条' : '1-20 共 412 条', { fontFamily: NUM, fill: solid(T.body) });
  box(pr, { width: 16 });
  for (const [ic, dis] of [['chevron-first', 1], ['chevron-left', 1], ['chevron-right', view === 'need' ? 1 : 0], ['chevron-last', view === 'need' ? 1 : 0]]) { const b = box(pr, { width: 36, height: 36, cornerRadius: 18, layout: 'horizontal', justifyContent: 'center', alignItems: 'center' }); icon(b, ic, 20, dis ? T.faint : T.body, false); }
}

// ———— 「资料待补」卡：缺少的项 + 操作。state：start（可发起）/ queued（排队中）/ done（待确认写入）/ noperm（没有营销权限）
function needCard(U, T, p, state) {
  const { tx, box, icon, label, hr, btn } = U;
  const c = box(p, { width: 'fill_container', layout: 'vertical', gap: 14, padding: [16, 20], cornerRadius: 10, fill: solid(T.tonal) });
  const h = box(c, { width: 'fill_container', layout: 'horizontal', gap: 8, alignItems: 'center' });
  icon(h, 'list-checks', 18, T.ink);
  tx(h, state === 'written' ? '还缺 1 项，核对后自动转为「待发布」' : '还缺 2 项，补齐后自动转为「待发布」', { fontSize: 16, fontWeight: 600, fill: solid(T.ink) });
  const item = (ok, title, sub, right) => {
    const r = box(c, { width: 'fill_container', layout: 'horizontal', gap: 12, alignItems: 'center' });
    icon(r, ok ? 'circle-check' : 'circle-dashed', 18, ok ? T.st.ok[0] : T.faint);
    const t = box(r, { width: 'fill_container', layout: 'vertical', gap: 2 });
    tx(t, title, { fontWeight: 500, fill: solid(ok ? T.sub : T.ink) });
    if (sub) tx(t, sub, { fontSize: 12, fill: solid(T.sub) });
    const rr = box(r, { layout: 'horizontal', gap: 8, alignItems: 'center' });
    if (right) right(rr);
    return r;
  };
  const doneWrite = state === 'written';
  const sub = { start: '英文、俄文都未写入', queued: 'AI 生成中 · 排队第 2 位，可以先离开页面', done: 'AI 已生成，确认后写入', written: '英文、俄文已写入 · 12-02 10:31 林熙确认', noperm: '英文、俄文都未写入' }[state];
  item(doneWrite, '独立站营销内容', sub, (rr) => {
    if (state === 'start') U.primaryBtn(rr, 'AI 生成资料与营销内容', 'sparkles');
    if (state === 'queued') U.disabledBtn(rr, '生成中…');
    if (state === 'done') U.primaryBtn(rr, '查看并确认写入', 'file-check');
  });
  item(false, '商品资料核对', '资料待核', (rr) => btn(rr, '去核对资料', 'arrow-up-right', { fs: 13, h: 32 }));
  if (state === 'start') tx(c, 'AI 一次生成资料和各平台营销内容，确认后才写入', { fontSize: 12, fill: solid(T.sub) });
  if (state === 'noperm') tx(c, '发起 AI 生成需要营销任务的维护权限，可请有权限的同事处理。', { fontSize: 12, fill: solid(T.sub) });
  return c;
}

// ———— 发品详情：独立站 · 资料待补
function detailPage(T, name) {
  const { main } = shell(T, 1440, 1000, name, [['工作台', 0], ['发品任务', 0], ['6ES7214-1AG40-0XB0', 1]]);
  const U = more(T); const { tx, box, icon, card, label, hr, btn } = U;
  const ST = LS(T);
  const bk = box(main, { layout: 'horizontal', gap: 6, alignItems: 'center', height: 28, padding: [0, 10], cornerRadius: 14, fill: solid(T.soft) }); icon(bk, 'arrow-left', 14, P); tx(bk, '返回 发品任务', { fontSize: 13, fontWeight: 500, fill: solid(P) });
  const hd = box(main, { width: 'fill_container', layout: 'vertical', gap: 6 });
  const t = box(hd, { width: 'fill_container', layout: 'horizontal', gap: 8, alignItems: 'center' });
  tx(t, 'Siemens · 6ES7214-1AG40-0XB0', { fontSize: 20, fontWeight: 600, fill: solid(T.ink) });
  icon(t, 'info', 14, T.sub);
  label(t, '资料待补', ST['资料待补']); matTag(U, T, t, 1);
  const tr = box(t, { width: 'fill_container', layout: 'horizontal', justifyContent: 'end' }); tx(tr, '去营销任务', { fontWeight: 500, fill: solid(P) });
  tx(hd, 'CPU 1214C DC/DC/DC · PLC 与控制器', { fontSize: 13, fill: solid(T.sub) });
  const tabs = card(main, { width: 'fill_container', height: 48, layout: 'horizontal', alignItems: 'end', gap: 32, padding: [0, 20] });
  for (const [l, on] of [['阿里国际站 · 资料待补', 0], ['中国制造网 · 资料待补', 0], ['独立站 · Fouwell · 资料待补', 1], ['社媒 · 资料待补', 0]]) {
    const tt = box(tabs, { height: 'fill_container', layout: 'vertical', justifyContent: 'end' });
    const a = box(tt, { height: 46, layout: 'horizontal', alignItems: 'center' }); tx(a, l, { fontWeight: on ? 600 : 400, fill: solid(on ? P : T.body) });
    I(tt, { type: 'frame', width: 'fill_container', height: 2, fill: solid(on ? P : T.card) });
  }
  const pc = card(main, { width: 'fill_container', layout: 'vertical', gap: 20, padding: [20, 24] });
  const ph = box(pc, { width: 'fill_container', layout: 'horizontal', gap: 8, alignItems: 'center' });
  tx(ph, '独立站 · Fouwell', { fontSize: 18, fontWeight: 600, fill: solid(T.ink) });
  label(ph, '资料待补', ST['资料待补']);
  const pr = box(ph, { width: 'fill_container', layout: 'horizontal', justifyContent: 'end', gap: 10, alignItems: 'center' });
  tx(pr, '资料待补，补齐后才能发布', { fontSize: 12, fill: solid(T.sub) });
  const d = box(pr, { layout: 'horizontal', gap: 6, alignItems: 'center', height: 36, padding: [0, 16], cornerRadius: 8, fill: solid(T.navOn) }); icon(d, 'eye', 16, T.faint); tx(d, '发布预览', { fontWeight: 500, fill: solid(T.faint) });
  needCard(U, T, pc, 'start');
  // 发品素材：视频任务通过后的实拍图与视频
  const ms = box(pc, { width: 'fill_container', layout: 'vertical', gap: 12 });
  const mh = box(ms, { width: 'fill_container', layout: 'horizontal', gap: 8, alignItems: 'center' });
  icon(mh, 'image', 16, T.ink); tx(mh, '发品素材', { fontSize: 16, fontWeight: 600, fill: solid(T.ink) });
  tx(mh, '实拍图 6 · 视频 2', { fontSize: 13, fill: solid(T.sub) });
  const mr = box(mh, { width: 'fill_container', layout: 'horizontal', justifyContent: 'end' }); btn(mr, '全部下载', 'download', { fs: 13, h: 32 });
  const g = box(ms, { width: 'fill_container', layout: 'horizontal', gap: 10, alignItems: 'end' });
  const ics = ['cpu', 'cpu', 'scan', 'tag', 'box', 'cable'];
  ics.forEach((ic, i) => { const th = box(g, { width: 96, height: 96, cornerRadius: 8, layout: 'vertical', justifyContent: 'center', alignItems: 'center', fill: solid(T.key === 'light' ? '#E9EDF1' : '#2A2F35') }); icon(th, ic, 28, T.sub, false); });
  const v1 = box(g, { width: 170, height: 96, cornerRadius: 8, layout: 'vertical', justifyContent: 'center', alignItems: 'center', fill: solid(T.key === 'light' ? '#DDE3EA' : '#2A2F35') }); icon(v1, 'play', 28, T.body, false);
  const v2 = box(g, { width: 54, height: 96, cornerRadius: 8, layout: 'vertical', justifyContent: 'center', alignItems: 'center', fill: solid(T.key === 'light' ? '#DDE3EA' : '#2A2F35') }); icon(v2, 'play', 20, T.body, false);
  tx(ms, '来自视频任务（11-30 通过），素材库「用于发品」，第一张为主图', { fontSize: 12, fill: solid(T.sub) });
  // 页面内容：还没写，显示占位
  const pg = box(pc, { width: 'fill_container', layout: 'vertical', gap: 10 });
  const pgh = box(pg, { width: 'fill_container', layout: 'horizontal', gap: 8, alignItems: 'center' });
  icon(pgh, 'file-text', 16, T.ink); tx(pgh, '页面内容', { fontSize: 16, fontWeight: 600, fill: solid(T.ink) });
  const pgr = box(pgh, { width: 'fill_container', layout: 'horizontal', justifyContent: 'end' }); U.langSwitch(pgr, 'en');
  const empty = box(pg, { width: 'fill_container', height: 72, layout: 'horizontal', justifyContent: 'center', alignItems: 'center', gap: 8, cornerRadius: 8, stroke: { thickness: 1, fill: solid(T.line), dashPattern: [4, 4] } });
  icon(empty, 'file-question', 16, T.faint); tx(empty, '英文营销内容还没写入，写入后在这里预览', { fill: solid(T.sub) });
}

// ———— 资料待补卡的几种状态
function needStates(T, name) {
  const U = more(T); const { tx, box, card } = U;
  const root = I(null, { type: 'frame', name, width: 1240, height: 'fit_content', layout: 'vertical', gap: 20, padding: [24, 24], fill: solid(T.page) });
  const list = [['① AI 生成中', 'queued'], ['② AI 已生成，等确认写入', 'done'], ['③ 内容已写入，只差核对资料', 'written'], ['④ 没有营销任务的维护权限', 'noperm']];
  for (let i = 0; i < 4; i += 2) {
    const row = box(root, { width: 'fill_container', layout: 'horizontal', gap: 20, alignItems: 'start' });
    for (const [t, s] of list.slice(i, i + 2)) {
      const c = card(row, { width: 'fill_container', layout: 'vertical', gap: 12, padding: [18, 20] });
      tx(c, t, { fontSize: 13, fontWeight: 600, fill: solid(T.sub) });
      needCard(U, T, c, s);
    }
  }
}

// ———— 筛选下拉：状态（带计数）、素材
function filterMenus(T, name) {
  const U = more(T); const { tx, box, icon, card, field } = U;
  const root = I(null, { type: 'frame', name, width: 760, height: 'fit_content', layout: 'horizontal', gap: 24, padding: [24, 24], fill: solid(T.page), alignItems: 'start' });
  const dd = (p, w, items, help) => {
    const m = box(p, Object.assign({ width: w, layout: 'vertical', padding: [6, 6], cornerRadius: 10, fill: solid(T.card), effects: MODAL_SH }, T.stroke ? { stroke: T.stroke } : {}));
    for (const [l, n, on, sub] of items) {
      const r = box(m, { width: 'fill_container', layout: 'horizontal', gap: 8, alignItems: 'center', padding: [8, 10], cornerRadius: 6, fill: solid(on ? T.soft : T.card) });
      const tc = box(r, { width: 'fill_container', layout: 'vertical', gap: 2 });
      tx(tc, l, { fontWeight: on ? 600 : 400, fill: solid(on ? P : T.ink) });
      if (sub) tx(tc, sub, { fontSize: 12, fill: solid(T.sub), width: 'fill_container', textGrowth: 'fixed-width' });
      if (n) tx(r, n, { fontFamily: NUM, fill: solid(T.sub) });
    }
    return m;
  };
  const a = box(root, { layout: 'vertical', gap: 6 });
  field(a, 220, '状态', '资料待补 · 18', { sel: 1 });
  dd(a, 220, [['全部', '412'], ['待发布', '96'], ['资料待补', '18', 1], ['待确认上线', '3'], ['内容有更新', '7'], ['待替换素材', '4'], ['已发布', '298'], ['已取消', '6']]);
  const b = box(root, { layout: 'vertical', gap: 6 });
  field(b, 300, '发品方式', '实拍发品', { sel: 1 });
  dd(b, 300, [['全部', ''], ['实拍发品', '', 1, '有已通过的视频任务：实拍图 + 视频'], ['型号发品', '', 0, '没有视频任务，素材用参考素材或待补']]);
}

// ———— 批量发布预览：资料待补的商品为阻断项，不能勾选
function batchPreview(T, name) {
  const U = more(T); const { tx, box, icon, card, label, check, btn } = U;
  const root = I(null, { type: 'frame', name, width: 1180, height: 'fit_content', layout: 'vertical', alignItems: 'center', padding: [40, 40], fill: solid(SCRIM[T.key]) });
  const { b, f } = U.modal(root, '发布预览 · Fouwell · 4 个商品', 1080, '勾选的商品生成一张发布单；有阻断项的不能勾选');
  const g = box(b, { width: 'fill_container', layout: 'horizontal', gap: 16, alignItems: 'start' });
  const l = box(g, { width: 340, layout: 'vertical', gap: 8 });
  tx(l, '2 个可以发布 · 2 个有阻断项', { fontSize: 12, fontWeight: 600, fill: solid(T.ink) });
  const items = [['Yaskawa', 'SGD7S-2R8A00A', 'ok', '', 1, 1], ['Schneider Electric', 'ATV320U15N4B', 'warn', '没有视频（竖屏、横屏都没有）', 1, 0], ['Siemens', '6ES7214-1AG40-0XB0', 'err', '资料待补：资料待核、英文俄文未写入'], ['OMRON', 'E3Z-D61', 'err', '资料待补：资料待核']];
  for (const [br, m, k, note, on, act] of items) {
    const r = box(l, { width: 'fill_container', layout: 'horizontal', gap: 10, alignItems: 'start', padding: [10, 12], cornerRadius: 10, fill: solid(act ? T.soft : T.card), stroke: { thickness: 1, fill: solid(act ? P : T.line) }, opacity: k === 'err' ? 0.75 : 1 });
    check(r, !!on, k === 'err');
    const tc = box(r, { width: 'fill_container', layout: 'vertical', gap: 2 });
    tx(tc, br, { fontSize: 12, fill: solid(T.sub) }); tx(tc, m, { fontWeight: 600, fill: solid(T.ink) });
    if (note) tx(tc, note, { fontSize: 12, fill: solid(k === 'err' ? T.st.err[0] : T.st.warn[0]) });
    icon(r, k === 'ok' ? 'circle-check' : k === 'warn' ? 'circle-alert' : 'circle-x', 16, k === 'ok' ? T.st.ok[0] : k === 'warn' ? T.st.warn[0] : T.st.err[0]);
  }
  const rp = box(g, { width: 'fill_container', layout: 'vertical', gap: 12, padding: [16, 16], cornerRadius: 12, fill: solid(T.tonal) });
  const rh = box(rp, { width: 'fill_container', layout: 'horizontal', alignItems: 'center' }); tx(rh, 'SGD7S-2R8A00A', { fontSize: 16, fontWeight: 600, fill: solid(T.ink), width: 'fill_container' }); U.langSwitch(rh, 'en');
  for (const [k, v] of [['SEO 标题', 'Yaskawa SGD7S-2R8A00A Sigma-7 Servo Drive 400W | Fouwell'], ['H1', 'Yaskawa SGD7S-2R8A00A Servo Drive'], ['首屏定义块', 'The SGD7S-2R8A00A is a 400 W single-axis servo drive from the Σ-7 series…']]) { const x = box(rp, { width: 'fill_container', layout: 'vertical', gap: 2 }); tx(x, k, { fontSize: 12, fill: solid(T.sub) }); tx(x, v, { fill: solid(T.ink), width: 'fill_container', textGrowth: 'fixed-width' }); }
  const sp = box(f, { width: 'fill_container', layout: 'horizontal', justifyContent: 'end' }); tx(sp, '已取消勾选 2 个有阻断项的商品', { fontSize: 12, fill: solid(T.sub) });
  btn(f, '取消');
  U.primaryBtn(f, '发布 2 个', 'rocket');
}

listPage(LIGHT, 1440, 'F1  发品任务 · 全部 · 发品方式列 · 浅色 · 1440', 'all');
listPage(DARK, 1440, 'F2  发品任务 · 资料待补 · 实拍发品 · 深色 · 1440', 'need');
filterMenus(LIGHT, 'F3  筛选 · 状态与发品方式 · 浅色');
detailPage(LIGHT, 'F4  发品详情 · 独立站 · 资料待补 · 浅色');
detailPage(DARK, 'F4d 发品详情 · 独立站 · 资料待补 · 深色');
needStates(LIGHT, 'F5  资料待补 · 四种状态 · 浅色');
batchPreview(LIGHT, 'F6  批量发布预览 · 资料待补为阻断项 · 浅色');
