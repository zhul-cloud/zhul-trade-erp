// 询盘确认页的型号明细放哪（R41，UI-127）：可编辑明细 1484 宽，现状放在 680 宽的左栏里只露出 46%。
// 单独用 op design 生成，尺寸按本机 1366 实测，数据为示意。
const F = 'Public Sans';
const fill = (c) => [{ type: 'solid', color: c }];
const T = (p, content, o = {}) => I(p, { type: 'text', name: 'c:' + o.color, content, fontFamily: F, fontSize: o.size || 13, fontWeight: o.weight || 400, lineHeight: 1.5, fill: fill(o.color), ...(o.w ? { width: o.w, textGrowth: 'fixed-width' } : {}) });
const H = (p, gap = 6, o = {}) => I(p, { type: 'frame', layout: 'horizontal', gap, alignItems: 'center', ...o });
const V = (p, gap = 0, o = {}) => I(p, { type: 'frame', layout: 'vertical', gap, ...o });
const INK = '#212B36', SUB = '#454F5B', MUTE = '#919EAB', HEAD_C = '#637381', LINE = '#EDEFF2', BORDER = '#DFE3E8', HEAD = '#F9FAFB', CANVAS = '#F4F6F8', CARD = '#FFFFFF', INSET = '#F7F8FA';
const GREEN = '#118D57', GREEN_SOFT = '#DCF6E5', ORANGE = '#B76E00', ORANGE_SOFT = '#FFF1D6', INFO = '#006C9C', INFO_SOFT = '#D6F4F9', PRIMARY = '#FDA92D', LINK = '#B76E00';
const SHADOW = [{ type: 'shadow', offsetX: 0, offsetY: 12, blur: 24, spread: -4, color: 'rgba(145,158,171,0.12)' }];
const W = 1060, SIDE = 360, MAIN = W - SIDE - 20;

const card = (p, w, title, o = {}) => { const c = V(p, 12, { width: w, padding: 20, cornerRadius: 10, fill: fill(CARD), effects: SHADOW, ...o }); if (title) T(c, title, { size: 16, weight: 600, color: INK }); return c; };
const pill = (p, text, bg, fg) => { const b = H(p, 0, { height: 22, padding: [0, 8], cornerRadius: 4, fill: fill(bg) }); T(b, text, { size: 12, weight: 600, color: fg }); };
const input = (p, w, text, o = {}) => { const b = H(p, 4, { width: w, height: o.h || 24, padding: o.h ? [4, 8] : [0, 8], alignItems: o.h ? 'start' : 'center', cornerRadius: 6, fill: fill(CARD), clipContent: true, stroke: { thickness: 1, align: 'inside', fill: fill(BORDER) } }); T(b, text, { size: 13, color: o.mute ? MUTE : INK, ...(o.h ? { w: w - 16 } : {}) }); };

