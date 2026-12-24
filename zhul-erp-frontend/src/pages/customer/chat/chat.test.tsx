import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import { App } from 'antd';
import React from 'react';
import PasteToUpload from '@/components/PasteToUpload';
import { Bubble } from './bubbles';
import ChatSection from './ChatSection';
import { MyChatGaps, TeamChatGaps } from './Gaps';
import { chatApi } from './service';
import { useChatUpload } from './useChatUpload';

// 从被模拟的模块里取类型：直接 import type 时测试的转换器不认
type ChatUpload = import('./service').ChatUpload;

const mockPush = jest.fn();
jest.mock('@umijs/max', () => ({
  history: { push: (...a: unknown[]) => mockPush(...a) },
  request: jest.fn(),
}));
// FileName 没有引入 React（构建时自动注入），测试里换成简单的
jest.mock('@/components/FileName', () => ({
  __esModule: true,
  default: (p: { name?: string }) => p.name ?? null,
}));
jest.mock('@/pages/customer/service', () => ({
  customerApi: { page: jest.fn(() => Promise.resolve({ records: [] })) },
}));
jest.mock('@/pages/inquiry/shared/components', () => ({
  useWide: () => true,
}));
jest.mock('@/pages/crm/opportunity/components', () => ({
  Card: (p: { children?: unknown }) => p.children ?? null,
}));
jest.mock('@/pages/crm/opportunity/service', () => ({
  readBizError: (e: { message: string; errorCode?: string }) => e,
}));
jest.mock('@/utils/fileLink', () => ({
  fileUrl: jest.fn(() => Promise.resolve('blob:link')),
  downloadFile: jest.fn(() => Promise.resolve()),
}));
jest.mock('./service', () => ({
  ...jest.requireActual('./service'),
  chatApi: {
    uploadImage: jest.fn(),
    create: jest.fn(),
    readFile: jest.fn(),
    importFile: jest.fn(),
    detail: jest.fn(),
    retry: jest.fn(),
    changeCustomer: jest.fn(),
    abandon: jest.fn(),
    save: jest.fn(),
    revoke: jest.fn(),
    records: jest.fn(),
    myGaps: jest.fn(),
    teamGaps: jest.fn(),
  },
}));

const api = chatApi as unknown as Record<string, jest.Mock>;
const h = React.createElement;
const flush = () => act(async () => {});

const upload = (over: Partial<ChatUpload> = {}): ChatUpload => ({
  id: 9,
  customerId: 1,
  customerName: 'Gulf Star',
  channel: 1,
  method: 1,
  status: 1,
  shotDate: '2026-12-21',
  fileIds: [101, 102],
  createTime: '2026-12-21 10:20:00',
  uploaderName: '陈晨',
  mine: true,
  ...over,
});
const toReview = (over = {}) =>
  upload({
    status: 2,
    review: {
      contactMatched: true,
      contactName: 'Omar',
      groups: [{ id: 1, reason: 'TOP', count: 1, hint: '2026-12-11' }],
      messages: [
        { seq: 1, image: 1, direction: 2, type: 1, content: 'Hello', group: 1 },
        {
          seq: 2,
          image: 2,
          direction: 1,
          type: 1,
          content: 'USD 246',
          date: '2026-12-13',
          time: '10:48',
        },
      ],
      skippedCount: 0,
      ...over,
    },
  });

const onRecord = jest.fn();
const onChanged = jest.fn();
const Flow = ({ resume }: { resume?: number }) => {
  const chats = useChatUpload({ onRecord, onChanged });
  return h(
    React.Fragment,
    null,
    h(
      'button',
      {
        type: 'button',
        onClick: () =>
          resume ? chats.resume(resume) : chats.start(1, 'Gulf Star'),
      },
      '打开',
    ),
    chats.node,
  );
};
const openFlow = async (resume?: number) => {
  render(h(App, null, h(Flow, { resume })));
  fireEvent.click(screen.getByText('打开'));
  await flush();
};
const png = (n: number, size = 1) =>
  Array.from({ length: n }, (_, i) => {
    const f = new File(['x'], `s${i}.png`, { type: 'image/png' });
    Object.defineProperty(f, 'size', { value: size });
    return f;
  });
const input = () =>
  document.querySelector('.ant-modal input[type=file]') as HTMLInputElement;
