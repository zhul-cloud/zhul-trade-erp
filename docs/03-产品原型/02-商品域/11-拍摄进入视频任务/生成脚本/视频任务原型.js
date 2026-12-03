// 拍摄进入视频任务原型（变更 shoot-to-video）。令牌、kit、ui 与 08-一句话规格补写/生成脚本 相同，改那边时同步这里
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
function shell(T, W, H, name, tabs, onNav, group) {
  const U = more(T); const { tx, box, icon, card } = U;
  const root = I(null, { type: 'frame', name, width: W, height: H, layout: 'horizontal', gap: 16, padding: [16, 16, 16, 16], fill: solid(T.page), clipContent: true });
  const side = card(root, { width: 244, height: 'fill_container', layout: 'vertical', gap: 2, padding: [16, 14] });
  const brand = box(side, { layout: 'horizontal', gap: 10, alignItems: 'center', padding: [0, 6, 14, 6] });
  const logo = box(brand, { width: 30, height: 30, cornerRadius: 8, fill: solid(P), layout: 'horizontal', justifyContent: 'center', alignItems: 'center' });
  tx(logo, '烛', { fontSize: 15, fontWeight: 700, fill: solid('#FFFFFF') });
  tx(brand, '烛龙ERP', { fontSize: 20, fontWeight: 700, fill: solid(P) });
  const nav = group === 'wh'
    ? [['layout-dashboard', '工作台', 'top'], ['megaphone', '运营管理', 'grp'], ['warehouse', '仓库管理', 'open'], ['', '采购入库'], ['', '销售出库'], ['', '库存查询'], ['', '仓库档案'], ['', '实拍任务'], ['truck', '物流管理', 'grp'], ['package', '商品管理', 'grp']]
    : [['layout-dashboard', '工作台', 'top'], ['megaphone', '运营管理', 'open'], ['', '商品候选'], ['', '资料任务'], ['', '营销任务'], ['', '视频任务'], ['', '发品任务'], ['', '收录任务'], ['', '素材管理'], ['', '站点管理'], ['briefcase', '销售管理', 'grp'], ['shopping-cart', '采购管理', 'grp'], ['package', '商品管理', 'grp']];
  for (const n of nav) if (n[1] === onNav) n[2] = 'on';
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



// ———— 视频任务状态色（与 pages/operations/videos 一致）：待生成中性、排队中/生成中信息、待审核警告、已通过成功、已退回/失败错误
const VS = (T) => ({ 待生成: T.st.neu, 排队中: T.st.info, 生成中: T.st.info, 待审核: T.st.warn, 已通过: T.st.ok, 已退回: T.st.err });
// 「来自实拍任务」：来源标记，和选用无关，用主题色浅底小标，不与状态色混
function srcTag(U, T, p) {
  const { box, tx, icon } = U;
  const b = box(p, { layout: 'horizontal', gap: 3, alignItems: 'center', padding: [2, 6], cornerRadius: 4, fill: solid(T.key === 'light' ? 'rgba(255,255,255,0.92)' : 'rgba(26,26,26,0.92)') });
  icon(b, 'camera', 11, '#B8740F');
  tx(b, '实拍', { fontSize: 11, fontWeight: 600, fill: solid('#B8740F') });
  return b;
}

// 图片格：序号（选用的才有）、实拍标记、删除；不用于视频的半透明并标「不用」
const PHOTO = { light: ['#E9ECEF', '#DDE1E5'], dark: ['#2A2A2A', '#333333'] };
function tile(U, T, p, o) {
  const { box, tx, icon } = U;
  const t = box(p, { width: 96, height: 96, cornerRadius: 6, layout: 'vertical', padding: [6, 6], gap: 0, fill: solid(PHOTO[T.key][o.i % 2]), opacity: o.used ? 1 : 0.55, stroke: o.isNew ? { thickness: 2, fill: solid(P) } : undefined });
  const top = box(t, { width: 'fill_container', layout: 'horizontal', alignItems: 'center', gap: 4 });
  if (o.used) { const n = box(top, { width: 18, height: 18, cornerRadius: 4, fill: solid(P), layout: 'horizontal', justifyContent: 'center', alignItems: 'center' }); tx(n, String(o.n), { fontSize: 11, fontWeight: 600, fontFamily: NUM, fill: solid('#FFFFFF') }); }
  else { const n = box(top, { height: 18, padding: [0, 5], cornerRadius: 4, fill: solid(T.key === 'light' ? '#FFFFFF' : '#1A1A1A'), layout: 'horizontal', alignItems: 'center' }); tx(n, '不用', { fontSize: 11, fill: solid(T.sub) }); }
  box(top, { width: 'fill_container' });
  icon(top, 'trash-2', 13, T.key === 'light' ? '#FFFFFF' : T.sub, false);
  const mid = box(t, { width: 'fill_container', height: 'fill_container', layout: 'horizontal', justifyContent: 'center', alignItems: 'center' });
  icon(mid, 'image', 26, T.key === 'light' ? '#B5BCC4' : '#555555', false);
  const bot = box(t, { width: 'fill_container', layout: 'horizontal' });
  if (o.src) srcTag(U, T, bot);
  return t;
}

function banner(U, T, p, tone, ic, text, action) {
  const { box, tx, icon } = U;
  const b = box(p, { width: 'fill_container', layout: 'horizontal', gap: 10, alignItems: 'center', padding: [12, 14], cornerRadius: 8, fill: solid(tone[1]) });
  icon(b, ic, 16, tone[0]);
  tx(b, text, { fontSize: 14, fill: solid(T.ink), width: 'fill_container', textGrowth: 'fixed-width', lineHeight: 1.5 });
  if (action) action(b);
  return b;
}

// 素材卡：标题行 + 图片网格 + 说明
function materialCard(U, T, p, o) {
  const { card, box, tx, icon } = U;
  const c = card(p, { width: 'fill_container', layout: 'vertical', gap: 14, padding: [20, 24] });
  const h = box(c, { width: 'fill_container', layout: 'horizontal', alignItems: 'center', gap: 8 });
  tx(h, '素材', { fontSize: 18, fontWeight: 500, fill: solid(T.ink) });
  box(h, { width: 'fill_container' });
  tx(h, o.summary, { fontSize: 13, fill: solid(T.sub) });
  if (o.note) o.note(c);
  const g = box(c, { width: 'fill_container', layout: 'vertical', gap: 10 });
  let row; let n = 0;
  o.tiles.forEach((tt, i) => {
    if (i % 6 === 0) row = box(g, { layout: 'horizontal', gap: 10 });
    if (tt.used) n += 1;
    tile(U, T, row, Object.assign({ i, n }, tt));
  });
  if (o.add !== false) {
    if (o.tiles.length % 6 === 0) row = box(g, { layout: 'horizontal', gap: 10 });
    const a = box(row, { width: 96, height: 96, cornerRadius: 6, layout: 'vertical', gap: 4, justifyContent: 'center', alignItems: 'center', stroke: { thickness: 1, fill: solid(T.field), dashPattern: [4, 3] } });
    icon(a, 'plus', 16, T.sub, false); tx(a, '添加图片', { fontSize: 12, fill: solid(T.sub) });
  }
  const lg = box(c, { layout: 'horizontal', gap: 16, alignItems: 'center' });
  const l1 = box(lg, { layout: 'horizontal', gap: 6, alignItems: 'center' }); srcTag(U, T, l1); tx(l1, '来自实拍任务，在这里删除不影响素材库里的营销实拍', { fontSize: 12, fill: solid(T.sub) });
  return c;
}

// ———— S1 视频任务详情：已通过，补拍的营销实拍追加进来
function detailApproved(T, name) {
  const { main } = shell(T, 1440, 1000, name, [['工作台', 0], ['视频任务', 0], ['SGD7S-2R8A00A', 1]], '视频任务');
  const U = more(T); const { tx, box, icon, card, label, btn, primaryBtn, textBtn } = U;
  const ST = VS(T);
  const back = box(main, { layout: 'horizontal', gap: 4, alignItems: 'center', padding: [4, 10], cornerRadius: 14, fill: solid(T.soft) }); icon(back, 'arrow-left', 13, P); tx(back, '返回 视频任务', { fontSize: 13, fontWeight: 600, fill: solid(P) });
  const head = box(main, { width: 'fill_container', layout: 'horizontal', alignItems: 'center', gap: 10 });
  const hl = box(head, { width: 'fill_container', layout: 'vertical', gap: 4 });
  const t1 = box(hl, { layout: 'horizontal', gap: 8, alignItems: 'center' });
  tx(t1, 'Yaskawa SGD7S-2R8A00A', { fontSize: 20, fontWeight: 600, fill: solid(T.ink) });
  label(t1, '已通过', ST['已通过']);
  tx(hl, '伺服驱动器', { fontSize: 13, fill: solid(T.sub) });
  textBtn(head, '在素材库查看', 'image');
  btn(head, '下一个待审核', 'arrow-right');
  primaryBtn(head, '重新生成');
  banner(U, T, main, T.st.info, 'sparkles', '有新素材，可重新生成：实拍任务补拍的 2 张已加入并选用（标橙框）。素材库里仍是已通过的第 2 版视频，新视频审核通过后替换。');
  const body = box(main, { width: 'fill_container', layout: 'horizontal', gap: 16 });
  const left = box(body, { width: 'fill_container', layout: 'vertical', gap: 16 });
  const res = card(left, { width: 'fill_container', layout: 'vertical', gap: 14, padding: [20, 24] });
  const rh = box(res, { width: 'fill_container', layout: 'horizontal', alignItems: 'center' }); tx(rh, '生成结果', { fontSize: 18, fontWeight: 500, fill: solid(T.ink) }); box(rh, { width: 'fill_container' }); tx(rh, '第 2 版 · 已通过 11-28 10:12', { fontSize: 13, fill: solid(T.sub) });
  const vids = box(res, { layout: 'horizontal', gap: 16, alignItems: 'start' });
  for (const [w, h, t, d] of [[150, 266, '竖屏 9:16', 'YouTube Shorts、Facebook Reels'], [360, 202, '横屏 16:9', 'YouTube 正片、独立站商品页']]) {
    const v = box(vids, { layout: 'vertical', gap: 6 });
    const f = box(v, { width: w, height: h, cornerRadius: 8, fill: solid('#1F2328'), layout: 'horizontal', justifyContent: 'center', alignItems: 'center' }); icon(f, 'play', 28, '#FFFFFF', false);
    tx(v, t, { fontWeight: 600, fill: solid(T.ink) }); tx(v, d, { fontSize: 12, fill: solid(T.sub) });
  }
  const tiles = [{ used: 0 }, { used: 0 }, { used: 1 }, { used: 1 }, { used: 1, src: 1 }, { used: 1, src: 1 }, { used: 1, src: 1 }, { used: 1, src: 1 }, { used: 1, src: 1, isNew: 1 }, { used: 1, src: 1, isNew: 1 }];
  materialCard(U, T, left, { summary: '选用 8 / 共 10 张 · 拖动调整顺序，点图片切换是否选用', tiles });
  const right = box(body, { width: 420, layout: 'vertical', gap: 16 });
  const sc = card(right, { width: 'fill_container', layout: 'vertical', gap: 12, padding: [20, 24] });
  const sh = box(sc, { width: 'fill_container', layout: 'horizontal', alignItems: 'center' }); tx(sh, '视频脚本', { fontSize: 18, fontWeight: 500, fill: solid(T.ink) }); box(sh, { width: 'fill_container' }); textBtn(sh, '重新生成脚本', 'zap');
  tx(sc, '视频标题', { fontSize: 12, fill: solid(T.sub) });
  U.field(sc, 'fill_container', '', 'Yaskawa SGD7S-2R8A00A Servo Drive', {});
  for (let i = 1; i <= 3; i++) { const r = box(sc, { width: 'fill_container', layout: 'horizontal', gap: 8, alignItems: 'center' }); tx(r, String(i), { fontFamily: NUM, fill: solid(T.sub) }); U.field(r, 90, '', '图 ' + i, { sel: 1 }); box(r, { width: 'fill_container' }); tx(r, '4.6 秒', { fontSize: 12, fontFamily: NUM, fill: solid(T.sub) }); }
  tx(sc, '…', { fill: solid(T.sub) });
  const hc = card(right, { width: 'fill_container', layout: 'vertical', gap: 10, padding: [20, 24] });
  tx(hc, '历史', { fontSize: 18, fontWeight: 500, fill: solid(T.ink) });
  for (const [t, who, what] of [['12-03 15:20', '系统', '实拍任务补拍 2 张已加入'], ['11-28 10:12', '林熙', '审核通过（第 2 版）'], ['11-28 02:40', '系统', '生成完成（第 2 版）'], ['11-26 16:05', '系统', '实拍任务完成，6 张已加入']]) {
    const r = box(hc, { width: 'fill_container', layout: 'horizontal', gap: 12 }); tx(r, t, { fontSize: 13, fontFamily: NUM, fill: solid(T.sub), width: 86 }); tx(r, who, { fontSize: 13, fill: solid(T.sub), width: 36 }); tx(r, what, { fontSize: 13, fill: solid(T.body), width: 'fill_container', textGrowth: 'fixed-width', lineHeight: 1.5 });
  }
}

// ———— S2 视频任务列表：素材列标出实拍张数，已通过的提示有新素材
const VROWS = [
  { b: 'Yaskawa', m: 'SGD7S-2R8A00A', cat: '伺服驱动器', mat: '8 / 10', shot: 6, st: '已通过', sub: '有新素材，可重新生成', subTone: 'info', c: '11-26 16:05' },
  { b: 'Siemens', m: '6ES7214-1AG40-0XB0', cat: 'PLC 与控制器', mat: '6 / 6', shot: 6, st: '待生成', sub: '实拍任务完成后自动建', c: '12-03 09:41' },
  { b: 'OMRON', m: 'E3Z-D61', cat: '传感器', mat: '8 / 12', shot: 6, st: '排队中', sub: '前面还有 3 个', c: '11-30 14:22' },
  { b: 'Delta', m: 'DVP20EX200R', cat: 'PLC 与控制器', mat: '6 / 6', shot: 0, st: '已退回', sub: '第二个镜头图片太暗，换一张正面照再生成', c: '11-26 21:34' },
  { b: 'Schneider Electric', m: 'LXM32AD30N4', cat: '伺服与运动', mat: '6 / 6', shot: 0, st: '待生成', sub: '', c: '11-26 21:34' },
];
function listPage(T, name) {
  const { main } = shell(T, 1440, 820, name, [['工作台', 0], ['视频任务', 1]], '视频任务');
  const U = more(T); const { tx, box, icon, card, label, hr, field, btn, primaryBtn, check, iconBtn } = U;
  const ST = VS(T);
  const head = box(main, { width: 'fill_container', layout: 'horizontal', gap: 10, alignItems: 'center' });
  tx(head, '视频任务', { fontSize: 20, fontWeight: 600, fill: solid(T.ink) });
  tx(head, '夜间生成', { fontSize: 13, fill: solid(T.sub) }); tx(head, '20:00–07:00', { fontSize: 16, fontWeight: 600, fontFamily: NUM, fill: solid(T.ink) });
  box(head, { width: 'fill_container' });
  btn(head, '批量上传', 'folder-up'); primaryBtn(head, '上传素材', 'upload');
  const fc = card(main, { width: 'fill_container', layout: 'horizontal', gap: 12, alignItems: 'center', padding: [16, 20] });
  field(fc, 300, '', '型号、名称', { search: 1, ph: 1 }); field(fc, 200, '状态', '全部', { sel: 1 }); field(fc, 200, '品牌', '全部', { sel: 1 });
  const bs = box(fc, { width: 'fill_container', layout: 'horizontal', justifyContent: 'end', gap: 8 }); btn(bs, '重置'); primaryBtn(bs, '查询');
  const mc = card(main, { width: 'fill_container', height: 'fill_container', layout: 'vertical', clipContent: true });
  const act = box(mc, { width: 'fill_container', height: 56, layout: 'horizontal', alignItems: 'center', padding: [0, 20] }); tx(act, '共 5 个', { fill: solid(T.sub) }); box(act, { width: 'fill_container' }); btn(act, '列', 'columns-3');
  const cols = [['', 48], ['商品', 300], ['品类', 130], ['素材', 200], ['状态', 'fill'], ['创建', 120], ['操作', 70]];
  const hdr = box(mc, { width: 'fill_container', layout: 'horizontal', height: 48, alignItems: 'center', fill: solid(T.head), padding: [0, 20] });
  cols.forEach(([c, w], i) => { const hc = box(hdr, { width: i === 0 ? 48 : (w === 'fill' ? 'fill_container' : w) }); if (i === 0) check(hc, false); else tx(hc, c, { fontWeight: 500, fill: solid(T.ink) }); });
  for (const r of VROWS) {
    hr(mc);
    const row = box(mc, { width: 'fill_container', layout: 'horizontal', height: 76, alignItems: 'center', padding: [0, 20] });
    let c = box(row, { width: 48 }); check(c, false);
    c = box(row, { width: 300, layout: 'horizontal', gap: 6 }); tx(c, r.b, { fontWeight: 600, fill: solid(T.ink) }); tx(c, r.m, { fontWeight: 600, fill: solid(T.ink) });
    c = box(row, { width: 130 }); tx(c, r.cat, { fill: solid(T.body) });
    c = box(row, { width: 200, layout: 'vertical', gap: 4 });
    const m1 = box(c, { layout: 'horizontal', gap: 6, alignItems: 'center' });
    for (let k = 0; k < 3; k++) { const th = box(m1, { width: 26, height: 26, cornerRadius: 4, fill: solid(PHOTO[T.key][k % 2]), layout: 'horizontal', justifyContent: 'center', alignItems: 'center' }); icon(th, 'image', 13, T.key === 'light' ? '#9AA3AD' : '#666666', false); }
    tx(m1, r.mat, { fontFamily: NUM, fill: solid(T.body) });
    if (r.shot) { const s2 = box(c, { layout: 'horizontal', gap: 4, alignItems: 'center' }); icon(s2, 'camera', 12, '#B8740F'); tx(s2, '其中实拍 ' + r.shot + ' 张', { fontSize: 12, fill: solid(T.sub) }); }
    c = box(row, { width: 'fill_container', layout: 'vertical', gap: 4 });
    label(c, r.st, ST[r.st]);
    if (r.sub) tx(c, r.sub, { fontSize: 12, fill: solid(r.subTone === 'info' ? T.st.info[0] : T.sub) });
    c = box(row, { width: 120, layout: 'vertical', gap: 2 }); tx(c, r.c, { fontSize: 13, fontFamily: NUM, fill: solid(T.body) }); tx(c, r.shot && r.st === '待生成' ? '系统' : '林熙', { fontSize: 12, fill: solid(T.sub) });
    c = box(row, { width: 70 }); iconBtn(c, 'list-plus');
  }
}

// ———— S3 实拍任务抽屉：已完成，显示进入的视频任务
function shootDrawer(T, name) {
  const { main } = shell(T, 1440, 900, name, [['工作台', 0], ['实拍任务', 1]], '实拍任务', 'wh');
  const U = more(T); const { tx, box, icon, card, label, btn, primaryBtn, textBtn } = U;
  // 背后的列表压暗，右侧抽屉
  const bg = box(main, { width: 'fill_container', height: 'fill_container', layout: 'horizontal', justifyContent: 'end', cornerRadius: 10, fill: solid(T.key === 'light' ? '#C9CDD2' : '#050505') });
  const d = box(bg, Object.assign({ width: 760, height: 'fill_container', layout: 'vertical', fill: solid(T.card) }, T.stroke ? { stroke: T.stroke } : {}));
  const dh = box(d, { width: 'fill_container', layout: 'horizontal', gap: 10, alignItems: 'center', padding: [18, 24] });
  icon(dh, 'x', 18, T.sub, false);
  tx(dh, '实拍任务 · SGD7S-2R8A00A', { fontSize: 16, fontWeight: 600, fill: solid(T.ink) });
  label(dh, '已完成', T.st.ok);
  const b = box(d, { width: 'fill_container', height: 'fill_container', layout: 'vertical', gap: 14, padding: [8, 24, 16, 24] });
  tx(b, 'Yaskawa · 伺服驱动器 · GR20261126002 · SO20261120004', { fill: solid(T.sub) });
  const sec = box(b, { width: 'fill_container', layout: 'vertical', gap: 10, padding: [14, 16], cornerRadius: 12, fill: solid(T.tonal) });
  const st = box(sec, { layout: 'horizontal', gap: 8, alignItems: 'center' }); tx(st, '营销图', { fontWeight: 600, fill: solid(T.ink) }); label(st, '8/6', T.st.ok);
  const g = box(sec, { layout: 'horizontal', gap: 10 });
  for (let i = 0; i < 6; i++) { const t = box(g, { width: 86, height: 86, cornerRadius: 6, fill: solid(PHOTO[T.key][i % 2]), layout: 'horizontal', justifyContent: 'center', alignItems: 'center' }); icon(t, 'image', 22, T.key === 'light' ? '#B5BCC4' : '#555555', false); }
  const g2 = box(sec, { layout: 'horizontal', gap: 10 });
  for (let i = 0; i < 2; i++) { const t = box(g2, { width: 86, height: 86, cornerRadius: 6, fill: solid(PHOTO[T.key][i % 2]), layout: 'horizontal', justifyContent: 'center', alignItems: 'center' }); icon(t, 'image', 22, T.key === 'light' ? '#B5BCC4' : '#555555', false); }
  const up = box(g2, { width: 86, height: 86, cornerRadius: 6, layout: 'vertical', gap: 4, justifyContent: 'center', alignItems: 'center', stroke: { thickness: 1, fill: solid(T.field), dashPattern: [4, 3] } }); icon(up, 'plus', 16, T.sub, false); tx(up, '上传', { fontSize: 12, fill: solid(T.sub) });
  // 去向：素材库与视频任务
  const go = box(b, { width: 'fill_container', layout: 'vertical', gap: 0, cornerRadius: 12, stroke: { thickness: 1, fill: solid(T.line) } });
  const r1 = box(go, { width: 'fill_container', layout: 'horizontal', gap: 12, alignItems: 'center', padding: [14, 16] });
  icon(r1, 'images', 18, T.sub);
  const c1 = box(r1, { width: 'fill_container', layout: 'vertical', gap: 2 }); tx(c1, '素材库 · 营销实拍', { fontWeight: 600, fill: solid(T.ink) }); tx(c1, '8 张，可发客户，已用于发品', { fontSize: 12, fill: solid(T.sub) });
  U.hr(go);
  const r2 = box(go, { width: 'fill_container', layout: 'horizontal', gap: 12, alignItems: 'center', padding: [14, 16] });
  icon(r2, 'clapperboard', 18, T.sub);
  const c2 = box(r2, { width: 'fill_container', layout: 'vertical', gap: 2 });
  const c2t = box(c2, { layout: 'horizontal', gap: 8, alignItems: 'center' }); tx(c2t, '视频任务', { fontWeight: 600, fill: solid(T.ink) }); label(c2t, '已通过', T.st.ok);
  tx(c2, '8 张营销实拍都已加入；补拍的 2 张加入后提示运营重新生成', { fontSize: 12, fill: solid(T.sub) });
  textBtn(r2, '去视频任务', 'arrow-up-right');
  const info = box(b, { width: 'fill_container', layout: 'horizontal', gap: 6, alignItems: 'center', padding: [10, 12], cornerRadius: 8, fill: solid(T.tonal) });
  icon(info, 'info', 13, T.sub); tx(info, '拍 6 张带公司 Logo 摆台的营销图，够了任务自动完成。图片进素材库「营销实拍」并用于发品，同时加入这个商品的视频任务。', { fontSize: 12, fill: solid(T.sub), width: 'fill_container', textGrowth: 'fixed-width' });
  const f = box(d, { width: 'fill_container', layout: 'horizontal', gap: 8, padding: [14, 24], alignItems: 'center' });
  box(f, { width: 'fill_container' }); btn(f, '这个型号的素材'); primaryBtn(f, '关闭');
}

// ———— S4 素材区的几种情况（视频任务详情的素材卡）
function states(T, name) {
  const root = I(null, { type: 'frame', name, width: 1440, height: 1000, layout: 'vertical', gap: 20, padding: [32, 32], fill: solid(T.page) });
  const U = more(T); const { tx, box } = U;
  tx(root, '视频任务 · 素材区的几种情况', { fontSize: 20, fontWeight: 600, fill: solid(T.ink) });
  const grid = box(root, { width: 'fill_container', layout: 'vertical', gap: 20 });
  const r1 = box(grid, { width: 'fill_container', layout: 'horizontal', gap: 20 });
  const r2 = box(grid, { width: 'fill_container', layout: 'horizontal', gap: 20 });
  const cell = (p, title, sub) => { const c = box(p, { width: 'fill_container', layout: 'vertical', gap: 8 }); tx(c, title, { fontSize: 15, fontWeight: 600, fill: solid(T.ink) }); tx(c, sub, { fontSize: 13, fill: solid(T.sub), width: 'fill_container', textGrowth: 'fixed-width' }); return c; };
  let c = cell(r1, '① 拍完自动新建', '商品还没有视频任务：拍摄完成后新建「待生成」任务，6 张营销实拍都选用');
  materialCard(U, T, c, { summary: '选用 6 / 共 6 张', tiles: [1, 2, 3, 4, 5, 6].map(() => ({ used: 1, src: 1 })) });
  c = cell(r1, '② 追加到已有任务，选用最新的 8 张', '运营已传 6 张，6 张营销实拍追加后共 12 张；最早上传的 4 张改为「不用」');
  materialCard(U, T, c, { summary: '选用 8 / 共 12 张', add: false, tiles: [0, 0, 0, 0, 1, 1].map((u) => ({ used: u })).concat([1, 2, 3, 4, 5, 6].map(() => ({ used: 1, src: 1, isNew: 1 }))) });
  c = cell(r2, '③ 排队中、生成中先不加', '不能改素材；移出队列或生成结束后自动加入');
  materialCard(U, T, c, { summary: '选用 6 / 共 6 张', add: false, tiles: [1, 2, 3, 4, 5, 6].map(() => ({ used: 1 })), note: (cc) => banner(U, T, cc, T.st.info, 'clock', '实拍任务新拍了 6 张营销实拍，生成结束后加入') });
  c = cell(r2, '④ 超过 12 张删最旧的', '已有 10 张，追加 6 张后删掉最旧的 4 张，保留 12 张、选用最新的 8 张（历史里记一条）');
  materialCard(U, T, c, { summary: '选用 8 / 共 12 张', add: false, tiles: [0, 0, 0, 0, 1, 1].map((u) => ({ used: u })).concat([1, 2, 3, 4, 5, 6].map(() => ({ used: 1, src: 1, isNew: 1 }))) });
}

detailApproved(LIGHT, 'S1 视频任务详情-已通过-有新素材-浅色');
detailApproved(DARK, 'S1d视频任务详情-已通过-有新素材-深色');
listPage(LIGHT, 'S2 视频任务列表-实拍张数-浅色');
shootDrawer(LIGHT, 'S3 实拍任务-已完成-进入视频任务-浅色');
states(LIGHT, 'S4 素材区四种情况-浅色');
