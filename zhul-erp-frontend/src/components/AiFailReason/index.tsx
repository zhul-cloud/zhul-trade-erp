import { Tooltip } from 'antd';
import React from 'react';
import EllipsisText from '@/components/EllipsisText';

/**
 * AI 编排服务的失败原因写给运维看（「订阅 CLI 调用失败；请检查登录、订阅额度…」），业务人员看不懂也不知道找谁。
 * 这里把已知的几类换成用户能懂的话，原文放进悬停提示（UI-139 C6）。
 * 原文出处：scripts/ai-orchestrator/subscription.py 的 SubscriptionCallError、SearchLimitError；新增失败类别时同步补一条。
 * 每条写「什么失败 + 怎么办」；用在客户背调、资料任务，只写这两处都成立的下一步。
 * 联网搜索上限是订阅方式的限制，原文的「拆分询盘后重试」只对询盘成立（询盘解析到上限会自动改为不联网，不会失败到这里），
 * 背调、资料任务拆不了，改由管理员处理（如换用 API Key 连接方式）。
 */
const RULES: [RegExp, string][] = [
  [/未登录个人订阅/, 'AI 服务未登录，请联系管理员处理'],
  [/订阅 CLI 调用失败/, 'AI 服务暂时不可用，请联系管理员检查 AI 配置'],
  [/未返回符合约定结构/, 'AI 返回的结果不完整，请重试'],
  [/处理超过 \d+ 秒未完成/, 'AI 处理超时，请重试'],
  [/联网搜索操作达到.*上限/, '联网搜索次数到了上限，请联系管理员处理'],
  // 编排服务只对能拆的任务（询盘、报价识别）在原文后面带拆分建议；背调、资料任务的原文到「过多」为止（server.py too_long_error）。
  // 2026-12-04 之前不分任务一律写「，请拆分后重试」，历史背调、资料任务里存的是这句，一并换掉
  [
    /输出超过长度上限，内容可能过多(，请拆分后重试)?$/,
    'AI 要写的内容太长没能完成，请联系管理员处理',
  ],
];

/** 失败原因的用户说法；认不出的原样返回 */
export const aiFailText = (raw?: string | null): string | undefined => {
  if (!raw) return undefined;
  return RULES.find(([re]) => re.test(raw))?.[1] ?? raw;
};

/**
 * AI 任务的失败原因：单行省略。认得的原因显示用户说法，悬停看原文；认不出的原样显示，截断时悬停看全文。
 * 用法：`<AiFailReason value={job.failReason} fallback="AI 处理失败" />`
 */
export const AiFailReason: React.FC<{
  value?: string | null;
  /** 没有原因时显示的文字 */
  fallback?: string;
  style?: React.CSSProperties;
}> = ({ value, fallback, style }) => {
  const text = aiFailText(value);
  if (!text) return <EllipsisText text={fallback} style={style} />;
  if (text === value) return <EllipsisText text={text} style={style} />;
  return (
    <Tooltip title={`原文：${value}`} placement="topLeft">
      <span
        style={{
          display: 'block',
          maxWidth: '100%',
          overflow: 'hidden',
          textOverflow: 'ellipsis',
          whiteSpace: 'nowrap',
          ...style,
        }}
      >
        {text}
      </span>
    </Tooltip>
  );
};

export default AiFailReason;
