// 长表单分区导航（R43 三个方案对比、R44 推荐方案落地；UI-139 第 4 批）
// 客户新建 / 编辑、供应商新建 / 编辑、站点配置三页：分区锚点、每个分区的必填缺项数、编辑时顶部 Callout 列出缺项可点跳转。
// 画 Windows 1366×768 整屏（侧栏 244、外边距 16、内容区 1074 × 656），令牌取自 src/theme/palette.ts（琥珀主题），数据为示意，
// 字段名、必填项、占位文字取自 customer/form.tsx、supplier/form.tsx、operations/websites/detail.tsx 与后端 WebsiteSiteService 校验。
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

// ---------- 数据 ----------
const MENU_CUS = [{ icon: 'layout-dashboard', label: '工作台' }, { icon: 'users', label: '客户与商机', parent: true }, { child: true, label: '客户管理', on: true }, { child: true, label: '客户跟进' }, { child: true, label: '商机' },
  { icon: 'file-text', label: '询盘与报价' }, { icon: 'shopping-cart', label: '销售' }, { icon: 'package', label: '采购' }, { icon: 'warehouse', label: '仓储' }, { icon: 'wallet', label: '财务' }, { icon: 'globe', label: '运营' }, { icon: 'settings', label: '系统设置' }];
const MENU_SUP = [{ icon: 'layout-dashboard', label: '工作台' }, { icon: 'users', label: '客户与商机' }, { icon: 'file-text', label: '询盘与报价' }, { icon: 'shopping-cart', label: '销售' },
  { icon: 'package', label: '采购', parent: true }, { child: true, label: '供应商', on: true }, { child: true, label: '采购需求' }, { child: true, label: '采购订单' }, { child: true, label: '供应商发货' }, { icon: 'warehouse', label: '仓储' }, { icon: 'wallet', label: '财务' }, { icon: 'settings', label: '系统设置' }];
const MENU_SITE = [{ icon: 'layout-dashboard', label: '工作台' }, { icon: 'users', label: '客户与商机' }, { icon: 'shopping-cart', label: '销售' }, { icon: 'package', label: '采购' },
  { icon: 'globe', label: '运营', parent: true }, { child: true, label: '站点', on: true }, { child: true, label: '发品任务' }, { child: true, label: '收录任务' }, { icon: 'warehouse', label: '仓储' }, { icon: 'wallet', label: '财务' }, { icon: 'settings', label: '系统设置' }];
const TABS_CUS = [{ label: '首页', home: true }, { label: '客户管理', close: true }, { label: '编辑客户 · Müller Industrietechnik', on: true, close: true }];
const CUS_SECTIONS = [['基本信息', 1], ['注册地址与税务', 1], ['主联系人', 0], ['默认交易条件', 1], ['收货与单证信息', 0]];
const CUS_MISSING = ['客户角色', '国家/地区', '术语地点'];
const CUS_TITLE = '编辑客户 · Müller Industrietechnik GmbH';
const CUS_SUB = undefined;

const cusBasic = (p, w, o = {}) => {
  const s = section(p, w, '基本信息', o);
  row(s, [['客户编码', 'CU100238', { ro: true, num: true }], ['客户名称（英文）', 'Müller Industrietechnik GmbH', { req: true }]]);
  row(s, [['中文名称', '穆勒工业技术'], ['客户简称', 'Müller']]);
  row(s, [['客户角色', '', { req: true, sel: true, ph: '请选择' }], ['应用行业', '', { sel: true }]]);
  row(s, [['官网', 'https://mueller-it.de'], ['客户来源', '', { sel: true }]]);
  row(s, [['负责业务员', '王磊', { ro: true }], ['所属事业部', '欧洲事业部', { req: true, sel: true }]]);
  return s;
};
const cusAddr = (p, w, o = {}) => {
  const s = section(p, w, '注册地址与税务', o);
  row(s, [['国家/地区', '', { req: true, sel: true }], ['州/省', 'Bayern']]);
  row(s, [['城市', 'München'], ['邮编', '80331', { num: true }]]);
  return s;
};

