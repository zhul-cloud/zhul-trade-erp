import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import { App } from 'antd';
import React from 'react';
import { PaneContext } from '@/components/PageTabs/hooks';
import { DocFilesCard, INTERNAL_REMARK } from './index';

jest.mock('@umijs/max', () => ({
  request: jest.fn(),
  history: { push: jest.fn() },
}));
jest.mock('@/components/PageTabs/store', () => ({
  tabsActions: { setDirty: jest.fn() },
}));
// FileName 用自动 JSX 运行时（不引入 React），测试环境按经典运行时编译会报错，这里换成纯文字
jest.mock('@/components/FileName', () => ({
  __esModule: true,
  default: (p: { name: string }) =>
    require('react').createElement('span', null, p.name),
}));
jest.mock('@/pages/warehouse/service', () => ({
  ...jest.requireActual('@/pages/warehouse/service'),
  attachmentApi: { blobUrl: jest.fn(), upload: jest.fn() },
}));

const { attachmentApi } = jest.requireMock('@/pages/warehouse/service') as {
  attachmentApi: { blobUrl: jest.Mock };
};

const { tabsActions } = jest.requireMock('@/components/PageTabs/store') as {
  tabsActions: { setDirty: jest.Mock };
};
const h = React.createElement;

const last = () => {
  const calls = tabsActions.setDirty.mock.calls;
  return calls.length ? calls[calls.length - 1][1] : undefined;
};

const mount = (onRemark: (r: string) => Promise<unknown>) =>
  render(
    h(
      App,
      null,
      h(
        PaneContext.Provider,
        { value: { entryKey: 'e1', active: true } },
        h(DocFilesCard, {
          remark: '原备注',
          editable: true,
          onRemark,
          onChanged: () => {},
        }),
      ),
    ),
  );

const edit = (text: string) => {
  const open = screen.queryByRole('button', { name: '编辑备注' });
  if (open) fireEvent.click(open);
  fireEvent.change(screen.getByRole('textbox', { name: '备注' }), {
    target: { value: text },
  });
};

beforeEach(() => tabsActions.setDirty.mockClear());

/** audit UI-052：附件卡里改了备注还没保存，登记到所属标签；保存成功或取消后撤销 */
it('备注改了未保存时登记未保存，保存成功后撤销', async () => {
  const onRemark = jest.fn().mockResolvedValue(undefined);
  mount(onRemark);
  edit('原备注');
  expect(last()).not.toBe(true);
  edit('新备注');
  expect(last()).toBe(true);
  fireEvent.click(screen.getByRole('button', { name: /保\s*存/ }));
  await waitFor(() => expect(onRemark).toHaveBeenCalledWith('新备注'));
  await waitFor(() => expect(last()).toBe(false));
});

it('保存失败时仍保持未保存，取消编辑后撤销', async () => {
  const onRemark = jest.fn().mockRejectedValue(new Error('网络断开'));
  mount(onRemark);
  fireEvent.click(screen.getByRole('button', { name: '编辑备注' }));
  fireEvent.change(screen.getByRole('textbox', { name: '备注' }), {
    target: { value: '新备注' },
  });
  fireEvent.click(screen.getByRole('button', { name: /保\s*存/ }));
  await waitFor(() => expect(onRemark).toHaveBeenCalled());
  expect(screen.getByRole('textbox', { name: '备注' })).toBeTruthy();
  expect(last()).toBe(true);
  fireEvent.click(screen.getByRole('button', { name: /取\s*消/ }));
  expect(last()).toBe(false);
});

it('备注字数和「取消」「保存」在同一行，不再用压在按钮上的 showCount（UI-139 第 6 批）', () => {
  mount(jest.fn().mockResolvedValue(undefined));
  edit('新备注');
  const count = screen.getByText('3 / 500');
  const save = screen.getByRole('button', { name: /保\s*存/ });
  expect(count.parentElement).toBe(save.parentElement);
  expect(document.querySelector('.ant-input-data-count')).toBeNull();
});

// ---------------------------------------------------------------- UI-139 C14：附件卡统一写法

