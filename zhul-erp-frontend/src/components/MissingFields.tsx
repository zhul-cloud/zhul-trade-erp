import React from 'react';
import { useAppTheme } from '@/theme/AppTheme';

/**
 * 空字段的渐进披露（UI-139 第 6 批 C14，ui-design-patterns「详情页信息分工」）：
 * 只读详情里没填的字段不再一行一个「未填」占满页面（客户详情原来约 3900px、商品详情约 2500px），
 * 合成一行「未填：公司类型、行业 · 去补全」放在卡片末尾；能补的人才有「去补全」。
 * 全部字段都空时整张卡就是这一行。
 */
export const MissingFields: React.FC<{
  labels: string[];
  /** 打开补全入口（编辑弹窗或编辑页）；没有编辑权限时不传 */
  onFill?: () => void;
  /** 前缀，默认「未填」；平台资料等只读来源可写「暂未提供」 */
  prefix?: string;
  fillText?: string;
  style?: React.CSSProperties;
}> = ({ labels, onFill, prefix = '未填', fillText = '去补全', style }) => {
  const { palette } = useAppTheme();
  if (labels.length === 0) return null;
  return (
    <div
      style={{
        padding: '10px 0 2px',
        fontSize: 13,
        lineHeight: 1.6,
        color: palette.mute,
        overflowWrap: 'anywhere',
        ...style,
      }}
    >
      {prefix}：{labels.join('、')}
      {onFill && (
        <>
          {' · '}
          <button type="button" className="zhul-link" onClick={onFill}>
            {fillText}
          </button>
        </>
      )}
    </div>
  );
};

export default MissingFields;
