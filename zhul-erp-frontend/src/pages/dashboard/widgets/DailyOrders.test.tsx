import { fireEvent, render, screen } from '@testing-library/react';
import dayjs from 'dayjs';
import React from 'react';
import DailyOrdersWidget from './DailyOrders';

jest.mock('@umijs/max', () => ({ history: { push: jest.fn() } }));

// 接口返回近 30 天与本月的并集（31 号时 31 天），最后一根是今天
const mockLabels = (() => {
  const d = require('dayjs');
  const n = Math.max(30, d().date());
  return Array.from({ length: n }, (_, i) =>
    i === n - 1
      ? '今天'
      : d()
          .subtract(n - 1 - i, 'day')
          .format('MM-DD'),
  );
})();

jest.mock('./WidgetCard', () => ({
  ...jest.requireActual('./WidgetCard'),
  useWidgetData: () => ({
    data: {
      blocks: [
        { type: 'metrics', metrics: [] },
        {
          type: 'bars',
          bars: {
            labels: mockLabels,
            values: mockLabels.map(() => 100),
            format: 'money',
          },
        },
      ],
    },
    reload: jest.fn(),
  }),
}));

/** 12-04 反馈第 12 条：每日下单默认显示本月，可切到近 30 天 */
it('默认本月（1 号到今天），切到近 30 天显示 30 根', () => {
  render(React.createElement(DailyOrdersWidget));
  const n = mockLabels.length;
  const chart = () =>
    screen.getByRole('img', { name: /下单金额/ }).getAttribute('aria-label') ??
    '';
  expect(screen.getByText('本月下单金额')).toBeTruthy();
  expect(chart().startsWith('本月下单金额')).toBe(true);
  // 本月第一天在图里；不到 30 号时，30 天前那天不在
  expect(chart()).toContain(mockLabels[n - dayjs().date()]);
  if (dayjs().date() < 30) {
    expect(chart()).not.toContain(`${mockLabels[n - 30]} `);
  }
  fireEvent.click(screen.getByText('近 30 天'));
  expect(screen.getByText('近 30 天下单金额')).toBeTruthy();
  expect(chart()).toContain(mockLabels[n - 30]);
});
