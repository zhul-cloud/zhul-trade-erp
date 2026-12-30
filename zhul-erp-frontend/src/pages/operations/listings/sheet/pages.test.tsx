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

/** openspec listing-sheet：运营审核按钮跟缺项和确认走；执行人只复制值，没做完不能提交 */
const mockCalls: { url: string; method?: string; data?: unknown }[] = [];
let mockData: any;
const mockAccess: Record<string, boolean> = {};

jest.mock('@umijs/max', () => ({
  Link: ({ children, to }: { children?: unknown; to: string }) =>
    jest.requireActual('react').createElement('a', { href: to }, children),
  history: { push: jest.fn(), location: { pathname: '/', search: '' } },
  useAccess: () => mockAccess,
  useParams: () => ({ taskId: '7' }),
  useLocation: () => ({ pathname: '/', search: '' }),
  useModel: () => ({ initialState: {} }),
  useIntl: () => ({ formatMessage: (m: { id: string }) => m.id }),
  request: jest.fn((url: string, o?: { method?: string; data?: unknown }) => {
    mockCalls.push({ url, method: o?.method, data: o?.data });
    if (url.endsWith('/progress'))
      return Promise.resolve({
        data: [
          ...(mockData.done as string[]),
          (o?.data as { step: string }).step,
        ],
      });
    return Promise.resolve({ data: mockData });
  }),
}));
jest.mock('@/components/PageTabs/store', () => ({
  tabsActions: { setDirty: jest.fn(), setTitle: jest.fn() },
}));

import { PlatformTaskChips } from '../components';
import ExecuteDetail from '../execute/detail';
import { BatchActions } from './BatchActions';
import PublishedSheet from './PublishedSheet';
import SheetPanel from './SheetPanel';

const h = React.createElement;
const writeText = jest.fn(() => Promise.resolve());
beforeEach(() => {
  // 有的公共组件只引了 React 的类型，测试环境的旧式转换要全局有它
  (globalThis as { React?: unknown }).React = React;
  mockCalls.length = 0;
  writeText.mockClear();
  Object.assign(navigator, { clipboard: { writeText } });
  window.scrollTo = jest.fn();
  for (const k of Object.keys(mockAccess)) delete mockAccess[k];
});
afterEach(cleanup);

const field = (key: string, over = {}) => ({
  key,
  step: 'attrs',
  label: key,
  action: 'copy',
  control: 'text',
  values: ['x'],
  required: false,
  state: 'ok',
  confirmed: false,
  manual: false,
  ai: false,
  internal: false,
  ...over,
});
const sheet = (fields: object[]) => ({
  taskId: 7,
  mode: 'ready',
  status: 2,
  steps: [{ key: 'attrs', title: '平台属性' }],
  categories: [],
  fields,
  media: [],
  templateMissing: [],
  attachments: [],
  estimate: false,
});
const task = {
  id: 7,
  platform: 'alibaba',
  platformLabel: '阿里国际站',
  model: 'DEMO-1',
  status: 1,
  sheetMode: 'ready',
} as unknown as import('../service').ListingTask;

/** 操作按钮放进页头的位置，测试里给一个真实节点 */
const Panel = () => {
  const [slot, setSlot] = React.useState<HTMLElement | null>(null);
  return h(
    App,
    null,
    h('div', { ref: setSlot }),
    h(SheetPanel, { task, slot, onChanged: jest.fn() }),
  );
};

