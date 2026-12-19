// 线索自动处理原型（OpenSpec lead-auto-process）：收信设置的「自动处理」、无限制确认、列表与详情的「自动」标记、撤销。
// build.py 把公共 _kit.js、凭证原型.js、第二期原型.js（都去掉末尾出图调用）与本文件拼起来。
// 页面结构照 pages/crm/lead 的 MailboxDrawer、index、detail。

const INK = { light: { ok: '#118D57', warn: '#B76E00', err: '#B71D18' }, dark: { ok: '#77ED8B', warn: '#FFD666', err: '#FFAC82' } };
const st = (T, k) => [INK[T.key][k], T.st[k][1]];
const autoTag = (U, T, p) => U.label(p, '自动', T.st.neu);
const swOff = (U, T, p) => { const s = U.box(p, { width: 36, height: 20, cornerRadius: 10, layout: 'horizontal', alignItems: 'center', padding: [0, 2], fill: solid(T.navOn) }); I(s, { type: 'ellipse', width: 16, height: 16, fill: solid(T.key === 'light' ? '#FFFFFF' : '#5A5A5A') }); return s; };
const gate = (U, T, p, v) => { const g = U.box(p, { width: 124, height: 32, layout: 'horizontal', gap: 4, alignItems: 'center', padding: [0, 10], cornerRadius: 8, stroke: { thickness: 1, fill: solid(T.field) } }); U.tx(g, v, { fontSize: 13, fill: solid(T.ink), width: 'fill_container' }); U.icon(g, 'chevron-down', 16, T.sub); return g; };