const file = (id: number, kind: number, fileName: string) => ({
  id,
  kind,
  fileName,
  fileSize: 1,
  contentType: '',
});

const mountFiles = (props: Record<string, unknown>) =>
  render(
    h(
      App,
      null,
      h(
        PaneContext.Provider,
        { value: { entryKey: 'e2', active: true } },
        h(DocFilesCard, {
          editable: true,
          onRemark: jest.fn(),
          onChanged: () => {},
          ...props,
        }),
      ),
    ),
  );

it('支持的格式不常显，删除是悬停出现的图标按钮，不是常显的红字', () => {
  mountFiles({
    ownerType: 'PAYMENT',
    files: [file(1, 3, '水单.pdf')],
    onAttach: jest.fn(),
    onRemove: jest.fn(),
  });
  expect(screen.queryByText(/可以上传图片/)).toBeNull();
  expect(screen.getByText('上传')).toBeTruthy();
  const del = screen.getByRole('button', { name: '删除 水单.pdf' });
  expect(del.className).toContain('zhul-file-del');
  expect(screen.queryByText('删除')).toBeNull();
});

it('附件不能改时在上传入口的位置写原因', () => {
  mountFiles({
    ownerType: 'SHIPMENT',
    files: [],
    filesEditable: false,
    filesLockedReason: '已入库，附件不能再改',
    onAttach: jest.fn(),
    onRemove: jest.fn(),
  });
  expect(screen.getByText('已入库，附件不能再改')).toBeTruthy();
  expect(screen.queryByText('上传')).toBeNull();
});

it('分组：上传在卡片右上角，没有附件的组不占位、不写「暂无」', () => {
  const group = (label: string, files: ReturnType<typeof file>[]) => ({
    label,
    ownerType: 'RECEIPT' as const,
    files,
    editable: true,
    onAttach: jest.fn(),
    onRemove: jest.fn(),
  });
  const { unmount } = mountFiles({
    groups: [group('验收照片', [file(2, 3, '验收.pdf')])],
  });
  // 只有一组能上传：直接写「上传验收照片」
  expect(screen.getByText(/上传验收照片/)).toBeTruthy();
  expect(screen.getByText('验收.pdf')).toBeTruthy();
  unmount();
  mountFiles({
    groups: [group('验收照片', []), group('不良照片', [])],
  });
  expect(screen.queryByText('暂无')).toBeNull();
  expect(screen.queryByText('验收照片')).toBeNull();
  // 两组都能上传：一个「上传」入口，下拉选组
  expect(screen.getByText('上传')).toBeTruthy();
});

it('分组：下拉选中哪组就点开哪组的选择文件（键盘选中菜单项也能上传）', async () => {
  const group = (label: string) => ({
    label,
    ownerType: 'RECEIPT' as const,
    files: [],
    editable: true,
    onAttach: jest.fn(),
    onRemove: jest.fn(),
  });
  const { container } = mountFiles({
    groups: [group('验收照片'), group('不良照片')],
  });
  const inputs =
    container.querySelectorAll<HTMLInputElement>('input[type="file"]');
  expect(inputs.length).toBe(2);
  const clicks = [jest.fn(), jest.fn()];
  inputs.forEach((el, i) => {
    el.click = clicks[i];
  });
  fireEvent.click(screen.getByText('上传'));
  fireEvent.click(await screen.findByText('不良照片'));
  expect(clicks[0]).not.toHaveBeenCalled();
  expect(clicks[1]).toHaveBeenCalledTimes(1);
});

it('图片缩略图取不到时显示「无法预览」', async () => {
  attachmentApi.blobUrl.mockRejectedValueOnce(new Error('404'));
  mountFiles({
    ownerType: 'REFUND',
    files: [file(3, 1, 'refund-slip.png')],
    onAttach: jest.fn(),
    onRemove: jest.fn(),
  });
  expect(await screen.findByText('无法预览')).toBeTruthy();
});

