// 业务凭证第二期原型（变更 finance-vouchers-cash）：收款、付款、结汇、客户退款凭证。
// 令牌与 kit/ui/more 在 _kit.js（取自 11-拍摄进入视频任务/生成脚本），build.py 把两个文件拼起来再交给 op design。
// 页面结构照 pages/finance/vouchers（index、detail、parts）与 pages/finance/refunds/RefundModal。

// 凭证类别：属性色，同列不重复（D75）。前四类沿用现有；新四类用 plum、brown、olive 与新增的 teal
const ATTR = {
  light: { blue: ['#0C53B7', '#DAE9FD'], purple: ['#6A1FC7', '#EDDEFF'], magenta: ['#B71D63', '#FDE1ED'], indigo: ['#3730A3', '#E0E7FF'], plum: ['#86198F', '#FAE8FF'], brown: ['#7C4A1E', '#F3E8DC'], olive: ['#4D5A12', '#EEF2D6'], teal: ['#0F6466', '#D6F1EF'] },
  dark: { blue: ['#76B0F8', '#1A293D'], purple: ['#C493FF', '#2D1E3F'], magenta: ['#F78DB9', '#3C212D'], indigo: ['#A5B4FC', '#23264A'], plum: ['#F0ABFC', '#3A1D3F'], brown: ['#D9A877', '#352A20'], olive: ['#C5D27A', '#2C3018'], teal: ['#6FD3CB', '#173331'] },
};
const CAT = { 采购入库: 'blue', 销售成本结转: 'purple', 其他出库: 'magenta', 成本调整: 'indigo', 收款: 'plum', 付款: 'brown', 结汇: 'olive', 客户退款: 'teal' };
const catTone = (T, c) => ATTR[T.key][CAT[c]];
const fmt = (n) => { const [i, d] = Math.abs(n).toFixed(2).split('.'); return (n < 0 ? '−' : '') + i.replace(/\B(?=(\d{3})+(?!\d))/g, ',') + '.' + d; };

