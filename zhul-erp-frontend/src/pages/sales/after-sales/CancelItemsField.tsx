import { InputNumber, Radio, Table } from 'antd';
import React from 'react';
import FieldLabel from '@/components/FieldLabel';
import type { CancellableItem } from '@/pages/finance/refunds/service';
import { useAppTheme } from '@/theme/AppTheme';
import { formatAmount } from '@/utils/format';

/** 'cancel'-有型号不再发货、'keep'-只退钱，型号照常发货 */
export type CancelMode = 'cancel' | 'keep';

/** 原因是少发、取消部分型号时必须说明没出库的型号还发不发（spec finance/refund-request） */
export const CANCEL_REASONS = ['SHORT', 'CANCEL'];

/** 申请退款时选不再发货的型号；财务执行退款时才取消，提交后订单先不变 */
export const CancelItemsField: React.FC<{
  items: CancellableItem[];
  currency: string;
  mode?: CancelMode;
  onMode: (m: CancelMode) => void;
  quantities: Record<number, number | null>;
  onQuantity: (itemId: number, v: number | null) => void;
  /** 没选、没填数量时的提示 */
  modeError?: React.ReactNode;
  quantityError?: React.ReactNode;
}> = ({
  items,
  currency,
  mode,
  onMode,
  quantities,
  onQuantity,
  modeError,
  quantityError,
}) => {
  const { palette } = useAppTheme();
  return (
    <div>
      <FieldLabel required>还没出库的型号</FieldLabel>
      <Radio.Group
        value={mode}
        onChange={(e) => onMode(e.target.value)}
        aria-label="还没出库的型号"
        options={[
          { value: 'cancel', label: '有型号不再发货' },
          { value: 'keep', label: '只退钱，型号照常发货' },
        ]}
      />
      {modeError}
      {mode === 'cancel' && (
        <div style={{ marginTop: 10 }}>
          <Table<CancellableItem>
            rowKey="itemId"
            size="small"
            pagination={false}
            dataSource={items}
            scroll={items.length > 5 ? { y: 300 } : undefined}
            columns={[
              {
                title: '型号',
                dataIndex: 'model',
                render: (v: string, r) => (
                  <div>
                    <b style={{ color: palette.ink, overflowWrap: 'anywhere' }}>
                      {v}
                    </b>
                    {r.brand && (
                      <div style={{ fontSize: 12, color: palette.mute }}>
                        {r.brand}
                      </div>
                    )}
                  </div>
                ),
              },
              {
                title: '单价',
                dataIndex: 'unitPrice',
                align: 'right',
                width: 130,
                render: (v: number) => formatAmount(v, currency),
              },
              {
                title: '最多可取消',
                dataIndex: 'cancellable',
                align: 'right',
                width: 96,
              },
              {
                title: '取消数量',
                key: 'qty',
                width: 120,
                render: (_, r) => (
                  <InputNumber<number>
                    min={0}
                    max={r.cancellable}
                    precision={0}
                    placeholder="0"
                    value={quantities[r.itemId] ?? null}
                    onChange={(v) => onQuantity(r.itemId, v)}
                    style={{ width: '100%' }}
                    aria-label={`${r.model} 取消数量`}
                  />
                ),
              },
            ]}
          />
          {quantityError}
          <div style={{ fontSize: 12, color: palette.mute, marginTop: 6 }}>
            财务执行退款时一起取消，提交后订单先不变
          </div>
        </div>
      )}
    </div>
  );
};
