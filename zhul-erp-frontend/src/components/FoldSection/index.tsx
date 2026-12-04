import { ChevronDown, ChevronRight } from 'lucide-react';
import React, { useId, useState } from 'react';
import { useAppTheme } from '@/theme/AppTheme';

/**
 * 表单里的折叠区（公共组件，UI-139 C17）：把业务人员平时不用碰的技术字段（仓库地址、SSH、密钥等）
 * 收在一个「技术配置」这类标题下，标题行是主题色文字按钮加箭头，收起时在后面用次要色写一句当前状态
 * （如「已配置」「未配置，自动发布前要填」），展开后显示字段。
 *
 * 用法：
 * ```tsx
 * <FoldSection title="技术配置" summary={configured ? '已配置' : '未配置'} defaultOpen={!configured}>
 *   …字段…
 * </FoldSection>
 * ```
 * - 必填却还没填的内容不要默认收起：`defaultOpen` 传「还没配置完」。
 * - 每个技术字段旁用 `HelpTip` 写「去哪里拿、填什么格式」，只取自代码或文档，不凭空写。
 * - 页面要从外面展开（如 FormSections 的缺项里点了收起的字段）时传 `open` 和 `onOpenChange`；
 *   `open` 为 undefined 时仍按 `defaultOpen` 自己管。
 */
export const FoldSection: React.FC<{
  title: React.ReactNode;
  /** 收起时标题后的状态说明 */
  summary?: React.ReactNode;
  defaultOpen?: boolean;
  /** 受控的展开状态；不传时按 defaultOpen 自己管 */
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  children: React.ReactNode;
}> = ({
  title,
  summary,
  defaultOpen = false,
  open: openProp,
  onOpenChange,
  children,
}) => {
  const { palette } = useAppTheme();
  const [inner, setInner] = useState(defaultOpen);
  const open = openProp ?? inner;
  const id = useId();
  return (
    <div>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
        <button
          type="button"
          className="zhul-link"
          aria-expanded={open}
          // 收起时内容不挂载，不指向不存在的 id
          aria-controls={open ? id : undefined}
          onClick={() => {
            setInner(!open);
            onOpenChange?.(!open);
          }}
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: 4,
            fontWeight: 600,
          }}
        >
          {open ? (
            <ChevronDown size="1em" aria-hidden />
          ) : (
            <ChevronRight size="1em" aria-hidden />
          )}
          {title}
        </button>
        {!open && summary && (
          <span style={{ fontSize: 13, color: palette.mute }}>{summary}</span>
        )}
      </div>
      {open && (
        <div id={id} style={{ marginTop: 12 }}>
          {children}
        </div>
      )}
    </div>
  );
};

export default FoldSection;
