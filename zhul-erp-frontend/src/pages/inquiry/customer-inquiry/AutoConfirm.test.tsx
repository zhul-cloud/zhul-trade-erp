import { act, fireEvent, render, screen } from '@testing-library/react';
import { request } from '@umijs/max';
import { App } from 'antd';
import dayjs from 'dayjs';
import React, { useRef, useState } from 'react';
import {
  AutoConfirmNotice,
  DEFER_EVERY_MS,
  useAutoConfirmSetting,
  useDeferAutoConfirm,
} from './AutoConfirm';

const mockAccess: Record<string, boolean> = {};
jest.mock('@umijs/max', () => ({
  history: { push: jest.fn() },
  Link: () => null,
  request: jest.fn(),
  useAccess: () => mockAccess,
  useLocation: () => ({ pathname: '/', search: '' }),
  useModel: () => ({ initialState: {} }),
}));

const h = React.createElement;
const flush = () => act(async () => undefined);

describe('自动确认设置（openspec feedback-1223-flow）', () => {
  const Setting = () => {
    const s = useAutoConfirmSetting();
    return h('div', null, h('b', null, s.value ?? '—'), s.sub as never);
  };
  let hours = 0;
  beforeEach(() => {
    hours = 0;
    (request as jest.Mock)
      .mockReset()
      .mockImplementation(
        (_: string, opts?: { method?: string; data?: { hours: number } }) => {
          if (opts?.method === 'PUT') hours = opts.data?.hours ?? 0;
          return Promise.resolve({ data: { hours } });
        },
      );
  });

  it('没有权限只读', async () => {
    mockAccess['inquiry:customer:auto-confirm'] = false;
    render(h(App, null, h(Setting)));
    expect(await screen.findByText('关闭')).toBeTruthy();
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('有权限可以改，保存后显示新的时长', async () => {
    mockAccess['inquiry:customer:auto-confirm'] = true;
    render(h(App, null, h(Setting)));
    fireEvent.click(
      await screen.findByRole('button', { name: '修改自动确认时间' }),
    );
    fireEvent.change(await screen.findByLabelText('自动确认时间'), {
      target: { value: '2' },
    });
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: /保\s?存/ }));
    });
    expect(await screen.findByText('2 小时后')).toBeTruthy();
    expect(hours).toBe(2);
  });
});

it('确认页提示：当天只写时刻，其他日期带月日；有原因时说明不会自动确认', () => {
  const today = dayjs().hour(23).minute(59).format('YYYY-MM-DD HH:mm:ss');
  const later = dayjs().add(2, 'day').hour(14).minute(30);
  const at = later.format('YYYY-MM-DD HH:mm:ss');
  const { rerender, container } = render(h(AutoConfirmNotice, { at: today }));
  expect(screen.getByText('将在 23:59 自动确认')).toBeTruthy();
  rerender(h(AutoConfirmNotice, { at }));
  const text = later.format('MM-DD HH:mm');
  expect(screen.getByText(`将在 ${text} 自动确认`)).toBeTruthy();
  rerender(h(AutoConfirmNotice, { at, block: '有 3 个型号待核实' }));
  expect(
    screen.getByText(
      `有 3 个型号待核实，不会自动确认；到 ${text} 还没确认会提醒负责人`,
    ),
  ).toBeTruthy();
  rerender(h(AutoConfirmNotice, { at: null }));
  expect(container.textContent).toBe('');
});

describe('正在修改时顺延自动确认', () => {
  const deferred: (string | null | undefined)[] = [];
  const Page = ({ at }: { at?: string }) => {
    const box = useRef<HTMLDivElement>(null);
    const [n, setN] = useState(0);
    useDeferAutoConfirm({
      inquiryId: 3,
      at,
      dirty: n > 0,
      rows: n,
      box,
      onDeferred: (v) => deferred.push(v),
    });
    return h(
      'div',
      { ref: box },
      h('button', { onClick: () => setN((v) => v + 1) }, '改一处'),
      h('p', null, '正文'),
    );
  };
  const times = () => (request as jest.Mock).mock.calls.length;

  beforeEach(() => {
    jest.useFakeTimers();
    deferred.length = 0;
    (request as jest.Mock)
      .mockReset()
      .mockResolvedValue({ data: '2026-12-23T15:00:00' });
  });
  afterEach(() => jest.useRealTimers());

  it('没修改不顺延；修改后立即一次，5 分钟内不重复；人离开后不再顺延', async () => {
    render(h(Page, { at: '2026-12-23T14:30:00' }));
    fireEvent.pointerDown(screen.getByText('正文'));
    expect(times()).toBe(0);

    fireEvent.click(screen.getByText('改一处'));
    await flush();
    expect(times()).toBe(1);
    expect(deferred).toEqual(['2026-12-23T15:00:00']);
    fireEvent.click(screen.getByText('改一处'));
    fireEvent.keyDown(screen.getByText('正文'));
    expect(times()).toBe(1);

    // 离开很久：没有操作就不顺延
    jest.advanceTimersByTime(DEFER_EVERY_MS * 4);
    expect(times()).toBe(1);
    // 回来继续看也算在操作
    fireEvent.pointerDown(screen.getByText('正文'));
    await flush();
    expect(times()).toBe(2);
  });

  it('没有自动确认计划时不请求', () => {
    render(h(Page, {}));
    fireEvent.click(screen.getByText('改一处'));
    expect(times()).toBe(0);
  });
});
