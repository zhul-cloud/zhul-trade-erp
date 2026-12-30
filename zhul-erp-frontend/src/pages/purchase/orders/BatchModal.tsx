import { Alert, Checkbox, DatePicker, InputNumber, Modal, Table } from 'antd';
import dayjs, { type Dayjs } from 'dayjs';
import React, { useEffect, useState } from 'react';
import FieldLabel from '@/components/FieldLabel';
import { useAppTheme } from '@/theme/AppTheme';
import { formatAmount } from '@/utils/format';
import { invoiceCostOf, round2 } from '../calc';

export interface BatchLine {
  itemId: number;
  model: string;
  soNo?: string;
  /** 草稿里的数量 */
  quantity: number;
  unitPrice: number | null;
}

/** 草稿里和金额有关的内容，用来预览这一批的合计 */
export interface BatchDraft {
  currencyCode: string;
  /** 草稿全部型号的货款 */
  goods: number;
  /** 其他费用减优惠 */
  fees: number;
  /** 只有一项费用时写它的名称 */
  feeName: string;
  hasFees: boolean;
  invoiceRequired: boolean;
  taxPoint: number;
  invoiceAmount: number | null;
}

/** 这一批的合计：货款 +（算在这一批的）费用 + 开票成本；填过开票金额的按货款比例拆，与后端一致 */
export const batchTotal = (
  lines: { unitPrice: number | null; take: number | null }[],
  d: BatchDraft,
  withFees: boolean,
) => {
  const goods = round2(
    lines.reduce((s, l) => s + (l.unitPrice ?? 0) * (l.take ?? 0), 0),
  );
  const invoiced =
    d.invoiceAmount == null || d.goods <= 0
      ? goods
      : round2((d.invoiceAmount * goods) / d.goods);
  const cost = d.invoiceRequired ? invoiceCostOf(invoiced, d.taxPoint) : 0;
  return round2(goods + (withFees ? d.fees : 0) + cost);
};

export interface BatchBody {
  lines: { itemId: number; quantity: number }[];
  withFees: boolean;
  orderDate: string;
  expectedShipDate: string;
}

