import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import { App } from 'antd';
import React from 'react';
import { autoClass, lead, mailbox, rule } from './fixtures';
import LeadPage from './index';
import { autoApi, leadApi, mailboxApi } from './service';

let mockAccess: Record<string, boolean> = {};
const mockPush = jest.fn();
jest.mock('@umijs/max', () => ({
  request: jest.fn(),
  history: { push: (url: string) => mockPush(url) },
  useAccess: () => mockAccess,
  useModel: () => ({ initialState: {} }),
  useLocation: () => ({ pathname: '/crm/leads' }),
}));
jest.mock('./service', () => ({
  leadApi: {
    page: jest.fn(),
    pendingCount: jest.fn(),
    ignore: jest.fn(),
    undoIgnore: jest.fn(),
    restore: jest.fn(),
    accuracy: jest.fn(),
    undoAuto: jest.fn(),
  },
  autoApi: {
    list: jest.fn(),
    setEnabled: jest.fn(),
    setUnlimited: jest.fn(),
  },
  mailboxApi: {
    list: jest.fn(),
    disable: jest.fn(),
    create: jest.fn(),
    rules: jest.fn(),
    addPlatformSender: jest.fn(),
    createRule: jest.fn(),
    updateRule: jest.fn(),
    enableRule: jest.fn(),
    disableRule: jest.fn(),
    setBlockCompany: jest.fn(),
  },
}));
jest.mock('@/components/Shell/MenuCount', () => ({
  refreshMenuCount: jest.fn(),
}));
jest.mock('@/services/zhul/masterdata', () => ({
  searchCustomers: jest.fn().mockResolvedValue([]),
}));
jest.mock('@/services/zhul/users', () => ({
  getUserOptions: jest.fn().mockResolvedValue([]),
}));
jest.mock('@/pages/product/components/useCountries', () => ({
  useCountries: () => ({
    options: [],
    zhOf: (v: string) => v,
    find: () => undefined,
    ready: true,
  }),
}));
jest.mock('@/utils/dict', () => ({
  DICT_SOURCE_CHANNEL: 'crm_source_channel',
  useDictOptions: () => ({
    options: [{ value: 1, label: '阿里巴巴国际站' }],
    labelOf: (v: number) =>
      ({ 1: '阿里巴巴国际站', 2: '中国制造网' })[v] ?? '—',
  }),
}));

const api = leadApi as unknown as Record<string, jest.Mock>;
const autos = autoApi as unknown as Record<string, jest.Mock>;
const boxes = mailboxApi as unknown as Record<string, jest.Mock>;
const show = () =>
  render(React.createElement(App, null, React.createElement(LeadPage)));
const ASSIGNER = { 'crm:lead:assign': true, 'crm:lead:mailbox': true };

/** 选搜索区的下拉 */
const choose = async (label: string, option: RegExp) => {
  await act(async () => {
    fireEvent.mouseDown(screen.getByRole('combobox', { name: label }));
  });
  const el = Array.from(
    document.querySelectorAll('.ant-select-item-option-content'),
  ).find((x) => option.test(x.textContent ?? ''));
  await act(async () => {
    fireEvent.click(el as Element);
  });
};

beforeEach(() => {
  jest.clearAllMocks();
  mockAccess = {};
  api.page.mockResolvedValue({
    records: [lead()],
    total: 1,
    statusCounts: { 2: 1, 6: 3 },
  });
  api.pendingCount.mockResolvedValue({
    total: 1,
    unassigned: 2,
    suspect: 1,
    unrecognized: 0,
    auto: 0,
  });
  autos.list.mockResolvedValue([autoClass()]);
  boxes.list.mockResolvedValue([mailbox()]);
  boxes.rules.mockResolvedValue({
    blockCompany: true,
    companyDomains: ['example.com'],
    rules: [
      rule({
        id: 21,
        matchValue: 'rfq@contoh-yard.example',
        action: 1,
        customerId: 50,
        customerName: 'PT. Contoh Galangan',
        ownerId: 8,
        ownerName: '张伟',
        ownerInvalid: true,
        recentCount: 3,
      }),
      rule({
        id: 22,
        matchType: 2,
        matchValue: 'promo.example',
        action: 2,
        remark: '广告',
        recentCount: 4,
      }),
      rule({
        id: 23,
        matchValue: 'feedback@email.alibaba.com',
        action: 3,
        platformChannel: 1,
      }),
    ],
    platforms: [
      { channel: 1, name: '阿里巴巴国际站', domain: 'alibaba.com' },
      { channel: 2, name: '中国制造网', domain: 'made-in-china.com' },
    ],
    skipped: [
      {
        channel: 2,
        address: 'news@made-in-china.com',
        count: 5,
        lastAt: '2026-12-16T10:05:00',
      },
    ],
  });
});

