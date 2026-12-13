import { act, fireEvent, render, screen } from '@testing-library/react';
import { App } from 'antd';
import dayjs from 'dayjs';
import React from 'react';
import { bankOptionsApi, piApi } from '../service';
import { ConfirmReceiptModal } from './dialogs';

jest.mock('@umijs/max', () => ({
  history: { push: jest.fn() },
  Link: () => null,
  request: jest.fn().mockResolvedValue({ data: [] }),
  useAccess: () => ({}),
  useLocation: () => ({ pathname: '/sales/pi/1', search: '' }),
  useModel: () => ({ initialState: {} }),
}));

jest.mock('@/utils/businessUnit', () => ({
  ...jest.requireActual('@/utils/businessUnit'),
  useBusinessUnits: () => [{ enabled: false, units: [] }, () => undefined],
}));

jest.mock('../service', () => ({
  ...jest.requireActual('../service'),
  piApi: { receiptSettings: jest.fn() },
  bankOptionsApi: { options: jest.fn() },
}));

// 只给登记到账用到的字段
const owner = (confirmReceipt: unknown, extra?: object) =>
  ({
    no: 'PI20261118001',
    currencyCode: 'USD',
    exchangeRate: 7.15,
    totalAmount: 532,
    receivedAmount: 0,
    remainingAmount: 532,
    receipts: [
      {
        id: 7,
        kind: 1,
        status: 1,
        matched: false,
        amount: 532,
        receiptDate: '2026-11-18',
        paymentMethod: 'TT',
      },
    ],
    confirmReceipt,
    ...extra,
  }) as never;

const renderModal = async (
  confirmReceipt: unknown,
  extra?: { owner?: object; review?: boolean; banks?: object[] },
) => {
  (piApi.receiptSettings as jest.Mock).mockResolvedValue({ feeTolerance: 50 });
  (bankOptionsApi.options as jest.Mock).mockResolvedValue([
    {
      id: 3,
      bankName: 'Test Bank (USD)',
      accountNoMasked: '****0001',
      accountType: 1,
      currencyCode: 'USD',
      isDefault: true,
    },
    ...(extra?.banks ?? []),
  ]);
  await act(async () => {
    render(
      React.createElement(
        App,
        null,
        React.createElement(ConfirmReceiptModal, {
          owner: owner(confirmReceipt, extra?.owner),
          open: true,
          review: extra?.review,
          onClose: () => undefined,
          onDone: () => undefined,
        }),
      ),
    );
  });
};

/** ui-redesign 6.3：登记到账只改样式，提交的内容不变 */
it('默认带出待确认水单，结清时提交金额、日期、账户、水单与付款方式', async () => {
  const confirm = jest.fn().mockResolvedValue({ receiptStatusName: '已到账' });
  await renderModal(confirm);
  expect(screen.getByText('本次到账后结清')).toBeTruthy();
  await act(async () => {
    fireEvent.click(screen.getByRole('button', { name: /登\s*记/ }));
  });
  expect(confirm).toHaveBeenCalledWith({
    amount: 532,
    receiptDate: dayjs().format('YYYY-MM-DD'),
    bankAccountId: 3,
    slipId: 7,
    feeAmount: undefined,
    paymentMethod: 'TT',
    note: undefined,
  });
});

/** feedback-1211：差额在上限内时一键把差额填为手续费，随提交带上手续费金额 */
it('差额在上限内可一键填为手续费，结清并随提交带上', async () => {
  const confirm = jest.fn().mockResolvedValue({ receiptStatusName: '已到账' });
  await renderModal(confirm);
  await act(async () => {
    fireEvent.change(screen.getByRole('spinbutton', { name: '到账金额' }), {
      target: { value: '500' },
    });
  });
  expect(screen.getByText(/本次到账后还差 USD 32\.00/)).toBeTruthy();
  await act(async () => {
    fireEvent.click(
      screen.getByRole('button', { name: /差额 USD 32\.00 填为手续费/ }),
    );
  });
  expect(screen.getByText('本次到账后结清')).toBeTruthy();
  await act(async () => {
    fireEvent.click(screen.getByRole('button', { name: /登\s*记/ }));
  });
  expect(confirm).toHaveBeenCalledWith(
    expect.objectContaining({ amount: 500, feeAmount: 32 }),
  );
});

/** 多收：先弹确认，确认后才提交（help-texts：确认框原样保留） */
it('多收时先确认，确认后再提交', async () => {
  const confirm = jest.fn().mockResolvedValue({ receiptStatusName: '已到账' });
  await renderModal(confirm);
  await act(async () => {
    fireEvent.change(screen.getByRole('spinbutton', { name: '到账金额' }), {
      target: { value: '600' },
    });
  });
  expect(screen.getByText(/多收 USD 68\.00，将记为预收/)).toBeTruthy();
  await act(async () => {
    fireEvent.click(screen.getByRole('button', { name: /登\s*记/ }));
  });
  expect(confirm).not.toHaveBeenCalled();
  // 弹出了确认框
  expect(screen.getByRole('button', { name: '继续登记' })).toBeTruthy();
  await act(async () => {
    fireEvent.click(screen.getByRole('button', { name: '继续登记' }));
  });
  expect(confirm).toHaveBeenCalledWith(
    expect.objectContaining({ amount: 600 }),
  );
});

