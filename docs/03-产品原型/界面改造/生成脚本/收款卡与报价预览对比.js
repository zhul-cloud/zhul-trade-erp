// UI-139 第 7 批：PI 收款卡的登记入口（R53）、报价编辑态预览挤窄明细（R54）、报价 / PI / 询盘的「备注与附件」卡（R55，openspec quote-pi-inquiry-docs）
// 令牌取自 src/theme/palette.ts（琥珀主题）；收款卡照 sales/pi/detail.tsx receiptsCard，侧栏宽 340；
// 报价编辑态照 quotation/detail.tsx（1366 宽、侧栏 244 时主栏约 1003，预览 minmax(340px, 1fr)）；附件卡照 components/DocFiles DocFilesCard。
// 单号、金额、文件名为示意。
try {
const CN = 'Noto Sans SC', NUM = 'Public Sans';
const S = (c) => [{ type: 'solid', color: c }];
const THEMES = {
  light: { dark: false, canvas: '#F4F6F8', card: '#FFFFFF', inset: '#F7F8FA', head: '#F9FAFB', line: '#E5E8EB', control: '#D3D5D8', ink: '#212B36', sub: '#3E4750', mute: '#637381', faint: '#919EAB',
    primary: '#FDA92D', onPrimary: '#FFFFFF', red: '#FF5630', redInk: '#B71D18', green: '#118D57', greenSoft: '#DCF6E5', orange: '#B76E00', orangeSoft: '#FFF2D6', info: '#006C9C', infoSoft: '#E0F6FA' },
  dark: { dark: true, canvas: '#0A0A0A', card: '#1A1A1A', inset: '#232323', head: '#222222', line: '#2A2A2A', control: '#4A4A4A', ink: '#F5F5F5', sub: '#E0E0E0', mute: '#A0A0A0', faint: '#6E6E6E',
    primary: '#FDA92D', onPrimary: '#FFFFFF', red: '#FF6A47', redInk: '#FF6A47', green: '#22C55E', greenSoft: '#1B3525', orange: '#FFAB00', orangeSoft: '#3F3116', info: '#00B8D9', infoSoft: '#163339' },
};
let T = THEMES.light;
const SHADOW = [{ type: 'shadow', offsetX: 0, offsetY: 0, blur: 2, spread: 0, color: 'rgba(145,158,171,0.2)' }, { type: 'shadow', offsetX: 0, offsetY: 12, blur: 24, spread: -4, color: 'rgba(145,158,171,0.12)' }];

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
const fill = (p) => box(p, { width: 'fill_container', height: 1 });
const hr = (p, w) => box(p, { width: w || 'fill_container', height: 1, fill: S(T.line) });
const pill = (p, t, bg, fg) => { const b = H(p, 6, { height: 22, padding: [0, 8], cornerRadius: 4, fill: S(bg) }); box(b, { width: 6, height: 6, cornerRadius: 3, fill: S(fg) }); tx(b, t, { s: 12, w: 600, c: fg }); return b; };
const card = (p, o) => V(p, 0, Object.assign({ fill: S(T.card), cornerRadius: 10, effects: T.dark ? [] : SHADOW, stroke: T.dark ? { thickness: 1, align: 'inside', fill: S(T.line) } : undefined }, o));
const btn = (p, t, o = {}) => {
  const b = H(p, 6, { height: o.h || 32, padding: [0, o.pad || 12], cornerRadius: 8, fill: o.primary ? S(T.primary) : undefined, stroke: o.primary ? undefined : { thickness: 1, align: 'inside', fill: S(T.control) } });
  if (o.icon) ic(b, o.icon, 14, o.primary ? T.onPrimary : T.ink);
  tx(b, t, { s: 13, c: o.primary ? T.onPrimary : T.ink, w: o.primary ? 600 : 400 });
  if (o.caret) ic(b, 'chevron-down', 14, T.mute);
  return b;
};
const intro = (root, title, para) => { tx(root, title, { s: 20, w: 600, c: '#212B36' }); tx(root, para, { s: 13, c: '#3E4750', width: 1240, lh: 1.7 }); };
const variant = (row, title, good, note, w, build) => {
  const col = V(row, 10, { width: w });
  const h = H(col, 8); tx(h, title, { s: 16, w: 600, c: '#212B36' });
  if (good) { const b = H(h, 0, { height: 22, padding: [0, 8], cornerRadius: 4, fill: S('#DCF6E5') }); tx(b, '推荐', { s: 12, w: 600, c: '#118D57' }); }
  tx(col, note, { s: 13, c: '#3E4750', width: w, lh: 1.7 });
  const stage = V(col, 0, { width: w, padding: 16, cornerRadius: 12, fill: S(T.canvas) });
  build(stage);
};

// ---------- R53 PI 收款卡 ----------
const kv = (p, k, v, c) => { const r = H(p, 0, { width: 'fill_container', height: 26 }); tx(r, k, { s: 13, c: T.mute }); fill(r); tx(r, v, { s: 13, c: c || T.ink, num: true, w: 600 }); return r; };
const receiptCard = (p, mode) => {
  const done = mode === 'done' || mode === 'currentDone';
  const c = card(p, { width: 340, padding: 20, gap: 12 });
  const h = H(c, 8); tx(h, '收款', { s: 16, w: 600, c: T.ink }); ic(h, 'help-circle', 14, T.faint);
  if (done) pill(h, '已到账', T.greenSoft, T.green); else pill(h, '部分到账', T.orangeSoft, T.orange);
  const sum = V(c, 0, { width: 'fill_container', padding: [8, 14], cornerRadius: 12, fill: S(T.inset) });
  kv(sum, 'PI 合计', 'USD 2,480.00');
  kv(sum, '已到账', done ? 'USD 2,480.00' : 'USD 1,000.00', T.green);
  kv(sum, '银行中转差额', 'USD 0.00');
  kv(sum, '剩余', done ? 'USD 0.00' : 'USD 1,480.00', done ? T.green : T.orange);
  if (mode === 'current' || mode === 'currentDone') {
    const g = box(c, { width: 'fill_container', layout: 'horizontal', gap: 8 });
    const r1 = V(g, 8);
    const a = H(r1, 8); btn(a, '上传水单', { icon: 'upload' }); btn(a, '认领到账', { icon: 'inbox' });
    const b = H(r1, 8); btn(b, '登记平台收款', { icon: 'store' }); btn(b, '登记到账', { icon: 'landmark' });
  } else if (mode === 'sales') {
    const a = H(c, 8); btn(a, '上传水单', { icon: 'upload' }); btn(a, '其他收款方式', { caret: true });
  } else if (mode === 'finance') {
    const a = H(c, 8); btn(a, '登记到账', { icon: 'landmark' }); btn(a, '其他收款方式', { caret: true });
  } else if (done) {
    const a = H(c, 6); ic(a, 'circle-check', 14, T.green); tx(a, '已全部到账', { s: 13, c: T.sub }); fill(a); tx(a, '补登收款', { s: 13, c: T.mute });
  }
  hr(c);
  const rh = H(c, 6); tx(rh, '收款记录', { s: 13, w: 600, c: T.ink }); tx(rh, done ? '2' : '1', { s: 13, c: T.mute });
  const rec = (name, amt, when) => { const r = V(c, 2, { width: 'fill_container' }); const l = H(r, 8, { width: 'fill_container' }); ic(l, 'landmark', 14, T.mute); tx(l, name, { s: 13, w: 600, c: T.ink }); fill(l); tx(l, amt, { s: 13, num: true, w: 600, c: T.ink }); tx(r, when, { s: 12, c: T.mute }); };
  if (done) rec('到账', 'USD 1,480.00', '2026-12-04 · 财务 李娜确认');
  rec('到账', 'USD 1,000.00', '2026-11-28 · 财务 李娜确认');
  return c;
};
const menu = (p) => {
  const m = V(p, 0, { width: 200, padding: 4, cornerRadius: 8, fill: S(T.card), effects: SHADOW });
  for (const [i, t] of [['inbox', '认领到账'], ['store', '登记平台收款'], ['landmark', '登记到账']]) { const r = H(m, 8, { width: 'fill_container', height: 34, padding: [0, 10], cornerRadius: 6 }); ic(r, i, 14, T.mute); tx(r, t, { s: 13, c: T.ink }); }
  return m;
};

const R53 = I(null, { type: 'frame', name: 'R53 PI收款卡登记入口对比', layout: 'vertical', gap: 32, padding: [32, 40], width: 'fit_content', fill: S('#FFFFFF') });
intro(R53, 'PI 收款卡的登记入口（R53）',
  '现状：只要有任一权限，4 个同级按钮常显，已全部到账（剩余 USD 0.00）时也一样。方案 B：剩余大于 0 时按角色只露 1 个常用入口（有上传水单权限的业务员给「上传水单」，有确认到账权限的财务给「登记到账」，两个都有时给「登记到账」），其余收进「其他收款方式」下拉；剩余为 0 时不显示登记入口，只写「已全部到账」，确需补登从右侧「补登收款」进入并提示会记为多收。销售订单的收款卡按同一规则一起改。');
const r53 = H(R53, 24, { alignItems: 'start' });
variant(r53, 'A 现状', false, '部分到账、已全部到账都常显 4 个按钮。', 372, (s) => { const g = V(s, 16); receiptCard(g, 'current'); receiptCard(g, 'currentDone'); });
variant(r53, 'B 按角色给 1 个入口', true, '左：业务员视角（部分到账），下拉展开。右上：财务视角。右下：已全部到账。', 760, (s) => {
  const g = H(s, 16, { alignItems: 'start' });
  const l = V(g, 8); receiptCard(l, 'sales'); menu(l);
  const r = V(g, 16); receiptCard(r, 'finance'); receiptCard(r, 'done');
});

// ---------- R54 报价编辑态预览 ----------
const COLS_FULL = [['型号', 200], ['数量', 68], ['采购成本价', 116], ['定价方式', 150], ['售价', 132], ['小计 · 净利润', 124]];
const table = (p, w, cols, rows, o = {}) => {
  const t = V(p, 0, { width: w, clipContent: true });
  const head = H(t, 0, { width: 'fit_content', height: 40, fill: S(T.head) });
  for (const [n, cw] of cols) { const c = H(head, 0, { width: cw, height: 40, padding: [0, 10] }); tx(c, n, { s: 13, w: 600, c: T.sub }); }
  for (const r of rows) {
    const row = H(t, 0, { width: 'fit_content', height: o.tall ? 64 : 52 });
    cols.forEach(([, cw], i) => { const c = V(row, 2, { width: cw, padding: [0, 10], justifyContent: 'center', height: 'fill_container' }); const v = r[i]; if (Array.isArray(v)) { tx(c, v[0], { s: 13, c: T.ink, num: true }); tx(c, v[1], { s: 12, c: T.mute, num: true }); } else tx(c, v, { s: 13, c: T.ink, num: /\d/.test(v) }); });
    hr(t, w);
  }
  return t;
};
const ROWS = [
  [['6ES7214-1AG40-0XB0', '西门子 · PLC'], '2', 'CNY 1,860.00', '毛利率 20%', ['USD 325.40', 'CNY 2,325.00'], ['USD 650.80', '+ CNY 930.00']],
  [['3RT2026-1AP00', '西门子 · 接触器'], '10', 'CNY 96.00', '毛利率 25%', ['USD 17.90', 'CNY 128.00'], ['USD 179.00', '+ CNY 320.00']],
  [['E3Z-D61', '欧姆龙 · 光电'], '5', 'CNY 158.00', '加价 CNY 60', ['USD 30.50', 'CNY 218.00'], ['USD 152.50', '+ CNY 300.00']],
];
const mainShell = (p, w, title) => { const m = card(p, { width: w, padding: 20, gap: 12 }); const h = H(m, 8, { width: 'fill_container' }); tx(h, title, { s: 16, w: 600, c: T.ink }); tx(h, '3', { s: 13, c: T.mute }); fill(h); return { m, h }; };
const previewCard = (p, w, h) => { const c = card(p, { width: w, height: h, padding: 20, gap: 12 }); const t = H(c, 8, { width: 'fill_container' }); tx(t, '预览', { s: 16, w: 600, c: T.ink }); fill(t); tx(t, '收起预览', { s: 13, c: T.mute }); box(c, { width: 'fill_container', height: 'fill_container', cornerRadius: 6, fill: S(T.inset), stroke: { thickness: 1, align: 'inside', fill: S(T.line) } }); return c; };

const R54 = I(null, { type: 'frame', name: 'R54 报价编辑态预览对比', layout: 'vertical', gap: 32, padding: [32, 40], width: 'fit_content', fill: S('#FFFFFF') });
intro(R54, '报价编辑态的预览与型号明细（R54，1366 宽）',
  '现状：屏幕 ≥1200 就把预览并排放在右边（至少 340 宽），1366 宽时明细只剩约 663 宽，而紧凑列合计约 790，售价列贴着右边缘、「小计 · 净利润」整列在屏幕外，要横向滚动才看得到。方案 A：主栏宽度不够放下明细和预览（约 1600 以下）时，预览收成卡头的「预览」按钮，点开在右侧抽屉里看，抽屉里照样实时刷新、可放大；宽屏仍并排。方案 B：保留并排，把采购成本价并到定价方式第二行、定价方式压窄、「小计 · 净利润」固定在右侧，663 宽内能看到售价和小计，但每行信息更挤，型号列只剩约 150。两个方案都把「小计 · 净利润」固定在右侧。');
const r54 = H(R54, 24, { alignItems: 'start' });
variant(r54, 'A 现状（1366）', false, '明细只剩 663 宽，右侧两列被挤出可见区。', 1040, (s) => {
  const g = H(s, 16, { alignItems: 'start' });
  const { m } = mainShell(g, 663, '型号明细'); table(m, 623, COLS_FULL, ROWS);
  previewCard(g, 330, 300);
});
const r54b = H(R54, 24, { alignItems: 'start' });
variant(r54b, 'B 方案 A：预览收进抽屉', true, '明细拿到整宽，6 列全部可见；卡头多一个「预览」按钮，点开右侧抽屉（宽 480）。', 1040, (s) => {
  const g = V(s, 12);
  const { m, h } = mainShell(g, 1003, '型号明细'); btn(h, '预览', { icon: 'eye' }); btn(h, '报价策略', { caret: true });
  table(m, 963, [['型号', 280], ['数量', 84], ['采购成本价', 130], ['定价方式', 190], ['售价', 150], ['小计 · 净利润', 129]], ROWS);
});
const r54c = H(R54, 24, { alignItems: 'start' });
variant(r54c, 'C 方案 B：保留并排、收窄明细', false, '采购成本价并到定价方式第二行；型号列约 150，长型号要省略。', 1040, (s) => {
  const g = H(s, 16, { alignItems: 'start' });
  const { m } = mainShell(g, 663, '型号明细');
  table(m, 623, [['型号', 150], ['数量', 56], ['定价方式 · 成本', 140], ['售价', 135], ['小计 · 净利润', 142]], ROWS.map((r) => [r[0], r[1], [r[3], r[2]], r[4], r[5]]), { tall: true });
  previewCard(g, 330, 300);
});

// ---------- R55 备注与附件卡（openspec quote-pi-inquiry-docs） ----------
const fileRow = (p, icon, name, meta) => { const r = H(p, 10, { width: 'fill_container', padding: [8, 0] }); const b = H(r, 0, { width: 36, height: 36, cornerRadius: 6, fill: S(T.inset), justifyContent: 'center' }); ic(b, icon, 18, T.mute); const t = V(r, 0); tx(t, name, { s: 13, c: T.ink }); tx(t, meta, { s: 12, c: T.mute }); };
const filesCard = (p, title, remarkTag, remark, files) => {
  const c = card(p, { width: 640, padding: 20, gap: 12 });
  const h = H(c, 8, { width: 'fill_container' }); tx(h, title, { s: 16, w: 600, c: T.ink }); if (files.length) tx(h, String(files.length), { s: 13, c: T.mute }); fill(h); ic(h, 'upload', 14, T.ink); tx(h, '上传', { s: 13, c: T.ink });
  const rb = V(c, 4, { width: 'fill_container', padding: [10, 12], cornerRadius: 8, fill: S(T.inset) });
  if (remarkTag) tx(rb, remarkTag, { s: 12, c: T.mute });
  const rl = H(rb, 8, { width: 'fill_container' }); tx(rl, remark || '没有内部备注', { s: 13, c: remark ? T.ink : T.mute, width: 560 }); fill(rl); ic(rl, 'pencil', 14, T.mute);
  for (const f of files) fileRow(c, f[0], f[1], f[2]);
  return c;
};
const headerRemark = (p, label, text) => { const c = card(p, { width: 640, padding: 20, gap: 6 }); tx(c, label, { s: 13, c: T.mute }); tx(c, text, { s: 14, c: T.ink }); return c; };

const R55 = I(null, { type: 'frame', name: 'R55 报价PI询盘备注与附件', layout: 'vertical', gap: 32, padding: [32, 40], width: 'fit_content', fill: S('#FFFFFF') });
intro(R55, '报价单、PI、询盘单的「备注与附件」卡（R55，openspec quote-pi-inquiry-docs）',
  '三张单据都用公共的「备注与附件」卡，放在主栏底部，和其他单据一致。报价单、PI 的备注卡里是内部备注，在备注框顶部写一行「内部备注，客户看不到」；表头原有的备注会印在单据上，标签写成「备注（显示在报价单上）」「备注（显示在 PI 上）」。询盘单卡里用现有的询盘备注（本来只在系统内显示，不加提示），附件只列录入之后补充的资料；录入、追加时的原始附件仍在原来的「原始附件」处，不进这张卡。');
const r55 = H(R55, 24, { alignItems: 'start' });
variant(r55, '报价单', false, '上：表头的客户可见备注（只读态）。下：备注与附件卡。', 672, (s) => {
  const g = V(s, 16);
  headerRemark(g, '备注（显示在报价单上）', 'Prices are valid for 15 days. Lead time subject to stock.');
  filesCard(g, '备注与附件', '内部备注，客户看不到', '客户要求 12 月底前到货，底价 USD 420，不能再降', [['image', '客户确认截图.png', '186 KB · 王芳 · 12-05 10:21'], ['file-spreadsheet', '核价表-1205.xlsx', '24 KB · 王芳 · 12-05 10:24']]);
});
variant(r55, 'PI', false, '发送后仍可补客户签回的 PI、合同；已作废时只读、没有上传入口。', 672, (s) => {
  const g = V(s, 16);
  filesCard(g, '备注与附件', '内部备注，客户看不到', '客户分两批付款，已口头确认', [['file-text', 'PI-signed.pdf', '312 KB · 王芳 · 12-05 15:02']]);
  filesCard(g, '备注与附件', '内部备注，客户看不到', '', []);
});
const r55b = H(R55, 24, { alignItems: 'start' });
variant(r55b, '询盘单', false, '原始附件区不变（供 AI 解析）；备注与附件卡只列补充附件。', 672, (s) => {
  const g = V(s, 16);
  const raw = card(g, { width: 640, padding: 20, gap: 8 }); const rh = H(raw, 8); tx(rh, '原始附件', { s: 16, w: 600, c: T.ink }); tx(rh, '2', { s: 13, c: T.mute });
  fileRow(raw, 'file-spreadsheet', 'RFQ-Siemens-1204.xlsx', '48 KB · 录入时上传'); fileRow(raw, 'image', '铭牌-01.jpg', '1.2 MB · 追加 1');
  filesCard(g, '备注与附件', null, '客户是老客户的子公司，报价抄送采购经理', [['image', '现场照片.jpg', '2.4 MB · 王芳 · 12-05 16:40']]);
});
T = THEMES.dark;
variant(r55b, '深色', false, '卡片与备注框按深色令牌。', 672, (s) => {
  filesCard(s, '备注与附件', '内部备注，客户看不到', '客户要求 12 月底前到货，底价 USD 420，不能再降', [['image', '客户确认截图.png', '186 KB · 王芳 · 12-05 10:21']]);
});
T = THEMES.light;

// ---------- R56 系统配置分组设置页 ----------
const sw = (p, on) => { const t = H(p, 0, { width: 40, height: 22, cornerRadius: 11, padding: 2, fill: S(on ? T.primary : T.control), justifyContent: on ? 'end' : 'start' }); box(t, { width: 18, height: 18, cornerRadius: 9, fill: S('#FFFFFF') }); return t; };
const setRow = (p, it, hl) => {
  const r = H(p, 24, { width: 'fill_container', padding: [14, 0], alignItems: 'start' });
  const l = V(r, 2, { width: 'fill_container' });
  const nl = H(l, 6);
  if (hl) { const nm = H(nl, 0); const parts = it.name.split(hl); if (parts[0]) tx(nm, parts[0], { s: 14, w: 600, c: T.ink }); const m = H(nm, 0, { padding: [0, 2], cornerRadius: 3, fill: S(T.orangeSoft) }); tx(m, hl, { s: 14, w: 600, c: T.ink }); if (parts[1]) tx(nm, parts[1], { s: 14, w: 600, c: T.ink }); }
  else tx(nl, it.name, { s: 14, w: 600, c: T.ink });
  ic(nl, 'help-circle', 13, T.faint);
  if (it.restart) { const b = H(nl, 0, { height: 20, padding: [0, 6], cornerRadius: 4, fill: S(T.infoSoft) }); tx(b, '重启后生效', { s: 12, c: T.info }); }
  tx(l, it.remark, { s: 13, c: T.mute, width: 520 });
  if (it.by) tx(l, it.by, { s: 12, c: T.faint });
  const v = H(r, 16, { width: 300, justifyContent: 'end' });
  if (it.bool !== undefined) sw(v, it.bool);
  else { const vv = V(v, 0, { width: 240 }); tx(vv, it.value, { s: 14, c: it.unset ? T.faint : T.ink, num: !it.text, width: 240 }); tx(v, '修改', { s: 13, c: T.primary }); }
  return r;
};
const section = (p, title, n, items, hl) => {
  const c = card(p, { width: 'fill_container', padding: [16, 24], gap: 0 });
  const h = H(c, 8, { padding: [0, 0, 4, 0] }); tx(h, title, { s: 16, w: 600, c: T.ink }); tx(h, String(n), { s: 13, c: T.mute });
  items.forEach((it, i) => { if (i) hr(c); setRow(c, it, hl); });
  return c;
};
const nav = (p, groups, active) => {
  const n = V(p, 2, { width: 180 });
  for (const [g, c] of groups) { const r = H(n, 0, { width: 'fill_container', height: 36, padding: [0, 12], cornerRadius: 8, fill: g === active ? S(T.orangeSoft) : undefined }); tx(r, g, { s: 14, c: g === active ? T.ink : T.sub, w: g === active ? 600 : 400 }); fill(r); tx(r, String(c), { s: 13, c: T.mute, num: true }); }
  return n;
};
const pageHead = (p, kw) => {
  const h = H(p, 12, { width: 'fill_container' }); tx(h, '系统配置', { s: 20, w: 600, c: T.ink }); ic(h, 'help-circle', 14, T.faint); fill(h);
  const sb = H(h, 8, { width: 260, height: 36, padding: [0, 12], cornerRadius: 8, fill: S(T.card), stroke: { thickness: 1, align: 'inside', fill: S(T.control) } }); ic(sb, 'search', 14, T.mute); tx(sb, kw || '搜索设置名称或说明', { s: 14, c: kw ? T.ink : T.faint });
  btn(h, '更多', { caret: true, h: 36 });
};
const R56 = I(null, { type: 'frame', name: 'R56 系统配置分组设置页', layout: 'vertical', gap: 32, padding: [32, 40], width: 'fit_content', fill: S('#FFFFFF') });
intro(R56, '系统配置改成分组设置页（R56，1366 宽内容区）',
  '现状是通用的键值表：56 项分 3 页，改一个值要开一次弹窗，开关不能就地拨，配置值是机器格式（30,90,180,365）。改成设置页：左侧分组导航（带项数，点了滚到该节），右侧按分组成节、不分页；每项一行，左边名称加说明，配置键收进名称旁的帮助图标；右边是格式化后的当前值加「修改」（小浮层，复用现有的分段输入），是非类直接用开关；改过的项在说明下写「谁 · 什么时候改的」；需要重启的带标记。只有 1–2 项的分组合并（单据、商品、供应 → 基础资料）。「新增自定义配置」收进「更多」，只对平台管理员显示。搜索在页内过滤并高亮，导航上显示每组命中数，没有结果时写「没有找到“xx”」加「清除关键词」。');
const GROUPS = [['客户', 15], ['销售', 17], ['询价', 5], ['报价', 6], ['财务', 3], ['采购', 2], ['基础资料', 4], ['视频', 1], ['系统', 5]];
const r56 = H(R56, 24, { alignItems: 'start' });
variant(r56, '默认状态', true, '左侧导航停在「客户」；经营等级参数格式化显示，英文问法用正文字体折两行。', 1120, (s) => {
  const pg = V(s, 16, { width: 1088 });
  pageHead(pg);
  const b = H(pg, 24, { width: 'fill_container', alignItems: 'start' });
  nav(b, GROUPS, '客户');
  const right = V(b, 16, { width: 'fill_container' });
  section(right, '客户', 15, [
    { name: '经营等级 R 分界', remark: '距最近订单天数，依次为 5 / 4 / 3 / 2 分的上限，超过最后一个为 1 分', value: '≤ 30 / 90 / 180 / 365 天' },
    { name: '经营等级权重', remark: '综合分数 = R × 权重 + F × 权重 + M × 权重', value: 'R 0.3 · F 0.4 · M 0.3', by: '张敏 · 12-02 修改' },
    { name: '问法：电源电压', remark: '档案补全「只能问客户」显示的英文问法，可按公司习惯修改', value: 'What supply voltage and frequency does your plant use?', text: true },
  ]);
  section(right, '询价', 5, [
    { name: '询价任务自动分配', remark: '开启后新任务按分配规则自动分配', bool: false },
    { name: '询价任务超时', remark: '分配后超过该时长仍未回齐即标记超时', value: '24 小时' },
  ]);
});
const r56b = H(R56, 24, { alignItems: 'start' });
variant(r56b, '搜索「超时」', false, '只留命中的项，名称里的关键词高亮；导航只列有命中的组并写命中数。', 1120, (s) => {
  const pg = V(s, 16, { width: 1088 });
  pageHead(pg, '超时');
  const b = H(pg, 24, { width: 'fill_container', alignItems: 'start' });
  nav(b, [['询价', 2], ['采购', 1]], '询价');
  const right = V(b, 16, { width: 'fill_container' });
  section(right, '询价', 2, [
    { name: '询价任务超时', remark: '分配后超过该时长仍未回齐即标记超时', value: '24 小时' },
    { name: '紧急询价任务超时', remark: '紧急任务分配后超过该时长仍未回齐即标记超时', value: '4 小时' },
  ], '超时');
  section(right, '采购', 1, [
    { name: '采购需求超时小时数', remark: '订单生成后超过这么多小时还没下单的采购需求在列表中标红', value: '24 小时' },
  ], '超时');
});
} catch (e) {
  I(null, { type: 'text', name: 'SCRIPT-ERROR', content: 'SCRIPT-ERROR ' + String(e && e.message || e), fontSize: 20 });
}
