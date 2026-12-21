import { act, fireEvent, render, screen } from '@testing-library/react';
import { history } from '@umijs/max';
import { App } from 'antd';
import React from 'react';
import { PaneContext } from '@/components/PageTabs/hooks';
import { tabsActions } from '@/components/PageTabs/store';
import { creditApi } from '@/pages/finance/credits/service';
import { followupApi } from '@/pages/sales/followup/service';
import { backgroundApi } from './background/service';
import CustomerDetailPage from './detail';
import { profileApi } from './profile/service';
import { customerApi } from './service';

/** 权限：各用例按需改，beforeEach 恢复 */
const BASE_ACCESS = { salesFollowup: true, 'partner:customer:merge': true };
let mockAccess: Record<string, boolean> = BASE_ACCESS;
jest.mock('@umijs/max', () => ({
  history: {
    push: jest.fn(),
    replace: jest.fn(),
    location: { pathname: '/customer/list/7', search: '', hash: '' },
    listen: jest.fn(),
  },
  // 其余接口（售后卡片等）不返回
  request: jest.fn(() => new Promise(() => undefined)),
  useParams: () => ({ id: '7' }),
  useLocation: () => ({ pathname: '/customer/list/7' }),
  useModel: () => ({ initialState: {} }),
  Link: (p: { children: unknown }) => p.children,
  useAccess: () => mockAccess,
  useSearchParams: () => mockSearch,
}));
const mockSearch = [new URLSearchParams(), jest.fn()];
// boardStyle 的 JSX 依赖全局 React（jest 下没有）
jest.mock('@/pages/sales/followup/boardStyle', () => ({
  BOARD_ICON: {},
  VIEW_TODAY: 0,
}));
jest.mock('@/pages/sales/followup/service', () => ({
  ...jest.requireActual('@/pages/sales/followup/service'),
  followupApi: {
    ...jest.requireActual('@/pages/sales/followup/service').followupApi,
    customerSummary: jest.fn(),
    customerRecords: jest.fn(),
    develop: jest.fn(),
  },
}));
jest.mock('./service', () => ({
  ...jest.requireActual('./service'),
  customerApi: { detail: jest.fn() },
}));
jest.mock('./profile/service', () => ({
  ...jest.requireActual('./profile/service'),
  profileApi: { get: jest.fn() },
}));
jest.mock('./background/service', () => ({
  ...jest.requireActual('./background/service'),
  backgroundApi: { list: jest.fn(), precheck: jest.fn() },
}));
jest.mock('@/pages/finance/credits/service', () => ({
  ...jest.requireActual('@/pages/finance/credits/service'),
  creditApi: { ofCustomer: jest.fn() },
}));
jest.mock('@/pages/product/components/useCountries', () => ({
  useCountries: () => ({ labelOf: (c: string) => c, zhOf: (c: string) => c }),
}));
jest.mock('@/utils/dict', () => ({
  ...jest.requireActual('@/utils/dict'),
  useDictOptions: () => ({ labelOf: () => '' }),
}));
/** 流水抽屉只看传进来的客户名 */
jest.mock('@/pages/finance/credits/EntriesDrawer', () => ({
  __esModule: true,
  default: (p: { open: boolean; account?: { customerName: string } }) =>
    p.open ? `流水抽屉：${p.account?.customerName}` : null,
}));
/** 合并弹窗：打开时给一个按钮，模拟「对调后确认合并」，保留的是另一个客户 */
jest.mock('./profile/ManualMergeModal', () => ({
  __esModule: true,
  default: (p: { open: boolean; onDone: (keepId: number) => void }) =>
    p.open
      ? require('react').createElement(
          'button',
          { type: 'button', onClick: () => p.onDone(99) },
          '模拟合并完成',
        )
      : null,
}));

/** 档案各卡片只在「有缺项」用例里渲染，这里只看页头按钮，不展开卡片内容 */
jest.mock('./profile/ProfileModules', () => ({
  ...jest.requireActual('./profile/ProfileModules'),
  __esModule: true,
  default: () => null,
}));
jest.mock('./profile/ModuleEditModal', () => ({
  __esModule: true,
  default: () => null,
}));
jest.mock('./profile/CompletenessCard', () => ({
  __esModule: true,
  default: () => null,
}));
jest.mock('./profile/GradeCard', () => ({
  __esModule: true,
  default: () => null,
}));
jest.mock('./profile/ContactsCard', () => ({
  __esModule: true,
  default: () => null,
  ContactModal: () => null,
}));
/** 记跟进弹窗：打开时写一句，看页头和跟进卡打开的是不是同一个 */
jest.mock('@/pages/sales/followup/RecordFollowupModal', () => ({
  __esModule: true,
  default: (p: { open: boolean; target: { customerName: string } }) =>
    p.open ? `记跟进弹窗：${p.target.customerName}` : null,
}));

