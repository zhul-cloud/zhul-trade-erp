const path = require('node:path');
const { checkSource, GLOSSARY } = require('./lint-ui');

const PAGE = path.join('src', 'pages', 'sales', 'demo.tsx');
const COMP = path.join('src', 'components', 'Demo', 'index.tsx');
const rules = (src, rel = PAGE) =>
  checkSource(src, rel).map((i) => `${i.rule}:${i.level}`);

describe('lint:ui', () => {
  it('印在单据上的备注用公共常量，不各写各的（UI-139 第 8 批）', () => {
    expect(rules("const a = '备注（显示在报价单上）';")).toContain(
      'printed-remark:error',
    );
    expect(rules('const a = <div>备注（会显示在 PI 上）</div>;')).toContain(
      'printed-remark:error',
    );
    expect(rules('const a = { label: PRINTED_REMARK_LABEL };')).not.toContain(
      'printed-remark:error',
    );
    // 公共组件里定义常量本身不拦
    expect(
      rules("export const PRINTED_REMARK_LABEL = '备注（印在单据上）';", COMP),
    ).not.toContain('printed-remark:error');
  });
  it('查出渐变与发光', () => {
    expect(
      rules("const a = { background: 'linear-gradient(90deg, red, blue)' };"),
    ).toContain('gradient:error');
    expect(rules('ctx.createLinearGradient(0, 0, 1, 1);', COMP)).toContain(
      'gradient:error',
    );
    expect(rules("const a = { textShadow: '0 0 4px red' };", COMP)).toContain(
      'glow:error',
    );
    expect(
      rules(
        "const a = { boxShadow: '0 0 24px rgba(59, 130, 246, 0.6)' };",
        COMP,
      ),
    ).toContain('glow:error');
    // 普通投影、焦点环不算发光
    expect(
      rules("const a = { boxShadow: '0 0 0 4px #637381' };", COMP),
    ).not.toContain('glow:error');
    expect(
      rules(
        "const a = { boxShadow: '0 8px 16px rgba(145,158,171,.24)' };",
        COMP,
      ),
    ).not.toContain('glow:error');
  });

  it('字重只用 400、600（检查表 #7）', () => {
    expect(rules('const a = { fontWeight: 700 };')).toContain(
      'cjk-weight:error',
    );
    expect(rules('const a = { fontWeight: cur ? 600 : 500 };')).toContain(
      'cjk-weight:error',
    );
    expect(rules("const a = { fontWeight: 'bold' };")).toContain(
      'cjk-weight:error',
    );
    expect(rules('const css = `h2{font-weight:700}`;')).toContain(
      'cjk-weight:error',
    );
    expect(rules('const a = { fontWeight: cur ? 600 : 400 };')).not.toContain(
      'cjk-weight:error',
    );
  });

  it('字号不在字阶里报错（15、17）', () => {
    expect(rules('const a = { fontSize: 15 };')).toContain('font-scale:error');
    // 条件式里的 17 也要拦（UI-126）
    expect(rules('const a = { fontSize: c ? 16 : 17 };')).toContain(
      'font-scale:error',
    );
    expect(rules('const a = { fontSize: 16 };')).not.toContain(
      'font-scale:error',
    );
  });

  it('文字字号不在字阶里报错，图标放行', () => {
    expect(rules('<b style={{ fontSize: 22 }}>{total}</b>')).toContain(
      'font-scale:error',
    );
    expect(rules('<span style={{ fontSize: 11 }}>说明</span>')).toContain(
      'font-scale:error',
    );
    expect(rules('<X size="1em" style={{ fontSize: 10 }} />')).not.toContain(
      'font-scale:error',
    );
    expect(
      rules('<span style={{ fontSize: 18 }}>\n  <Zap size="1em" />\n</span>'),
    ).not.toContain('font-scale:error');
    expect(
      rules('<i style={{ fontSize: 18 }}>{ok && <Check size="1em" />}</i>'),
    ).not.toContain('font-scale:error');
    expect(rules('<b style={{ fontSize: 20 }}>{total}</b>')).not.toContain(
      'font-scale:error',
    );
    expect(
      rules(
        '<i style={{ fontSize: 18 }}>{on ? <A size="1em" /> : <B size="1em" />}</i>',
      ),
    ).not.toContain('font-scale:error');
    expect(rules('<i style={{ fontSize: 22 }}>{o.icon}</i>')).not.toContain(
      'font-scale:error',
    );
    expect(rules('<b style={{ fontSize: 12.5 }}>{name}</b>')).toContain(
      'font-scale:error',
    );
  });

  it('选中态用主按钮报错（改用 ChoiceChips / QuickFilters）', () => {
    expect(
      rules("<Button type={on ? 'primary' : 'default'}>明天</Button>"),
    ).toContain('choice-primary:error');
    expect(rules('<Button type="primary">保存</Button>')).not.toContain(
      'choice-primary:error',
    );
  });

  it('整张卡片选中换主题色浅底报错（改用 choiceCard，R42）', () => {
    const has = (src) => rules(src).includes('choice-card:error');
    expect(
      has(
        'const s = { background: active ? palette.primarySoft : palette.card };',
      ),
    ).toBe(true);
    // 换行写法、卡内浅灰底也查得到
    expect(
      has(`const s = {
        background: on
          ? palette.primarySoft
          : palette.inset,
      };`),
    ).toBe(true);
    // 表格当前行用 onRow 写底色
    expect(
      has(
        '<Table onRow={(r) => ({ style: { background: r.id === cur ? palette.primarySoft : undefined } })} />',
      ),
    ).toBe(true);
    // 快捷筛选这类透明底小控件、改用 choiceCard 的不报
    expect(
      has(
        "const s = { background: on ? palette.primarySoft : 'transparent' };",
      ),
    ).toBe(false);
    expect(has('const s = { ...choiceCard(palette, active) };')).toBe(false);
  });

  it('和字符串常量比较是按类别上色，主题色浅底报错', () => {
    expect(
      rules(
        "const s = { background: tone === 'info' ? palette.primarySoft : palette.card };",
      ),
    ).toContain('primary-soft:error');
    expect(
      rules(
        'const s = { background: mode === value ? palette.primarySoft : undefined };',
      ),
    ).not.toContain('primary-soft:error');
  });

  it('onRow 里写行底色报错（固定列会盖掉，改用 rowClassName）', () => {
    expect(
      rules(
        '<Table onRow={(r) => ({ style: { background: r.sub ? palette.inset : undefined } })} />',
      ),
    ).toContain('row-bg:error');
    expect(
      rules('<Table onRow={(r) => ({ style: { cursor: "pointer" } })} />'),
    ).not.toContain('row-bg:error');
  });

  it('银行账户拼成一串报错（改用 BankAccountLabel）', () => {
    expect(
      // biome-ignore lint/suspicious/noTemplateCurlyInString: 被检查的源码文本
      rules('const o = { label: `${a.bankName} ${a.accountNoMasked}` };'),
    ).toContain('bank-label:error');
  });

  it('数量、金额类列没写右对齐报错，写了或文字列放行', () => {
    expect(
      rules("const c = [{ title: '数量', dataIndex: 'totalQty', width: 80 }];"),
    ).toContain('num-align:error');
    expect(
      rules(
        "const c = [{ title: '金额', align: 'right' as const, dataIndex: 'amountCny' }];",
      ),
    ).not.toContain('num-align:error');
    expect(
      rules("const c = [{ title: '客户', dataIndex: 'customerName' }];"),
    ).not.toContain('num-align:error');
  });

  it('直接显示账号字段报错，经 UserName 或只作比较放行', () => {
    expect(rules('const a = <span>{r.confirmedBy} 已确认</span>;')).toContain(
      'user-name:error',
    );
    expect(
      rules('const a = <span title={`$' + '{r.markedBy} 标记`}>x</span>;'),
    ).toContain('user-name:error');
    expect(
      rules("const a = [{ label: '登记人', value: r.paidBy }];"),
    ).toContain('user-name:error');
    expect(rules('const a = <span>{a.by} 接受</span>;')).toContain(
      'user-name:error',
    );
    expect(
      rules('const a = <span><UserName value={r.confirmedBy} /></span>;'),
    ).not.toContain('user-name:error');
    expect(
      rules("const a = <span>{r.createBy === me ? '我' : '别人'}</span>;"),
    ).not.toContain('user-name:error');
  });

  it('弹窗主按钮用默认「确定」报错，写了按钮文字放行', () => {
    expect(rules('const a = <Modal title="改日期" onOk={go} />;')).toContain(
      'ok-text:error',
    );
    expect(
      rules('const a = <Modal title="改日期" onOk={go} okText="保存" />;'),
    ).not.toContain('ok-text:error');
    expect(
      rules(
        "const a = <ModalForm onFinish={go} submitter={{ searchConfig: { submitText: '保存' } }} />;",
      ),
    ).not.toContain('ok-text:error');
  });

  it('必填校验弹全局提示报错，业务失败提示放行', () => {
    expect(rules("if (!a) { message.error('请填写名称'); return; }")).toContain(
      'toast-validate:error',
    );
    expect(rules("if (!a) message.warning('至少选一个型号');")).toContain(
      'toast-validate:error',
    );
    expect(rules('message.error(readBizError(e).message);')).not.toContain(
      'toast-validate:error',
    );
  });

  it('必填红星在标签后报错，在标签前放行', () => {
    expect(
      rules('const a = <div>货代 <span style={s}>*</span></div>;'),
    ).toContain('required-star:error');
    expect(
      rules('const a = <div>{text}{req && <span style={s}> *</span>}</div>;'),
    ).toContain('required-star:error');
    expect(
      rules('const a = <div>{req && <span style={s}>* </span>}{text}</div>;'),
    ).not.toContain('required-star:error');
  });

  it('按钮文字不写「确认」前缀，业务动作放行', () => {
    expect(rules('const a = <Modal onOk={f} okText="确认退款" />;')).toContain(
      'confirm-prefix:error',
    );
    expect(rules('const a = <Button>确定处理</Button>;')).toContain(
      'confirm-prefix:error',
    );
    expect(rules('const a = <Button>{x ? `确认付款` : 1}</Button>;')).toContain(
      'confirm-prefix:error',
    );
    for (const ok of ['确认收货', '确认工资', '确认已付', '退款', '确定'])
      expect(rules(`const a = <Button>${ok}</Button>;`)).not.toContain(
        'confirm-prefix:error',
      );
  });

  it('失败提示只写「xx失败」报错，带原因或做法的放行（UI-139 C6）', () => {
    for (const bad of [
      "message.error('保存失败');",
      'message.error("权限保存失败");',
      "message.warning('加载详情失败');",
      "message.error('通知加载失败，请稍后重试');",
      "message.error('下载失败，请稍后再试', 3);",
    ])
      expect(rules(bad, COMP)).toContain('fail-toast:error');
    for (const ok of [
      'message.error(readBizError(e).message);',
      "message.error('复制失败，请手动选中复制');",
      // biome-ignore lint/suspicious/noTemplateCurlyInString: 被检查的源码里本来就是模板字符串
      'message.error(`保存失败：${readBizError(e).message}`);',
      "message.error('没有可退的订单');",
    ])
      expect(rules(ok, COMP)).not.toContain('fail-toast:error');
  });

  it('操作列只有「查看」报错，有别的动作或主动作放行（用户决定 4，UI-139 C9）', () => {
    const view =
      "{ key: 'view', label: '查看', icon: <Eye size={18} />, onClick: open }";
    expect(rules(`const a = <RowActions inline={[${view}]} />;`)).toContain(
      'view-only-actions:error',
    );
    for (const ok of [
      `const a = <RowActions inline={[${view}, canEdit && edit]} />;`,
      `const a = <RowActions inline={[${view}]} more={[del]} />;`,
      `const a = <RowActions primary={ship} inline={[${view}]} />;`,
      "const a = <RowActions inline={[{ key: 'edit', label: '编辑', icon, onClick }]} />;",
      // 名称随状态变化（草稿是「编辑」）的不算
      "const a = <RowActions inline={[{ key: 'v', label: d ? '编辑' : '查看', icon, onClick }]} />;",
    ])
      expect(rules(ok)).not.toContain('view-only-actions:error');
  });

  it('汇总数字不用 ?? 0 先显示 0（UI-139 C7）', () => {
    expect(
      rules("const s = [{ label: '付款合计', value: stats?.total ?? 0 }];"),
    ).toContain('summary-zero:error');
    expect(rules('const s = { value: t?.items ?? 0, currency };')).toContain(
      'summary-zero:error',
    );
    // biome-ignore lint/suspicious/noTemplateCurlyInString: 被检查的源码里本来就是模板字符串
    expect(rules('const s = { value: `${t?.count ?? 0} 张` };')).toContain(
      'summary-zero:error',
    );
    expect(rules('const s = { value: fmt(t?.amount ?? 0) };')).toContain(
      'summary-zero:error',
    );
    for (const ok of [
      "const s = [{ label: '付款合计', value: stats?.total }];",
      'const s = { value: x ?? 0 };',
      'const s = { value: t?.rate ?? 0.5 };',
      // biome-ignore lint/suspicious/noTemplateCurlyInString: 被检查的源码里本来就是模板字符串
      'const s = { value: t ? `${t.count} 张` : undefined };',
    ])
      expect(rules(ok)).not.toContain('summary-zero:error');
    // 组件目录不查
    expect(rules('const s = { value: t?.items ?? 0 };', COMP)).not.toContain(
      'summary-zero:error',
    );
  });

  it('写死等宽字体报错，用 MONO_FONT 放行', () => {
    expect(
      rules("const a = <b style={{ fontFamily: 'Menlo, monospace' }}>x</b>;"),
    ).toContain('mono-font:error');
    expect(
      rules('const a = <b style={{ fontFamily: MONO_FONT }}>x</b>;'),
    ).not.toContain('mono-font:error');
  });

  it('属性标签用状态色报错，灰与属性色放行（D75）', () => {
    expect(rules('<Pill tone="orange">对私</Pill>')).toContain(
      'attr-tone:error',
    );
    expect(rules('<Pill tone="green">现货</Pill>')).toContain(
      'attr-tone:error',
    );
    expect(rules('<Pill tone="violet">核心</Pill>')).toContain(
      'attr-tone:error',
    );
    expect(rules('<Pill tone="purple">对私</Pill>')).not.toContain(
      'attr-tone:error',
    );
    expect(rules('<Pill tone="gray">客户指定</Pill>')).not.toContain(
      'attr-tone:error',
    );
    expect(rules('<Pill tone="indigo">本公司</Pill>')).not.toContain(
      'attr-tone:error',
    );
  });

  it('页面里写死的颜色报错，纯白和组件目录不报', () => {
    expect(rules("const a = { color: '#2563EB' };")).toContain(
      'hardcoded-color:error',
    );
    expect(rules("const a = { color: 'rgba(0, 0, 0, .5)' };")).toContain(
      'hardcoded-color:error',
    );
    expect(rules("const a = { color: '#fff' };")).not.toContain(
      'hardcoded-color:error',
    );
    expect(rules("const a = { color: '#FFFFFF' };")).not.toContain(
      'hardcoded-color:error',
    );
    expect(rules("const a = { color: '#2563EB' };", COMP)).not.toContain(
      'hardcoded-color:error',
    );
    // 链接锚点不是颜色
    expect(rules('<a href="#main">跳</a>')).not.toContain(
      'hardcoded-color:error',
    );
  });

  it('旧页头、面包屑与旧等宽字体', () => {
    expect(rules('<PageTitle title="客户" description="说明" />')).toContain(
      'old-header:error',
    );
    expect(rules('<Breadcrumb items={items} />')).toContain('old-header:error');
    expect(rules("<Detail crumbs={['客户']} />")).toContain('old-header:error');
    expect(rules("const a = { fontFamily: 'IBM Plex Mono' };")).toContain(
      'ibm-plex:error',
    );
  });

  it('用词表：不用的说法报错并给出统一说法，注释和确认框不查（UI-139 C16）', () => {
    expect(rules('<Button>下载示例模版</Button>')).toContain('glossary:error');
    expect(rules("const t = '最后修改人';", COMP)).toContain('glossary:error');
    expect(rules("{ value: 'supplier', label: '老供应商' }")).toContain(
      'glossary:error',
    );
    expect(rules('<Button>交快递</Button>')).toContain('glossary:error');
    // 按钮和弹窗同名、按钮写动词 + 对象（UI-139 clarify）
    expect(rules('<Button>修改出运信息</Button>')).toContain('glossary:error');
    expect(rules('<Button>去添加</Button>')).toContain('glossary:error');
    expect(rules("const t = '去添加';")).toContain('glossary:error');
    // 写明对象的「去添加 + 对象」不报
    expect(rules('<Button>去添加供应商</Button>')).not.toContain(
      'glossary:error',
    );
    expect(rules('<Button>去添加{currency}账户</Button>')).not.toContain(
      'glossary:error',
    );
    expect(rules('<Button>添加 EUR 账户</Button>')).not.toContain(
      'glossary:error',
    );
    const [hit] = checkSource('<Button>下载示例模版</Button>', PAGE);
    expect(hit.message).toContain('不写「模版」，写模板');
    // 统一后的说法、注释里的旧说法不报
    expect(rules('<Button>下载示例模板</Button>')).not.toContain(
      'glossary:error',
    );
    expect(rules('// 原「交快递」改名为交货代\nconst a = 1;')).not.toContain(
      'glossary:error',
    );
    expect(
      rules("modal.confirm({ title: '资料已核对？', content: '' });"),
    ).not.toContain('glossary:error');
  });

  it('用词表与规范文档一致：每个不用的说法都写进了 ui-design-patterns「用词表」', () => {
    const fs = require('node:fs');
    const doc = fs.readFileSync(
      path.join(
        __dirname,
        '..',
        '..',
        '.claude',
        'context',
        'ui-design-patterns.md',
      ),
      'utf8',
    );
    const at = doc.indexOf('\n## 用词表');
    expect(at).toBeGreaterThanOrEqual(0);
    const end = doc.indexOf('\n## ', at + 1);
    const section = doc.slice(at, end < 0 ? undefined : end);
    for (const [bad] of GLOSSARY) expect(section).toContain(bad);
  });

  it('阶段只写名称，不写阶段码（UI-139 第 6 批 C17）', () => {
    expect(rules("return '进入 A2 使用确认';")).toContain('stage-code:error');
    expect(rules('<p>新建 S1 商机</p>')).toContain('stage-code:error');
    expect(
      rules("message.success('已记录，推进到「商务谈判」');"),
    ).not.toContain('stage-code:error');
    expect(rules("return '进入「使用确认」';")).not.toContain(
      'stage-code:error',
    );
    // 售后等级、型号里的 S7 不是阶段
    expect(
      rules("PENDING: '等级待定时按 S2：首次 2 个工作小时',"),
    ).not.toContain('stage-code:error');
    expect(rules("placeholder: '官网写明 Siemens S7 维修服务',")).not.toContain(
      'stage-code:error',
    );
  });

  it('内部名称与技术枚举不外露（UI-139 C17）', () => {
    expect(rules('<p>支持 llm-wiki 商品文件</p>')).toContain(
      'internal-name:error',
    );
    expect(
      rules("const o = [{ label: 'STRING', value: 'STRING' }];", COMP),
    ).toContain('internal-name:error');
    expect(rules("const o = [{ label: 'ROLE_WH', value: 1 }];")).toContain(
      'internal-name:error',
    );
    // 贸易术语、单个缩写是正常说法；value 写枚举原值不算外露
    expect(rules("const o = [{ label: 'FOB', value: 'FOB' }];")).not.toContain(
      'internal-name:error',
    );
    expect(
      rules("const o = [{ label: '文本', value: 'STRING' }];"),
    ).not.toContain('internal-name:error');
    expect(rules('// 解析 llm-wiki 商品文件\nconst a = 1;')).not.toContain(
      'internal-name:error',
    );
  });

  it('单号列表头不写笼统的「编号」', () => {
    expect(
      rules("const c = [{ title: '编号', dataIndex: 'payableNo' }];"),
    ).toContain('doc-no-title:error');
    expect(
      rules("const c = [{ title: '应付单号', dataIndex: 'payableNo' }];"),
    ).not.toContain('doc-no-title:error');
  });

  it('常识性套话报错，「保存后生效」只提示', () => {
    expect(rules('<span>点击进入对应列表</span>')).toContain('filler:error');
    expect(rules('<span>保存后生效</span>')).toContain('filler-maybe:warn');
  });

  it('确认弹窗、警告条、气泡确认里的文字不检查', () => {
    const src = [
      'modal.confirm({',
      "  title: '确认',",
      "  content: '点击进入对应列表',",
      '});',
      '<Alert type="warning" message="保存后生效" />',
      '<Popconfirm title="点击可跳转">',
      '  <a>删</a>',
      '</Popconfirm>',
    ].join('\n');
    expect(rules(src)).toEqual([]);
  });

  it('搜索框提示超过三项报错；其余超过三项或过长只提示；多行文本框、网址不按项拆', () => {
    expect(
      rules(
        '<Input prefix={<SearchOutlined />} placeholder="订单编号、PI 编号、客户、型号" />',
      ),
    ).toContain('long-placeholder:error');
    expect(
      rules('<Input.Search placeholder="订单编号、PI 编号、客户、型号" />'),
    ).toContain('long-placeholder:error');
    expect(
      rules(
        '<FilterField label="关键词"><Input placeholder="订单编号、PI 编号、客户、型号" /></FilterField>',
      ),
    ).toContain('long-placeholder:error');
    expect(
      rules('<Input placeholder="大写字母、数字、下划线、横线" />'),
    ).toEqual(['long-placeholder:warn']);
    expect(rules('<Input placeholder="订单编号、客户、型号" />')).toEqual([]);
    expect(
      rules(
        '<Input placeholder="请输入客户的完整英文名称或者常用的英文简称" />',
      ),
    ).toContain('long-placeholder:warn');
    expect(
      rules(
        '<Input.TextArea placeholder="订单编号、PI 编号、客户、型号、备注" />',
      ),
    ).toEqual([]);
    expect(
      rules('<Input placeholder="https://www.linkedin.com/company/a/b" />'),
    ).toEqual(['long-placeholder:warn']);
    expect(
      rules(
        "const f = { fieldProps: { placeholder: '订单编号、PI 编号、客户、型号' } };",
      ),
    ).toEqual(['long-placeholder:warn']);
  });

  it('写明原因的例外放行，没写原因的例外报错', () => {
    expect(
      rules(
        "// lint-ui-ignore hardcoded-color: 品牌官方色\nconst a = { color: '#E60012' };",
      ),
    ).toEqual([]);
    expect(
      rules(
        "const a = { color: '#E60012' }; // lint-ui-ignore hardcoded-color: 品牌官方色",
      ),
    ).toEqual([]);
    expect(
      rules(
        "// lint-ui-ignore hardcoded-color\nconst a = { color: '#E60012' };",
      ),
    ).toEqual(['ignore-invalid:error']);
    // 例外只管它写明的规则
    expect(
      rules(
        "// lint-ui-ignore gradient: 遮罩\nconst a = { color: '#E60012' };",
      ),
    ).toContain('hardcoded-color:error');
  });

  it('JSX 里写的例外同样放行', () => {
    expect(
      rules(
        [
          '{/* lint-ui-ignore gradient: 两端同色的遮罩 */}',
          "<div style={{ background: 'linear-gradient(#000, #000)' }} />",
        ].join('\n'),
      ),
    ).toEqual(['hardcoded-color:error']);
  });

  it('主题色浅底：写死的报错，条件选中的和写了例外的放行（D42）', () => {
    expect(
      rules('const a = { background: palette.primarySoft, fontSize: 12 };'),
    ).toContain('primary-soft:error');
    expect(
      rules(
        'const a = { background: on ? palette.primarySoft : palette.inset };',
      ),
    ).not.toContain('primary-soft:error');
    expect(
      rules(
        'const a = { background: palette.primarySoft }; // lint-ui-ignore primary-soft: 批量操作条',
      ),
    ).not.toContain('primary-soft:error');
  });

  it("表格横向滚动用 tableScrollX，'max-content' 报错（P10）", () => {
    expect(rules("<Table scroll={{ x: 'max-content' }} />")).toContain(
      'scroll-max-content:error',
    );
    expect(rules('<Table scroll={{ x: tableScrollX(columns) }} />')).toEqual(
      [],
    );
  });

  it('进度条只用主题色：写死颜色、换成功绿的报错', () => {
    expect(rules('<Progress strokeColor={palette.green} />')).toContain(
      'progress-color:error',
    );
    expect(
      rules("<Progress strokeColor={{ from: '#3B82F6', to: '#22D3EE' }} />"),
    ).toContain('progress-color:error');
    expect(rules('<Progress strokeColor={palette.chart} />')).not.toContain(
      'progress-color:error',
    );
  });

  it('表格列里直接写 Switch 报错，StatusSwitch 放行（D48）', () => {
    const col = (inner) =>
      `const c = [{ title: '状态', dataIndex: 'status', render: (v) => ${inner} }];`;
    expect(rules(col('<Switch checked={v === 1} />'))).toContain(
      'table-switch:error',
    );
    expect(
      rules(col('<StatusSwitch checked={v === 1} name="x" onChange={f} />')),
    ).not.toContain('table-switch:error');
    // 表单里的开关不管
    expect(rules('const a = <Form.Item><Switch /></Form.Item>;')).not.toContain(
      'table-switch:error',
    );
  });

  it('进度条颜色：字符串写法报错，换行写 palette.chart 不误报', () => {
    expect(rules('<Progress strokeColor="#52c41a" />')).toContain(
      'progress-color:error',
    );
    expect(
      rules('<Progress\n  strokeColor={\n    palette.chart\n  }\n/>'),
    ).not.toContain('progress-color:error');
    // 换行后写字面颜色也要查出来
    expect(
      rules(
        ['<Progress', '  strokeColor={', '    "#52c41a"', '  }', '/>'].join(
          '\n',
        ),
      ),
    ).toContain('progress-color:error');
  });

  it('用了 auditColumns 的列表要接列设置', () => {
    expect(rules('const c = [...auditColumns<Row>()];')).toContain(
      'column-settings:error',
    );
    expect(
      rules(
        [
          'const c = [...auditColumns<Row>()];',
          "const s = useColumnSettings('x', c);",
        ].join('\n'),
      ),
    ).not.toContain('column-settings:error');
    // 注释里写到 useColumnSettings( 不算接了列设置
    expect(
      rules(
        ['// useColumnSettings(', 'const c = [...auditColumns<Row>()];'].join(
          '\n',
        ),
      ),
    ).toContain('column-settings:error');
  });

  it('列表有错误态加重试就要只认最后一次请求（UI-139 harden）', () => {
    const list =
      'const e = listEmpty({ loading, error, onRetry: load, noun: "订单" });';
    expect(rules(list)).toContain('list-race:error');
    expect(
      rules(['const latest = useLatestRequest();', list].join('\n')),
    ).not.toContain('list-race:error');
    // 取数写在 effect 里、依赖变化时 cancel 的 liveRequests 也算；写在别处（抽屉、子页签的事件）不算
    expect(
      rules(
        [
          'useEffect(() => { const { live, cancel } = liveRequests(); return cancel; }, [q]);',
          list,
        ].join('\n'),
      ),
    ).not.toContain('list-race:error');
    expect(
      rules(['const { live, cancel } = liveRequests();', list].join('\n')),
    ).toContain('list-race:error');
    // 没有重试的空态、组件目录不查；注释里写到 useLatestRequest( 不算用了
    expect(
      rules('const e = listEmpty({ loading, noun: "订单" });'),
    ).not.toContain('list-race:error');
    expect(rules(list, COMP)).not.toContain('list-race:error');
    expect(rules(['// useLatestRequest()', list].join('\n'))).toContain(
      'list-race:error',
    );
  });

  it('人名列宽度不小于 110（UI-139 C10）', () => {
    expect(
      rules(
        "const c = [{ title: '业务员', dataIndex: 'ownerName', width: 90 }];",
      ),
    ).toContain('person-width:error');
    expect(
      rules("const c = [{ title: '收货人', dataIndex: 'by', width: 100 }];"),
    ).toContain('person-width:error');
    // 110 及以上、不是人名的列、宽度不是数字的不查
    expect(
      rules("const c = [{ title: '负责人', dataIndex: 'o', width: 110 }];"),
    ).not.toContain('person-width:error');
    expect(
      rules("const c = [{ title: '状态', dataIndex: 's', width: 72 }];"),
    ).not.toContain('person-width:error');
    expect(
      rules("const c = [{ title: '采购员', dataIndex: 'p', width: w }];"),
    ).not.toContain('person-width:error');
    // 写例外放行
    expect(
      rules(
        [
          "const c = [{ title: '拍摄人', dataIndex: 'p',",
          '  // lint-ui-ignore person-width: 示例',
          '  width: 80 }];',
        ].join('\n'),
      ),
    ).not.toContain('person-width:error');
  });

  it('日期列宽度不小于 120，完整日期不折行', () => {
    const has = (code) => rules(code).includes('date-width:error');
    expect(
      has(
        "const c = [{ title: '到账日期', dataIndex: 'receiptDate', width: 110 }];",
      ),
    ).toBe(true);
    expect(
      has("const c = [{ title: '预计到货', key: 'arrivalDate', width: 100 }];"),
    ).toBe(true);
    // 够宽的、公共日期列、只显示月日的、累计数量不查
    expect(
      has("const c = [{ title: '日期', dataIndex: 'bizDate', width: 120 }];"),
    ).toBe(false);
    expect(
      has(
        "const c = [dateColumn({ title: '日期', dataIndex: 'bizDate', width: 90 })];",
      ),
    ).toBe(false);
    expect(
      has(
        "const c = [{ title: '日期', dataIndex: 'txnDate', width: 72, render: (v) => v.slice(5) }];",
      ),
    ).toBe(false);
    expect(
      has(
        "const c = [{ title: '累计已发', dataIndex: 'shippedToDate', width: 88 }];",
      ),
    ).toBe(false);
  });

  it('详情主栏表格列宽合计不超过 624（UI-139 C10）', () => {
    const page = (cols) =>
      [
        `const columns = [${cols}];`,
        'const P = () => <DocColumns wide side={null}><Table columns={columns} /></DocColumns>;',
      ].join('\n');
    // 200 + 160 + 120（dateColumn）+ 120（没写宽度）+ 100 = 700
    expect(
      rules(
        page(
          "{ title: '型号', width: 200 }, { title: '说明', ...fillWidth(160) }, dateColumn({ title: '日期' }), { title: '状态' }, { title: '金额', width: 100 }",
        ),
      ),
    ).toContain('detail-width:error');
    // 主栏 664 减去卡片内边距后表格只有约 624：合计 640 也要报
    expect(
      rules(
        page("{ title: '型号', width: 400 }, { title: '金额', width: 240 }"),
      ),
    ).toContain('detail-width:error');
    // 放得下的不报
    expect(
      rules(
        page("{ title: '型号', width: 200 }, { title: '金额', width: 120 }"),
      ),
    ).not.toContain('detail-width:error');
    // 超出一倍以上的宽明细允许横向滚动（D77）
    expect(
      rules(
        page("{ title: '型号', width: 800 }, { title: '金额', width: 600 }"),
      ),
    ).not.toContain('detail-width:error');
    // 不是 DocColumns 详情页的不查
    expect(
      rules(
        "const columns = [{ title: '型号', width: 400 }, { title: '金额', width: 400 }];",
      ),
    ).not.toContain('detail-width:error');
  });

  it('搜索条件区的提示要放得下（UI-139 C12）', () => {
    const kw = (ph) =>
      `<FilterField label="关键词" span={2}><KeywordInput placeholder="${ph}" /></FilterField>`;
    // 关键词超过约 14 个字为错误
    expect(rules(kw('采购订单编号、供应商或店铺、型号'))).toContain(
      'filter-placeholder:error',
    );
    expect(rules(kw('单号、供应商、型号'))).not.toContain(
      'filter-placeholder:error',
    );
    // 带放大镜前缀的 Input 也按关键词算
    expect(
      rules(
        '<FilterField label="关键词"><Input prefix={<Search size={16} />} placeholder="发货单号、快递单号、采购订单编号" /></FilterField>',
      ),
    ).toContain('filter-placeholder:error');
    // 名称作前缀的文本框：名称加提示超过约 7 个字为提示（一格 148 宽）
    expect(
      rules(
        '<FilterField label="联系人"><Input placeholder="姓名或电话" /></FilterField>',
      ),
    ).toContain('filter-placeholder:warn');
    expect(
      rules(
        '<FilterField label="联系人"><Input placeholder="手机尾号" /></FilterField>',
      ),
    ).not.toContain('filter-placeholder:warn');
    // 提示和名称重复的会被 FilterField 去掉，不查
    expect(
      rules(
        '<FilterField label="关联订单号"><Input placeholder="订单编号" /></FilterField>',
      ),
    ).not.toContain('filter-placeholder:warn');
    // 占两格的约 18 个字
    expect(
      rules(
        '<FilterField label="联系人" span={2}><Input placeholder="姓名、电话、微信或邮箱" /></FilterField>',
      ),
    ).not.toContain('filter-placeholder:warn');
    // 穿过 Form.Item 也查；不在 FilterField 里、写「全部」的不查
    expect(
      rules(
        '<FilterField label="IP 地址"><Form.Item noStyle><Input placeholder="支持网段，如 192.168" /></Form.Item></FilterField>',
      ),
    ).toContain('filter-placeholder:warn');
    expect(
      rules('<Input placeholder="采购订单编号、供应商或店铺、型号" />'),
    ).not.toContain('filter-placeholder:error');
    expect(
      rules(
        '<FilterField label="统一社会信用代码"><Input placeholder="全部" /></FilterField>',
      ),
    ).not.toContain('filter-placeholder:warn');
  });

  it('结果数交给 MainCard 的 count（UI-139 C15）', () => {
    // 被检查的源码里有模板字符串「共 ${total} 条」，这里用拼接写出来
    const leftOf = (tag) => `<${tag} left={\`共 ${'$'}{total} 条\`} />`;
    expect(rules(leftOf('MainCard'))).toContain('count-left:error');
    expect(
      rules(
        '<MainCard left={<>共 {rows.length} 项<HelpTip /></>}>x</MainCard>',
      ),
    ).toContain('count-left:error');
    expect(
      rules('<MainCard count={total} unit="张" left={<HelpTip />} />'),
    ).not.toContain('count-left:error');
    // 不是 MainCard 的 left 不查
    expect(rules(leftOf('Toolbar'))).not.toContain('count-left:error');
  });

  it('注释里的说法不检查', () => {
    expect(
      rules('// 原来是 linear-gradient(...) 和 #2563EB，已改\nconst a = 1;'),
    ).toEqual([]);
  });
});