/** 先下这些（原型 B2）：草稿里勾选的型号单独下单，可以只下一部分数量，其余留在草稿 */
export const BatchModal: React.FC<{
  /** 有值时打开 */
  lines?: BatchLine[];
  /** 草稿里的型号总数 */
  models: number;
  draft: BatchDraft;
  supplierName: string;
  defaultShipDate?: string | null;
  onClose: () => void;
  onConfirm: (b: BatchBody) => Promise<void>;
}> = ({
  lines,
  models,
  draft,
  supplierName,
  defaultShipDate,
  onClose,
  onConfirm,
}) => {
  const { palette } = useAppTheme();
  const [take, setTake] = useState<Record<number, number | null>>({});
  const [withFees, setWithFees] = useState(false);
  const [date, setDate] = useState<Dayjs | null>(dayjs());
  const [shipDate, setShipDate] = useState<Dayjs | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!lines) return;
    setTake(Object.fromEntries(lines.map((l) => [l.itemId, l.quantity])));
    setWithFees(false);
    setDate(dayjs());
    setShipDate(defaultShipDate ? dayjs(defaultShipDate) : null);
  }, [lines, defaultShipDate]);
  if (!lines) return null;

  const cur = draft.currencyCode;
  const rows = lines.map((l) => ({ ...l, take: take[l.itemId] ?? null }));
  // 全部型号、全部数量都下：等于整单下单，费用必然一起
  const whole =
    rows.length === models && rows.every((r) => r.take === r.quantity);
  const missing = rows.filter((r) => r.unitPrice == null);
  const zero = rows.filter((r) => r.unitPrice === 0);
  const shipBad = !!date && !!shipDate && shipDate.isBefore(date, 'day');
  const ready =
    missing.length === 0 &&
    rows.every((r) => !!r.take) &&
    !!date &&
    !!shipDate &&
    !shipBad;
  const submit = async () => {
    if (!date || !shipDate) return;
    setBusy(true);
    try {
      await onConfirm({
        lines: rows.map((r) => ({ itemId: r.itemId, quantity: r.take ?? 0 })),
        withFees: whole || withFees,
        orderDate: date.format('YYYY-MM-DD'),
        expectedShipDate: shipDate.format('YYYY-MM-DD'),
      });
    } finally {
      setBusy(false);
    }
  };
  const money = (v: number) => formatAmount(v, cur).replace(`${cur} `, '');

  return (
    <Modal
      open
      width={800}
      title={
        <div>
          先下这些 · {supplierName}
          <div style={{ fontSize: 13, fontWeight: 400, color: palette.sub }}>
            {whole
              ? '型号和数量都选全了，这张草稿整单下单'
              : '生成一张新的采购订单，其余型号留在草稿'}
          </div>
        </div>
      }
      okText="下单"
      okButtonProps={{ disabled: !ready, loading: busy }}
      onOk={submit}
      onCancel={onClose}
      footer={(_, { OkBtn, CancelBtn }) => (
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <span style={{ flex: 1, textAlign: 'left', color: palette.sub }}>
            {rows.length} 个型号，合计{' '}
            <b className="num" style={{ fontSize: 16, color: palette.ink }}>
              {formatAmount(batchTotal(rows, draft, whole || withFees), cur)}
            </b>
          </span>
          <CancelBtn />
          <OkBtn />
        </div>
      )}
    >
      <div style={{ display: 'grid', gap: 16 }}>
        {missing.length > 0 && (
          <Alert
            type="warning"
            showIcon
            title={`${missing.map((r) => r.model).join('、')} 没填单价`}
          />
        )}
        {zero.length > 0 && (
          <Alert
            type="warning"
            showIcon
            title={`有 ${zero.length} 行单价为 0：${zero.map((r) => r.model).join('、')}`}
          />
        )}
        <Table
          rowKey="itemId"
          size="middle"
          pagination={false}
          dataSource={rows}
          scroll={{ y: 320 }}
          columns={[
            {
              title: '型号',
              dataIndex: 'model',
              render: (v: string, r) => (
                <div>
                  <b style={{ color: palette.ink, overflowWrap: 'anywhere' }}>
                    {v}
                  </b>
                  <div style={{ fontSize: 12, color: palette.sub }}>
                    {r.soNo}
                  </div>
                </div>
              ),
            },
            {
              title: '草稿数量',
              dataIndex: 'quantity',
              width: 88,
              align: 'right',
            },
            {
              title: '这次下单',
              key: 'take',
              width: 112,
              align: 'right',
              render: (_, r) => (
                <InputNumber
                  style={{ width: '100%' }}
                  styles={{ input: { textAlign: 'right' } }}
                  min={1}
                  max={r.quantity}
                  precision={0}
                  value={r.take}
                  onChange={(v) => setTake((t) => ({ ...t, [r.itemId]: v }))}
                  status={r.take ? undefined : 'error'}
                  aria-label={`${r.model} 这次下单`}
                />
              ),
            },
            {
              title: '留在草稿',
              key: 'left',
              width: 88,
              align: 'right',
              render: (_, r) => {
                const left = r.quantity - (r.take ?? 0);
                return (
                  <span style={{ color: left ? palette.ink : palette.mute }}>
                    {left}
                  </span>
                );
              },
            },
            {
              title: `单价 ${cur}`,
              dataIndex: 'unitPrice',
              width: 104,
              align: 'right',
              render: (v: number | null) => (v == null ? '待填' : money(v)),
            },
            {
              title: `小计 ${cur}`,
              key: 'sum',
              width: 116,
              align: 'right',
              render: (_, r) =>
                r.unitPrice == null
                  ? '—'
                  : money(round2(r.unitPrice * (r.take ?? 0))),
            },
          ]}
        />
        {draft.hasFees && !whole && (
          <div
            style={{
              display: 'flex',
              gap: 12,
              padding: '10px 14px',
              borderRadius: 8,
              background: palette.inset,
            }}
          >
            <Checkbox
              checked={withFees}
              onChange={(e) => setWithFees(e.target.checked)}
              style={{ flex: 1 }}
            >
              {draft.feeName} {money(draft.fees)} 算在这一批
            </Checkbox>
            <span style={{ fontSize: 13, color: palette.sub }}>
              不勾选就留在草稿
            </span>
          </div>
        )}
        <div
          style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}
        >
          <div>
            <FieldLabel required>下单日期</FieldLabel>
            <DatePicker
              value={date}
              onChange={setDate}
              disabledDate={(d) => d.isAfter(dayjs(), 'day')}
              style={{ width: '100%' }}
              aria-label="下单日期"
            />
          </div>
          <div>
            <FieldLabel required>预计发货日期</FieldLabel>
            <DatePicker
              value={shipDate}
              onChange={setShipDate}
              status={shipBad ? 'error' : undefined}
              disabledDate={(d) => !!date && d.isBefore(date, 'day')}
              placeholder="向供应商确认后填写"
              style={{ width: '100%' }}
              aria-label="预计发货日期"
            />
          </div>
        </div>
        <div style={{ fontSize: 13, color: palette.sub }}>
          付款条件、付款方式和开票设置与草稿相同，下单后可以改。
        </div>
      </div>
    </Modal>
  );
};
