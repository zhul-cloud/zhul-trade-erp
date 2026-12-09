import { fireEvent, render, screen } from '@testing-library/react';
import { App } from 'antd';
import React from 'react';
import { pickedDuplicates, QuotationLines } from './NewPiModal';

jest.mock('@umijs/max', () => ({
  history: { push: jest.fn() },
  Link: () => null,
  request: jest.fn().mockResolvedValue({ data: [] }),
  useAccess: () => ({}),
  useLocation: () => ({ pathname: '/sales/pi', search: '' }),
  useModel: () => ({ initialState: {} }),
}));

const line = (id: number, extra?: object) => ({
  quotationItemId: id,
  model: `M-${id}`,
  quantity: 2,
  unitPrice: 10,
  ...extra,
});

/** UI-139 第 6 批 N7：报价单「全选」只勾可以开的型号，已在其他 PI 中、已成交的要单独手动勾 */
it('全选不勾已在其他 PI 中和已成交的型号', () => {
  const onChange = jest.fn();
  const q = {
    quotationId: 1,
    quotationNo: 'BJ1',
    status: 2,
    statusName: '已发送',
    currencyCode: 'USD',
    totalAmount: 60,
    items: [
      line(1),
      line(2, { inPiNo: 'PI20261118001' }),
      line(3, { won: true }),
    ],
    fees: [],
  };
  render(
    React.createElement(
      App,
      null,
      React.createElement(QuotationLines, {
        q: q as never,
        picked: new Map(),
        onChange,
      }),
    ),
  );
  fireEvent.click(screen.getByRole('checkbox', { name: '全选' }));
  const next = onChange.mock.calls[0][0] as Map<number, number>;
  expect([...next.keys()]).toEqual([1]);
});

/** UI-139 第 7 批 N7：手动勾上已在其他 PI 中的型号，按 PI 号汇总，页脚和确认框用 */
it('按 PI 号汇总勾上的重复型号，没勾的不算', () => {
  const q = {
    items: [
      line(1),
      line(2, { inPiNo: 'PI001' }),
      line(3, { inPiNo: 'PI001' }),
      line(4, { inPiNo: 'PI002' }),
    ],
  };
  const d = pickedDuplicates(
    [q as never],
    new Map([
      [1, 2],
      [2, 2],
      [3, 1],
    ]),
  );
  expect([...d.entries()]).toEqual([['PI001', ['M-2', 'M-3']]]);
  expect(pickedDuplicates([q as never], new Map([[1, 2]])).size).toBe(0);
});