const h = React.createElement;

const customer = (over: Record<string, unknown> = {}) => ({
  id: 7,
  customerCode: 'CU7',
  name: 'Pacific Controls Pty Ltd',
  displayName: 'Pacific Controls Pty Ltd',
  nameMissing: false,
  country: 'AU',
  status: 1,
  parties: [],
  createTime: '2026-11-01 10:00:00',
  updateTime: '2026-11-01 10:00:00',
  ...over,
});

const summary = {
  records: [],
  total: 0,
  openAmounts: [],
  step: 0,
};

beforeEach(() => {
  jest.clearAllMocks();
  mockAccess = BASE_ACCESS;
  (customerApi.detail as jest.Mock).mockResolvedValue(customer());
  (profileApi.get as jest.Mock).mockRejectedValue(new Error('无档案'));
  (backgroundApi.list as jest.Mock).mockResolvedValue([]);
  (backgroundApi.precheck as jest.Mock).mockResolvedValue(undefined);
  (followupApi.customerSummary as jest.Mock).mockResolvedValue(summary);
  (followupApi.customerRecords as jest.Mock).mockResolvedValue({
    records: [],
    total: 0,
  });
  (followupApi.develop as jest.Mock).mockResolvedValue({ state: 'none' });
  (creditApi.ofCustomer as jest.Mock).mockResolvedValue([]);
});

const Page = ({ active }: { active: boolean }) =>
  h(
    App,
    null,
    h(
      PaneContext.Provider,
      { value: { active, entryKey: 'e1' } },
      h(CustomerDetailPage),
    ),
  );

const flush = () => act(async () => {});

/**
 * audit UI-055（补修）：切回客户详情时静默刷新，不换成骨架屏、不卸载页面；
 * 背调报告、背调前检查、跟进概况一并重取
 */
it('切回页面：静默刷新，子卡片的数据一并重取', async () => {
  const view = render(h(Page, { active: true }));
  await flush();
  const section = screen.getByRole('region', { name: '跟进' });
  expect(customerApi.detail).toHaveBeenCalledTimes(1);

  view.rerender(h(Page, { active: false }));
  view.rerender(h(Page, { active: true }));
  // 重取还没返回：页面内容仍在，没有换成骨架屏
  expect(screen.getByRole('region', { name: '跟进' })).toBe(section);
  await flush();
  expect(screen.getByRole('region', { name: '跟进' })).toBe(section);
  expect(customerApi.detail).toHaveBeenCalledTimes(2);
  expect(profileApi.get).toHaveBeenCalledTimes(2);
  expect(backgroundApi.list).toHaveBeenCalledTimes(2);
  expect(backgroundApi.precheck).toHaveBeenCalledTimes(2);
  expect(followupApi.customerSummary).toHaveBeenCalledTimes(2);
});

/** audit UI-073：客户名称为空时，标签、返回条和流水抽屉都用展示名 */
it('客户名称为空：标题和流水抽屉用展示名', async () => {
  const setTitle = jest.spyOn(tabsActions, 'setTitle');
  (customerApi.detail as jest.Mock).mockResolvedValue(
    customer({ name: '', displayName: 'John Smith', nameMissing: true }),
  );
  (creditApi.ofCustomer as jest.Mock).mockResolvedValue([
    {
      currencyCode: 'USD',
      available: 100,
      occupied: 0,
      occupiers: [],
    },
  ]);
  render(h(Page, { active: true }));
  await flush();
  expect(setTitle).toHaveBeenLastCalledWith(
    'e1',
    '客户 John Smith',
    'John Smith',
  );
  fireEvent.click(screen.getByText('流水'));
  expect(screen.getByText('流水抽屉：John Smith')).toBeTruthy();
});

/** audit UI-058（补修）：当前客户被并入另一个客户后，替换当前页，不在已删除的客户上面压栈 */
it('当前客户被合并：用替换打开保留的客户', async () => {
  render(h(Page, { active: true }));
  await flush();
  // ui-redesign 7.1 起「合并」收进页头的「更多」菜单
  fireEvent.click(screen.getByRole('button', { name: '更多操作' }));
  await act(async () => {
    fireEvent.click(await screen.findByRole('menuitem', { name: /合\s*并/ }));
  });
  fireEvent.click(screen.getByText('模拟合并完成'));
  expect(history.replace).toHaveBeenCalledWith('/customer/list/99');
  expect(history.push).not.toHaveBeenCalled();
});

