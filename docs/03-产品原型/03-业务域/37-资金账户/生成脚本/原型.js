// 资金账户原型（OpenSpec fund-accounts）。
// build.py 把 30-业务凭证/生成脚本-收付款 的 _kit.js、凭证原型.js（去掉末尾出图调用）与本文件拼起来。

const lab = (U, T, p, t, req) => { const l = U.box(p, { layout: 'horizontal', gap: 2 }); if (req) U.tx(l, '*', { fontSize: 13, fill: solid(T.st.err[0]) }); U.tx(l, t, { fontSize: 13, fill: solid(T.sub) }); return l; };
const scrim = (T, name, w, h, o) => I(null, Object.assign({ type: 'frame', name, width: w || 860, height: h || 760, layout: 'vertical', justifyContent: 'center', alignItems: 'center', fill: solid(SCRIM[T.key]) }, o || {}));
const sel = (U, T, p, v, o) => { o = o || {}; const s = U.box(p, { width: 'fill_container', height: 40, layout: 'horizontal', gap: 8, alignItems: 'center', padding: [0, 12], cornerRadius: 8, stroke: { thickness: o.focus ? 1.5 : 1, fill: solid(o.focus ? P : T.field) } }); if (o.ic) U.icon(s, o.ic, 16, T.sub); U.tx(s, v, { fontSize: 14, fill: solid(o.ph ? T.faint : T.ink) }); if (o.tag) U.label(s, o.tag[0], o.tag[1]); U.box(s, { width: 'fill_container' }); if (o.right) U.tx(s, o.right, { fontSize: 13, fontFamily: NUM, fill: solid(T.sub) }); if (!o.lock) U.icon(s, 'chevron-down', 18, T.sub); else U.icon(s, 'lock', 14, T.faint); return s; };
const segBar = (U, T, p, items, on, h) => { const s = U.box(p, { layout: 'horizontal', padding: [3, 3], cornerRadius: 8, fill: solid(T.key === 'light' ? '#EDEFF2' : '#262626') }); for (const t of items) { const it = U.box(s, { layout: 'horizontal', alignItems: 'center', height: h || 30, padding: [0, 14], cornerRadius: 6, fill: solid(t === on ? T.card : (T.key === 'light' ? '#EDEFF2' : '#262626')), effects: t === on && T.key === 'light' ? SH : [] }); U.tx(it, t, { fontSize: 13, fontWeight: t === on ? 600 : 400, fill: solid(t === on ? T.ink : T.sub) }); } return s; };
const chip = (U, T, p, t, on) => { const k = U.box(p, { layout: 'horizontal', gap: 6, alignItems: 'center', height: 32, padding: [0, 12], cornerRadius: 8, fill: solid(on ? T.soft : T.card), stroke: { thickness: on ? 1.5 : 1, fill: solid(on ? P : T.field) } }); if (on) U.icon(k, 'check', 14, P); U.tx(k, t, { fontSize: 13, fontWeight: on ? 600 : 400, fill: solid(on ? P : T.body) }); return k; };
const note = (U, T, p, ic, t, tone, w) => { const wd = w; w = U.box(p, { width: 'fill_container', layout: 'horizontal', gap: 8, alignItems: 'center', padding: [10, 12], cornerRadius: 8, fill: solid(tone ? tone[1] : T.tonal) }); U.icon(w, ic, 14, tone ? tone[0] : T.faint); U.tx(w, t, { fontSize: 13, fill: solid(tone ? T.ink : T.sub), width: wd || 'fill_container', textGrowth: 'fixed-width', lineHeight: 1.5 }); return w; };
const fieldCol = (U, T, p, w, l, req) => { const c = U.box(p, { width: w || 'fill_container', layout: 'vertical', gap: 6 }); lab(U, T, c, l, req); return c; };
const LINK = (T) => (T.key === 'light' ? '#0C53B7' : '#76B0F8');
const money = (U, T, p, v, o) => { o = o || {}; U.tx(p, v, { fontSize: o.fs || 14, fontWeight: o.fw || 400, fontFamily: NUM, fill: solid(o.c || (String(v).startsWith('−') ? T.st.err[0] : T.ink)) }); };

