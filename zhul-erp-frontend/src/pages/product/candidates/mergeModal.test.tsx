import { act, fireEvent, render, screen } from '@testing-library/react';
import { App } from 'antd';
import React from 'react';
import { MergeModal } from './index';

/** spec product/product-candidate「并入时确认品牌写法」 */
jest.mock('@umijs/max', () => ({
  Link: () => null,
  request: jest.fn(),
  useAccess: () => ({}),
}));
jest.mock('../service', () => ({
  ...jest.requireActual('../service'),
  productApi: {
    search: jest.fn(() =>
      Promise.resolve([
        { id: 77, brandName: 'LS Electric', mpnDisplay: 'SV004iG5A-4' },
      ]),
    ),
  },
}));

const setup = async (c: { brandId: number | null; brandName?: string }) => {
  const onSubmit = jest.fn();
  render(
    // 用了 jest.mock 的测试文件不能写 JSX（转换后找不到 React）
    React.createElement(
      App,
      null,
      React.createElement(MergeModal, {
        open: true,
        candidate: {
          id: 5,
          mpnRaw: 'SV004iG5A-4',
          brandText: 'LS INDUSTRIAL SYSTEMS',
          ...c,
        } as never,
        onClose: () => undefined,
        onSubmit,
      }),
    ),
  );
  await act(async () => undefined);
  fireEvent.mouseDown(screen.getByRole('combobox', { name: '商品' }));
  fireEvent.click(await screen.findByTitle('LS Electric · SV004iG5A-4'));
  return onSubmit;
};
const ok = () =>
  screen.getByRole('button', { name: /^并\s*入$/ }) as HTMLButtonElement;

it('品牌没认出：不预选，回答后才能并入', async () => {
  const onSubmit = await setup({ brandId: null });
  expect(ok().disabled).toBe(true);
  fireEvent.click(screen.getByRole('radio', { name: /是，同一品牌/ }));
  fireEvent.click(ok());
  expect(onSubmit).toHaveBeenCalledWith(77, undefined, true);
});

it('AI 记为 Others 的同样要回答', async () => {
  const onSubmit = await setup({ brandId: 9, brandName: 'Others' });
  fireEvent.click(screen.getByRole('radio', { name: /^不是/ }));
  fireEvent.click(ok());
  expect(onSubmit).toHaveBeenCalledWith(77, undefined, false);
});

it('品牌已认出：不询问', async () => {
  const onSubmit = await setup({ brandId: 8, brandName: 'LS Electric' });
  expect(screen.queryByText(/另一种写法/)).toBeNull();
  fireEvent.click(ok());
  expect(onSubmit).toHaveBeenCalledWith(77, undefined, undefined);
});
