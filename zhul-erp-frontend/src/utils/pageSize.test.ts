import { act, renderHook } from '@testing-library/react';
import { createElement } from 'react';
import { PAGER_STYLE, usePageSize, usePagination } from './pageSize';

jest.mock('@umijs/max', () => ({
  useLocation: () => ({ pathname: '/product/brands' }),
}));

const flush = () => new Promise((r) => setTimeout(r, 0));

/**
 * ProTable 在 setState 的更新函数里同步调 pagination.onChange（首次取到 total 时也会调，条数不变）。
 * 条数不变时不得 setState；变了也要推到微任务里，免得在 ProTable 渲染期间更新页面组件。
 */
describe('usePagination', () => {
  beforeEach(() => window.localStorage.clear());

  it('条数不变时 onChange 不触发重渲染', async () => {
    let renders = 0;
    const { result } = renderHook(() => {
      renders += 1;
      return usePagination(20);
    });
    const before = renders;
    act(() => result.current.onChange(1, 20));
    await act(flush);
    expect(renders).toBe(before);
    expect(result.current.pageSize).toBe(20);
  });

  it('条数变化推迟到微任务后生效，并记到本地', async () => {
    const { result } = renderHook(() => usePagination(20));
    result.current.onChange(1, 50);
    // 同步阶段不改状态
    expect(result.current.pageSize).toBe(20);
    await act(flush);
    expect(result.current.pageSize).toBe(50);
    expect(window.localStorage.getItem('zhul:pageSize:/product/brands')).toBe(
      '50',
    );
  });

  it('传路由模板时按模板记，不按地址里的 ID', () => {
    const { result } = renderHook(() =>
      usePageSize(20, 'orders', '/supplier/list/:id'),
    );
    act(() => result.current[1](50));
    expect(
      window.localStorage.getItem('zhul:pageSize:/supplier/list/:id#orders'),
    ).toBe('50');
  });

  it('只有一页时隐藏分页', () => {
    const { result } = renderHook(() => usePagination(20, '', 8));
    expect(result.current.hideOnSinglePage).toBe(true);
  });
});

describe('PAGER_STYLE 上一页、下一页的读屏名（UI-139 第 7 批）', () => {
  it('prev、next 补中文 aria-label，页码原样返回', () => {
    const btn = createElement('button', { type: 'button' }, 'icon');
    const label = (type: string) =>
      (
        PAGER_STYLE.itemRender(1, type, btn) as {
          props: Record<string, unknown>;
        }
      ).props['aria-label'];
    expect(label('prev')).toBe('上一页');
    expect(label('next')).toBe('下一页');
    expect(label('jump-prev')).toBe('向前 5 页');
    expect(label('jump-next')).toBe('向后 5 页');
    expect(PAGER_STYLE.itemRender(3, 'page', btn)).toBe(btn);
  });
});
