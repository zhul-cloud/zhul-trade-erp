import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import { App } from 'antd';
import React from 'react';
import LeadDetailPage from './detail';
import { candidate, detail, lead } from './fixtures';
import { leadApi } from './service';

const mockReplace = jest.fn();
jest.mock('@umijs/max', () => ({
  request: jest.fn(),
  history: { push: jest.fn(), replace: (url: string) => mockReplace(url) },
  useParams: () => ({ id: '1' }),
  useModel: () => ({ initialState: {} }),
  useLocation: () => ({ pathname: '/crm/leads/1' }),
  Link: ({ to, children }: { to: string; children: unknown }) =>
    require('react').createElement('a', { href: to }, children),
}));
jest.mock('./service', () => ({
  leadApi: {
    detail: jest.fn(),
    match: jest.fn(),
    confirm: jest.fn(),
    assign: jest.fn(),
    ignore: jest.fn(),
    recognize: jest.fn(),
    restore: jest.fn(),
    undoAuto: jest.fn(),
    page: jest.fn(),
    pendingCount: jest.fn(),
    attachmentUrl: jest.fn(),
    // 默认只有纯文字：按文字显示
    mailHtml: jest.fn().mockResolvedValue({ externalImages: 0 }),
    translate: jest.fn(),
  },
  mailboxApi: { createRule: jest.fn(), updateRule: jest.fn() },
}));
jest.mock('@/components/Shell/MenuCount', () => ({
  refreshMenuCount: jest.fn(),
}));
jest.mock('@/services/zhul/users', () => ({
  getUserOptions: jest.fn().mockResolvedValue([
    { id: 7, name: '李娜' },
    { id: 8, name: '张伟' },
  ]),
}));
jest.mock('@/services/zhul/masterdata', () => ({ searchCustomers: jest.fn() }));
jest.mock('@/pages/product/components/useCountries', () => ({
  useCountries: () => ({
    options: [],
    zhOf: (v: string) => v ?? '',
    find: () => undefined,
    ready: true,
  }),
}));
jest.mock('@/utils/businessUnit', () => ({
  useBusinessUnits: () => [{ enabled: true, units: [] }],
  UnitSelect: () => null,
}));
jest.mock('@/utils/dict', () => ({
  DICT_SOURCE_CHANNEL: 'crm_source_channel',
  useDictOptions: (_: string, fallback: string) => ({
    options: [{ value: 3, label: '独立站' }],
    labelOf: (v: number) => (v === 1 ? '阿里巴巴国际站' : fallback),
  }),
}));

const api = leadApi as unknown as Record<string, jest.Mock>;
const show = async (d = detail()) => {
  api.detail.mockResolvedValue(d);
  const view = render(
    React.createElement(App, null, React.createElement(LeadDetailPage)),
  );
  await screen.findByText('邮件');
  return view;
};
const button = (name: string | RegExp) =>
  screen.getByRole('button', { name }) as HTMLButtonElement;
const click = (el: Element) =>
  act(async () => {
    fireEvent.click(el);
  });

beforeEach(() => {
  jest.clearAllMocks();
  api.pendingCount.mockResolvedValue({ total: 6 });
});

it('新客户确认：提交客户信息，成功后列出单据和下一条', async () => {
  api.confirm.mockResolvedValue(
    lead({
      status: 3,
      customerId: 50,
      customerName: 'Marco Ruiz',
      opportunityId: 60,
      opportunityCode: 'OP20261217003',
      customerInquiryId: 70,
      inquiryCode: 'IQ20261217008',
      inquiryStatus: 1,
    }),
  );
  api.page.mockResolvedValue({ records: [lead({ id: 2 })], total: 6 });
  await show();
  expect(
    screen.getByText(/只按姓名查过，没有相同的；没有联系方式，可能查不出重复/),
  ).toBeTruthy();
  await click(button('建客户、商机和询盘'));
  expect(api.confirm).toHaveBeenCalledWith(
    1,
    expect.objectContaining({
      action: 1,
      customerId: undefined,
      ownerId: 7,
      contactName: 'Marco Ruiz',
      demand: '6ES7 972-0BA12-0XA0 × 1',
    }),
  );
  expect(await screen.findByText('IQ20261217008')).toBeTruthy();
  expect(screen.getByText('国家待补')).toBeTruthy();
  await click(await screen.findByRole('button', { name: '下一条待处理 · 6' }));
  expect(mockReplace).toHaveBeenCalledWith('/crm/leads/2');
});

