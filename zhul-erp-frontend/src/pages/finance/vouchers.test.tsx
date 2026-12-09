import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import { request } from '@umijs/max';
import { App } from 'antd';
import React from 'react';
import Vouchers from './vouchers';
import VoucherDetail from './vouchers/detail';
import { AccountDrawer } from './vouchers/parts';

/** openspec inventory-vouchers 4.1–4.3、finance-vouchers-cash 5.1–5.2：业务凭证月份列表、月份详情、导出确认、科目设置 */
let mockAccess: Record<string, boolean> = {};
let mockParams: Record<string, string> = { month: '2026-12' };
jest.mock('@umijs/max', () => {
  const R = jest.requireActual('react');
  return {
    history: { push: jest.fn(), replace: jest.fn() },
    Link: ({ to, children }: { to: string; children?: unknown }) =>
      R.createElement('a', { href: to }, children),
    request: jest.fn(),
    useAccess: () => mockAccess,
    useLocation: () => ({ pathname: '/finance', search: '' }),
    useModel: () => ({ initialState: {} }),
    useParams: () => mockParams,
  };
});
jest.mock('@/components/PageTabs/store', () => ({
  tabsActions: { setDirty: jest.fn(), setTitle: jest.fn() },
}));

type Call = { url: string; method?: string; data?: unknown; params?: unknown };
const mockApi = (route: (c: Call) => unknown) => {
  const calls: Call[] = [];
  (request as jest.Mock).mockImplementation(
    (url: string, opt: Omit<Call, 'url'> = {}) => {
      const c = { url, ...opt };
      calls.push(c);
      return Promise.resolve({ data: route(c) });
    },
  );
  return calls;
};
const mount = (el: unknown) =>
  render(React.createElement(App, null, React.createElement(el as never)));

afterEach(() => {
  (request as jest.Mock).mockReset();
  mockAccess = {};
  mockParams = { month: '2026-12' };
});

const months = [
  {
    month: '2027-01',
    generated: true,
    voucherCount: 18,
    debitTotal: 41208.5,
    currencyCode: 'CNY',
    reconDiff: 0,
    cashGenerated: true,
    cashReconDiff: 0,
    exportedVoucherCount: 10,
    exportableVoucherCount: 10,
    exportCount: 1,
    exportedByName: '张敏',
    exportedAt: '2027-02-03T10:20:00',
  },
  {
    month: '2026-12',
    generated: true,
    voucherCount: 12,
    debitTotal: 41976,
    currencyCode: 'CNY',
    reconDiff: 0,
    cashGenerated: false,
    exportedVoucherCount: 0,
    exportableVoucherCount: 12,
    exportCount: 0,
  },
  {
    month: '2026-10',
    generated: true,
    voucherCount: 10,
    debitTotal: 30000,
    currencyCode: 'CNY',
    reconDiff: 0,
    cashGenerated: true,
    cashReconDiff: 12.5,
    exportedVoucherCount: 6,
    exportableVoucherCount: 10,
    exportCount: 1,
  },
  { month: '2026-11', generated: false, currencyCode: 'CNY' },
];

