// 操作日志详情「操作内容」怎么看（R48 三个方案对比、R49 推荐方案的其他状态；UI-139 第 5 批）
// 画弹窗本身（宽 800，与 system/log/operate/index.tsx 一致），令牌取自 src/theme/palette.ts（琥珀主题）。
// 日志内容取自真实写日志处：CustomerRefundService「作废退款单」（before refundNo、status；after 加 reason）、
// ExpenseService「新建费用单」（before 为空，after expenseNo、name、amount）；单号、金额、原因为示意。
try {
const CN = 'Noto Sans SC', NUM = 'Public Sans', MONO = 'JetBrains Mono';
const S = (c) => [{ type: 'solid', color: c }];
const THEMES = {
  light: { dark: false, canvas: '#F4F6F8', card: '#FFFFFF', inset: '#F7F8FA', head: '#F9FAFB', line: '#E5E8EB', control: '#D3D5D8', ink: '#212B36', sub: '#3E4750', mute: '#637381', faint: '#919EAB',
    primary: '#FDA92D', link: '#FDA92D', red: '#FF5630', redSoft: '#FFE4DE', green: '#118D57', greenSoft: '#DCF6E5', orange: '#B76E00', orangeSoft: '#FFF2D6', mask: '#8A9099' },
  dark: { dark: true, canvas: '#0A0A0A', card: '#1A1A1A', inset: '#232323', head: '#222222', line: '#2A2A2A', control: '#4A4A4A', ink: '#F5F5F5', sub: '#E0E0E0', mute: '#A0A0A0', faint: '#6E6E6E',
    primary: '#FDA92D', link: '#FDA92D', red: '#FF6A47', redSoft: '#3D1F18', green: '#22C55E', greenSoft: '#1B3525', orange: '#FFAB00', orangeSoft: '#3F3116', mask: '#050505' },
};
let T = THEMES.light;
const SHADOW = [{ type: 'shadow', offsetX: 0, offsetY: 0, blur: 2, spread: 0, color: 'rgba(145,158,171,0.24)' }, { type: 'shadow', offsetX: -24, offsetY: 24, blur: 48, spread: -8, color: 'rgba(145,158,171,0.24)' }];

const tx = (p, content, o = {}) => {
  const c = o.c || T.sub;
  const n = { type: 'text', name: 'fill=' + c, content, fontFamily: o.mono ? MONO : o.num ? NUM : CN, fontSize: o.s || 14, fontWeight: o.w || 400, lineHeight: o.lh || 1.5, fill: S(c) };
  if (o.width) { n.width = o.width; n.textGrowth = 'fixed-width'; }
  return I(p, n);
};
const box = (p, o) => I(p, Object.assign({ type: 'frame', width: 'fit_content', height: 'fit_content' }, o));
const H = (p, gap, o) => box(p, Object.assign({ layout: 'horizontal', gap: gap || 0, alignItems: 'center' }, o));
const V = (p, gap, o) => box(p, Object.assign({ layout: 'vertical', gap: gap || 0 }, o));
const ic = (p, n, s, c) => { const w = box(p, { width: s, height: s + 2, layout: 'vertical', justifyContent: 'end' }); return I(w, { type: 'icon_font', name: 'fill=' + c, iconFontName: n, width: s, height: s, fill: S(c) }); };
const fill = (p) => box(p, { width: 'fill_container', height: 1 });
const pill = (p, t, bg, fg) => { const b = H(p, 0, { height: 22, padding: [0, 8], cornerRadius: 4, fill: S(bg) }); tx(b, t, { s: 12, w: 600, c: fg }); return b; };

const intro = (root, title, para) => { tx(root, title, { s: 20, w: 600, c: '#212B36' }); tx(root, para, { s: 13, c: '#3E4750', width: 1720, lh: 1.7 }); };
const variant = (row, title, good, note, build) => {
  const col = V(row, 10, { width: 848 });
  const h = H(col, 8); tx(h, title, { s: 16, w: 600, c: '#212B36' });
  if (good) { const b = H(h, 0, { height: 22, padding: [0, 8], cornerRadius: 4, fill: S('#DCF6E5') }); tx(b, '推荐', { s: 12, w: 600, c: '#118D57' }); }
  tx(col, note, { s: 13, c: '#3E4750', width: 848, lh: 1.7 });
  build(col);
};

// 弹窗：遮罩底上放 800 宽的白卡，标题 16/600、右上关闭，页脚「关闭」
const modal = (p, build) => {
  const bg = V(p, 0, { width: 848, padding: 24, fill: S(T.mask), cornerRadius: 12 });
  const m = V(bg, 20, { width: 800, padding: [20, 24], cornerRadius: 10, fill: S(T.card), effects: T.dark ? [] : SHADOW, stroke: T.dark ? { thickness: 1, align: 'inside', fill: S(T.line) } : undefined });
  const h = H(m, 0, { width: 752 }); tx(h, '操作详情', { s: 16, w: 600, c: T.ink }); fill(h); ic(h, 'x', 18, T.mute);
  build(m);
  const f = H(m, 0, { width: 752, justifyContent: 'end' });
  const b = H(f, 0, { height: 36, padding: [0, 16], cornerRadius: 8, stroke: { thickness: 1, align: 'inside', fill: S(T.control) } }); tx(b, '关闭', { c: T.ink });
  return m;
};
// 基本信息：凹格两列
const info = (m, op, menu, name) => {
  const g = V(m, 8, { width: 752, padding: 16, cornerRadius: 10, fill: S(T.inset) });
  const rows = [[['操作人', '张敏'], ['操作时间', op]], [['操作模块', menu], ['操作名称', name]], [['操作结果', null], ['IP地址', '10.0.3.27']]];
  for (const r of rows) {
    const line = H(g, 0, { width: 720 });
    for (const [k, v] of r) {
      const c = H(line, 8, { width: 360 });
      tx(c, k + '：', { s: 14, c: T.mute });
      if (v === null) pill(c, '成功', T.greenSoft, T.green); else tx(c, v, { s: 14, c: T.ink, num: /\d/.test(v) });
    }
  }
  tx(m, '操作内容', { s: 14, w: 600, c: T.ink });
};
// 字段对照表：rows [字段, 前, 后, changed]；cols 两列或三列
const diffTable = (m, cols, rows) => {
  const t = V(m, 0, { width: 752 });
  const widths = cols.length === 3 ? [140, 306, 306] : [140, 612];
  const hd = H(t, 0, { width: 752, height: 40, cornerRadius: 8, fill: S(T.head) });
  cols.forEach((c, i) => { const cell = H(hd, 0, { width: widths[i], padding: [0, 12] }); tx(cell, c, { s: 13, c: T.mute }); });
  for (const r of rows) {
    const rw = H(t, 0, { width: 752, height: 40 });
    const changed = r[r.length - 1] === true;
    const k = H(rw, 0, { width: widths[0], padding: [0, 12] }); tx(k, r[0], { s: 14, c: T.mute });
    for (let i = 1; i < cols.length; i++) {
      const c = H(rw, 0, { width: widths[i], padding: [0, 12] });
      tx(c, r[i], { s: 14, c: changed ? T.ink : T.sub, w: changed ? 600 : 400, num: /\d/.test(r[i]) });
    }
    box(t, { width: 752, height: 1, fill: S(T.line) });
  }
  return t;
};
const jsonPanel = (p, title, lines, w) => {
  const c = V(p, 8, { width: w });
  tx(c, title, { s: 12, w: 600, c: T.mute });
  const b = V(c, 2, { width: w, padding: [12, 14], cornerRadius: 8, fill: S(T.inset) });
  for (const l of lines) tx(b, l, { s: 12, c: T.sub, mono: true });
  return c;
};
const link = (p, t) => tx(p, t, { s: 14, w: 600, c: T.link });

const VOID_BEFORE = ['{', '  "refundNo": "TK20261128003",', '  "status": "有效"', '}'];
const VOID_AFTER = ['{', '  "refundNo": "TK20261128003",', '  "status": "已作废",', '  "reason": "客户改为抵扣下一单货款"', '}'];

// ---------- R48 ----------
const R48 = I(null, { type: 'frame', name: 'R48 操作日志内容对照对比', layout: 'vertical', gap: 32, padding: [32, 40], width: 'fit_content', fill: S('#FFFFFF') });
intro(R48, '操作日志详情的「操作内容」怎么看（R48，UI-139 第 5 批）',
  '现在操作内容是左右两块原始 JSON（Before / After），键是英文（refundNo、status），要自己逐行比对哪里变了；评分时被扣在 h2「系统与现实一致」和 h6「识别而非回忆」。日志内容是各业务写日志时自己拼的键值（207 处调用），没有统一结构，所以只能按键对照。' +
  '参考：GitHub 审计日志（事件详情按字段列出、原始 JSON 可展开）、Stripe 事件详情（先给可读摘要，原始数据在下方「Event data」）、Salesforce 字段历史（字段 / 原值 / 新值三列）、Atlassian 审计日志（变更字段两列对照）。示例：退款管理「作废退款单」。');
const row48 = H(R48, 24, { alignItems: 'start' });
variant(row48, 'A 现状：左右两块原始 JSON', false,
  '照原样显示写日志时的数据。代价：键是英文；要自己比对两边哪一行变了；字段多时（报价、订单明细）两栏都要滚动。',
  (col) => modal(col, (m) => {
    info(m, '2026-12-03 15:42:10', '退款管理', '作废退款单');
    const r = H(m, 20, { width: 752, alignItems: 'start' });
    jsonPanel(r, '操作前（Before）', VOID_BEFORE, 366);
    jsonPanel(r, '操作后（After）', VOID_AFTER, 366);
  }));
variant(row48, 'B 字段 / 操作前 / 操作后 对照表，原始数据收起（推荐）', true,
  '常见的键翻成中文（单据号、状态、原因、金额等，没收录的键原样显示、悬停看键名）；变了的行加粗，没变的用次要色。原始 JSON 收进表格下方「查看原始数据」，排查问题时再展开。' +
  '理由：① 一眼看出改了什么，和 Salesforce 字段历史同一形态；② 不丢信息，原始数据随时可看；③ 内容不是对象（数组等）时直接显示原始数据，不硬套表格。',
  (col) => modal(col, (m) => {
    info(m, '2026-12-03 15:42:10', '退款管理', '作废退款单');
    diffTable(m, ['字段', '操作前', '操作后'], [['退款单', 'TK20261128003', 'TK20261128003'], ['状态', '有效', '已作废', true], ['原因', '—', '客户改为抵扣下一单货款', true]]);
    link(m, '查看原始数据');
  }));
const row48b = H(R48, 24, { alignItems: 'start' });
variant(row48b, 'C 只列改动的字段（一句话摘要）', false,
  '像 Stripe 的事件摘要：「状态：有效 → 已作废；原因：— → 客户改为抵扣下一单货款」，没变的字段不显示。' +
  '代价：看不到这条操作作用在哪张单据（单号没变就被藏掉了）；新建、删除时只有一边，摘要等于把全部字段写成一长句；字段一多（报价明细）一句话读不下去。',
  (col) => modal(col, (m) => {
    info(m, '2026-12-03 15:42:10', '退款管理', '作废退款单');
    const g = V(m, 8, { width: 752, padding: [12, 16], cornerRadius: 8, fill: S(T.inset) });
    for (const [k, a, b] of [['状态', '有效', '已作废'], ['原因', '—', '客户改为抵扣下一单货款']]) {
      const r = H(g, 8); tx(r, k, { s: 14, c: T.mute, width: 56 }); tx(r, a, { s: 14, c: T.sub }); ic(r, 'arrow-right', 14, T.faint); tx(r, b, { s: 14, w: 600, c: T.ink });
    }
    link(m, '查看原始数据');
  }));
box(row48b, { width: 848, height: 1 });

// ---------- R49 ----------
const R49 = I(null, { type: 'frame', name: 'R49 操作日志内容对照落地', layout: 'vertical', gap: 32, padding: [32, 40], width: 'fit_content', fill: S('#FFFFFF') });
intro(R49, '方案 B 的其他状态（R49）',
  '新建、登记这类只有操作后（或删除只有操作前）的日志，另一列整列都是「—」，白占一半宽度：只有一边时改成两列，值那一列照样叫「操作后」或「操作前」（只有操作后的不一定是新建，如登记退款、调整余额，不写成「新建时的内容」）。展开原始数据时在表格下方显示左右两块，和现在一样。深色下表头用卡内浅灰（head），改动行加粗不加色块。');
const row49 = H(R49, 24, { alignItems: 'start' });
variant(row49, '1 只有操作后：两列', false,
  '示例：费用单「新建费用单」。没有操作前，不画一整列「—」。',
  (col) => modal(col, (m) => {
    info(m, '2026-12-02 10:08:31', '费用单', '新建费用单');
    diffTable(m, ['字段', '操作后'], [['费用单', 'FY20261202001'], ['名称', '12 月展会展位费'], ['金额', 'CNY 18,600.00']]);
    link(m, '查看原始数据');
  }));
variant(row49, '2 展开原始数据', false,
  '点「查看原始数据」后在表格下方显示左右两块原始 JSON（等宽字体），链接变为「收起原始数据」。换一条日志时自动收起。',
  (col) => modal(col, (m) => {
    info(m, '2026-12-03 15:42:10', '退款管理', '作废退款单');
    diffTable(m, ['字段', '操作前', '操作后'], [['退款单', 'TK20261128003', 'TK20261128003'], ['状态', '有效', '已作废', true], ['原因', '—', '客户改为抵扣下一单货款', true]]);
    link(m, '收起原始数据');
    const r = H(m, 20, { width: 752, alignItems: 'start' });
    jsonPanel(r, '操作前（Before）', VOID_BEFORE, 366);
    jsonPanel(r, '操作后（After）', VOID_AFTER, 366);
  }));
T = THEMES.dark;
const row49b = H(R49, 24, { alignItems: 'start' });
variant(row49b, '3 深色', false, '表头为卡内浅灰（#222），分隔线 #2A2A2A，改动行为正文色加粗。',
  (col) => modal(col, (m) => {
    info(m, '2026-12-03 15:42:10', '退款管理', '作废退款单');
    diffTable(m, ['字段', '操作前', '操作后'], [['退款单', 'TK20261128003', 'TK20261128003'], ['状态', '有效', '已作废', true], ['原因', '—', '客户改为抵扣下一单货款', true]]);
    link(m, '查看原始数据');
  }));
T = THEMES.light;
box(row49b, { width: 848, height: 1 });
} catch (e) {
  I(null, { type: 'text', name: 'SCRIPT-ERROR', content: 'SCRIPT-ERROR ' + String(e && e.message || e), fontSize: 20 });
}
