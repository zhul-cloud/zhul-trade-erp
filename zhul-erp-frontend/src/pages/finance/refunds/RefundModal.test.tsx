import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import { App } from 'antd';
import React from 'react';
import RefundModal from './RefundModal';
import { refundApi, refundRequestApi } from './service';

jest.mock('@umijs/max', () => ({
  request: jest.fn(),
  history: { push: jest.fn() },
}));
jest.mock('./service', () => ({
  ...jest.requireActual('./service'),
  refundApi: { refundable: jest.fn(), create: jest.fn() },
  refundRequestApi: {
    execute: jest.fn(),
    detail: jest.fn(() => Promise.resolve({ items: [] })),
  },
  afterSalesOptions: jest.fn().mockResolvedValue([]),
}));
jest.mock('@/utils/dict', () => ({
  useDictTexts: () => [{ code: 'QUALITY', name: '质量问题' }],
}));
// 凭证墙换成一个按钮：点一下就有一张凭证
jest.mock('@/pages/warehouse/components', () => {
  const { createElement } = jest.requireActual('react');
  return {
    AttachmentWall: ({ onChange }: { onChange: (f: unknown[]) => void }) =>
      createElement(
        'button',
        {
          type: 'button',
          onClick: () => onChange([{ id: 9, fileName: '回单.pdf' }]),
        },
        '加凭证',
      ),
  };
});

// 退款账户选择换成一个按钮：点一下选中账户 7
jest.mock('./RefundAccountSelect', () => {
  const { createElement } = jest.requireActual('react');
  return {
    __esModule: true,
    default: ({
      onChange,
      error,
    }: {
      onChange: (id: number) => void;
      error?: unknown;
    }) =>
      createElement(
        'div',
        null,
        createElement(
          'button',
          { type: 'button', onClick: () => onChange(7) },
          '选退款账户',
        ),
        error,
      ),
  };
});

const refundable = refundApi.refundable as jest.Mock;
const execute = refundRequestApi.execute as jest.Mock;

const info = (
  soId: number,
  soNo: string,
  currencyCode: string,
  rate: number,
) => ({
  soId,
  soNo,
  currencyCode,
  received: 100,
  refunded: 0,
  refundable: 100,
  averageRate: rate,
  creditRate: rate,
  hasPlatformReceipt: false,
});

const request = (id: number, soId: number, currencyCode: string): any => ({
  id,
  requestNo: `RA${id}`,
  soId,
  currencyCode,
  amount: 10,
  reason: 'QUALITY',
  reasonName: '质量问题',
  method: 2,
  methodName: '银行汇款',
  applicantName: '业务员',
});

/** 受控的请求：按测试指定的顺序返回 */
const deferred = <T,>() => {
  let resolve!: (v: T) => void;
  let reject!: (e: unknown) => void;
  const promise = new Promise<T>((ok, fail) => {
    resolve = ok;
    reject = fail;
  });
  return { promise, resolve, reject };
};

const h = React.createElement;
const view = (req: any, open: boolean) =>
  h(
    App,
    null,
    h(RefundModal, {
      soId: req?.soId,
      open,
      request: req,
      onClose: () => {},
      onDone: () => {},
    }),
  );

beforeEach(() => {
  refundable.mockReset();
  execute.mockReset();
});

/** audit UI-054：申请 A 的查询迟到时丢弃，弹窗的币种、换算与提交都属于申请 B */
it('上一张申请的响应迟到，不覆盖当前申请的币种与人民币换算', async () => {
  const a = deferred<unknown>();
  const b = deferred<unknown>();
  refundable.mockReturnValueOnce(a.promise).mockReturnValueOnce(b.promise);
  const A = request(1, 101, 'EUR');
  const B = request(2, 202, 'GBP');
  const r = render(view(A, true));
  r.rerender(view(A, false));
  r.rerender(view(B, true));

  await act(async () => b.resolve(info(202, 'SO-B', 'GBP', 9)));
  await act(async () => a.resolve(info(101, 'SO-A', 'EUR', 7)));

  expect(await screen.findByText(/SO-B/)).toBeTruthy();
  expect(screen.queryByText(/SO-A/)).toBeNull();
  expect(
    (
      screen.getByRole('spinbutton', {
        name: '实际退出人民币',
      }) as HTMLInputElement
    ).value,
  ).toBe('90.00');

  execute.mockResolvedValue({ refundNo: 'TK1' });
  fireEvent.click(screen.getByRole('button', { name: '加凭证' }));
  // 银行汇款必须选退款账户（openspec finance-vouchers-cash）
  fireEvent.click(screen.getByRole('button', { name: /执行并生成退款单/ }));
  expect(await screen.findByText('请选择退款账户')).toBeTruthy();
  expect(execute).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button', { name: '选退款账户' }));
  fireEvent.click(screen.getByRole('button', { name: /执行并生成退款单/ }));
  await waitFor(() => expect(execute).toHaveBeenCalled());
  expect(execute).toHaveBeenCalledWith(
    2,
    expect.objectContaining({
      amount: 10,
      amountCny: 90,
      method: 2,
      bankAccountId: 7,
    }),
  );
});

it('上一张申请的请求迟到失败，不提示错误', async () => {
  const a = deferred<unknown>();
  refundable
    .mockReturnValueOnce(a.promise)
    .mockResolvedValueOnce(info(202, 'SO-B', 'GBP', 9));
  const A = request(1, 101, 'EUR');
  const B = request(2, 202, 'GBP');
  const r = render(view(A, true));
  r.rerender(view(A, false));
  r.rerender(view(B, true));
  expect(await screen.findByText(/SO-B/)).toBeTruthy();
  await act(async () => a.reject(new Error('链接已过期')));
  expect(screen.queryByText('链接已过期')).toBeNull();
});

