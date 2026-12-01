// 一句话规格补写原型（变更 spec-summary-ai）。令牌、kit 与 界面改造/生成脚本/登记到账.js 相同，改那边时同步这里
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

// ———— 共用的一句话规格区块（商品运营详情 → 独立站，SEO 标题之前）
// state: empty 未填写 / filled 已填写 / running 生成中 / ready 结果待确认 / editing 编辑中 / error 保存出错
function specBlock(T, p, state, o) {
  const U = ui(T); const { tx, box, icon, label, textBtn, outlineBtn, area } = U;
  o = o || {};
  const tone = state === 'empty' ? T.st.warn[1] : T.tonal;
  const b = box(p, { width: 'fill_container', layout: 'vertical', gap: 10, padding: [14, 16], cornerRadius: 8, fill: solid(tone) });
  const h = box(b, { width: 'fill_container', layout: 'horizontal', gap: 8, alignItems: 'center' });
  tx(h, '一句话规格', { fontSize: 13, fontWeight: 600, fill: solid(T.ink) });
  icon(h, 'info', 14, T.sub);
  tx(h, '商品卡片、页面描述和技术详情 Specification 显示这一句', { fontSize: 12, fill: solid(T.sub) });
  const act = box(h, { width: 'fill_container', layout: 'horizontal', justifyContent: 'end', gap: 4, alignItems: 'center' });
  if (state === 'empty' || state === 'filled') {
    textBtn(act, '编辑', 'pencil', T.sub);
    outlineBtn(act, 'AI 补写', 'sparkles');
  } else if (state === 'running') {
    const r = box(act, { layout: 'horizontal', gap: 6, alignItems: 'center', height: 32, padding: [0, 12], cornerRadius: 8, fill: solid(T.navOn) });
    icon(r, 'loader-circle', 16, T.sub); tx(r, 'AI 正在写…', { fontSize: 13, fontWeight: 500, fill: solid(T.sub) });
  } else if (state === 'ready') {
    U.primaryBtn(act, '查看并确认', 'sparkles');
  }
  if (state === 'empty') {
    const r = box(b, { layout: 'horizontal', gap: 8, alignItems: 'center' });
    tx(r, '未填写', { fill: solid(T.faint) });
    label(r, o.lang === 'ru' ? '俄文页会显示英文' : '独立站发布会被拦下', o.lang === 'ru' ? T.st.neu : T.st.warn, 'triangle-alert');
  } else if (state === 'filled' || state === 'running' || state === 'ready') {
    if (o.text) tx(b, o.text, { fill: solid(T.ink), width: 'fill_container', textGrowth: 'fixed-width', lineHeight: 1.6 });
    else tx(b, '未填写', { fill: solid(T.faint) });
    if (state === 'filled') tx(b, '更新于 2026-11-30 19:23 · Kevin', { fontSize: 12, fontFamily: NUM, fill: solid(T.faint) });
    if (state === 'running') tx(b, 'AI 按中文资料写英文、俄文两句，约半分钟；可以离开页面，写好后回到这里确认', { fontSize: 12, fill: solid(T.sub) });
    if (state === 'ready') tx(b, 'AI 已写好英文、俄文两句，确认后才写入', { fontSize: 12, fill: solid(T.sub) });
  } else {
    area(b, o.text, { focus: state === 'editing', err: state === 'error' ? '一句话规格不能含中文' : null, count: o.count });
    const r = box(b, { width: 'fill_container', layout: 'horizontal', gap: 8, justifyContent: 'end' });
    textBtn(r, '取消', null, T.sub); U.primaryBtn(r, '保存');
  }
  return b;
}

const EN62 = 'Siemens 1FK7 synchronous servo motor, order number 1FK7062-2AK71-1QG0; rated power, speed, torque, encoder and brake to be confirmed from the nameplate';
const RU62 = 'Синхронный серводвигатель Siemens 1FK7, заказной номер 1FK7062-2AK71-1QG0; мощность, частота вращения, момент, энкодер и тормоз уточняются по шильдику';

