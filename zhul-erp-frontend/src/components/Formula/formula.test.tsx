import { render, screen } from '@testing-library/react';
import React from 'react';
import { SummaryBar } from '@/components/ListLayout';
import { useAppTheme } from '@/theme/AppTheme';
import Formula, { signedAmount } from './index';

jest.mock('@umijs/max', () => ({
  Link: () => null,
  useLocation: () => ({ pathname: '/finance/payables' }),
  useModel: () => ({ initialState: {} }),
}));

const h = React.createElement;

/** 公共算式（UI-139 第 7 批 C1，规范「汇总数字按算式排」） */
describe('Formula', () => {
  it('inline：运算符写在两项之间，结论放最后、加粗、字号最大；减号显示成「−」、读屏念「减」', () => {
    const { container } = render(
      h(Formula, {
        items: [
          { label: '应付', value: 1200, currency: 'CNY' },
          { op: '-', label: '已付', value: 200, currency: 'CNY' },
          { op: '=', label: '未付', value: 1000, currency: 'CNY' },
        ],
      }),
    );
    expect(container.textContent).toBe(
      '应付CNY 1,200.00−减已付CNY 200.00=等于未付CNY 1,000.00',
    );
    const result = screen.getByText('CNY 1,000.00');
    expect(result.style.fontSize).toBe('16px');
    expect(result.style.fontWeight).toBe('600');
    expect(screen.getByText('CNY 200.00').style.fontWeight).toBe('400');
  });

  it('signed 写正负号，符号贴数字放在币种后；估算的结论不加粗', () => {
    expect(signedAmount(3.5, 'CNY')).toBe('CNY +3.50');
    expect(signedAmount(-1234.5, 'USD')).toBe('USD -1,234.50');
    expect(signedAmount(0, 'CNY')).toBe('CNY 0.00');
    render(
      h(Formula, {
        variant: 'tiles',
        items: [
          { label: '已结汇', value: 2130, currency: 'CNY' },
          {
            op: '+',
            label: '在库成本调整',
            value: -3.5,
            currency: 'CNY',
            signed: true,
          },
          {
            op: '≈',
            label: '预计人民币',
            value: 2126.5,
            currency: 'CNY',
            estimate: true,
          },
        ],
      }),
    );
    expect(screen.getByText('CNY -3.50')).toBeTruthy();
    const result = screen.getByText('CNY 2,126.50');
    expect(result.style.fontSize).toBe('20px');
    expect(result.style.fontWeight).toBe('400');
    expect(screen.getByText('约等于')).toBeTruthy();
  });

  it('数据未到显示「—」，不先显示 0', () => {
    render(
      h(Formula, {
        items: [
          { label: '应付', value: undefined, currency: 'CNY' },
          { op: '=', label: '未付', value: undefined, currency: 'CNY' },
        ],
      }),
    );
    expect(screen.getAllByText('暂无数值').length).toBe(2);
    expect(screen.queryByText(/0\.00/)).toBeNull();
  });

  it('汇总条写了 op 时按算式排：运算符代替分隔线，结论 20 号，之后没写 op 的是参考数', () => {
    render(
      h(SummaryBar, {
        items: [
          { label: '公司对公', value: 100, currency: 'CNY' },
          { op: '+', label: '员工垫付', value: 20, currency: 'CNY' },
          { op: '=', label: '付款合计', value: 120, currency: 'CNY' },
          { label: '报销付款', value: 30, currency: 'CNY' },
        ],
      }),
    );
    expect(screen.getByText('加')).toBeTruthy();
    expect(screen.getByText('等于')).toBeTruthy();
    expect(screen.getByText('CNY 120.00').style.fontSize).toBe('20px');
    const ref = screen.getByText('CNY 30.00');
    expect(ref.style.fontWeight).toBe('400');
    // 参考数前面是竖线，不是运算符
    expect((ref.parentElement as HTMLElement).style.borderLeft).not.toBe('');
  });

  it('常规字重位置的状态原色换成 Ink：参考数、inline 非结论项、strip 参考数；加粗的结论保持原色（复打决定 2）', () => {
    let p: Record<string, string> = {};
    const Grab = () => {
      p = useAppTheme().palette as unknown as Record<string, string>;
      return null;
    };
    render(h(Grab));
    const rgb = (c: string) => {
      const el = document.createElement('span');
      el.style.color = c;
      return el.style.color;
    };
    const { unmount } = render(
      h(Formula, {
        items: [
          { label: '期初', value: 10, currency: 'CNY' },
          { op: '+', label: '调整', value: 1, currency: 'CNY', color: p.red },
          { op: '=', label: '期末', value: 11, currency: 'CNY', color: p.red },
        ],
        refs: [{ label: '调整单', value: 2, currency: 'CNY', color: p.green }],
      }),
    );
    expect(screen.getByText('CNY 1.00').style.color).toBe(rgb(p.redInk));
    expect(screen.getByText('CNY 11.00').style.color).toBe(rgb(p.red));
    expect(screen.getByText('CNY 2.00').style.color).toBe(rgb(p.greenInk));
    unmount();
    render(
      h(Formula, {
        variant: 'strip',
        items: [
          { label: '毛利', value: 5, currency: 'CNY' },
          { op: '-', label: '退款', value: 1, currency: 'CNY' },
          { op: '=', label: '盈亏', value: 4, currency: 'CNY' },
        ],
        refs: [{ label: '收入', value: 9, currency: 'CNY', color: p.info }],
      }),
    );
    expect(screen.getByText('CNY 9.00').style.color).toBe(rgb(p.infoInk));
  });

  it('汇总条：结论之前漏写 op 的项不当成参考数', () => {
    render(
      h(SummaryBar, {
        items: [
          { label: '公司对公', value: 100, currency: 'CNY' },
          { label: '员工垫付', value: 20, currency: 'CNY' },
          { op: '=', label: '付款合计', value: 120, currency: 'CNY' },
        ],
      }),
    );
    expect(screen.getByText('CNY 20.00').style.fontWeight).toBe('600');
  });
});
