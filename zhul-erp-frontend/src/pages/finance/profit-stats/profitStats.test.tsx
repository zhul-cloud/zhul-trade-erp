import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import { history } from '@umijs/max';
import { App } from 'antd';
import React from 'react';
import ProfitStatsPage from './index';
import { profitApi } from './service';

/** 利润统计：利润状态筛选与按单号查一单利润（spec finance/profit-stats、finance/order-profit） */
jest.mock('@umijs/max', () => ({
  history: { push: jest.fn() },
  Link: () => null,
  request: jest.fn().mockResolvedValue({ data: [] }),
  useAccess: () => ({}),
  useLocation: () => ({ pathname: '/finance/profit-stats', search: '' }),
  useModel: () => ({ initialState: {} }),
}));
jest.mock('@/utils/businessUnit', () => ({
  ...jest.requireActual('@/utils/businessUnit'),
  useBusinessUnits: () => [{ enabled: false, units: [] }, jest.fn()],
}));
jest.mock('./service', () => ({
  ...jest.requireActual('./service'),
  profitApi: { stats: jest.fn(), orderByNo: jest.fn() },
}));

const open = async () => {
  (profitApi.stats as jest.Mock).mockResolvedValue({
    summary: undefined,
    groups: [],
  });
  render(React.createElement(App, null, React.createElement(ProfitStatsPage)));
  await waitFor(() => expect(profitApi.stats).toHaveBeenCalled());
};

it('利润状态选「暂估」只查暂估的订单', async () => {
  await open();
  const last = () => {
    const calls = (profitApi.stats as jest.Mock).mock.calls;
    return calls[calls.length - 1][0];
  };
  expect(last().finished).toBeUndefined();
  fireEvent.mouseDown(screen.getByRole('combobox', { name: '利润状态' }));
  await act(async () => {
    fireEvent.click(await screen.findByTitle('暂估'));
  });
  await waitFor(() => expect(last().finished).toBe(false));
});

it('输入单号回车打开这一单的利润，找不到时提示原因', async () => {
  await open();
  const input = screen.getByRole('textbox', { name: '销售单号' });
  (profitApi.orderByNo as jest.Mock).mockRejectedValueOnce({
    info: { message: '没有找到这张订单，或你没有权限查看' },
  });
  fireEvent.change(input, { target: { value: 'SO1' } });
  fireEvent.keyDown(input, { key: 'Enter', keyCode: 13 });
  await waitFor(() => expect(profitApi.orderByNo).toHaveBeenCalledWith('SO1'));
  await waitFor(() => expect(input.hasAttribute('disabled')).toBe(false));
  expect(history.push).not.toHaveBeenCalled();

  (profitApi.orderByNo as jest.Mock).mockResolvedValueOnce({ soId: 7 });
  fireEvent.change(input, { target: { value: ' SO7 ' } });
  fireEvent.keyDown(input, { key: 'Enter', keyCode: 13 });
  await waitFor(() =>
    expect(history.push).toHaveBeenCalledWith('/finance/profit-stats/orders/7'),
  );
  expect(profitApi.orderByNo).toHaveBeenLastCalledWith('SO7');
});
