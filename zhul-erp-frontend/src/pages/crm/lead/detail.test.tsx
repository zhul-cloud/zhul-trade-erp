import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import { App } from 'antd';
import React from 'react';
import LeadDetailPage from './detail';
import { candidate, detail, lead } from './fixtures';
import { leadApi } from './service';

const mockReplace = jest.fn();
jest.mock('@umijs/max', () => ({
  request: jest.fn(),
  history: { push: jest.fn(), replace: (url: string) => mockReplace(url) },
  useParams: () => ({ id: '1' }),
  useModel: () => ({ initialState: {} }),
  useLocation: () => ({ pathname: '/crm/leads/1' }),
  Link: ({ to, children }: { to: string; children: unknown }) =>
    require('react').createElement('a', { href: to }, children),
}));
jest.mock('./service', () => ({
  leadApi: {
    detail: jest.fn(),
    match: jest.fn(),
    confirm: jest.fn(),
    assign: jest.fn(),
    ignore: jest.fn(),
    recognize: jest.fn(),
    restore: jest.fn(),
    page: jest.fn(),
    pendingCount: jest.fn(),
    attachmentUrl: jest.fn(),
  },
}));
jest.mock('@/components/Shell/MenuCount', () => ({
  refreshMenuCount: jest.fn(),
}));
jest.mock('@/services/zhul/users', () => ({
  getUserOptions: jest.fn().mockResolvedValue([
    { id: 7, name: '李娜' },
    { id: 8, name: '张伟' },
  ]),
}));
jest.mock('@/services/zhul/masterdata', () => ({ searchCustomers: jest.fn() }));
jest.mock('@/pages/product/components/useCountries', () => ({
  useCountries: () => ({
    options: [],
    zhOf: (v: string) => v ?? '',
    find: () => undefined,
    ready: true,
  }),
}));
jest.mock('@/utils/businessUnit', () => ({
  useBusinessUnits: () => [{ enabled: true, units: [] }],
  UnitSelect: () => null,
}));
jest.mock('@/utils/dict', () => ({
  DICT_SOURCE_CHANNEL: 'crm_source_channel',
  useDictOptions: (_: string, fallback: string) => ({
    options: [{ value: 3, label: '独立站' }],
    labelOf: (v: number) => (v === 1 ? '阿里巴巴国际站' : fallback),
  }),
}));

const api = leadApi as unknown as Record<string, jest.Mock>;
const show = async (d = detail()) => {
  api.detail.mockResolvedValue(d);
  const view = render(
    React.createElement(App, null, React.createElement(LeadDetailPage)),
  );
  await screen.findByText('邮件原文');
  return view;
};
const button = (name: string | RegExp) =>
  screen.getByRole('button', { name }) as HTMLButtonElement;
const click = (el: Element) =>
  act(async () => {
    fireEvent.click(el);
  });

beforeEach(() => {
  jest.clearAllMocks();
  api.pendingCount.mockResolvedValue({ total: 6 });
});

it('新客户确认：提交客户信息，成功后列出单据和下一条', async () => {
  api.confirm.mockResolvedValue(
    lead({
      status: 3,
      customerId: 50,
      customerName: 'Marco Ruiz',
      opportunityId: 60,
      opportunityCode: 'OP20261217003',
      customerInquiryId: 70,
      inquiryCode: 'IQ20261217008',
      inquiryStatus: 1,
    }),
  );
  api.page.mockResolvedValue({ records: [lead({ id: 2 })], total: 6 });
  await show();
  expect(
    screen.getByText(/只按姓名查过，没有相同的；没有联系方式，可能查不出重复/),
  ).toBeTruthy();
  await click(button('建客户、商机和询盘'));
  expect(api.confirm).toHaveBeenCalledWith(
    1,
    expect.objectContaining({
      action: 1,
      customerId: undefined,
      ownerId: 7,
      contactName: 'Marco Ruiz',
      demand: '6ES7 972-0BA12-0XA0 × 1',
    }),
  );
  expect(await screen.findByText('IQ20261217008')).toBeTruthy();
  expect(screen.getByText('国家待补')).toBeTruthy();
  await click(await screen.findByRole('button', { name: '下一条待处理 · 6' }));
  expect(mockReplace).toHaveBeenCalledWith('/crm/leads/2');
});

