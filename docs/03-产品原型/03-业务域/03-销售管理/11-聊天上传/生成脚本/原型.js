// 聊天上传原型（OpenSpec chat-upload）：上传截图与导出文件、核对、带出跟进、聊天记录、待补聊天。
// build.py 把 _kit.js、凭证原型.js、线索第二期原型.js（都去掉末尾出图调用）与本文件拼起来。
// 页面结构照 sales/followup 的 RecordFollowupModal、TeamView，customer 的 FollowupSection。人名、公司、型号对话均为虚构。

const INK = { light: { ok: '#118D57', warn: '#B76E00', err: '#B71D18' }, dark: { ok: '#77ED8B', warn: '#FFD666', err: '#FFAC82' } };
const st = (T, k) => [INK[T.key][k], T.st[k][1]];
const tw = (s, fs) => { let w = 0; for (const ch of s) w += ch.charCodeAt(0) > 255 ? fs : /[A-Z0-9@%mwMW]/.test(ch) ? fs * 0.64 : /[ilI.,:;'|!()\- ]/.test(ch) ? fs * 0.32 : fs * 0.55; return Math.ceil(w) + 6; };
const para = (U, p, t, c, fs, o) => U.tx(p, t, Object.assign({ fontSize: fs || 14, fill: solid(c), width: 'fill_container', textGrowth: 'fixed-width', lineHeight: 1.55 }, o || {}));
const grow = (U, p) => U.box(p, { width: 'fill_container', height: 1 });
const lnk = (U, p, t, ic, c) => { const b = U.box(p, { layout: 'horizontal', gap: 6, alignItems: 'center', height: 28 }); if (ic) U.icon(b, ic, 16, c || P); U.tx(b, t, { fontSize: 14, fill: solid(c || P) }); };
const secTitle = (U, T, p, t, req) => { const l = U.box(p, { layout: 'horizontal', gap: 4 }); if (req) U.tx(l, '*', { fontSize: 13, fill: solid(INK[T.key].err) }); U.tx(l, t, { fontSize: 13, fill: solid(T.sub) }); };

// ———— 截图缩影：WhatsApp 的样子，深色模式下截图仍是浅色
const WA = { bg: '#EFEAE2', me: '#D9FDD3', you: '#FFFFFF', ink: '#111B21', sub: '#667781', bar: '#E4E9EC' };
function shot(U, p, w, h, msgs, o) {
  o = o || {}; const k = o.k || 1; const { box, tx } = U;
  const s = box(p, { width: w, height: h, layout: 'vertical', cornerRadius: o.r || 6, clipContent: true, fill: solid(WA.bg) });
  const bar = box(s, { width: 'fill_container', height: 40 * k, layout: 'horizontal', gap: 8 * k, alignItems: 'center', padding: [0, 10 * k], fill: solid(WA.bar) });
  I(bar, { type: 'ellipse', width: 24 * k, height: 24 * k, fill: solid('#C9D1D5') });
  tx(bar, 'Omar Nasser', { fontSize: 13 * k, fontWeight: 600, fontFamily: NUM, fill: solid(WA.ink) });
  const b = box(s, { width: 'fill_container', height: 'fill_container', layout: 'vertical', gap: 8 * k, padding: [10 * k, 10 * k], clipContent: true });
  for (const m of msgs) {
    if (m.day) { const r = box(b, { width: 'fill_container', layout: 'horizontal', justifyContent: 'center' }); const d = box(r, { padding: [4 * k, 10 * k], cornerRadius: 6, fill: solid('#FFFFFF'), layout: 'horizontal' }); tx(d, m.day, { fontSize: 11 * k, fill: solid(WA.sub) }); continue; }
    const r = box(b, { width: 'fill_container', layout: 'horizontal', justifyContent: m.me ? 'end' : 'start' });
    const max = w - 90 * k; const bw = Math.min(max, Math.max(tw(m.x, 12 * k) + 20 * k, 80 * k));
    const c = box(r, Object.assign({ width: bw, layout: 'vertical', gap: 3 * k, padding: [7 * k, 9 * k], cornerRadius: 7 * k, fill: solid(m.me ? WA.me : WA.you) }, m.on ? { stroke: { thickness: 2, fill: solid(P) } } : {}));
    if (m.img) box(c, { width: 'fill_container', height: 74 * k, cornerRadius: 4, fill: solid('#CBD5DA') });
    para(U, c, m.x, WA.ink, 12 * k, { fontFamily: NUM, lineHeight: 1.4 });
    tx(c, m.t, { fontSize: 10 * k, fontFamily: NUM, fill: solid(WA.sub), width: 'fill_container', textAlign: 'right' });
  }
  return s;
}
const SHOT2 = [
  { day: '2026年12月11日' },
  { me: 1, x: "You're welcome.", t: '22:42' },
  { x: 'I also need a quote for ATV320U15N4B, 10 pcs.', t: '00:46', on: 1 },
  { x: 'Photo', t: '00:51', img: 1 },
  { me: 1, x: 'Got it, Omar.', t: '09:09' },
  { day: '2026年12月13日' },
  { me: 1, x: 'ATV320U15N4B: USD 118.00, in stock, 3 days. Total USD 1,180.00', t: '10:48' },
  { x: 'Too high. My other supplier offers 105.', t: '10:52' },
];

// ———— 聊天气泡：客户靠左、我方靠右，和截图同向；两边都用中性底
const meBg = (T) => (T.key === 'light' ? '#E9EDF0' : '#303030');
const youBg = (T) => (T.key === 'light' ? '#F7F8FA' : '#232323');
function bubble(U, T, p, m, W, o) {
  o = o || {}; const { box, tx, icon, label } = U;
  const r = box(p, { width: 'fill_container', layout: 'horizontal', gap: 8, alignItems: 'center', justifyContent: m.me ? 'end' : 'start' });
  const acts = () => { if (!m.on || o.read) return; const a = box(r, { layout: 'horizontal', gap: 2, alignItems: 'center' }); for (const [ic] of [['pencil'], ['arrow-left-right'], ['trash-2']]) U.iconBtn(a, ic, { c: T.body }); };
  if (m.me) acts();
  const need = Math.max(tw(m.x, 14) + 28, m.q ? tw(m.q, 12) + 50 : 0, m.tag ? 210 : 100);
  const c = box(r, Object.assign({ width: Math.min(W, need), layout: 'vertical', gap: 5, padding: [9, 14], cornerRadius: 10, fill: solid(m.me ? meBg(T) : youBg(T)) }, m.on ? { stroke: { thickness: 1.5, fill: solid(P) } } : {}));
  if (m.q) { const q = box(c, { width: 'fill_container', layout: 'horizontal', gap: 8, padding: [5, 8], cornerRadius: 6, fill: solid(T.card) }); icon(q, 'reply', 12, T.sub); tx(q, m.q, { fontSize: 12, fill: solid(T.sub), width: 'fill_container' }); }
  if (m.img) { const g = box(c, { layout: 'horizontal', gap: 6, alignItems: 'center' }); icon(g, 'image', 16, T.sub); tx(g, m.x, { fontSize: 14, fill: solid(T.sub) }); } else para(U, c, m.x, T.ink, 14, { fontFamily: NUM });
  const f = box(c, { width: 'fill_container', layout: 'horizontal', gap: 6, alignItems: 'center', justifyContent: 'end' });
  if (m.tag) { const [t, k] = m.tag; if (k) label(f, t, st(T, k)); else label(f, t, [T.body, T.card]); }
  tx(f, m.t, { fontSize: 12, fontFamily: NUM, fill: solid(T.sub) });
  if (!m.me) acts();
  return c;
}
const dayLine = (U, T, p, t) => { const r = U.box(p, { width: 'fill_container', layout: 'horizontal', gap: 12, alignItems: 'center' }); U.box(r, { width: 'fill_container', height: 1, fill: solid(T.line) }); U.tx(r, t, { fontSize: 12, fill: solid(T.sub) }); U.box(r, { width: 'fill_container', height: 1, fill: solid(T.line) }); };

const chanSeg = (U, T, p, on) => segBar(U, T, p, ['WhatsApp', '阿里巴巴国际站', '中国制造网', '其他'], on || 'WhatsApp');
const modeSeg = (U, T, p, on) => segBar(U, T, p, ['聊天截图', '导出文件'], on);

// ———— H1 上传截图
function upShots(T, name) {
  const root = scrimRoot(T, name, 1000, 700); const U = more(T); const { tx, box, icon } = U;
  const { b, f } = U.modal(root, '上传聊天 · Gulf Star Trading LLC', 720);
  const l1 = box(b, { width: 'fill_container', layout: 'horizontal', gap: 24 });
  const c1 = fieldCol(U, T, l1, 'fit_content', '在哪里聊的'); chanSeg(U, T, c1);
  const c2 = fieldCol(U, T, l1, 'fit_content', '上传什么'); modeSeg(U, T, c2, '聊天截图');
  const g = box(b, { width: 'fill_container', layout: 'vertical', gap: 10, padding: [14, 14], cornerRadius: 10, fill: solid(T.tonal) });
  const gh = box(g, { width: 'fill_container', layout: 'horizontal', alignItems: 'center' }); tx(gh, '4 张 · 按聊天先后排好，可以拖动', { fontSize: 13, fill: solid(T.sub), width: 'fill_container' }); tx(gh, '还能加 16 张', { fontSize: 12, fill: solid(T.sub) });
  const row = box(g, { width: 'fill_container', layout: 'horizontal', gap: 12 });
  const sets = [SHOT2.slice(0, 4), SHOT2.slice(2, 6), SHOT2.slice(4, 8), SHOT2.slice(6, 8)];
  sets.forEach((m, i) => {
    const c = box(row, { width: 116, layout: 'vertical', gap: 6 });
    shot(U, c, 116, 168, m.map((x) => Object.assign({}, x, { on: 0 })), { k: 0.55 });
    const k = box(c, { width: 'fill_container', layout: 'horizontal', gap: 6, alignItems: 'center' }); tx(k, '第 ' + (i + 1) + ' 张', { fontSize: 12, fill: solid(T.body), width: 'fill_container' }); icon(k, 'x', 14, T.sub);
  });
  const add = box(row, { width: 116, height: 168, cornerRadius: 6, layout: 'vertical', gap: 8, justifyContent: 'center', alignItems: 'center', fill: solid(T.card), stroke: { thickness: 1, fill: solid(T.field), dashPattern: [4, 4] } });
  icon(add, 'plus', 20, T.sub, false); tx(add, '粘贴或选图', { fontSize: 12, fill: solid(T.sub) });
  const d = box(b, { width: 260, layout: 'vertical', gap: 6 }); const dl = box(d, { layout: 'horizontal', gap: 4, alignItems: 'center' }); tx(dl, '截图是哪天截的', { fontSize: 13, fill: solid(T.sub) }); icon(dl, 'info', 14, T.faint);
  sel(U, T, d, '2026-12-21（今天）', { ic: 'calendar', noArrow: 1 });
  tx(f, '只上传和客户的工作聊天', { fontSize: 12, fill: solid(T.sub), width: 'fill_container' }); U.btn(f, '取消'); U.primaryBtn(f, '开始识别');
}

// ———— H2 上传导出文件
function upFile(T, name) {
  const root = scrimRoot(T, name, 1000, 720); const U = more(T); const { tx, box, icon } = U;
  const { b, f } = U.modal(root, '上传聊天 · Gulf Star Trading LLC', 720);
  const l1 = box(b, { width: 'fill_container', layout: 'horizontal', gap: 24 });
  const c1 = fieldCol(U, T, l1, 'fit_content', '在哪里聊的'); chanSeg(U, T, c1);
  const c2 = fieldCol(U, T, l1, 'fit_content', '上传什么'); modeSeg(U, T, c2, '导出文件');
  const r = box(b, { width: 'fill_container', layout: 'horizontal', gap: 12, alignItems: 'center', padding: [12, 14], cornerRadius: 10, fill: solid(T.tonal) });
  icon(r, 'file-text', 22, T.sub, false);
  const rc = box(r, { width: 'fill_container', layout: 'vertical', gap: 3 }); tx(rc, 'WhatsApp Chat with Omar Nasser.zip', { fontSize: 14, fontFamily: NUM, fill: solid(T.ink) }); tx(rc, '读到 186 条 · 只读文字，不导入图片和语音', { fontSize: 12, fill: solid(T.sub) });
  U.textBtn(r, '换一个', null, T.body);
  const w = fieldCol(U, T, b, 'fill_container', '哪个是我们', 1);
  const wr = box(w, { width: 'fill_container', layout: 'horizontal', gap: 12 });
  [['Mia', '92 条', 1], ['Omar Nasser', '94 条', 0]].forEach(([n, c, on]) => { const k = box(wr, { width: 'fill_container', height: 48, layout: 'horizontal', gap: 8, alignItems: 'center', padding: [0, 14], cornerRadius: 8, fill: solid(on ? T.soft : T.card), stroke: { thickness: on ? 1.5 : 1, fill: solid(on ? P : T.field) } }); radio(U, T, k, n, on); grow(U, k); tx(k, c, { fontSize: 12, fill: solid(T.sub) }); });
  const q = fieldCol(U, T, b, 'fill_container', '文件里的 03/12/2026 是哪一天', 1);
  const qr = box(q, { width: 'fill_container', layout: 'horizontal', gap: 24, alignItems: 'center', height: 32 }); radio(U, T, qr, '12 月 3 日', 0); radio(U, T, qr, '3 月 12 日', 0);
  tx(f, '选好日期才能继续', { fontSize: 12, fill: solid(T.sub), width: 'fill_container' }); U.btn(f, '取消'); U.disabledBtn(f, '下一步');
}

// ———— H12 上传阿里国际站 md
function upMd(T, name) {
  const root = scrimRoot(T, name, 1000, 560); const U = more(T); const { tx, box, icon } = U;
  const { b, f } = U.modal(root, '上传聊天 · Gulf Star Trading LLC', 720);
  const l1 = box(b, { width: 'fill_container', layout: 'horizontal', gap: 24 });
  const c1 = fieldCol(U, T, l1, 'fit_content', '在哪里聊的'); chanSeg(U, T, c1, '阿里巴巴国际站');
  const c2 = fieldCol(U, T, l1, 'fit_content', '上传什么'); modeSeg(U, T, c2, '导出文件');
  const r = box(b, { width: 'fill_container', layout: 'horizontal', gap: 12, alignItems: 'center', padding: [12, 14], cornerRadius: 10, fill: solid(T.tonal) });
  icon(r, 'file-text', 22, T.sub, false);
  const rc = box(r, { width: 'fill_container', layout: 'vertical', gap: 3 }); tx(rc, 'Omar Nasser.md', { fontSize: 14, fontFamily: NUM, fill: solid(T.ink) }); tx(rc, '读到 64 条 · 12-02 至 12-20 · 图片和附件只记文件名', { fontSize: 12, fill: solid(T.sub) });
  U.textBtn(r, '换一个', null, T.body);
  const w = box(b, { width: 'fill_container', layout: 'horizontal', gap: 12 });
  [['客户', 'Omar Nasser', '35 条'], ['我们', '', '29 条']].forEach(([k, n, c]) => { const x = box(w, { width: 'fill_container', height: 48, layout: 'horizontal', gap: 12, alignItems: 'center', padding: [0, 14], cornerRadius: 8, fill: solid(T.tonal) }); tx(x, k, { fontSize: 13, fill: solid(T.sub) }); tx(x, n, { fontSize: 14, fill: solid(T.ink), width: 'fill_container' }); tx(x, c, { fontSize: 12, fill: solid(T.sub) }); });
  grow(U, f); U.btn(f, '取消'); U.primaryBtn(f, '下一步');
}

// ———— H13 业务员的今日待办：末尾是自己名下的待补聊天
function mine(T, name) {
  const U = more(T); const { tx, box, icon, card, hr, label } = U;
  const root = I(null, { type: 'frame', name, width: 1138, height: 610, layout: 'vertical', gap: 16, padding: [32, 32], fill: solid(T.page) });
  const h = box(root, { width: 'fill_container', height: 40, layout: 'horizontal', alignItems: 'center' }); tx(h, '客户跟进', { fontSize: 20, fontWeight: 600, fill: solid(T.ink), width: 'fill_container' }); segBar(U, T, h, ['今日待办', '各板块客户'], '今日待办');
  const row = (p, a, b, tag, act) => { const r = box(p, { width: 'fill_container', height: 60, layout: 'horizontal', gap: 10, alignItems: 'center' }); const m = box(r, { width: 'fill_container', layout: 'vertical', gap: 4 }); tx(m, a, { fontSize: 14, fontWeight: 600, fill: solid(T.ink) }); tx(m, b, { fontSize: 12, fill: solid(T.sub) }); if (tag) label(r, tag[0], st(T, tag[1])); act(r); };
  const c = card(root, { width: 'fill_container', layout: 'vertical', gap: 6, padding: [18, 20] });
  const ch = box(c, { width: 'fill_container', layout: 'horizontal', gap: 8, alignItems: 'center' }); tx(ch, '今天要跟', { fontSize: 16, fontWeight: 600, fill: solid(T.ink) }); tx(ch, '2 位客户', { fontSize: 13, fill: solid(T.sub) });
  const a1 = (r) => { U.btn(r, '记跟进', null, { h: 32, fs: 13 }); U.iconBtn(r, 'ellipsis'); };
  row(c, 'Gulf Star Trading LLC', '问清 USD 105 是不是全新原装', ['今天', 'warn'], a1); hr(c); row(c, 'Snapline Supplies', '确认样品签收', ['逾期 1 天', 'err'], a1);
  const d = card(root, { width: 'fill_container', layout: 'vertical', gap: 6, padding: [18, 20] });
  const dh = box(d, { width: 'fill_container', layout: 'horizontal', gap: 8, alignItems: 'center' }); tx(dh, '待补聊天', { fontSize: 16, fontWeight: 600, fill: solid(T.ink) }); tx(dh, '2 位客户', { fontSize: 13, fill: solid(T.sub) }); icon(dh, 'info', 14, T.faint); tx(dh, '近 30 天记了 WhatsApp 跟进，没有上传聊天', { fontSize: 12, fill: solid(T.sub) });
  const a2 = (r) => U.btn(r, '上传聊天', 'upload', { h: 32, fs: 13 });
  row(d, 'Nordic Pump AS', '12-18 14:02 · 客户要阶梯价', null, a2); hr(d); row(d, 'Lagos Power Ltd', '12-15 17:25 · 等客户确认付款', null, a2);
}

// ———— H3 各种状态
function states(T, name) {
  const U = more(T); const { tx, box, icon, card } = U;
  const root = I(null, { type: 'frame', name, width: 1138, height: 900, layout: 'vertical', gap: 28, padding: [32, 32], fill: solid(T.page) });
  const line = () => box(root, { width: 'fill_container', layout: 'horizontal', gap: 24, alignItems: 'start' });
  const cell = (p, t, build) => { const c = box(p, { width: 'fill_container', layout: 'vertical', gap: 10 }); tx(c, t, { fontSize: 13, fontWeight: 600, fill: solid(T.sub) }); build(c); };
  const res = (c, ic, tone, h, d, btns) => { const k = card(c, { width: 'fill_container', height: 236, layout: 'vertical', gap: 10, padding: [24, 24], alignItems: 'center', justifyContent: 'center' }); const ib = box(k, { width: 44, height: 44, cornerRadius: 22, layout: 'horizontal', justifyContent: 'center', alignItems: 'center', fill: solid(tone[1]) }); icon(ib, ic, 22, tone[0], false); tx(k, h, { fontSize: 16, fontWeight: 600, fill: solid(T.ink) }); para(U, k, d, T.sub, 13, { textAlign: 'center' }); if (btns) { const r = box(k, { layout: 'horizontal', gap: 8, padding: [6, 0, 0, 0] }); btns(r); } };
  const a = line();
  cell(a, '还没放截图', (c) => { const k = card(c, { width: 'fill_container', height: 236, layout: 'vertical', padding: [16, 16] }); const z = box(k, { width: 'fill_container', height: 'fill_container', cornerRadius: 8, layout: 'vertical', gap: 8, justifyContent: 'center', alignItems: 'center', fill: solid(T.tonal), stroke: { thickness: 1, fill: solid(T.field), dashPattern: [4, 4] } }); icon(z, 'image-plus', 28, T.sub, false); tx(z, '粘贴截图，或拖到这里', { fontSize: 14, fontWeight: 600, fill: solid(T.ink) }); tx(z, '一次最多 20 张，每张 10MB 以内', { fontSize: 12, fill: solid(T.sub) }); U.btn(z, '选择图片', null, { h: 32, fs: 13 }); });
  cell(a, '识别中', (c) => res(c, 'loader-circle', T.st.neu, '正在识别 4 张截图', '可以先去忙，好了会通知你', (r) => U.btn(r, '关闭窗口')));
  cell(a, '识别好了：右上角通知', (c) => { const k = card(c, { width: 'fill_container', layout: 'horizontal', gap: 12, padding: [16, 16], alignItems: 'start' }); icon(k, 'circle-check', 20, INK[T.key].ok, false); const m = box(k, { width: 'fill_container', layout: 'vertical', gap: 4 }); tx(m, '聊天识别好了', { fontSize: 14, fontWeight: 600, fill: solid(T.ink) }); para(U, m, 'Gulf Star Trading LLC · 14 条，3 处要确认', T.sub, 13); lnk(U, m, '去核对'); });
  const d = line();
  cell(d, '识别失败', (c) => res(c, 'circle-x', st(T, 'err'), '这次没识别出来', '第 3 张不像聊天截图。截图已保留，去掉后可以重试', (r) => { U.btn(r, '放弃'); U.primaryBtn(r, '去掉第 3 张，重试'); }));
  cell(d, 'AI 暂时用不了', (c) => res(c, 'cloud-off', st(T, 'warn'), '现在识别不了', '截图已保留，可以稍后重试，也可以直接手写跟进', (r) => { U.btn(r, '直接记跟进'); U.primaryBtn(r, '重试'); }));
  cell(d, '导出文件认不出', (c) => res(c, 'file-x', st(T, 'warn'), '没有认出聊天格式', '支持 WhatsApp 和阿里国际站的聊天导出文件，也可以改用截图', (r) => { U.btn(r, '换一个文件'); U.primaryBtn(r, '改用截图'); }));
  const e = line();
  cell(e, '还没放导出文件', (c) => { const k = card(c, { width: 'fill_container', height: 236, layout: 'vertical', padding: [16, 16] }); const z = box(k, { width: 'fill_container', height: 'fill_container', cornerRadius: 8, layout: 'vertical', gap: 8, justifyContent: 'center', alignItems: 'center', fill: solid(T.tonal), stroke: { thickness: 1, fill: solid(T.field), dashPattern: [4, 4] } }); icon(z, 'file-up', 28, T.sub, false); tx(z, '把聊天导出文件拖到这里', { fontSize: 14, fontWeight: 600, fill: solid(T.ink) }); tx(z, 'WhatsApp：zip、txt、md', { fontSize: 12, fill: solid(T.sub) }); tx(z, '阿里国际站：md', { fontSize: 12, fill: solid(T.sub) }); U.btn(z, '选择文件', null, { h: 32, fs: 13 }); });
  cell(e, 'md 里有一条分不清是谁说的', (c) => { const k = card(c, { width: 'fill_container', height: 236, layout: 'vertical', gap: 12, padding: [18, 18] }); bubble(U, T, k, { x: 'Please check the shipping mark.', t: '12-08 14:20', tag: ['谁说的？', 'warn'] }, 300, { read: 1 }); const r = box(k, { layout: 'horizontal', gap: 8 }); U.btn(r, '客户', null, { h: 32, fs: 13 }); U.btn(r, '我们', null, { h: 32, fs: 13 }); });
  grow(U, e);
}

// ———— H4 / H5 核对
function review(T, name) {
  const U = more(T); const { tx, box, icon, hr } = U;
  const root = I(null, { type: 'frame', name, width: 1366, height: 900, layout: 'horizontal', fill: solid(SCRIM[T.key]), clipContent: true });
  box(root, { width: 'fill_container', height: 'fill_container' });
  const d = box(root, Object.assign({ width: 1160, height: 'fill_container', layout: 'vertical', fill: solid(T.card) }, T.stroke ? { stroke: T.stroke } : {}));
  const h = box(d, { width: 'fill_container', height: 60, layout: 'horizontal', alignItems: 'center', gap: 12, padding: [0, 24] });
  icon(h, 'x', 18, T.sub, false); tx(h, '核对聊天 · Gulf Star Trading LLC', { fontSize: 16, fontWeight: 600, fill: solid(T.ink) }); tx(h, 'WhatsApp · 4 张截图 · 14 条', { fontSize: 13, fill: solid(T.sub) });
  hr(d);
  const al = box(d, { width: 'fill_container', height: 48, layout: 'horizontal', gap: 10, alignItems: 'center', padding: [0, 24], fill: solid(T.st.warn[1]) });
  icon(al, 'triangle-alert', 16, INK[T.key].warn); tx(al, '3 处要确认', { fontSize: 14, fontWeight: 600, fill: solid(T.ink) }); tx(al, '2 处日期、1 条看不清', { fontSize: 13, fill: solid(T.body), width: 'fill_container' }); U.textBtn(al, '下一处', 'arrow-down', INK[T.key].warn);
  const m = box(d, { width: 'fill_container', height: 'fill_container', layout: 'horizontal', clipContent: true });
  const L = box(m, { width: 420, height: 'fill_container', layout: 'vertical', gap: 12, padding: [16, 24], fill: solid(T.tonal) });
  const lh = box(L, { width: 'fill_container', layout: 'horizontal', gap: 4, alignItems: 'center' }); tx(lh, '原截图', { fontSize: 14, fontWeight: 600, fill: solid(T.ink), width: 'fill_container' }); U.iconBtn(lh, 'chevron-left', { bg: T.tonal }); tx(lh, '2 / 4', { fontSize: 13, fontFamily: NUM, fill: solid(T.body) }); U.iconBtn(lh, 'chevron-right', { bg: T.tonal }); U.iconBtn(lh, 'zoom-in', { bg: T.tonal });
  shot(U, L, 372, 590, SHOT2, { r: 8 });
  const R = box(m, { width: 'fill_container', height: 'fill_container', layout: 'vertical', gap: 12, padding: [16, 24], clipContent: true });
  const W = 440;
  const who = box(R, { width: 'fill_container', layout: 'horizontal', alignItems: 'center' }); tx(who, '客户 · Omar Nasser', { fontSize: 13, fontWeight: 600, fill: solid(T.body), width: 'fill_container' }); tx(who, '我们 · Mia', { fontSize: 13, fontWeight: 600, fill: solid(T.body) });
  const ask = (t, d, opts) => { const k = box(R, { width: 'fill_container', layout: 'horizontal', gap: 10, alignItems: 'center', padding: [8, 14], cornerRadius: 8, stroke: { thickness: 1, fill: solid(INK[T.key].warn) } });
    icon(k, 'calendar', 16, INK[T.key].warn); const at = box(k, { width: 'fill_container', layout: 'vertical', gap: 2 }); tx(at, t, { fontSize: 14, fontWeight: 600, fill: solid(T.ink) }); tx(at, d, { fontSize: 12, fill: solid(T.sub) });
    for (const o of opts) U.btn(k, o, null, { h: 32, fs: 13 }); U.textBtn(k, '其他', null, T.body); };
  ask('下面 1 条是哪天的？', '截图顶部的日期不一定准，请核对', ['12-10 周四', '12-11 周五']);
  bubble(U, T, R, { me: 1, x: "You're welcome.", t: '22:42' }, W);
  ask('下面 3 条是哪天的？', '时间从 22:42 变成 00:46，可能跨天了', ['12-11 周五', '12-12 周六']);
  bubble(U, T, R, { x: 'I also need a quote for ATV320U15N4B, 10 pcs.', t: '00:46', on: 1 }, W);
  bubble(U, T, R, { x: '图片', img: 1, t: '00:51' }, W);
  bubble(U, T, R, { me: 1, x: 'Got it, Omar.', t: '09:09' }, W);
  dayLine(U, T, R, '12-13 周日');
  bubble(U, T, R, { me: 1, q: 'I also need a quote for ATV320U15N4B…', x: 'ATV320U15N4B: USD 118.00, in stock, 3 days. Total USD 1,180.00', t: '10:48', tag: ['看不清，请对照', 'warn'] }, W);
  bubble(U, T, R, { x: 'Too high. My other supplier offers 105.', t: '10:52' }, W);
  hr(d);
  const f = box(d, { width: 'fill_container', height: 64, layout: 'horizontal', gap: 8, alignItems: 'center', padding: [0, 24] });
  tx(f, '保存后不能再改', { fontSize: 13, fill: solid(T.sub), width: 'fill_container' }); U.textBtn(f, '放弃这次上传', null, T.body); U.primaryBtn(f, '保存，去记跟进');
}

// ———— H6 核对时的提醒与修改
function reviewCases(T, name) {
  const U = more(T); const { tx, box, icon, card, label } = U;
  const root = I(null, { type: 'frame', name, width: 1138, height: 770, layout: 'vertical', gap: 28, padding: [32, 32], fill: solid(T.page) });
  const line = () => box(root, { width: 'fill_container', layout: 'horizontal', gap: 24, alignItems: 'start' });
  const cell = (p, t, build) => { const c = box(p, { width: 'fill_container', layout: 'vertical', gap: 10 }); tx(c, t, { fontSize: 13, fontWeight: 600, fill: solid(T.sub) }); const k = card(c, { width: 'fill_container', layout: 'vertical', gap: 12, padding: [18, 18] }); build(k); };
  const a = line();
  cell(a, '改一条', (k) => {
    const e = box(k, { width: 'fill_container', layout: 'horizontal', gap: 12, alignItems: 'end' });
    const c0 = fieldCol(U, T, e, 'fit_content', '谁说的'); segBar(U, T, c0, ['客户', '我们'], '我们', 34);
    const c1 = fieldCol(U, T, e, 'fill_container', '日期'); sel(U, T, c1, '2026-12-13', { noArrow: 1, ic: 'calendar' });
    const c2 = fieldCol(U, T, e, 110, '时间'); sel(U, T, c2, '10:48', { noArrow: 1 });
    const c3 = fieldCol(U, T, k, 'fill_container', '内容'); U.area(c3, 'ATV320U15N4B: USD 118.00, in stock, 3 days. Total USD 1,180.00', { focus: 1 });
    const f = box(k, { width: 'fill_container', layout: 'horizontal', gap: 8 }); grow(U, f); U.btn(f, '取消', null, { h: 32, fs: 13 }); U.btn(f, '完成', 'check', { h: 32, fs: 13 });
  });
  cell(a, '聊天对象和客户对不上', (k) => {
    note(U, T, k, 'user-x', '截图里是 Ali Hassan，这位客户的联系人里没有这个名字和电话', st(T, 'warn'));
    const cb = box(k, { layout: 'horizontal', gap: 8, alignItems: 'center' }); U.check(cb, false); tx(cb, '已核对，就是这位客户', { fontSize: 14, fill: solid(T.body) });
    const f = box(k, { width: 'fill_container', layout: 'horizontal', gap: 8 }); grow(U, f); U.btn(f, '换客户'); U.disabledBtn(f, '保存，去记跟进');
  });
  const b = line();
  cell(b, '有些已经上传过', (k) => {
    note(U, T, k, 'copy-check', '30 条以前上传过，已跳过；这次新增 12 条');
    const r = box(k, { width: 'fill_container', layout: 'horizontal', gap: 10, alignItems: 'center' }); const m = box(r, { width: 'fill_container', layout: 'vertical' }); bubble(U, T, m, { x: 'Ok, thanks', t: '没有时间', tag: ['可能已上传过', 'warn'] }, 300, { read: 1 });
    U.btn(r, '保留', null, { h: 32, fs: 13 }); U.btn(r, '去掉', null, { h: 32, fs: 13 });
  });
  cell(b, '全部上传过', (k) => {
    const c = box(k, { width: 'fill_container', layout: 'vertical', gap: 8, alignItems: 'center', padding: [14, 0] }); icon(c, 'circle-check', 28, INK[T.key].ok, false); tx(c, '这些聊天都已经上传过', { fontSize: 16, fontWeight: 600, fill: solid(T.ink) }); tx(c, '没有新内容要保存', { fontSize: 13, fill: solid(T.sub) });
    const r = box(c, { layout: 'horizontal', gap: 8, padding: [6, 0, 0, 0] }); U.btn(r, '关闭'); U.primaryBtn(r, '查看聊天记录');
  });
  const d = line();
  cell(d, '消息没截全', (k) => { bubble(U, T, k, { x: 'We can accept 30% deposit, but the balance should be', t: '11:05', tag: ['不完整', 'warn'] }, 420, { read: 1 }); });
  cell(d, '日期没选就点保存：跳到第一处', (k) => {
    const q = box(k, { width: 'fill_container', layout: 'horizontal', gap: 10, alignItems: 'center', padding: [10, 14], cornerRadius: 8, stroke: { thickness: 1.5, fill: solid(INK[T.key].err) } });
    icon(q, 'calendar', 16, INK[T.key].err); tx(q, '下面 3 条是哪天的？', { fontSize: 14, fontWeight: 600, fill: solid(T.ink), width: 'fill_container' }); U.btn(q, '12-11 周五', null, { h: 32, fs: 13 }); U.btn(q, '12-12 周六', null, { h: 32, fs: 13 });
    tx(k, '还有 3 条没有日期，选好才能保存', { fontSize: 12, fill: solid(INK[T.key].err) });
  });
}

// ———— H7 记一次跟进：聊天已带入
function followup(T, name) {
  const root = scrimRoot(T, name, 1000, 960); const U = more(T); const { tx, box, icon, label } = U;
  const { b, f } = U.modal(root, '记一次跟进 · Gulf Star Trading LLC', 720);
  const ok = box(b, { width: 'fill_container', layout: 'horizontal', gap: 10, alignItems: 'center', padding: [10, 14], cornerRadius: 8, fill: solid(T.tonal) });
  icon(ok, 'circle-check', 16, INK[T.key].ok); tx(ok, '聊天已保存 14 条', { fontSize: 14, fontWeight: 600, fill: solid(T.ink) }); tx(ok, 'WhatsApp · 12-11 至 12-13', { fontSize: 13, fill: solid(T.sub), width: 'fill_container' }); U.textBtn(ok, '查看', null, T.body);
  const dl = box(b, { layout: 'horizontal', gap: 8 }); label(dl, 'S4 已报价 · FWQT20261213002 · USD 1,180.00', T.st.neu);
  const s = box(b, { width: 'fill_container', layout: 'vertical', gap: 6, padding: [12, 14], cornerRadius: 10, fill: solid(T.st.info[1]) });
  const sh = box(s, { layout: 'horizontal', gap: 6, alignItems: 'center' }); icon(sh, 'sparkles', 14, T.key === 'light' ? '#006C9C' : '#61F3F3'); tx(sh, 'AI 摘要（可修改）', { fontSize: 12, fill: solid(T.key === 'light' ? '#006C9C' : '#61F3F3') });
  para(U, s, '客户要 10 台 ATV320U15N4B。我们报 USD 118.00，现货 3 天；客户嫌贵，说另一家报 USD 105。', T.ink, 14);
  secTitle(U, T, b, '客户情况');
  const cs = box(b, { layout: 'horizontal', gap: 24, alignItems: 'center' }); for (const [t, on] of [['客户给了反馈', 1], ['客户在谈条件', 1], ['没回复', 0]]) { const c = box(cs, { layout: 'horizontal', gap: 8, alignItems: 'center' }); U.check(c, on); tx(c, t, { fontSize: 14, fill: solid(T.body) }); }
  secTitle(U, T, b, '主要卡点（单选，可不选）');
  const bl = box(b, { layout: 'horizontal', gap: 8 }); for (const t of ['价格', '交期', '付款', '信任', '技术']) chip(U, T, bl, t, t === '价格');
  secTitle(U, T, b, '下一步要做什么', 1);
  const ai = box(b, { layout: 'horizontal', gap: 8, alignItems: 'center' }); tx(ai, 'AI 建议', { fontSize: 12, fill: solid(T.sub) }); chip(U, T, ai, '问清 USD 105 是不是全新原装', true); chip(U, T, ai, '请采购确认能否降到 USD 110', false);
  sel(U, T, b, '问清 USD 105 是不是全新原装', { noArrow: 1 });
  secTitle(U, T, b, '什么时候', 1);
  const wl = box(b, { layout: 'horizontal', gap: 8 }); for (const t of ['今天', '明天', '3 天后', '下周', '选日期']) chip(U, T, wl, t, t === '今天');
  secTitle(U, T, b, '方式');
  const cl = box(b, { layout: 'horizontal', gap: 8 }); for (const t of ['WhatsApp', '邮件', '电话', '其他']) chip(U, T, cl, t, t === 'WhatsApp');
  tx(f, '保存后商机推进到 S6', { fontSize: 12, fill: solid(T.sub), width: 'fill_container' }); U.btn(f, '先不记'); U.primaryBtn(f, '保存');
}

// ———— H8 / H9 客户详情里的聊天记录
function record(T, name) {
  const U = more(T); const { tx, box, icon, card, hr, label } = U;
  const root = I(null, { type: 'frame', name, width: 1138, height: 950, layout: 'vertical', gap: 16, padding: [32, 32], fill: solid(T.page) });
  const h = box(root, { width: 'fill_container', layout: 'horizontal', alignItems: 'center', gap: 8 });
  const hl = box(h, { width: 'fill_container', layout: 'vertical', gap: 6 }); tx(hl, 'Gulf Star Trading LLC', { fontSize: 20, fontWeight: 600, fill: solid(T.ink) }); tx(hl, 'CUS01302 · 阿曼 · 业务员 陈晨 · 当地 06:20', { fontSize: 13, fill: solid(T.sub) });
  U.textBtn(h, 'AI 背调', 'sparkles'); U.textBtn(h, '编辑', 'pencil'); U.primaryBtn(h, '记一次跟进', 'pencil');
  const cols = box(root, { width: 'fill_container', layout: 'horizontal', gap: 16, alignItems: 'start' });
  const main = box(cols, { width: 'fill_container', layout: 'vertical', gap: 16 });
  const fc = card(main, { width: 'fill_container', layout: 'horizontal', gap: 10, alignItems: 'center', padding: [14, 20] });
  icon(fc, 'message-square', 16, P); tx(fc, '跟进', { fontSize: 16, fontWeight: 600, fill: solid(T.ink) }); label(fc, 'S6 商务谈判', T.st.neu); tx(fc, '下一步：问清 USD 105 是不是全新原装 · 今天', { fontSize: 13, fill: solid(INK[T.key].err), width: 'fill_container' }); U.btn(fc, '展开', 'chevron-down', { h: 32, fs: 13 });
  const c = card(main, { width: 'fill_container', layout: 'vertical', gap: 14, padding: [18, 20] });
  const ch = box(c, { width: 'fill_container', layout: 'horizontal', gap: 10, alignItems: 'center' });
  icon(ch, 'messages-square', 16, P); tx(ch, '聊天记录', { fontSize: 16, fontWeight: 600, fill: solid(T.ink) }); tx(ch, '56 条', { fontSize: 13, fill: solid(T.sub), width: 'fill_container' }); U.btn(ch, '上传聊天', 'upload', { h: 32, fs: 13 });
  const flt = box(c, { width: 'fill_container', layout: 'horizontal', gap: 10, alignItems: 'center' }); segBar(U, T, flt, ['全部', 'WhatsApp 44', '阿里巴巴国际站 12'], '全部'); grow(U, flt); icon(flt, 'info', 14, T.faint); tx(flt, '业务员上传，可能不完整', { fontSize: 12, fill: solid(T.sub) });
  hr(c);
  const batch = (t, who, extra) => { const r = box(c, { width: 'fill_container', layout: 'horizontal', gap: 8, alignItems: 'center', padding: [8, 12], cornerRadius: 8, fill: solid(T.tonal) }); label(r, 'WhatsApp', T.st.neu); tx(r, t, { fontSize: 13, fontWeight: 600, fill: solid(T.ink) }); tx(r, who, { fontSize: 12, fill: solid(T.sub), width: 'fill_container' }); if (extra) tx(r, extra, { fontSize: 12, fill: solid(T.sub) }); U.textBtn(r, '看原图', 'image', T.body); U.iconBtn(r, 'ellipsis', { bg: T.tonal }); };
  const W = 440;
  const mr = box(c, { width: 'fill_container', layout: 'horizontal', justifyContent: 'center' }); U.textBtn(mr, '加载更早的 51 条');
  batch('12-11 至 12-13', '陈晨 12-21 10:20 上传 · 14 条', '改过 1 · 删除 2');
  dayLine(U, T, c, '12-12 周六');
  bubble(U, T, c, { x: 'I also need a quote for ATV320U15N4B, 10 pcs.', t: '00:46' }, W, { read: 1 });
  bubble(U, T, c, { x: '图片', img: 1, t: '00:51' }, W, { read: 1 });
  bubble(U, T, c, { me: 1, x: 'Got it, Omar.', t: '09:09' }, W, { read: 1 });
  dayLine(U, T, c, '12-13 周日');
  bubble(U, T, c, { me: 1, q: 'I also need a quote for ATV320U15N4B…', x: 'ATV320U15N4B: USD 118.00, in stock, 3 days. Total USD 1,180.00', t: '10:48', tag: ['改过', ''] }, W, { read: 1 });
  bubble(U, T, c, { x: 'Too high. My other supplier offers 105.', t: '10:52' }, W, { read: 1 });
  const side = box(cols, { width: 260, layout: 'vertical', gap: 16 });
  const s1 = card(side, { width: 'fill_container', layout: 'vertical', gap: 12, padding: [18, 18] }); tx(s1, '联系人', { fontSize: 16, fontWeight: 600, fill: solid(T.ink) });
  tx(s1, 'Omar Nasser', { fontSize: 14, fill: solid(T.ink) }); tx(s1, '采购经理 · WhatsApp', { fontSize: 13, fill: solid(T.sub) });
  const s2 = card(side, { width: 'fill_container', layout: 'vertical', gap: 12, padding: [18, 18] }); tx(s2, '负责与归属', { fontSize: 16, fontWeight: 600, fill: solid(T.ink) });
  for (const [k, v] of [['业务员', '陈晨'], ['来源渠道', '阿里巴巴国际站'], ['首次接触', '2026-12-02']]) { const r = box(s2, { width: 'fill_container', layout: 'horizontal' }); tx(r, k, { fontSize: 13, fill: solid(T.sub), width: 72 }); tx(r, v, { fontSize: 13, fill: solid(T.ink) }); }
}

// ———— H10 入口与撤销
function entries(T, name) {
  const U = more(T); const { tx, box, icon, card, label } = U;
  const root = I(null, { type: 'frame', name, width: 1138, height: 640, layout: 'vertical', gap: 28, padding: [32, 32], fill: solid(T.page) });
  const line = () => box(root, { width: 'fill_container', layout: 'horizontal', gap: 24, alignItems: 'start' });
  const cell = (p, t, build, w) => { const c = box(p, { width: w || 'fill_container', layout: 'vertical', gap: 10 }); tx(c, t, { fontSize: 13, fontWeight: 600, fill: solid(T.sub) }); build(c); };
  const a = line();
  cell(a, '客户跟进：客户行、待办卡片的「…」里', (c) => {
    const k = card(c, { width: 'fill_container', layout: 'horizontal', gap: 10, alignItems: 'center', padding: [14, 16] }); const m = box(k, { width: 'fill_container', layout: 'vertical', gap: 4 }); tx(m, 'Gulf Star Trading LLC', { fontSize: 14, fontWeight: 600, fill: solid(T.ink) }); tx(m, 'S4 已报价 · 今天跟进', { fontSize: 12, fill: solid(T.sub) }); U.btn(k, '记跟进', null, { h: 32, fs: 13 }); U.iconBtn(k, 'ellipsis', { on: 1 });
    const mr = box(c, { width: 'fill_container', layout: 'horizontal', justifyContent: 'end' }); U.menu(mr, [['upload', '上传聊天', { hover: 1 }], ['check', '已跟进'], ['clock', '延后']], 180);
  });
  cell(a, '跟进时间线：能跳到这段聊天', (c) => {
    const k = card(c, { width: 'fill_container', layout: 'vertical', gap: 8, padding: [16, 18] }); const h = box(k, { width: 'fill_container', layout: 'horizontal', gap: 8, alignItems: 'center' }); icon(h, 'message-square', 14, T.sub); tx(h, 'WhatsApp · 客户在谈条件', { fontSize: 14, fontWeight: 600, fill: solid(T.ink) }); label(h, 'S4 → S6', st(T, 'ok')); grow(U, h); tx(h, '陈晨 记录', { fontSize: 12, fill: solid(T.sub) });
    para(U, k, '客户嫌 USD 118.00 贵，说另一家报 USD 105。', T.body, 13); const l = box(k, { layout: 'horizontal', gap: 8, alignItems: 'center' }); label(l, '价格', st(T, 'err')); tx(l, '下一步 问清是不是全新原装 · 12-21', { fontSize: 12, fill: solid(T.sub) }); lnk(U, k, '看聊天 · 14 条', 'messages-square');
  });
  const b = line();
  cell(b, '点「改过」：看识别出的原文', (c) => {
    const k = card(c, { width: 'fill_container', layout: 'vertical', gap: 10, padding: [16, 18], effects: T.key === 'light' ? MODAL_SH : [] });
    for (const [t, v, o] of [['AI 识别的', 'Total USD 1,160.00', 1], ['改成', 'Total USD 1,180.00', 0]]) { const r = box(k, { width: 'fill_container', layout: 'horizontal', gap: 8, alignItems: 'center' }); tx(r, t, { fontSize: 13, fill: solid(T.sub), width: 76 }); tx(r, v, { fontSize: 14, fontFamily: NUM, fill: solid(o ? T.sub : T.ink) }); }
    tx(k, '陈晨 · 12-21 10:20', { fontSize: 12, fill: solid(T.sub) }); lnk(U, k, '看原图', 'image', T.body);
  });
  cell(b, '撤销：只有上传人看得到这个操作', (c) => {
    const { b: mb, f } = U.modal(c, '撤销这次上传？', 'fill_container'); para(U, mb, '14 条聊天不再显示。已经写好的跟进记录不受影响。', T.body, 14); grow(U, f); U.btn(f, '取消'); const r = box(f, { layout: 'horizontal', alignItems: 'center', height: 36, padding: [0, 16], cornerRadius: 8, fill: solid('#D92D20') }); tx(r, '撤销上传', { fontWeight: 500, fill: solid('#FFFFFF') });
  });
  const d = line();
  cell(d, '撤销以后', (c) => { const k = card(c, { width: 'fill_container', layout: 'horizontal', gap: 8, alignItems: 'center', padding: [12, 16] }); label(k, '已撤销', T.st.neu); tx(k, 'WhatsApp · 14 条 · 陈晨 12-21 10:20 上传，11:05 撤销', { fontSize: 13, fill: solid(T.sub) }); });
  cell(d, '还没有聊天', (c) => { const k = card(c, { width: 'fill_container', layout: 'horizontal', gap: 10, alignItems: 'center', padding: [10, 16] }); tx(k, '还没有聊天记录', { fontSize: 14, fill: solid(T.sub), width: 'fill_container' }); U.btn(k, '上传聊天', 'upload', { h: 32, fs: 13 }); });
}

// ———— H11 团队视图：待补聊天
function team(T, name) {
  const U = more(T); const { tx, box, icon, card, hr } = U;
  const root = I(null, { type: 'frame', name, width: 1138, height: 830, layout: 'vertical', gap: 16, padding: [32, 32], fill: solid(T.page) });
  const h = box(root, { width: 'fill_container', height: 40, layout: 'horizontal', gap: 12, alignItems: 'center' }); tx(h, '客户跟进', { fontSize: 20, fontWeight: 600, fill: solid(T.ink), width: 'fill_container' }); segBar(U, T, h, ['我的', '团队'], '团队'); segBar(U, T, h, ['本周', '上周', '本月'], '本周');
  const top = box(root, { width: 'fill_container', layout: 'horizontal', gap: 16, alignItems: 'start' });
  const o = card(top, { width: 'fill_container', height: 276, layout: 'vertical', gap: 12, padding: [18, 20] }); tx(o, '按负责人', { fontSize: 16, fontWeight: 600, fill: solid(T.ink) });
  table(U, T, o, [{ t: '负责人', w: 'fill_container' }, { t: '今天要跟', w: 80, r: 1, num: 1 }, { t: '逾期客户', w: 80, r: 1, num: 1 }, { t: '跟进次数', w: 80, r: 1, num: 1 }], [{ cells: ['陈晨', '8', '1', '32'] }, { cells: ['李娜', '6', '0', '41'] }, { cells: ['王芳', '11', '4', '17'] }], { h: 46 });
  const e = card(top, { width: 'fill_container', height: 276, layout: 'vertical', gap: 12, padding: [18, 20] }); tx(e, '需要主管看一眼', { fontSize: 16, fontWeight: 600, fill: solid(T.ink) });
  [['Harbor Marine', 'S5 报价反馈 · 王芳', '逾期 5 天', 'err'], ['Delta Industrial', 'S4 已报价 · 王芳', '连续延后 3 次', 'warn'], ['Snapline Supplies', 'F3 供应跟进 · 陈晨', '停留 9 天', 'warn']].forEach(([a, b, t, k], i) => { const r = box(e, { width: 'fill_container', height: 50, layout: 'horizontal', gap: 8, alignItems: 'center' }); const m = box(r, { width: 'fill_container', layout: 'vertical', gap: 3 }); tx(m, a, { fontSize: 14, fill: solid(T.ink) }); tx(m, b, { fontSize: 12, fill: solid(T.sub) }); U.label(r, t, st(T, k)); if (i < 2) hr(e); });
  const c = card(root, { width: 'fill_container', layout: 'vertical', gap: 12, padding: [18, 20] });
  const ch = box(c, { width: 'fill_container', layout: 'horizontal', gap: 8, alignItems: 'center' }); tx(ch, '待补聊天', { fontSize: 16, fontWeight: 600, fill: solid(T.ink) }); tx(ch, '7 位客户', { fontSize: 13, fill: solid(T.sub) }); icon(ch, 'info', 14, T.faint); tx(ch, '近 30 天记了 WhatsApp 跟进，没有上传聊天', { fontSize: 12, fill: solid(T.sub), width: 'fill_container' }); segBar(U, T, ch, ['全部 7', '王芳 5', '陈晨 2', '李娜 0'], '全部 7');
  const lk = (t) => (x) => tx(x, t, { fontSize: 14, fontWeight: 500, fill: solid(T.ink) });
  table(U, T, c, [{ t: '客户', w: 'fill_container' }, { t: '负责人', w: 90 }, { t: '最近 WhatsApp 跟进', w: 180, num: 1 }, { t: '跟进里写的', w: 330 }, { t: '近 30 天', w: 80, r: 1, num: 1 }], [
    { cells: [lk('Harbor Marine'), '王芳', '12-20 16:40', '客户说在走内部审批', '4 次'] }, { cells: [lk('Delta Industrial'), '王芳', '12-19 09:15', '没回复', '3 次'] },
    { cells: [lk('Nordic Pump AS'), '陈晨', '12-18 14:02', '客户要阶梯价', '2 次'] }, { cells: [lk('Atlas Automation'), '王芳', '12-17 11:30', '没回复', '5 次'] }, { cells: [lk('Lagos Power Ltd'), '陈晨', '12-15 17:25', '等客户确认付款', '1 次'] }], { h: 50 });
  const mr = box(c, { width: 'fill_container', layout: 'horizontal', justifyContent: 'center' }); U.textBtn(mr, '全部查看');
}

upShots(LIGHT, 'H1 上传聊天-截图-浅色');
upFile(LIGHT, 'H2 上传聊天-导出文件-浅色');
states(LIGHT, 'H3 上传与识别的各种状态-浅色');
review(LIGHT, 'H4 核对聊天-浅色');
review(DARK, 'H5 核对聊天-深色');
reviewCases(LIGHT, 'H6 核对时的提醒与修改-浅色');
followup(LIGHT, 'H7 保存后带出记一次跟进-浅色');
record(LIGHT, 'H8 客户详情-聊天记录-浅色');
record(DARK, 'H9 客户详情-聊天记录-深色');
entries(LIGHT, 'H10 入口与撤销-浅色');
team(LIGHT, 'H11 团队视图-待补聊天-浅色');
upMd(LIGHT, 'H12 上传聊天-阿里国际站文件-浅色');
mine(LIGHT, 'H13 今日待办-自己的待补聊天-浅色');
