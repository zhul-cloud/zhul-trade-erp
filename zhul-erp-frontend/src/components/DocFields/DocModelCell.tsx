import { Link, useAccess } from '@umijs/max';
import type { TableColumnsType } from 'antd';
import { Tooltip } from 'antd';
import { TriangleAlert } from 'lucide-react';
import React from 'react';
import { Pill } from '@/components/Pill';
import ViewMediaLink from '@/pages/operations/media/ViewMediaLink';
import { useAppTheme } from '@/theme/AppTheme';

/** 型号列给型号格的「品牌 · 品类」：docModelColumn 按行提供，DocModelCell 显示在型号下面（R36 方案 C） */
const DocBrandContext = React.createContext<DocItemMeta | undefined>(undefined);

/** 商品档案详情地址；从哪里点进来，由标签页的返回入口负责回去 */
export const productHref = (productId: number) =>
  `/product/products/${productId}`;

/** 候选商品标记：有候选审核权限的点开去候选池按商品编号查找 */
export const CandidateTag: React.FC<{ productId?: number | null }> = ({
  productId,
}) => {
  const access = useAccess() as Record<string, boolean>;
  const reviewable = !!productId && !!access['product:candidate:review'];
  return (
    <Tooltip title="还没审核建档的候选商品，审核通过后自动转正">
      <span style={{ marginInlineStart: 6 }}>
        <Pill tone="orange">
          {reviewable ? (
            <Link to={`/product/candidates?keyword=${productId}`}>候选</Link>
          ) : (
            '候选'
          )}
        </Pill>
      </span>
    </Tooltip>
  );
};

/**
 * 单据型号单元格（询盘单、报价单、形式发票、销售订单共用）：
 * 型号（有商品档案且有商品档案菜单权限时可点，在当前标签打开商品档案）→ 客户型号 → 真实型号已更新的提示
 * → 订货号 → 查看素材 → 调用方追加的内容。
 */
const DocModelCell: React.FC<{
  model: string;
  brand?: string;
  orderCode?: string;
  productId?: number | null;
  /** 关联的是候选商品（还没审核建档）：型号不链到商品档案，后面标「候选」，有审核权限的点开去审核 */
  candidate?: boolean;
  /** 型号后面紧跟的内容，如停产替代 */
  suffix?: React.ReactNode;
  /** 客户询价时写的型号（与型号不同时后端才给） */
  customerModel?: string;
  /** 已发给客户或供应商的单据：真实型号已更新为这个型号 */
  updatedTo?: string;
  /** 提示后面的话，如「，请与客户确认」 */
  updatedTail?: string;
  /** 采购订单标红，其余用橙色 */
  updatedTone?: 'orange' | 'red';
  children?: React.ReactNode;
}> = ({
  model,
  brand,
  orderCode,
  productId,
  candidate,
  suffix,
  customerModel,
  updatedTo,
  updatedTail,
  updatedTone = 'orange',
  children,
}) => {
  const { palette } = useAppTheme();
  const meta = React.useContext(DocBrandContext);
  const access = useAccess() as Record<string, boolean>;
  const linkable = !!productId && !candidate && !!access.productList;
  // 12 号常规字重：红色用深一档（UI-139 复打决定 2）
  const tone = updatedTone === 'red' ? palette.redInk : palette.orange;
  return (
    <span
      style={{ display: 'inline-flex', flexDirection: 'column', minWidth: 0 }}
    >
      <span style={{ fontWeight: 600, color: palette.ink }}>
        {linkable ? (
          <Link to={productHref(productId as number)}>{model}</Link>
        ) : (
          model
        )}
        {candidate && <CandidateTag productId={productId} />}
        {suffix}
      </span>
      {meta && (meta.brand || meta.category) && (
        <span style={{ color: palette.mute, fontSize: 12 }}>
          {[meta.brand, meta.category].filter(Boolean).join(' · ')}
        </span>
      )}
      {customerModel && (
        <span style={{ color: palette.mute, fontSize: 12 }}>
          客户型号：{customerModel}
        </span>
      )}
      {updatedTo && (
        <span style={{ color: tone, fontSize: 12, fontWeight: 400 }}>
          <TriangleAlert size="1em" style={{ marginRight: 4 }} />
          真实型号已更新为 <b>{updatedTo}</b>
          {updatedTail}
        </span>
      )}
      {orderCode && (
        <span style={{ color: palette.mute, fontSize: 12 }}>
          订货号 {orderCode}
        </span>
      )}
      {children}
      <ViewMediaLink brand={brand} model={model} />
    </span>
  );
};

export default DocModelCell;

/** 单据明细的描述（中文）：自动换行，最多 3 行，超出部分悬停看全文；没有时「—」 */
export const DocDescription: React.FC<{ text?: string }> = ({ text }) => {
  const { palette } = useAppTheme();
  if (!text) return <span style={{ color: palette.faint }}>—</span>;
  return (
    <Tooltip title={text} placement="topLeft">
      <span
        style={{
          color: palette.sub,
          lineHeight: 1.6,
          whiteSpace: 'normal',
          overflowWrap: 'anywhere',
          display: '-webkit-box',
          WebkitLineClamp: 3,
          WebkitBoxOrient: 'vertical',
          overflow: 'hidden',
        }}
      >
        {text}
      </span>
    </Tooltip>
  );
};

/** 品牌、品类列需要的字段 */
export interface DocItemMeta {
  brand?: string;
  category?: string;
}

/**
 * 单据明细的型号列（R36 方案 C，D77）：品牌、品类不再单独两列，并到型号格第二行「品牌 · 品类」；
 * 型号列固定在左（序号列也要固定），表格横向滚动时一直看得到是哪个型号。
 * enabled 为 false（如编辑时的紧凑模式）原样返回。
 */
export const docModelColumn = <T,>(
  get: (r: T) => DocItemMeta | undefined,
  col: TableColumnsType<T>[number],
  enabled = true,
): TableColumnsType<T>[number] => {
  if (!enabled) return col;
  // 明细表的列只用到 render 返回节点，这里按节点处理
  const c = col as Omit<TableColumnsType<T>[number], 'render'> & {
    render?: (v: unknown, r: T, i: number) => React.ReactNode;
  };
  return {
    ...c,
    title:
      typeof c.title === 'string'
        ? c.title.replace(/^型号/, '型号 · 品牌')
        : c.title,
    fixed: 'left',
    width: Math.max(typeof c.width === 'number' ? c.width : 0, 240),
    render: (v: unknown, r: T, i: number) => (
      <DocBrandContext.Provider value={get(r)}>
        {c.render ? c.render(v, r, i) : ((v as React.ReactNode) ?? null)}
      </DocBrandContext.Provider>
    ),
  } as TableColumnsType<T>[number];
};