// ———— 外壳：财务管理展开，当前页高亮
function fshell(T, W, H, name, tabs, onNav) {
  const U = more(T); const { tx, box, icon, card } = U;
  const root = I(null, { type: 'frame', name, width: W, height: H, layout: 'horizontal', gap: 16, padding: [16, 16, 16, 16], fill: solid(T.page), clipContent: true });
  const side = card(root, { width: 244, height: 'fill_container', layout: 'vertical', gap: 2, padding: [16, 14] });
  const brand = box(side, { layout: 'horizontal', gap: 10, alignItems: 'center', padding: [0, 6, 14, 6] });
  const logo = box(brand, { width: 30, height: 30, cornerRadius: 8, fill: solid(P), layout: 'horizontal', justifyContent: 'center', alignItems: 'center' });
  tx(logo, '烛', { fontSize: 15, fontWeight: 700, fill: solid('#FFFFFF') });
  tx(brand, '烛龙ERP', { fontSize: 20, fontWeight: 700, fill: solid(P) });
  const nav = [['layout-dashboard', '工作台', 'top'], ['briefcase', '销售管理', 'grp'], ['shopping-cart', '采购管理', 'grp'], ['warehouse', '仓库管理', 'grp'], ['wallet', '财务管理', 'open'], ['', '收款管理'], ['', '退款管理'], ['', '结汇管理'], ['', '付款管理'], ['', '报销管理'], ['', '费用管理'], ['', '成本调整'], ['', '库存月结'], ['', '业务凭证'], ['settings', '系统管理', 'grp']];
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

// ———— 表格：表头浅灰、行高 52、数字列右对齐
function table(U, T, p, cols, rows, o) {
  const { box, tx } = U; o = o || {};
  const t = box(p, { width: 'fill_container', layout: 'vertical', cornerRadius: 8, clipContent: true });
  const h = box(t, { width: 'fill_container', height: 44, layout: 'horizontal', alignItems: 'center', padding: [0, 16], gap: 12, fill: solid(T.head) });
  for (const c of cols) tx(h, c.t, { fontSize: 13, fill: solid(T.sub), width: c.w, textAlign: c.r ? 'right' : 'left' });
  rows.forEach((r, i) => {
    const row = box(t, { width: 'fill_container', height: o.h || 48, layout: 'horizontal', alignItems: 'center', padding: [0, 16], gap: 12, fill: solid(r.bg || T.card) });
    cols.forEach((c, j) => {
      const cell = box(row, { width: c.w, layout: 'horizontal', gap: 6, alignItems: 'center', justifyContent: c.r ? 'end' : 'start' });
      const v = r.cells[j];
      if (typeof v === 'function') v(cell);
      else tx(cell, v, { fontSize: 14, fontFamily: c.num ? NUM : CN, fill: solid(c.num && String(v).startsWith('−') ? T.st.err[0] : T.ink) });
    });
    if (r.after) r.after(t);
    if (i < rows.length - 1 || o.lastLine) U.hr(t);
  });
  return t;
}

const pill = (U, T, p, t, tone) => U.label(p, t, tone);
const link = (U, T, p, t) => U.tx(p, t, { fontFamily: MONO, fontSize: 13, fill: solid(T.key === 'light' ? '#0C53B7' : '#76B0F8') });

// ———— V6 月份列表
function monthList(T, name) {
  const { main } = fshell(T, 1440, 640, name, [['工作台', 0], ['业务凭证', 1]], '业务凭证');
  const U = more(T); const { tx, box, card, textBtn } = U;
  const head = box(main, { width: 'fill_container', layout: 'horizontal', alignItems: 'center' });
  tx(head, '业务凭证', { fontSize: 20, fontWeight: 600, fill: solid(T.ink) }); box(head, { width: 'fill_container' }); textBtn(head, '科目设置', 'settings');
  const c = card(main, { width: 'fill_container', layout: 'vertical', gap: 12, padding: [16, 16] });
  tx(c, '共 3 条', { fontSize: 13, fill: solid(T.sub) });
  const cols = [{ t: '月份', w: 90 }, { t: '凭证', w: 70, r: 1, num: 1 }, { t: '借方合计 CNY', w: 130, r: 1, num: 1 }, { t: '库存核对', w: 90 }, { t: '收付款核对', w: 100 }, { t: '导出状态', w: 110 }, { t: '导出人', w: 70 }, { t: '导出时间', w: 120 }, { t: '操作', w: 'fill_container' }];
  const ok = (x) => pill(U, T, x, '相符', T.st.ok);
  table(U, T, c, cols, [
    { cells: ['2026-12', '18', '386,420.50', ok, (x) => pill(U, T, x, '差 20.00', T.st.err), (x) => pill(U, T, x, '未导出', T.st.warn), '—', '—', (x) => textBtn(x, '查看')] },
    { cells: ['2026-11', '9', '173,684.50', ok, ok, (x) => pill(U, T, x, '部分导出', T.st.info), '林熙', '12-01 10:20', (x) => textBtn(x, '查看')] },
    { cells: ['2026-10', '9', '48,310.00', ok, (x) => tx(x, '未生成', { fontSize: 14, fill: solid(T.sub) }), (x) => pill(U, T, x, '已导出', T.st.ok), '林熙', '11-03 09:12', (x) => { textBtn(x, '查看'); U.btn(x, '生成收付款凭证', 'file-plus', { h: 28, fs: 13 }); }] },
  ]);
}

// ———— 核对卡：库存算式 + 收付款核对（按公司账户一侧的人民币）+ 不生成凭证的单据；bad 为不相符状态
function reconCard(U, T, p, bad) {
  const { tx, box, card, icon, hr } = U;
  const rc = card(p, { width: 'fill_container', layout: 'vertical', gap: 16, padding: [20, 24] });
  const r1 = box(rc, { width: 'fill_container', layout: 'horizontal', gap: 10, alignItems: 'center' });
  const r1t = box(r1, { width: 120, layout: 'horizontal', gap: 6, alignItems: 'center' }); tx(r1t, '库存核对', { fontSize: 16, fontWeight: 600, fill: solid(T.ink) }); tx(r1t, 'CNY', { fontSize: 12, fill: solid(T.sub) });
  for (const [k, v, op] of [['期初', '54,289.88', '+'], ['库存商品净额', '2,800.00', '+'], ['不生成凭证的变动', '80.00', '='], ['期末', '57,169.88', '']]) {
    const g = box(r1, { layout: 'horizontal', gap: 6, alignItems: 'center' });
    tx(g, k, { fontSize: 13, fill: solid(T.sub) }); tx(g, v, { fontSize: 16, fontWeight: op ? 400 : 600, fontFamily: NUM, fill: solid(T.ink) });
    if (op) tx(r1, op, { fontSize: 16, fill: solid(T.faint) });
  }
  pill(U, T, r1, '相符', T.st.ok);
  hr(rc);
  const r2h = box(rc, { width: 'fill_container', layout: 'horizontal', gap: 6, alignItems: 'center' });
  tx(r2h, '收付款核对', { fontSize: 16, fontWeight: 600, fill: solid(T.ink) }); tx(r2h, 'CNY', { fontSize: 12, fill: solid(T.sub) }); icon(r2h, 'info', 14, T.faint);
  const cols = [{ t: '类别', w: 120 }, { t: '已生成凭证', w: 180, r: 1, num: 1 }, { t: '+ 不生成凭证', w: 180, r: 1, num: 1 }, { t: '= 当月单据合计', w: 180, r: 1, num: 1 }, { t: '', w: 'fill_container' }];
  const tot = (v) => (x) => tx(x, v, { fontSize: 14, fontWeight: 600, fontFamily: NUM, fill: solid(T.ink) });
  const ok = (x) => pill(U, T, x, '相符', T.st.ok);
  table(U, T, rc, cols, [
    { cells: ['收款', '70,858.00', '5,000.00', tot(bad ? '75,878.00' : '75,858.00'), bad ? (x) => pill(U, T, x, '差 20.00', T.st.err) : ok] },
    { cells: ['付款', '9,150.00', '0.00', tot('9,150.00'), ok] },
    { cells: ['结汇', '71,700.00', '0.00', tot('71,700.00'), ok] },
    { cells: ['客户退款', '334.50', '1,000.00', tot('1,334.50'), ok] },
  ]);
  if (bad) {
    const b = box(rc, { width: 'fill_container', layout: 'horizontal', gap: 8, alignItems: 'center', padding: [10, 14], cornerRadius: 8, fill: solid(T.st.err[1]) });
    icon(b, 'circle-alert', 16, T.st.err[0]);
    tx(b, '收款的凭证与单据差 20.00，导出前请核对；仍可导出，导出时会再确认', { fontSize: 13, fill: solid(T.ink), width: 'fill_container' }); U.textBtn(b, '查看收款凭证');
  }
  const nv = box(rc, { width: 'fill_container', layout: 'vertical', gap: 8, padding: [12, 16], cornerRadius: 8, fill: solid(T.tonal) });
  const nvh = box(nv, { width: 'fill_container', layout: 'horizontal', gap: 8, alignItems: 'center' });
  tx(nvh, '不生成凭证的单据 2 张', { fontSize: 14, fontWeight: 600, fill: solid(T.ink) }); tx(nvh, '需要会计在 T+ 里另行处理', { fontSize: 13, fill: solid(T.sub) });
  for (const [no, d, why, amt] of [['SK20261028004', '11-02', '历史迁移', 'USD 704.23 · CNY 5,000.00'], ['TK20261102001', '11-02', '缺少退款账户', 'USD 140.00 · CNY 1,000.00']]) {
    const r = box(nv, { width: 'fill_container', layout: 'horizontal', gap: 16, alignItems: 'center' });
    const l = box(r, { width: 130, layout: 'horizontal' }); link(U, T, l, no);
    tx(r, d, { fontSize: 13, fontFamily: NUM, fill: solid(T.sub), width: 44 });
    const w = box(r, { width: 'fill_container', layout: 'horizontal' }); tx(w, why, { fontSize: 13, fill: solid(T.body) });
    tx(r, amt, { fontSize: 13, fontFamily: NUM, fill: solid(T.ink), width: 240, textGrowth: 'fixed-width', textAlign: 'right' });
  }
  return rc;
}

// ———— V7 月份详情：部分导出、缺科目提示在页头下、收付款核对、外币分录
function monthDetail(T, name) {
  const { main } = fshell(T, 1440, 2030, name, [['工作台', 0], ['业务凭证', 0], ['2026-11 业务凭证', 1]], '业务凭证');
  const U = more(T); const { tx, box, card, icon, textBtn, primaryBtn } = U;
  const head = box(main, { width: 'fill_container', layout: 'horizontal', alignItems: 'center', gap: 10 });
  const hl = box(head, { width: 'fill_container', layout: 'vertical', gap: 4 });
  const t1 = box(hl, { layout: 'horizontal', gap: 8, alignItems: 'center' });
  tx(t1, '2026-11 业务凭证', { fontSize: 20, fontWeight: 600, fill: solid(T.ink) }); pill(U, T, t1, '部分导出', T.st.info);
  tx(hl, '11-30 结账时生成库存凭证 · 12-04 补生成收付款凭证 · 9 张凭证，7 张未导出', { fontSize: 13, fill: solid(T.sub) });
  textBtn(head, '科目设置', 'settings'); primaryBtn(head, '导出 T+', 'download');

  // 缺科目提示：紧跟页头，导出前就看得到
  const al = box(main, { width: 'fill_container', layout: 'horizontal', gap: 10, alignItems: 'center', padding: [10, 16], cornerRadius: 8, fill: solid(T.st.warn[1]) });
  icon(al, 'triangle-alert', 16, T.st.warn[0]);
  tx(al, '公司账户「法人 · 招商银行 ****1234」还没有设置科目，设置后才能导出', { fontSize: 14, fill: solid(T.ink), width: 'fill_container' });
  textBtn(al, '去设置');

  reconCard(U, T, main, false);

  const lc = card(main, { width: 'fill_container', layout: 'vertical', gap: 14, padding: [20, 20] });
  const seg = box(lc, { layout: 'horizontal', padding: [3, 3], cornerRadius: 8, fill: solid(T.key === 'light' ? '#EDEFF2' : '#262626') });
  for (const [t, n, on] of [['全部', 9, 1], ['采购入库', 1], ['销售成本结转', 1], ['其他出库', 0], ['成本调整', 0], ['收款', 3], ['付款', 2], ['结汇', 1], ['客户退款', 1]]) {
    const it = box(seg, { layout: 'horizontal', gap: 4, alignItems: 'center', height: 30, padding: [0, 12], cornerRadius: 6, fill: solid(on ? T.card : (T.key === 'light' ? '#EDEFF2' : '#262626')), effects: on && T.key === 'light' ? SH : [] });
    tx(it, t, { fontSize: 13, fontWeight: on ? 600 : 400, fill: solid(on ? T.ink : T.sub) }); tx(it, String(n), { fontSize: 12, fontFamily: NUM, fill: solid(T.faint) });
  }
  const vcols = [{ t: '日期', w: 100 }, { t: '类别', w: 110 }, { t: '摘要', w: 'fill_container' }, { t: '借方合计 CNY', w: 130, r: 1, num: 1 }, { t: '导出', w: 80 }, { t: '', w: 20 }];
  const sum = (parts) => (x) => { tx(x, parts[0], { fontSize: 14, fill: solid(parts[3] ? T.st.err[0] : T.ink) }); link(U, T, x, parts[1]); if (parts[2]) tx(x, parts[2], { fontSize: 14, fill: solid(T.ink) }); };
  const ex = (on) => (x) => pill(U, T, x, on ? '已导出' : '未导出', on ? T.st.ok : T.st.warn);
  const chev = (open) => (x) => icon(x, open ? 'chevron-down' : 'chevron-right', 16, T.sub, false);
  // 展开的分录：外币行在金额下方写「原币 × 汇率」
  const entries = (rows) => (t) => {
    const w = box(t, { width: 'fill_container', layout: 'vertical', padding: [0, 16, 14, 128] });
    const e = box(w, { width: 'fill_container', layout: 'vertical', cornerRadius: 8, clipContent: true, fill: solid(T.tonal) });
    const ec = [['业务项', 150], ['T+ 科目', 190], ['往来单位', 'fill_container'], ['借方', 170], ['贷方', 170]];
    const h = box(e, { width: 'fill_container', height: 38, layout: 'horizontal', alignItems: 'center', padding: [0, 14], gap: 12 });
    ec.forEach(([n, wd], i) => tx(h, n, Object.assign({ fontSize: 12, fill: solid(T.sub), width: wd, textAlign: i >= 3 ? 'right' : 'left' }, i >= 3 ? { textGrowth: 'fixed-width' } : {})));
    let dr = 0; let cr = 0;
    for (const r of rows) {
      U.hr(e);
      const row = box(e, { width: 'fill_container', layout: 'horizontal', alignItems: 'center', padding: [9, 14], gap: 12 });
      tx(row, r[0], { fontSize: 13, fill: solid(T.ink), width: 150 });
      const ac = box(row, { width: 190, layout: 'horizontal', gap: 6, alignItems: 'center' });
      if (r[1]) { tx(ac, r[1][0], { fontSize: 13, fontFamily: MONO, fill: solid(T.ink) }); tx(ac, r[1][1], { fontSize: 13, fill: solid(T.body) }); }
      else U.label(ac, '未设置科目', T.st.warn, 'circle-alert');
      const pc = box(row, { width: 'fill_container', layout: 'horizontal' });
      tx(pc, r[2] || '—', { fontSize: 13, fill: solid(r[2] ? T.body : T.faint) });
      for (const side of [3, 4]) {
        const cell = box(row, { width: 170, layout: 'vertical', gap: 2 });
        const v = r[side];
        if (v == null) continue;
        tx(cell, fmt(v), { fontSize: 13, fontFamily: NUM, fill: solid(v < 0 ? T.st.err[0] : T.ink), width: 'fill_container', textGrowth: 'fixed-width', textAlign: 'right' });
        if (r[5] && r[5][0] === side) tx(cell, r[5][1], { fontSize: 12, fontFamily: NUM, fill: solid(T.sub), width: 'fill_container', textGrowth: 'fixed-width', textAlign: 'right' });
        if (side === 3) dr += v; else cr += v;
      }
    }
    U.hr(e);
    const f = box(e, { width: 'fill_container', layout: 'horizontal', alignItems: 'center', padding: [9, 14], gap: 12 });
    tx(f, '合计', { fontSize: 13, fontWeight: 600, fill: solid(T.ink), width: 'fill_container' });
    tx(f, fmt(dr), { fontSize: 13, fontWeight: 600, fontFamily: NUM, fill: solid(T.ink), width: 170, textGrowth: 'fixed-width', textAlign: 'right' });
    tx(f, fmt(cr), { fontSize: 13, fontWeight: 600, fontFamily: NUM, fill: solid(T.ink), width: 170, textGrowth: 'fixed-width', textAlign: 'right' });
  };
  const cat2 = (c) => (x) => pill(U, T, x, c, catTone(T, c));
  table(U, T, lc, vcols, [
    { cells: ['2026-11-03', cat2('收款'), sum(['收款 ', 'SK20261103001', ' ACME LTD']), '71,000.00', ex(0), chev(1)],
      after: entries([
        ['银行存款', ['100202', '银行存款-招行美元'], '招商银行 USD ****8801', 70858, null, [3, 'USD 9,980.00 × 7.100000']],
        ['财务费用 · 手续费', ['660302', '财务费用-手续费'], null, 142, null, [3, 'USD 20.00 × 7.100000']],
        ['应收账款', ['1122', '应收账款'], 'ACME LTD', null, 71000],
      ]) },
    { cells: ['2026-11-05', cat2('采购入库'), sum(['采购入库 ', 'RC20261105001', ' 深圳华强电子']), '12,600.00', ex(1), chev(0)] },
    { cells: ['2026-11-08', cat2('付款'), sum(['付款 ', 'PY20261108001', ' 深圳华强电子']), '7,150.00', ex(0), chev(0)] },
    { cells: ['2026-11-12', cat2('付款'), sum(['付款 ', 'PY20261112002', ' 东莞精工电气']), '2,000.00', ex(0), chev(1)],
      after: entries([
        ['应付账款', ['2202', '应付账款'], '东莞精工电气', 2000, null],
        ['银行存款', null, '法人 · 招商银行 ****1234', null, 2000],
      ]) },
    { cells: ['2026-11-18', cat2('结汇'), sum(['结汇 ', 'FX20261118001', ' USD 10,000.00']), '70,800.00', ex(0), chev(1)],
      after: entries([
        ['银行存款', ['100201', '银行存款-招行人民币'], '招商银行 CNY ****6620', 71700, null],
        ['财务费用 · 手续费', ['660302', '财务费用-手续费'], null, 50, null],
        ['财务费用 · 汇兑损益', ['660303', '财务费用-汇兑损益'], null, -950, null, [3, '收益']],
        ['银行存款', ['100202', '银行存款-招行美元'], '招商银行 USD ****8801', null, 70800, [4, 'USD 10,000.00 × 7.080000 账面']],
      ]) },
    { cells: ['2026-11-20', cat2('客户退款'), sum(['客户退款 ', 'TK20261120001', ' ACME LTD']), '334.50', ex(0), chev(0)] },
    { cells: ['2026-11-21', cat2('收款'), sum(['收款 ', 'SK20261121002', ' Nordic Automation AB']), '3,550.00', ex(0), chev(0)] },
    { cells: ['2026-11-22', cat2('销售成本结转'), sum(['出运结转成本 ', 'SH20261122001']), '9,800.00', ex(1), chev(0)] },
    { cells: ['2026-11-26', cat2('收款'), sum(['作废收款 ', 'SK20261121002', ' Nordic Automation AB', 1]), '−3,550.00', ex(0), chev(0)] },
  ]);
}

// ———— V7b 核对不相符
function reconBad(T, name) {
  const U = more(T);
  const root = I(null, { type: 'frame', name, width: 1180, height: 620, layout: 'vertical', padding: [16, 16], fill: solid(T.page) });
  reconCard(U, T, root, true);
}

// ———— 科目设置抽屉：四个页签
function drawerFrame(T, name, tab, body, counts) {
  const U = more(T); const { tx, box, icon, btn, primaryBtn } = U;
  const root = I(null, { type: 'frame', name, width: 560, height: 980, layout: 'vertical', fill: solid(T.card) });
  const h = box(root, { width: 'fill_container', height: 60, layout: 'horizontal', alignItems: 'center', gap: 10, padding: [0, 24] });
  icon(h, 'x', 18, T.sub, false); tx(h, '科目设置', { fontSize: 16, fontWeight: 600, fill: solid(T.ink) });
  U.hr(root);
  const b = box(root, { width: 'fill_container', height: 'fill_container', layout: 'vertical', gap: 14, padding: [8, 24, 16, 24], clipContent: true });
  const tabs = box(b, { width: 'fill_container', layout: 'horizontal', gap: 24 });
  for (const t of ['业务科目', '公司账户', '供应商往来单位', '客户往来单位']) {
    const it = box(tabs, { layout: 'vertical', gap: 8 });
    const tl = box(it, { layout: 'horizontal', gap: 6, alignItems: 'center' });
    tx(tl, t, { fontSize: 14, fontWeight: t === tab ? 600 : 400, fill: solid(t === tab ? P : T.body) });
    if (counts && counts[t]) U.label(tl, String(counts[t]), T.st.warn);
    I(it, { type: 'frame', width: 'fill_container', height: 2, fill: solid(t === tab ? P : T.card) });
  }
  body(U, b);
  U.hr(root);
  const f = box(root, { width: 'fill_container', layout: 'horizontal', justifyContent: 'end', gap: 8, padding: [12, 24] });
  btn(f, '取消'); primaryBtn(f, '保存');
}
const inp = (U, T, p, w, v, o) => { o = o || {}; const f = U.box(p, { width: w, height: 32, layout: 'horizontal', alignItems: 'center', padding: [0, 10], cornerRadius: 6, stroke: { thickness: 1, fill: solid(o.warn ? T.st.warn[0] : T.field) } }); U.tx(f, v, { fontSize: 13, fontFamily: o.mono ? MONO : CN, fill: solid(o.ph ? T.faint : T.ink), width: 'fill_container' }); return f; };

function drawerItems(T, name) {
  drawerFrame(T, name, '业务科目', (U, b) => {
    const { tx, box } = U;
    tx(b, '填写 T+ 里的科目编码与名称，导出时按这里的设置取科目', { fontSize: 13, fill: solid(T.sub) });
    const grp = (title, rows, extra) => {
      const g = box(b, { width: 'fill_container', layout: 'vertical', gap: 8, padding: [4, 0, 8, 0] });
      tx(g, title, { fontSize: 14, fontWeight: 600, fill: solid(T.ink) });
      for (const [n, c, nm, isNew] of rows) {
        const r = box(g, { width: 'fill_container', layout: 'horizontal', gap: 8, alignItems: 'center' });
        const l = box(r, { width: 'fill_container', layout: 'horizontal', gap: 6, alignItems: 'center' });
        tx(l, n, { fontSize: 14, fill: solid(T.ink) });
        inp(U, T, r, 120, c, { mono: 1 }); inp(U, T, r, 180, nm);
      }
      if (extra) extra(g);
    };
    grp('库存与成本', [['库存商品', '1405', '库存商品'], ['主营业务成本', '6401', '主营业务成本'], ['应付账款', '2202', '应付账款'], ['退货入库', '6401', '主营业务成本']]);
    U.hr(b);
    grp('收付款', [['应收账款', '1122', '应收账款', 1], ['其他应付款 · 员工', '2241', '其他应付款', 1], ['财务费用 · 手续费', '660302', '财务费用-手续费', 1], ['财务费用 · 汇兑损益', '660303', '财务费用-汇兑损益', 1]], (g) => { const r = box(g, { width: 'fill_container', height: 32, layout: 'horizontal', gap: 8, alignItems: 'center' }); tx(r, '银行存款', { fontSize: 14, fill: solid(T.ink), width: 'fill_container' }); U.textBtn(r, '按公司账户设置', 'chevron-right'); });
    U.hr(b);
    grp('其他出库', [['报废', '6711', '营业外支出'], ['转样品', '660105', '销售费用-样品费'], ['货代丢失', '1221', '其他应收款'], ['货损', '6711', '营业外支出']]);
  }, { 公司账户: 1 });
}

function drawerBanks(T, name) {
  drawerFrame(T, name, '公司账户', (U, b) => {
    const { tx, box } = U;
    tx(b, '每个公司账户对应一个 T+ 科目，收付款凭证按账户取科目', { fontSize: 13, fill: solid(T.sub) });
    const rows = [['招商银行 USD', '对公', 'USD', '****8801', '100202', '银行存款-招行美元'], ['招商银行 CNY', '对公', 'CNY', '****6620', '100201', '银行存款-招行人民币'], ['阿里信保 USD', '对公', 'USD', '****0032', '100203', '银行存款-信保美元'], ['法人 · 招商银行', '对私', 'CNY', '****1234', '', ''], ['法人 · 支付宝', '对私', 'CNY', 'li***@163.com', '122101', '其他应收款-法人'], ['法人 · 微信', '对私', 'CNY', 'wxid_***9k', '122101', '其他应收款-法人']];
    const list = box(b, { width: 'fill_container', layout: 'vertical' });
    rows.forEach((r, i) => {
      U.hr(list);
      const row = box(list, { width: 'fill_container', layout: 'horizontal', gap: 8, alignItems: 'center', padding: [10, 0] });
      const l = box(row, { width: 'fill_container', layout: 'vertical', gap: 3 });
      const t = box(l, { layout: 'horizontal', gap: 6, alignItems: 'center' });
      tx(t, r[0], { fontSize: 14, fill: solid(T.ink) }); U.label(t, r[1], ATTR[T.key][r[1] === '对公' ? 'blue' : 'purple']); if (!r[4]) U.label(t, '未设置', T.st.warn, 'circle-alert');
      tx(l, r[2] + ' · ' + r[3], { fontSize: 12, fontFamily: NUM, fill: solid(T.sub) });
      inp(U, T, row, 100, r[4] || '科目编码', { mono: 1, ph: !r[4] }); inp(U, T, row, 150, r[5] || '科目名称', { ph: !r[5] });
    });
  }, { 公司账户: 1 });
}

function drawerCustomers(T, name) {
  drawerFrame(T, name, '客户往来单位', (U, b) => {
    const { tx, box } = U;
    tx(b, '只列出凭证里出现过的客户', { fontSize: 13, fill: solid(T.sub) });
    U.field(b, 'fill_container', '', '搜索客户', { search: 1, ph: 1 });
    const cols = [{ t: '客户', w: 'fill_container' }, { t: 'ERP 编码', w: 100 }, { t: 'T+ 往来单位编码', w: 150 }];
    table(U, T, b, cols, [
      { cells: ['ACME LTD', 'CUS00031', (x) => inp(U, T, x, 150, '0201', { mono: 1 })] },
      { cells: ['Nordic Automation AB', 'CUS00047', (x) => inp(U, T, x, 150, '0202', { mono: 1 })] },
      { cells: ['Tecnomatic S.A.', 'CUS00112', (x) => inp(U, T, x, 150, '不填则用 ERP 编码', { ph: 1 })] },
      { cells: ['Al Faris Trading', 'CUS00128', (x) => inp(U, T, x, 150, '不填则用 ERP 编码', { ph: 1 })] },
    ], { h: 48 });
  }, { 公司账户: 1 });
}

// ———— 导出确认：只导出未导出（默认）/ 全部重新导出
function exportModal(T, name) {
  const U = more(T); const { tx, box, icon, btn, primaryBtn } = U;
  const root = I(null, { type: 'frame', name, width: 680, height: 470, layout: 'vertical', justifyContent: 'center', alignItems: 'center', fill: solid(SCRIM[T.key]) });
  const { b, f } = U.modal(root, '导出 2026-11 业务凭证', 560);
  const opt = (on, title, sub, warn) => {
    const o = box(b, { width: 'fill_container', layout: 'horizontal', gap: 10, alignItems: 'start', padding: [12, 14], cornerRadius: 12, fill: solid(on ? T.soft : T.tonal), stroke: { thickness: on ? 1.5 : 1, fill: solid(on ? P : T.line) } });
    const rd = box(o, { width: 16, height: 16, cornerRadius: 8, layout: 'horizontal', justifyContent: 'center', alignItems: 'center', stroke: { thickness: on ? 5 : 1, fill: solid(on ? P : T.field) }, fill: solid(T.card) });
    const c = box(o, { width: 'fill_container', layout: 'vertical', gap: 3 });
    tx(c, title, { fontSize: 14, fontWeight: 600, fill: solid(T.ink) });
    const sr = box(c, { width: 'fill_container', layout: 'horizontal', gap: 6, alignItems: 'start' });
    if (warn) icon(sr, 'triangle-alert', 14, T.st.warn[0]);
    tx(sr, sub, { fontSize: 13, fill: solid(warn ? T.body : T.sub), width: 'fill_container', textGrowth: 'fixed-width', lineHeight: 1.5 });
    return rd;
  };
  opt(1, '只导出还没导出的凭证 · 7 张', '收款 3、付款 2、结汇 1、客户退款 1，都是 12-04 补生成的收付款凭证');
  opt(0, '全部重新导出 · 9 张', '其中 2 张已在 12-01 由 林熙 导出，重复导入会在 T+ 里重复记账', 1);
  box(f, { width: 'fill_container' }); btn(f, '取消'); primaryBtn(f, '导出', 'download');
}

// ———— V9b 导出被拦：缺科目，逐项给去设置
function exportBlocked(T, name) {
  const U = more(T); const { tx, box, icon, btn } = U;
  const root = I(null, { type: 'frame', name, width: 680, height: 400, layout: 'vertical', justifyContent: 'center', alignItems: 'center', fill: solid(SCRIM[T.key]) });
  const { b, f } = U.modal(root, '还不能导出 2026-11', 560);
  tx(b, '这些科目设置好后才能导出：', { fontSize: 14, fill: solid(T.body) });
  const l = box(b, { width: 'fill_container', layout: 'vertical', padding: [4, 14], cornerRadius: 8, fill: solid(T.tonal) });
  [['公司账户', '法人 · 招商银行 ****1234', '1 张付款凭证用到']].forEach(([k, v, n], i) => {
    if (i) U.hr(l);
    const r = box(l, { width: 'fill_container', height: 48, layout: 'horizontal', gap: 10, alignItems: 'center' });
    icon(r, 'circle-alert', 16, T.st.warn[0]);
    const c = box(r, { width: 'fill_container', layout: 'vertical', gap: 2 });
    tx(c, k + ' · ' + v, { fontSize: 14, fill: solid(T.ink) }); tx(c, n, { fontSize: 12, fill: solid(T.sub) });
    U.textBtn(r, '去设置');
  });
  box(f, { width: 'fill_container' }); btn(f, '关闭');
}

// ———— 退款弹窗：去向下面加退款账户
function refundModal(T, name) {
  const U = more(T); const { tx, box, icon, btn, primaryBtn } = U;
  const root = I(null, { type: 'frame', name, width: 860, height: 760, layout: 'vertical', justifyContent: 'center', alignItems: 'center', fill: solid(SCRIM[T.key]) });
  const { b, f } = U.modal(root, '退款 · SO2026101000664', 720);
  tx(b, 'SO2026101000664 · 已到账 USD 306.20 · 已退 USD 0.00 · 最多还能退 USD 306.20', { fontSize: 12, fill: solid(T.sub) });
  const lab = (p, t, req) => { const l = box(p, { layout: 'horizontal', gap: 2 }); if (req) tx(l, '*', { fontSize: 13, fill: solid(T.st.err[0]) }); tx(l, t, { fontSize: 13, fill: solid(T.sub) }); };
  const grid = box(b, { width: 'fill_container', layout: 'horizontal', gap: 12 });
  for (const [l, v] of [['退款日期', '2026-12-04'], ['原因', '质量问题'], ['退款金额', 'USD  50.00'], ['实际退出人民币', 'CNY  334.50']]) {
    const c = box(grid, { width: 'fill_container', layout: 'vertical', gap: 6 }); lab(c, l, 1); U.field(c, 'fill_container', '', v, { sel: l === '原因' });
  }
  const m = box(b, { width: 'fill_container', layout: 'vertical', gap: 6 }); lab(m, '去向', 1);
  const ms = box(m, { width: 'fill_container', layout: 'horizontal', gap: 10 });
  for (const [t, s, on] of [['原路退回平台', '退回客户付款的平台'], ['银行汇款', '填实际退出的人民币和回单', 1], ['转客户余额', '不退现金，留作下一单抵扣']]) {
    const o = box(ms, { width: 'fill_container', layout: 'vertical', gap: 2, padding: [10, 12], cornerRadius: 12, fill: solid(on ? T.soft : T.tonal), stroke: { thickness: on ? 1.5 : 1, fill: solid(on ? P : T.line) } });
    tx(o, t, { fontSize: 14, fontWeight: 600, fill: solid(T.ink) }); tx(o, s, { fontSize: 12, fill: solid(T.sub) });
  }
  // 新增：退款账户
  const a = box(b, { width: 'fill_container', layout: 'vertical', gap: 6 });
  const al = box(a, { layout: 'horizontal', gap: 6, alignItems: 'center' }); lab(al, '退款账户', 1);
  const sel = box(a, { width: 'fill_container', height: 40, layout: 'horizontal', gap: 8, alignItems: 'center', padding: [0, 12], cornerRadius: 8, stroke: { thickness: 1, fill: solid(T.field) } });
  tx(sel, '招商银行 USD ****8801', { fontSize: 14, fill: solid(T.ink) }); U.label(sel, '对公', ATTR[T.key].blue); box(sel, { width: 'fill_container' }); icon(sel, 'chevron-down', 18, T.sub);
  const v = box(b, { width: 'fill_container', layout: 'vertical', gap: 6 }); lab(v, '凭证', 1);
  const up = box(v, { width: 'fill_container', height: 56, layout: 'horizontal', gap: 8, alignItems: 'center', justifyContent: 'center', cornerRadius: 8, stroke: { thickness: 1, fill: solid(T.field), dashPattern: [4, 3] } });
  icon(up, 'upload', 16, T.sub); tx(up, '上传银行回单（图片或 PDF）', { fontSize: 13, fill: solid(T.sub) });
  U.field(b, 'fill_container', '', '说明（选填）', { ph: 1 });
  box(f, { width: 'fill_container' }); btn(f, '取消'); primaryBtn(f, '退款');
}

monthList(LIGHT, 'V6 业务凭证-月份列表-浅色-1440');
monthDetail(LIGHT, 'V7 月份详情-收付款凭证-浅色-1440');
monthDetail(DARK, 'V7d月份详情-收付款凭证-深色-1440');
reconBad(LIGHT, 'V7b核对不相符-浅色');
drawerItems(LIGHT, 'V8 科目设置-业务科目-浅色');
drawerBanks(LIGHT, 'V8b科目设置-公司账户-浅色');
drawerCustomers(LIGHT, 'V8c科目设置-客户往来单位-浅色');
exportModal(LIGHT, 'V9 导出确认-浅色');
exportBlocked(LIGHT, 'V9b导出被拦-缺科目-浅色');
refundModal(LIGHT, 'V10退款-退款账户-浅色');
