import {
  act,
  fireEvent,
  render,
  renderHook,
  screen,
} from '@testing-library/react';
import { App } from 'antd';
import React from 'react';
import { inquiryApi } from '../shared/service';
import { isPlateImage, TileMenu, useAttachmentKind } from './attachmentKind';

type InquiryAttachment = import('../shared/service').InquiryAttachment;

jest.mock('@umijs/max', () => ({
  request: jest.fn().mockResolvedValue({ code: 0, data: '' }),
  useModel: () => ({ initialState: {} }),
  history: { push: jest.fn() },
}));
jest.mock('../shared/FilePreview', () => ({ FileTile: () => null }));

const file = (fileName: string, fileSize = 1000) =>
  ({ id: 5, fileName, fileSize }) as InquiryAttachment;
const show = (f: InquiryAttachment, count = 0) => {
  const onChanged = jest.fn();
  const Tile = () => {
    const { plateMenu } = useAttachmentKind(1, onChanged, jest.fn());
    return React.createElement(TileMenu, {
      menu: plateMenu(f, count),
      height: 72,
      label: '操作',
    });
  };
  render(React.createElement(App, null, React.createElement(Tile)));
  return onChanged;
};
const openMenu = () =>
  act(async () => {
    fireEvent.click(screen.getByRole('button', { name: '操作' }));
  });

beforeEach(() => {
  jest
    .spyOn(inquiryApi, 'changeKind')
    .mockReset()
    .mockResolvedValue(undefined as never);
});

it('只有 JPG、PNG 有「转为铭牌图片」', () => {
  expect(['a.JPG', 'b.jpeg', 'c.png'].every((n) => isPlateImage(file(n)))).toBe(
    true,
  );
  expect(isPlateImage(file('d.pdf'))).toBe(false);
  show(file('d.pdf'));
  expect(screen.queryByRole('button', { name: '操作' })).toBeNull();
});

it('转为铭牌图片前先确认没有客户信息', async () => {
  const f = file('a.jpg');
  const onChanged = show(f);
  await openMenu();
  await act(async () => {
    fireEvent.click(await screen.findByText('转为铭牌图片'));
  });
  expect(inquiryApi.changeKind).not.toHaveBeenCalled();
  expect(await screen.findByText(/请确认没有客户信息/)).toBeTruthy();
  await act(async () => {
    fireEvent.click(screen.getByRole('button', { name: '转为铭牌图片' }));
  });
  expect(inquiryApi.changeKind).toHaveBeenCalledWith(1, 5, true);
  expect(onChanged).toHaveBeenCalledWith(f, true);
});

it.each([
  [file('a.jpg', 11 * 1024 * 1024), 0, '超过 10MB，不能作为铭牌图片'],
  [file('a.jpg'), 20, '铭牌图片已满 20 个'],
])('不能转时写明原因', async (f, count, reason) => {
  show(f, count);
  await openMenu();
  const text = await screen.findByText(reason);
  expect(text.closest('[aria-disabled="true"]')).toBeTruthy();
});

it('转为询盘附件直接生效', async () => {
  const onChanged = jest.fn();
  const { result } = renderHook(
    () => useAttachmentKind(1, onChanged, jest.fn()),
    {
      wrapper: ({ children }) => React.createElement(App, null, children),
    },
  );
  await act(async () => {
    await result.current.toAttachment(file('a.jpg'));
  });
  expect(inquiryApi.changeKind).toHaveBeenCalledWith(1, 5, false);
  expect(onChanged).toHaveBeenCalled();
});
