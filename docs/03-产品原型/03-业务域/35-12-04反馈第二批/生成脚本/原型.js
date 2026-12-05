// 12-04 反馈第二批原型（第 1 条：实拍任务引用已有图片；第 3 条：询价分配「已退回」与流转记录）。
// build.py 把 30-业务凭证/生成脚本-收付款 的 _kit.js、凭证原型.js（去掉末尾出图调用）与本文件拼起来。

const lab = (U, T, p, t, req) => { const l = U.box(p, { layout: 'horizontal', gap: 2 }); if (req) U.tx(l, '*', { fontSize: 13, fill: solid(T.st.err[0]) }); U.tx(l, t, { fontSize: 13, fill: solid(T.sub) }); return l; };
const scrim = (T, name, w, h, o) => I(null, Object.assign({ type: 'frame', name, width: w || 860, height: h || 760, layout: 'vertical', justifyContent: 'center', alignItems: 'center', fill: solid(SCRIM[T.key]) }, o || {}));
// 图片缩略图：浅灰底 + 图片图标，代表一张照片
const thumb = (U, T, p, s, o) => {
  o = o || {};
  const t = U.box(p, { width: s, height: s, cornerRadius: 8, layout: 'none', clipContent: true, fill: solid(T.key === 'light' ? '#E9ECEF' : '#2C2C2C'), stroke: o.on ? { thickness: 2, fill: solid(P) } : undefined });
  const mid = U.box(t, { x: 0, y: 0, width: s, height: s, layout: 'vertical', justifyContent: 'center', alignItems: 'center' });
  U.icon(mid, o.icon || 'image', Math.round(s / 3), T.faint, false);
  if (o.check !== undefined) {
    const c = U.box(t, { x: 6, y: 6, width: 20, height: 20, cornerRadius: 6, layout: 'horizontal', justifyContent: 'center', alignItems: 'center', fill: solid(o.check ? P : '#FFFFFF'), stroke: o.check ? undefined : { thickness: 1, fill: solid(T.field) } });
    if (o.check) U.icon(c, 'check', 14, '#FFFFFF', false);
  }
  if (o.tag) { const g = U.box(t, { x: 6, y: s - 26, layout: 'horizontal', padding: [2, 6], cornerRadius: 4, fill: solid('#5A6169') }); U.tx(g, o.tag, { fontSize: 11, fill: solid('#FFFFFF') }); }
  return t;
};
// 分段控件（页面上的轨道比页面底深一档）
const seg = (U, T, p, items, on) => { const s = U.box(p, { layout: 'horizontal', padding: [3, 3], cornerRadius: 8, fill: solid(T.key === 'light' ? '#EDEFF2' : '#262626') }); for (const t of items) { const it = U.box(s, { layout: 'horizontal', alignItems: 'center', height: 30, padding: [0, 14], cornerRadius: 6, fill: solid(t === on ? T.card : (T.key === 'light' ? '#EDEFF2' : '#262626')), effects: t === on && T.key === 'light' ? SH : [] }); U.tx(it, t, { fontSize: 13, fontWeight: t === on ? 600 : 400, fill: solid(t === on ? T.ink : T.sub) }); } return s; };

