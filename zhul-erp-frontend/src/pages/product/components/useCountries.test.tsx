import { act, render, screen } from '@testing-library/react';
import React from 'react';
import { CountryText } from '@/components/CountryText';
import { countryApi } from '../service';
import { preloadCountries } from './useCountries';

const h = React.createElement;

jest.mock('@umijs/max', () => ({ request: jest.fn() }));
jest.mock('../service', () => ({ countryApi: { list: jest.fn() } }));

const list = countryApi.list as jest.Mock;
const rows = [{ code: 'AE', nameEn: 'United Arab Emirates', nameZh: '阿联酋' }];

describe('国家清单预加载（UI-139 C7）', () => {
  it('清单未到时显示占位，不先显示英文；取到后显示中文，之后挂载的组件第一帧就是中文', async () => {
    let resolve: (v: typeof rows) => void = () => {};
    list.mockReturnValueOnce(
      new Promise((r) => {
        resolve = r;
      }),
    );
    const first = render(h(CountryText, { value: 'United Arab Emirates' }));
    expect(screen.getByRole('status', { name: '加载中' })).toBeTruthy();
    expect(screen.queryByText('United Arab Emirates')).toBeNull();
    await act(async () => resolve(rows));
    expect(screen.getByText('阿联酋')).toBeTruthy();
    first.unmount();

    // 已取到的清单同步可用：新挂载的组件不再闪占位，也不再请求
    render(h(CountryText, { value: 'AE' }));
    expect(screen.getByText('阿联酋')).toBeTruthy();
    expect(screen.queryByRole('status', { name: '加载中' })).toBeNull();
    await preloadCountries();
    expect(list).toHaveBeenCalledTimes(1);
  });
});
