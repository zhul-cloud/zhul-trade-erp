import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { App } from 'antd';
import React from 'react';
import PhotoPicker from './PhotoPicker';

jest.mock('@umijs/max', () => ({ request: jest.fn() }));

const photo = (ref: string, auto = false) => ({
  ref,
  url: `https://example.com/${ref}.png`,
  fileName: ref,
  auto,
});

const data = (mode: 'AUTO' | 'MANUAL') => ({
  selected: [photo('m1', true)],
  mode,
  unavailable: 0,
  groups: [{ name: '营销实拍', photos: [photo('m1', true), photo('m2')] }],
});

const open = (
  d: ReturnType<typeof data>,
  onSave: jest.Mock,
  canRestoreAuto = true,
) =>
  render(
    React.createElement(
      App,
      null,
      React.createElement(PhotoPicker, {
        open: true,
        title: '选择照片',
        canRestoreAuto,
        load: () => Promise.resolve(d),
        onSave,
        onClose: () => {},
      }),
    ),
  );

const ok = () =>
  fireEvent.click(screen.getByRole('button', { name: /确\s*定/ }));

test('自动带的照片原样确定：仍是自动，不固定成手动选择', async () => {
  const onSave = jest.fn().mockResolvedValue(undefined);
  open(data('AUTO'), onSave);
  await screen.findByText('营销实拍');
  ok();
  await waitFor(() => expect(onSave).toHaveBeenCalledWith(null));
});

test('加选一张后确定：按顺序保存选的照片', async () => {
  const onSave = jest.fn().mockResolvedValue(undefined);
  open(data('AUTO'), onSave);
  fireEvent.click(await screen.findByRole('button', { name: '选择 m2' }));
  ok();
  await waitFor(() => expect(onSave).toHaveBeenCalledWith(['m1', 'm2']));
});

test('发货清单一张不选：不附商品图', async () => {
  const onSave = jest.fn().mockResolvedValue(undefined);
  open(data('MANUAL'), onSave, false);
  fireEvent.click(await screen.findByRole('button', { name: '从已选去掉 m1' }));
  ok();
  await waitFor(() => expect(onSave).toHaveBeenCalledWith(null));
});