// ———— Q1 实拍任务抽屉：营销图格子里，上传旁边多一个「从已有图片选」
function shootDrawer(T, name) {
  const U = more(T); const { tx, box, icon, btn, primaryBtn, hr } = U;
  const root = scrim(T, name, 1100, 760, { justifyContent: 'start', alignItems: 'end' });
  const d = box(root, { width: 760, height: 'fill_container', layout: 'vertical', fill: solid(T.card) });
  const h = box(d, { width: 'fill_container', height: 60, layout: 'horizontal', alignItems: 'center', gap: 10, padding: [0, 24] });
  icon(h, 'x', 18, T.sub, false); tx(h, '实拍任务 · 6ES7214-1AG40-0XB0', { fontSize: 16, fontWeight: 600, fill: solid(T.ink) }); pill(U, T, h, '待拍摄', T.st.neu);
  hr(d);
  const b = box(d, { width: 'fill_container', height: 'fill_container', layout: 'vertical', gap: 14, padding: [16, 24] });
  tx(b, 'Siemens · PLC · GR2026120300007 · SO2026112800014', { fontSize: 14, fill: solid(T.faint) });
  const slot = box(b, { width: 'fill_container', layout: 'vertical', gap: 10, padding: [14, 16], cornerRadius: 12, fill: solid(T.tonal) });
  const sh = box(slot, { layout: 'horizontal', gap: 8, alignItems: 'center' }); tx(sh, '营销图', { fontSize: 14, fontWeight: 600, fill: solid(T.ink) }); pill(U, T, sh, '2/6', T.st.warn);
  const g = box(slot, { width: 'fill_container', layout: 'horizontal', gap: 10 });
  thumb(U, T, g, 96); thumb(U, T, g, 96);
  const up = box(g, { width: 96, height: 96, cornerRadius: 8, layout: 'vertical', gap: 6, justifyContent: 'center', alignItems: 'center', stroke: { thickness: 1, fill: solid(T.field), dashPattern: [4, 3] } });
  icon(up, 'upload', 20, T.sub, false); tx(up, '上传', { fontSize: 12, fill: solid(T.sub) });
  const pick = box(g, { width: 96, height: 96, cornerRadius: 8, layout: 'vertical', gap: 6, justifyContent: 'center', alignItems: 'center', padding: [0, 6], stroke: { thickness: 1, fill: solid(T.field), dashPattern: [4, 3] } });
  icon(pick, 'images', 20, P, false); tx(pick, '从已有图片选', { fontSize: 12, fill: solid(P) });
  const tip = box(b, { width: 'fill_container', layout: 'horizontal', gap: 8, padding: [10, 12], cornerRadius: 8, fill: solid(T.tonal) });
  icon(tip, 'info', 14, T.faint); tx(tip, '拍 6 张带公司 Logo 摆台的营销图，够了任务自动完成。验货时拍的照片、商品档案里的图片可以直接选进来，不用重拍。', { fontSize: 12, fill: solid(T.sub), width: 'fill_container', textGrowth: 'fixed-width', lineHeight: 1.5 });
  box(b, { height: 'fill_container' });
  hr(d);
  const f = box(d, { width: 'fill_container', layout: 'horizontal', gap: 8, padding: [12, 24] });
  btn(f, '跳过'); box(f, { width: 'fill_container' }); btn(f, '这个型号的素材'); btn(f, '关闭');
}

// ———— Q2 选已有图片：这个型号已有的图片按来源分组，勾选后加入营销图（同一个文件，不重复占空间）
function pickExisting(T, name) {
  const U = more(T); const { tx, box, icon, btn, primaryBtn } = U;
  const root = scrim(T, name, 1000, 820);
  const { b, f } = U.modal(root, '从已有图片选', 820, 'Siemens 6ES7214-1AG40-0XB0 · 营销图还差 4 张');
  const group = (title, meta, items) => {
    const gp = box(b, { width: 'fill_container', layout: 'vertical', gap: 8 });
    const gh = box(gp, { width: 'fill_container', layout: 'horizontal', gap: 8, alignItems: 'center' });
    tx(gh, title, { fontSize: 14, fontWeight: 600, fill: solid(T.ink) }); tx(gh, meta, { fontSize: 12, fill: solid(T.faint) });
    const row = box(gp, { width: 'fill_container', layout: 'horizontal', gap: 10 });
    for (const it of items) thumb(U, T, row, 112, it);
  };
  group('验收入库照片', 'GR2026120300007 · 12-03 仓库 陈宇 上传', [{ check: true, on: true }, { check: true, on: true }, { check: false }, { check: false }, { icon: 'film', tag: '视频不可选' }]);
  group('商品档案', 'Siemens 6ES7214-1AG40-0XB0', [{ check: false }, { check: false }]);
  group('其他单据', '采购订单、售后单里的图片', [{ check: false }]);
  tx(b, '选中的图片加入营销图后进素材库「营销实拍」并用于发品；原来的单据里照样保留。', { fontSize: 12, fill: solid(T.sub) });
  const s = box(f, { width: 'fill_container', layout: 'horizontal', gap: 8, alignItems: 'center' }); tx(s, '已选 2 张，加入后营销图 4/6', { fontSize: 14, fill: solid(T.sub) });
  btn(f, '取消'); primaryBtn(f, '加入营销图');
}