// 侧边栏可换分组：财务管理（资金余额）或业务设置（资金账户）
function shell(T, W, H, name, tabs, group, onNav) {
  const U = more(T); const { tx, box, icon, card } = U;
  const root = I(null, { type: 'frame', name, width: W, height: H, layout: 'horizontal', gap: 16, padding: [16, 16, 16, 16], fill: solid(T.page), clipContent: true });
  const side = card(root, { width: 244, height: 'fill_container', layout: 'vertical', gap: 2, padding: [16, 14] });
  const brand = box(side, { layout: 'horizontal', gap: 10, alignItems: 'center', padding: [0, 6, 14, 6] });
  const logo = box(brand, { width: 30, height: 30, cornerRadius: 8, fill: solid(P), layout: 'horizontal', justifyContent: 'center', alignItems: 'center' });
  tx(logo, '烛', { fontSize: 15, fontWeight: 700, fill: solid('#FFFFFF') });
  tx(brand, '烛龙ERP', { fontSize: 20, fontWeight: 700, fill: solid(P) });
  const fin = ['应收管理', '收款管理', '退款管理', '结汇管理', '资金余额', '转账管理', '应付管理', '付款管理', '报销管理', '费用管理'];
  const set = ['定价策略', '汇率设置', '资金账户', '单据模板', '编号规则'];
  const nav = [['layout-dashboard', '工作台', 'top'], ['briefcase', '销售管理', 'grp'], ['shopping-cart', '采购管理', 'grp'], ['wallet', '财务管理', group === 'fin' ? 'open' : 'grp']];
  if (group === 'fin') for (const s of fin) nav.push(['', s]);
  nav.push(['chart-column', '统计分析', 'grp'], ['sliders-horizontal', '业务设置', group === 'set' ? 'open' : 'grp']);
  if (group === 'set') for (const s of set) nav.push(['', s]);
  nav.push(['settings', '系统管理', 'grp']);
  for (const n of nav) if (n[1] === onNav) n[2] = 'on';
  for (const [ic, l, k] of nav) {
    const isSub = !ic; const on = k === 'on'; const open = k === 'open';
    const row = box(side, { width: 'fill_container', height: 40, layout: 'horizontal', gap: 12, alignItems: 'center', padding: isSub ? [0, 12, 0, 16] : [0, 12, 0, 14], cornerRadius: 8, fill: solid(on ? T.soft : open ? T.navOn : T.card) });
    if (isSub) icon(row, on ? 'circle-dot' : 'circle', 12, on ? P : T.faint);
    else icon(row, ic, 20, open ? P : T.body);
    tx(row, l, { fontSize: 16, fill: solid(on || open ? P : T.body), width: 'fill_container' });
    if (open) icon(row, 'chevron-down', 18, P); else if (k === 'grp') icon(row, 'chevron-right', 18, T.sub);
  }
  const main = box(root, { width: 'fill_container', height: 'fill_container', layout: 'vertical', gap: 16 });
  const top = card(main, { width: 'fill_container', height: 64, layout: 'horizontal', alignItems: 'end', gap: 4, padding: [0, 16] });
  for (const [l, on] of tabs) {
    const t = box(top, { height: 'fill_container', layout: 'vertical', justifyContent: 'end' });
    const tt = box(t, { height: 62, layout: 'horizontal', gap: 6, alignItems: 'center', padding: [0, 16] });
    if (l === '工作台') icon(tt, 'house', 16, T.sub);
    tx(tt, l, { fontWeight: on ? 600 : 500, fill: solid(on ? P : T.sub) });
    if (l !== '工作台') icon(tt, 'x', 14, on ? P : T.sub);
    I(t, { type: 'frame', width: 'fill_container', height: 2, fill: solid(on ? P : T.card) });
  }
  const tools = box(top, { width: 'fill_container', height: 'fill_container', layout: 'horizontal', justifyContent: 'end', alignItems: 'center', gap: 20 });
  icon(tools, T.key === 'light' ? 'sun' : 'moon', 20, T.body, false); icon(tools, 'languages', 20, T.body, false); icon(tools, 'bell', 20, T.body, false);
  const av = box(tools, { width: 36, height: 36, cornerRadius: 18, fill: solid(T.soft), layout: 'horizontal', justifyContent: 'center', alignItems: 'center' });
  tx(av, '林', { fontWeight: 700, fill: solid(P) });
  return { root, main };
}

// 分类图标块：平台、个人、公司三类用不同色（类别图标块可多色）
const CATS = { 平台: ['store', 'blue'], 个人: ['user', 'teal'], 公司: ['landmark', 'purple'] };
const catBlock = (U, T, p, c, s) => { const tone = ATTR[T.key][CATS[c][1]]; const b = U.box(p, { width: s || 32, height: s || 32, cornerRadius: 8, layout: 'horizontal', justifyContent: 'center', alignItems: 'center', fill: solid(tone[1]) }); U.icon(b, CATS[c][0], (s || 32) / 2, tone[0], false); return b; };
const acct = (U, T, name, sub, c) => (x) => { if (c) catBlock(U, T, x, c, 28); const v = U.box(x, { layout: 'vertical', gap: 2 }); U.tx(v, name, { fontSize: 14, fontWeight: 600, fill: solid(T.ink) }); if (sub) U.tx(v, sub, { fontSize: 12, fill: solid(T.faint) }); };
const uses = (U, T, r, pay) => (x) => { if (r) pill(U, T, x, '收款', T.st.ok); if (pay) pill(U, T, x, '付款', T.st.info); };
const tags = (U, T, list) => (x) => { if (!list.length) { U.tx(x, '—', { fill: solid(T.faint) }); return; } const v = U.box(x, { layout: 'vertical', gap: 2 }); for (const t of list) U.tx(v, t, { fontSize: 13, fill: solid(T.body) }); };

