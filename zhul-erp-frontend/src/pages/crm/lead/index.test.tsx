import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import { App } from 'antd';
import React from 'react';
import { lead, mailbox } from './fixtures';
import LeadPage from './index';
import { leadApi, mailboxApi } from './service';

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
  },
  mailboxApi: {
    list: jest.fn(),
    disable: jest.fn(),
    create: jest.fn(),
    rules: jest.fn(),
    savePlatformSenders: jest.fn(),
    addPlatformSender: jest.fn(),
  },
}));
jest.mock('@/components/Shell/MenuCount', () => ({
  refreshMenuCount: jest.fn(),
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
  });
  boxes.list.mockResolvedValue([mailbox()]);
  boxes.rules.mockResolvedValue({
    platforms: [
      {
        channel: 1,
        domain: 'alibaba.com',
        addresses: ['feedback@email.alibaba.com'],
      },
      {
        channel: 2,
        domain: 'made-in-china.com',
        addresses: ['en_notification@made-in-china.com'],
      },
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
  fireEvent.click(screen.getByRole('button', { name: /编\s?辑/ }));
  const password = (await screen.findByPlaceholderText(
    '已设置，不改请留空',
  )) as HTMLInputElement;
  expect(password.value).toBe('');
  fireEvent.click(screen.getByRole('switch'));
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
  fireEvent.click(screen.getByRole('radio', { name: /只收平台通知/ }));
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

it('没收的平台邮件：点「加入」后收这个地址', async () => {
  boxes.addPlatformSender.mockResolvedValue(undefined);
  await openSettings();
  expect(await screen.findByText('5 封')).toBeTruthy();
  await act(async () => {
    fireEvent.click(
      screen.getByRole('button', { name: '加入 news@made-in-china.com' }),
    );
  });
  expect(boxes.addPlatformSender).toHaveBeenCalledWith(
    'news@made-in-china.com',
  );
  expect(boxes.rules).toHaveBeenCalledTimes(2);
});

it('平台通知地址：不属于平台的不能保存，改对后统一存小写', async () => {
  boxes.savePlatformSenders.mockResolvedValue(undefined);
  await openSettings();
  fireEvent.click(await screen.findByRole('button', { name: /修\s?改/ }));
  const type = async (value: string) => {
    // 表单里有下拉时 jsdom 按角色查会报样式选择器错误，改按标签和文字查
    const input = await screen.findByLabelText('中国制造网');
    await act(async () => {
      fireEvent.change(input, { target: { value } });
      fireEvent.keyDown(input, { key: 'Enter', keyCode: 13 });
    });
  };
  const submit = () =>
    act(async () => {
      fireEvent.click(screen.getByText(/^保\s?存$/));
    });
  await type('notice@example.com');
  await submit();
  expect(
    await screen.findByText(
      'notice@example.com 不是中国制造网的邮箱，地址须以 made-in-china.com 结尾',
    ),
  ).toBeTruthy();
  expect(boxes.savePlatformSenders).not.toHaveBeenCalled();
  const bad = screen
    .getByText('notice@example.com')
    .closest('.ant-select-selection-item') as Element;
  await act(async () => {
    fireEvent.click(
      bad.querySelector('.ant-select-selection-item-remove') as Element,
    );
  });
  await type('News@Made-in-China.com');
  await submit();
  await waitFor(() =>
    expect(boxes.savePlatformSenders).toHaveBeenCalledWith([
      { channel: 1, addresses: ['feedback@email.alibaba.com'] },
      {
        channel: 2,
        addresses: [
          'en_notification@made-in-china.com',
          'news@made-in-china.com',
        ],
      },
    ]),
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
