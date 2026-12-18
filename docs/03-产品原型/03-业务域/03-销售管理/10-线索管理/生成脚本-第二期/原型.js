// 线索第二期原型（OpenSpec lead-intake-rules）：收件规则、中文总结、看中文、从线索加规则。
// build.py 把 30-业务凭证/生成脚本-收付款 的 _kit.js、凭证原型.js（去掉末尾出图调用）与本文件拼起来。
// 页面结构照 pages/crm/lead（detail、MailCard、MailboxDrawer、ReceiveRules、IgnoreModal）与第一期原型 C4、P1、S1。

const LINKC = (T) => (T.key === 'light' ? '#0C53B7' : '#76B0F8');
const lab = (U, T, p, t, req) => { const l = U.box(p, { layout: 'horizontal', gap: 4 }); if (req) U.tx(l, '*', { fontSize: 13, fill: solid(T.st.err[0]) }); U.tx(l, t, { fontSize: 13, fill: solid(T.sub) }); return l; };
const fieldCol = (U, T, p, w, l, req) => { const c = U.box(p, { width: w || 'fill_container', layout: 'vertical', gap: 6 }); lab(U, T, c, l, req); return c; };
const sel = (U, T, p, v, o) => { o = o || {}; const s = U.box(p, { width: 'fill_container', height: 40, layout: 'horizontal', gap: 8, alignItems: 'center', padding: [0, 12], cornerRadius: 8, stroke: { thickness: o.focus ? 1.5 : 1, fill: solid(o.focus ? P : T.field) } }); if (o.ic) U.icon(s, o.ic, 16, T.sub); U.tx(s, v, { fontSize: 14, fontFamily: o.mono ? MONO : CN, fill: solid(o.ph ? T.faint : T.ink), width: 'fill_container' }); if (o.sub) U.tx(s, o.sub, { fontSize: 13, fill: solid(T.faint) }); if (!o.noArrow) U.icon(s, 'chevron-down', 18, T.sub); return s; };
const segBar = (U, T, p, items, on, h) => { const off = T.key === 'light' ? '#EDEFF2' : '#262626'; const s = U.box(p, { layout: 'horizontal', padding: [3, 3], cornerRadius: 8, fill: solid(off) }); for (const t of items) { const it = U.box(s, { layout: 'horizontal', alignItems: 'center', height: h || 28, padding: [0, 12], cornerRadius: 6, fill: solid(t === on ? T.card : off), effects: t === on && T.key === 'light' ? SH : [] }); U.tx(it, t, { fontSize: 13, fontWeight: t === on ? 600 : 400, fill: solid(t === on ? T.ink : T.sub) }); } return s; };
const chip = (U, T, p, t, on) => { const k = U.box(p, { layout: 'horizontal', gap: 6, alignItems: 'center', height: 32, padding: [0, 12], cornerRadius: 16, fill: solid(on ? T.soft : (T.key === 'light' ? '#EDEFF2' : '#262626')) }); if (on) U.icon(k, 'check', 14, P); U.tx(k, t, { fontSize: 13, fontWeight: on ? 600 : 400, fill: solid(on ? P : T.body) }); return k; };
const note = (U, T, p, ic, t, tone) => { const w = U.box(p, { width: 'fill_container', layout: 'horizontal', gap: 8, alignItems: 'start', padding: [10, 12], cornerRadius: 8, fill: solid(tone ? tone[1] : T.tonal) }); U.icon(w, ic, 14, tone ? tone[0] : T.faint); U.tx(w, t, { fontSize: 13, fill: solid(tone ? T.ink : T.sub), width: 'fill_container', textGrowth: 'fixed-width', lineHeight: 1.5 }); return w; };
const radio = (U, T, p, t, on) => { const r = U.box(p, { layout: 'horizontal', gap: 8, alignItems: 'center' }); const c = U.box(r, { width: 16, height: 16, cornerRadius: 8, layout: 'horizontal', justifyContent: 'center', alignItems: 'center', stroke: { thickness: on ? 5 : 1, fill: solid(on ? P : T.field) }, fill: solid(T.card) }); U.tx(r, t, { fontSize: 14, fill: solid(T.body) }); return r; };
const scrimRoot = (T, name, w, h) => I(null, { type: 'frame', name, width: w, height: h, layout: 'vertical', justifyContent: 'center', alignItems: 'center', fill: solid(SCRIM[T.key]) });

// 动作：类别图标块（同一列区分三类，可多色）
const ACT = { 固定询盘来源: ['inbox', 'teal'], 不收: ['ban', 'magenta'], 平台通知: ['store', 'blue'] };
const ATTR2 = {
  light: { teal: ['#0F6466', '#D6F1EF'], magenta: ['#B71D63', '#FDE1ED'], blue: ['#0C53B7', '#DAE9FD'] },
  dark: { teal: ['#6FD3CB', '#173331'], magenta: ['#F78DB9', '#3C212D'], blue: ['#76B0F8', '#1A293D'] },
};
const actBlock = (U, T, p, a, s) => { const tone = ATTR2[T.key][ACT[a][1]]; const b = U.box(p, { width: s || 32, height: s || 32, cornerRadius: 8, layout: 'horizontal', justifyContent: 'center', alignItems: 'center', fill: solid(tone[1]) }); U.icon(b, ACT[a][0], (s || 32) / 2, tone[0], false); return b; };