const detail = (over: Record<string, unknown> = {}) => ({
  month: '2026-12',
  currencyCode: 'CNY',
  generated: true,
  generatedByName: '李会计',
  generatedAt: '2027-01-02T09:00:00',
  exportCount: 0,
  exportableVoucherCount: 2,
  recon: {
    openingAmount: 54289.88,
    stockNetAmount: 2946,
    noVoucherAmount: 80,
    closingAmount: 57315.88,
    diff: 0,
    noVoucherItems: [
      { bizType: 'OPENING', name: '期初（含补关联商品）', amount: 80 },
      { bizType: 'SYSTEM_IN', name: '系统外入库', amount: 0 },
    ],
  },
  categoryCounts: { 1: 1, 3: 1 },
  debitTotal: 12840,
  missingItems: ['其他出库 · 货损'],
  periodCogsAmount: 18760,
  returnInAmount: 630,
  vouchers: [
    {
      id: 1,
      voucherDate: '2026-12-05',
      category: 1,
      categoryName: '采购入库',
      sourceDocType: 'GR',
      sourceDocId: 7,
      sourceDocNo: 'RC20261205001',
      bizType: 'PURCHASE_IN',
      summary: '采购入库 RC20261205001 深圳华强电子',
      action: '采购入库',
      partnerText: '深圳华强电子',
      debitTotal: 12600,
      entries: [
        {
          itemKey: 'STOCK',
          itemName: '库存商品',
          accountCode: '1405',
          accountName: '库存商品',
          debit: 12600,
        },
        {
          itemKey: 'AP',
          itemName: '应付账款',
          accountCode: '2202',
          accountName: '应付账款',
          partnerId: 3,
          partnerName: '深圳华强电子',
          credit: 12600,
        },
      ],
    },
    {
      id: 2,
      voucherDate: '2026-12-26',
      category: 3,
      categoryName: '其他出库',
      sourceDocType: 'OO',
      sourceDocId: 9,
      sourceDocNo: 'OO20261226001',
      bizType: 'OTHER_OUT',
      summary: '其他出库 · 货损 OO20261226001',
      action: '其他出库 · 货损',
      partnerText: '',
      debitTotal: 240,
      entries: [
        {
          itemKey: 'OTHER_OUT:4',
          itemName: '其他出库 · 货损',
          accountCode: '',
          accountName: '',
          debit: 240,
        },
        {
          itemKey: 'STOCK',
          itemName: '库存商品',
          accountCode: '1405',
          accountName: '库存商品',
          credit: 240,
        },
      ],
    },
  ],
  ...over,
});

it('月份列表：未导出、部分导出、已导出、还没有凭证；收付款核对；没有权限不显示生成与导出', async () => {
  mockApi(() => months);
  mount(Vouchers);
  expect(await screen.findByText('2027-01')).toBeTruthy();
  expect(screen.getByText('已导出')).toBeTruthy();
  expect(screen.getByText('未导出')).toBeTruthy();
  expect(screen.getByText('部分导出')).toBeTruthy();
  expect(screen.getByText('还没有凭证')).toBeTruthy();
  expect(screen.getByText('未生成')).toBeTruthy();
  expect(screen.getByText('差 12.50')).toBeTruthy();
  // 库存核对 3 个月份相符，收付款核对 2027-01 相符
  expect(screen.getAllByText('相符').length).toBe(4);
  expect(screen.queryByRole('button', { name: /生成凭证/ })).toBeNull();
  expect(screen.queryByRole('button', { name: /生成收付款凭证/ })).toBeNull();
  expect(screen.queryByRole('button', { name: '导出' })).toBeNull();
  expect(screen.getByText('2026-12').closest('a')?.getAttribute('href')).toBe(
    '/finance/vouchers/2026-12',
  );
});

it('月份列表：上线前结账的月份手动生成凭证', async () => {
  mockAccess = { 'finance:voucher:export': true };
  const calls = mockApi((c) =>
    c.url.endsWith('/generate') ? detail() : months,
  );
  mount(Vouchers);
  await screen.findByText('2026-11');
  expect(screen.getAllByRole('button', { name: '导出' }).length).toBe(3);
  await act(async () => {
    fireEvent.click(screen.getByRole('button', { name: /^生成凭证/ }));
  });
  await waitFor(() =>
    expect(calls).toContainEqual(
      expect.objectContaining({
        url: '/api/v1/finance/vouchers/months/2026-11/generate',
        method: 'POST',
      }),
    ),
  );
});

