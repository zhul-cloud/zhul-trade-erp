import { fireEvent, render, screen } from '@testing-library/react';
import dayjs, { type Dayjs } from 'dayjs';
import React, { useState } from 'react';
import StatsRangeFilter, {
  matchPreset,
  PeriodEmptyActions,
  presetRange,
  RANGE_PRESETS,
  recentDays,
  statsEmpty,
} from './index';

const h = React.createElement;
const day = (d: Dayjs) => d.format('YYYY-MM-DD');

describe('统计期间（UI-139 C4）', () => {
  it('近 30 天含今天；流水类列表的快捷项点的时候才算', () => {
    const [a, b] = recentDays(30);
    expect(b.diff(a, 'day')).toBe(29);
    expect(day(b)).toBe(day(dayjs()));
    expect(RANGE_PRESETS.map((p) => p.label)).toEqual([
      '近 30 天',
      '当月',
      '上个月',
      '近半年',
    ]);
    expect(RANGE_PRESETS[0].value().map(day)).toEqual(recentDays(30).map(day));
  });

  it('统计页的快捷期间统一为当月、上个月、近半年；今天、近 7 天等认作自定义', () => {
    // 固定在月中：每月 7 号「近 7 天」正好是 1–7 号，与当月重合，用真实日期会在那天失败
    jest.useFakeTimers({ now: new Date(2026, 11, 15, 10) });
    expect(matchPreset(presetRange('lastMonth'))).toBe('lastMonth');
    expect(matchPreset(presetRange('halfYear'))).toBe('halfYear');
    expect(matchPreset(presetRange('week'))).toBe(
      // 1 号时近 7 天跨月，不会和当月重合；其余日子也不是统一的快捷期间
      'custom',
    );
    jest.useRealTimers();
  });

  it('外部改了期间（空态里点「看上个月」），快捷期间跟着选中', () => {
    const Page = () => {
      const [range, setRange] = useState(presetRange('month'));
      return h(
        'div',
        null,
        h(StatsRangeFilter, { value: range, onChange: setRange }),
        h(PeriodEmptyActions, { value: range, onChange: setRange }),
      );
    };
    render(h(Page));
    fireEvent.click(screen.getByRole('button', { name: '看上个月' }));
    const checked = document.querySelector(
      '.ant-segmented-item-selected',
    )?.textContent;
    expect(checked).toBe('上个月');
    // 已经在看上个月：只再给「看近半年」
    expect(screen.queryByRole('button', { name: '看上个月' })).toBeNull();
    expect(screen.getByRole('button', { name: '看近半年' })).toBeTruthy();
  });

  it('统计页空态：加载中骨架，空时一句结论加期间出口；近半年时不再给按钮', () => {
    const onChange = jest.fn();
    const { rerender } = render(
      h(
        'div',
        null,
        statsEmpty('期间内没有数据', false, presetRange('month'), onChange),
      ),
    );
    expect(screen.getByText('期间内没有数据')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: '看近半年' }));
    expect(onChange.mock.calls[0][0].map(day)).toEqual(
      presetRange('halfYear').map(day),
    );
    rerender(
      h(
        'div',
        null,
        statsEmpty('期间内没有数据', false, presetRange('halfYear'), onChange),
      ),
    );
    expect(screen.queryByRole('button', { name: '看近半年' })).toBeNull();
    expect(screen.getByRole('button', { name: '看上个月' })).toBeTruthy();
    rerender(
      h(
        'div',
        null,
        statsEmpty('期间内没有数据', true, presetRange('month'), onChange),
      ),
    );
    expect(screen.queryByText('期间内没有数据')).toBeNull();
  });
});
