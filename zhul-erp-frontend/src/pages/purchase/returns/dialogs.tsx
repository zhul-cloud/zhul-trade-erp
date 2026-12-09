import {
  App,
  AutoComplete,
  Checkbox,
  DatePicker,
  Input,
  InputNumber,
  Modal,
  Select,
  Space,
} from 'antd';
import dayjs, { type Dayjs } from 'dayjs';
import { TriangleAlert } from 'lucide-react';
import React, { useEffect, useState } from 'react';
import { parseSummary } from '@/components/DocFields/DocPage';
import { useFieldErrors } from '@/components/FieldErrors';
import FieldLabel from '@/components/FieldLabel';
import {
  type Payable,
  payableApi,
  SOURCE,
} from '@/pages/finance/payables/service';
import { useUserOptions } from '@/pages/sales/orders/dialogs';
import { readBizError } from '@/pages/sales/service';
import { AttachmentWall } from '@/pages/warehouse/components';
import type { Attachment } from '@/pages/warehouse/service';
import { useAppTheme } from '@/theme/AppTheme';
import { formatAmount } from '@/utils/format';
import { CARRIERS } from '../shipments/ShipmentDrawer';
import {
  creditsPayable,
  type PurchaseReturn,
  purchaseReturnApi,
} from './service';

const noFuture = (d: Dayjs) => d.isAfter(dayjs(), 'day');

/** 寄出：日期、快递必填；填了运费时默认自己垫付（进待报销），也可选公司支付 */
export const ShipModal: React.FC<{
  data?: PurchaseReturn;
  onClose: () => void;
  onDone: () => void;
}> = ({ data, onClose, onDone }) => {
  const { message } = App.useApp();
  const { palette } = useAppTheme();
  const users = useUserOptions();
  const [date, setDate] = useState<Dayjs | null>(dayjs());
  const [carrier, setCarrier] = useState('');
  const [trackingNo, setTrackingNo] = useState('');
  const [freight, setFreight] = useState<number | null>(null);
  const [payerId, setPayerId] = useState<number>();
  const [companyPaid, setCompanyPaid] = useState(false);
  const [proofs, setProofs] = useState<Attachment[]>([]);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!data) return;
    setDate(dayjs());
    setCarrier('');
    setTrackingNo('');
    setFreight(null);
    setPayerId(undefined);
    setCompanyPaid(false);
    setProofs([]);
  }, [data]);
  const errs = useFieldErrors(
    {
      date: !date && '请选择寄出日期',
      carrier: !carrier.trim() && '请填写快递公司',
      trackingNo: !trackingNo.trim() && '请填写快递单号',
    },
    data,
  );
  if (!data) return null;
  const hasFreight = (freight ?? 0) > 0;
  // 寄什么：供应商 · 第一个型号 × 数量，等 N 项（UI-139 第 7 批）。详情带明细，列表行只有摘要「A × 2、B × 3」；× 两侧空格同摘要
  const lines = data.items?.length
    ? data.items.map((i) => ({ model: i.model, quantity: i.quantity }))
    : parseSummary(data.itemSummary);
  const first = lines[0];
  const what = [
    data.supplierName,
    first &&
      `${first.model}${first.quantity ? ` × ${first.quantity}` : ''}${
        lines.length > 1 ? `，等 ${lines.length} 项` : ''
      }`,
  ]
    .filter(Boolean)
    .join(' · ');
  return (
    <Modal
      open
      onCancel={onClose}
      width={560}
      title={`寄出 · ${data.returnNo}`}
      okText="寄出"
      okButtonProps={{ loading: busy }}
      onOk={async () => {
        if (!errs.validate() || !date) return;
        setBusy(true);
        try {
          await purchaseReturnApi.ship(data.id, {
            shipDate: date.format('YYYY-MM-DD'),
            carrier: carrier.trim(),
            trackingNo: trackingNo.trim(),
            freightCny: freight ?? undefined,
            payerId: hasFreight && !companyPaid ? payerId : undefined,
            companyPaid: hasFreight && companyPaid,
            proofIds: proofs.map((f) => f.id),
          });
          message.success('已寄出');
          onDone();
        } catch (e) {
          message.error(readBizError(e).message);
        } finally {
          setBusy(false);
        }
      }}
      destroyOnHidden
    >
      <Space orientation="vertical" size={14} style={{ width: '100%' }}>
        {what && (
          <div
            data-testid="ship-what"
            style={{
              color: palette.sub,
              fontSize: 13,
              overflowWrap: 'anywhere',
            }}
          >
            {what}
          </div>
        )}
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: '1fr 1fr',
            gap: 12,
          }}
        >
          <div>
            <FieldLabel required>寄出日期</FieldLabel>
            <DatePicker
              status={errs.status('date')}
              value={date}
              onChange={setDate}
              disabledDate={noFuture}
              style={{ width: '100%' }}
              aria-label="寄出日期"
            />
            {errs.error('date')}
          </div>
          <div>
            <FieldLabel>运费（元）</FieldLabel>
            <InputNumber<number>
              min={0}
              precision={2}
              prefix="CNY"
              value={freight}
              onChange={setFreight}
              placeholder="没有可不填"
              style={{ width: '100%' }}
              aria-label="运费"
            />
          </div>
          <div>
            <FieldLabel required>快递公司</FieldLabel>
            <AutoComplete
              status={errs.status('carrier')}
              options={CARRIERS}
              value={carrier}
              onChange={setCarrier}
              style={{ width: '100%' }}
              aria-label="快递公司"
            />
            {errs.error('carrier')}
          </div>
          <div>
            <FieldLabel required>快递单号</FieldLabel>
            <Input
              status={errs.status('trackingNo')}
              maxLength={64}
              value={trackingNo}
              onChange={(e) => setTrackingNo(e.target.value)}
              aria-label="快递单号"
            />
            {errs.error('trackingNo')}
          </div>
        </div>
        {hasFreight && (
          <div
            style={{
              padding: '12px 14px',
              borderRadius: 12,
              background: palette.inset,
              display: 'grid',
              gap: 10,
            }}
          >
            <Checkbox
              checked={companyPaid}
              onChange={(e) => setCompanyPaid(e.target.checked)}
            >
              公司支付（不进待报销）
            </Checkbox>
            {!companyPaid && (
              <>
                <Select
                  allowClear
                  showSearch={{ optionFilterProp: 'label' }}
                  placeholder="垫付人，默认自己"
                  value={payerId}
                  onChange={setPayerId}
                  options={users}
                  style={{ width: '100%' }}
                  aria-label="运费垫付人"
                />
                <AttachmentWall
                  ownerType="RETURN_PROOF"
                  value={proofs}
                  onChange={setProofs}
                  max={5}
                  empty="运费截图（选填，报销时也可补传）"
                  accept="image/*,application/pdf"
                />
              </>
            )}
          </div>
        )}
      </Space>
    </Modal>
  );
};