it('月份详情：核对算式、未设科目提示、类别筛选、展开分录、单号打开来源单据', async () => {
  mockApi(() => detail());
  mount(VoucherDetail);
  expect(await screen.findByText('库存核对')).toBeTruthy();
  expect(screen.getByText('相符')).toBeTruthy();
  expect(screen.getByText('54,289.88')).toBeTruthy();
  expect(screen.getByText('57,315.88')).toBeTruthy();
  expect(screen.getByText(/不扣退货入库/)).toBeTruthy();
  expect(screen.getByText('「其他出库 · 货损」还没有设置科目')).toBeTruthy();
  expect(
    screen.getByText('RC20261205001').closest('a')?.getAttribute('href'),
  ).toBe('/warehouse/receipts/7');
  expect(
    screen.getByText('OO20261226001').closest('a')?.getAttribute('href'),
  ).toBe('/warehouse/other-outbounds/9');

  await act(async () => {
    fireEvent.click(screen.getByText('其他出库 1'));
  });
  expect(screen.queryByText('RC20261205001')).toBeNull();

  await act(async () => {
    fireEvent.click(screen.getByText('2026-12-26'));
  });
  expect(await screen.findByText('未设置科目')).toBeTruthy();
});

it('月份详情：核对不相符时显示差额', async () => {
  mockApi(() =>
    detail({
      missingItems: [],
      recon: { ...detail().recon, closingAmount: 57300, diff: 15.88 },
    }),
  );
  mount(VoucherDetail);
  expect(await screen.findByText('差 15.88')).toBeTruthy();
  expect(screen.queryByText('相符')).toBeNull();
});

const cashDetail = () =>
  detail({
    missingItems: [],
    cashGenerated: true,
    cashGeneratedAt: '2027-01-02T09:00:00',
    exportedVoucherCount: 1,
    missingAccounts: [
      {
        bankAccountId: 5,
        label: '法人 · 招商银行 CNY ****1234',
        voucherCount: 1,
      },
    ],
    cashRecon: {
      diff: 0,
      rows: [
        {
          category: 5,
          categoryName: '收款',
          voucherAmount: 70858,
          noVoucherAmount: 5000,
          docAmount: 75858,
          diff: 0,
        },
      ],
      noVoucherDocs: [
        {
          category: 5,
          categoryName: '收款',
          docType: 'SK',
          docId: 31,
          docNo: 'SK20261028004',
          date: '2026-12-02',
          reason: '历史迁移',
          voided: false,
          currencyCode: 'USD',
          origAmount: 704.23,
          amountCny: 5000,
        },
      ],
    },
    categoryCounts: { 1: 1, 3: 1, 7: 1 },
    vouchers: [
      ...(detail().vouchers as unknown[]),
      {
        id: 3,
        voucherDate: '2026-12-18',
        category: 7,
        categoryName: '结汇',
        sourceDocType: 'JH',
        sourceDocId: 12,
        sourceDocNo: 'FX20261218001',
        bizType: 'FX_SETTLE',
        summary: '结汇 FX20261218001 USD 10,000.00',
        action: '结汇',
        partnerText: 'USD 10,000.00',
        debitTotal: 70800,
        exportedAt: '2027-01-03T10:00:00',
        entries: [
          {
            itemKey: 'BANK',
            itemName: '银行存款',
            accountCode: '100201',
            accountName: '银行存款-招行人民币',
            currencyCode: 'CNY',
            origAmount: 71700,
            exchangeRate: 1,
            debit: 71700,
          },
          {
            itemKey: 'FX_GAIN',
            itemName: '财务费用 · 汇兑损益',
            accountCode: '660303',
            accountName: '财务费用-汇兑损益',
            currencyCode: 'CNY',
            origAmount: -900,
            exchangeRate: 1,
            debit: -900,
          },
          {
            itemKey: 'BANK',
            itemName: '银行存款',
            accountCode: '100202',
            accountName: '银行存款-招行美元',
            partnerType: 5,
            partnerId: 8,
            partnerName: '招商银行 USD ****8801',
            currencyCode: 'USD',
            origAmount: 10000,
            exchangeRate: 7.08,
            credit: 70800,
          },
        ],
      },
    ],
  });