// ———— S1 商品运营详情 · 独立站页签
function detailPage(T, name) {
  const U = ui(T); const { tx, box, icon, label, card, hr, textBtn, outlineBtn } = U;
  const root = I(null, { type: 'frame', name, width: 1440, height: 1000, layout: 'vertical', gap: 20, padding: [28, 40], fill: solid(T.page) });
  const ph = box(root, { width: 'fill_container', layout: 'horizontal', alignItems: 'center', gap: 12 });
  const tl = box(ph, { width: 'fill_container', layout: 'vertical', gap: 4 });
  tx(tl, 'Siemens 1FK7062-2AK71-1QG0', { fontSize: 22, fontWeight: 600, fill: solid(T.ink) });
  const sub = box(tl, { layout: 'horizontal', gap: 8, alignItems: 'center' });
  tx(sub, '伺服电机 · 资料已核对', { fontSize: 13, fill: solid(T.sub) });
  label(sub, '营销已完成', T.st.ok);
  // 页签
  const tabs = box(root, { width: 'fill_container', layout: 'horizontal', gap: 28 });
  for (const t of ['关键词库', '阿里国际站', '中国制造网', '独立站', '社媒', '上传记录']) {
    const tb = box(tabs, { layout: 'vertical', gap: 8 });
    tx(tb, t, { fontWeight: t === '独立站' ? 600 : 400, fill: solid(t === '独立站' ? T.ink : T.sub) });
    I(tb, { type: 'frame', width: 'fill_container', height: 2, fill: solid(t === '独立站' ? P : T.page) });
  }
  const c = card(root, { width: 'fill_container', layout: 'vertical', gap: 16, padding: [20, 24] });
  const ch = U.cardHead(c, '独立站', {});
  textBtn(ch, '下载营销包', 'download', T.sub);
  const sw = box(ch, { layout: 'horizontal', gap: 8, alignItems: 'center' }); tx(sw, '不发布', { fontSize: 13, fill: solid(T.sub) });
  const tg = box(sw, { width: 36, height: 20, cornerRadius: 10, padding: [2, 2], layout: 'horizontal', fill: solid(T.field) }); I(tg, { type: 'frame', width: 16, height: 16, cornerRadius: 8, fill: solid('#FFFFFF') });
  const lr = box(c, { width: 'fill_container', layout: 'horizontal', gap: 10, alignItems: 'center' });
  U.langSwitch(lr, 'en');
  label(lr, 'EN 2026-11-29 写入', T.st.neu); label(lr, 'RU 2026-11-29 写入', T.st.neu);
  specBlock(T, c, 'empty');
  const fields = [['SEO 标题', 'Siemens 1FK7062-2AK71-1QG0 · Servo Motor RFQ'], ['SEO 描述', 'Request Siemens 1FK7062-2AK71-1QG0 servo motor identification and sourcing. Submit a nameplate photo, drive details and quantity for configuration review.'], ['H1', 'Siemens 1FK7062-2AK71-1QG0 Servo Motor'], ['URL 别名', 'siemens-1fk7062-2ak71-1qg0'], ['首屏定义块（GEO）', 'Siemens 1FK7062-2AK71-1QG0 is the servo motor reference supplied for this sourcing request. Exact ratings require confirmation against the original nameplate.']];
  for (const [k, v] of fields) {
    const f = box(c, { width: 'fill_container', layout: 'vertical', gap: 4 });
    tx(f, k, { fontSize: 12, fill: solid(T.sub) });
    tx(f, v, { fill: solid(T.ink), width: 'fill_container', textGrowth: 'fixed-width', lineHeight: 1.6, fontFamily: k === 'URL 别名' ? MONO : CN });
  }
  tx(c, '产品长描述、营销问答、图片说明文字 …', { fontSize: 12, fill: solid(T.faint) });
}

// ———— S1b 一句话规格的各种状态
function blockStates(T, name) {
  const U = ui(T); const { tx, box, card } = U;
  const root = I(null, { type: 'frame', name, width: 1440, height: 1180, layout: 'vertical', gap: 20, padding: [28, 40], fill: solid(T.page) });
  const cap = (p, t) => tx(p, t, { fontSize: 13, fontWeight: 600, fill: solid(T.sub) });
  const grid = box(root, { width: 'fill_container', layout: 'horizontal', gap: 24, alignItems: 'start' });
  const L = box(grid, { width: 'fill_container', layout: 'vertical', gap: 16 });
  const R = box(grid, { width: 'fill_container', layout: 'vertical', gap: 16 });
  const sec = (col, t, fn) => { const c = card(col, { width: 'fill_container', layout: 'vertical', gap: 10, padding: [16, 20] }); cap(c, t); fn(c); };
  sec(L, '① 已填写（英文）', (c) => specBlock(T, c, 'filled', { text: 'SINAMICS G120C compact inverter, 3-phase 380–480 V input, 18.5 kW rated output, integrated PROFINET' }));
  sec(L, '② 未填写（俄文）：只提醒，不拦发布', (c) => specBlock(T, c, 'empty', { lang: 'ru' }));
  sec(L, '③ 生成中：按钮变灰，可以离开页面', (c) => specBlock(T, c, 'running'));
  sec(R, '④ 生成完成、还没确认：回到页面后显示', (c) => specBlock(T, c, 'ready'));
  sec(R, '⑤ 编辑中', (c) => specBlock(T, c, 'editing', { text: EN62, count: '151 / 300' }));
  sec(R, '⑥ 保存时被拒（含中文）', (c) => specBlock(T, c, 'error', { text: '伺服电机 Siemens 1FK7 synchronous servo motor', count: '44 / 300' }));
}

