import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { App } from 'antd';
import React from 'react';
import { refundRequestApi } from '@/pages/finance/refunds/service';
import { orderApi } from '../service';
import { PlanModal, RefundRequestModal } from './dialogs';
import { afterSalesApi } from './service';

jest.mock('@umijs/max', () => ({
  history: { push: jest.fn() },
  request: jest.fn(),
}));
jest.mock('@/pages/warehouse/components', () => ({
  AttachmentWall: () => null,
}));
jest.mock('@/utils/dict', () => ({
  useDictTexts: () => [
    { code: 'INVESTIGATING', name: '调查中' },
    { code: 'QUALITY', name: '产品质量' },
    { code: 'SHORT', name: '少发' },
  ],
}));
jest.mock('@/pages/finance/refunds/service', () => ({
  ...jest.requireActual('@/pages/finance/refunds/service'),
  refundRequestApi: { refundable: jest.fn(), apply: jest.fn() },
}));
jest.mock('../service', () => ({
  ...jest.requireActual('../service'),
  orderApi: { partialCancelPreview: jest.fn() },
}));
jest.mock('./service', () => ({
  ...jest.requireActual('./service'),
  afterSalesApi: {
    plan: jest.fn(),
    owners: jest.fn(() => Promise.resolve([{ id: 1, name: '林' }])),
  },
}));

const data = {
  id: 7,
  asNo: 'AS20261115001',
  levelCode: 'S3',
  reasonCode: 'INVESTIGATING',
  solutions: ['EXCHANGE'],
  ownerId: 1,
  nextAction: '等供应商检测',
  nextUpdateAt: '2026-11-16 10:00:00',
};

beforeEach(() => jest.clearAllMocks());

/** audit BUS-052：只提交改过的字段，打开时快照里没改的原因、方案、负责人不提交，不覆盖他人刚改的值 */
it('处理信息只提交改动的字段', async () => {
  (afterSalesApi.plan as jest.Mock).mockResolvedValue(data);
  const onDone = jest.fn();
  render(
    React.createElement(
      App,
      null,
      React.createElement(PlanModal, {
        open: true,
        data: data as never,
        onClose: () => undefined,
        onDone,
      }),
    ),
  );
  fireEvent.change(screen.getByLabelText('下一步行动'), {
    target: { value: '寄样品给客户' },
  });
  fireEvent.click(screen.getByRole('button', { name: /保\s*存/ }));
  await waitFor(() => expect(onDone).toHaveBeenCalled());
  expect(afterSalesApi.plan).toHaveBeenCalledWith(7, {
    nextAction: '寄样品给客户',
    nextUpdateAt: '2026-11-16T10:00:00',
  });
});

it('什么都没改时不提交处理信息里的其他字段', async () => {
  (afterSalesApi.plan as jest.Mock).mockResolvedValue(data);
  const onDone = jest.fn();
  render(
    React.createElement(
      App,
      null,
      React.createElement(PlanModal, {
        open: true,
        data: data as never,
        onClose: () => undefined,
        onDone,
      }),
    ),
  );
  fireEvent.click(screen.getByRole('button', { name: /保\s*存/ }));
  await waitFor(() => expect(onDone).toHaveBeenCalled());
  expect(afterSalesApi.plan).toHaveBeenCalledWith(7, {});
});

/** openspec feedback-1223：平台收款默认原路退回；可退信息没加载出来不能提交 */
it('申请退款：加载前不能提交，平台收款默认原路退回，银行汇款不能选', async () => {
  let resolve: (v: unknown) => void = () => undefined;
  (refundRequestApi.refundable as jest.Mock).mockReturnValue(
    new Promise((r) => {
      resolve = r;
    }),
  );
  render(
    React.createElement(
      App,
      null,
      React.createElement(RefundRequestModal, {
        open: true,
        soId: 9,
        onClose: () => undefined,
        onDone: () => undefined,
      }),
    ),
  );
  const ok = screen.getByRole('button', { name: '提交申请' });
  expect((ok as HTMLButtonElement).disabled).toBe(true);
  resolve({
    soId: 9,
    soNo: 'SO1',
    currencyCode: 'USD',
    received: 100,
    refunded: 0,
    pending: 0,
    available: 100,
    refunds: [],
    pendingRequests: [],
    hasPlatformReceipt: true,
  });
  await waitFor(() => expect((ok as HTMLButtonElement).disabled).toBe(false));
  const card = (name: RegExp) =>
    screen.getByRole('button', { name }) as HTMLButtonElement;
  expect(card(/原路退回平台/).getAttribute('aria-pressed')).toBe('true');
  expect(card(/银行汇款/).disabled).toBe(true);
  fireEvent.click(card(/转客户余额/));
  expect(screen.getByText(/先确认平台上没有进行中的退款/)).toBeTruthy();
});