it('月份详情：收付款核对、不生成凭证的单据、缺科目的公司账户、外币分录与汇兑收益', async () => {
  mockApi(() => cashDetail());
  mount(VoucherDetail);
  expect(await screen.findByText('收付款核对')).toBeTruthy();
  expect(screen.getByText('75,858.00')).toBeTruthy();
  expect(screen.getByText('不生成凭证的单据 1 张')).toBeTruthy();
  expect(
    screen.getByText('SK20261028004').closest('a')?.getAttribute('href'),
  ).toBe('/finance/receipts/31');
  expect(
    screen.getByText('资金账户「法人 · 招商银行 CNY ****1234」还没有设置科目'),
  ).toBeTruthy();
  // 2 张库存凭证 1 张导出过：部分导出；收付款凭证暂不导出，不计入导出状态
  expect(screen.getByText('部分导出')).toBeTruthy();
  expect(screen.getAllByText('暂不导出').length).toBeGreaterThan(0);
  expect(
    screen.getByText('FX20261218001').closest('a')?.getAttribute('href'),
  ).toBe('/finance/fx-settlements/12');
  await act(async () => {
    fireEvent.click(screen.getByText('2026-12-18'));
  });
  expect(await screen.findByText('USD 10,000.00 × 7.080000 账面')).toBeTruthy();
  expect(screen.getByText('收益')).toBeTruthy();
});

it('月份详情：上线前结账的月份补生成收付款凭证', async () => {
  mockAccess = { 'finance:voucher:export': true };
  const calls = mockApi((c) =>
    c.url.endsWith('/generate-cash')
      ? cashDetail()
      : detail({ missingItems: [], cashGenerated: false }),
  );
  mount(VoucherDetail);
  const btn = await screen.findByRole('button', { name: /生成收付款凭证/ });
  await act(async () => {
    fireEvent.click(btn);
  });
  await waitFor(() =>
    expect(calls).toContainEqual(
      expect.objectContaining({
        url: '/api/v1/finance/vouchers/months/2026-12/generate-cash',
        method: 'POST',
      }),
    ),
  );
  expect(await screen.findByText('收付款核对')).toBeTruthy();
});

it('导出：已经导出过的月份确认后带 confirmed 再导出', async () => {
  mockAccess = { 'finance:voucher:export': true };
  const confirmError = {
    type: 'application/json',
    text: async () =>
      JSON.stringify({
        code: 500,
        message: '重复',
        data: {
          errorCode: 'VOUCHER_EXPORT_CONFIRM',
          detail: {
            reasons: [
              '上次由 张敏 在 2027-02-03 10:20 导出，重复导入会在 T+ 里重复记账',
            ],
          },
        },
      }),
  };
  const calls = mockApi((c) => {
    if (c.url.endsWith('/export')) {
      if ((c.params as { confirmed: boolean }).confirmed)
        throw new Error('stop');
      return confirmError;
    }
    return detail({ missingItems: [], exportCount: 1, exportedByName: '张敏' });
  });
  mount(VoucherDetail);
  const exportBtn = await screen.findByRole('button', { name: /导出 T\+/ });
  await act(async () => {
    fireEvent.click(exportBtn);
  });
  expect(
    (await screen.findAllByText('2026-12 已经导出过')).length,
  ).toBeGreaterThan(0);
  expect(
    screen.getAllByText(/重复导入会在 T\+ 里重复记账/).length,
  ).toBeGreaterThan(0);
  await act(async () => {
    fireEvent.click(screen.getByRole('button', { name: /仍然导出/ }));
  });
  await waitFor(() =>
    expect(
      calls.some(
        (c) =>
          c.url.endsWith('/export') &&
          (c.params as { confirmed: boolean }).confirmed === true,
      ),
    ).toBe(true),
  );
});

