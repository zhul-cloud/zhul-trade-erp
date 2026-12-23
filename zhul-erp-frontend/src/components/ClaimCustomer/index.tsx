import { App } from 'antd';
import React, { useCallback } from 'react';
import { Pill } from '@/components/Pill';
import { readBizError } from '@/pages/crm/opportunity/service';
import { type CustomerItem, claimCustomer } from '@/services/zhul/masterdata';
import { useAppTheme } from '@/theme/AppTheme';

/** 认领要用的公海客户信息：来自客户搜索结果，或查重命中时错误里的明细 */
export interface PoolCustomer {
  id: number;
  name: string;
  /** 上一任负责人 */
  lastOwnerName?: string;
  poolAt?: string;
  poolReason?: string;
  /** 当前账号能不能认领：没有业务员档案时只提示 */
  claimable?: boolean;
}

/** 客户搜索结果 → 认领信息；不在公海时返回 undefined */
export const poolOf = (c?: CustomerItem): PoolCustomer | undefined =>
  c?.inPool
    ? {
        id: c.id,
        name: c.displayName || c.name,
        lastOwnerName: c.lastOwnerName,
        poolAt: c.poolAt,
        poolReason: c.poolReason,
        claimable: c.claimable,
      }
    : undefined;

/** 查重报错的明细 → 认领信息；命中的客户不在公海时返回 undefined */
export const poolOfDuplicate = (
  detail?: Record<string, unknown>,
): PoolCustomer | undefined =>
  detail?.inPool && detail.existingId
    ? {
        id: Number(detail.existingId),
        name: String(detail.displayName ?? '该客户'),
        lastOwnerName: detail.lastOwnerName as string | undefined,
        poolAt: detail.poolAt as string | undefined,
        poolReason: detail.poolReason as string | undefined,
        claimable: detail.claimable as boolean | undefined,
      }
    : undefined;

/** 客户选择框里的公海标记，靠右显示 */
export const PoolOptionLabel: React.FC<{ label: React.ReactNode }> = ({
  label,
}) => (
  <span style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
    <span
      style={{
        flex: 1,
        minWidth: 0,
        overflow: 'hidden',
        textOverflow: 'ellipsis',
      }}
    >
      {label}
    </span>
    <Pill tone="gray">公海</Pill>
  </span>
);

const PoolInfo: React.FC<{ customer: PoolCustomer }> = ({ customer }) => {
  const { palette } = useAppTheme();
  const rows = [
    ['上一任负责人', customer.lastOwnerName],
    ['放入公海', customer.poolAt?.slice(0, 10)],
    ['原因', customer.poolReason],
  ].filter(([, v]) => v);
  return (
    <div style={{ display: 'grid', gap: 12 }}>
      {rows.length > 0 && (
        <dl
          style={{
            display: 'grid',
            gridTemplateColumns: 'auto minmax(0, 1fr)',
            gap: '8px 16px',
            margin: 0,
            padding: '12px 14px',
            borderRadius: 10,
            background: palette.inset,
            fontSize: 13,
          }}
        >
          {rows.map(([k, v]) => (
            <React.Fragment key={k}>
              <dt style={{ color: palette.mute }}>{k}</dt>
              <dd
                style={{
                  margin: 0,
                  color: palette.ink,
                  overflowWrap: 'anywhere',
                }}
              >
                {v}
              </dd>
            </React.Fragment>
          ))}
        </dl>
      )}
      <span>
        {customer.claimable
          ? '认领后由你负责，客户转到你的事业部。'
          : '你不能认领客户，请联系业务员认领后再操作。'}
      </span>
    </div>
  );
};

/**
 * 建单时认领公海客户（spec master-data/customer-pool「建单时认领公海客户」）：说明在公海，点「认领并继续」立即认领。
 * 返回 true 表示已认领，调用方接着原来的操作；取消、不能认领、被别人抢先认领都返回 false。
 */
export const useClaimCustomer = () => {
  const { message, modal } = App.useApp();
  return useCallback(
    (customer: PoolCustomer, okText = '认领并继续') =>
      new Promise<boolean>((resolve) => {
        const common = {
          title: `「${customer.name}」在公海`,
          content: <PoolInfo customer={customer} />,
          width: 440,
        };
        if (!customer.claimable) {
          modal.info({
            ...common,
            okText: '知道了',
            onOk: () => resolve(false),
            onCancel: () => resolve(false),
          });
          return;
        }
        modal.confirm({
          ...common,
          okText,
          cancelText: '取消',
          onOk: async () => {
            try {
              await claimCustomer(customer.id);
              message.success('认领成功');
              resolve(true);
            } catch (e) {
              message.error(readBizError(e).message);
              resolve(false);
            }
          },
          onCancel: () => resolve(false),
        });
      }),
    [message, modal],
  );
};
