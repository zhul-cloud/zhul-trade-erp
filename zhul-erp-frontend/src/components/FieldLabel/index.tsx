import React from 'react';
import { useAppTheme } from '@/theme/AppTheme';

/** 不用 antd Form 的字段标题，外观与 Form 的标签一致（14 墨色）：标签在上，必填红星在标签前，说明跟在后面 */
const FieldLabel: React.FC<{
  children: React.ReactNode;
  required?: boolean;
  hint?: React.ReactNode;
  style?: React.CSSProperties;
}> = ({ children, required, hint, style }) => {
  const { palette } = useAppTheme();
  return (
    <div
      style={{ fontSize: 14, color: palette.ink, marginBottom: 8, ...style }}
    >
      {required && <span style={{ color: palette.red }}>* </span>}
      {children}
      {hint && (
        <span style={{ fontSize: 12, color: palette.mute, marginLeft: 6 }}>
          {hint}
        </span>
      )}
    </div>
  );
};

export default FieldLabel;
