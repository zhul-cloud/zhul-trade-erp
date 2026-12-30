import { request, useAccess } from '@umijs/max';
import {
  Alert,
  App,
  Button,
  Checkbox,
  DatePicker,
  Drawer,
  Input,
  InputNumber,
  Modal,
  Radio,
  Segmented,
  Select,
  Skeleton,
  Table,
} from 'antd';
import dayjs from 'dayjs';
import { FileText, PencilLine, Plus, Trash2 } from 'lucide-react';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Callout } from '@/components/Callout';
import {
  PoolOptionLabel,
  poolOf,
  useClaimCustomer,
} from '@/components/ClaimCustomer';
import { MethodCards, RadioDot, WizardSteps } from '@/components/CreateMethod';
import {
  DICT_SALES_FEE_TYPE,
  feeLabelOf,
  newSalesFeeRow,
  type SalesFeeRow,
  SalesFeeRows,
  salesFeePayload,
  salesFeeRowError,
  toSalesFeeRow,
  useFeeTypes,
} from '@/components/FeeRows';
import { useFieldErrors } from '@/components/FieldErrors';
import FieldLabel from '@/components/FieldLabel';
import { ReasonButton } from '@/components/ReasonButton';
import { selectionLabels } from '@/components/TableColumns';
import { ProductSelect } from '@/pages/product/components/ProductSelect';
import { useCountries } from '@/pages/product/components/useCountries';
import type { ProductOption } from '@/pages/product/service';
import { CURRENCIES } from '@/pages/quotation/components';
import type { Attachment } from '@/pages/warehouse/service';
import { type CustomerItem, searchCustomers } from '@/services/zhul/masterdata';
import { useDutyUsers, withCurrent } from '@/services/zhul/useDutyUsers';
import { useAppTheme } from '@/theme/AppTheme';
import { choiceCard } from '@/theme/selection';
import { formatAmount, formatMoney } from '@/utils/format';
import { liveRequests } from '@/utils/liveRequests';
import { KIND, Pill, RECEIPT_STATUS, ReceiptStatusPill } from '../components';
import {
  type CreateOrderLine,
  type EditScope,
  FEE_COLLECTION,
  type Order,
  type OrderCandidatePi,
  type Order as OrderDetail,
  type OrderFeeInput,
  orderApi,
  type Pi,
  piApi,
  type ReorderDraft,
  readBizError,
} from '../service';
import { ORDER_FILE_MAX, OrderFileList, OrderFileUpload } from './OrderFiles';
import { BuyFirstReason, type BuyWhen, BuyWhenCards } from './purchaseHold';

export const STOCK = { SPOT: 1, FUTURES: 2 } as const;

/** 现货 / 期货是订单属性，不是流程状态：属性色，现货蓝、期货紫（D75） */
export const StockPill: React.FC<{ type?: number }> = ({ type }) => (
  <Pill tone={type === STOCK.FUTURES ? 'purple' : 'blue'}>
    {type === STOCK.FUTURES ? '期货' : '现货'}
  </Pill>
);

/** 本租户启用的用户（垫付人、采购退货负责人用，谁都可以选）；业务员、采购员下拉用 useDutyUsers */
export const useUserOptions = () => {
  const [users, setUsers] = useState<{ value: number; label: string }[]>([]);
  useEffect(() => {
    request<{ data: { id: number; name: string }[] }>(
      '/api/v1/purchase/purchasers',
      { method: 'GET', skipErrorHandler: true },
    )
      .then((res) =>
        setUsers(res.data.map((u) => ({ value: u.id, label: u.name }))),
      )
      .catch(() => setUsers([]));
  }, []);
  return users;
};

const today = () => dayjs().endOf('day');

// ---------------------------------------------------------------- 转成订单

/** 销售日期默认取最早的有效水单付款日期或到账日期，没有时取当天 */
const defaultSalesDate = (pi: Pi) => {
  const dates = pi.receipts
    .filter((r) => r.status === 1 && r.receiptDate)
    .map((r) => r.receiptDate as string)
    .sort();
  return dates.length ? dayjs(dates[0]) : dayjs();
};

