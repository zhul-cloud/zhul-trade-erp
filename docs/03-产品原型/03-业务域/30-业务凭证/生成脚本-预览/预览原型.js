// 未结账月份预览原型（变更 finance-voucher-preview）。build.py 把 ../生成脚本-收付款 的 _kit.js、凭证原型.js（去掉末尾出图调用）与本文件拼起来。

// ———— V11 月份列表：未结账月份排最前；「导出状态」列改名「状态」，未结账月份显示问题数
function previewList(T, name) {
  const { main } = fshell(T, 1440, 760, name, [['工作台', 0], ['业务凭证', 1]], '业务凭证');
  const U = more(T); const { tx, box, card, textBtn } = U;
  const head = box(main, { width: 'fill_container', layout: 'horizontal', alignItems: 'center' });
  tx(head, '业务凭证', { fontSize: 20, fontWeight: 600, fill: solid(T.ink) }); box(head, { width: 'fill_container' }); textBtn(head, '科目设置', 'settings');
  const c = card(main, { width: 'fill_container', layout: 'vertical', gap: 12, padding: [16, 16] });
  tx(c, '共 4 条', { fontSize: 13, fill: solid(T.sub) });
  const cols = [{ t: '月份', w: 150 }, { t: '凭证', w: 70, r: 1, num: 1 }, { t: '借方合计 CNY', w: 130, r: 1, num: 1 }, { t: '库存核对', w: 90 }, { t: '收付款核对', w: 100 }, { t: '状态', w: 110 }, { t: '导出人', w: 70 }, { t: '导出时间', w: 120 }, { t: '操作', w: 'fill_container' }];
  const ok = (x) => pill(U, T, x, '相符', T.st.ok);
  const dash = (x) => tx(x, '—', { fontSize: 14, fill: solid(T.faint) });
  const mon = (m, open) => (x) => { tx(x, m, { fontSize: 14, fontFamily: NUM, fill: solid(T.ink) }); if (open) pill(U, T, x, '未结账', T.st.neu); };
  table(U, T, c, cols, [
    { cells: [mon('2026-12', 1), '14', '212,906.40', dash, dash, (x) => pill(U, T, x, '3 个问题', T.st.warn), '—', '—', (x) => textBtn(x, '预览')] },
    { cells: [mon('2026-11'), '18', '386,420.50', ok, ok, (x) => pill(U, T, x, '未导出', T.st.warn), '—', '—', (x) => textBtn(x, '查看')] },
    { cells: [mon('2026-10'), '9', '173,684.50', ok, ok, (x) => pill(U, T, x, '部分导出', T.st.info), '林熙', '11-01 10:20', (x) => textBtn(x, '查看')] },
    { cells: [mon('2026-09'), '9', '48,310.00', ok, ok, (x) => pill(U, T, x, '已导出', T.st.ok), '林熙', '10-03 09:12', (x) => textBtn(x, '查看')] },
  ]);
}

