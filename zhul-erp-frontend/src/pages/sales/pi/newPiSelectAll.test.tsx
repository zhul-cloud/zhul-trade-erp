import { fireEvent, render, screen } from '@testing-library/react';
import { App } from 'antd';
import React from 'react';
import {
  defaultHits,
  hitRange,
  pickedDuplicates,
  QuotationLines,
} from './NewPiModal';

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

/** openspec feedback-1217：整张已成交的报价单可以全选再开 PI，还在其他 PI 里的仍不勾 */
it('已成交的报价单可以全选', () => {
  const onChange = jest.fn();
  const q = {
    quotationId: 1,
    quotationNo: 'BJ1',
    status: 3,
    statusName: '已成交',
    currencyCode: 'USD',
    totalAmount: 60,
    items: [
      line(1, { won: true }),
      line(2, { won: true }),
      line(3, { won: true, inPiNo: 'PI20261118001' }),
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
  expect(screen.queryByText('已成交')).toBeNull();
  fireEvent.click(screen.getByRole('checkbox', { name: '全选' }));
  const next = onChange.mock.calls[0][0] as Map<number, number>;
  expect([...next.keys()]).toEqual([1, 2]);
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

/** feedback-1211：按型号搜到报价单后，命中可开的行默认勾上，同一型号只勾最新发送的那张 */
describe('按型号搜索的默认勾选', () => {
  const q = (id: number, items: object[]) => ({ quotationId: id, items });
  it('只勾命中、未成交、不在其他 PI 中的行；同一型号只勾第一张（最新）', () => {
    const list = [
      q(1, [
        line(11, { model: '6ES7214-1AG40' }),
        line(12, { model: 'E3Z-D61' }),
      ]),
      q(2, [
        line(21, { model: '6es7214-1AG40' }),
        line(22, { model: '6ES7214-X', inPiNo: 'PI1' }),
        line(23, { model: '6ES7214-Y', won: true }),
      ]),
    ];
    const next = defaultHits(list as never, '6ES7214', new Map());
    expect([...next.keys()]).toEqual([11]);
  });

  it('已经勾着的保留，已勾过的型号不重复勾；没有关键词时不动', () => {
    const list = [
      q(2, [line(21, { model: 'A-1' }), line(22, { model: 'A-2' })]),
    ];
    const kept = new Map([[99, 3]]);
    expect([...defaultHits(list as never, 'A-1', kept).keys()]).toEqual([
      99, 21,
    ]);
    const already = new Map([[21, 2]]);
    expect([
      ...defaultHits(
        [q(3, [line(31, { model: 'A-1' })]), ...list] as never,
        'A-1',
        already,
      ).keys(),
    ]).toEqual([21]);
    expect(defaultHits(list as never, undefined, kept)).toEqual(kept);
  });

  it('命中范围不分大小写', () => {
    expect(hitRange('6ES7214-1AG40', 'es72')).toEqual([1, 5]);
    expect(hitRange('E3Z-D61', 'x')).toBeUndefined();
  });

  it('型号里命中的文字高亮', () => {
    render(
      React.createElement(
        App,
        null,
        React.createElement(QuotationLines, {
          q: {
            quotationId: 1,
            quotationNo: 'BJ1',
            currencyCode: 'USD',
            items: [line(1, { model: '6ES7214-1AG40' })],
            fees: [],
          } as never,
          picked: new Map(),
          onChange: jest.fn(),
          keyword: '7214',
        }),
      ),
    );
    expect(screen.getByText('7214').tagName).toBe('MARK');
  });
});