// ———— R1 / R2 收信设置抽屉：收信邮箱 + 收件规则 + 没收的平台邮件
function settings(T, name) {
  const U = more(T); const { tx, box, icon, card, hr } = U;
  const root = I(null, { type: 'frame', name, width: 1366, height: 1300, layout: 'horizontal', fill: solid(SCRIM[T.key]) });
  box(root, { width: 'fill_container', height: 'fill_container' });
  const d = box(root, Object.assign({ width: 680, height: 'fill_container', layout: 'vertical', fill: solid(T.card) }, T.stroke ? { stroke: T.stroke } : {}));
  const h = box(d, { width: 'fill_container', height: 60, layout: 'horizontal', alignItems: 'center', gap: 12, padding: [0, 24] });
  icon(h, 'x', 18, T.sub, false); tx(h, '收信设置', { fontSize: 16, fontWeight: 600, fill: solid(T.ink) });
  hr(d);
  const b = box(d, { width: 'fill_container', height: 'fill_container', layout: 'vertical', gap: 16, padding: [20, 24], clipContent: true });

  // 收信邮箱
  const mh = box(b, { width: 'fill_container', layout: 'horizontal', alignItems: 'center' });
  tx(mh, '收信邮箱', { fontSize: 14, fontWeight: 600, fill: solid(T.ink) }); box(mh, { width: 'fill_container' }); U.textBtn(mh, '添加邮箱', 'plus');
  for (const [addr, scope, n] of [['info@example.com', '全部邮件', '今天 31 封'], ['zhang@example.com', '只收规则里的发件人', '今天 6 封']]) {
    const r = box(b, { width: 'fill_container', layout: 'horizontal', gap: 12, alignItems: 'center', padding: [12, 16], cornerRadius: 10, fill: solid(T.tonal) });
    icon(r, 'mail', 20, T.sub);
    const c = box(r, { width: 'fill_container', layout: 'vertical', gap: 4 });
    const l1 = box(c, { layout: 'horizontal', gap: 10, alignItems: 'center' });
    tx(l1, addr, { fontFamily: NUM, fontWeight: 500, fill: solid(T.ink) }); U.label(l1, scope, T.st.neu);
    const l2 = box(c, { layout: 'horizontal', gap: 6, alignItems: 'center' });
    I(l2, { type: 'ellipse', width: 8, height: 8, fill: solid(T.st.ok[0]) });
    tx(l2, '正常 · 1 分钟前检查 · ' + n, { fontSize: 12, fill: solid(T.sub) });
    tx(r, '编辑', { fontSize: 14, fontWeight: 500, fill: solid(P) }); U.sw(r, true);
  }

  // 收件规则
  const rc = box(b, { width: 'fill_container', layout: 'vertical', gap: 12, padding: [16, 16], cornerRadius: 10, stroke: { thickness: 1, fill: solid(T.line) } });
  const rh = box(rc, { width: 'fill_container', layout: 'horizontal', alignItems: 'center', gap: 8 });
  tx(rh, '收件规则', { fontSize: 14, fontWeight: 600, fill: solid(T.ink) }); icon(rh, 'info', 14, T.faint);
  box(rh, { width: 'fill_container' }); U.textBtn(rh, '添加规则', 'plus');
  const own = box(rc, { width: 'fill_container', layout: 'horizontal', gap: 12, alignItems: 'center', padding: [10, 12], cornerRadius: 8, fill: solid(T.tonal) });
  icon(own, 'building-2', 18, T.sub);
  const oc = box(own, { width: 'fill_container', layout: 'vertical', gap: 2 });
  tx(oc, '本公司的邮件不收', { fontSize: 14, fill: solid(T.ink) });
  tx(oc, 'example.com 发来的不进线索；同事的个别地址可以另设为固定询盘来源', { fontSize: 12, fill: solid(T.sub) });
  U.sw(own, true);
  const fl = box(rc, { width: 'fill_container', layout: 'horizontal', alignItems: 'center' });
  segBar(U, T, fl, ['全部 7', '固定询盘来源 2', '不收 3', '平台通知 2'], '全部 7');
  const rows = [
    ['固定询盘来源', 'rfq@contoh-yard.example', '', ['客户 PT. Contoh Galangan', '负责人 陈晨', '渠道 老客户询盘'], '近 7 天收 3 封', null, '印尼船厂的询价系统'],
    ['不收', 'email.claude.com', '域名', [], '近 7 天挡掉 4 封', null, '广告'],
    ['不收', 'finance@contoh-yard.example', '', [], '近 7 天挡掉 1 封', null, '客户财务的付款通知'],
    ['不收', 'newsletter-and-promotions.weekly-digest@mailer.long-example.net', '', [], '近 7 天挡掉 0 封', null, '已停用', 1],
    ['固定询盘来源', 'rfq@harbor-marine.example', '', ['客户 Harbor Marine', '负责人 王芳'], '近 7 天收 0 封', '负责人 王芳 已停用，收到的询盘按客户负责人建议', ''],
    ['平台通知', 'feedback@email.alibaba.com', '', ['阿里巴巴国际站'], '近 7 天收 18 封', null, ''],
    ['平台通知', 'en_notification@made-in-china.com', '', ['中国制造网'], '近 7 天收 9 封', null, ''],
  ];
  rows.forEach((r, i) => {
    const [act, who, kind, preset, hits, warn, remark, off] = r;
    const row = box(rc, { width: 'fill_container', layout: 'horizontal', gap: 12, alignItems: 'center', padding: [10, 4] });
    actBlock(U, T, row, act, 32);
    const c = box(row, { width: 'fill_container', layout: 'vertical', gap: 3 });
    const l1 = box(c, { layout: 'horizontal', gap: 8, alignItems: 'center' });
    tx(l1, who.length > 44 ? who.slice(0, 43) + '…' : who, { fontFamily: NUM, fontWeight: 500, fill: solid(off ? T.faint : T.ink) });
    if (kind) U.label(l1, '整个域名', T.st.neu);
    const parts = [act].concat(preset);
    if (remark) parts.push(remark);
    const line = parts.join(' · ');
    tx(c, line.length > 46 ? line.slice(0, 45) + '…' : line, { fontSize: 12, fill: solid(off ? T.faint : T.sub) });
    if (warn) { const w = box(c, { layout: 'horizontal', gap: 4, alignItems: 'center' }); icon(w, 'triangle-alert', 12, T.st.warn[0]); tx(w, warn, { fontSize: 12, fill: solid(T.st.warn[0]) }); }
    tx(row, hits, { fontSize: 12, fontFamily: NUM, fill: solid(T.faint) });
    tx(row, '编辑', { fontSize: 14, fill: solid(T.body) });
    U.sw(row, !off);
    if (i < rows.length - 1) hr(rc);
  });

  // 没收的平台邮件
  const sk = box(b, { width: 'fill_container', layout: 'vertical', gap: 10, padding: [14, 16], cornerRadius: 10, stroke: { thickness: 1, fill: solid(T.line) } });
  tx(sk, '没收的平台邮件 · 近 7 天', { fontSize: 14, fontWeight: 600, fill: solid(T.ink) });
  const sr = box(sk, { width: 'fill_container', layout: 'horizontal', gap: 12, alignItems: 'center' });
  tx(sr, 'promo@made-in-china.com', { fontFamily: NUM, fill: solid(T.ink), width: 'fill_container' });
  tx(sr, '4 封 · 最近 12-18 09:20', { fontSize: 12, fontFamily: NUM, fill: solid(T.sub) });
  tx(sr, '加为平台通知', { fontSize: 14, fill: solid(T.body) });
}

