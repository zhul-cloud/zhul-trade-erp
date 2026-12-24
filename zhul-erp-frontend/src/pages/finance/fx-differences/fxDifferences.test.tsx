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
import { bankOptionsApi } from '@/pages/sales/service';
import FxSettlementPage from '../fx-settlements';
import { differenceApi, fxApi } from '../fx-settlements/service';
import DifferencesTab from './DifferencesTab';
import FxDifferenceDetail from './detail';
import { deviationText, deviationTitle } from './parts';

jest.mock('@umijs/max', () => ({
  Link: ({ to, children }: { to: string; children: unknown }) =>
    jest.requireActual('react').createElement('a', { href: to }, children),
  history: { push: jest.fn() },
  request: jest.fn(),
  useAccess: () => ({ 'finance:fx:confirm': true, 'finance:fx:settle': true }),
  useLocation: () => ({ pathname: '/finance/fx-settlements', search: '' }),
  useModel: () => ({ initialState: {} }),
  useParams: () => ({ id: '1' }),
  useSearchParams: () => [new URLSearchParams('')],
}));
jest.mock('@/utils/businessUnit', () => ({
  ...jest.requireActual('@/utils/businessUnit'),
  useBusinessUnits: () => [{ enabled: false, units: [] }, jest.fn()],
}));
jest.mock('@/pages/finance/fund-balances/service', () => ({
  fundApi: { balances: jest.fn(() => Promise.resolve({ accounts: [] })) },
}));
jest.mock('@/pages/sales/service', () => ({
  ...jest.requireActual('@/pages/sales/service'),
  bankOptionsApi: { options: jest.fn() },
}));
jest.mock('../fx-settlements/service', () => ({
  ...jest.requireActual('../fx-settlements/service'),
  fxApi: {
    page: jest.fn(),
    pending: jest.fn(),
    preview: jest.fn(),
    create: jest.fn(),
  },
  differenceApi: {
    page: jest.fn(),
    pendingCount: jest.fn(),
    detail: jest.fn(),
    confirm: jest.fn(),
    confirmBatch: jest.fn(),
  },
}));

const BANKS = [
  {
    id: 1,
    enabled: true,
    currencyCodes: ['USD'],
    currencyCode: 'USD',
    canReceive: true,
    bankName: '美元户',
  },
  {
    id: 2,
    enabled: true,
    currencyCodes: ['CNY'],
    currencyCode: 'CNY',
    canReceive: true,
    bankName: '人民币户',
  },
];

const row = (o: Record<string, unknown>) => ({
  id: 1,
  differenceNo: 'HD20261223001',
  differenceDate: '2026-12-16',
  settlementId: 11,
  settleNo: 'JH20261223001',
  currencyCode: 'USD',
  amount: 8400,
  bookRate: 6.6673,
  settleRate: 6.698,
  bookCny: 56005.32,
  actualCny: 56263.2,
  gainCny: 257.88,
  rateDiffCny: 257.88,
  feeCny: 0,
  deviation: 0.46,
  overLimit: false,
  status: 1,
  statusName: '待确认',
  ...o,
});
const OVER = row({
  id: 2,
  differenceNo: 'HD20261223005',
  settleNo: 'JH20261223005',
  bookCny: 14526.64,
  actualCny: 11186.56,
  gainCny: -3340.08,
  rateDiffCny: -3340.08,
  deviation: -22.99,
  overLimit: true,
});
const mount = (c: never, props = {}) =>
  render(React.createElement(App, null, React.createElement(c, props)));

beforeEach(() => {
  jest.clearAllMocks();
  (differenceApi.page as jest.Mock).mockResolvedValue({
    total: 2,
    records: [row({}), OVER],
    statusCounts: { 1: 2 },
  });
  (differenceApi.pendingCount as jest.Mock).mockResolvedValue(2);
  (differenceApi.confirm as jest.Mock).mockResolvedValue({});
  (differenceApi.confirmBatch as jest.Mock).mockResolvedValue(1);
  (fxApi.page as jest.Mock).mockResolvedValue({ total: 0, records: [] });
  (fxApi.create as jest.Mock).mockResolvedValue({ settleNo: 'JH1' });
});

it('偏离的写法', () => {
  expect(deviationText(0.46)).toBe('+0.46%');
  expect(deviationText(-22.99)).toBe('-22.99%');
  expect(deviationTitle(-22.99)).toBe('结汇汇率比账面低 22.99%');
});

it('列表：偏离过大的不能勾选，其他的可以批量确认', async () => {
  const onChanged = jest.fn();
  mount(DifferencesTab as never, { onChanged });
  const over = await screen.findByRole('checkbox', {
    name: '选择 HD20261223005',
  });
  expect((over as HTMLInputElement).disabled).toBe(true);
  fireEvent.click(screen.getByRole('checkbox', { name: '选择 HD20261223001' }));
  fireEvent.click(screen.getByRole('button', { name: '确认 1 张' }));
  const dialog = await screen.findByRole('dialog');
  fireEvent.click(within(dialog).getByRole('button', { name: '确认 1 张' }));
  await waitFor(() =>
    expect(differenceApi.confirmBatch).toHaveBeenCalledWith([1]),
  );
  await waitFor(() => expect(onChanged).toHaveBeenCalled());
});

