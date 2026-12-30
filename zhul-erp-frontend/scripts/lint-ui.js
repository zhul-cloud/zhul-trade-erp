#!/usr/bin/env node
/**
 * 界面检查（openspec ui-redesign 设计第 4 节）：按新界面规范查出还没改的写法。
 *
 * 用法：
 *   npm run lint:ui                       扫描 src，有错误就失败（已并入 npm run lint）
 *   npm run lint:ui -- src/pages/sales    只扫描指定目录或文件（按当前目录解析），有错误就失败
 *   npm run lint:ui -- --by-domain        按业务域汇总（整理 migration-list.md 用）
 *   npm run lint:ui -- --json             输出 JSON
 *
 * 例外：在代码行尾，或单独一行注释写在它上一行：`lint-ui-ignore 规则名: 原因`。
 * 缺原因、规则名写错的例外报错，没用上的例外提示。确认弹窗（confirm）、警告条（Alert）、
 * Popconfirm 里的文字不检查。用 TypeScript 语法树判断注释、字符串和 JSX，不按文本猜。
 */
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');

const ROOT = path.resolve(__dirname, '..');

/**
 * 必须通过的范围。任务 7.1–7.7 按业务域逐个加入，2026-11-22 全部迁移完（任务 7.8），改为整个 src：
 * 任何新写的旧写法都会让检查失败，并随 `npm run lint` 在 CI 里拦下。
 */
const ENFORCED = ['src'];

/** 不扫描：多语言文案、生成目录 */
const SKIP_DIRS = new Set([
  '.umi',
  '.umi-production',
  '.umi-test',
  'locales',
  'node_modules',
]);
const SKIP_FILES = [/\.test\.[jt]sx?$/, /(^|[\\/])_mock\.[jt]s$/, /\.d\.ts$/];

const RULE_NAMES = new Set([
  'gradient',
  'cjk-weight',
  'font-scale',
  'choice-primary',
  'choice-card',
  'row-bg',
  'bank-label',
  'glow',
  'hardcoded-color',
  'old-header',
  'ibm-plex',
  'filler',
  'filler-maybe',
  'long-placeholder',
  'audit-columns',
  'pager',
  'plain-empty',
  'row-tint',
  'danger-confirm',
  'row-actions',
  'attr-tone',
  'antd-empty',
  'antd-icon',
  'primary-soft',
  'progress-color',
  'table-switch',
  'column-settings',
  'scroll-max-content',
  'page-tabs',
  'scope-switch',
  'currency-symbol',
  'num-align',
  'user-name',
  'ok-text',
  'toast-validate',
  'required-star',
  'mono-font',
  'confirm-prefix',
  'fail-toast',
  'summary-zero',
  'glossary',
  'internal-name',
  'doc-no-title',
  'antd-tag-color',
  'cancel-text',
  'minus-sign',
  'unit-digits',
  'profit-color',
  'list-race',
  'person-width',
  'date-width',
  'detail-width',
  'view-only-actions',
  'filter-placeholder',
  'count-left',
  'help-line',
  'one-primary',
  'disabled-reason',
  'link-button',
  'form-sections',
  'doc-columns',
  'empty-source',
  'info-unit-pill',
  'tab-label',
  'coming-soon',
  'protable-pager',
  'icon-click',
  'break-all',
  'segmented-label',
  'selection-label',
  'reason-danger',
  'protable-alert',
  'status-ink',
  'swallow-error',
  'filter-instant',
  'status-select',
  'status-count',
  'filter-unmarked',
  'stage-code',
  'formula-flat',
  'retry-close',
  'summary-late',
  'receipt-entry',
  'printed-remark',
  'search-highlight',
  'help-tip-text',
]);

/**
 * FilterCard 即查认得的筛选控件（ListLayout 的 INSTANT_CONTROLS 和带 filterPrefix / filterInstant 标记的组件），
 * 以及本就要输入的控件（文本、数字、数字范围）。给自定义选择器加了标记后把名字加进来（lint:ui filter-unmarked）
 */
const FILTER_CONTROLS = new Set([
  // 选中即确定
  'Select',
  'DatePicker',
  'DatePicker.RangePicker',
  'RangePicker',
  'Cascader',
  'TreeSelect',
  'Checkbox',
  'Checkbox.Group',
  'Radio.Group',
  'Segmented',
  'Switch',
  'StatusSelect',
  'BrandSelect',
  'ProvinceSelect',
  'SupplierPicker',
  // 要输入、回车或点「查询」
  'Input',
  'Input.Search',
  'InputNumber',
  'AutoComplete',
  'KeywordInput',
  'RangeInput',
]);

/**
 * 用词表（ui-design-patterns「用词表」，UI-139 C16）：界面文字里不用的说法 → 统一的说法。
 * 只查代码里的字符串和 JSX 文字，注释不查；确认框、警告条里的文字同样不查。改这里时同步规范里的用词表。
 * 第三项可选：匹配用的正则（默认按字面匹配第一项），只用来收窄范围，命中的文字仍须等于第一项。
 */