const choose = async (files: File[]) => {
  await act(async () => {
    fireEvent.change(input(), { target: { files } });
  });
  await flush();
};
const click = async (name: string | RegExp) => {
  await act(async () => {
    fireEvent.click(screen.getByRole('button', { name }));
  });
};

beforeEach(() => {
  jest.clearAllMocks();
  // 一次性的返回值也清掉；全局的模拟（如 matchMedia）不动
  for (const f of Object.values(api)) f.mockReset();
  const link = jest.requireMock('@/utils/fileLink');
  link.fileUrl.mockResolvedValue('blob:link');
  link.downloadFile.mockResolvedValue(undefined);
  jest
    .requireMock('@/pages/customer/service')
    .customerApi.page.mockResolvedValue({ records: [] });
  let n = 0;
  URL.createObjectURL = jest.fn(() => `blob:${++n}`);
  URL.revokeObjectURL = jest.fn();
  Element.prototype.scrollIntoView = jest.fn();
});

describe('上传截图', () => {
  it('选几张、调整先后、去掉一张，按顺序提交；再进入识别中', async () => {
    api.uploadImage.mockImplementation((f: File) =>
      Promise.resolve(Number(f.name[1]) + 100),
    );
    api.create.mockResolvedValue(upload());
    await openFlow();
    expect(
      screen.getByRole('button', { name: '开始识别' }).hasAttribute('disabled'),
    ).toBe(true);
    await choose(png(3));
    expect(screen.getByText(/3 张 · 按聊天先后排好/)).toBeTruthy();
    const items = within(
      screen.getByRole('list', { name: '聊天截图' }),
    ).getAllByRole('listitem');
    fireEvent.keyDown(items[2], { key: 'ArrowLeft' });
    await click('去掉第 1 张');
    await click('开始识别');
    await flush();
    expect(api.create.mock.calls[0][0]).toMatchObject({
      customerId: 1,
      channel: 1,
      imageIds: [102, 101],
    });
    expect(screen.getByText('正在识别 2 张截图')).toBeTruthy();
  });

  it('粘贴截图：交给全站粘贴上传，接在已有的后面', async () => {
    // jsdom 没有 DataTransfer 和元素尺寸，也不许给 input.files 赋普通数组
    const rects = jest
      .spyOn(Element.prototype, 'getClientRects')
      .mockReturnValue([{}] as unknown as DOMRectList);
    const g = globalThis as Record<string, unknown>;
    g.DataTransfer = class {
      files: File[] = [];
      items = { add: (f: File) => this.files.push(f) };
    };
    render(h(App, null, h(PasteToUpload), h(Flow, {})));
    fireEvent.click(screen.getByText('打开'));
    await flush();
    const paste = async () => {
      Object.defineProperty(input(), 'files', {
        writable: true,
        configurable: true,
        value: [],
      });
      const e = new Event('paste', { bubbles: true, cancelable: true });
      Object.defineProperty(e, 'clipboardData', { value: { files: png(1) } });
      await act(async () => {
        document.dispatchEvent(e);
      });
      await flush();
    };
    await paste();
    expect(screen.getByText(/1 张 · 按聊天先后排好/)).toBeTruthy();
    await paste();
    expect(screen.getByText(/2 张 · 按聊天先后排好/)).toBeTruthy();
    delete g.DataTransfer;
    rects.mockRestore();
  });

  it('一次最多 20 张，太大的和不是图片的不收', async () => {
    await openFlow();
    await choose(png(21));
    expect(screen.getByText('一次最多 20 张，已忽略后选的 1 张')).toBeTruthy();
    expect(screen.getByText(/20 张 · 按聊天先后排好/)).toBeTruthy();
    expect(screen.queryByText('粘贴或选图')).toBeNull();
  });

  it('超过 10MB 的忽略', async () => {
    await openFlow();
    await choose(png(1, 11 * 1024 * 1024));
    expect(screen.getByText(/已忽略 1 个/)).toBeTruthy();
    expect(screen.getByText('粘贴截图，或拖到这里')).toBeTruthy();
  });

  it('提交失败后再试：传过的截图不重复上传，幂等键不变', async () => {
    api.uploadImage.mockResolvedValue(101);
    api.create
      .mockRejectedValueOnce({ message: '网络断了' })
      .mockResolvedValueOnce(upload());
    await openFlow();
    await choose(png(1));
    await click('开始识别');
    expect(await screen.findByText('网络断了')).toBeTruthy();
    await click(/开始识别/);
    expect(api.uploadImage).toHaveBeenCalledTimes(1);
    const [a, b] = api.create.mock.calls.map((c) => c[0].idempotencyKey);
    expect(a).toBeTruthy();
    expect(a).toBe(b);
  });
});