/**
 * 完成：供应商签收。售后退货必须填退款或抵扣（没有填 0），按采购订单币种，
 * 完成后冲减采购订单应付；到货差异来源只记签收。
 */
export const CompleteModal: React.FC<{
  data?: PurchaseReturn;
  onClose: () => void;
  onDone: () => void;
}> = ({ data, onClose, onDone }) => {
  const { message } = App.useApp();
  const { palette } = useAppTheme();
  const [date, setDate] = useState<Dayjs | null>(dayjs());
  const [amount, setAmount] = useState<number | null>(null);
  const [note, setNote] = useState('');
  const [payable, setPayable] = useState<Payable | null>();
  const [busy, setBusy] = useState(false);
  // 售后退货、库存退回：登记供应商退款或抵扣，冲减应付
  const afterSales = creditsPayable(data?.sourceType, data?.reorder);
  useEffect(() => {
    if (!data) return;
    setDate(dayjs());
    setAmount(null);
    setNote('');
    setPayable(undefined);
    if (afterSales && data.poId)
      payableApi
        .bySource(SOURCE.PO, data.poId)
        .then(setPayable)
        // 没有应付权限时不显示应付变化
        .catch(() => setPayable(null));
  }, [data]);
  const errs = useFieldErrors(
    {
      date: !date && '请选择签收日期',
      amount:
        afterSales &&
        amount == null &&
        '请填写供应商退款或抵扣金额，没有就填 0',
    },
    data,
  );
  if (!data) return null;
  const cur = data.currencyCode ?? 'CNY';
  const after = payable ? payable.amount - (amount ?? 0) : 0;
  const over = payable ? payable.paidAmount - after : 0;
  return (
    <Modal
      open
      onCancel={onClose}
      width={560}
      title={`完成 · ${data.returnNo}`}
      okText="完成"
      okButtonProps={{ loading: busy }}
      onOk={async () => {
        if (!errs.validate() || !date) return;

        setBusy(true);
        try {
          await purchaseReturnApi.complete(data.id, {
            signedDate: date.format('YYYY-MM-DD'),
            refundAmount: afterSales ? (amount ?? 0) : undefined,
            settleNote: note.trim() || undefined,
          });
          message.success('已完成');
          onDone();
        } catch (e) {
          message.error(readBizError(e).message);
        } finally {
          setBusy(false);
        }
      }}
      destroyOnHidden
    >
      <Space orientation="vertical" size={14} style={{ width: '100%' }}>
        <div>
          <FieldLabel required>签收日期</FieldLabel>
          <DatePicker
            status={errs.status('date')}
            value={date}
            onChange={setDate}
            disabledDate={(d) =>
              noFuture(d) ||
              (!!data.shipDate && d.isBefore(dayjs(data.shipDate), 'day'))
            }
            style={{ width: '100%' }}
            aria-label="签收日期"
          />
          {errs.error('date')}
        </div>
        {data.reorder && (
          <div style={{ color: palette.mute, fontSize: 13 }}>
            重新采购：{data.poNo}{' '}
            的应付已随订购数量减少，供应商的退款在应付管理登记
          </div>
        )}
        {afterSales && (
          <>
            <div>
              <FieldLabel required>供应商退款或抵扣</FieldLabel>
              <InputNumber<number>
                status={errs.status('amount')}
                min={0}
                precision={2}
                value={amount}
                onChange={setAmount}
                suffix={`${cur} · 采购订单币种`}
                placeholder="没有就填 0"
                style={{ width: '100%' }}
                aria-label="供应商退款或抵扣"
              />
              {errs.error('amount')}
            </div>
            {payable && (
              <div style={{ display: 'grid', gap: 8, fontSize: 13 }}>
                <div style={{ display: 'flex' }}>
                  <span style={{ flex: 1 }}>{data.poNo} 应付</span>
                  <b>
                    {formatAmount(payable.amount, cur)} →{' '}
                    {formatAmount(after, cur)}
                  </b>
                </div>
                <div style={{ display: 'flex' }}>
                  <span style={{ flex: 1 }}>已付</span>
                  <b>{formatAmount(payable.paidAmount, cur)}</b>
                </div>
                {over > 0 && (
                  <div
                    style={{
                      padding: '10px 12px',
                      borderRadius: 10,
                      background: palette.orangeSoft,
                      color: palette.orange,
                    }}
                  >
                    <TriangleAlert size="1em" /> 已付超出{' '}
                    {formatAmount(over, cur)}
                    ，完成后成为供应商欠款，由财务退款或抵扣
                  </div>
                )}
              </div>
            )}
          </>
        )}
        <div>
          <FieldLabel>说明</FieldLabel>
          <Input
            maxLength={300}
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder={afterSales ? '如 供应商同意全额退款' : '选填'}
            aria-label="说明"
          />
        </div>
      </Space>
    </Modal>
  );
};