// ———— R3 添加 / 编辑收件规则（从设置页打开）
function ruleModal(T, name, fromLead) {
  const U = more(T); const { tx, box, btn, primaryBtn } = U;
  const root = scrimRoot(T, name, 900, fromLead ? 880 : 900);
  const { b, f } = U.modal(root, fromLead ? '设为固定询盘来源' : '添加收件规则', 600, fromLead ? '来自线索 INQ/CG/2612/0042 MT. SEA BREEZE；已按匹配结果填好' : undefined);
  const r0 = fieldCol(U, T, b, 'fill_container', '发件人', 1);
  const r0r = box(r0, { width: 'fill_container', layout: 'horizontal', gap: 12, alignItems: 'center' });
  segBar(U, T, r0r, ['按地址', '按域名'], '按地址', 34);
  U.field(r0r, 'fill_container', '', 'rfq@contoh-yard.example', { mono: 1 });
  if (!fromLead) {
    const r1 = fieldCol(U, T, b, 'fill_container', '动作', 1);
    const r1r = box(r1, { layout: 'horizontal', gap: 8 });
    segBar(U, T, r1r, ['固定询盘来源', '不收', '平台通知'], '固定询盘来源', 34);
    tx(r1, '一律按新询盘收，AI 只提取需求和联系方式', { fontSize: 12, fill: solid(T.sub) });
  }
  const sec = box(b, { width: 'fill_container', layout: 'vertical', gap: 12, padding: [14, 16], cornerRadius: 8, fill: solid(T.tonal) });
  const sh = box(sec, { width: 'fill_container', layout: 'horizontal', gap: 8, alignItems: 'center' });
  tx(sh, '预设', { fontSize: 14, fontWeight: 600, fill: solid(T.ink) }); tx(sh, '不选的项照常识别', { fontSize: 12, fill: solid(T.faint) });
  sel(U, T, fieldCol(U, T, sec, 'fill_container', '客户'), 'PT. Contoh Galangan', { sub: '印度尼西亚 · 老客户' });
  const g = box(sec, { width: 'fill_container', layout: 'horizontal', gap: 12 });
  sel(U, T, fieldCol(U, T, g, 'fill_container', '负责人'), '陈晨', { sub: '客户负责人' });
  sel(U, T, fieldCol(U, T, g, 'fill_container', '渠道'), '不预设', { ph: 1 });
  tx(sec, '渠道不预设时：对上已有客户的算「老客户询盘」', { fontSize: 12, fill: solid(T.sub) });
  U.field(fieldCol(U, T, b, 'fill_container', '备注'), 'fill_container', '', fromLead ? '选填，如：印尼船厂的询价系统' : '印尼船厂的询价系统', { ph: fromLead ? 1 : 0 });
  tx(f, '只影响之后到达的邮件', { fontSize: 13, fill: solid(T.sub) });
  box(f, { width: 'fill_container' }); btn(f, '取消'); primaryBtn(f, '保存');
}