describe('识别状态', () => {
  it('有一张不像聊天：去掉后重试', async () => {
    api.detail.mockResolvedValue(
      upload({ status: 4, failCode: 'NOT_CHAT', failImages: [2] }),
    );
    api.retry.mockResolvedValue(upload({ fileIds: [101] }));
    await openFlow(9);
    await click('去掉第 2 张，重试');
    expect(api.retry).toHaveBeenCalledWith(9, [2]);
    expect(screen.getByText('正在识别 1 张截图')).toBeTruthy();
  });

  it('AI 用不了：可以直接记跟进，不带聊天', async () => {
    api.detail.mockResolvedValue(
      upload({ status: 4, failCode: 'AI_UNAVAILABLE' }),
    );
    await openFlow(9);
    await click('直接记跟进');
    expect(onRecord).toHaveBeenCalledWith({
      customerId: 1,
      customerName: 'Gulf Star',
    });
  });

  it('关掉窗口照样等，好了提醒去核对', async () => {
    jest.useFakeTimers();
    try {
      api.detail.mockResolvedValueOnce(upload()).mockResolvedValue(toReview());
      await openFlow(9);
      await click('关闭窗口');
      await act(async () => {
        jest.advanceTimersByTime(3100);
      });
      expect(screen.getByText('聊天识别好了')).toBeTruthy();
      await click('去核对');
      expect(screen.getByText('核对聊天 · Gulf Star')).toBeTruthy();
    } finally {
      jest.useRealTimers();
    }
  });
});

describe('导出文件', () => {
  const file = {
    fileId: 5,
    fileName: 'chat.txt',
    channel: 1,
    count: 186,
    needMine: true,
    names: [
      { name: 'Mia', count: 92 },
      { name: 'Omar', count: 94 },
    ],
    mineCount: 0,
    unknownCount: 0,
    orderExample: '03/12/2026',
  };
  const chooseFile = async (name = 'chat.txt') => {
    await openFlow();
    fireEvent.click(screen.getByText('导出文件'));
    await choose([new File(['x'], name)]);
  };

  it('选好哪个是我们和日期才能继续', async () => {
    api.readFile.mockResolvedValue(file);
    api.importFile.mockResolvedValue(toReview());
    await chooseFile();
    const next = () => screen.getByRole('button', { name: '下一步' });
    fireEvent.click(screen.getByRole('radio', { name: /Mia/ }));
    expect(screen.getByText('选好日期才能继续')).toBeTruthy();
    expect(next().hasAttribute('disabled')).toBe(true);
    fireEvent.click(screen.getByRole('radio', { name: '12 月 3 日' }));
    await click('下一步');
    expect(api.importFile.mock.calls[0][0]).toMatchObject({
      fileId: 5,
      mineName: 'Mia',
      dateOrder: 1,
    });
    expect(screen.getByText('核对聊天 · Gulf Star')).toBeTruthy();
  });

  it('只有一个人说话时可以选都是客户说的', async () => {
    api.readFile.mockResolvedValue({
      ...file,
      names: [{ name: 'Omar', count: 3 }],
      orderExample: undefined,
    });
    api.importFile.mockResolvedValue(toReview());
    await chooseFile();
    fireEvent.click(screen.getByRole('radio', { name: '都是客户说的' }));
    await click('下一步');
    expect(api.importFile.mock.calls[0][0].mineName).toBe('');
  });

  it('阿里文件：渠道自动选上，不用选谁是我们', async () => {
    api.readFile.mockResolvedValue({
      ...file,
      channel: 2,
      needMine: false,
      names: [{ name: 'Omar', count: 35 }],
      count: 64,
      mineCount: 29,
      orderExample: undefined,
    });
    await chooseFile('omar.md');
    expect(
      (
        screen.getByRole('radio', {
          name: '阿里巴巴国际站',
        }) as HTMLInputElement
      ).checked,
    ).toBe(true);
    expect(screen.getByText('35 条')).toBeTruthy();
    expect(screen.getByText('29 条')).toBeTruthy();
    expect(
      screen.getByRole('button', { name: '下一步' }).hasAttribute('disabled'),
    ).toBe(false);
  });

  it('认不出格式：可以改用截图', async () => {
    api.readFile.mockRejectedValue({
      message: '没有认出',
      errorCode: 'CHAT_FORMAT_UNKNOWN',
    });
    await chooseFile();
    expect(screen.getByText('没有认出聊天格式')).toBeTruthy();
    await click('改用截图');
    expect(screen.getByText('粘贴截图，或拖到这里')).toBeTruthy();
  });
});

