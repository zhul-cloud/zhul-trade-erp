import { Alert, App, Button, Input, InputNumber, Modal, Table } from 'antd';
import React, { useEffect, useRef, useState } from 'react';
import { Callout } from '@/components/Callout';
import { useDirtyClose } from '@/components/ConfirmDanger';
import { useFieldErrors } from '@/components/FieldErrors';
import FieldLabel from '@/components/FieldLabel';
import { useAppTheme } from '@/theme/AppTheme';
import { formatAmount } from '@/utils/format';
import { liveRequests } from '@/utils/liveRequests';
import { invoiceCostOf, round2 } from '../calc';
import {
  FEE_TYPE,
  type PoItem,
  type PoPaid,
  type PurchaseOrder,
  poApi,
  readBizError,
} from '../service';

/** 还能取消的数量：没发的，不含少发、还没在到货差异里处理的 */
export const cancellableQty = (i: PoItem) =>
  Math.max(0, i.unshippedQty - (i.pendingShortQty ?? 0));

/** 默认带出来源订单已经减少、还没发货的数量 */
const defaults = (po: PurchaseOrder) =>
  Object.fromEntries(
    po.items.map((i) => [
      i.id,
      Math.min(i.soReducedQuantity ?? 0, cancellableQty(i)) || null,
    ]),
  ) as Record<number, number | null>;

const goodsOf = (po: PurchaseOrder, cut: Record<number, number | null>) =>
  round2(
    po.items.reduce(
      (s, i) => s + (i.quantity - (cut[i.id] ?? 0)) * Number(i.unitPrice ?? 0),
      0,
    ),
  );

/** 已开票的开票金额不跟着变 */
const INVOICED = 2;
/** 取消后的开票金额：没填的跟货款走；填过的按货款减少的比例减，已开票的不动（同后端 cancelUnshipped） */
export const invoiceAfterCancel = (
  po: PurchaseOrder,
  cut: Record<number, number | null>,
) => {
  const goods = goodsOf(po, cut);
  if (po.invoiceAmount == null) return goods;
  const before = goodsOf(po, {});
  return before > 0 && po.invoiceStatus !== INVOICED
    ? round2((Number(po.invoiceAmount) * goods) / before)
    : Number(po.invoiceAmount);
};

/** 取消后的采购合计，算法同详情页的即时预览 */
export const totalAfterCancel = (
  po: PurchaseOrder,
  cut: Record<number, number | null>,
) => {
  const goods = goodsOf(po, cut);
  const fees = po.fees.reduce(
    (s, f) => s + (f.feeType === FEE_TYPE.DISCOUNT ? -1 : 1) * Number(f.amount),
    0,
  );
  const invoice = po.invoiceRequired
    ? invoiceCostOf(invoiceAfterCancel(po, cut), Number(po.taxPoint))
    : 0;
  return round2(goods + fees + invoice);
};

/**
 * 取消未发货的型号（spec purchase/purchase-order，openspec feedback-1229）：已有发货、整单不能取消时，
 * 把没发的数量取消掉，应付按新合计重算；已付多出来的记为供应商欠款。
 */
