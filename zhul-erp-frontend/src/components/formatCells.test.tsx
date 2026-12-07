import { fireEvent, render, screen } from '@testing-library/react';
import React from 'react';
import { buildPalette } from '@/theme/palette';
import { Callout } from './Callout';
import { CellAlert } from './CellAlert';
import { hasExtraDigits, UnitPrice } from './UnitPrice';

const h = React.createElement;
const rgb = (hex: string) =>
  `rgb(${[0, 1, 2].map((i) => parseInt(hex.slice(1 + i * 2, 3 + i * 2), 16)).join(', ')})`;

describe('UnitPrice 单价（用户决定 6）', () => {
  it('格子里两位小数、千分位', () => {
    render(h(UnitPrice, { value: 1234.5 }));
    expect(screen.getByText('1,234.50')).toBeTruthy();
  });

  it('只有两位以外还有非零小数时才挂悬停全精度', async () => {
    expect(hasExtraDigits(92)).toBe(false);
    expect(hasExtraDigits('92.000000')).toBe(false);
    expect(hasExtraDigits(92.1234)).toBe(true);
    expect(hasExtraDigits(null)).toBe(false);
    render(h(UnitPrice, { value: 92.1234 }));
    fireEvent.mouseEnter(screen.getByText('92.12'));
    expect(await screen.findByText('单价 92.1234')).toBeTruthy();
  });

  it('空值显示「—」', () => {
    render(h(UnitPrice, { value: null }));
    expect(screen.getByText('—')).toBeTruthy();
  });
});

describe('CellAlert 单元格提醒（用户决定 1）', () => {
  const p = buildPalette('light');

  it('默认警告色、带图标、12 号字', () => {
    const { container } = render(h(CellAlert, null, '未处理'));
    const el = container.firstChild as HTMLElement;
    expect(el.style.color).toBe(rgb(p.orange));
    expect(el.style.fontSize).toBe('12px');
    expect(container.querySelector('svg')).toBeTruthy();
    expect(screen.getByText('未处理')).toBeTruthy();
  });

  it('逾期用错误色', () => {
    const { container } = render(
      h(CellAlert, { tone: 'error', children: '已逾期 3 天 · 11-18' }),
    );
    // 12 号常规字重的错误文字用深一档（UI-139 复打决定 2）
    expect((container.firstChild as HTMLElement).style.color).toBe(
      rgb(p.redInk),
    );
  });
});

describe('Callout 放在页面底上', () => {
  it('onPage 用白卡（zhul-card），不再写中性浅底', () => {
    const { container } = render(
      h(Callout, { onPage: true, children: '说明' }),
    );
    const el = container.firstChild as HTMLElement;
    expect(el.className).toBe('zhul-card');
    expect(el.style.background).toBe('');
  });

  it('默认放在卡内：中性浅底、没有类名', () => {
    const { container } = render(h(Callout, null, '说明'));
    const el = container.firstChild as HTMLElement;
    expect(el.className).toBe('');
    expect(el.style.background).not.toBe('');
  });
});