it('业务员：默认看待处理，没有收信、准确率与数据范围入口', async () => {
  show();
  expect(await screen.findByText('Marco Ruiz')).toBeTruthy();
  expect(api.page.mock.calls[0][0]).toMatchObject({ view: 2 });
  expect(screen.getByText('国家待补')).toBeTruthy();
  expect(screen.getByText('建客户、商机和询盘')).toBeTruthy();
  expect(screen.queryByText('收信设置')).toBeNull();
  expect(screen.queryByText('准确率')).toBeNull();
  expect(screen.queryByLabelText('数据范围')).toBeNull();
  expect(screen.queryByText('未分配')).toBeNull();
  expect(boxes.list).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button', { name: /^处\s?理$/ }));
  expect(mockPush).toHaveBeenCalledWith('/crm/leads/1');
});

it('类型：询盘按客户分新商机、新询盘，筛选时换成询盘分类；客户名称可复制', async () => {
  api.page.mockResolvedValue({
    records: [
      lead({ id: 1, contactName: 'Marco Ruiz', inquiryKind: 1 }),
      lead({ id: 2, contactName: 'Omar Nasser', inquiryKind: 2, matchType: 1 }),
      lead({ id: 3, contactName: 'Lina Park', leadType: 2, inquiryKind: null }),
    ],
    total: 3,
    statusCounts: { 2: 3 },
  });
  show();
  expect(await screen.findByText('Omar Nasser')).toBeTruthy();
  expect(screen.getByText('新商机')).toBeTruthy();
  expect(screen.getByText('新询盘')).toBeTruthy();
  expect(screen.getByText('客户回复')).toBeTruthy();
  expect(screen.getByRole('button', { name: '复制 Omar Nasser' })).toBeTruthy();
  await choose('类型', /^新询盘$/);
  await waitFor(() =>
    expect(api.page.mock.lastCall[0]).toMatchObject({ inquiryKind: 2 }),
  );
  expect(api.page.mock.lastCall[0].leadType).toBeUndefined();
  await choose('类型', /^广告$/);
  await waitFor(() =>
    expect(api.page.mock.lastCall[0]).toMatchObject({ leadType: 4 }),
  );
  expect(api.page.mock.lastCall[0].inquiryKind).toBeUndefined();
});

it('分配人：看到收信状态、快捷筛选未分配，点后按条件查', async () => {
  mockAccess = ASSIGNER;
  show();
  expect(await screen.findByText(/收信正常/)).toBeTruthy();
  fireEvent.click(await screen.findByRole('button', { name: /未分配 2/ }));
  await waitFor(() =>
    expect(api.page.mock.lastCall[0]).toMatchObject({
      view: 2,
      unassigned: true,
    }),
  );
});

it('收信异常：说明从什么时候起没收到', async () => {
  mockAccess = ASSIGNER;
  boxes.list.mockResolvedValue([
    mailbox({ abnormal: true, lastError: '登录失败，请检查专用密码' }),
  ]);
  show();
  expect(await screen.findByText('1 个邮箱收信异常')).toBeTruthy();
  expect(
    screen.getByText(/info@example.com 收信异常：登录失败，请检查专用密码。/),
  ).toBeTruthy();
});

it('还没有收信邮箱时引导添加；处理完时写结论并给查看全部', async () => {
  mockAccess = ASSIGNER;
  api.page.mockResolvedValue({ records: [], total: 0, statusCounts: {} });
  boxes.list.mockResolvedValue([]);
  const view = show();
  expect(await screen.findByText('还没有收信邮箱')).toBeTruthy();
  view.unmount();

  boxes.list.mockResolvedValue([mailbox()]);
  show();
  expect(await screen.findByText('线索都已处理')).toBeTruthy();
  await act(async () => {
    fireEvent.click(screen.getByRole('button', { name: '查看全部' }));
  });
  await waitFor(() => expect(api.page.mock.lastCall[0].view).toBeUndefined());
});