// ———— A1 资金账户设置页：按平台、个人、公司分组；一个真实放钱的地方只有一条
function accountList(T, name) {
  const { main } = shell(T, 1440, 1250, name, [['工作台', 0], ['资金账户', 1]], 'set', '资金账户');
  const U = more(T); const { tx, box, card, icon, primaryBtn, textBtn } = U;
  const head = box(main, { width: 'fill_container', layout: 'horizontal', alignItems: 'center', gap: 8 });
  tx(head, '资金账户', { fontSize: 20, fontWeight: 600, fill: solid(T.ink) }); box(head, { width: 'fill_container' });
  textBtn(head, '起算日与期初', 'calendar-check'); primaryBtn(head, '新增账户', 'plus');
  const st = card(main, { width: 'fill_container', layout: 'horizontal', gap: 12, alignItems: 'center', padding: [14, 20] });
  icon(st, 'calendar-check', 18, P); tx(st, '余额从 2027-01-01 起算', { fontSize: 14, fontWeight: 600, fill: solid(T.ink) });
  tx(st, '12 个账户币种已录期初；这天之后的收付款单据必须选账户', { fontSize: 13, fill: solid(T.sub) });
  const cols = [{ t: '账户', w: 250 }, { t: '用途', w: 110 }, { t: '币种', w: 80 }, { t: '适用事业部', w: 130 }, { t: '默认用于', w: 'fill_container' }, { t: '状态', w: 60 }, { t: '操作', w: 80 }];
  const op = (x) => { U.tx(x, '编辑', { fontSize: 14, fill: solid(P) }); U.icon(x, 'ellipsis', 16, T.sub); };
  const on = (x) => pill(U, T, x, '启用', T.st.ok);
  const group = (title, n, rows) => {
    const c = card(main, { width: 'fill_container', layout: 'vertical', gap: 8, padding: [14, 16, 12, 16] });
    const h = box(c, { layout: 'horizontal', gap: 10, alignItems: 'center', padding: [0, 4] }); catBlock(U, T, h, title, 24);
    tx(h, title, { fontSize: 16, fontWeight: 600, fill: solid(T.ink) }); tx(h, n, { fontSize: 13, fontFamily: NUM, fill: solid(T.faint) });
    table(U, T, c, cols, rows, { h: 60 });
  };
  group('平台', '4', [
    { cells: [acct(U, T, '阿里巴巴', 'JPMorgan 新加坡 ****7803'), uses(U, T, 1, 1), 'USD', '阿里国际站', tags(U, T, ['收款：阿里巴巴信用保障、银行转账、支付宝']), on, op] },
    { cells: [acct(U, T, 'XT', 'DBS 香港 ****2056'), uses(U, T, 1, 1), 'USD', '中国制造网', tags(U, T, ['收款：银行转账']), on, op] },
    { cells: [acct(U, T, '中国制造网', '平台内收款'), uses(U, T, 1, 1), 'USD', '中国制造网', tags(U, T, ['收款：中国制造网']), on, op] },
    { cells: [acct(U, T, 'PayPal', 'sales@… 的 PayPal'), uses(U, T, 1, 1), 'USD · EUR', '全部', tags(U, T, ['收款：PayPal']), on, op] },
  ]);
  group('个人', '3', [
    { cells: [acct(U, T, '兴业个人卡', '中国兴业银行 · 杨礼凯 ****9212'), uses(U, T, 1, 1), 'CNY', '全部', tags(U, T, ['付款：私对私 · 银行卡、报销、兼职结算', '收款：结汇入账']), on, op] },
    { cells: [acct(U, T, '支付宝', 'kevin · 138****6620'), uses(U, T, 1, 1), 'CNY', '全部', tags(U, T, ['收款：支付宝', '付款：私对私 · 支付宝']), on, op] },
    { cells: [acct(U, T, '微信', 'kevin · 138****6620'), uses(U, T, 1, 1), 'CNY', '全部', tags(U, T, ['收款：微信', '付款：私对私 · 微信']), on, op] },
  ]);
  group('公司', '3', [
    { cells: [acct(U, T, '兴业公司户', '主要用来付款 · ****0518'), uses(U, T, 0, 1), 'CNY', '全部', tags(U, T, ['付款：公司对公']), on, op] },
    { cells: [acct(U, T, 'VTB 银行', '俄罗斯人民币收款 · ****3317'), uses(U, T, 1, 0), 'CNY', '全部', tags(U, T, ['收款：银行转账（CNY）']), on, op] },
    { cells: [acct(U, T, '浙江稠州银行', 'L/C 信用证 · ****7720'), uses(U, T, 1, 1), 'USD · CNY', '全部', tags(U, T, ['收款：信用证']), on, op] },
  ]);
}

// ———— A2 编辑账户：分类、用途、多币种、适用事业部、默认用于、收款信息
function accountForm(T, name) {
  const U = more(T); const { tx, box, icon, btn, primaryBtn } = U;
  const root = scrim(T, name, 900, 1060);
  const { b, f } = U.modal(root, '编辑资金账户', 680);
  const r0 = fieldCol(U, T, b, 'fill_container', '分类', 1); segBar(U, T, r0, ['平台', '个人', '公司'], '平台', 32);
  const r1 = box(b, { width: 'fill_container', layout: 'horizontal', gap: 12 });
  U.field(fieldCol(U, T, r1, 'fill_container', '账户名称', 1), 'fill_container', '', '阿里巴巴');
  const u = fieldCol(U, T, r1, 260, '用途', 1); const ur = box(u, { height: 40, layout: 'horizontal', gap: 20, alignItems: 'center' });
  for (const t of ['收款', '付款']) { const k = box(ur, { layout: 'horizontal', gap: 8, alignItems: 'center' }); U.check(k, true); tx(k, t, { fill: solid(T.body) }); }
  const r2 = box(b, { width: 'fill_container', layout: 'horizontal', gap: 12 });
  const cc = fieldCol(U, T, r2, 'fill_container', '币种', 1); const cr = box(cc, { layout: 'horizontal', gap: 8 });
  for (const [t, o] of [['USD', 1], ['EUR', 0], ['CNY', 0], ['RUB', 0]]) chip(U, T, cr, t, o);
  sel(U, T, fieldCol(U, T, r2, 260, '适用事业部'), '阿里国际站事业部');
  const d = fieldCol(U, T, b, 'fill_container', '默认收款方式');
  const dr = box(d, { layout: 'horizontal', gap: 8 });
  for (const [t, o] of [['阿里巴巴信用保障', 1], ['银行转账', 1], ['支付宝', 1], ['PayPal', 0], ['信用证', 0]]) chip(U, T, dr, t, o);
  tx(d, '阿里国际站事业部用这些方式收 USD 时，自动进这个账户；PI 上的收款信息取「银行转账」的默认账户', { fontSize: 12, fill: solid(T.sub) });
  const sec = box(b, { width: 'fill_container', layout: 'vertical', gap: 12, padding: [14, 16], cornerRadius: 8, fill: solid(T.tonal) });
  const sh = box(sec, { width: 'fill_container', layout: 'horizontal', gap: 8, alignItems: 'center' });
  tx(sh, '收款信息', { fontSize: 14, fontWeight: 600, fill: solid(T.ink) }); tx(sh, '平台账户选填，填了 PI 才能选它', { fontSize: 12, fill: solid(T.faint) });
  const g1 = box(sec, { width: 'fill_container', layout: 'horizontal', gap: 12 });
  U.field(fieldCol(U, T, g1, 'fill_container', '银行名称'), 'fill_container', '', 'JPMorgan Chase Bank N.A., Singapore Branch');
  U.field(fieldCol(U, T, g1, 200, 'SWIFT Code'), 'fill_container', '', 'CHASSGSG', { mono: 1 });
  const g2 = box(sec, { width: 'fill_container', layout: 'horizontal', gap: 12 });
  U.field(fieldCol(U, T, g2, 'fill_container', '户名'), 'fill_container', '', 'FOUWELL TECHNOLOGY CO., LIMITED');
  U.field(fieldCol(U, T, g2, 200, '账号'), 'fill_container', '', '6301 2204 7803', { mono: 1 });
  U.textBtn(sec, '展开银行地址、Bank Code 等', 'chevron-down', T.sub);
  U.field(fieldCol(U, T, b, 'fill_container', '用途说明'), 'fill_container', '', '阿里开的收款账户，信保与 T/T 都进这里');
  box(f, { width: 'fill_container' }); btn(f, '取消'); primaryBtn(f, '保存');
}