it('科目设置：只提交改过的业务项', async () => {
  mockAccess = { 'finance:voucher:account': true };
  const accounts = [
    {
      itemKey: 'STOCK',
      group: '库存与成本',
      itemName: '库存商品',
      accountCode: '1405',
      accountName: '库存商品',
    },
    {
      itemKey: 'OTHER_OUT:4',
      group: '其他出库',
      itemName: '货损',
      accountCode: '',
      accountName: '',
    },
  ];
  const calls = mockApi((c) => {
    if (c.url.endsWith('/accounts')) return accounts;
    if (c.url.endsWith('/suppliers')) return [];
    if (c.url.endsWith('/customers')) return [];
    if (c.url.endsWith('/bank-accounts')) return [];
    return months;
  });
  mount(Vouchers);
  const settingsBtn = await screen.findByRole('button', { name: /科目设置/ });
  await act(async () => {
    fireEvent.click(settingsBtn);
  });
  const code = await screen.findByLabelText('货损科目编码');
  await act(async () => {
    fireEvent.change(code, { target: { value: '6711' } });
    fireEvent.change(screen.getByLabelText('货损科目名称'), {
      target: { value: '营业外支出' },
    });
  });
  await act(async () => {
    fireEvent.click(screen.getByRole('button', { name: /保\s*存/ }));
  });
  await waitFor(() =>
    expect(calls).toContainEqual(
      expect.objectContaining({
        url: '/api/v1/finance/vouchers/accounts',
        method: 'PUT',
        data: {
          items: [
            {
              itemKey: 'OTHER_OUT:4',
              accountCode: '6711',
              accountName: '营业外支出',
            },
          ],
        },
      }),
    ),
  );
});

it('科目设置：公司账户的 T+ 科目，未设置的个数显示在页签上，只提交改过的', async () => {
  mockAccess = { 'finance:voucher:account': true };
  const banks = [
    {
      bankAccountId: 8,
      label: '招商银行 USD ****8801',
      bankName: '招商银行',
      accountName: '福唯',
      accountType: 1,
      payChannel: 1,
      currencyCode: 'USD',
      accountNoMasked: '****8801',
      accountCode: '100202',
      accountTitle: '银行存款-招行美元',
    },
    {
      bankAccountId: 5,
      label: '法人 · 招商银行 CNY ****1234',
      bankName: '招商银行',
      accountName: '法人',
      accountType: 2,
      payChannel: 1,
      currencyCode: 'CNY',
      accountNoMasked: '****1234',
      accountCode: '',
      accountTitle: '',
    },
  ];
  const calls = mockApi((c) => {
    if (c.url.endsWith('/accounts')) return [];
    if (c.url.endsWith('/bank-accounts')) return banks;
    if (c.url.endsWith('/suppliers') || c.url.endsWith('/customers')) return [];
    return months;
  });
  mount(Vouchers);
  await act(async () => {
    fireEvent.click(await screen.findByRole('button', { name: /科目设置/ }));
  });
  const tab = await screen.findByRole('tab', { name: /资金账户/ });
  expect(tab.textContent).toContain('1');
  await act(async () => {
    fireEvent.click(tab);
  });
  // 每行标平台 / 个人 / 公司，没设科目的挂「未设置」
  expect(screen.getByText('个人')).toBeTruthy();
  expect(screen.getByText('未设置')).toBeTruthy();
  await act(async () => {
    fireEvent.change(
      screen.getByLabelText('法人 · 招商银行 CNY ****1234科目编码'),
      { target: { value: '100203' } },
    );
  });
  await act(async () => {
    fireEvent.click(screen.getByRole('button', { name: /保\s*存/ }));
  });
  await waitFor(() =>
    expect(calls).toContainEqual(
      expect.objectContaining({
        url: '/api/v1/finance/vouchers/bank-accounts',
        method: 'PUT',
        data: {
          items: [
            { bankAccountId: 5, accountCode: '100203', accountTitle: '' },
          ],
        },
      }),
    ),
  );
});

