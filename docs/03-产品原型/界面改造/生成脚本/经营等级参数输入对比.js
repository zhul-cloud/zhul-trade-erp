// 系统参数「经营等级」分界、权重怎么填（R50 三个方案对比、R51 推荐方案的校验与深色；UI-139 第 5 批）
// 画「编辑配置」弹窗本身（宽 520，与 system/config/index.tsx 一致），令牌取自 src/theme/palette.ts（琥珀主题）。
// 配置键、名称、说明、默认值取自迁移 V1.4.7__customer_profile.sql；规则取自 RfmCalculator 与 CustomerGradeSettings.check。
try {
const CN = 'Noto Sans SC', NUM = 'Public Sans', MONO = 'JetBrains Mono';
const S = (c) => [{ type: 'solid', color: c }];
const THEMES = {
  light: { dark: false, card: '#FFFFFF', inset: '#F7F8FA', line: '#E5E8EB', control: '#D3D5D8', ink: '#212B36', sub: '#3E4750', mute: '#637381', faint: '#919EAB',
    primary: '#FDA92D', link: '#FDA92D', red: '#FF5630', mask: '#8A9099' },
  dark: { dark: true, card: '#1A1A1A', inset: '#232323', line: '#2A2A2A', control: '#4A4A4A', ink: '#F5F5F5', sub: '#E0E0E0', mute: '#A0A0A0', faint: '#6E6E6E',
    primary: '#FDA92D', link: '#FDA92D', red: '#FF6A47', mask: '#050505' },
};
let T = THEMES.light;
const SHADOW = [{ type: 'shadow', offsetX: 0, offsetY: 0, blur: 2, spread: 0, color: 'rgba(145,158,171,0.24)' }, { type: 'shadow', offsetX: -24, offsetY: 24, blur: 48, spread: -8, color: 'rgba(145,158,171,0.24)' }];

const tx = (p, content, o = {}) => {
  const c = o.c || T.sub;
  const n = { type: 'text', name: 'fill=' + c, content, fontFamily: o.mono ? MONO : o.num ? NUM : CN, fontSize: o.s || 14, fontWeight: o.w || 400, lineHeight: o.lh || 1.5, fill: S(c) };
  if (o.width) { n.width = o.width; n.textGrowth = 'fixed-width'; }
  return I(p, n);
};
const box = (p, o) => I(p, Object.assign({ type: 'frame', width: 'fit_content', height: 'fit_content' }, o));
const H = (p, gap, o) => box(p, Object.assign({ layout: 'horizontal', gap: gap || 0, alignItems: 'center' }, o));
const V = (p, gap, o) => box(p, Object.assign({ layout: 'vertical', gap: gap || 0 }, o));
const ic = (p, n, s, c) => { const w = box(p, { width: s, height: s + 2, layout: 'vertical', justifyContent: 'end' }); return I(w, { type: 'icon_font', name: 'fill=' + c, iconFontName: n, width: s, height: s, fill: S(c) }); };
const fill = (p) => box(p, { width: 'fill_container', height: 1 });

const intro = (root, title, para) => { tx(root, title, { s: 20, w: 600, c: '#212B36' }); tx(root, para, { s: 13, c: '#3E4750', width: 1760, lh: 1.7 }); };
const variant = (row, title, good, note, build) => {
  const col = V(row, 10, { width: 568 });
  const h = H(col, 8); tx(h, title, { s: 16, w: 600, c: '#212B36' });
  if (good) { const b = H(h, 0, { height: 22, padding: [0, 8], cornerRadius: 4, fill: S('#DCF6E5') }); tx(b, '推荐', { s: 12, w: 600, c: '#118D57' }); }
  tx(col, note, { s: 13, c: '#3E4750', width: 568, lh: 1.7 });
  build(col);
};

// 编辑配置弹窗：上面凹格列配置信息，下面配置值，页脚取消 / 保存
const modal = (p, cfg, build, withRemark) => {
  const bg = V(p, 0, { width: 568, padding: 24, fill: S(T.mask), cornerRadius: 12 });
  const m = V(bg, 20, { width: 520, padding: [20, 24], cornerRadius: 10, fill: S(T.card), effects: T.dark ? [] : SHADOW, stroke: T.dark ? { thickness: 1, align: 'inside', fill: S(T.line) } : undefined });
  const h = H(m, 0, { width: 472 }); tx(h, '编辑配置', { s: 16, w: 600, c: T.ink }); fill(h); ic(h, 'x', 18, T.mute);
  const g = V(m, 6, { width: 472, padding: 16, cornerRadius: 10, fill: S(T.inset), stroke: { thickness: 1, align: 'inside', fill: S(T.line) } });
  for (const [k, v, mono] of [['配置键', cfg.key, true], ['配置名称', cfg.name], ['类型', '字符串'], ['来源', '内置']]) {
    const r = H(g, 0, { width: 440 }); tx(r, k, { s: 12, c: T.mute }); fill(r); tx(r, v, { s: 13, w: 600, c: T.ink, mono });
  }
  if (withRemark) tx(g, cfg.remark, { s: 12, c: T.mute, width: 440 });
  const f = V(m, 8, { width: 472 });
  tx(f, '配置值', { s: 14, c: T.sub });
  build(f);
  const ft = H(m, 8, { width: 472, justifyContent: 'end' });
  const c = H(ft, 0, { height: 36, padding: [0, 16], cornerRadius: 8, stroke: { thickness: 1, align: 'inside', fill: S(T.control) } }); tx(c, '取消', { c: T.ink });
  const ok = H(ft, 0, { height: 36, padding: [0, 16], cornerRadius: 8, fill: S(T.primary) }); tx(ok, '保存', { c: '#FFFFFF', w: 600 });
};
const input = (p, w, value, o = {}) => {
  const b = H(p, 6, { width: w, height: 36, padding: [0, 11], cornerRadius: 8, fill: S(T.card), stroke: { thickness: 1, align: 'inside', fill: S(o.err ? T.red : T.control) } });
  if (o.prefix) tx(b, o.prefix, { s: 14, c: T.mute, num: true });
  tx(b, value, { s: 14, c: T.ink, num: !o.mono, mono: o.mono });
  fill(b);
  if (o.suffix) tx(b, o.suffix, { s: 14, c: T.mute });
  return b;
};
// 分段输入：每段上面小标题，框内前缀 ≤ / ≥ 表示是上限还是下限，后缀单位
const segments = (f, labels, values, o = {}) => {
  const gap = 8, w = Math.floor((472 - gap * (labels.length - 1)) / labels.length);
  const r = H(f, gap, { width: 472, alignItems: 'start' });
  labels.forEach((l, i) => {
    const c = V(r, 4, { width: w });
    tx(c, l, { s: 12, c: T.mute });
    input(c, w, values[i], { prefix: o.prefix, suffix: o.suffix, err: o.errAt && o.errAt.includes(i) });
  });
  if (o.error) tx(f, o.error, { s: 14, c: T.red, width: 472 });
  tx(f, o.hint, { s: 14, c: T.mute, width: 472 });
};

const R_CFG = { key: 'customer.grade.recency-days', name: '经营等级 R 分界（天）', remark: '距最近订单天数，依次为 5/4/3/2 分的上限，超过最后一个为 1 分' };
const F_CFG = { key: 'customer.grade.frequency-orders', name: '经营等级 F 分界（单）', remark: '近 12 个月订单数，依次为 5/4/3/2 分的下限，0 单为 1 分' };
const W_CFG = { key: 'customer.grade.weights', name: '经营等级权重 R,F,M', remark: '综合分数 = R×权重 + F×权重 + M×权重' };
const SCORE = ['5 分', '4 分', '3 分', '2 分'];
const R_HINT = '距最近订单不超过这个天数得对应分数，超过最后一个得 1 分';
const F_HINT = '近 12 个月订单数达到这个数得对应分数，都达不到得 1 分';

// ---------- R50 ----------
const R50 = I(null, { type: 'frame', name: 'R50 经营等级参数输入对比', layout: 'vertical', gap: 32, padding: [32, 40], width: 'fit_content', fill: S('#FFFFFF') });
intro(R50, '系统参数里经营等级的分界、权重怎么填（R50，UI-139 第 5 批）',
  '6 个经营等级参数（R、F、M 分界，权重，等级分界，跟进间隔）在库里都是逗号串，现在用普通文本框改。填成中文逗号、少一个数、顺序反了、权重加起来不是 1，保存都能成功，客户分级时悄悄退回默认值，设置和结果对不上。后端这次补了保存前校验；这里定界面怎么填。' +
  '参考：Ant Design 数字输入框（前缀 / 后缀写单位和比较符）、Stripe Radar 规则阈值（每个阈值单独一格，标明是「≥」还是「<」）、Shopify 运费分档（每档一行，上下限分开填）、HubSpot 评分规则（分数档位逐档列出）。示例：R 分界（天）。');
const row50 = H(R50, 24, { alignItems: 'start' });
variant(row50, 'A 现状：一个文本框填逗号串', false,
  '和其他字符串参数一样。代价：要记住四个数各对应几分、是上限还是下限、用英文逗号；填错只能等保存后被拒（这次后端补了校验之前是悄悄退回默认值）。',
  (col) => modal(col, R_CFG, (f) => input(f, 472, '30,90,180,365', { mono: true }), true));
variant(row50, 'B 每档一格，标明分数、比较符和单位（推荐）', true,
  '一个数一个数字框，上面写对应几分，框内前缀「≤」表示上限（R）、「≥」表示下限（F、M、等级分界），后缀写单位；下面一行说明怎么算、按什么顺序填。填写时就地校验，个数、范围、顺序、权重合计不对时就地说明，和后端同一套措辞。' +
  '配置信息里不再重复数据库里的说明（和输入框下的说明是同一件事），只留一处。理由：① 不用记格式，不会填错逗号；② 「5 分 ≤ 30 天」直接读得懂；③ 还是一个参数一个弹窗，不改系统参数页的结构。',
  (col) => modal(col, R_CFG, (f) => segments(f, SCORE, ['30', '90', '180', '365'], { prefix: '≤', suffix: '天', hint: R_HINT + '；从小到大填' }), false));
variant(row50, 'C 单独做一页「经营等级设置」', false,
  '把 6 个参数放在一页里一起改，旁边按当前客户试算 S/A/B/C 各有多少家。' +
  '代价：新做一页和试算接口，范围远超这次的页面级修正；系统参数页还会留着同样 6 行，两处能改。参数一年改不了几次，不值得单独一页，留作以后需要试算时再做。',
  (col) => {
    const c = V(col, 12, { width: 568, padding: 24, cornerRadius: 12, fill: S('#F4F6F8') });
    const k = V(c, 12, { width: 520, padding: [20, 24], cornerRadius: 10, fill: S(T.card), effects: SHADOW });
    tx(k, '经营等级设置', { s: 16, w: 600, c: T.ink });
    for (const [l, v] of [['R 分界（天）', '≤30 · ≤90 · ≤180 · ≤365'], ['F 分界（单）', '≥13 · ≥6 · ≥3 · ≥1'], ['M 分界（美元）', '≥9,000 · ≥4,700 · ≥4,000 · ≥1,800'], ['权重 R,F,M', '0.3 · 0.4 · 0.3'], ['等级分界 S,A,B', '≥4.5 · ≥3.5 · ≥2.5'], ['跟进间隔（天）', '7 · 14 · 30 · 60']]) {
      const r = H(k, 0, { width: 472, height: 36 }); tx(r, l, { s: 14, c: T.mute }); fill(r); tx(r, v, { s: 14, c: T.ink, num: true });
    }
    const t = H(k, 8, { width: 472, padding: [12, 16], cornerRadius: 8, fill: S(T.inset) });
    tx(t, '按现在的设置试算（数字为示意）：S 12 家 · A 37 家 · B 85 家 · C 140 家', { s: 13, c: T.sub });
  });

// ---------- R51 ----------
const R51 = I(null, { type: 'frame', name: 'R51 经营等级参数输入落地', layout: 'vertical', gap: 32, padding: [32, 40], width: 'fit_content', fill: S('#FFFFFF') });
intro(R51, '方案 B 的校验提示与深色（R51）',
  '校验在填写时就地显示，提示与后端 CustomerGradeSettings.check 同一措辞；出错的格子描红。权重三格加起来要等于 1，等级分界在 1–5 分之间，跟进间隔允许相等。F 最后一档至少 1 单、M 最后一档大于 0（0 单、没有销售额才是 1 分）。');
const row51 = H(R51, 24, { alignItems: 'start' });
variant(row51, '1 顺序填反', false, 'F 分界是下限，要从大到小填；填反时整组描红，提示怎么改。',
  (col) => modal(col, F_CFG, (f) => segments(f, SCORE, ['1', '3', '6', '13'], { prefix: '≥', suffix: '单', errAt: [0, 1, 2, 3], error: 'F 分界（单）要从大到小填，不能相等', hint: F_HINT + '；从大到小填' }), false));
variant(row51, '2 权重合计不是 1', false, '权重没有比较符和单位；合计不对时写出现在是多少。',
  (col) => modal(col, W_CFG, (f) => segments(f, ['R', 'F', 'M'], ['0.3', '0.3', '0.3'], { errAt: [0, 1, 2], error: '权重 R,F,M 加起来要等于 1（现在是 0.9）', hint: '综合分数 = R×权重 + F×权重 + M×权重；三个权重加起来要等于 1' }), false));
T = THEMES.dark;
variant(row51, '3 深色', false, '输入框为卡片底加 #4A4A4A 描边，前缀、后缀和说明为次要色。',
  (col) => modal(col, R_CFG, (f) => segments(f, SCORE, ['30', '90', '180', '365'], { prefix: '≤', suffix: '天', hint: R_HINT + '；从小到大填' }), false));
T = THEMES.light;
} catch (e) {
  I(null, { type: 'text', name: 'SCRIPT-ERROR', content: 'SCRIPT-ERROR ' + String(e && e.message || e), fontSize: 20 });
}