// ———— A3 起算日与期初：按账户、币种录期初
function openingForm(T, name) {
  const U = more(T); const { tx, box, btn, primaryBtn } = U;
  const root = scrim(T, name, 900, 960);
  const { b, f } = U.modal(root, '起算日与期初余额', 700, '按平台后台、网银显示的起算日当天开始时的余额填写');
  const r = box(b, { width: 'fill_container', layout: 'horizontal', gap: 12, alignItems: 'end' });
  sel(U, T, fieldCol(U, T, r, 220, '资金起算日', 1), '2027-01-01', { ic: 'calendar' });
  tx(r, '还没有对账记录，可以修改', { fontSize: 13, fill: solid(T.sub) });
  const cols = [{ t: '账户', w: 220 }, { t: '币种', w: 70 }, { t: '期初余额', w: 'fill_container', r: 1 }];
  const amt = (v) => (x) => inp(U, T, x, 180, v, { mono: 1 });
  const head = (t) => ({ cells: [(x) => { catBlock(U, T, x, t, 20); tx(x, t, { fontSize: 13, fontWeight: 600, fill: solid(T.sub) }); }, '', ''], bg: T.tonal });
  table(U, T, b, cols, [
    head('平台'),
    { cells: [acct(U, T, '阿里巴巴'), 'USD', amt('10,000.00')] },
    { cells: [acct(U, T, 'XT'), 'USD', amt('3,210.00')] },
    { cells: [acct(U, T, '中国制造网'), 'USD', amt('0.00')] },
    { cells: [acct(U, T, 'PayPal'), 'USD', amt('486.20')] },
    { cells: [acct(U, T, 'PayPal'), 'EUR', amt('0.00')] },
    head('个人'),
    { cells: [acct(U, T, '兴业个人卡'), 'CNY', amt('48,600.00')] },
    { cells: [acct(U, T, '支付宝'), 'CNY', amt('8,326.50')] },
    { cells: [acct(U, T, '微信'), 'CNY', amt('2,140.00')] },
    head('公司'),
    { cells: [acct(U, T, '兴业公司户'), 'CNY', amt('178,400.00')] },
    { cells: [acct(U, T, 'VTB 银行'), 'CNY', amt('36,800.00')] },
  ], { h: 44 });
  tx(b, '稠州银行的 USD、CNY 还没填，按 0 计。', { fontSize: 12, fill: solid(T.faint) });
  box(f, { width: 'fill_container' }); btn(f, '取消'); primaryBtn(f, '保存');
}