it('邮件正文只当文字显示：不加载图片，标出依据', async () => {
  const { container } = await show();
  expect(container.querySelectorAll('img')).toHaveLength(0);
  expect(container.textContent).toContain(
    '<img src="https://track.example/p.gif">',
  );
  const marks = Array.from(container.querySelectorAll('mark')).map(
    (m) => m.textContent,
  );
  expect(marks).toEqual(['Buyer: Marco Ruiz', '6ES7 972-0BA12-0XA0, 1 piece']);
});

it('缺渠道和负责人时主按钮置灰并写明还差什么', async () => {
  await show(
    detail({
      channel: 0,
      ownerId: 0,
      ownerName: undefined,
      canAssign: true,
      senderUnverified: true,
    }),
  );
  expect(screen.getAllByText('来源渠道、负责人').length).toBeGreaterThan(0);
  expect(screen.getByText('未验证')).toBeTruthy();
  const main = button(/建客户、商机和询盘/);
  expect(main.disabled).toBe(true);
});

it('疑似重复必须先选；选了别人的客户，负责人跟着客户走', async () => {
  api.confirm.mockResolvedValue(lead({ status: 3, ownerId: 8 }));
  await show(
    detail({
      matchType: 3,
      suggestAction: 0,
      match: {
        type: 3,
        checked: ['姓名'],
        candidates: [candidate({ basis: ['同渠道有同名联系人'] })],
      },
    }),
  );
  expect(button(/确\s?认/).disabled).toBe(true);
  await click(screen.getByRole('radio', { name: /Gulf Star Trading LLC/ }));
  expect(
    screen.getByText(/该客户由 张伟 负责，确认后线索和询盘都归 张伟。/),
  ).toBeTruthy();
  await click(button('建询盘'));
  expect(api.confirm).toHaveBeenCalledWith(
    1,
    expect.objectContaining({ action: 3, customerId: 50, ownerId: 8 }),
  );
});

it('已有客户：资料只作对照，邮件与档案并排', async () => {
  await show(
    detail({
      matchType: 1,
      suggestAction: 3,
      customerId: 50,
      customerName: 'Gulf Star Trading LLC',
      match: { type: 1, checked: ['邮箱'], candidates: [candidate()] },
    }),
  );
  expect(screen.getByText('只作对照，不会改动客户档案')).toBeTruthy();
  expect(screen.getByText('Marco Ruiz')).toBeTruthy();
  expect(screen.getByText('o***@gulfstar.example')).toBeTruthy();
  expect(screen.queryByLabelText('联系人')).toBeNull();
});

it('业务员处理不了公海客户，写明要由分配人指定', async () => {
  await show(
    detail({
      matchType: 2,
      suggestAction: 3,
      match: {
        type: 2,
        checked: ['邮箱'],
        candidates: [
          candidate({ inPool: true, ownerId: undefined, ownerName: undefined }),
        ],
      },
    }),
  );
  expect(
    screen.getAllByText('公海客户要由线索分配人指定负责人').length,
  ).toBeGreaterThan(0);
  expect(button(/建询盘/).disabled).toBe(true);
});

it('补填邮箱后就地换成已有客户', async () => {
  api.match.mockResolvedValue({
    type: 1,
    checked: ['邮箱'],
    candidates: [candidate({ basis: ['邮件里的邮箱一致'] })],
  });
  await show();
  const email = screen.getByLabelText('邮箱');
  await act(async () => {
    fireEvent.change(email, { target: { value: 'omar@gulfstar.example' } });
    fireEvent.blur(email);
  });
  expect(await screen.findByText(/已有客户 · 邮件里的邮箱一致/)).toBeTruthy();
  expect(button('建询盘')).toBeTruthy();
});

