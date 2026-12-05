import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { App } from 'antd';
import React from 'react';
import ExchangeRatePage, { inverseRate, rateDeviation } from './index';
import { exchangeRateApi } from './service';

jest.mock('@umijs/max', () => ({
  history: { push: jest.fn() },
  Link: () => null,
  request: jest.fn(),
  useAccess: () => ({ 'system:exchange-rate:edit': true }),
  useLocation: () => ({ pathname: '/system/exchange-rate', search: '' }),
  useModel: () => ({ initialState: {} }),
}));

jest.mock('./service', () => ({
  exchangeRateApi: {
    list: jest.fn(),
    save: jest.fn(),
    logs: jest.fn().mockResolvedValue([]),
  },
}));

/** 用户决定 14（UI-139 第 6 批）：汇率录入显示反向换算，偏离上一次超过 20% 时再确认一次 */
describe('汇率防错', () => {
  it('反向换算与偏离百分比', () => {
    expect(inverseRate(7.15)?.toFixed(6)).toBe('0.139860');
    expect(inverseRate(0)).toBeUndefined();
    expect(inverseRate(null)).toBeUndefined();
    expect(rateDeviation(9, 7.5)).toBeCloseTo(20, 6);
    expect(rateDeviation(6, 7.5)).toBeCloseTo(-20, 6);
    expect(rateDeviation(9, undefined)).toBeUndefined();
  });

  it('修改汇率：显示反向换算；偏离超过 20% 时确认框警告并改为「仍要修改」', async () => {
    (exchangeRateApi.list as jest.Mock).mockResolvedValue([
      { currencyCode: 'USD', rate: 7.15, sourceName: '手动' },
    ]);
    await act(async () => {
      render(
        React.createElement(App, null, React.createElement(ExchangeRatePage)),
      );
    });
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: /修改/ }));
    });
    const input = screen.getByRole('spinbutton', { name: '汇率' });
    expect(screen.getByText('反向：1 人民币 = 0.139860 USD')).toBeTruthy();
    await act(async () => {
      fireEvent.change(input, { target: { value: '9.5' } });
    });
    expect(
      screen.getByText(/比当前 7\.150000 高 32\.87%，请核对/),
    ).toBeTruthy();
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: /下一步/ }));
    });
    expect(screen.getByText('新汇率比原汇率高 32.87%，超过 20%')).toBeTruthy();
    expect(screen.getByRole('button', { name: '仍要修改' })).toBeTruthy();
  });

  it('偏离不超过 20%：照常「修改」，不警告', async () => {
    (exchangeRateApi.list as jest.Mock).mockResolvedValue([
      { currencyCode: 'USD', rate: 7.15, sourceName: '手动' },
    ]);
    await act(async () => {
      render(
        React.createElement(App, null, React.createElement(ExchangeRatePage)),
      );
    });
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: /修改/ }));
    });
    await act(async () => {
      fireEvent.change(screen.getByRole('spinbutton', { name: '汇率' }), {
        target: { value: '7.2' },
      });
    });
    expect(screen.getByText(/比当前 7\.150000 高 0\.70%$/)).toBeTruthy();
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: /下一步/ }));
    });
    expect(screen.queryByText(/超过 20%/)).toBeNull();
    const dialogs = screen.getAllByRole('dialog');
    expect(
      within(dialogs[dialogs.length - 1]).getByRole('button', {
        name: /^修\s*改$/,
      }),
    ).toBeTruthy();
  });
});