// ———— B1 资金余额：平台、个人、公司三类，每个账户每个币种一行
function balances(T, name) {
  const { main } = shell(T, 1440, 1290, name, [['工作台', 0], ['资金余额', 1]], 'fin', '资金余额');
  const U = more(T); const { tx, box, card, icon, primaryBtn, textBtn } = U;
  const head = box(main, { width: 'fill_container', layout: 'horizontal', alignItems: 'center', gap: 8 });
  tx(head, '资金余额', { fontSize: 20, fontWeight: 600, fill: solid(T.ink) }); box(head, { width: 'fill_container' });
  const dt = box(head, { width: 160, height: 36, layout: 'horizontal', alignItems: 'center', gap: 8, padding: [0, 12], cornerRadius: 8, fill: solid(T.card), stroke: { thickness: 1, fill: solid(T.field) } }); icon(dt, 'calendar', 16, T.sub); tx(dt, '截至 2027-02-10', { fontSize: 14, fill: solid(T.ink) });
  textBtn(head, '对账', 'scale'); primaryBtn(head, '登记转账', 'arrow-left-right');
  const kp = box(main, { width: 'fill_container', layout: 'horizontal', gap: 16 });
  const kpi = (k, v, s, c) => { const b = card(kp, { width: 'fill_container', layout: 'horizontal', gap: 14, alignItems: 'center', padding: [16, 20] }); if (c) catBlock(U, T, b, c, 40); else { const w = box(b, { width: 40, height: 40, cornerRadius: 8, layout: 'horizontal', justifyContent: 'center', alignItems: 'center', fill: solid(T.soft) }); icon(w, 'wallet', 20, P, false); } const v0 = box(b, { layout: 'vertical', gap: 4 }); tx(v0, k, { fontSize: 13, fill: solid(T.sub) }); tx(v0, v, { fontSize: 22, fontWeight: 600, fontFamily: NUM, fill: solid(T.ink) }); tx(v0, s, { fontSize: 12, fill: solid(T.faint) }); };
  kpi('合计（折人民币）', '¥ 345,563.78', '按今日系统汇率 USD 7.1000');
  kpi('平台', '¥ 113,897.28', 'USD 16,041.87', '平台');
  kpi('个人', '¥ 66,466.50', '3 个账户', '个人');
  kpi('公司', '¥ 165,200.00', '3 个账户', '公司');
  const cols = [{ t: '账户', w: 300 }, { t: '币种', w: 70 }, { t: '余额', w: 160, r: 1 }, { t: '折人民币', w: 150, r: 1 }, { t: '', w: 24 }, { t: '上次对账', w: 'fill_container' }, { t: '', w: 90 }];
  const bal = (v) => (x) => money(U, T, x, v, { fw: 600 });
  const cny = (v) => (x) => money(U, T, x, v, { c: T.sub });
  const rec = (d, warn) => (x) => { const v = box(x, { layout: 'vertical', gap: 4 }); tx(v, d, { fontSize: 14, fontFamily: NUM, fill: solid(d === '未对账' ? T.faint : T.body) }); if (warn) pill(U, T, v, warn, T.st.warn); };
  const go = (x) => { tx(x, '流水', { fontSize: 14, fill: solid(P) }); icon(x, 'chevron-right', 14, P); };
  const group = (title, total, rows) => {
    const c = card(main, { width: 'fill_container', layout: 'vertical', gap: 8, padding: [14, 16, 12, 16] });
    const h = box(c, { width: 'fill_container', layout: 'horizontal', gap: 10, alignItems: 'center', padding: [0, 4] }); catBlock(U, T, h, title, 24);
    tx(h, title, { fontSize: 16, fontWeight: 600, fill: solid(T.ink) }); box(h, { width: 'fill_container' }); tx(h, '小计', { fontSize: 13, fill: solid(T.sub) }); money(U, T, h, total, { fw: 600 });
    table(U, T, c, cols, rows, { h: 56 });
  };
  group('平台', '¥ 113,897.28', [
    { cells: [acct(U, T, '阿里巴巴', '阿里国际站'), 'USD', bal('12,345.67'), cny('87,654.26'), '', rec('01-31'), go] },
    { cells: [acct(U, T, 'XT', '中国制造网'), 'USD', bal('3,210.00'), cny('22,791.00'), '', rec('01-31'), go] },
    { cells: [acct(U, T, 'PayPal', '全部事业部'), 'USD', bal('486.20'), cny('3,452.02'), '', rec('未对账'), go] },
    { cells: [acct(U, T, '中国制造网', '中国制造网'), 'USD', bal('0.00'), cny('0.00'), '', rec('01-31'), go] },
  ]);
  group('个人', '¥ 66,466.50', [
    { cells: [acct(U, T, '兴业个人卡', '****9212'), 'CNY', bal('56,000.00'), cny('56,000.00'), '', rec('01-31', '对账后有 2 条早于 01-31 的新流水'), go] },
    { cells: [acct(U, T, '支付宝', 'kevin'), 'CNY', bal('8,326.50'), cny('8,326.50'), '', rec('01-31'), go] },
    { cells: [acct(U, T, '微信', 'kevin'), 'CNY', bal('2,140.00'), cny('2,140.00'), '', rec('01-31'), go] },
  ]);
  group('公司', '¥ 165,200.00', [
    { cells: [acct(U, T, '兴业公司户', '****0518'), 'CNY', bal('128,400.00'), cny('128,400.00'), '', rec('01-31'), go] },
    { cells: [acct(U, T, 'VTB 银行', '****3317'), 'CNY', bal('36,800.00'), cny('36,800.00'), '', rec('01-31'), go] },
    { cells: [acct(U, T, '浙江稠州银行', '****7720'), 'USD', bal('0.00'), cny('0.00'), '', rec('未对账'), go] },
  ]);
}

// ———— B2 账户流水：期初 + 收入 − 支出 ± 调整 = 期末
function ledger(T, name) {
  const { main } = shell(T, 1440, 1000, name, [['工作台', 0], ['资金余额', 0], ['阿里巴巴 · USD', 1]], 'fin', '资金余额');
  const U = more(T); const { tx, box, card, icon, btn } = U;
  const head = box(main, { width: 'fill_container', layout: 'horizontal', alignItems: 'center', gap: 12 });
  catBlock(U, T, head, '平台', 36);
  const hv = box(head, { layout: 'vertical', gap: 2 }); tx(hv, '阿里巴巴 · USD', { fontSize: 20, fontWeight: 600, fill: solid(T.ink) }); tx(hv, 'JPMorgan 新加坡 ****7803 · 阿里国际站事业部', { fontSize: 13, fill: solid(T.sub) });
  box(head, { width: 'fill_container' });
  const dt = box(head, { width: 230, height: 36, layout: 'horizontal', alignItems: 'center', gap: 8, padding: [0, 12], cornerRadius: 8, fill: solid(T.card), stroke: { thickness: 1, fill: solid(T.field) } }); icon(dt, 'calendar', 16, T.sub); tx(dt, '2027-01-01 ~ 2027-01-31', { fontSize: 14, fontFamily: NUM, fill: solid(T.ink) });
  btn(head, '导出', 'download'); btn(head, '对账', 'scale');
  const eq = card(main, { width: 'fill_container', layout: 'horizontal', alignItems: 'center', gap: 12, padding: [18, 24] });
  const term = (k, v, c) => { const b = box(eq, { width: 'fill_container', layout: 'vertical', gap: 4 }); tx(b, k, { fontSize: 13, fill: solid(T.sub) }); tx(b, v, { fontSize: 22, fontWeight: 600, fontFamily: NUM, fill: solid(c || T.ink) }); };
  const opx = (s) => tx(eq, s, { fontSize: 22, fill: solid(T.faint) });
  term('期初', '10,000.00'); opx('+'); term('收入', '8,560.30'); opx('−'); term('支出', '6,214.63'); opx('±'); term('调整', '−120.00'); opx('='); term('期末', '12,225.67', P);
  const c = card(main, { width: 'fill_container', layout: 'vertical', gap: 12, padding: [16, 16] });
  const fl = box(c, { width: 'fill_container', layout: 'horizontal', gap: 8 });
  segBar(U, T, fl, ['全部', '收款', '退款', '付款', '结汇', '转账', '对账调整'], '全部');
  const cols = [{ t: '日期', w: 70 }, { t: '类型', w: 110 }, { t: '单号', w: 170 }, { t: '对方 / 说明', w: 'fill_container' }, { t: '事业部', w: 100 }, { t: '收入', w: 110, r: 1 }, { t: '支出', w: 110, r: 1 }, { t: '余额', w: 120, r: 1 }];
  const ty = (t, tone) => (x) => pill(U, T, x, t, tone);
  const no = (t) => (x) => link(U, T, x, t);
  const two = (a, s) => (x) => { const v = box(x, { layout: 'vertical', gap: 2 }); tx(v, a, { fontSize: 14, fill: solid(T.ink) }); if (s) tx(v, s, { fontSize: 12, fill: solid(T.faint) }); };
  const inc = (v) => (x) => money(U, T, x, v, { c: v === '' ? T.faint : T.st.ok[0] });
  const out = (v) => (x) => money(U, T, x, v);
  const bal = (v) => (x) => money(U, T, x, v, { fw: 600 });
  table(U, T, c, cols, [
    { cells: ['01-01', ty('期初', T.st.neu), '', two('起算日期初余额'), '', '', '', bal('10,000.00')], bg: T.head },
    { cells: ['01-05', ty('收款', T.st.ok), no('SK20270105003'), two('Tecno Automation S.A.', '信保 · 付款 1,000.00，手续费 25.00'), '阿里国际站', inc('975.00'), '', bal('10,975.00')] },
    { cells: ['01-08', ty('收款', T.st.ok), no('SK20270108001'), two('Delta Controls LLC', '银行转账'), '阿里国际站', inc('2,980.00'), '', bal('13,955.00')] },
    { cells: ['01-12', ty('退款', T.st.err), no('TK20270112001'), two('Tecno Automation S.A.', '原路退回平台，平台手续费不退'), '阿里国际站', '', out('−320.00'), bal('13,635.00')] },
    { cells: ['01-15', ty('收款', T.st.ok), no('SK20270115002'), two('Andes Industrial SpA', '阿里巴巴信用保障'), '阿里国际站', inc('4,605.30'), '', bal('18,240.30')] },
    { cells: ['01-18', ty('账户扣款', T.st.warn), no('PY20270118004'), two('阿里推广费', '费用单 FE20270118001'), '阿里国际站', '', out('−300.00'), bal('17,940.30')] },
    { cells: ['01-20', ty('结汇转出', T.st.info), no('JH20270120001'), two('转入兴业个人卡 ¥40,107.88', '含手续费 USD 10.00'), '阿里国际站', '', out('−5,594.63'), bal('12,345.67')] },
    { cells: ['01-31', ty('未登记收支', T.st.warn), no('对账 01-31'), two('实际余额 12,225.67，差 −120.00', '阿里扣了信保服务费，待补费用单'), '', '', out('−120.00'), bal('12,225.67')] },
  ], { h: 60 });
}