it('邮件正文只当文字显示：不加载图片，标出依据', async () => {
  const { container } = await show();
  expect(container.querySelectorAll('img')).toHaveLength(0);
  expect(container.textContent).toContain(
    '<img src="https://track.example/p.gif">',
  );
  const marks = Array.from(container.querySelectorAll('mark')).map(
    (m) => m.textContent,
  );
  expect(marks).toEqual(['Buyer: Marco Ruiz', '6ES7 972-0BA12-0XA0, 1 piece']);
});

it('缺渠道和负责人时主按钮置灰并写明还差什么', async () => {
  await show(
    detail({
      channel: 0,
      ownerId: 0,
      ownerName: undefined,
      canAssign: true,
      senderUnverified: true,
    }),
  );
  expect(screen.getAllByText('来源渠道、负责人').length).toBeGreaterThan(0);
  expect(screen.getByText('未验证')).toBeTruthy();
  const main = button(/建客户、商机和询盘/);
  expect(main.disabled).toBe(true);
});

it('疑似重复必须先选；选了别人的客户，负责人跟着客户走', async () => {
  api.confirm.mockResolvedValue(lead({ status: 3, ownerId: 8 }));
  await show(
    detail({
      matchType: 3,
      suggestAction: 0,
      match: {
        type: 3,
        checked: ['姓名'],
        candidates: [candidate({ basis: ['同渠道有同名联系人'] })],
      },
    }),
  );
  expect(button(/确\s?认/).disabled).toBe(true);
  await click(screen.getByRole('radio', { name: /Gulf Star Trading LLC/ }));
  expect(
    screen.getByText(/该客户由 张伟 负责，确认后线索和询盘都归 张伟。/),
  ).toBeTruthy();
  await click(button('建询盘'));
  expect(api.confirm).toHaveBeenCalledWith(
    1,
    expect.objectContaining({ action: 3, customerId: 50, ownerId: 8 }),
  );
});

it('已有客户：资料只作对照，邮件与档案并排', async () => {
  await show(
    detail({
      matchType: 1,
      suggestAction: 3,
      customerId: 50,
      customerName: 'Gulf Star Trading LLC',
      match: { type: 1, checked: ['邮箱'], candidates: [candidate()] },
    }),
  );
  expect(screen.getByText('只作对照，不会改动客户档案')).toBeTruthy();
  expect(screen.getByText('Marco Ruiz')).toBeTruthy();
  expect(screen.getByText('o***@gulfstar.example')).toBeTruthy();
  expect(screen.queryByLabelText('联系人')).toBeNull();
});

it('业务员处理不了公海客户，写明要由分配人指定', async () => {
  await show(
    detail({
      matchType: 2,
      suggestAction: 3,
      match: {
        type: 2,
        checked: ['邮箱'],
        candidates: [
          candidate({ inPool: true, ownerId: undefined, ownerName: undefined }),
        ],
      },
    }),
  );
  expect(
    screen.getAllByText('公海客户要由线索分配人指定负责人').length,
  ).toBeGreaterThan(0);
  expect(button(/建询盘/).disabled).toBe(true);
});

it('补填邮箱后就地换成已有客户', async () => {
  api.match.mockResolvedValue({
    type: 1,
    checked: ['邮箱'],
    candidates: [candidate({ basis: ['邮件里的邮箱一致'] })],
  });
  await show();
  const email = screen.getByLabelText('邮箱');
  await act(async () => {
    fireEvent.change(email, { target: { value: 'omar@gulfstar.example' } });
    fireEvent.blur(email);
  });
  expect(await screen.findByText(/已有客户 · 邮件里的邮箱一致/)).toBeTruthy();
  expect(button('建询盘')).toBeTruthy();
});

it('确认时客户刚被登记：不建单，可以改用这个客户', async () => {
  api.confirm.mockRejectedValue({
    message: '该客户已存在',
    info: {
      data: {
        errorCode: 'CUSTOMER_DUPLICATE',
        detail: {
          existingId: 50,
          displayName: 'Nile Drives',
          ownerName: '张伟',
        },
      },
    },
  });
  api.match.mockResolvedValue({
    type: 1,
    checked: ['邮箱'],
    candidates: [candidate({ name: 'Nile Drives' })],
  });
  await show();
  await click(button('建客户、商机和询盘'));
  expect(
    await screen.findByText(/Nile Drives（负责人 张伟） 已经是客户，没有建单/),
  ).toBeTruthy();
  await click(button('改用这个客户'));
  await waitFor(() => expect(button('建询盘')).toBeTruthy());
  expect(api.confirm).toHaveBeenCalledTimes(1);
});