// 每类：图标、名称、统计、状态 [图标, 文字, 语气]、门槛、开关（on / off / dis）
const CLS = { 忽略: ['ban', '忽略广告和平台通知'], 提醒: ['bell', '只提醒负责人'], 询盘: ['file-text', '已有客户：建询盘'], 商机: ['user-plus', '新客户：建客户、商机和询盘', '没有具体需求的不建询盘'] };
const ROWS_MIX = [
  ['忽略', '近 14 天手动处理 4 条 · 准确率 100.0%', ['circle-check', '12-20 李娜开启 · 已自动处理 36 条，撤销 1 条（2.8%）', 'ok'], '无限制', 'on'],
  ['提醒', '近 14 天手动处理 41 条 · 准确率 97.6%', ['circle-check', '已达标，可以开启', 'ok'], '达标才能开', 'off'],
  ['询盘', '近 14 天手动处理 18 条 · 准确率 94.4%', ['', '还差 12 条，准确率要到 95%', ''], '达标才能开', 'dis'],
  ['商机', '近 14 天手动处理 9 条 · 准确率 77.8% · 还差 21 条', ['triangle-alert', '12-22 自动关闭：自动处理 20 条，撤销 3 条（15.0%）', 'warn'], '达标才能开', 'dis'],
];
const ROWS_NEW = [
  ['忽略', '近 14 天手动处理 8 条 · 准确率 100.0%', ['', '还差 22 条', ''], '达标才能开', 'dis'],
  ['提醒', '近 14 天手动处理 6 条 · 准确率 83.3%', ['', '还差 24 条，准确率要到 95%', ''], '达标才能开', 'dis'],
  ['询盘', '近 14 天还没有手动处理过', ['', '还差 30 条', ''], '达标才能开', 'dis'],
  ['商机', '近 14 天手动处理 4 条 · 准确率 50.0%', ['', '还差 26 条，准确率要到 95%', ''], '达标才能开', 'dis'],
];
function autoCard(U, T, b, rows) {
  const { tx, box, icon, hr } = U;
  const c = box(b, { width: 'fill_container', layout: 'vertical', gap: 8, padding: [16, 16], cornerRadius: 10, stroke: { thickness: 1, fill: solid(T.line) } });
  const h = box(c, { width: 'fill_container', layout: 'horizontal', alignItems: 'center', gap: 8 });
  tx(h, '自动处理', { fontSize: 14, fontWeight: 600, fill: solid(T.ink) }); icon(h, 'info', 14, T.faint);
  tx(h, '只处理有把握的线索，其余留给业务员', { fontSize: 12, fill: solid(T.sub), width: 'fill_container' });
  tx(h, '开启门槛', { fontSize: 12, fill: solid(T.sub), width: 124 }); tx(h, '启用', { fontSize: 12, fill: solid(T.sub), width: 36, textAlign: 'center' });
  rows.forEach(([k, stat, s, g, sw], i) => {
    const r = box(c, { width: 'fill_container', layout: 'horizontal', gap: 12, alignItems: 'center', padding: [10, 0] });
    const ib = box(r, { width: 32, height: 32, cornerRadius: 8, layout: 'horizontal', justifyContent: 'center', alignItems: 'center', fill: solid(sw === 'on' ? T.soft : T.tonal) });
    icon(ib, CLS[k][0], 16, sw === 'on' ? P : T.sub, false);
    const m = box(r, { width: 'fill_container', layout: 'vertical', gap: 3 });
    const nl = box(m, { layout: 'horizontal', gap: 8, alignItems: 'center' }); tx(nl, CLS[k][1], { fontSize: 14, fontWeight: 600, fill: solid(T.ink) }); if (CLS[k][2]) tx(nl, CLS[k][2], { fontSize: 12, fill: solid(T.sub) });
    tx(m, stat, { fontSize: 12, fill: solid(T.sub) });
    const l = box(m, { layout: 'horizontal', gap: 4, alignItems: 'center' });
    const ink = s[2] ? INK[T.key][s[2]] : T.sub;
    if (s[0]) icon(l, s[0], 12, ink); tx(l, s[1], { fontSize: 12, fill: solid(ink) });
    gate(U, T, r, g);
    if (sw === 'dis') swOff(U, T, r); else U.sw(r, sw === 'on');
    if (i < rows.length - 1) hr(c);
  });
}
function autoSettings(T, name, rows) {
  const U = more(T); const { tx, box, icon, hr } = U;
  const root = I(null, { type: 'frame', name, width: 1366, height: 768, layout: 'horizontal', fill: solid(SCRIM[T.key]), clipContent: true });
  box(root, { width: 'fill_container', height: 'fill_container' });
  const d = box(root, Object.assign({ width: 680, height: 'fill_container', layout: 'vertical', fill: solid(T.card) }, T.stroke ? { stroke: T.stroke } : {}));
  const h = box(d, { width: 'fill_container', height: 60, layout: 'horizontal', alignItems: 'center', gap: 12, padding: [0, 24] });
  icon(h, 'x', 18, T.sub, false); tx(h, '收信设置', { fontSize: 16, fontWeight: 600, fill: solid(T.ink) }); hr(d);
  const b = box(d, { width: 'fill_container', height: 'fill_container', layout: 'vertical', gap: 16, padding: [20, 24], clipContent: true });
  const mh = box(b, { width: 'fill_container', layout: 'horizontal', alignItems: 'center' });
  tx(mh, '收信邮箱', { fontSize: 14, fontWeight: 600, fill: solid(T.ink) }); box(mh, { width: 'fill_container' }); U.textBtn(mh, '添加邮箱', 'plus');
  const r = box(b, { width: 'fill_container', layout: 'horizontal', gap: 12, alignItems: 'center', padding: [12, 16], cornerRadius: 10, fill: solid(T.tonal) });
  icon(r, 'mail', 20, T.sub);
  const c = box(r, { width: 'fill_container', layout: 'vertical', gap: 4 });
  const l1 = box(c, { layout: 'horizontal', gap: 10, alignItems: 'center' });
  tx(l1, 'info@example.com', { fontFamily: NUM, fontWeight: 500, fill: solid(T.ink) }); U.label(l1, '全部邮件', T.st.neu);
  const l2 = box(c, { layout: 'horizontal', gap: 6, alignItems: 'center' });
  I(l2, { type: 'ellipse', width: 8, height: 8, fill: solid(T.st.ok[0]) }); tx(l2, '正常 · 1 分钟前检查 · 今天 31 封', { fontSize: 12, fill: solid(T.sub) });
  tx(r, '编辑', { fontSize: 14, fontWeight: 500, fill: solid(P) }); U.sw(r, true);
  autoCard(U, T, b, rows);
  const rc = box(b, { width: 'fill_container', height: 200, layout: 'vertical', gap: 12, padding: [16, 16], cornerRadius: 10, stroke: { thickness: 1, fill: solid(T.line) } });
  const rh = box(rc, { width: 'fill_container', layout: 'horizontal', alignItems: 'center', gap: 8 });
  tx(rh, '收件规则', { fontSize: 14, fontWeight: 600, fill: solid(T.ink) }); icon(rh, 'info', 14, T.faint); box(rh, { width: 'fill_container' }); U.textBtn(rh, '添加规则', 'plus');
}