// ———— C1 对账：录实际余额，差额自动补
function reconcile(T, name) {
  const U = more(T); const { tx, box, btn, primaryBtn } = U;
  const root = scrim(T, name, 860, 760);
  const { b, f } = U.modal(root, '对账', 600, '兴业个人卡 · CNY · 第一次对账（起算日 2027-01-01）');
  const r = box(b, { width: 'fill_container', layout: 'horizontal', gap: 12 });
  sel(U, T, fieldCol(U, T, r, 'fill_container', '对账日期', 1), '2027-01-31', { ic: 'calendar' });
  U.field(fieldCol(U, T, r, 'fill_container', '网银显示的实际余额', 1), 'fill_container', 'CNY', '52,300.00');
  const s = box(b, { width: 'fill_container', layout: 'horizontal', gap: 12, padding: [16, 20], cornerRadius: 8, fill: solid(T.tonal), alignItems: 'center' });
  const t = (k, v, c) => { const x = box(s, { width: 'fill_container', layout: 'vertical', gap: 4 }); tx(x, k, { fontSize: 12, fill: solid(T.sub) }); tx(x, v, { fontSize: 18, fontWeight: 600, fontFamily: NUM, fill: solid(c || T.ink) }); };
  t('系统余额', '56,000.00'); tx(s, '→', { fontSize: 18, fill: solid(T.faint) }); t('实际余额', '52,300.00'); tx(s, '=', { fontSize: 18, fill: solid(T.faint) }); t('差额', '−3,700.00', T.st.err[0]);
  note(U, T, b, 'info', '保存后生成一条 01-31「非业务收支」−3,700.00，余额对齐为 52,300.00。个人账户的私人收支不进经营统计。', null, 500);
  U.area(b, '', { ph: '说明（个人账户选填）', h: 64 });
  const up = box(b, { width: 'fill_container', height: 56, layout: 'horizontal', gap: 8, alignItems: 'center', justifyContent: 'center', cornerRadius: 8, stroke: { thickness: 1, fill: solid(T.field), dashPattern: [4, 3] } });
  U.icon(up, 'upload', 16, T.sub); tx(up, '上传网银余额截图（选填）', { fontSize: 13, fill: solid(T.sub) });
  box(f, { width: 'fill_container' }); btn(f, '取消'); primaryBtn(f, '保存对账');
}

// ———— C2 转账：同币种账户之间调拨
function transfer(T, name) {
  const U = more(T); const { tx, box, icon, btn, primaryBtn } = U;
  const root = scrim(T, name, 860, 720);
  const { b, f } = U.modal(root, '登记转账', 600);
  const r = box(b, { width: 'fill_container', layout: 'horizontal', gap: 12, alignItems: 'end' });
  const a = fieldCol(U, T, r, 'fill_container', '转出账户', 1); sel(U, T, a, '兴业公司户', { right: 'CNY 128,400.00' });
  const mid = box(r, { width: 32, height: 40, layout: 'horizontal', justifyContent: 'center', alignItems: 'center' }); icon(mid, 'arrow-right', 18, T.faint, false);
  const c = fieldCol(U, T, r, 'fill_container', '转入账户', 1); sel(U, T, c, '兴业个人卡', { right: 'CNY 56,000.00' });
  const r2 = box(b, { width: 'fill_container', layout: 'horizontal', gap: 12 });
  sel(U, T, fieldCol(U, T, r2, 140, '币种', 1), 'CNY');
  U.field(fieldCol(U, T, r2, 'fill_container', '金额', 1), 'fill_container', '', '50,000.00');
  sel(U, T, fieldCol(U, T, r2, 180, '日期', 1), '2027-02-10', { ic: 'calendar' });
  const s = box(b, { width: 'fill_container', layout: 'horizontal', gap: 24, padding: [12, 16], cornerRadius: 8, fill: solid(T.tonal) });
  for (const [k, v] of [['兴业公司户转出后', 'CNY 78,400.00'], ['兴业个人卡转入后', 'CNY 106,000.00']]) { const x = box(s, { layout: 'vertical', gap: 2 }); tx(x, k, { fontSize: 12, fill: solid(T.sub) }); tx(x, v, { fontSize: 15, fontWeight: 600, fontFamily: NUM, fill: solid(T.ink) }); }
  tx(b, '只能在同币种之间转；换汇请登记结汇单，银行收的手续费用费用单「账户扣款」记。', { fontSize: 12, fill: solid(T.faint) });
  U.field(b, 'fill_container', '', '说明（选填）', { ph: 1 });
  box(f, { width: 'fill_container' }); btn(f, '取消'); primaryBtn(f, '保存');
}

