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
  for (const k of Object.keys(mockAccess)) delete mockAccess[k];
});

describe('工资表详情', () => {
  it('没有维护、结薪权限时只能看和导出', async () => {
    mockSheet = base(1, [line(1, '张三', 3000)]);
    await show();
    expect(button(/导\s*出/)).toBeTruthy();
    expect(button(/^结\s*薪$/)).toBeNull();
    expect(button(/重新计算/)).toBeNull();
    expect(button(/^修改/)).toBeNull();
  });

  it('重新计算只更新季度提成，不是季度末的月份不出现', async () => {
    mockAccess['finance:payroll:edit'] = true;
    mockSheet = base(1, [line(1, '张三', 3000)]);
    await show();
    expect(button(/改应到天数/)).toBeTruthy();
    expect(button(/重新计算/)).toBeNull();
    cleanup();
    mockSheet = { ...base(1, [line(1, '张三', 3000)]), quarterEnd: true };
    await show();
    expect(button(/重新计算/)).toBeTruthy();
  });

  it('有手工工资费用时拦下，不能结薪', async () => {
    mockAccess['finance:payroll:settle'] = true;
    mockSheet = base(1, [line(1, '张三', 3000)]);
    await show();
    fireEvent.click(button(/^结\s*薪$/) as HTMLElement);
    const dialog = await screen.findByRole('dialog');
    await within(dialog).findByText('已有手工登记的工资费用单，请先作废');
    expect(within(dialog).getByText('FE1').getAttribute('href')).toBe(
      '/finance/expenses/9',
    );
    expect(
      within(dialog).queryByRole('button', { name: /^结\s*薪$/ }),
    ).toBeNull();
  });

  it('结薪后不能改；没有付款权限的人不能登记发放', async () => {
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