// ———— R1 询价分配：新增「已退回」页签，采购以型号存疑退回的任务在这里等业务员核实
function boardReturned(T, name) {
  const { main } = fshell(T, 1440, 700, name, [['工作台', 0], ['询价分配', 1]], '');
  const U = more(T); const { tx, box, card, icon } = U;
  const head = box(main, { width: 'fill_container', layout: 'horizontal', alignItems: 'center' });
  tx(head, '询价分配', { fontSize: 20, fontWeight: 600, fill: solid(T.ink) });
  const c = card(main, { width: 'fill_container', layout: 'vertical', gap: 12, padding: [12, 16, 16, 16] });
  const tabs = box(c, { width: 'fill_container', layout: 'horizontal', gap: 24 });
  for (const [t, n, on] of [['待分配', '12'], ['已退回', '2', 1], ['询价中', '31'], ['待审核', '3'], ['已回价', ''], ['全部', '']]) {
    const it = box(tabs, { layout: 'vertical', gap: 8 });
    const tl = box(it, { layout: 'horizontal', gap: 6, alignItems: 'center' });
    tx(tl, t, { fontSize: 14, fontWeight: on ? 600 : 400, fill: solid(on ? P : T.body) });
    if (n) tx(tl, n, { fontSize: 13, fontFamily: NUM, fill: solid(on ? P : T.faint) });
    I(it, { type: 'frame', width: 'fill_container', height: 2, fill: solid(on ? P : T.card) });
  }
  const note = box(c, { width: 'fill_container', layout: 'horizontal', gap: 8, alignItems: 'center', padding: [8, 12], cornerRadius: 8, fill: solid(T.tonal) });
  icon(note, 'info', 14, T.faint); tx(note, '采购以「型号存疑」退回的任务：等业务员核实型号、补铭牌照片，核实后自动回到待分配。', { fontSize: 13, fill: solid(T.sub) });
  const cols = [{ t: '任务', w: 150 }, { t: '询盘 · 客户', w: 200 }, { t: '品牌 · 品类', w: 130 }, { t: '型号', w: 40, r: 1 }, { t: '退回原因', w: 210 }, { t: '退回', w: 120 }, { t: '业务员', w: 60 }, { t: '状态', w: 'fill_container' }];
  const two = (a, s) => (x) => { const v = box(x, { layout: 'vertical', gap: 2 }); tx(v, a, { fontSize: 14, fill: solid(T.ink) }); tx(v, s, { fontSize: 12, fill: solid(T.faint) }); };
  const why = (r, n) => (x) => { const v = box(x, { layout: 'vertical', gap: 4 }); pill(U, T, v, r, T.st.warn); tx(v, n, { fontSize: 12, fill: solid(T.sub), width: 200, textGrowth: 'fixed-width' }); };
  table(U, T, c, cols, [
    { cells: [two('ST2026120400031', '急'), two('IQ2026120400012', 'Tecno Automation S.A.'), 'Siemens · PLC', '2', why('型号存疑', '铭牌照片模糊，后缀看不清'), two('张海 · 采购', '今天 10:42'), '林熙', (x) => pill(U, T, x, '待业务核实', T.st.warn)] },
    { cells: [two('ST2026120300018', ''), two('IQ2026120300007', 'Ural Electro'), 'ABB · 变频器', '1', why('型号存疑', 'ACS580 没有 -12A7-2 这个规格'), two('王敏 · 采购', '昨天 16:05'), '周宁', (x) => pill(U, T, x, '待业务核实', T.st.warn)] },
  ], { h: 72 });
}