// ———— 线索详情：中文总结卡 + 看中文 + 更多菜单
function mailCard(U, T, p, mode) {
  const { tx, box, icon, card, hr } = U;
  const c = card(p, { width: 430, layout: 'vertical', gap: 0, padding: [20, 20] });
  const h = box(c, { width: 'fill_container', layout: 'horizontal', alignItems: 'center', gap: 8 });
  tx(h, '邮件原文', { fontSize: 16, fontWeight: 600, fill: solid(T.ink) }); box(h, { width: 'fill_container' });
  segBar(U, T, h, ['原邮件', '文字', '中文'], mode === 'zh' ? '中文' : mode === 'html' ? '原邮件' : '文字', 26);
  const kv = (k, v) => { const r = box(c, { width: 'fill_container', layout: 'horizontal', gap: 12, padding: [3, 0] }); tx(r, k, { fontSize: 13, fill: solid(T.sub), width: 44 }); tx(r, v, { fontSize: 13, fill: solid(T.ink), width: 'fill_container', textGrowth: 'fixed-width' }); };
  box(c, { width: 'fill_container', height: 12 });
  kv('主题', mode === 'zh' ? '询价 INQ/CG/2612/0042 油轮 SEA BREEZE' : 'INQ/CG/2612/0042 MT. SEA BREEZE');
  kv('发件人', 'automation · rfq@contoh-yard.example');
  kv('收件人', 'zhang、li 等 5 人');
  kv('收到', '今天 10:16');
  box(c, { width: 'fill_container', height: 12 }); hr(c); box(c, { width: 'fill_container', height: 12 });
  if (mode === 'html') { htmlBody(U, T, c); } else {
  const body = mode === 'zh'
    ? ['尊敬的先生/女士：', '附件是我们的采购询价单。请确认收到本邮件，并按询价单的内容报价。', '报价提交指南也在附件里。', '期待您的回复。', '此致敬礼']
    : ['Dear Sir/Madam,', 'Attached is our Purchase Inquiry. Kindly confirm receipt of this email and provide your quotation based on the inquiry details.', 'The quotation submission guideline is also attached', 'We look forward to your reply.', 'Best Regards,'];
  for (const t of body) tx(c, t, { fontSize: 14, fontWeight: 400, fill: solid(T.ink), width: 'fill_container', textGrowth: 'fixed-width', lineHeight: 1.7 });
  if (mode === 'zh') { box(c, { width: 'fill_container', height: 8 }); tx(c, 'AI 翻译，型号、单号保持原文', { fontSize: 12, fill: solid(T.faint) }); }
  }
  box(c, { width: 'fill_container', height: 14 }); hr(c); box(c, { width: 'fill_container', height: 12 });
  tx(c, '附件 2', { fontSize: 13, fontWeight: 600, fill: solid(T.ink) });
  for (const [ic, n, s] of [['image', 'Hoist Crane Control 11 Button.jpeg', '70 KB'], ['file-text', 'INQ-SQ.pdf', '78 KB']]) {
    const r = box(c, { width: 'fill_container', layout: 'horizontal', gap: 8, alignItems: 'center', padding: [8, 0, 0, 0] });
    icon(r, ic, 16, T.sub); tx(r, n, { fontSize: 13, fill: solid(T.ink) }); tx(r, s, { fontSize: 12, fontFamily: NUM, fill: solid(T.faint), width: 'fill_container' });
    tx(r, '查看', { fontSize: 13, fill: solid(T.body) });
  }
  return c;
}

