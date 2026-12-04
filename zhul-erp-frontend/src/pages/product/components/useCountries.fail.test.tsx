import { act, render, screen } from '@testing-library/react';
import React from 'react';
import { CountryText } from '@/components/CountryText';
import { countryApi } from '../service';
import { preloadCountries } from './useCountries';

const h = React.createElement;

jest.mock('@umijs/max', () => ({ request: jest.fn() }));
jest.mock('../service', () => ({ countryApi: { list: jest.fn() } }));

const list = countryApi.list as jest.Mock;
// 模块里的清单缓存按测试文件隔离：取失败单独一个文件
describe('国家清单取失败', () => {
  it('取失败：不再等待，按原文显示', async () => {
    list.mockRejectedValueOnce(new Error('网络连接失败'));
    const view = render(h(CountryText, { value: 'United Arab Emirates' }));
    expect(screen.getByRole('status', { name: '加载中' })).toBeTruthy();
    await act(async () => {
      await preloadCountries();
    });
    expect(screen.getByText('United Arab Emirates')).toBeTruthy();
    view.unmount();
  });
});
