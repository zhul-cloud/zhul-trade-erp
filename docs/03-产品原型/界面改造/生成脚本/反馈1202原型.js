// openspec feedback-1202-insights 原型：老板看板事业部切换与每日下单、报价单行备注、销售统计待转订单。
// 单独用 op design 生成；令牌取自 src/theme/palette.ts（浅色、深色），内容宽 1060 按本机 1366 带侧栏，数据为示意。
const F = 'Public Sans';
const fill = (c) => [{ type: 'solid', color: c }];
const THEMES = {
  light: { canvas: '#F4F6F8', card: '#FFFFFF', inset: '#F7F8FA', head: '#F9FAFB', track: '#E9ECEF', hairline: '#E5E8EB', control: '#D3D5D8', ink: '#212B36', sub: '#3E4750', mute: '#637381', faint: '#919EAB', green: '#118D57', greenSoft: '#DCF6E5', orange: '#B76E00', orangeSoft: '#FFF2D6', red: '#B71D18', redSoft: '#FFE4DE', info: '#006C9C', infoSoft: '#D6F4F9', neutralSoft: '#ECEEF0', primary: '#FDA92D', link: '#B76E00', primarySoft: '#FFF5E6', chart: '#FDA92D', chartSoft: '#FEDEAE', shadow: [{ type: 'shadow', offsetX: 0, offsetY: 12, blur: 24, spread: -4, color: 'rgba(145,158,171,0.12)' }], stroke: null },
  dark: { canvas: '#0A0A0A', card: '#1A1A1A', inset: '#232323', head: '#222222', track: '#262626', hairline: '#2A2A2A', control: '#4A4A4A', ink: '#F5F5F5', sub: '#E0E0E0', mute: '#A0A0A0', faint: '#6E6E6E', green: '#22C55E', greenSoft: '#1B3525', orange: '#FFAB00', orangeSoft: '#3F3116', red: '#FF6A47', redSoft: '#3F241E', info: '#00B8D9', infoSoft: '#163339', neutralSoft: '#2F2F2F', primary: '#FDA92D', link: '#FDA92D', primarySoft: '#3E311D', chart: '#FDA92D', chartSoft: '#7A5A2A', shadow: [], stroke: { thickness: 1, align: 'inside', fill: fill('#2A2A2A') } },
};
const W = 1060;

function kit(C) {
  const T = (p, content, o = {}) => I(p, { type: 'text', name: 'fill=' + (o.color || C.sub), content, fontFamily: F, fontSize: o.size || 13, fontWeight: o.weight || 400, lineHeight: 1.5, fill: fill(o.color || C.sub), ...(o.w ? { width: o.w, textGrowth: 'fixed-width' } : {}) });
  const H = (p, gap = 6, o = {}) => I(p, { type: 'frame', layout: 'horizontal', gap, alignItems: 'center', ...o });
  const V = (p, gap = 0, o = {}) => I(p, { type: 'frame', layout: 'vertical', gap, ...o });
  const card = (p, w, o = {}) => V(p, 12, { width: w, padding: 20, cornerRadius: 10, fill: fill(C.card), effects: C.shadow, ...(C.stroke ? { stroke: C.stroke } : {}), ...o });
  const pill = (p, text, bg, fg) => { const b = H(p, 0, { height: 22, padding: [0, 8], cornerRadius: 4, fill: fill(bg) }); T(b, text, { size: 12, weight: 600, color: fg }); return b; };
  const icon = (p, n, s, c) => I(p, { type: 'icon_font', name: 'fill=' + c, iconFontName: n, width: s, height: s, fill: fill(c) });
  const iconBox = (p, n, fg, bg) => { const b = H(p, 0, { width: 24, height: 24, cornerRadius: 6, fill: fill(bg), justifyContent: 'center' }); icon(b, n, 14, fg); return b; };
  // 分段控件：轨道比页面底深一档（ui-design-patterns「层级与表面」），选中项白底
  const seg = (p, items, on) => { const t = H(p, 2, { height: 32, padding: 3, cornerRadius: 8, fill: fill(C.track) }); items.forEach((x, i) => { const b = H(t, 0, { height: 26, padding: [0, 12], cornerRadius: 6, ...(i === on ? { fill: fill(C.card), effects: C.shadow } : {}) }); T(b, x, { size: 13, weight: i === on ? 600 : 400, color: i === on ? C.ink : C.mute }); }); return t; };
  const input = (p, w, text, o = {}) => { const b = H(p, 4, { width: w, height: o.h || 32, padding: [0, 10], cornerRadius: 6, fill: fill(C.card), stroke: { thickness: 1, align: 'inside', fill: fill(o.focus ? C.primary : C.control) } }); T(b, text, { size: 13, color: o.mute ? C.faint : C.ink }); return b; };
  return { T, H, V, card, pill, icon, iconBox, seg, input };
}

