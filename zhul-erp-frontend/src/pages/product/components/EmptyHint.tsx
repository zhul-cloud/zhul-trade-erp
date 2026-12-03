import { Button } from 'antd';
import React from 'react';
import {
  type EmptyKind,
  EmptyState,
  ErrorState,
} from '@/components/EmptyState';
import { Panel } from '@/components/ListLayout';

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

/**
 * 加载失败：原因 + 重试；不存在、未就绪、无权限、业务限制按各自的状态显示，不给重试（分辨规则见公共 ErrorState）；
 * action：不给重试时的下一步（如「打开客户」），能去处理的页面才传。
 * page：整页只有这一块时（详情页取数失败）放进白卡，不直接落在页面底上
 */
export const ErrorHint: React.FC<{
  message: string;
  onRetry: () => void;
  page?: boolean;
  action?: React.ReactNode;
}> = ({ message, onRetry, page, action }) => {
  const body = (
    <ErrorState message={message} onRetry={onRetry} action={action} />
  );
  return page ? <Panel style={{ padding: 24 }}>{body}</Panel> : body;
};