it('忽略必须选原因', async () => {
  api.ignore.mockResolvedValue({ count: 1 });
  await show();
  await click(button(/^忽\s?略$/));
  const dialog = await screen.findByRole('dialog');
  const ok = dialog.querySelector('.ant-btn-primary') as Element;
  await click(ok);
  expect(screen.getByText('请选择忽略原因')).toBeTruthy();
  expect(api.ignore).not.toHaveBeenCalled();
  await click(screen.getByRole('radio', { name: '无效询盘' }));
  await click(ok);
  expect(api.ignore).toHaveBeenCalledWith([1], 4, '');
});

it('分配人换了负责人才有「只分配给」', async () => {
  api.assign.mockResolvedValue(undefined);
  await show(detail({ canAssign: true }));
  expect(screen.queryByRole('button', { name: /只分配给/ })).toBeNull();
  await act(async () => {
    fireEvent.mouseDown(screen.getByLabelText('负责人'));
  });
  await click(screen.getByTitle('张伟'));
  await click(button('只分配给 张伟'));
  expect(api.assign).toHaveBeenCalledWith(1, 8);
});

it('负责人不属于任何事业部时才要求选事业部', async () => {
  api.confirm.mockRejectedValue({
    message: '负责人不属于任何事业部，请选择客户所属的事业部',
    info: { data: { errorCode: 'BUSINESS_UNIT_REQUIRED' } },
  });
  await show();
  expect(screen.queryByText('所属事业部')).toBeNull();
  await click(button('建客户、商机和询盘'));
  expect((await screen.findAllByText('所属事业部')).length).toBe(2);
  expect(button(/建客户、商机和询盘/).disabled).toBe(true);
});

it('没识别出来的先按发件邮箱查重，不把老客户当新客户', async () => {
  api.match.mockResolvedValue({
    type: 1,
    checked: ['邮箱'],
    candidates: [candidate()],
  });
  await show(
    detail({
      recognizeFailed: true,
      suggestAction: 0,
      leadType: 0,
      facts: {},
      demandSummary: '',
      match: { type: 0, checked: [], candidates: [] },
    }),
  );
  expect(screen.getByText(/已有客户 · 发件邮箱一致/)).toBeTruthy();
  expect(button('建询盘')).toBeTruthy();
});

it('老客户只留了电话：换成这个客户后建议提醒负责人，不建询盘', async () => {
  api.match.mockResolvedValue({
    type: 1,
    checked: ['邮箱'],
    candidates: [candidate()],
  });
  await show(
    detail({
      suggestAction: 0,
      leadType: 1,
      contentKind: 2,
      facts: {},
      demandSummary: '',
      match: { type: 0, checked: [], candidates: [] },
    }),
  );
  expect(screen.getByText(/已有客户 · 发件邮箱一致/)).toBeTruthy();
  expect(button('提醒 张伟')).toBeTruthy();
  expect(screen.queryByRole('button', { name: '建询盘' })).toBeNull();
});

it('标题可复制；询盘按客户分新商机、新询盘', async () => {
  await show(detail({ inquiryKind: 1 }));
  expect(button('复制 Marco Ruiz')).toBeTruthy();
  expect(screen.getByText(/新商机/)).toBeTruthy();
});

it('附件在弹窗里预览，可左右切换；不支持的类型提示到邮箱里看', async () => {
  api.attachmentUrl.mockResolvedValue('https://oss.example/a');
  await show(
    detail({
      attachments: [
        { fileName: 'photo.jpeg', fileSize: 71500, viewable: true },
        { fileName: 'notes.docx', fileSize: 2048, viewable: false },
        { fileName: 'INQ-SQ.pdf', fileSize: 79683, viewable: true },
        {
          fileName: '正文图片1.jpg',
          fileSize: 90000,
          viewable: false,
          inline: true,
        },
      ],
    }),
  );
  expect(screen.getAllByText('到邮箱里看')).toHaveLength(2);
  // 贴在邮件正文里的图片标出来（openspec feedback-1224）
  expect(screen.getAllByText('正文图片')).toHaveLength(1);
  await click(button('查看 INQ-SQ.pdf'));
  expect(api.attachmentUrl).toHaveBeenCalledWith(1, 2, false);
  await waitFor(() =>
    expect(document.querySelector('iframe[title="INQ-SQ.pdf"]')).toBeTruthy(),
  );
  expect(screen.getByText('2 / 2')).toBeTruthy();
  await click(button('上一个'));
  expect(api.attachmentUrl).toHaveBeenLastCalledWith(1, 0, false);
  expect(await screen.findByAltText('photo.jpeg')).toBeTruthy();
});

