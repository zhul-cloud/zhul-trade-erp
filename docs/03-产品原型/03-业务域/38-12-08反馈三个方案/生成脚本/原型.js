// 12-08 反馈的三个方案原型（OpenSpec stock-return-repurchase、sales-order-edit-before-payment、product-merge-archived）。
// build.py 把 30-业务凭证 的 _kit.js、凭证原型.js（去掉出图调用）、37-资金账户 原型.js 的通用组件与本文件拼起来。

// 外壳：展开一个菜单分组，当前页高亮
function shell2(T, W, H, name, tabs, grp, subs, onNav) {
  const U = more(T); const { tx, box, icon, card } = U;
  const root = I(null, { type: 'frame', name, width: W, height: H, layout: 'horizontal', gap: 16, padding: [16, 16, 16, 16], fill: solid(T.page), clipContent: true });
  const side = card(root, { width: 244, height: 'fill_container', layout: 'vertical', gap: 2, padding: [16, 14] });
  const brand = box(side, { layout: 'horizontal', gap: 10, alignItems: 'center', padding: [0, 6, 14, 6] });
  const logo = box(brand, { width: 30, height: 30, cornerRadius: 8, fill: solid(P), layout: 'horizontal', justifyContent: 'center', alignItems: 'center' });
  tx(logo, '烛', { fontSize: 15, fontWeight: 700, fill: solid('#FFFFFF') });
  tx(brand, '烛龙ERP', { fontSize: 20, fontWeight: 700, fill: solid(P) });
  const groups = [['layout-dashboard', '工作台'], ['briefcase', '销售管理'], ['shopping-cart', '采购管理'], ['warehouse', '仓库管理'], ['package', '商品管理'], ['wallet', '财务管理'], ['settings', '系统管理']];
  for (const [ic, g] of groups) {
    const open = g === grp;
    const row = box(side, { width: 'fill_container', height: 40, layout: 'horizontal', gap: 12, alignItems: 'center', padding: [0, 12, 0, 14], cornerRadius: 8, fill: solid(open ? T.navOn : T.card) });
    icon(row, ic, 20, open ? P : T.body);
    tx(row, g, { fontSize: 16, fill: solid(open ? P : T.body), width: 'fill_container' });
    if (g !== '工作台') icon(row, open ? 'chevron-down' : 'chevron-right', 18, open ? P : T.sub);
    if (open) for (const s of subs) {
      const on = s === onNav;
      const r = box(side, { width: 'fill_container', height: 40, layout: 'horizontal', gap: 12, alignItems: 'center', padding: [0, 12, 0, 16], cornerRadius: 8, fill: solid(on ? T.soft : T.card) });
      icon(r, on ? 'circle-dot' : 'circle', 12, on ? P : T.faint);
      tx(r, s, { fontSize: 16, fill: solid(on ? P : T.body), width: 'fill_container' });
    }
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
  icon(tools, 'sun', 20, T.body, false); icon(tools, 'languages', 20, T.body, false); icon(tools, 'bell', 20, T.body, false);
  const av = box(tools, { width: 36, height: 36, cornerRadius: 18, fill: solid(T.soft), layout: 'horizontal', justifyContent: 'center', alignItems: 'center' });
  tx(av, '林', { fontWeight: 700, fill: solid(P) });
  return { root, main, U };
}

const PUR = ['采购需求', '采购订单', '供应商发货', '采购退货', '应付对账'];
const SAL = ['询盘管理', '报价管理', 'PI 管理', '销售订单', '售后单'];
const PRD = ['商品档案', '商品候选', '素材管理', '发品任务'];
const lk = (U, T, p, t, o) => U.tx(p, t, Object.assign({ fontSize: 14, fontFamily: MONO, fill: solid(LINK(T)) }, o || {}));
const model = (U, T, m, b) => (x) => { const v = U.box(x, { layout: 'vertical', gap: 2 }); lk(U, T, v, m, { fontSize: 13 }); U.tx(v, b, { fontSize: 12, fill: solid(T.faint) }); };
const docHead = (U, T, main, no, tones, right) => {
  const h = U.box(main, { width: 'fill_container', layout: 'horizontal', alignItems: 'center', gap: 10 });
  U.tx(h, no, { fontSize: 20, fontWeight: 600, fontFamily: NUM, fill: solid(T.ink) });
  for (const [t, tone] of tones) pill(U, T, h, t, tone);
  U.box(h, { width: 'fill_container' });
  if (right) right(h);
  return h;
};
const kvGrid = (U, T, p, pairs, cols) => {
  const g = U.box(p, { width: 'fill_container', layout: 'vertical', gap: 14 });
  for (let i = 0; i < pairs.length; i += cols) {
    const r = U.box(g, { width: 'fill_container', layout: 'horizontal', gap: 24 });
    for (const [k, v] of pairs.slice(i, i + cols)) {
      const c = U.box(r, { width: 'fill_container', layout: 'vertical', gap: 4 });
      U.tx(c, k, { fontSize: 13, fill: solid(T.sub) });
      if (typeof v === 'function') { const vv = U.box(c, { layout: 'horizontal', gap: 6, alignItems: 'center' }); v(vv); }
      else U.tx(c, v, { fontSize: 14, fill: solid(T.ink) });
    }
  }
  return g;
};

// ———— R1 库存退回弹窗：勾「重新采购」
function stockReturn(T, name) {
  const U = more(T); const { tx, box, icon, btn, primaryBtn } = U;
  const root = scrim(T, name, 900, 900);
  const { b, f } = U.modal(root, '退回供应商', 680, 'XPSAT3710 · Schneider · 公司仓库可用 1 个');
  const t = fieldCol(U, T, b, 'fill_container', '批次', 1);
  table(U, T, t, [{ t: '批次', w: 170 }, { t: '来源采购订单', w: 170 }, { t: '销售订单', w: 'fill_container' }, { t: '可退', w: 60, r: 1 }, { t: '退回数量', w: 100, r: 1 }], [
    { cells: [(x) => lk(U, T, x, 'RC20261206002-1', { fontSize: 13 }), (x) => lk(U, T, x, 'PO20261205007', { fontSize: 13 }), (x) => lk(U, T, x, 'SO20261205001', { fontSize: 13 }), '1', (x) => U.field(x, 80, '', '1', { mono: 1 })] },
  ]);
  const r = box(b, { width: 'fill_container', layout: 'horizontal', gap: 12 });
  sel(U, T, fieldCol(U, T, r, 'fill_container', '退给供应商', 1), '泉州妙之月贸易有限公司', { right: '原采购订单的供应商' });
  sel(U, T, fieldCol(U, T, r, 220, '退回原因', 1), '质量不合格');
  const rp = box(b, { width: 'fill_container', layout: 'vertical', gap: 10, padding: [14, 16], cornerRadius: 10, fill: solid(T.soft), stroke: { thickness: 1.5, fill: solid(P) } });
  const rh = box(rp, { layout: 'horizontal', gap: 10, alignItems: 'center' }); U.check(rh, true);
  tx(rh, '重新采购', { fontSize: 15, fontWeight: 600, fill: solid(T.ink) });
  tx(rp, 'SO20261205001 的 XPSAT3710 × 1 回到采购需求，采购员可以改到其他供应商下单', { fontSize: 13, fill: solid(T.body) });
  const fx = box(rp, { width: 'fill_container', layout: 'vertical', gap: 6, padding: [10, 12], cornerRadius: 8, fill: solid(T.card) });
  const line = (k, v) => { const l = box(fx, { width: 'fill_container', layout: 'horizontal', gap: 8 }); tx(l, k, { fontSize: 13, fill: solid(T.sub), width: 120 }); tx(l, v, { fontSize: 13, fill: solid(T.ink), width: 'fill_container' }); };
  line('PO20261205007', 'XPSAT3710 订购 1 → 0，应付 CNY 5,150.00 → 0.00');
  line('供应商欠款', '已付 CNY 5,150.00，变为供应商欠 CNY 5,150.00，财务登记退款或下次抵扣');
  note(U, T, b, 'info', '不勾选时按普通库存退回：货退给供应商，销售订单不重新采购。', null);
  box(f, { width: 'fill_container' }); btn(f, '取消'); primaryBtn(f, '生成采购退货单');
}

// ———— R2 采购需求：退回重采标记
function requirements(T, name) {
  const { main, U } = shell2(T, 1440, 760, name, [['工作台', 0], ['采购需求', 1]], '采购管理', PUR, '采购需求');
  const { tx, box, card, icon, primaryBtn } = U;
  const h = box(main, { width: 'fill_container', layout: 'horizontal', alignItems: 'center', gap: 8 });
  tx(h, '采购需求', { fontSize: 20, fontWeight: 600, fill: solid(T.ink) }); box(h, { width: 'fill_container' }); primaryBtn(h, '生成采购订单');
  const c = card(main, { width: 'fill_container', layout: 'vertical', gap: 12, padding: [16, 16] });
  const fl = box(c, { width: 'fill_container', layout: 'horizontal', gap: 12 });
  U.field(fl, 280, '', '搜索型号、销售订单', { search: 1, ph: 1 }); U.field(fl, 180, '采购员', '全部', { sel: 1 }); U.field(fl, 180, '状态', '待下单', { sel: 1 });
  const tag = (x) => { const k = box(x, { layout: 'horizontal', gap: 4, alignItems: 'center', padding: [3, 8], cornerRadius: 4, fill: solid(T.st.warn[1]) }); icon(k, 'undo-2', 12, T.st.warn[0]); tx(k, '退回重采 1', { fontSize: 12, fill: solid(T.st.warn[0]) }); };
  const rows = [
    { bg: T.card, cells: [(x) => U.check(x, true), model(U, T, 'XPSAT3710', 'Schneider · 限位开关'), (x) => lk(U, T, x, 'SO20261205001'), '中东客户 Al-Faris', '1', '0', (x) => { tx(x, '1', { fontFamily: NUM, fill: solid(T.ink) }); tag(x); }, '李四', '12-08 15:20'] },
    { cells: [(x) => U.check(x, false), model(U, T, '6ES7214-1AG40-0XB0', 'Siemens · PLC'), (x) => lk(U, T, x, 'SO20261207003'), 'Rusprom LLC', '4', '0', '4', '李四', '12-08 10:02'] },
    { cells: [(x) => U.check(x, false), model(U, T, 'ATV320U15N4B', 'Schneider · 变频器'), (x) => lk(U, T, x, 'SO20261207002'), 'Nordtech', '2', '1', '1', '张三', '12-07 18:41'] },
  ];
  table(U, T, c, [{ t: '', w: 24 }, { t: '型号', w: 220 }, { t: '销售订单', w: 160 }, { t: '客户', w: 'fill_container' }, { t: '需求', w: 60, r: 1 }, { t: '已下单', w: 70, r: 1 }, { t: '可下单', w: 170, r: 1 }, { t: '采购员', w: 80 }, { t: '更新', w: 100 }], rows, { h: 60 });
  const pop = box(c, { width: 'fill_container', layout: 'horizontal', justifyContent: 'end', padding: [0, 140, 0, 0] });
  const pp = box(pop, { width: 340, layout: 'vertical', gap: 8, padding: [12, 14], cornerRadius: 10, fill: solid(T.card), effects: MODAL_SH });
  tx(pp, '退回重采 1 个', { fontSize: 14, fontWeight: 600, fill: solid(T.ink) });
  const l1 = box(pp, { layout: 'horizontal', gap: 8 }); tx(l1, '采购退货单', { fontSize: 13, fill: solid(T.sub), width: 84 }); lk(U, T, l1, 'PR20261208001', { fontSize: 13 });
  const l2 = box(pp, { layout: 'horizontal', gap: 8 }); tx(l2, '原采购订单', { fontSize: 13, fill: solid(T.sub), width: 84 }); lk(U, T, l2, 'PO20261205007', { fontSize: 13 }); tx(l2, '泉州妙之月', { fontSize: 13, fill: solid(T.sub) });
  const l3 = box(pp, { layout: 'horizontal', gap: 8 }); tx(l3, '退回原因', { fontSize: 13, fill: solid(T.sub), width: 84 }); tx(l3, '质量不合格', { fontSize: 13, fill: solid(T.ink) });
}

// ———— R3 采购退货单详情
function returnDetail(T, name) {
  const { main, U } = shell2(T, 1440, 820, name, [['工作台', 0], ['PR20261208001', 1]], '采购管理', PUR, '采购退货');
  const { tx, box, card, btn, primaryBtn } = U;
  docHead(U, T, main, 'PR20261208001', [['待寄出', T.st.warn]], (h) => { btn(h, '作废'); primaryBtn(h, '登记寄出', 'truck'); });
  const c = card(main, { width: 'fill_container', layout: 'vertical', gap: 16, padding: [20, 24] });
  U.cardHead(c, '基本信息');
  kvGrid(U, T, c, [
    ['供应商', '泉州妙之月贸易有限公司'], ['来源', (x) => pill(U, T, x, '库存退回 · 重新采购', ATTR[T.key].teal)], ['来源单号', (x) => lk(U, T, x, 'PO20261205007')], ['负责人', '李四'],
    ['重新采购', (x) => { lk(U, T, x, 'SO20261205001'); tx(x, 'XPSAT3710 × 1 已回到采购需求', { fontSize: 14, fill: solid(T.ink) }); }], ['应付影响', 'PO20261205007 应付 −CNY 5,150.00，供应商欠 CNY 5,150.00'], ['退回原因', '质量不合格'], ['创建', '李四 · 12-08 15:20'],
  ], 4);
  const d = card(main, { width: 'fill_container', layout: 'vertical', gap: 12, padding: [20, 24] });
  U.cardHead(d, '型号明细');
  table(U, T, d, [{ t: '型号', w: 260 }, { t: '批次', w: 180 }, { t: '销售订单', w: 180 }, { t: '数量', w: 80, r: 1 }, { t: '采购单价', w: 140, r: 1, num: 1 }, { t: '金额', w: 'fill_container', r: 1, num: 1 }], [
    { cells: [model(U, T, 'XPSAT3710', 'Schneider · 限位开关'), (x) => lk(U, T, x, 'RC20261206002-1', { fontSize: 13 }), (x) => lk(U, T, x, 'SO20261205001', { fontSize: 13 }), '1', '5,150.00', '5,150.00'] },
  ], { h: 60 });
  note(U, T, main, 'info', '寄出前作废：PO20261205007 的数量加回 1。这 1 个已经排到其他采购订单时不能作废。', null);
}

// ———— S1 销售订单详情：未付款可以修改
function orderDetail(T, name, paid) {
  const H = paid ? 560 : 900;
  const { main, U } = shell2(T, 1440, H, name, [['工作台', 0], ['SO20261208001', 1]], '销售管理', SAL, '销售订单');
  const { tx, box, card, icon, btn, primaryBtn } = U;
  docHead(U, T, main, 'SO20261208001', [[paid ? '待到账' : '未付款', paid ? T.st.info : T.st.neu], ['待采购', T.st.warn]], (h) => {
    if (paid) {
      const w = box(h, { layout: 'vertical', gap: 6, alignItems: 'end' });
      const r = box(w, { layout: 'horizontal', gap: 8 }); btn(r, '部分取消'); U.disabledBtn(r, '修改订单'); btn(r, '更多', 'ellipsis');
      U.tip(w, '客户已上传水单，订单不能再改；少要的型号请用部分取消', 360);
    } else { btn(h, '部分取消'); primaryBtn(h, '修改订单', 'pencil'); btn(h, '更多', 'ellipsis'); }
  });
  const c = card(main, { width: 'fill_container', layout: 'vertical', gap: 16, padding: [20, 24] });
  U.cardHead(c, '基本信息');
  kvGrid(U, T, c, [['客户', 'Al-Faris Trading'], ['来源单号', (x) => lk(U, T, x, 'PI20261208001 Rev.1')], ['订单金额', 'USD 1,340.00'], ['收款状态', paid ? '待到账 · 水单 USD 1,340.00' : '未付款']], 4);
  if (paid) return;
  const d = card(main, { width: 'fill_container', layout: 'vertical', gap: 12, padding: [20, 24] });
  U.cardHead(d, '型号明细');
  const can = (t, tone) => (x) => pill(U, T, x, t, tone);
  table(U, T, d, [{ t: '型号', w: 260 }, { t: '数量', w: 70, r: 1 }, { t: '单价', w: 110, r: 1, num: 1 }, { t: '金额', w: 120, r: 1, num: 1 }, { t: '采购', w: 200 }, { t: '付款前可改', w: 'fill_container' }], [
    { cells: [model(U, T, 'ATV320U15N4B', 'Schneider · 变频器'), '10', '120.00', '1,200.00', '未下单', can('价格、数量、删除', T.st.ok)] },
    { cells: [model(U, T, '6ES7214-1AG40-0XB0', 'Siemens · PLC'), '1', '140.00', '140.00', (x) => { tx(x, '已下单', { fontSize: 14, fill: solid(T.ink) }); lk(U, T, x, 'PO20261208002', { fontSize: 13 }); }, can('只能改价格', T.st.warn)] },
  ], { h: 60 });
  const m = box(main, { width: 'fill_container', layout: 'horizontal', justifyContent: 'end' });
  const mm = box(m, { width: 420, layout: 'vertical', gap: 8, padding: [14, 16], cornerRadius: 10, fill: solid(T.card), effects: MODAL_SH });
  tx(mm, '修改订单', { fontSize: 15, fontWeight: 600, fill: solid(T.ink) });
  tx(mm, '会给 PI20261208001 出新版本 Rev.2，在 PI 上改好并发送给客户后，SO20261208001 按新版本同步，订单号不变。', { fontSize: 13, fill: solid(T.body), width: 'fill_container', textGrowth: 'fixed-width', lineHeight: 1.5 });
  const f = box(mm, { width: 'fill_container', layout: 'horizontal', justifyContent: 'end', gap: 8 }); btn(f, '取消', null, { h: 32 }); primaryBtn(f, '去 PI 修改');
}

// ———— S3 PI 新版本编辑页：修改订单标记
function piEdit(T, name) {
  const { main, U } = shell2(T, 1440, 860, name, [['工作台', 0], ['SO20261208001', 0], ['PI20261208001', 1]], '销售管理', SAL, 'PI 管理');
  const { tx, box, card, icon, btn, primaryBtn } = U;
  docHead(U, T, main, 'PI20261208001', [['Rev.2 编辑中', T.st.warn]], (h) => { btn(h, '放弃新版本'); btn(h, '预览'); primaryBtn(h, '发送并同步订单', 'send'); });
  const bn = box(main, { width: 'fill_container', layout: 'horizontal', gap: 10, alignItems: 'center', padding: [12, 16], cornerRadius: 10, fill: solid(T.soft) });
  icon(bn, 'refresh-cw', 16, P); tx(bn, '修改订单', { fontSize: 14, fontWeight: 600, fill: solid(T.ink) }); lk(U, T, bn, 'SO20261208001');
  tx(bn, '发送后订单按这个版本同步；放弃则订单不变', { fontSize: 13, fill: solid(T.sub) });
  const d = card(main, { width: 'fill_container', layout: 'vertical', gap: 12, padding: [20, 24] });
  const r = U.cardHead(d, '型号明细'); U.textBtn(r, '添加型号', 'plus');
  const num = (v, o) => (x) => { o = o || {}; const f = box(x, { width: 100, height: 36, layout: 'horizontal', alignItems: 'center', gap: 6, padding: [0, 10], cornerRadius: 8, fill: solid(o.lock ? T.navOn : T.card), stroke: { thickness: o.on ? 1.5 : 1, fill: solid(o.on ? P : T.field) } }); tx(f, v, { fontSize: 14, fontFamily: NUM, fill: solid(o.lock ? T.faint : T.ink), width: 'fill_container', textAlign: 'right' }); if (o.lock) icon(f, 'lock', 12, T.faint); };
  const chg = (t, tone) => (x) => pill(U, T, x, t, tone);
  table(U, T, d, [{ t: '型号', w: 260 }, { t: '数量', w: 110, r: 1 }, { t: '单价', w: 110, r: 1 }, { t: '金额', w: 120, r: 1, num: 1 }, { t: '与订单相比', w: 'fill_container' }, { t: '', w: 32 }], [
    { cells: [model(U, T, 'ATV320U15N4B', 'Schneider · 变频器'), num('10'), num('110.00', { on: 1 }), '1,100.00', chg('单价 120.00 → 110.00', T.st.info), (x) => icon(x, 'trash-2', 16, T.sub)] },
    { cells: [model(U, T, '6ES7214-1AG40-0XB0', 'Siemens · PLC'), num('1', { lock: 1 }), num('140.00'), '140.00', (x) => tx(x, '已向供应商下单，只能改价格', { fontSize: 13, fill: solid(T.faint) }), (x) => icon(x, 'lock', 14, T.faint)] },
    { bg: T.tonal, cells: [model(U, T, 'TM221CE16R', 'Schneider · PLC'), num('2'), num('95.00'), '190.00', chg('新增', T.st.ok), (x) => icon(x, 'trash-2', 16, T.sub)] },
  ], { h: 64 });
  const s = box(d, { width: 'fill_container', layout: 'horizontal', justifyContent: 'end', gap: 24, padding: [8, 16, 0, 0] });
  tx(s, '原订单 USD 1,340.00', { fontSize: 14, fill: solid(T.sub) }); tx(s, '新版本 USD 1,430.00', { fontSize: 16, fontWeight: 600, fontFamily: NUM, fill: solid(T.ink) });
}

// ———— S4 发送时有型号不能改
function sendBlocked(T, name) {
  const U = more(T); const { tx, box, icon, btn, primaryBtn } = U;
  const root = scrim(T, name, 860, 560);
  const { b, f } = U.modal(root, '订单里有 1 个型号不能这样改', 560, 'PI Rev.2 还没有发送，订单不变');
  const it = box(b, { width: 'fill_container', layout: 'vertical', gap: 6, padding: [12, 14], cornerRadius: 8, fill: solid(T.st.err[1]) });
  const h = box(it, { layout: 'horizontal', gap: 8, alignItems: 'center' }); icon(h, 'circle-x', 14, T.st.err[0]); lk(U, T, h, '6ES7214-1AG40-0XB0', { fontSize: 13 });
  tx(it, '数量 1 → 0：已在 PO20261208002 向供应商下单，不能减数量或删除', { fontSize: 13, fill: solid(T.ink) });
  tx(b, '改回原数量后再发送；客户确实不要了，请在订单上用「部分取消」，由采购员处理采购订单。', { fontSize: 13, fill: solid(T.body), width: 'fill_container', textGrowth: 'fixed-width', lineHeight: 1.5 });
  box(f, { width: 'fill_container' }); btn(f, '去订单部分取消'); primaryBtn(f, '回去修改');
}

// ———— M1 商品档案：合并入口
function productMenu(T, name) {
  const { main, U } = shell2(T, 1440, 640, name, [['工作台', 0], ['6ES72141AG400XB0', 1]], '商品管理', PRD, '商品档案');
  const { tx, box, card, btn, primaryBtn } = U;
  const h = docHead(U, T, main, '6ES72141AG400XB0', [['已建档', T.st.ok]], (x) => { btn(x, '编辑'); btn(x, '更多', 'ellipsis'); });
  const mw = box(main, { width: 'fill_container', layout: 'horizontal', justifyContent: 'end' });
  U.menu(mw, [['copy', '复制型号'], ['merge', '合并到其他商品', { hover: 1, reason: '同一个商品建了两份时，把这份并入另一份' }], '-', ['archive', '停用']], 280);
  const c = card(main, { width: 'fill_container', layout: 'vertical', gap: 16, padding: [20, 24] });
  U.cardHead(c, '基本信息');
  kvGrid(U, T, c, [['品牌', 'Siemens'], ['品类', 'PLC · S7-1200'], ['图片与视频', '2 张图片'], ['被单据引用', '销售订单 3 · 询盘 5']], 4);
}

// ———— M2/M3 合并前检查
function mergeCheck(T, name, blocked) {
  const U = more(T); const { tx, box, icon, btn, primaryBtn } = U;
  const root = scrim(T, name, 1000, blocked ? 900 : 1180);
  const { b, f } = U.modal(root, '合并到其他商品', 820);
  const pick = fieldCol(U, T, b, 'fill_container', '保留的商品', 1);
  sel(U, T, pick, '6ES7214-1AG40-0XB0 · Siemens · PLC', { focus: 1, tag: ['已建档', T.st.ok] });
  const cmp = box(b, { width: 'fill_container', layout: 'horizontal', gap: 12, alignItems: 'center' });
  const side = (t, m, sub, keep) => { const s = box(cmp, { width: 'fill_container', layout: 'vertical', gap: 4, padding: [12, 14], cornerRadius: 10, fill: solid(keep ? T.soft : T.tonal), stroke: keep ? { thickness: 1.5, fill: solid(P) } : undefined }); tx(s, t, { fontSize: 12, fill: solid(keep ? P : T.sub) }); lk(U, T, s, m); tx(s, sub, { fontSize: 12, fill: solid(T.faint) }); };
  side('并入（之后显示「已并入」）', '6ES72141AG400XB0', 'Siemens · 2 张图片 · 规格 5 项', 0);
  icon(cmp, 'arrow-right', 20, T.sub, false);
  side('保留', '6ES7214-1AG40-0XB0', 'Siemens · 8 张图片 · 1 个视频 · 规格 12 项', 1);
  if (blocked) {
    note(U, T, b, 'circle-x', '两个商品都已在 fouwell.com 上线，请先在独立站下架其中一个再合并', T.st.err);
    box(f, { width: 'fill_container' }); btn(f, '取消'); U.disabledBtn(f, '确认合并');
    return;
  }
  const s1 = fieldCol(U, T, b, 'fill_container', '单据引用：都改为保留的商品');
  table(U, T, s1, [{ t: '单据', w: 'fill_container' }, { t: '并入的商品', w: 140, r: 1 }, { t: '保留的商品', w: 140, r: 1 }], [
    { cells: ['询盘', '本公司 5 · 其他公司 2', '12'] }, { cells: ['销售订单', '3', '6'] }, { cells: ['采购订单', '2', '4'] }, { cells: ['库存', '3 个', '10 个'] },
  ], { h: 40 });
  const s2 = fieldCol(U, T, b, 'fill_container', '资料');
  const how = (t, tone) => (x) => pill(U, T, x, t, tone);
  table(U, T, s2, [{ t: '资料', w: 160 }, { t: '并入的商品', w: 120, r: 1 }, { t: '保留的商品', w: 120, r: 1 }, { t: '合并后', w: 'fill_container' }], [
    { cells: ['图片与视频', '2', '9', how('搬过去，共 11', T.st.ok)] },
    { cells: ['规格', '5 项', '12 项', (x) => { pill(U, T, x, '补进 2 项', T.st.ok); tx(x, '「电源电压」不同，以保留的为准', { fontSize: 12, fill: solid(T.sub) }); }] },
    { cells: ['SEO、多语言', '有', '有', how('以保留的为准', T.st.neu)] },
    { cells: ['本公司素材', '6', '0', how('改归到保留的型号', T.st.ok)] },
    { cells: ['发品任务', '阿里国际站 1', '—', how('转给保留的商品', T.st.ok)] },
  ], { h: 44 });
  U.area(fieldCol(U, T, b, 'fill_container', '合并原因', 1), '', { ph: '如：同型号重复建档，写法不同' });
  note(U, T, b, 'triangle-alert', '合并后不能撤销，6ES72141AG400XB0 的单据和资料都会并到 6ES7214-1AG40-0XB0', T.st.warn);
  box(f, { width: 'fill_container' }); btn(f, '取消'); primaryBtn(f, '确认合并');
}

// ———— M4 已并入的商品
function merged(T, name) {
  const { main, U } = shell2(T, 1440, 560, name, [['工作台', 0], ['6ES72141AG400XB0', 1]], '商品管理', PRD, '商品档案');
  const { tx, box, card, icon } = U;
  docHead(U, T, main, '6ES72141AG400XB0', [['已并入', T.st.neu]]);
  const bn = box(main, { width: 'fill_container', layout: 'horizontal', gap: 10, alignItems: 'center', padding: [14, 16], cornerRadius: 10, fill: solid(T.card), effects: T.shadow });
  icon(bn, 'merge', 18, P); tx(bn, '已并入', { fontSize: 14, fontWeight: 600, fill: solid(T.ink) }); lk(U, T, bn, '6ES7214-1AG40-0XB0');
  tx(bn, '林 · 2026-12-09 10:20 · 同型号重复建档', { fontSize: 13, fill: solid(T.sub) }); box(bn, { width: 'fill_container' }); U.textBtn(bn, '打开保留的商品', 'arrow-right');
  const c = card(main, { width: 'fill_container', layout: 'vertical', gap: 12, padding: [20, 24] });
  U.cardHead(c, '合并记录');
  kvGrid(U, T, c, [['单据引用', '询盘 7 · 销售订单 3 · 采购订单 2'], ['库存', '3 个转到保留的商品'], ['资料', '图片 2 · 规格补进 2 项 · 素材 6 · 发品任务 1'], ['规格差异', '电源电压：24V DC（本商品） / 20.4–28.8V DC（保留）']], 2);
}

stockReturn(LIGHT, 'R1 库存退回-重新采购');
requirements(LIGHT, 'R2 采购需求-退回重采');
returnDetail(LIGHT, 'R3 采购退货单详情');
orderDetail(LIGHT, 'S1 销售订单详情-修改订单', 0);
orderDetail(LIGHT, 'S2 销售订单-已付款不能改', 1);
piEdit(LIGHT, 'S3 PI新版本-修改订单');
sendBlocked(LIGHT, 'S4 发送时不能修改的型号');
productMenu(LIGHT, 'M1 商品档案-合并入口');
mergeCheck(LIGHT, 'M2 合并前检查', 0);
mergeCheck(LIGHT, 'M3 合并前检查-不能合并', 1);
merged(LIGHT, 'M4 已并入商品');
