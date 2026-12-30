import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import { App } from 'antd';
import React from 'react';

/** openspec payroll：工资表详情的按钮跟状态、权限走，发放只算选中的人 */
const mockCalls: { url: string; method?: string; data?: unknown }[] = [];
let mockSheet: Record<string, unknown>;
let mockCommission: Record<string, unknown>;
let mockUnpaid: unknown[] | undefined;
const mockAccess: Record<string, boolean> = {};

jest.mock('@umijs/max', () => ({
  Link: ({ children, to }: { children?: unknown; to: string }) =>
    jest.requireActual('react').createElement('a', { href: to }, children),
  history: { push: jest.fn(), location: { pathname: '/', search: '' } },
  useAccess: () => mockAccess,
  useParams: () => ({ id: '1' }),
  useLocation: () => ({ pathname: '/finance/payroll/1', search: '' }),
  useModel: () => ({ initialState: {} }),
  useIntl: () => ({ formatMessage: (m: { id: string }) => m.id }),
  request: jest.fn((url: string, o?: { method?: string; data?: unknown }) => {
    mockCalls.push({ url, method: o?.method, data: o?.data });
    if (url.endsWith('/settle-check') && mockUnpaid)
      return Promise.resolve({
        data: {
          blockers: [],
          expenses: [],
          notices: [],
          comparable: false,
          changes: [],
          unpaidOrders: mockUnpaid,
        },
      });
    if (url.endsWith('/settle-check'))
      return Promise.resolve({
        data: {
          blockers: ['已有手工登记的工资费用单，请先作废'],
          expenses: [
            {
              id: 9,
              expenseNo: 'FE1',
              name: '示例工资',
              occurDate: '2026-11-30',
              amountCny: 100,
            },
          ],
          notices: [],
          comparable: false,
          changes: [],
        },
      });
    if (url.endsWith('/commission'))
      return Promise.resolve({ data: mockCommission });
    if (url.includes('/payroll/sheets/'))
      return Promise.resolve({ data: mockSheet });
    return Promise.resolve({ data: [] });
  }),
}));
jest.mock('@/components/PageTabs/store', () => ({
  tabsActions: { setDirty: jest.fn(), setTitle: jest.fn() },
}));

import PaySheetDetail from './detail';

const line = (id: number, name: string, net: number, extra = {}) => ({
  id,
  employeeId: id,
  employeeName: name,
  employmentType: 1,
  gradeCode: 'P1',
  gradeName: '初级专员',
  payMode: 1,
  baseWage: net,
  performanceCap: 0,
  wage: net,
  commissionEnabled: 0,
  orderCount: 0,
  unsettledCount: 0,
  commission: 0,
  otherPay: 0,
  gross: net,
  dueDays: 22,
  actualDays: 22,
  absence: 0,
  absenceManual: 0,
  otherDeduct: 0,
  social: 0,
  housingFund: 0,
  tax: 0,
  deduct: 0,
  net,
  payee: '银行卡 **** 1234',
  ...extra,
});
const base = (status: number, lines: unknown[]) => ({
  id: 1,
  sheetNo: 'GZ1',
  businessUnitName: '示例事业部',
  payMonth: '2026-11',
  dueDays: 22,
  headcount: lines.length,
  wageTotal: 3000,
  commissionTotal: 0,
  grossTotal: 3000,
  deductTotal: 0,
  withheldTotal: 0,
  netTotal: 3000,
  paidTotal: 0,
  status,
  createTime: '2026-11-30T10:00:00',
  lines,
  attachments: [],
  related: [],
  logs: [],
});
const show = async () => {
  render(React.createElement(App, null, React.createElement(PaySheetDetail)));
  await screen.findAllByText('张三');
};
const button = (name: RegExp) => screen.queryByRole('button', { name });

beforeEach(() => {
  mockCalls.length = 0;
  mockUnpaid = undefined;
  for (const k of Object.keys(mockAccess)) delete mockAccess[k];
});