/** openspec feedback-1223：平台收款可以转客户余额，只有银行汇款不能选 */
it('平台收款的订单默认原路退回，只禁用银行汇款，转余额时提醒先核对平台', async () => {
  refundable.mockResolvedValue({
    ...info(301, 'SO-P', 'USD', 7.1),
    hasPlatformReceipt: true,
  });
  render(
    h(
      App,
      null,
      h(RefundModal, {
        soId: 301,
        open: true,
        onClose: () => {},
        onDone: () => {},
      }),
    ),
  );
  const bank = await screen.findByRole('button', { name: /银行汇款/ });
  await waitFor(() => expect((bank as HTMLButtonElement).disabled).toBe(true));
  expect(bank.textContent).toContain('平台收款的订单不能用');
  expect(
    screen
      .getByRole('button', { name: /原路退回平台/ })
      .getAttribute('aria-pressed'),
  ).toBe('true');
  expect(screen.queryByText(/先确认平台上没有进行中的退款/)).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: /转客户余额/ }));
  expect(screen.getByText(/先确认平台上没有进行中的退款/)).toBeTruthy();
});

it('可退金额没加载出来不能提交，重试后保留已填的内容', async () => {
  refundable
    .mockRejectedValueOnce(new Error('网络超时'))
    .mockResolvedValueOnce(info(302, 'SO-R', 'USD', 7.1));
  render(
    h(
      App,
      null,
      h(RefundModal, {
        soId: 302,
        open: true,
        onClose: () => {},
        onDone: () => {},
      }),
    ),
  );
  expect(await screen.findByText(/可退金额没能加载：网络超时/)).toBeTruthy();
  const ok = screen.getByRole('button', { name: /^退\s?款$/ });
  expect((ok as HTMLButtonElement).disabled).toBe(true);
  const amount = screen.getByRole('spinbutton', { name: '退款金额' });
  fireEvent.change(amount, { target: { value: '20' } });
  fireEvent.click(screen.getByRole('button', { name: /重\s?试/ }));
  await waitFor(() => expect((ok as HTMLButtonElement).disabled).toBe(false));
  expect((amount as HTMLInputElement).value).toContain('20');
  expect(screen.queryByText(/没能加载/)).toBeNull();
});

it('申请银行汇款之后又登记了平台收款：执行时改为原路退回', async () => {
  refundable.mockResolvedValue({
    ...info(303, 'SO-Q', 'USD', 7.1),
    hasPlatformReceipt: true,
  });
  render(view(request(3, 303, 'USD'), true));
  const back = await screen.findByRole('button', { name: /原路退回平台/ });
  await waitFor(() => expect(back.getAttribute('aria-pressed')).toBe('true'));
});

/** openspec feedback-1229：列表执行入口没有明细，打开时取；写明会一起取消的型号 */
it('执行带型号的申请时写明会取消哪些型号', async () => {
  refundable.mockResolvedValue(info(303, 'SO-C', 'USD', 7.1));
  (refundRequestApi.detail as jest.Mock).mockResolvedValueOnce({
    items: [
      { id: 1, lineType: 3, itemName: 'A-1', quantity: 2, amount: 9 },
      { id: 2, lineType: 2, itemName: '补偿', amount: 1 },
    ],
  });
  render(view(request(3, 303, 'USD'), true));
  expect(await screen.findByText('A-1 × 2')).toBeTruthy();
  expect(screen.getByText(/执行后订单会同时取消/)).toBeTruthy();
});

it('型号已取消过（退款单作废后重新执行）：写明这次只退款，按后端给的上限', async () => {
  refundable.mockResolvedValue({
    ...info(304, 'SO4', 'USD', 7),
    refundable: 5,
  });
  (refundRequestApi.detail as jest.Mock).mockResolvedValueOnce({
    amount: 10,
    itemsCancelled: true,
    maxAmount: 10,
    items: [{ id: 1, lineType: 3, itemName: 'A-1', quantity: 2, amount: 10 }],
  });
  render(view(request(4, 304, 'USD'), true));
  expect(await screen.findByText(/这次只退款/)).toBeTruthy();
  expect(screen.queryByText(/执行后订单会同时取消/)).toBeNull();
  expect(screen.getByText('USD 10.00', { selector: 'b' })).toBeTruthy();
  expect(screen.getByLabelText('退款金额').getAttribute('aria-valuemax')).toBe(
    '10',
  );
});

it('型号已取消、多收已处理完：写明不能再退并禁用执行', async () => {
  refundable.mockResolvedValue({
    ...info(305, 'SO5', 'USD', 7),
    refundable: 5,
  });
  (refundRequestApi.detail as jest.Mock).mockResolvedValueOnce({
    amount: 10,
    itemsCancelled: true,
    maxAmount: 0,
    items: [{ id: 1, lineType: 3, itemName: 'A-1', quantity: 2, amount: 10 }],
  });
  render(view(request(5, 305, 'USD'), true));
  expect(await screen.findByText(/请驳回这张申请/)).toBeTruthy();
  expect(
    (
      screen.getByRole('button', {
        name: '执行并生成退款单',
      }) as HTMLButtonElement
    ).disabled,
  ).toBe(true);
});

it('申请详情没加载出来不能执行', async () => {
  refundable.mockResolvedValue(info(305, 'SO5', 'USD', 7));
  (refundRequestApi.detail as jest.Mock).mockRejectedValueOnce(
    new Error('网络异常'),
  );
  render(view(request(5, 305, 'USD'), true));
  await screen.findByText(/没能加载/);
  expect(
    (
      screen.getByRole('button', {
        name: '执行并生成退款单',
      }) as HTMLButtonElement
    ).disabled,
  ).toBe(true);
});
