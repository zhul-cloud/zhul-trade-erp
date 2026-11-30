import { Button } from 'antd';
import React from 'react';
import { type EmptyKind, EmptyState } from '@/components/EmptyState';
import { Panel } from '@/components/ListLayout';
import { isBizMessage } from '@/utils/bizMessage';

/**
 * 空状态：不写"暂无数据"，说明原因或规则，并给出下一步操作。
 * 外观统一走公共 EmptyState（图标 + 一句话 + 说明 + 按钮，UI-117），这里只保留旧的参数写法。
 */
export const EmptyHint: React.FC<{
  title: string;
  description?: string;
  actionText?: string;
  onAction?: () => void;
  secondaryText?: string;
  onSecondary?: () => void;
  kind?: EmptyKind;
}> = ({
  title,
  description,
  actionText,
  onAction,
  secondaryText,
  onSecondary,
  kind,
}) => (
  <EmptyState
    kind={kind}
    title={title}
    description={description}
    action={
      (actionText || secondaryText) && (
        <div style={{ display: 'flex', gap: 12, justifyContent: 'center' }}>
          {secondaryText && (
            <Button onClick={onSecondary}>{secondaryText}</Button>
          )}
          {actionText && (
            <Button type="primary" onClick={onAction}>
              {actionText}
            </Button>
          )}
        </div>
      )
    }
  />
);

/** 业务拒绝里仍该重试的：数据刚变化（请刷新后重试）、依赖的服务出错；「解析失败的询盘」这类状态名里的失败不算 */
const RETRYABLE = /稍后|重试|再试|超时|中断|失败(?=$|[，。：:；])/;

/**
 * 按后端的提示分辨：记录不存在、业务还没就绪（如「还没结账」）、没有权限、业务限制（如「客户在公海，认领后才能操作」），
 * 重试没有意义，不给「重试」；其余（网络、服务出错）才是「加载失败」加「重试」（检查表 #20，UI-117、UI-127）
 */
const classify = (message: string): EmptyKind => {
  if (/无权|没有权限|权限不足/.test(message)) return 'forbidden';
  if (
    /不存在|已删除|找不到|还没|尚未|未结账|未开始|^(这个|该).{0,8}没有/.test(
      message,
    )
  )
    return 'empty';
  if (isBizMessage(message) && !RETRYABLE.test(message)) return 'blocked';
  return 'error';
};

/**
 * 加载失败：原因 + 重试；不存在、未就绪、无权限、业务限制按各自的状态显示，不给重试；
 * action：不给重试时的下一步（如「打开客户」），能去处理的页面才传。
 * page：整页只有这一块时（详情页取数失败）放进白卡，不直接落在页面底上
 */
export const ErrorHint: React.FC<{
  message: string;
  onRetry: () => void;
  page?: boolean;
  action?: React.ReactNode;
}> = ({ message, onRetry, page, action }) => {
  const kind = classify(message);
  const body =
    kind === 'error' ? (
      <EmptyState
        kind="error"
        description={message}
        action={<Button onClick={onRetry}>重试</Button>}
      />
    ) : (
      <EmptyState kind={kind} title={message} action={action} />
    );
  return page ? <Panel style={{ padding: 24 }}>{body}</Panel> : body;
};
