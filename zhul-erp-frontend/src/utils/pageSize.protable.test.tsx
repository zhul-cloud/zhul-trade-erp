import { ProTable } from '@ant-design/pro-components';
import { render, screen, waitFor } from '@testing-library/react';
import { createElement as h, useState } from 'react';
import { usePagination } from './pageSize';

jest.mock('@umijs/max', () => ({
  useLocation: () => ({ pathname: '/product/brands' }),
}));

// 有 jest.mock 时测试文件先经 babel 改写，React 默认导入会被改名，JSX 找不到 React，所以这里用 createElement
/** 回归：品牌、登录日志等 ProTable 页首次取到数据时，控制台不得报「渲染 ProTable 时更新了页面组件」 */
const Page = () => {
  const pager = usePagination(20);
  const [total, setTotal] = useState<number>();
  return h(
    'div',
    null,
    h('span', null, `共 ${total ?? '—'} 条`),
    h(ProTable<{ id: number; name: string }>, {
      rowKey: 'id',
      columns: [{ title: '名称', dataIndex: 'name' }],
      search: false,
      options: false,
      toolBarRender: false,
      pagination: pager,
      request: async () => {
        setTotal(2);
        return {
          data: [
            { id: 1, name: 'ABB' },
            { id: 2, name: 'Siemens' },
          ],
          total: 2,
          success: true,
        };
      },
    }),
  );
};

describe('ProTable + usePagination', () => {
  it('首次加载不在 ProTable 渲染期间更新页面组件', async () => {
    const errors: string[] = [];
    const spy = jest
      .spyOn(console, 'error')
      .mockImplementation((...args: unknown[]) => {
        errors.push(args.map(String).join(' '));
      });
    render(h(Page));
    await waitFor(() => expect(screen.getByText('Siemens')).toBeTruthy());
    await waitFor(() => expect(screen.getByText('共 2 条')).toBeTruthy());
    spy.mockRestore();
    expect(
      errors.filter((e) => e.includes('Cannot update a component')),
    ).toEqual([]);
  });
});