it('没有到账金额时点登记在字段下方报错、不提交；手续费超过上限时就地报错、不提交', async () => {
  const confirm = jest.fn();
  await renderModal(confirm);
  await act(async () => {
    fireEvent.change(screen.getByRole('spinbutton', { name: '到账金额' }), {
      target: { value: '400' },
    });
  });
  expect(screen.queryByRole('button', { name: /填为手续费/ })).toBeNull();
  await act(async () => {
    fireEvent.change(screen.getByRole('spinbutton', { name: '手续费' }), {
      target: { value: '60' },
    });
  });
  expect(
    screen.getByText('手续费不能超过 USD 50.00（系统设置的上限）'),
  ).toBeTruthy();
  await act(async () => {
    fireEvent.click(screen.getByRole('button', { name: /登\s*记/ }));
  });
  expect(confirm).not.toHaveBeenCalled();
  await act(async () => {
    fireEvent.change(screen.getByRole('spinbutton', { name: '手续费' }), {
      target: { value: '' },
    });
  });
  await act(async () => {
    fireEvent.change(screen.getByRole('spinbutton', { name: '到账金额' }), {
      target: { value: '' },
    });
  });
  await act(async () => {
    fireEvent.click(screen.getByRole('button', { name: /登\s*记/ }));
  });
  expect(screen.getByText('请填写到账金额')).toBeTruthy();
  expect(confirm).not.toHaveBeenCalled();
});

/** UI-139 第 5 批：剩余已是 0 还挂着水单，从「核对水单」打开时同名，并提醒可能重复上传 */
it('已收齐还有待确认水单：标题为核对水单，提醒可能重复', async () => {
  await renderModal(jest.fn(), {
    owner: { receivedAmount: 532, remainingAmount: 0 },
    review: true,
  });
  expect(screen.getByText('核对水单')).toBeTruthy();
  expect(screen.getByText('已收齐，待确认水单可能是重复上传')).toBeTruthy();
  expect(screen.getByText(/PI20261118001 的收款记录里删除/)).toBeTruthy();
});

/** 用户决定 12（UI-139 第 6 批）：疑似重复水单不预填金额，主按钮是「关闭」，「仍要登记」降为次按钮 */
it('已收齐还有待确认水单：不预填金额，主按钮关闭，仍要登记是次按钮', async () => {
  const confirm = jest.fn();
  const onClose = jest.fn();
  (piApi.receiptSettings as jest.Mock).mockResolvedValue({ feeTolerance: 50 });
  (bankOptionsApi.options as jest.Mock).mockResolvedValue([]);
  await act(async () => {
    render(
      React.createElement(
        App,
        null,
        React.createElement(ConfirmReceiptModal, {
          owner: owner(confirm, { receivedAmount: 532, remainingAmount: 0 }),
          open: true,
          review: true,
          onClose,
          onDone: jest.fn(),
        }),
      ),
    );
  });
  const input = screen.getByRole('spinbutton', {
    name: '到账金额',
  }) as HTMLInputElement;
  expect(input.value).toBe('');
  const close = screen.getByRole('button', { name: /关\s*闭/ });
  expect(close.className).toContain('ant-btn-primary');
  const still = screen.getByRole('button', { name: '仍要登记' });
  expect(still.className).not.toContain('ant-btn-primary');
  expect(screen.queryByRole('button', { name: /^登\s*记$/ })).toBeNull();
  await act(async () => {
    fireEvent.click(close);
  });
  expect(onClose).toHaveBeenCalled();
  expect(confirm).not.toHaveBeenCalled();
});

it('没收齐时不提醒重复', async () => {
  await renderModal(jest.fn());
  expect(screen.getByText('登记到账')).toBeTruthy();
  expect(screen.queryByText('已收齐，待确认水单可能是重复上传')).toBeNull();
});

/** 复审（UI-139 第 6 批）：弹窗开着时 PI 被重新拉取，已填的金额不被重置 */
it('打开期间 PI 重新拉取时不重置已填的金额', async () => {
  (piApi.receiptSettings as jest.Mock).mockResolvedValue({ feeTolerance: 50 });
  (bankOptionsApi.options as jest.Mock).mockResolvedValue([]);
  const modal = (extra?: object) =>
    React.createElement(
      App,
      null,
      React.createElement(ConfirmReceiptModal, {
        owner: owner(jest.fn(), extra),
        open: true,
        onClose: () => undefined,
        onDone: () => undefined,
      }),
    );
  const view = render(modal());
  await act(async () => {});
  await act(async () => {
    fireEvent.change(screen.getByRole('spinbutton', { name: '到账金额' }), {
      target: { value: '500' },
    });
  });
  await act(async () => {
    view.rerender(modal({ receivedAmount: 100, remainingAmount: 432 }));
  });
  const input = screen.getByRole('spinbutton', {
    name: '到账金额',
  }) as HTMLInputElement;
  expect(input.value).toBe('500.00');
});

/** BUS-124：支付宝、微信付的都是人民币，水单没填客户实付人民币也默认选人民币支付宝账户 */
it('支付宝水单默认选人民币支付宝账户、按人民币收款填写', async () => {
  const confirm = jest.fn();
  await renderModal(confirm, {
    owner: {
      receipts: [
        {
          id: 7,
          kind: 1,
          status: 1,
          matched: false,
          amount: 532,
          receiptDate: '2026-11-18',
          paymentMethod: 'ALIPAY',
        },
      ],
    },
    banks: [
      {
        id: 5,
        bankName: '支付宝',
        accountNoMasked: '****0005',
        accountType: 2,
        payChannel: 2,
        currencyCode: 'CNY',
      },
    ],
  });
  expect(screen.getByRole('spinbutton', { name: '实收人民币' })).toBeTruthy();
  expect(screen.getByRole('spinbutton', { name: '抵扣金额' })).toBeTruthy();
});
