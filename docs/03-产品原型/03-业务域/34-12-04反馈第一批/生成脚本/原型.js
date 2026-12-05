// 12-04 反馈第一批原型。build.py 把 30-业务凭证/生成脚本-收付款 的 _kit.js、凭证原型.js（去掉末尾出图调用）与本文件拼起来。

const lab = (U, T, p, t, req) => { const l = U.box(p, { layout: 'horizontal', gap: 2 }); if (req) U.tx(l, '*', { fontSize: 13, fill: solid(T.st.err[0]) }); U.tx(l, t, { fontSize: 13, fill: solid(T.sub) }); return l; };
const scrim = (T, name, w, h) => I(null, { type: 'frame', name, width: w || 860, height: h || 760, layout: 'vertical', justifyContent: 'center', alignItems: 'center', fill: solid(SCRIM[T.key]) });
const sel = (U, T, p, v, o) => { o = o || {}; const s = U.box(p, { width: 'fill_container', height: 40, layout: 'horizontal', gap: 8, alignItems: 'center', padding: [0, 12], cornerRadius: 8, stroke: { thickness: o.focus ? 1.5 : 1, fill: solid(o.focus ? P : T.field) } }); if (o.pre) o.pre(s); U.tx(s, v, { fontSize: 14, fill: solid(o.ph ? T.faint : T.ink) }); if (o.tag) U.label(s, o.tag[0], o.tag[1]); U.box(s, { width: 'fill_container' }); U.icon(s, 'chevron-down', 18, T.sub); return s; };

// ———— P1 公司账户：新增渠道「平台」，平台账户一行写收款平台
function accountList(T, name) {
  const { main } = fshell(T, 1440, 640, name, [['工作台', 0], ['公司账户', 1]], '系统管理');
  const U = more(T); const { tx, box, card, primaryBtn } = U;
  const head = box(main, { width: 'fill_container', layout: 'horizontal', alignItems: 'center' });
  tx(head, '公司账户', { fontSize: 20, fontWeight: 600, fill: solid(T.ink) }); box(head, { width: 'fill_container' }); primaryBtn(head, '新增账户', 'plus');
  const c = card(main, { width: 'fill_container', layout: 'vertical', gap: 12, padding: [16, 16] });
  tx(c, '共 5 个账户', { fontSize: 13, fill: solid(T.sub) });
  const cols = [{ t: '账户', w: 330 }, { t: '类型', w: 150 }, { t: '币种', w: 60 }, { t: '事业部', w: 110 }, { t: '账号', w: 200 }, { t: '状态', w: 80 }, { t: '操作', w: 'fill_container' }];
  const acct = (n, def) => (x) => { tx(x, n, { fontSize: 14, fontWeight: 500, fill: solid(T.ink) }); if (def) pill(U, T, x, '默认', T.st.ok); };
  const typ = (t, tone) => (x) => pill(U, T, x, t, ATTR[T.key][tone]);
  const on = (x) => pill(U, T, x, '启用', T.st.ok);
  const ops = (x) => { U.textBtn(x, '编辑'); U.icon(x, 'ellipsis', 18, T.sub); };
  table(U, T, c, cols, [
    { cells: [acct('阿里巴巴国际站 · 福唯', 1), typ('平台 · 阿里巴巴信用保障', 'brown'), 'USD', '福唯事业部', 'fouwell@alibaba', on, ops] },
    { cells: [acct('阿里巴巴国际站 · 烛龙', 1), typ('平台 · 阿里巴巴信用保障', 'brown'), 'USD', '烛龙事业部', 'zhul@alibaba', on, ops] },
    { cells: [acct('JPMorgan Chase · Fouwell Ltd', 1), typ('对公 · 银行卡', 'blue'), 'USD', '福唯事业部', '****6201', on, ops] },
    { cells: [acct('兴业银行 · 福唯科技', 1), typ('对公 · 银行卡', 'blue'), 'CNY', '福唯事业部', '****1182', on, ops] },
    { cells: [acct('支付宝 · 林熙'), typ('对私 · 支付宝', 'teal'), 'CNY', '福唯事业部', '138****0012', on, ops] },
  ]);
}