// ———— S2 单个商品的确认弹窗
function singleConfirm(T, name) {
  const U = ui(T); const { tx, box, icon, label, textBtn, primaryBtn, area } = U;
  const root = I(null, { type: 'frame', name, width: 1440, height: 900, layout: 'horizontal', justifyContent: 'center', alignItems: 'center', fill: solid(SCRIM[T.key]) });
  const { b, f } = U.modal(root, '确认 AI 写的一句话规格', 760, 'Siemens 1FK7062-2AK71-1QG0 · 确认后才写入，可以先修改');
  const basis = box(b, { width: 'fill_container', layout: 'horizontal', gap: 8, alignItems: 'start', padding: [10, 14], cornerRadius: 8, fill: solid(T.st.info[1]) });
  icon(basis, 'file-text', 16, T.st.info[0]);
  tx(basis, '依据：中文资料只说明它是 1FK7 伺服电机，没有核实过的功率、转速等参数，所以只写了产品类型，并注明按铭牌核对。', { fontSize: 13, fill: solid(T.body), width: 'fill_container', textGrowth: 'fixed-width', lineHeight: 1.5 });
  for (const [lang, name2, txt, cnt] of [['en', 'English', EN62, '151 / 300'], ['ru', 'Русский', RU62, '150 / 300']]) {
    const s = box(b, { width: 'fill_container', layout: 'vertical', gap: 8 });
    const h = box(s, { layout: 'horizontal', gap: 8, alignItems: 'center' });
    tx(h, name2, { fontSize: 14, fontWeight: 600, fill: solid(T.ink) });
    const cur = box(s, { width: 'fill_container', layout: 'horizontal', gap: 8, alignItems: 'center' });
    tx(cur, '原句', { fontSize: 12, fill: solid(T.sub), width: 40 });
    tx(cur, '未填写', { fontSize: 13, fill: solid(T.faint) });
    const nw = box(s, { width: 'fill_container', layout: 'horizontal', gap: 8, alignItems: 'start' });
    tx(nw, '新句', { fontSize: 12, fill: solid(T.sub), width: 40 });
    area(nw, txt, { count: cnt, focus: lang === 'en' });
  }
  const note = box(f, { width: 'fill_container', layout: 'horizontal', gap: 6, alignItems: 'center' });
  icon(note, 'info', 14, T.sub); tx(note, '只写一句话规格，不改其他营销内容，也不会发布', { fontSize: 12, fill: solid(T.sub) });
  textBtn(f, '放弃', null, T.sub); primaryBtn(f, '确认写入');
}