const CancelUnshippedModal: React.FC<{
  open: boolean;
  po: PurchaseOrder;
  onClose: () => void;
  onDone: (next: PurchaseOrder) => void;
}> = ({ open, po, onClose, onDone }) => {
  const { message } = App.useApp();
  const { palette } = useAppTheme();
  const [cut, setCut] = useState<Record<number, number | null>>({});
  const [reason, setReason] = useState('');
  const [money, setMoney] = useState<PoPaid>();
  const [loadError, setLoadError] = useState<string>();
  const [retry, setRetry] = useState(0);
  const [touched, setTouched] = useState(false);
  const [busy, setBusy] = useState(false);
  // 只在打开时带出默认数量：弹窗开着时采购单重新取数，不清掉已经填的
  const latest = useRef(po);
  latest.current = po;
  useEffect(() => {
    if (!open) return;
    setCut(defaults(latest.current));
    setReason('');
    setTouched(false);
  }, [open]);
  // 单独取数：重试时不清掉已经填的；retry 只用来触发重新取数
  const poId = po.id;
  useEffect(() => {
    if (!open) return undefined;
    const { live, cancel } = liveRequests();
    setMoney(undefined);
    setLoadError(undefined);
    live(poApi.paid(poId))
      .then(setMoney)
      .catch((e) => setLoadError(readBizError(e).message));
    return cancel;
  }, [open, poId, retry]);
  const close = useDirtyClose({
    open,
    onClose,
    dirty: touched,
    what: '取消数量',
  });

  const picked = po.items.filter((i) => (cut[i.id] ?? 0) > 0);
  const all = po.items.every((i) => i.quantity - (cut[i.id] ?? 0) <= 0);
  const after = totalAfterCancel(po, cut);
  const charges = po.fees.reduce(
    (s, f) => s + (f.feeType === FEE_TYPE.DISCOUNT ? 0 : Number(f.amount)),
    0,
  );
  const discount = po.fees.reduce(
    (s, f) => s + (f.feeType === FEE_TYPE.DISCOUNT ? Number(f.amount) : 0),
    0,
  );
  const errs = useFieldErrors(
    {
      qty:
        picked.length === 0
          ? '请填写取消数量'
          : all
            ? '所有型号都要取消，请用「取消采购订单」'
            : round2(goodsOf(po, cut) + charges - discount) < 0 &&
              '取消后剩余货款不够抵优惠，请先修改优惠',
      reason: !reason.trim() && '请填写取消原因',
    },
    open,
  );
  const cur = po.currencyCode;
  const paid = Number(money?.paidAmount ?? 0);
  // 折价接收、采购退货已经冲减的应付：取消后照样冲减，欠款和应付单一致
  const deducted =
    money?.payableAmount == null
      ? 0
      : Math.max(
          0,
          round2(Number(po.totalAmount) - Number(money.payableAmount)),
        );
  const owed = money ? round2(paid - Math.max(0, after - deducted)) : 0;
  const invoice = invoiceAfterCancel(po, cut);

  const submit = async () => {
    if (!errs.validate() || !money) return;
    setBusy(true);
    try {
      const next = await poApi.cancelUnshipped(po.id, {
        items: picked.map((i) => ({
          itemId: i.id,
          quantity: cut[i.id] as number,
        })),
        reason: reason.trim(),
      });
      message.success('已取消未发货的型号');
      onDone(next);
    } catch (e) {
      message.error(readBizError(e).message);
    } finally {
      setBusy(false);
    }
  };

  const kv = (label: string, value: React.ReactNode, color?: string) => (
    <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12 }}>
      <span style={{ color: palette.sub }}>{label}</span>
      <b className="num" style={{ color: color ?? palette.ink }}>
        {value}
      </b>
    </div>
  );

  return (
    <Modal
      open={open}
      width={720}
      title="取消未发货的型号"
      okText="取消型号"
      cancelText="返回"
      okButtonProps={{ danger: true, loading: busy, disabled: !money }}
      onOk={submit}
      onCancel={close}
      destroyOnHidden
    >
      <div style={{ display: 'grid', gap: 16 }}>
        <Callout>只用于供应商已退款、会退款或还没付款的型号</Callout>
        <div>
          <Table<PoItem>
            rowKey="id"
            size="small"
            pagination={false}
            dataSource={po.items.filter((i) => i.quantity > 0)}
            scroll={po.items.length > 6 ? { y: 360 } : undefined}
            columns={[
              {
                title: '型号',
                dataIndex: 'model',
                render: (v: string, r) => (
                  <div>
                    <b style={{ color: palette.ink, overflowWrap: 'anywhere' }}>
                      {v}
                    </b>
                    {(r.soReducedQuantity ?? 0) > 0 && (
                      <div style={{ fontSize: 12, color: palette.mute }}>
                        来源订单已减少 {r.soReducedQuantity} 个
                      </div>
                    )}
                    {(r.pendingShortQty ?? 0) > 0 && (
                      <div style={{ fontSize: 12, color: palette.mute }}>
                        {r.pendingShortQty} 个少发，请在到货差异里处理
                      </div>
                    )}
                  </div>
                ),
              },
              {
                title: '订购',
                dataIndex: 'quantity',
                align: 'right',
                width: 64,
              },
              {
                title: '已发',
                dataIndex: 'shippedQty',
                align: 'right',
                width: 64,
              },
              {
                title: '单价',
                dataIndex: 'unitPrice',
                align: 'right',
                width: 130,
                render: (v?: number | null) =>
                  v == null ? '—' : formatAmount(v, cur),
              },
              {
                title: '取消数量',
                key: 'cut',
                width: 140,
                render: (_, r) =>
                  cancellableQty(r) > 0 ? (
                    <InputNumber<number>
                      min={0}
                      max={cancellableQty(r)}
                      precision={0}
                      placeholder="0"
                      status={errs.status('qty')}
                      value={cut[r.id] ?? null}
                      onChange={(v) => {
                        setTouched(true);
                        setCut((c) => ({ ...c, [r.id]: v }));
                      }}
                      style={{ width: '100%' }}
                      aria-label={`${r.model} 取消数量`}
                    />
                  ) : (
                    <span style={{ color: palette.mute }}>
                      {r.unshippedQty > 0 ? '少发待处理' : '已全部发货'}
                    </span>
                  ),
              },
            ]}
          />
          {errs.error('qty')}
        </div>
        <div>
          <FieldLabel required>取消原因</FieldLabel>
          <Input
            status={errs.status('reason')}
            value={reason}
            maxLength={200}
            placeholder="如：供应商缺货，款已退回"
            onChange={(e) => {
              setTouched(true);
              setReason(e.target.value);
            }}
            aria-label="取消原因"
          />
          {errs.error('reason')}
        </div>
        <div
          style={{
            display: 'grid',
            gap: 6,
            padding: '12px 14px',
            borderRadius: 12,
            background: palette.inset,
            fontSize: 13,
          }}
        >
          {kv(
            '采购合计',
            `${formatAmount(po.totalAmount, cur)} → ${formatAmount(after, cur)}`,
          )}
          {po.invoiceRequired &&
            po.invoiceAmount != null &&
            kv(
              '开票金额',
              invoice === Number(po.invoiceAmount)
                ? `${formatAmount(invoice, cur)}${po.invoiceStatus === INVOICED ? '（已开票，不变）' : ''}`
                : `${formatAmount(po.invoiceAmount, cur)} → ${formatAmount(invoice, cur)}`,
            )}
          {deducted > 0 && kv('折价、退货冲减', formatAmount(-deducted, cur))}
          {money && kv('已付款', formatAmount(paid, cur))}
          {owed > 0 && (
            <>
              {kv('供应商欠款', formatAmount(owed, cur), palette.orange)}
              <div style={{ fontSize: 12, color: palette.sub }}>
                {money?.companyPaid
                  ? '应付单会标「待退款」，收到后由财务登记供应商退款'
                  : money?.advancePaid
                    ? '钱退给垫付人，由垫付人登记「已收到退款」'
                    : '留在应付单上，可以抵扣这个供应商的下一笔'}
              </div>
            </>
          )}
        </div>
        {loadError && (
          <Alert
            type="error"
            showIcon
            title={`已付金额没能加载：${loadError}`}
            action={
              <Button size="small" onClick={() => setRetry((n) => n + 1)}>
                重试
              </Button>
            }
          />
        )}
      </div>
    </Modal>
  );
};

export default CancelUnshippedModal;