const page = (name, C, w = W + 64) => I(null, { type: 'frame', name, layout: 'vertical', gap: 16, padding: 32, width: w, fill: fill(C.canvas) });
const note = (root, C, text) => kit(C).T(root, text, { size: 12, color: C.mute, w: W });

// ———— 老板看板：页头事业部切换、经营概览（节选）、每日下单、资金（全公司口径）
function boss(key, C, state) {
  const { T, H, V, card, pill, iconBox, seg } = kit(C);
  const root = page(key, C);
  const hd = H(root, 12, { width: W });
  const ht = V(hd, 2, { width: 'fill_container' });
  T(ht, '晚上好', { size: 20, weight: 600, color: C.ink });
  if (state === 'locked') {
    // 只能看一个事业部：显示名称，不能切换
    const l = H(hd, 6, { height: 32, padding: [0, 12], cornerRadius: 8, fill: fill(C.track) });
    T(l, '中国制造网事业部', { size: 13, weight: 600, color: C.ink });
  } else {
    seg(hd, ['全公司', '阿里国际站事业部', '中国制造网事业部'], state === 'unit' ? 1 : 0);
  }

  // 经营概览（节选，现有组件不变，只示意按事业部取数）
  const row = H(root, 16, { width: W, alignItems: 'start' });
  const hero = card(row, 520, { height: 148 });
  const hh = H(hero, 6);
  T(hh, '本月成交额', { size: 16, weight: 600, color: C.ink });
  T(hh, '人民币', { size: 12, color: C.mute });
  const hv = H(hero, 6, { alignItems: 'end' });
  T(hv, 'CNY', { size: 13, color: C.mute });
  T(hv, state === 'unit' ? '412,380.00' : '625,012.00', { size: 28, weight: 600, color: C.ink });
  T(hero, '较上月 −10.6%', { size: 12, color: C.mute });
  const grid = V(row, 16, { width: 'fill_container' });
  const g1 = H(grid, 16, { width: 'fill_container' });
  [['毛利', state === 'unit' ? 'CNY 76,210.40' : 'CNY 110,286.94', 'coins'], ['毛利率', state === 'unit' ? '18.48%' : '17.65%', 'percent']].forEach(([l, v, ic]) => {
    const c = card(g1, 'fill_container', { gap: 8, padding: 20, height: 148 });
    const h = H(c, 8); iconBox(h, ic, C.mute, C.neutralSoft); T(h, l, { color: C.mute });
    T(c, v, { size: 20, weight: 600, color: C.ink });
  });

  // 每日下单（新）：今天的单数、金额、预计毛利 + 近 30 天柱图
  const d = card(root, W, { gap: 16 });
  const dh = H(d, 8, { width: 'fill_container' });
  T(dh, '每日下单', { size: 16, weight: 600, color: C.ink });
  I(dh, { type: 'icon_font', name: 'fill=' + C.mute, iconFontName: 'info', width: 14, height: 14, fill: fill(C.mute) });
  H(dh, 0, { width: 'fill_container' });
  T(dh, '查看今天的订单', { size: 13, color: C.link });
  const body = H(d, 24, { width: 'fill_container', alignItems: 'start' });
  const today = V(body, 12, { width: 300 });
  T(today, '今天', { size: 13, color: C.mute });
  if (state === 'locked') {
    T(today, '今天还没有下单', { size: 20, weight: 600, color: C.ink });
    T(today, '昨天 3 单 · CNY 41,220.00', { size: 12, color: C.mute });
  } else {
    const n = H(today, 8, { alignItems: 'end' });
    T(n, '2', { size: 28, weight: 600, color: C.ink }); T(n, '单', { size: 13, color: C.mute });
    const kv = (k, v, hint) => { const r = V(today, 2); T(r, k, { size: 12, color: C.mute }); const vv = H(r, 8, { alignItems: 'end' }); T(vv, v, { size: 16, weight: 600, color: C.ink }); if (hint) T(vv, hint, { size: 12, color: C.mute }); };
    kv('下单金额', 'CNY 29,450.00', '较昨天 −28.6%');
    kv('预计毛利', 'CNY 4,300.00', '毛利率 14.60%');
    T(today, '采购、运费结算前按估算成本计算', { size: 12, color: C.mute });
  }
  // 近 30 天柱图：今天主题色，其余浅色（「图表只亮一处」）
  const ch = V(body, 8, { width: 'fill_container' });
  T(ch, '近 30 天下单金额', { size: 13, color: C.mute });
  const bars = H(ch, 6, { width: 'fill_container', height: 150, alignItems: 'end' });
  const vals = [12, 30, 8, 0, 22, 41, 18, 0, 0, 35, 27, 14, 52, 9, 0, 26, 33, 19, 44, 0, 0, 17, 38, 21, 29, 12, 47, 0, 41, state === 'locked' ? 0 : 29];
  vals.forEach((v, i) => { const last = i === vals.length - 1; I(bars, { type: 'frame', width: 'fill_container', height: v ? Math.max(4, v * 2.6) : 2, cornerRadius: [4, 4, 0, 0], fill: fill(v ? (last ? C.chart : C.chartSoft) : C.track) }); });
  const ax = H(ch, 0, { width: 'fill_container', justifyContent: 'space_between' });
  ['11-03', '11-10', '11-17', '11-24', '今天'].forEach((t) => T(ax, t, { size: 12, color: C.mute }));
  if (state !== 'locked') {
    // 悬停一根柱子：当天单数、金额、预计毛利
    const tip = V(ch, 2, { padding: [8, 12], cornerRadius: 8, fill: fill(C.ink === '#F5F5F5' ? '#2C2C2C' : '#212B36') });
    T(tip, '11-28 周五（悬停某天）', { size: 12, weight: 600, color: '#FFFFFF' });
    T(tip, '4 单 · CNY 47,180.00 · 预计毛利 CNY 8,906.20', { size: 12, color: '#FFFFFF' });
  }

  // 资金（节选）：没有事业部归属的数据标「全公司口径」
  const f = card(root, W, { gap: 12 });
  T(f, '资金', { size: 16, weight: 600, color: C.ink });
  const fr = H(f, 16, { width: 'fill_container' });
  const cell = (l, v, sub, company) => { const c = V(fr, 6, { width: 'fill_container', padding: 16, cornerRadius: 8, fill: fill(C.inset) }); const h = H(c, 6); T(h, l, { color: C.mute }); if (company) pill(h, '全公司口径', C.neutralSoft, C.mute); T(c, v, { size: 20, weight: 600, color: C.ink }); T(c, sub, { size: 12, color: C.mute }); };
  cell('应收未收', state === 'unit' ? 'CNY 168,402.10' : 'CNY 240,175.69', '另有 3 张 PI 待收', false);
  cell('本月到期应付', 'CNY 0.00', state === 'unit' ? '部分应付没有填事业部，按全公司' : '没有逾期', state === 'unit');
  if (state === 'unit') note(root, C, '切到事业部后：能按事业部过滤的数字都只算该事业部；应付里有的没填事业部，这个数字仍按全公司，旁边标「全公司口径」，悬停说明原因。');
  return root;
}