/** 改数量（待寄出、售后来源）：只能减少；减少的数量回到退货入库单待处理 */
export const QuantityModal: React.FC<{
  data?: PurchaseReturn;
  onClose: () => void;
  onDone: () => void;
}> = ({ data, onClose, onDone }) => {
  const { message } = App.useApp();
  const { palette } = useAppTheme();
  const [qty, setQty] = useState<Record<number, number | null>>({});
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!data) return;
    const q: Record<number, number | null> = {};
    data.items.forEach((i) => {
      q[i.id] = i.quantity;
    });
    setQty(q);
  }, [data]);
  if (!data) return null;
  return (
    <Modal
      open
      onCancel={onClose}
      width={520}
      title={`改数量 · ${data.returnNo}`}
      okText="保存"
      okButtonProps={{ loading: busy }}
      onOk={async () => {
        setBusy(true);
        try {
          await purchaseReturnApi.quantities(
            data.id,
            data.items.map((i) => ({
              itemId: i.id,
              quantity: qty[i.id] ?? 0,
            })),
          );
          message.success('已保存');
          onDone();
        } catch (e) {
          message.error(readBizError(e).message);
        } finally {
          setBusy(false);
        }
      }}
      destroyOnHidden
    >
      <Space orientation="vertical" size={12} style={{ width: '100%' }}>
        <div style={{ fontSize: 13, color: palette.sub }}>
          只能减少，减少的数量回到退货入库单「待处理」，可重新选择去向。
        </div>
        {data.items.map((i) => (
          <div
            key={i.id}
            style={{ display: 'flex', alignItems: 'center', gap: 12 }}
          >
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ fontWeight: 600, color: palette.ink }}>
                {i.model}
              </div>
              <div style={{ fontSize: 12, color: palette.mute }}>
                原 {i.quantity} 个
              </div>
            </div>
            <InputNumber<number>
              min={0}
              max={i.quantity}
              precision={0}
              value={qty[i.id] ?? null}
              onChange={(v) => setQty((s) => ({ ...s, [i.id]: v }))}
              style={{ width: 120 }}
              aria-label={`${i.model} 数量`}
            />
          </div>
        ))}
      </Space>
    </Modal>
  );
};