// 原邮件：清理后的网页格式，邮件自己的白底；外部图片默认隐藏，链接点了先确认
function htmlBody(U, T, c) {
  const { tx, box, icon } = U;
  const bar = box(c, { width: 'fill_container', layout: 'horizontal', gap: 8, alignItems: 'center', padding: [8, 12], cornerRadius: 8, fill: solid(T.tonal) });
  icon(bar, 'image-off', 14, T.sub); tx(bar, '已隐藏 1 张外部图片', { fontSize: 13, fill: solid(T.sub), width: 'fill_container' });
  tx(bar, '显示图片', { fontSize: 13, fontWeight: 500, fill: solid(P) });
  box(c, { width: 'fill_container', height: 12 });
  // 邮件自带白底和颜色：深色主题下也保留浅色底（Gmail、Outlook 的做法），浅色主题下不加边框，只用浅底区分
  const m = box(c, { width: 'fill_container', layout: 'vertical', gap: 10, padding: [16, 16], cornerRadius: 8, fill: solid(T.key === 'light' ? '#FAFAFB' : '#F5F5F5') });
  const ink = '#1F2937'; const ff = 'Public Sans';
  const t = (v, o) => tx(m, v, Object.assign({ fontSize: 13, fontFamily: ff, fill: solid(ink), width: 'fill_container', textGrowth: 'fixed-width', lineHeight: 1.6 }, o || {}));
  t('Dear Sir/Madam,');
  t('Attached is our Purchase Inquiry. Kindly confirm receipt of this email and provide your quotation based on the inquiry details.');
  const tb = box(m, { width: 'fill_container', layout: 'vertical', stroke: { thickness: 1, fill: solid('#CBD5E1') } });
  const row = (k, v, head) => { const r = box(tb, { width: 'fill_container', layout: 'horizontal', fill: solid(head ? '#E2E8F0' : '#FFFFFF') }); for (const [x, w] of [[k, 110], [v, 'fill_container']]) { const cc = box(r, { width: w, padding: [5, 8] }); tx(cc, x, { fontSize: 12, fontFamily: ff, fontWeight: head ? 700 : 400, fill: solid(ink) }); } };
  row('Inquiry No.', 'INQ/CG/2612/0042', true); row('Vessel', 'MT. SEA BREEZE'); row('Due date', '22 Dec 2026');
  const ln = box(m, { layout: 'horizontal', gap: 4 });
  tx(ln, 'Quotation guideline:', { fontSize: 13, fontFamily: ff, fill: solid(ink) });
  tx(ln, 'Panduan Pengiriman Quotation', { fontSize: 13, fontFamily: ff, fill: solid('#1D4ED8'), textDecoration: 'underline' });
  const ph = box(m, { width: 160, height: 48, cornerRadius: 4, layout: 'horizontal', justifyContent: 'center', alignItems: 'center', gap: 6, stroke: { thickness: 1, dashPattern: [4, 3], fill: solid('#CBD5E1') } });
  icon(ph, 'image-off', 14, '#94A3B8'); tx(ph, '外部图片', { fontSize: 12, fill: solid('#94A3B8') });
  t('Best Regards,', { fontWeight: 700 });
  t('Procurement · PT. Contoh Galangan', { fontSize: 12, fill: solid('#64748B') });
}