describe('运营发品单', () => {
  it('有待确认的不能审核；逐项确认后带着看到的内容标识提交', async () => {
    mockAccess['operations:listing:edit'] = true;
    mockData = sheet([
      field('标称电压', {
        state: 'confirm',
        signature: 'sig1',
        message: '范围值',
      }),
    ]);
    render(h(Panel));
    const approve = await screen.findByRole('button', { name: /审核通过/ });
    expect((approve as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: '确认 标称电压' }));
    const ready = await screen.findByRole('button', { name: /审核通过/ });
    expect((ready as HTMLButtonElement).disabled).toBe(false);
    fireEvent.click(ready);
    const dialog = await screen.findByRole('dialog');
    fireEvent.click(within(dialog).getByRole('button', { name: /审核通过/ }));
    await waitFor(() =>
      expect(mockCalls.find((c) => c.url.endsWith('/review'))?.data).toEqual({
        confirms: { 标称电压: 'sig1' },
      }),
    );
  });

  it('参考类似产品、填 Other 的按来源一次确认，互不影响', async () => {
    mockAccess['operations:listing:edit'] = true;
    const fill = (key: string, kind: string, sig: string) =>
      field(key, {
        state: 'confirm',
        signature: sig,
        fill: kind,
        source: kind === 'similar' ? 'DEMO-0 的资料' : '没有资料',
      });
    mockData = sheet([
      fill('结构', 'similar', 's1'),
      fill('信号', 'other', 'o1'),
      fill('材质', 'other', 'o2'),
    ]);
    render(h(Panel));
    fireEvent.click(await screen.findByRole('button', { name: /确认这 2 项/ }));
    expect(await screen.findByText('已确认')).toBeTruthy();
    expect(screen.getByRole('button', { name: /确认这 1 项/ })).toBeTruthy();
    expect(
      (screen.getByRole('button', { name: /审核通过/ }) as HTMLButtonElement)
        .disabled,
    ).toBe(true);
  });

  it('产品图集：选类型、加入素材后按顺序保存；尺寸不够的不能加', async () => {
    mockAccess['operations:listing:edit'] = true;
    const media = (key: string, over = {}) => ({
      key,
      video: false,
      reference: false,
      fileName: `${key}.jpg`,
      url: `/${key}.jpg`,
      ...over,
    });
    mockData = {
      ...sheet([field('gallery', { label: '产品图集', action: 'upload' })]),
      media: [
        media('a', { galleryName: 'detail-01.jpg', album: '场景图' }),
        media('b', { name: '01.jpg' }),
        media('c', { galleryProblem: '尺寸不够，至少 600×600' }),
      ],
    };
    render(h(Panel));
    fireEvent.click(await screen.findByRole('button', { name: '选产品图集' }));
    const dialog = await screen.findByRole('dialog');
    const small = within(dialog).getByRole('button', {
      name: '加入图集 c.jpg',
    }) as HTMLButtonElement;
    expect(small.disabled).toBe(true);
    fireEvent.click(
      within(dialog).getByRole('button', { name: '加入图集 b.jpg' }),
    );
    fireEvent.keyDown(
      within(dialog).getByRole('button', { name: /^第 2 张/ }),
      {
        key: 'ArrowLeft',
      },
    );
    fireEvent.click(within(dialog).getByRole('button', { name: /保\s*存/ }));
    await waitFor(() =>
      expect(mockCalls.find((c) => c.url.endsWith('/gallery'))?.data).toEqual({
        items: [
          { media: 'b', album: '细节实拍' },
          { media: 'a', album: '场景图' },
        ],
      }),
    );
  });

  it('品类默认包装默认勾选可以审核，取消勾选后不能审核', async () => {
    mockAccess['operations:listing:edit'] = true;
    mockData = {
      ...sheet([field('package', { source: '品类默认包装' })]),
      estimate: true,
      pack: { weightKg: '2', lengthCm: '30', widthCm: '20', heightCm: '10' },
    };
    render(h(Panel));
    const box = (await screen.findByRole('checkbox', {
      name: /使用品类默认包装/,
    })) as HTMLInputElement;
    const approve = () =>
      screen.getByRole('button', { name: /审核通过/ }) as HTMLButtonElement;
    expect(box.checked).toBe(true);
    expect(approve().disabled).toBe(false);
    fireEvent.click(box);
    expect(approve().disabled).toBe(true);
  });

  it('已发布的可以查看审核时的发品单；没有发品单的不显示按钮', async () => {
    const show = () =>
      render(
        h(
          App,
          null,
          h(PublishedSheet, {
            task: { ...task, status: 2 },
            children: (button: import('react').ReactNode) =>
              h('div', null, '面板', button),
          }),
        ),
      );
    mockData = { ...sheet([]), mode: 'none' };
    const view = show();
    await waitFor(() => expect(mockCalls).toHaveLength(1));
    expect(screen.queryByRole('button')).toBeNull();
    view.unmount();

    mockData = sheet([field('标称电压')]);
    show();
    fireEvent.click(
      await screen.findByRole('button', { name: '查看审核时的发品单' }),
    );
    expect(screen.getByText('标称电压', { selector: 'span' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: /^修改/ })).toBeNull();
    expect(screen.getByRole('button', { name: '收起发品单' })).toBeTruthy();
  });

  it('没有处理权限时只能看，没有修改、确认、审核', async () => {
    mockData = sheet([
      field('标称电压', { state: 'confirm', signature: 'sig1' }),
    ]);
    render(h(Panel));
    await screen.findByText('标称电压', { selector: 'span' });
    expect(screen.queryByRole('button', { name: /审核通过/ })).toBeNull();
    expect(screen.queryByRole('button', { name: /^确认/ })).toBeNull();
    expect(screen.queryByRole('button', { name: /^修改/ })).toBeNull();
  });
});

