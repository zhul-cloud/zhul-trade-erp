import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { App } from 'antd';
import React from 'react';
import { outboundApi } from '@/pages/logistics/service';
import { getUserOptions } from '@/services/zhul/users';
import EditCourierModal from './EditCourierModal';

jest.mock('@umijs/max', () => ({ request: jest.fn() }));
jest.mock('@/pages/purchase/shipments/ShipmentDrawer', () => ({
  CARRIERS: [{ value: '顺丰' }, { value: '供应商送货' }],
}));
jest.mock('@/services/zhul/users', () => ({
  getUserOptions: jest.fn(() => Promise.resolve([{ id: 2, name: '林' }])),
}));
jest.mock('@/pages/logistics/service', () => ({
  outboundApi: { updateCourier: jest.fn() },
  readBizError: (e: Error) => e,
}));

const courier = {
  id: 5,
  carrier: '顺丰',
  trackingNo: 'SF1428803921',
  sentDate: '2026-12-14',
  freight: 80,
  payerId: 7,
  payerName: '陈志强',
  outboundCount: 1,
  outboundNos: ['OB20261214001'],
};
const onDone = jest.fn();
const open = (patch: object = {}) =>
  render(
    React.createElement(
      App,
      null,
      React.createElement(EditCourierModal, {
        open: true,
        outbound: { id: 9, courier: { ...courier, ...patch } } as never,
        onClose: jest.fn(),
        onDone,
      }),
    ),
  );
const input = (name: string) => screen.getByLabelText(name) as HTMLInputElement;

beforeEach(() => jest.clearAllMocks());

it('带出当前快递，保存改过的内容', async () => {
  (outboundApi.updateCourier as jest.Mock).mockResolvedValue({});
  open();
  await waitFor(() => expect(input('快递单号').value).toBe('SF1428803921'));
  expect(screen.queryByText(/是同一票快递/)).toBeNull();
  // 已停用、不在名单里的垫付人照常显示名字
  expect(screen.getByText('陈志强')).toBeTruthy();
  fireEvent.change(input('快递单号'), { target: { value: 'SF999' } });
  fireEvent.change(input('运费'), { target: { value: '0' } });
  fireEvent.click(screen.getByRole('button', { name: /保\s*存/ }));
  await waitFor(() => expect(onDone).toHaveBeenCalled());
  expect(outboundApi.updateCourier).toHaveBeenCalledWith(9, {
    carrier: '顺丰',
    trackingNo: 'SF999',
    freight: 0,
    payerId: 7,
    sentDate: '2026-12-14',
  });
});

it('没填快递公司、运费时提示，不提交', async () => {
  open();
  await waitFor(() => expect(input('快递公司').value).toBe('顺丰'));
  fireEvent.change(input('快递公司'), { target: { value: '' } });
  fireEvent.change(input('运费'), { target: { value: '' } });
  fireEvent.click(screen.getByRole('button', { name: /保\s*存/ }));
  expect(await screen.findByText('请填写快递公司')).toBeTruthy();
  expect(screen.getByText('请填写运费，没有填 0')).toBeTruthy();
  expect(outboundApi.updateCourier).not.toHaveBeenCalled();
});

it('同一票的出库单列出来；已报销锁运费与垫付人，已结账锁寄出日期', async () => {
  open({
    outboundNos: ['OB20261214001', 'OB20261214002'],
    freightLock:
      '这票快递的运费已在报销单 BX20261220001 里，要改请先撤回报销单',
    dateLock: '2026-11 库存已结账，要改寄出日期请先撤销结账',
  });
  await waitFor(() => expect(input('快递公司').value).toBe('顺丰'));
  expect(
    screen.getByText('OB20261214001、OB20261214002 是同一票快递，会一起更新'),
  ).toBeTruthy();
  expect(input('运费').disabled).toBe(true);
  expect(input('垫付人').disabled).toBe(true);
  expect(input('寄出日期').disabled).toBe(true);
  expect(input('快递单号').disabled).toBe(false);
  expect(screen.getByText(/BX20261220001/)).toBeTruthy();
  expect(screen.getByText(/2026-11 库存已结账/)).toBeTruthy();
});

it('没改动时不能保存；人员名单没取到时提示并可重试；写明寄出日期的上限', async () => {
  (getUserOptions as jest.Mock).mockRejectedValueOnce(new Error('网络异常'));
  open({ maxSentDate: '2026-12-16' });
  await screen.findByText(/人员名单没能加载/);
  expect(
    (screen.getByRole('button', { name: /保\s*存/ }) as HTMLButtonElement)
      .disabled,
  ).toBe(true);
  expect(screen.getByText(/2026-12-16 出运/)).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: '重试' }));
  await waitFor(() =>
    expect(screen.queryByText(/人员名单没能加载/)).toBeNull(),
  );
});