// ———— 报价单编辑：行备注（客户可见），采购备注、询盘备注只作参考，点「带入」才填
function quote(key, C) {
  const { T, H, V, card, pill, input } = kit(C);
  const root = page(key, C);
  const hd = H(root, 8, { width: W });
  const ht = V(hd, 2, { width: 'fill_container' });
  T(ht, 'QT20261202003', { size: 20, weight: 600, color: C.ink });
  T(ht, 'PRIME CONTROLS LLC · 来源单号 IQ20261201007 · 草稿', { size: 13, color: C.mute });
  const c = card(root, W, { gap: 0, padding: 0, clipContent: true });
  const ch = H(c, 8, { width: 'fill_container', height: 56, padding: [0, 20] });
  T(ch, '型号明细', { size: 16, weight: 600, color: C.ink });
  T(ch, '2 个型号', { size: 12, color: C.mute });
  const cols = [['#', 40], ['型号 · 品牌', 300], ['数量', 80], ['单价（USD）', 130], ['小计（USD）', 130], ['货况 · 货期', 200], ['', 180]];
  const hr = H(c, 0, { width: 'fill_container', height: 40, fill: fill(C.head) });
  cols.forEach(([t, w]) => { const x = H(hr, 0, { width: w, padding: [0, 12] }); T(x, t, { size: 13, color: C.mute }); });
  const rows = [
    { m: '6ES7214-1AG40-0XB0', b: 'Siemens · PLC', q: '2', p: '1,780.00', s: '3,560.00', c: '全新原装 · 3-5 天', note: '', buyer: '2021 年产，原包装，闲鱼店', inq: '客户要 2020 年以后的', focus: true },
    { m: 'LC2D18B7', b: 'Schneider Electric · 接触器', q: '20', p: '24.50', s: '490.00', c: '全新原装 · 现货', note: '2022 年产', buyer: '', inq: '' },
  ];
  rows.forEach((r, i) => {
    const wrap = V(c, 0, { width: 'fill_container', stroke: { thickness: 1, align: 'inside', fill: fill(C.hairline) } });
    const row = H(wrap, 0, { width: 'fill_container', height: 64 });
    cols.forEach(([, w], k) => {
      const x = V(row, 2, { width: w, padding: [0, 12], justifyContent: 'center' });
      if (k === 0) T(x, String(i + 1), { size: 12, color: C.mute });
      if (k === 1) { T(x, r.m, { size: 14, weight: 600, color: C.ink }); T(x, r.b, { size: 12, color: C.mute }); }
      if (k === 2) input(x, 56, r.q);
      if (k === 3) input(x, 106, r.p);
      if (k === 4) T(x, r.s, { size: 14, color: C.ink });
      if (k === 5) T(x, r.c, { size: 13, color: C.sub });
    });
    // 行备注占一整行，放在型号行下面；参考只在有内容时出现
    const nb = V(wrap, 8, { width: 'fill_container', padding: [0, 20, 16, 52] });
    const nr = H(nb, 8, { width: 'fill_container' });
    T(nr, '备注（客户可见）', { size: 13, color: C.mute, w: 110 });
    input(nr, 560, r.note || '如年份、包装、批次，导出时显示在这一行', { mute: !r.note, focus: r.focus });
    T(nr, (r.note || '').length + ' / 200', { size: 12, color: C.faint });
    if (r.buyer || r.inq) {
      const refs = V(nb, 6, { padding: [10, 12], cornerRadius: 8, fill: fill(C.inset), width: 'fill_container' });
      const ref = (label, text) => { const l = H(refs, 8, { width: 'fill_container' }); T(l, label, { size: 12, color: C.mute, w: 96 }); T(l, text, { size: 13, color: C.sub, w: 640 }); T(l, '带入', { size: 13, weight: 600, color: C.link }); };
      if (r.buyer) ref('采购回价备注', r.buyer);
      if (r.inq) ref('询盘型号备注', r.inq);
      T(refs, '以上是内部备注，客户看不到；点「带入」后可以修改，再保存', { size: 12, color: C.mute });
    }
  });
  note(root, C, '第 1 行：有采购、询盘两种内部备注，点「带入」才填进行备注（如删掉「闲鱼店」后保存）。第 2 行：已填好行备注、没有参考时不显示参考区。');
  return root;
}