describe('照单发品', () => {
  const execute = (done: string[]) => ({
    id: 7,
    model: 'DEMO-1',
    platform: 'alibaba',
    platformLabel: '阿里国际站',
    status: 1,
    mine: true,
    storeExisting: false,
    steps: [
      { key: 'check', title: '查重', fields: [] },
      {
        key: 'attrs',
        title: '平台属性',
        fields: [
          {
            key: 'attr.model',
            label: '型号',
            action: 'copy',
            required: true,
            values: ['DEMO-1'],
          },
          {
            key: 'attr.brand',
            label: '品牌名称',
            action: 'copy',
            required: false,
            values: [],
          },
        ],
      },
      { key: 'publish', title: '检查并发布', fields: [] },
    ],
    done,
    images: [],
  });
  const open = () => render(h(App, null, h(ExecuteDetail)));

  it('接着上次没做完的一步；只复制值，留空的没有复制按钮', async () => {
    mockData = execute(['check']);
    open();
    fireEvent.click(await screen.findByRole('button', { name: '复制 型号' }));
    await waitFor(() => expect(writeText).toHaveBeenCalledWith('DEMO-1'));
    expect(await screen.findByText('已复制')).toBeTruthy();
    expect(screen.queryByRole('button', { name: '复制 品牌名称' })).toBeNull();
    expect(screen.getByText('留空，不要填写')).toBeTruthy();
  });

  it('套模板的步骤按顺序列出，内容为空也显示', async () => {
    const data = execute(['check']);
    Object.assign(data.steps[1].fields[1], {
      guide: {
        title: '再套上详情模板',
        steps: ['点「保存商品」', '点「确认」'],
      },
    });
    mockData = data;
    open();
    await screen.findByText('再套上详情模板');
    expect(screen.getAllByRole('listitem').map((x) => x.textContent)).toEqual(
      expect.arrayContaining(['1点「保存商品」', '2点「确认」']),
    );
  });

  it('前面有步骤没做完，不弹提交；做完后编号和链接至少填一项', async () => {
    mockData = execute(['check']);
    const view = open();
    fireEvent.click(await screen.findByRole('button', { name: /提交链接/ }));
    expect(await screen.findByText(/还没做完：检查并发布/)).toBeTruthy();
    expect(screen.queryByRole('dialog')).toBeNull();
    view.unmount();

    mockData = execute(['check', 'attrs']);
    open();
    fireEvent.click(
      await screen.findByRole('button', { name: /已发布，提交链接/ }),
    );
    const dialog = await screen.findByRole('dialog');
    fireEvent.click(within(dialog).getByRole('button', { name: /提\s*交/ }));
    expect(
      await within(dialog).findByText('编号和链接至少填一项', {
        selector: '[role=alert]',
      }),
    ).toBeTruthy();
    expect(mockCalls.some((c) => c.url.endsWith('/submit'))).toBe(false);
  });
});

describe('批量审核', () => {
  it('有单子没处理时，结果弹窗看完关闭后才清选择', async () => {
    mockData = [{ taskId: 7, ok: false, message: '还有 3 项要确认' }];
    const done = jest.fn();
    const selected: any = [
      {
        productId: 1,
        tasks: [
          {
            id: 7,
            productId: 1,
            model: 'DEMO-1',
            platform: 'mic',
            platformLabel: '中国制造网',
            status: 1,
            sheetMode: 'ready',
            sheetStatus: 1,
          },
        ],
      },
    ];
    render(h(App, null, h(BatchActions, { selected, onDone: done })));
    fireEvent.click(screen.getByRole('button', { name: /批量审核/ }));
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByText('还有 3 项要确认')).toBeTruthy();
    expect(done).not.toHaveBeenCalled();
    fireEvent.click(
      within(dialog).getByRole('button', { name: /close|关闭/i }),
    );
    expect(done).toHaveBeenCalledTimes(1);
  });
});

describe('其他平台标签', () => {
  const t = (id: number, platform: string, over = {}): any => ({
    id,
    platform,
    platformLabel: platform === 'site' ? `独立站 · 演示站点 ${id}` : '社媒',
    status: 1,
    needMedia: true,
    ...over,
  });
  const texts = (tasks: any[]) => {
    const { container } = render(h(PlatformTaskChips, { tasks }));
    return [...container.querySelectorAll('[title]')].map((x) => x.textContent);
  };

  it('状态相同合并、只写「独立站」；放不下就分开；站点状态不同才写站点名', () => {
    expect(texts([t(1, 'site'), t(2, 'social')])).toEqual([
      '独立站、社媒 素材待补',
    ]);
    cleanup();
    const long = { status: 2, needReplace: true };
    expect(texts([t(1, 'site', long), t(2, 'social', long)])).toEqual([
      '独立站 待替换素材',
      '社媒 待替换素材',
    ]);
    cleanup();
    expect(texts([t(1, 'site'), t(2, 'site', { status: 6 })])).toEqual([
      '独立站 · 演示站点 1 素材待补',
      '独立站 · 演示站点 2 资料待补',
    ]);
  });
});