// ———— D1 结汇：新增转出账户，两头都记
function fxForm(T, name) {
  const U = more(T); const { tx, box, icon, btn, primaryBtn } = U;
  const root = scrim(T, name, 900, 880);
  const { b, f } = U.modal(root, '登记结汇', 680);
  const r = box(b, { width: 'fill_container', layout: 'horizontal', gap: 12, alignItems: 'end' });
  const a = fieldCol(U, T, r, 'fill_container', '转出账户', 1); sel(U, T, a, '阿里巴巴', { focus: 1, right: '余额 USD 12,345.67' });
  const mid = box(r, { width: 32, height: 40, layout: 'horizontal', justifyContent: 'center', alignItems: 'center' }); icon(mid, 'arrow-right', 18, T.faint, false);
  const c = fieldCol(U, T, r, 'fill_container', '入账账户', 1); sel(U, T, c, '兴业个人卡', { right: 'CNY' });
  const r1 = box(b, { width: 'fill_container', layout: 'horizontal', gap: 12 });
  sel(U, T, fieldCol(U, T, r1, 'fill_container', '所属事业部', 1), '阿里国际站事业部');
  sel(U, T, fieldCol(U, T, r1, 200, '结汇日期', 1), '2027-02-10', { ic: 'calendar' });
  const r2 = box(b, { width: 'fill_container', layout: 'horizontal', gap: 12 });
  U.field(fieldCol(U, T, r2, 'fill_container', '结汇金额', 1), 'fill_container', 'USD', '10,000.00');
  U.field(fieldCol(U, T, r2, 'fill_container', '手续费'), 'fill_container', 'USD', '10.00');
  U.field(fieldCol(U, T, r2, 'fill_container', '结汇汇率', 1), 'fill_container', '', '7.200000');
  U.field(fieldCol(U, T, b, 'fill_container', '实际入账人民币', 1), 'fill_container', 'CNY', '71,928.00');
  const s = box(b, { width: 'fill_container', layout: 'horizontal', gap: 24, padding: [12, 16], cornerRadius: 8, fill: solid(T.tonal) });
  for (const [k, v, cc] of [['阿里巴巴', '− USD 10,000.00', T.st.err[0]], ['兴业个人卡', '+ CNY 71,928.00', T.st.ok[0]], ['阿里国际站待结汇', 'USD 18,420.55', T.ink]]) { const x = box(s, { layout: 'vertical', gap: 2 }); tx(x, k, { fontSize: 12, fill: solid(T.sub) }); tx(x, v, { fontSize: 15, fontWeight: 600, fontFamily: NUM, fill: solid(cc) }); }
  tx(b, '转出账户只适用阿里国际站事业部，所属事业部已自动带出；先进先出分摊到该事业部的到账，规则不变。', { fontSize: 12, fill: solid(T.faint), width: 'fill_container', textGrowth: 'fixed-width' });
  box(f, { width: 'fill_container' }); btn(f, '取消'); primaryBtn(f, '保存');
}

// ———— D2 平台收款：业务员不选账户，按付款方式自动进平台
function platformReceipt(T, name) {
  const U = more(T); const { tx, box, icon, btn, primaryBtn } = U;
  const root = scrim(T, name, 860, 780);
  const { b, f } = U.modal(root, '登记平台收款', 600, 'FWPI20270103002 · Tecno Automation S.A. · 合计 USD 1,000.00');
  const r1 = box(b, { width: 'fill_container', layout: 'horizontal', gap: 12 });
  sel(U, T, fieldCol(U, T, r1, 'fill_container', '付款方式', 1), '阿里巴巴信用保障', { tag: ['线上', T.st.info] });
  U.field(fieldCol(U, T, r1, 'fill_container', '平台订单号', 1), 'fill_container', '', '270105001234', { mono: 1 });
  const r2 = box(b, { width: 'fill_container', layout: 'horizontal', gap: 12 });
  U.field(fieldCol(U, T, r2, 'fill_container', '客户付款金额', 1), 'fill_container', 'USD', '1,000.00');
  U.field(fieldCol(U, T, r2, 'fill_container', '平台手续费'), 'fill_container', 'USD', '25.00');
  sel(U, T, fieldCol(U, T, r2, 'fill_container', '到账日期', 1), '2027-01-05', { ic: 'calendar' });
  const s = box(b, { width: 'fill_container', layout: 'horizontal', gap: 12, alignItems: 'center', padding: [12, 16], cornerRadius: 8, fill: solid(T.tonal) });
  catBlock(U, T, s, '平台', 32);
  const v = box(s, { width: 'fill_container', layout: 'vertical', gap: 2 }); tx(v, '实收 USD 975.00 进入「阿里巴巴」', { fontSize: 14, fontWeight: 600, fill: solid(T.ink) }); tx(v, '阿里巴巴信用保障 · USD · 阿里国际站事业部 的默认账户，不用选', { fontSize: 12, fill: solid(T.sub) });
  U.field(b, 'fill_container', '', '说明（选填）', { ph: 1 });
  box(f, { width: 'fill_container' }); btn(f, '取消'); primaryBtn(f, '登记');
}