it('确认时客户刚被登记：不建单，可以改用这个客户', async () => {
  api.confirm.mockRejectedValue({
    message: '该客户已存在',
    info: {
      data: {
        errorCode: 'CUSTOMER_DUPLICATE',
        detail: {
          existingId: 50,
          displayName: 'Nile Drives',
          ownerName: '张伟',
        },
      },
    },
  });
  api.match.mockResolvedValue({
    type: 1,
    checked: ['邮箱'],
    candidates: [candidate({ name: 'Nile Drives' })],
  });
  await show();
  await click(button('建客户、商机和询盘'));
  expect(
    await screen.findByText(/Nile Drives（负责人 张伟） 已经是客户，没有建单/),
  ).toBeTruthy();
  await click(button('改用这个客户'));
  await waitFor(() => expect(button('建询盘')).toBeTruthy());
  expect(api.confirm).toHaveBeenCalledTimes(1);
});

it('忽略必须选原因', async () => {
  api.ignore.mockResolvedValue({ count: 1 });
  await show();
  await click(button(/^忽\s?略$/));
  const dialog = await screen.findByRole('dialog');
  const ok = dialog.querySelector('.ant-btn-primary') as Element;
  await click(ok);
  expect(screen.getByText('请选择忽略原因')).toBeTruthy();
  expect(api.ignore).not.toHaveBeenCalled();
  await click(screen.getByRole('radio', { name: '无效询盘' }));
  await click(ok);
  expect(api.ignore).toHaveBeenCalledWith([1], 4, '');
});

it('分配人换了负责人才有「只分配给」', async () => {
  api.assign.mockResolvedValue(undefined);
  await show(detail({ canAssign: true }));
  expect(screen.queryByRole('button', { name: /只分配给/ })).toBeNull();
  await act(async () => {
    fireEvent.mouseDown(screen.getByLabelText('负责人'));
  });
  await click(screen.getByTitle('张伟'));
  await click(button('只分配给 张伟'));
  expect(api.assign).toHaveBeenCalledWith(1, 8);
});

it('负责人不属于任何事业部时才要求选事业部', async () => {
  api.confirm.mockRejectedValue({
    message: '负责人不属于任何事业部，请选择客户所属的事业部',
    info: { data: { errorCode: 'BUSINESS_UNIT_REQUIRED' } },
  });
  await show();
  expect(screen.queryByText('所属事业部')).toBeNull();
  await click(button('建客户、商机和询盘'));
  expect((await screen.findAllByText('所属事业部')).length).toBe(2);
  expect(button(/建客户、商机和询盘/).disabled).toBe(true);
});

it('没识别出来的先按发件邮箱查重，不把老客户当新客户', async () => {
  api.match.mockResolvedValue({
    type: 1,
    checked: ['邮箱'],
    candidates: [candidate()],
  });
  await show(
    detail({
      recognizeFailed: true,
      suggestAction: 0,
      leadType: 0,
      facts: {},
      demandSummary: '',
      match: { type: 0, checked: [], candidates: [] },
    }),
  );
  expect(screen.getByText(/已有客户 · 发件邮箱一致/)).toBeTruthy();
  expect(button('建询盘')).toBeTruthy();
});

it('附件在弹窗里预览，可左右切换；不支持的类型提示到邮箱里看', async () => {
  api.attachmentUrl.mockResolvedValue('https://oss.example/a');
  await show(
    detail({
      attachments: [
        { fileName: 'photo.jpeg', fileSize: 71500, viewable: true },
        { fileName: 'notes.docx', fileSize: 2048, viewable: false },
        { fileName: 'INQ-SQ.pdf', fileSize: 79683, viewable: true },
      ],
    }),
  );
  expect(screen.getByText('到邮箱里看')).toBeTruthy();
  await click(button('查看 INQ-SQ.pdf'));
  expect(api.attachmentUrl).toHaveBeenCalledWith(1, 2, false);
  await waitFor(() =>
    expect(document.querySelector('iframe[title="INQ-SQ.pdf"]')).toBeTruthy(),
  );
  expect(screen.getByText('2 / 2')).toBeTruthy();
  await click(button('上一个'));
  expect(api.attachmentUrl).toHaveBeenLastCalledWith(1, 0, false);
  expect(await screen.findByAltText('photo.jpeg')).toBeTruthy();
});
