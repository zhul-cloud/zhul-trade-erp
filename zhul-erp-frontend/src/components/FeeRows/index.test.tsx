import { act, fireEvent, render, screen } from '@testing-library/react';
import React from 'react';
import {
  feeAmountsByName,
  feeLabelOf,
  newSalesFeeRow,
  type SalesFeeRow,
  SalesFeeRows,
  salesFeePayload,
  salesFeeRowError,
  toSalesFeeRow,
} from '.';

jest.mock('@umijs/max', () => ({
  request: jest.fn().mockResolvedValue({
    data: [
      {
        itemCode: 'SHIPPING',
        itemName: '运费',
        itemNameEn: 'Shipping Cost',
        status: 1,
      },
      {
        itemCode: 'BANK_CHARGE',
        itemName: '银行手续费',
        itemNameEn: 'Bank Charge',
        status: 1,
      },
      { itemCode: 'OTHER', itemName: '其他', itemNameEn: '', status: 1 },
    ],
  }),
}));

const TYPES = [
  { code: 'SHIPPING', name: '运费', en: 'Shipping Cost', direction: 1 },
  { code: 'OTHER', name: '其他', en: '', direction: 1 },
];

describe('费用行（BUS-114）', () => {
  it('新行默认运费，中文名与对客名称按字典带出', () => {
    const r = newSalesFeeRow(TYPES);
    expect(r).toMatchObject({
      feeCode: 'SHIPPING',
      feeLabel: '运费',
      feeName: 'Shipping Cost',
    });
  });

  it('「其他」没填中文名、普通费用没填对客名称、代收款没填名称时报错', () => {
    const base = newSalesFeeRow(TYPES);
    expect(salesFeeRowError({ ...base, feeCode: 'OTHER', feeLabel: ' ' })).toBe(
      '请填写费用名称',
    );
    expect(salesFeeRowError({ ...base, feeName: '' })).toBe('请填写对客名称');
    expect(
      salesFeeRowError({ ...base, feeType: 2, feeCode: '', feeName: '' }),
    ).toBe('请填写代收款名称');
    expect(salesFeeRowError(base)).toBe('');
  });

  it('保存请求：只有「其他」传中文名，代收款不传类型', () => {
    const base = newSalesFeeRow(TYPES);
    expect(
      salesFeePayload({ ...base, feeName: ' Shipping Cost by DHL ' }),
    ).toEqual({
      feeCode: 'SHIPPING',
      feeLabel: undefined,
      feeName: 'Shipping Cost by DHL',
      feeType: 1,
    });
    expect(
      salesFeePayload({ ...base, feeCode: 'OTHER', feeLabel: ' 包装费 ' }),
    ).toMatchObject({ feeCode: 'OTHER', feeLabel: '包装费' });
    expect(
      salesFeePayload({
        ...base,
        feeType: 2,
        feeCode: '',
        feeName: 'Other Charges',
      }),
    ).toEqual({ feeName: 'Other Charges', feeType: 2 });
  });

  it('详情转编辑行：代收款不带类型，没有类型的历史行按「其他」并保留原名', () => {
    expect(
      toSalesFeeRow({ feeName: 'Other Charges', amount: 50, feeType: 2 }),
    ).toMatchObject({ feeCode: '', feeLabel: '', feeType: 2 });
    expect(toSalesFeeRow({ feeName: 'Packing Fee', amount: 5 })).toMatchObject({
      feeCode: 'OTHER',
      feeLabel: 'Packing Fee',
    });
    expect(feeLabelOf({ feeLabel: '', feeName: 'Other Charges' })).toBe(
      'Other Charges',
    );
  });

  it('选「其他」显示中文名输入框，点过保存后没填就在行下提示', async () => {
    const Harness = () => {
      const [rows, setRows] = React.useState<SalesFeeRow[]>([
        { ...newSalesFeeRow(TYPES), feeCode: 'OTHER', feeLabel: '' },
      ]);
      return (
        <SalesFeeRows
          rows={rows}
          onChange={setRows}
          currency="USD"
          docName=" PI "
          showErrors
        />
      );
    };
    await act(async () => {
      render(<Harness />);
    });
    expect(screen.getByText('请填写费用名称')).toBeTruthy();
    await act(async () => {
      fireEvent.change(screen.getByRole('textbox', { name: '费用中文名' }), {
        target: { value: '包装费' },
      });
    });
    expect(screen.queryByText('请填写费用名称')).toBeNull();
    expect(screen.getByText('印在 PI 上', { exact: false })).toBeTruthy();
  });

  it('版本对比：同类型多行分开，只改对客名称也看得出', () => {
    const m = feeAmountsByName([
      { feeLabel: '运费', feeName: 'Shipping Cost', amount: 10 },
      { feeLabel: '运费', feeName: 'Shipping Cost', amount: 20 },
      { feeLabel: '运费', feeName: 'Freight', amount: 5 },
      { feeLabel: '', feeName: 'Other Charges', amount: 50 },
    ]);
    expect([...m.entries()]).toEqual([
      ['运费（Shipping Cost）', 10],
      ['运费（Shipping Cost） #2', 20],
      ['运费（Freight）', 5],
      ['Other Charges', 50],
    ]);
  });
});