// ---------------------------------------------------------------- 第二期：总结、原邮件、中文、加规则

const MAIL =
  '<p onclick="steal()">Dear Sir,</p><script>alert(1)</script>' +
  '<table><tr><td>INQ/CG/2612/0042</td></tr></table>' +
  '<img data-src="https://track.example/logo.png" src="">' +
  '<a href="http://alibaba-login.example/verify">www.alibaba.com</a>';
const shadow = () =>
  (screen.getByTestId('mail-html').shadowRoot as ShadowRoot) ?? null;

it('AI 总结显示在最上面，标明以原文为准', async () => {
  await show(detail({ summary: '印尼船厂发来询价单，请报价' }));
  expect(screen.getByText('印尼船厂发来询价单，请报价')).toBeTruthy();
  expect(screen.getByText('以原文为准')).toBeTruthy();
});

it('原邮件：按原格式显示，去掉脚本；外部图片点了才加载', async () => {
  api.mailHtml.mockResolvedValue({ html: MAIL, externalImages: 1 });
  await show();
  await waitFor(() => expect(shadow()?.querySelector('table')).toBeTruthy());
  const root = shadow();
  expect(root.innerHTML).not.toContain('<script');
  expect(root.innerHTML).not.toContain('onclick');
  const img = root.querySelector('img') as HTMLImageElement;
  expect(img.getAttribute('src')).toMatch(/^data:image\/gif;base64,/);
  expect(screen.getByText('已隐藏 1 张外部图片')).toBeTruthy();
  await click(button('显示图片'));
  expect(
    (shadow().querySelector('img') as HTMLImageElement).getAttribute('src'),
  ).toBe('https://track.example/logo.png');
});

it('原邮件的链接：先弹窗写明真实网址，域名不一致时标出，取消就不打开', async () => {
  const open = jest.spyOn(window, 'open').mockImplementation(() => null);
  api.mailHtml.mockResolvedValue({ html: MAIL, externalImages: 0 });
  await show();
  await waitFor(() => expect(shadow()?.querySelector('a')).toBeTruthy());
  await click(shadow().querySelector('a') as Element);
  expect(
    await screen.findByText(/两个网址的域名不同，可能是钓鱼链接/),
  ).toBeTruthy();
  await click(button(/^取\s?消$/));
  expect(open).not.toHaveBeenCalled();
  await click(shadow().querySelector('a') as Element);
  await click(await screen.findByRole('button', { name: '仍要打开' }));
  expect(open).toHaveBeenCalledWith(
    'http://alibaba-login.example/verify',
    '_blank',
    'noopener,noreferrer',
  );
  open.mockRestore();
});

it('发件人未验证：原邮件里的链接不能点，悬停显示网址', async () => {
  api.mailHtml.mockResolvedValue({ html: MAIL, externalImages: 0 });
  await show(detail({ senderUnverified: true }));
  await waitFor(() => expect(shadow()?.querySelector('a')).toBeTruthy());
  const a = shadow().querySelector('a') as Element;
  expect(a.getAttribute('title')).toBe('http://alibaba-login.example/verify');
  await click(a);
  expect(screen.queryByText('打开邮件里的链接？')).toBeNull();
  expect(screen.getByText(/发件人未验证，链接不能点/)).toBeTruthy();
  // 链接里没有地址：中键、右键「新标签打开」都打不开
  expect(a.hasAttribute('href')).toBe(false);
  expect(a.getAttribute('tabindex')).toBeNull();
  fireEvent(a, new MouseEvent('auxclick', { bubbles: true, button: 1 }));
  expect(screen.queryByText('打开邮件里的链接？')).toBeNull();
});