describe('核对', () => {
  const open = async (u: ChatUpload) => {
    api.detail.mockResolvedValue(u);
    await openFlow(9);
  };
  const saveButton = () =>
    screen.getByRole('button', { name: '保存，去记跟进' });

  it('没选日期不能保存，跳到那一处；选好后保存并带去记跟进', async () => {
    api.save.mockResolvedValue({
      uploadId: 9,
      customerId: 1,
      channel: 1,
      allDuplicate: false,
      savedCount: 2,
      skippedCount: 0,
      dateFrom: '2026-12-10',
      dateTo: '2026-12-13',
      transcript: '聊天',
    });
    await open(toReview());
    expect(screen.getByText('1 处要确认')).toBeTruthy();
    await click('保存，去记跟进');
    expect(api.save).not.toHaveBeenCalled();
    expect(screen.getByText('还有 1 条没有日期，选好才能保存')).toBeTruthy();
    expect(Element.prototype.scrollIntoView).toHaveBeenCalled();
    await click('12-10 周四');
    await click('保存，去记跟进');
    expect(api.save).toHaveBeenCalledWith(9, {
      edits: [
        {
          seq: 1,
          direction: 2,
          date: '2026-12-10',
          time: undefined,
          content: 'Hello',
        },
      ],
      deleted: [],
      contactConfirmed: false,
    });
    expect(onRecord.mock.calls[0][0]).toMatchObject({
      customerId: 1,
      chat: { uploadId: 9, count: 2, transcript: '聊天' },
    });
  });

  it('改内容、换方向、删除都会带上', async () => {
    api.save.mockResolvedValue({ allDuplicate: true });
    await open(
      toReview({
        groups: [],
        messages: [
          { seq: 1, direction: 2, type: 1, content: 'a', date: '2026-12-12' },
          {
            seq: 2,
            direction: 1,
            type: 1,
            content: 'USD 246',
            date: '2026-12-12',
          },
          { seq: 3, direction: 1, type: 1, content: 'x', date: '2026-12-12' },
        ],
      }),
    );
    fireEvent.click(screen.getAllByRole('button', { name: '删除' })[2]);
    fireEvent.click(screen.getByRole('button', { name: '改成客户说的' }));
    fireEvent.click(screen.getAllByRole('button', { name: '改' })[1]);
    fireEvent.change(screen.getByLabelText('内容'), {
      target: { value: 'USD 264' },
    });
    expect(saveButton().hasAttribute('disabled')).toBe(true);
    await click(/完\s*成/);
    await click('保存，去记跟进');
    const body = api.save.mock.calls[0][1];
    expect(body.deleted).toEqual([3]);
    expect(body.edits).toEqual([
      expect.objectContaining({ seq: 1, direction: 1, content: 'a' }),
      expect.objectContaining({ seq: 2, content: 'USD 264' }),
    ]);
    // 全部重复：不带去记跟进
    expect(onRecord).not.toHaveBeenCalled();
  });

  it('聊天对象对不上：勾选确认后才能保存', async () => {
    await open(toReview({ contactMatched: false }));
    expect(saveButton().hasAttribute('disabled')).toBe(true);
    fireEvent.click(screen.getByLabelText('已核对，就是这位客户'));
    expect(saveButton().hasAttribute('disabled')).toBe(false);
  });

  it('可能已上传过：去掉后不保存；跳过的条数写出来', async () => {
    await open(
      toReview({
        skippedCount: 30,
        groups: [],
        messages: [
          {
            seq: 1,
            direction: 1,
            type: 1,
            content: 'Ok',
            date: '2026-12-12',
            maybeDuplicate: true,
          },
          { seq: 2, direction: 1, type: 1, content: 'b', date: '2026-12-12' },
        ],
      }),
    );
    expect(screen.getByText('可能已上传过')).toBeTruthy();
    expect(screen.getByText(/30 条以前上传过，已跳过/)).toBeTruthy();
    await click(/去\s*掉/);
    expect(screen.queryByText('Ok')).toBeNull();
    expect(screen.queryByText(/处要确认/)).toBeNull();
  });

  it('分不清谁说的：选了才能保存', async () => {
    await open(
      toReview({
        groups: [],
        messages: [
          { seq: 1, direction: 0, type: 1, content: 'a', date: '2026-12-08' },
        ],
      }),
    );
    await click('保存，去记跟进');
    expect(api.save).not.toHaveBeenCalled();
    await click(/我\s*们/);
    api.save.mockResolvedValue({ allDuplicate: true });
    await click('保存，去记跟进');
    expect(api.save.mock.calls[0][1].edits[0].direction).toBe(2);
  });

  it('全部上传过：关闭时放弃这次上传', async () => {
    api.abandon.mockResolvedValue(undefined);
    await open(toReview({ messages: [], groups: [], skippedCount: 14 }));
    expect(screen.getByText('这些聊天都已经上传过')).toBeTruthy();
    await click('查看聊天记录');
    expect(api.abandon).toHaveBeenCalledWith(9);
    expect(mockPush).toHaveBeenCalledWith('/customer/list/1');
  });
});