// ———— P2 新增平台账户：渠道选「平台」后，银行字段换成收款平台、店铺账号
function accountForm(T, name) {
  const U = more(T); const { tx, box, btn, primaryBtn } = U;
  const root = scrim(T, name, 860, 760);
  const { b, f } = U.modal(root, '新增账户', 640);
  const seg = (p, items, on) => { const s = box(p, { layout: 'horizontal', padding: [3, 3], cornerRadius: 8, fill: solid(T.key === 'light' ? '#EDEFF2' : '#262626') }); for (const t of items) { const it = box(s, { layout: 'horizontal', alignItems: 'center', height: 30, padding: [0, 14], cornerRadius: 6, fill: solid(t === on ? T.card : (T.key === 'light' ? '#EDEFF2' : '#262626')), effects: t === on && T.key === 'light' ? SH : [] }); tx(it, t, { fontSize: 13, fontWeight: t === on ? 600 : 400, fill: solid(t === on ? T.ink : T.sub) }); } return s; };
  const r1 = box(b, { width: 'fill_container', layout: 'horizontal', gap: 16 });
  const a = box(r1, { layout: 'vertical', gap: 6 }); lab(U, T, a, '账户类型', 1); seg(a, ['对公账户', '对私账户'], '对公账户');
  const c = box(r1, { layout: 'vertical', gap: 6 }); lab(U, T, c, '渠道', 1); seg(c, ['银行卡', '平台'], '平台');
  const r2 = box(b, { width: 'fill_container', layout: 'horizontal', gap: 12 });
  const p1 = box(r2, { width: 'fill_container', layout: 'vertical', gap: 6 }); lab(U, T, p1, '收款平台', 1); sel(U, T, p1, '阿里巴巴信用保障');
  const p2 = box(r2, { width: 160, layout: 'vertical', gap: 6 }); lab(U, T, p2, '币种', 1); sel(U, T, p2, 'USD');
  tx(b, '登记这个平台、币种、事业部的收款时，自动带出默认账户', { fontSize: 12, fill: solid(T.sub) });
  const r3 = box(b, { width: 'fill_container', layout: 'horizontal', gap: 12 });
  const n1 = box(r3, { width: 'fill_container', layout: 'vertical', gap: 6 }); lab(U, T, n1, '账户名称', 1); U.field(n1, 'fill_container', '', '阿里巴巴国际站 · 福唯');
  const n2 = box(r3, { width: 'fill_container', layout: 'vertical', gap: 6 }); lab(U, T, n2, '店铺账号'); U.field(n2, 'fill_container', '', 'fouwell@alibaba');
  const r4 = box(b, { width: 'fill_container', layout: 'horizontal', gap: 12, alignItems: 'end' });
  const u1 = box(r4, { width: 'fill_container', layout: 'vertical', gap: 6 }); lab(U, T, u1, '所属事业部', 1); sel(U, T, u1, '福唯事业部');
  const d = box(r4, { width: 'fill_container', height: 40, layout: 'horizontal', gap: 8, alignItems: 'center' }); U.check(d, true); tx(d, '设为这个平台、币种的默认账户', { fontSize: 14, fill: solid(T.body) });
  U.field(b, 'fill_container', '', '备注（选填）', { ph: 1 });
  box(f, { width: 'fill_container' }); btn(f, '取消'); primaryBtn(f, '保存');
}