it('建议忽略：勾选后直接忽略，可以撤销回建议忽略', async () => {
  api.page.mockResolvedValue({
    records: [
      lead({ id: 9, suggestIgnore: true, leadType: 4, subject: 'Booth offer' }),
    ],
    total: 1,
    statusCounts: { 6: 1 },
  });
  api.ignore.mockResolvedValue({ count: 1 });
  api.undoIgnore.mockResolvedValue(undefined);
  show();
  await waitFor(() => expect(api.page).toHaveBeenCalled());
  await choose('状态', /建议忽略/);
  await waitFor(() => expect(api.page.mock.lastCall[0].view).toBe(6));
  fireEvent.click(
    await screen.findByRole('checkbox', { name: '选择 Booth offer' }),
  );
  await act(async () => {
    fireEvent.click(screen.getByRole('button', { name: /^忽\s?略$/ }));
  });
  expect(api.ignore).toHaveBeenCalledWith([9]);
  await act(async () => {
    fireEvent.click(await screen.findByRole('button', { name: '撤销' }));
  });
  expect(api.undoIgnore).toHaveBeenCalledWith([9]);
});

it('收信设置：停用要先确认，密码不回显', async () => {
  mockAccess = ASSIGNER;
  boxes.disable.mockResolvedValue(undefined);
  show();
  await act(async () => {
    fireEvent.click(await screen.findByRole('button', { name: /收信设置/ }));
  });
  expect(await screen.findByText('info@example.com')).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: /^编\s?辑$/ }));
  const password = (await screen.findByPlaceholderText(
    '已设置，不改请留空',
  )) as HTMLInputElement;
  expect(password.value).toBe('');
  fireEvent.click(
    screen.getByRole('switch', { name: /^info@example.com 已启用/ }),
  );
  expect(boxes.disable).not.toHaveBeenCalled();
  await act(async () => {
    fireEvent.click(await screen.findByRole('button', { name: /^停\s?用$/ }));
  });
  expect(boxes.disable).toHaveBeenCalledWith(3);
});

const openSettings = async () => {
  mockAccess = ASSIGNER;
  show();
  await act(async () => {
    fireEvent.click(await screen.findByRole('button', { name: /收信设置/ }));
  });
};

it('添加邮箱：须选收取范围，不替用户默认', async () => {
  boxes.create.mockResolvedValue(undefined);
  await openSettings();
  fireEvent.click(await screen.findByRole('button', { name: /添加邮箱/ }));
  const fill = (label: string, value: string) =>
    fireEvent.change(screen.getByLabelText(label), { target: { value } });
  fill('邮箱地址', 'sales@example.com');
  fill('专用密码', 'app-password');
  fill('收信服务器', 'imap.example.com');
  await act(async () => {
    fireEvent.click(screen.getByRole('button', { name: '保存并启用' }));
  });
  expect(await screen.findByText('请选择收取范围')).toBeTruthy();
  expect(boxes.create).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('radio', { name: /只收规则里的发件人/ }));
  await act(async () => {
    fireEvent.click(screen.getByRole('button', { name: '保存并启用' }));
  });
  await waitFor(() =>
    expect(boxes.create.mock.calls[0]?.[0]).toMatchObject({
      address: 'sales@example.com',
      receiveScope: 2,
    }),
  );
});

it('没收的平台邮件：点「加为平台通知」后收这个地址', async () => {
  boxes.addPlatformSender.mockResolvedValue(undefined);
  await openSettings();
  expect(await screen.findByText(/5 封 · 最近/)).toBeTruthy();
  await act(async () => {
    fireEvent.click(
      screen.getByRole('button', {
        name: '加为平台通知 news@made-in-china.com',
      }),
    );
  });
  expect(boxes.addPlatformSender).toHaveBeenCalledWith(
    'news@made-in-china.com',
  );
  expect(boxes.rules).toHaveBeenCalledTimes(2);
});