it('取到的文件显示不出来（文件缺失、格式坏了）也显示「无法预览」', async () => {
  // jsdom 没有 revokeObjectURL；卸载时 MediaTile 会释放取到的地址
  Object.assign(URL, { revokeObjectURL: jest.fn() });
  attachmentApi.blobUrl.mockResolvedValueOnce('blob:broken');
  const view = mountFiles({
    ownerType: 'PAYMENT',
    files: [file(4, 1, 'proof.png')],
    onAttach: jest.fn(),
    onRemove: jest.fn(),
  });
  await waitFor(() =>
    expect(view.container.querySelector('img')).not.toBeNull(),
  );
  expect(screen.queryByText('无法预览')).toBeNull();
  act(() => {
    fireEvent.error(view.container.querySelector('img') as HTMLImageElement);
  });
  expect(screen.getByText('无法预览')).toBeTruthy();
});

/** UI-139 第 7 批：其他收入的「说明」必填，卡片用同一个叫法，清空时保存置灰 */
it('remarkLabel 与 remarkRequired：用单据自己的叫法，清空不能保存', () => {
  const onRemark = jest.fn().mockResolvedValue(undefined);
  render(
    h(
      App,
      null,
      h(
        PaneContext.Provider,
        { value: { entryKey: 'e1', active: true } },
        h(DocFilesCard, {
          remark: '信保返点',
          remarkLabel: '说明',
          remarkRequired: true,
          editable: true,
          onRemark,
          onChanged: () => {},
        }),
      ),
    ),
  );
  // 没有附件组时标题只写叫法本身（develop 的规则），有附件组时为「说明与附件」
  expect(screen.getByText('说明', { selector: 'b' })).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: '编辑说明' }));
  fireEvent.change(screen.getByRole('textbox', { name: '说明' }), {
    target: { value: '  ' },
  });
  expect(screen.getByText('请填写说明')).toBeTruthy();
  const save = screen.getByRole('button', {
    name: '保 存',
  }) as HTMLButtonElement;
  expect(save.disabled).toBe(true);
  expect(onRemark).not.toHaveBeenCalled();
});

/** 报价单、PI 的内部备注（UI-139 第 8 批，原型 R55）：有内容时顶部写「客户看不到」，为空时只写「没有内部备注」 */
it('remarkHint：内部备注有内容时提示客户看不到，为空时写没有内部备注', () => {
  const { unmount } = mountFiles({
    ...INTERNAL_REMARK,
    remark: '底价 USD 420',
  });
  expect(screen.getByText('客户看不到')).toBeTruthy();
  expect(screen.getByText('底价 USD 420')).toBeTruthy();
  unmount();
  mountFiles({ ...INTERNAL_REMARK, remark: '' });
  expect(screen.queryByText('客户看不到')).toBeNull();
  expect(screen.getByText('没有内部备注')).toBeTruthy();
});

/**
 * 内部备注的读屏名与提示叫「内部备注」，不和基本信息里印在单据上的备注混淆；标题仍是「备注与附件」；
 * 编辑时「客户看不到」写在字数左侧，正在打字时也看得到（UI-139 第 8 批复审）
 */
it('remarkName：内部备注的读屏名、保存提示叫内部备注，编辑时仍提示客户看不到', async () => {
  const onRemark = jest.fn().mockResolvedValue(undefined);
  mountFiles({
    ...INTERNAL_REMARK,
    remark: '底价 USD 420',
    ownerType: 'QUOTATION',
    files: [],
    onAttach: jest.fn(),
    onRemove: jest.fn(),
    onRemark,
  });
  expect(screen.getByText('备注与附件', { selector: 'b' })).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: '编辑内部备注' }));
  const box = screen.getByRole('textbox', { name: '内部备注' });
  const hint = screen.getByText('客户看不到');
  const save = screen.getByRole('button', { name: /保\s*存/ });
  expect(hint.parentElement).toBe(save.parentElement);
  fireEvent.change(box, { target: { value: '底价 USD 400' } });
  fireEvent.click(save);
  await waitFor(() => expect(onRemark).toHaveBeenCalledWith('底价 USD 400'));
  expect(await screen.findByText('内部备注已保存')).toBeTruthy();
});