// ———— P3 登记平台收款：新增「收款账户」，按收款方式、币种、事业部自动带出默认平台账户
function platformReceipt(T, name, none) {
  const U = more(T); const { tx, box, icon, btn, primaryBtn } = U;
  const root = scrim(T, name, 860, 820);
  const { b, f } = U.modal(root, '登记平台收款', 600, 'PI2026120400018 · 应收 USD 1,280.00');
  tx(b, '客户通过阿里巴巴信用保障、中国制造网等平台付款：不需要水单，登记即计入到账（按客户付款金额）。', { fontSize: 13, fill: solid(T.sub), width: 'fill_container', textGrowth: 'fixed-width', lineHeight: 1.5 });
  const r1 = box(b, { width: 'fill_container', layout: 'horizontal', gap: 12 });
  const m1 = box(r1, { width: 'fill_container', layout: 'vertical', gap: 6 }); lab(U, T, m1, '付款方式（线上）', 1); sel(U, T, m1, '阿里巴巴信用保障');
  const m2 = box(r1, { width: 'fill_container', layout: 'vertical', gap: 6 }); lab(U, T, m2, '平台订单号', 1); U.field(m2, 'fill_container', '', '281937465012', { mono: 1 });
  // 新增：收款账户
  const a = box(b, { width: 'fill_container', layout: 'vertical', gap: 6 });
  lab(U, T, a, '收款账户', 1);
  if (none) {
    sel(U, T, a, '请选择收款账户', { ph: 1 });
    const w = box(a, { width: 'fill_container', layout: 'horizontal', gap: 8, alignItems: 'center', padding: [10, 12], cornerRadius: 8, fill: solid(T.st.warn[1]) });
    icon(w, 'triangle-alert', 16, T.st.warn[0]);
    tx(w, '还没有「阿里巴巴信用保障」USD 的平台账户', { fontSize: 13, fill: solid(T.ink), width: 'fill_container' });
    U.textBtn(w, '去添加');
  } else {
    sel(U, T, a, '阿里巴巴国际站 · 福唯', { tag: ['平台', ATTR[T.key].brown], pre: (s) => {} });
    tx(a, '按付款方式、币种和事业部自动带出默认账户，可以改', { fontSize: 12, fill: solid(T.sub) });
  }
  const r2 = box(b, { width: 'fill_container', layout: 'horizontal', gap: 12 });
  const q1 = box(r2, { width: 'fill_container', layout: 'vertical', gap: 6 }); lab(U, T, q1, '客户付款金额', 1); U.field(q1, 'fill_container', 'USD', '1,280.00');
  const q2 = box(r2, { width: 'fill_container', layout: 'vertical', gap: 6 }); lab(U, T, q2, '平台手续费'); U.field(q2, 'fill_container', 'USD', '38.40');
  const r3 = box(b, { width: 'fill_container', layout: 'horizontal', gap: 12 });
  const d1 = box(r3, { width: 'fill_container', layout: 'vertical', gap: 6 }); lab(U, T, d1, '到账日期', 1); U.field(d1, 'fill_container', '', '2026-12-04');
  const d2 = box(r3, { width: 'fill_container', layout: 'vertical', gap: 6 }); lab(U, T, d2, '实收');
  const nv = box(d2, { height: 40, layout: 'horizontal', alignItems: 'center' }); tx(nv, 'USD 1,241.60', { fontSize: 14, fontFamily: NUM, fontWeight: 600, fill: solid(T.ink) });
  U.field(b, 'fill_container', '', '说明（选填）', { ph: 1 });
  box(f, { width: 'fill_container' }); btn(f, '取消');
  if (none) U.disabledBtn(f, '登记'); else primaryBtn(f, '登记');
}