// ---------- R43 ----------
const R43 = I(null, { type: 'frame', name: 'R43 长表单分区导航对比', layout: 'vertical', gap: 40, padding: [32, 40], width: 'fit_content', fill: S('#FFFFFF') });
const intro = (root, title, para) => { tx(root, title, { s: 20, w: 600, c: '#212B36' }); tx(root, para, { s: 13, c: '#3E4750', width: 1366, lh: 1.7 }); };
const variant = (root, title, good, note, build) => {
  const col = V(root, 10, { width: 1366 });
  const h = H(col, 8); tx(h, title, { s: 16, w: 600, c: '#212B36' });
  if (good) { const b = H(h, 0, { height: 22, padding: [0, 8], cornerRadius: 4, fill: S('#DCF6E5') }); tx(b, '推荐', { s: 12, w: 600, c: '#118D57' }); }
  tx(col, note, { s: 13, c: '#3E4750', width: 1366, lh: 1.7 });
  build(col);
};
intro(R43, '长表单的分区导航怎么做（R43，UI-139 第 4 批）',
  '客户新建 / 编辑（5 个分区、约 35 个字段）、供应商新建 / 编辑（6 个分区）、站点配置（左栏 7 个分区 + 右栏 4 张状态卡）在 1366×768 下都要翻 3–5 屏，现在没有分区导航：必填缺在第 4 屏时，只能提交失败后看红字汇总再找。要求：分区锚点、每个分区的必填缺项数、编辑时顶部 Callout 列出缺项、点一下跳到字段。' +
  '下面三个方案用同一份数据：一个从阿里询盘快速新建的客户，缺客户角色、国家/地区、术语地点（选了贸易术语 FOB 后术语地点必填）。整屏按 Windows 1366×768 画（侧栏 244，内容区 1074 宽），超出第一屏的部分裁掉。' +
  '参考：GitHub 设置页、Stripe Dashboard 设置、Ant Design Anchor（默认竖向）都用左侧竖向目录做页内定位；SAP Fiori 对象页（Object Page）和 Ant Design Anchor 横向模式用吸顶横向锚点条；GOV.UK 设计系统的 Error summary、Shopify Polaris 表单校验、Salesforce Lightning 记录编辑页都在顶部列出所有问题、每条链到字段。');

variant(R43, 'A 左侧竖向分区目录（推荐）',
  true,
  '目录宽 160，吸在内容区左侧，滚动时跟着高亮当前分区；缺项数写在分区名右侧（编辑时缺必填用警告浅底，新建时用中性灰，见 R44）。Callout 在主栏顶部，点缺项名滚到字段并聚焦。' +
  '理由：① 1366 下真正紧的是高度：A 不占竖向空间，吸底保存条之外整屏都是表单；B 的吸顶分区条再占 48。② 主栏 898 宽时字段仍是两栏（每栏 413），表单输入框本来就不宜过宽（Atlassian、Polaris 的表单宽度上限约 600–800），A 占的是原来输入框被拉宽的那部分。' +
  '③ 横向下划线条在本项目已经表示「切换视图」（ViewTabs），B 会让人以为点了只显示那一个分区；竖向目录在 GitHub、Stripe、antd 文档里都是页内定位。④ 7 个分区也放得下，缺项数始终看得见；B 放不下时要收进「更多」，缺项会被藏起来。',
  (col) => {
    const sc = formPage(screen(col, MENU_CUS, TABS_CUS));
    header(sc, CUS_TITLE, CUS_SUB);
    const body = H(sc, 16, { width: 1074, alignItems: 'start' });
    toc(body, CUS_SECTIONS, 0, 'warn');
    const main = V(body, 16, { width: 898 });
    callout(main, 898, 3, CUS_MISSING);
    cusBasic(main, 898);
  });

variant(R43, 'B 吸顶横向分区条',
  false,
  '页头下方一条 48 高的白卡，分区名带缺项数，滚动时吸在顶栏下面（同 SAP Fiori 对象页的锚点条）。好处是不占宽度，站点配置这种已经有右栏的页面也不用改布局。' +
  '代价：吸顶后再占 48 高，加上吸底保存条，768 高的屏幕留给表单的只有约 460；和视图页签 ViewTabs 长得一样，用户会以为是切换；分区多于 6 个（站点配置 7 个）时 1074 宽勉强放下，再加分区就要收进「更多」。',
  (col) => {
    const sc = formPage(screen(col, MENU_CUS, TABS_CUS));
    header(sc, CUS_TITLE, CUS_SUB);
    anchorBar(sc, CUS_SECTIONS, 0, 'warn');
    callout(sc, 1074, 3, CUS_MISSING);
    cusBasic(sc, 1074);
  });