// ———— 销售统计：漏斗 5 步，「发出 PI」下写待转订单；表格列
function stats(key, C) {
  const { T, H, V, card, iconBox } = kit(C);
  const root = page(key, C);
  T(root, '销售统计', { size: 20, weight: 600, color: C.ink });
  T(root, '销售漏斗', { size: 16, weight: 600, color: C.ink });
  const fr = H(root, 16, { width: W, alignItems: 'start' });
  const steps = [['商机', '163', '', 'target'], ['询盘', '843', '询盘 / 商机 517.18%', 'message-square'], ['报价', '876', '', 'file-text'], ['发出 PI', '59', 'CNY 843,335.20', 'receipt'], ['成交订单', '60', '订单转化 7.12%', 'circle-check']];
  steps.forEach(([l, v, sub, ic], i) => {
    const c = card(fr, 'fill_container', { gap: 8, padding: 16, height: 200 });
    const h = H(c, 8); iconBox(h, ic, i === 4 ? C.link : C.mute, i === 4 ? C.primarySoft : C.neutralSoft); T(h, l, { color: C.mute });
    T(c, v, { size: 24, weight: 600, color: C.ink });
    I(c, { type: 'frame', width: 'fill_container', height: 4, cornerRadius: 2, fill: fill(i === 4 ? C.chart : C.chartSoft) });
    if (sub) T(c, sub, { size: 12, color: C.mute });
    if (i === 3) {
      // 待转订单：可以跟进的 PI，放在发出 PI 卡里，金额加粗
      const f = V(c, 2, { width: 'fill_container', padding: [8, 10], cornerRadius: 6, fill: fill(C.inset) });
      T(f, '待转订单 17 张', { size: 12, color: C.mute });
      T(f, 'CNY 338,373.87', { size: 14, weight: 600, color: C.ink });
    }
  });
  const t = card(root, W, { gap: 0, padding: 0, clipContent: true });
  const cols = [['月份', 120], ['商机', 70], ['询盘 新/老', 100], ['询盘 / 商机 新', 120], ['报价 新/老', 100], ['发出 PI', 140], ['待转订单', 140], ['订单 新/老', 100], ['订单转化 新/老', 170]];
  const hr = H(t, 0, { width: 'fill_container', height: 40, fill: fill(C.head) });
  cols.forEach(([x, w], i) => { const c = H(hr, 0, { width: w, padding: [0, 12], justifyContent: i ? 'end' : 'start' }); T(c, x, { size: 13, color: C.mute }); });
  const vals = [['2026 年 11 月', '163', '843', '517.18%', '876', '59', '17', '60', '7.12%'], ['', '', '235 / 608', '144.17%', '208 / 668', 'CNY 843,335.20', 'CNY 338,373.87', '12 / 48', '5.11% / 7.89%']];
  const row = H(t, 0, { width: 'fill_container', height: 64 });
  cols.forEach(([, w], i) => { const c = V(row, 2, { width: w, padding: [0, 12], justifyContent: 'center', alignItems: i ? 'end' : 'start' }); T(c, vals[0][i], { size: 14, weight: i ? 400 : 600, color: C.ink }); if (vals[1][i]) T(c, vals[1][i], { size: 12, color: C.mute }); });
  note(root, C, '「意向 PI」改名「发出 PI」，含后来转成订单的，漏斗不倒挂；原「待付款」改为「待转订单」：已发出、还没转订单、没关闭的 PI，就是还能跟进的金额，放在「发出 PI」卡里和表格里。');
  return root;
}

boss('P1 老板看板-全公司-浅色', THEMES.light, 'all');
boss('P1b 老板看板-切到事业部-浅色', THEMES.light, 'unit');
boss('P1c 老板看板-只看本事业部且今天没下单-浅色', THEMES.light, 'locked');
boss('P2 老板看板-全公司-深色', THEMES.dark, 'all');
quote('Q1 报价单行备注-浅色', THEMES.light);
quote('Q2 报价单行备注-深色', THEMES.dark);
stats('S1 销售统计-浅色', THEMES.light);
stats('S2 销售统计-深色', THEMES.dark);