it('详情：偏离过大不填原因不能确认', async () => {
  (differenceApi.detail as jest.Mock).mockResolvedValue({
    ...OVER,
    items: [],
    files: [],
    related: [],
    logs: [],
    editable: false,
  });
  mount(FxDifferenceDetail as never);
  expect(
    await screen.findByText('结汇汇率比账面低 22.99%，先核对银行水单'),
  ).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: /确\s?认/ }));
  const dialog = await screen.findByRole('dialog');
  const ok = within(dialog).getByRole('button', {
    name: /^确\s?认$/,
  });
  fireEvent.click(ok);
  expect(
    await within(dialog).findByText('汇率偏离过大，请填写原因'),
  ).toBeTruthy();
  expect(differenceApi.confirm).not.toHaveBeenCalled();
  fireEvent.change(within(dialog).getByRole('textbox'), {
    target: { value: '已核对水单' },
  });
  fireEvent.click(ok);
  await waitFor(() =>
    expect(differenceApi.confirm).toHaveBeenCalledWith(2, '已核对水单'),
  );
});

it('登记结汇：预览取不到时，保存被拦后也能勾选核对再保存', async () => {
  (fxApi.pending as jest.Mock).mockResolvedValue([
    { currencyCode: 'USD', balance: 5000, bookCny: 33336.5, receipts: [] },
  ]);
  (bankOptionsApi.options as jest.Mock).mockResolvedValue(BANKS);
  (fxApi.preview as jest.Mock).mockRejectedValue(new Error('断网'));
  (fxApi.create as jest.Mock)
    .mockRejectedValueOnce({
      info: { data: { errorCode: 'FX_DEVIATION' } },
      response: { data: { message: '结汇汇率与账面平均汇率偏离 -22.99%' } },
    })
    .mockResolvedValueOnce({ settleNo: 'JH1' });
  mount(FxSettlementPage as never);
  await waitFor(() => expect(fxApi.pending).toHaveBeenCalled());
  await act(async () => {
    fireEvent.click(screen.getByRole('button', { name: /登记结汇单/ }));
  });
  const dialog = await screen.findByRole('dialog');
  for (const [name, value] of [
    ['结汇金额', '2178.79'],
    ['结汇汇率', '5.134299'],
  ]) {
    const input = within(dialog).getByLabelText(name);
    fireEvent.change(input, { target: { value } });
    fireEvent.blur(input);
  }
  const ok = within(dialog).getByRole('button', {
    name: /结\s?汇$/,
  }) as HTMLButtonElement;
  await waitFor(() => expect(fxApi.preview).toHaveBeenCalled());
  await waitFor(() => expect(ok.disabled).toBe(false));
  fireEvent.click(ok);
  const check = await within(dialog).findByRole('checkbox', {
    name: /已核对银行水单/,
  });
  expect(ok.disabled).toBe(true);
  fireEvent.click(check);
  await waitFor(() => expect(ok.disabled).toBe(false));
  fireEvent.click(ok);
  await waitFor(() =>
    expect(fxApi.create).toHaveBeenLastCalledWith(
      expect.objectContaining({ slipVerified: true }),
    ),
  );
});

it('登记结汇：偏离过大时不勾选「已核对银行水单」不能保存，改了数字要重新勾选', async () => {
  (fxApi.pending as jest.Mock).mockResolvedValue([
    { currencyCode: 'USD', balance: 5000, bookCny: 33336.5, receipts: [] },
  ]);
  (bankOptionsApi.options as jest.Mock).mockResolvedValue(BANKS);
  (fxApi.preview as jest.Mock).mockResolvedValue({
    receiptCount: 3,
    settleRate: 5.134299,
    bookRate: 6.6673,
    bookCny: 14526.64,
    gainCny: -3340.08,
    feeCny: 0,
    deviation: -22.99,
    overLimit: true,
    limit: 2,
  });
  mount(FxSettlementPage as never);
  await waitFor(() => expect(fxApi.pending).toHaveBeenCalled());
  await act(async () => {
    fireEvent.click(screen.getByRole('button', { name: /登记结汇单/ }));
  });
  const dialog = await screen.findByRole('dialog');
  const fill = (name: string, value: string) => {
    const input = within(dialog).getByLabelText(name);
    fireEvent.change(input, { target: { value } });
    fireEvent.blur(input);
  };
  fill('结汇金额', '2178.79');
  fill('结汇汇率', '5.134299');
  expect(
    await within(dialog).findByText('结汇汇率比账面低 22.99%'),
  ).toBeTruthy();
  const ok = within(dialog).getByRole('button', { name: /结\s?汇$/ });
  expect((ok as HTMLButtonElement).disabled).toBe(true);
  const check = () =>
    within(dialog).getByRole('checkbox', { name: /已核对银行水单/ });
  fireEvent.click(check());
  expect((ok as HTMLButtonElement).disabled).toBe(false);

  // 改数字：重新预览，之前的勾选作废
  fill('结汇金额', '2000');
  expect((ok as HTMLButtonElement).disabled).toBe(true);
  await waitFor(() => expect(fxApi.preview).toHaveBeenCalledTimes(2));
  await waitFor(() =>
    expect((check() as HTMLInputElement).checked).toBe(false),
  );
});
