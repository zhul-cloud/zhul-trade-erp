import { act, fireEvent, render, screen } from '@testing-library/react';
import { App } from 'antd';
import React from 'react';
import { contentApi } from '../service';
import {
  SpecSummaryBatch,
  SpecSummaryBlock,
  specSummaryError,
} from './SpecSummary';

const h = React.createElement;

jest.mock('@umijs/max', () => ({ request: jest.fn() }));
jest.mock('@/components/UserName', () => ({ useUserName: (v?: string) => v }));
jest.mock('../service', () => ({
  ...jest.requireActual('../service'),
  contentApi: {
    saveSpecSummary: jest.fn(),
    specSummaryAi: jest.fn(),
    specSummaryAiResult: jest.fn(),
    specSummaryAiConfirm: jest.fn(),
  },
}));

const wrap = (node: ReturnType<typeof h>) => render(h(App, null, node));

beforeEach(() => {
  jest.clearAllMocks();
  localStorage.clear();
});

describe('specSummaryError', () => {
  it('与后端一致：不含中文、不超过 300 字符，空白不算错', () => {
    expect(specSummaryError('Servo motor, 1.5 kW')).toBeUndefined();
    expect(specSummaryError('  ')).toBeUndefined();
    expect(specSummaryError('伺服电机 servo motor')).toBe(
      '一句话规格不能含中文',
    );
    expect(specSummaryError('x'.repeat(301))).toContain('300');
    expect(
      specSummaryError(`${'x'.repeat(150)}\n\n${'y'.repeat(149)}`),
    ).toBeUndefined();
  });
});

describe('SpecSummaryBlock', () => {
  it('英文未填写时提示发布会被拦下，俄文只提示显示英文', () => {
    const { rerender } = wrap(
      h(SpecSummaryBlock, {
        productId: 1,
        lang: 'en',
        canEdit: true,
        onChanged: jest.fn(),
      }),
    );
    expect(screen.getByText('未填写')).toBeTruthy();
    expect(screen.getByText('独立站发布会被拦下')).toBeTruthy();
    rerender(
      h(
        App,
        null,
        h(SpecSummaryBlock, {
          productId: 1,
          lang: 'ru',
          canEdit: true,
          onChanged: jest.fn(),
        }),
      ),
    );
    expect(screen.getByText('俄文页会显示英文')).toBeTruthy();
  });

  it('没有维护权限时不显示编辑和 AI 补写', () => {
    wrap(
      h(SpecSummaryBlock, {
        productId: 1,
        lang: 'en',
        text: 'Servo motor',
        canEdit: false,
        onChanged: jest.fn(),
      }),
    );
    expect(screen.getByText('Servo motor')).toBeTruthy();
    expect(screen.queryByRole('button', { name: /编\s*辑/ })).toBeNull();
    expect(screen.queryByText('AI 补写')).toBeNull();
  });

  it('保存时显示后端返回的错误，原内容不变', async () => {
    (contentApi.saveSpecSummary as jest.Mock).mockRejectedValue({
      info: { errorMessage: '一句话规格不能超过 300 个字符' },
      data: { code: 1, message: '一句话规格不能超过 300 个字符' },
    });
    const onChanged = jest.fn();
    wrap(
      h(SpecSummaryBlock, {
        productId: 1,
        lang: 'en',
        text: 'Servo motor',
        canEdit: true,
        onChanged,
      }),
    );
    fireEvent.click(screen.getByRole('button', { name: /编\s*辑/ }));
    fireEvent.change(screen.getByLabelText('English一句话规格'), {
      target: { value: 'Servo motor, 1.5 kW' },
    });
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: /保\s*存/ }));
    });
    expect(contentApi.saveSpecSummary).toHaveBeenCalledWith(
      1,
      'en',
      'Servo motor, 1.5 kW',
    );
    expect(onChanged).not.toHaveBeenCalled();
    expect(screen.getByLabelText('English一句话规格')).toBeTruthy();
  });

  it('含中文时不提交，直接提示', async () => {
    wrap(
      h(SpecSummaryBlock, {
        productId: 1,
        lang: 'en',
        canEdit: true,
        onChanged: jest.fn(),
      }),
    );
    fireEvent.click(screen.getByRole('button', { name: /编\s*辑/ }));
    fireEvent.change(screen.getByLabelText('English一句话规格'), {
      target: { value: '伺服电机' },
    });
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: /保\s*存/ }));
    });
    expect(contentApi.saveSpecSummary).not.toHaveBeenCalled();
    expect(screen.getAllByText('一句话规格不能含中文').length).toBeGreaterThan(
      0,
    );
  });
});

describe('SpecSummaryBatch', () => {
  const products = (n: number) =>
    Array.from({ length: n }, (_, i) => ({
      productId: i + 1,
      brand: 'Siemens',
      model: `M-${i + 1}`,
    }));

  it('有缺规格的商品时显示提示；没有维护权限不显示按钮', () => {
    wrap(
      h(SpecSummaryBatch, {
        scope: 's1',
        products: products(3),
        canEdit: false,
        onWritten: jest.fn(),
      }),
    );
    expect(
      screen.getByText('3 个商品缺少英文一句话规格，补写后才能发布'),
    ).toBeTruthy();
    expect(screen.queryByText('AI 补写一句话规格')).toBeNull();
  });

  it('超过 20 个时默认选前 20 个，全选后提示分批', () => {
    wrap(
      h(SpecSummaryBatch, {
        scope: 's2',
        products: products(23),
        canEdit: true,
        onWritten: jest.fn(),
      }),
    );
    fireEvent.click(screen.getByText('AI 补写一句话规格'));
    expect(screen.getByText('开始补写 20 个')).toBeTruthy();
    fireEvent.click(screen.getByText('全选（23 个）'));
    expect(screen.getByText('一次最多 20 个，请分批补写')).toBeTruthy();
  });
});