it('原邮件的链接：中键也先弹确认', async () => {
  api.mailHtml.mockResolvedValue({ html: MAIL, externalImages: 0 });
  await show();
  await waitFor(() => expect(shadow()?.querySelector('a')).toBeTruthy());
  const a = shadow().querySelector('a') as HTMLElement;
  expect(a.hasAttribute('href')).toBe(false);
  expect(a.getAttribute('tabindex')).toBe('0');
  fireEvent(a, new MouseEvent('auxclick', { bubbles: true, button: 1 }));
  expect(await screen.findByText('打开邮件里的链接？')).toBeTruthy();
});

it('原邮件的链接：键盘回车也先弹确认', async () => {
  api.mailHtml.mockResolvedValue({ html: MAIL, externalImages: 0 });
  await show();
  await waitFor(() => expect(shadow()?.querySelector('a')).toBeTruthy());
  fireEvent.keyDown(shadow().querySelector('a') as Element, { key: 'Enter' });
  expect(await screen.findByText('打开邮件里的链接？')).toBeTruthy();
});

it('原邮件加载失败：留在「原邮件」，可以重试', async () => {
  api.mailHtml
    .mockRejectedValueOnce(new Error('network'))
    .mockResolvedValueOnce({ html: MAIL, externalImages: 0 });
  await show();
  expect(await screen.findByText('原邮件加载失败')).toBeTruthy();
  expect(screen.getByText('原邮件')).toBeTruthy();
  await click(button('重试'));
  await waitFor(() => expect(shadow()?.querySelector('table')).toBeTruthy());
});

it('原邮件过大时按文字显示并写明原因，没有「原邮件」这一项', async () => {
  api.mailHtml.mockResolvedValue({
    externalImages: 0,
    reason: '原邮件超过 2 MB，按文字显示',
  });
  await show();
  expect(await screen.findByText('原邮件超过 2 MB，按文字显示')).toBeTruthy();
  expect(screen.queryByText('原邮件')).toBeNull();
});

it('中文：点了才翻译，翻译中可以先看原文，完成后显示译文', async () => {
  jest.useFakeTimers();
  try {
    api.translate.mockResolvedValue({ status: 1 });
    await show();
    expect(api.translate).not.toHaveBeenCalled();
    await click(screen.getByText('中文'));
    expect(api.translate).toHaveBeenCalledWith(1);
    expect(screen.getByText(/正在翻译，约 10 秒/)).toBeTruthy();
    api.detail.mockResolvedValue(
      detail({
        translation: { status: 2, subject: '需要 PLC', body: '买家：Marco' },
      }),
    );
    await act(async () => {
      jest.advanceTimersByTime(3000);
    });
    expect(await screen.findByText('买家：Marco')).toBeTruthy();
    expect(screen.getByText('AI 翻译，以原文为准')).toBeTruthy();
  } finally {
    jest.useRealTimers();
  }
});

it('中文：翻译失败写明原因，可以重试；中文邮件没有「中文」', async () => {
  api.translate
    .mockResolvedValueOnce({ status: 3, error: 'AI 服务暂时不可用' })
    .mockResolvedValueOnce({ status: 1 });
  const view = await show();
  await click(screen.getByText('中文'));
  expect(await screen.findByText('翻译失败：AI 服务暂时不可用')).toBeTruthy();
  await click(button('重试'));
  expect(api.translate).toHaveBeenCalledTimes(2);
  view.unmount();
  await show(detail({ subject: '询价', bodyText: '您好，我们需要报价两个。' }));
  expect(screen.queryByText('中文')).toBeNull();
});

it('更多：分配人可以为发件人加规则，业务员看不到', async () => {
  await show();
  expect(screen.queryByRole('button', { name: '更多' })).toBeNull();
});

it('更多：设为固定询盘来源，按匹配结果填好客户和负责人', async () => {
  const { mailboxApi } = jest.requireMock('./service');
  mailboxApi.createRule.mockResolvedValue({ id: 30 });
  await show(
    detail({
      canEditRule: true,
      canAssign: true,
      senderAddress: 'marco@gulf-star.example',
      matchType: 1,
      customerId: 50,
      customerName: 'Gulf Star Trading LLC',
      ownerId: 8,
      ownerName: '张伟',
    }),
  );
  await click(button('更多'));
  await click(await screen.findByText('设为固定询盘来源'));
  expect(
    await screen.findByText(/来自线索 Marco Ruiz sent you an inquiry/),
  ).toBeTruthy();
  await click(button(/^保\s?存$/));
  await waitFor(() =>
    expect(mailboxApi.createRule).toHaveBeenCalledWith(
      expect.objectContaining({
        matchType: 1,
        matchValue: 'marco@gulf-star.example',
        action: 1,
        customerId: 50,
        ownerId: 8,
        sourceLeadId: 1,
      }),
    ),
  );
});

