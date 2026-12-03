// openspec warehouse-workbench 原型：工作台「仓库」看板（仓库待办、近 30 天入库、近 30 天出库），拍摄角色只看到待拍摄。
// 单独用 op design 生成；令牌取自 src/theme/palette.ts（浅色、深色），内容宽 1060 按本机 1366 带侧栏。
// 待办行照公共 TodoItem（图标块 38、名称 600、说明 12 次要色、数字 20/600、右箭头），柱图照 TrendBars（往期浅灰、只亮今天、横轴只写首尾）。数据为示意。
const F = 'Public Sans';
const fill = (c) => [{ type: 'solid', color: c }];
const THEMES = {
  light: { canvas: '#F4F6F8', card: '#FFFFFF', track: '#E9ECEF', hairline: '#E5E8EB', ink: '#212B36', sub: '#3E4750', mute: '#637381', faint: '#919EAB', green: '#118D57', greenSoft: '#DCF6E5', info: '#006C9C', infoSoft: '#D6F4F9', blue: '#1877F2', blueSoft: 'rgba(24,119,242,0.12)', orange: '#B76E00', orangeSoft: '#FFF2D6', neutralSoft: '#ECEEF0', chart: '#FDA92D', past: '#DFE3E8', grid: '#EEF0F2', shadow: [{ type: 'shadow', offsetX: 0, offsetY: 12, blur: 24, spread: -4, color: 'rgba(145,158,171,0.12)' }], stroke: null },
  dark: { canvas: '#0A0A0A', card: '#1A1A1A', track: '#262626', hairline: '#2A2A2A', ink: '#F5F5F5', sub: '#E0E0E0', mute: '#A0A0A0', faint: '#6E6E6E', green: '#22C55E', greenSoft: '#1B3525', info: '#00B8D9', infoSoft: '#163339', blue: '#1877F2', blueSoft: 'rgba(24,119,242,0.16)', orange: '#FFAB00', orangeSoft: '#3F3116', neutralSoft: '#2F2F2F', chart: '#FDA92D', past: '#363636', grid: '#262626', shadow: [], stroke: { thickness: 1, align: 'inside', fill: fill('#2A2A2A') } },
};
const W = 1060;

function kit(C) {
  const T = (p, content, o = {}) => I(p, { type: 'text', name: 'fill=' + (o.color || C.sub), content, fontFamily: F, fontSize: o.size || 13, fontWeight: o.weight || 400, lineHeight: 1.5, fill: fill(o.color || C.sub), ...(o.w ? { width: o.w, textGrowth: 'fixed-width' } : {}) });
  const H = (p, gap = 6, o = {}) => I(p, { type: 'frame', layout: 'horizontal', gap, alignItems: 'center', ...o });
  const V = (p, gap = 0, o = {}) => I(p, { type: 'frame', layout: 'vertical', gap, ...o });
  const card = (p, w, o = {}) => V(p, 12, { width: w, padding: 20, cornerRadius: 10, fill: fill(C.card), effects: C.shadow, ...(C.stroke ? { stroke: C.stroke } : {}), ...o });
  const icon = (p, n, s, c) => I(p, { type: 'icon_font', name: 'fill=' + c, iconFontName: n, width: s, height: s, fill: fill(c) });
  return { T, H, V, card, icon };
}

const page = (name, C) => I(null, { type: 'frame', name, layout: 'vertical', gap: 16, padding: 32, width: W + 64, fill: fill(C.canvas) });

// 组件标题放在卡外的页面底上（规范 D33），右侧是小字说明或「查看全部」
function title(root, C, text, o = {}) {
  const { T, H, icon } = kit(C);
  const h = H(root, 8, { width: o.w || W });
  T(h, text, { size: 16, weight: 600, color: C.ink });
  if (o.help) icon(h, 'info', 14, C.faint);
  H(h, 0, { width: 'fill_container' });
  if (o.note) T(h, o.note, { size: 12, color: C.mute });
  return h;
}

const TONE = (C) => ({ blue: [C.blue, C.blueSoft], violet: [C.info, C.infoSoft], green: [C.green, C.greenSoft], orange: [C.orange, C.orangeSoft], gray: [C.sub, C.neutralSoft] });

function todo(p, C, it, w) {
  const { T, H, V, icon } = kit(C);
  const [fg, bg] = TONE(C)[it.tone];
  const r = H(p, 12, { width: w, height: 52, padding: [0, 8] });
  const chip = H(r, 0, { width: 38, height: 38, cornerRadius: 10, fill: fill(bg), justifyContent: 'center' });
  icon(chip, it.icon, 18, fg);
  const t = V(r, 2, { width: 'fill_container' });
  T(t, it.title, { size: 14, weight: 600, color: C.ink });
  T(t, it.desc, { size: 12, color: C.mute });
  T(r, String(it.count), { size: 20, weight: 600, color: C.ink });
  icon(r, 'chevron-right', 16, C.faint);
}