const ROWS = [
  { brand: 'Siemens', cat: 'PLC', model: '6ES7214-1AG40-0XB0', code: '—', zh: 'CPU 1214C，直流供电，继电器输出', en: 'CPU 1214C, DC/DC/Relay', qty: '2', src: '复用历史价', sub: 'CNY 1,780.00 · 12 天前' },
  { brand: 'Schneider Electric', cat: '接触器', model: 'LC2D18B7', code: '—', zh: '可逆接触器，线圈 AC24V', en: 'Reversing contactor, 24V AC coil', qty: '20', src: '待询价', warn: true },
  { brand: 'OMRON', cat: '传感器', model: 'E3Z-D61', code: '选填', zh: '扩散反射型光电开关，NPN，线长 2 米', en: 'Photoelectric sensor, NPN', qty: '10', src: '待询价' },
];
// 列宽：wide 为现状（1484，含展开列 48），fit 为通栏后收窄（1060，不横滚）
const COLS = {
  wide: [['', 48, ''], ['#', 48, 'n'], ['品牌 / 品类', 190, 'b'], ['型号 / 订货号', 240, 'm'], ['描述（中 / EN）', 360, 'd'], ['数量', 130, 'q'], ['生命周期', 170, 'l'], ['价格来源', 250, 's'], ['', 48, 'x']],
  fit: [['', 40, ''], ['#', 40, 'n'], ['品牌 / 品类', 160, 'b'], ['型号 / 订货号', 210, 'm'], ['描述（中 / EN）', 240, 'd'], ['数量 / 生命周期', 140, 'ql'], ['价格来源', 190, 's'], ['', 40, 'x']],
};
const items = (p, w, kind) => {
  const cols = COLS[kind];
  const total = cols.reduce((s, c) => s + c[1], 0);
  const c = V(p, 0, { width: w, cornerRadius: 10, fill: fill(CARD), effects: SHADOW, clipContent: true });
  const hd = H(c, 8, { width: w, height: 48, padding: [0, 16] });
  T(hd, '全部型号', { size: 16, weight: 600, color: INK });
  pill(hd, '3 个型号', '#ECEEF0', SUB);
  T(hd, kind === 'wide' ? '表格 ' + total + ' 宽，能看到 ' + Math.round((w / total) * 100) + '%' : '全部列一屏看全，不横滚', { size: 12, color: MUTE });
  const body = V(c, 0, { width: w, clipContent: true });
  const rh = H(body, 0, { height: 40, fill: fill(HEAD), width: total });
  cols.forEach(([t, cw]) => { const x = H(rh, 0, { width: cw, padding: [0, 10] }); if (t) T(x, t, { size: 13, color: HEAD_C }); });
  ROWS.forEach((r, i) => {
    const row = H(body, 0, { width: total, height: 116, stroke: { thickness: 1, align: 'inside', fill: fill(LINE) } });
    cols.forEach(([, cw, k]) => {
      const x = V(row, 6, { width: cw, height: 116, padding: [0, 10], justifyContent: 'center' });
      const iw = cw - 20;
      if (k === 'n') T(x, String(i + 1), { size: 12, color: MUTE });
      if (k === 'b') { input(x, iw, r.brand); input(x, iw, r.cat); }
      if (k === 'm') { input(x, iw, r.model); input(x, iw, '订货号 ' + r.code, { mute: true }); if (r.warn) pill(x, '待核实 · 原文 LC2-D18B7', ORANGE_SOFT, ORANGE); }
      if (k === 'd') { if (kind === 'fit') input(x, iw, r.zh, { h: 46 }); else input(x, iw, r.zh); input(x, iw, r.en); }
      if (k === 'q') { const q = H(x, 6); input(q, 58, r.qty); input(q, 44, '个'); }
      if (k === 'l') input(x, iw, '在产');
      if (k === 'ql') { const q = H(x, 6); input(q, 62, r.qty); input(q, 52, '个'); input(x, iw, '在产'); }
      if (k === 's') { pill(x, r.src, r.sub ? INFO_SOFT : ORANGE_SOFT, r.sub ? INFO : ORANGE); if (r.sub) T(x, r.sub, { size: 12, color: SUB }); T(x, r.sub ? '换一个 · 改为重新询价' : '有 2 条历史价 · 改回复用', { size: 12, color: LINK }); }
      if (k === 'x') I(x, { type: 'icon_font', name: 'c:' + MUTE, iconFontName: 'trash-2', width: 16, height: 16, fill: fill(MUTE) });
    });
  });
  if (kind === 'wide') { const bar = H(c, 0, { width: w, height: 8, fill: fill(CARD) }); I(bar, { type: 'frame', width: Math.round((w * w) / total), height: 8, cornerRadius: 4, fill: fill('#C4CDD5') }); }
};
const split = (p, w) => {
  const c = card(p, w, '拆分预览');
  [['A', 'Schneider Electric · 接触器', '1 个型号'], ['B', 'OMRON · 传感器', '1 个型号']].forEach(([a, b, n]) => { const r = H(c, 10, { width: 'fill_container', padding: 10, cornerRadius: 8, fill: fill(INSET) }); pill(r, a, '#ECEEF0', SUB); const v = V(r, 0); T(v, b, { size: 13, weight: 600, color: INK }); T(v, n, { size: 12, color: MUTE }); });
};
const raw = (p, w) => {
  const c = card(p, w, '原始内容');
  T(c, 'Hi, please quote the following items, delivery to Lima:\n1. 6ES7214-1AG40-0XB0 x 2 pcs\n2. LC2-D18B7 x 20 pcs (coil AC24V)\n3. E3Z-D61 x 10 pcs', { size: 13, color: SUB, w: w - 40 });
  const f = H(c, 8);
  [1, 2].forEach(() => I(f, { type: 'frame', width: 72, height: 54, cornerRadius: 6, fill: fill('#E5E8EB') }));
};
const variant = (root, title, note, good, build) => {
  const col = V(root, 10, { width: W + 32 });
  const h = H(col, 8);
  T(h, title, { size: 16, weight: 600, color: INK });
  if (good) { const b = H(h, 0, { height: 22, padding: [0, 8], cornerRadius: 4, fill: fill(GREEN_SOFT) }); T(b, '推荐', { size: 12, weight: 600, color: GREEN }); }
  T(col, note, { size: 13, color: SUB, w: W + 32 });
  const bg = V(col, 16, { padding: 16, cornerRadius: 12, fill: fill(CANVAS) });
  const hd = H(bg, 8, { width: W });
  const ht = V(hd, 2, { width: 'fill_container' });
  T(ht, '确认解析结果', { size: 20, weight: 600, color: INK });
  T(ht, 'IQ20261118001 · PRIME CONTROLS LLC · 独立站 · 2026-11-18', { size: 13, color: SUB });
  const btn = H(hd, 6, { height: 36, padding: [0, 16], cornerRadius: 8, fill: fill(PRIMARY) });
  T(btn, '确认，生成询价任务', { size: 14, weight: 600, color: '#FFFFFF' });
  build(bg);
};
const root = I(null, { type: 'frame', name: 'R41 询盘确认页明细位置对比', layout: 'vertical', gap: 40, padding: [32, 40], width: 'fit_content', fill: fill('#FFFFFF') });
T(root, '询盘确认页的型号明细放哪（R41）', { size: 20, weight: 600, color: INK });
T(root, '这一页要逐行核对、修改型号。明细共 1484 宽，现状放在 680 宽的左栏，描述以后的列（数量、生命周期、价格来源、删除）每行都要横向滚动才看得到。尺寸按本机 1366，数据为示意。', { size: 13, color: SUB, w: W + 32 });
variant(root, 'A 现状：明细在左栏，右栏放拆分预览、原始内容', '原始内容一直在右边，方便对照；但明细只露出 46%，改数量、看价格来源要来回滚。', false, (bg) => {
  const top = H(bg, 20, { alignItems: 'start' });
  items(top, MAIN, 'wide');
  const s = V(top, 16, { width: SIDE });
  split(s, SIDE);
  raw(s, SIDE);
});
variant(root, 'B 明细通栏不横滚，原始内容与拆分预览并排放在上面', '先看原始内容，再往下核对；明细通栏后数量与生命周期并成一列、描述折行，所有列一屏看全。原始内容长时限高、自己滚动。代价：型号多、往下翻时原始内容会滚出屏幕。', true, (bg) => {
  const top = H(bg, 20, { alignItems: 'start' });
  raw(top, MAIN);
  split(top, SIDE);
  items(bg, W, 'fit');
});
variant(root, 'C 明细通栏不横滚，原始内容与拆分预览放在下面', '打开就是要核对的明细；但核对时要翻到最下面看原始内容，型号多时最不方便。', false, (bg) => {
  items(bg, W, 'fit');
  const bottom = H(bg, 20, { alignItems: 'start' });
  raw(bottom, MAIN);
  split(bottom, SIDE);
});