// ———— S3 发布预览：缺规格提示条
const ROWS = [
  ['Siemens', '1FK7042-2AK71-1RH0', 'b'], ['Siemens', '1FK7062-2AK71-1QG0', 'b'], ['Siemens', '6SL3210-1KE23-8AF1', 'b'],
  ['GENERAL', 'DV300-2015-T', 'w'], ['Bosch Rexroth', 'EFC3610-5K50-3P4-MDA-7P-…', 'b'], ['Schneider Electric', 'LC1D09BD', 'b'], ['Kinco', 'MT4523TE', 'b'],
];
function previewPage(T, name) {
  const U = ui(T); const { tx, box, icon, label, textBtn, primaryBtn, check, outlineBtn } = U;
  const root = I(null, { type: 'frame', name, width: 1440, height: 900, layout: 'horizontal', justifyContent: 'center', alignItems: 'center', fill: solid(SCRIM[T.key]) });
  const { b, f } = U.modal(root, '发布预览 · Fouwell · 10 个商品', 1200, '勾选的商品生成一张发布单；有阻断项的不能勾选');
  const bar = box(b, { width: 'fill_container', layout: 'horizontal', gap: 10, alignItems: 'center', padding: [10, 14], cornerRadius: 8, fill: solid(T.st.warn[1]) });
  icon(bar, 'triangle-alert', 16, T.st.warn[0]);
  tx(bar, '9 个商品缺少英文一句话规格，补写后才能发布', { fill: solid(T.key === 'light' ? '#7A5200' : '#FFD27A'), width: 'fill_container' });
  outlineBtn(bar, 'AI 补写一句话规格', 'sparkles');
  const body = box(b, { width: 'fill_container', layout: 'horizontal', gap: 16, alignItems: 'start' });
  const L = box(body, { width: 380, layout: 'vertical', gap: 8 });
  tx(L, '1 个可以发布 · 9 个有阻断项', { fontSize: 12, fontWeight: 600, fill: solid(T.sub) });
  ROWS.forEach(([br, m, s], i) => {
    const r = box(L, Object.assign({ width: 'fill_container', layout: 'horizontal', gap: 10, alignItems: 'center', padding: [10, 12], cornerRadius: 8, fill: solid(i === 1 ? T.soft : T.card) }, { stroke: { thickness: 1, fill: solid(i === 1 ? P : T.line) } }));
    check(r, s === 'w', s !== 'w');
    const c = box(r, { width: 'fill_container', layout: 'vertical', gap: 2 });
    tx(c, br, { fontSize: 12, fill: solid(T.sub) });
    tx(c, m, { fontSize: 13, fontWeight: 600, fontFamily: MONO, fill: solid(T.ink) });
    if (s === 'b') tx(c, '缺少英文一句话规格', { fontSize: 12, fill: solid(T.st.err[0]) });
    else tx(c, '没有视频', { fontSize: 12, fill: solid(T.st.warn[0]) });
    icon(r, s === 'b' ? 'circle-x' : 'triangle-alert', 16, s === 'b' ? T.st.err[0] : T.st.warn[0]);
  });
  tx(L, '…还有 3 个', { fontSize: 12, fill: solid(T.faint) });
  const Rr = box(body, { width: 'fill_container', layout: 'vertical', gap: 14, padding: [16, 18], cornerRadius: 8, fill: solid(T.tonal) });
  const rh = box(Rr, { width: 'fill_container', layout: 'horizontal', alignItems: 'center' });
  tx(rh, '1FK7062-2AK71-1QG0', { fontSize: 16, fontWeight: 600, fontFamily: MONO, fill: solid(T.ink), width: 'fill_container' });
  U.langSwitch(rh, 'en');
  const blk = box(Rr, { width: 'fill_container', layout: 'vertical', gap: 6, padding: [10, 12], cornerRadius: 8, fill: solid(T.st.err[1]) });
  const bh = box(blk, { layout: 'horizontal', gap: 6, alignItems: 'center' }); icon(bh, 'circle-x', 14, T.st.err[0]); tx(bh, '阻断：缺少英文一句话规格', { fontSize: 13, fontWeight: 600, fill: solid(T.st.err[0]) });
  for (const [k, v] of [['SEO 标题', 'Siemens 1FK7062-2AK71-1QG0 · Servo Motor RFQ'], ['H1', 'Siemens 1FK7062-2AK71-1QG0 Servo Motor'], ['售价', '询价'], ['链接', '/products/siemens-1fk7062-2ak71-1qg0/']]) {
    const r = box(Rr, { width: 'fill_container', layout: 'horizontal', gap: 12 });
    tx(r, k, { fontSize: 13, fill: solid(T.sub), width: 72 });
    tx(r, v, { fontSize: 13, fill: solid(T.ink), fontFamily: k === '链接' ? MONO : CN, width: 'fill_container' });
  }
  const imgs = box(Rr, { layout: 'horizontal', gap: 8 });
  for (let i = 0; i < 6; i++) I(imgs, { type: 'frame', width: 64, height: 64, cornerRadius: 6, fill: solid(T.key === 'light' ? '#E3E7EC' : '#2C2C2C') });
  const nt = box(f, { width: 'fill_container', layout: 'horizontal', gap: 6, alignItems: 'center' });
  tx(nt, '已取消勾选 9 个有阻断项的商品', { fontSize: 12, fill: solid(T.sub) });
  textBtn(f, '取消', null, T.sub); primaryBtn(f, '发布 1 个', 'rocket');
}