it('科目设置：一个页签取数失败不影响其他页签，失败的页签就地重试只重取这一个', async () => {
  mockAccess = { 'finance:voucher:account': true };
  const accounts = [
    {
      itemKey: 'STOCK',
      group: '库存与成本',
      itemName: '库存商品',
      accountCode: '1405',
      accountName: '库存商品',
    },
  ];
  let bankCalls = 0;
  const calls: string[] = [];
  (request as jest.Mock).mockImplementation((url: string) => {
    calls.push(url);
    if (url.endsWith('/bank-accounts')) {
      bankCalls += 1;
      return bankCalls === 1
        ? Promise.reject(new Error('网络连接失败'))
        : Promise.resolve({ data: [] });
    }
    if (url.endsWith('/accounts')) return Promise.resolve({ data: accounts });
    if (url.endsWith('/suppliers') || url.endsWith('/customers'))
      return Promise.resolve({ data: [] });
    return Promise.resolve({ data: months });
  });
  mount(Vouchers);
  await act(async () => {
    fireEvent.click(await screen.findByRole('button', { name: /科目设置/ }));
  });
  // 业务科目照常显示，可以编辑
  expect(await screen.findByLabelText('库存商品科目编码')).toBeTruthy();
  // 停在业务科目页签也看得出资金账户没加载：标签后有错误图标
  const bankTab = screen.getByRole('tab', { name: /资金账户/ });
  expect(bankTab.querySelector('[aria-label="没能加载"]')).toBeTruthy();
  await act(async () => {
    fireEvent.click(bankTab);
  });
  expect(await screen.findByText(/资金账户没能加载/)).toBeTruthy();
  const accountCalls = calls.filter((u) => u.endsWith('/accounts')).length;
  await act(async () => {
    fireEvent.click(screen.getByRole('button', { name: /重\s*试/ }));
  });
  expect(await screen.findByText('还没有启用的资金账户')).toBeTruthy();
  expect(bankCalls).toBe(2);
  expect(
    screen
      .getByRole('tab', { name: /资金账户/ })
      .querySelector('[aria-label="没能加载"]'),
  ).toBeNull();
  // 只重取失败的页签
  expect(calls.filter((u) => u.endsWith('/accounts')).length).toBe(
    accountCalls,
  );
});

/** 第 7 批复审：预览问题的「去设置」带 initialTab='banks'，打开后直接在资金账户页签（原来被取数 effect 覆盖回业务科目） */
it('科目设置：传 initialTab 打开时定位到对应页签', async () => {
  (request as jest.Mock).mockResolvedValue({ data: [] });
  render(
    React.createElement(
      App,
      null,
      React.createElement(AccountDrawer, {
        open: true,
        canEdit: true,
        onClose: jest.fn(),
        onSaved: jest.fn(),
        initialTab: 'banks',
      }),
    ),
  );
  const bankTab = await screen.findByRole('tab', { name: /资金账户/ });
  await waitFor(() =>
    expect(bankTab.getAttribute('aria-selected')).toBe('true'),
  );
  expect(await screen.findByText('还没有启用的资金账户')).toBeTruthy();
});

// ---------------------------------------------------------------- 未结账月份预览（openspec finance-voucher-preview 3.1–3.2）

it('月份列表：未结账月份的预览行显示问题数，点月份进入预览；预览失败显示原因', async () => {
  mockAccess = { 'finance:voucher:export': true };
  mockApi(() => [
    {
      month: '2027-03',
      generated: false,
      preview: true,
      voucherCount: 14,
      debitTotal: 212906.4,
      issueCount: 3,
      currencyCode: 'CNY',
    },
    {
      month: '2027-02',
      generated: false,
      preview: true,
      previewError: '业务凭证借贷不平：收款 SK-1',
      currencyCode: 'CNY',
    },
    ...months,
  ]);
  mount(Vouchers);
  expect(await screen.findByText('3 个问题')).toBeTruthy();
  expect(screen.getAllByText('未结账').length).toBe(2);
  expect(screen.getByText('14 张')).toBeTruthy();
  // Pill 的文字包在省略号用的内层 span 里，悬停提示在外层（UI-139）
  expect(
    screen.getByText('预览失败').closest('[title]')?.getAttribute('title'),
  ).toBe('业务凭证借贷不平：收款 SK-1');
  // 点月份进入预览；操作列不再放与月份重复的「预览」「查看」（用户决定 4，UI-139 第 7 批）
  expect(screen.getByText('2027-03').closest('a')?.getAttribute('href')).toBe(
    '/finance/vouchers/2027-03',
  );
  expect(screen.queryByText('预览')).toBeNull();
  expect(screen.queryByText('查看')).toBeNull();
  // 预览行没有生成、导出按钮：导出只出现在 3 个已结账月份
  expect(screen.getAllByRole('button', { name: '导出' }).length).toBe(3);
});

