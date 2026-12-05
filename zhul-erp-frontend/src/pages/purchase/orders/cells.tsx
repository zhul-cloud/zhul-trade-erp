import { history } from '@umijs/max';
import dayjs from 'dayjs';
import React from 'react';
import { CellAlert } from '@/components/CellAlert';
import { CopyText } from '@/components/CopyText';
import SourceNos from '@/components/DocFields/SourceNos';
import EllipsisText from '@/components/EllipsisText';
import { PayStatusText } from '@/pages/finance/payables/components';
import { PAY_STATUS } from '@/pages/finance/payables/service';
import { STOCK } from '@/pages/sales/orders/dialogs';
import { useAppTheme } from '@/theme/AppTheme';
import { formatAmount } from '@/utils/format';
import {
  MigratedPill,
  PATHS,
  Pill,
  PO_STATUS,
  PoStatusPill,
  ShipProgressPill,
  sub,
} from '../components';
import type { PoListItem } from '../service';

/**
 * 采购订单列表的单元格：采购订单列表和供应商详情「采购订单」页签共用（UI-139 第 4 批，原型 R46 方案 B），
 * 两处同一套写法，改一处两边一起变。
 */

/** 采购订单 · 下单日期：草稿写「草稿采购订单」和创建日期（久放的标橙），已下单的第二行写日期 · 现货 / 期货 */
export const PoNoCell: React.FC<{ row: PoListItem }> = ({ row: r }) => {
  const { palette } = useAppTheme();
  return (
    <div>
      <CopyText text={r.poNo}>
        <button
          type="button"
          className="zhul-link"
          onClick={() => history.push(PATHS.order(r.id))}
        >
          {/* 草稿确认下单后才编号；名称与详情页标题一致 */}
          {r.poNo ?? '草稿采购订单'}
        </button>
      </CopyText>
      {r.migrated && (
        <div style={{ marginTop: 4 }}>
          <MigratedPill migrated />
        </div>
      )}
      {r.status === PO_STATUS.DRAFT
        ? sub(
            r.staleDays ? palette.orange : palette.mute,
            `${dayjs(r.createTime).format('MM-DD')} 创建${r.staleDays ? ` · 已放 ${r.staleDays} 天` : ''}`,
          )
        : sub(
            palette.mute,
            // 现货 / 期货并进日期这一行（D40，列顺序方案 B）
            [
              r.orderDate ?? '—',
              r.stockType != null &&
                (r.stockType === STOCK.FUTURES ? '期货' : '现货'),
            ]
              .filter(Boolean)
              .join(' · '),
          )}
    </div>
  );
};

/** 状态 · 发货进度：单据状态和发货进度两个标签，第二行写在途预计到货或已发件数 */
export const PoStatusCell: React.FC<{ row: PoListItem }> = ({ row: r }) => {
  const { palette } = useAppTheme();
  return (
    <div>
      <span style={{ display: 'inline-flex', gap: 6 }}>
        <PoStatusPill status={r.status} />
        <ShipProgressPill code={r.shipProgress} name={r.shipProgressName} />
      </span>
      {r.cancelReason && sub(palette.mute, r.cancelReason)}
      {r.shipProgress === 'SHIPPED' &&
        sub(
          palette.mute,
          r.earliestArrival
            ? `在途，预计 ${dayjs(r.earliestArrival).format('MM-DD')} 到`
            : '在途',
        )}
      {(r.shipProgress === 'UNSHIPPED' || r.shipProgress === 'PARTIAL') &&
        (r.overdueDays ? (
          // 逾期未发：第二行接「逾期 N 天」，一眼看出哪单逾期、逾期多久（UI-139 第 7 批，C11 并到被解释的列第二行）。
          // 件数压短成「已发 x/y」（不逾期的行同一写法）：三位数件数加两位数逾期天数约 150，
          // 放得进状态列（采购订单 186、供应商往来 190，去掉内边距 162 以上）；更长时换行，不溢出到右边的列
          <div
            style={{
              display: 'flex',
              flexWrap: 'wrap',
              alignItems: 'center',
              columnGap: 8,
              fontSize: 12,
              color: palette.mute,
            }}
          >
            <span style={{ fontVariantNumeric: 'tabular-nums' }}>
              已发 {r.shippedQty ?? 0}/{r.totalQty ?? 0}
            </span>
            <CellAlert tone="error">逾期 {r.overdueDays} 天</CellAlert>
          </div>
        ) : (
          sub(palette.mute, `已发 ${r.shippedQty ?? 0}/${r.totalQty ?? 0}`)
        ))}
    </div>
  );
};

/** 合计 · 付款：金额第一行，付款状态第二行（部分付款的金额放悬停），有欠款时跟单元格提醒（D21 两行、D75） */
export const PoAmountCell: React.FC<{ row: PoListItem }> = ({ row: r }) => {
  const { palette } = useAppTheme();
  return (
    <div>
      {r.missingPriceCount > 0 ? (
        <span style={{ color: palette.orange, fontSize: 12 }}>
          {r.missingPriceCount} 行未填单价
        </span>
      ) : (
        <b style={{ fontVariantNumeric: 'tabular-nums' }}>
          {formatAmount(r.totalAmount, r.currencyCode)}
        </b>
      )}
      {r.payStatus !== undefined && (
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 8,
            whiteSpace: 'nowrap',
          }}
        >
          <PayStatusText
            status={r.payStatus}
            title={
              r.payStatus === PAY_STATUS.PARTIAL
                ? `已付 ${formatAmount(r.paidAmount, r.currencyCode)} / 应付 ${formatAmount(r.payableAmount, r.currencyCode)}`
                : undefined
            }
          />
          {!!r.creditAmount && r.creditAmount > 0 && (
            <CellAlert
              title={`欠款 ${formatAmount(r.creditAmount, r.currencyCode)}`}
            >
              有欠款
            </CellAlert>
          )}
        </div>
      )}
    </div>
  );
};

/** 型号 · 数量：首个型号，第二行「共 N 个型号 · M 件」（单据页统一规范，audit UI-098） */
export const PoModelCell: React.FC<{ row: PoListItem }> = ({ row: r }) => {
  const { palette } = useAppTheme();
  return (
    <div>
      <EllipsisText text={r.firstModel ?? '—'} style={{ fontWeight: 600 }} />
      {sub(
        palette.mute,
        r.itemCount > 1
          ? `共 ${r.itemCount} 个型号 · ${r.totalQuantity} 件`
          : `${r.totalQuantity} 件`,
      )}
    </div>
  );
};

/** 来源单号：来源销售订单，来源订单已取消时加标签 */
export const PoSourceCell: React.FC<{ row: PoListItem }> = ({ row: r }) => (
  <div>
    <SourceNos
      refs={r.orders.map((o) => ({
        no: o.soNo,
        href: PATHS.salesOrder(o.id),
      }))}
    />
    {r.orderCancelledCount > 0 && <Pill tone="red">来源订单已取消</Pill>}
  </div>
);