// 改为「无限制」的确认
function unlimited(T, name) {
  const U = more(T); const { tx, box } = U;
  const root = scrimRoot(T, name, 900, 420);
  const { b, f } = U.modal(root, '「已有客户：建询盘」改为无限制？', 480);
  tx(b, '不用达到条数和准确率，就能打开自动处理。', { fontSize: 14, fill: solid(T.body), width: 'fill_container', textGrowth: 'fixed-width', lineHeight: 1.6 });
  const g = box(b, { width: 'fill_container', layout: 'horizontal', gap: 12 });
  for (const [k, v, t, bad] of [['近 14 天手动处理', '18 条', '达标要 30 条', 1], ['准确率', '94.4%', '达标要 95%', 1]]) {
    const c = box(g, { width: 'fill_container', layout: 'vertical', gap: 4, padding: [12, 14], cornerRadius: 8, fill: solid(T.tonal) });
    tx(c, k, { fontSize: 12, fill: solid(T.sub) }); tx(c, v, { fontSize: 20, fontWeight: 600, fontFamily: NUM, fill: solid(bad ? INK[T.key].warn : T.ink) }); tx(c, t, { fontSize: 12, fill: solid(T.sub) });
  }
  tx(b, '没把握的线索仍留给业务员；撤销超过 10% 仍会自动关闭。', { fontSize: 13, fill: solid(T.sub), width: 'fill_container', textGrowth: 'fixed-width', lineHeight: 1.6 });
  box(f, { width: 'fill_container' }); U.btn(f, '取消'); U.primaryBtn(f, '改为无限制');
}

// 列表：状态「全部」+ 快捷筛选「自动处理」
function autoList(T, name) {
  const U = more(T); const { tx, box, icon, card, hr } = U;
  const root = I(null, { type: 'frame', name, width: 1138, height: 610, layout: 'vertical', gap: 16, padding: [32, 32], fill: solid(T.page) });
  const h = box(root, { width: 'fill_container', height: 36, layout: 'horizontal', alignItems: 'center', gap: 8 });
  tx(h, '线索管理', { fontSize: 22, fontWeight: 700, fill: solid(T.ink), width: 'fill_container' });
  I(h, { type: 'ellipse', width: 8, height: 8, fill: solid(T.st.ok[0]) }); tx(h, '1 分钟前收信', { fontSize: 13, fill: solid(T.sub) });
  U.textBtn(h, '准确率', 'chart-column'); U.textBtn(h, '收信设置', 'mail');
  const fc = card(root, { width: 'fill_container', layout: 'horizontal', gap: 12, alignItems: 'center', padding: [14, 16] });
  U.field(fc, 260, '', '客户、邮箱、型号', { search: 1, ph: 1 });
  for (const [a, v] of [['状态', '全部'], ['渠道', '全部'], ['类型', '全部']]) U.field(fc, 148, a, v, { sel: 1 });
  box(fc, { width: 'fill_container' }); U.btn(fc, '重置'); U.primaryBtn(fc, '查询');
  const c = card(root, { width: 'fill_container', layout: 'vertical', clipContent: true });
  const tb = box(c, { width: 'fill_container', layout: 'horizontal', gap: 10, alignItems: 'center', padding: [10, 16] });
  tx(tb, '共 37 条', { fontSize: 13, fill: solid(T.sub) });
  chip(U, T, tb, '未分配 3', false); chip(U, T, tb, '疑似重复 1', false); chip(U, T, tb, '自动处理 37', true);
  box(tb, { width: 'fill_container' }); U.btn(tb, '列', 'columns-3', { h: 30, fs: 13 });
  const W = [196, 130, 210, 220, 70, 90, 'fill_container'];
  const hd = box(c, { width: 'fill_container', height: 40, layout: 'horizontal', gap: 12, alignItems: 'center', padding: [0, 12], fill: solid(T.head) });
  ['客户', '渠道 · 类型', '需求', '结果', '负责人', '收到', ''].forEach((t, i) => tx(hd, t || ' ', { fontSize: 13, fontWeight: 500, fill: solid(T.sub), width: W[i] }));
  const two = (p, w, a, b, o) => { const k = box(p, { width: w, layout: 'vertical', gap: 3 }); if (typeof a === 'function') a(k); else tx(k, a, Object.assign({ fontSize: 14, fill: solid(T.ink) }, o || {})); if (b) tx(k, b, { fontSize: 12, fill: solid(T.sub) }); };
  const rows = [
    ['Gulf Star Trading LLC', '阿曼 · Omar Nasser', '老客户询盘', '新询盘', '3RT2026-1AP00 × 3', ['已建单', st(T, 'ok')], 'IQ20261223008 · 系统 10:02', '陈晨', '10:02', '34 分钟前', '撤销'],
    ['Canton Fair 2027 booth offer', '邮件标题', '—', '广告', '—', ['已忽略', T.st.neu], '广告 · 系统 09:20', '—', '09:20', '1 小时前', '撤销'],
    ['Snapline Supplies', '南非 · Peter van Dyk', '中国制造网', '客户回复', '询问报价是否还有效', ['已提醒', st(T, 'ok')], '系统 08:50', '陈晨', '08:50', '2 小时前', '撤销'],
    ['Delta Industrial', '波兰 · Anna Kowalska', '老客户询盘', '新询盘', 'ATV320U15N4B × 10', ['已建单', st(T, 'ok')], 'IQ20261212003 · 系统 12-12', '王芳', '12-12', '11 天前', ''],
  ];
  rows.forEach((r, i) => {
    const w = box(c, { width: 'fill_container', height: 64, layout: 'horizontal', gap: 12, alignItems: 'center', padding: [0, 12] });
    two(w, W[0], r[0].length > 24 ? r[0].slice(0, 23) + '…' : r[0], r[1], { fontWeight: 500 }); two(w, W[1], r[2], r[3]); two(w, W[2], r[4]);
    two(w, W[3], (k) => { const l = box(k, { layout: 'horizontal', gap: 6, alignItems: 'center' }); U.label(l, r[5][0], r[5][1]); autoTag(U, T, l); }, r[6]);
    two(w, W[4], r[7]); two(w, W[5], r[8], r[9], { fontFamily: NUM });
    const op = box(w, { width: W[6], layout: 'horizontal', justifyContent: 'end' }); if (r[10]) U.textBtn(op, r[10], null, T.body);
    if (i < rows.length - 1) hr(c);
  });
}

