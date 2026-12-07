import { act, render, screen } from '@testing-library/react';
import { App } from 'antd';
import React from 'react';
import { shipmentApi } from '@/pages/warehouse/service';
import ShipmentDrawer from './ShipmentDrawer';

jest.mock('@umijs/max', () => ({
  history: { push: jest.fn() },
  Link: () => null,
  request: jest.fn().mockResolvedValue({ data: [] }),
  useAccess: () => ({}),
  useLocation: () => ({ pathname: '/purchase/orders/1', search: '' }),
  useModel: () => ({ initialState: {} }),
}));

jest.mock('@/pages/logistics/service', () => ({
  forwarderApi: { list: jest.fn().mockResolvedValue([]) },
}));

jest.mock('@/pages/warehouse/service', () => ({
  ...jest.requireActual('@/pages/warehouse/service'),
  shipmentApi: {
    form: jest.fn(),
    estimate: jest.fn().mockResolvedValue({}),
  },
}));

const line = (poItemId: number, model: string, quantity: number) => ({
  poItemId,
  model,
  orderedQty: quantity,
  shippedQty: 0,
  maxQuantity: quantity,
  quantity,
});

const mount = async (form: object, shipmentId?: number) => {
  (shipmentApi.form as jest.Mock).mockResolvedValue({
    poId: 1,
    attachments: [],
    ...form,
  });
  await act(async () => {
    render(
      React.createElement(
        App,
        null,
        React.createElement(ShipmentDrawer, {
          open: true,
          poId: shipmentId ? undefined : 1,
          shipmentId,
          onClose: jest.fn(),
          onSaved: jest.fn(),
        }),
      ),
    );
  });
};

/** 用户决定 11（UI-139 第 6 批）：像运费的行登记发货时默认不勾选，并提示「像运费」 */
it('新登记：像运费的行默认不勾选并提示，货物行照常勾选', async () => {
  await mount({
    lines: [line(1, '6ES7214-1AG40-0XB0', 30), line(2, 'DHL运费', 1)],
  });
  const goods = screen.getByRole('checkbox', {
    name: '发 6ES7214-1AG40-0XB0',
  }) as HTMLInputElement;
  const fee = screen.getByRole('checkbox', {
    name: '发 DHL运费',
  }) as HTMLInputElement;
  expect(goods.checked).toBe(true);
  expect(fee.checked).toBe(false);
  expect(screen.getByText('像运费，默认不发')).toBeTruthy();
});

it('修改已登记的发货单：按原单勾选，不因像运费改掉', async () => {
  await mount({ lines: [line(2, 'DHL运费', 1)] }, 9);
  const fee = screen.getByRole('checkbox', {
    name: '发 DHL运费',
  }) as HTMLInputElement;
  expect(fee.checked).toBe(true);
});