const previewDetail = (over: Record<string, unknown> = {}) => ({
  ...cashDetail(),
  ...{
    preview: true,
    previewAt: '2027-03-04T15:32:00',
    generatedAt: undefined,
    issueCount: 3,
    missingItemVoucherCounts: { '其他出库 · 货损': 1 },
    missingItems: ['其他出库 · 货损'],
    cashRecon: {
      diff: 0,
      rows: [],
      noVoucherDocs: [
        {
          category: 8,
          categoryName: '客户退款',
          docType: 'TK',
          docId: 41,
          docNo: 'TK20270303001',
          date: '2027-03-03',
          reason: '缺少退款账户',
          voided: false,
          issue: true,
          currencyCode: 'USD',
          origAmount: 140,
          amountCny: 1000,
        },
        {
          category: 5,
          categoryName: '收款',
          docType: 'SK',
          docId: 31,
          docNo: 'SK20261028004',
          date: '2027-03-02',
          reason: '历史迁移',
          voided: false,
          issue: false,
          currencyCode: 'USD',
          origAmount: 704.23,
          amountCny: 5000,
        },
      ],
    },
  },
  ...over,
});

it('月份详情预览：问题清单、没有导出、刷新重新计算', async () => {
  mockAccess = { 'finance:voucher:export': true };
  mockParams = { month: '2027-03' };
  const calls = mockApi(() => previewDetail());
  mount(VoucherDetail);
  expect(await screen.findByText('结账前要处理的问题')).toBeTruthy();
  expect(screen.getByText('未结账 · 预览')).toBeTruthy();
  expect(screen.getByText(/按当前单据实时计算，结账时正式生成/)).toBeTruthy();
  expect(
    screen.getByText(
      '资金账户「法人 · 招商银行 CNY ****1234」没有设置 T+ 科目',
    ),
  ).toBeTruthy();
  expect(
    screen.getByText('业务项「其他出库 · 货损」没有设置 T+ 科目'),
  ).toBeTruthy();
  expect(screen.getAllByText('去设置').length).toBe(2);
  expect(screen.getByText(/缺少退款账户，结账时不会生成凭证/)).toBeTruthy();
  expect(screen.getByRole('button', { name: '打开退款单' })).toBeTruthy();
  // 历史迁移不算问题；已结账月份的缺科目提示条不再出现
  expect(screen.queryByText(/历史迁移，结账时不会生成凭证/)).toBeNull();
  expect(screen.queryByText(/还没有设置科目/)).toBeNull();
  expect(screen.queryByRole('button', { name: /导出 T\+/ })).toBeNull();
  expect(screen.queryByText('暂不导出')).toBeNull();

  const before = calls.length;
  await act(async () => {
    fireEvent.click(screen.getByRole('button', { name: /刷新/ }));
  });
  expect(calls.length).toBe(before + 1);
});

it('月份详情预览：没有问题时给去库存月结的入口', async () => {
  mockAccess = { financePeriods: true };
  mockParams = { month: '2027-03' };
  mockApi(() =>
    previewDetail({
      issueCount: 0,
      missingItems: [],
      missingAccounts: [],
      cashRecon: { diff: 0, rows: [], noVoucherDocs: [] },
    }),
  );
  mount(VoucherDetail);
  expect(
    await screen.findByText('没有要处理的问题，结账时会按这些凭证生成'),
  ).toBeTruthy();
  expect(screen.getByRole('button', { name: '去库存月结' })).toBeTruthy();
});
