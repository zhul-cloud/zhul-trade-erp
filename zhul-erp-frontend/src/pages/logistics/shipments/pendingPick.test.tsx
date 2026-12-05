import { act, fireEvent, render, screen } from '@testing-library/react';
import { App } from 'antd';
import React from 'react';
import { logisticsApi } from '../service';
import Shipments from './index';

/** 待出运的货：默认都不勾，由人勾选；合并打包的单整组一起勾（用户 2026-12-02） */
jest.mock('@umijs/max', () => ({
  history: { push: jest.fn() },
  Link: ({ children }: { children: unknown }) => children,
  request: jest.fn(),
  useAccess: () => ({ 'logistics:shipment:edit': true }),
  useLocation: () => ({ pathname: '/logistics/shipments', search: '' }),
  useModel: () => ({ initialState: {} }),
}));
jest.mock('../service', () => ({
  ...jest.requireActual('../service'),
  forwarderApi: { list: jest.fn(() => Promise.resolve([])) },
  logisticsApi: {
    page: jest.fn(() => Promise.resolve({ records: [], total: 0 })),
    pending: jest.fn(),
    create: jest.fn(() => new Promise(() => undefined)),
  },
}));

const ob = (
  id: number,
  obNo: string,
  packMates?: { id: number; obNo: string }[],
) => ({
  id,
  obNo,
  soNo: `SO${id}`,
  boxCount: 1,
  chargeableWeight: 1,
  packMates,
});

it('默认都不勾；单独勾一张就只放这一张，合并打包的同组一起勾', async () => {
  (logisticsApi.pending as jest.Mock).mockResolvedValue([
    {
      customerId: 1,
      customerName: 'Acme',
      forwarderId: 9,
      forwarderName: '货代',
      outbounds: [
        ob(11, 'OB11'),
        ob(12, 'OB12', [{ id: 13, obNo: 'OB13' }]),
        ob(13, 'OB13', [{ id: 12, obNo: 'OB12' }]),
      ],
      directs: [],
    },
  ]);
  render(React.createElement(App, null, React.createElement(Shipments)));
  const create = await screen.findByRole('button', { name: /新建出运单/ });
  expect((create as HTMLButtonElement).disabled).toBe(true);
  for (const no of ['OB11', 'OB12', 'OB13'])
    expect(
      (screen.getByLabelText(`选择 ${no}`) as HTMLInputElement).checked,
    ).toBe(false);

  await act(async () => {
    fireEvent.click(screen.getByLabelText('选择 OB11'));
  });
  await act(async () => {
    fireEvent.click(create);
  });
  expect(
    (logisticsApi.create as jest.Mock).mock.calls[0][0].outboundIds,
  ).toEqual([11]);

  await act(async () => {
    fireEvent.click(screen.getByLabelText('选择 OB12'));
  });
  expect((screen.getByLabelText('选择 OB13') as HTMLInputElement).checked).toBe(
    true,
  );
  expect(screen.getAllByText(/只能一起出运/).length).toBe(2);
});

it('改出运单列表的筛选（状态即查）不清掉待出运面板里的勾选，也不重取面板（UI-139 第 6 批复审）', async () => {
  (logisticsApi.pending as jest.Mock).mockClear();
  (logisticsApi.pending as jest.Mock).mockResolvedValue([
    {
      customerId: 1,
      customerName: 'Acme',
      forwarderId: 9,
      forwarderName: '货代',
      outbounds: [ob(21, 'OB21')],
      directs: [],
    },
  ]);
  render(React.createElement(App, null, React.createElement(Shipments)));
  await screen.findByLabelText('选择 OB21');
  await act(async () => {
    fireEvent.click(screen.getByLabelText('选择 OB21'));
  });
  const pageCalls = (logisticsApi.page as jest.Mock).mock.calls.length;

  await act(async () => {
    fireEvent.mouseDown(screen.getByRole('combobox', { name: '状态' }));
  });
  await act(async () => {
    fireEvent.click(screen.getByTitle('已出运'));
  });

  // 列表按新状态重查了
  const calls = (logisticsApi.page as jest.Mock).mock.calls;
  expect(calls.length).toBeGreaterThan(pageCalls);
  expect(calls[calls.length - 1][0]).toMatchObject({ status: 2 });
  // 面板没重取，勾选还在
  expect(logisticsApi.pending).toHaveBeenCalledTimes(1);
  expect((screen.getByLabelText('选择 OB21') as HTMLInputElement).checked).toBe(
    true,
  );
});
