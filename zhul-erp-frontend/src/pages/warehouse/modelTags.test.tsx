import { fireEvent, render, screen } from '@testing-library/react';
import { App } from 'antd';
import React, { useState } from 'react';
import { attachmentModels, ModelTags, receiptPhotoLimit } from './components';
import { ReceiptPhotos } from './receipts/dialogs';

jest.mock('@umijs/max', () => ({
  history: { push: jest.fn() },
  Link: () => null,
  request: jest.fn(),
  useAccess: () => ({}),
  useLocation: () => ({ pathname: '/', search: '' }),
  useModel: () => ({ initialState: {} }),
}));

// FileName 没有引入 React（构建时自动注入），测试里换成简单的
jest.mock('@/components/FileName', () => ({
  __esModule: true,
  default: (p: { name?: string }) => p.name ?? null,
}));

const models = ['A', 'B', 'C'].map((model) => ({ brand: 'S', model }));
const file = (id: number) =>
  ({ id, kind: 1, fileName: `${id}.jpg`, url: '' }) as never;
// 从被模拟的模块里取类型：直接 import type 时测试的转换器不认
type ModelTagMap = import('./components').ModelTagMap;
const h = React.createElement;

const seen: { value: ModelTagMap } = { value: {} };
const Tags = () => {
  const [value, setValue] = useState<ModelTagMap>({});
  seen.value = value;
  return h(ModelTags, {
    files: [file(1), file(2)],
    models,
    value,
    onChange: setValue,
  });
};

/** openspec feedback-1223：默认全部型号、每个文件一行，点「修改」才展开 */
it('默认全部型号且不展开；改成部分后只提交改过的文件；至少留一个', () => {
  render(h(App, null, h(Tags)));
  expect(screen.getAllByText('全部 3 个型号')).toHaveLength(2);
  expect(screen.queryByRole('checkbox')).toBeNull();
  expect(attachmentModels([file(1), file(2)], seen.value, models)).toEqual([]);

  fireEvent.click(screen.getByRole('button', { name: '修改 1.jpg 的型号' }));
  expect(screen.getAllByRole('checkbox')).toHaveLength(3);
  fireEvent.click(screen.getByRole('checkbox', { name: 'A' }));
  expect(screen.getByText('2 / 3 个型号')).toBeTruthy();
  fireEvent.click(screen.getByRole('checkbox', { name: 'B' }));
  const last = screen.getByRole('checkbox', { name: 'C' }) as HTMLInputElement;
  expect(last.disabled).toBe(true);
  expect(attachmentModels([file(1), file(2)], seen.value, models)).toEqual([
    { attachmentId: 1, models: [{ brand: 'S', model: 'C' }] },
  ]);
  fireEvent.click(screen.getByRole('button', { name: '收起 1.jpg 的型号' }));
  expect(screen.queryByRole('checkbox')).toBeNull();
});

it('上限：型号数 × 6，至少 20，同品牌同型号只算一个', () => {
  const n = (count: number) =>
    receiptPhotoLimit(
      Array.from({ length: count }, (_, i) => ({ brand: 'S', model: `M${i}` })),
    );
  expect([n(0), n(1), n(3), n(4), n(8)]).toEqual([20, 20, 20, 24, 48]);
  expect(
    receiptPhotoLimit([
      ...['a', 'b', 'c', 'd'].map((model) => ({ brand: 'S', model })),
      { brand: 's', model: 'A' },
    ]),
  ).toBe(24);
});

it('验收照片标题写已传与上限，型号减少后超出时提示先移除', () => {
  const view = (count: number) =>
    h(
      App,
      null,
      h(ReceiptPhotos, {
        files: Array.from({ length: 21 }, (_, i) => file(i + 1)),
        onFiles: () => undefined,
        models: Array.from({ length: count }, (_, i) => ({ model: `M${i}` })),
        tags: {},
        onTags: () => undefined,
      }),
    );
  const r = render(view(4));
  expect(screen.getByText(/21 \/ 24/)).toBeTruthy();
  r.rerender(view(1));
  expect(screen.getByText(/21 \/ 20/)).toBeTruthy();
  expect(screen.getByText('超出上限 1 个，请先移除')).toBeTruthy();
});

/** 标注之后单据的型号变了（直接收货改了实收、换了采购订单）：提交的与界面显示的一致，不把已去掉的型号交上去 */
it('标注后去掉的型号不提交，都去掉了按全部型号', () => {
  const tags = { 1: ['S|A', 'S|B'], 2: ['S|A'] };
  expect(
    attachmentModels([file(1), file(2)], tags, [
      { brand: 'S', model: 'B' },
      { brand: 'S', model: 'C' },
    ]),
  ).toEqual([{ attachmentId: 1, models: [{ brand: 'S', model: 'B' }] }]);
});