// ———— S4 批量确认弹窗
const BATCH = [
  ['Siemens', '1FK7042-2AK71-1RH0', 'SIMOTICS S-1FK7 permanent-magnet synchronous servo motor, rated speed 6000 rpm (100 K); remaining ratings per the order-number data sheet', 'Синхронный серводвигатель SIMOTICS S-1FK7 с постоянными магнитами, номинальная частота вращения 6000 об/мин (100 K)', '规格摘要、规格参数（第三方数据表）'],
  ['Siemens', '1FK7062-2AK71-1QG0', EN62, RU62, '资料没有核实过的参数，只写产品类型'],
  ['Siemens', '6SL3210-1KE23-8AF1', 'SINAMICS G120C compact inverter, 3-phase 380–480 V input, 18.5 kW rated output, integrated PROFINET', 'Компактный преобразователь частоты SINAMICS G120C, вход 3 ф 380–480 В, 18,5 кВт, PROFINET', '官方目录'],
  ['Bosch Rexroth', 'EFC3610-5K50-3P4-MDA-7P-…', 'Bosch Rexroth EFC 3610 frequency converter with LED display, 5.5 kW, 3-phase 380–480 V', 'Преобразователь частоты Bosch Rexroth EFC 3610 со светодиодным дисплеем, 5,5 кВт, 3 ф 380–480 В', '订货资料'],
  ['Baumer', 'O500.RR-PV1Z.720', '', '', 'AI 没写出可用的句子'],
  ['Schneider Electric', 'LC1D09BD', 'TeSys D contactor, 3P NO main contacts, 24 V DC coil, 1 NO + 1 NC auxiliary', 'Контактор TeSys D, 3 НО главных контакта, катушка 24 В DC, вспомогательные 1 НО + 1 НЗ', '规格参数（官方）'],
];
function batchModal(T, name, mode) {
  const U = ui(T); const { tx, box, icon, label, textBtn, primaryBtn, check, area } = U;
  const root = I(null, { type: 'frame', name, width: 1440, height: mode === 'pick' ? 900 : 1100, layout: 'horizontal', justifyContent: 'center', alignItems: 'center', fill: solid(SCRIM[T.key]) });
  const title = 'AI 补写一句话规格';
  if (mode === 'pick' || mode === 'running') {
    const { b, f } = U.modal(root, title, 640, mode === 'pick' ? '缺少英文一句话规格的商品，一次最多 20 个' : '正在写 9 个商品');
    if (mode === 'pick') {
      const hd = box(b, { width: 'fill_container', layout: 'horizontal', gap: 10, alignItems: 'center', padding: [0, 4] });
      check(hd, true); tx(hd, '全选（9 个）', { fontSize: 13, fontWeight: 500, fill: solid(T.ink) });
      const list = box(b, { width: 'fill_container', layout: 'vertical', cornerRadius: 8, stroke: { thickness: 1, fill: solid(T.line) } });
      const items = ['1FK7042-2AK71-1RH0', '1FK7062-2AK71-1QG0', '6SL3210-1KE23-8AF1', 'EFC3610-5K50-3P4-MDA-7P-NNNNN-NNNN', 'LC1D09BD', 'MT4523TE', 'O500.RR-PV1Z.720', 'SOPR-3DE-30', 'TK4S-B4RR'];
      items.forEach((m, i) => {
        const r = box(list, { width: 'fill_container', layout: 'horizontal', gap: 10, alignItems: 'center', padding: [9, 12] });
        check(r, true);
        tx(r, m, { fontSize: 13, fontFamily: MONO, fill: solid(T.ink), width: 'fill_container' });
        tx(r, m === 'TK4S-B4RR' ? '没有中文规格摘要' : '有中文资料', { fontSize: 12, fill: solid(m === 'TK4S-B4RR' ? T.st.warn[0] : T.faint) });
        if (i < items.length - 1) U.hr(list);
      });
      const nt = box(f, { width: 'fill_container', layout: 'horizontal', gap: 6, alignItems: 'center' });
      icon(nt, 'info', 14, T.sub); tx(nt, '没有中文资料的商品，AI 只能写产品类型', { fontSize: 12, fill: solid(T.sub) });
      textBtn(f, '取消', null, T.sub); primaryBtn(f, '开始补写 9 个', 'sparkles');
    } else {
      const p = box(b, { width: 'fill_container', layout: 'vertical', gap: 12, alignItems: 'center', padding: [28, 0] });
      icon(p, 'loader-circle', 32, P, false);
      tx(p, 'AI 正在按中文资料写英文、俄文一句话规格', { fontSize: 15, fontWeight: 500, fill: solid(T.ink) });
      tx(p, '通常不到 1 分钟。可以先关掉，写好后在发布预览顶部点「查看结果」', { fontSize: 13, fill: solid(T.sub) });
      textBtn(f, '', null, T.sub); const sp = box(f, { width: 'fill_container' });
      textBtn(f, '先关掉', null, T.sub);
    }
    return;
  }
  const { b, f } = U.modal(root, title, 1240, '9 个商品 · 逐句看过再写入，可以直接修改');
  const head = box(b, { width: 'fill_container', layout: 'horizontal', gap: 12, alignItems: 'center', padding: [8, 12], cornerRadius: 6, fill: solid(T.head) });
  check(head, true);
  tx(head, '商品', { fontSize: 12, fontWeight: 600, fill: solid(T.sub), width: 190 });
  tx(head, 'English', { fontSize: 12, fontWeight: 600, fill: solid(T.sub), width: 'fill_container' });
  tx(head, 'Русский', { fontSize: 12, fontWeight: 600, fill: solid(T.sub), width: 'fill_container' });
  tx(head, '依据', { fontSize: 12, fontWeight: 600, fill: solid(T.sub), width: 150 });
  BATCH.forEach(([br, m, en, ru, basis], i) => {
    const bad = !en;
    const r = box(b, { width: 'fill_container', layout: 'horizontal', gap: 12, alignItems: 'start', padding: [4, 12] });
    check(r, !bad);
    const c = box(r, { width: 190, layout: 'vertical', gap: 2 });
    tx(c, br, { fontSize: 12, fill: solid(T.sub) });
    tx(c, m, { fontSize: 13, fontWeight: 600, fontFamily: MONO, fill: solid(T.ink), width: 190, textGrowth: 'fixed-width' });
    tx(c, '原句：未填写', { fontSize: 12, fill: solid(T.faint) });
    if (bad) {
      area(r, '', { ph: '手工填写英文，或取消勾选', fs: 13, err: mode === 'error' ? null : null });
      area(r, '', { ph: '手工填写俄文（可以不填）', fs: 13 });
    } else if (mode === 'error' && i === 5) {
      area(r, '交流接触器 ' + en, { fs: 13, err: '一句话规格不能含中文' });
      area(r, ru, { fs: 13 });
    } else {
      area(r, en, { fs: 13, focus: i === 0 && mode !== 'error' });
      area(r, ru, { fs: 13 });
    }
    const bs = box(r, { width: 150, layout: 'vertical', gap: 4 });
    if (bad) label(bs, basis, T.st.warn, 'triangle-alert');
    else tx(bs, basis, { fontSize: 12, fill: solid(T.sub), width: 150, textGrowth: 'fixed-width', lineHeight: 1.5 });
    if (i < BATCH.length - 1) U.hr(b);
  });
  tx(b, '…还有 3 个', { fontSize: 12, fill: solid(T.faint) });
  const nt = box(f, { width: 'fill_container', layout: 'horizontal', gap: 6, alignItems: 'center' });
  if (mode === 'error') { icon(nt, 'circle-x', 14, T.st.err[0]); tx(nt, '写入 7 个，1 个被拒（见标红的一行），改好后可以再写入', { fontSize: 12, fill: solid(T.st.err[0]) }); }
  else { icon(nt, 'info', 14, T.sub); tx(nt, '已选 8 个 · 写入后发布预览自动重新检查', { fontSize: 12, fill: solid(T.sub) }); }
  textBtn(f, '放弃', null, T.sub); primaryBtn(f, mode === 'error' ? '再写入 1 个' : '确认写入 8 个');
}

detailPage(LIGHT, 'S1  商品运营详情 · 独立站 · 浅色');
blockStates(LIGHT, 'S1b 一句话规格状态 · 浅色');
singleConfirm(LIGHT, 'S2  单个确认 · 浅色');
singleConfirm(DARK, 'S2d 单个确认 · 深色');
previewPage(LIGHT, 'S3  发布预览缺规格 · 浅色');
batchModal(LIGHT, 'S4a 批量选择 · 浅色', 'pick');
batchModal(LIGHT, 'S4b 批量生成中 · 浅色', 'running');
batchModal(LIGHT, 'S4  批量确认 · 浅色', 'confirm');
batchModal(DARK, 'S4d 批量确认 · 深色', 'confirm');
batchModal(LIGHT, 'S4e 批量写入部分被拒 · 浅色', 'error');
