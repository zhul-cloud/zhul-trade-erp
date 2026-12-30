import type { BankOption } from '@/pages/sales/service';
import type { Attachment } from '@/pages/warehouse/service';
import {
  initRows,
  payGroups,
  type Row,
  registeredOf,
  rowErrors,
  sum,
  toBody,
  withDefaultAccount,
} from './logic';
import { type MonthlyExpense, PAY_MODE } from './service';

const data: MonthlyExpense = {
  month: '2026-12',
  sourceMonth: '2026-11',
  occurDate: '2026-12-31',
  canPay: true,
  categories: [
    { code: 'RENT', name: '房租' },
    { code: 'PLATFORM', name: '平台费' },
  ],
  rows: [
    {
      category: 'RENT',
      name: '12月份房租',
      payeeType: 4,
      payeeName: '示例房东',
      lastAmount: 1000.1,
      payMode: PAY_MODE.LATER,
    },
    { category: 'PLATFORM', payMode: PAY_MODE.LATER },
  ],
  registered: [],
  otherCount: 0,
  otherAmount: 0,
  amortized: [],
};
const row = (p: Partial<Row>): Row => ({
  key: 1,
  category: 'RENT',
  name: '房租',
  payeeType: 4,
  payeeName: '示例房东',
  payMode: PAY_MODE.AUTO,
  bankAccountId: 1,
  amount: 100,
  checked: true,
  ...p,
});

it('带出的行：没有上月费用、本月已登记的默认不勾选', () => {
  expect(initRows(data).map((r) => r.checked)).toEqual([true, false]);
  const registered = [
    {
      id: 9,
      expenseNo: 'FE009',
      category: 'RENT',
      payeeType: 4,
      payeeName: '示例房东',
      amount: 1000.1,
    },
  ];
  expect(initRows({ ...data, registered })[0].checked).toBe(false);
  // 事业部不同不算重复
  expect(
    initRows({
      ...data,
      registered: [{ ...registered[0], businessUnitId: 7 }],
    })[0].checked,
  ).toBe(true);
});

it('空行按类别显示本月已登记的单据，填了收款方后按收款方核对', () => {
  const list = [
    {
      id: 9,
      expenseNo: 'FE009',
      category: 'PLATFORM',
      payeeType: 4,
      payeeName: '示例平台',
      amount: 1,
    },
  ];
  const empty = row({ category: 'PLATFORM', payeeName: undefined });
  expect(registeredOf(empty, list)).toHaveLength(1);
  expect(registeredOf({ ...empty, payeeName: '另一家' }, list)).toEqual([]);
});

it('合计按分相加，没有浮点误差', () => {
  expect(sum([{ amount: 0.1 }, { amount: 0.2 }, { amount: null }])).toBe(0.3);
});

it('同一收款方、同一账户合成一笔付款，截图挂在这组第一行', () => {
  const rows = [
    row({ key: 1 }),
    row({ key: 2, amount: 50.5 }),
    row({ key: 3, bankAccountId: 2 }),
    row({ key: 4, payMode: PAY_MODE.PREPAID }),
  ];
  const groups = payGroups(rows);
  expect(groups.map((g) => g.amount)).toEqual([150.5, 100]);
  const body = toBody(data, rows, '2026-12-30', {
    [groups[0].key]: [{ id: 88 } as Attachment],
  });
  expect(body.rows.map((r) => r.attachmentIds)).toEqual([
    [88],
    undefined,
    undefined,
    undefined,
  ]);
  // 之前已付不带付款账户
  expect(body.rows[3].bankAccountId).toBeUndefined();
});

it('勾选的行缺内容时逐项提示，没勾选的不检查', () => {
  const empty = row({
    name: '',
    payeeName: '',
    amount: 0,
    bankAccountId: undefined,
  });
  expect(Object.keys(rowErrors(empty))).toEqual(['info', 'amount', 'account']);
  expect(rowErrors({ ...empty, checked: false })).toEqual({});
  expect(
    rowErrors(row({ payMode: PAY_MODE.PREPAID, bankAccountId: undefined })),
  ).toEqual({});
});

it('自动付款没有账户时带出「私对私 · 银行卡」的默认账户，已有账户不变', () => {
  const card = (id: number, businessUnitIds: number[]) =>
    ({
      id,
      accountType: 2,
      payChannel: 1,
      enabled: 1,
      canPay: true,
      currencyCode: 'CNY',
      businessUnitIds,
      payScenarios: ['PRIV_BANK'],
    }) as unknown as BankOption;
  const list = [card(7, []), card(8, [3])];
  const empty = row({ bankAccountId: undefined });
  expect(withDefaultAccount(empty, list).bankAccountId).toBe(7);
  expect(
    withDefaultAccount({ ...empty, businessUnitId: 3 }, list).bankAccountId,
  ).toBe(8);
  expect(withDefaultAccount(row({}), list).bankAccountId).toBe(1);
  expect(
    withDefaultAccount({ ...empty, payMode: PAY_MODE.LATER }, list)
      .bankAccountId,
  ).toBeUndefined();
});