export const ConvertOrderModal: React.FC<{
  pi?: Pi;
  open: boolean;
  onClose: () => void;
  onDone: (order: Order) => void;
}> = ({ pi, open, onClose, onDone }) => {
  const { message } = App.useApp();
  const { palette } = useAppTheme();
  const [date, setDate] = useState<dayjs.Dayjs | null>(dayjs());
  const [busy, setBusy] = useState(false);
  const [buy, setBuy] = useState<BuyWhen>();
  const [reason, setReason] = useState('');
  const [files, setFiles] = useState<Attachment[]>([]);
  const [remark, setRemark] = useState('');

  useEffect(() => {
    if (open && pi) {
      setDate(defaultSalesDate(pi));
      setBuy(undefined);
      setReason('');
      setFiles([]);
      setRemark(pi.version.remark ?? '');
    }
  }, [open, pi]);

  if (!pi) return null;
  const cur = pi.currencyCode;
  const slips = pi.receipts.filter(
    (r) => r.kind === KIND.SLIP && r.status === 1,
  );
  // 没有水单也没有到账：要选「暂不采购」或「先采购后收款」，后者写原因
  const unpaid = pi.receiptStatus === RECEIPT_STATUS.NONE;
  const ready =
    !!date && (!unpaid || buy === 'hold' || (buy === 'now' && !!reason.trim()));

  const submit = async () => {
    if (!date) return;
    setBusy(true);
    try {
      onDone(
        await piApi.convert(
          pi.id,
          date.format('YYYY-MM-DD'),
          !unpaid
            ? undefined
            : buy === 'hold'
              ? { hold: true }
              : { reason: reason.trim() },
          { remark: remark.trim(), attachmentIds: files.map((f) => f.id) },
        ),
      );
    } catch (e) {
      message.error(readBizError(e).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      open={open}
      onCancel={onClose}
      width={560}
      title={`转成订单 · ${pi.piNo}`}
      okText="转成订单"
      okButtonProps={{ disabled: !ready, loading: busy }}
      onOk={submit}
    >
      <div
        style={{
          padding: 14,
          borderRadius: 12,
          background: palette.inset,
          marginBottom: 16,
          fontSize: 13,
          display: 'grid',
          gap: 6,
        }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between' }}>
          <span style={{ color: palette.sub }}>
            合计（Rev.{pi.currentVersionNo}）
          </span>
          <b>{formatAmount(pi.version.totalAmount, cur)}</b>
        </div>
        <div style={{ display: 'flex', justifyContent: 'space-between' }}>
          <span style={{ color: palette.sub }}>已到账</span>
          <b>{formatAmount(pi.receivedAmount, cur)}</b>
        </div>
        {slips.map((s) => (
          <div
            key={s.id}
            style={{ display: 'flex', justifyContent: 'space-between' }}
          >
            <span style={{ color: palette.sub }}>水单</span>
            <b>
              {formatAmount(s.amount, cur)} · {s.receiptDate?.slice(5)} 付款
            </b>
          </div>
        ))}
        {unpaid && (
          <div style={{ display: 'flex', justifyContent: 'space-between' }}>
            <span style={{ color: palette.sub }}>水单</span>
            <b>无</b>
          </div>
        )}
      </div>
      {unpaid && (
        <div style={{ marginBottom: 16 }}>
          <FieldLabel required>客户还没有付款，要现在采购吗</FieldLabel>
          <BuyWhenCards value={buy} onChange={setBuy} />
          {buy === 'now' && (
            <div style={{ marginTop: 16 }}>
              <BuyFirstReason value={reason} onChange={setReason} />
            </div>
          )}
        </div>
      )}
      <FieldLabel required>销售日期</FieldLabel>
      <DatePicker
        style={{ width: '100%' }}
        value={date}
        onChange={setDate}
        disabledDate={(d) => d.isAfter(today())}
        aria-label="销售日期"
      />
      <div style={{ fontSize: 12, color: palette.mute, margin: '6px 0 14px' }}>
        默认取最早的水单付款日期或到账日期，都没有时取当天；统计按销售日期
      </div>
      <div style={{ marginBottom: 6, fontSize: 13, color: palette.sub }}>
        附件
      </div>
      <div style={{ display: 'grid', gap: 8, marginBottom: 14 }}>
        <OrderFileList
          files={files}
          onRemove={(a) =>
            setFiles((prev) => prev.filter((f) => f.id !== a.id))
          }
        />
        {files.length < ORDER_FILE_MAX && (
          <OrderFileUpload
            dragger
            count={files.length}
            onUploaded={(a) => setFiles((prev) => [...prev, a])}
          />
        )}
      </div>
      <div style={{ marginBottom: 6, fontSize: 13, color: palette.sub }}>
        备注{' '}
        {pi.version.remark && (
          <span style={{ fontSize: 12, color: palette.mute }}>
            已带出 PI 备注，可修改
          </span>
        )}
      </div>
      <Input.TextArea
        rows={2}
        maxLength={500}
        showCount
        value={remark}
        onChange={(e) => setRemark(e.target.value)}
        aria-label="备注"
        style={{ marginBottom: 20 }}
      />
      <div style={{ fontSize: 13, color: palette.sub, lineHeight: 1.8 }}>
        转成订单后：型号按货期带出现货 /
        期货，采购员取被选为采购成本价的那条回价的询价人；PI
        锁定，来源报价单按成交的型号推进。成交内容不能改，只能取消订单。
      </div>
    </Modal>
  );
};

// ---------------------------------------------------------------- 手动创建订单

interface Line extends Partial<CreateOrderLine> {
  key: number;
  /** 选中商品档案后带出，只读显示 */
  brand?: string;
  category?: string;
  /** 「再下一单」带过来的商品档案，用来显示选中项 */
  initial?: ProductOption;
  /** 「再下一单」原订单的型号；没有商品档案时提示先建档 */
  reorderModel?: string;
  /** 修改订单：原有型号能改什么（0-不能改、1-只能改单价、2-都可以）；新增的为空 */
  scope?: EditScope | null;
  /** 带过来的采购员姓名：他已不在采购员名单时下拉仍显示姓名 */
  purchaserName?: string | null;
}

let lineSeq = 0;
const newLine = (): Line => ({
  key: ++lineSeq,
  quantity: 1,
  stockType: STOCK.SPOT,
});

/**
 * 「再下一单」第一步：列出原订单的型号（已全部取消的不列），默认全选，普通费用可选是否带入；
 * 至少选一个型号，确认后把选中的内容交给手动建单预填（openspec feedback-1119）。
 */
export const ReorderPickModal: React.FC<{
  soId?: number;
  onCancel: () => void;
  onNext: (draft: ReorderDraft) => void;
}> = ({ soId, onCancel, onNext }) => {
  const { message } = App.useApp();
  const { palette } = useAppTheme();
  const [draft, setDraft] = useState<ReorderDraft>();
  const [picked, setPicked] = useState<number[]>([]);
  const [withFees, setWithFees] = useState(true);

  useEffect(() => {
    setDraft(undefined);
    setWithFees(true);
    if (!soId) return;
    orderApi
      .reorder(soId)
      .then((d) => {
        setDraft(d);
        setPicked(d.items.map((_, i) => i));
      })
      .catch((e) => {
        message.error(readBizError(e).message);
        onCancel();
      });
  }, [soId]);

  const rows = (draft?.items ?? []).map((item, index) => ({ ...item, index }));
  const next = () => {
    if (!draft) return;
    onNext({
      ...draft,
      items: draft.items.filter((_, i) => picked.includes(i)),
      fees: withFees ? draft.fees : [],
    });
  };
  const feeText = (draft?.fees ?? [])
    .map(
      (f) =>
        `${feeLabelOf(f)} ${formatAmount(f.amount, draft?.currencyCode ?? 'USD')}`,
    )
    .join('、');

  return (
    <Modal
      open={soId !== undefined}
      title="再下一单 · 选择型号"
      width={720}
      destroyOnHidden
      onCancel={onCancel}
      footer={
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <span
            style={{
              flex: 1,
              textAlign: 'left',
              fontSize: 12,
              color: palette.mute,
            }}
          >
            {draft
              ? `已选 ${picked.length} / ${draft.items.length} · 已全部取消的型号不列出`
              : ''}
          </span>
          <Button onClick={onCancel}>取消</Button>
          <Button
            type="primary"
            disabled={!draft || picked.length === 0}
            onClick={next}
          >
            下一步（{picked.length} 个型号）
          </Button>
        </div>
      }
    >
      {!draft ? (
        <Skeleton active paragraph={{ rows: 4 }} />
      ) : (
        <>
          <div style={{ fontSize: 12, color: palette.mute, marginBottom: 12 }}>
            复制 {draft.sourceSoNo}（{draft.customerName} · {draft.currencyCode}
            ）。勾选这次要的型号，下一步按原订单预填数量、单价与采购信息，可以再改。
          </div>
          <Table
            size="small"
            rowKey="index"
            dataSource={rows}
            pagination={false}
            scroll={{ y: 360 }}
            rowSelection={{
              ...selectionLabels(
                (r: (typeof rows)[number]) => r.mpnDisplay ?? r.model,
              ),
              selectedRowKeys: picked,
              onChange: (keys) => setPicked(keys.map(Number)),
            }}
            columns={[
              {
                title: '型号 · 品牌',
                key: 'model',
                render: (_, r) => (
                  <div>
                    <b style={{ color: palette.ink }}>
                      {r.mpnDisplay ?? r.model}
                    </b>
                    <div style={{ fontSize: 12, color: palette.mute }}>
                      {[r.brandName ?? r.brand, r.categoryName]
                        .filter(Boolean)
                        .join(' · ')}
                    </div>
                  </div>
                ),
              },
              {
                title: '数量',
                align: 'right' as const,
                dataIndex: 'quantity',
                width: 80,
              },
              {
                title: `单价（${draft.currencyCode}）`,
                align: 'right',
                dataIndex: 'unitPrice',
                width: 120,
                render: (v: number) => formatMoney(v),
              },
              {
                title: '现货 / 期货',
                dataIndex: 'stockType',
                width: 100,
                render: (v?: number) => (v === STOCK.FUTURES ? '期货' : '现货'),
              },
            ]}
          />
          {draft.fees.length > 0 && (
            <Checkbox
              checked={withFees}
              onChange={(e) => setWithFees(e.target.checked)}
              style={{ marginTop: 12 }}
            >
              普通费用一起带入：{feeText}
            </Checkbox>
          )}
        </>
      )}
    </Modal>
  );
};

export const CreateOrderDrawer: React.FC<{
  open: boolean;
  onClose: () => void;
  onDone: (order: Order) => void;
  /** 「再下一单」：按选好的型号与费用预填（spec sales/sales-order「再下一单」，先在 ReorderPickModal 里选） */
  reorder?: ReorderDraft;
  /** 修改未付款的手动订单：客户、币种、日期不变，改型号与费用（openspec sales-order-edit-before-payment） */
  edit?: Order;
}> = ({ open, onClose, onDone, reorder, edit }) => {
  const { message } = App.useApp();
  const { palette } = useAppTheme();
  const { zhOf } = useCountries();
  const access = useAccess() as Record<string, boolean>;
  const users = useDutyUsers('PURCHASE');
  const [customerId, setCustomerId] = useState<number>();
  const [customerOptions, setCustomerOptions] = useState<
    { value: number; label: string; pool?: CustomerItem }[]
  >([]);
  const claim = useClaimCustomer();
  const [currency, setCurrency] = useState('USD');
  const [date, setDate] = useState<dayjs.Dayjs | null>(dayjs());
  const [due, setDue] = useState<dayjs.Dayjs | null>(null);
  const [lines, setLines] = useState<Line[]>([newLine()]);
  const [files, setFiles] = useState<Attachment[]>([]);
  const [remark, setRemark] = useState('');
  const [hold, setHold] = useState(false);
  const [fees, setFees] = useState<FeeRow[]>([]);
  const [feeTried, setFeeTried] = useState(false);
  const [busy, setBusy] = useState(false);
  const [source, setSource] = useState<string>();

  useEffect(() => {
    if (!open) return;
    setFees([]);
    setCustomerId(undefined);
    setCurrency('USD');
    setDate(dayjs());
    setDue(null);
    setLines([newLine()]);
    setFiles([]);
    setRemark('');
    setHold(false);
    setSource(undefined);
    if (edit) {
      setCustomerId(edit.customerId);
      setCurrency(edit.currencyCode);
      setLines(
        edit.items
          .filter((i) => i.quantity > 0)
          .map((i) => ({
            key: ++lineSeq,
            id: i.id,
            scope: i.editScope,
            productId: i.productId ?? undefined,
            model: i.model,
            brand: i.brand,
            category: i.category,
            initial: i.productId
              ? {
                  id: i.productId,
                  mpnDisplay: i.model,
                  brandName: i.brand ?? '',
                  categoryName: i.category ?? '',
                  productName: '',
                }
              : undefined,
            quantity: i.quantity,
            unitPrice: i.unitPrice,
            costPrice: i.costPrice ?? null,
            purchaserId: i.purchaserId ?? null,
            purchaserName: i.purchaserName,
            stockType: i.stockType ?? STOCK.SPOT,
          })),
      );
      setFees(edit.fees.map(toSalesFeeRow));
      return;
    }
    searchCustomers('')
      .then((list) => setCustomerOptions(toOptions(list)))
      .catch(() => undefined);
    if (!reorder) return;
    const d = reorder;
    setSource(d.sourceSoNo);
    setCustomerId(d.customerId);
    setCustomerOptions((cur) =>
      cur.some((o) => o.value === d.customerId)
        ? cur
        : [
            {
              value: d.customerId,
              label: [d.customerName, d.customerCountry]
                .filter(Boolean)
                .join(' · '),
            },
            ...cur,
          ],
    );
    setCurrency(d.currencyCode);
    setLines(
      d.items.length
        ? d.items.map((i) => ({
            key: ++lineSeq,
            productId: i.productId ?? undefined,
            model: i.mpnDisplay ?? i.model,
            brand: i.brandName ?? i.brand,
            category: i.categoryName,
            initial: i.productId
              ? {
                  id: i.productId,
                  mpnDisplay: i.mpnDisplay ?? i.model,
                  brandName: i.brandName ?? '',
                  categoryName: i.categoryName ?? '',
                  productName: '',
                }
              : undefined,
            reorderModel: i.productId ? undefined : i.model,
            quantity: i.quantity,
            unitPrice: i.unitPrice,
            costPrice: i.costPrice ?? null,
            purchaserId: i.purchaserId ?? null,
            purchaserName: i.purchaserName,
            stockType: i.stockType ?? STOCK.SPOT,
          }))
        : [newLine()],
    );
    setFees(d.fees.map(toSalesFeeRow));
  }, [open, reorder, edit]);

  const toOptions = (list: CustomerItem[]) =>
    list.map((c) => ({
      pool: c.inPool ? c : undefined,
      value: c.id,
      label: [c.displayName || c.name, zhOf(c.country)]
        .filter(Boolean)
        .join(' · '),
    }));

  /** 选了公海客户先认领，没认领成就不改已选的客户 */
  const chooseCustomer = async (id: number) => {
    const pool = poolOf(customerOptions.find((o) => o.value === id)?.pool);
    if (pool) {
      if (!(await claim(pool))) return;
      setCustomerOptions((prev) =>
        prev.map((o) => (o.value === id ? { ...o, pool: undefined } : o)),
      );
    }
    setCustomerId(id);
  };

  const patch = (key: number, v: Partial<Line>) =>
    setLines((ls) => ls.map((l) => (l.key === key ? { ...l, ...v } : l)));

  const amountOf = (l: Line) =>
    Math.round((l.unitPrice ?? 0) * (l.quantity ?? 0) * 100) / 100;
  const total = lines.reduce((s, l) => s + amountOf(l), 0) + feeTotal(fees);
  const filled = lines.filter((l) => l.productId);
  /** 「再下一单」带过来、还没有商品档案的型号：建档后在该行选中，或删掉 */
  const unarchived = lines.filter((l) => l.reorderModel && !l.productId);
  const ready =
    !!customerId &&
    !!date &&
    filled.length > 0 &&
    unarchived.length === 0 &&
    filled.every((l) => (l.quantity ?? 0) > 0 && l.unitPrice != null);

  const submit = async () => {
    if (!customerId || !date) return;
    const feeErr = feeRowsError(fees);
    if (feeErr) {
      setFeeTried(true);
      message.error(`费用：${feeErr}`);
      return;
    }
    setBusy(true);
    try {
      if (edit) {
        const saved = await orderApi.editManual(edit.id, {
          items: filled.map((l) => ({
            id: l.id,
            productId: l.productId as number,
            quantity: l.quantity ?? 1,
            unitPrice: l.unitPrice ?? 0,
            costPrice: l.costPrice ?? null,
            purchaserId: l.purchaserId ?? null,
            stockType: l.stockType,
          })),
          fees: toFeeInputs(fees),
        });
        message.success(`已修改订单 ${saved.soNo}`);
        onDone(saved);
        return;
      }
      const order = await orderApi.create({
        customerId,
        currencyCode: currency,
        salesDate: date.format('YYYY-MM-DD'),
        paymentDueDate: due?.format('YYYY-MM-DD'),
        items: filled.map((l) => ({
          productId: l.productId as number,
          quantity: l.quantity ?? 1,
          unitPrice: l.unitPrice ?? 0,
          costPrice: l.costPrice ?? null,
          purchaserId: l.purchaserId ?? null,
          stockType: l.stockType,
        })),
        remark: remark.trim() || undefined,
        attachmentIds: files.map((f) => f.id),
        fees: toFeeInputs(fees),
        purchaseHold: hold,
      });
      message.success(`已创建销售订单 ${order.soNo}`);
      onDone(order);
    } catch (e) {
      message.error(readBizError(e).message);
    } finally {
      setBusy(false);
    }
  };

  const head = (text: string, width: number | string, required = false) => (
    <div style={{ width, fontSize: 12, color: palette.mute, flexShrink: 0 }}>
      {required && <span style={{ color: palette.red }}>* </span>}
      {text}
    </div>
  );

  return (
    <Drawer
      mask={{ closable: false }}
      open={open}
      onClose={onClose}
      size="min(1240px, 96vw)"
      title={
        edit ? `修改订单 ${edit.soNo}` : source ? '再下一单' : '手动创建订单'
      }
      footer={
        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          <div>
            <div style={{ fontSize: 12, color: palette.mute }}>合计</div>
            <b style={{ fontSize: 20, fontVariantNumeric: 'tabular-nums' }}>
              {formatAmount(total, currency)}
            </b>
          </div>
          <span style={{ marginLeft: 'auto' }} />
          <Button onClick={onClose}>取消</Button>
          <Button
            type="primary"
            disabled={!ready}
            loading={busy}
            onClick={submit}
          >
            {edit ? '保存修改' : '创建订单'}
          </Button>
        </div>
      }
    >
      {edit ? (
        <div style={{ color: palette.mute, fontSize: 13, marginBottom: 16 }}>
          {edit.customerName} · {edit.currencyCode}
          。客户还没付款，可以改价、改数量、增删型号和费用，保存即生效；已向供应商下单的型号只能改单价。
        </div>
      ) : source ? (
        <Callout
          style={{ marginBottom: 16 }}
        >{`已复制 ${source} 的客户、型号、数量、单价和费用，请核对后创建；订单号、销售日期、收款与进度都重新开始。`}</Callout>
      ) : (
        <div style={{ color: palette.mute, fontSize: 13, marginBottom: 16 }}>
          没有走报价单和 PI
          的订单，只填必填项；建好后成交内容不能改，收款在订单详情登记。
        </div>
      )}
      <div
        hidden={!!edit}
        style={{
          display: 'grid',
          gridTemplateColumns: 'minmax(0, 1fr) 140px 180px 180px',
          gap: 12,
          marginBottom: 20,
        }}
      >
        <div>
          {head('客户', 'auto', true)}
          <Select
            showSearch={{
              filterOption: false,
              onSearch: (kw) =>
                searchCustomers(kw, true)
                  .then((list) => setCustomerOptions(toOptions(list)))
                  .catch(() => undefined),
            }}
            style={{ width: '100%', marginTop: 6 }}
            placeholder="搜索客户名称"
            value={customerId}
            onChange={chooseCustomer}
            options={customerOptions}
            optionRender={(o) =>
              o.data.pool ? <PoolOptionLabel label={o.label} /> : o.label
            }
            aria-label="客户"
          />
        </div>
        <div>
          {head('币种', 'auto', true)}
          <Select
            style={{ width: '100%', marginTop: 6 }}
            value={currency}
            onChange={setCurrency}
            options={CURRENCIES.map((c) => ({ value: c, label: c }))}
            aria-label="币种"
          />
        </div>
        <div>
          {head('销售日期', 'auto', true)}
          <DatePicker
            style={{ width: '100%', marginTop: 6 }}
            value={date}
            onChange={setDate}
            disabledDate={(d) => d.isAfter(today())}
            aria-label="销售日期"
          />
        </div>
        <div>
          {head('约定付款日', 'auto')}
          <DatePicker
            style={{ width: '100%', marginTop: 6 }}
            value={due}
            onChange={setDue}
            placeholder="选填"
            disabledDate={(d) => !!date && d.isBefore(date, 'day')}
            aria-label="约定付款日"
          />
          <DueHint />
        </div>
      </div>
      {!edit && (
        <div style={{ marginBottom: 20 }}>
          <FieldLabel required>采购</FieldLabel>
          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            <Segmented
              value={hold ? 'hold' : 'now'}
              onChange={(v) => setHold(v === 'hold')}
              options={[
                { value: 'now', label: '建单后就采购' },
                { value: 'hold', label: '暂不采购' },
              ]}
              aria-label="采购"
            />
            {hold && (
              <span style={{ fontSize: 13, color: palette.sub }}>
                收到水单、到账，或点「通知采购」后，采购才会看到
              </span>
            )}
          </div>
        </div>
      )}
      {unarchived.length > 0 && (
        <Alert
          style={{ marginBottom: 12 }}
          type="warning"
          showIcon
          title={`${unarchived.map((l) => l.reorderModel).join('、')} 还没有商品档案：建档后在该行搜索选中，不需要的直接删掉这一行`}
        />
      )}
      <b style={{ display: 'block', marginBottom: 8 }}>型号</b>
      <div style={{ display: 'flex', gap: 8, marginBottom: 6 }}>
        <div
          style={{
            flex: '1 1 0',
            minWidth: 220,
            fontSize: 12,
            color: palette.mute,
          }}
        >
          <span style={{ color: palette.red }}>* </span>型号
        </div>
        {head('品牌', 110)}
        {head('品类', 110)}
        {head('数量', 80, true)}
        {head(`单价（${currency}）`, 120, true)}
        {head('采购成本价（CNY）', 130)}
        {head('采购员', 110)}
        {head('现货 / 期货', 96)}
        {head('小计', 110)}
        <div style={{ width: 24 }} />
      </div>
      <div style={{ display: 'grid', gap: 8 }}>
        {lines.map((l) => (
          <div
            key={l.key}
            style={{ display: 'flex', gap: 8, alignItems: 'center' }}
          >
            <ProductSelect
              style={{ flex: '1 1 0', minWidth: 220 }}
              disabled={l.id != null}
              modelOnly
              initialOption={l.initial}
              status={l.reorderModel && !l.productId ? 'warning' : undefined}
              placeholder={
                l.reorderModel && !l.productId
                  ? `${l.reorderModel}：需要先建档，建好后在这里搜索选中`
                  : '输入型号搜索商品档案'
              }
              value={l.productId}
              onChange={(id, o) =>
                patch(l.key, {
                  productId: id,
                  model: o?.mpnDisplay,
                  brand: o?.brandName,
                  category: o?.categoryName,
                })
              }
              footer={(kw) => (
                <div
                  style={{
                    borderTop: `1px solid ${palette.hairline}`,
                    padding: '8px 12px 4px',
                    fontSize: 12,
                    color: palette.mute,
                  }}
                >
                  {access['product:product:add'] ? (
                    <>
                      找不到？
                      <a
                        href={`/product/products/new${kw ? `?mpn=${encodeURIComponent(kw)}` : ''}`}
                        target="_blank"
                        rel="noreferrer"
                        style={{ marginLeft: 4 }}
                      >
                        <Plus size="1em" /> 去商品档案新建
                      </a>
                    </>
                  ) : (
                    '搜不到这个型号，请联系有商品档案权限的同事建档'
                  )}
                </div>
              )}
              aria-label="型号"
            />
            <span
              style={{
                width: 110,
                flexShrink: 0,
                color: palette.sub,
                fontSize: 13,
                overflow: 'hidden',
                textOverflow: 'ellipsis',
                whiteSpace: 'nowrap',
              }}
              title={l.brand}
            >
              {l.brand || '—'}
            </span>
            <span
              style={{
                width: 110,
                flexShrink: 0,
                color: palette.sub,
                fontSize: 13,
                overflow: 'hidden',
                textOverflow: 'ellipsis',
                whiteSpace: 'nowrap',
              }}
              title={l.category}
            >
              {l.category || '—'}
            </span>
            <InputNumber
              style={{ width: 80 }}
              min={1}
              precision={0}
              disabled={l.scope === 0 || l.scope === 1}
              value={l.quantity}
              onChange={(v) => patch(l.key, { quantity: v ?? undefined })}
              aria-label="数量"
            />
            <InputNumber
              style={{ width: 120 }}
              min={0}
              precision={2}
              disabled={l.scope === 0}
              value={l.unitPrice}
              onChange={(v) => patch(l.key, { unitPrice: v ?? undefined })}
              aria-label="单价"
            />
            <InputNumber
              style={{ width: 130 }}
              min={0}
              precision={2}
              placeholder="选填"
              value={l.costPrice}
              onChange={(v) => patch(l.key, { costPrice: v })}
            />
            <Select
              style={{ width: 110 }}
              allowClear
              placeholder="选填"
              value={l.purchaserId ?? undefined}
              onChange={(v) => patch(l.key, { purchaserId: v ?? null })}
              options={withCurrent(users, l.purchaserId, l.purchaserName)}
              showSearch={{ optionFilterProp: 'label' }}
            />
            <Select
              style={{ width: 96 }}
              value={l.stockType}
              onChange={(v) => patch(l.key, { stockType: v })}
              options={[
                { value: STOCK.SPOT, label: '现货' },
                { value: STOCK.FUTURES, label: '期货' },
              ]}
            />
            <b
              style={{
                width: 110,
                textAlign: 'right',
                fontVariantNumeric: 'tabular-nums',
              }}
            >
              {formatAmount(amountOf(l), currency)}
            </b>
            {l.scope === 0 || l.scope === 1 ? (
              <ReasonButton
                type="text"
                size="small"
                icon={<Trash2 size="1em" />}
                disabledReason={
                  l.scope === 1
                    ? '已向供应商下单，不能删除；不要了请用部分取消'
                    : '已出库，不能删除'
                }
                aria-label="删除型号"
              />
            ) : (
              <Button
                type="text"
                size="small"
                icon={<Trash2 size="1em" />}
                disabled={lines.length === 1}
                onClick={() =>
                  setLines((ls) => ls.filter((x) => x.key !== l.key))
                }
                aria-label="删除型号"
              />
            )}
          </div>
        ))}
      </div>
      <Button
        type="link"
        icon={<Plus size="1em" />}
        style={{ paddingLeft: 0, marginTop: 8 }}
        onClick={() => setLines((ls) => [...ls, newLine()])}
      >
        添加型号
      </Button>
      <div style={{ marginTop: 16 }}>
        <b style={{ display: 'block' }}>费用</b>
        <div style={{ fontSize: 12, color: palette.mute, margin: '4px 0 8px' }}>
          选填，如运费、银行手续费，计入订单合计
        </div>
        <FeeRowsEditor
          rows={fees}
          currency={currency}
          onChange={setFees}
          showErrors={feeTried}
        />
      </div>
      <div hidden={!!edit} style={{ marginTop: 16 }}>
        <b style={{ display: 'block' }}>附件</b>
        <div style={{ fontSize: 12, color: palette.mute, margin: '4px 0 8px' }}>
          上传 PI、合同、客户 PO 等资料，建好后在订单详情里也能补传
        </div>
        <div style={{ display: 'grid', gap: 8 }}>
          <OrderFileList
            files={files}
            onRemove={(a) =>
              setFiles((prev) => prev.filter((f) => f.id !== a.id))
            }
          />
          {files.length < ORDER_FILE_MAX && (
            <OrderFileUpload
              dragger
              count={files.length}
              onUploaded={(a) => setFiles((prev) => [...prev, a])}
            />
          )}
        </div>
      </div>
      <div hidden={!!edit} style={{ marginTop: 16 }}>
        <b style={{ display: 'block', marginBottom: 8 }}>备注</b>
        <Input.TextArea
          rows={2}
          maxLength={500}
          showCount
          placeholder="选填，如 客户要求 11 月 15 日前发货"
          value={remark}
          onChange={(e) => setRemark(e.target.value)}
          aria-label="备注"
        />
      </div>
      {!edit && (
        <Callout style={{ marginTop: 16 }}>
          新 /
          老客户自动判断：这个客户之前有有效订单的记为老客户。汇率取当前系统汇率。
        </Callout>
      )}
    </Drawer>
  );
};

// ---------------------------------------------------------------- 更新进度 / 指定采购员 / 现货期货 / 销售日期

/** 「待采购」到「已出运」由采购、入库、出库与出运自动推进，手动推进不能选 */
const AUTO_STEPS = [
  'PENDING_PURCHASE',
  'ORDERED',
  'RECEIVED',
  'TO_FORWARDER',
  'SHIPPED',
];

/** 可以手动推进的步骤：字典里另加并启用的步骤（如清关中）；没有时不显示「更新进度」 */
export const manualSteps = (order: Order) =>
  order.steps.filter((s) => s.enabled && !AUTO_STEPS.includes(s.code));

export const ProgressModal: React.FC<{
  order?: Order;
  itemIds: number[];
  open: boolean;
  onClose: () => void;
  onDone: (order: Order) => void;
}> = ({ order, itemIds, open, onClose, onDone }) => {
  const { message } = App.useApp();
  const { palette } = useAppTheme();
  const [code, setCode] = useState<string>();
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const selected = useMemo(
    () => (order?.items ?? []).filter((i) => itemIds.includes(i.id)),
    [order, itemIds],
  );
  const currents = [...new Set(selected.map((i) => i.progressCode))];

  useEffect(() => {
    if (!open || !order) return;
    // 默认选当前进度的下一步
    const idx = Math.max(
      ...selected.map((i) =>
        order.steps.findIndex((s) => s.code === i.progressCode),
      ),
    );
    const next = order.steps
      .slice(idx + 1)
      .find((s) => manualSteps(order).includes(s));
    setCode(next?.code);
    setNote('');
  }, [open, order, selected]);

  // 费用订单没有型号，没有进度可更新
  if (!order || order.items.length === 0) return null;
  const rank = (c: string) => order.steps.findIndex((s) => s.code === c);
  const slowest = order.items
    .map((i) => (itemIds.includes(i.id) && code ? code : i.progressCode))
    .reduce((a, b) => (rank(a) <= rank(b) ? a : b));
  const slowestName = order.steps.find((s) => s.code === slowest)?.name;

  return (
    <Modal
      open={open}
      onCancel={onClose}
      width={520}
      title={`更新进度 · ${selected.length} 个型号`}
      okText="更新"
      okButtonProps={{ disabled: !code, loading: busy }}
      onOk={async () => {
        if (!code) return;
        setBusy(true);
        try {
          onDone(
            await orderApi.progress(
              order.id,
              itemIds,
              code,
              note.trim() || undefined,
            ),
          );
          message.success('进度已更新');
        } catch (e) {
          message.error(readBizError(e).message);
        } finally {
          setBusy(false);
        }
      }}
    >
      <div style={{ color: palette.sub, fontSize: 13, marginBottom: 12 }}>
        {selected.map((i) => i.model).join('、')} 当前「
        {selected
          .map((i) => i.progressName)
          .filter((v, n, a) => a.indexOf(v) === n)
          .join(' / ')}
        」，更新到：
      </div>
      <Radio.Group
        value={code}
        onChange={(e) => setCode(e.target.value)}
        style={{ display: 'grid', gap: 8, width: '100%' }}
      >
        {manualSteps(order).map((s) => (
          <Radio key={s.code} value={s.code}>
            {s.name}
            {currents.length === 1 && currents[0] === s.code && (
              <span style={{ color: palette.mute, marginLeft: 8 }}>当前</span>
            )}
            {currents.length > 0 &&
              rank(s.code) < Math.min(...currents.map(rank)) && (
                <span style={{ color: palette.mute, marginLeft: 8 }}>退回</span>
              )}
          </Radio>
        ))}
      </Radio.Group>
      <div style={{ marginTop: 10, fontSize: 12, color: palette.mute }}>
        「待采购」「已下单」「已入库」「已交货代」「已出运」由采购、入库、出库与出运自动推进，这里不能选；还没全部入库的型号不能推进到后面的步骤。
      </div>
      <div style={{ margin: '14px 0 6px', fontSize: 13, color: palette.sub }}>
        说明（可选）
      </div>
      <Input
        value={note}
        maxLength={200}
        placeholder="如 供应商 10-09 到货，已验"
        onChange={(e) => setNote(e.target.value)}
      />
      {code && (
        <Callout
          style={{ marginTop: 14 }}
        >{`订单状态取所有型号中最靠前的进度：更新后本单为「${slowestName}」`}</Callout>
      )}
    </Modal>
  );
};

export const PurchaserModal: React.FC<{
  order?: Order;
  itemIds: number[];
  open: boolean;
  onClose: () => void;
  onDone: (order: Order) => void;
}> = ({ order, itemIds, open, onClose, onDone }) => {
  const { message } = App.useApp();
  const { palette } = useAppTheme();
  const users = useDutyUsers('PURCHASE');
  const [userId, setUserId] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const selected = (order?.items ?? []).filter((i) => itemIds.includes(i.id));

  useEffect(() => {
    if (open) setUserId(null);
  }, [open]);

  if (!order) return null;
  return (
    <Modal
      open={open}
      onCancel={onClose}
      width={480}
      title={`指定采购员 · ${selected.length} 个型号`}
      okText="保存"
      okButtonProps={{ loading: busy }}
      onOk={async () => {
        setBusy(true);
        try {
          onDone(await orderApi.purchaser(order.id, itemIds, userId));
          message.success('采购员已更新');
        } catch (e) {
          message.error(readBizError(e).message);
        } finally {
          setBusy(false);
        }
      }}
    >
      <Select
        style={{ width: '100%' }}
        allowClear
        placeholder="选择采购员；清空表示未指定"
        value={userId ?? undefined}
        onChange={(v) => setUserId(v ?? null)}
        options={users}
        showSearch={{ optionFilterProp: 'label' }}
        aria-label="采购员"
      />
      <div style={{ marginTop: 12, fontSize: 13, color: palette.sub }}>
        原采购员：
        {selected
          .map((i) => `${i.model} ${i.purchaserName ?? '未指定'}`)
          .join(' · ')}
      </div>
      <div style={{ marginTop: 8, fontSize: 12, color: palette.mute }}>
        转订单时默认取被选为采购成本价的那条回价的询价人；这里改了只影响订单，不改原回价。
      </div>
    </Modal>
  );
};

export const SalesDateModal: React.FC<{
  order?: Order;
  open: boolean;
  onClose: () => void;
  onDone: (order: Order) => void;
}> = ({ order, open, onClose, onDone }) => {
  const { message } = App.useApp();
  const [date, setDate] = useState<dayjs.Dayjs | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (open) setDate(order?.salesDate ? dayjs(order.salesDate) : dayjs());
  }, [open, order]);

  if (!order) return null;
  return (
    <Modal
      okText="保存"
      open={open}
      onCancel={onClose}
      width={400}
      title="修改销售日期"
      okButtonProps={{ disabled: !date, loading: busy }}
      onOk={async () => {
        if (!date) return;
        setBusy(true);
        try {
          onDone(await orderApi.salesDate(order.id, date.format('YYYY-MM-DD')));
          message.success('销售日期已修改');
        } catch (e) {
          message.error(readBizError(e).message);
        } finally {
          setBusy(false);
        }
      }}
    >
      <DatePicker
        style={{ width: '100%' }}
        value={date}
        onChange={setDate}
        disabledDate={(d) => d.isAfter(today())}
        aria-label="销售日期"
      />
    </Modal>
  );
};

/** 约定付款日下方的说明 */
const DueHint: React.FC = () => {
  const { palette } = useAppTheme();
  return (
    <div style={{ fontSize: 12, color: palette.mute, marginTop: 4 }}>
      过了这天没付清算逾期
    </div>
  );
};

/** 修改或清空约定付款日（手动订单、费用订单） */
export const PaymentDueDateModal: React.FC<{
  order?: Order;
  open: boolean;
  onClose: () => void;
  onDone: (order: Order) => void;
}> = ({ order, open, onClose, onDone }) => {
  const { message } = App.useApp();
  const { palette } = useAppTheme();
  const [due, setDue] = useState<dayjs.Dayjs | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (open)
      setDue(order?.paymentDueDate ? dayjs(order.paymentDueDate) : null);
  }, [open, order]);

  if (!order) return null;
  const cur = order.currencyCode;
  const rows: [string, number][] = [
    ['订单合计', order.totalAmount],
    ['已到账', order.receivedAmount ?? 0],
    ...((order.refundOffsetAmount ?? 0) > 0
      ? [['缺货退款', -(order.refundOffsetAmount ?? 0)] as [string, number]]
      : []),
    ['剩余未收', order.remainingAmount ?? order.totalAmount],
  ];
  return (
    <Modal
      open={open}
      onCancel={onClose}
      width={440}
      title="修改约定付款日"
      okText="保存"
      okButtonProps={{ loading: busy }}
      onOk={async () => {
        setBusy(true);
        try {
          onDone(
            await orderApi.paymentDueDate(
              order.id,
              due ? due.format('YYYY-MM-DD') : null,
            ),
          );
          message.success(due ? '约定付款日已修改' : '约定付款日已清空');
        } catch (e) {
          message.error(readBizError(e).message);
        } finally {
          setBusy(false);
        }
      }}
    >
      <div
        style={{
          display: 'grid',
          gap: 8,
          padding: 12,
          borderRadius: 10,
          background: palette.inset,
          marginBottom: 16,
        }}
      >
        {rows.map(([k, v]) => (
          <div key={k} style={{ display: 'flex' }}>
            <span style={{ color: palette.sub }}>{k}</span>
            <b
              style={{
                marginLeft: 'auto',
                fontVariantNumeric: 'tabular-nums',
              }}
            >
              {formatAmount(v, cur)}
            </b>
          </div>
        ))}
      </div>
      <DatePicker
        style={{ width: '100%' }}
        value={due}
        onChange={setDue}
        placeholder="选择日期"
        disabledDate={(d) =>
          !!order.salesDate && d.isBefore(dayjs(order.salesDate), 'day')
        }
        aria-label="约定付款日"
      />
      <div style={{ fontSize: 12, color: palette.mute, marginTop: 6 }}>
        不能早于销售日期 {order.salesDate}；清空后不再判断逾期
      </div>
    </Modal>
  );
};