it('收件规则：列出动作、预设和近 7 天封数，预设失效时提示', async () => {
  await openSettings();
  expect(await screen.findByText('rfq@contoh-yard.example')).toBeTruthy();
  expect(
    screen.getByText('固定询盘来源 · 客户 PT. Contoh Galangan · 负责人 张伟'),
  ).toBeTruthy();
  expect(
    screen.getByText('负责人 张伟 已停用，收到的询盘按客户负责人建议'),
  ).toBeTruthy();
  expect(screen.getByText('整个域名')).toBeTruthy();
  expect(screen.getByText(/近 7 天挡掉\s*4 封/)).toBeTruthy();
  expect(screen.getByText('平台通知 · 阿里巴巴国际站')).toBeTruthy();
  // 按动作筛选
  fireEvent.click(screen.getByText('不收 1'));
  expect(screen.queryByText('rfq@contoh-yard.example')).toBeNull();
  expect(screen.getByText('promo.example')).toBeTruthy();
});

it('收件规则：一条都没有时给出空状态和添加入口', async () => {
  boxes.rules.mockResolvedValue({
    ...(await boxes.rules()),
    rules: [],
  });
  await openSettings();
  expect(await screen.findByText('还没有收件规则')).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: /添加规则/ }));
  expect(await screen.findByText('添加收件规则')).toBeTruthy();
});

it('收件规则：本公司的邮件开关、停用规则先确认', async () => {
  boxes.setBlockCompany.mockResolvedValue(undefined);
  boxes.disableRule.mockResolvedValue(undefined);
  await openSettings();
  expect(
    await screen.findByText(
      'example.com 发来的不进线索；同事的个别地址可以另设为固定询盘来源',
    ),
  ).toBeTruthy();
  await act(async () => {
    fireEvent.click(screen.getByRole('switch', { name: '本公司的邮件不收' }));
  });
  expect(boxes.setBlockCompany).toHaveBeenCalledWith(false);
  fireEvent.click(
    screen.getByRole('switch', { name: /^promo.example 已启用/ }),
  );
  expect(boxes.disableRule).not.toHaveBeenCalled();
  await act(async () => {
    fireEvent.click(await screen.findByRole('button', { name: /^停\s?用$/ }));
  });
  expect(boxes.disableRule).toHaveBeenCalledWith(22);
});

it('添加规则：地址格式不对不能保存，按域名存小写', async () => {
  boxes.createRule.mockResolvedValue({ id: 30 });
  await openSettings();
  fireEvent.click(await screen.findByRole('button', { name: /添加规则/ }));
  const input = await screen.findByLabelText('发件人');
  const save = () =>
    act(async () => {
      fireEvent.click(screen.getByRole('button', { name: /^保\s?存$/ }));
    });
  fireEvent.change(input, { target: { value: 'not-an-address' } });
  await save();
  expect(
    await screen.findByText('not-an-address 不是正确的邮箱地址'),
  ).toBeTruthy();
  expect(boxes.createRule).not.toHaveBeenCalled();
  fireEvent.click(screen.getByText('按域名'));
  fireEvent.click(screen.getByText('不收'));
  fireEvent.change(input, { target: { value: '@Ads.Example' } });
  await save();
  await waitFor(() =>
    expect(boxes.createRule).toHaveBeenCalledWith(
      expect.objectContaining({
        matchType: 2,
        matchValue: 'ads.example',
        action: 2,
      }),
    ),
  );
});

it('准确率：没有处理过的项写「—」', async () => {
  mockAccess = ASSIGNER;
  api.accuracy.mockResolvedValue([
    {
      channel: 1,
      total: 40,
      actionRate: 97.5,
      customerRate: 100,
      ownerRate: null,
      allRate: 95,
    },
    {
      channel: -1,
      total: 40,
      actionRate: 97.5,
      customerRate: 100,
      ownerRate: null,
      allRate: 95,
    },
  ]);
  show();
  await act(async () => {
    fireEvent.click(await screen.findByRole('button', { name: /准确率/ }));
  });
  expect(await screen.findByText('合计')).toBeTruthy();
  expect(screen.getAllByText('95.0%')).toHaveLength(2);
  expect(screen.getAllByText('—').length).toBeGreaterThanOrEqual(2);
});

// ---------------------------------------------------------------- 自动处理

const clickButton = (name: string | RegExp) =>
  act(async () => {
    fireEvent.click(screen.getByRole('button', { name }));
  });

