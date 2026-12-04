// 主按钮被下游单据挡住时的写法（R52 落地；UI-139 第 4 批，2026-12-04 用户决定）
// 售后单「结案」、出运单「登记出运」、退款申请「执行」：主按钮仍在页头、用 ReasonButton 置灰写一句原因，页头下方一条 BlockerCallout 列出阻塞单据。
// 画 Windows 1366×768 整屏（侧栏 244、外边距 16、内容区 1074 × 656），令牌取自 src/theme/palette.ts（琥珀主题），数据为示意，
// 单据名、状态与提示文字取自 sales/after-sales/detail.tsx、logistics/shipments/detail.tsx、finance/refunds/request-detail.tsx、components/Callout 与后端 AfterSalesService.closeBlockers。
try {
const CN = 'Noto Sans SC', NUM = 'Public Sans';
const S = (c) => [{ type: 'solid', color: c }];
const THEMES = {
  light: { dark: false, canvas: '#F4F6F8', card: '#FFFFFF', inset: '#F7F8FA', head: '#F9FAFB', line: '#E5E8EB', control: '#D3D5D8', ink: '#212B36', sub: '#3E4750', mute: '#637381', faint: '#919EAB', navOn: '#EDEEEF',
    primary: '#FDA92D', link: '#FDA92D', primarySoft: '#FFF5E6', orange: '#B76E00', orangeSoft: '#FFF2D6', red: '#FF5630', green: '#22C55E', greenSoft: '#DCF6E5', neutralSoft: '#ECEEF0', neutral: '#56636F', blue: '#1877F2', blueSoft: '#DDEBFD' },
  dark: { dark: true, canvas: '#0A0A0A', card: '#1A1A1A', inset: '#232323', head: '#222222', line: '#2A2A2A', control: '#4A4A4A', ink: '#F5F5F5', sub: '#E0E0E0', mute: '#A0A0A0', faint: '#6E6E6E', navOn: '#2C2C2C',
    primary: '#FDA92D', link: '#FDA92D', primarySoft: '#3E311D', orange: '#FFAB00', orangeSoft: '#3F3116', red: '#FF6A47', green: '#22C55E', greenSoft: '#1B3525', neutralSoft: '#2F2F2F', neutral: '#A0A0A0', blue: '#1877F2', blueSoft: '#1A2C44' },
};
let T = THEMES.light;
const SHADOW = [{ type: 'shadow', offsetX: 0, offsetY: 0, blur: 2, spread: 0, color: 'rgba(145,158,171,0.2)' }, { type: 'shadow', offsetX: 0, offsetY: 12, blur: 24, spread: -4, color: 'rgba(145,158,171,0.12)' }];
const GLOW = [{ type: 'shadow', offsetX: 0, offsetY: 0, blur: 0, spread: 3, color: 'rgba(253,169,45,0.28)' }];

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
const card = (p, o) => box(p, Object.assign({ fill: S(T.card), cornerRadius: 10 }, T.dark ? { stroke: { thickness: 1, align: 'inside', fill: S(T.line) } } : { effects: SHADOW }, o));
const tw = (str, s) => { let w = 0; for (const ch of str) w += ch.charCodeAt(0) > 255 ? s : s * 0.6; return Math.ceil(w); };

// 缺项数小胶囊：warn 编辑时缺必填（警告浅底）；neutral 新建时还没填的必填（中性）
const chip = (p, n, tone) => {
  const [bg, fg] = tone === 'warn' ? [T.orangeSoft, T.orange] : [T.neutralSoft, T.neutral];
  const b = H(p, 0, { height: 20, padding: [0, 7], cornerRadius: 10, fill: S(bg), justifyContent: 'center' });
  tx(b, String(n), { s: 12, w: 600, c: fg, num: true });
  return b;
};
const pill = (p, t, bg, fg) => { const b = H(p, 0, { height: 24, padding: [0, 8], cornerRadius: 4, fill: S(bg) }); tx(b, t, { s: 12, w: 600, c: fg }); return b; };

// ---------- 外壳 ----------
const sidebar = (p, menu) => {
  const sb = card(p, { width: 244, height: 736, layout: 'vertical', gap: 4, padding: 14 });
  const logo = H(sb, 10, { height: 48, padding: [0, 6] });
  const m = H(logo, 0, { width: 32, height: 32, cornerRadius: 8, fill: S(T.primary), justifyContent: 'center' });
  tx(m, '烛', { s: 16, w: 600, c: '#FFFFFF' });
  tx(logo, '烛龙 ERP', { s: 20, w: 600, c: T.primary });
  box(sb, { width: 'fill_container', height: 8 });
  for (const it of menu) {
    if (it.parent) {
      const r = H(sb, 12, { width: 'fill_container', height: 40, padding: [0, 12], cornerRadius: 8, fill: S(T.navOn) });
      ic(r, it.icon, 20, T.primary); tx(r, it.label, { s: 15, c: T.primary }); fill(r); ic(r, 'chevron-down', 16, T.primary);
    } else if (it.child) {
      const r = H(sb, 12, { width: 'fill_container', height: 40, padding: [0, 12, 0, 20], cornerRadius: 8, fill: it.on ? S(T.primarySoft) : undefined });
      box(r, { width: 8, height: 8, cornerRadius: 4, fill: it.on ? S(T.primary) : undefined, stroke: it.on ? undefined : { thickness: 1.5, align: 'inside', fill: S(T.faint) } });
      tx(r, it.label, { s: 15, c: it.on ? T.primary : T.sub, w: it.on ? 600 : 400 });
    } else {
      const r = H(sb, 12, { width: 'fill_container', height: 40, padding: [0, 12], cornerRadius: 8 });
      ic(r, it.icon, 20, T.mute); tx(r, it.label, { s: 15, c: T.sub }); fill(r); ic(r, 'chevron-right', 16, T.faint);
    }
  }
};
const topbar = (p, tabs) => {
  const tb = card(p, { width: 1074, height: 64, layout: 'horizontal', padding: [0, 8], alignItems: 'start' });
  for (const t of tabs) {
    const w = tw(t.label, 14) + (t.home ? 22 : 0) + (t.close ? 22 : 0) + 32;
    const tab = V(tb, 0, { width: w, height: 64, alignItems: 'center' });
    box(tab, { width: 10, height: 21 });
    const r = H(tab, 6);
    if (t.home) ic(r, 'house', 16, t.on ? T.primary : T.mute);
    tx(r, t.label, { c: t.on ? T.primary : T.mute, w: t.on ? 600 : 400 });
    if (t.close) ic(r, 'x', 14, T.faint);
    box(tab, { width: 10, height: 20 });
    box(tab, { width: 'fill_container', height: 2, fill: t.on ? S(T.primary) : undefined });
  }
  fill(tb);
  const av = V(tb, 0, { height: 64, justifyContent: 'center', padding: [0, 8] });
  const a = H(av, 0, { width: 36, height: 36, cornerRadius: 18, fill: S(T.primarySoft), justifyContent: 'center' });
  tx(a, '王', { s: 14, w: 600, c: T.primary });
};
// 整屏：返回内容区（1074 × 656，超出部分裁掉，等于第一屏）
const screen = (parent, menu, tabs) => {
  const scr = box(parent, { width: 1366, height: 768, layout: 'horizontal', gap: 16, padding: 16, fill: S(T.canvas), clipContent: true, alignItems: 'start' });
  sidebar(scr, menu);
  const right = V(scr, 16, { width: 1074, height: 736 });
  topbar(right, tabs);
  return V(right, 16, { width: 1074, height: 656, clipContent: true });
};

// ---------- 页头、卡片 ----------
const BTN_H = 36;
const textBtn = (p, icon, label) => { const b = H(p, 6, { height: BTN_H, padding: [0, 8] }); ic(b, icon, 16, T.link); tx(b, label, { c: T.link }); return b; };
const moreBtn = (p) => { const b = H(p, 0, { width: BTN_H, height: BTN_H, cornerRadius: 18, justifyContent: 'center' }); ic(b, 'ellipsis', 18, T.sub); return b; };
// antd 置灰主按钮：浅灰底、控件描边、淡色字（ReasonButton 外面包一层可聚焦的 span）
const disabledPrimary = (p, icon, label) => {
  const b = H(p, 6, { height: BTN_H, padding: [0, 16], cornerRadius: 8, fill: S(T.inset), stroke: { thickness: 1, align: 'inside', fill: S(T.control) } });
  ic(b, icon, 16, T.faint); tx(b, label, { c: T.faint, w: 600 }); return b;
};
const pageHead = (p, title, tags, sub, actions) => {
  const r = H(p, 16, { width: 1074, alignItems: 'start' });
  const l = V(r, 4, { width: 'fill_container' });
  const t = H(l, 8); tx(t, title, { s: 20, w: 600, c: T.ink, num: true });
  for (const g of tags) pill(t, g[0], g[1], g[2]);
  const s = H(l, 0); for (const part of sub) tx(s, part[0], { s: 13, c: part[1] || T.mute, num: part[2] });
  const a = H(r, 8); actions(a);
  return r;
};
// BlockerCallout：白卡底（onPage）、主题色信息图标、墨色正文；单据名为单据链接（600），卡在哪用次要色，本页动作为链接
const blocker = (p, step, items) => {
  const c = card(p, { width: 1074, layout: 'horizontal', gap: 10, padding: [10, 14], alignItems: 'start' });
  ic(c, 'info', 14, T.link);
  const r = H(c, 0); tx(r, `${step}前先办完：`, { s: 13, c: T.ink });
  const sep = items.some((i) => i.action) ? '；' : '、';
  items.forEach((i, k) => {
    if (k) tx(r, sep, { s: 13, c: T.ink });
    tx(r, i.doc, { s: 13, c: T.link, w: 600 });
    if (i.state) tx(r, `（${i.state}）`, { s: 13, c: T.sub });
    if (i.action) { box(r, { width: 8, height: 1 }); tx(r, i.action, { s: 13, c: T.link }); }
  });
  return c;
};
const sec = (p, w, icon, title, extra, extraMuted) => {
  const c = card(p, { width: w, layout: 'vertical', gap: 14, padding: 20 });
  const h = H(c, 8, { width: 'fill_container' }); ic(h, icon, 16, T.mute); tx(h, title, { s: 15, w: 600, c: T.ink }); fill(h);
  if (extra) tx(h, extra, { s: 13, c: extraMuted ? T.mute : T.link });
  return c;
};
const kv = (p, k, v, o = {}) => { const r = H(p, 12, { width: 'fill_container', alignItems: 'start' }); tx(r, k, { s: 13, c: T.mute, width: 72 }); tx(r, v, { s: 13, c: o.c || T.ink, num: o.num }); return r; };
const docRow = (p, name, no, st, tone) => {
  const r = H(p, 8, { width: 'fill_container', height: 40, padding: [0, 12], cornerRadius: 8, fill: S(T.inset) });
  tx(r, name, { s: 13, c: T.sub }); tx(r, no, { s: 13, c: T.link, w: 600, num: true }); fill(r); pill(r, st, tone[0], tone[1]);
  return r;
};
// 悬停提示：右边缘对齐按钮右边缘，箭头指向按钮中间（arrowX）；导出时先插入的子节点画在上面，所以要在整屏之前插入
const tooltip = (wrap, right, y, text, arrowX) => {
  const w = tw(text, 12) + 24;
  I(wrap, { type: 'frame', x: arrowX - 4, y: y + 28, width: 8, height: 8, rotation: 45, fill: S('#212B36') });
  const t = I(wrap, { type: 'frame', x: right - w, y, width: w, height: 32, layout: 'horizontal', alignItems: 'center', padding: [0, 12], cornerRadius: 6, fill: S('#212B36'),
    effects: [{ type: 'shadow', offsetX: 0, offsetY: 6, blur: 16, spread: 0, color: 'rgba(0,0,0,0.12)' }] });
  tx(t, text, { s: 12, c: '#FFFFFF' });
};
// 整屏外再包一层自由布局，悬停提示按绝对坐标叠上去
const frameShot = (col) => I(col, { type: 'frame', width: 1366, height: 768, layout: 'none', clipContent: true });

const MENU_SALES = [{ icon: 'layout-dashboard', label: '工作台' }, { icon: 'users', label: '客户与商机' }, { icon: 'file-text', label: '询盘与报价' },
  { icon: 'shopping-cart', label: '销售', parent: true }, { child: true, label: '销售订单' }, { child: true, label: '售后', on: true }, { child: true, label: '销售退货' },
  { icon: 'package', label: '采购' }, { icon: 'warehouse', label: '仓储' }, { icon: 'wallet', label: '财务' }, { icon: 'settings', label: '系统设置' }];
const MENU_LOGI = [{ icon: 'layout-dashboard', label: '工作台' }, { icon: 'users', label: '客户与商机' }, { icon: 'shopping-cart', label: '销售' }, { icon: 'package', label: '采购' },
  { icon: 'ship', label: '物流', parent: true }, { child: true, label: '出运单', on: true }, { child: true, label: '货代' },
  { icon: 'warehouse', label: '仓储' }, { icon: 'wallet', label: '财务' }, { icon: 'settings', label: '系统设置' }];
const MENU_FIN = [{ icon: 'layout-dashboard', label: '工作台' }, { icon: 'users', label: '客户与商机' }, { icon: 'shopping-cart', label: '销售' }, { icon: 'package', label: '采购' },
  { icon: 'warehouse', label: '仓储' }, { icon: 'wallet', label: '财务', parent: true }, { child: true, label: '收款' }, { child: true, label: '退款', on: true }, { child: true, label: '付款' },
  { icon: 'settings', label: '系统设置' }];
const SOFT = { warn: [T.orangeSoft, T.orange], neutral: [T.neutralSoft, T.neutral], blue: [T.blueSoft, T.blue], green: [T.greenSoft, '#118D57'] };

// ---------- R52 ----------
const R52 = I(null, { type: 'frame', name: 'R52 阻塞单据提醒落地', layout: 'vertical', gap: 40, padding: [32, 40], width: 'fit_content', fill: S('#FFFFFF') });
const intro = (root, title, para) => { tx(root, title, { s: 20, w: 600, c: '#212B36' }); tx(root, para, { s: 13, c: '#3E4750', width: 1366, lh: 1.7 }); };
const variant = (root, title, note, build) => {
  const col = V(root, 10, { width: 1366 });
  tx(col, title, { s: 16, w: 600, c: '#212B36' });
  tx(col, note, { s: 13, c: '#3E4750', width: 1366, lh: 1.7 });
  build(col);
};
intro(R52, '主按钮被下游单据挡住时怎么写（R52，UI-139 第 4 批，2026-12-04 用户决定）',
  '主按钮做不了是因为下游单据没办完时：主按钮仍在页头，用 ReasonButton 置灰，悬停或键盘聚焦看到一句原因「先办完下面 N 张单据才能{这一步}」；页头下方、两栏上面放一条公共 BlockerCallout（tone=action、白卡底），' +
  '写「{这一步}前先办完：单据名 单号（卡在哪）、…」，单据名可点进它的详情去办，能在本页办的在单据后面给链接。阻塞单据只列在这一处，主栏卡片里不再各写一条橙色警告；「卡在哪」用对方单据的状态或还要做的事，和后端拒绝时的提示同一口径。' +
  '这条提醒只给看得到这个主按钮的人看（没有执行权限、迁移来的单据不显示）。被挡住的原因不是具体单据时（销售订单「确认收货」要所有型号都出运）只写置灰原因，不加这条提醒。');

variant(R52, '1 售后单详情：「结案」被 2 张单据挡住（悬停「结案」）',
  '规则照后端 AfterSalesService.closeBlockers：未完成的销售退货单、没处理去向的退货入库单、未完成的采购退货单、没处理完的退款申请、还没出运的补发订单。「售后单据」卡里只列单据和状态，不再重复写警告。',
  (col) => {
    const wrap = frameShot(col);
    // 「结案」右边缘 = 16 + 244 + 16 + 1074 = 1350，宽约 72，提示在按钮上方
    tooltip(wrap, 1350, 58, '先办完下面 2 张单据才能结案', 1314);
    const sc = screen(wrap, MENU_SALES, [{ label: '首页', home: true }, { label: '售后', close: true }, { label: '售后单 AS20261115001', on: true, close: true }]);
    pageHead(sc, 'AS20261115001', [['S2', ...SOFT.warn], ['处理中', ...SOFT.blue]],
      [['Müller Industrietechnik GmbH · 订单 '], ['SO20261102003', T.link, true], [' · 负责人 王磊 · 2026-11-15 10:20 创建']],
      (a) => { textBtn(a, 'receipt', '登记费用'); moreBtn(a); disabledPrimary(a, 'circle-check', '结案'); });
    blocker(sc, '结案', [{ doc: '退货入库单 RR20261115001', state: '还有数量没处理去向' }, { doc: '退款申请 RQ20261115001', state: '待财务处理' }]);
    const body = H(sc, 16, { width: 1074, alignItems: 'start' });
    const main = V(body, 16, { width: 718 });
    const d = sec(main, 718, 'files', '售后单据 3');
    docRow(d, '销售退货单', 'TH20261115001', '已入库', SOFT.green);
    docRow(d, '退货入库单', 'RR20261115001', '待处理', SOFT.warn);
    docRow(d, '退款申请', 'RQ20261115001', '待财务处理', SOFT.warn);
    const pb = sec(main, 718, 'triangle-alert', '问题');
    kv(pb, '型号', '6ES7 214-1AG40-0XB0 × 2（Siemens）', { num: true });
    kv(pb, '现象', '上电后 RUN 灯不亮，客户已换电源排查');
    kv(pb, '客户诉求', '退货并退款');
    const side = V(body, 16, { width: 340 });
    const pl = sec(side, 340, 'pencil', '处理', '编辑');
    kv(pl, '处理方式', '退货退款');
    kv(pl, '下一步', '等财务退款后告知客户');
    const ct = sec(side, 340, 'circle-dollar-sign', '售后成本');
    const cr = H(ct, 0, { width: 'fill_container' }); tx(cr, '合计', { s: 13, c: T.mute }); fill(cr); tx(cr, '¥ 1,286.00', { s: 16, w: 600, c: T.ink, num: true });
  });

variant(R52, '2 出运单：直发货待确认实收，能在本页确认',
  '直发货（供应商直接送到货代仓）要先确认实收才能登记出运。单据号点进直发货详情；有出运单编辑权限、不是迁移来的单据时，后面给「确认实收」链接，打开原来的确认实收弹窗。两张以上时用分号分开，免得动作和下一张单据挤在一起。',
  (col) => {
    const wrap = frameShot(col);
    const sc = screen(wrap, MENU_LOGI, [{ label: '首页', home: true }, { label: '出运单', close: true }, { label: '出运单 SH20261119005', on: true, close: true }]);
    pageHead(sc, 'SH20261119005', [['待出运', ...SOFT.warn]],
      [['Müller Industrietechnik GmbH · 来源单号 '], ['OB20261118001', T.link, true], [' · 王磊 · 2026-11-19 09:40 创建']],
      (a) => { textBtn(a, 'pencil', '调整货物'); textBtn(a, 'file-text', '生成 CI/PL'); moreBtn(a); disabledPrimary(a, 'ship', '登记出运'); });
    blocker(sc, '登记出运', [{ doc: '直发货 SD20261118002', state: '深圳市华芯电子有限公司 · 待确认实收', action: '确认实收' }]);
    const body = H(sc, 16, { width: 1074, alignItems: 'start' });
    const main = V(body, 16, { width: 718 });
    const g = sec(main, 718, 'package', '货物', '2 张单据 · 26 件', true);
    docRow(g, '销售出库单', 'OB20261118001', '已交货代', SOFT.neutral);
    docRow(g, '直发货', 'SD20261118002', '待确认实收', SOFT.warn);
    const side = V(body, 16, { width: 340 });
    const f = sec(side, 340, 'ship', '运输');
    kv(f, '货代', '上海环球货运代理');
    kv(f, '起运港', 'Shanghai');
    kv(f, '目的港', 'Hamburg');
  });

variant(R52, '3 退款申请：退货还没验收，「执行」置灰',
  '退货退款的申请要等仓库验收退货后才能执行。有退货入库单时列入库单，还没入库时列销售退货单；没有销售退货查看权限时只写「退货入库（仓库还没验收）」，不给链接。退货单据取回来之前不显示这条提醒，免得先出现兜底文字再变成单号。',
  (col) => {
    const wrap = frameShot(col);
    const sc = screen(wrap, MENU_FIN, [{ label: '首页', home: true }, { label: '退款', close: true }, { label: '退款申请 RQ20261115001', on: true, close: true }]);
    pageHead(sc, 'RQ20261115001', [['待验收', ...SOFT.warn]],
      [['Müller Industrietechnik GmbH · 来源单号 '], ['AS20261115001', T.link, true], [' · 王磊 · 2026-11-15 11:05 创建']],
      (a) => { moreBtn(a); disabledPrimary(a, 'circle-check', '执行'); });
    blocker(sc, '执行', [{ doc: '退货入库单 RR20261115001', state: '待入库' }]);
    const body = H(sc, 16, { width: 1074, alignItems: 'start' });
    const main = V(body, 16, { width: 718 });
    const i = sec(main, 718, 'receipt', '退款信息');
    kv(i, '退款金额', 'EUR 1,860.00', { num: true });
    kv(i, '退款原因', '质量问题');
    kv(i, '退款方式', '原路退回');
    const side = V(body, 16, { width: 340 });
    const r = sec(side, 340, 'files', '关联单据');
    kv(r, '售后单', 'AS20261115001', { c: T.link, num: true });
    kv(r, '销售退货单', 'TH20261115001', { c: T.link, num: true });
  });
} catch (e) {
  I(null, { type: 'text', name: 'SCRIPT-ERROR', content: 'SCRIPT-ERROR ' + String(e && e.message || e), fontSize: 20 });
}
