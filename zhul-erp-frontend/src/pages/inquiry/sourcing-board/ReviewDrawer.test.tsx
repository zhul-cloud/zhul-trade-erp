import { act, fireEvent, render, screen } from '@testing-library/react';
import { App } from 'antd';
import React from 'react';
import { boardApi } from '../shared/service';
import ReviewDrawer from './ReviewDrawer';

/** 报价后补充的回价审核（openspec feedback-1224）：开 PI 后不能通过，只能退回 */
jest.mock('@umijs/max', () => ({
  useAccess: () => ({ 'inquiry:quote:review': true }),
  useModel: () => ({ initialState: {} }),
  history: { push: jest.fn() },
  request: jest.fn().mockResolvedValue({ code: 0, data: [] }),
}));
jest.mock('../shared/service', () => ({
  ...jest.requireActual('../shared/service'),
  boardApi: {
    reviewDetail: jest.fn(),
    approveReview: jest.fn().mockResolvedValue(undefined),
    rejectReview: jest.fn(),
  },
}));

const item = (itemId: number, patch = {}) => ({
  itemId,
  model: `MODEL-${itemId}`,
  originalModel: `MODEL-${itemId}`,
  quantity: 1,
  unit: 'pcs',
  description: '',
  quotedBy: 9,
  quotedByName: '兼职小李',
  supplement: true,
  currentCost: 520,
  quotes: [
    {
      id: itemId * 10,
      channel: 1,
      shopName: '店铺',
      unitPrice: 460,
      itemCondition: 1,
      leadTime: 1,
      status: 3,
      attachments: [],
    },
  ],
  ...patch,
});
const api = boardApi as unknown as Record<string, jest.Mock>;
const click = (el: Element) =>
  act(async () => {
    fireEvent.click(el);
  });

it('已开 PI 的型号默认不勾选，勾上后不能通过、可以退回', async () => {
  api.reviewDetail.mockResolvedValue({
    task: { id: 1, taskCode: 'TASK-A', brand: 'Siemens', category: 'PLC' },
    items: [item(1), item(2, { approveBlocked: '已开 PI PI001，只能退回' })],
    unsubmittedCount: 0,
  });
  render(
    React.createElement(
      App,
      null,
      React.createElement(ReviewDrawer, {
        taskId: 1,
        onClose: jest.fn(),
        onChanged: jest.fn(),
      }),
    ),
  );
  await screen.findByText('MODEL-1');
  expect(screen.getAllByText('报价后补充')).toHaveLength(2);
  expect(screen.getAllByText('当前成本价：CNY 520.00')).toHaveLength(2);
  expect(screen.getByText('已开 PI PI001，只能退回')).toBeTruthy();
  const approve = () =>
    screen.getByRole('button', { name: /通过所选/ }) as HTMLButtonElement;
  expect(approve().disabled).toBe(false);
  expect(approve().textContent).toContain('1');

  const boxes = screen
    .getAllByRole('checkbox')
    .filter((b) => !(b as HTMLInputElement).checked);
  await click(boxes[boxes.length - 1]);
  expect(approve().disabled).toBe(true);
  expect(screen.getByText(/1 个型号不能通过，只能退回/)).toBeTruthy();
  expect(
    (screen.getByRole('button', { name: /退回所选/ }) as HTMLButtonElement)
      .disabled,
  ).toBe(false);
});