// 详情：自动建了询盘
function autoDetail(T, name) {
  const U = more(T); const { tx, box, icon, card, hr } = U;
  const root = I(null, { type: 'frame', name, width: 1138, height: 1120, layout: 'vertical', gap: 16, padding: [32, 32], fill: solid(T.page) });
  const back = box(root, { layout: 'horizontal', gap: 6, alignItems: 'center', height: 30, padding: [0, 12], cornerRadius: 15, fill: solid(T.soft) });
  icon(back, 'arrow-left', 14, P); tx(back, '返回 线索管理', { fontSize: 13, fontWeight: 500, fill: solid(P) });
  const hl = box(root, { width: 'fill_container', layout: 'vertical', gap: 6 });
  const t1 = box(hl, { layout: 'horizontal', gap: 8, alignItems: 'center' });
  tx(t1, 'PT. Contoh Galangan', { fontSize: 22, fontWeight: 700, fill: solid(T.ink) }); U.label(t1, '已建单', st(T, 'ok')); autoTag(U, T, t1);
  tx(hl, '老客户询盘 · 新询盘 · 12 分钟前收到', { fontSize: 13, fill: solid(T.sub) });
  const sm = card(root, { width: 'fill_container', layout: 'horizontal', gap: 14, alignItems: 'start', padding: [16, 20] });
  const ib = box(sm, { width: 32, height: 32, cornerRadius: 8, layout: 'horizontal', justifyContent: 'center', alignItems: 'center', fill: solid(T.soft) }); icon(ib, 'sparkles', 16, P, false);
  const sc = box(sm, { width: 'fill_container', layout: 'vertical', gap: 4 });
  const sh = box(sc, { layout: 'horizontal', gap: 8, alignItems: 'center' }); tx(sh, 'AI 总结', { fontSize: 14, fontWeight: 600, fill: solid(T.ink) }); tx(sh, '以原文为准', { fontSize: 12, fill: solid(T.faint) });
  tx(sc, '印尼船厂发来的采购询价单 INQ/CG/2612/0042（油轮 SEA BREEZE），要 11 键行车控制手柄；型号和数量在附件 INQ-SQ.pdf 里。', { fontSize: 14, fill: solid(T.body), width: 'fill_container', textGrowth: 'fixed-width', lineHeight: 1.6 });
  const cols = box(root, { width: 'fill_container', layout: 'horizontal', gap: 16, alignItems: 'start' });
  mailCard(U, T, cols, 'html');
  const pc = card(cols, { width: 'fill_container', layout: 'vertical', gap: 4, padding: [20, 20] });
  const h = box(pc, { width: 'fill_container', layout: 'horizontal', gap: 8, alignItems: 'center', padding: [0, 0, 8, 0] });
  icon(h, 'circle-check', 18, INK[T.key].ok); tx(h, '建好的单据', { fontSize: 16, fontWeight: 600, fill: solid(T.ink), width: 'fill_container' }); tx(h, '系统自动处理 · 今天 10:17', { fontSize: 13, fill: solid(T.sub) });
  const row = (k, v, extra, last) => { const r = box(pc, { width: 'fill_container', height: 48, layout: 'horizontal', gap: 12, alignItems: 'center' }); tx(r, k, { fontSize: 14, fill: solid(T.sub), width: 48 }); tx(r, v, { fontSize: 14, fontWeight: 500, fill: solid(P), width: 'fill_container' }); if (extra) U.label(r, extra, T.st.neu); if (!last) hr(pc); };
  row('客户', 'PT. Contoh Galangan', '已有客户'); row('询盘', 'IQ20261223011', 'AI 解析中', 1);
  const foot = card(root, { width: 'fill_container', layout: 'horizontal', gap: 8, alignItems: 'center', padding: [14, 20] });
  tx(foot, '12-30 10:17 前可以撤销', { fontSize: 13, fill: solid(T.sub), width: 'fill_container' }); U.btn(foot, '撤销', 'undo-2'); U.primaryBtn(foot, '下一条待处理 · 6');
}

