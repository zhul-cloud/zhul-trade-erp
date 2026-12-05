import { render, screen } from '@testing-library/react';
import React from 'react';
import { StatusCell } from './components';

jest.mock('@umijs/max', () => ({ request: jest.fn() }));

const cell = (usedCount: number) =>
  React.createElement(StatusCell, {
    task: {
      id: 1,
      productId: 1,
      status: 1,
      statusName: '待生成',
      usedCount,
      imageCount: 10,
    },
  });

/** 待生成任务的下一步：张数不够、超出，或已选够可加入队列（口径同后端 VideoConstants.MIN_SHOTS–MAX_SHOTS） */
describe('视频任务状态的下一步说明（UI-139 第 7 批）', () => {
  it('不够 4 张提示至少要 4 张', () => {
    render(cell(3));
    expect(screen.getByText('选用 3 张，至少要 4 张')).toBeTruthy();
  });
  it('4 到 8 张写「已选够，可加入队列」', () => {
    const { rerender } = render(cell(4));
    expect(screen.getByText('已选够，可加入队列')).toBeTruthy();
    rerender(cell(8));
    expect(screen.getByText('已选够，可加入队列')).toBeTruthy();
  });
  it('超过 8 张提示最多 8 张', () => {
    render(cell(9));
    expect(screen.getByText('选用 9 张，最多 8 张')).toBeTruthy();
  });
});