// ---------------------------------------------------------------- 新建销售订单：按 PI 创建 / 手动创建

type NewMode = 'pi' | 'manual';

/** 单选圆点（只做显示，点击由外层按钮处理） */
/**
 * 新建销售订单（参照新建报价单）：先选创建方式；按 PI 创建时从可以转订单的 PI 里选一张，
 * 再走与 PI 页「转成订单」相同的确认（填销售日期）；手动创建交给手动建单抽屉。
 */
export const NewOrderDrawer: React.FC<{
  open: boolean;
  /** 有 PI 菜单：可以按 PI 创建 */
  canFromPi: boolean;
  /** 有「手动创建订单」按钮权限 */
  canManual: boolean;
  onClose: () => void;
  onManual: () => void;
  onDone: (order: Order) => void;
}> = ({ open, canFromPi, canManual, onClose, onManual, onDone }) => {
  const { message } = App.useApp();
  const { palette } = useAppTheme();
  const [step, setStep] = useState<1 | 2>(1);
  const [mode, setMode] = useState<NewMode>('pi');
  const [keyword, setKeyword] = useState('');
  const [list, setList] = useState<OrderCandidatePi[]>();
  const [count, setCount] = useState<number>();
  const [picked, setPicked] = useState<number>();
  const [loadingPi, setLoadingPi] = useState(false);
  const [pi, setPi] = useState<Pi>();

  useEffect(() => {
    if (!open) return;
    setStep(1);
    setMode(canFromPi ? 'pi' : 'manual');
    setKeyword('');
    setPicked(undefined);
    setPi(undefined);
    setCount(undefined);
    if (canFromPi) {
      orderApi
        .candidatePis()
        .then((l) => setCount(l.length))
        .catch(() => setCount(undefined));
    }
  }, [open, canFromPi]);

  useEffect(() => {
    if (!open || step !== 2) return undefined;
    const { live, cancel } = liveRequests();
    const t = window.setTimeout(() => {
      live(orderApi.candidatePis(keyword.trim() || undefined))
        .then(setList)
        // lint-ui-ignore swallow-error: 失败时已按后端原因弹提示，候选 PI 下拉为空
        .catch((e) => {
          setList([]);
          message.error(readBizError(e).message);
        });
    }, 300);
    return () => {
      window.clearTimeout(t);
      cancel();
    };
  }, [open, step, keyword, message]);

  const next = async () => {
    if (step === 1) {
      if (mode === 'manual') {
        onManual();
        return;
      }
      setList(undefined);
      setStep(2);
      return;
    }
    if (!picked) return;
    setLoadingPi(true);
    try {
      setPi(await piApi.detail(picked));
    } catch (e) {
      message.error(readBizError(e).message);
    } finally {
      setLoadingPi(false);
    }
  };

  const steps = ['选择创建方式', '选择 PI 或填写型号', '确认销售日期并创建'];
  const lastText = (p: OrderCandidatePi) => {
    if (!p.lastKind || p.lastAmount == null) return '';
    const what =
      p.lastKind === KIND.SLIP
        ? '水单'
        : p.lastPlatform
          ? (p.lastMethodName ?? '平台收款')
          : '到账';
    return `${what} ${formatAmount(p.lastAmount, p.currencyCode)} · ${(p.lastDate ?? '').slice(5)}`;
  };

  return (
    <>
      <Drawer
        mask={{ closable: false }}
        open={open && !pi}
        onClose={onClose}
        size="min(880px, 96vw)"
        title="新建销售订单"
        footer={
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            {step === 2 && <Button onClick={() => setStep(1)}>上一步</Button>}
            <span style={{ marginLeft: 'auto' }} />
            <Button onClick={onClose}>取消</Button>
            <Button
              type="primary"
              loading={loadingPi}
              disabled={step === 2 && !picked}
              onClick={next}
            >
              {step === 2 ? '下一步：确认销售日期' : '下一步'}
            </Button>
          </div>
        }
      >
        <WizardSteps steps={steps} current={step} />
        {step === 1 ? (
          <div style={{ display: 'grid', gap: 12 }}>
            {canFromPi && count != null && (
              <b style={{ color: palette.ink }}>
                {count > 0
                  ? `你有 ${count} 张 PI 已收到水单或到账、还没有转成订单`
                  : '现在没有可以转订单的 PI（需要已发送、有水单或到账）'}
              </b>
            )}
            <MethodCards<NewMode>
              value={mode}
              onChange={setMode}
              options={[
                {
                  key: 'pi',
                  icon: <FileText size="1em" />,
                  title: '按 PI 创建',
                  description:
                    '从已发送、已有水单或到账的 PI 里选一张，带入买方、型号、费用、币种与汇率。客户走过报价单和 PI 的订单用这个。',
                  points: [
                    '只列可以转订单的 PI（已发送、有水单或到账、没有未发送的新版本）',
                    '型号带出现货 / 期货与采购员',
                    '与在 PI 上点「转成订单」完全相同',
                  ],
                  disabledReason: canFromPi ? undefined : '没有权限',
                },
                {
                  key: 'manual',
                  icon: <PencilLine size="1em" />,
                  title: '手动创建',
                  description:
                    '没有走报价单和 PI 的订单：只填客户、币种、销售日期与型号 / 数量 / 单价，收款直接在订单上登记。',
                  points: [
                    '默认美元、默认今天',
                    '采购成本价、采购员选填',
                    '建好后成交内容不能改，可取消重建',
                  ],
                  disabledReason: canManual ? undefined : '没有权限',
                },
              ]}
            />
            <div style={{ fontSize: 12, color: palette.mute }}>
              也可以在 PI 详情页直接点「转成订单」
            </div>
          </div>
        ) : (
          <div style={{ display: 'grid', gap: 10 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
              <Input
                allowClear
                style={{ width: 320 }}
                placeholder="PI 编号、客户"
                value={keyword}
                onChange={(e) => setKeyword(e.target.value)}
                aria-label="搜索 PI"
              />
              <span
                style={{
                  marginLeft: 'auto',
                  fontSize: 12,
                  color: palette.mute,
                }}
              >
                {list ? `共 ${list.length} 张可以转订单的 PI` : ''}
              </span>
            </div>
            {list === undefined ? (
              <Skeleton active paragraph={{ rows: 4 }} />
            ) : list.length === 0 ? (
              <Callout>
                {keyword.trim()
                  ? '没有符合条件的 PI'
                  : '现在没有可以转订单的 PI：PI 需要已发送、有水单或到账，且没有未发送的新版本'}
              </Callout>
            ) : (
              list.map((p) => {
                const on = picked === p.id;
                return (
                  <button
                    type="button"
                    key={p.id}
                    aria-pressed={on}
                    onClick={() => setPicked(p.id)}
                    style={{
                      all: 'unset',
                      boxSizing: 'border-box',
                      width: '100%',
                      display: 'grid',
                      gridTemplateColumns:
                        '24px minmax(0, 1.4fr) 140px minmax(0, 1.2fr) 80px',
                      gap: 12,
                      alignItems: 'center',
                      padding: '12px 14px',
                      borderRadius: 12,
                      cursor: 'pointer',
                      ...choiceCard(palette, on, { bg: palette.inset }),
                    }}
                  >
                    <RadioDot on={on} />
                    <div style={{ minWidth: 0 }}>
                      <b style={{ color: palette.ink }}>{p.piNo}</b>
                      <div style={{ fontSize: 12, color: palette.sub }}>
                        {[p.customerName, p.customerCountry]
                          .filter(Boolean)
                          .join(' · ')}
                      </div>
                    </div>
                    <div>
                      <b
                        style={{
                          color: palette.ink,
                          fontVariantNumeric: 'tabular-nums',
                        }}
                      >
                        {formatAmount(p.totalAmount, p.currencyCode)}
                      </b>
                      <div style={{ fontSize: 12, color: palette.mute }}>
                        合计
                      </div>
                    </div>
                    <div style={{ minWidth: 0 }}>
                      <ReceiptStatusPill status={p.receiptStatus} />
                      <div style={{ fontSize: 12, color: palette.mute }}>
                        {lastText(p)}
                      </div>
                    </div>
                    <span
                      style={{
                        fontSize: 12,
                        color: palette.sub,
                        textAlign: 'right',
                      }}
                    >
                      {p.ownerName ?? '—'}
                    </span>
                  </button>
                );
              })
            )}
            <div style={{ fontSize: 12, color: palette.mute }}>
              有未发送新版本、还没有水单或到账、已经转过订单的 PI
              不在这里；需要时到 PI 详情处理。
            </div>
          </div>
        )}
      </Drawer>
      <ConvertOrderModal
        pi={pi}
        open={!!pi}
        onClose={() => setPi(undefined)}
        onDone={onDone}
      />
    </>
  );
};

// ---------------------------------------------------------------- 手动订单的费用

type FeeRow = SalesFeeRow;
const MAX_FEES = 10;

const feeTotal = (rows: { amount: number | null }[]) =>
  Math.round(rows.reduce((s, r) => s + (r.amount ?? 0), 0) * 100) / 100;

/** 有金额的行才提交（与原来一致：空行忽略） */
const filledFees = (rows: FeeRow[]) => rows.filter((r) => (r.amount ?? 0) > 0);

const toFeeInputs = (rows: FeeRow[]): OrderFeeInput[] =>
  filledFees(rows).map((r) => {
    const { feeType: _, ...p } = salesFeePayload(r);
    return { ...p, amount: r.amount as number };
  });

/** 有金额的行里第一个缺的必填项 */
const feeRowsError = (rows: FeeRow[]) =>
  filledFees(rows).map(salesFeeRowError).find(Boolean);

/** 费用行编辑：类型 + 对客名称 + 金额，最多 10 行（BUS-114） */
const FeeRowsEditor: React.FC<{
  rows: FeeRow[];
  currency: string;
  onChange: (rows: FeeRow[]) => void;
  showErrors?: boolean;
}> = ({ rows, currency, onChange, showErrors }) => {
  const types = useFeeTypes(DICT_SALES_FEE_TYPE);
  return (
    <div style={{ display: 'grid', gap: 8 }}>
      <SalesFeeRows
        rows={rows}
        onChange={onChange}
        currency={currency}
        docName="商业发票"
        showErrors={showErrors}
      />
      {rows.length < MAX_FEES && (
        <Button
          type="link"
          icon={<Plus size="1em" />}
          style={{ paddingLeft: 0, width: 'fit-content' }}
          onClick={() => onChange([...rows, newSalesFeeRow(types)])}
        >
          添加费用
        </Button>
      )}
    </div>
  );
};

/**
 * 修改订单费用：必须填原因，确认前显示合计与收款状态的变化。
 * PI 转成的订单只改普通费用，代收款以 PI 为准、只读显示。
 */
export const EditFeesModal: React.FC<{
  order?: OrderDetail;
  onClose: () => void;
  onDone: (o: OrderDetail) => void;
}> = ({ order, onClose, onDone }) => {
  const { message } = App.useApp();
  const { palette } = useAppTheme();
  const [rows, setRows] = useState<FeeRow[]>([]);
  const [feeTried, setFeeTried] = useState(false);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!order) return;
    setReason('');
    setRows(
      order.fees
        .filter((f) => f.feeType !== FEE_COLLECTION)
        .map((f) => toSalesFeeRow({ ...f, amount: Number(f.amount) })),
    );
  }, [order]);

  const errs = useFieldErrors(
    {
      reason: !reason.trim() && '请填写修改原因',
    },
    order,
  );
  if (!order) return null;
  const cur = order.currencyCode;
  const collected = order.fees.filter((f) => f.feeType === FEE_COLLECTION);
  const newTotal =
    Math.round(
      (order.totalAmount -
        feeTotal(
          order.fees
            .filter((f) => f.feeType !== FEE_COLLECTION)
            .map((f) => ({ amount: Number(f.amount) })),
        ) +
        feeTotal(rows)) *
        100,
    ) / 100;
  const paid =
    Math.round(
      ((order.receivedAmount ?? 0) -
        (order.refundOffsetAmount ?? 0) +
        (order.feeDiffAmount ?? 0)) *
        100,
    ) / 100;
  const receiptAfter =
    (order.receivedAmount ?? 0) <= 0
      ? order.receiptStatusName
      : paid >= newTotal
        ? '已到账'
        : '部分到账';
  const over = Math.round((paid - newTotal) * 100) / 100;
  const changed = newTotal !== order.totalAmount;

  const submit = async () => {
    if (!errs.validate()) return;
    // 费用订单没有型号，删光费用会成为 0 元订单（audit BUS-069）
    if (order.source === 4 && toFeeInputs(rows).length === 0) {
      message.error('费用订单至少要保留一行费用，不需要了请取消订单');
      return;
    }
    const feeErr = feeRowsError(rows);
    if (feeErr) {
      setFeeTried(true);
      message.error(`费用：${feeErr}`);
      return;
    }
    setBusy(true);
    try {
      const next = await orderApi.updateFees(order.id, {
        fees: toFeeInputs(rows),
        reason: reason.trim(),
        expectedTotal: order.totalAmount,
      });
      message.success('费用已修改');
      onDone(next);
    } catch (e) {
      message.error(readBizError(e).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      open
      title={
        <div>
          修改订单费用
          <div style={{ fontSize: 12, fontWeight: 400, color: palette.mute }}>
            {order.soNo} ·{' '}
            {order.piId
              ? 'PI 转成 · 只改普通费用，PI 本身不变，收款按订单合计计算'
              : '手动创建 · 只能改费用，型号、数量、单价不能改'}
          </div>
        </div>
      }
      onCancel={onClose}
      onOk={submit}
      okText="保存"
      okButtonProps={{ loading: busy, disabled: !reason.trim() }}
      cancelText="取消"
      width={640}
      destroyOnHidden
    >
      <FeeRowsEditor
        rows={rows}
        currency={cur}
        onChange={setRows}
        showErrors={feeTried}
      />
      {collected.length > 0 && (
        <div style={{ marginTop: 8, fontSize: 12, color: palette.mute }}>
          代收款以 PI 为准，不在这里改：
          {collected
            .map((f) => `${f.feeName} ${formatAmount(Number(f.amount), cur)}`)
            .join('、')}
        </div>
      )}
      <div
        style={{
          margin: '12px 0',
          padding: '10px 14px',
          borderRadius: 12,
          background: changed ? palette.orangeSoft : palette.inset,
          display: 'grid',
          gap: 4,
          fontSize: 13,
        }}
      >
        <div>
          <span style={{ color: palette.sub, marginRight: 12 }}>合计</span>
          <b style={{ color: changed ? palette.orange : palette.ink }}>
            {formatAmount(order.totalAmount, cur)}
            {changed ? ` → ${formatAmount(newTotal, cur)}` : ''}
          </b>
        </div>
        {changed && (
          <div>
            <span style={{ color: palette.sub, marginRight: 12 }}>
              收款状态
            </span>
            {order.receiptStatusName} → {receiptAfter}
            {over > 0 && `（将产生待处理多收 ${formatAmount(over, cur)}）`}
          </div>
        )}
        {changed && (
          <div style={{ color: palette.sub }}>订单毛利按新合计重新计算</div>
        )}
      </div>
      <FieldLabel required>修改原因</FieldLabel>
      <Input.TextArea
        status={errs.status('reason')}
        rows={2}
        maxLength={200}
        showCount
        placeholder="如 业务员漏填运费"
        value={reason}
        onChange={(e) => setReason(e.target.value)}
        aria-label="修改原因"
      />
      {errs.error('reason')}
    </Modal>
  );
};

/**
 * 新建费用订单（spec sales/sales-order「费用订单」）：只有费用行，客户、币种、事业部、业务员取原订单；
 * 不走采购与出运，收款到账后自动完成。
 */
export const CreateFeeOrderModal: React.FC<{
  order?: OrderDetail;
  open: boolean;
  onClose: () => void;
  onDone: (o: Order) => void;
}> = ({ order, open, onClose, onDone }) => {
  const { message } = App.useApp();
  const { palette } = useAppTheme();
  const [rows, setRows] = useState<FeeRow[]>([]);
  const [feeTried, setFeeTried] = useState(false);
  const [date, setDate] = useState<dayjs.Dayjs | null>(dayjs());
  const [due, setDue] = useState<dayjs.Dayjs | null>(null);
  const [remark, setRemark] = useState('');
  const [files, setFiles] = useState<Attachment[]>([]);
  const [busy, setBusy] = useState(false);
  const feeTypes = useFeeTypes(DICT_SALES_FEE_TYPE);

  useEffect(() => {
    if (!open) return;
    setRows([]);
    setFeeTried(false);
    setDate(dayjs());
    setDue(null);
    setRemark('');
    setFiles([]);
  }, [open]);

  // 每次打开默认一行运费；字典还没取到时等取到再加
  const seeded = useRef(false);
  useEffect(() => {
    if (!open) {
      seeded.current = false;
      return;
    }
    if (seeded.current || feeTypes.length === 0) return;
    seeded.current = true;
    setRows([newSalesFeeRow(feeTypes)]);
  }, [open, feeTypes]);

  if (!order) return null;
  const cur = order.currencyCode;
  const fees = toFeeInputs(rows);
  const total = feeTotal(rows);
  const rate = Number(order.exchangeRate);

  const submit = async () => {
    if (!date || fees.length === 0) return;
    const feeErr = feeRowsError(rows);
    if (feeErr) {
      setFeeTried(true);
      message.error(`费用：${feeErr}`);
      return;
    }
    setBusy(true);
    try {
      const created = await orderApi.createFeeOrder(order.id, {
        salesDate: date.format('YYYY-MM-DD'),
        paymentDueDate: due?.format('YYYY-MM-DD'),
        fees,
        remark: remark.trim() || undefined,
        attachmentIds: files.map((f) => f.id),
      });
      message.success(`已创建费用订单 ${created.soNo}`);
      onDone(created);
    } catch (e) {
      message.error(readBizError(e).message);
    } finally {
      setBusy(false);
    }
  };

  const label = (text: string, required = false) => (
    <FieldLabel required={required} style={{ marginTop: 16 }}>
      {text}
    </FieldLabel>
  );

  return (
    <Modal
      open={open}
      title="新建费用订单"
      onCancel={onClose}
      onOk={submit}
      okText="创建费用订单"
      okButtonProps={{ loading: busy, disabled: !date || fees.length === 0 }}
      width={560}
      destroyOnHidden
    >
      <div
        style={{
          padding: '10px 14px',
          borderRadius: 12,
          background: palette.inset,
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <b style={{ color: palette.ink }}>{order.soNo}</b>
          <ReceiptStatusPill status={order.receiptStatus} />
        </div>
        <div style={{ fontSize: 12, color: palette.mute }}>
          {[
            order.customerName,
            cur,
            order.ownerName && `业务员 ${order.ownerName}`,
          ]
            .filter(Boolean)
            .join(' · ')}
        </div>
      </div>
      {label('费用', true)}
      <FeeRowsEditor
        rows={rows}
        currency={cur}
        onChange={setRows}
        showErrors={feeTried}
      />
      <div
        style={{
          display: 'flex',
          alignItems: 'baseline',
          gap: 8,
          marginTop: 12,
          padding: '12px 14px',
          borderRadius: 12,
          background: palette.inset,
        }}
      >
        <span style={{ color: palette.sub }}>合计</span>
        <b
          style={{
            marginLeft: 'auto',
            fontSize: 16,
            color: palette.ink,
            fontVariantNumeric: 'tabular-nums',
          }}
        >
          {formatAmount(total, cur)}
        </b>
        {cur !== 'CNY' && rate > 0 && (
          <span style={{ fontSize: 12, color: palette.mute }}>
            ≈ {formatAmount(Math.round(total * rate * 100) / 100, 'CNY')}
          </span>
        )}
      </div>
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: '1fr 1fr',
          columnGap: 12,
        }}
      >
        <div>
          {label('销售日期', true)}
          <DatePicker
            style={{ width: '100%' }}
            value={date}
            onChange={setDate}
            allowClear={false}
            aria-label="销售日期"
          />
        </div>
        <div>
          {label('约定付款日')}
          <DatePicker
            style={{ width: '100%' }}
            value={due}
            onChange={setDue}
            placeholder="选填"
            disabledDate={(d) => !!date && d.isBefore(date, 'day')}
            aria-label="约定付款日"
          />
          <DueHint />
        </div>
      </div>
      {label('备注')}
      <Input
        value={remark}
        maxLength={500}
        placeholder="如 客户改用我们的货代，运费另收"
        onChange={(e) => setRemark(e.target.value)}
        aria-label="备注"
      />
      {label('附件')}
      <div style={{ display: 'grid', gap: 8 }}>
        <OrderFileList
          files={files}
          onRemove={(a) =>
            setFiles((prev) => prev.filter((f) => f.id !== a.id))
          }
        />
        {files.length < ORDER_FILE_MAX && (
          <OrderFileUpload
            dragger
            count={files.length}
            onUploaded={(a) => setFiles((prev) => [...prev, a])}
          />
        )}
      </div>
    </Modal>
  );
};
