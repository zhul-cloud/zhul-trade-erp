import { act, fireEvent, render, screen } from '@testing-library/react';
import React from 'react';
import EllipsisText from './EllipsisText';

/** audit UI-041：长文本单行省略，只有真被截断时悬停才显示全文 */
const mount = (text: string, cut: boolean) => {
  render(React.createElement(EllipsisText, { text }));
  const el = screen.getByText(text);
  Object.defineProperty(el, 'clientWidth', { configurable: true, value: 100 });
  Object.defineProperty(el, 'scrollWidth', {
    configurable: true,
    value: cut ? 180 : 100,
  });
  return el;
};

const hover = async (el: HTMLElement) => {
  await act(async () => {
    fireEvent.mouseEnter(el);
    await new Promise((r) => setTimeout(r, 200));
  });
};

it('被截断时悬停显示全文', async () => {
  const el = mount('阿里巴巴国际站 · L1+', true);
  await hover(el);
  expect(document.querySelector('.ant-tooltip')?.textContent).toBe(
    '阿里巴巴国际站 · L1+',
  );
});

it('没被截断时不弹提示', async () => {
  const el = mount('独立站', false);
  await hover(el);
  expect(document.querySelector('.ant-tooltip')).toBeNull();
});

it('单行省略样式', () => {
  const el = mount('很长的说明文字', false);
  expect(el.style.whiteSpace).toBe('nowrap');
  expect(el.style.textOverflow).toBe('ellipsis');
  expect(el.style.overflow).toBe('hidden');
});

/** UI-139 第 8 批：设置页的长文本值最多两行，超出两行时悬停才显示全文 */
it('lines=2 时按行数截断，高度超出才弹全文', async () => {
  render(React.createElement(EllipsisText, { text: '两行说明', lines: 2 }));
  const el = screen.getByText('两行说明');
  // 多行模式显式允许折行，外层带 .num（不折行）时也能折成两行
  expect(el.style.whiteSpace).toBe('normal');
  Object.defineProperty(el, 'clientHeight', { configurable: true, value: 44 });
  Object.defineProperty(el, 'scrollHeight', { configurable: true, value: 66 });
  await hover(el);
  expect(document.querySelector('.ant-tooltip')?.textContent).toBe('两行说明');
});

it('lines=2 时没超出两行不弹提示', async () => {
  render(React.createElement(EllipsisText, { text: '短说明', lines: 2 }));
  const el = screen.getByText('短说明');
  Object.defineProperty(el, 'clientHeight', { configurable: true, value: 22 });
  Object.defineProperty(el, 'scrollHeight', { configurable: true, value: 22 });
  await hover(el);
  expect(document.querySelector('.ant-tooltip')).toBeNull();
});

it('没有内容时显示破折号', () => {
  render(React.createElement(EllipsisText, { text: '' }));
  expect(screen.getByText('—')).toBeTruthy();
});