// ———— R2 询盘详情：有型号存疑退回时的提示条，按钮打开核实弹窗
function inquiryBanner(T, name) {
  const { main } = fshell(T, 1440, 520, name, [['工作台', 0], ['IQ2026120400012', 1]], '');
  const U = more(T); const { tx, box, card, icon, btn, primaryBtn } = U;
  const head = box(main, { width: 'fill_container', layout: 'horizontal', alignItems: 'center', gap: 10 });
  tx(head, 'IQ2026120400012', { fontSize: 20, fontWeight: 600, fill: solid(T.ink) }); pill(U, T, head, '询价中', T.st.info);
  const w = box(main, { width: 'fill_container', layout: 'horizontal', gap: 10, padding: [14, 16], cornerRadius: 10, fill: solid(T.st.warn[1]) });
  icon(w, 'circle-alert', 18, T.st.warn[0]);
  const col = box(w, { width: 'fill_container', layout: 'vertical', gap: 4 });
  tx(col, '采购以「型号存疑」退回了 1 个询价任务，等你核实', { fontSize: 14, fontWeight: 600, fill: solid(T.ink) });
  tx(col, 'ST2026120400031 · 张海：铭牌照片模糊，后缀看不清（6ES7214-1AG40、6ES7231-4HD32）。核实型号、补上铭牌照片后提交，任务自动回到待分配。', { fontSize: 13, fill: solid(T.body), width: 'fill_container', textGrowth: 'fixed-width', lineHeight: 1.5 });
  primaryBtn(w, '核实型号');
  const c = card(main, { width: 'fill_container', layout: 'vertical', gap: 12, padding: [16, 16] });
  tx(c, '型号明细', { fontSize: 16, fontWeight: 600, fill: solid(T.ink) });
  const cols = [{ t: '型号', w: 260 }, { t: '品牌 · 品类', w: 200 }, { t: '数量', w: 80, r: 1 }, { t: '询价状态', w: 'fill_container' }];
  table(U, T, c, cols, [
    { cells: [(x) => { tx(x, '6ES7214-1AG40', { fontSize: 14, fontWeight: 600, fill: solid(T.ink) }); pill(U, T, x, '待核实', T.st.warn); }, 'Siemens · PLC', '2', (x) => pill(U, T, x, '已退回', T.st.warn)] },
    { cells: [(x) => { tx(x, '6ES7231-4HD32', { fontSize: 14, fontWeight: 600, fill: solid(T.ink) }); pill(U, T, x, '待核实', T.st.warn); }, 'Siemens · PLC', '1', (x) => pill(U, T, x, '已退回', T.st.warn)] },
  ]);
}

// ———— R3 核实型号：逐个型号确认或改正，每个型号要有铭牌照片；提交后任务回到待分配
function verifyModal(T, name) {
  const U = more(T); const { tx, box, icon, btn, primaryBtn, hr } = U;
  const root = scrim(T, name, 980, 760);
  const { b, f } = U.modal(root, '核实型号', 800, 'ST2026120400031 · 张海退回：铭牌照片模糊，后缀看不清');
  const row = (orig, fixed, plates, ok) => {
    const r = box(b, { width: 'fill_container', layout: 'horizontal', gap: 16, padding: [14, 16], cornerRadius: 10, fill: solid(T.tonal) });
    const a = box(r, { width: 220, layout: 'vertical', gap: 6 }); lab(U, T, a, '询盘里的型号'); tx(a, orig, { fontSize: 14, fontWeight: 600, fill: solid(T.ink) });
    const m = box(r, { width: 'fill_container', layout: 'vertical', gap: 6 }); lab(U, T, m, '核实后的型号', 1);
    const fi = box(m, { width: 'fill_container', height: 40, layout: 'horizontal', alignItems: 'center', padding: [0, 12], cornerRadius: 8, fill: solid(T.card), stroke: { thickness: 1, fill: solid(T.field) } }); tx(fi, fixed, { fontSize: 14, fill: solid(T.ink) });
    tx(m, fixed === orig ? '型号没问题，保持不变' : '已改正，采购按新型号询价', { fontSize: 12, fill: solid(T.sub) });
    const p = box(r, { width: 230, layout: 'vertical', gap: 6 }); lab(U, T, p, '铭牌照片', 1);
    const g = box(p, { layout: 'horizontal', gap: 8 });
    for (let i = 0; i < plates; i++) thumb(U, T, g, 56);
    const up = box(g, { width: 56, height: 56, cornerRadius: 8, layout: 'vertical', justifyContent: 'center', alignItems: 'center', fill: solid(T.card), stroke: { thickness: 1, fill: solid(ok ? T.field : T.st.err[0]), dashPattern: [4, 3] } }); icon(up, 'plus', 18, ok ? T.sub : T.st.err[0], false);
    if (!ok) tx(p, '请上传铭牌照片', { fontSize: 12, fill: solid(T.st.err[0]) });
  };
  row('6ES7214-1AG40', '6ES7214-1AG40-0XB0', 2, 1);
  row('6ES7231-4HD32', '6ES7231-4HD32', 0, 0);
  const n = box(b, { width: 'fill_container', layout: 'vertical', gap: 6 }); lab(U, T, n, '给采购的说明（选填）'); U.field(n, 'fill_container', '', '客户重新拍了铭牌，后缀是 -0XB0', {});
  const s = box(f, { width: 'fill_container', layout: 'horizontal', gap: 6, alignItems: 'center' }); icon(s, 'info', 14, T.faint); tx(s, '提交后任务回到待分配，按分配规则重新分配', { fontSize: 13, fill: solid(T.sub) });
  btn(f, '取消'); primaryBtn(f, '提交核实');
}