// ———— P4 新建 PI：搜索客户或型号；按型号搜时只列含这个型号的报价单，命中行高亮；客户与报价单都分页
function newPi(T, name) {
  const U = more(T); const { tx, box, icon, btn, primaryBtn, hr } = U;
  const root = scrim(T, name, 1180, 860);
  const { b, f } = U.modal(root, '新建 PI · 从报价单挑型号', 1040);
  const g = box(b, { width: 'fill_container', layout: 'horizontal', gap: 16 });
  const left = box(g, { width: 300, layout: 'vertical', gap: 8 });
  U.field(left, 'fill_container', '', '6ES7214', { search: 1 });
  tx(left, '搜索客户名称或型号；只列出有「已发送 / 部分成交」报价单的客户', { fontSize: 12, fill: solid(T.faint), width: 'fill_container', textGrowth: 'fixed-width' });
  const cust = [['Tecno Automation S.A.', '智利 · 2 张报价单含这个型号', 1], ['Delta Controls LLC', '美国 · 1 张报价单含这个型号'], ['Ural Electro', '俄罗斯 · 1 张报价单含这个型号'], ['Nordic Drives AB', '瑞典 · 1 张报价单含这个型号']];
  for (const [n, s, on] of cust) {
    const c = box(left, { width: 'fill_container', layout: 'vertical', gap: 2, padding: [10, 12], cornerRadius: 10, fill: solid(on ? T.soft : T.tonal), stroke: { thickness: on ? 1.5 : 1, fill: solid(on ? P : T.line) } });
    const t = box(c, { layout: 'horizontal', gap: 6, alignItems: 'center' }); tx(t, n, { fontSize: 14, fontWeight: 600, fill: solid(T.ink) }); if (on) icon(t, 'circle-check', 14, P);
    tx(c, s, { fontSize: 12, fill: solid(T.sub) });
  }
  const pg = (p, txt) => { const r = box(p, { width: 'fill_container', layout: 'horizontal', alignItems: 'center', gap: 6 }); tx(r, txt, { fontSize: 12, fill: solid(T.sub), width: 'fill_container' }); for (const [ic, on] of [['chevron-left', 0], ['1', 1], ['2', 0], ['chevron-right', 0]]) { const k = box(r, { width: 28, height: 28, cornerRadius: 6, layout: 'horizontal', justifyContent: 'center', alignItems: 'center', fill: solid(on ? T.soft : T.card), stroke: { thickness: 1, fill: solid(on ? P : T.line) } }); if (ic.length > 1) icon(k, ic, 14, T.sub, false); else tx(k, ic, { fontSize: 12, fontFamily: NUM, fill: solid(on ? P : T.body) }); } };
  pg(left, '共 6 个客户');
  const right = box(g, { width: 'fill_container', layout: 'vertical', gap: 12 });
  const quote = (no, meta, items) => {
    const q = box(right, { width: 'fill_container', layout: 'vertical', cornerRadius: 10, stroke: { thickness: 1, fill: solid(T.line) }, clipContent: true });
    const h = box(q, { width: 'fill_container', layout: 'horizontal', gap: 8, alignItems: 'center', padding: [10, 14], fill: solid(T.head) });
    tx(h, no, { fontSize: 14, fontWeight: 600, fontFamily: MONO, fill: solid(T.ink) }); tx(h, meta, { fontSize: 12, fill: solid(T.sub), width: 'fill_container' });
    for (const [on, model, desc, qty, price, hit] of items) {
      const r = box(q, { width: 'fill_container', height: 48, layout: 'horizontal', gap: 12, alignItems: 'center', padding: [0, 14], fill: solid(T.card) });
      U.check(r, on);
      const mm = box(r, { width: 'fill_container', layout: 'vertical', gap: 2 });
      tx(mm, model, { fontSize: 14, fontFamily: MONO, fontWeight: hit ? 600 : 400, fill: solid(T.ink) }); tx(mm, desc, { fontSize: 12, fill: solid(T.sub) });
      tx(r, qty, { fontSize: 14, fontFamily: NUM, fill: solid(T.body), width: 60, textAlign: 'right' });
      tx(r, price, { fontSize: 14, fontFamily: NUM, fill: solid(T.ink), width: 110, textAlign: 'right' });
    }
  };
  quote('QT2026112800031', '11-28 发送 · USD · 含 3 个型号，这里只显示匹配的 1 个', [[1, '6ES7214-1AG40-0XB0', 'Siemens · CPU 1214C DC/DC/DC', '2', 'USD 286.00', 1]]);
  quote('QT2026111500012', '11-15 发送 · USD · 含 5 个型号，这里只显示匹配的 1 个', [[0, '6ES7214-1BG40-0XB0', 'Siemens · CPU 1214C AC/DC/RLY', '1', 'USD 279.00', 1]]);
  const sw = box(right, { layout: 'horizontal', gap: 6, alignItems: 'center' }); icon(sw, 'list', 14, P); U.textBtn(sw, '显示这些报价单的全部型号');
  pg(right, '共 2 张报价单');
  const s = box(f, { width: 'fill_container', layout: 'horizontal', gap: 8, alignItems: 'center' }); tx(s, '已选 1 个型号', { fontSize: 14, fill: solid(T.sub) }); tx(s, 'USD 572.00', { fontSize: 14, fontFamily: NUM, fontWeight: 600, fill: solid(T.ink) });
  btn(f, '取消'); primaryBtn(f, '生成草稿 PI');
}