describe('lint:ui 复审补充', () => {
  it('豁免范围：带缩进、单行、属性里有 JSX 或箭头函数', () => {
    expect(rules('  <Alert message="保存后生效" />')).toEqual([]);
    expect(rules('{show && <Alert message="点击查看详情" />}')).toEqual([]);
    expect(rules("  modal.confirm({ content: '点击进入列表' })")).toEqual([]);
    expect(
      rules('<Alert icon={<Info />} message="点击进入对应列表" />'),
    ).toEqual([]);
    expect(
      rules('<Alert action={<Button>去处理</Button>} message="保存后生效" />'),
    ).toEqual([]);
    expect(
      rules(
        "confirm({ title: '{', content: '点击进入' });\n<span>点击进入对应列表</span>",
      ),
    ).toEqual(['filler:error']);
    // 自闭合的 Alert 之后的内容照查
    expect(
      rules(
        [
          '<Alert onClose={() => setOpen(false)} message="提示" />',
          '<span>点击进入对应列表</span>',
          '<Alert>说明</Alert>',
        ].join('\n'),
      ),
    ).toEqual(['filler:error']);
  });

  it('颜色：锚点、链接、注释不算；模板字符串里的算', () => {
    expect(rules('<a href="#bad">锚点</a>')).toEqual([]);
    expect(rules("const a = { to: '#add-item' };")).toEqual([]);
    expect(rules("const s = '#add-item';")).toEqual([]);
    expect(rules('const a = 1; // 原来是 #1677ff')).toEqual([]);
    expect(rules('<div>{/* #1677ff */}</div>')).toEqual([]);
    expect(rules('const b = `1px solid #E5E8EB`;')).toContain(
      'hardcoded-color:error',
    );
    expect(rules("const c = { color: 'hsl(210, 50%, 40%)' };")).toContain(
      'hardcoded-color:error',
    );
  });

  it('套话的常见变体', () => {
    expect(rules('<span>点击数字进入对应列表处理</span>')).toContain(
      'filler:error',
    );
    expect(rules('<span>点击数字进入对应页面</span>')).toContain(
      'filler:error',
    );
  });

  it('例外：行尾的只管本行；规则名写错、没用上的例外报出来', () => {
    expect(
      rules(
        [
          "const a = { color: '#E60012' }; // lint-ui-ignore hardcoded-color: 品牌色",
          "const b = { color: '#E60012' };",
        ].join('\n'),
      ),
    ).toEqual(['hardcoded-color:error']);
    expect(
      rules(
        "// lint-ui-ignore hardcoded-colour: 品牌色\nconst a = { color: '#E60012' };",
      ),
    ).toEqual(['ignore-invalid:error', 'hardcoded-color:error']);
    expect(rules('// lint-ui-ignore gradient: 遮罩\nconst a = 1;')).toEqual([
      'ignore-unused:warn',
    ]);
  });

  it('旧页头：各业务域包装的 *PageTitle、带说明的 PageHeader、旧位置导入；usePageTitle 不算', () => {
    expect(
      rules('<WarehousePageTitle title="采购入库" description="说明" />'),
    ).toContain('old-header:error');
    expect(rules('<PageHeader title="品牌" description="说明" />')).toContain(
      'old-header:error',
    );
    expect(rules("import { PageHeader } from '../theme';")).toContain(
      'old-header:error',
    );
    expect(
      rules(
        'import { PageHeader } from \'@/components/ListLayout\';\n<PageHeader title="品牌" />',
      ),
    ).toEqual([]);
    expect(
      rules(
        "import { usePageTitle } from '@/components/PageTabs/hooks';\nusePageTitle('销售订单');",
      ),
    ).toEqual([]);
  });
  it('按条件写的空状态文字也要经 tableEmpty', () => {
    expect(rules("emptyText: anchor ? '没有' : '先选'")).toContain(
      'plain-empty:warn',
    );
    expect(
      rules("emptyText: tableEmpty(a ? 'x' : 'y', loading)"),
    ).not.toContain('plain-empty:warn');
  });
  it('按类别加主题色浅底也报，选中态不报（D42）', () => {
    expect(
      rules(
        'const s = { background: user ? palette.primarySoft : palette.inset };',
      ),
    ).toContain('primary-soft:error');
    expect(
      rules(
        'const s = { background: active ? palette.primarySoft : palette.inset };',
      ),
    ).not.toContain('primary-soft:error');
    expect(
      rules(
        'const s = { background: n.current ? palette.primarySoft : palette.inset };',
      ),
    ).not.toContain('primary-soft:error');
    // 换行写的、写在否分支的、按「最后一项」区分的也报
    expect(
      rules(`const s = {
  background:
    rec
      ? palette.primarySoft
      : palette.inset,
};`),
    ).toContain('primary-soft:error');
    expect(
      rules(
        'const s = { background: on ? palette.inset : palette.primarySoft };',
      ),
    ).toContain('primary-soft:error');
    expect(
      rules(
        'const s = { background: last ? palette.primarySoft : palette.inset };',
      ),
    ).toContain('primary-soft:error');
    expect(
      rules(
        'const s = { background: mode === v ? palette.primarySoft : undefined };',
      ),
    ).not.toContain('primary-soft:error');
    // 选中分支里再按危险与否区分：继承选中态，不报
    expect(
      rules(
        'const s = { background: active ? (danger ? palette.redSoft : palette.primarySoft) : undefined };',
      ),
    ).not.toContain('primary-soft:error');
    expect(
      rules(
        'const s = { background: !!active ? palette.primarySoft : undefined };',
      ),
    ).not.toContain('primary-soft:error');
    // 直接写的 backgroundColor、链式写法，以及 !(x)、!picked(id)、!== 也查
    expect(
      rules('const s = { backgroundColor: palette.primarySoft };'),
    ).toContain('primary-soft:error');
    expect(
      rules('const s = { background: theme.palette.primarySoft };'),
    ).toContain('primary-soft:error');
    expect(
      rules(
        'const s = { background: !picked(id) ? palette.primarySoft : undefined };',
      ),
    ).toContain('primary-soft:error');
    expect(
      rules(
        'const s = { background: id !== cur ? palette.primarySoft : undefined };',
      ),
    ).toContain('primary-soft:error');
    // 取反、嵌套三元、backgroundColor 也查
    expect(
      rules(
        'const s = { background: !active ? palette.primarySoft : undefined };',
      ),
    ).toContain('primary-soft:error');
    expect(
      rules(
        'const s = { background: on ? palette.inset : x ? palette.primarySoft : undefined };',
      ),
    ).toContain('primary-soft:error');
    expect(
      rules(
        'const s = { backgroundColor: user ? palette.primarySoft : undefined };',
      ),
    ).toContain('primary-soft:error');
  });
  it('按条件加危险色的确认框也要用 useConfirmDanger', () => {
    expect(
      rules('okButtonProps: disabling ? { danger: true } : undefined,'),
    ).toContain('danger-confirm:error');
  });
  it('金额不用 ¥ 符号（复审 S8）', () => {
    expect(rules('const t = `¥` + v;')).toContain('currency-symbol:error');
    expect(rules("{yuan ? '¥' : ''}")).toContain('currency-symbol:error');
    expect(rules("formatAmount(v, 'CNY')")).not.toContain(
      'currency-symbol:error',
    );
  });
  it('搜索命中高亮用公共 HighlightText（UI-139 第 8 批）', () => {
    expect(
      rules('<mark style={{ background: palette.primarySoft }}>{hit}</mark>'),
    ).toContain('search-highlight:error');
    expect(rules('<mark>{hit}</mark>')).toContain('search-highlight:error');
    // 公共组件本身不报；不是 mark 的标签不报
    expect(rules('<mark style={s}>{hit}</mark>', COMP)).not.toContain(
      'search-highlight:error',
    );
    expect(rules('<marker id="a" />')).not.toContain('search-highlight:error');
  });

  it('HelpTip 的 title 不传自定义组件元素（UI-139 第 8 批复审）', () => {
    expect(rules('<HelpTip label="x" title={<KeyTip k={k} />} />')).toContain(
      'help-tip-text:error',
    );
    expect(
      rules("<HelpTip title={ok ? <Tip>a</Tip> : 'b'} />", COMP),
    ).toContain('help-tip-text:error');
    // 文字、原生元素、调用函数、Fragment 都不报；别的组件的 title 不管
    for (const src of [
      "<HelpTip title={'说明'} />",
      '<HelpTip title={<span>配置键：{k}</span>} />',
      '<HelpTip title={keyTip(k, copy)} />',
      '<HelpTip title={<>a<b>b</b></>} />',
      '<Tooltip title={<KeyTip k={k} />} />',
    ])
      expect(rules(src)).not.toContain('help-tip-text:error');
  });

  it('页面级页签用 ViewTabs，范围切换用 ScopeSwitch（复审 S3）', () => {
    expect(rules('<Tabs activeKey={tab} items={items} />')).toContain(
      'page-tabs:error',
    );
    // 组件目录（ViewTabs 本身）不报
    expect(rules('<Tabs activeKey={tab} items={items} />', COMP)).not.toContain(
      'page-tabs:error',
    );
    expect(
      rules(
        '// lint-ui-ignore page-tabs: 卡片内分区\n<Tabs activeKey={tab} items={items} />',
      ),
    ).not.toContain('page-tabs:error');
    expect(rules("const o = [{ value: 'mine', label: '我的' }];")).toContain(
      'scope-switch:error',
    );
    expect(rules("const o = [{ value: 'all', label: '全部人员' }];")).toContain(
      'scope-switch:error',
    );
    expect(rules("const o = [{ key: 'mine', label: '我的' }];")).not.toContain(
      'scope-switch:error',
    );
  });

  it('状态、属性标签不用 antd Tag 的 color（UI-139）', () => {
    expect(rules('<Tag color="success">启用</Tag>')).toContain(
      'antd-tag-color:error',
    );
    expect(
      rules("<Tag\n  color={ok ? 'success' : 'error'}\n>\n  成功\n</Tag>"),
    ).toContain('antd-tag-color:error');
    // 可关闭的筛选胶囊、勾选标签、Pill 不管
    expect(rules('<Tag closable onClose={f}>西门子</Tag>')).not.toContain(
      'antd-tag-color:error',
    );
    expect(
      rules('<Tag.CheckableTag checked={a} onChange={f}>x</Tag.CheckableTag>'),
    ).not.toContain('antd-tag-color:error');
    expect(rules('<Pill tone="green">启用</Pill>')).not.toContain(
      'antd-tag-color:error',
    );
  });

  it('弹窗「取消」不写成文字按钮（UI-139）', () => {
    expect(
      rules('<Button type="text" onClick={onClose}>\n  取消\n</Button>'),
    ).toContain('cancel-text:error');
    expect(rules('<Button onClick={onClose}>取消</Button>')).not.toContain(
      'cancel-text:error',
    );
    expect(
      rules('<Button type="text" onClick={f}>撤销</Button>'),
    ).not.toContain('cancel-text:error');
  });

  it('未上线功能不预置入口（UI-139）', () => {
    expect(rules('<Tooltip title="批量导入即将上线" />')).toContain(
      'coming-soon:error',
    );
    expect(rules("const s = '输入型号（AI 解析）· 即将推出';")).toContain(
      'coming-soon:error',
    );
    // 注释里提到不算
    expect(rules('// 原先显示「即将上线」\nconst a = 1;')).not.toContain(
      'coming-soon:error',
    );
  });

  it('页签短名不只写型号或月份（UI-139）', () => {
    // 拆开写，免得测试本身被当成模板占位符
    const tpl = (a) => '`' + a + '`';
    expect(rules('usePageTitle(data?.model);')).toContain('tab-label:error');
    expect(
      rules(
        'usePageTitle(month ? ' +
          tpl('$' + '{month} 库存月结') +
          ' : undefined, month);',
      ),
    ).toContain('tab-label:error');
    expect(
      rules(
        'usePageTitle(data ? ' +
          tpl('视频任务 $' + '{data.model}') +
          ' : undefined, data?.model ?? undefined);',
      ),
    ).toContain('tab-label:error');
    expect(rules('usePageTitle(d ? modelName(d) : undefined);')).toContain(
      'tab-label:error',
    );
    expect(rules('usePageTitle(' + tpl('$' + '{p.model}') + ');')).toContain(
      'tab-label:error',
    );
    // 带模块前缀、单号、名称都不报
    expect(
      rules(
        'usePageTitle(month ? ' +
          tpl('$' + '{month} 库存月结') +
          ' : undefined, month ? ' +
          tpl('月结 $' + '{month}') +
          ' : undefined);',
      ),
    ).not.toContain('tab-label:error');
    expect(
      rules(
        'usePageTitle(o ? ' +
          tpl('销售订单 $' + '{o.soNo}') +
          ' : undefined, o?.soNo);',
      ),
    ).not.toContain('tab-label:error');
    expect(rules("usePageTitle('分配规则');")).not.toContain('tab-label:error');
    expect(rules('usePageTitle(p?.name);')).not.toContain('tab-label:error');
  });

  it('ProTable 分页不自写 onChange（UI-139 第 4 批）', () => {
    expect(
      rules(
        '<ProTable pagination={{ ...PAGER_STYLE, onChange: (p) => setPage(p) }} />',
      ),
    ).toContain('protable-pager:error');
    expect(
      rules(
        '<ProTable pagination={{ ...pager, pageSizeOptions: [20, 50] }} />',
      ),
    ).not.toContain('protable-pager:error');
    expect(rules('<ProTable pagination={pager} />')).not.toContain(
      'protable-pager:error',
    );
    expect(
      rules('<Table pagination={{ ...PAGER_STYLE, onChange: setPage }} />'),
    ).not.toContain('protable-pager:error');
  });

  it('数值负号用半角，算式运算符不管（UI-139）', () => {
    expect(rules("{v > 0 ? '+' : '−'}")).toContain('minus-sign:error');
    // 拆开写，免得测试本身被当成模板占位符
    expect(rules('const t = `−$' + '{formatAmount(v)}`;')).toContain(
      'minus-sign:error',
    );
    // 模板开头的「− 」后跟金额也是负号（手续费扣减），不是算式
    expect(rules('const t = `− $' + '{formatAmount(v)}`;')).toContain(
      'minus-sign:error',
    );
    expect(rules('const t = `$' + '{a} − $' + '{b}`;')).not.toContain(
      'minus-sign:error',
    );
    expect(rules('<span>−{formatMoney(v)}</span>')).toContain(
      'minus-sign:error',
    );
    expect(rules("const h = '期初 + 入库 − 出库 = 期末';")).not.toContain(
      'minus-sign:error',
    );
    expect(rules("{v > 0 ? '+' : '-'}")).not.toContain('minus-sign:error');
  });

  it('页面里汇率、单价不写 toFixed(4/6)（UI-139）', () => {
    expect(rules('Number(r.exchangeRate).toFixed(4)')).toContain(
      'unit-digits:error',
    );
    expect(rules('Number(v).toFixed(6)')).toContain('unit-digits:error');
    expect(rules('formatRate(r.exchangeRate)')).not.toContain(
      'unit-digits:error',
    );
    expect(rules('deviation.toFixed(2)')).not.toContain('unit-digits:error');
    // 公共组件、工具函数不管
    expect(rules('n.toFixed(6)', COMP)).not.toContain('unit-digits:error');
  });

  it('详情两栏用 DocColumns，不手写 340 侧栏栅格（用户决定 7）', () => {
    expect(
      rules(
        "gridTemplateColumns: wide ? 'minmax(0, 2.6fr) minmax(340px, 1fr)' : '1fr',",
      ),
    ).toContain('doc-columns:error');
    expect(
      rules("gridTemplateColumns: 'minmax(0, 2.2fr) minmax(340px, 1fr)',"),
    ).toContain('doc-columns:error');
    // 固定宽侧栏的手写写法也拦（UI-139 第 6 批：询盘、商机、供应链专项）
    expect(
      rules(
        "gridTemplateColumns: wide ? 'minmax(0, 1fr) 340px' : 'minmax(0, 1fr)',",
      ),
    ).toContain('doc-columns:error');
    expect(rules("gridTemplateColumns: 'minmax(0, 1fr) 380px',")).toContain(
      'doc-columns:error',
    );
    // 没写 minmax 的固定侧栏也拦（复审补）
    expect(rules("gridTemplateColumns: '1fr 360px',")).toContain(
      'doc-columns:error',
    );
    // 不是侧栏的普通栅格不管
    expect(rules("gridTemplateColumns: '1fr 120px',")).not.toContain(
      'doc-columns:error',
    );
    expect(rules("gridTemplateColumns: 'minmax(0, 1fr) 120px',")).not.toContain(
      'doc-columns:error',
    );
    expect(rules('<DocColumns side={side}>{main}</DocColumns>')).not.toContain(
      'doc-columns:error',
    );
    // 公共组件、主题里定义的不管
    expect(rules("'minmax(0, 2.6fr) minmax(340px, 1fr)'", COMP)).not.toContain(
      'doc-columns:error',
    );
  });

  it('没有来源单据时不写「来源单号 —」（UI-139 C14）', () => {
    expect(rules('{s.userName} · 来源单号 — · 创建')).toContain(
      'empty-source:error',
    );
    expect(rules('<SourceNos mode="inline" refs={refs} />')).not.toContain(
      'empty-source:error',
    );
  });

  it('基本信息里的事业部写纯文字（UI-139 C14）', () => {
    expect(
      rules('value: <UnitPill info={bu} id={x.businessUnitId} />,'),
    ).toContain('info-unit-pill:error');
    expect(rules('value: unitName(bu, x.businessUnitId),')).not.toContain(
      'info-unit-pill:error',
    );
    expect(
      rules('render: (v) => <UnitPill info={bu} id={v} />,'),
    ).not.toContain('info-unit-pill:error');
  });

  it('利润类数字不用涨跌色（用户决定 5）', () => {
    expect(rules('color: deltaOf(r.netProfit)')).toContain(
      'profit-color:error',
    );
    expect(rules('color: deltaOf(t.marginRate)')).toContain(
      'profit-color:error',
    );
    expect(rules('color: profitOf(r.netProfit)')).not.toContain(
      'profit-color:error',
    );
    expect(rules('color: deltaOf(r.bargainAmount)')).not.toContain(
      'profit-color:error',
    );
  });

  it('帮助说明的单行不超过 600 宽（用户指出公式被折断）', () => {
    const long =
      '依据《工控自动化产品定价策略 SOP》V6 第十章：按品相给建议毛利率与红线，售价 = 采购成本价 ÷ (1 − 毛利率)，报价时也可以按加价定价';
    expect(rules(`<PageHeader help="${long}" />`)).toContain('help-line:error');
    // 在语义处写 \n 分行就不报
    expect(
      rules(
        "<PageHeader help={'依据定价策略 SOP 第十章，按品相给建议毛利率与红线。\n售价 = 采购成本价 ÷（1 − 毛利率）'} />",
      ),
    ).not.toContain('help-line:error');
    // HelpTip 的 title、HELP 常量对象同样检查
    expect(rules(`<HelpTip title="${long}" />`)).toContain('help-line:error');
    expect(
      rules(`export const HELP = { page: '${long}' } as const;`),
    ).toContain('help-line:error');
    // 三元表达式两边都查；普通 title 不查
    expect(rules(`<PageHeader help={ok ? '短' : '${long}'} />`)).toContain(
      'help-line:error',
    );
    expect(rules(`<Modal title="${long}" />`)).not.toContain('help-line:error');
  });

  it('页头最多一个主按钮，提醒条里不放主按钮（UI-139 C8）', () => {
    const two = `const a = <PageHeader extra={<><Button type="primary">登记发货</Button><Button type="primary">登记付款</Button></>} />;`;
    expect(rules(two)).toContain('one-primary:error');
    // extra 写成同文件的变量、组件
    expect(
      rules(
        `const actions = <><Button type="primary">a</Button><ReasonButton type="primary">b</ReasonButton></>;\nconst x = <PageHeader extra={actions} />;`,
      ),
    ).toContain('one-primary:error');
    expect(
      rules(
        `const Acts = () => <><Button type="primary">a</Button><Button type="primary">b</Button></>;\nconst x = <PageHeader extra={<Acts />} />;`,
      ),
    ).toContain('one-primary:error');
    // 条件不互斥的两个主按钮
    expect(
      rules(
        `const x = <PageHeader extra={<>{canShip && <Button type="primary">a</Button>}{isDraft && <Button type="primary">b</Button>}</>} />;`,
      ),
    ).toContain('one-primary:error');
    // 提醒条里的主按钮
    expect(
      rules(
        `const x = <Callout extra={<Button type="primary">去处理</Button>}>说明</Callout>;`,
      ),
    ).toContain('one-primary:error');
    for (const ok of [
      // 互斥分支只算一个
      `const x = <PageHeader extra={<>{a ? <Button type="primary">a</Button> : <Button type="primary">b</Button>}</>} />;`,
      // 按同一个状态的不同取值互斥
      `const x = <PageHeader extra={<>{s === 1 && <Button type="primary">a</Button>}{s === 2 && <Button type="primary">b</Button>}</>} />;`,
      `const x = <PageHeader extra={<>{(s === 1 || s === 2) && <Button type="primary">a</Button>}{s === 3 && <Button type="primary">b</Button>}</>} />;`,
      `const x = <PageHeader extra={<>{done && <Button type="primary">a</Button>}{!done && <Button type="primary">b</Button>}</>} />;`,
      // 组件里不同的 return 只算一支
      `function Acts() { if (a) return <Button type="primary">a</Button>; return <Button type="primary">b</Button>; }\nconst x = <PageHeader extra={<Acts />} />;`,
      // 一个主按钮 + 文字按钮；弹窗里的主按钮不算
      `const x = <PageHeader extra={<><Button type="text">导出</Button><Button type="primary">开 PI</Button><Modal footer={<Button type="primary">保存</Button>} /></>} />;`,
      `const x = <Callout extra={<Button>去处理</Button>}>说明</Callout>;`,
    ])
      expect(rules(ok)).not.toContain('one-primary:error');
  });
  it('one-primary 顺着找变量时按作用域取最近的同名变量', () => {
    // 两个组件都声明 actions：各自的页头各一个主按钮，不串到对方
    const twoComps = `function A() { const actions = <Button type="primary">a</Button>; return <PageHeader extra={actions} />; }
function B() { const actions = <><Button type="primary">b</Button><Button type="primary">c</Button></>; return <div />; }`;
    expect(rules(twoComps)).not.toContain('one-primary:error');
    const twoCompsBad = `function A() { const actions = <><Button type="primary">a</Button><Button type="primary">b</Button></>; return <PageHeader extra={actions} />; }
function B() { const actions = <Button type="primary">c</Button>; return <div />; }`;
    expect(rules(twoCompsBad)).toContain('one-primary:error');
  });
  it('置灰写原因用 ReasonButton，不写 disabled 加 title、不用 Tooltip 直接包置灰按钮（UI-139 C8）', () => {
    expect(
      rules(`const x = <Button disabled={!ok} title="先勾选">生成</Button>;`),
    ).toContain('disabled-reason:error');
    expect(
      rules(
        `const x = <Tooltip title="仓库验收后才能执行"><Button type="primary" disabled={wait}>执行</Button></Tooltip>;`,
      ),
    ).toContain('disabled-reason:error');
    // 隔一层 span 包着也拦（售后详情原来的「结案」）
    expect(
      rules(
        `const x = <Tooltip title="先办完下面的单据"><span style={{ display: 'inline-flex' }}><Button type="primary" disabled>结案</Button></span></Tooltip>;`,
      ),
    ).toContain('disabled-reason:error');
    for (const ok of [
      `const x = <ReasonButton disabledReason={ok ? undefined : '先勾选'}>生成</ReasonButton>;`,
      `const x = <Tooltip title="复制"><span><Button>复制</Button></span></Tooltip>;`,
      `const x = <Button disabled={saving}>保存</Button>;`,
      `const x = <Button title="复制">复制</Button>;`,
      `const x = <Tooltip title="复制"><Button>复制</Button></Tooltip>;`,
    ])
      expect(rules(ok)).not.toContain('disabled-reason:error');
  });
  it('图标不直接当按钮（lucide 图标上写 onClick）', () => {
    expect(
      rules(
        `import { X } from 'lucide-react';
const x = <X size="1em" onClick={() => remove(u)} />;`,
      ),
    ).toContain('icon-click:error');
    for (const ok of [
      `import { X } from 'lucide-react';
const x = <Button type="text" aria-label="移除" icon={<X size={14} />} onClick={remove} />;`,
      `import { X } from 'lucide-react';
const x = <X size="1em" />;`,
      // 不是 lucide 的同名组件不管
      `const x = <X onClick={remove} />;`,
    ])
      expect(rules(ok)).not.toContain('icon-click:error');
  });
  it('长文字不用 break-all（网址用 UrlText，其余 overflowWrap）', () => {
    expect(
      rules(`const x = <span style={{ wordBreak: 'break-all' }}>{url}</span>;`),
    ).toContain('break-all:error');
    for (const bad of [
      `const s = { 'word-break': 'break-all' };`,
      `const s = { wordBreak: 'break-all' as const };`,
      'const s = { wordBreak: `break-all` };',
      `const x = <span className="text-xs break-all">{url}</span>;`,
    ])
      expect(rules(bad)).toContain('break-all:error');
    for (const ok of [
      `const x = <span style={{ overflowWrap: 'anywhere' }}>{name}</span>;`,
      `const x = <span className="break-words">{name}</span>;`,
      `const x = <UrlText>{url}</UrlText>;`,
      `const x = <span style={{ wordBreak: 'keep-all' }}>{name}</span>;`,
    ])
      expect(rules(ok)).not.toContain('break-all:error');
  });
  it('不用 Link 包 Button（嵌套的可交互元素）', () => {
    expect(
      rules(
        `const x = <Link to="/a"><Button type="text">去商品资料</Button></Link>;`,
      ),
    ).toContain('link-button:error');
    for (const ok of [
      `const x = <Button onClick={() => history.push('/a')}>去商品资料</Button>;`,
      `const x = <Link to="/a">查看</Link>;`,
    ])
      expect(rules(ok)).not.toContain('link-button:error');
  });
  it('长表单用 FormSections（UI-139 第 4 批）', () => {
    const cards = (n) =>
      Array.from(
        { length: n },
        (_, i) => `<SectionCard title="分区${i}" />`,
      ).join('');
    expect(rules(`const x = <Form form={form}>${cards(4)}</Form>;`)).toContain(
      'form-sections:error',
    );
    for (const ok of [
      `const x = <Form form={form}><FormSections items={[]} tone="neutral">${cards(5)}</FormSections></Form>;`,
      `const x = <Form form={form}>${cards(3)}</Form>;`,
      `const x = <div>${cards(5)}</div>;`,
    ])
      expect(rules(ok)).not.toContain('form-sections:error');
    // 组件目录不查
    expect(
      rules(`const x = <Form form={form}>${cards(4)}</Form>;`, COMP),
    ).not.toContain('form-sections:error');
  });

  it('分段控件要写中文读屏名（UI-139 第 6 批 N2）', () => {
    expect(
      rules(`const x = <Segmented value={v} options={OPTS} onChange={set} />;`),
    ).toContain('segmented-label:error');
    expect(
      rules(`const x = <Segmented<string> value={v} options={OPTS} />;`),
    ).toContain('segmented-label:error');
    for (const ok of [
      `const x = <Segmented aria-label="统计期间" value={v} options={OPTS} />;`,
      `const x = <Segmented<string> aria-labelledby="t" options={OPTS} />;`,
      `const x = <Segmented {...props} />;`,
    ])
      expect(rules(ok)).not.toContain('segmented-label:error');
  });
  it('勾选列用 selectionLabels 写读屏名（UI-139 第 6 批 N2）', () => {
    for (const bad of [
      `const x = <Table rowSelection={{ selectedRowKeys: k, onChange: set }} />;`,
      `const x = <Table rowSelection={can ? { selectedRowKeys: k, onChange: set } : undefined} />;`,
    ])
      expect(rules(bad)).toContain('selection-label:error');
    for (const ok of [
      `const x = <Table rowSelection={{ ...selectionLabels((r) => r.no), selectedRowKeys: k }} />;`,
      `const x = <Table rowSelection={can ? { ...selectionLabels((r) => r.no, (r) => ({ disabled: !r.ok })), selectedRowKeys: k } : undefined} />;`,
      `const x = <Table rowSelection={{ getTitleCheckboxProps: () => ({}), selectedRowKeys: k }} />;`,
      `const x = <Table rowSelection={rowSelection(rows)} />;`,
    ])
      expect(rules(ok)).not.toContain('selection-label:error');
  });
  it('作废、删除类 ReasonModal 要写 danger（UI-139 第 6 批 C18）', () => {
    for (const bad of [
      `const x = <ReasonModal open title="作废 · PR1" okText="作废" onCancel={c} onOk={o} />;`,
      `const x = <ReasonModal open title="t" okText={k === 'u' ? '取消认领' : '作废'} onCancel={c} onOk={o} />;`,
    ])
      expect(rules(bad)).toContain('reason-danger:error');
    for (const ok of [
      `const x = <ReasonModal open danger title="作废 · PR1" okText="作废" onCancel={c} onOk={o} />;`,
      `const x = <ReasonModal open title="重新打开" okText="重新打开" onCancel={c} onOk={o} />;`,
      `const x = <ReasonModal open title="跳过拍摄" okText="跳过" onCancel={c} onOk={o} />;`,
    ])
      expect(rules(ok)).not.toContain('reason-danger:error');
  });
  it('带勾选的 ProTable 关掉自带的选择提示条（UI-139 第 6 批 C9）', () => {
    expect(
      rules(`const x = <ProTable rowKey="id" rowSelection={sel} />;`),
    ).toContain('protable-alert:error');
    for (const ok of [
      `const x = <ProTable rowKey="id" rowSelection={sel} tableAlertRender={false} />;`,
      `const x = <ProTable rowKey="id" />;`,
    ])
      expect(rules(ok)).not.toContain('protable-alert:error');
  });
  it('「重试」不指向关闭、取消或空函数（UI-139 第 7 批）', () => {
    for (const bad of [
      'const x = <ErrorHint message={error} onRetry={onClose} />;',
      'const x = <ErrorState message={e} onRetry={props.onCancel} />;',
      'const x = <ErrorHint message={e} onRetry={() => onClose()} />;',
      'const x = <ErrorHint message={e} onRetry={() => {}} />;',
      'const x = <ErrorHint message={e} onRetry={handleCancel} />;',
      'const x = listEmpty({ error, onRetry: closeDrawer, noun: "单" });',
      'const x = <ErrorHint message={e} onRetry={noop} />;',
      // 用 setter 关闭（第 7 批复审）
      'const x = <ErrorHint message={e} onRetry={() => setOpen(false)} />;',
      'const x = <ErrorHint message={e} onRetry={() => { setDrawerOpen(false); }} />;',
    ])
      expect(rules(bad)).toContain('retry-close:error');
    for (const ok of [
      'const x = <ErrorHint message={e} onRetry={load} />;',
      'const x = <ErrorHint message={e} onRetry={() => setRetry((n) => n + 1)} />;',
      'const x = <ErrorHint message={e} onRetry={() => load(1)} />;',
      'const x = listEmpty({ error, onRetry: reload });',
      // 名字里带 close 但不是关闭的取数函数
      'const x = <ErrorHint message={e} onRetry={loadClosedOrders} />;',
      // 打开再取数不是关闭
      'const x = <ErrorHint message={e} onRetry={() => setOpen(true)} />;',
    ])
      expect(rules(ok)).not.toContain('retry-close:error');
  });

  it('收款卡登记入口用公共 ReceiptEntry（R53，UI-139 第 8 批）', () => {
    for (const bad of [
      'const x = (\n  <Button onClick={a}>\n    上传水单\n  </Button>\n);',
      'const x = <Button onClick={a}>登记平台收款</Button>;',
      'const x = (\n  <Button>\n    登记到账\n  </Button>\n);',
    ])
      expect(rules(bad)).toContain('receipt-entry:error');
    for (const ok of [
      'const x = <ReceiptEntry perms={p} remaining={r} onPick={f} />;',
      // 弹窗标题、说明里的说法不拦
      'const x = <Modal title="登记到账" />;',
      'const x = <span>客户付款后让客户发来水单并上传</span>;',
      // 财务收款单的「登记未认领到账」不是收款卡入口
      'const x = <Button>登记未认领到账</Button>;',
    ])
      expect(rules(ok)).not.toContain('receipt-entry:error');
    // 公共组件自己可以写
    expect(rules('const x = <Button>上传水单</Button>;', COMP)).not.toContain(
      'receipt-entry:error',
    );
  });

  it('页头指标始终渲染，不等数据到了才给数组（UI-139 C15）', () => {
    for (const bad of [
      'const x = <PageHeader summary={stats && [{ label: "a", value: stats.a }]} />;',
      'const x = <PageHeader summary={stats ? [{ label: "a", value: stats.a }] : undefined} />;',
      'const x = <PageHeader summary={(s ? items(s) : null)} />;',
    ])
      expect(rules(bad)).toContain('summary-late:error');
    for (const ok of [
      'const x = <PageHeader summary={[{ label: "a", value: stats?.a }]} />;',
      'const x = <PageHeader summary={items(s)} />;',
      // 按页签给、出错时不给
      'const x = <PageHeader summary={view === "a" ? [{ label: "a", value: s?.a }] : undefined} />;',
      'const x = <PageHeader summary={error ? undefined : [{ label: "a", value: s?.a }]} />;',
      // 不是页头
      'const x = <FoldSection summary={ready ? "已配置" : undefined} />;',
    ])
      expect(rules(ok)).not.toContain('summary-late:error');
  });

  it('常规字重的状态色文字用深一档（UI-139 复打决定 2）', () => {
    for (const bad of [
      `const x = <span style={{ color: palette.green, fontSize: 12 }}>已到账</span>;`,
      `const x = <div style={{ fontSize: 12, color: ok ? palette.red : palette.mute }}>{msg}</div>;`,
      `const x = <span style={{ color: p.info, fontWeight: 400 }}>{t}</span>;`,
      // 文字在没写颜色的子元素里，继承容器的状态色
      `const x = <div style={{ fontSize: 12, color: palette.red }}><span style={{ flex: 1 }}>阻断 {n}</span><Link to="/a">去处理</Link></div>;`,
      // 颜色、字重写在对象里再交给 style
      'const gap = ok ? { text: t, color: palette.info, weight: 400 } : { text: t, color: palette.mute, weight: 400 };',
      // 红色的删除、移除文字按钮不再豁免（2026-12-05 用户决定）
      `const x = <button type="button" className="zhul-link" style={{ color: palette.red }}>删除</button>;`,
    ])
      expect(rules(bad)).toContain('status-ink:error');
    for (const ok of [
      `const x = <span style={{ color: palette.greenInk, fontSize: 12 }}>已到账</span>;`,
      `const x = <span style={{ color: palette.green, fontWeight: 600 }}>已到账</span>;`,
      `const x = <b style={{ color: palette.red }}>{amount}</b>;`,
      `const x = <span style={{ color: palette.green }}><Check size={12} /></span>;`,
      // 危险文字按钮用深一档（2026-12-05 用户决定）
      `const x = <button type="button" style={{ color: palette.redInk }}>删除</button>;`,
      `const x = <span style={{ color: palette.red }}>*</span>;`,
      `const x = <span style={{ color: palette.green }}>●</span>;`,
      `const x = <span style={{ background: palette.greenSoft, color: palette.ink }}>{t}</span>;`,
      // 子元素自己定了颜色、或只有链接
      `const x = <div style={{ color: palette.red }}><span style={{ color: palette.ink }}>{t}</span></div>;`,
      `const x = <div style={{ color: palette.red }}><CircleX size={12} /><Link to="/a">去处理</Link></div>;`,
      'const gap = { text: t, color: palette.red, weight: 600 };',
    ])
      expect(rules(ok)).not.toContain('status-ink:error');
  });
  it('状态色先存进变量、或经小函数参数传进来的常规字重文字也要深一档（UI-139 第 7 批）', () => {
    for (const bad of [
      // 颜色先存变量
      `function C() { const color = overdue ? palette.red : palette.ink; return <span style={{ color }}>{days} 天前</span>; }`,
      `function C() { const tone = palette.green; return <span style={{ fontSize: 12, color: tone }}>已装箱</span>; }`,
      // 经本文件的小函数参数传进来
      `const sub = (t, color) => <div style={{ fontSize: 12, color }}>{t}</div>;
const x = sub('AI 没有返回结果', palette.red);`,
      // 颜色来自本文件的取色函数
      `function C() { const chainColor = (c) => (c.ok ? palette.ink : palette.red); return <span style={{ color: chainColor(c) }}>{c.name}</span>; }`,
    ])
      expect(rules(bad)).toContain('status-ink:error');
    for (const ok of [
      `function C() { const color = overdue ? palette.redInk : palette.ink; return <span style={{ color }}>{days} 天前</span>; }`,
      `const sub = (t, color) => <div style={{ fontSize: 12, color }}>{t}</div>;
const x = sub('AI 没有返回结果', palette.redInk);`,
      // 只包着图标变量
      `function C() { const fg = palette.red; return <span style={{ fontSize: 20, color: fg }}>{icon}</span>; }`,
      // 加粗
      `function C() { const fg = palette.green; return <span style={{ color: fg, fontWeight: 600 }}>{t}</span>; }`,
    ])
      expect(rules(ok)).not.toContain('status-ink:error');
  });
  it('有加减关系的数不平铺，用算式组件（UI-139 第 7 批 C1）', () => {
    for (const bad of [
      `const x = <InfoGrid items={[{ label: '应付', value: a }, { label: '已付', value: b }, { label: '未付', value: c }]} />;`,
      `const items = [{ label: '期初库存金额', value: a }, { label: '本月入库', value: b }, { label: '期末库存金额', value: c }];`,
    ])
      expect(rules(bad)).toContain('formula-flat:error');
    for (const ok of [
      // 写了 op 的是算式
      `const x = <Formula items={[{ label: '应付', value: a }, { op: '-', label: '已付', value: b }, { op: '=', label: '未付', value: c }]} />;`,
      `const x = <SummaryBar items={[{ label: '销售毛利', value: a }, { op: '=', label: '预计盈亏', value: b }]} />;`,
      // 不成一组算式
      `const x = <InfoGrid items={[{ label: '应付', value: a }, { label: '已付', value: b }]} />;`,
    ])
      expect(rules(ok)).not.toContain('formula-flat:error');
  });
  it('取数失败不能吞掉（UI-139 第 6 批 C5、C6）', () => {
    for (const bad of [
      'api.list().then(setRows).catch(() => {});',
      'api.list().then(setRows).catch(() => setRows([]));',
      'api.detail().then(setDetail).catch(() => alive && setDetail(undefined));',
      'async function f() { try { setRows(await api.list()); } catch {} }',
      'async function f() { try { setRows(await api.list()); } catch (e) { message.error(readBizError(e).message); setRows([]); } }',
    ])
      expect(rules(bad)).toContain('swallow-error:error');
    for (const ok of [
      // 记下错误、就地显示错误态
      'api.list().then(setRows).catch((e) => { setRows([]); setError(readBizError(e).message); });',
      'async function f() { try { setRows(await api.list()); } catch (e) { setRows([]); setLoadError(String(e)); } }',
      // 空块里写了原因（请求层已提示）
      'async function f() { try { await api.save(); } catch { /* 请求层已按后端原因提示 */ } }',
      // 不是取数的 try（JSON 解析）
      'function f() { try { JSON.parse(s); } catch {} }',
      // 选项、计数不算主数据
      'api.options().then(setOptions).catch(() => setOptions([]));',
      'api.stats().then(setStats).catch(() => setStats(undefined));',
      // 写了例外说明
      '// lint-ui-ignore swallow-error: 下拉选项取不到时为空\napi.list().then(setRows).catch(() => setRows([]));',
    ])
      expect(rules(ok)).not.toContain('swallow-error:error');
  });

  it('搜索条件区写 instant；状态筛选用 StatusSelect（用户决定 5，UI-139 第 6 批）', () => {
    expect(
      rules(
        'const x = <FilterCard onSearch={search}><FilterField label="关键词"><Input /></FilterField></FilterCard>;',
      ),
    ).toContain('filter-instant:error');
    for (const ok of [
      'const x = <FilterCard instant onSearch={search}><FilterField label="关键词"><Input /></FilterField></FilterCard>;',
      // 统计页、本页过滤的不传 onSearch
      'const x = <FilterCard onReset={reset}><FilterField label="月份"><DatePicker /></FilterField></FilterCard>;',
    ])
      expect(rules(ok)).not.toContain('filter-instant:error');
    // 组件目录不查
    expect(
      rules('const x = <FilterCard onSearch={search}>{c}</FilterCard>;', COMP),
    ).not.toContain('filter-instant:error');

    for (const bad of [
      'const x = <FilterField label="状态"><Select options={o} /></FilterField>;',
      'const x = <FilterField label="收款状态"><Form.Item name="s" noStyle><Select options={o} /></Form.Item></FilterField>;',
    ])
      expect(rules(bad)).toContain('status-select:error');
    for (const ok of [
      'const x = <FilterField label="状态"><StatusSelect options={o} /></FilterField>;',
      'const x = <FilterField label="币种"><Select options={o} /></FilterField>;',
      'const x = <FilterField label="状态">\n{/* lint-ui-ignore status-select: 后端按状态分开取 */}\n<Select options={o} /></FilterField>;',
    ])
      expect(rules(ok)).not.toContain('status-select:error');
  });

  it('status-count：StatusSelect 的每一项都要带数量（UI-139 第 7、8 批）', () => {
    for (const bad of [
      "const x = <StatusSelect options={[{ value: 1, label: '启用' }, { value: 0, label: '已停用' }]} />;",
      // 只给待办状态的数不够，每一项都要有（第 8 批）
      "const x = <StatusSelect options={[{ value: 1, label: '待处理', count: c?.[1] }, { value: 2, label: '已处理' }]} />;",
      'const x = <StatusSelect options={Object.entries(M).map(([k, v]) => ({ value: k, label: v.label }))} />;',
      // 同文件的变量也查
      "const O = [{ value: 1, label: '启用' }];\nconst x = <StatusSelect options={O} />;",
      // 从别的文件导入的选项常量看不到有没有数量，也要报（第 8 批复审）
      "import { ALL_STATES } from './states';\nconst x = <StatusSelect options={ALL_STATES} />;",
      // 只认名为 count 的属性：文字或别的字段里出现 count 字样不算（UI-139 第 7 批复审）
      "const x = <StatusSelect options={[{ value: 1, label: '折扣 discount', accountId: 1 }]} />;",
      'const x = <StatusSelect options={L.map((k) => { const n = discount(k); return { value: k, label: n }; })} />;',
      // 同名变量取离用处最近的声明，不取文件里最后一个
      "function A() { const O = [{ value: 1, label: '启用' }]; return <StatusSelect options={O} />; }\nfunction B() { const O = [{ value: 1, label: '启用', count: 1 }]; return null; }",
    ])
      expect(rules(bad)).toContain('status-count:error');
    for (const ok of [
      "const x = <StatusSelect options={[{ value: 1, label: '启用', count: c?.[1] }, { value: 0, label: '已停用', count: c?.[0] }]} />;",
      "const O = [{ value: 1, label: withCount('待验收', n) }];\nconst x = <StatusSelect options={O} />;",
      'const x = <StatusSelect options={L.map((k) => { return { value: k, label: k, count: c?.[k] }; })} />;',
      "function A() { const O = [{ value: 1, label: '启用', count: 1 }]; return <StatusSelect options={O} />; }\nfunction B() { const O = [{ value: 1, label: '启用' }]; return null; }",
      // 拼接、函数生成的、别处传进来的不查
      'const x = <StatusSelect options={[...group(true), ...group(false)]} />;',
      'const x = <StatusSelect options={props.options} />;',
      "const x = <>\n{/* lint-ui-ignore status-count: 接口还没有数量 */}\n<StatusSelect options={[{ value: 1, label: '启用' }]} /></>;",
    ])
      expect(rules(ok)).not.toContain('status-count:error');
  });

  it('filter-unmarked：即查的搜索条件区里，FilterField 下没登记的自定义控件给提示（UI-139 第 6 批复审）', () => {
    for (const bad of [
      'const x = <FilterCard instant onSearch={s}><FilterField label="客户"><CustomerPicker /></FilterField></FilterCard>;',
      // 穿过 Form.Item；放在 more 里的也查
      'const x = <FilterCard instant onSearch={s} more={<FilterField label="客户"><Form.Item name="c" noStyle><CustomerPicker /></Form.Item></FilterField>} />;',
    ])
      expect(rules(bad)).toContain('filter-unmarked:warn');
    for (const ok of [
      'const x = <FilterCard instant onSearch={s}><FilterField label="状态"><StatusSelect options={o} /></FilterField><FilterField label="关键词"><Input /></FilterField></FilterCard>;',
      'const x = <FilterCard instant onSearch={s}><FilterField label="日期"><DatePicker.RangePicker /></FilterField></FilterCard>;',
      // 穿过 Space、Tooltip
      'const x = <FilterCard instant onSearch={s}><FilterField label="图片"><Space><Tooltip title="t"><Checkbox /></Tooltip></Space></FilterField></FilterCard>;',
      // 没写 instant 的不查
      'const x = <FilterCard onReset={r}><FilterField label="客户"><CustomerPicker /></FilterField></FilterCard>;',
      'const x = <FilterCard instant onSearch={s}><FilterField label="客户">\n{/* lint-ui-ignore filter-unmarked: 本就要输入 */}\n<CustomerPicker /></FilterField></FilterCard>;',
    ])
      expect(rules(ok)).not.toContain('filter-unmarked:warn');
  });
});
