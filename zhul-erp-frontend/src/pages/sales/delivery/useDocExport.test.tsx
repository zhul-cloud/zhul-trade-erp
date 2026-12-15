import { act, render, screen } from '@testing-library/react';
import { App } from 'antd';
import React, { useState } from 'react';
import { downloadExport } from './parts';
import { deliveryApi } from './service';
import { useDocExport } from './useDocExport';

jest.mock('@umijs/max', () => ({ request: jest.fn() }));
jest.mock('./parts', () => ({ downloadExport: jest.fn() }));
jest.mock('./service', () => ({
  ...jest.requireActual('./service'),
  deliveryApi: { exportRecord: jest.fn(), exportSeen: jest.fn() },
}));

const rec = (status: number, error = '') => ({
  id: 7,
  docKind: 1,
  summary: '',
  createTime: '2026-12-15T20:00:00',
  hasPdf: status === 2,
  status,
  error,
});
/** 服务端现在的记录 */
let mockServer = rec(1);
const onFinished = jest.fn();

// 用 createElement：本文件里 React 只给 JSX 用时会被 babel 当成类型导入删掉
const Probe = () => {
  const [records, setRecords] = useState<ReturnType<typeof rec>[]>([]);
  const x = useDocExport({
    records,
    reload: async () => setRecords([mockServer]),
    onFinished,
  });
  return React.createElement(
    'button',
    {
      type: 'button',
      onClick: () => x.run('pdf', async () => rec(1)),
      disabled: x.busy,
    },
    x.note || '空闲',
  );
};

const start = async () => {
  render(React.createElement(App, null, React.createElement(Probe)));
  await act(async () => screen.getByRole('button').click());
};
const tick = () =>
  act(async () => {
    await jest.advanceTimersByTimeAsync(3000);
  });

beforeEach(() => {
  jest.useFakeTimers();
  jest.clearAllMocks();
  mockServer = rec(1);
  (deliveryApi.exportRecord as jest.Mock).mockImplementation(
    async () => mockServer,
  );
  (deliveryApi.exportSeen as jest.Mock).mockResolvedValue(undefined);
  (downloadExport as jest.Mock).mockResolvedValue('pdf');
});
afterEach(() => jest.useRealTimers());

describe('客户清单后台导出', () => {
  it('提交后显示后台生成中；完成后自动下载一次，通知标为已读', async () => {
    await start();
    expect(screen.getByRole('button').textContent).toContain('可以关闭');
    expect((screen.getByRole('button') as HTMLButtonElement).disabled).toBe(
      true,
    );
    await tick();
    expect(downloadExport).not.toHaveBeenCalled();

    mockServer = rec(2);
    await tick();
    expect(downloadExport).toHaveBeenCalledTimes(1);
    expect(deliveryApi.exportSeen).toHaveBeenCalledWith(7);
    expect(onFinished).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('button').textContent).toBe('空闲');
    await tick();
    expect(deliveryApi.exportRecord).toHaveBeenCalledTimes(2);
  });

  it('失败时说明原因，不下载，可以再次导出', async () => {
    await start();
    mockServer = rec(3, '服务重启，生成中断');
    await tick();
    expect(downloadExport).not.toHaveBeenCalled();
    expect(screen.getByText('清单生成失败：服务重启，生成中断')).toBeTruthy();
    expect((screen.getByRole('button') as HTMLButtonElement).disabled).toBe(
      false,
    );
  });
});
