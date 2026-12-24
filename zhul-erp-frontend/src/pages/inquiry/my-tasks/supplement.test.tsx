import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import { App } from 'antd';
import React from 'react';
import { myTaskApi } from '../shared/service';
import MyTasksPage from './index';

/** 报价后补充新渠道价（openspec feedback-1224） */
jest.mock('@umijs/max', () => ({
  useAccess: () => ({}),
  useLocation: () => ({ pathname: '/inquiry/my-tasks' }),
  useModel: () => ({ initialState: {} }),
  history: { push: jest.fn() },
  Link: () => null,
  request: jest.fn().mockResolvedValue({ code: 0, data: [] }),
}));
jest.mock('../shared/TaskNameplates', () => ({
  useTaskNameplates: () => ({
    forItem: () => null,
    unmatched: null,
    node: null,
  }),
}));
jest.mock('../shared/service', () => ({
  ...jest.requireActual('../shared/service'),
  myTaskApi: {
    list: jest.fn(),
    donePage: jest.fn().mockResolvedValue({ total: 0, records: [] }),
    salesPending: jest.fn().mockResolvedValue({ total: 0, records: [] }),
    detail: jest.fn(),
    save: jest.fn(),
    supplement: jest.fn().mockResolvedValue(undefined),
    removeSupplement: jest.fn().mockResolvedValue(undefined),
    pasteAiEnabled: jest.fn().mockResolvedValue(false),
  },
}));

const task = {
  id: 1,
  taskCode: 'TASK-A',
  brand: 'Siemens',
  category: 'PLC',
  itemCount: 1,
  filledCount: 1,
  status: 3,
  urgent: false,
  timeout: false,
  editable: false,
};
const quote = (id: number, patch = {}) => ({
  id,
  channel: 1,
  shopName: `店铺${id}`,
  unitPrice: 520,
  taxIncluded: false,
  taxRate: 0,
  itemCondition: 1,
  leadTime: 1,
  status: 2,
  attachments: [],
  ...patch,
});
const item = (patch = {}) => ({
  id: 10,
  model: 'MODEL-A',
  originalModel: 'MODEL-A',
  quantity: 1,
  unit: 'pcs',
  lifecycle: 0,
  searchKeywords: [],
  locked: true,
  supplementAllowed: true,
  quotes: [quote(1, { recommended: true })],
  ...patch,
});
const api = myTaskApi as unknown as Record<string, jest.Mock>;

const open = async (it: object, reviewRequired = false) => {
  api.list.mockResolvedValue([task]);
  api.detail.mockResolvedValue({ task, items: [it], reviewRequired });
  render(React.createElement(App, null, React.createElement(MyTasksPage)));
  await screen.findByText('MODEL-A');
};
const click = (el: Element) =>
  act(async () => {
    fireEvent.click(el);
  });
const dialog = async () => {
  await screen.findByText('补充新渠道 · MODEL-A');
  return within(document.querySelector('.ant-modal') as HTMLElement);
};

beforeEach(() => {
  jest.clearAllMocks();
  window.history.pushState({}, '', '/inquiry/my-tasks?task=1');
});

it('采购：补充一条，默认设为推荐；没填单价不能提交', async () => {
  await open(item());
  await click(screen.getByRole('button', { name: '补充新渠道' }));
  const box = await dialog();
  await click(box.getByRole('button', { name: '提 交' }));
  expect(api.supplement).not.toHaveBeenCalled();
  fireEvent.change(box.getByPlaceholderText('如 18.50'), {
    target: { value: '460' },
  });
  await click(box.getByRole('button', { name: '提 交' }));
  await waitFor(() =>
    expect(api.supplement).toHaveBeenCalledWith(1, 10, [
      expect.objectContaining({
        unitPrice: 460,
        recommended: true,
        attachmentIds: [],
      }),
    ]),
  );
});

it('兼职：不能标推荐，说明要审核', async () => {
  await open(item(), true);
  await click(screen.getByRole('button', { name: '补充新渠道' }));
  const box = await dialog();
  expect(box.getByText(/由采购负责人审核/)).toBeTruthy();
  expect(box.queryByText('推荐报价')).toBeNull();
  expect(box.queryByText('设为推荐')).toBeNull();
});

it('已开 PI：不给入口，写明原因', async () => {
  await open(
    item({
      supplementAllowed: false,
      supplementBlocked: '已开 PI PI20261224001，新谈的价格请在采购订单上修改',
    }),
  );
  expect(screen.queryByRole('button', { name: '补充新渠道' })).toBeNull();
  expect(screen.getByText(/新谈的价格请在采购订单上修改/)).toBeTruthy();
});

it('没被取用的可以删除，已取用的只写报价单编号', async () => {
  await open(
    item({
      quotes: [
        quote(1),
        quote(2, { supplement: true, deletable: true, unitPrice: 460 }),
        quote(3, { supplement: true, usedByQuotationNo: 'FWQT001' }),
      ],
    }),
  );
  expect(screen.getAllByText('报价后补充')).toHaveLength(2);
  expect(screen.getByText('FWQT001 已取用')).toBeTruthy();
  await click(screen.getByRole('button', { name: /删除补充的报价/ }));
  await screen.findAllByText(/删除补充的报价 CNY 460.00/);
  const confirm = document.querySelector('.ant-modal-confirm') as HTMLElement;
  await click(within(confirm).getByRole('button', { name: /删\s*除/ }));
  expect(api.removeSupplement).toHaveBeenCalledWith(1, 10, 2);
});

it('兼职补充被退回：写原因，修改时带出原来的内容', async () => {
  await open(
    item({
      reviewedByName: '王敏',
      quotes: [
        quote(1),
        quote(2, {
          supplement: true,
          status: 1,
          unitPrice: 188,
          reviewNote: '截图看不清',
        }),
      ],
    }),
    true,
  );
  expect(screen.getByText(/补充的报价被退回：截图看不清/)).toBeTruthy();
  expect(screen.queryByRole('button', { name: '补充新渠道' })).toBeNull();
  await click(screen.getByRole('button', { name: /^修\s*改$/ }));
  const box = await dialog();
  expect(box.getByDisplayValue('188.00')).toBeTruthy();
});