/** 2026-12-04 用户决定：客户详情主按钮是「记一次跟进」，和跟进卡里的次按钮打开同一个弹窗 */
it('能记跟进时页头主按钮是「记一次跟进」，AI 背调降为文字按钮', async () => {
  mockAccess = {
    ...BASE_ACCESS,
    'crm:followup:record': true,
    'partner:customer:background': true,
    'partner:customer:edit': true,
  };
  render(h(Page, { active: true }));
  await flush();
  const records = screen.getAllByRole('button', { name: /记一次跟进/ });
  // 页头一个（主按钮）+ 跟进卡一个（次按钮）
  expect(records).toHaveLength(2);
  const primaries = document.querySelectorAll('.ant-btn-primary');
  expect(primaries).toHaveLength(1);
  expect(primaries[0].textContent).toContain('记一次跟进');
  const ai = screen.getByRole('button', { name: /AI 背调/ });
  expect(ai.className).toContain('ant-btn-text');

  fireEvent.click(primaries[0]);
  expect(screen.getByText('记跟进弹窗：Pacific Controls Pty Ltd')).toBeTruthy();
});

it('跟进卡里的「记一次跟进」打开的是同一个弹窗', async () => {
  mockAccess = { ...BASE_ACCESS, 'crm:followup:record': true };
  render(h(Page, { active: true }));
  await flush();
  const section = screen.getByRole('region', { name: '跟进' });
  const inCard = Array.from(section.querySelectorAll('button')).find((b) =>
    b.textContent?.includes('记一次跟进'),
  );
  expect(inCard?.className).not.toContain('ant-btn-primary');
  fireEvent.click(inCard as HTMLButtonElement);
  expect(screen.getAllByText(/记跟进弹窗/)).toHaveLength(1);
});

it('没有记跟进权限时主按钮退到「AI 背调」', async () => {
  mockAccess = {
    ...BASE_ACCESS,
    'partner:customer:background': true,
    'partner:customer:edit': true,
  };
  render(h(Page, { active: true }));
  await flush();
  expect(screen.queryByRole('button', { name: /记一次跟进/ })).toBeNull();
  const primaries = document.querySelectorAll('.ant-btn-primary');
  expect(primaries).toHaveLength(1);
  expect(primaries[0].textContent).toContain('AI 背调');
  expect(screen.getByRole('button', { name: /编\s*辑/ }).className).toContain(
    'ant-btn-text',
  );
});

it('既不能记跟进也不能背调时主按钮退到「编辑」', async () => {
  mockAccess = { ...BASE_ACCESS, 'partner:customer:edit': true };
  render(h(Page, { active: true }));
  await flush();
  expect(screen.queryByRole('button', { name: /记一次跟进/ })).toBeNull();
  expect(screen.queryByRole('button', { name: /AI 背调/ })).toBeNull();
  const primaries = document.querySelectorAll('.ant-btn-primary');
  expect(primaries).toHaveLength(1);
  expect(primaries[0].textContent).toMatch(/编\s*辑/);
  fireEvent.click(primaries[0]);
  expect(history.push).toHaveBeenCalledWith('/customer/list/7/edit');
});

it('文字按钮最多两个：有缺项时「编辑」收进「更多」', async () => {
  mockAccess = {
    ...BASE_ACCESS,
    'crm:followup:record': true,
    'partner:customer:background': true,
    'partner:customer:edit': true,
  };
  (profileApi.get as jest.Mock).mockResolvedValue({
    completeness: { missing: [{ module: 3, labels: ['设计能力'] }] },
    grade: { finalGrade: 0 },
    contacts: [],
  });
  render(h(Page, { active: true }));
  await flush();
  expect(screen.getByRole('button', { name: /补全档案/ })).toBeTruthy();
  expect(screen.getByRole('button', { name: /AI 背调/ })).toBeTruthy();
  expect(screen.queryByRole('button', { name: /^编\s*辑$/ })).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: '更多操作' }));
  expect(await screen.findByRole('menuitem', { name: /编\s*辑/ })).toBeTruthy();
});

it('公海客户只有「认领」', async () => {
  mockAccess = {
    ...BASE_ACCESS,
    'crm:followup:record': true,
    'partner:customer:background': true,
    'partner:customer:edit': true,
  };
  (customerApi.detail as jest.Mock).mockResolvedValue(
    customer({ inPool: true }),
  );
  render(h(Page, { active: true }));
  await flush();
  const primaries = document.querySelectorAll('.ant-btn-primary');
  expect(primaries).toHaveLength(1);
  expect(primaries[0].textContent).toContain('认领');
  expect(screen.queryByRole('button', { name: /记一次跟进/ })).toBeNull();
  expect(screen.queryByRole('button', { name: /AI 背调/ })).toBeNull();
});
