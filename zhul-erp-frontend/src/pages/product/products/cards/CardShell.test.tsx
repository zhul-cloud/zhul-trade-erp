import { render, screen } from '@testing-library/react';
import React from 'react';
import { CardEmpty, CardShell } from './CardShell';

const h = React.createElement;

describe('CardShell 只读空模块折成一行（UI-139）', () => {
  it('只读的空状态（没有操作）：标题旁写「暂未提供」，不显示待补充和空卡内容', () => {
    render(
      h(
        CardShell,
        { id: 'card-spec', title: '规格参数', done: false } as never,
        h(CardEmpty, { benefit: '客户按规格筛选' }),
      ),
    );
    expect(screen.getByText('暂未提供')).toBeTruthy();
    expect(screen.queryByText('待补充')).toBeNull();
    // 空卡内容仍挂着（卸载时展开），只是隐藏
    expect(
      screen.getByText('这部分内容暂未提供。').closest('[hidden]'),
    ).toBeTruthy();
  });

  it('能编辑的空状态照常显示整卡和操作', () => {
    render(
      h(
        CardShell,
        { id: 'card-spec', title: '规格参数', done: false } as never,
        h(CardEmpty, {
          benefit: '客户按规格筛选',
          actionText: '添加规格',
          onAction: () => {},
        }),
      ),
    );
    expect(screen.queryByText('暂未提供')).toBeNull();
    expect(screen.getByText('待补充')).toBeTruthy();
    expect(screen.getByRole('button', { name: '添加规格' })).toBeTruthy();
  });

  it('空状态之外还有内容（collapse=false）时不折叠，其余内容照常显示', () => {
    render(
      h(
        CardShell,
        { id: 'card-logistics', title: '物流与海关' } as never,
        h(CardEmpty, { benefit: 'HS 编码还没填', collapse: false }),
        h('div', null, '目的国进口关税参考'),
      ),
    );
    expect(screen.queryByText('暂未提供')).toBeNull();
    expect(
      screen.getByText('目的国进口关税参考').closest('[hidden]'),
    ).toBeNull();
  });
});
