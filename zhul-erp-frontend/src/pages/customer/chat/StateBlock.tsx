import React from 'react';
import { useAppTheme } from '@/theme/AppTheme';

/** 弹窗里只有一件事要说明时的居中版式：识别中、没识别出来、都上传过（原型 H3、H6） */
const StateBlock: React.FC<{
  tone?: 'neutral' | 'green' | 'orange' | 'red';
  icon: React.ReactNode;
  title: string;
  description?: React.ReactNode;
  actions?: React.ReactNode;
}> = ({ tone = 'neutral', icon, title, description, actions }) => {
  const { palette } = useAppTheme();
  const [color, background] = {
    neutral: [palette.sub, palette.neutralSoft],
    green: [palette.green, palette.greenSoft],
    orange: [palette.orange, palette.orangeSoft],
    red: [palette.red, palette.redSoft],
  }[tone];
  return (
    <div
      role="status"
      style={{
        display: 'grid',
        justifyItems: 'center',
        gap: 8,
        padding: '32px 16px',
        textAlign: 'center',
      }}
    >
      <span
        aria-hidden
        // lint-ui-ignore status-ink: 图标底块，里面只有图标、没有文字
        style={{
          width: 48,
          height: 48,
          borderRadius: '50%',
          display: 'grid',
          placeItems: 'center',
          marginBottom: 8,
          color,
          background,
        }}
      >
        {icon}
      </span>
      <div style={{ fontSize: 16, fontWeight: 600, color: palette.ink }}>
        {title}
      </div>
      {description && (
        <div style={{ maxWidth: 420, color: palette.sub }}>{description}</div>
      )}
      {actions && (
        <div style={{ display: 'flex', gap: 8, marginTop: 12 }}>{actions}</div>
      )}
    </div>
  );
};

export default StateBlock;
