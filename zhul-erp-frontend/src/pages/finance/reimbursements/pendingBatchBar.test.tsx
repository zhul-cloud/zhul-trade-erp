import { act, fireEvent, render, screen } from '@testing-library/react';
import { request } from '@umijs/max';
import { App } from 'antd';
import React from 'react';
import ReimbursementPage from './index';

jest.mock('@umijs/max', () => ({
  history: { push: jest.fn() },
  Link: ({ children }: { children?: unknown }) => children ?? null,
  request: jest.fn(),
  useAccess: () => ({}),
  useLocation: () => ({ pathname: '/finance/reimbursements', search: '' }),
  useModel: () => ({ initialState: {} }),
}));

const item = (sourceId: number, amount: number, withProof: boolean) => ({
  sourceType: 4,
  sourceId,
  sourceNo: `FE2026112800${sourceId}`,
  occurDate: '2026-11-28',
  description: `样品快递费 ${sourceId}`,
  amount,
  proofOwnerType: 'EXPENSE',
  proofOwnerId: sourceId,
  proofs: withProof ? [{ id: sourceId, fileName: `p${sourceId}.png` }] : [],
  proofUploadable: false,
  mine: true,
  withdrawable: false,
});

/** UI-139 第 5 批：勾选后已选、合计和「提交报销单」在表格上方的批量操作条，不在表格底部 */
it('没勾选时不显示提交，勾选后顶部出现已选、合计与提交；缺截图时置灰写原因', async () => {
  (request as jest.Mock).mockImplementation((url: string) => {
    if (url.endsWith('/reimbursements/pending')) {
      return Promise.resolve({
        data: [item(1, 120.5, true), item(2, 30, false)],
      });
    }
    return Promise.resolve({ data: [] });
  });
  render(
    React.createElement(App, null, React.createElement(ReimbursementPage)),
  );
  expect(await screen.findByText('样品快递费 1')).toBeTruthy();
  expect(screen.queryByRole('toolbar', { name: '批量操作' })).toBeNull();
  const boxes = screen.getAllByRole('checkbox');
  // 第 0 个是表头全选
  await act(async () => {
    fireEvent.click(boxes[1]);
  });
  const bar = screen.getByRole('toolbar', { name: '批量操作' });
  expect(bar.textContent).toContain('提交报销单');
  // 合计在操作行里（表格里也有一份行金额）
  expect(screen.getAllByText('CNY 120.50')).toHaveLength(2);
  expect(
    (screen.getByRole('button', { name: /提交报销单/ }) as HTMLButtonElement)
      .disabled,
  ).toBe(false);
  await act(async () => {
    fireEvent.click(boxes[2]);
  });
  expect(
    (screen.getByRole('button', { name: /提交报销单/ }) as HTMLButtonElement)
      .disabled,
  ).toBe(true);
  expect(screen.getAllByText('1 项还没截图，补传后才能提交')).toHaveLength(1);
  expect(screen.getByText('有项目缺截图')).toBeTruthy();
  await act(async () => {
    fireEvent.click(screen.getByText('取消选择'));
  });
  expect(screen.queryByRole('toolbar', { name: '批量操作' })).toBeNull();
});