it('忽略时可以勾「以后不收」：默认不勾、默认按地址', async () => {
  const { mailboxApi } = jest.requireMock('./service');
  mailboxApi.createRule.mockResolvedValue({ id: 31 });
  api.ignore.mockResolvedValue({ count: 1 });
  await show(
    detail({
      canEditRule: true,
      senderAddress: 'marco@gulf-star.example',
      ruleDomain: 'gulf-star.example',
    }),
  );
  await click(button(/^忽\s?略$/));
  const box = (await screen.findByRole('checkbox', {
    name: '以后不收这个发件人',
  })) as HTMLInputElement;
  expect(box.checked).toBe(false);
  await click(box);
  expect(
    (
      screen.getByRole('radio', {
        name: '只是 marco@gulf-star.example',
      }) as HTMLInputElement
    ).checked,
  ).toBe(true);
  await click(screen.getByRole('radio', { name: '整个 gulf-star.example' }));
  await click(screen.getByRole('radio', { name: '广告' }));
  const dialog = screen.getByRole('dialog');
  await click(dialog.querySelector('.ant-btn-primary') as Element);
  expect(api.ignore).toHaveBeenCalledWith([1], 1, '');
  expect(mailboxApi.createRule).toHaveBeenCalledWith(
    expect.objectContaining({
      matchType: 2,
      matchValue: 'gulf-star.example',
      action: 2,
      sourceLeadId: 1,
    }),
  );
});

// ---------------------------------------------------------------- 自动处理

const auto = (over: object = {}) =>
  detail({
    status: 3,
    finalAction: 1,
    auto: true,
    undoUntil: '2999-12-30T10:17:00',
    customerId: 50,
    customerName: 'Marco Ruiz',
    opportunityId: 60,
    opportunityCode: 'OP20261217003',
    customerInquiryId: 70,
    inquiryCode: 'IQ20261217008',
    inquiryStatus: 1,
    handledAt: '2026-12-16T10:30:00',
    ...over,
  });

it('自动建新客户：标自动和新客户，撤销前列出会作废的单据', async () => {
  api.undoAuto.mockResolvedValue({ stopped: '' });
  await show(auto());
  expect(screen.getByText('自动')).toBeTruthy();
  expect(screen.getByText('新客户')).toBeTruthy();
  expect(screen.getByText(/系统自动处理/)).toBeTruthy();
  expect(screen.getByText('12-30 10:17 前可以撤销')).toBeTruthy();
  await click(button(/撤\s?销/));
  expect(api.undoAuto).not.toHaveBeenCalled();
  expect(
    await screen.findByText(
      /客户 Marco Ruiz、商机 OP20261217003、询盘 IQ20261217008 会作废/,
    ),
  ).toBeTruthy();
  const all = screen.getAllByRole('button', { name: /撤\s?销/ });
  await click(all[all.length - 1]);
  await waitFor(() => expect(api.undoAuto).toHaveBeenCalledWith(1));
  expect(await screen.findByText('已撤销，线索回到待处理')).toBeTruthy();
});

it('有后续业务或超过 7 天：不能撤销并写明原因', async () => {
  const view = await show(
    auto({ undoBlocked: '询盘已有报价，请在询盘里处理' }),
  );
  expect(screen.getAllByText('询盘已有报价，请在询盘里处理')[0]).toBeTruthy();
  await click(button(/撤\s?销/));
  expect(api.undoAuto).not.toHaveBeenCalled();
  view.unmount();
  await show(auto({ undoUntil: '2020-01-01T00:00:00' }));
  expect(screen.getAllByText('已超过 7 天，不能撤销')[0]).toBeTruthy();
});

it('自动处理没有完成：留在待处理并写原因', async () => {
  await show(detail({ autoFailReason: '客户已存在' }));
  expect(
    screen.getByText('自动处理没有完成：客户已存在。请确认后处理'),
  ).toBeTruthy();
});