// 撤销的几种情况
function undoStates(T, name) {
  const U = more(T); const { tx, box, icon, card } = U;
  const root = I(null, { type: 'frame', name, width: 1138, height: 640, layout: 'vertical', gap: 24, padding: [32, 32], fill: solid(T.page) });
  const line = () => box(root, { width: 'fill_container', layout: 'horizontal', gap: 24, alignItems: 'start' });
  const cell = (p, t, build) => { const c = box(p, { width: 'fill_container', layout: 'vertical', gap: 12 }); tx(c, t, { fontSize: 13, fontWeight: 600, fill: solid(T.sub) }); build(c); };
  const a = line();
  cell(a, '点「撤销」：建了询盘的先确认', (c) => {
    const { b, f } = U.modal(c, '撤销自动处理？', 'fill_container');
    tx(b, '询盘 IQ20261223011 会作废，线索回到待处理。客户 PT. Contoh Galangan 不变。', { fontSize: 14, fill: solid(T.body), width: 'fill_container', textGrowth: 'fixed-width', lineHeight: 1.6 });
    box(f, { width: 'fill_container' }); U.btn(f, '取消'); U.primaryBtn(f, '撤销');
  });
  cell(a, '新客户：一起作废的写清楚', (c) => {
    const { b, f } = U.modal(c, '撤销自动处理？', 'fill_container');
    tx(b, '客户 Marco Ruiz、商机 OP20261223003、询盘 IQ20261223012 会作废，线索回到待处理。', { fontSize: 14, fill: solid(T.body), width: 'fill_container', textGrowth: 'fixed-width', lineHeight: 1.6 });
    box(f, { width: 'fill_container' }); U.btn(f, '取消'); U.primaryBtn(f, '撤销');
  });
  const bar = (c, t) => { const k = card(c, { width: 'fill_container', layout: 'horizontal', gap: 8, alignItems: 'center', padding: [14, 16] }); tx(k, t, { fontSize: 13, fill: solid(T.sub), width: 'fill_container' }); U.disabledBtn(k, '撤销'); U.primaryBtn(k, '下一条待处理 · 6'); };
  const d = line();
  cell(d, '询盘已有后续：不能撤销，写明去哪处理', (c) => bar(c, '询盘已有报价，请在询盘里处理'));
  cell(d, '超过 7 天', (c) => bar(c, '已超过 7 天，不能撤销'));
  const e = line();
  cell(e, '自动处理没有完成：留在待处理', (c) => {
    const k = card(c, { width: 'fill_container', layout: 'vertical', gap: 12, padding: [18, 18] });
    tx(k, '处理方式', { fontSize: 16, fontWeight: 600, fill: solid(T.ink) });
    note(U, T, k, 'triangle-alert', '自动处理没有完成：客户刚被登记。请确认后处理', st(T, 'warn'));
  });
  cell(e, '自动忽略、只提醒的：直接撤销，不弹确认', (c) => {
    const k = box(c, { layout: 'horizontal', gap: 10, alignItems: 'center', padding: [10, 16], cornerRadius: 8, fill: solid(T.card), effects: T.key === 'light' ? MODAL_SH : [] });
    icon(k, 'circle-check', 16, INK[T.key].ok); tx(k, '已撤销，线索回到待处理', { fontSize: 14, fill: solid(T.ink) });
  });
}