variant(R43, 'C 不加目录，只在分区标题写缺项',
  false,
  '顶部 Callout 列出缺项（GOV.UK Error summary 的做法），每个分区标题旁写「缺 N 项」。改动最小、不占任何空间。' +
  '代价：没有分区目录，要去第 4 个分区改普通字段（如目的港）仍要一屏屏往下翻；Callout 滚出屏幕后就看不到还差什么，只能回到顶部；分区标题上的提醒只有滚到那里才看得到。只满足「点缺项跳转」，不满足「分区锚点」。',
  (col) => {
    const sc = formPage(screen(col, MENU_CUS, TABS_CUS));
    header(sc, CUS_TITLE, CUS_SUB);
    callout(sc, 1074, 3, CUS_MISSING);
    cusBasic(sc, 1074, { countText: '缺 1 项必填' });
  });

// ---------- R44 推荐方案 A 落地 ----------
const R44 = I(null, { type: 'frame', name: 'R44 分区目录落地', layout: 'vertical', gap: 40, padding: [32, 40], width: 'fit_content', fill: S('#FFFFFF') });
intro(R44, '方案 A 在三个页面上的样子（R44）',
  '做成公共组件 FormSections（目录 + 缺项统计 + Callout），三页共用：分区按页面里的 Section 自动登记，缺项数由 antd Form 的必填规则算（含随其他字段变化的条件必填：选了贸易术语才要术语地点、付款方式是定金时要定金比例、自动发布才要仓库与部署、需要人工清缓存才要说明），不在各页手写。' +
  '缺项数的颜色：新建时还没填的必填是正常进度，用中性灰；编辑已有记录时缺必填（快速新建、迁移来的数据）需要处理，用警告浅底并在顶部 Callout 列出；点「保存」校验失败后仍用现有的错误汇总（antd Form 自带），目录里的数字跟着改成错误色。都填齐后 Callout 消失，目录不显示数字，不加绿色对勾（颜色只表达「能点」和「要注意」）。' +
  '点 Callout 或目录里的项：平滑滚到分区或字段，字段获得焦点（输入框主题色边框 + 光晕），目录高亮跟着切换。窄于 1200 时目录收起，Callout 和分区标题旁的缺项数保留。');

variant(R44, '1 供应商新建：缺项用中性灰，不出 Callout', false,
  '新建时 6 个分区，必填只在基本信息（供应商名称、供应商类型、状态，状态默认启用）。已填名称后基本信息显示 1；结算信息里的收款账户不是必填，不计数。',
  (col) => {
    const sc = formPage(screen(col, MENU_SUP, [{ label: '首页', home: true }, { label: '供应商', close: true }, { label: '新建供应商', on: true, close: true }]));
    header(sc, '新建供应商');
    const body = H(sc, 16, { width: 1074, alignItems: 'start' });
    toc(body, [['基本信息', 1], ['工商信息', 0], ['联系信息', 0], ['结算信息', 0], ['主营产品', 0], ['附件', 0]], 0, 'neutral');
    const main = V(body, 16, { width: 898 });
    const s = section(main, 898, '基本信息');
    row(s, [['供应商编码', '', { ro: true, ph: '保存后自动生成' }], ['供应商名称', '深圳市华芯电子有限公司', { req: true }]]);
    row(s, [['供应商简称', '华芯电子'], ['供应商类型', '', { req: true, sel: true, ph: '请选择供应商类型', focus: true }]]);
    row(s, [['所属采购员', '', { sel: true, ph: '未指定' }], ['所属行业', '', { sel: true, ph: '请选择所属行业' }]]);
    row(s, [['状态', '启用', { req: true, sel: true }], ['', '', {}]]);
    const g = section(main, 898, '工商信息');
    row(g, [['统一社会信用代码', '', { ph: '请输入18位统一社会信用代码' }], ['法人代表', '', { ph: '请输入法人代表姓名' }]]);
  });

