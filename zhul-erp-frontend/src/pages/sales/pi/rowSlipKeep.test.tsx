import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import { App } from 'antd';
import React from 'react';
import { piApi } from '../service';
import PiListPage from './index';

jest.mock('@umijs/max', () => ({
  history: { push: jest.fn(), listen: jest.fn() },
  request: jest.fn(() => Promise.resolve({ data: [] })),
  useAccess: () => ({
    'sales:pi:receipt-slip': true,
    'sales:pi:receipt-confirm': true,
  }),
  useLocation: () => ({ pathname: '/sales/pi', search: '' }),
  useModel: () => ({ initialState: {} }),
  useSearchParams: () => [new URLSearchParams()],
  Link: (p: { children: unknown }) => p.children,
}));
jest.mock('@/services/zhul/users', () => ({
  getUserOptions: jest.fn(() => Promise.resolve([])),
}));
jest.mock('./NewPiModal', () => () => null);
jest.mock('../orders/dialogs', () => ({ ConvertOrderModal: () => null }));
// 水单弹窗用真实组件，只 mock 接口
jest.mock('../service', () => ({
  ...jest.requireActual('../service'),
  piApi: {
    ...jest.requireActual('../service').piApi,
    page: jest.fn(),
    stats: jest.fn(),
    overdue: jest.fn(),
    detail: jest.fn(),
    uploadSlip: jest.fn(),
  },
}));

/** UI-139 第 7 批复审：列表在水单弹窗开着时重新渲染，不能清掉已填的付款金额 */
it('水单弹窗填了金额后列表重新渲染，金额还在', async () => {
  let resolveStats: (v: unknown) => void = () => undefined;
  (piApi.page as jest.Mock).mockResolvedValue({
    total: 1,
    records: [
      {
        id: 1,
        piNo: 'PI202612050001',
        customerName: 'ACME',
        itemCount: 1,
        currencyCode: 'USD',
        totalAmount: 100,
        receiptStatus: 1,
        receiptStatusName: '',
        status: 2,
        statusName: '',
        currentVersionNo: 1,
        revising: false,
        quotationNos: [],
        quotations: [],
      },
    ],
  });
  // 统计晚于弹窗回包，回包时列表重新渲染
  (piApi.stats as jest.Mock).mockReturnValue(
    new Promise((r) => {
      resolveStats = r;
    }),
  );
  (piApi.overdue as jest.Mock).mockResolvedValue({ count: 0 });
  (piApi.detail as jest.Mock).mockResolvedValue({
    id: 1,
    piNo: 'PI202612050001',
    currencyCode: 'USD',
    exchangeRate: 7,
    version: { totalAmount: 100 },
    receivedAmount: 0,
    remainingAmount: 100,
    receipts: [],
    customerId: 1,
  });
  render(React.createElement(App, null, React.createElement(PiListPage)));
  await screen.findByText('PI202612050001');

  await act(async () => {
    fireEvent.click(screen.getByRole('button', { name: '上传水单' }));
  });
  const amount = (await screen.findByLabelText('付款金额')) as HTMLInputElement;
  await waitFor(() => expect(amount.value).toBe('100.00'));
  fireEvent.change(amount, { target: { value: '40' } });
  fireEvent.blur(amount);
  await waitFor(() => expect(amount.value).toBe('40.00'));

  await act(async () => {
    resolveStats({ monthReceivedCny: 0, monthOrderCount: 0 });
  });
  expect((screen.getByLabelText('付款金额') as HTMLInputElement).value).toBe(
    '40.00',
  );
});
