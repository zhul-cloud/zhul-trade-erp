import { act, fireEvent, render, screen } from '@testing-library/react';
import { request } from '@umijs/max';
import { App } from 'antd';
import React, { useState } from 'react';
import { ItemPhotos, ItemPhotosLink } from './ItemPhotos';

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

// 缩略图不取真实文件，jsdom 也没有 URL.createObjectURL
jest.mock('@/utils/fileLink', () => ({
  ...jest.requireActual('@/utils/fileLink'),
  fileUrl: () => Promise.reject(new Error('no file')),
}));

const h = React.createElement;
const photo = (id: number, mine = true) => ({
  id,
  kind: 1,
  fileName: `${id}.jpg`,
  fileSize: 1,
  contentType: 'image/jpeg',
  mine,
});
const HINT = /不要带供应商名称/;
const calls: { url: string; method?: string; data?: unknown }[] = [];
let nextId = 100;

const Area = ({ count, editable }: { count: number; editable?: boolean }) => {
  const [photos, setPhotos] = useState(
    Array.from({ length: count }, (_, i) => photo(i + 1, i > 0)),
  );
  return h(ItemPhotos, {
    taskId: 5,
    itemId: 7,
    model: 'M1',
    photos: photos as never,
    editable,
    onChange: (update) => setPhotos((p) => update(p as never) as never),
  });
};
const show = (count: number, editable = true) =>
  render(h(App, null, h(Area, { count, editable })));

beforeEach(() => {
  calls.length = 0;
  nextId = 100;
  (request as jest.Mock).mockImplementation(
    (url: string, opts?: { method?: string; data?: any }) => {
      if (url.endsWith('/url'))
        return Promise.resolve({ data: { url: 'blob:x' } });
      calls.push({ url, method: opts?.method, data: opts?.data });
      if (url === '/api/v1/attachments')
        return Promise.resolve({ data: photo(nextId++) });
      if (url.endsWith('/photos'))
        return Promise.resolve({
          data: opts?.data.attachmentIds.map((id: number) => photo(id)),
        });
      return Promise.resolve({ data: [] });
    },
  );
});

describe('我的询价的实物图（openspec feedback-1223-flow）', () => {
  it('没有实物图时提醒不带供应商信息，一次选多张合成一次提交', async () => {
    jest.useFakeTimers();
    try {
      const { container } = show(0);
      expect(screen.getByText(HINT)).toBeTruthy();
      expect(screen.getByText('0 / 20')).toBeTruthy();
      const input = container.querySelector('input[type=file]') as Element;
      const file = (n: string) => new File(['x'], n, { type: 'image/jpeg' });
      await act(async () => {
        fireEvent.change(input, {
          target: { files: [file('a.jpg'), file('b.jpg')] },
        });
        await jest.advanceTimersByTimeAsync(50);
      });
      await act(async () => {
        await jest.advanceTimersByTimeAsync(1000);
      });
      const saved = calls.filter((c) => c.url.endsWith('/items/7/photos'));
      expect(saved).toHaveLength(1);
      expect(saved[0].data).toEqual({ attachmentIds: [100, 101] });
      expect(screen.getByText('2 / 20')).toBeTruthy();
      // 有图后保密提示仍直接显示：补传同样会发给客户
      expect(screen.getByText(HINT).hidden).toBe(false);
    } finally {
      jest.useRealTimers();
    }
  });

  it('只能删除自己传的，删除前确认', async () => {
    show(2);
    expect(screen.queryByRole('button', { name: '删除 1.jpg' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: '删除 2.jpg' }));
    expect(calls).toHaveLength(0);
    await act(async () => {
      fireEvent.click(await screen.findByRole('button', { name: /^删\s?除$/ }));
    });
    expect(calls[0]).toMatchObject({
      method: 'DELETE',
      url: expect.stringMatching(/tasks\/5\/items\/7\/photos\/2$/),
    });
    expect(screen.getByText('1 / 20')).toBeTruthy();
  });

  it('满 20 张不能再传，超过 10 张先收起', () => {
    const { container } = show(20);
    expect(screen.getByText(/已满 20 张/)).toBeTruthy();
    expect(container.querySelector('input[type=file]')).toBeNull();
    expect(screen.getAllByRole('button', { name: /^预览/ })).toHaveLength(10);
    fireEvent.click(screen.getByRole('button', { name: '+10' }));
    expect(screen.getAllByRole('button', { name: /^预览/ })).toHaveLength(20);
  });

  it('不能修改时：有图只读，没图不显示', () => {
    const { container, unmount } = show(2, false);
    expect(container.querySelector('input[type=file]')).toBeNull();
    expect(screen.queryByRole('button', { name: /^删除/ })).toBeNull();
    unmount();
    show(0, false);
    expect(screen.queryByText('实物图')).toBeNull();
  });
});

it('询盘详情：显示张数，点开看全部，可以下载', async () => {
  render(
    h(
      App,
      null,
      h(ItemPhotosLink, {
        model: 'M1',
        photos: [photo(1), photo(2), photo(3)] as never,
      }),
      h(ItemPhotosLink, { model: 'M2', photos: [] }),
    ),
  );
  fireEvent.click(screen.getByRole('button', { name: '实物图 3' }));
  expect(await screen.findByText('实物图 · M1')).toBeTruthy();
  expect(screen.getAllByRole('button', { name: /^预览/ })).toHaveLength(3);
  expect(screen.getByRole('button', { name: '全部下载' })).toBeTruthy();
  expect(screen.getByRole('button', { name: '下载 2.jpg' })).toBeTruthy();
});

it('断网没保存时留着重试，不用重新选图；被业务拒绝时只提示', async () => {
  jest.useFakeTimers();
  try {
    const base = (request as jest.Mock).getMockImplementation();
    let fail: unknown = new Error('网络超时');
    (request as jest.Mock).mockImplementation((url: string, opts?: unknown) =>
      fail && url.endsWith('/photos')
        ? Promise.reject(fail)
        : base?.(url, opts),
    );
    const { container } = show(0);
    const pick = async () => {
      await act(async () => {
        fireEvent.change(
          container.querySelector('input[type=file]') as Element,
          {
            target: {
              files: [new File(['x'], 'a.jpg', { type: 'image/jpeg' })],
            },
          },
        );
        await jest.advanceTimersByTimeAsync(1000);
      });
    };
    await pick();
    expect(screen.getByText(/1 张实物图没有保存：网络超时/)).toBeTruthy();
    fail = undefined;
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: /重\s?试/ }));
    });
    expect(screen.getByText('1 / 20')).toBeTruthy();
    expect(screen.queryByText(/没有保存/)).toBeNull();

    fail = {
      message: '每个型号最多 20 张实物图',
      info: { errorCode: 500 },
    };
    await pick();
    expect(screen.queryByRole('button', { name: /重\s?试/ })).toBeNull();
    expect(screen.getByText('1 / 20')).toBeTruthy();
  } finally {
    jest.useRealTimers();
  }
});
