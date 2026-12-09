import { act, fireEvent, render, screen } from '@testing-library/react';
import { App } from 'antd';
import React from 'react';
import { categoryApi } from '../service';
import CategoryPage from './index';

jest.mock('@umijs/max', () => ({
  history: { push: jest.fn(), listen: jest.fn() },
  request: jest.fn(() => Promise.resolve({ data: [] })),
  useAccess: () => ({}),
  useLocation: () => ({ pathname: '/product/category', search: '' }),
  useModel: () => ({ initialState: {} }),
  Link: (p: { children: unknown }) => p.children,
}));
jest.mock('@/utils/dict', () => ({
  useIndustryOptions: () => ({ options: [], labelOf: () => '—' }),
}));
jest.mock('../service', () => ({
  ...jest.requireActual('../service'),
  categoryApi: { tree: jest.fn() },
}));

type Row = {
  id: number;
  categoryCode: string;
  categoryName: string;
  status: number;
  parentId: null;
  children?: Row[];
};

const cat = (id: number, status: number, children?: Row[]): Row => ({
  id,
  categoryCode: `C${id}`,
  categoryName: `品类${id}`,
  status,
  parentId: null,
  children,
});

/** UI-139 第 7 批复审：状态的数量同主卡「共 N 个一级品类」，按选了这个状态会列出的一级品类数 */
it('一级品类下有停用的细分品类时，「已停用」按一级品类数，不按条目数', async () => {
  (categoryApi.tree as jest.Mock).mockResolvedValue([
    // 启用的一级品类，下面两个停用的细分品类：选「已停用」时列出这个一级品类（1 个）
    cat(1, 1, [cat(11, 0), cat(12, 0)]),
    // 停用的一级品类，下面一个停用的细分品类：也只算 1 个
    cat(2, 0, [cat(21, 0)]),
    cat(3, 1),
  ]);
  render(React.createElement(App, null, React.createElement(CategoryPage)));
  await screen.findByText('品类3');

  await act(async () => {
    fireEvent.mouseDown(screen.getByRole('combobox', { name: '状态' }));
  });
  const options = Array.from(
    document.querySelectorAll('.ant-select-item-option-content'),
  ).map((el) => el.textContent);
  expect(options).toEqual(['全部', '启用 · 2', '已停用 · 2']);
});