autoSettings(LIGHT, 'A1 自动处理-各种状态-浅色', ROWS_MIX);
autoSettings(DARK, 'A2 自动处理-各种状态-深色', ROWS_MIX);
autoSettings(LIGHT, 'A3 自动处理-刚上线全部关闭-浅色', ROWS_NEW);
unlimited(LIGHT, 'A4 改为无限制-确认-浅色');
autoList(LIGHT, 'A5 线索管理-自动处理-浅色');
autoList(DARK, 'A6 线索管理-自动处理-深色');
autoDetail(LIGHT, 'A7 线索详情-自动建询盘-浅色');
autoDetail(DARK, 'A8 线索详情-自动建询盘-深色');
undoStates(LIGHT, 'A9 撤销与失败-浅色');

// 新客户：客户、商机、询盘一起建好；没有具体需求的只有客户和商机
function autoNew(T, name) {
  const U = more(T); const { tx, box, icon, card, hr } = U;
  const root = I(null, { type: 'frame', name, width: 1138, height: 360, layout: 'horizontal', gap: 24, padding: [32, 32], alignItems: 'start', fill: solid(T.page) });
  const cell = (t, who, rows) => {
    const c = box(root, { width: 'fill_container', layout: 'vertical', gap: 12 }); tx(c, t, { fontSize: 13, fontWeight: 600, fill: solid(T.sub) });
    const t1 = box(c, { layout: 'horizontal', gap: 8, alignItems: 'center' }); tx(t1, who, { fontSize: 20, fontWeight: 600, fill: solid(T.ink) }); U.label(t1, '已建单', st(T, 'ok')); autoTag(U, T, t1);
    const pc = card(c, { width: 'fill_container', layout: 'vertical', gap: 4, padding: [20, 20] });
    const h = box(pc, { width: 'fill_container', layout: 'horizontal', gap: 8, alignItems: 'center', padding: [0, 0, 8, 0] });
    icon(h, 'circle-check', 18, INK[T.key].ok); tx(h, '建好的单据', { fontSize: 16, fontWeight: 600, fill: solid(T.ink), width: 'fill_container' }); tx(h, '系统自动处理 · 今天 10:38', { fontSize: 13, fill: solid(T.sub) });
    rows.forEach(([k, v, extra], i) => { const r = box(pc, { width: 'fill_container', height: 48, layout: 'horizontal', gap: 12, alignItems: 'center' }); tx(r, k, { fontSize: 14, fill: solid(T.sub), width: 48 }); tx(r, v, { fontSize: 14, fontWeight: 500, fill: solid(P), width: 'fill_container' }); if (extra) U.label(r, extra, T.st.neu); if (i < rows.length - 1) hr(pc); });
  };
  cell('新客户，写了型号和数量：三张单据一起建', 'Marco Ruiz', [['客户', 'Marco Ruiz', '新客户'], ['商机', 'OP20261223003'], ['询盘', 'IQ20261223012', 'AI 解析中']]);
  cell('新客户，只留了联系方式：不建询盘', 'Youssef Adel', [['客户', 'Youssef Adel', '新客户'], ['商机', 'OP20261223004']]);
}
autoNew(LIGHT, 'A10 线索详情-自动建新客户-浅色');
