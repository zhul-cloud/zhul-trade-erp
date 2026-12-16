import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { App } from 'antd';
import React from 'react';
import { brandApi } from '../service';
import { ReviewDrawer } from './index';
import { candidateApi } from './service';

/**
 * spec product/product-candidate「候选审核」：已被订单引用的不能驳回；
 * 改型号后与已建档商品重复时先提示并入，确认后带 confirmMerge 再提交。
 */
jest.mock('@umijs/max', () => ({
  Link: () => null,
  request: jest.fn(),
  useAccess: () => ({ 'product:candidate:review': true }),
}));
jest.mock('../service', () => ({
  ...jest.requireActual('../service'),
  brandApi: {
    options: jest.fn(() => Promise.resolve([{ id: 8, brandName: 'Siemens' }])),
    similar: jest.fn(() => Promise.resolve({ similar: [] })),
  },
  categoryApi: { options: jest.fn(() => Promise.resolve([])) },
  seriesApi: { options: jest.fn(() => Promise.resolve([])) },
  productApi: { search: jest.fn(() => Promise.resolve([])) },
}));
jest.mock('./service', () => ({
  ...jest.requireActual('./service'),
  candidateApi: { detail: jest.fn(), approve: jest.fn() },
}));

const candidate = {
  id: 5,
  brandId: 8,
  brandName: 'Siemens',
  brandText: 'Siemens',
  mpnRaw: '6ES7214-0XBO',
  categoryId: 3,
  categoryName: 'PLC',
  status: 1,
  statusName: '待审核',
  level: 3,
  levelName: '已成交',
  inquiryCount: 1,
  dealCount: 1,
  productId: 900,
  references: { 销售订单: 1 },
  usedByOrders: true,
  createTime: '2026-11-20 10:00:00',
};

const renderDrawer = (onDone = jest.fn()) =>
  render(
    React.createElement(
      App,
      null,
      React.createElement(ReviewDrawer, {
        id: 5,
        canReview: true,
        onClose: () => undefined,
        onDone,
      }),
    ),
  );

beforeEach(() => {
  (candidateApi.detail as jest.Mock).mockReset().mockResolvedValue(candidate);
  (candidateApi.approve as jest.Mock).mockReset();
});

it('已被订单引用：驳回不可用', async () => {
  renderDrawer();
  const reject = await screen.findByRole('button', { name: /驳\s*回/ });
  expect((reject as HTMLButtonElement).disabled).toBe(true);
});

it('改型号后与已建档商品重复：确认并入后带 confirmMerge 再提交', async () => {
  (candidateApi.approve as jest.Mock)
    .mockRejectedValueOnce({
      message: '商品库已有这个型号',
      info: {
        data: {
          errorCode: 'CANDIDATE_WILL_MERGE',
          detail: {
            targetId: 77,
            targetLabel: 'Siemens · 6ES7214-0XB0',
            references: { 销售订单: 1 },
          },
        },
      },
    })
    .mockResolvedValueOnce({});
  const onDone = jest.fn();
  renderDrawer(onDone);
  fireEvent.click(await screen.findByRole('button', { name: /通过建档/ }));
  expect(
    (await screen.findAllByText('商品库已有 Siemens · 6ES7214-0XB0')).length,
  ).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: /^并\s*入$/ }));
  await waitFor(() => expect(onDone).toHaveBeenCalled());
  expect((candidateApi.approve as jest.Mock).mock.calls[1][1]).toMatchObject({
    confirmMerge: true,
  });
});

/** 品牌没认出、后端给了相近的已有品牌（如 Siemen → Siemens）的待审核候选 */
const unresolved = (similarBrandId: number) => ({
  ...candidate,
  brandId: null,
  brandName: null,
  brandText: 'Siemen',
  usedByOrders: false,
  references: {},
  similarBrandId,
  similarBrandName: 'Siemens',
  similarBrandText: '相近：Siemens（拼写接近）',
});

it('相近品牌在可选品牌里：默认设为它的别名并说明', async () => {
  (candidateApi.detail as jest.Mock).mockResolvedValue(unresolved(8));
  (candidateApi.approve as jest.Mock).mockResolvedValue({});
  renderDrawer();
  expect(await screen.findByText(/已默认设为它的别名/)).toBeTruthy();
  fireEvent.click(await screen.findByRole('button', { name: /通过建档/ }));
  await waitFor(() => expect(candidateApi.approve).toHaveBeenCalled());
  expect((candidateApi.approve as jest.Mock).mock.calls[0][1]).toMatchObject({
    brandMode: 'ALIAS',
    brandId: 8,
  });
});

it('相近品牌不在可选品牌里：仍默认新建品牌', async () => {
  (candidateApi.detail as jest.Mock).mockResolvedValue(unresolved(99));
  (candidateApi.approve as jest.Mock).mockResolvedValue({});
  renderDrawer();
  fireEvent.click(await screen.findByRole('button', { name: /通过建档/ }));
  await waitFor(() => expect(candidateApi.approve).toHaveBeenCalled());
  expect((candidateApi.approve as jest.Mock).mock.calls[0][1]).toMatchObject({
    brandMode: 'NEW',
    brandName: 'Siemen',
  });
  expect(screen.queryByText(/已默认/)).toBeNull();
});

it('新建品牌与已有品牌相似：没确认前不能建档，可改为设为它的别名', async () => {
  (candidateApi.detail as jest.Mock).mockResolvedValue(unresolved(99));
  (candidateApi.approve as jest.Mock).mockResolvedValue({});
  (brandApi.similar as jest.Mock).mockResolvedValueOnce({
    similar: [
      {
        id: 8,
        name: 'Siemens',
        reason: '拼写接近',
        productCount: 3,
        status: 1,
      },
    ],
  });
  renderDrawer();
  expect(await screen.findByText('请确认是不是已有品牌')).toBeTruthy();
  const approve = screen.getByRole('button', { name: /通过建档/ });
  expect((approve as HTMLButtonElement).disabled).toBe(true);
  fireEvent.click(screen.getByRole('button', { name: '设为它的别名' }));
  fireEvent.click(screen.getByRole('button', { name: /通过建档/ }));
  await waitFor(() => expect(candidateApi.approve).toHaveBeenCalled());
  expect((candidateApi.approve as jest.Mock).mock.calls[0][1]).toMatchObject({
    brandMode: 'ALIAS',
    brandId: 8,
  });
});