it('自动处理：快捷筛选换到全部状态，取消后回到待处理', async () => {
  api.pendingCount.mockResolvedValue({
    total: 1,
    unassigned: 0,
    suspect: 1,
    unrecognized: 0,
    auto: 37,
  });
  api.page.mockResolvedValue({
    records: [
      lead({
        status: 3,
        finalAction: 3,
        auto: true,
        undoUntil: '2999-01-01T00:00:00',
        inquiryCode: 'IQ20261217008',
      }),
    ],
    total: 37,
  });
  show();
  await screen.findByRole('button', { name: /自动处理/ });
  await clickButton(/自动处理/);
  await waitFor(() =>
    expect(api.page).toHaveBeenLastCalledWith(
      expect.objectContaining({ auto: true, view: undefined }),
    ),
  );
  expect(await screen.findByText('自动')).toBeTruthy();
  expect(screen.getByText(/IQ20261217008 · 系统/)).toBeTruthy();
  await clickButton(/疑似重复/);
  await waitFor(() => {
    const q = api.page.mock.calls.at(-1)?.[0];
    expect(q).toMatchObject({ suspect: true, view: 2 });
    expect(q.auto).toBeUndefined();
  });
});

it('没开过自动处理：不显示快捷筛选', async () => {
  show();
  await screen.findByRole('button', { name: /疑似重复/ });
  expect(screen.queryByRole('button', { name: /自动处理/ })).toBeNull();
});

it('列表撤销：建了单据的先确认，忽略的直接撤销并提示自动关闭', async () => {
  api.undoAuto.mockResolvedValue({ stopped: '忽略广告和平台通知' });
  api.page.mockResolvedValue({
    records: [
      lead({
        id: 5,
        status: 5,
        finalAction: 5,
        auto: true,
        undoUntil: '2999-01-01T00:00:00',
      }),
    ],
    total: 1,
  });
  show();
  await screen.findByRole('button', { name: /撤\s?销/ });
  await clickButton(/撤\s?销/);
  expect(api.undoAuto).toHaveBeenCalledWith(5);
  expect(
    await screen.findByText(/「忽略广告和平台通知」撤销较多，已自动关闭/),
  ).toBeTruthy();
});

it('收信设置的自动处理：四种状态，改为无限制要确认', async () => {
  mockAccess = ASSIGNER;
  autos.list.mockResolvedValue([
    autoClass({
      code: 1,
      label: '忽略广告和平台通知',
      enabled: true,
      unlimited: true,
      enabledByName: '李娜',
      enabledAt: '2026-12-20T09:00:00',
      autoTotal: 36,
      autoUndone: 1,
      autoUndoneRate: 2.8,
    }),
    autoClass({
      code: 2,
      label: '只提醒负责人',
      total: 41,
      rate: 97.6,
      reached: true,
    }),
    autoClass(),
    autoClass({
      code: 4,
      label: '新客户：建客户、商机和询盘',
      total: 9,
      rate: 77.8,
      stoppedAt: '2026-12-22T09:00:00',
      stopTotal: 20,
      stopUndone: 3,
      stopRate: 15,
    }),
  ]);
  autos.setEnabled.mockResolvedValue(undefined);
  autos.setUnlimited.mockResolvedValue(undefined);
  show();
  await screen.findByRole('button', { name: /收信设置/ });
  await clickButton(/收信设置/);
  expect(
    await screen.findByText(/李娜开启 · 已自动处理 36 条，撤销 1 条（2.8%）/),
  ).toBeTruthy();
  expect(screen.getByText('已达标，可以开启')).toBeTruthy();
  expect(screen.getByText('还差 12 条，准确率要到 95%')).toBeTruthy();
  expect(
    screen.getByText(/自动关闭：自动处理 20 条，撤销 3 条（15.0%）/),
  ).toBeTruthy();
  const sw = (name: RegExp) =>
    screen.getByRole('switch', { name }) as HTMLButtonElement;
  expect(sw(/已有客户：建询盘/).disabled).toBe(true);
  await act(async () => {
    fireEvent.click(sw(/只提醒负责人/));
  });
  expect(autos.setEnabled).toHaveBeenCalledWith(2, true);

  await choose('已有客户：建询盘的开启门槛', /无限制/);
  expect(autos.setUnlimited).not.toHaveBeenCalled();
  expect(
    (await screen.findAllByText('「已有客户：建询盘」改为无限制？'))[0],
  ).toBeTruthy();
  await clickButton('改为无限制');
  await waitFor(() => expect(autos.setUnlimited).toHaveBeenCalledWith(3, true));
});
