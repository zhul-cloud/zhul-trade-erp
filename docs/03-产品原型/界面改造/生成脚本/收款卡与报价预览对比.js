// 净利润正常时用正文色（profitColor），币种为报价币种。
// UI-139 第 7 批：PI 收款卡的登记入口（R53）、报价编辑态预览（R54）、报价 / PI / 询盘的「备注与附件」卡（R55，openspec quote-pi-inquiry-docs）、
// 系统配置分组设置页（R56）。第 2 版：按 UI 设计师评审修改（2026-12-09）——补深色、帮助图标用 info、令牌取 src/theme/palette.ts 实值；
// R53 下拉只列有权限且没露出的项；R54 按真实紧凑列与输入控件画、补抽屉打开态；R55 附件用 92 宽格子、询盘按现有「原始内容」卡；
// R56 目录照 FormSections（160 宽、左侧 2px 轨道）、搜索命中用主题色浅底、补无结果 / 修改浮层 / 只读等状态。
// 单号、金额、文件名为示意；配置项名称、说明、分组项数取自本机 sys_config。
try {
const CN = 'Noto Sans SC', NUM = 'Public Sans';
const S = (c) => [{ type: 'solid', color: c }];
const THEMES = {
  light: { dark: false, canvas: '#F4F6F8', card: '#FFFFFF', inset: '#F7F8FA', head: '#F9FAFB', line: '#E5E8EB', control: '#D3D5D8', ink: '#212B36', sub: '#3E4750', mute: '#637381', faint: '#919EAB',
    primary: '#FDA92D', primarySoft: '#FFF5E6', onPrimary: '#FFFFFF', green: '#22C55E', greenInk: '#0F8350', greenSoft: '#DCF6E5', orange: '#B76E00', orangeSoft: '#FFF2D6', red: '#FF5630', redInk: '#B71D18',
    neutralSoft: '#ECEEF0', neutral: '#56636F', mask: 'rgba(33,43,54,0.5)' },
  dark: { dark: true, canvas: '#0A0A0A', card: '#1A1A1A', inset: '#232323', head: '#222222', line: '#2A2A2A', control: '#4A4A4A', ink: '#F5F5F5', sub: '#E0E0E0', mute: '#A0A0A0', faint: '#6E6E6E',
    primary: '#FDA92D', primarySoft: '#3E311D', onPrimary: '#FFFFFF', green: '#22C55E', greenInk: '#22C55E', greenSoft: '#1B3525', orange: '#FFAB00', orangeSoft: '#3F3116', red: '#FF6A47', redInk: '#FF6A47',
    neutralSoft: '#2F2F2F', neutral: '#A0A0A0', mask: 'rgba(0,0,0,0.7)' },
};
let T = THEMES.light;
const SHADOW = [{ type: 'shadow', offsetX: 0, offsetY: 0, blur: 2, spread: 0, color: 'rgba(145,158,171,0.2)' }, { type: 'shadow', offsetX: 0, offsetY: 12, blur: 24, spread: -4, color: 'rgba(145,158,171,0.12)' }];
const MENU_SHADOW = [{ type: 'shadow', offsetX: 0, offsetY: 0, blur: 2, spread: 0, color: 'rgba(145,158,171,0.24)' }, { type: 'shadow', offsetX: -20, offsetY: 20, blur: 40, spread: -4, color: 'rgba(145,158,171,0.24)' }];

const tx = (p, content, o = {}) => {
  const c = o.c || T.sub;
  const n = { type: 'text', name: 'fill=' + c, content, fontFamily: o.num ? NUM : CN, fontSize: o.s || 14, fontWeight: o.w || 400, lineHeight: o.lh || 1.5, fill: S(c) };
  if (o.width) { n.width = o.width; n.textGrowth = 'fixed-width'; }
  return I(p, n);
};
const box = (p, o) => I(p, Object.assign({ type: 'frame', width: 'fit_content', height: 'fit_content' }, o));
const H = (p, gap, o) => box(p, Object.assign({ layout: 'horizontal', gap: gap || 0, alignItems: 'center' }, o));
const V = (p, gap, o) => box(p, Object.assign({ layout: 'vertical', gap: gap || 0 }, o));
const ic = (p, n, s, c) => { const w = box(p, { width: s, height: s + 2, layout: 'vertical', justifyContent: 'end' }); return I(w, { type: 'icon_font', name: 'fill=' + c, iconFontName: n, width: s, height: s, fill: S(c) }); };
const help = (p) => ic(p, 'info', 14, T.faint);
const fill = (p) => box(p, { width: 'fill_container', height: 1 });
const hr = (p, w) => box(p, { width: w || 'fill_container', height: 1, fill: S(T.line) });
const pill = (p, t, bg, fg, dot = true) => { const b = H(p, 6, { height: 22, padding: [0, 8], cornerRadius: 4, fill: S(bg) }); if (dot) box(b, { width: 6, height: 6, cornerRadius: 3, fill: S(fg) }); tx(b, t, { s: 12, w: 600, c: fg }); return b; };
const card = (p, o) => V(p, 0, Object.assign({ fill: S(T.card), cornerRadius: 10, effects: T.dark ? [] : SHADOW, stroke: T.dark ? { thickness: 1, align: 'inside', fill: S(T.line) } : undefined }, o));
const btn = (p, t, o = {}) => {
  const b = H(p, 6, { height: o.h || 36, padding: [0, o.pad || 14], cornerRadius: 8, fill: o.primary ? S(T.primary) : undefined, stroke: o.primary || o.text ? undefined : { thickness: 1, align: 'inside', fill: S(T.control) } });
  if (o.icon) ic(b, o.icon, 14, o.primary ? T.onPrimary : (o.c || T.ink));
  tx(b, t, { s: 14, c: o.primary ? T.onPrimary : (o.c || T.ink), w: o.primary ? 600 : 400 });
  if (o.caret) ic(b, 'chevron-down', 14, T.mute);
  return b;
};
const textBtn = (p, t, icon) => { const b = H(p, 4, { height: 28, padding: [0, 6], cornerRadius: 6 }); if (icon) ic(b, icon, 14, T.ink); tx(b, t, { s: 13, c: T.ink }); return b; };
const input = (p, w, v, o = {}) => { const b = H(p, 6, { width: w, height: o.h || 32, padding: [0, 10], cornerRadius: 8, fill: S(T.card), stroke: { thickness: 1, align: 'inside', fill: S(o.focus ? T.primary : T.control) } }); if (o.icon) ic(b, o.icon, 14, T.mute); tx(b, v, { s: o.s || 13, c: o.ph ? T.faint : T.ink, num: !o.ph }); fill(b); if (o.suffix) tx(b, o.suffix, { s: 12, c: T.mute }); return b; };
const intro = (root, title, para) => { tx(root, title, { s: 20, w: 600, c: '#212B36' }); tx(root, para, { s: 13, c: '#3E4750', width: 1240, lh: 1.7 }); };
const variant = (row, title, good, note, w, build) => {
  const col = V(row, 10, { width: w });
  const h = H(col, 8); tx(h, title, { s: 16, w: 600, c: '#212B36' });
  if (good) { const b = H(h, 0, { height: 22, padding: [0, 8], cornerRadius: 4, fill: S('#DCF6E5') }); tx(b, '推荐', { s: 12, w: 600, c: '#0F8350' }); }
  tx(col, note, { s: 13, c: '#3E4750', width: w, lh: 1.7 });
  const stage = V(col, 0, { width: w, padding: 16, cornerRadius: 12, fill: S(T.canvas) });
  build(stage);
};
const menu = (p, items, w) => {
  const m = V(p, 0, { width: w || 200, padding: 4, cornerRadius: 8, fill: S(T.dark ? T.head : T.card), effects: T.dark ? [] : MENU_SHADOW, stroke: T.dark ? { thickness: 1, align: 'inside', fill: S(T.line) } : undefined });
  for (const [i, t] of items) { const r = H(m, 8, { width: 'fill_container', height: 36, padding: [0, 10], cornerRadius: 6 }); ic(r, i, 14, T.mute); tx(r, t, { s: 14, c: T.ink }); }
  return m;
};

// ================= R53 PI 收款卡 =================
const kv = (p, k, v, c, w) => { const r = H(p, 0, { width: 'fill_container', height: 26 }); tx(r, k, { s: 13, c: T.mute }); fill(r); tx(r, v, { s: 13, c: c || T.ink, num: true, w: w || 600 }); return r; };
// mode: current / currentDone / sales / finance / financeFee / done / emptyFinance
const receiptCard = (p, mode) => {
  const done = mode === 'done' || mode === 'currentDone';
  const c = card(p, { width: 340, padding: 20, gap: 12 });
  const h = H(c, 8); tx(h, '收款', { s: 16, w: 600, c: T.ink }); help(h);
  if (done) pill(h, '已到账', T.greenSoft, T.green); else if (mode === 'emptyFinance') pill(h, '未付款', T.neutralSoft, T.neutral); else pill(h, '部分到账', T.orangeSoft, T.orange);
  const sum = V(c, 0, { width: 'fill_container', padding: [8, 14], cornerRadius: 12, fill: S(T.inset) });
  kv(sum, 'PI 合计', 'USD 2,480.00');
  const got = done ? 'USD 2,480.00' : mode === 'emptyFinance' ? 'USD 0.00' : 'USD 1,000.00';
  kv(sum, '已到账', got, T.green);
  if (mode === 'financeFee') kv(sum, '平台手续费', 'USD 30.00', T.orange);
  kv(sum, '银行中转差额', 'USD 0.00');
  kv(sum, '剩余', done ? 'USD 0.00' : mode === 'emptyFinance' ? 'USD 2,480.00' : mode === 'financeFee' ? 'USD 1,450.00' : 'USD 1,480.00', done ? T.green : T.orange);
  if (mode === 'financeFee') { const d = V(sum, 0, { width: 'fill_container', padding: [8, 0, 0, 0] }); hr(d); const r = H(d, 4, { width: 'fill_container', height: 30 }); tx(r, '实收人民币', { s: 13, c: T.mute }); help(r); fill(r); tx(r, 'CNY 7,104.00', { s: 13, num: true, w: 600, c: T.ink }); }
  if (mode === 'current' || mode === 'currentDone') {
    const r1 = V(c, 8);
    const a = H(r1, 8); btn(a, '上传水单', { icon: 'upload' }); btn(a, '认领到账', { icon: 'inbox' });
    const b = H(r1, 8); btn(b, '登记平台收款', { icon: 'store' }); btn(b, '登记到账', { icon: 'landmark' });
  } else if (mode === 'sales') {
    const a = H(c, 8); btn(a, '上传水单', { icon: 'upload' }); btn(a, '其他方式', { caret: true });
  } else if (mode === 'finance' || mode === 'financeFee' || mode === 'emptyFinance') {
    const a = H(c, 8); btn(a, '登记到账', { icon: 'landmark' }); btn(a, '其他方式', { caret: true });
  }
  hr(c);
  const rh = H(c, 6, { width: 'fill_container' }); tx(rh, '收款记录', { s: 13, w: 600, c: T.ink });
  if (mode !== 'emptyFinance') tx(rh, done ? '2' : '1', { s: 13, c: T.mute });
  fill(rh); if (mode === 'done') textBtn(rh, '补登收款', 'plus');
  if (mode === 'emptyFinance') { tx(c, '还没有收款记录', { s: 13, c: T.mute }); return c; }
  const rec = (name, amt, when) => { const r = V(c, 2, { width: 'fill_container' }); const l = H(r, 8, { width: 'fill_container' }); ic(l, 'landmark', 14, T.mute); tx(l, name, { s: 13, w: 600, c: T.ink }); fill(l); tx(l, amt, { s: 13, num: true, w: 600, c: T.ink }); tx(r, when, { s: 12, c: T.mute }); };
  if (done) rec('到账', 'USD 1,480.00', '2026-12-04 · 财务 李娜确认');
  rec('到账', 'USD 1,000.00', '2026-11-28 · 财务 李娜确认');
  return c;
};
const R53 = (dark) => {
  T = dark ? THEMES.dark : THEMES.light;
  const root = I(null, { type: 'frame', name: dark ? 'R53d PI收款卡登记入口-深色' : 'R53 PI收款卡登记入口对比', layout: 'vertical', gap: 32, padding: [32, 40], width: 'fit_content', fill: S('#FFFFFF') });
  if (!dark) {
    intro(root, 'PI 收款卡的登记入口（R53）',
      '现状：只要有任一权限，4 个同级按钮常显，已全部到账（剩余 USD 0.00）时也一样。方案 B：剩余大于 0 时按角色只露 1 个常用入口——有确认到账权限的（财务）露「登记到账」，只有上传水单权限的（业务员）露「上传水单」；其余有权限的收进「其他方式」下拉，只剩一项时直接作为第二个按钮，不做只有一项的下拉。剩余为 0 时不显示登记入口，状态只在卡头写一次；确需补登从「收款记录」标题右侧的「补登收款」进入，登记时照现有说法提示「多收 USD x，将记为预收」。销售订单的收款卡按同一规则改。按钮高 36，卡内用次按钮（页头的「转成订单」才是主按钮）。');
    const row = H(root, 24, { alignItems: 'start' });
    variant(row, 'A 现状', false, '部分到账、已全部到账都常显 4 个按钮。', 372, (s) => { const g = V(s, 16); receiptCard(g, 'current'); receiptCard(g, 'currentDone'); });
    variant(row, 'B 按角色露 1 个入口', true, '左：业务员（可上传水单、认领、登记平台收款），下拉展开。中：财务（可确认到账），含平台手续费与实收人民币。右上：已全部到账。右下：财务看还没有收款的 PI。', 1120, (s) => {
      const g = H(s, 16, { alignItems: 'start' });
      const l = V(g, 8); receiptCard(l, 'sales'); const mw = H(l, 0, { padding: [0, 0, 0, 120] }); menu(mw, [['inbox', '认领到账'], ['store', '登记平台收款']], 200);
      const m = V(g, 16); receiptCard(m, 'financeFee');
      const r = V(g, 16); receiptCard(r, 'done'); receiptCard(r, 'emptyFinance');
    });
  } else {
    tx(root, 'PI 收款卡（R53 深色）', { s: 20, w: 600, c: '#212B36' });
    const row = H(root, 24, { alignItems: 'start' });
    variant(row, 'B 深色', true, '卡片、凹格、下拉按深色令牌；金额加粗用原色。', 1120, (s) => {
      const g = H(s, 16, { alignItems: 'start' });
      const l = V(g, 8); receiptCard(l, 'sales'); const mw = H(l, 0, { padding: [0, 0, 0, 120] }); menu(mw, [['inbox', '认领到账'], ['store', '登记平台收款']], 200);
      receiptCard(g, 'financeFee'); receiptCard(g, 'done');
    });
  }
  T = THEMES.light;
};
R53(false); R53(true);

// ================= R54 报价编辑态预览 =================
const ROWS = [
  ['6ES7214-1AG40-0XB0', '西门子 · PLC', '2', 'CNY 1,860.00', '毛利率', '20', '325.40', 'CNY 2,325.00', 'USD 650.80', '净利 USD 130.52'],
  ['3RT2026-1AP00', '西门子 · 接触器', '10', 'CNY 96.00', '毛利率', '25', '17.90', 'CNY 128.00', 'USD 179.00', '净利 USD 44.73'],
  ['E3Z-D61', '欧姆龙 · 光电', '5', 'CNY 158.00', '加价', '60', '30.50', 'CNY 218.00', 'USD 152.50', '净利 USD 42.01'],
];
// 紧凑列（quotation/detail.tsx compact）：# 44、型号 170（品牌品类在第二行，行前展开按钮编辑货况货期、质保、描述）、数量 68、采购成本价 116、定价方式 150、售价 132、小计 · 净利润 124
const quoteTable = (p, w, modelW, clip) => {
  const cols = [['#', 44], ['型号', modelW], ['数量', 68], ['采购成本价', 116], ['定价方式', 150], ['售价', 132], ['小计 · 净利润', 124]];
  const t = V(p, 0, { width: w, clipContent: !!clip });
  const head = H(t, 0, { width: 'fit_content', height: 40, fill: S(T.head) });
  for (const [n, cw] of cols) { const c = H(head, 0, { width: cw, height: 40, padding: [0, 10] }); tx(c, n, { s: 13, w: 600, c: T.sub }); }
  for (const r of ROWS.concat([])) {
    const row = H(t, 0, { width: 'fit_content', height: 60 });
    const cell = (cw, o) => V(row, 2, Object.assign({ width: cw, padding: [0, 10], justifyContent: 'center', height: 'fill_container' }, o || {}));
    const n0 = cell(44); const nr = H(n0, 4); ic(nr, 'chevron-right', 12, T.mute); tx(nr, String(ROWS.indexOf(r) + 1), { s: 13, c: T.mute, num: true });
    const m = cell(modelW); tx(m, r[0], { s: 13, c: T.ink, num: true }); tx(m, r[1], { s: 12, c: T.mute });
    const q = cell(68); input(q, 48, r[2]);
    const cst = cell(116); tx(cst, r[3], { s: 13, c: T.ink, num: true });
    const pr = cell(150); const prr = H(pr, 6); const sel = H(prr, 4, { height: 32, padding: [0, 8], cornerRadius: 8, stroke: { thickness: 1, align: 'inside', fill: S(T.control) } }); tx(sel, r[4], { s: 13, c: T.ink }); ic(sel, 'chevron-down', 12, T.mute); input(prr, 54, r[5], { suffix: r[4] === '毛利率' ? '%' : '' });
    const sp = cell(132); input(sp, 108, r[6], { suffix: 'USD' }); tx(sp, r[7], { s: 12, c: T.mute, num: true });
    const sb = cell(124); tx(sb, r[8], { s: 13, c: T.ink, num: true, w: 600 }); tx(sb, r[9], { s: 12, c: T.sub, num: true });
    hr(t, Math.max(w, 44 + modelW + 590));
  }
  return t;
};
// 方案 B：采购成本价并到定价方式第二行
const quoteTableB = (p, w) => {
  const cols = [['#', 44], ['型号', 116], ['数量', 60], ['定价方式 · 成本', 154], ['售价', 126], ['小计 · 净利润', 124]];
  const t = V(p, 0, { width: w });
  const head = H(t, 0, { width: 'fit_content', height: 40, fill: S(T.head) });
  for (const [n, cw] of cols) { const c = H(head, 0, { width: cw, height: 40, padding: [0, 10] }); tx(c, n, { s: 13, w: 600, c: T.sub }); }
  ROWS.forEach((r, k) => {
    const row = H(t, 0, { width: 'fit_content', height: 64 });
    const cell = (cw) => V(row, 2, { width: cw, padding: [0, 10], justifyContent: 'center', height: 'fill_container' });
    const n0 = cell(44); const nr = H(n0, 4); ic(nr, 'chevron-right', 12, T.mute); tx(nr, String(k + 1), { s: 13, c: T.mute, num: true });
    const m = cell(116); tx(m, r[0].length > 11 ? r[0].slice(0, 10) + '…' : r[0], { s: 13, c: T.ink, num: true }); tx(m, r[1], { s: 12, c: T.mute });
    const q = cell(60); input(q, 40, r[2]);
    const pr = cell(154); const prr = H(pr, 6); const sel = H(prr, 4, { height: 32, padding: [0, 8], cornerRadius: 8, stroke: { thickness: 1, align: 'inside', fill: S(T.control) } }); tx(sel, r[4], { s: 13, c: T.ink }); ic(sel, 'chevron-down', 12, T.mute); input(prr, 50, r[5]); tx(pr, '成本 ' + r[3], { s: 12, c: T.mute, num: true });
    const sp = cell(126); input(sp, 100, r[6], { suffix: 'USD' }); tx(sp, r[7], { s: 12, c: T.mute, num: true });
    const sb = cell(124); tx(sb, r[8], { s: 13, c: T.ink, num: true, w: 600 }); tx(sb, r[9], { s: 12, c: T.sub, num: true });
    hr(t, 624);
  });
  return t;
};
const itemsCard = (p, w, modelW, withBtns, clip, variantB) => {
  const m = card(p, { width: w, padding: 20, gap: 12 });
  const h = H(m, 8, { width: 'fill_container' }); tx(h, '型号明细', { s: 16, w: 600, c: T.ink }); tx(h, '3', { s: 13, c: T.mute }); fill(h);
  if (withBtns) { btn(h, '预览报价单', { icon: 'eye' }); btn(h, '报价策略', { caret: true }); }
  if (variantB) quoteTableB(m, w - 40); else quoteTable(m, w - 40, modelW, clip);
  return m;
};
const docMock = (p, w) => {
  const pg = V(p, 8, { width: w, padding: [18, 16], fill: S('#FFFFFF'), cornerRadius: 2, stroke: { thickness: 1, align: 'inside', fill: S('#E5E8EB') } });
  const h = H(pg, 8, { width: 'fill_container' }); box(h, { width: 28, height: 28, cornerRadius: 4, fill: S('#FDA92D') }); fill(h); tx(h, 'QUOTATION', { s: 13, w: 700, c: '#212B36' });
  tx(pg, 'QT20261209001 · Rev.2', { s: 9, c: '#637381', num: true });
  for (let i = 0; i < 2; i++) box(pg, { width: 'fill_container', height: 6, cornerRadius: 2, fill: S('#ECEEF0') });
  const th = box(pg, { width: 'fill_container', height: 12, fill: S('#F4F6F8') });
  for (let i = 0; i < 3; i++) { const r = H(pg, 6, { width: 'fill_container' }); box(r, { width: 70, height: 6, cornerRadius: 2, fill: S('#DFE3E8') }); fill(r); box(r, { width: 36, height: 6, cornerRadius: 2, fill: S('#DFE3E8') }); }
  const tot = H(pg, 0, { width: 'fill_container' }); fill(tot); tx(tot, 'Total USD 982.30', { s: 9, w: 700, c: '#212B36', num: true });
  return pg;
};
const previewCard = (p, w, h) => {
  const c = card(p, { width: w, height: h, padding: 20, gap: 12 });
  const t = H(c, 8, { width: 'fill_container' }); tx(t, '预览', { s: 16, w: 600, c: T.ink }); fill(t); tx(t, '收起预览', { s: 13, c: T.mute });
  tx(c, '已更新 14:32:08', { s: 12, c: T.mute, num: true });
  const st = V(c, 0, { width: 'fill_container', height: 'fill_container', padding: 12, cornerRadius: 6, fill: S(T.inset), alignItems: 'center' });
  docMock(st, w - 64);
  return c;
};
const R54 = (dark) => {
  T = dark ? THEMES.dark : THEMES.light;
  const root = I(null, { type: 'frame', name: dark ? 'R54d 报价编辑态预览-深色' : 'R54 报价编辑态预览对比', layout: 'vertical', gap: 32, padding: [32, 40], width: 'fit_content', fill: S('#FFFFFF') });
  if (!dark) {
    intro(root, '报价编辑态的预览与型号明细（R54，1366 宽，主栏约 1003）',
      '现状：屏幕 ≥1200 就把预览并排放在右边（至少 340 宽），明细卡只剩约 663，紧凑列合计约 804，售价贴着右边缘、「小计 · 净利润」在可见区外。不开预览时用完整列（加货况 · 货期、质保、净利润分列）合计约 1318，在 1003 宽里照样要横向滚动。方案 A：按版面宽度判断（容器查询，同 DocColumns）——主栏放得下明细的最小宽度（约 980）再加预览 340 时才并排；放不下时预览收成卡头的「预览报价单」按钮，点开右侧只读预览抽屉（有遮罩、Esc 关闭、可放大），编辑时不遮挡明细；版面放不下完整列时一律用紧凑列，货况 · 货期、质保、描述照现在一样点行前的展开按钮编辑，型号列吃掉多出的宽度。原来的「显示预览」偏好只管宽版面是否并排展开，窄版面不自动打开抽屉。方案 B：保留并排、把采购成本价并到定价方式第二行，型号只剩约 116，长型号要省略，每行三行信息，不推荐。');
    const r1 = H(root, 24, { alignItems: 'start' });
    variant(r1, 'A 现状（1366）', false, '明细卡 663 宽，右侧两列被挤出可见区，要横向滚动。', 1040, (s) => {
      const g = H(s, 16, { alignItems: 'start' });
      itemsCard(g, 663, 170, false, true);
      previewCard(g, 330, 330);
    });
    const r2 = H(root, 24, { alignItems: 'start' });
    variant(r2, 'B 方案 A：预览收进抽屉', true, '明细拿到整宽，紧凑列全部可见，型号列 330。卡头「预览报价单」打开只读抽屉。', 1040, (s) => { itemsCard(s, 1003, 330, true); });
    const r3 = H(root, 24, { alignItems: 'start' });
    variant(r3, 'B 的抽屉打开时', true, '只读预览抽屉宽 480，盖住页面右侧，遮罩下的明细不能编辑；关掉抽屉回到原位置继续改。', 1040, (s) => {
      const pg = H(s, 0, { width: 1003, height: 560, alignItems: 'start', clipContent: true, fill: S(T.mask) });
      const under = V(pg, 0, { width: 523, height: 560, clipContent: true, opacity: 0.35 }); itemsCard(under, 1003, 330, true);
      const dr = V(pg, 12, { width: 480, height: 560, padding: 20, fill: S(T.card) });
      const dh = H(dr, 8, { width: 'fill_container' }); tx(dh, '报价单预览', { s: 16, w: 600, c: T.ink }); fill(dh); textBtn(dh, '放大查看', 'maximize-2'); ic(dh, 'x', 18, T.mute);
      tx(dr, '已更新 14:32:08 · Rev.2 编辑中', { s: 12, c: T.mute });
      const st = V(dr, 12, { width: 'fill_container', height: 'fill_container', padding: 16, cornerRadius: 6, fill: S(T.inset), alignItems: 'center' });
      docMock(st, 380);
    });
    const r4 = H(root, 24, { alignItems: 'start' });
    variant(r4, 'C 方案 B：保留并排、收窄明细', false, '型号列约 116，长型号省略；定价方式第二行放采购成本价，每行三行信息。', 1040, (s) => {
      const g = H(s, 16, { alignItems: 'start' });
      itemsCard(g, 663, 116, false, true, true);
      previewCard(g, 330, 330);
    });
  } else {
    tx(root, '报价编辑态（R54 深色）', { s: 20, w: 600, c: '#212B36' });
    const r = H(root, 24, { alignItems: 'start' });
    variant(r, '方案 A 深色', true, '表头用卡内浅灰（head），输入框描边 control。', 1040, (s) => { itemsCard(s, 1003, 330, true); });
  }
  T = THEMES.light;
};
R54(false); R54(true);

// ================= R55 备注与附件卡 =================
const tile = (p, icon, name, o = {}) => {
  const c = V(p, 4, { width: 92 });
  const t = H(c, 0, { width: 92, height: 92, cornerRadius: 10, fill: S(o.img ? (T.dark ? '#2E3A46' : '#C9D3DC') : T.inset), stroke: { thickness: 1, align: 'inside', fill: S(T.line) }, justifyContent: 'center' });
  ic(t, icon, o.img ? 22 : 26, o.img ? '#FFFFFF' : (o.excel ? T.greenInk : T.redInk));
  tx(c, name, { s: 12, c: T.sub, width: 92 });
  return c;
};
const infoGrid = (p, items, w) => {
  const c = card(p, { width: w, padding: 20, gap: 14 });
  tx(c, '基本信息', { s: 16, w: 600, c: T.ink });
  const g = H(c, 16, { width: 'fill_container', alignItems: 'start' });
  for (const [k, v] of items) { const cell = V(g, 4, { width: Math.floor((w - 40 - 16 * (items.length - 1)) / items.length) }); tx(cell, k, { s: 12, c: T.mute }); tx(cell, v, { s: 14, c: T.ink, width: Math.floor((w - 40 - 16 * (items.length - 1)) / items.length) }); }
  return c;
};
// mode: normal / empty / void
const filesCard = (p, hint, remark, files, mode, w) => {
  w = w || 640;
  const ro = mode === 'void';
  const c = card(p, { width: w, padding: 20, gap: 12 });
  const h = H(c, 8, { width: 'fill_container' }); tx(h, '备注与附件', { s: 16, w: 600, c: T.ink }); if (files.length) tx(h, String(files.length), { s: 13, c: T.mute }); fill(h);
  if (!ro) textBtn(h, '上传', 'upload');
  const rb = V(c, 4, { width: 'fill_container', padding: [10, 12], cornerRadius: 8, fill: S(T.inset) });
  if (hint && remark) { const hr2 = H(rb, 4); ic(hr2, 'eye-off', 12, T.mute); tx(hr2, '客户看不到', { s: 12, c: T.mute }); }
  const rl = H(rb, 8, { width: 'fill_container', alignItems: 'start' }); tx(rl, remark || (hint ? '没有内部备注' : '没有备注'), { s: 13, c: remark ? T.ink : T.mute, width: w - 90 }); fill(rl); if (!ro) ic(rl, 'pencil', 14, T.mute);
  if (files.length) { const g = H(c, 12, { width: 'fill_container', alignItems: 'start' }); for (const f of files) tile(g, f[0], f[1], f[2]); }
  return c;
};
const R55 = (dark) => {
  T = dark ? THEMES.dark : THEMES.light;
  const root = I(null, { type: 'frame', name: dark ? 'R55d 备注与附件-深色' : 'R55 报价PI询盘备注与附件', layout: 'vertical', gap: 32, padding: [32, 40], width: 'fit_content', fill: S('#FFFFFF') });
  if (!dark) {
    intro(root, '报价单、PI、询盘单的「备注与附件」卡（R55，openspec quote-pi-inquiry-docs）',
      '三张单据都用公共的「备注与附件」卡（DocFilesCard），放在主栏最后，附件是 92 宽的缩略图格子、文件名在格子下，悬停出现删除。报价单、PI 卡里的备注是内部备注：组件新增 remarkHint，有内容时在备注框顶部写一行「客户看不到」（eye-off 图标，锁形图标已用来表示只读），为空时只写「没有内部备注」。表头原有的备注会印在单据上，在基本信息里标成「备注（印在单据上）」，三张单据与提案用同一个说法。已作废的单据卡片只读：没有上传入口和铅笔。询盘单：现有「原始内容」卡（原文正文加录入、追加时的附件，供 AI 解析）不变；询盘备注从基本信息挪进「备注与附件」卡，基本信息里不再重复；卡里的附件只列录入之后补充的资料。备注和补充附件按询盘负责人的数据范围可见，和询盘详情一致（原始附件「采购看不到」的规则不变）。');
    const r1 = H(root, 24, { alignItems: 'start' });
    variant(r1, '报价单', false, '上：基本信息里的对外备注。下：备注与附件卡（内部备注 + 2 个附件）。', 672, (s) => {
      const g = V(s, 16);
      infoGrid(g, [['币种 · 汇率', 'USD · 7.150000'], ['贸易术语', 'DAP Dubai'], ['有效期至', '2026-12-24'], ['备注（印在单据上）', 'Lead time subject to stock.']], 640);
      filesCard(g, true, '客户要求 12 月底前到货，底价 USD 420，不能再降', [['image', '客户确认截图.png', { img: true }], ['file-spreadsheet', '核价表-1209.xlsx', { excel: true }]], 'normal');
    });
    variant(r1, 'PI', false, '上：发送后补客户签回的 PI。下：已作废，只读。', 672, (s) => {
      const g = V(s, 16);
      filesCard(g, true, '客户分两批付款，已口头确认', [['file-text', 'PI-signed.pdf']], 'normal');
      filesCard(g, true, '', [], 'void');
    });
    const r2 = H(root, 24, { alignItems: 'start' });
    variant(r2, '询盘单', false, '「原始内容」卡照现在；最后是备注与附件卡（只列补充的资料）。', 672, (s) => {
      const g = V(s, 16);
      const raw = card(g, { width: 640, padding: 20, gap: 12 }); tx(raw, '原始内容', { s: 16, w: 600, c: T.ink });
      tx(raw, 'Hi, please quote the following items with lead time:\n6ES7214-1AG40-0XB0 x2\n3RT2026-1AP00 x10', { s: 14, c: T.sub, width: 600, lh: 1.7 });
      const rg = H(raw, 12, { alignItems: 'start' }); tile(rg, 'file-spreadsheet', 'RFQ-1204.xlsx', { excel: true }); tile(rg, 'image', '铭牌-01.jpg', { img: true });
      filesCard(g, false, '客户是老客户的子公司，报价抄送采购经理', [['image', '现场照片.jpg', { img: true }]], 'normal');
    });
  } else {
    tx(root, '备注与附件卡（R55 深色）', { s: 20, w: 600, c: '#212B36' });
    const r = H(root, 24, { alignItems: 'start' });
    variant(r, '深色', false, '卡片与备注框按深色令牌。', 672, (s) => {
      filesCard(s, true, '客户要求 12 月底前到货，底价 USD 420，不能再降', [['image', '客户确认截图.png', { img: true }], ['file-spreadsheet', '核价表-1209.xlsx', { excel: true }]], 'normal');
    });
  }
  T = THEMES.light;
};
R55(false); R55(true);

// ================= R56 系统配置分组设置页 =================
const sw = (p, on) => { const t = H(p, 0, { width: 40, height: 22, cornerRadius: 11, padding: 2, fill: S(on ? T.primary : T.control), justifyContent: on ? 'end' : 'start' }); box(t, { width: 18, height: 18, cornerRadius: 9, fill: S('#FFFFFF') }); return t; };
const hlText = (p, text, hl, o) => {
  if (!hl || !text.includes(hl)) return tx(p, text, o);
  const nm = H(p, 0); const parts = text.split(hl);
  parts.forEach((part, i) => { if (part) tx(nm, part, o); if (i < parts.length - 1) { const m = H(nm, 0, { padding: [0, 2], cornerRadius: 3, fill: S(T.primarySoft) }); tx(m, hl, o); } });
  return nm;
};
// it: { name, remark, value, bool, by, text, readonly, editing, keyTip, img, json }
const setRow = (p, it, hl, ro) => {
  const r = H(p, 24, { width: 'fill_container', padding: [14, 0], alignItems: 'start' });
  const l = V(r, 2, { width: 'fill_container' });
  const nl = H(l, 6); hlText(nl, it.name, hl, { s: 14, w: 600, c: T.ink }); help(nl);
  hlText(l, it.remark, hl, { s: 13, c: T.mute });
  if (it.by) tx(l, it.by, { s: 12, c: T.mute });
  if (it.keyTip) { const tip = H(l, 8, { padding: [6, 10], cornerRadius: 6, fill: S(T.dark ? '#333333' : '#212B36') }); tx(tip, '配置键：' + it.keyTip, { s: 12, c: '#FFFFFF', num: true }); ic(tip, 'copy', 12, '#FFFFFF'); }
  const v = H(r, 12, { width: 320, justifyContent: 'end', alignItems: 'start' });
  if (it.bool !== undefined) { if (ro) tx(v, it.bool ? '开启' : '关闭', { s: 14, c: T.ink }); else sw(v, it.bool); return r; }
  if (it.img) { const th = H(v, 0, { width: 40, height: 40, cornerRadius: 8, fill: S(T.inset), stroke: { thickness: 1, align: 'inside', fill: S(T.line) }, justifyContent: 'center' }); ic(th, 'image', 18, T.mute); }
  else tx(v, it.value, { s: 14, c: it.unset ? T.mute : T.ink, num: !it.text, width: it.text ? 230 : undefined });
  if (!ro) textBtn(v, it.img ? '更换' : '修改');
  return r;
};
const section = (p, title, n, items, hl, ro, extra) => {
  const c = card(p, { width: 'fill_container', padding: [16, 24], gap: 0 });
  const h = H(c, 8, { padding: [0, 0, 4, 0] }); tx(h, title, { s: 16, w: 600, c: T.ink }); tx(h, String(n), { s: 13, c: T.mute });
  items.forEach((it, i) => { if (i) hr(c); setRow(c, it, hl, ro); });
  if (extra) extra(c);
  return c;
};
const toc = (p, groups, active) => {
  const n = V(p, 0, { width: 160 });
  for (const [g, c] of groups) {
    const on = g === active;
    const r = H(n, 6, { width: 'fill_container', height: 36 });
    box(r, { width: 2, height: 36, fill: S(on ? T.primary : T.line) });
    const t = H(r, 6, { width: 'fill_container', padding: [0, 8, 0, 12] }); tx(t, g, { s: 14, c: on ? T.ink : T.mute, w: on ? 600 : 400 }); fill(t); if (c !== undefined) tx(t, String(c), { s: 13, c: T.mute, num: true });
  }
  return n;
};
const pageHead = (p, kw, platform) => {
  const h = H(p, 12, { width: 'fill_container' }); tx(h, '系统配置', { s: 20, w: 600, c: T.ink }); help(h); fill(h);
  if (platform) btn(h, '新增自定义配置', { icon: 'plus', h: 40 });
  input(h, 280, kw || '搜索设置名称或说明', { h: 40, s: 14, icon: 'search', ph: !kw, focus: !!kw });
};
const GROUPS = [['客户', 15], ['询价', 5], ['报价', 6], ['销售', 18], ['采购', 2], ['财务', 3], ['基础', 4], ['视频', 1], ['系统', 5]];
const CUSTOMER = [
  { name: '经营等级 R 分界（天）', remark: '距最近订单天数，依次为 5/4/3/2 分的上限，超过最后一个为 1 分', value: '5 分 ≤30 · 4 分 ≤90 · 3 分 ≤180 · 2 分 ≤365 天' },
  { name: '经营等级权重 R,F,M', remark: '综合分数 = R×权重 + F×权重 + M×权重', value: 'R 0.3 · F 0.4 · M 0.3', by: '张敏 · 12-02 修改' },
  { name: '问法：电源电压', remark: '档案补全「只能问客户」显示的英文问法，可按公司习惯修改', value: 'What supply voltage and frequency does your plant use?', text: true },
];
const INQUIRY = (o = {}) => [
  { name: '询价任务自动分配', remark: '开启后新任务按分配规则自动分配', bool: false },
  Object.assign({ name: '询价任务超时（小时）', remark: '分配后超过该时长仍未回齐即标记超时', value: '24 小时' }, o),
];
const R56 = (dark) => {
  T = dark ? THEMES.dark : THEMES.light;
  const root = I(null, { type: 'frame', name: dark ? 'R56d 系统配置-深色' : 'R56 系统配置分组设置页', layout: 'vertical', gap: 32, padding: [32, 40], width: 'fit_content', fill: S('#FFFFFF') });
  if (!dark) {
    intro(root, '系统配置改成分组设置页（R56，1366 宽内容区）',
      '现状是通用的键值表（本机 59 项分 3 页），改一个值要开一次弹窗，开关不能就地拨。改成设置页：左侧用现有的分区目录（FormSections 同款，160 宽、左侧 2px 轨道、当前项主题色指示条），按业务流程排：客户 → 询价 → 报价 → 销售 → 采购 → 财务 → 基础 → 视频 → 系统；只有 1–2 项的单据、商品、供应并进「基础」（沿用两个字的分组名）。右侧按分组成节、不分页；每项一行，左边名称和说明，帮助图标里只放「配置键：xxx」并可复制；右边是格式化后的值（经营等级沿用现有写法）加墨色「修改」文字按钮，点开小浮层就地改（复用现有分段输入）；JSON 类（报价策略分层毛利、现货优势品牌）点「修改」开弹窗；Logo 类显示缩略图和「更换」；加密项只写「已设置」。是非类直接用开关，切换后提示「已关闭 xx · 撤销」。改过的项在说明下写「谁 · 什么时候改的」（初始化写入的不算）；需要重启才生效的项在名称后加中性灰「重启后生效」。没有修改权限时不显示「修改」，开关换成「开启 / 关闭」文字。「新增自定义配置」只对平台管理员显示，放页头。搜索在页内过滤，名称和说明里的命中都用主题色浅底高亮，目录只列有命中的组并写命中数；没有结果时写「没有找到“xx”」加「清除关键词」。');
    const r1 = H(root, 24, { alignItems: 'start' });
    variant(r1, '默认状态（平台管理员）', true, '目录停在「客户」；询价任务超时的「修改」浮层打开；询价任务自动分配的帮助图标悬停显示配置键。', 1120, (s) => {
      const pg = V(s, 16, { width: 1088 });
      pageHead(pg, '', true);
      const b = H(pg, 24, { width: 'fill_container', alignItems: 'start' });
      toc(b, GROUPS, '客户');
      const right = V(b, 16, { width: 'fill_container' });
      section(right, '客户', 15, CUSTOMER);
      section(right, '询价', 5, [{ name: '询价任务自动分配', remark: '开启后新任务按分配规则自动分配', bool: false, keyTip: 'inquiry.sourcing.auto-assign' }, { name: '询价任务超时（小时）', remark: '分配后超过该时长仍未回齐即标记超时', value: '24 小时' }], null, false, (c) => {
        const pop = H(c, 0, { width: 'fill_container', justifyContent: 'end' });
        const m = V(pop, 10, { width: 280, padding: 14, cornerRadius: 10, fill: S(T.dark ? T.head : T.card), effects: T.dark ? [] : MENU_SHADOW, stroke: T.dark ? { thickness: 1, align: 'inside', fill: S(T.line) } : undefined });
        tx(m, '询价任务超时', { s: 14, w: 600, c: T.ink }); input(m, 'fill_container', '24', { suffix: '小时', focus: true });
        const f = H(m, 8, { width: 'fill_container', justifyContent: 'end' }); btn(f, '取消', { h: 32, pad: 12 }); btn(f, '保存', { primary: true, h: 32, pad: 12 });
      });
    });
    const r2 = H(root, 24, { alignItems: 'start' });
    variant(r2, '搜索「超时」', false, '名称、说明里的命中都高亮；目录只列有命中的组。', 1120, (s) => {
      const pg = V(s, 16, { width: 1088 });
      pageHead(pg, '超时', true);
      const b = H(pg, 24, { width: 'fill_container', alignItems: 'start' });
      toc(b, [['询价', 2], ['采购', 1]], '询价');
      const right = V(b, 16, { width: 'fill_container' });
      section(right, '询价', 2, [
        { name: '询价任务超时（小时）', remark: '分配后超过该时长仍未回齐即标记超时', value: '24 小时' },
        { name: '紧急询价任务超时（小时）', remark: '紧急任务分配后超过该时长仍未回齐即标记超时', value: '4 小时' },
      ], '超时');
      section(right, '采购', 1, [{ name: '采购需求超时小时数', remark: '订单生成后超过这么多小时还没下单的采购需求在列表中标红', value: '24 小时' }], '超时');
    });
    const r3 = H(root, 24, { alignItems: 'start' });
    variant(r3, '没有结果', false, '目录收起，正文写结论和去处。', 544, (s) => {
      const pg = V(s, 16, { width: 512 });
      const h = H(pg, 12, { width: 'fill_container' }); tx(h, '系统配置', { s: 20, w: 600, c: T.ink }); fill(h); input(h, 220, '运费', { h: 40, s: 14, icon: 'search', focus: true });
      const c = card(pg, { width: 'fill_container', padding: [40, 24], gap: 12, alignItems: 'center' });
      const ib = H(c, 0, { width: 48, height: 48, cornerRadius: 24, fill: S(T.inset), justifyContent: 'center' }); ic(ib, 'search', 22, T.mute);
      tx(c, '没有找到“运费”', { s: 15, w: 600, c: T.ink }); btn(c, '清除关键词', { h: 32 });
    });
    variant(r3, '只读（没有修改权限）与特殊值', false, '不显示「修改」，开关写「开启 / 关闭」；Logo 显示缩略图。', 544, (s) => {
      const pg = V(s, 16, { width: 512 });
      section(pg, '询价', 5, INQUIRY(), null, true);
      section(pg, '系统', 5, [{ name: '系统 Logo', remark: '显示在登录页、侧边栏与浏览器标签，建议上传方形图片', img: true }, { name: '系统名称', remark: '显示在侧边栏与浏览器标签', value: '烛龙ERP' }], null, true);
    });
    const r4 = H(root, 24, { alignItems: 'start' });
    variant(r4, '切换开关后', false, '立即生效，底部提示可撤销。', 544, (s) => {
      const pg = V(s, 16, { width: 512 });
      section(pg, '询价', 5, [{ name: '询价任务自动分配', remark: '开启后新任务按分配规则自动分配', bool: true, by: '张敏 · 刚刚修改' }]);
      const t = H(pg, 10, { padding: [10, 16], cornerRadius: 8, fill: S(T.dark ? T.head : T.card), effects: T.dark ? [] : MENU_SHADOW });
      ic(t, 'circle-check', 16, T.green); tx(t, '已开启询价任务自动分配', { s: 14, c: T.ink }); textBtn(t, '撤销');
    });
  } else {
    tx(root, '系统配置（R56 深色）', { s: 20, w: 600, c: '#212B36' });
    const r = H(root, 24, { alignItems: 'start' });
    variant(r, '默认状态深色', true, '目录轨道 line，当前项主题色；卡片描边。', 1120, (s) => {
      const pg = V(s, 16, { width: 1088 });
      pageHead(pg, '', true);
      const b = H(pg, 24, { width: 'fill_container', alignItems: 'start' });
      toc(b, GROUPS, '客户');
      const right = V(b, 16, { width: 'fill_container' });
      section(right, '客户', 15, CUSTOMER);
      section(right, '询价', 5, INQUIRY());
    });
  }
  T = THEMES.light;
};
R56(false); R56(true);
} catch (e) {
  I(null, { type: 'text', name: 'SCRIPT-ERROR', content: 'SCRIPT-ERROR ' + String(e && e.message || e), fontSize: 20 });
}
