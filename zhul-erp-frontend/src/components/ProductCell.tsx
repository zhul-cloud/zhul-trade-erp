import { Link } from '@umijs/max';
import React from 'react';
import EllipsisText from '@/components/EllipsisText';
import { useAppTheme } from '@/theme/AppTheme';

/**
 * 列表的商品格（运营管理各列表共用）：照单据型号格的写法，第一行型号（600、单行省略，可点），
 * 第二行「品牌 · 品名」次要色小字。to 在当前标签打开该地址，onClick 用于点开弹窗；都不给时只显示。
 */
const ProductCell: React.FC<{
  model?: string;
  brand?: string;
  name?: string;
  to?: string;
  onClick?: () => void;
}> = ({ model, brand, name, to, onClick }) => {
  const { palette } = useAppTheme();
  if (!model && !to && !onClick)
    return <span style={{ color: palette.mute }}>—</span>;
  // 型号为空但能点（如视频任务进详情只有这个入口）时仍给可点的「—」
  const line = model ? (
    <EllipsisText text={<b>{model}</b>} tip={model} />
  ) : (
    <b>—</b>
  );
  const sub = [brand, name].filter(Boolean).join(' · ');
  return (
    <div style={{ minWidth: 0 }}>
      {to ? (
        <Link to={to} style={{ display: 'block' }}>
          {line}
        </Link>
      ) : onClick ? (
        <button
          type="button"
          className="zhul-link"
          onClick={onClick}
          style={{ display: 'block', maxWidth: '100%', textAlign: 'left' }}
        >
          {line}
        </button>
      ) : (
        line
      )}
      {sub && (
        <EllipsisText
          text={sub}
          style={{ fontSize: 12, color: palette.mute }}
        />
      )}
    </div>
  );
};

export default ProductCell;