describe('工资表详情', () => {
  it('没有维护、确认工资权限时只能看和导出', async () => {
    mockSheet = base(1, [line(1, '张三', 3000)]);
    await show();
    expect(button(/导\s*出/)).toBeTruthy();
    expect(button(/^确认工资$/)).toBeNull();
    expect(button(/重新计算/)).toBeNull();
    expect(button(/^修改/)).toBeNull();
  });

  it('草稿每个月都能重新计算（绩效按当月业绩判断）', async () => {
    mockAccess['finance:payroll:edit'] = true;
    mockSheet = base(1, [line(1, '张三', 3000)]);
    await show();
    expect(button(/改应到天数/)).toBeTruthy();
    expect(button(/重新计算/)).toBeTruthy();
    cleanup();
    mockSheet = base(2, [line(1, '张三', 3000)]);
    await show();
    expect(button(/重新计算/)).toBeNull();
  });

  const missed = {
    performanceCap: 800,
    performance: 0,
    monthSales: 88000,
    monthTarget: 120000,
    performanceLine: 0.75,
    performanceSys: 0,
    performanceManual: 0,
  };

  it('绩效未达标：列表标明，修改里有依据，打开开关按手工保存、恢复后跟随系统', async () => {
    mockAccess['finance:payroll:edit'] = true;
    mockSheet = base(1, [line(1, '张三', 3000, missed)]);
    await show();
    expect(screen.getByText('绩效未达标')).toBeTruthy();
    fireEvent.click(button(/^修改/) as HTMLElement);
    const dialog = await screen.findByRole('dialog');
    expect(dialog.textContent).toContain('88,000.00 ÷ 目标 120,000.00 = 73.3%');
    expect(dialog.textContent).toContain('还差 2,000.00');
    const save = async () => {
      const n = mockCalls.length;
      fireEvent.click(within(dialog).getByRole('button', { name: /保\s*存/ }));
      await waitFor(() =>
        expect(mockCalls.slice(n).some((c) => c.method === 'PUT')).toBe(true),
      );
      return mockCalls.slice(n).find((c) => c.method === 'PUT')?.data as Record<
        string,
        unknown
      >;
    };
    fireEvent.click(within(dialog).getByRole('switch', { name: '绩效达标' }));
    expect(dialog.textContent).toContain('已手工修改');
    fireEvent.click(within(dialog).getByText('恢复系统判断'));
    expect(dialog.textContent).not.toContain('已手工修改');
    fireEvent.click(within(dialog).getByRole('switch', { name: '绩效达标' }));
    expect((await save()).performance).toBe(800);
  });

  it('点提成看详情：算式、三个月、订单、手工调整差额', async () => {
    mockSheet = {
      ...base(1, [
        line(1, '张三', 3000, {
          commissionEnabled: 1,
          sysSales: 300000,
          orderCount: 1,
          commission: 1860,
        }),
      ]),
      payMonth: '2026-12',
      quarterEnd: true,
    };
    const month = (m: string, sales: number, commission: number) => ({
      month: m,
      sales,
      commission,
      orders:
        m === '2026-12'
          ? [
              {
                soId: 7,
                soNo: 'SO7',
                salesDate: '2026-12-02',
                revenue: sales,
                refund: 0,
                amount: sales,
                settled: false,
              },
            ]
          : [],
    });
    mockCommission = {
      employeeName: '张三',
      employmentType: 1,
      salesFrom: 200000,
      salesTo: 500000,
      tierRate: 0.01,
      marginThreshold: 0.15,
      cut: 0.004,
      sysSales: 300000,
      sysMargin: 0.09,
      sysRate: 0.006,
      sales: 310000,
      margin: 0.09,
      rate: 0.006,
      ruleRate: 0.006,
      note: '补一单',
      commission: 1860,
      months: [
        month('2026-10', 90000, 540),
        month('2026-11', 102000, 612),
        month('2026-12', 108000, 648),
      ],
      adjustSales: 10000,
      adjustCommission: 60,
      live: false,
    };
    await show();
    fireEvent.click(button(/查看 张三 的提成详情/) as HTMLElement);
    const dialog = await screen.findByRole('dialog');
    await within(dialog).findByText('手工调整');
    expect(within(dialog).getByText('SO7').getAttribute('href')).toBe(
      '/sales/orders/7',
    );
    expect(within(dialog).getByText('未结算')).toBeTruthy();
    expect(within(dialog).getByText('补一单')).toBeTruthy();
    expect(dialog.textContent).toContain('低于 15%');
    expect(dialog.textContent).not.toContain('按现在的订单显示');
  });

  it('有手工工资费用时拦下，不能确认', async () => {
    mockAccess['finance:payroll:settle'] = true;
    mockSheet = base(1, [line(1, '张三', 3000)]);
    await show();
    fireEvent.click(button(/^确认工资$/) as HTMLElement);
    const dialog = await screen.findByRole('dialog');
    await within(dialog).findByText('已有手工登记的工资费用单，请先作废');
    expect(within(dialog).getByText('FE1').getAttribute('href')).toBe(
      '/finance/expenses/9',
    );
    expect(
      within(dialog).queryByRole('button', { name: /^确认工资$/ }),
    ).toBeNull();
  });

  it('有未收款的暂不采购订单时，勾选已核对才能确认工资', async () => {
    mockAccess['finance:payroll:settle'] = true;
    mockSheet = {
      ...base(1, [line(1, '张三', 3000)]),
      plannedPayDate: '2026-12-10',
    };
    mockUnpaid = [
      {
        soId: 7,
        soNo: 'SO7',
        employeeName: '张三',
        salesDate: '2026-11-30',
        customerName: '示例客户',
        amount: 100.1,
      },
    ];
    await show();
    expect(document.body.textContent).toContain('计划 2026-12-10 发薪');
    fireEvent.click(button(/^确认工资$/) as HTMLElement);
    const dialog = await screen.findByRole('dialog');
    await within(dialog).findByText(/1 张未收款、暂不采购的订单/);
    expect(dialog.textContent).toContain('这一步不付款');
    const ok = within(dialog).getByRole('button', {
      name: '确认工资',
    }) as HTMLButtonElement;
    expect(ok.disabled).toBe(true);
    fireEvent.click(within(dialog).getByRole('checkbox'));
    fireEvent.click(ok);
    await waitFor(() =>
      expect(mockCalls.find((c) => c.url.endsWith('/settle'))?.data).toEqual({
        expectedNet: 3000,
        checkedOrderIds: [7],
      }),
    );
  });

  it('确认后不能改；没有付款权限的人不能登记发放', async () => {
    mockAccess['finance:payroll:edit'] = true;
    mockAccess['finance:payroll:settle'] = true;
    mockSheet = base(2, [line(1, '张三', 3000)]);
    await show();
    expect(button(/^修改/)).toBeNull();
    expect(button(/选择未发放/)).toBeNull();
  });

  it('发放只算没发的人，发放前要选账户和传凭证', async () => {
    mockAccess['finance:payroll:settle'] = true;
    mockAccess['finance:payment:register'] = true;
    mockSheet = base(3, [
      line(1, '张三', 1000.1, { paymentId: 5, paymentNo: 'PY5' }),
      line(2, '李四', 1999.9),
      line(3, '王五', 0),
    ]);
    await show();
    fireEvent.click(button(/选择未发放的 1 人/) as HTMLElement);
    fireEvent.click(button(/登记发放/) as HTMLElement);
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByText('CNY 1,999.90')).toBeTruthy();
    expect(within(dialog).queryByText('张三')).toBeNull();
    fireEvent.click(within(dialog).getByRole('button', { name: /确认已转账/ }));
    await waitFor(() =>
      expect(within(dialog).getByText('请上传转账凭证')).toBeTruthy(),
    );
    expect(mockCalls.some((c) => c.url.endsWith('/payments'))).toBe(false);
  });
});
