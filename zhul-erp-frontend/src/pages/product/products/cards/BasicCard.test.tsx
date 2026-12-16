import { fireEvent, render, screen } from '@testing-library/react';
import { App } from 'antd';
import React from 'react';
import { brandApi, categoryApi, seriesApi } from '../../service';
import { BasicCard } from './BasicCard';

/** openspec others-product-rebrand：被引用的商品品牌锁定，品牌是 Others 的例外 */
jest.mock('../../service', () => ({
  ...jest.requireActual('../../service'),
  brandApi: { options: jest.fn() },
  categoryApi: { options: jest.fn() },
  seriesApi: { options: jest.fn() },
}));

const edit = async (brandName: string, usageCount: number) => {
  (brandApi.options as jest.Mock).mockResolvedValue([{ id: 1, brandName }]);
  (categoryApi.options as jest.Mock).mockResolvedValue([]);
  (seriesApi.options as jest.Mock).mockResolvedValue([]);
  render(
    React.createElement(
      App,
      null,
      React.createElement(BasicCard, {
        product: {
          id: 5,
          brandId: 1,
          brandName,
          categoryId: 2,
          mpnRaw: '25B-A2P5N104',
          usageCount,
        } as never,
        readOnly: false,
        onChanged: () => undefined,
      }),
    ),
  );
  fireEvent.click(screen.getByRole('button', { name: '编辑基本信息' }));
  const mpn = await screen.findByDisplayValue('25B-A2P5N104');
  const brand = document.querySelector('#brandId');
  return [brand, mpn].map((el) => (el as HTMLInputElement).disabled);
};

it('品牌是 Others：被引用后品牌仍可改并提示会锁定，型号锁定', async () => {
  expect(await edit('Others', 3)).toEqual([false, true]);
  expect(
    screen.queryByText('商品已被引用，改为真实品牌后会锁定'),
  ).not.toBeNull();
});

it('其他品牌：被引用后品牌和型号都锁定', async () => {
  expect(await edit('Allen-Bradley', 3)).toEqual([true, true]);
});
