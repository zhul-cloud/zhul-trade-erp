import { render, screen } from '@testing-library/react';
import React from 'react';
import { rememberBizMessage } from '@/utils/bizMessage';
import { ErrorHint } from './EmptyHint';

describe('ErrorHint 按提示分辨状态', () => {
  it('网络、服务出错：加载失败 + 重试', () => {
    render(<ErrorHint message="网络连接失败" onRetry={() => {}} />);
    expect(screen.getByRole('button', { name: /重\s?试/ })).toBeTruthy();
  });

  it.each([
    '收款单不存在',
    '这个商品没有发品任务',
    '该期间还没结账',
    '没有权限查看',
  ])('「%s」不给重试', (message) => {
    render(<ErrorHint message={message} onRetry={() => {}} />);
    expect(screen.queryByRole('button', { name: /重\s?试/ })).toBeNull();
    expect(screen.getByText(message)).toBeTruthy();
  });

  it('后端以业务原因拒绝：直接写原因，不给重试，可给下一步（UI-127）', () => {
    const message = '客户「A」在公海，认领后才能操作';
    rememberBizMessage(message);
    render(
      <ErrorHint
        message={message}
        onRetry={() => {}}
        action={<button type="button">打开客户</button>}
      />,
    );
    expect(screen.getByText(message)).toBeTruthy();
    expect(screen.queryByText('加载失败')).toBeNull();
    expect(screen.queryByRole('button', { name: /重\s?试/ })).toBeNull();
    expect(screen.getByRole('button', { name: '打开客户' })).toBeTruthy();
  });

  it('状态名里的「失败」不算出错', () => {
    const message = '只有待解析、解析失败或待确认的询盘可以录入型号';
    rememberBizMessage(message);
    render(<ErrorHint message={message} onRetry={() => {}} />);
    expect(screen.queryByRole('button', { name: /重/ })).toBeNull();
  });

  it('业务拒绝但该重试的（数据刚变化、服务不可用）仍给重试（UI-127）', () => {
    const message = 'AI 编排服务不可用，请稍后重试';
    rememberBizMessage(message);
    render(<ErrorHint message={message} onRetry={() => {}} />);
    expect(screen.getByRole('button', { name: /重\s?试/ })).toBeTruthy();
  });
});