// ———— 预览页
function previewDetail(T, name, clean) {
  const { main } = fshell(T, 1440, clean ? 1180 : 1500, name, [['工作台', 0], ['业务凭证', 0], ['2026-12 业务凭证', 1]], '业务凭证');
  const U = more(T); const { tx, box, card, icon, textBtn, hr } = U;
  const head = box(main, { width: 'fill_container', layout: 'horizontal', alignItems: 'center', gap: 10 });
  const hl = box(head, { width: 'fill_container', layout: 'vertical', gap: 4 });
  const t1 = box(hl, { layout: 'horizontal', gap: 8, alignItems: 'center' });
  tx(t1, '2026-12 业务凭证', { fontSize: 20, fontWeight: 600, fill: solid(T.ink) }); pill(U, T, t1, '未结账 · 预览', T.st.neu);
  tx(hl, '按当前单据实时计算，结账时正式生成 · 14 张凭证 · 12-04 15:32 更新', { fontSize: 13, fill: solid(T.sub) });
  textBtn(head, '科目设置', 'settings'); U.btn(head, '刷新', 'refresh-cw');

  // 问题卡
  if (clean) {
    const ok = box(main, { width: 'fill_container', layout: 'horizontal', gap: 10, alignItems: 'center', padding: [12, 16], cornerRadius: 8, fill: solid(T.st.ok[1]) });
    icon(ok, 'circle-check', 16, T.st.ok[0]);
    tx(ok, '没有要处理的问题，可以结账', { fontSize: 14, fill: solid(T.ink), width: 'fill_container' });
    textBtn(ok, '去库存月结');
  } else {
    const ic = card(main, { width: 'fill_container', layout: 'vertical', gap: 4, padding: [18, 24] });
    const h = box(ic, { width: 'fill_container', layout: 'horizontal', gap: 8, alignItems: 'center', padding: [0, 0, 6, 0] });
    tx(h, '结账前要处理的问题', { fontSize: 16, fontWeight: 600, fill: solid(T.ink) }); pill(U, T, h, '3', T.st.warn);
    const rows = [
      ['公司账户「法人 · 招商银行 ****1234」没有设置 T+ 科目', '涉及 2 张收款凭证', '去设置', null],
      ['业务项「财务费用 · 汇兑损益」没有设置 T+ 科目', '涉及 1 张结汇凭证', '去设置', null],
      [null, '12-03 · USD 140.00 · CNY 1,000.00', '打开退款单', 'TK20261203001'],
    ];
    rows.forEach((r, i) => {
      if (i) hr(ic);
      const row = box(ic, { width: 'fill_container', height: 56, layout: 'horizontal', gap: 12, alignItems: 'center' });
      icon(row, 'circle-alert', 16, T.st.warn[0]);
      const cc = box(row, { width: 'fill_container', layout: 'vertical', gap: 2 });
      if (r[3]) { const l = box(cc, { layout: 'horizontal', gap: 6, alignItems: 'center' }); tx(l, '客户退款', { fontSize: 14, fill: solid(T.ink) }); link(U, T, l, r[3]); tx(l, '没有选退款账户，结账时不会生成凭证', { fontSize: 14, fill: solid(T.ink) }); }
      else tx(cc, r[0], { fontSize: 14, fill: solid(T.ink) });
      tx(cc, r[1], { fontSize: 12, fontFamily: r[3] ? NUM : CN, fill: solid(T.sub) });
      if (r[2]) textBtn(row, r[2]);
    });
  }

  // 核对：与已结账月份一致
  const rc = card(main, { width: 'fill_container', layout: 'vertical', gap: 16, padding: [20, 24] });
  const r1 = box(rc, { width: 'fill_container', layout: 'horizontal', gap: 10, alignItems: 'center' });
  const r1t = box(r1, { width: 120, layout: 'horizontal', gap: 6, alignItems: 'center' }); tx(r1t, '库存核对', { fontSize: 16, fontWeight: 600, fill: solid(T.ink) }); tx(r1t, 'CNY', { fontSize: 12, fill: solid(T.sub) });
  for (const [k, v, op] of [['期初', '57,169.88', '+'], ['库存商品净额', '−12,406.40', '+'], ['不生成凭证的变动', '0.00', '='], ['期末', '44,763.48', '']]) {
    const g = box(r1, { layout: 'horizontal', gap: 6, alignItems: 'center' });
    tx(g, k, { fontSize: 13, fill: solid(T.sub) }); tx(g, v, { fontSize: 16, fontWeight: op ? 400 : 600, fontFamily: NUM, fill: solid(T.ink) });
    if (op) tx(r1, op, { fontSize: 16, fill: solid(T.faint) });
  }
  pill(U, T, r1, '相符', T.st.ok);
  hr(rc);
  const r2h = box(rc, { width: 'fill_container', layout: 'horizontal', gap: 6, alignItems: 'center' });
  tx(r2h, '收付款核对', { fontSize: 16, fontWeight: 600, fill: solid(T.ink) }); tx(r2h, 'CNY', { fontSize: 12, fill: solid(T.sub) }); icon(r2h, 'info', 14, T.faint);
  const cols = [{ t: '类别', w: 120 }, { t: '凭证', w: 180, r: 1, num: 1 }, { t: '+ 不生成凭证', w: 180, r: 1, num: 1 }, { t: '= 当月单据合计', w: 180, r: 1, num: 1 }, { t: '', w: 'fill_container' }];
  const tot = (v) => (x) => tx(x, v, { fontSize: 14, fontWeight: 600, fontFamily: NUM, fill: solid(T.ink) });
  const ok = (x) => pill(U, T, x, '相符', T.st.ok);
  table(U, T, rc, cols, [
    { cells: ['收款', '142,000.00', '0.00', tot('142,000.00'), ok] },
    { cells: ['付款', '36,800.00', '0.00', tot('36,800.00'), ok] },
    { cells: ['结汇', '21,300.00', '0.00', tot('21,300.00'), ok] },
    { cells: ['客户退款', '0.00', clean ? '0.00' : '1,000.00', tot(clean ? '0.00' : '1,000.00'), ok] },
  ]);

  // 凭证列表：与已结账月份一致，没有「导出」列
  const lc = card(main, { width: 'fill_container', layout: 'vertical', gap: 14, padding: [20, 20] });
  const seg = box(lc, { layout: 'horizontal', padding: [3, 3], cornerRadius: 8, fill: solid(T.key === 'light' ? '#EDEFF2' : '#262626') });
  for (const [t, n, on] of [['全部', 14, 1], ['采购入库', 4], ['销售成本结转', 3], ['其他出库', 0], ['成本调整', 1], ['收款', 3], ['付款', 2], ['结汇', 1], ['客户退款', 0]]) {
    const it = box(seg, { layout: 'horizontal', gap: 4, alignItems: 'center', height: 30, padding: [0, 12], cornerRadius: 6, fill: solid(on ? T.card : (T.key === 'light' ? '#EDEFF2' : '#262626')), effects: on && T.key === 'light' ? SH : [] });
    tx(it, t, { fontSize: 13, fontWeight: on ? 600 : 400, fill: solid(on ? T.ink : T.sub) }); tx(it, String(n), { fontSize: 12, fontFamily: NUM, fill: solid(T.faint) });
  }
  const vcols = [{ t: '日期', w: 100 }, { t: '类别', w: 110 }, { t: '摘要', w: 'fill_container' }, { t: '借方合计 CNY', w: 130, r: 1, num: 1 }, { t: '', w: 20 }];
  const sum = (a, no, p) => (x) => { tx(x, a, { fontSize: 14, fill: solid(T.ink) }); link(U, T, x, no); if (p) tx(x, p, { fontSize: 14, fill: solid(T.ink) }); };
  const chev = (open) => (x) => icon(x, open ? 'chevron-down' : 'chevron-right', 16, T.sub, false);
  const cat2 = (c) => (x) => pill(U, T, x, c, catTone(T, c));
  const entries = (rows) => (t) => {
    const w = box(t, { width: 'fill_container', layout: 'vertical', padding: [0, 16, 14, 128] });
    const e = box(w, { width: 'fill_container', layout: 'vertical', cornerRadius: 8, clipContent: true, fill: solid(T.tonal) });
    const ec = [['业务项', 130], ['T+ 科目', 240], ['往来单位', 'fill_container'], ['借方', 140], ['贷方', 160]];
    const h = box(e, { width: 'fill_container', height: 38, layout: 'horizontal', alignItems: 'center', padding: [0, 14], gap: 12 });
    ec.forEach(([n, wd], i) => tx(h, n, Object.assign({ fontSize: 12, fill: solid(T.sub), width: wd, textAlign: i >= 3 ? 'right' : 'left' }, i >= 3 ? { textGrowth: 'fixed-width' } : {})));
    for (const r of rows) {
      U.hr(e);
      const row = box(e, { width: 'fill_container', layout: 'horizontal', alignItems: 'center', padding: [9, 14], gap: 12 });
      tx(row, r[0], { fontSize: 13, fill: solid(T.ink), width: 130 });
      const ac = box(row, { width: 240, layout: 'horizontal', gap: 6, alignItems: 'center' });
      if (r[1]) { tx(ac, r[1][0], { fontSize: 13, fontFamily: MONO, fill: solid(T.ink) }); tx(ac, r[1][1], { fontSize: 13, fill: solid(T.body) }); }
      else U.label(ac, '未设置科目', T.st.warn, 'circle-alert');
      const pc = box(row, { width: 'fill_container', layout: 'horizontal' });
      tx(pc, r[2] || '—', { fontSize: 13, fill: solid(r[2] ? T.body : T.faint) });
      [[3, 140], [4, 160]].forEach(([s, wd]) => {
        const cell = box(row, { width: wd, layout: 'vertical', gap: 2 });
        if (r[s] == null) return;
        tx(cell, fmt(r[s]), { fontSize: 13, fontFamily: NUM, fill: solid(T.ink), width: 'fill_container', textGrowth: 'fixed-width', textAlign: 'right' });
        if (r[5] && r[5][0] === s) tx(cell, r[5][1], { fontSize: 12, fontFamily: NUM, fill: solid(T.sub), width: 'fill_container', textGrowth: 'fixed-width', textAlign: 'right' });
      });
    }
  };
  table(U, T, lc, vcols, [
    { cells: ['2026-12-02', cat2('收款'), sum('收款 ', 'SK20261202001', ' ACME LTD'), '71,000.00', chev(1)],
      after: entries([
        ['银行存款', clean ? ['100203', '银行存款-招行法人'] : null, '法人 · 招商银行 ****1234', 71000, null, [3, 'USD 10,000.00 × 7.100000']],
        ['应收账款', ['1122', '应收账款'], 'ACME LTD', null, 71000],
      ]) },
    { cells: ['2026-12-02', cat2('采购入库'), sum('采购入库 ', 'RK20261202003', ' 深圳汇川'), '18,600.00', chev(0)] },
    { cells: ['2026-12-03', cat2('销售成本结转'), sum('销售出库 ', 'CK20261203001', ''), '31,006.40', chev(0)] },
    { cells: ['2026-12-03', cat2('结汇'), sum('结汇 ', 'JH20261203001', ' USD 3,000.00'), '21,300.00', chev(0)] },
  ]);
}

previewList(LIGHT, 'V11 业务凭证-含未结账月份-浅色-1440');
previewDetail(LIGHT, 'V12 未结账预览-有问题-浅色-1440');
previewDetail(LIGHT, 'V12b未结账预览-没有问题-浅色-1440', true);
previewDetail(DARK, 'V12d未结账预览-有问题-深色-1440');