describe('聊天记录', () => {
  const saved = upload({
    status: 3,
    savedAt: '2026-12-21 10:20:00',
    messageCount: 2,
    editedCount: 1,
    dateFrom: '2026-12-12',
    dateTo: '2026-12-13',
  });
  const data = {
    total: 40,
    channelCounts: { 1: 28, 2: 12 },
    messages: [
      {
        id: 1,
        uploadId: 9,
        direction: 1,
        date: '2026-12-12',
        type: 1,
        content: 'I need a quote',
        attachmentId: 101,
      },
      {
        id: 2,
        uploadId: 9,
        direction: 2,
        date: '2026-12-13',
        time: '10:48',
        type: 1,
        content: 'USD 264',
        edited: true,
        original: {
          direction: 2,
          date: '2026-12-13',
          time: '10:48',
          content: 'USD 246',
        },
        attachmentId: 102,
      },
    ],
    uploads: [saved],
    others: [
      upload({
        id: 7,
        status: 6,
        messageCount: 14,
        revokedAt: '2026-12-21 11:05:00',
      }),
      upload({ id: 8, status: 2 }),
    ],
  };
  const props = {
    customerId: 1,
    canUpload: true,
    onUpload: jest.fn(),
    onResume: jest.fn(),
    onChanged: jest.fn(),
  };
  const show = async (over = {}) => {
    render(h(App, null, h(ChatSection, { ...props, ...over })));
    await flush();
  };

  it('分渠道条数、已撤销和待核对的、改过的原文', async () => {
    api.records.mockResolvedValue(data);
    await show();
    expect(screen.getByText('40 条')).toBeTruthy();
    expect(screen.getByText('阿里巴巴国际站 12')).toBeTruthy();
    expect(screen.getByText('业务员上传，可能不完整')).toBeTruthy();
    expect(screen.getByText(/12-21 10:20 上传，12-21 11:05 撤销/)).toBeTruthy();
    await click('去核对');
    expect(props.onResume).toHaveBeenCalledWith(8);
    await click('改过');
    expect(screen.getByText('AI 识别的')).toBeTruthy();
    expect(screen.getByText('USD 246')).toBeTruthy();
  });

  it('加载更早的接在前面', async () => {
    api.records.mockResolvedValueOnce(data).mockResolvedValueOnce({
      ...data,
      messages: [{ ...data.messages[0], id: 3, content: '更早的一条' }],
    });
    await show();
    await click(/加载更早的 30 条/);
    expect(api.records).toHaveBeenLastCalledWith(1, {
      channel: undefined,
      offset: 2,
    });
    const text = screen.getByLabelText('聊天内容').textContent ?? '';
    expect(text.indexOf('更早的一条')).toBeLessThan(
      text.indexOf('I need a quote'),
    );
  });

  it('撤销要先确认', async () => {
    api.records.mockResolvedValue(data);
    api.revoke.mockResolvedValue(undefined);
    await show();
    await click('更多操作');
    fireEvent.click(await screen.findByText('撤销上传'));
    await waitFor(() =>
      expect(screen.getAllByText('撤销这次上传？').length).toBeGreaterThan(0),
    );
    expect(api.revoke).not.toHaveBeenCalled();
    const ok = screen.getAllByRole('button', { name: '撤销上传' });
    await act(async () => {
      fireEvent.click(ok[ok.length - 1]);
    });
    expect(api.revoke).toHaveBeenCalledWith(9);
  });

  it('别人上传的、没有权限的没有撤销和上传', async () => {
    api.records.mockResolvedValue({
      ...data,
      uploads: [{ ...saved, mine: false }],
      others: [],
    });
    await show({ canUpload: false });
    expect(screen.queryByRole('button', { name: '更多操作' })).toBeNull();
    expect(screen.queryByRole('button', { name: '上传聊天' })).toBeNull();
    expect(screen.getByText('看原图')).toBeTruthy();
  });

  it('跳到某次上传：按上传编号取数', async () => {
    api.records.mockResolvedValue(data);
    await show({ focus: { uploadId: 9, nonce: 1 } });
    expect(api.records).toHaveBeenCalledTimes(1);
    expect(api.records).toHaveBeenCalledWith(1, {
      channel: undefined,
      uploadId: 9,
    });
  });

  it('没有聊天、取失败', async () => {
    api.records
      .mockRejectedValueOnce({ message: '网络断了' })
      .mockResolvedValueOnce({
        total: 0,
        channelCounts: {},
        messages: [],
        uploads: [],
        others: [],
      });
    await show();
    expect(screen.getByText(/聊天记录没能加载：网络断了/)).toBeTruthy();
    await click(/重\s*试/);
    expect(screen.getByText('还没有聊天记录')).toBeTruthy();
  });
});