variant(R44, '2 站点配置：三栏，右栏改为 340', false,
  '站点配置左栏 7 个分区、右栏是检测连接、收录、接管、品类对照四张状态卡（不是表单，不进目录）。1366 下目录 160 + 主栏 542 + 右栏 340（右栏由 380 收到单据详情统一的 340），主栏字段排一列。' +
  '自动发布的站点缺访问令牌、部署私钥（后端 WebsiteSiteService 校验），勾了「需要人工清缓存」又没写说明。技术配置折叠时，目录里「发布方式」照样显示缺项数，点 Callout 里的「访问令牌」会自动展开折叠区再聚焦。',
  (col) => {
    const sc = formPage(screen(col, MENU_SITE, [{ label: '首页', home: true }, { label: '站点', close: true }, { label: 'fouwell.com', on: true, close: true }]));
    header(sc, 'fouwell.com', '自动发布 · https://fouwell.com', [['接管中', T.orangeSoft, T.orange]]);
    const body = H(sc, 16, { width: 1074, alignItems: 'start' });
    toc(body, [['基本信息', 0], ['语言与链接', 0], ['发布方式', 2], ['商品范围与品牌', 0], ['售价规则', 0], ['发布后清缓存', 1], ['收录跟踪', 0]], 0, 'warn');
    const main = V(body, 16, { width: 542 });
    callout(main, 542, 3, ['访问令牌', '部署私钥', '清缓存的操作说明']);
    const s = section(main, 542, '基本信息');
    one(s, ['名称', 'fouwell.com', { req: true }]);
    one(s, ['网址', 'https://fouwell.com', { req: true }]);
    const s2 = section(main, 542, '语言与链接');
    one(s2, ['商品页地址模板', '/products/{slug}/']);
    const side = V(body, 16, { width: 340 });
    const k = section(side, 340, '检测连接');
    tx(k, '只检查，不改站点和线上内容；保存后的配置才会被检测', { s: 12, c: T.mute, width: 292 });
    const ix = section(side, 340, '收录');
    const ixr = H(ix, 0, { width: 'fill_container' }); tx(ixr, '已收录', { s: 13, c: T.mute }); fill(ixr); tx(ixr, '1,284 / 3,920', { num: true, w: 600, c: T.ink });
    const tk = section(side, 340, '接管');
    tx(tk, '已接管 12 / 40 个页面模板', { s: 13, c: T.sub });
    section(side, 340, '品类对照', { extra: '设置' });
  });

T = THEMES.dark;
variant(R44, '3 客户编辑（深色）：点了 Callout 里的「术语地点」之后', false,
  '滚到「默认交易条件」，术语地点聚焦；目录高亮切到当前分区，其他分区的缺项数还在，顶部 Callout 已滚出屏幕也知道还差什么。深色下缺项胶囊用警告色 16% 浅底，和选中态的主题色浅底分得开。',
  (col) => {
    const sc = formPage(screen(col, MENU_CUS, TABS_CUS));
    const body = H(sc, 16, { width: 1074, alignItems: 'start' });
    toc(body, CUS_SECTIONS, 3, 'warn');
    const main = V(body, 16, { width: 898 });
    const c = section(main, 898, '主联系人');
    row(c, [['电话', '+49 89 1234 5678', { num: true }], ['WhatsApp', '+49 151 2345 6789', { num: true }]]);
    row(c, [['其他联系方式', '', { ph: '微信 / Skype / LinkedIn' }], ['', '', {}]]);
    const d = section(main, 898, '默认交易条件');
    row(d, [['默认币种', 'USD 美元', { req: true, sel: true }], ['运输方式', '', { sel: true, ph: '请选择运输方式' }]]);
    row(d, [['贸易术语', 'FOB', { sel: true }], ['术语地点', '', { req: true, ph: '如 Shanghai', focus: true }]]);
    row(d, [['付款方式', '', { sel: true, ph: '请选择付款方式' }], ['信用额度', '', { ph: '0.00', num: true }]]);
  });
T = THEMES.light;
} catch (e) {
  I(null, { type: 'text', name: 'SCRIPT-ERROR', content: 'SCRIPT-ERROR ' + String(e && e.message || e), fontSize: 20 });
}