// 六项与列表状态下拉同口径；说明取自各页面现有的帮助文字
const ITEMS = [
  { icon: 'package-open', tone: 'blue', title: '待收货', desc: '按发货单验收，只记实收、合格、不良', count: 3 },
  { icon: 'package', tone: 'violet', title: '待打包', desc: '按业务员的发货通知打包装箱', count: 2 },
  { icon: 'truck', tone: 'green', title: '待交快递', desc: '已打包，交国内快递发往货代', count: 1 },
  { icon: 'undo-2', tone: 'blue', title: '退货待入库', desc: '业务员确认销售退货单后生成', count: 1 },
  // 要人决定的事用警告色，数量为 0 时转中性（公共 alertTone，同「到货差异待处理」）
  { icon: 'clipboard-list', tone: 'gray', title: '退货待处理', desc: '已验收入库，在详情页处理去向', count: 0 },
  { icon: 'camera', tone: 'violet', title: '待拍摄', desc: '验收入库后合格、还没有营销图的型号', count: 4 },
];

function todoCard(root, C, items) {
  const { V, H, card } = kit(C);
  title(root, C, '仓库待办');
  const c = card(root, W, { gap: 0, padding: [12, 12] });
  const colW = Math.floor((W - 24 - 48) / 3);
  for (let i = 0; i < items.length; i += 3) {
    const row = H(c, 24, { width: 'fill_container' });
    items.slice(i, i + 3).forEach((it) => todo(row, C, it, colW));
  }
  return c;
}

function bars(p, C, values, w) {
  const { T, H, V } = kit(C);
  const max = 40;
  const chartH = 150;
  const box = V(p, 6, { width: w });
  const plot = H(box, 0, { width: w, height: chartH, alignItems: 'end' });
  const axis = V(plot, 0, { width: 28, height: chartH, justifyContent: 'space_between' });
  ['40', '20', '0'].forEach((v) => T(axis, v, { size: 12, color: C.faint }));
  const area = H(plot, 4, { width: w - 28, height: chartH, alignItems: 'end', padding: [0, 0, 0, 8] });
  values.forEach((v, i) => {
    const last = i === values.length - 1;
    const col = V(area, 2, { width: 'fill_container', alignItems: 'center', justifyContent: 'end', height: chartH });
    if (last) T(col, String(v), { size: 12, weight: 600, color: C.ink });
    I(col, { type: 'rectangle', width: 'fill_container', height: Math.max(2, Math.round((v / max) * (chartH - 22))), cornerRadius: [3, 3, 0, 0], fill: fill(last ? C.chart : C.past) });
  });
  const x = H(box, 0, { width: w, padding: [0, 0, 0, 36] });
  T(x, '11月4日', { size: 12, color: C.mute });
  H(x, 0, { width: 'fill_container' });
  T(x, '今天', { size: 12, weight: 600, color: C.ink });
}

const IN = [12, 0, 18, 24, 6, 0, 0, 30, 14, 9, 22, 0, 0, 16, 28, 11, 7, 19, 0, 0, 25, 13, 8, 21, 17, 0, 0, 10, 26, 14];
const OUT = [8, 0, 10, 15, 12, 0, 0, 20, 9, 14, 6, 0, 0, 18, 11, 16, 9, 12, 0, 0, 14, 22, 7, 10, 19, 0, 0, 13, 8, 17];

function trendRow(root, C) {
  const { H, V, card } = kit(C);
  const row = H(root, 16, { width: W, alignItems: 'start' });
  const half = (W - 16) / 2;
  [['近 30 天入库', '每天验收入库的实收件数，已冲销的不算', IN], ['近 30 天出库', '每天打包的件数，已撤回的不算', OUT]].forEach(([t, help, vals]) => {
    const col = V(row, 12, { width: half });
    title(col, C, t, { help: true, note: '共 ' + vals.reduce((a, b) => a + b, 0) + ' 件', w: half });
    const c = card(col, half);
    bars(c, C, vals, half - 40);
  });
}

function greet(root, C, name) {
  const { T } = kit(C);
  T(root, '上午好，' + name, { size: 20, weight: 600, color: C.ink });
}

function warehouse(key, C) {
  const root = page(key, C);
  greet(root, C, '陈仓管');
  todoCard(root, C, ITEMS);
  trendRow(root, C);
  return root;
}

function shooter(key, C) {
  const root = page(key, C);
  greet(root, C, '小李');
  todoCard(root, C, ITEMS.filter((x) => x.title === '待拍摄'));
  kit(C).T(root, '拍摄角色只有实拍任务和素材库的权限：仓库待办只显示待拍摄，不显示近 30 天入库、出库。', { size: 12, color: C.mute, w: W });
  return root;
}

warehouse('K1 工作台-仓库-浅色', THEMES.light);
warehouse('K2 工作台-仓库-深色', THEMES.dark);
shooter('K1b 工作台-拍摄-浅色', THEMES.light);