// ———— R4 任务详情：新增「流转记录」，每次状态变化一行（谁、什么时候、从哪到哪、说明）
function taskTrail(T, name) {
  const U = more(T); const { tx, box, icon, hr } = U;
  const root = scrim(T, name, 1000, 860, { justifyContent: 'start', alignItems: 'end' });
  const d = box(root, { width: 640, height: 'fill_container', layout: 'vertical', fill: solid(T.card) });
  const h = box(d, { width: 'fill_container', height: 60, layout: 'horizontal', alignItems: 'center', gap: 10, padding: [0, 24] });
  icon(h, 'x', 18, T.sub, false); tx(h, 'ST2026120400031 · Siemens · PLC', { fontSize: 16, fontWeight: 600, fill: solid(T.ink) });
  hr(d);
  const b = box(d, { width: 'fill_container', height: 'fill_container', layout: 'vertical', gap: 16, padding: [16, 24] });
  const tabs = box(b, { width: 'fill_container', layout: 'horizontal', gap: 24 });
  for (const [t, on] of [['型号与回价', 0], ['铭牌图片', 0], ['流转记录', 1]]) { const it = box(tabs, { layout: 'vertical', gap: 8 }); tx(it, t, { fontSize: 14, fontWeight: on ? 600 : 400, fill: solid(on ? P : T.body) }); I(it, { type: 'frame', width: 'fill_container', height: 2, fill: solid(on ? P : T.card) }); }
  const steps = [
    ['12-04 09:12', '系统', '按分配规则分给王敏', '待分配 → 询价中', 0, ''],
    ['12-04 09:12', '林熙 · 业务员', '核实型号后自动回到待分配', '已退回 → 待分配', 0, '6ES7214-1AG40 改为 6ES7214-1AG40-0XB0；补了 2 张铭牌照片。客户重新拍了铭牌，后缀是 -0XB0'],
    ['12-03 16:05', '张海 · 采购', '退回：型号存疑', '询价中 → 已退回', 1, '铭牌照片模糊，后缀看不清'],
    ['12-03 10:30', '系统', '按分配规则分给张海', '待分配 → 询价中', 0, ''],
    ['12-03 10:28', '林熙 · 业务员', '确认型号，生成询价任务', '→ 待分配', 0, ''],
  ];
  const tl = box(b, { width: 'fill_container', layout: 'vertical' });
  steps.forEach(([time, who, act, flow, warn, note], i) => {
    const r = box(tl, { width: 'fill_container', layout: 'horizontal', gap: 12 });
    const rail = box(r, { width: 12, height: 'fill_container', layout: 'vertical', alignItems: 'center' });
    I(rail, { type: 'ellipse', width: 10, height: 10, fill: solid(i === 0 ? P : (warn ? T.st.warn[0] : T.field)) });
    if (i < steps.length - 1) I(rail, { type: 'frame', width: 2, height: 'fill_container', fill: solid(T.line) });
    const c = box(r, { width: 'fill_container', layout: 'vertical', gap: 4, padding: [0, 0, 18, 0] });
    const top = box(c, { width: 'fill_container', layout: 'horizontal', gap: 8, alignItems: 'center' });
    tx(top, act, { fontSize: 14, fontWeight: 600, fill: solid(T.ink) }); pill(U, T, top, flow, warn ? T.st.warn : T.st.neu);
    tx(c, `${time} · ${who}`, { fontSize: 12, fontFamily: NUM, fill: solid(T.faint) });
    if (note) tx(c, note, { fontSize: 13, fill: solid(T.body), width: 'fill_container', textGrowth: 'fixed-width', lineHeight: 1.5 });
  });
}

shootDrawer(LIGHT, 'Q1 实拍任务-从已有图片选-浅色');
pickExisting(LIGHT, 'Q2 选已有图片-浅色');
pickExisting(DARK, 'Q2d 选已有图片-深色');
boardReturned(LIGHT, 'R1 询价分配-已退回页签-浅色-1440');
inquiryBanner(LIGHT, 'R2 询盘详情-待核实提示-浅色-1440');
verifyModal(LIGHT, 'R3 核实型号弹窗-浅色');
taskTrail(LIGHT, 'R4 任务详情-流转记录-浅色');