const GLOSSARY = [
  ['模版', '模板'],
  ['最后修改人', '更新人（与列表「更新」列同一个字段）'],
  ['最后修改时间', '更新时间'],
  [
    '资料未核对',
    '按阶段写「资料待补」「资料待核」；两阶段合起来的筛选写「资料未核」（FACTS_UNVERIFIED）',
  ],
  ['资料已核对', '资料已核（FACTS_VERIFIED）'],
  ['老供应商', '供应商（COUNTERPARTY_LABEL）'],
  ['平台店铺', '线上店铺（COUNTERPARTY_LABEL）'],
  ['上传内容包', '上传资料包 / 上传营销包（和打开它的按钮同名）'],
  ['修改出运信息', '修改运单与运费（按钮和弹窗同名）'],
  // 只查后面没写对象的「去添加」；「去添加供应商」这类写明对象的不报
  [
    '去添加',
    '写明添加什么，如「添加 EUR 账户」（按钮写动词 + 对象）',
    /去添加(?!\s*[\u4e00-\u9fa5A-Za-z0-9{$])/.source,
  ],
  ['结汇单列表', '结汇单（页签写对象名，不加「列表」）'],
  [
    '交快递',
    '交货代（状态、按钮、空态都用「交货代」；快递只用于快递公司、单号、运费等字段）',
  ],
  [
    '归一化',
    '业务说法：型号查重写「查重写法」「按 … 查重（不分大小写，忽略空格和符号）」，需求阶段写「待归类」',
  ],
];
const GLOSSARY_RE = new RegExp(
  GLOSSARY.map(([bad, , re]) => re ?? bad).join('|'),
);

/**
 * 类别、属性标签（不是流程状态）：用灰或属性色（blue / purple / magenta / indigo / plum / brown / olive），
 * 不用状态色（绿、橙、红、青、信息蓝、主题色有好坏或「选中」含义）；同一列不同取值颜色不重复靠评审看
 * （ui-redesign D75，推翻 S13 的「一律中性」）。
 * 名单取自 openspec/changes/archive/2026-12-30-ui-redesign/status-colors.md 归「中性」的标签，加现货、期货、新客户
 */
const ATTR_LABELS = [
  'AI 建议',
  'AI 生成',
  '业务员',
  '业务员自询',
  '主要',
  '代收',
  '兼职',
  '员工垫付',
  '售后补发',
  '售后退货',
  '客户指定',
  '客户指定货代',
  '已转样品',
  '战略客户',
  '无货',
  '未成交',
  '本公司',
  '核心',
  '线上',
  '线上店铺',
  '老客户',
  '新客户',
  '营销包',
  '采购入库',
  '默认',
  '对公',
  '对私',
  '上门取件',
  '费用',
  '现货',
  '期货',
];

/** 按行检查的文字类规则（在去掉注释后的代码上匹配）；text: 确认弹窗等豁免范围里不查 */
const LINE_RULES = [
  {
    id: 'gradient',
    level: 'error',
    message: '不用渐变（spec interface-style「颜色只表达功能」）',
    re: /\b(repeating-)?(linear|radial|conic)-gradient\(|create(Linear|Radial)Gradient\(/,
  },
  {
    id: 'glow',
    level: 'error',
    message: '不用发光效果（文字阴影、drop-shadow、0 0 Npx 外发光）',
    // 一组阴影开头（或逗号之后）是 0 0 且模糊不小于 6px：外发光；0 0 0 4px 这类焦点环不算
    re: /\btextShadow\b|text-shadow\s*:|drop-shadow\(|(boxShadow|box-shadow)\s*[:=]\s*[`'"]?\s*(?:[^`'";]*,\s*)?0(px)?\s+0(px)?\s+([6-9]|\d{2,})px\b/,
  },
  {
    id: 'ibm-plex',
    level: 'error',
    message: '等宽字体用 src/theme/fonts.ts 的 MONO_FONT',
    re: /IBM Plex Mono/,
  },
  {
    id: 'filler',
    level: 'error',
    message: '常识性套话：可点的内容已带箭头或主题色，不写「点击进入」一类说明',
    text: true,
    re: /点击[^，。；、\s'"`]{0,6}(进入|跳转|查看)|点击可跳转/,
  },
  {
    id: 'audit-columns',
    level: 'error',
    message:
      '列表的创建人、更新人与时间用公共的 auditColumns()（「创建」「更新」两列，ui-redesign D25）',
    re: /title:\s*'(创建时间|创建人|更新时间|更新人)'/,
  },
  {
    id: 'pager',
    level: 'error',
    message:
      '分页用 usePagination() 或 { ...PAGER_STYLE }（每页 20 条、跳页、不重复总数），不自己写 showSizeChanger',
    re: /showSizeChanger:\s*true/,
  },
  {
    id: 'plain-empty',
    level: 'warn',
    message:
      '表格空状态用 tableEmpty(文字, loading) 或 listEmpty()：加载中不显示、配图标，不直接写一句话',
    re: /emptyText:\s*(['`]|[\w.]+\s*(\?|\|\|))/,
  },
  {
    id: 'row-tint',
    level: 'error',
    message:
      '需要关注的行用 rowAlert()（行首 3px 色条加状态标签），不整行铺底色（ui-redesign D7）',
    re: /\{\s*style:\s*\{[^}]*background:\s*\w+\.(redSoft|orangeSoft)\b/,
  },
  {
    id: 'danger-confirm',
    level: 'error',
    message:
      '危险操作的确认框用 useConfirmDanger()（问句标题写明对象、按钮写动作、默认焦点在取消），不自己给 confirm 配红色按钮',
    re: /okButtonProps:\s*(\w+\s*\?\s*)?\{[^}]*\bdanger:\s*true|okType:\s*'danger'/,
  },
  {
    id: 'antd-icon',
    level: 'error',
    message:
      '图标统一用 lucide-react（规范「图标」），不用 @ant-design/icons；品牌标识等 lucide 没有的，用 lint-ui-ignore antd-icon 写明原因',
    re: /from\s+'@ant-design\/icons'/,
  },
  {
    id: 'antd-empty',
    level: 'error',
    message:
      '空状态用公共 EmptyState（小地方加 compact，出错 kind="error"），不用 antd 的 Empty（ui-redesign C4）',
    re: /<Empty[\s/>]/,
  },
  {
    id: 'attr-tone',
    level: 'error',
    message:
      '类别、属性标签（客户指定、老客户、现货、默认等）用灰或属性色 blue / purple / magenta / indigo / plum / brown / olive，不用状态色；同一列不同取值颜色不重复（ui-redesign D75）',
    re: new RegExp(
      `<Pill\\s+tone="(green|orange|red|cyan|info|accent|violet|selected)"[^>]*>\\s*(${ATTR_LABELS.join('|')})\\s*</Pill>`,
    ),
  },
  {
    id: 'printed-remark',
    level: 'error',
    pages: true,
    message:
      '印在单据上的备注统一叫 PRINTED_REMARK_LABEL（「备注（印在单据上）」，@/components/DocFiles），不各写各的「显示在报价单上」「会显示在 PI 上」；只给自己人看的写在「备注与附件」卡的内部备注（UI-139 第 8 批）',
    re: /备注[（(](会)?(显示|印|打印)在[^）)]*上[）)]/,
  },
  {
    id: 'primary-soft',
    level: 'error',
    message:
      '主题色浅底只表示选中、当前（ui-redesign D42）：说明文字用 Callout，数字或汇总块用中性浅底 palette.inset，属性标签用中性色；批量操作条、搜索命中等选中类用法写 lint-ui-ignore primary-soft 说明',
    re: /\bbackground(Color)?:\s*[\w.]+\.primarySoft\b/,
  },
  {
    id: 'cjk-weight',
    level: 'error',
    message:
      '字重只用 400、600（检查表 #7）：Windows 的微软雅黑只有常规和粗体，500 显示成常规、700 和 600 看不出差别；<b>、<strong> 已全局兜底为 600',
    re: /\bfontWeight:[^,}\n]*\b(500|700|800|900)\b|\bfontWeight:\s*['"]bold|font-weight:\s*(500|700|800|900|bold)\b/,
  },
  {
    id: 'font-scale',
    level: 'error',
    message:
      '字号只用 12、13、14、16、20、24（看板主角数字 28）：15、17 不在字阶里，标题、强调数字用 16（检查表 #6，UI-117）',
    re: /\bfontSize:[^,}\n]*\b(15|17)\b|font-size:\s*(15|17)px/,
  },
  {
    id: 'choice-primary',
    level: 'error',
    message:
      '选中态不用实底或描边主按钮（一屏只有一个主按钮，主题色浅底才表示选中，D42）：单选选项用 ChoiceChips，开关式筛选用 QuickFilters；按状态切成主操作的写 lint-ui-ignore choice-primary 说明',
    re: /\btype=\{[^}]*\?\s*'primary'\s*:/,
  },
  {
    id: 'bank-label',
    level: 'error',
    message:
      '银行账户选项用公共 BankAccountLabel：整串拼接时长银行名会把账号尾号挤出去、或压在右侧的「默认」「事业部」提示上（UI-107）',
    re: /\$\{\w+\.accountNoMasked\}/,
  },
  {
    id: 'scroll-max-content',
    level: 'error',
    message:
      "表格横向滚动宽度用 tableScrollX(columns)（各列宽度之和），不用 'max-content'：那样按内容排版，列宽不生效、长文本不省略（audit UI-041、ui-redesign P10）",
    re: /\bx:\s*'max-content'/,
  },
  {
    id: 'page-tabs',
    level: 'error',
    pages: true,
    message:
      '页面里看不同对象或视图用公共 ViewTabs（下划线页签，数量写「名称 N」）；按状态过滤用搜索区的状态下拉，同一批数据换分组用主卡右侧的分段（复审 S3）。卡片、抽屉里的分区页签写 lint-ui-ignore page-tabs 说明',
    re: /<Tabs\b/,
  },
  {
    id: 'search-highlight',
    level: 'error',
    pages: true,
    message:
      '搜索命中高亮用公共 HighlightText（每一处命中都标出，主题色浅底、文字颜色不变），页面里不再各写一份 <mark>（UI-139 第 8 批）',
    re: /<mark[\s>]/,
  },
  {
    id: 'scope-switch',
    level: 'error',
    pages: true,
    message:
      '切换数据范围用公共 ScopeSwitch（页头右侧，统一叫「我的 / 全部」）；内容不同的视图（如团队统计）用 ViewTabs（复审 S3）',
    re: /\bvalue:\s*'mine'\s*,\s*label:|label:\s*'(全部人员|我负责的)'/,
  },
  {
    id: 'currency-symbol',
    level: 'error',
    pages: true,
    message:
      '金额写「币种代码 + 空格 + 金额」（formatAmount），不用 ¥ 符号（ui-design-patterns「金额显示」，复审 S8）',
    re: /['"`]¥/,
  },
  {
    id: 'fail-toast',
    level: 'error',
    message:
      '失败提示要写原因（UI-139 C6）：请求层已经按后端原因弹过提示的（没设 skipErrorHandler）删掉这条，不要再叠一条「保存失败」；静默请求用 readBizError(e).message；列表、抽屉取数失败用错误态（listEmpty 的 error、ErrorHint），不只弹提示',
    // 只有「动作 + 失败」（可带「，请稍后重试」），没有原因也没有下一步；「复制失败，请手动选中复制」这类带做法的不算
    re: /\bmessage\.(error|warning)\(\s*(['"`])[^'"`$]{0,12}失败(，?请?(稍后)?(重试|再试)。?)?\2\s*[,)]/,
  },
  {
    id: 'summary-zero',
    level: 'error',
    pages: true,
    message:
      '汇总数字在数据回来前传 undefined（PageHeader summary、SummaryBar 显示「—」），不用 `?? 0` 先显示 0 再跳成真数；带单位的先判断汇总回来没有再拼（s ? 拼好的文字 : undefined）（UI-139 C7）',
    // 直接写、写在模板字符串里（`${a?.b ?? 0} 张`）、包在函数调用里（fmt(a?.b ?? 0)）都算
    re: /\bvalue:\s*(?:`\$\{\s*|[\w.]+\(\s*)?[\w.]+\?\.[\w.?]+\s*\?\?\s*0\b(?!\.\d)/,
  },
  {
    id: 'internal-name',
    level: 'error',
    text: true,
    message:
      '内部名称、技术枚举不给用户看（UI-139 C17）：不写内部工具名 llm-wiki，改成业务说法（如「商品资料文件（Markdown）」）；选项的 label 不写 STRING、ROLE_XX 这类枚举原值，经中文 label 字典显示',
    re: /\b(?:llm|LLM)-(?:wiki|Wiki)\b|\blabel:\s*'(?:STRING|INTEGER|BOOLEAN|[A-Z][A-Z0-9]*(?:_[A-Z0-9]+)+)'/,
  },
  {
    id: 'doc-no-title',
    level: 'error',
    message:
      '单号列的表头写「单据名 + 单号」（应付单号、结汇单号、报销单号），不写笼统的「编号」（ui-design-patterns「用词表」）；不是单据的对象（岗位、员工等）确实叫编号的，写 lint-ui-ignore doc-no-title 说明',
    re: /\btitle:\s*'编号'/,
  },
  {
    id: 'minus-sign',
    level: 'error',
    message:
      '数值的负号一律半角「-」（与 formatAmount 的 -12.30 一致）；全角或数学减号「−」只用于算式里的运算符（期初 + 入库 − 出库），两边留空格（UI-139）',
    re: /['"`]−['"`]|`−\s*\$\{|−\$\{|−\{|−\d/,
  },
  {
    id: 'unit-digits',
    level: 'error',
    pages: true,
    message:
      '汇率用 formatRate（6 位，财务规则），单价用公共 UnitPrice（两位、悬停看全精度，用户决定 6），不在页面里写 toFixed(4) / toFixed(6)（UI-139）',
    re: /\.toFixed\((4|6)\)/,
  },
  {
    id: 'profit-color',
    level: 'error',
    message:
      '毛利、净利润、毛利率、盈亏用 profitColor / useProfitColor（正常不着色，低于红线警告色，负数错误色），不用涨跌色（用户决定 5，UI-139）',
    re: /\b(deltaOf|\.of)\([^)]*(profit|Profit|margin|Margin)/,
  },
  {
    id: 'doc-columns',
    level: 'error',
    pages: true,
    message:
      '单据详情的两栏（主栏 + 340 侧栏）用公共 DocColumns：它按版面自身宽度在 1000 处改单栏（用户决定 7），不要在页面里手写 minmax(340px, 1fr) 或 minmax(0, 1fr) 340px 栅格配 useWide（UI-139 第 4、6 批）；编辑器 + 预览这类不是详情两栏的写 lint-ui-ignore doc-columns 说明',
    // 2026-12-05 UI-139 第 6 批：也拦固定宽的侧栏写法 'minmax(0, 1fr) 340px'（询盘、商机、供应链专项原来这样手写，复打时漏网）
    // 复审补（同日）：没写 minmax 的 '1fr 360px' 也拦
    re: /(?:minmax\(0,\s*[\d.]+fr\)|\b[\d.]+fr)\s+(?:minmax\((?:3[4-9]\d|400)px,\s*1fr\)|(?:3[4-9]\d|400)px)/,
  },
  {
    id: 'empty-source',
    level: 'error',
    message:
      '没有来源单据的单据（兼职结算、余额提现、未认领到账、库存来源的采购退货、从型号新建的报价）页头说明行不写空的「来源单号 —」，整段不输出（UI-139 C14）。运行时为空由 SourceNos inline 保证（不传 empty 时返回空），说明行的「 · 」用 hasSourceNo 判断后拼接；本规则只兜底源码里手写的字面量',
    re: /来源单号\s*—/,
  },
  {
    id: 'info-unit-pill',
    level: 'error',
    pages: true,
    message:
      '详情页基本信息（InfoGrid）里的所属事业部写纯文字 unitName(bu, id)：信息格里的彩色标签会被当成状态；UnitPill 只用在列表的属性列（UI-139 C14）',
    re: /value:\s*<UnitPill\b/,
  },
  {
    id: 'coming-soon',
    level: 'error',
    message:
      '未上线的功能不预置入口：不放「即将上线」「即将推出」的按钮、卡片、页签，上线时再加（规范「命名」末条，UI-139）',
    text: true,
    re: /即将(上线|推出)/,
  },
  {
    id: 'stage-code',
    level: 'error',
    message:
      '阶段只写名称，不写阶段码（UI-139 第 6 批 C17）：「进入 A2 使用确认」写「进入「使用确认」」，「新建 S1 商机」写「新建商机」；接口给的码用对应的名称字段（如 advanceToName）',
    re: /(?:进入过?|推进到|回到|留在|仍在|停在|新建|未到)\s*[SADFG][1-9](?![\w])/,
  },
  {
    id: 'retry-close',
    level: 'error',
    message:
      '「重试」要真的重新取数（UI-139 第 7 批）：onRetry 不指向关闭、取消或空函数（销售出库的打包抽屉、实拍任务的拍摄抽屉原来写 onRetry={onClose}，点重试只是关掉抽屉）。把取数抽成 load / reload，或用 setRetry((n) => n + 1) 触发取数的 effect 重跑',
    // 也拦用 setter 关闭的写法：() => setOpen(false)、() => { setDrawerOpen(false); }（第 7 批复审）
    re: /onRetry(?:=\{|:)\s*(?:\(\)\s*=>\s*(?:\{\s*\}|(?:undefined|null)\b|(?:on|props\.on|handle)?(?:[Cc]lose|[Cc]ancel|[Hh]ide)\w*\(\)|\{?\s*set\w*(?:Open|Visible)\(false\))|(?:on|props\.on|handle)?(?:[Cc]lose|[Cc]ancel|[Hh]ide)\w*\s*[},]|noop\b)/,
  },
  {
    id: 'receipt-entry',
    level: 'error',
    pages: true,
    message:
      '收款卡的登记入口用公共 ReceiptEntry / ReceiptRecordsHead（src/components/ReceiptEntry）：剩余大于 0 时按角色只露 1 个常用入口（能确认到账露「登记到账」，否则露「上传水单」），其余收进「其他方式」，只剩一项时直接作为第二个按钮；已全部到账不显示入口，补登从「收款记录」右侧「补登收款」进（R53，2026-12-09 用户决定 1，UI-139 第 8 批）。不要在页面里并排写上传水单、认领到账、登记平台收款、登记到账几个按钮',
    // 按钮文字单独成行（Biome 格式化后的写法）或写在同一行的 >文字< 都拦
    re: /^\s*(?:上传水单|认领到账|登记平台收款|登记到账)\s*$|>\s*(?:上传水单|认领到账|登记平台收款|登记到账)\s*</,
  },
  {
    id: 'filler-maybe',
    level: 'warn',
    message: '「保存后生效」类说法：没有额外信息就删掉，有就保留（人工判断）',
    text: true,
    re: /保存后(即可)?生效/,
  },
];

const FONT_SCALE = new Set([12, 13, 14, 16, 20, 24, 28]);
const MSG = {
  helpLine:
    '帮助说明有一行太长，会在句子中间折行：在语义处换行（字符串里写 \\n，公式单独一行），说明卡按「；」「。」和换行分行、最宽 600',
  listRace:
    '列表取数用 useLatestRequest（utils/liveRequests）只认最后一次请求：加载中又切筛选、翻页或连点「重试」时，先发的请求后到会冲掉当前结果、提前关掉加载状态（UI-139 harden）。写结果、写错误、关加载前先判断 current()；取数写在 effect 里的，用 liveRequests 在依赖变化时作废上一次',
  rowBg:
    '表格行底色不在 onRow 的 style 里写：固定列的单元格自带底色，会把它盖掉（汇率设置当前行发白即此原因）。用 rowClassName 加类名，样式写进 AppTheme（当前行 CURRENT_ROW、分组子行 SUB_ROW，src/theme/selection.ts）',
  choiceCard:
    '整张卡片的选中用 choiceCard()（底色不变、2px 主题色边框），表格当前行用 rowClassName 加 CURRENT_ROW，不用 onRow 写行底色（src/theme/selection.ts，R42）：选中换成主题色浅底，浅色下像灰底、放在页面上和页面底几乎同色，深色下又是明显的主题色。带勾选框的多选行、快捷筛选、选项胶囊这类写 lint-ui-ignore choice-card 说明',
  fontScale:
    '文字字号只用 12、13、14、16、20、24（看板主角数字 28）：10、11 改 12，18 改 16，22 改 20（检查表 #6）；图标靠 fontSize 定大小不算，分不清的写 lint-ui-ignore font-scale 说明',
  progressColor:
    '进度条只用主题色（palette.chart），程度用深浅表示，完成时也不换成绿色或别的颜色（2026-11-24 用户确认）；多色图表、状态标签不用 Progress',
  columnSettings:
    '用了「创建」「更新」列（auditColumns）的列表要接列设置 useColumnSettings：这两列默认收起，用户可从「列」按钮打开（ui-redesign D55）',
  tableSwitch:
    '列表行里的启用 / 停用开关用公共 StatusSwitch（小号、跟主题色、读屏文字、不触发整行点击、值没变不回调，D48）',
  onePrimary:
    '页头最多一个主按钮（UI-139 C8）：当前这一步该做的事用主按钮，按单据状态切换，做不了时置灰写原因（ReasonButton 的 disabledReason）；其余常用操作用文字按钮（1–2 个），低频与危险操作收进 MoreActions。互斥的条件分支只算一个；确需例外写 lint-ui-ignore one-primary 说明',
  disabledReason:
    '按钮做不了时用 ReasonButton 的 disabledReason 写原因（UI-139 C8）：置灰的 Button 收不到悬停和焦点，写 title 或用 Tooltip 直接包着都看不到原因，键盘和读屏用户也读不到；提交中这类不用解释的只写 disabled。确需例外写 lint-ui-ignore disabled-reason 说明',
  iconClick:
    '图标不直接当按钮：lucide 图标上写 onClick 时键盘聚焦不到、点击区只有图标大小（通知接收人的「×」只有 10px）。改用 Button 的 icon（type="text"，点击区不小于 24×24）并写 aria-label；确需例外写 lint-ui-ignore icon-click 说明',
  segmentedLabel:
    '分段控件（Segmented）要写 aria-label：antd 的读屏名写死为英文「segmented control」，不跟中文语言包（UI-139 第 6 批 N2）。写它在选什么，如「统计期间」「付款方式」',
  selectionLabel:
    '表格勾选列用 selectionLabels（src/components/TableColumns）展开到 rowSelection 里：antd 把全选框写死为英文「Select all」，行勾选框没有名称（UI-139 第 6 批 N2）。原来的 getCheckboxProps 作为第二个参数传入',
  reasonDanger:
    '作废、删除、冲销、撤销、撤回、取消订单、反结账这类确认用 ReasonModal 时要写 danger：确认按钮用错误色，不和「寄出」「完成」这类主按钮一样（UI-139 第 6 批 C18，采购退货、其他出库的作废原来是琥珀色）',
  protableAlert:
    'ProTable 带勾选时写 tableAlertRender={false}：已选数由操作行的 SelectionCount 写，ProTable 自带的「已选择 N 项」提示条会成为第二条选择栏，量词还不一致（UI-139 第 6 批 C9，登录日志）',
  statusInk:
    '常规字重（400）的状态色文字用 greenInk / redInk / infoInk（深一档）：R18 接受绿、红、蓝原色低对比度的前提是加粗的短标签与金额（UI-139 复打决定 2，销售订单「已到账」12 号常规绿字只有 2.3:1）。加粗（fontWeight 600）的可以继续用原色；确需例外写 lint-ui-ignore status-ink 说明',
  breakAll:
    '长文字不用 wordBreak 的 break-all：它在任意字符处断开，域名、单词、单号被拆成两半。网址用公共 UrlText（只在 / ? # & 后换行），其余用 overflowWrap 的 anywhere（放不下时才断）；确需例外写 lint-ui-ignore break-all 说明',
  swallowError:
    '取数失败不能吞掉（UI-139 第 6 批，C5、C6）：.catch(() => {}) 和 catch 里只把数据设成空值，会让失败显示成「没有数据」或骨架屏一直不消失。记下错误（readBizError(e).message）就地显示错误态加「重试」（列表 listEmpty 的 error、整块 ErrorHint / ErrorState、抽屉弹窗同样）；下拉选项、计数这类取不到也不影响主流程的，写 lint-ui-ignore swallow-error 说明',
  filterInstant:
    '列表的搜索条件区写 instant（2026-12-05 用户决定 5）：下拉、日期选中即查，只有关键词回车或点「查询」，全是即查条件时自动去掉「查询」。页面不要再在下拉的 onChange 里自己查一次（会查两遍）；确需例外写 lint-ui-ignore filter-instant 说明',
  filterUnmarked:
    '写了 instant 的搜索条件区里，FilterField 下是没登记的自定义控件：FilterCard 只认得 antd 的下拉、日期、复选等和带 filterPrefix / filterInstant 标记的组件（只穿过 Form.Item、Space、Tooltip），这个控件改了不会即查，还会被当成要输入的条件而留下「查询」（UI-139 第 6 批复审）。选中即确定的选择器给组件加 Object.assign(X, { filterInstant: true })（转交 prefix 的用 filterPrefix），再把名字加进 lint-ui.js 的 FILTER_CONTROLS；本就要输入的（如数字范围）也加进去或写 lint-ui-ignore filter-unmarked 说明',
  summaryLate:
    '页头指标（PageHeader 的 summary）始终渲染（UI-139 C15）：不写 `stats && [...]`、`stats ? [...] : undefined`，数据未到时整排晚出现，会把下面的搜索区、表格顶下去。数组照常传，值写 `stats?.total`（未到时 undefined 显示「—」），副文字写 `stats && …`；确需例外写 lint-ui-ignore summary-late 说明',
  statusSelect:
    '状态筛选用公共 StatusSelect（src/components/FilterInputs）：第一项固定「全部」，其余「名称 · 数量」、按业务先后排（UI-139 C12）；不按状态值筛的下拉（如「状态」指别的含义）写 lint-ui-ignore status-select 说明',
  statusCount:
    'StatusSelect 的每一项都要带数量（count），只给待办状态的数不够（UI-139 第 8 批）：列表接口随分页结果返回 statusCounts（状态值 → 条数，按除状态外的同一组条件计，后端用 StatusCounts.of），页面写 count: counts?.[值]；本页一次取全的短列表在前端按除状态外的条件数（UI-139 第 7 批）。确实没有数量的写 lint-ui-ignore status-count 说明',
  linkButton:
    '不用 Link 包 Button：a 里再套 button 是嵌套的可交互元素，Tab 要停两次、读屏念两遍。按钮样式的跳转写 Button 加 onClick={() => history.push(…)}；要链接样式就直接写 Link',
  formSections:
    '长表单（一个 Form 里 4 张及以上分区卡）用公共 FormSections（src/components/FormSections）：左侧分区目录、每个分区的缺项数、编辑时顶部列出缺项（UI-139 第 4 批，R44 方案 A）；分区卡里调 useFormSection。确需例外写 lint-ui-ignore form-sections 说明',
  calloutPrimary:
    '提醒条（Callout）里的按钮用次按钮（默认或文字按钮），主按钮留给页头当前这一步（UI-139 C8）；确需例外写 lint-ui-ignore one-primary 说明',
  formulaFlat:
    '几个有加减关系的数平铺成并列字段（应付 / 已付 / 未付、期初 / 期末这类）：用公共算式组件 Formula（src/components/Formula）按算式排，运算符写在两项之间、结论放最后（规范「汇总数字按算式排」，UI-139 第 7 批 C1）；列表页头的汇总在 summary 各项写 op。确有理由不排成算式的写 lint-ui-ignore formula-flat 说明',
  viewOnlyActions:
    '操作列只有「查看」：单号、名称已能点进详情时，放这一行真正要做的动作（工作队列用 RowActions 的 primary 写带文字的按钮），实在没有就去掉操作列（用户决定 4，UI-139 C9）；首列不能点的写 lint-ui-ignore view-only-actions 说明',
  rowActions:
    '操作列用 RowActions（行内最多 2 个图标，其余收进「更多」，列宽 rowActionsWidth）；审批、工作队列等例外用 lint-ui-ignore row-actions 写明原因',
  personWidth:
    '人名列（业务员、负责人、操作人等）宽度不小于 110，五个字的姓名一行放得下、不折行：用 personColumn（src/components/TableColumns），或把宽度改到 110 以上（规范「列表页统一规范」第 5 条，UI-139 C10）',
  dateWidth:
    '日期列宽度不小于 120，完整日期（2026-12-29）一行放得下、不在连字符处折行：用 dateColumn（src/components/TableColumns），或把宽度改到 120 以上；只显示月日的写 slice(5) 不受限（规范「列表页统一规范」第 5 条）',
  detailWidth:
    '详情主栏（DocColumns，1366 下宽 664，扣掉卡片左右内边距 20 后表格可用约 624）里的表格列宽合计超过 624：超出不多时把次要列并到相关列的第二行（日期并到单号下、单价并到金额下），留一列 fillWidth 吃剩余宽度，不横向滚动；明细超出一倍以上才允许横向滚动（规范「单据页统一规范」详情页一节，D77，UI-139 C10）',
  numAlign:
    '数量、金额、单价、笔数等数字列要右对齐（align 写 right，规范「对齐出秩序」）；格子里放的不是单个数字（如型号带件数、状态标签）的写 lint-ui-ignore num-align 说明',
  userName:
    '创建人、确认人、操作人等字段存的是登录账号，显示时用公共 UserName / useUserName 换成姓名（ui-redesign C7）；不是用来显示的（拼 key 等）写 lint-ui-ignore user-name 说明',
  okText:
    '弹窗的主按钮写动作（新增、编辑一律「保存」，危险操作写「删除」「作废」等），不用 antd 默认的「确定」：Modal 写 okText，ModalForm / DrawerForm 写 submitter.searchConfig.submitText',
  toastValidate:
    '必填没填不弹全局提示：用 useFieldErrors（src/components/FieldErrors）把错误显示在字段下方并聚焦；确认框里的输入、表格行内选择等写 lint-ui-ignore toast-validate 说明',
  requiredStar:
    '必填红星放在标签前：用 FieldLabel required（src/components/FieldLabel），或把红星写在文字前面',
  confirmPrefix:
    '按钮直接写动作，不加「确认 / 确定」前缀（「退款」「转移」）；「确认」本身是业务动作或核实的事实（确认收货、确认已付）除外',
  monoFont:
    '等宽字体用 MONO_FONT（src/theme/fonts），不写 monospace 字体串：Windows 上 ui-monospace 不生效，各页会落到不同字体',
  antdTagColor:
    '状态、属性标签只用公共 Pill（语义色浅底 + 文字，属性按 D75 用属性色或 gray），不用 antd Tag 的 color；可关闭的筛选胶囊（closable）、勾选标签 Tag.CheckableTag 不受限（UI-139）',
  protablePager:
    'ProTable 的分页用 usePagination()（utils/pageSize）：ProTable 在 setState 的更新函数里同步调 pagination.onChange，页面在回调里 setState 会在 ProTable 渲染期间更新页面组件，控制台报「Cannot update a component while rendering ProTable」。usePagination 只在条数变化时记、并推到微任务里；确要自写回调的用 queueMicrotask 推迟并写 lint-ui-ignore protable-pager 说明',
  cancelText:
    '弹窗页脚的「取消」用默认按钮（描边），与 antd Modal 自带页脚一致，不写 type="text"（UI-139）',
  tabLabel:
    '页签短名只写型号或月份时，同型号、同月份的几个页面标签同名（视频任务与发品任务、库存月结与业务凭证）：写成「模块前缀 + 标识」，如完整标题「视频任务 型号」、标签「视频 型号」（UI-139）',
  color: '页面里不写死颜色，用 useAppTheme().palette 的令牌',
  header:
    '旧页头与面包屑：改用 ListLayout 的 PageHeader（不带说明文字），不显示面包屑',
};

const isSkipped = (rel) => SKIP_FILES.some((r) => r.test(rel));
const posix = (p) => p.split(path.sep).join('/');

function listFiles(abs) {
  if (fs.statSync(abs).isFile()) return [abs];
  const out = [];
  for (const name of fs.readdirSync(abs)) {
    if (SKIP_DIRS.has(name)) continue;
    const p = path.join(abs, name);
    if (fs.statSync(p).isDirectory()) out.push(...listFiles(p));
    else if (/\.(tsx?|jsx?)$/.test(name)) out.push(p);
  }
  return out;
}

/** 遍历语法树（含关键字、括号等 token），用于收集注释 */
function walkAll(node, sf, fn) {
  fn(node);
  for (const c of node.getChildren(sf)) walkAll(c, sf, fn);
}

/** 只遍历语法节点 */
function walk(node, fn) {
  fn(node);
  ts.forEachChild(node, (c) => walk(c, fn));
}

const tagName = (el) => el.tagName.getText();
const attrs = (el) => (el.attributes ? el.attributes.properties : []);
const attrName = (a) => (ts.isJsxAttribute(a) ? a.name.getText() : '');

/** el 所在各层作用域里，离它最近的同名 const / let 声明的初始值 */
const nearestDecl = (el, name) => {
  for (let p = el.parent; p; p = p.parent) {
    if (!p.statements) continue;
    for (const st of p.statements) {
      if (!ts.isVariableStatement(st)) continue;
      const d = st.declarationList.declarations.find(
        (x) => ts.isIdentifier(x.name) && x.name.text === name,
      );
      if (d) return d.initializer;
    }
  }
  return undefined;
};

/** 去掉括号、as、!，条件表达式取两支 */
const leafExprs = (e) => {
  if (!e) return [];
  if (
    ts.isParenthesizedExpression(e) ||
    ts.isAsExpression(e) ||
    ts.isNonNullExpression(e) ||
    ts.isSatisfiesExpression?.(e)
  )
    return leafExprs(e.expression);
  if (ts.isConditionalExpression(e))
    return [...leafExprs(e.whenTrue), ...leafExprs(e.whenFalse)];
  return [e];
};

/**
 * 状态下拉的选项对象：全是对象的数组取各元素，.map(回调) 取回调返回的对象；
 * 看不清的写法（拼接、函数生成、别处传进来的、回调返回的不是对象）返回 undefined，不查
 */
const optionObjects = (expr) => {
  const [e, ...rest] = leafExprs(expr);
  if (!e || rest.length) return undefined;
  if (ts.isArrayLiteralExpression(e))
    return e.elements.every((x) => ts.isObjectLiteralExpression(x))
      ? [...e.elements]
      : undefined;
  if (
    !ts.isCallExpression(e) ||
    !ts.isPropertyAccessExpression(e.expression) ||
    e.expression.name.text !== 'map'
  )
    return undefined;
  const fn = e.arguments[0];
  if (!fn || !(ts.isArrowFunction(fn) || ts.isFunctionExpression(fn)))
    return undefined;
  const returned = [];
  if (ts.isBlock(fn.body))
    walk(fn.body, (n) => {
      if (ts.isReturnStatement(n)) returned.push(...leafExprs(n.expression));
    });
  else returned.push(...leafExprs(fn.body));
  return returned.length &&
    returned.every((x) => ts.isObjectLiteralExpression(x))
    ? returned
    : undefined;
};

/** 选项带了数量：有 count 属性，或 label 用 withCount(...) 拼好；有展开（...x）的看不清，算带了 */
const optionHasCount = (obj) =>
  obj.properties.some((pr) => {
    if (ts.isSpreadAssignment(pr)) return true;
    const key = pr.name && ts.isIdentifier(pr.name) ? pr.name.text : '';
    if (key === 'count') return true;
    if (key !== 'label' || !ts.isPropertyAssignment(pr)) return false;
    let hit = false;
    walk(pr.initializer, (n) => {
      if (
        ts.isCallExpression(n) &&
        ts.isIdentifier(n.expression) &&
        n.expression.text === 'withCount'
      )
        hit = true;
    });
    return hit;
  });

/** 字符串常量：'…'、"…"、`…`（不含插值时）以及 JSX 属性里的字面量 */
const stringOf = (n) => {
  if (!n) return null;
  if (ts.isStringLiteral(n) || ts.isNoSubstitutionTemplateLiteral(n))
    return n.text;
  if (ts.isJsxExpression(n)) return stringOf(n.expression);
  return null;
};

const EXEMPT_TAGS = new Set(['Alert', 'Popconfirm']);
const EXEMPT_CALL =
  /^(confirm|(\w+\.)?confirm|[Mm]odal\.(confirm|warning|info|error|success))$/;

/** 检查一个文件的源码；rel 为相对 zhul-erp-frontend 的路径（决定是否为页面文件） */
function checkSource(src, rel) {
  const kind = /\.tsx$|\.jsx$/.test(rel)
    ? ts.ScriptKind.TSX
    : /\.js$/.test(rel)
      ? ts.ScriptKind.JSX
      : ts.ScriptKind.TS;
  const sf = ts.createSourceFile(rel, src, ts.ScriptTarget.Latest, true, kind);
  const isPage = posix(rel).startsWith('src/pages/');
  const lines = src.split('\n');
  const lineOf = (pos) => sf.getLineAndCharacterOfPosition(pos).line;

  // 注释：按位置收集，检查时替换成空格（保留换行），注释里的说法不检查
  const comments = new Map();
  walkAll(sf, sf, (n) => {
    for (const fn of [
      ts.getLeadingCommentRanges,
      ts.getTrailingCommentRanges,
    ]) {
      for (const r of fn(src, n.pos) || []) comments.set(r.pos, r.end);
    }
  });
  const chars = src.split('');
  for (const [a, b] of comments)
    for (let i = a; i < b; i++) if (chars[i] !== '\n') chars[i] = ' ';
  const code = chars.join('');
  const codeLines = code.split('\n');

  // 豁免范围：确认弹窗、警告条、气泡确认
  const exempt = [];
  walk(sf, (n) => {
    if (
      (ts.isJsxElement(n) && EXEMPT_TAGS.has(tagName(n.openingElement))) ||
      (ts.isJsxSelfClosingElement(n) && EXEMPT_TAGS.has(tagName(n)))
    ) {
      exempt.push([n.getStart(sf), n.end]);
    } else if (
      ts.isCallExpression(n) &&
      EXEMPT_CALL.test(n.expression.getText(sf))
    ) {
      exempt.push([n.getStart(sf), n.end]);
    }
  });
  const inExempt = (pos) => exempt.some(([a, b]) => pos >= a && pos < b);

  // 例外注释：行号 -> { rule, reason, line, used, own }，own 为单独一行的注释（才管下一行）
  const ignores = new Map();
  for (const [a, b] of comments) {
    const m = src
      .slice(a, b)
      .match(/lint-ui-ignore\s+([\w-]+)\s*(:\s*(.*?))?\s*(\*\/)?\s*$/s);
    if (!m) continue;
    const line = lineOf(a);
    const own = lines[line]
      .trim()
      .replace(/^\{/, '')
      .trim()
      .startsWith(src.slice(a, a + 2));
    ignores.set(line, {
      rule: m[1],
      reason: (m[3] || '').replace(/\*\/$/, '').trim(),
      line,
      used: false,
      own,
    });
  }

  const issues = [];
  const seen = new Set();
  const push = (rule, level, message, line) => {
    const key = `${line}:${rule}`;
    if (seen.has(key)) return;
    seen.add(key);
    for (const ig of [ignores.get(line), ignores.get(line - 1)]) {
      if (!ig || ig.rule !== rule) continue;
      if (ig.line === line - 1 && !ig.own) continue;
      ig.used = true;
      return;
    }
    issues.push({ file: rel, line: line + 1, rule, level, message });
  };

  // 按行的文字类规则
  let offset = 0;
  codeLines.forEach((l, i) => {
    for (const r of LINE_RULES) {
      if (r.pages && !isPage) continue;
      const m = r.re.exec(l);
      if (!m) continue;
      if (r.text && inExempt(offset + m.index)) continue;
      push(r.id, r.level, r.message, i);
    }
    // 用词表：每个说法给出对应的统一说法
    const g = GLOSSARY_RE.exec(l);
    if (g && !inExempt(offset + g.index)) {
      const good = GLOSSARY.find(([bad]) => bad === g[0])[1];
      push(
        'glossary',
        'error',
        `用词表（ui-design-patterns「用词表」）：不写「${g[0]}」，写${good}`,
        i,
      );
    }
    offset += l.length + 1;
  });

  // 旧页头：包装过的 *PageTitle、PageContainer、Breadcrumb、crumbs，带说明属性或来自旧位置的 PageHeader
  const oldHeaderImports = new Set();
  walk(sf, (n) => {
    if (
      ts.isImportDeclaration(n) &&
      n.importClause?.namedBindings &&
      ts.isNamedImports(n.importClause.namedBindings)
    ) {
      const from = n.moduleSpecifier.text;
      for (const el of n.importClause.namedBindings.elements) {
        const name = el.name.text;
        if (
          name === 'Breadcrumb' ||
          /^([A-Z]\w*)?PageTitle$/.test(name) ||
          (name === 'PageHeader' && from !== '@/components/ListLayout')
        ) {
          if (name === 'PageHeader') oldHeaderImports.add(name);
          push('old-header', 'error', MSG.header, lineOf(el.getStart(sf)));
        }
      }
    }
  });
  walk(sf, (n) => {
    const el = ts.isJsxElement(n)
      ? n.openingElement
      : ts.isJsxSelfClosingElement(n)
        ? n
        : null;
    if (el) {
      const name = tagName(el);
      const props = attrs(el).map(attrName);
      if (
        /^([A-Z]\w*)?PageTitle$/.test(name) ||
        name === 'PageContainer' ||
        name === 'Breadcrumb' ||
        (name === 'PageHeader' &&
          (oldHeaderImports.has('PageHeader') ||
            props.some((p) => p === 'description' || p === 'eyebrow')))
      ) {
        push('old-header', 'error', MSG.header, lineOf(el.getStart(sf)));
      }
      if (props.includes('crumbs'))
        push('old-header', 'error', MSG.header, lineOf(el.getStart(sf)));
    }
    if (
      ts.isVariableDeclaration(n) &&
      ts.isIdentifier(n.name) &&
      /^([A-Z]\w*)?PageTitle$/.test(n.name.text)
    ) {
      push('old-header', 'error', MSG.header, lineOf(n.getStart(sf)));
    }
  });

  // 文字字号要在字阶里：JSX style 里的 fontSize 只用 FONT_SCALE（15、17 由按行规则管）。
  // 图标靠 fontSize 定大小，不算：自闭合元素（<X size="1em" style=…/>）、只包着图标的容器放行；
  // 子元素是表达式、分不清是图标还是文字的，写 lint-ui-ignore font-scale 说明（UI-117 第 8 批）
  walk(sf, (n) => {
    if (!ts.isJsxAttribute(n) || n.name.getText(sf) !== 'style') return;
    const obj = n.initializer?.expression;
    if (!obj || !ts.isObjectLiteralExpression(obj)) return;
    const fs = obj.properties.find(
      (x) =>
        ts.isPropertyAssignment(x) &&
        x.name.getText(sf) === 'fontSize' &&
        ts.isNumericLiteral(x.initializer),
    );
    if (!fs) return;
    const size = Number(fs.initializer.text);
    if (FONT_SCALE.has(size) || size === 15 || size === 17) return;
    const opening = n.parent.parent;
    if (ts.isJsxSelfClosingElement(opening)) return;
    const el = opening.parent;
    if (
      opening.attributes.properties.some(
        (a) => ts.isJsxAttribute(a) && a.name.getText(sf) === 'aria-hidden',
      )
    )
      return;
    // 图标：大写开头的自闭合组件、名字以 icon 结尾的变量、两边都是图标的条件式
    const isIcon = (e) => {
      if (!e) return false;
      if (ts.isParenthesizedExpression(e)) return isIcon(e.expression);
      if (ts.isJsxSelfClosingElement(e)) return /^[A-Z]/.test(tagName(e));
      if (ts.isIdentifier(e) || ts.isPropertyAccessExpression(e))
        return /icon$/i.test(e.getText(sf));
      if (ts.isConditionalExpression(e))
        return isIcon(e.whenTrue) && isIcon(e.whenFalse);
      if (ts.isBinaryExpression(e)) return isIcon(e.right);
      return false;
    };
    const onlyIcons =
      ts.isJsxElement(el) &&
      el.children.every(
        (c) =>
          (ts.isJsxText(c) && !c.text.trim()) ||
          (ts.isJsxExpression(c) ? isIcon(c.expression) : isIcon(c)),
      );
    if (onlyIcons) return;
    push('font-scale', 'error', MSG.fontScale, lineOf(fs.getStart(sf)));
  });

  // 帮助图标的说明要让读屏读到：HelpTip 从 title 的子节点里取文字作按钮描述（aria-describedby），
  // 传自定义组件元素（<KeyTip />）时取到空串，读屏只听到按钮名（UI-139 第 8 批复审）
  walk(sf, (n) => {
    if (!ts.isJsxAttribute(n) || n.name.getText(sf) !== 'title') return;
    const opening = n.parent.parent;
    if (tagName(opening) !== 'HelpTip') return;
    const bad = leafExprs(n.initializer?.expression).some((e) => {
      const el = ts.isJsxElement(e) ? e.openingElement : e;
      return (
        (ts.isJsxSelfClosingElement(el) || ts.isJsxOpeningElement(el)) &&
        /^(?!(React\.)?Fragment$)[A-Z]/.test(tagName(el))
      );
    });
    if (bad)
      push(
        'help-tip-text',
        'error',
        'HelpTip 的 title 不要传自定义组件元素（读屏取不到里面的文字）：直接写文字或元素，或调用返回元素的函数（UI-139 第 8 批）',
        lineOf(n.getStart(sf)),
      );
  });

  // 表格操作列：title 为「操作」的列用 RowActions（审批、工作队列等例外写 lint-ui-ignore 并说明）
  walk(sf, (n) => {
    if (!ts.isObjectLiteralExpression(n)) return;
    const prop = (k) =>
      n.properties.find(
        (x) => ts.isPropertyAssignment(x) && x.name.getText() === k,
      );
    const title = prop('title');
    if (!title || stringOf(title.initializer) !== '操作') return;
    const render = prop('render');
    if (render && !render.initializer.getText(sf).includes('RowActions')) {
      push('row-actions', 'error', MSG.rowActions, lineOf(title.getStart(sf)));
    }
  });

  // 人名列宽度不小于 110（UI-139 C10）：标题以「人」「员」结尾的列（业务员、负责人、操作人、采购员、收货人等）
  const PERSON_TITLE = /^[一-龥]{0,5}[人员]$/;
  walk(sf, (n) => {
    if (!ts.isObjectLiteralExpression(n)) return;
    const prop = (k) =>
      n.properties.find(
        (x) => ts.isPropertyAssignment(x) && x.name.getText() === k,
      );
    const title = prop('title');
    const width = prop('width');
    if (!title || !width || !ts.isNumericLiteral(width.initializer)) return;
    const name = stringOf(title.initializer);
    if (name && PERSON_TITLE.test(name) && Number(width.initializer.text) < 110)
      push(
        'person-width',
        'error',
        MSG.personWidth,
        lineOf(width.getStart(sf)),
      );
  });

  // 日期列宽度不小于 120：取数字段以 Date 结尾（到账日期、约定付款日、预计到货等）；
  // 数量字段（shippedToDate）与只显示月日的（slice(5)、MM-DD）不查
  walk(sf, (n) => {
    if (!ts.isObjectLiteralExpression(n)) return;
    if (
      ts.isCallExpression(n.parent) &&
      n.parent.expression.getText(sf) === 'dateColumn'
    )
      return;
    const prop = (k) =>
      n.properties.find(
        (x) => ts.isPropertyAssignment(x) && x.name.getText() === k,
      );
    const field = prop('dataIndex') ?? prop('key');
    const width = prop('width');
    if (!prop('title') || !field || !width) return;
    if (!ts.isNumericLiteral(width.initializer)) return;
    const name = stringOf(field.initializer);
    if (!name || !/Date$/.test(name) || /ToDate$/.test(name)) return;
    if (/slice\(5|['"`]MM-DD/.test(prop('render')?.getText(sf) ?? '')) return;
    if (Number(width.initializer.text) < 120)
      push('date-width', 'error', MSG.dateWidth, lineOf(width.getStart(sf)));
  });

  // 详情主栏表格的列宽合计（UI-139 C10，D77）：用 DocColumns 的详情页，变量名以 columns 结尾的列数组，
  // 按写死的 width、fillWidth(最小宽) 与公共列函数的宽度累加；条件展开、auditColumns() 这类算不出的不计（只少不多）。
  // 主栏 1366 下宽 664，明细放在内边距 20 的卡片里，表格可用约 624：超过 624 而不到两倍的报错；
  // 超出一倍以上的宽明细允许横向滚动
  if (/<DocColumns\b/.test(code)) {
    const DETAIL_MAIN = 624;
    const fnWidth = { personColumn: 110, dateColumn: 120, partyColumn: 180 };
    const widthOf = (o, fallback) => {
      for (const p of o.properties) {
        if (ts.isPropertyAssignment(p)) {
          const k = p.name.getText();
          if (k === 'width')
            return ts.isNumericLiteral(p.initializer)
              ? Number(p.initializer.text)
              : 0;
          if (k === 'minWidth' && ts.isNumericLiteral(p.initializer))
            fallback = Number(p.initializer.text);
        } else if (
          ts.isSpreadAssignment(p) &&
          ts.isCallExpression(p.expression) &&
          p.expression.expression.getText() === 'fillWidth' &&
          p.expression.arguments[0] &&
          ts.isNumericLiteral(p.expression.arguments[0])
        )
          return Number(p.expression.arguments[0].text);
      }
      return fallback;
    };
    walk(sf, (n) => {
      if (
        !ts.isVariableDeclaration(n) ||
        !/[cC]olumns$/.test(n.name.getText()) ||
        !n.initializer ||
        !ts.isArrayLiteralExpression(n.initializer)
      )
        return;
      let sum = 0;
      for (const e of n.initializer.elements) {
        if (ts.isObjectLiteralExpression(e)) sum += widthOf(e, 120);
        else if (ts.isCallExpression(e)) {
          const fn = e.expression.getText();
          const o = e.arguments.find((a) => ts.isObjectLiteralExpression(a));
          const base = fnWidth[fn] ?? 0;
          const w = o ? widthOf(o, base) : base;
          sum += fn in fnWidth && fn !== 'partyColumn' ? Math.max(w, base) : w;
        }
      }
      if (sum > DETAIL_MAIN && sum <= DETAIL_MAIN * 2)
        push(
          'detail-width',
          'error',
          `${MSG.detailWidth}（当前约 ${sum}）`,
          lineOf(n.getStart(sf)),
        );
    });
  }

  // 有加减关系的数平铺（UI-139 第 7 批 C1）：同一个数组里的 { label: … } 项同时出现一组算式的名称，且都没写 op（写了 op 的是 Formula / 汇总条的算式）
  {
    const FORMULA_SETS = [
      ['应付', '已付', '未付'],
      ['应收', '已收', '未收'],
      ['期初', '期末'],
      ['销售毛利', '预计盈亏'],
    ];
    walk(sf, (n) => {
      if (!ts.isArrayLiteralExpression(n)) return;
      const labels = [];
      for (const e of n.elements) {
        if (!ts.isObjectLiteralExpression(e)) continue;
        const props = e.properties.filter(ts.isPropertyAssignment);
        if (props.some((x) => x.name.getText(sf) === 'op')) return;
        const label = props.find((x) => x.name.getText(sf) === 'label');
        const text = label && stringOf(label.initializer);
        if (text) labels.push(text);
      }
      if (
        FORMULA_SETS.some((set) =>
          set.every((w) => labels.some((l) => l.startsWith(w))),
        )
      )
        push('formula-flat', 'error', MSG.formulaFlat, lineOf(n.getStart(sf)));
    });
  }

  // 操作列只有「查看」：RowActions 只有 inline 一项、名称为「查看」，没有 primary、more（用户决定 4）
  walk(sf, (n) => {
    if (!ts.isJsxSelfClosingElement(n) || tagName(n) !== 'RowActions') return;
    const names = attrs(n).map(attrName);
    if (names.some((a) => a !== 'inline')) return;
    const inline = attrs(n).find((a) => attrName(a) === 'inline');
    const arr = inline?.initializer?.expression;
    if (!arr || !ts.isArrayLiteralExpression(arr) || arr.elements.length !== 1)
      return;
    const [only] = arr.elements;
    if (!ts.isObjectLiteralExpression(only)) return;
    const label = only.properties.find(
      (x) => ts.isPropertyAssignment(x) && x.name.getText(sf) === 'label',
    );
    if (label && stringOf(label.initializer) === '查看')
      push(
        'view-only-actions',
        'error',
        MSG.viewOnlyActions,
        lineOf(n.getStart(sf)),
      );
  });

  // 页头与提醒条的主按钮（UI-139 C8）：PageHeader 的 extra 里最多一个主按钮，Callout 的 extra 里不放主按钮。
  // 互斥的条件分支（a ? <主> : <主>）、组件里不同的 return 只算较多的一支；extra 写成同文件的变量或组件时顺着找；
  // 弹窗、抽屉、下拉里的按钮不算页头按钮。只认写死的 type="primary"
  {
    // 变量、组件按所在作用域（最近的函数体或文件）登记：同一文件几个组件都声明 actions 时，
    // 从引用处向外逐层找，取最近的那个，不会顺着别的组件里的同名变量找错
    const scopeOf = (n) => {
      let p = n.parent;
      while (p && !ts.isFunctionLike(p) && !ts.isSourceFile(p)) p = p.parent;
      return p;
    };
    const decls = new Map();
    const declare = (name, node, at) => {
      if (!decls.has(name)) decls.set(name, []);
      decls.get(name).push({ node, scope: scopeOf(at) });
    };
    walk(sf, (n) => {
      if (
        ts.isVariableDeclaration(n) &&
        ts.isIdentifier(n.name) &&
        n.initializer
      )
        declare(n.name.text, n.initializer, n);
      else if (ts.isFunctionDeclaration(n) && n.name && n.body)
        declare(n.name.text, n, n);
    });
    const lookup = (name, from) => {
      const list = decls.get(name);
      if (!list) return undefined;
      for (let p = from; p; p = p.parent) {
        if (!ts.isFunctionLike(p) && !ts.isSourceFile(p)) continue;
        const hit = list.find((d) => d.scope === p);
        if (hit) return hit.node;
      }
      return undefined;
    };
    const OVERLAY = /^(Modal|Drawer|ModalForm|DrawerForm|Dropdown|Popover)$/;
    const isPrimary = (el) =>
      /Button$/.test(tagName(el)) &&
      attrs(el).some(
        (a) => attrName(a) === 'type' && stringOf(a.initializer) === 'primary',
      );
    const fnCount = (fn, seenNames) => {
      if (fn.body && !ts.isBlock(fn.body)) return count(fn.body, seenNames);
      let best = 0;
      const visit = (x) => {
        if (ts.isFunctionLike(x) && x !== fn) return;
        if (ts.isReturnStatement(x))
          best = Math.max(best, count(x.expression, seenNames));
        else ts.forEachChild(x, visit);
      };
      if (fn.body) ts.forEachChild(fn.body, visit);
      return best;
    };
    const resolve = (name, from, seenNames) => {
      const d = lookup(name, from);
      if (!d || seenNames.has(name)) return 0;
      const next = new Set(seenNames).add(name);
      if (
        ts.isArrowFunction(d) ||
        ts.isFunctionExpression(d) ||
        ts.isFunctionDeclaration(d)
      )
        return fnCount(d, next);
      return count(d, next);
    };
    const count = (node, seenNames = new Set()) => {
      if (!node) return 0;
      if (ts.isConditionalExpression(node))
        return Math.max(
          count(node.whenTrue, seenNames),
          count(node.whenFalse, seenNames),
        );
      if (ts.isJsxElement(node) || ts.isJsxSelfClosingElement(node)) {
        const el = ts.isJsxElement(node) ? node.openingElement : node;
        const name = tagName(el);
        if (OVERLAY.test(name)) return 0;
        let c = isPrimary(el) ? 1 : 0;
        if (/^[A-Z]\w*$/.test(name) && !/Button$/.test(name))
          c += resolve(name, el, seenNames);
        if (ts.isJsxElement(node)) c += siblings(node.children, seenNames);
        for (const a of attrs(el))
          if (ts.isJsxAttribute(a) && a.initializer)
            c += count(a.initializer, seenNames);
        return c;
      }
      if (ts.isIdentifier(node)) {
        const d = lookup(node.text, node);
        // 只顺着找写成 JSX 的变量，不进事件处理函数
        return d && !ts.isFunctionLike(d)
          ? resolve(node.text, node, seenNames)
          : 0;
      }
      if (ts.isJsxFragment(node)) return siblings(node.children, seenNames);
      if (ts.isFunctionLike(node)) return 0;
      let c = 0;
      ts.forEachChild(node, (ch) => {
        c += count(ch, seenNames);
      });
      return c;
    };
    // 条件的合取项：a && b && <X/> 取 [a, b]，每项记成 { eq: [左, 右, 是否相等] } 或 { is: 文本, neg }
    const unparen = (x) =>
      ts.isParenthesizedExpression(x) ? unparen(x.expression) : x;
    const atoms = (cond) => {
      const out = [];
      const add = (x) => {
        x = unparen(x);
        if (ts.isBinaryExpression(x)) {
          const k = x.operatorToken.kind;
          if (k === ts.SyntaxKind.AmpersandAmpersandToken) {
            add(x.left);
            add(x.right);
            return;
          }
          const eq = k === ts.SyntaxKind.EqualsEqualsEqualsToken;
          if (eq || k === ts.SyntaxKind.ExclamationEqualsEqualsToken) {
            out.push({ eq: [x.left.getText(sf), [x.right.getText(sf)], eq] });
            return;
          }
          // a === X || a === Y：同一个值取几个常量之一
          if (k === ts.SyntaxKind.BarBarToken) {
            const ors = [];
            const flat = (y) => {
              y = unparen(y);
              if (
                ts.isBinaryExpression(y) &&
                y.operatorToken.kind === ts.SyntaxKind.BarBarToken
              ) {
                flat(y.left);
                flat(y.right);
              } else ors.push(y);
            };
            flat(x);
            const lhs = ors.map((y) =>
              ts.isBinaryExpression(y) &&
              y.operatorToken.kind === ts.SyntaxKind.EqualsEqualsEqualsToken
                ? y.left.getText(sf)
                : null,
            );
            if (lhs.every((l) => l && l === lhs[0])) {
              out.push({
                eq: [lhs[0], ors.map((y) => y.right.getText(sf)), true],
              });
              return;
            }
          }
        }
        if (
          ts.isPrefixUnaryExpression(x) &&
          x.operator === ts.SyntaxKind.ExclamationToken
        )
          out.push({ is: unparen(x.operand).getText(sf), neg: true });
        else out.push({ is: x.getText(sf), neg: false });
      };
      add(cond);
      return out;
    };
    // 两个条件不会同时成立：同一个值等于不同常量、一个等于一个不等于同一常量、一个是 x 一个是 !x
    const exclusive = (a, b) =>
      a.some((x) =>
        b.some((y) => {
          if (x.eq && y.eq && x.eq[0] === y.eq[0]) {
            const overlap = x.eq[1].some((v) => y.eq[1].includes(v));
            if (x.eq[2] && y.eq[2]) return !overlap;
            // 一个等于、一个不等于：只有单个常量且相同时互斥
            return (
              x.eq[2] !== y.eq[2] &&
              x.eq[1].length === 1 &&
              y.eq[1].length === 1 &&
              overlap
            );
          }
          return !!(x.is && y.is && x.is === y.is && x.neg !== y.neg);
        }),
      );
    // 并列的子节点：写成 {条件 && …} 且条件两两互斥的只算最多的一支，其余相加
    const siblings = (children, seenNames) => {
      let sum = 0;
      const guarded = [];
      for (const ch of children) {
        const e =
          ts.isJsxExpression(ch) && ch.expression
            ? unparen(ch.expression)
            : null;
        const c = count(ch, seenNames);
        if (
          c > 0 &&
          e &&
          ts.isBinaryExpression(e) &&
          e.operatorToken.kind === ts.SyntaxKind.AmpersandAmpersandToken
        )
          guarded.push({ c, conds: atoms(e.left) });
        else sum += c;
      }
      const allExclusive = guarded.every((g, i) =>
        guarded.every((h, j) => i >= j || exclusive(g.conds, h.conds)),
      );
      return (
        sum +
        (allExclusive
          ? Math.max(0, ...guarded.map((g) => g.c))
          : guarded.reduce((t, g) => t + g.c, 0))
      );
    };
    walk(sf, (n) => {
      const el =
        ts.isJsxSelfClosingElement(n) || ts.isJsxOpeningElement(n) ? n : null;
      if (!el) return;
      const name = tagName(el);
      if (name !== 'PageHeader' && name !== 'Callout') return;
      const extra = attrs(el).find((a) => attrName(a) === 'extra');
      if (!extra?.initializer) return;
      const c = count(extra.initializer);
      if (name === 'PageHeader' && c > 1)
        push(
          'one-primary',
          'error',
          `${MSG.onePrimary}（当前 ${c} 个）`,
          lineOf(el.getStart(sf)),
        );
      else if (name === 'Callout' && c > 0)
        push(
          'one-primary',
          'error',
          MSG.calloutPrimary,
          lineOf(el.getStart(sf)),
        );
    });
  }

  // 图标不直接当按钮（UI-139 第 5 批）：从 lucide-react 导入的图标上写 onClick
  const lucideIcons = new Set();
  for (const st of sf.statements) {
    if (
      ts.isImportDeclaration(st) &&
      st.moduleSpecifier.getText() === "'lucide-react'" &&
      st.importClause?.namedBindings &&
      ts.isNamedImports(st.importClause.namedBindings)
    )
      for (const e of st.importClause.namedBindings.elements)
        lucideIcons.add(e.name.getText());
  }
  if (lucideIcons.size > 0)
    walk(sf, (n) => {
      const el =
        ts.isJsxSelfClosingElement(n) || ts.isJsxOpeningElement(n) ? n : null;
      if (
        el &&
        lucideIcons.has(tagName(el)) &&
        attrs(el).some((a) => attrName(a) === 'onClick')
      )
        push('icon-click', 'error', MSG.iconClick, lineOf(el.getStart(sf)));
    });

  // 长文字断行（UI-139 第 4 批实测：站点配置的上线链接把域名从中间拆开）
  const literalText = (e) => {
    let x = e;
    while (ts.isAsExpression(x) || ts.isParenthesizedExpression(x))
      x = x.expression;
    return ts.isStringLiteral(x) || ts.isNoSubstitutionTemplateLiteral(x)
      ? x.text
      : undefined;
  };
  walk(sf, (n) => {
    if (
      ts.isPropertyAssignment(n) &&
      ['wordBreak', 'word-break'].includes(
        n.name.getText(sf).replace(/^['"`]|['"`]$/g, ''),
      ) &&
      literalText(n.initializer) === 'break-all'
    )
      push('break-all', 'error', MSG.breakAll, lineOf(n.getStart(sf)));
    // Tailwind 的 break-all 类名
    if (
      ts.isJsxAttribute(n) &&
      attrName(n) === 'className' &&
      n.initializer &&
      /(^|\s)break-all(\s|$)/.test(
        n.initializer.getText(sf).replace(/^['"{`]+|['"}`]+$/g, ''),
      )
    )
      push('break-all', 'error', MSG.breakAll, lineOf(n.getStart(sf)));
  });

  // 公共可达性（UI-139 第 6 批 N2、C18、C9）：分段控件读屏名、勾选列读屏名、作废类确认用危险色、ProTable 不出第二条选择栏
  const DESTRUCTIVE = /作废|删除|冲销|撤销|撤回|取消订单|反结账/;
  const exprOf = (a) =>
    a?.initializer && ts.isJsxExpression(a.initializer)
      ? a.initializer.expression
      : a?.initializer;
  const textsIn = (node) => {
    const out = [];
    if (!node) return out;
    const visit = (x) => {
      if (ts.isStringLiteral(x) || ts.isNoSubstitutionTemplateLiteral(x))
        out.push(x.text);
      else if (ts.isTemplateExpression(x)) out.push(x.head.text);
      ts.forEachChild(x, visit);
    };
    visit(node);
    return out;
  };
  walk(sf, (n) => {
    const el =
      ts.isJsxSelfClosingElement(n) || ts.isJsxOpeningElement(n) ? n : null;
    if (!el) return;
    const name = tagName(el).replace(/<.*$/, '');
    const list = attrs(el);
    const has = (k) => list.some((a) => attrName(a) === k);
    const spread = list.some((a) => ts.isJsxSpreadAttribute(a));
    if (
      name === 'Segmented' &&
      !spread &&
      !has('aria-label') &&
      !has('aria-labelledby')
    )
      push(
        'segmented-label',
        'error',
        MSG.segmentedLabel,
        lineOf(el.getStart(sf)),
      );
    if (name === 'ReasonModal' && !has('danger')) {
      const ok = list.find((a) => attrName(a) === 'okText');
      if (textsIn(exprOf(ok)).some((t) => DESTRUCTIVE.test(t)))
        push(
          'reason-danger',
          'error',
          MSG.reasonDanger,
          lineOf(el.getStart(sf)),
        );
    }
    if (name === 'ProTable' && has('rowSelection') && !has('tableAlertRender'))
      push(
        'protable-alert',
        'error',
        MSG.protableAlert,
        lineOf(el.getStart(sf)),
      );
    if (name === 'PageHeader') {
      let x = exprOf(list.find((a) => attrName(a) === 'summary'));
      while (x && ts.isParenthesizedExpression(x)) x = x.expression;
      const blank = (y) =>
        y &&
        (y.kind === ts.SyntaxKind.NullKeyword ||
          (ts.isIdentifier(y) && y.text === 'undefined'));
      // 数据到了才给数组：`a && [...]`，或 `a ? [...] : undefined`。出错时不给的 `error ? undefined : [...]`、
      // 按页签给的 `view === 'x' ? [...] : undefined`（条件是比较，不是等数据）不算
      const compare = (y) =>
        ts.isBinaryExpression(y) &&
        [
          ts.SyntaxKind.EqualsEqualsEqualsToken,
          ts.SyntaxKind.ExclamationEqualsEqualsToken,
          ts.SyntaxKind.EqualsEqualsToken,
          ts.SyntaxKind.ExclamationEqualsToken,
        ].includes(y.operatorToken.kind);
      const late =
        x &&
        ((ts.isBinaryExpression(x) &&
          x.operatorToken.kind === ts.SyntaxKind.AmpersandAmpersandToken &&
          !compare(x.left)) ||
          (ts.isConditionalExpression(x) &&
            blank(x.whenFalse) &&
            !compare(x.condition)));
      if (late)
        push('summary-late', 'error', MSG.summaryLate, lineOf(x.getStart(sf)));
    }
    // rowSelection 写成对象字面量（含条件表达式的分支）时，要展开 selectionLabels 或自己写 getTitleCheckboxProps
    const rs = list.find((a) => attrName(a) === 'rowSelection');
    if (!rs) return;
    const objs = [];
    const collect = (x) => {
      if (!x) return;
      if (ts.isParenthesizedExpression(x)) collect(x.expression);
      else if (ts.isConditionalExpression(x)) {
        collect(x.whenTrue);
        collect(x.whenFalse);
      } else if (ts.isObjectLiteralExpression(x)) objs.push(x);
    };
    collect(exprOf(rs));
    for (const o of objs) {
      const labelled = o.properties.some(
        (x) =>
          (ts.isSpreadAssignment(x) &&
            /^selectionLabels\b/.test(x.expression.getText(sf))) ||
          (!ts.isSpreadAssignment(x) &&
            x.name?.getText(sf) === 'getTitleCheckboxProps'),
      );
      if (!labelled)
        push(
          'selection-label',
          'error',
          MSG.selectionLabel,
          lineOf(o.getStart(sf)),
        );
    }
  });

  // 常规字重的状态色文字（UI-139 复打决定 2）：style 里 color 是 palette.green / red / info（或 p.），同一个 style 没有加粗，
  // 元素不是 b、strong、按钮、链接，且直接包着文字
  const STATUS_TEXT = /\b(palette|p)\.(green|red|info)\b(?!Ink|Soft|Main)/;
  // 颜色先存进变量（const c = ok ? palette.green : …）、或作为本文件小函数的参数传进来（sub(palette.info, 文字)）时，
  // 顺着找到实际的值再判断（UI-139 第 7 批：第 6 批只查 style 里直接写的状态色，这两种漏网）
  const declOf = (id) => {
    const name = id.text;
    for (let p = id.parent; p; p = p.parent) {
      if (ts.isFunctionLike(p) && p.parameters) {
        const i = p.parameters.findIndex(
          (x) => ts.isIdentifier(x.name) && x.name.text === name,
        );
        if (i >= 0) return { fn: p, index: i };
      }
      const stmts =
        ts.isBlock(p) || ts.isSourceFile(p) || ts.isCaseClause(p)
          ? p.statements
          : null;
      for (const s of stmts ?? []) {
        if (!ts.isVariableStatement(s)) continue;
        for (const d of s.declarationList.declarations)
          if (ts.isIdentifier(d.name) && d.name.text === name && d.initializer)
            return { init: d.initializer };
      }
    }
    return null;
  };
  const fnNameOf = (fn) =>
    fn.name && ts.isIdentifier(fn.name)
      ? fn.name.text
      : fn.parent &&
          ts.isVariableDeclaration(fn.parent) &&
          ts.isIdentifier(fn.parent.name)
        ? fn.parent.name.text
        : null;
  const callArgs = (name, index) => {
    const out = [];
    walk(sf, (c) => {
      if (
        ts.isCallExpression(c) &&
        ts.isIdentifier(c.expression) &&
        c.expression.text === name &&
        c.arguments[index]
      )
        out.push(c.arguments[index]);
    });
    return out;
  };
  /** 颜色表达式的文字，加上其中变量、函数参数实际取到的值（最多追两层） */
  const colorText = (expr, depth = 0) => {
    let text = expr.getText(sf);
    if (depth > 1) return text;
    const ids = [];
    const visit = (c) => {
      if (ts.isPropertyAccessExpression(c)) return;
      if (ts.isIdentifier(c)) ids.push(c);
      else ts.forEachChild(c, visit);
    };
    visit(expr);
    for (const id of ids) {
      const d = declOf(id);
      if (d?.init) text += ` ${colorText(d.init, depth + 1)}`;
      else if (d?.fn) {
        const name = fnNameOf(d.fn);
        if (name)
          for (const a of callArgs(name, d.index))
            text += ` ${colorText(a, depth + 1)}`;
      }
    }
    return text;
  };
  walk(sf, (n) => {
    if (
      !ts.isJsxAttribute(n) ||
      attrName(n) !== 'style' ||
      !n.initializer ||
      !ts.isJsxExpression(n.initializer) ||
      !n.initializer.expression ||
      !ts.isObjectLiteralExpression(n.initializer.expression)
    )
      return;
    let color;
    let weight;
    for (const x of n.initializer.expression.properties) {
      if (ts.isShorthandPropertyAssignment(x) && x.name.text === 'color')
        color = colorText(x.name);
      if (!ts.isPropertyAssignment(x)) continue;
      const k = x.name.getText(sf);
      if (k === 'color') color = colorText(x.initializer);
      if (k === 'fontWeight') weight = x.initializer.getText(sf);
    }
    if (!color || !STATUS_TEXT.test(color)) return;
    if (
      weight &&
      (/\?/.test(weight) || /^['"]?([5-9]\d\d|bold)['"]?$/.test(weight))
    )
      return;
    const el = n.parent.parent;
    // 危险操作的文字按钮（删除、移除、作废）同样要用深一档：2026-12-05 用户决定，按钮不再豁免（UI-139 第 6 批）
    if (['b', 'strong'].includes(tagName(el))) return;
    if (!ts.isJsxOpeningElement(el)) return;
    const kids = el.parent.children;
    // 子元素没写自己的 color 时文字继承容器颜色，也算（复审发现 PreviewParts「阻断 N」写在子 span 里漏过）
    const ownColor = (o) =>
      attrs(o).some(
        (x) =>
          attrName(x) === 'style' &&
          /\bcolor\s*:/.test(x.initializer?.getText(sf) ?? ''),
      );
    const hasText = (c) =>
      (ts.isJsxText(c) && c.getText(sf).trim()) ||
      // {icon}、{lead} 这类变量是图标，不算文字（图标、圆点用原色）
      (ts.isJsxExpression(c) &&
        c.expression &&
        !/^(icon|lead|\w*Icon)$/.test(c.expression.getText(sf))) ||
      (ts.isJsxElement(c) &&
        !['b', 'strong', 'button', 'a', 'Button', 'Link'].includes(
          tagName(c.openingElement),
        ) &&
        !ownColor(c.openingElement) &&
        c.children.some(hasText));
    const text = kids.some(hasText);
    const onlyIcons = kids.every(
      (c) =>
        (ts.isJsxText(c) && !c.getText(sf).trim()) ||
        (ts.isJsxSelfClosingElement(c) && /^[A-Z]/.test(tagName(c))),
    );
    const plain = kids
      .map((c) => c.getText(sf))
      .join('')
      .replace(/[{}'\s]/g, '');
    // 只有必填星号、圆点这类符号的不算文字：圆点、进度、角标用原色
    if (!text || onlyIcons || /^[*●•]$/.test(plain)) return;
    push('status-ink', 'error', MSG.statusInk, lineOf(n.getStart(sf)));
  });
  // 颜色和字重写在对象里再交给 style 时（如 { color: palette.info, weight: 400 }），字重明写 400 的同样要用深一档
  walk(sf, (n) => {
    if (!ts.isObjectLiteralExpression(n)) return;
    if (ts.isJsxExpression(n.parent) && ts.isJsxAttribute(n.parent.parent))
      return; // style={{…}} 由上面的规则检查
    let color;
    let weight;
    for (const x of n.properties) {
      if (!ts.isPropertyAssignment(x)) continue;
      const k = x.name.getText(sf);
      if (k === 'color') color = x.initializer.getText(sf);
      if (k === 'fontWeight' || k === 'weight')
        weight = x.initializer.getText(sf);
    }
    if (
      color &&
      STATUS_TEXT.test(color) &&
      /^['"]?(400|normal)['"]?$/.test(weight ?? '')
    )
      push('status-ink', 'error', MSG.statusInk, lineOf(n.getStart(sf)));
  });
  // 取数失败不能吞掉（UI-139 第 6 批，C5、C6）：.catch(() => {})；catch 里只把列表、详情、汇总这类数据设成空值、没有记下错误
  {
    const DATA_SETTER =
      /^set\w*(Rows|Data|List|Items|Records|Logs|Detail|Groups|Tree|Reports|Overview|Today|Pieces|History|Releases|Quotations|Summary)$/;
    const emptyValue = (e) => {
      if (!e) return false;
      if (ts.isArrayLiteralExpression(e)) return e.elements.length === 0;
      if (ts.isObjectLiteralExpression(e)) return e.properties.length === 0;
      const t = e.getText(sf);
      return ['null', 'undefined', '0', "''", '""', 'false'].includes(t);
    };
    // 函数体（或箭头的表达式体）里有没有「把数据设成空值」、有没有记下错误
    const scan = (body) => {
      let empties = false;
      let recorded = false;
      walk(body, (x) => {
        if (!ts.isCallExpression(x)) return;
        const name = x.expression.getText(sf);
        if (/^set\w*(Error|Err|Fail|Failed)$/.test(name)) recorded = true;
        if (DATA_SETTER.test(name) && emptyValue(x.arguments[0]))
          empties = true;
      });
      return empties && !recorded;
    };
    walk(sf, (n) => {
      if (ts.isCatchClause(n)) {
        // 空的 catch 只查取数（try 里有 await）：JSON 解析、本地存储读不到用默认值的不算
        let fetches = false;
        walk(n.parent.tryBlock, (x) => {
          if (ts.isAwaitExpression(x)) fetches = true;
        });
        // 空块里写了注释（如「请求层已按后端原因提示」）算写明了原因，不报
        const silent =
          n.block.statements.length === 0 &&
          !/\/\/|\/\*/.test(n.block.getText(sf));
        if ((fetches && silent) || scan(n.block))
          push(
            'swallow-error',
            'error',
            MSG.swallowError,
            lineOf(n.getStart(sf)),
          );
        return;
      }
      if (
        ts.isCallExpression(n) &&
        ts.isPropertyAccessExpression(n.expression) &&
        n.expression.name.getText(sf) === 'catch'
      ) {
        const [fn] = n.arguments;
        if (!fn || !(ts.isArrowFunction(fn) || ts.isFunctionExpression(fn)))
          return;
        const body = fn.body;
        const empty =
          ts.isBlock(body) &&
          body.statements.length === 0 &&
          !/\/\/|\/\*/.test(body.getText(sf));
        if (empty || scan(body))
          push(
            'swallow-error',
            'error',
            MSG.swallowError,
            lineOf(n.expression.name.getStart(sf)),
          );
      }
    });
  }

  // 即查的搜索条件区里，FilterField 下的控件要是 FilterCard 认得的（UI-139 第 6 批复审）：
  // 没登记的自定义控件改了不会即查，还会被当成要输入的条件而留下「查询」
  if (isPage) {
    const inInstantCard = (n) => {
      for (let p = n.parent; p; p = p.parent) {
        const el = ts.isJsxElement(p)
          ? p.openingElement
          : ts.isJsxSelfClosingElement(p) || ts.isJsxOpeningElement(p)
            ? p
            : null;
        if (el && tagName(el) === 'FilterCard')
          return attrs(el).some((a) => attrName(a) === 'instant');
      }
      return false;
    };
    const checkControls = (children) => {
      for (const c of children) {
        if (!ts.isJsxElement(c) && !ts.isJsxSelfClosingElement(c)) continue;
        const el = ts.isJsxElement(c) ? c.openingElement : c;
        const tag = tagName(el);
        if (!/^[A-Z]/.test(tag)) continue;
        if (tag === 'Form.Item' || tag === 'Space' || tag === 'Tooltip') {
          if (ts.isJsxElement(c)) checkControls(c.children);
          continue;
        }
        if (!FILTER_CONTROLS.has(tag))
          push(
            'filter-unmarked',
            'warn',
            MSG.filterUnmarked,
            lineOf(el.getStart(sf)),
          );
      }
    };
    walk(sf, (n) => {
      if (
        ts.isJsxElement(n) &&
        tagName(n.openingElement) === 'FilterField' &&
        inInstantCard(n)
      )
        checkControls(n.children);
    });
  }

  // 列表筛选即查（用户决定 5）：传了 onSearch 的 FilterCard 要写 instant；状态筛选用 StatusSelect
  if (isPage) {
    /** 本文件从别处导入的名字（status-count 用：导入的选项常量看不到有没有数量） */
    const importedNames = new Set();
    for (const st of sf.statements) {
      const b = ts.isImportDeclaration(st) && st.importClause?.namedBindings;
      if (b && ts.isNamedImports(b))
        for (const e of b.elements) importedNames.add(e.name.text);
    }
    walk(sf, (n) => {
      const el = ts.isJsxElement(n)
        ? n.openingElement
        : ts.isJsxSelfClosingElement(n)
          ? n
          : null;
      if (!el) return;
      const tag = tagName(el);
      const names = attrs(el).map(attrName);
      if (
        tag === 'FilterCard' &&
        names.includes('onSearch') &&
        !names.includes('instant')
      )
        push(
          'filter-instant',
          'error',
          MSG.filterInstant,
          lineOf(el.getStart(sf)),
        );
      if (tag === 'FilterField' && ts.isJsxElement(n)) {
        const label = attrs(el).find((a) => attrName(a) === 'label');
        const text = label && stringOf(label.initializer);
        if (!text || !/状态$/.test(text)) return;
        const inner = n.children.find(
          (c) => ts.isJsxElement(c) || ts.isJsxSelfClosingElement(c),
        );
        let ctl =
          inner && (ts.isJsxElement(inner) ? inner.openingElement : inner);
        // 穿过 Form.Item
        if (ctl && tagName(ctl) === 'Form.Item' && ts.isJsxElement(inner)) {
          const c2 = inner.children.find(
            (c) => ts.isJsxElement(c) || ts.isJsxSelfClosingElement(c),
          );
          ctl = c2 && (ts.isJsxElement(c2) ? c2.openingElement : c2);
        }
        if (ctl && tagName(ctl) === 'Select')
          push(
            'status-select',
            'error',
            MSG.statusSelect,
            lineOf(ctl.getStart(sf)),
          );
      }
      // 状态下拉的选项要带数量（UI-139 第 7 批）：选项写在原地或同文件的变量里时查，别处传进来的不查
      if (tag === 'StatusSelect') {
        const opt = attrs(el).find((a) => attrName(a) === 'options');
        let expr =
          opt?.initializer && ts.isJsxExpression(opt.initializer)
            ? opt.initializer.expression
            : undefined;
        // 变量取离用处最近的那一层作用域里的声明（同名变量在别的函数里也有时，不取错）
        const name = expr && ts.isIdentifier(expr) ? expr.text : undefined;
        if (name) expr = nearestDecl(el, name);
        // 从别的文件导入的选项常量看不到有没有数量，同样报出来：写上数量，或写 lint-ui-ignore status-count 说明，
        // 让例外在 lint 层面可见，不只靠代码注释（UI-139 第 8 批复审：询价看板「全部任务」曾因此漏网）
        if (!expr && name && importedNames.has(name)) {
          push(
            'status-count',
            'error',
            MSG.statusCount,
            lineOf(el.getStart(sf)),
          );
          return;
        }
        // 只查看得清的写法：全是对象的数组、.map(...)；拼接、函数生成的（如商机阶段分组）不查。
        // 每一项都要带数量（2026-12-09 用户决定 8，UI-139 第 8 批）：第 7 批只要求至少一项，
        // 到货差异、售后、退货、实拍任务只给待办状态的数，切到别的状态时看不出有多少
        const objs = optionObjects(expr);
        if (objs && !objs.every(optionHasCount))
          push(
            'status-count',
            'error',
            MSG.statusCount,
            lineOf(el.getStart(sf)),
          );
      }
    });
  }

  // 置灰写原因（UI-139 C8）：Button 同时写 disabled 和 title、Tooltip 直接包着带 disabled 的 Button，改用 ReasonButton
  const isButtonWith = (el, prop) =>
    tagName(el) === 'Button' && attrs(el).some((a) => attrName(a) === prop);
  walk(sf, (n) => {
    const el =
      ts.isJsxSelfClosingElement(n) || ts.isJsxOpeningElement(n) ? n : null;
    if (el && isButtonWith(el, 'disabled') && isButtonWith(el, 'title'))
      push(
        'disabled-reason',
        'error',
        MSG.disabledReason,
        lineOf(el.getStart(sf)),
      );
    if (!ts.isJsxElement(n)) return;
    const outer = tagName(n.openingElement);
    if (outer === 'Link') {
      const inner = n.children.find(
        (c) =>
          (ts.isJsxElement(c) && tagName(c.openingElement) === 'Button') ||
          (ts.isJsxSelfClosingElement(c) && tagName(c) === 'Button'),
      );
      if (inner)
        push('link-button', 'error', MSG.linkButton, lineOf(n.getStart(sf)));
      return;
    }
    if (outer !== 'Tooltip') return;
    // 直接包着，或隔一层 span / div 包着（售后详情原来的「结案」就是 Tooltip > span > 置灰 Button，躲过了只查直接子节点的写法）
    const disabledButtonIn = (children, depth) =>
      children.some((c) => {
        const child = ts.isJsxElement(c)
          ? c.openingElement
          : ts.isJsxSelfClosingElement(c)
            ? c
            : null;
        if (!child) return false;
        if (isButtonWith(child, 'disabled')) return true;
        return (
          depth > 0 &&
          ts.isJsxElement(c) &&
          ['span', 'div'].includes(tagName(child)) &&
          disabledButtonIn(c.children, depth - 1)
        );
      });
    if (disabledButtonIn(n.children, 1))
      push(
        'disabled-reason',
        'error',
        MSG.disabledReason,
        lineOf(n.getStart(sf)),
      );
  });

  // 数字列右对齐：dataIndex 名是数量、金额、单价、笔数类（…Qty、…Amount、…Price、…Count、…Total 等）的列要写 align
  const NUM_INDEX =
    /(qty|Qty|quantity|Quantity|amount|Amount|Cny|Count|total|Total|price|Price|cost|Cost|fee|Fee)$/;
  walk(sf, (n) => {
    if (!ts.isObjectLiteralExpression(n)) return;
    const prop = (k) =>
      n.properties.find(
        (x) => ts.isPropertyAssignment(x) && x.name.getText() === k,
      );
    const di = prop('dataIndex');
    if (!prop('title') || !di || prop('align')) return;
    const name = stringOf(di.initializer);
    if (name && NUM_INDEX.test(name))
      push('num-align', 'error', MSG.numAlign, lineOf(n.getStart(sf)));
  });

  // 账号字段（…By、operator）直接显示：要经 UserName / useUserName 换成姓名。
  // 只看 JSX 子节点、title 属性、模板字符串里的值；作比较、作条件、传给 value / by 属性或 useUserName 的不算
  const ACCOUNT_FIELD = /^([a-z]+By|by|operator)$/;
  walk(sf, (n) => {
    if (!ts.isPropertyAccessExpression(n) || !ACCOUNT_FIELD.test(n.name.text))
      return;
    let c = n;
    while (c.parent) {
      const p = c.parent;
      if (
        (ts.isJsxAttribute(p) && /^(value|by)$/.test(p.name.getText(sf))) ||
        (ts.isCallExpression(p) &&
          /useUserName/.test(p.expression.getText(sf))) ||
        (ts.isBinaryExpression(p) &&
          (/^[!=]==?$/.test(p.operatorToken.getText(sf)) ||
            (p.operatorToken.getText(sf) === '&&' && p.left === c))) ||
        (ts.isConditionalExpression(p) && p.condition === c) ||
        ts.isBlock(p) ||
        ts.isSourceFile(p) ||
        ts.isCallExpression(p)
      )
        return;
      const shown =
        ts.isTemplateSpan(p) ||
        // 详情字段 { label, value: x.paidBy }
        (ts.isPropertyAssignment(p) &&
          p.initializer === c &&
          p.name.getText(sf) === 'value' &&
          p.parent.properties.some(
            (x) => x.name && x.name.getText(sf) === 'label',
          )) ||
        (ts.isJsxExpression(p) &&
          (ts.isJsxElement(p.parent) ||
            ts.isJsxFragment(p.parent) ||
            (ts.isJsxAttribute(p.parent) &&
              p.parent.name.getText(sf) === 'title')));
      if (shown) {
        push('user-name', 'error', MSG.userName, lineOf(n.getStart(sf)));
        return;
      }
      c = p;
    }
  });

  // 弹窗主按钮不用默认「确定」：有提交（onOk / onFinish）又没写按钮文字、也没自定义底栏的 Modal、ModalForm、DrawerForm
  walk(sf, (n) => {
    const el = ts.isJsxElement(n)
      ? n.openingElement
      : ts.isJsxSelfClosingElement(n)
        ? n
        : null;
    if (!el || !/^(Modal|ModalForm|DrawerForm)$/.test(tagName(el))) return;
    const attr = (k) =>
      el.attributes.properties.find(
        (a) => ts.isJsxAttribute(a) && a.name.getText(sf) === k,
      );
    if (!attr('onOk') && !attr('onFinish')) return;
    if (attr('okText') || attr('footer')) return;
    const sub = attr('submitter');
    if (sub && /submitText|render|false/.test(sub.getText(sf))) return;
    const mp = attr('modalProps') || attr('drawerProps');
    if (mp && /okText/.test(mp.getText(sf))) return;
    push('ok-text', 'error', MSG.okText, lineOf(el.getStart(sf)));
  });

  // 必填校验不弹全局提示：message.error / warning 的文字以「请填写、请选择、请上传、请写」等开头
  walk(sf, (n) => {
    if (!isPage || !ts.isCallExpression(n)) return;
    if (!/^message\.(error|warning)$/.test(n.expression.getText(sf))) return;
    const arg = n.arguments[0];
    if (
      arg &&
      /^['"`](请先?(填|选|上传|写)|至少选|请至少)/.test(arg.getText(sf))
    )
      push(
        'toast-validate',
        'error',
        MSG.toastValidate,
        lineOf(n.getStart(sf)),
      );
  });

  // 按钮不写「确认 / 确定」前缀：okText / submitText 和 Button 里的文字
  const CONFIRM =
    /^\s*(确认|确定)(?!\s*$|收货|实收|退货|对账|上线|已|并发送|没收错|工资|订单|：| AI 结果)/;
  const checkConfirm = (x) => {
    if (!x) return;
    if (ts.isConditionalExpression(x)) {
      checkConfirm(x.whenTrue);
      checkConfirm(x.whenFalse);
      return;
    }
    const text = ts.isTemplateExpression(x) ? x.head.text : x.text;
    if (typeof text === 'string' && CONFIRM.test(text))
      push(
        'confirm-prefix',
        'error',
        MSG.confirmPrefix,
        lineOf(x.getStart(sf)),
      );
  };
  walk(sf, (n) => {
    if (
      (ts.isJsxAttribute(n) || ts.isPropertyAssignment(n)) &&
      /^(okText|submitText)$/.test(n.name.getText(sf))
    ) {
      const v = n.initializer;
      checkConfirm(v && ts.isJsxExpression(v) ? v.expression : v);
    }
    if (ts.isJsxElement(n) && n.openingElement.tagName.getText(sf) === 'Button')
      for (const c of n.children)
        checkConfirm(ts.isJsxExpression(c) ? c.expression : c);
  });

  // 等宽字体统一用 MONO_FONT
  walk(sf, (n) => {
    if (!isPage) return;
    if (
      (ts.isStringLiteral(n) || ts.isNoSubstitutionTemplateLiteral(n)) &&
      /\bmonospace\b/.test(n.text)
    )
      push('mono-font', 'error', MSG.monoFont, lineOf(n.getStart(sf)));
  });

  // 必填红星在标签前：内容只有「*」的元素前面不能有文字
  walk(sf, (n) => {
    if (!ts.isJsxElement(n)) return;
    const text = n.children.map((c) => c.getText(sf)).join('');
    if (text.trim() !== '*') return;
    let c = n;
    while (
      c.parent &&
      !ts.isJsxElement(c.parent) &&
      !ts.isJsxFragment(c.parent)
    )
      c = c.parent;
    const siblings = c.parent?.children ?? [];
    const before = siblings.slice(0, siblings.indexOf(c)).some((x) =>
      x
        .getText(sf)
        .replace(/\{' '\}/g, '')
        .trim(),
    );
    if (before)
      push('required-star', 'error', MSG.requiredStar, lineOf(n.getStart(sf)));
  });

  // 页签短名（usePageTitle 第二个参数，没有时用第一个）只写型号或月份：要带模块前缀
  const bareLabel = (e) => {
    if (!e) return false;
    if (ts.isParenthesizedExpression(e) || ts.isNonNullExpression(e))
      return bareLabel(e.expression);
    if (ts.isConditionalExpression(e))
      return bareLabel(e.whenTrue) || bareLabel(e.whenFalse);
    if (
      ts.isBinaryExpression(e) &&
      [
        ts.SyntaxKind.QuestionQuestionToken,
        ts.SyntaxKind.BarBarToken,
        ts.SyntaxKind.AmpersandAmpersandToken,
      ].includes(e.operatorToken.kind)
    )
      return (
        bareLabel(e.right) ||
        (e.operatorToken.kind !== ts.SyntaxKind.AmpersandAmpersandToken &&
          bareLabel(e.left))
      );
    // 只有占位、没有文字的模板：`${model}`
    if (ts.isTemplateExpression(e))
      return (
        !e.head.text.trim() &&
        e.templateSpans.every((sp) => !sp.literal.text.trim()) &&
        e.templateSpans.some((sp) => bareLabel(sp.expression))
      );
    if (ts.isCallExpression(e))
      return /^modelName$/.test(e.expression.getText(sf));
    const name = ts.isIdentifier(e)
      ? e.text
      : ts.isPropertyAccessExpression(e)
        ? e.name.text
        : '';
    return /^(model|month|mpn|mpnDisplay|mpnRaw|period)$/.test(name);
  };
  walk(sf, (n) => {
    if (
      !ts.isCallExpression(n) ||
      !ts.isIdentifier(n.expression) ||
      n.expression.text !== 'usePageTitle'
    )
      return;
    const label = n.arguments[1] ?? n.arguments[0];
    if (bareLabel(label))
      push('tab-label', 'error', MSG.tabLabel, lineOf(n.getStart(sf)));
  });

  // antd Tag 带 color：状态、属性标签统一用 Pill；弹窗页脚「取消」写成文字按钮：统一用默认按钮；
  // ProTable 分页自写 onChange：在 ProTable 渲染期间更新页面组件（用 usePagination）
  walk(sf, (n) => {
    const el = ts.isJsxElement(n)
      ? n.openingElement
      : ts.isJsxSelfClosingElement(n)
        ? n
        : null;
    if (!el) return;
    const name = tagName(el);
    if (name === 'Tag' && attrs(el).some((a) => attrName(a) === 'color'))
      push(
        'antd-tag-color',
        'error',
        MSG.antdTagColor,
        lineOf(el.getStart(sf)),
      );
    if (name === 'ProTable') {
      const pg = attrs(el).find((a) => attrName(a) === 'pagination');
      const obj =
        pg?.initializer && ts.isJsxExpression(pg.initializer)
          ? pg.initializer.expression
          : null;
      if (
        obj &&
        ts.isObjectLiteralExpression(obj) &&
        obj.properties.some(
          (x) =>
            !ts.isSpreadAssignment(x) &&
            /^(onChange|onShowSizeChange)$/.test(x.name?.getText() ?? ''),
        )
      )
        push(
          'protable-pager',
          'error',
          MSG.protablePager,
          lineOf(pg.getStart(sf)),
        );
    }
    if (name === 'Button' && ts.isJsxElement(n)) {
      const type = attrs(el).find((a) => attrName(a) === 'type');
      const text = n.children
        .map((c) => (ts.isJsxText(c) ? c.getText(sf) : '#'))
        .join('')
        .trim();
      if (type && stringOf(type.initializer) === 'text' && text === '取消')
        push('cancel-text', 'error', MSG.cancelText, lineOf(el.getStart(sf)));
    }
  });

  // 长表单：一个 antd Form 里有 4 张及以上分区卡（SectionCard、Section）却没用 FormSections
  if (isPage) {
    walk(sf, (n) => {
      if (!ts.isJsxElement(n) || tagName(n.openingElement) !== 'Form') return;
      let cards = 0;
      let wrapped = false;
      walk(n, (c) => {
        const el = ts.isJsxElement(c)
          ? c.openingElement
          : ts.isJsxSelfClosingElement(c)
            ? c
            : null;
        if (!el) return;
        const name = tagName(el);
        if (name === 'SectionCard' || name === 'Section') cards++;
        if (name === 'FormSections') wrapped = true;
      });
      if (cards >= 4 && !wrapped)
        push(
          'form-sections',
          'error',
          MSG.formSections,
          lineOf(n.openingElement.getStart(sf)),
        );
    });
  }

  // 表格列里直接写 antd Switch：改用 StatusSwitch（列对象 = 有 render，且有 title、dataIndex 或 key）
  walk(sf, (n) => {
    if (!ts.isObjectLiteralExpression(n)) return;
    const prop = (k) =>
      n.properties.find(
        (x) => ts.isPropertyAssignment(x) && x.name.getText() === k,
      );
    const render = prop('render');
    if (!render || !(prop('title') || prop('dataIndex') || prop('key'))) return;
    walk(render.initializer, (c) => {
      const el = ts.isJsxElement(c)
        ? c.openingElement
        : ts.isJsxSelfClosingElement(c)
          ? c
          : null;
      if (el && tagName(el) === 'Switch')
        push('table-switch', 'error', MSG.tableSwitch, lineOf(el.getStart(sf)));
    });
  });

  // 列表用了「创建」「更新」两列就要接列设置（默认收起，必须能打开）；按语法树找调用，注释里写的不算
  const calls = [];
  walk(sf, (n) => {
    if (ts.isCallExpression(n)) calls.push(n);
  });
  const hasSettings = calls.some(
    (n) => n.expression.getText(sf) === 'useColumnSettings',
  );
  // 列表有错误态加重试（listEmpty 传了 onRetry）就要只认最后一次请求：加载中切筛选、连点重试时，
  // 先发后到的结果会冲掉当前结果（UI-139 harden）。取数写在 effect 里、依赖变化时 cancel 的 liveRequests 同样算数，
  // 但只认写在 useEffect 里的：抽屉、子页签在事件里调用的 liveRequests 管不到列表的 load（复审更正）。
  // 按语法树找调用，注释里写的不算。ErrorHint / ErrorState 的 onRetry 不查（规范「数据视图的六种状态」写明了这个边界）
  const inEffect = (n) => {
    for (let p = n.parent; p; p = p.parent) {
      if (ts.isCallExpression(p) && p.expression.getText(sf) === 'useEffect')
        return true;
    }
    return false;
  };
  if (
    isPage &&
    !calls.some((n) => {
      const name = n.expression.getText(sf);
      return (
        name === 'useLatestRequest' || (name === 'liveRequests' && inEffect(n))
      );
    })
  ) {
    for (const n of calls) {
      const [arg] = n.arguments;
      if (
        n.expression.getText(sf) === 'listEmpty' &&
        arg &&
        ts.isObjectLiteralExpression(arg) &&
        arg.properties.some((p) => p.name && p.name.getText(sf) === 'onRetry')
      ) {
        push('list-race', 'error', MSG.listRace, lineOf(n.getStart(sf)));
      }
    }
  }
  if (isPage && !hasSettings) {
    for (const n of calls) {
      const name = n.expression.getText(sf);
      if (name === 'auditColumns' || name === 'proAuditColumns') {
        push(
          'column-settings',
          'error',
          MSG.columnSettings,
          lineOf(n.getStart(sf)),
        );
      }
    }
  }

  // 主题色浅底的条件写法（按语法树判断，D42）：background / backgroundColor 的条件表达式里，
  // 浅底只能出现在「是」分支，且条件是选中、当前类变量（on、active、checked、current 等）或比较、调用（mode === v、picked(id)）；
  // 按类别区分（user ? …、last ? …）、取反（!active ? …）、写在「否」分支、嵌套三元里的都报错
  const SELECTED_COND =
    /^(on|active|checked|selected|sel|cur|current|groupOn|hit|picked|isActive)$|\.current$|===|\(/;
  const PRIMARY_SOFT_MSG = LINE_RULES.find(
    (r) => r.id === 'primary-soft',
  ).message;
  const unwrap = (x) =>
    ts.isParenthesizedExpression(x) ? unwrap(x.expression) : x;
  const isSoft = (x) => /\.primarySoft$/.test(unwrap(x).getText(sf).trim());
  // inSelected：外层已经是选中分支（active ? (danger ? redSoft : primarySoft) : …），里层继承选中态
  const badSoft = (e, inSelected = false) => {
    const yes = unwrap(e.whenTrue);
    const no = unwrap(e.whenFalse);
    // 双重取反（!!x）等于 x 本身，先去掉再判断
    const cond = e.condition.getText(sf).replace(/\s+/g, '').replace(/^!!/, '');
    // 取反（!x、!(x)、!picked(id)）和不等比较（!==）表示「没选中」，不算选中态
    const negated = cond.startsWith('!') || cond.includes('!==');
    // 和字符串常量比较（tone === 'info'、kind === 'ai'）是按类别上色，不算选中态；
    // 和变量比较（mode === value、r.id === activeId）才是「当前选的是这一项」
    const literalCmp = /={2,3}['"`]|['"`]={2,3}/.test(cond);
    const selected =
      inSelected || (!negated && !literalCmp && SELECTED_COND.test(cond));
    if (isSoft(yes) && !selected) return true;
    // 外层已是选中分支时，内层两个分支都属选中态
    if (isSoft(no) && !inSelected) return true;
    return (
      (ts.isConditionalExpression(yes) && badSoft(yes, selected)) ||
      (ts.isConditionalExpression(no) && badSoft(no, inSelected))
    );
  };
  walk(sf, (n) => {
    if (
      !ts.isPropertyAssignment(n) ||
      !['background', 'backgroundColor'].includes(n.name.getText(sf))
    )
      return;
    const init = unwrap(n.initializer);
    if (ts.isConditionalExpression(init) && badSoft(init))
      push('primary-soft', 'error', PRIMARY_SOFT_MSG, lineOf(n.getStart(sf)));
  });

  // 可选卡片（R42）：选中时底色从卡片色或卡内浅灰换成主题色浅底，改用 choiceCard()；换行写法也查得到
  const isIdleSurface = (x) =>
    /\.(card|inset)$/.test(unwrap(x).getText(sf).trim());
  walk(sf, (n) => {
    if (
      !ts.isPropertyAssignment(n) ||
      !['background', 'backgroundColor'].includes(n.name.getText(sf))
    )
      return;
    const init = unwrap(n.initializer);
    if (
      ts.isConditionalExpression(init) &&
      ((isSoft(init.whenTrue) && isIdleSurface(init.whenFalse)) ||
        (isSoft(init.whenFalse) && isIdleSurface(init.whenTrue)))
    )
      push('choice-card', 'error', MSG.choiceCard, lineOf(n.getStart(sf)));
  });
  // 表格当前行用 onRow 写主题色浅底：固定列的单元格会把它盖掉，改用 rowClassName 加 CURRENT_ROW
  walk(sf, (n) => {
    if (!ts.isJsxAttribute(n) || n.name.getText(sf) !== 'onRow') return;
    walk(n, (c) => {
      if (
        !ts.isPropertyAssignment(c) ||
        !['background', 'backgroundColor'].includes(c.name.getText(sf))
      )
        return;
      const v = c.initializer.getText(sf);
      if (/\.primarySoft\b/.test(v))
        push('choice-card', 'error', MSG.choiceCard, lineOf(c.getStart(sf)));
      else if (v.trim() !== 'undefined')
        push('row-bg', 'error', MSG.rowBg, lineOf(c.getStart(sf)));
    });
  });

  // 进度条颜色：strokeColor 只能是 palette.chart（按语法树判断，换行写法也查得到）
  walk(sf, (n) => {
    if (
      !ts.isJsxAttribute(n) ||
      n.name.getText(sf) !== 'strokeColor' ||
      !n.initializer
    )
      return;
    const init = n.initializer;
    const expr = ts.isJsxExpression(init) ? init.expression : init;
    if (expr && expr.getText(sf).replace(/\s+/g, '') === 'palette.chart')
      return;
    push('progress-color', 'error', MSG.progressColor, lineOf(n.getStart(sf)));
  });

  // 写死的颜色：只看字符串里的颜色值，链接地址、id 不算
  if (isPage) {
    const COLOR =
      /#(?:[0-9a-fA-F]{8}|[0-9a-fA-F]{6}|[0-9a-fA-F]{4}|[0-9a-fA-F]{3})(?![\w-])|\b(rgba?|hsla?)\(\s*\d/g;
    const NOT_COLOR_ATTR = new Set(['href', 'to', 'id', 'key', 'htmlFor']);
    const check = (text, node) => {
      const p = node.parent;
      const owner =
        p && ts.isJsxAttribute(p)
          ? p.name.getText()
          : p && ts.isJsxExpression(p) && ts.isJsxAttribute(p.parent)
            ? p.parent.name.getText()
            : p && ts.isPropertyAssignment(p)
              ? p.name.getText()
              : '';
      if (NOT_COLOR_ATTR.has(owner)) return;
      COLOR.lastIndex = 0;
      for (let m = COLOR.exec(text); m; m = COLOR.exec(text)) {
        if (/^#f{3}(f{3})?$/i.test(m[0])) continue;
        push('hardcoded-color', 'error', MSG.color, lineOf(node.getStart(sf)));
        return;
      }
    };
    walk(sf, (n) => {
      if (ts.isStringLiteral(n) || ts.isNoSubstitutionTemplateLiteral(n))
        check(n.text, n);
      else if (
        ts.isTemplateHead(n) ||
        ts.isTemplateMiddle(n) ||
        ts.isTemplateTail(n)
      )
        check(n.text, n);
    });
  }

  // 输入框提示：搜索框超过三项判错；其余超过三项或超过 20 个字只提示；多行文本框不查
  walk(sf, (n) => {
    let text = null;
    let el = null;
    if (ts.isJsxAttribute(n) && n.name.getText() === 'placeholder') {
      text = stringOf(n.initializer);
      el = n.parent.parent;
    } else if (
      ts.isPropertyAssignment(n) &&
      n.name.getText() === 'placeholder'
    ) {
      text = stringOf(n.initializer);
    }
    if (text === null || inExempt(n.getStart(sf))) return;
    const tag = el ? tagName(el) : '';
    if (/TextArea|textarea/.test(tag)) return;
    let search =
      /Search/.test(tag) ||
      (el
        ? attrs(el).some(
            (a) => attrName(a) === 'prefix' && /Search/.test(a.getText(sf)),
          )
        : false);
    for (let p = n.parent; p && !search; p = p.parent) {
      if (ts.isJsxElement(p) && tagName(p.openingElement) === 'FilterField')
        search = true;
    }
    const isUrl = /:\/\/|www\./.test(text);
    const items = isUrl
      ? 1
      : text.split(/[、，,]/).filter((s) => s.trim()).length;
    const line = lineOf(n.getStart(sf));
    if (items > 3 && search)
      push(
        'long-placeholder',
        'error',
        `搜索框提示最多三项（现在 ${items} 项），完整范围放进帮助图标`,
        line,
      );
    else if (items > 3)
      push(
        'long-placeholder',
        'warn',
        `输入框提示有 ${items} 项，考虑只留最常用的`,
        line,
      );
    else if (text.length > 20)
      push(
        'long-placeholder',
        'warn',
        `输入框提示 ${text.length} 个字，单行输入框里可能显示不全`,
        line,
      );
  });

  // 帮助说明的单行过长（2026-12-04 用户指出定价策略的公式被折断）：说明卡最宽 600，按「；」「。」和 \n 分行后，
  // 任何一行超过 600（中文 13px、其他约 7.4px）就会在句子中间折行。在语义处写 \n 分行，公式单独一行。
  // 查 help 属性、HelpTip 的 title、名字带 HELP 的常量对象里的值；模板字符串的插值按 4 个字符估算
  const helpStrings = (n) => {
    if (!n) return [];
    if (ts.isJsxExpression(n)) return helpStrings(n.expression);
    if (ts.isParenthesizedExpression(n)) return helpStrings(n.expression);
    if (ts.isConditionalExpression(n))
      return [...helpStrings(n.whenTrue), ...helpStrings(n.whenFalse)];
    if (ts.isStringLiteral(n) || ts.isNoSubstitutionTemplateLiteral(n))
      return [n.text];
    if (ts.isTemplateExpression(n))
      return [
        n.head.text +
          n.templateSpans.map((sp) => `XXXX${sp.literal.text}`).join(''),
      ];
    return [];
  };
  const helpWidth = (t) =>
    [...t].reduce((w, ch) => w + (ch.codePointAt(0) > 0x2e80 ? 13 : 7.4), 0);
  const checkHelp = (node, texts) => {
    if (inExempt(node.getStart(sf))) return;
    for (const t of texts) {
      const long = t
        .split(/\n|(?<=[；。])/)
        .map((l) => l.trim())
        .find((l) => helpWidth(l) > 600);
      if (long)
        push(
          'help-line',
          'error',
          `${MSG.helpLine}（「${long.slice(0, 16)}…」约 ${Math.round(helpWidth(long))}px）`,
          lineOf(node.getStart(sf)),
        );
    }
  };
  walk(sf, (n) => {
    if (ts.isJsxAttribute(n)) {
      const name = n.name.getText();
      const tag = tagName(n.parent.parent);
      if (name === 'help' || (name === 'title' && tag === 'HelpTip'))
        checkHelp(n, helpStrings(n.initializer));
    } else if (ts.isPropertyAssignment(n)) {
      const key = n.name.getText();
      let inHelpObject = false;
      const obj = n.parent;
      if (ts.isObjectLiteralExpression(obj)) {
        const decl = obj.parent;
        inHelpObject =
          ts.isAsExpression(decl) || ts.isVariableDeclaration(decl)
            ? /HELP/.test(
                (ts.isAsExpression(decl)
                  ? decl.parent
                  : decl
                ).name?.getText?.() ?? '',
              )
            : false;
      }
      if (key === 'help' || inHelpObject)
        checkHelp(n, helpStrings(n.initializer));
    }
  });

  // 搜索条件区的提示放不下（UI-139 C12）：一格至少 148 宽（FILTER_CELL），关键词两格至少 308 宽，
  // 去掉放大镜、清空和帮助图标后约 222 宽（14px 字约 15 个，留一字余量按 14 算）；名称作前缀的文本框
  // 和名称共用一格，去掉内边距和清空图标后约 104 宽，名称加提示超过 7 个字就会截断（1366 宽实测）。
  // 完整搜索范围写在 FilterField 的 help 里
  const textWidth = (t) =>
    [...t].reduce((a, c) => a + (/[\u2E80-\uFFFF]/.test(c) ? 1 : 0.55), 0);
  walk(sf, (n) => {
    if (!ts.isJsxAttribute(n) || n.name.getText() !== 'placeholder') return;
    const text = stringOf(n.initializer);
    if (text === null || text === '全部' || inExempt(n.getStart(sf))) return;
    const el = n.parent.parent;
    let field = null;
    for (let p = el.parent; p; p = p.parent) {
      if (ts.isJsxElement(p) && tagName(p.openingElement) === 'FilterField') {
        field = p.openingElement;
        break;
      }
    }
    if (!field) return;
    const tag = tagName(el);
    const keyword =
      tag === 'KeywordInput' ||
      attrs(el).some(
        (a) => attrName(a) === 'prefix' && /Search/.test(a.getText(sf)),
      );
    const line = lineOf(n.getStart(sf));
    if (keyword) {
      if (textWidth(text) > 14)
        push(
          'filter-placeholder',
          'error',
          `关键词提示约 ${Math.ceil(textWidth(text))} 个字，搜索框里放不下（最多约 14 个字）；只写最常用的两三项，完整范围放 FilterField 的 help`,
          line,
        );
      return;
    }
    if (tag !== 'Input') return;
    const labelAttr = attrs(field).find((a) => attrName(a) === 'label');
    const label = labelAttr ? (stringOf(labelAttr.initializer) ?? '') : '';
    // 提示和名称有两个字相同时 FilterField 会去掉提示（ListLayout 的 textPlaceholder），不会截断
    for (let i = 0; i + 2 <= text.length; i += 1)
      if (label.includes(text.slice(i, i + 2))) return;
    const total = textWidth(label) + textWidth(text);
    // 占两格（span={2}）的文本框多一格加间距（160 宽，约 11 个字）
    const wide = attrs(field).some(
      (a) => attrName(a) === 'span' && /2/.test(a.getText(sf)),
    );
    const limit = wide ? 18 : 7;
    if (total > limit)
      push(
        'filter-placeholder',
        'warn',
        `名称「${label}」加提示约 ${Math.ceil(total)} 个字，和名称挤在一格里会被截断；提示缩短或放进 help`,
        line,
      );
  });

  // 结果数交给 MainCard 的 count + unit（UI-139 C15）：不在 left 里自己拼「共 N 条 / 张」，
  // 否则第一次加载先闪「共 0 条」、没有千分位，单位也各写各的
  walk(sf, (n) => {
    if (
      !(ts.isJsxOpeningElement(n) || ts.isJsxSelfClosingElement(n)) ||
      tagName(n) !== 'MainCard'
    )
      return;
    const left = attrs(n).find((a) => attrName(a) === 'left');
    if (!left?.initializer || inExempt(left.getStart(sf))) return;
    if (/共 ?(\$\{|\{)/.test(left.initializer.getText(sf)))
      push(
        'count-left',
        'error',
        'MainCard 的 left 里自己拼了「共 N …」：结果数传 count，单位传 unit（单据「张」、记录和档案「条」，其他写对象如「个客户」）',
        lineOf(left.getStart(sf)),
      );
  });

  // 例外本身的问题
  for (const ig of ignores.values()) {
    if (!RULE_NAMES.has(ig.rule)) {
      issues.push({
        file: rel,
        line: ig.line + 1,
        rule: 'ignore-invalid',
        level: 'error',
        message: `例外里的规则名「${ig.rule}」不存在`,
      });
    } else if (!ig.reason) {
      issues.push({
        file: rel,
        line: ig.line + 1,
        rule: 'ignore-invalid',
        level: 'error',
        message: '例外要写明原因：lint-ui-ignore 规则名: 原因',
      });
    } else if (!ig.used) {
      issues.push({
        file: rel,
        line: ig.line + 1,
        rule: 'ignore-unused',
        level: 'warn',
        message: '这条例外没有用上，可以删掉',
      });
    }
  }
  return issues.sort((a, b) => a.line - b.line);
}

function run(targets, base = ROOT) {
  const issues = [];
  const missing = [];
  for (const t of targets) {
    const abs = path.resolve(base, t);
    if (!fs.existsSync(abs)) {
      missing.push(t);
      continue;
    }
    for (const f of listFiles(abs)) {
      const rel = path.relative(ROOT, f);
      if (isSkipped(rel)) continue;
      issues.push(...checkSource(fs.readFileSync(f, 'utf8'), rel));
    }
  }
  return { issues, missing };
}

const domainOf = (file) => posix(file).split('/').slice(1, 3).join('/');

function main(argv) {
  const flags = new Set(argv.filter((a) => a.startsWith('--')));
  const targets = argv.filter((a) => !a.startsWith('--'));
  const explicit = targets.length > 0;
  // npm run 会把当前目录记在 INIT_CWD：指定的路径按调用时所在目录解析
  const base = explicit ? process.env.INIT_CWD || process.cwd() : ROOT;
  const { issues, missing } = run(explicit ? targets : ENFORCED, base);
  if (missing.length) {
    process.stderr.write(
      `lint:ui：找不到 ${missing.join('、')}（按 ${base} 解析）\n`,
    );
    return 2;
  }

  if (flags.has('--json')) {
    process.stdout.write(`${JSON.stringify(issues, null, 2)}\n`);
  } else if (flags.has('--by-domain')) {
    const by = new Map();
    for (const it of issues) {
      const d = domainOf(it.file);
      const row = by.get(d) || { domain: d, error: 0, warn: 0, rules: {} };
      row[it.level]++;
      row.rules[it.rule] = (row.rules[it.rule] || 0) + 1;
      by.set(d, row);
    }
    for (const r of [...by.values()].sort((a, b) =>
      a.domain.localeCompare(b.domain),
    )) {
      const rules = Object.entries(r.rules)
        .map(([k, v]) => `${k} ${v}`)
        .join('、');
      process.stdout.write(
        `${r.domain}\t错误 ${r.error}\t提示 ${r.warn}\t${rules}\n`,
      );
    }
  } else {
    for (const it of issues) {
      process.stdout.write(
        `${posix(it.file)}:${it.line}  ${it.level === 'error' ? '错误' : '提示'}  ${it.rule}  ${it.message}\n`,
      );
    }
  }
  const errors = issues.filter((i) => i.level === 'error');
  if (!flags.has('--json')) {
    process.stderr.write(
      `\nlint:ui：${errors.length} 个错误，${issues.length - errors.length} 个提示\n`,
    );
  }
  return errors.length > 0 ? 1 : 0;
}

module.exports = { checkSource, run, main, ENFORCED, GLOSSARY };

if (require.main === module) {
  process.exitCode = main(process.argv.slice(2));
}