/** openspec feedback-1229：没出库的型号要说明还发不发，金额按取消的型号带出 */
describe('申请退款选不再发货的型号', () => {
  const info = {
    soId: 9,
    soNo: 'SO20261204002',
    currencyCode: 'USD',
    received: 2695.33,
    refunded: 0,
    pending: 0,
    available: 2695.33,
    hasPlatformReceipt: false,
    approvalRequired: false,
    cancellableItems: [
      {
        itemId: 1,
        brand: 'Siemens',
        model: '6AV2128-3KB06-0AX0',
        quantity: 1,
        cancellable: 1,
        unitPrice: 1370,
      },
    ],
  };
  const openModal = async (patch: object = {}) => {
    (refundRequestApi.refundable as jest.Mock).mockResolvedValue({
      ...info,
      ...patch,
    });
    (refundRequestApi.apply as jest.Mock).mockResolvedValue({
      requestNo: 'RA1',
      statusName: '待财务处理',
    });
    render(
      React.createElement(
        App,
        null,
        React.createElement(RefundRequestModal, {
          open: true,
          soId: 9,
          onClose: () => undefined,
          onDone: () => undefined,
        }),
      ),
    );
    await screen.findByText(/最多还能申请/);
  };
  const pick = (reason: string) => {
    fireEvent.mouseDown(screen.getByLabelText('原因'));
    fireEvent.click(
      screen.getByText(reason, { selector: '.ant-select-item-option-content' }),
    );
  };
  const submit = () =>
    fireEvent.click(screen.getByRole('button', { name: '提交申请' }));
  const body = () => (refundRequestApi.apply as jest.Mock).mock.calls[0][0];

  it('少发必须选还发不发；选型号后带出金额并提交', async () => {
    (orderApi.partialCancelPreview as jest.Mock).mockResolvedValue({
      totalBefore: 2695.33,
      totalAfter: 1325.33,
    });
    await openModal();
    expect(screen.queryByText('还没出库的型号')).toBeNull();
    pick('少发');
    submit();
    expect(await screen.findByText('请选择型号还发不发')).toBeTruthy();
    fireEvent.click(screen.getByLabelText('有型号不再发货'));
    fireEvent.change(screen.getByLabelText('6AV2128-3KB06-0AX0 取消数量'), {
      target: { value: '1' },
    });
    await waitFor(() =>
      expect(
        (screen.getByLabelText('申请金额') as HTMLInputElement).value,
      ).toBe('1370.00'),
    );
    submit();
    await waitFor(() => expect(refundRequestApi.apply).toHaveBeenCalled());
    expect(body()).toMatchObject({
      amount: 1370,
      cancelItems: [{ itemId: 1, quantity: 1 }],
    });
  });

  it('金额没算出来时就地提示，不能带着旧金额提交；重试后带出', async () => {
    (orderApi.partialCancelPreview as jest.Mock).mockRejectedValueOnce(
      new Error('网络异常'),
    );
    await openModal();
    pick('少发');
    fireEvent.click(screen.getByLabelText('有型号不再发货'));
    fireEvent.change(screen.getByLabelText('6AV2128-3KB06-0AX0 取消数量'), {
      target: { value: '1' },
    });
    await screen.findByText(/金额没算出来/);
    submit();
    expect(refundRequestApi.apply).not.toHaveBeenCalled();
    (orderApi.partialCancelPreview as jest.Mock).mockResolvedValue({
      totalBefore: 2695.33,
      totalAfter: 1325.33,
    });
    fireEvent.click(screen.getByRole('button', { name: '重试' }));
    await waitFor(() =>
      expect(
        (screen.getByLabelText('申请金额') as HTMLInputElement).value,
      ).toBe('1370.00'),
    );
    expect(screen.queryByText(/金额没算出来/)).toBeNull();
  });

  it('改过的金额不被覆盖', async () => {
    (orderApi.partialCancelPreview as jest.Mock).mockResolvedValue({
      totalBefore: 2695.33,
      totalAfter: 1325.33,
    });
    await openModal();
    fireEvent.change(screen.getByLabelText('申请金额'), {
      target: { value: '1300' },
    });
    pick('少发');
    fireEvent.click(screen.getByLabelText('有型号不再发货'));
    fireEvent.change(screen.getByLabelText('6AV2128-3KB06-0AX0 取消数量'), {
      target: { value: '1' },
    });
    submit();
    await waitFor(() => expect(refundRequestApi.apply).toHaveBeenCalled());
    expect(body().amount).toBe(1300);
  });

  it('只退钱时说明型号照常发货；其他原因默认只退钱', async () => {
    await openModal();
    fireEvent.change(screen.getByLabelText('申请金额'), {
      target: { value: '50' },
    });
    pick('产品质量');
    submit();
    await waitFor(() => expect(refundRequestApi.apply).toHaveBeenCalled());
    expect(body()).toMatchObject({ amount: 50, keepItems: true });
    expect(body().cancelItems).toBeUndefined();
  });

  it('没有权限选型号时写明原因', async () => {
    await openModal({ cancellableItems: [], cancelNote: '没有销售订单权限' });
    pick('少发');
    expect(screen.getByText('没有销售订单权限')).toBeTruthy();
    expect(screen.queryByText('还没出库的型号')).toBeNull();
  });
});