function detail(T, name, mode) {
  const U = more(T); const { tx, box, icon, card } = U;
  const root = I(null, { type: 'frame', name, width: 1138, height: mode === 'html' ? 1010 : 880, layout: 'vertical', gap: 16, padding: [32, 32], fill: solid(T.page) });
  const back = box(root, { layout: 'horizontal', gap: 6, alignItems: 'center', height: 30, padding: [0, 12], cornerRadius: 15, fill: solid(T.soft) });
  icon(back, 'arrow-left', 14, P); tx(back, '返回 线索管理', { fontSize: 13, fontWeight: 500, fill: solid(P) });
  const head = box(root, { width: 'fill_container', layout: 'horizontal', alignItems: 'center', gap: 12 });
  const hl = box(head, { width: 'fill_container', layout: 'vertical', gap: 6 });
  const t1 = box(hl, { layout: 'horizontal', gap: 12, alignItems: 'center' });
  tx(t1, 'PT. Contoh Galangan', { fontSize: 22, fontWeight: 700, fill: solid(T.ink) }); U.label(t1, '待处理', T.st.warn);
  tx(hl, '老客户询盘 · 新询盘 · 12 分钟前收到', { fontSize: 13, fill: solid(T.sub) });
  const hr0 = box(head, { layout: 'horizontal', gap: 4, alignItems: 'center' });
  U.textBtn(hr0, '重新识别', 'refresh-cw');
  U.iconBtn(hr0, 'ellipsis');

  // 中文总结
  const sm = card(root, { width: 'fill_container', layout: 'horizontal', gap: 14, alignItems: 'start', padding: [18, 20] });
  const ib = box(sm, { width: 32, height: 32, cornerRadius: 8, layout: 'horizontal', justifyContent: 'center', alignItems: 'center', fill: solid(T.soft) }); icon(ib, 'sparkles', 16, P, false);
  const sc = box(sm, { width: 'fill_container', layout: 'vertical', gap: 6 });
  const sh = box(sc, { layout: 'horizontal', gap: 8, alignItems: 'center' });
  tx(sh, 'AI 总结', { fontSize: 14, fontWeight: 600, fill: solid(T.ink) }); tx(sh, '以原文为准', { fontSize: 12, fill: solid(T.faint) });
  tx(sc, '印尼船厂发来的采购询价单 INQ/CG/2612/0042（油轮 SEA BREEZE），要 11 键行车控制手柄；型号和数量在附件 INQ-SQ.pdf 里，正文没有。对方请我们确认收到邮件，并按附件里的报价指南报价。', { fontSize: 14, fill: solid(T.body), width: 'fill_container', textGrowth: 'fixed-width', lineHeight: 1.6 });

  const cols = box(root, { width: 'fill_container', layout: 'horizontal', gap: 16, alignItems: 'start' });
  mailCard(U, T, cols, mode);
  const right = box(cols, { width: 'fill_container', layout: 'vertical', gap: 16 });
  const pc = card(right, { width: 'fill_container', layout: 'vertical', gap: 14, padding: [20, 20] });
  tx(pc, '处理方式', { fontSize: 16, fontWeight: 600, fill: solid(T.ink) });
  const cu = box(pc, { width: 'fill_container', layout: 'horizontal', gap: 12, alignItems: 'center', padding: [12, 14], cornerRadius: 8, fill: solid(T.tonal) });
  icon(cu, 'user-check', 18, T.sub);
  const cuc = box(cu, { width: 'fill_container', layout: 'vertical', gap: 2 });
  tx(cuc, 'PT. Contoh Galangan', { fontSize: 14, fontWeight: 600, fill: solid(T.ink) });
  tx(cuc, '已有客户 · 发件邮箱一致 · 上次询盘 2026-12-10', { fontSize: 12, fill: solid(T.sub) });
  tx(cu, '更换客户', { fontSize: 13, fontWeight: 500, fill: solid(P) });
  const g = box(pc, { width: 'fill_container', layout: 'horizontal', gap: 16 });
  sel(U, T, fieldCol(U, T, g, 'fill_container', '动作', 1), '建询盘');
  const oc = fieldCol(U, T, g, 'fill_container', '负责人'); const ov = box(oc, { height: 40, layout: 'horizontal', alignItems: 'center' }); tx(ov, '陈晨', { fontSize: 14, fontWeight: 600, fill: solid(T.ink) });
  const dc = card(right, { width: 'fill_container', layout: 'vertical', gap: 12, padding: [20, 20] });
  tx(dc, '需求', { fontSize: 16, fontWeight: 600, fill: solid(T.ink) });
  U.field(dc, 'fill_container', '', '见附件 INQ-SQ.pdf：11 键行车控制手柄', {});
  const foot = card(root, { width: 'fill_container', layout: 'horizontal', gap: 8, alignItems: 'center', padding: [14, 20] });
  tx(foot, '询盘建好后 AI 自动解析型号（含附件）', { fontSize: 13, fill: solid(T.sub), width: 'fill_container' });
  U.btn(foot, '忽略'); U.primaryBtn(foot, '建询盘');

  return root;
}

// 菜单单独一张小图：更多 → 两个入口；已有规则时显示规则和修改
function menus(T, name) {
  const U = more(T); const { tx, box } = U;
  const root = I(null, { type: 'frame', name, width: 1138, height: 290, layout: 'horizontal', gap: 40, padding: [32, 32], fill: solid(T.page) });
  const col = (title, build) => { const c = box(root, { width: 'fill_container', layout: 'vertical', gap: 12 }); tx(c, title, { fontSize: 13, fontWeight: 600, fill: solid(T.sub) }); build(c); };
  col('「更多」：发件人还没有规则', (c) => {
    const r = box(c, { layout: 'horizontal', gap: 4, alignItems: 'center' }); U.textBtn(r, '重新识别', 'refresh-cw'); U.iconBtn(r, 'ellipsis', { on: true });
    U.menu(c, [['ban', '以后不收这个发件人', { reason: '之后 rfq@contoh-yard.example 发来的不进线索' }], ['inbox', '设为固定询盘来源', { reason: '之后一律按询盘收，预设客户和负责人' }]], 300);
  });
  col('「更多」：已设为固定询盘来源', (c) => {
    const r = box(c, { layout: 'horizontal', gap: 4, alignItems: 'center' }); U.textBtn(r, '重新识别', 'refresh-cw'); U.iconBtn(r, 'ellipsis', { on: true });
    U.menu(c, [['inbox', '已设为固定询盘来源', { reason: '客户 PT. Contoh Galangan · 负责人 陈晨' }], ['pencil', '修改规则']], 300);
  });
  col('只有查看权限的业务员', (c) => {
    const r = box(c, { layout: 'horizontal', gap: 4, alignItems: 'center' }); U.textBtn(r, '重新识别', 'refresh-cw');
    tx(c, '没有「更多」，看不到加规则的入口', { fontSize: 13, fill: solid(T.sub) });
  });
}

