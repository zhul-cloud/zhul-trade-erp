import { File as FileIcon, Image, Mic, Reply, Shapes } from 'lucide-react';
import React from 'react';
import { useAppTheme } from '@/theme/AppTheme';
import { dayText, FROM_US, TYPE_NAMES, TYPE_TEXT } from './service';

const TYPE_ICONS: Record<number, React.ReactNode> = {
  2: <Image size={16} />,
  3: <FileIcon size={16} />,
  4: <Mic size={16} />,
  5: <Shapes size={16} />,
};

/** 一条聊天：客户在左、我们在右；内容一律按纯文字显示 */
export const Bubble: React.FC<{
  direction: number;
  type: number;
  content?: string;
  quote?: string;
  time?: React.ReactNode;
  /** 时间左边的标签 */
  tags?: React.ReactNode;
  /** 气泡旁边的操作 */
  actions?: React.ReactNode;
  current?: boolean;
  /** 点气泡把原图翻到这一张；键盘用左侧的翻页按钮 */
  onClick?: () => void;
}> = ({
  direction,
  type,
  content,
  quote,
  time,
  tags,
  actions,
  current,
  onClick,
}) => {
  const { palette } = useAppTheme();
  const ours = direction === FROM_US;
  return (
    <div
      style={{
        display: 'flex',
        flexDirection: ours ? 'row-reverse' : 'row',
        alignItems: 'center',
        gap: 8,
      }}
    >
      <div
        onClick={onClick}
        style={{
          maxWidth: '76%',
          minWidth: 0,
          padding: '10px 14px',
          borderRadius: 10,
          background: ours ? palette.neutralSoft : palette.inset,
          outline: current ? `2px solid ${palette.primary}` : undefined,
          color: palette.ink,
          cursor: onClick ? 'pointer' : undefined,
        }}
      >
        <span className="zhul-sr-only">{ours ? '我们：' : '客户：'}</span>
        {quote && (
          <div
            title={quote}
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 6,
              marginBottom: 6,
              padding: '4px 10px',
              borderRadius: 6,
              background: palette.card,
              fontSize: 12,
              color: palette.sub,
            }}
          >
            <Reply size={12} style={{ flex: 'none' }} aria-label="引用" />
            <span
              style={{
                overflow: 'hidden',
                textOverflow: 'ellipsis',
                whiteSpace: 'nowrap',
              }}
            >
              {quote}
            </span>
          </div>
        )}
        {type !== TYPE_TEXT && (
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 6,
              color: palette.sub,
            }}
          >
            {TYPE_ICONS[type]}
            {TYPE_NAMES[type] ?? '其他'}
          </div>
        )}
        {content && (
          <div style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>
            {content}
          </div>
        )}
        {(tags || time) && (
          <div
            style={{
              display: 'flex',
              justifyContent: 'flex-end',
              alignItems: 'center',
              flexWrap: 'wrap',
              gap: 8,
              marginTop: 4,
              fontSize: 12,
              color: palette.sub,
            }}
          >
            {tags}
            {time}
          </div>
        )}
      </div>
      {actions}
    </div>
  );
};

/** 日期分隔线「12-13 周日」 */
export const DayLine: React.FC<{ date: string; extra?: React.ReactNode }> = ({
  date,
  extra,
}) => {
  const { palette } = useAppTheme();
  const line = (
    <span style={{ flex: 1, height: 1, background: palette.hairline }} />
  );
  return (
    <div
      style={{
        display: 'flex',
        alignItems: 'center',
        gap: 12,
        fontSize: 12,
        color: palette.sub,
      }}
    >
      {line}
      <span>{dayText(date)}</span>
      {extra}
      {line}
    </div>
  );
};