// ———— P5 客户指定货代 · 上门取件：承运商下拉分国际快递、国内快递
function forwarderCarrier(T, name) {
  const U = more(T); const { tx, box, icon, btn, primaryBtn } = U;
  const root = scrim(T, name, 860, 820);
  const { b, f } = U.modal(root, '新增货代', 640);
  const r0 = box(b, { width: 'fill_container', layout: 'horizontal', gap: 12 });
  const n1 = box(r0, { width: 'fill_container', layout: 'vertical', gap: 6 }); lab(U, T, n1, '货代名称', 1); U.field(n1, 'fill_container', '', 'Tecno 指定上门取件');
  const n2 = box(r0, { width: 'fill_container', layout: 'vertical', gap: 6 }); lab(U, T, n2, '归属客户'); sel(U, T, n2, 'Tecno Automation S.A.');
  const h = box(b, { width: 'fill_container', layout: 'vertical', gap: 6 }); lab(U, T, h, '交接方式');
  const s = box(h, { layout: 'horizontal', padding: [3, 3], cornerRadius: 8, fill: solid(T.key === 'light' ? '#EDEFF2' : '#262626') });
  for (const [t, on] of [['送到货代', 0], ['上门取件', 1]]) { const it = box(s, { layout: 'horizontal', alignItems: 'center', height: 30, padding: [0, 14], cornerRadius: 6, fill: solid(on ? T.card : (T.key === 'light' ? '#EDEFF2' : '#262626')), effects: on && T.key === 'light' ? SH : [] }); tx(it, t, { fontSize: 13, fontWeight: on ? 600 : 400, fill: solid(on ? T.ink : T.sub) }); }
  const r1 = box(b, { width: 'fill_container', layout: 'horizontal', gap: 12 });
  const c1 = box(r1, { width: 'fill_container', layout: 'vertical', gap: 6 }); lab(U, T, c1, '承运商', 1);
  const inp = box(c1, { width: 'fill_container', height: 40, layout: 'horizontal', alignItems: 'center', padding: [0, 12], cornerRadius: 8, stroke: { thickness: 1.5, fill: solid(P) } }); tx(inp, '如 DHL、FedEx、顺丰', { fontSize: 14, fill: solid(T.faint) });
  const dd = box(c1, { width: 'fill_container', layout: 'vertical', padding: [6, 6], cornerRadius: 10, fill: solid(T.key === 'light' ? T.card : '#222222'), effects: T.key === 'light' ? MODAL_SH : [] });
  for (const [grp, items] of [['国际快递', ['DHL', 'FedEx', 'UPS', 'TNT', 'EMS']], ['国内快递', ['顺丰', '跨越', '京东', '德邦']]]) {
    tx(dd, grp, { fontSize: 12, fill: solid(T.faint), padding: [6, 10] });
    for (const it of items) { const r = box(dd, { width: 'fill_container', layout: 'horizontal', padding: [7, 12], cornerRadius: 6, fill: solid(it === '顺丰' ? T.navOn : (T.key === 'light' ? T.card : '#222222')) }); tx(r, it, { fontSize: 14, fill: solid(T.ink) }); }
  }
  const c2 = box(r1, { width: 'fill_container', layout: 'vertical', gap: 6 }); lab(U, T, c2, '客户快递账号'); U.field(c2, 'fill_container', '', '选填', { ph: 1 });
  box(f, { width: 'fill_container' }); btn(f, '取消'); primaryBtn(f, '保存');
}

