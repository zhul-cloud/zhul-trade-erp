import { act, fireEvent, render, screen } from '@testing-library/react';
import React from 'react';
import {
  BrandSelect,
  DEFAULT_PROVINCE,
  PROVINCES,
  ProvinceSelect,
  resetBrandCache,
  StatusSelect,
  statusLabel,
} from './index';

const mockOptions = jest.fn();
jest.mock('@/pages/product/service', () => ({
  brandApi: { options: () => mockOptions() },
}));

const h = React.createElement;

/** 打开 antd 下拉，返回各选项的文字 */
const openOptions = async (name: string) => {
  const box = screen.getByRole('combobox', { name });
  await act(async () => {
    fireEvent.mouseDown(box);
  });
  return Array.from(
    document.querySelectorAll('.ant-select-item-option-content'),
  ).map((el) => el.textContent);
};

beforeEach(() => {
  mockOptions.mockReset();
  resetBrandCache();
});

describe('状态下拉（UI-139 C12）', () => {
  it('第一项固定是「全部」，不带数量；有数量的写「名称 · 数量」，0 只写名称', async () => {
    render(
      h(StatusSelect<number>, {
        value: undefined,
        onChange: () => undefined,
        options: [
          { value: 1, label: '待入库', count: 3 },
          { value: 2, label: '待处理', count: 0 },
          { value: 3, label: '已处理' },
        ],
      }),
    );
    expect(await openOptions('状态')).toEqual([
      '全部',
      '待入库 · 3',
      '待处理',
      '已处理',
    ]);
  });

  it('写了 group 的选项按组排，组名不能选（UI-139 第 7 批，商机阶段）', async () => {
    render(
      h(StatusSelect<string>, {
        value: undefined,
        onChange: () => undefined,
        'aria-label': '阶段',
        options: [
          { value: 'ACTIVE', label: '全部进行中', count: 3, group: '进行中' },
          { value: 'S1', label: '新商机', count: 3, group: '进行中' },
          { value: 'CLOSED', label: '全部已结束', group: '已结束' },
          { value: 'WON', label: '赢单', group: '已结束' },
        ],
      }),
    );
    expect(await openOptions('阶段')).toEqual([
      '全部',
      '全部进行中 · 3',
      '新商机 · 3',
      '全部已结束',
      '赢单',
    ]);
    expect(
      Array.from(document.querySelectorAll('.ant-select-item-group')).map(
        (el) => el.textContent,
      ),
    ).toEqual(['进行中', '已结束']);
  });

  it('选「全部」回传 undefined，选状态回传它的值', async () => {
    const onChange = jest.fn();
    render(
      h(StatusSelect<number>, {
        value: 1,
        onChange,
        options: [
          { value: 1, label: '待入库' },
          { value: 2, label: '已处理' },
        ],
      }),
    );
    await openOptions('状态');
    fireEvent.click(screen.getByTitle('全部'));
    expect(onChange).toHaveBeenLastCalledWith(undefined);
  });

  it('数量上千带千分位', () => {
    expect(statusLabel('待打包', 1200)).toBe('待打包 · 1,200');
    expect(statusLabel('待打包', 0)).toBe('待打包');
    expect(statusLabel('待打包')).toBe('待打包');
  });
});

describe('品牌选择器', () => {
  it('从品牌档案取选项，各页共用一次请求；可按别名搜', async () => {
    mockOptions.mockResolvedValue([
      { id: 1, brandName: 'Mitsubishi', aliases: ['三菱'] },
      { id: 2, brandName: 'Siemens', aliases: ['西门子'] },
    ]);
    await act(async () => {
      render(
        h(
          'div',
          null,
          h(BrandSelect, { onChange: () => undefined, 'aria-label': '品牌甲' }),
          h(BrandSelect, { onChange: () => undefined, 'aria-label': '品牌乙' }),
        ),
      );
    });
    expect(mockOptions).toHaveBeenCalledTimes(1);
    const box = screen.getByRole('combobox', { name: '品牌甲' });
    await act(async () => {
      fireEvent.mouseDown(box);
      fireEvent.change(box, { target: { value: '三菱' } });
    });
    const shown = Array.from(
      document.querySelectorAll('.ant-select-item-option-content'),
    ).map((el) => el.textContent);
    expect(shown).toEqual(['Mitsubishi']);
  });

  it('by="name" 时回传品牌名', async () => {
    mockOptions.mockResolvedValue([{ id: 1, brandName: 'Mitsubishi' }]);
    const onChange = jest.fn();
    await act(async () => {
      render(h(BrandSelect, { by: 'name', onChange }));
    });
    await openOptions('品牌');
    fireEvent.click(screen.getByTitle('Mitsubishi'));
    expect(onChange).toHaveBeenLastCalledWith('Mitsubishi');
  });

  it('取选项失败时下拉为空，下次再取', async () => {
    mockOptions.mockRejectedValueOnce(new Error('网络错误'));
    await act(async () => {
      render(h(BrandSelect, { onChange: () => undefined }));
    });
    expect(await openOptions('品牌')).toEqual([]);
    mockOptions.mockResolvedValue([]);
    await act(async () => {
      render(
        h(BrandSelect, { onChange: () => undefined, 'aria-label': '再取' }),
      );
    });
    expect(mockOptions).toHaveBeenCalledTimes(2);
  });
});

describe('省份选择器', () => {
  it('34 个省级行政区；withDefault 时第一项是「默认（不分省份）」', async () => {
    expect(PROVINCES).toHaveLength(34);
    const onChange = jest.fn();
    render(h(ProvinceSelect, { withDefault: true, onChange }));
    const shown = await openOptions('省份');
    expect(shown[0]).toBe('默认（不分省份）');
    fireEvent.click(screen.getByTitle('默认（不分省份）'));
    expect(onChange).toHaveBeenLastCalledWith(DEFAULT_PROVINCE);
  });

  it('不在清单上的历史写法照原样显示', () => {
    render(h(ProvinceSelect, { value: '广东省', onChange: () => undefined }));
    expect(screen.getByTitle('广东省')).toBeTruthy();
  });
});