// ———— 看中文的几种状态
function zhStates(T, name) {
  const U = more(T); const { tx, box, icon, card } = U;
  const root = I(null, { type: 'frame', name, width: 1138, height: 280, layout: 'horizontal', gap: 16, padding: [32, 32], fill: solid(T.page) });
  const st = (title, build) => { const c = box(root, { width: 'fill_container', layout: 'vertical', gap: 12 }); tx(c, title, { fontSize: 13, fontWeight: 600, fill: solid(T.sub) }); const k = card(c, { width: 'fill_container', layout: 'vertical', gap: 12, padding: [18, 18] }); const h = box(k, { width: 'fill_container', layout: 'horizontal', alignItems: 'center', gap: 8 }); tx(h, '邮件原文', { fontSize: 16, fontWeight: 600, fill: solid(T.ink) }); box(h, { width: 'fill_container' }); build(k, h); };
  st('第一次点「中文」：翻译中', (k, h) => {
    segBar(U, T, h, ['原邮件', '文字', '中文'], '中文', 26);
    const r = box(k, { width: 'fill_container', layout: 'horizontal', gap: 8, alignItems: 'center', padding: [10, 12], cornerRadius: 8, fill: solid(T.tonal) });
    icon(r, 'loader', 14, P); tx(r, '正在翻译，约 10 秒；可以先看原邮件、继续处理', { fontSize: 13, fill: solid(T.sub), width: 'fill_container', textGrowth: 'fixed-width' });
    tx(k, 'Dear Sir/Madam, Attached is our Purchase Inquiry…', { fontSize: 14, fill: solid(T.faint), width: 'fill_container', textGrowth: 'fixed-width' });
  });
  st('翻译失败', (k, h) => {
    segBar(U, T, h, ['原邮件', '文字', '中文'], '原邮件', 26);
    const r = box(k, { width: 'fill_container', layout: 'horizontal', gap: 8, alignItems: 'center', padding: [10, 12], cornerRadius: 8, fill: solid(T.st.err[1]) });
    icon(r, 'circle-x', 14, T.st.err[0]); tx(r, '翻译失败：AI 服务暂时不可用', { fontSize: 13, fill: solid(T.ink), width: 'fill_container' }); tx(r, '重试', { fontSize: 13, fontWeight: 500, fill: solid(P) });
    tx(k, 'Dear Sir/Madam, Attached is our Purchase Inquiry…', { fontSize: 14, fill: solid(T.ink), width: 'fill_container', textGrowth: 'fixed-width' });
  });
  st('中文邮件：没有「中文」这一项', (k, h) => {
    segBar(U, T, h, ['原邮件', '文字'], '原邮件', 26);
    tx(k, '您好，我们需要报价 6ES7214-1AG40-0XB0 两个，请尽快回复交期。', { fontSize: 14, fill: solid(T.ink), width: 'fill_container', textGrowth: 'fixed-width', lineHeight: 1.6 });
    tx(k, '没有 AI 总结时（升级前的线索）不显示总结卡，点「重新识别」后生成', { fontSize: 12, fill: solid(T.faint), width: 'fill_container', textGrowth: 'fixed-width' });
  });
}

// ———— 忽略弹窗：顺手「以后不收」
function ignoreModal(T, name) {
  const U = more(T); const { tx, box, btn, primaryBtn } = U;
  const root = scrimRoot(T, name, 900, 620);
  const { b, f } = U.modal(root, '忽略线索 · Claude Duet starts the work before you ask', 560);
  const r = fieldCol(U, T, b, 'fill_container', '原因', 1);
  const rr = box(r, { layout: 'horizontal', gap: 8 });
  for (const [t, o] of [['广告', 1], ['平台通知', 0], ['重复', 0], ['无效询盘', 0], ['其他', 0]]) chip(U, T, rr, t, o);
  U.field(fieldCol(U, T, b, 'fill_container', '说明'), 'fill_container', '', '选填', { ph: 1 });
  const k = box(b, { width: 'fill_container', layout: 'vertical', gap: 10, padding: [12, 14], cornerRadius: 8, fill: solid(T.tonal) });
  const kh = box(k, { layout: 'horizontal', gap: 8, alignItems: 'center' }); U.check(kh, true); tx(kh, '以后不收这个发件人', { fontSize: 14, fill: solid(T.ink) });
  const kr = box(k, { layout: 'horizontal', gap: 20, padding: [0, 0, 0, 24] });
  radio(U, T, kr, '只是 no-reply@email.claude.com', false); radio(U, T, kr, '整个 email.claude.com', true);
  tx(f, '忽略后可以恢复；规则在收信设置里可以停用', { fontSize: 13, fill: solid(T.sub) });
  box(f, { width: 'fill_container' }); btn(f, '取消'); primaryBtn(f, '忽略');
}

settings(LIGHT, 'R1 收信设置-收件规则-浅色');
settings(DARK, 'R2 收信设置-收件规则-深色');
ruleModal(LIGHT, 'R3 添加收件规则-浅色', false);
ruleModal(LIGHT, 'R4 从线索设为固定询盘来源-浅色', true);
detail(LIGHT, 'R5 线索详情-中文总结与原邮件-浅色', 'html');
detail(DARK, 'R6 线索详情-中文总结与原邮件-深色', 'html');
menus(LIGHT, 'R7 线索详情-更多里的加规则入口-浅色');
zhStates(LIGHT, 'R8 看中文-翻译中与失败-浅色');
ignoreModal(LIGHT, 'R9 忽略弹窗-以后不收-浅色');

