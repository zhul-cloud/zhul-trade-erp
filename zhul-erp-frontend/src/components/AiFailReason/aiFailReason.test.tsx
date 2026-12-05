import { fireEvent, render, screen } from '@testing-library/react';
import React from 'react';
import { AiFailReason, aiFailText } from './index';

const h = React.createElement;

describe('AI 失败原因（UI-139 C6）', () => {
  it('编排服务的已知原因换成用户说法，认不出的原样返回', () => {
    expect(
      aiFailText('订阅 CLI 调用失败；请检查登录、订阅额度、模型与容器运行环境'),
    ).toBe('AI 服务暂时不可用，请联系管理员检查 AI 配置');
    expect(
      aiFailText('未登录个人订阅；请在专用容器内运行官方 CLI 登录命令'),
    ).toBe('AI 服务未登录，请联系管理员处理');
    expect(aiFailText('订阅 CLI 未返回符合约定结构的完整结果')).toBe(
      'AI 返回的结果不完整，请重试',
    );
    expect(aiFailText('AI 处理超过 600 秒未完成，已终止订阅进程')).toBe(
      'AI 处理超时，请重试',
    );
    expect(
      aiFailText('联网搜索操作达到订阅模式上限，任务已终止，请拆分询盘后重试'),
    ).toBe('联网搜索次数到了上限，请联系管理员处理');
    // 输出过长：背调、资料任务的原文不带拆分建议，换成用户说法；询盘带了拆分建议的原样显示
    expect(aiFailText('输出超过长度上限，内容可能过多')).toBe(
      'AI 要写的内容太长没能完成，请联系管理员处理',
    );
    // 历史任务（不分任务类型时）存的旧原文也换掉
    expect(aiFailText('输出超过长度上限，内容可能过多，请拆分后重试')).toBe(
      'AI 要写的内容太长没能完成，请联系管理员处理',
    );
    expect(aiFailText('输出超过长度上限，内容可能过多，请拆分询盘后重试')).toBe(
      '输出超过长度上限，内容可能过多，请拆分询盘后重试',
    );
    expect(aiFailText('型号资料不足')).toBe('型号资料不足');
    expect(aiFailText('')).toBeUndefined();
    expect(aiFailText(null)).toBeUndefined();
  });

  it('显示用户说法，悬停看原文；没有原因时显示兜底文字', async () => {
    const raw = '订阅 CLI 调用失败；请检查登录、订阅额度、模型与容器运行环境';
    const { rerender } = render(h(AiFailReason, { value: raw }));
    expect(screen.queryByText(raw)).toBeNull();
    fireEvent.mouseEnter(
      screen.getByText('AI 服务暂时不可用，请联系管理员检查 AI 配置'),
    );
    expect(await screen.findByText(`原文：${raw}`)).toBeTruthy();
    rerender(h(AiFailReason, { value: undefined, fallback: 'AI 处理失败' }));
    expect(screen.getByText('AI 处理失败')).toBeTruthy();
  });
});
