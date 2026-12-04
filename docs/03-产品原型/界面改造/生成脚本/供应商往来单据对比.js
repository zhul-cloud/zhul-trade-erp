// 供应商详情「往来单据」（R45 三个方案对比、R46 推荐方案的其他页签与状态；UI-139 第 4 批）
// 看这家供应商的采购订单、发货、入库、付款、采购退货。画 Windows 1366×768 整屏，令牌取自 src/theme/palette.ts（琥珀主题），数据为示意；
// 各列字段取自现有列表接口返回：PurchaseOrderListVO、ShipmentListVO、ReceiptListVO、PaymentVO、PurchaseReturnVO。外壳与表单件同「长表单分区导航对比.js」。
try {
const CN = 'Noto Sans SC', NUM = 'Public Sans';
const S = (c) => [{ type: 'solid', color: c }];
const THEMES = {
  light: { dark: false, canvas: '#F4F6F8', card: '#FFFFFF', inset: '#F7F8FA', head: '#F9FAFB', line: '#E5E8EB', control: '#D3D5D8', ink: '#212B36', sub: '#3E4750', mute: '#637381', faint: '#919EAB', navOn: '#EDEEEF',
    primary: '#FDA92D', link: '#FDA92D', primarySoft: '#FFF5E6', orange: '#B76E00', orangeSoft: '#FFF2D6', red: '#FF5630', green: '#22C55E', greenSoft: '#DCF6E5', neutralSoft: '#ECEEF0', neutral: '#56636F', blue: '#1877F2', blueSoft: '#DDEBFD', info: '#00B8D9', infoSoft: '#D6F4F9' },
  dark: { dark: true, canvas: '#0A0A0A', card: '#1A1A1A', inset: '#232323', head: '#222222', line: '#2A2A2A', control: '#4A4A4A', ink: '#F5F5F5', sub: '#E0E0E0', mute: '#A0A0A0', faint: '#6E6E6E', navOn: '#2C2C2C',
    primary: '#FDA92D', link: '#FDA92D', primarySoft: '#3E311D', orange: '#FFAB00', orangeSoft: '#3F3116', red: '#FF6A47', green: '#22C55E', greenSoft: '#1B3525', neutralSoft: '#2F2F2F', neutral: '#A0A0A0', blue: '#1877F2', blueSoft: '#1A2C44', info: '#00B8D9', infoSoft: '#163339' },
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
// 表单页：上面滚动区，下面吸底保存条（现有写法）
const formPage = (content, saveText) => {
  const scroll = V(content, 16, { width: 1074, height: 576, clipContent: true });
  const bar = card(content, { width: 1074, height: 64, layout: 'horizontal', gap: 12, padding: [0, 24], alignItems: 'center', justifyContent: 'end' });
  const c = H(bar, 0, { height: 36, padding: [0, 16], cornerRadius: 8, stroke: { thickness: 1, align: 'inside', fill: S(T.control) } }); tx(c, '取消', { c: T.ink });
  const ok = H(bar, 0, { height: 36, padding: [0, 16], cornerRadius: 8, fill: S(T.primary) }); tx(ok, saveText || '保存', { c: '#FFFFFF', w: 600 });
  return scroll;
};
const header = (p, title, sub, tags) => {
  const h = V(p, 4, { width: 'fill_container' });
  const r = H(h, 8); tx(r, title, { s: 20, w: 600, c: T.ink });
  for (const t of tags || []) pill(r, t[0], t[1], t[2]);
  if (sub) tx(h, sub, { s: 13, c: T.mute });
  return h;
};

// ---------- 表单件 ----------
const field = (p, label, value, o = {}) => {
  const f = V(p, 8, { width: 'fill_container' });
  const l = H(f, 4); if (o.req) tx(l, '*', { c: T.red }); tx(l, label, { c: T.sub });
  const inp = H(f, 8, { width: 'fill_container', height: o.h || 40, padding: [0, 12], cornerRadius: 8, fill: S(o.ro ? T.inset : T.card),
    stroke: { thickness: 1, align: 'inside', fill: S(o.focus ? T.primary : T.control) }, effects: o.focus ? GLOW : [] });
  if (o.focus && !value) box(inp, { width: 1.5, height: 18, fill: S(T.ink) });
  tx(inp, value || o.ph || '请选择', { c: value ? (o.ro ? T.mute : T.ink) : T.faint, num: o.num });
  fill(inp);
  if (o.sel) ic(inp, 'chevron-down', 16, T.faint);
  if (o.ro) ic(inp, 'lock', 14, T.faint);
  if (o.secret) ic(inp, 'eye-off', 16, T.faint);
  if (o.extra) tx(f, o.extra, { s: 13, c: T.mute });
  return f;
};
const row = (p, cols) => { const r = H(p, 24, { width: 'fill_container', alignItems: 'start' }); for (const c of cols) { if (c[0]) field(r, c[0], c[1], c[2] || {}); else box(r, { width: 'fill_container', height: 1 }); } return r; };
const one = (p, c) => field(p, c[0], c[1], c[2] || {});
const section = (p, w, title, o = {}) => {
  const c = card(p, { width: w, layout: 'vertical', gap: 20, padding: [20, 24] });
  const h = H(c, 8, { width: 'fill_container' });
  tx(h, title, { s: 16, w: 600, c: T.ink });
  if (o.count) chip(h, o.count, o.tone || 'warn');
  if (o.countText) { const b = H(h, 4); ic(b, 'circle-alert', 14, T.orange); tx(b, o.countText, { s: 12, c: T.orange }); }
  fill(h);
  if (o.extra) tx(h, o.extra, { s: 14, c: T.link });
  return c;
};

// 分区目录（方案 A）：竖向，左侧 2px 轨道，当前分区主题色段 + 墨色 600；缺项数在右
const toc = (p, items, cur, tone, w = 160) => {
  const t = V(p, 0, { width: w });
  items.forEach(([label, n], i) => {
    const r = H(t, 0, { width: w, height: 36 });
    box(r, { width: 2, height: 36, fill: S(i === cur ? T.primary : T.line) });
    const in_ = H(r, 6, { width: w - 2, height: 36, padding: [0, 8, 0, 12] });
    tx(in_, label, { c: i === cur ? T.ink : T.mute, w: i === cur ? 600 : 400 });
    fill(in_);
    if (n) chip(in_, n, tone);
  });
  return t;
};
// 分区条（方案 B）：横向，吸顶白卡 48 高
const anchorBar = (p, items, cur, tone) => {
  const b = card(p, { width: 1074, height: 48, layout: 'horizontal', padding: [0, 8], alignItems: 'start' });
  items.forEach(([label, n], i) => {
    const w = tw(label, 14) + (n ? 30 : 0) + 32;
    const tab = V(b, 0, { width: w, height: 48, alignItems: 'center' });
    box(tab, { width: 10, height: 13 });
    const r = H(tab, 6, { height: 22 }); tx(r, label, { c: i === cur ? T.ink : T.mute, w: i === cur ? 600 : 400 }); if (n) chip(r, n, tone);
    box(tab, { width: 10, height: 11 });
    box(tab, { width: 'fill_container', height: 2, fill: i === cur ? S(T.primary) : undefined });
  });
  return b;
};
// 编辑时顶部 Callout（tone=action，直接放在页面上用白卡底）
const callout = (p, w, n, links, tail) => {
  const c = card(p, { width: w, layout: 'horizontal', gap: 10, padding: [12, 16], alignItems: 'start' });
  ic(c, 'circle-alert', 16, T.link);
  const t = V(c, 4, { width: w - 58 });
  const r = H(t, 0); tx(r, `还有 ${n} 项必填没填，保存前要补上：`, { s: 13, c: T.sub });
  links.forEach((l, i) => { if (i) tx(r, '、', { s: 13, c: T.sub }); tx(r, l, { s: 13, c: T.link, w: 600 }); });
  if (tail) tx(t, tail, { s: 13, c: T.mute });
  return c;
};

const intro = (root, title, para) => { tx(root, title, { s: 20, w: 600, c: '#212B36' }); tx(root, para, { s: 13, c: '#3E4750', width: 1366, lh: 1.7 }); };
const variant = (root, title, good, note, build) => {
  const col = V(root, 10, { width: 1366 });
  const h = H(col, 8); tx(h, title, { s: 16, w: 600, c: '#212B36' });
  if (good) { const b = H(h, 0, { height: 22, padding: [0, 8], cornerRadius: 4, fill: S('#DCF6E5') }); tx(b, '推荐', { s: 12, w: 600, c: '#118D57' }); }
  tx(col, note, { s: 13, c: '#3E4750', width: 1366, lh: 1.7 });
  build(col);
};
// ---------- 供应商详情 ----------
const MENU = [{ icon: 'layout-dashboard', label: '工作台' }, { icon: 'users', label: '客户与商机' }, { icon: 'file-text', label: '询盘与报价' }, { icon: 'shopping-cart', label: '销售' },
  { icon: 'package', label: '采购', parent: true }, { child: true, label: '供应商', on: true }, { child: true, label: '采购需求' }, { child: true, label: '采购订单' }, { child: true, label: '供应商发货' }, { icon: 'warehouse', label: '仓储' }, { icon: 'wallet', label: '财务' }, { icon: 'settings', label: '系统设置' }];
const TABS = [{ label: '首页', home: true }, { label: '供应商', close: true }, { label: '供应商 深圳市华芯电子有限公司', on: true, close: true }];
const page = (col) => V(screen(col, MENU, TABS), 16, { width: 1074, height: 656, clipContent: true });
const primaryBtn = (p, t, icon) => { const b = H(p, 6, { height: 36, padding: [0, 16], cornerRadius: 8, fill: S(T.primary) }); if (icon) ic(b, icon, 18, '#FFFFFF'); tx(b, t, { c: '#FFFFFF', w: 600 }); return b; };
const textBtn = (p, t, icon) => { const b = H(p, 6, { height: 36, padding: [0, 8], cornerRadius: 8 }); tx(b, t, { c: T.link, w: 600 }); if (icon) ic(b, icon, 16, T.link); return b; };
// 页头：标题 + 类型、状态；右侧汇总（1–2 项写在标题行右侧）与编辑
const supHeader = (p, summary) => {
  const h = H(p, 16, { width: 1074, alignItems: 'center' });
  const l = V(h, 4);
  const r = H(l, 8); tx(r, '深圳市华芯电子有限公司', { s: 20, w: 600, c: T.ink }); pill(r, '经销商', T.blueSoft, T.blue); pill(r, '启用', T.greenSoft, T.green);
  tx(l, 'SU100045 · 华芯电子 · 采购员 李娜', { s: 13, c: T.mute });
  fill(h);
  for (const [k, v, warn] of summary || []) { const s = H(h, 8); tx(s, k, { s: 13, c: T.mute }); tx(s, v, { s: 16, w: 600, c: warn ? T.orange : T.ink, num: true }); }
  primaryBtn(h, '编辑', 'pencil');
  return h;
};
// 页面级视图页签 ViewTabs：白卡 48，「名称 N」，当前页签数字跟主题色
const viewTabs = (p, items, cur, w = 1074) => {
  const b = card(p, { width: w, height: 48, layout: 'horizontal', padding: [0, 8], alignItems: 'start' });
  items.forEach(([label, n], i) => {
    const on = i === cur;
    const tw_ = tw(label, 14) + (n !== undefined ? tw(String(n), 14) + 6 : 0) + 32;
    const tab = V(b, 0, { width: tw_, height: 48, alignItems: 'center' });
    box(tab, { width: 10, height: 13 });
    const r = H(tab, 6, { height: 22 }); tx(r, label, { c: on ? T.primary : T.mute, w: on ? 600 : 400 });
    if (n !== undefined) tx(r, String(n), { c: on ? T.primary : T.mute, w: 600, num: true });
    box(tab, { width: 10, height: 11 });
    box(tab, { width: 'fill_container', height: 2, fill: on ? S(T.primary) : undefined });
  });
  return b;
};
const qchip = (p, label, n, danger) => { const b = H(p, 6, { height: 28, padding: [0, 12], cornerRadius: 14, fill: S(T.neutralSoft) }); tx(b, label, { s: 13, c: T.sub }); tx(b, String(n), { s: 13, w: 600, num: true, c: danger ? T.red : T.ink }); return b; };
// 表格：cols [label, width, align]；rows 每格 [主行, 副行?, 选项]
const table = (p, cols, rows, w) => {
  const t = V(p, 0, { width: w });
  const hd = H(t, 0, { width: w, height: 44, cornerRadius: 8, fill: S(T.head), padding: [0, 4] });
  cols.forEach(([l, cw, al]) => { const c = H(hd, 0, { width: cw, padding: [0, 8], justifyContent: al === 'r' ? 'end' : 'start' }); tx(c, l, { s: 13, c: T.mute }); });
  rows.forEach((r) => {
    const rw = H(t, 0, { width: w, height: 63, padding: [0, 4] });
    box(t, { width: w, height: 1, fill: S(T.line) });
    r.forEach((cell, i) => {
      const [cw, al] = [cols[i][1], cols[i][2]];
      const c = V(rw, 2, { width: cw, padding: [0, 8], alignItems: al === 'r' ? 'end' : 'start' });
      if (typeof cell === 'function') { cell(c); return; }
      const [a, b, o = {}] = Array.isArray(cell) ? cell : [cell];
      if (o.pill) pill(c, a, o.pill[0], o.pill[1]);
      else tx(c, a, { s: 14, w: o.bold ? 600 : 400, c: o.c || T.ink, num: o.num });
      if (b) {
        if (o.alert) { const al_ = H(c, 4); ic(al_, 'circle-alert', 12, T.orange); tx(al_, b, { s: 12, c: T.orange }); }
        else tx(c, b, { s: 12, c: T.mute, num: o.subNum });
      }
    });
  });
  return t;
};
const PILL = () => ({ ok: [T.greenSoft, T.green], mute: [T.neutralSoft, T.neutral], warn: [T.orangeSoft, T.orange], info: [T.infoSoft, T.info] });
// 采购订单（字段取自 PurchaseOrderListVO：poNo、orderDate、stockType、statusName、totalAmount + currencyCode、payStatus、shipProgressName、shippedQty / totalQty、firstModel、itemCount、totalQuantity、orders、purchaserName）
const PO_COLS = [['单号 · 日期', 180], ['状态', 90], ['合计 CNY · 付款', 160], ['货物', 150], ['型号 · 数量', 232], ['来源单号', 140], ['采购员', 90]];
const poRows = () => { const P = PILL(); const prog = (a, b, pct) => (c) => { tx(c, a, { s: 14, c: T.ink }); const r = H(c, 8); const bar = H(r, 0, { width: 56, height: 4, cornerRadius: 2, fill: S(T.neutralSoft) }); if (pct) box(bar, { width: Math.round(56 * pct), height: 4, cornerRadius: 2, fill: S(T.primary) }); tx(r, b, { s: 12, c: T.mute, num: true }); };
  return [
    [['PO20261128003', '2026-11-28 · 现货', { bold: true, subNum: true }], ['已下单', '', { pill: P.ok }], ['46,800.00', '未付', { num: true, bold: true }], prog('未发货', '0 / 120', 0), ['STM32F103C8T6', '共 3 个型号 · 120 件', { bold: true }], ['SO20261127012', '', { num: true }], ['李娜']],
    [['PO20261121001', '2026-11-21 · 期货', { bold: true, subNum: true }], ['已下单', '', { pill: P.ok }], ['32,150.00', '部分付款 · 有欠款', { num: true, bold: true, alert: true }], prog('部分发货', '60 / 200', 0.3), ['GD32F303RCT6', '共 2 个型号 · 200 件', { bold: true }], ['SO20261119004', '', { num: true }], ['李娜']],
    [['PO20261115007', '2026-11-15 · 现货', { bold: true, subNum: true }], ['已下单', '', { pill: P.ok }], ['49,450.00', '未付', { num: true, bold: true }], prog('已发货（在途）', '80 / 80', 1), ['TPS54331DR', '共 4 个型号 · 80 件', { bold: true }], ['SO20261114002', '', { num: true }], ['王磊']],
    [['PO20261102002', '2026-11-02 · 现货', { bold: true, subNum: true }], ['已下单', '', { pill: P.ok }], ['18,600.00', '已付清', { num: true, bold: true }], prog('已入库', '50 / 50', 1), ['LM2596S-5.0', '共 1 个型号 · 50 件', { bold: true }], ['SO20261030008', '', { num: true }], ['李娜']],
    [['PO20261026005', '2026-10-26 · 期货', { bold: true, subNum: true }], ['已取消', '', { pill: P.mute }], ['9,800.00', '—', { num: true, bold: true, c: T.mute }], ['—', '', { c: T.mute }], ['AMS1117-3.3', '共 1 个型号 · 500 件', { bold: true }], ['SO20261025001', '', { num: true }], ['李娜']],
    [['PO20261020001', '2026-10-20 · 现货', { bold: true, subNum: true }], ['已下单', '', { pill: P.ok }], ['27,300.00', '已付清', { num: true, bold: true }], prog('已入库', '300 / 300', 1), ['CH340G', '共 2 个型号 · 300 件', { bold: true }], ['SO20261018003', '', { num: true }], ['王磊']],
  ]; };
const SUMMARY = [['未付 CNY', '118,755.00'], ['在途订单', '3']];
const DEAL_TABS = [['资料'], ['采购订单', 12], ['发货', 9], ['入库', 8], ['付款', 7], ['采购退货', 1]];
// 主卡：操作行 + 表格
const mainCard = (p, count, quick, openText, build) => {
  const m = card(p, { width: 1074, layout: 'vertical', gap: 12, padding: [12, 16, 4, 16] });
  const op_ = H(m, 12, { width: 1042, height: 36 });
  const c = H(op_, 4); tx(c, '共', { s: 13, c: T.mute }); tx(c, String(count), { s: 13, w: 600, c: T.ink, num: true }); tx(c, '张', { s: 13, c: T.mute });
  for (const q of quick) qchip(op_, q[0], q[1], q[2]);
  fill(op_);
  textBtn(op_, openText, 'arrow-up-right');
  build(m);
  return m;
};

// ---------- R45 ----------
const R45 = I(null, { type: 'frame', name: 'R45 供应商往来单据对比', layout: 'vertical', gap: 40, padding: [32, 40], width: 'fit_content', fill: S('#FFFFFF') });
intro(R45, '供应商详情的「往来单据」放在哪、怎么看（R45，UI-139 第 4 批）',
  '供应商详情现在只有资料（基本信息、工商、联系、结算、主营产品、附件、系统信息 7 张卡），要知道和这家的往来，得分别去采购订单、供应商发货、入库、付款、采购退货五个列表各筛一次（其中发货、入库、付款三个列表还不能按供应商筛）。' +
  '要求：在详情里看到这家供应商的采购订单、发货、入库、付款、采购退货。整屏按 Windows 1366×768 画，数据为示意，各列字段取自现有列表接口的返回（PurchaseOrderListVO、ShipmentListVO、ReceiptListVO、PaymentVO、PurchaseReturnVO）。' +
  '参考：Salesforce Lightning 记录页（详情与相关列表分页签，相关列表带数量、可「查看全部」）、Odoo 智能按钮（记录页头部各类往来的数量，点开是已按该伙伴筛好的列表）、Xero 联系人页（「你欠对方」汇总在上、往来记录合并成一张表）、Shopify Polaris 客户页（摘要在上，订单卡只列最近几张）。');

variant(R45, 'A 资料下方加一张「往来单据」卡', false,
  '资料 7 张卡不动，最下面加一张卡，卡内小页签切五类，每类列最近 5 张，底部「在采购订单列表查看全部」。改动最小。' +
  '代价：1366×768 下这张卡在第 4 屏（下图是滚到底的样子），最常看的往来反而要翻最久；每类只有 5 张，查更早的还是要跳走；卡内表格和列表页各一套列。',
  (col) => {
    const pg = page(col);
    const att = section(pg, 1074, '系统信息');
    const kv = H(att, 24, { width: 'fill_container', alignItems: 'start' });
    [['创建人', '李娜'], ['创建时间', '2025-06-03 10:12'], ['更新人', '王磊'], ['更新时间', '2026-11-20 16:02']].forEach(([k, v]) => { const c = V(kv, 6, { width: 'fill_container' }); tx(c, k, { s: 13, c: T.mute }); tx(c, v, { w: 600, c: T.ink, num: /\d/.test(v) }); });
    const d = card(pg, { width: 1074, layout: 'vertical', gap: 12, padding: [20, 16, 12, 16] });
    const hh = H(d, 8, { width: 1042, padding: [0, 8] }); tx(hh, '往来单据', { s: 16, w: 600, c: T.ink });
    const tabs = H(d, 24, { width: 1042, padding: [0, 8] });
    DEAL_TABS.slice(1).forEach(([l, n], i) => { const tb = V(tabs, 0, { height: 40 }); const r = H(tb, 4, { height: 38 }); tx(r, l, { c: i === 0 ? T.primary : T.mute, w: i === 0 ? 600 : 400 }); tx(r, String(n), { c: i === 0 ? T.primary : T.mute, w: 600, num: true }); box(tb, { width: 'fill_container', height: 2, fill: i === 0 ? S(T.primary) : undefined }); });
    box(d, { width: 1042, height: 1, fill: S(T.line) });
    table(d, PO_COLS, poRows().slice(0, 5), 1042);
    const ft = H(d, 0, { width: 1042, padding: [4, 8] }); tx(ft, '最近 5 张', { s: 13, c: T.mute }); fill(ft); textBtn(ft, '在采购订单列表查看全部 12 张', 'arrow-up-right');
  });

variant(R45, 'B 页头汇总 + 视图页签，每类一张完整表格（推荐）', true,
  '页头右侧放两个随时要看的数：未付（按币种合计）和在途订单数；下面用全站统一的视图页签 ViewTabs：资料 / 采购订单 12 / 发货 9 / 入库 8 / 付款 7 / 采购退货 1，资料是原来的 7 张卡。每个页签是对应列表的同一套列（去掉供应商列）、可翻页，右上「在列表中打开」带着供应商条件跳到原列表做更多筛选。' +
  '理由：① 先给答案：打开详情第一屏就看到欠多少、几单在路上，点一下就是完整的往来，不用翻屏；② 五类单据的列各不相同（订单看付款和货物、入库看实收合格、付款看账户），分开才能用各自最关键的列，Salesforce、Odoo 都是一类一张表；③ 复用现有列表接口和单元格组件（ModelQtyCell、SourceNos、PayStatusText），后端只给 3 个列表补「按供应商筛」；④ 符合本项目「看不同对象用 ViewTabs」的规则，与客户管理、收款管理同一形态。没有某类单据查看权限的人不显示那个页签，数量为 0 的页签只写名称。默认打开「资料」，记住每人上次选的页签。',
  (col) => {
    const pg = page(col);
    supHeader(pg, SUMMARY);
    viewTabs(pg, DEAL_TABS, 1);
    mainCard(pg, 12, [['未完成', 3], ['有欠款', 1, true]], '在采购订单列表打开', (m) => table(m, PO_COLS, poRows(), 1042));
  });

variant(R45, 'C 一张合并的往来时间线', false,
  '像 Xero 联系人页：五类单据按日期合在一张表里，类型用快捷筛选切换。能按时间看清「下单 → 发货 → 入库 → 付款」的先后。' +
  '代价：五类单据只能共用最少的几列（日期、类型、单号、状态、金额、关联单号），订单的付款和货物进度、入库的合格数都看不到；需要后端新做一个跨五张表合并分页的接口（排序、权限、租户条件都要重写）；一家供应商一年几百张单据时，时间线很长，找某张订单反而慢。',
  (col) => {
    const pg = page(col);
    supHeader(pg, SUMMARY);
    viewTabs(pg, [['资料'], ['往来', 37]], 1);
    const P = PILL();
    mainCard(pg, 37, [['采购订单', 12], ['发货', 9], ['入库', 8], ['付款', 7], ['采购退货', 1]], '导出', (m) => table(m,
      [['日期', 120], ['类型', 100], ['单号', 170], ['状态', 120], ['金额（CNY）', 150, 'r'], ['关联单号', 200], ['经办人', 182]],
      [
        [['2026-11-30', '', { num: true }], ['付款'], ['PY20261130002', '', { bold: true, num: true }], ['实付', '', { pill: P.mute }], ['9,645.00', '', { num: true, bold: true }], ['PO20261121001', '', { num: true }], ['李娜']],
        [['2026-11-29', '', { num: true }], ['入库'], ['GR20261129003', '', { bold: true, num: true }], ['已入库', '', { pill: P.ok }], ['—', '', { c: T.mute }], ['SD20261127005', '', { num: true }], ['王磊']],
        [['2026-11-28', '', { num: true }], ['采购订单'], ['PO20261128003', '', { bold: true, num: true }], ['已下单', '', { pill: P.ok }], ['46,800.00', '', { num: true, bold: true }], ['SO20261127012', '', { num: true }], ['李娜']],
        [['2026-11-27', '', { num: true }], ['发货'], ['SD20261127005', '', { bold: true, num: true }], ['已入库', '', { pill: P.ok }], ['—', '', { c: T.mute }], ['PO20261121001', '', { num: true }], ['李娜']],
        [['2026-11-25', '', { num: true }], ['采购退货'], ['PR20261125001', '', { bold: true, num: true }], ['待寄出', '', { pill: P.warn }], ['1,260.00', '', { num: true, bold: true }], ['PO20261115007', '', { num: true }], ['王磊']],
        [['2026-11-21', '', { num: true }], ['采购订单'], ['PO20261121001', '', { bold: true, num: true }], ['已下单', '', { pill: P.ok }], ['32,150.00', '', { num: true, bold: true }], ['SO20261119004', '', { num: true }], ['李娜']],
      ], 1042));
  });

// ---------- R46 ----------
const R46 = I(null, { type: 'frame', name: 'R46 往来单据落地', layout: 'vertical', gap: 40, padding: [32, 40], width: 'fit_content', fill: S('#FFFFFF') });
intro(R46, '方案 B 的其他页签与状态（R46）',
  '各页签的列照对应列表页（单据页统一规范：单号 · 日期、状态、金额、进度、来源单号），去掉供应商列；入库页签取 ReceiptListVO：入库单号 · 日期、状态、发货单与采购订单、实收 / 合格 / 不良、差异数、收货人；采购退货页签取 PurchaseReturnVO：退货单号、状态、退货原因（来源类型）与来源单号、型号 · 数量、退款金额、寄出日期与运单号。页签切换时保留各自的翻页位置。首次进入页签用骨架屏；某类为 0 时页签只写名称、点进去是空状态；没有该类单据的查看权限时不显示这个页签（权限沿用各列表菜单的权限，不放宽）。');

variant(R46, '1 付款页签', false,
  '字段取自 PaymentVO：付款单号、付款日期、付款方式、金额与币种、实付人民币、核销到的应付（来源单号即采购订单号）、对方收款账户、作废标记。外币付款第二行写实付人民币；作废的单据整行次要色、状态写「已作废」，默认不显示，快捷筛选「含作废」打开。',
  (col) => {
    const pg = page(col);
    supHeader(pg, SUMMARY);
    viewTabs(pg, DEAL_TABS, 4);
    const P = PILL();
    mainCard(pg, 7, [['含作废', 1]], '在付款列表打开', (m) => table(m,
      [['付款单号 · 日期', 190], ['付款方式', 100], ['金额', 170, 'r'], ['核销到', 210], ['对方收款账户', 220], ['创建', 152]],
      [
        [['PY20261130002', '2026-11-30', { bold: true, subNum: true }], ['对公'], ['CNY 9,645.00', '', { num: true, bold: true }], ['PO20261121001', '', { num: true }], ['招商银行深圳分行', '尾号 6688'], ['李娜', '11-30 14:20', { subNum: true }]],
        [['PY20261108001', '2026-11-08', { bold: true, subNum: true }], ['对公'], ['CNY 18,600.00', '', { num: true, bold: true }], ['PO20261102002', '', { num: true }], ['招商银行深圳分行', '尾号 6688'], ['李娜', '11-08 10:05', { subNum: true }]],
        [['PY20261101004', '2026-11-01', { bold: true, subNum: true }], ['对私'], ['USD 1,200.00', '实付人民币 8,532.00', { num: true, bold: true, subNum: true }], ['PO20261020007', '', { num: true }], ['Alipay · 陈华', '尾号 0021'], ['王磊', '11-01 16:48', { subNum: true }]],
        [['PY20261024002', '2026-10-24', { bold: true, subNum: true }], ['对公'], ['CNY 27,300.00', '', { num: true, bold: true }], ['PO20261020001', '', { num: true }], ['招商银行深圳分行', '尾号 6688'], ['王磊', '10-24 09:31', { subNum: true }]],
      ], 1042));
  });

T = THEMES.dark;
variant(R46, '2 发货页签（深色）', false,
  '字段取自 ShipmentListVO：发货单号、发货日期、状态（在途 / 已入库 / 已作废）、对应采购订单、承运商与运单号、件数、预计到货（逾期标错误色提醒）、入库单号。',
  (col) => {
    const pg = page(col);
    supHeader(pg, SUMMARY);
    viewTabs(pg, DEAL_TABS, 2);
    const P = PILL();
    mainCard(pg, 9, [['在途', 2]], '在发货列表打开', (m) => table(m,
      [['发货单号 · 日期', 180], ['状态', 90], ['采购订单', 160], ['承运商 · 运单号', 220], ['件数', 90, 'r'], ['预计到货', 150], ['入库单', 152]],
      [
        [['SD20261129002', '2026-11-29', { bold: true, subNum: true }], ['在途', '', { pill: P.info }], ['PO20261115007', '', { num: true }], ['顺丰速运', 'SF1428803951276', { subNum: true }], ['80', '', { num: true }], ['2026-12-01', '', { num: true }], ['—', '', { c: T.mute }]],
        [['SD20261124001', '2026-11-24', { bold: true, subNum: true }], ['在途', '', { pill: P.info }], ['PO20261121001', '', { num: true }], ['跨越速运', 'KY4000172690', { subNum: true }], ['60', '', { num: true }], (c) => { tx(c, '2026-11-26', { num: true, c: T.ink }); const a = H(c, 4); ic(a, 'circle-alert', 12, T.red); tx(a, '已逾期 8 天', { s: 12, c: T.red }); }, ['—', '', { c: T.mute }]],
        [['SD20261104003', '2026-11-04', { bold: true, subNum: true }], ['已入库', '', { pill: P.ok }], ['PO20261102002', '', { num: true }], ['顺丰速运', 'SF1428790012833', { subNum: true }], ['50', '', { num: true }], ['2026-11-06', '', { num: true }], ['GR20261106001', '', { num: true }]],
        [['SD20261022002', '2026-10-22', { bold: true, subNum: true }], ['已入库', '', { pill: P.ok }], ['PO20261020001', '', { num: true }], ['德邦快递', 'DPK300215548812', { subNum: true }], ['300', '', { num: true }], ['2026-10-24', '', { num: true }], ['GR20261024002', '', { num: true }]],
      ], 1042));
  });
T = THEMES.light;

variant(R46, '3 空状态与没有权限', false,
  '左：这家供应商没有采购退货（页签只写「采购退货」，不写 0），空状态只说事实，不放按钮（采购退货从订单或库存发起，不在这里新建）。右：没有财务付款权限的采购员看不到「付款」页签，页头的「未付」照样显示（来自应付汇总，只给有采购订单查看权限的人）。',
  (col) => {
    const r = H(col, 24, { alignItems: 'start', padding: 16, fill: S(T.canvas), cornerRadius: 12 });
    const l = V(r, 16, { width: 650 });
    viewTabs(l, [['资料'], ['采购订单', 12], ['发货', 9], ['入库', 8], ['付款', 7], ['采购退货']], 5, 650);
    const e = card(l, { width: 650, height: 240, layout: 'vertical', gap: 8, alignItems: 'center', justifyContent: 'center' });
    const b = H(e, 0, { width: 48, height: 48, cornerRadius: 24, fill: S(T.inset), justifyContent: 'center' }); ic(b, 'package-open', 24, T.mute);
    tx(e, '还没有采购退货', { s: 14, w: 600, c: T.ink });
    tx(e, '到货不良、多发或售后退给这家供应商的货会列在这里', { s: 13, c: T.mute });
    const rr = V(r, 16, { width: 650 });
    viewTabs(rr, [['资料'], ['采购订单', 12], ['发货', 9], ['入库', 8], ['采购退货', 1]], 1, 650);
    const n = card(rr, { width: 650, layout: 'vertical', gap: 8, padding: 20 });
    tx(n, '没有「付款」查看权限时，页签整个不出现，其余页签照常；不显示成空表格。', { s: 13, c: T.sub, width: 610 });
  });
} catch (e) {
  I(null, { type: 'text', name: 'SCRIPT-ERROR', content: 'SCRIPT-ERROR ' + String(e && e.message || e), fontSize: 20 });
}