// ———— P6 工作台 · 每日下单：默认本月（1 号到今天），可切近 30 天
function dailyOrders(T, name) {
  const U = more(T); const { tx, box, card, icon } = U;
  const root = I(null, { type: 'frame', name, width: 760, height: 420, layout: 'vertical', padding: [24, 24], fill: solid(T.page) });
  const c = card(root, { width: 'fill_container', layout: 'vertical', gap: 16, padding: [20, 20] });
  const h = box(c, { width: 'fill_container', layout: 'horizontal', alignItems: 'center', gap: 8 });
  tx(h, '每日下单', { fontSize: 18, fontWeight: 500, fill: solid(T.ink) }); box(h, { width: 'fill_container' });
  const s = box(h, { layout: 'horizontal', padding: [3, 3], cornerRadius: 8, fill: solid(T.key === 'light' ? '#EDEFF2' : '#262626') });
  for (const [t, on] of [['本月', 1], ['近 30 天', 0]]) { const it = box(s, { layout: 'horizontal', alignItems: 'center', height: 28, padding: [0, 12], cornerRadius: 6, fill: solid(on ? T.card : (T.key === 'light' ? '#EDEFF2' : '#262626')), effects: on && T.key === 'light' ? SH : [] }); tx(it, t, { fontSize: 13, fontWeight: on ? 600 : 400, fill: solid(on ? T.ink : T.sub) }); }
  const m = box(c, { width: 'fill_container', layout: 'horizontal', gap: 12 });
  for (const [k, v, s2] of [['今天下单', '3 单', ''], ['昨天下单', '5 单', ''], ['下单金额', 'CNY 18,620.00', '比昨天 −12%'], ['预计毛利', 'CNY 3,910.20', ''], ['预计毛利率', '21.00%', '']]) {
    const b = box(m, { width: 'fill_container', layout: 'vertical', gap: 4, padding: [10, 12], cornerRadius: 8, fill: solid(T.tonal) });
    tx(b, k, { fontSize: 12, fill: solid(T.sub) }); tx(b, v, { fontSize: 16, fontWeight: 600, fontFamily: NUM, fill: solid(T.ink) }); if (s2) tx(b, s2, { fontSize: 12, fill: solid(T.st.err[0]) });
  }
  const chart = box(c, { width: 'fill_container', height: 170, layout: 'horizontal', alignItems: 'end', gap: 24, padding: [0, 8] });
  for (const [l, v] of [['12-01', 0.55], ['12-02', 0.82], ['12-03', 0.64], ['今天', 0.48]]) {
    const col = box(chart, { width: 'fill_container', height: 'fill_container', layout: 'vertical', justifyContent: 'end', alignItems: 'center', gap: 6 });
    I(col, { type: 'frame', width: 36, height: Math.round(130 * v), cornerRadius: [4, 4, 0, 0], fill: solid(l === '今天' ? P : (T.key === 'light' ? '#FCD9A0' : '#7A5A2A')) });
    tx(col, l, { fontSize: 12, fontFamily: NUM, fill: solid(T.sub) });
  }
}

accountList(LIGHT, 'P1 公司账户-含平台账户-浅色-1440');
accountForm(LIGHT, 'P2 新增平台账户-浅色');
platformReceipt(LIGHT, 'P3 登记平台收款-自动带出账户-浅色');
platformReceipt(LIGHT, 'P3b登记平台收款-还没有平台账户-浅色', true);
platformReceipt(DARK, 'P3d登记平台收款-自动带出账户-深色');
newPi(LIGHT, 'P4 新建PI-按型号搜索-浅色');
forwarderCarrier(LIGHT, 'P5 上门取件-承运商含国内快递-浅色');
dailyOrders(LIGHT, 'P6 工作台-每日下单-本月-浅色');
