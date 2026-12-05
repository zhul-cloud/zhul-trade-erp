import { fireEvent, render, screen } from '@testing-library/react';
import React from 'react';
import { BlockerCallout } from './index';

const h = React.createElement;

describe('BlockerCallout：主按钮被下游单据挡住时的提醒', () => {
  it('没有阻塞单据时不渲染', () => {
    const { container } = render(
      h(BlockerCallout, { step: '结案', blockers: [] }),
    );
    expect(container.innerHTML).toBe('');
  });

  it('列出单据名 + 单号和卡在哪，点单据进去办', () => {
    const open = jest.fn();
    render(
      h(BlockerCallout, {
        step: '结案',
        blockers: [
          {
            key: 'a',
            doc: '退货入库单 RR001',
            state: '还有数量没处理去向',
            onOpen: open,
          },
          { key: 'b', doc: '退款申请 RQ001', state: '待财务处理' },
        ],
      }),
    );
    expect(screen.getByRole('status').textContent).toBe(
      '结案前先办完：退货入库单 RR001（还有数量没处理去向）、退款申请 RQ001（待财务处理）',
    );
    fireEvent.click(screen.getByRole('button', { name: '退货入库单 RR001' }));
    expect(open).toHaveBeenCalledTimes(1);
    // 没给去处的只写文字，不做成按钮
    expect(screen.queryByRole('button', { name: '退款申请 RQ001' })).toBeNull();
  });

  it('能在本页办的给链接，有本页动作时用分号分开', () => {
    const confirm = jest.fn();
    render(
      h(BlockerCallout, {
        step: '登记出运',
        blockers: [
          {
            key: 'a',
            doc: '直发货 SD001',
            state: '待确认实收',
            action: { label: '确认实收', onClick: confirm },
          },
          { key: 'b', doc: '直发货 SD002', state: '待确认实收' },
        ],
      }),
    );
    expect(screen.getByRole('status').textContent).toBe(
      '登记出运前先办完：直发货 SD001（待确认实收）确认实收；直发货 SD002（待确认实收）',
    );
    fireEvent.click(screen.getByRole('button', { name: '确认实收' }));
    expect(confirm).toHaveBeenCalledTimes(1);
  });
});