// ———— 点邮件里的链接：先确认真实网址
function linkModal(T, name) {
  const U = more(T); const { tx, box, icon, btn, primaryBtn } = U;
  const root = scrimRoot(T, name, 900, 520);
  const { b, f } = U.modal(root, '打开邮件里的链接？', 520);
  const kv = (k, v, warn) => { const r = box(b, { width: 'fill_container', layout: 'vertical', gap: 4 }); tx(r, k, { fontSize: 13, fill: solid(T.sub) }); tx(r, v, { fontSize: 14, fontFamily: MONO, fill: solid(warn ? T.st.err[0] : T.ink), width: 'fill_container', textGrowth: 'fixed-width' }); };
  kv('链接上写的', 'www.alibaba.com');
  const r2 = box(b, { width: 'fill_container', layout: 'vertical', gap: 4 }); tx(r2, '实际会打开', { fontSize: 13, fill: solid(T.sub) });
  tx(r2, [{ text: 'http://' }, { text: 'alibaba-login.example', fontWeight: 700 }, { text: '/verify?id=8823' }], { fontSize: 14, fontFamily: MONO, fill: solid(T.st.err[0]) });
  const w = box(b, { width: 'fill_container', layout: 'horizontal', gap: 8, alignItems: 'start', padding: [10, 12], cornerRadius: 8, fill: solid(T.st.err[1]) });
  icon(w, 'triangle-alert', 14, T.st.err[0]);
  tx(w, '两个网址的域名不同，可能是钓鱼链接；不要在打开的页面里输入账号密码', { fontSize: 13, fill: solid(T.ink), width: 'fill_container', textGrowth: 'fixed-width', lineHeight: 1.5 });
  box(f, { width: 'fill_container' }); btn(f, '仍要打开'); primaryBtn(f, '取消');
}
linkModal(LIGHT, 'R10 点邮件链接-确认真实网址-浅色');

function htmlStates(T, name) {
  const U = more(T); const { tx, box, icon, card } = U;
  const root = I(null, { type: 'frame', name, width: 1138, height: 330, layout: 'horizontal', gap: 16, padding: [32, 32], fill: solid(T.page) });
  const st = (title, items, on, build) => { const c = box(root, { width: 'fill_container', layout: 'vertical', gap: 12 }); tx(c, title, { fontSize: 13, fontWeight: 600, fill: solid(T.sub) }); const k = card(c, { width: 'fill_container', layout: 'vertical', gap: 12, padding: [18, 18] }); const h = box(k, { width: 'fill_container', layout: 'horizontal', alignItems: 'center', gap: 8 }); tx(h, '邮件原文', { fontSize: 16, fontWeight: 600, fill: solid(T.ink) }); box(h, { width: 'fill_container' }); segBar(U, T, h, items, on, 26); build(k); };
  const ALL = ['原邮件', '文字', '中文'];
  st('正在加载原邮件', ALL, '原邮件', (k) => {
    for (const w of ['fill_container', 'fill_container', 180]) box(k, { width: w, height: 12, cornerRadius: 6, fill: solid(T.tonal) });
    box(k, { width: 'fill_container', height: 64, cornerRadius: 6, fill: solid(T.tonal) });
  });
  st('解析失败或超过 2 MB', ['文字', '中文'], '文字', (k) => {
    note(U, T, k, 'info', '原邮件超过 2 MB，按文字显示');
    tx(k, 'Dear Sir/Madam, Attached is our Purchase Inquiry…', { fontSize: 14, fill: solid(T.ink), width: 'fill_container', textGrowth: 'fixed-width' });
  });
  st('发件人未验证：链接不能点', ALL, '原邮件', (k) => {
    note(U, T, k, 'shield-alert', '发件人未验证，链接不能点；把鼠标移到链接上可以看网址', T.st.warn);
    const m = box(k, { width: 'fill_container', layout: 'vertical', gap: 8, padding: [12, 14], cornerRadius: 8, fill: solid('#FAFAFB') });
    tx(m, 'Please verify your account:', { fontSize: 13, fontFamily: 'Public Sans', fill: solid('#1F2937') });
    tx(m, 'www.alibaba.com', { fontSize: 13, fontFamily: 'Public Sans', fill: solid('#64748B'), textDecoration: 'underline' });
    const tip = box(m, { layout: 'horizontal', padding: [4, 8], cornerRadius: 6, fill: solid('#1F2937') });
    tx(tip, 'http://alibaba-login.example/verify', { fontSize: 12, fontFamily: MONO, fill: solid('#FFFFFF') });
  });
}
htmlStates(LIGHT, 'R11 原邮件-加载失败与未验证-浅色');