describe('待补聊天', () => {
  const gap = (id: number, ownerId = 1, ownerName = '王芳') => ({
    customerId: id,
    customerName: `客户${id}`,
    ownerId,
    ownerName,
    count: 2,
    lastAt: '2026-12-18 14:02:00',
    lastText: '客户要阶梯价',
  });

  it('自己名下：没有就不显示，有就能直接上传', async () => {
    const onUpload = jest.fn();
    api.myGaps.mockResolvedValueOnce([]);
    const { container, rerender } = render(
      h(MyChatGaps, { reloadKey: 1, onUpload }),
    );
    await flush();
    expect(container.textContent).toBe('');
    api.myGaps.mockResolvedValueOnce([gap(1)]);
    rerender(h(MyChatGaps, { reloadKey: 2, onUpload }));
    await flush();
    expect(screen.getByText('12-18 14:02 · 客户要阶梯价')).toBeTruthy();
    await click('上传聊天');
    expect(onUpload).toHaveBeenCalledWith(1, '客户1');
  });

  it('团队：按负责人看，没有待补的也列 0，先显示 5 位', async () => {
    api.teamGaps.mockResolvedValue([
      ...[1, 2, 3, 4, 5, 6].map((i) => gap(i)),
      gap(7, 2, '陈晨'),
    ]);
    render(
      h(TeamChatGaps, {
        deptId: 3,
        owners: [
          { id: 1, name: '王芳' },
          { id: 2, name: '陈晨' },
          { id: 3, name: '李娜' },
        ],
      }),
    );
    await flush();
    expect(api.teamGaps).toHaveBeenCalledWith(3);
    expect(screen.getByText('全部 7')).toBeTruthy();
    expect(screen.getByText('李娜 0')).toBeTruthy();
    expect(screen.queryByText('客户6')).toBeNull();
    await click('全部查看');
    expect(screen.getByText('客户6')).toBeTruthy();
    fireEvent.click(screen.getByText('陈晨 1'));
    expect(screen.queryByText('客户6')).toBeNull();
    expect(screen.getByText('客户7')).toBeTruthy();
  });
});

/** openspec feedback-1223：长引用默认一行省略，点开看全文，不带动气泡翻原图 */
it('引用可以点开看全文', () => {
  const onClick = jest.fn();
  const quote = '很长的引用'.repeat(60);
  render(
    React.createElement(Bubble, {
      direction: 1,
      type: 1,
      content: 'OK',
      quote,
      onClick,
    }),
  );
  const btn = screen.getByRole('button', { name: new RegExp(quote) });
  expect(btn.getAttribute('aria-expanded')).toBe('false');
  expect(btn.getAttribute('title')).toBe(quote);
  fireEvent.click(btn);
  expect(btn.getAttribute('aria-expanded')).toBe('true');
  expect(onClick).not.toHaveBeenCalled();
});
