import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { request } from '@umijs/max';
import { App } from 'antd';
import React from 'react';
import SupplierShipments from '../purchase/shipments';
import SalesReturns from '../sales/returns';
import Returns from './returns';
import Shoots from './shoots';

/**
 * 用户决定 7（2026-12-09，UI-139 第 8 批）：状态下拉每一项的数量都取列表接口随结果返回的 statusCounts，
 * 空状态里「看待入库」「看待处理」的数字也取它
 */
let mockSearch = '';
jest.mock('@umijs/max', () => ({
  history: { push: jest.fn(), replace: jest.fn() },
  Link: ({ children }: { children?: unknown }) => children ?? null,
  request: jest.fn(),
  useAccess: () => ({}),
  useLocation: () => ({ pathname: '/', search: mockSearch }),
  useModel: () => ({ initialState: {} }),
  useSearchParams: () => [new URLSearchParams(mockSearch)],
}));

/** 列表接口返回空列表和给定的各状态数量，其余接口返回空 */
const mockList = (path: string, statusCounts: Record<number, number>) =>
  (request as jest.Mock).mockImplementation((url: string) => {
    if (url === `${path}/page`)
      return Promise.resolve({ data: { total: 0, records: [], statusCounts } });
    if (url.endsWith('/counts'))
      return Promise.resolve({ data: { pending: statusCounts[1] } });
    return Promise.resolve({ data: { total: 0, records: [] } });
  });

/** 打开状态下拉，读出全部选项（第一项固定「全部」） */
const statusOptions = async () => {
  fireEvent.mouseDown(screen.getByRole('combobox', { name: '状态' }));
  await waitFor(() =>
    expect(
      document.querySelectorAll('.ant-select-item-option-content').length,
    ).toBeGreaterThan(1),
  );
  return [...document.querySelectorAll('.ant-select-item-option-content')].map(
    (el) => el.textContent,
  );
};

beforeEach(() => {
  mockSearch = '';
  jest.clearAllMocks();
});

it('销售退货：4 个状态都带数量，空状态「看待入库」的数字也取 statusCounts', async () => {
  mockList('/api/v1/sales/returns', { 1: 3, 2: 2, 3: 7, 4: 1 });
  render(React.createElement(App, null, React.createElement(SalesReturns)));
  expect(
    await screen.findByRole('button', { name: '看待入库 · 2' }),
  ).toBeTruthy();
  expect(await statusOptions()).toEqual([
    '全部',
    '待确认 · 3',
    '待入库 · 2',
    '已入库 · 7',
    '已作废 · 1',
  ]);
});

it('退货入库：4 个状态都带数量，空状态「看待处理」的数字也取 statusCounts', async () => {
  mockList('/api/v1/warehouse/returns', { 1: 4, 2: 2, 3: 6, 4: 1 });
  render(React.createElement(App, null, React.createElement(Returns)));
  expect(
    await screen.findByRole('button', { name: '看待处理 · 2' }),
  ).toBeTruthy();
  expect(await statusOptions()).toEqual([
    '全部',
    '待入库 · 4',
    '待处理 · 2',
    '已处理 · 6',
    '已作废 · 1',
  ]);
});

it('实拍任务：3 个状态都带数量', async () => {
  mockList('/api/v1/warehouse/shoots', { 1: 5, 2: 8, 3: 2 });
  render(React.createElement(App, null, React.createElement(Shoots)));
  await waitFor(() =>
    expect(request).toHaveBeenCalledWith(
      '/api/v1/warehouse/shoots/page',
      expect.anything(),
    ),
  );
  expect(await statusOptions()).toEqual([
    '全部',
    '待拍摄 · 5',
    '已完成 · 8',
    '已跳过 · 2',
  ]);
});

it('到货差异：2 个状态都带数量', async () => {
  mockSearch = '?tab=diffs';
  mockList('/api/v1/purchase/discrepancies', { 1: 3, 2: 9 });
  render(
    React.createElement(App, null, React.createElement(SupplierShipments)),
  );
  await waitFor(() =>
    expect(request).toHaveBeenCalledWith(
      '/api/v1/purchase/discrepancies/page',
      expect.anything(),
    ),
  );
  expect(await statusOptions()).toEqual(['全部', '待处理 · 3', '已处理 · 9']);
});