// ———— D3 费用单「账户扣款」：平台从余额里扣费
function expenseDeduct(T, name) {
  const U = more(T); const { tx, box, btn, primaryBtn } = U;
  const root = scrim(T, name, 900, 820);
  const { b, f } = U.modal(root, '新增费用', 640);
  const r1 = box(b, { width: 'fill_container', layout: 'horizontal', gap: 12 });
  U.field(fieldCol(U, T, r1, 'fill_container', '费用名称', 1), 'fill_container', '', '阿里推广费（直通车）');
  sel(U, T, fieldCol(U, T, r1, 200, '费用类别', 1), '营销费');
  const r2 = box(b, { width: 'fill_container', layout: 'horizontal', gap: 12 });
  U.field(fieldCol(U, T, r2, 'fill_container', '金额', 1), 'fill_container', 'USD', '300.00');
  sel(U, T, fieldCol(U, T, r2, 200, '发生日期', 1), '2027-01-18', { ic: 'calendar' });
  const pm = fieldCol(U, T, b, 'fill_container', '付款方式', 1); segBar(U, T, pm, ['公司对公', '员工垫付', '私对私', '账户扣款'], '账户扣款', 32);
  const r3 = box(b, { width: 'fill_container', layout: 'horizontal', gap: 12 });
  sel(U, T, fieldCol(U, T, r3, 'fill_container', '扣款账户', 1), '阿里巴巴', { focus: 1, right: '余额 USD 18,240.30' });
  sel(U, T, fieldCol(U, T, r3, 200, '获客渠道'), '阿里巴巴国际站');
  note(U, T, b, 'info', '平台或银行直接从余额里扣的钱。保存即视为已付：同时生成已付清的应付单和一张账户扣款付款单，阿里巴巴 USD 余额减少 300.00。', null, 540);
  const up = box(b, { width: 'fill_container', height: 56, layout: 'horizontal', gap: 8, alignItems: 'center', justifyContent: 'center', cornerRadius: 8, stroke: { thickness: 1, fill: solid(T.field), dashPattern: [4, 3] } });
  U.icon(up, 'upload', 16, T.sub); tx(up, '上传扣费截图（必传）', { fontSize: 13, fill: solid(T.sub) });
  box(f, { width: 'fill_container' }); btn(f, '取消'); primaryBtn(f, '保存');
}

// ———— D4 付款账户下拉：私对私 · 支付宝，只列可用账户并带余额
function payAccount(T, name) {
  const U = more(T); const { tx, box, icon, btn, primaryBtn } = U;
  const root = scrim(T, name, 860, 760);
  const { b, f } = U.modal(root, '登记付款', 600, '深圳工控科技 · 应付 CNY 3,200.00');
  const pm = fieldCol(U, T, b, 'fill_container', '付款方式', 1); segBar(U, T, pm, ['公司对公', '员工垫付', '私对私'], '私对私', 32);
  const ch = fieldCol(U, T, b, 'fill_container', '付款渠道', 1); const cr = box(ch, { layout: 'horizontal', gap: 8 });
  for (const [t, o] of [['银行卡', 0], ['支付宝', 1], ['微信', 0]]) chip(U, T, cr, t, o);
  const a = fieldCol(U, T, b, 'fill_container', '我方付款账户', 1);
  sel(U, T, a, '支付宝 · kevin', { focus: 1, right: 'CNY 8,326.50' });
  const m = box(a, { width: 'fill_container', layout: 'vertical', padding: [6, 6], cornerRadius: 10, fill: solid(T.key === 'light' ? T.card : '#222222'), effects: T.key === 'light' ? MODAL_SH : [] });
  const opt = (c, t, s, v, on, tag) => { const r = box(m, { width: 'fill_container', layout: 'horizontal', gap: 10, alignItems: 'center', padding: [8, 10], cornerRadius: 6, fill: solid(on ? T.soft : (T.key === 'light' ? T.card : '#222222')) }); catBlock(U, T, r, c, 24); const v0 = box(r, { width: 'fill_container', layout: 'vertical', gap: 2 }); const tl = box(v0, { layout: 'horizontal', gap: 6, alignItems: 'center' }); tx(tl, t, { fontSize: 14, fontWeight: on ? 600 : 400, fill: solid(on ? P : T.ink) }); if (tag) pill(U, T, tl, tag, T.st.neu); tx(v0, s, { fontSize: 12, fill: solid(T.faint) }); money(U, T, r, v, { c: T.sub }); };
  opt('个人', '支付宝 · kevin', '138****6620', 'CNY 8,326.50', 1, '默认');
  opt('个人', '兴业个人卡', '绑在支付宝里扣款 · ****9212', 'CNY 56,000.00', 0);
  tx(b, '私对私只列个人账户；平台账户不能付供应商。', { fontSize: 12, fill: solid(T.faint) });
  box(f, { width: 'fill_container' }); btn(f, '取消'); primaryBtn(f, '登记付款');
}

accountList(LIGHT, 'A1 资金账户-设置页-浅色-1440');
accountForm(LIGHT, 'A2 编辑资金账户-平台-浅色');
openingForm(LIGHT, 'A3 起算日与期初-浅色');
balances(LIGHT, 'B1 资金余额-浅色-1440');
balances(DARK, 'B1d 资金余额-深色-1440');
ledger(LIGHT, 'B2 账户流水-阿里巴巴-浅色-1440');
reconcile(LIGHT, 'C1 对账-个人卡-浅色');
transfer(LIGHT, 'C2 登记转账-浅色');
fxForm(LIGHT, 'D1 结汇-转出账户-浅色');
platformReceipt(LIGHT, 'D2 平台收款-自动进平台-浅色');
expenseDeduct(LIGHT, 'D3 费用单-账户扣款-浅色');
payAccount(LIGHT, 'D4 付款-我方账户-浅色');
