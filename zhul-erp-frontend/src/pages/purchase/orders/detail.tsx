import { history, Link, useAccess, useParams } from '@umijs/max';
import type { TableColumnsType } from 'antd';
import {
  Alert,
  App,
  Button,
  DatePicker,
  Input,
  InputNumber,
  Modal,
  Radio,
  Segmented,
  Select,
  Skeleton,
  Space,
  Table,
  Upload,
} from 'antd';
import dayjs, { type Dayjs } from 'dayjs';
import {
  Ban,
  Calendar,
  Car,
  Check,
  CircleX,
  Eye,
  FileLock,
  FileText,
  History,
  PackageX,
  Pencil,
  Plus,
  ShoppingBag,
  Split,
  Trash2,
  TrendingDown,
  TriangleAlert,
  Truck,
  UploadIcon,
  UserPlus,
  Wallet,
} from 'lucide-react';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Callout } from '@/components/Callout';
import CellAlert from '@/components/CellAlert';
import { useConfirmDanger } from '@/components/ConfirmDanger';
import { CopyText } from '@/components/CopyText';
import { CountryText } from '@/components/CountryText';
import {
  CandidateTag,
  DocDescription,
} from '@/components/DocFields/DocModelCell';
import {
  DocColumns,
  RelatedDocsCard,
  SectionTitle,
} from '@/components/DocFields/DocPage';
import { ItemRemarkText } from '@/components/DocFields/ItemRemark';
import SourceNos from '@/components/DocFields/SourceNos';
import { DocFilesCard } from '@/components/DocFiles';
import EllipsisText from '@/components/EllipsisText';
import { ErrorState, tableEmpty } from '@/components/EmptyState';
import {
  DICT_PURCHASE_FEE_TYPE,
  isOtherFee,
  useFeeTypes,
} from '@/components/FeeRows';
import { useFieldErrors } from '@/components/FieldErrors';
import FieldLabel from '@/components/FieldLabel';
import {
  HelpTip,
  type MoreAction,
  MoreActions,
  PageHeader,
  STICKY_TABLE,
} from '@/components/ListLayout';
import { MetricCard } from '@/components/MetricCard';
import { usePageTitle, useUnsavedGuard } from '@/components/PageTabs/hooks';
import { ReasonButton } from '@/components/ReasonButton';
import { RowActions, rowActionsWidth } from '@/components/RowActions';
import { rowAlert } from '@/components/RowAlert';
import { fillWidth, selectionLabels } from '@/components/TableColumns';
import {
  ACCEPT_PROOF,
  PayablePanel,
  ProofLinks,
} from '@/pages/finance/payables/components';
import {
  defaultPayMethod,
  PAY_METHOD,
  PAY_METHOD_NAMES,
} from '@/pages/finance/payables/payMethod';
import { SOURCE } from '@/pages/finance/payables/service';
import { ErrorHint } from '@/pages/product/components/EmptyHint';
import { CURRENCIES } from '@/pages/quotation/components';
import { PR_STATUS_TONE } from '@/pages/sales/after-sales/service';
import { PATHS as SALES_PATHS } from '@/pages/sales/components';
import { StockPill } from '@/pages/sales/orders/dialogs';
import {
  AttachmentWall,
  DOC_PATHS,
  ReasonModal,
  ReceiptStatusPill,
  ShipStatusPill,
  trackingText,
} from '@/pages/warehouse/components';
import { type Attachment, shipmentApi } from '@/pages/warehouse/service';
import { useAppTheme } from '@/theme/AppTheme';
import { attrTone } from '@/theme/palette';
import { choiceCard } from '@/theme/selection';
import { formatAmount } from '@/utils/format';
import { tableScrollX } from '@/utils/tableScroll';
import {
  bargainOf,
  defaultPrice,
  invoiceCostOf,
  isFeeLikeModel,
  netPrice,
  rateOf,
  round2,
  termsTotal,
} from '../calc';
import {
  BargainText,
  Card,
  CounterpartyPicker,
  counterpartyReady,
  MigratedPill,
  PATHS,
  PaymentTermsEditor,
  Pill,
  PO_STATUS,
  PoStatusPill,
  ShipProgressPill,
  sub,
} from '../components';
import { type PurchaseReturn, purchaseReturnApi } from '../returns/service';
import {
  type CancelSettlement,
  type CounterpartyValue,
  FEE_TYPE,
  type PaymentTerm,
  type PoItem,
  type PoReceiptRef,
  type PoShipmentRef,
  type PurchaseOrder,
  poApi,
  readBizError,
  type SavePoBody,
} from '../service';
import ShipmentDrawer from '../shipments/ShipmentDrawer';
import { type BatchLine, BatchModal } from './BatchModal';
import CancelUnshippedModal, { cancellableQty } from './CancelUnshippedModal';

interface Draft {
  currencyCode: string;
  invoiceRequired: boolean;
  /** 付款方式（1-对公、2-对私）；payMethodTouched 为采购员手动改过，之后切换开票不再跟着变 */
  payMethod: number;
  payMethodTouched: boolean;
  taxPoint: number;
  /** 填写的开票金额；为空按货款合计 */
  invoiceAmount: number | null;
  expectedInvoiceDate: string | null;
  paymentTerms: PaymentTerm[];
  contractNo: string;
  contractAmount: number | null;
  expectedShipDate: string | null;
  items: Record<number, { quantity: number; unitPrice: number | null }>;
  fees: {
    key: number;
    /** 费用类型编码（字典 purchase_fee_type，BUS-114） */
    feeCode: string;
    /** 系统里显示的名称；「其他费用」「其他优惠」手填 */
    feeLabel: string;
    /** 方向：1-费用、2-优惠，由类型决定 */
    feeType: number;
    amount: number | null;
  }[];
}

let feeKey = 0;

const toDraft = (po: PurchaseOrder): Draft => {
  const rate = Number(po.exchangeRate);
  const draftPo = po.status === PO_STATUS.DRAFT;
  // 草稿里没填单价的行带出目标价
  const priced = po.items.map((i) => ({
    i,
    price: i.unitPrice ?? (draftPo ? defaultPrice(i.targetPrice, rate) : null),
  }));
  return {
    currencyCode: po.currencyCode,
    invoiceRequired: po.invoiceRequired,
    payMethod: po.payMethod ?? defaultPayMethod(!!po.shop, po.invoiceRequired),
    payMethodTouched:
      po.payMethod != null &&
      po.payMethod !== defaultPayMethod(!!po.shop, po.invoiceRequired),
    taxPoint: Number(po.taxPoint ?? 0),
    invoiceAmount: po.invoiceAmount == null ? null : Number(po.invoiceAmount),
    expectedInvoiceDate: po.expectedInvoiceDate ?? null,
    paymentTerms: po.paymentTerms,
    contractNo: po.contractNo ?? '',
    contractAmount: po.contractAmount ?? null,
    expectedShipDate: po.expectedShipDate ?? null,
    items: Object.fromEntries(
      priced.map(({ i, price }) => [
        i.id,
        { quantity: i.quantity, unitPrice: price },
      ]),
    ),
    fees: po.fees.map((f) => {
      const feeType = f.feeType ?? FEE_TYPE.CHARGE;
      return {
        key: ++feeKey,
        feeCode:
          f.feeCode ||
          (feeType === FEE_TYPE.DISCOUNT ? 'OTHER_DISCOUNT' : 'OTHER_FEE'),
        feeLabel: f.feeLabel || f.feeName,
        feeType,
        amount: Number(f.amount),
      };
    }),
  };
};

const toBody = (po: PurchaseOrder, d: Draft): SavePoBody => ({
  currencyCode: d.currencyCode,
  invoiceRequired: d.invoiceRequired,
  payMethod: d.payMethod,
  taxPoint: d.invoiceRequired ? d.taxPoint : 0,
  invoiceAmount: d.invoiceRequired ? d.invoiceAmount : null,
  expectedInvoiceDate: d.invoiceRequired ? d.expectedInvoiceDate : null,
  paymentTerms: d.paymentTerms,
  contractNo: d.contractNo.trim() || undefined,
  contractAmount: d.contractAmount,
  expectedShipDate: d.expectedShipDate,
  items: po.items.map((i) => ({
    id: i.id,
    quantity: d.items[i.id]?.quantity ?? i.quantity,
    cancelledQuantity: i.cancelledQuantity ?? 0,
    unitPrice: d.items[i.id]?.unitPrice ?? null,
  })),
  fees: d.fees
    .filter((f) => f.amount != null)
    .map((f) => ({
      feeCode: f.feeCode,
      feeName: isOtherFee(f.feeCode) ? f.feeLabel.trim() : undefined,
      feeType: f.feeType,
      amount: f.amount as number,
    })),
});

const PurchaseOrderDetail: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const poId = Number(id);
  const { palette } = useAppTheme();
  const { message, modal } = App.useApp();
  const confirmDanger = useConfirmDanger();
  const access = useAccess();
  const [po, setPo] = useState<PurchaseOrder>();
  // 草稿还没编号：页签写「草稿采购订单 · 供应商」，几张草稿同时打开时分得清
  usePageTitle(
    po
      ? po.poNo
        ? `采购订单 ${po.poNo}`
        : `草稿采购订单 · ${po.supplierName ?? ''}`
      : undefined,
    po ? (po.poNo ?? `草稿 · ${po.supplierName ?? ''}`) : undefined,
  );
  // 历史迁移的采购单只读
  const canEdit = !!access['purchase:order:create'] && !po?.migrated;
  const canCancel = !!access['purchase:order:cancel'] && !po?.migrated;
  const canShip = !!access['purchase:shipment:create'] && !po?.migrated;
  const [error, setError] = useState<string>();
  const [draft, setDraft] = useState<Draft>();
  const [editing, setEditing] = useState(false);
  const [saving, setSaving] = useState(false);
  /** 点过保存且「其他」类费用没填名称时标出（BUS-114） */
  const [feeTried, setFeeTried] = useState(false);
  const purchaseFeeTypes = useFeeTypes(DICT_PURCHASE_FEE_TYPE);
  const [picked, setPicked] = useState<number[]>([]);
  const [confirmOpen, setConfirmOpen] = useState(false);
  /** 「先下这些」弹窗里的型号 */
  const [batch, setBatch] = useState<BatchLine[]>();
  const [cancelOpen, setCancelOpen] = useState(false);
  const [cancelItemsOpen, setCancelItemsOpen] = useState(false);
  const [moveOpen, setMoveOpen] = useState(false);
  /** 登记发货：0；编辑发货单：发货单 ID */
  const [shipping, setShipping] = useState<number>();
  const [voiding, setVoiding] = useState<PoShipmentRef>();

  const apply = useCallback((p: PurchaseOrder) => {
    setPo(p);
    setDraft(toDraft(p));
    setPicked([]);
  }, []);

  const load = useCallback(async () => {
    setError(undefined);
    try {
      const p = await poApi.detail(poId);
      apply(p);
      setEditing(p.status === PO_STATUS.DRAFT);
    } catch (e) {
      setError(readBizError(e).message);
    }
  }, [poId, apply]);

  useEffect(() => {
    load();
  }, [load]);

  const closeShipping = useCallback(() => setShipping(undefined), []);

  const isDraft = po?.status === PO_STATUS.DRAFT;
  /** 来源订单部分取消后减少了数量的行（已取消的采购订单不提示） */
  const reducedLines =
    po && po.status !== PO_STATUS.CANCELLED
      ? po.items.filter(
          (i) => (i.soReducedQuantity ?? 0) > 0 && !i.orderCancelled,
        )
      : [];
  const editable =
    !!po && canEdit && po.status !== PO_STATUS.CANCELLED && editing;
  // 编辑中有没保存的改动：关标签、刷新、返回或离开浏览器页面前先确认（audit UI-057）
  const unsaved = useMemo(
    () =>
      editable &&
      !!draft &&
      JSON.stringify(draft) !== JSON.stringify(toDraft(po)),
    [editable, draft, po],
  );
  useUnsavedGuard(unsaved);

  // 即时预览：同币种用当前汇率；换了外币时保存后按系统汇率换算
  const preview = useMemo(() => {
    if (!po || !draft) return undefined;
    const rate =
      draft.currencyCode === po.currencyCode ? Number(po.exchangeRate) : 1;
    let goods = 0;
    let bargain = 0;
    let target = 0;
    let missing = 0;
    const lines = new Map<
      number,
      { net: number | null; bargain: number | null }
    >();
    for (const i of po.items) {
      const d = draft.items[i.id];
      const price = d?.unitPrice ?? null;
      const qty = d?.quantity ?? i.quantity;
      if (price == null) missing++;
      goods += (price ?? 0) * qty;
      const net = netPrice(price, rate);
      const b = bargainOf(i.targetPrice, price, qty, rate);
      if (b != null && i.targetPrice != null) {
        bargain += b;
        target += i.targetPrice * qty;
      }
      lines.set(i.id, { net: net == null ? null : round2(net), bargain: b });
    }
    // 费用净额：优惠为负
    const fees = draft.fees.reduce(
      (s, f) =>
        s + (f.feeType === FEE_TYPE.DISCOUNT ? -1 : 1) * (f.amount ?? 0),
      0,
    );
    const invoiceCost = draft.invoiceRequired
      ? invoiceCostOf(draft.invoiceAmount ?? round2(goods), draft.taxPoint)
      : 0;
    return {
      rate,
      goods: round2(goods),
      fees: round2(fees),
      invoiceCost,
      total: round2(goods + fees + invoiceCost),
      bargain: round2(bargain),
      target: round2(target),
      bargainRate: rateOf(round2(bargain), round2(target)),
      missing,
      lines,
      rateUnknown:
        draft.currencyCode !== po.currencyCode && draft.currencyCode !== 'CNY',
    };
  }, [po, draft]);

  if (error) return <ErrorHint page message={error} onRetry={load} />;
  if (!po || !draft || !preview) return <Skeleton active />;
  // 历史迁移单在旧系统只记了金额、没有型号明细（生产 3 张，OPS-014）：汇总卡用表头金额，不算砍价和发货进度
  const legacyNoItems = !!po.migrated && po.items.length === 0;

  const setItem = (itemId: number, patch: Partial<Draft['items'][number]>) =>
    setDraft((d) =>
      d
        ? {
            ...d,
            items: { ...d.items, [itemId]: { ...d.items[itemId], ...patch } },
          }
        : d,
    );

  const setInvoice = (
    patch: Partial<
      Pick<
        Draft,
        'invoiceRequired' | 'taxPoint' | 'invoiceAmount' | 'expectedInvoiceDate'
      >
    >,
  ) =>
    setDraft((d) => {
      if (!d) return d;
      const next = { ...d, ...patch };
      // 付款方式还是系统带出的值时跟着开票变（openspec payable-payment-method）
      if (patch.invoiceRequired !== undefined && !d.payMethodTouched && po) {
        next.payMethod = defaultPayMethod(!!po.shop, patch.invoiceRequired);
      }
      return next;
    });

  const save = async (quiet = false) => {
    if (
      draft.fees.some(
        (f) => f.amount != null && isOtherFee(f.feeCode) && !f.feeLabel.trim(),
      )
    ) {
      setFeeTried(true);
      message.error('其他费用与优惠：请填写费用名称');
      return undefined;
    }
    setSaving(true);
    try {
      const p = await poApi.save(poId, toBody(po, draft));
      apply(p);
      if (!quiet) message.success('已保存');
      return p;
    } catch (e) {
      message.error(readBizError(e).message);
      return undefined;
    } finally {
      setSaving(false);
    }
  };

  const termsBad =
    draft.paymentTerms.length > 1 && termsTotal(draft.paymentTerms) !== 100;
  // 置灰的「保存」「下单」写原因，和付款计划下方的提示同一句
  const termsReason = termsBad
    ? `各期比例合计须为 100%（现在 ${termsTotal(draft.paymentTerms)}%）`
    : undefined;

  const removeItems = (ids: number[]) =>
    modal.confirm({
      title: `移除 ${ids.length} 个型号？`,
      content: '移除后这些数量回到需求池，可以再生成到别的采购订单。',
      okText: '移除',
      onOk: async () => {
        try {
          const p = await poApi.removeItems(poId, ids);
          if (!p) {
            message.success('草稿已没有型号，已删除');
            history.push(PATHS.orders);
            return;
          }
          apply(p);
          message.success('已移除');
        } catch (e) {
          message.error(readBizError(e).message);
        }
      },
    });

  const deleteDraft = () =>
    confirmDanger({
      title: '删除这张草稿？',
      content: '各型号数量回到需求池。',
      onOk: async () => {
        try {
          await poApi.remove(poId);
          message.success('草稿已删除');
          history.push(PATHS.orders);
        } catch (e) {
          message.error(readBizError(e).message);
        }
      },
    });

  // lint-ui-ignore detail-width: 型号明细在 DocColumns 下方通栏（宽明细单据，1366 下表格可用约 980），不在主栏；到来源单号为止合计 950
  const columns: TableColumnsType<PoItem> = [
    {
      title: '型号 · 品牌',
      dataIndex: 'model',
      // 横向滚动时型号一直在左（R36 方案 C，D77）
      fixed: 'left',
      width: 220,
      render: (v: string, r) => (
        <div>
          <b>{v}</b>
          {r.productCandidate && <CandidateTag productId={r.productId} />}{' '}
          {r.stockType != null && <StockPill type={r.stockType} />}
          {sub(
            palette.mute,
            [r.brand, r.category].filter(Boolean).join(' · ') || '—',
          )}
          {r.modelUpdatedTo && (
            // 图标与文字并排，文字折行时图标不单独占一行（文案见 purchase-order 规范，标红保留）
            <div
              style={{
                display: 'flex',
                gap: 4,
                alignItems: 'flex-start',
                color: palette.redInk,
                fontSize: 12,
                fontWeight: 400,
                lineHeight: 1.5,
              }}
            >
              <TriangleAlert size="1em" style={{ marginTop: 3 }} />
              <span>
                真实型号已更新为 <b>{r.modelUpdatedTo}</b>，请与供应商核对
              </span>
            </div>
          )}
          <ItemRemarkText text={r.itemRemark} alert={r.remarkAlert} />
          {isFeeLikeModel(r.model) && (
            <div>
              <CellAlert title="运费、快递费不是型号：计入货款会算错砍价，登记发货时还要发货。建议移除这一行，在下面「其他费用与优惠」里录费用；来自销售订单的型号行要在销售订单里一并改掉">
                像运费，应录在「其他费用」
              </CellAlert>
            </div>
          )}
          {r.orderCancelled && <Pill tone="red">来源订单已取消</Pill>}
          {(r.soReducedQuantity ?? 0) > 0 && !r.orderCancelled && (
            <Pill tone="orange">来源订单减少 {r.soReducedQuantity} 个</Pill>
          )}
          {(r.cancelledQuantity ?? 0) > 0 && (
            <Pill tone="gray">
              {r.quantity === 0
                ? '已全部取消'
                : `已取消 ${r.cancelledQuantity}`}
            </Pill>
          )}
        </div>
      ),
    },
    {
      title: '数量',
      dataIndex: 'quantity',
      width: 90,
      // 数字右对齐（S12）；编辑时是输入框，左对齐
      align: editable ? undefined : 'right',
      render: (v: number, r) =>
        // 已全部取消的行不能再改数量
        editable && v > 0 ? (
          <div>
            <InputNumber
              min={Math.max(1, r.shippedQty)}
              max={r.maxQuantity}
              precision={0}
              value={draft.items[r.id]?.quantity}
              onChange={(n) => setItem(r.id, { quantity: n ?? 1 })}
              style={{ width: 80 }}
              aria-label={`${r.model} 数量`}
            />
            {sub(
              palette.mute,
              r.shippedQty > 0
                ? `${r.shippedQty} – ${r.maxQuantity}`
                : `最多 ${r.maxQuantity}`,
            )}
          </div>
        ) : (
          v
        ),
    },
    {
      // 外币计价时人民币单价并到单价下面一行（单据页统一规范「人民币并到外币下」）；人民币计价时与单价相同，不显示（复审 P18）
      title: `单价（${draft.currencyCode}）`,
      dataIndex: 'unitPrice',
      width: 160,
      align: editable ? undefined : 'right',
      render: (v: number | null | undefined, r) => {
        const net = preview.lines.get(r.id)?.net;
        const rmb = draft.currencyCode !== 'CNY' && net != null && (
          <div style={{ fontSize: 12, color: palette.mute }}>
            {formatAmount(net, 'CNY')}
          </div>
        );
        return editable && r.quantity > 0 ? (
          <div>
            <InputNumber
              min={0}
              precision={2}
              value={draft.items[r.id]?.unitPrice}
              placeholder="填单价"
              status={
                draft.items[r.id]?.unitPrice == null ? 'warning' : undefined
              }
              onChange={(n) => setItem(r.id, { unitPrice: n })}
              style={{ width: 130 }}
              aria-label={`${r.model} 单价`}
            />
            {rmb}
          </div>
        ) : v == null ? (
          <span style={{ color: palette.orange }}>未填</span>
        ) : (
          <div>
            <b>{formatAmount(v, po.currencyCode)}</b>
            {rmb}
          </div>
        );
      },
    },
    {
      // 目标价并到砍价下面一行：砍价由目标价算出，两项是一组（UI-139 第 4 批：明细原来约 1500 宽，来源单号在屏幕外）
      title: '砍价 · 目标价',
      key: 'bargain',
      width: 140,
      align: 'right',
      render: (_, r) => {
        const b = preview.lines.get(r.id)?.bargain;
        const qty = draft.items[r.id]?.quantity ?? r.quantity;
        const target = (
          <div style={{ fontSize: 12, color: palette.mute }}>
            {r.targetPrice == null
              ? '没有目标价'
              : `目标 ${formatAmount(r.targetPrice, 'CNY')}`}
          </div>
        );
        if (r.targetPrice != null && draft.items[r.id]?.unitPrice == null) {
          return (
            <div>
              <span style={{ fontSize: 12, color: palette.orange }}>
                待填单价
              </span>
              {target}
            </div>
          );
        }
        return (
          <div>
            <BargainText
              amount={b}
              rate={
                r.targetPrice == null ? null : rateOf(b, r.targetPrice * qty)
              }
              empty={
                draft.items[r.id]?.unitPrice === 0 ? '单价为 0' : undefined
              }
            />
            {target}
          </div>
        );
      },
    },
    ...(isDraft
      ? []
      : [
          {
            // 已发、已入库（合格）合成一列两行（同上，1366 下来源单号要在一屏内）
            title: '已发 · 入库',
            dataIndex: 'shippedQty',
            width: 110,
            align: 'right' as const,
            render: (v: number, r: PoItem) => (
              <div>
                <span
                  style={{ color: v >= r.quantity ? palette.ink : palette.sub }}
                >
                  已发 {v}
                </span>
                <div
                  style={{
                    fontSize: 12,
                    color:
                      r.receivedQty >= r.quantity && r.receivedQty > 0
                        ? palette.greenInk
                        : palette.mute,
                  }}
                >
                  合格入库 {r.receivedQty}
                </div>
              </div>
            ),
          },
        ]),
    {
      // 来源单号与客户成对出现，合成两行一列（复审 P18、R26 方案 B）
      title: '来源单号 · 客户',
      dataIndex: 'soNo',
      width: 180,
      render: (v: string, r) => (
        <div style={{ minWidth: 0 }}>
          <CopyText text={v}>
            <button
              type="button"
              className="zhul-link"
              onClick={() => history.push(PATHS.salesOrder(r.soId))}
            >
              {v}
            </button>
          </CopyText>
          <div
            title={r.customerName}
            style={{
              fontSize: 12,
              color: palette.mute,
              whiteSpace: 'nowrap',
              overflow: 'hidden',
              textOverflow: 'ellipsis',
            }}
          >
            {r.customerName ?? '—'}
            {r.customerCountry && (
              <>
                {' · '}
                <CountryText value={r.customerCountry} />
              </>
            )}
          </div>
        </div>
      ),
    },
    {
      title: '描述',
      key: 'description',
      // 描述吃剩余宽度：1366 下明细通栏约 1027，合计不超过它就不横向滚动（UI-139 第 4 批实测 1190）
      ...fillWidth(120),
      render: (_, r) => <DocDescription text={r.description} />,
    },
    ...(isDraft && editable
      ? [
          {
            title: '',
            key: 'actions',
            width: 150,
            render: (_: unknown, r: PoItem) => (
              <Space size={12}>
                <button
                  type="button"
                  className="zhul-link"
                  onClick={() => {
                    setPicked([r.id]);
                    setMoveOpen(true);
                  }}
                >
                  改到其他供应商
                </button>
                <Button
                  type="text"
                  size="small"
                  icon={<Trash2 size="1em" />}
                  aria-label={`移除 ${r.model}`}
                  onClick={() => removeItems([r.id])}
                />
              </Space>
            ),
          },
        ]
      : []),
  ];

  const title = po.poNo ?? `草稿采购订单 · ${po.supplierName ?? ''}`;
  // 型号行里像运费的条目：行内提醒，下单前再提醒一次。名称按关键词判断会误判，所以可以「仍要下单」，不硬拦截
  const feeLines = po.items.filter((i) => isFeeLikeModel(i.model));
  const confirmFeeLines = (feeLines: PoItem[], onOk: () => void) => {
    const dialog = modal.confirm({
      title: `${feeLines.length} 行像运费，仍要按型号下单？`,
      content: `${feeLines.map((i) => i.model).join('、')}：运费、快递费计入货款会算错砍价，登记发货时还要发货，建议移除后在「其他费用与优惠」里录费用。移除的数量回到需求池；这一行来自销售订单的型号行时，要在销售订单里一并改掉，否则会一直留在需求池待采购。确实是型号的，可以仍要下单。`,
      okText: '仍要下单',
      onOk,
      footer: (_, { OkBtn, CancelBtn }) => (
        <>
          <CancelBtn />
          <Button
            onClick={() => {
              dialog.destroy();
              removeItems(feeLines.map((i) => i.id));
            }}
          >
            去移除
          </Button>
          <OkBtn />
        </>
      ),
    });
  };
  const openBatch = () => {
    const chosen = po.items.filter((i) => picked.includes(i.id));
    const open = () =>
      setBatch(
        chosen.map((i) => ({
          itemId: i.id,
          model: i.model,
          soNo: i.soNo,
          quantity: draft.items[i.id]?.quantity ?? i.quantity,
          unitPrice: draft.items[i.id]?.unitPrice ?? null,
        })),
      );
    const like = chosen.filter((i) => isFeeLikeModel(i.model));
    if (like.length > 0) confirmFeeLines(like, open);
    else open();
  };
  const amountFees = draft.fees.filter((f) => f.amount);
  // 来源单号：明细来自哪些销售订单，页头说明行全部列出（单据页统一规范；原来只在明细最右一列，1366 下在屏幕外）
  const sourceRefs = [
    ...new Map(
      po.items
        .filter((i) => i.soNo)
        .map((i) => [i.soNo, { no: i.soNo, href: PATHS.salesOrder(i.soId) }]),
    ).values(),
  ];
  const canConvert = po.shop && canEdit && po.status !== PO_STATUS.CANCELLED;
  const convertShop = () =>
    modal.confirm({
      title: `把「${po.shopName}」转为供应商？`,
      content:
        '将新建供应商（已有同名供应商时直接使用），并把这家店的草稿、已下单采购订单和建议这家店的需求都改为指向它。',
      okText: '转为供应商',
      onOk: async () => {
        try {
          apply(await poApi.convertShop(poId));
          message.success('已转为供应商');
        } catch (e) {
          message.error(readBizError(e).message);
        }
      },
    });
  /** 「更多」里的危险操作：删除草稿、取消采购订单 */
  const moreItems: MoreAction[] = [
    ...(isDraft && canCancel
      ? [
          {
            key: 'delete',
            icon: <Trash2 size={16} />,
            label: '删除草稿',
            danger: true,
          },
        ]
      : []),
    // 有发货后整单不能取消，没发的型号用这个（openspec feedback-1229）
    ...(po.status === PO_STATUS.ORDERED &&
    canEdit &&
    !editing &&
    po.hasShipments
      ? [
          {
            key: 'cancelUnshipped',
            icon: <PackageX size={16} />,
            label: '取消未发货的型号',
            disabledReason: po.items.some((i) => cancellableQty(i) > 0)
              ? undefined
              : po.items.some((i) => i.unshippedQty > 0)
                ? '没发的都是少发的，请在到货差异里处理'
                : '型号都已发货',
            danger: true,
          },
        ]
      : []),
    ...(po.status === PO_STATUS.ORDERED && canCancel && !editing
      ? [
          {
            key: 'cancel',
            icon: <CircleX size={16} />,
            label: '取消采购订单',
            // 已有发货时置灰写原因，与后端 cancel 的 hasShipments 校验同口径（UI-139 第 6 批 C8）；
            // 走公共 MoreActions 的 disabledReason，原因行样式与其他页一致
            disabledReason: po.hasShipments
              ? '已有发货不能整单取消；没发的用「取消未发货的型号」，少发、退货在到货差异里处理'
              : undefined,
            danger: true,
          },
        ]
      : []),
  ];
  const contractDiff =
    draft.contractAmount == null
      ? null
      : round2(
          draft.contractAmount -
            (legacyNoItems ? po.totalAmount : preview.total),
        );

  // 右栏只放下单后的付款面板（草稿没有应付，整页单栏）；供应商合同放左栏指标卡下面，两栏高度接近
  const hasSide = po.status !== PO_STATUS.DRAFT;
  return (
    <div>
      <PageHeader
        title={title}
        // 页头只放一个流程状态（ui-redesign S14）：已下单后发货进度就是当前状态，代替「已下单」；线上店铺写说明行
        tags={
          <>
            <MigratedPill migrated={po.migrated} />
            {po.status === PO_STATUS.ORDERED && po.shipProgress ? (
              <ShipProgressPill
                code={po.shipProgress}
                name={po.shipProgressName}
              />
            ) : (
              <PoStatusPill status={po.status} />
            )}
          </>
        }
        sub={
          <>
            {po.shop && '线上店铺 · '}
            {po.supplierName}
            {sourceRefs.length > 0 && (
              <>
                {' · '}
                <SourceNos mode="inline" refs={sourceRefs} />
              </>
            )}{' '}
            · {po.purchaserName}
            {po.payMethod != null && ` · ${PAY_METHOD_NAMES[po.payMethod]}付款`}
            {po.orderDate
              ? ` · ${po.orderDate} 下单${po.expectedShipDate ? ` · 预计 ${po.expectedShipDate} 发货` : ''}`
              : ` · ${dayjs(po.createTime).format('YYYY-MM-DD')} 创建 · 确认下单时分配编号`}
            {po.status === PO_STATUS.CANCELLED &&
              ` · ${po.cancelledByName ?? ''} 取消：${po.cancelReason ?? ''}${po.cancelRefund === 1 ? '（会退款）' : po.cancelRefund === 2 ? '（不退款）' : ''}`}
          </>
        }
        // 页头操作（照销售订单详情）：一个主按钮，其余为文字按钮，删除、取消收进「更多」
        extra={
          <>
            {canConvert && (
              <Button
                type="text"
                icon={<UserPlus size={16} />}
                style={{ color: palette.link }}
                onClick={convertShop}
              >
                转为供应商
              </Button>
            )}
            {po.status === PO_STATUS.ORDERED && canEdit && !editing && (
              <Button
                type="text"
                icon={<Pencil size={16} />}
                style={{ color: palette.link }}
                onClick={() => setEditing(true)}
              >
                编辑
              </Button>
            )}
            {po.status === PO_STATUS.ORDERED && editing && (
              <Button
                type="text"
                onClick={() => {
                  setDraft(toDraft(po));
                  setEditing(false);
                }}
              >
                放弃修改
              </Button>
            )}
            {editable && (
              <ReasonButton
                type={isDraft ? 'default' : 'primary'}
                loading={saving}
                disabledReason={termsReason}
                onClick={async () => {
                  const p = await save();
                  if (p && p.status === PO_STATUS.ORDERED) setEditing(false);
                }}
              >
                {isDraft ? '保存草稿' : '保存修改'}
              </ReasonButton>
            )}
            <MoreActions
              items={moreItems}
              onClick={(key) => {
                if (key === 'delete') deleteDraft();
                else if (key === 'cancelUnshipped') setCancelItemsOpen(true);
                else setCancelOpen(true);
              }}
            />
            {/* 主按钮按状态切换：草稿「下单」，已下单「登记发货」（发完置灰写原因） */}
            {isDraft
              ? canEdit && (
                  <ReasonButton
                    // 勾选型号后主按钮是「先下这些」（一屏一个主按钮，原型 B1）
                    type={picked.length > 0 ? 'default' : 'primary'}
                    icon={<Check size={16} />}
                    disabledReason={termsReason}
                    // 型号行像运费时先拦下来，让人移到其他费用（详情组 isFeeLikeModel）
                    onClick={() =>
                      feeLines.length > 0
                        ? confirmFeeLines(feeLines, () => setConfirmOpen(true))
                        : setConfirmOpen(true)
                    }
                  >
                    整单下单
                  </ReasonButton>
                )
              : po.status === PO_STATUS.ORDERED &&
                canShip &&
                !editing && (
                  <ReasonButton
                    type="primary"
                    icon={<Truck size={16} />}
                    disabledReason={
                      po.items.every((i) => i.unshippedQty <= 0)
                        ? '所有型号都已发完'
                        : undefined
                    }
                    onClick={() => setShipping(0)}
                  >
                    登记发货
                  </ReasonButton>
                )}
          </>
        }
      />

      {/* 照销售订单：上半左栏放订单信息，右栏 340 放付款与合同；型号、发货与入库等宽表放下方通栏（复审 P9、R25 方案 B）。
          两栏的断点在 DocColumns 里（版面窄于 1000 改单栏，用户决定 7） */}
      <DocColumns
        side={
          hasSide && (
            <PayablePanel
              key={`${po.id}-${po.status}-${po.totalAmount}-${po.expectedShipDate ?? ''}-${JSON.stringify(po.paymentTerms ?? [])}`}
              sourceType={SOURCE.PO}
              sourceId={po.id}
              allowAdvance
              compact
            />
          )
        }
      >
        <div
          style={{
            display: 'grid',
            // 按主栏宽度自动排：1366 两栏时主栏 664 排成 2×2，单栏（草稿、窄屏）时一行排开
            gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))',
            gap: 16,
            marginBottom: 16,
          }}
        >
          {/* 公共数字卡（C3）：金额卡按含义着色——合计归支出（洋红）、砍价归利润（紫）；付款条件、发货进度、采购对象、合同不是金额，用中性（D67）；要处理的情况改告警标签 */}
          <MetricCard
            icon={<Wallet size={20} />}
            family="gray"
            label="合计"
            currency={draft.currencyCode}
            // 历史迁移单没有型号明细时，按明细算出来是 0，用表头记下的金额（OPS-014）
            value={amountText(
              legacyNoItems ? po.totalAmount : preview.total,
              draft.currencyCode,
            )}
            alert={
              preview.missing > 0
                ? { tone: 'warning', text: `${preview.missing} 行未填单价` }
                : undefined
            }
            hint={
              legacyNoItems
                ? '旧系统只记了金额，没有型号明细'
                : `货款 ${formatAmount(preview.goods, draft.currencyCode)} ${preview.fees < 0 ? '− 优惠净额 ' : '+ 费用 '}${formatAmount(Math.abs(preview.fees), draft.currencyCode)}${preview.invoiceCost ? ` + 开票成本 ${formatAmount(preview.invoiceCost, draft.currencyCode)}` : ''}`
            }
          />
          {!legacyNoItems && (
            <MetricCard
              icon={<TrendingDown size={20} />}
              family="purple"
              label="砍价合计"
              currency="CNY"
              value={amountText(preview.bargain, 'CNY')}
              // 砍价金额按涨跌色，与列表、砍价统计一致（design.md 第 8 节）
              toneBy={preview.bargain}
              hint={
                preview.bargainRate == null
                  ? '填好单价后计算'
                  : `整体砍价率 ${preview.bargainRate.toFixed(2)}% · 目标金额 ${formatAmount(preview.target, 'CNY')}`
              }
            />
          )}
          <MetricCard
            icon={<Calendar size={20} />}
            family="neutral"
            label="付款条件"
            value={
              draft.paymentTerms.length === 0
                ? '未填'
                : draft.paymentTerms.length === 1
                  ? '一次付清'
                  : draft.paymentTerms
                      .map((t) => `${Number(t.percent)}%`)
                      .join(' + ')
            }
            hint={
              po.paymentTermsText ||
              (po.migrated ? '旧系统没有记录付款条件' : '确认下单前须填写')
            }
          />
          {po.shipProgress && !legacyNoItems ? (
            <MetricCard
              icon={<Car size={20} />}
              family="neutral"
              label="发货进度"
              value={`已发 ${po.shippedQty ?? 0} / ${po.totalQty ?? 0}`}
              // 逾期归错误色（status-colors.md「逾期 错误」，ui-redesign S5）
              alert={
                po.overdueDays
                  ? {
                      tone: 'error',
                      text: `逾期 ${po.overdueDays} 天 · 还有 ${(po.totalQty ?? 0) - (po.shippedQty ?? 0)} 件没发`,
                    }
                  : undefined
              }
              hint={shipHint(po)}
              bar={po.totalQty ? (po.shippedQty ?? 0) / po.totalQty : undefined}
            />
          ) : po.shop ? (
            <MetricCard
              icon={<ShoppingBag size={20} />}
              family="neutral"
              label="采购对象"
              value="线上店铺"
              hint={
                po.migrated
                  ? '旧系统迁移，没有供应商档案'
                  : '不需要供应商档案；买得多了可以转为供应商'
              }
            />
          ) : (
            <MetricCard
              icon={<FileLock size={20} />}
              family="neutral"
              label="供应商合同"
              value={
                po.attachments.length
                  ? `${po.attachments.length} 个文件`
                  : '未上传'
              }
              alert={
                contractDiff
                  ? {
                      tone: 'warning',
                      text: `与合计相差 ${formatAmount(Math.abs(contractDiff), draft.currencyCode)}`,
                    }
                  : undefined
              }
              hint={
                po.contractNo
                  ? `合同编号 ${po.contractNo}`
                  : po.migrated
                    ? '旧系统没有上传合同'
                    : '选填，货值低的可以不传'
              }
            />
          )}
        </div>

        {editable && (
          <Card style={{ marginBottom: 16, padding: 20 }}>
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fill, minmax(190px, 1fr))',
                gap: 16,
                alignItems: 'end',
              }}
            >
              <div>
                <div
                  style={{
                    fontSize: 12,
                    color: palette.sub,
                    marginBottom: 6,
                  }}
                >
                  采购对象
                </div>
                <div style={{ color: palette.ink, lineHeight: '32px' }}>
                  {po.supplierName}
                  {po.shop && (
                    <span style={{ color: palette.mute }}> · 线上店铺</span>
                  )}
                </div>
                {sub(
                  palette.mute,
                  isDraft
                    ? '要换采购对象：在下面勾选型号点「改到其他供应商」，全选就是整单换'
                    : '已下单的不能换采购对象，可以取消后重新下单',
                )}
              </div>
              <div>
                <div
                  style={{
                    fontSize: 12,
                    color: palette.sub,
                    marginBottom: 6,
                  }}
                >
                  币种
                </div>
                <Select
                  style={{ width: '100%' }}
                  value={draft.currencyCode}
                  options={[
                    'CNY',
                    ...CURRENCIES.filter((c) => c !== 'CNY'),
                  ].map((c) => ({
                    value: c,
                    label: c,
                  }))}
                  onChange={(v) =>
                    setDraft((d) => (d ? { ...d, currencyCode: v } : d))
                  }
                  aria-label="币种"
                />
              </div>
              <div>
                <div
                  style={{
                    fontSize: 12,
                    color: palette.sub,
                    marginBottom: 6,
                  }}
                >
                  开票
                </div>
                <Segmented<string>
                  aria-label="开票"
                  value={draft.invoiceRequired ? 'yes' : 'no'}
                  disabled={po.invoiceStatus === 2}
                  options={[
                    { label: '不开票', value: 'no' },
                    { label: '开票', value: 'yes' },
                  ]}
                  onChange={(v) => setInvoice({ invoiceRequired: v === 'yes' })}
                />
              </div>
              <div>
                <div
                  style={{
                    fontSize: 12,
                    color: palette.sub,
                    marginBottom: 6,
                  }}
                >
                  付款方式{' '}
                  <HelpTip title="开票默认对公、不开票默认对私，可以改" />
                </div>
                <Segmented<number>
                  aria-label="付款方式"
                  value={draft.payMethod}
                  options={[
                    { label: '对公', value: PAY_METHOD.PUBLIC },
                    { label: '对私', value: PAY_METHOD.PRIVATE },
                  ]}
                  onChange={(v) =>
                    setDraft((d) =>
                      d ? { ...d, payMethod: v, payMethodTouched: true } : d,
                    )
                  }
                />
              </div>
              {draft.invoiceRequired && (
                <>
                  <div>
                    <div
                      style={{
                        fontSize: 12,
                        color: palette.sub,
                        marginBottom: 6,
                      }}
                    >
                      税点
                    </div>
                    <InputNumber
                      min={0}
                      max={100}
                      precision={2}
                      value={draft.taxPoint}
                      suffix="%"
                      style={{ width: '100%' }}
                      onChange={(v) => setInvoice({ taxPoint: v ?? 0 })}
                      aria-label="税点"
                    />
                  </div>
                  <div>
                    <div
                      style={{
                        fontSize: 12,
                        color: palette.sub,
                        marginBottom: 6,
                      }}
                    >
                      开票金额
                    </div>
                    <InputNumber
                      min={0}
                      precision={2}
                      value={draft.invoiceAmount}
                      placeholder={`按货款 ${preview.goods.toFixed(2)}`}
                      prefix={draft.currencyCode}
                      style={{ width: '100%' }}
                      onChange={(v) => setInvoice({ invoiceAmount: v })}
                      aria-label="开票金额"
                    />
                  </div>
                  <div>
                    <div
                      style={{
                        fontSize: 12,
                        color: palette.sub,
                        marginBottom: 6,
                      }}
                    >
                      预计开票日期
                    </div>
                    <DatePicker
                      style={{ width: '100%' }}
                      value={
                        draft.expectedInvoiceDate
                          ? dayjs(draft.expectedInvoiceDate)
                          : null
                      }
                      onChange={(d) =>
                        setInvoice({
                          expectedInvoiceDate: d
                            ? d.format('YYYY-MM-DD')
                            : null,
                        })
                      }
                      aria-label="预计开票日期"
                    />
                  </div>
                </>
              )}
              <div>
                <div
                  style={{
                    fontSize: 12,
                    color: palette.sub,
                    marginBottom: 6,
                  }}
                >
                  预计发货日期
                </div>
                <DatePicker
                  style={{ width: '100%' }}
                  value={
                    draft.expectedShipDate
                      ? dayjs(draft.expectedShipDate)
                      : null
                  }
                  allowClear={isDraft}
                  disabledDate={(d) =>
                    !!po.orderDate && d.isBefore(dayjs(po.orderDate), 'day')
                  }
                  onChange={(d) =>
                    setDraft((x) =>
                      x
                        ? {
                            ...x,
                            expectedShipDate: d ? d.format('YYYY-MM-DD') : null,
                          }
                        : x,
                    )
                  }
                  placeholder={isDraft ? '下单时必填' : undefined}
                  aria-label="预计发货日期"
                />
              </div>
            </div>
            {preview.rateUnknown && (
              <Callout
                style={{ marginTop: 12 }}
              >{`${draft.currencyCode} 保存后按系统汇率换算人民币，砍价随之重算`}</Callout>
            )}
          </Card>
        )}

        {editable && (
          <Card style={{ padding: 20, marginBottom: 16 }}>
            <b
              style={{
                color: palette.ink,
                display: 'block',
                marginBottom: 12,
              }}
            >
              <Calendar size="1em" /> 付款条件{' '}
              <HelpTip title="默认取供应商的默认付款条件；确认下单后按它生成应付的付款计划，下单后修改会重新分期" />
            </b>
            <PaymentTermsEditor
              value={draft.paymentTerms}
              onChange={(terms) =>
                setDraft((d) => (d ? { ...d, paymentTerms: terms } : d))
              }
            />
          </Card>
        )}
        {!po.shop && (
          <ContractCard
            po={po}
            draft={draft}
            editable={
              editable || (canEdit && po.status !== PO_STATUS.CANCELLED)
            }
            fieldsEditable={editable}
            contractDiff={contractDiff}
            onDraft={(patch) => setDraft((d) => (d ? { ...d, ...patch } : d))}
            onChanged={(p) => {
              setPo(p);
            }}
          />
        )}
        {/* 表头备注：与其他单据一致用备注卡片，随时可改，已取消的只读（BUS-120）；附件是上面的供应商合同 */}
        <DocFilesCard
          remark={po.remark}
          editable={canEdit && po.status !== PO_STATUS.CANCELLED}
          onRemark={(text) => poApi.remark(po.id, text)}
          onChanged={load}
        />
      </DocColumns>

      <Card style={{ marginBottom: 16, padding: 20 }}>
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 10,
            marginBottom: 12,
            flexWrap: 'wrap',
          }}
        >
          {/* 口径放帮助图标，不常显灰字（ui-redesign S10） */}
          <b style={{ color: palette.ink, fontSize: 16 }}>
            {po.items.length} 个型号
          </b>
          <HelpTip title="人民币单价 = 单价 × 汇率；砍价 = (目标价 − 人民币单价) × 数量；目标价为转订单时锁定的采购成本价；开票成本不参与砍价" />
          <span style={{ flex: 1 }} />
          {isDraft && editable && picked.length > 0 && (
            <Space>
              <span style={{ color: palette.sub }}>
                已选 {picked.length} 个
              </span>
              <Button onClick={() => removeItems(picked)}>移除</Button>
              <Button onClick={() => setMoveOpen(true)}>改到其他供应商</Button>
              <ReasonButton
                type="primary"
                icon={<Split size={16} />}
                disabledReason={termsReason}
                onClick={openBatch}
              >
                先下这些
              </ReasonButton>
            </Space>
          )}
        </div>
        {!isDraft && po.items.some((i) => i.modelUpdatedTo) && (
          <Alert
            style={{ marginBottom: 12 }}
            type="error"
            showIcon
            title={`${po.items.filter((i) => i.modelUpdatedTo).length} 个型号的真实型号已更新，这张采购订单已经发给供应商，系统没有修改。请和供应商核对，必要时取消后重新下单。`}
          />
        )}
        {!isDraft && (po.remarkAlerts ?? 0) > 0 && (
          <Alert
            style={{ marginBottom: 12 }}
            type="error"
            showIcon
            title={`${po.remarkAlerts} 个型号的备注在下单后更新了，请与供应商核对规格`}
            action={
              canEdit && (
                <Button
                  size="small"
                  onClick={async () => {
                    try {
                      apply(await poApi.remarkChecked(po.id));
                      message.success('已核对，标红已去掉');
                    } catch (e) {
                      message.error(readBizError(e).message);
                    }
                  }}
                >
                  我已核对
                </Button>
              )
            }
          />
        )}
        {!isDraft && reducedLines.length > 0 && (
          <Alert
            style={{ marginBottom: 12 }}
            type="warning"
            showIcon
            title={`来源订单减少：${reducedLines.length} 个型号共少 ${reducedLines.reduce((n, i) => n + (i.soReducedQuantity ?? 0), 0)} 个`}
            description={`${[...new Set(reducedLines.map((i) => i.soNo))].join('、')} 部分取消了型号。请和供应商确认：能退的${po.hasShipments ? '用「更多」里的「取消未发货的型号」' : '改小数量，全部退就取消本采购订单'}；保留的话，到货验收时超出订单需要的合格数量留作可用库存。`}
          />
        )}
        {isDraft && (
          <Callout style={{ marginBottom: 12 }}>
            单价默认按目标价带出（按汇率折算），谈下来降价了改成实际单价；没有目标价的行要手填。某个型号要换供应商时点「改到其他供应商」。
          </Callout>
        )}
        <Table<PoItem>
          rowKey="id"
          size="middle"
          columns={columns}
          dataSource={po.items}
          pagination={false}
          // 历史迁移单可能没有型号明细（旧系统只记了金额，如快递费单），写明原因，不显示空表（OPS-014）
          locale={
            po.migrated
              ? {
                  emptyText: tableEmpty(
                    '历史迁移单没有型号明细：旧系统只记了金额，以旧系统已付为准',
                    undefined,
                    true,
                  ),
                }
              : undefined
          }
          onRow={(r) =>
            r.modelUpdatedTo || r.remarkAlert
              ? rowAlert('error')
              : isFeeLikeModel(r.model)
                ? rowAlert('warning')
                : {}
          }
          // 长单据：表头贴在吸顶页头下面，横向滚动条贴视口底部（S15、R24 方案 B）
          sticky={STICKY_TABLE}
          scroll={{ x: tableScrollX(columns) }}
          rowSelection={
            isDraft && editable
              ? {
                  ...selectionLabels((r: PoItem) => r.model),
                  selectedRowKeys: picked,
                  onChange: (keys) => setPicked(keys as number[]),
                }
              : undefined
          }
        />
        {po.salesRemarks?.length > 0 && (
          <div style={{ marginTop: 14, display: 'grid' }}>
            <b style={{ color: palette.ink, marginBottom: 4 }}>销售备注</b>
            {po.salesRemarks.map((r, i) => (
              <div
                key={r.soId}
                style={{
                  display: 'flex',
                  gap: 14,
                  padding: '10px 0',
                  borderTop:
                    i > 0 ? `1px solid ${palette.hairline}` : undefined,
                }}
              >
                <div style={{ width: 170, flexShrink: 0 }}>
                  <button
                    type="button"
                    className="zhul-link zhul-link-doc"
                    style={{ fontWeight: 600 }}
                    onClick={() => history.push(PATHS.salesOrder(r.soId))}
                  >
                    {r.soNo}
                  </button>
                  <div style={{ fontSize: 12, color: palette.mute }}>
                    {r.customerName}
                  </div>
                </div>
                <span style={{ color: palette.ink, whiteSpace: 'pre-wrap' }}>
                  {r.remark}
                </span>
              </div>
            ))}
          </div>
        )}
        <div style={{ marginTop: 14, display: 'grid', gap: 8 }}>
          <b style={{ color: palette.ink }}>
            其他费用与优惠{' '}
            <HelpTip title="费用计入合计、优惠从合计中减去（填正数），都不参与砍价；优惠不能超过货款加费用" />
          </b>
          {draft.fees.length === 0 && !editable && (
            <span style={{ color: palette.mute }}>无</span>
          )}
          {editable
            ? draft.fees.map((f) => {
                const dir = f.feeType === FEE_TYPE.DISCOUNT ? 1 : 0;
                const patch = (v: Partial<Draft['fees'][number]>) =>
                  setDraft((d) =>
                    d
                      ? {
                          ...d,
                          fees: d.fees.map((x) =>
                            x.key === f.key ? { ...x, ...v } : x,
                          ),
                        }
                      : d,
                  );
                const options = purchaseFeeTypes
                  .filter((t) => t.direction === f.feeType)
                  .map((t) => ({ value: t.code, label: t.name }));
                const known = options.some((o) => o.value === f.feeCode);
                const nameErr =
                  feeTried && isOtherFee(f.feeCode) && !f.feeLabel.trim();
                return (
                  <div key={f.key} style={{ display: 'grid', gap: 6 }}>
                    <Space>
                      <span style={{ display: 'inline-block', width: 44 }}>
                        <Pill tone={attrTone(dir)}>
                          {dir ? '优惠' : '费用'}
                        </Pill>
                      </span>
                      {/* 只列同方向的类型：「添加费用」「添加优惠」两个入口分开，不让优惠被当成费用（UI-143） */}
                      <Select
                        value={f.feeCode}
                        style={{ width: 160 }}
                        options={options}
                        labelRender={() =>
                          known
                            ? options.find((o) => o.value === f.feeCode)?.label
                            : f.feeLabel
                        }
                        onChange={(v: string) =>
                          patch({
                            feeCode: v,
                            feeLabel: isOtherFee(v)
                              ? ''
                              : (purchaseFeeTypes.find((t) => t.code === v)
                                  ?.name ?? ''),
                          })
                        }
                        aria-label="费用类型"
                      />
                      <InputNumber
                        min={0}
                        precision={2}
                        value={f.amount}
                        prefix={draft.currencyCode}
                        style={{ width: 160 }}
                        onChange={(v) => patch({ amount: v })}
                        aria-label="费用金额"
                      />
                      <Button
                        type="text"
                        icon={<Trash2 size="1em" />}
                        aria-label="删除费用"
                        onClick={() =>
                          setDraft((d) =>
                            d
                              ? {
                                  ...d,
                                  fees: d.fees.filter((x) => x.key !== f.key),
                                }
                              : d,
                          )
                        }
                      />
                    </Space>
                    {isOtherFee(f.feeCode) && (
                      <div style={{ paddingLeft: 52, display: 'grid', gap: 4 }}>
                        <Space.Compact style={{ width: 328 }}>
                          <Space.Addon status={nameErr ? 'error' : undefined}>
                            <span style={{ color: palette.redInk }}>*</span>{' '}
                            名称
                          </Space.Addon>
                          <Input
                            value={f.feeLabel}
                            maxLength={32}
                            status={nameErr ? 'error' : undefined}
                            placeholder={
                              dir ? '如 店铺满减、平台返现' : '如 包装费'
                            }
                            onChange={(e) =>
                              patch({ feeLabel: e.target.value })
                            }
                            aria-label="费用名称"
                          />
                        </Space.Compact>
                        {nameErr && (
                          <span
                            role="alert"
                            style={{ fontSize: 12, color: palette.redInk }}
                          >
                            请填写费用名称
                          </span>
                        )}
                      </div>
                    )}
                  </div>
                );
              })
            : draft.fees.length > 0 && (
                // 按算式写：+ 费用、− 优惠，金额写正数、右对齐（规范「汇总数字按算式排」）
                <div style={{ display: 'grid', gap: 6, maxWidth: 360 }}>
                  {draft.fees.map((f) => (
                    <div
                      key={f.key}
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        gap: 12,
                        color: palette.sub,
                      }}
                    >
                      <span>
                        {f.feeType === FEE_TYPE.DISCOUNT ? '− ' : '+ '}
                        {f.feeLabel}
                      </span>
                      <span style={{ color: palette.ink }}>
                        {formatAmount(f.amount ?? 0, po.currencyCode)}
                      </span>
                    </div>
                  ))}
                </div>
              )}
          {editable && (
            // 费用、优惠分两个入口：原来一个按钮默认加「费用」，供应商补偿被当成费用加进合计（UI-143，PO20261205007）
            <Space>
              {(
                [
                  [FEE_TYPE.CHARGE, '添加费用'],
                  [FEE_TYPE.DISCOUNT, '添加优惠'],
                ] as const
              ).map(([type, label]) => (
                <Button
                  key={type}
                  size="small"
                  type="dashed"
                  icon={<Plus size="1em" />}
                  onClick={() => {
                    const first = purchaseFeeTypes.find(
                      (x) => x.direction === type,
                    );
                    setDraft((d) =>
                      d
                        ? {
                            ...d,
                            fees: [
                              ...d.fees,
                              {
                                key: ++feeKey,
                                feeCode:
                                  first?.code ??
                                  (type === FEE_TYPE.DISCOUNT
                                    ? 'OTHER_DISCOUNT'
                                    : 'OTHER_FEE'),
                                feeLabel:
                                  first && !isOtherFee(first.code)
                                    ? first.name
                                    : '',
                                feeType: type,
                                amount: null,
                              },
                            ],
                          }
                        : d,
                    );
                  }}
                >
                  {label}
                </Button>
              ))}
            </Space>
          )}
        </div>
      </Card>

      {!isDraft && (
        <ShipmentsCard
          po={po}
          canShip={canShip}
          onEdit={(id) => setShipping(id)}
          onVoid={setVoiding}
        />
      )}

      {!isDraft && <PurchaseReturnsCard poId={po.id} />}

      {po.status !== PO_STATUS.DRAFT && po.invoiceRequired && (
        <InvoicePanel
          key={`${po.id}-${po.invoiceStatus}`}
          po={po}
          canEdit={canEdit}
          onChanged={apply}
        />
      )}

      <Card style={{ padding: 20 }}>
        <b style={{ color: palette.ink, display: 'block', marginBottom: 12 }}>
          <History size="1em" /> 操作日志
        </b>
        <div
          style={{
            display: 'grid',
            gap: 8,
            maxHeight: 320,
            overflow: 'auto',
          }}
        >
          {po.logs.map((l, i) => (
            <div
              // biome-ignore lint/suspicious/noArrayIndexKey: 日志只追加，按位置展示
              key={i}
              style={{
                display: 'grid',
                // 人名列 84：五个字的姓名一行放得下，不折成两行把每条日志撑高（UI-139 C10）
                gridTemplateColumns: '84px 84px 1fr',
                gap: 8,
                fontSize: 12,
              }}
            >
              <span style={{ color: palette.mute, whiteSpace: 'nowrap' }}>
                {dayjs(l.createTime).format('MM-DD HH:mm')}
              </span>
              <EllipsisText
                text={l.operatorName}
                style={{ color: palette.sub }}
              />
              <span style={{ color: palette.sub }}>
                <b>{l.action}</b> {l.content}
              </span>
            </div>
          ))}
        </div>
      </Card>

      <BatchModal
        lines={batch}
        models={po.items.length}
        supplierName={po.supplierName ?? ''}
        draft={{
          currencyCode: draft.currencyCode,
          goods: preview.goods,
          fees: preview.fees,
          feeName:
            amountFees.length === 1 ? amountFees[0].feeLabel : '其他费用与优惠',
          hasFees: amountFees.length > 0,
          invoiceRequired: draft.invoiceRequired,
          taxPoint: draft.taxPoint,
          invoiceAmount: draft.invoiceAmount,
        }}
        defaultShipDate={draft.expectedShipDate ?? po.expectedShipDate}
        onClose={() => setBatch(undefined)}
        onConfirm={async (body) => {
          // 页面上没保存的单价、数量先保存，再按保存后的草稿拆
          if (!(await save(true))) return;
          try {
            const p = await poApi.confirmBatch(poId, body);
            setBatch(undefined);
            message.success(`已下单，编号 ${p.poNo}`);
            if (p.id === poId) {
              apply(p);
              setEditing(false);
              return;
            }
            await load();
            history.push(PATHS.order(p.id));
          } catch (e) {
            message.error(readBizError(e).message);
          }
        }}
      />
      <ConfirmModal
        open={confirmOpen}
        po={po}
        total={formatAmount(preview.total, draft.currencyCode)}
        missing={preview.missing}
        zeroModels={po.items
          .filter((i) => draft.items[i.id]?.unitPrice === 0)
          .map(
            (i) => `${i.model} × ${draft.items[i.id]?.quantity ?? i.quantity}`,
          )}
        defaultShipDate={draft.expectedShipDate ?? po.expectedShipDate}
        onClose={() => setConfirmOpen(false)}
        onConfirm={async (date, shipDate) => {
          const saved = await save(true);
          if (!saved) return;
          try {
            const p = await poApi.confirm(
              poId,
              date.format('YYYY-MM-DD'),
              shipDate.format('YYYY-MM-DD'),
            );
            apply(p);
            setEditing(false);
            setConfirmOpen(false);
            message.success(`已下单，编号 ${p.poNo}`);
          } catch (e) {
            message.error(readBizError(e).message);
          }
        }}
      />
      <CancelModal
        open={cancelOpen}
        poId={poId}
        onClose={() => setCancelOpen(false)}
        onConfirm={async (reason, refund) => {
          try {
            const p = await poApi.cancel(poId, reason, refund);
            apply(p);
            setCancelOpen(false);
            message.success('采购订单已取消，各型号数量回到需求池');
          } catch (e) {
            message.error(readBizError(e).message);
          }
        }}
      />
      <CancelUnshippedModal
        open={cancelItemsOpen}
        po={po}
        onClose={() => setCancelItemsOpen(false)}
        onDone={(p) => {
          apply(p);
          setCancelItemsOpen(false);
        }}
      />
      <ShipmentDrawer
        open={shipping !== undefined}
        poId={poId}
        shipmentId={shipping || undefined}
        onClose={closeShipping}
        onSaved={() => {
          setShipping(undefined);
          load();
        }}
      />
      <ReasonModal
        open={!!voiding}
        title={`作废发货单 ${voiding?.sdNo ?? ''}`}
        description="作废后这批数量回到未发；已入库的发货单不能作废。"
        placeholder="如：供应商发错单号、重复登记"
        okText="作废"
        danger
        onCancel={() => setVoiding(undefined)}
        onOk={async (reason) => {
          if (!voiding) return;
          try {
            await shipmentApi.void(voiding.id, reason);
            setVoiding(undefined);
            message.success('发货单已作废');
            load();
          } catch (e) {
            message.error(readBizError(e).message);
          }
        }}
      />
      <MoveModal
        open={moveOpen}
        count={picked.length}
        onClose={() => setMoveOpen(false)}
        onConfirm={async (cp) => {
          try {
            const target = await poApi.move(poId, picked, cp);
            setMoveOpen(false);
            message.success('已改到其他供应商的草稿');
            if (po.items.length === picked.length) {
              history.push(PATHS.order(target));
            } else {
              load();
            }
          } catch (e) {
            message.error(readBizError(e).message);
          }
        }}
      />
    </div>
  );
};

// ---------------------------------------------------------------- 发货与入库

/** 数字卡里的金额：币种代码由 MetricCard 弱化显示，这里只给数字 */
const amountText = (v: number, currency: string) =>
  formatAmount(v, currency).replace(/^[A-Z]{3}\s*/, '');

const shipHint = (po: PurchaseOrder) => {
  const left = (po.totalQty ?? 0) - (po.shippedQty ?? 0);
  if (po.shipProgress === 'RECEIVED') return '全部合格入库';
  if (left <= 0)
    return po.earliestArrival
      ? `全部发出，最早 ${po.earliestArrival} 到`
      : '全部发出，等仓库验收';
  const when = po.expectedShipDate
    ? `预计 ${po.expectedShipDate} 发货`
    : '没填预计发货日期';
  return po.overdueDays
    ? `${when}，已过 ${po.overdueDays} 天 · 还有 ${left} 件没发`
    : `${when} · 还有 ${left} 件没发`;
};

type FlowRow =
  | { kind: 'ship'; key: string; ref: PoShipmentRef }
  | { kind: 'receipt'; key: string; ref: PoReceiptRef };

/** 开票面板：登记已开票（实际开票日期、电子发票，可按实际发票调整金额与税点）与撤销 */
const InvoicePanel: React.FC<{
  po: PurchaseOrder;
  canEdit: boolean;
  onChanged: (po: PurchaseOrder) => void;
}> = ({ po, canEdit, onChanged }) => {
  const { palette } = useAppTheme();
  const { message } = App.useApp();
  const confirmDanger = useConfirmDanger();
  const [date, setDate] = useState<Dayjs>(dayjs());
  const [amount, setAmount] = useState<number | null>(
    po.invoiceAmountEffective ?? null,
  );
  const [point, setPoint] = useState<number>(Number(po.taxPoint ?? 0));
  const [files, setFiles] = useState<Attachment[]>([]);
  const [busy, setBusy] = useState(false);
  const done = po.invoiceStatus === 2;
  const cur = po.currencyCode;

  const errs = useFieldErrors({
    amount: !amount && '请填写开票金额',
    files: files.length === 0 && '请上传电子发票',
  });
  const register = async () => {
    if (!errs.validate() || !amount) return;
    setBusy(true);
    try {
      onChanged(
        await poApi.registerInvoice(po.id, {
          invoicedDate: date.format('YYYY-MM-DD'),
          invoiceAmount: amount,
          taxPoint: point,
          attachmentIds: files.map((f) => f.id),
        }),
      );
      message.success('已登记开票');
    } catch (e) {
      message.error(readBizError(e).message);
    } finally {
      setBusy(false);
    }
  };

  const revoke = () => {
    let reason = '';
    confirmDanger({
      title: '撤销已开票？',
      content: (
        <Input.TextArea
          autoFocus
          maxLength={200}
          placeholder="撤销原因，如发票抬头错"
          onChange={(e) => {
            reason = e.target.value;
          }}
        />
      ),
      okText: '撤销',
      onOk: async () => {
        if (!reason.trim()) {
          // lint-ui-ignore toast-validate: 确认框里的输入，确认框没有字段下报错的位置
          message.error('请填写撤销原因');
          throw new Error('reason');
        }
        try {
          onChanged(await poApi.revokeInvoice(po.id, reason.trim()));
          message.success('已撤销，回到待开票');
        } catch (e) {
          message.error(readBizError(e).message);
          throw e;
        }
      },
    });
  };

  return (
    <Card style={{ marginBottom: 16, padding: 20 }}>
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: 8,
          flexWrap: 'wrap',
          marginBottom: 12,
        }}
      >
        <b style={{ color: palette.ink, fontSize: 16 }}>开票</b>
        {done ? (
          <Pill tone="green">已开票 · {po.invoicedDate}</Pill>
        ) : (
          <Pill tone="orange">待开票</Pill>
        )}
        {po.invoiceOverdueDays ? (
          <Pill tone="red">开票逾期 {po.invoiceOverdueDays} 天</Pill>
        ) : null}
        <span style={{ color: palette.sub, fontSize: 13 }}>
          开票金额 {formatAmount(po.invoiceAmountEffective ?? 0, cur)} · 税点{' '}
          {Number(po.taxPoint)}% · 开票成本{' '}
          {formatAmount(po.invoiceCost ?? 0, cur)}
          {po.expectedInvoiceDate ? ` · 预计 ${po.expectedInvoiceDate}` : ''}
        </span>
        <span style={{ flex: 1 }} />
        {done && canEdit && po.status !== PO_STATUS.CANCELLED && (
          <Button size="small" danger onClick={revoke}>
            撤销已开票
          </Button>
        )}
      </div>
      {done ? (
        <ProofLinks files={po.invoiceFiles ?? []} />
      ) : canEdit && po.status !== PO_STATUS.CANCELLED ? (
        <div style={{ display: 'grid', gap: 12 }}>
          <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
            <DatePicker
              value={date}
              allowClear={false}
              disabledDate={(d) => d.isAfter(dayjs(), 'day')}
              onChange={(d) => d && setDate(d)}
              aria-label="实际开票日期"
            />
            <InputNumber<number>
              status={errs.status('amount')}
              min={0.01}
              precision={2}
              value={amount}
              prefix={cur}
              style={{ width: 200 }}
              onChange={setAmount}
              aria-label="开票金额"
            />
            {errs.error('amount')}
            <InputNumber<number>
              min={0}
              max={100}
              precision={2}
              value={point}
              suffix="%"
              style={{ width: 120 }}
              onChange={(v) => setPoint(v ?? 0)}
              aria-label="税点"
            />
          </div>
          <AttachmentWall
            ownerType="PO_INVOICE"
            value={files}
            onChange={setFiles}
            max={10}
            accept={ACCEPT_PROOF}
          />
          {errs.error('files')}
          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            <span style={{ fontSize: 12, color: palette.mute }}>
              按实际发票调整金额或税点时，合计与应付随之重算
            </span>
            <span style={{ flex: 1 }} />
            <Button loading={busy} onClick={register}>
              登记已开票
            </Button>
          </div>
        </div>
      ) : null}
    </Card>
  );
};

const ShipmentsCard: React.FC<{
  po: PurchaseOrder;
  canShip: boolean;
  onEdit: (shipmentId: number) => void;
  onVoid: (s: PoShipmentRef) => void;
}> = ({ po, canShip, onEdit, onVoid }) => {
  const { palette } = useAppTheme();
  const rows: FlowRow[] = [
    ...po.shipments.map((ref) => ({
      kind: 'ship' as const,
      key: `s${ref.id}`,
      ref,
    })),
    ...po.receipts.map((ref) => ({
      kind: 'receipt' as const,
      key: `r${ref.id}`,
      ref,
    })),
  ].sort((a, b) => {
    const da = a.kind === 'ship' ? a.ref.shipDate : a.ref.receivedDate;
    const db = b.kind === 'ship' ? b.ref.shipDate : b.ref.receivedDate;
    return (db ?? '').localeCompare(da ?? '') || b.key.localeCompare(a.key);
  });
  // 列宽按内容收窄，1366 宽下操作列不被挤出（合计 1016，复审 P18）
  // lint-ui-ignore detail-width: 发货与入库记录在 DocColumns 下方通栏（宽明细单据，1366 下表格可用约 980）
  const columns: TableColumnsType<FlowRow> = [
    {
      title: '单据',
      key: 'no',
      width: 150,
      render: (_, r) =>
        r.kind === 'ship' ? (
          <Link
            to={DOC_PATHS.shipment(r.ref.id)}
            className="zhul-link zhul-link-doc"
          >
            {r.ref.sdNo}
          </Link>
        ) : (
          <Link
            to={DOC_PATHS.receipt(r.ref.id)}
            className="zhul-link zhul-link-doc"
          >
            {r.ref.grNo}
          </Link>
        ),
    },
    {
      title: '类型',
      key: 'kind',
      width: 100,
      render: (_, r) =>
        // 发货、入库两类记录用属性色区分（D75）
        r.kind === 'ship' ? (
          <Pill tone={attrTone(0)}>{r.ref.sourceName}</Pill>
        ) : (
          <Pill tone={attrTone(1)}>采购入库</Pill>
        ),
    },
    {
      title: '快递 · 单号',
      key: 'tracking',
      width: 170,
      render: (_, r) =>
        r.kind === 'ship'
          ? trackingText(r.ref.carrier, r.ref.trackingNo)
          : // 迁移入库单没有对应的发货单，不写空的「对应」（OPS-014）
            sub(palette.mute, r.ref.sdNo ? `对应 ${r.ref.sdNo}` : '—'),
    },
    {
      title: '日期',
      key: 'date',
      width: 110,
      render: (_, r) =>
        (r.kind === 'ship' ? r.ref.shipDate : r.ref.receivedDate) ?? '—',
    },
    {
      title: '预计到货',
      key: 'eta',
      width: 120,
      render: (_, r) =>
        r.kind === 'ship' && r.ref.expectedArrivalDate ? (
          <div>
            {r.ref.expectedArrivalDate}
            {r.ref.status === 1 &&
              dayjs(r.ref.expectedArrivalDate).isBefore(dayjs(), 'day') && (
                <div>
                  <Pill tone="orange">超时未到</Pill>
                </div>
              )}
          </div>
        ) : (
          '—'
        ),
    },
    {
      title: '数量',
      align: 'right' as const,
      key: 'qty',
      width: 130,
      render: (_, r) =>
        r.kind === 'ship'
          ? `发货 ${r.ref.totalQuantity}`
          : // 没有型号明细的历史迁移单，入库单也没有数量，不写「合格 0」（OPS-014）
            po.migrated && po.items.length === 0
            ? '旧系统未记录型号'
            : `合格 ${r.ref.qualifiedQty}${r.ref.defectiveQty ? ` · 不良 ${r.ref.defectiveQty}` : ''}`,
    },
    {
      title: '状态',
      key: 'status',
      width: 100,
      render: (_, r) =>
        r.kind === 'ship' ? (
          <ShipStatusPill value={r.ref.status}>
            {r.ref.statusName}
          </ShipStatusPill>
        ) : (
          <ReceiptStatusPill value={r.ref.status}>
            {r.ref.statusName}
          </ReceiptStatusPill>
        ),
    },
    {
      title: '操作',
      key: 'actions',
      // 查看、修改放行内，作废收进「更多」（ui-redesign S6）
      width: rowActionsWidth(3),
      render: (_, r) => {
        const editable = r.kind === 'ship' && r.ref.status === 1 && canShip;
        return (
          <RowActions
            inline={[
              {
                key: 'view',
                label: '查看',
                icon: <Eye size={18} />,
                onClick: () =>
                  history.push(
                    r.kind === 'ship'
                      ? DOC_PATHS.shipment(r.ref.id)
                      : DOC_PATHS.receipt(r.ref.id),
                  ),
              },
              editable && {
                key: 'edit',
                label: '编辑',
                icon: <Pencil size={18} />,
                onClick: () => onEdit(r.ref.id),
              },
            ]}
            more={[
              editable && {
                key: 'void',
                label: '作废',
                icon: <Ban size={16} />,
                danger: true,
              },
            ]}
            onMore={() => r.kind === 'ship' && onVoid(r.ref)}
          />
        );
      },
    },
  ];
  return (
    <Card style={{ marginBottom: 16, padding: 20 }}>
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: 10,
          marginBottom: 12,
          flexWrap: 'wrap',
        }}
      >
        {/* 放在弹性行里会被压到最小宽度，不折行，免得图标单独占一行 */}
        <b style={{ color: palette.ink, fontSize: 16, whiteSpace: 'nowrap' }}>
          <Car size="1em" /> 发货与入库{' '}
          <HelpTip title="有发货后不能直接取消采购订单，少发、退货在到货差异里处理" />
        </b>
        <span style={{ flex: 1 }} />
      </div>
      <Table<FlowRow>
        rowKey="key"
        size="middle"
        columns={columns}
        dataSource={rows}
        pagination={false}
        scroll={{ x: tableScrollX(columns) }}
        locale={{
          emptyText: tableEmpty(
            // 历史迁移单不能在本系统登记发货，不提示「登记发货」（OPS-014）
            po.migrated
              ? '历史迁移单没有发货记录'
              : '供应商还没发货；发货后点右上角「登记发货」',
            undefined,
            true,
          ),
        }}
      />
    </Card>
  );
};

// ---------------------------------------------------------------- 合同

/** 这张采购订单的采购退货单（售后退回供应商、到货差异退货）；没有时不显示 */
const PurchaseReturnsCard: React.FC<{ poId: number }> = ({ poId }) => {
  const [list, setList] = useState<PurchaseReturn[]>([]);
  const [error, setError] = useState<string>();
  const [retry, setRetry] = useState(0);
  // retry 只用来触发重新取数
  useEffect(() => {
    let live = true;
    setError(undefined);
    purchaseReturnApi
      .ofOrder(poId)
      .then((v) => live && setList(v))
      .catch((e) => live && setError(readBizError(e).message));
    return () => {
      live = false;
    };
  }, [poId, retry]);
  // 取失败就地说明加重试，不当作「没有退货单」整块消失（UI-139 第 6 批复审 C6）
  if (error)
    return (
      <Card style={{ padding: 20, marginBottom: 16 }}>
        <SectionTitle>采购退货单</SectionTitle>
        <ErrorState
          compact
          message={`采购退货单没能加载：${error}`}
          onRetry={() => setRetry((n) => n + 1)}
        />
      </Card>
    );
  if (list.length === 0) return null;
  return (
    <RelatedDocsCard
      title="采购退货单"
      docs={list.map((p) => ({
        label: p.sourceTypeName.split(' · ').pop() ?? '',
        no: p.returnNo,
        href: SALES_PATHS.purchaseReturn(p.id),
        statusName: p.statusName,
        tone: PR_STATUS_TONE[p.status],
        extra: `${p.itemSummary ?? ''}`,
      }))}
    />
  );
};

const ContractCard: React.FC<{
  po: PurchaseOrder;
  draft: Draft;
  editable: boolean;
  fieldsEditable: boolean;
  contractDiff: number | null;
  onDraft: (patch: Partial<Draft>) => void;
  onChanged: (po: PurchaseOrder) => void;
}> = ({
  po,
  draft,
  editable,
  fieldsEditable,
  contractDiff,
  onDraft,
  onChanged,
}) => {
  const { palette } = useAppTheme();
  const { message } = App.useApp();
  const [uploading, setUploading] = useState(false);
  const open = (attId: number, name: string, inline: boolean) =>
    poApi
      .openAttachment(po.id, attId, name, inline)
      .catch((e) => message.error(readBizError(e).message));
  return (
    <Card style={{ padding: 20 }}>
      <div style={{ display: 'flex', alignItems: 'center', marginBottom: 12 }}>
        <b style={{ color: palette.ink, whiteSpace: 'nowrap' }}>
          <FileLock size="1em" /> 供应商合同
        </b>
        <span style={{ flex: 1 }} />
        <span style={{ fontSize: 12, color: palette.mute }}>选填</span>
      </div>
      <div style={{ display: 'grid' }}>
        {po.attachments.map((a, i) => (
          <div
            key={a.id}
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 8,
              padding: '8px 0',
              borderTop: i > 0 ? `1px solid ${palette.hairline}` : undefined,
            }}
          >
            <FileText size="1em" style={{ color: palette.mute }} />
            <span
              style={{
                color: palette.ink,
                minWidth: 0,
                overflow: 'hidden',
                textOverflow: 'ellipsis',
              }}
            >
              {a.fileName}
            </span>
            <span
              style={{
                fontSize: 12,
                color: palette.mute,
                whiteSpace: 'nowrap',
              }}
            >
              {(a.fileSize / 1024 / 1024).toFixed(1)} MB · {a.uploadedByName}
            </span>
            <span style={{ flex: 1 }} />
            <button
              type="button"
              className="zhul-link"
              onClick={() => open(a.id, a.fileName, true)}
            >
              预览
            </button>
            <button
              type="button"
              className="zhul-link"
              onClick={() => open(a.id, a.fileName, false)}
            >
              下载
            </button>
            {editable && (
              <Button
                type="text"
                size="small"
                icon={<Trash2 size="1em" />}
                aria-label={`删除 ${a.fileName}`}
                onClick={() =>
                  poApi
                    .removeAttachment(po.id, a.id)
                    .then(onChanged)
                    .catch((e) => message.error(readBizError(e).message))
                }
              />
            )}
          </div>
        ))}
        {editable && po.attachments.length < 10 && (
          <Upload
            accept=".pdf,.jpg,.jpeg,.png"
            showUploadList={false}
            beforeUpload={(file) => {
              if (file.size > 10 * 1024 * 1024) {
                message.error('单个文件不能超过 10MB');
                return Upload.LIST_IGNORE;
              }
              setUploading(true);
              poApi
                .upload(po.id, file)
                .then((p) => {
                  onChanged(p);
                  message.success('合同已上传');
                })
                .catch((e) => message.error(readBizError(e).message))
                .finally(() => setUploading(false));
              return false;
            }}
          >
            <Button icon={<UploadIcon size="1em" />} loading={uploading}>
              上传合同（PDF、JPG、PNG，单个 10MB 内）
            </Button>
          </Upload>
        )}
        <div
          style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}
        >
          <div>
            <div style={{ fontSize: 12, color: palette.sub, marginBottom: 6 }}>
              合同编号
            </div>
            {fieldsEditable ? (
              <Input
                value={draft.contractNo}
                maxLength={64}
                onChange={(e) => onDraft({ contractNo: e.target.value })}
                aria-label="合同编号"
              />
            ) : (
              <span style={{ color: palette.ink }}>{po.contractNo || '—'}</span>
            )}
          </div>
          <div>
            <div style={{ fontSize: 12, color: palette.sub, marginBottom: 6 }}>
              合同金额
            </div>
            {fieldsEditable ? (
              <InputNumber
                min={0}
                precision={2}
                value={draft.contractAmount}
                prefix={draft.currencyCode}
                style={{ width: '100%' }}
                onChange={(v) => onDraft({ contractAmount: v })}
                aria-label="合同金额"
              />
            ) : (
              <span style={{ color: palette.ink }}>
                {po.contractAmount == null
                  ? '—'
                  : formatAmount(po.contractAmount, po.currencyCode)}
              </span>
            )}
          </div>
        </div>
        {contractDiff ? (
          <Alert
            type="warning"
            showIcon
            title={`合同金额与采购订单合计相差 ${formatAmount(Math.abs(contractDiff), draft.currencyCode)}`}
          />
        ) : null}
        {!editable &&
          po.status !== PO_STATUS.CANCELLED &&
          po.attachments.length === 0 && (
            <span style={{ fontSize: 12, color: palette.mute }}>
              没有上传合同
            </span>
          )}
      </div>
    </Card>
  );
};

// ---------------------------------------------------------------- 弹窗

export const ConfirmModal: React.FC<{
  open: boolean;
  po: PurchaseOrder;
  total: string;
  missing: number;
  /** 单价为 0 的型号（样品、赠送），确认前提示 */
  zeroModels: string[];
  /** 预计发货日期默认值：页面上已填的（可能还没保存），没填时用已保存的（audit UI-100） */
  defaultShipDate?: string | null;
  onClose: () => void;
  onConfirm: (date: Dayjs, shipDate: Dayjs) => Promise<void>;
}> = ({
  open,
  po,
  total,
  missing,
  zeroModels,
  defaultShipDate,
  onClose,
  onConfirm,
}) => {
  const { palette } = useAppTheme();
  const [date, setDate] = useState<Dayjs | null>(dayjs());
  const [shipDate, setShipDate] = useState<Dayjs | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (open) {
      setDate(dayjs());
      setShipDate(defaultShipDate ? dayjs(defaultShipDate) : null);
    }
  }, [open, defaultShipDate]);
  const shipBad = !!date && !!shipDate && shipDate.isBefore(date, 'day');
  return (
    <Modal
      open={open}
      title={`确认向「${po.supplierName}」下单`}
      width={520}
      onCancel={onClose}
      okText="下单"
      okButtonProps={{
        disabled: !date || !shipDate || shipBad || missing > 0,
        loading: busy,
      }}
      onOk={async () => {
        if (!date || !shipDate) return;
        setBusy(true);
        try {
          await onConfirm(date, shipDate);
        } finally {
          setBusy(false);
        }
      }}
    >
      <div style={{ display: 'grid', gap: 12 }}>
        {missing > 0 && (
          <Alert type="warning" showIcon title={`还有 ${missing} 行没填单价`} />
        )}
        {zeroModels.length > 0 && (
          <Alert
            type="warning"
            showIcon
            title={`有 ${zeroModels.length} 行单价为 0：${zeroModels.join('、')}`}
          />
        )}
        <div style={{ color: palette.sub }}>
          {po.items.length} 个型号，合计{' '}
          <b style={{ color: palette.ink }}>{total}</b>
        </div>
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
        <div style={{ fontSize: 12, color: palette.mute }}>
          确认后分配采购订单编号；全部数量都在已下单采购订单上的订单型号会自动变为「已下单」。下单后仍可改价格、数量、合同与预计发货日期，修改会记录在操作日志里；已过预计发货日期还没发完的会在列表里标出来。
        </div>
      </div>
    </Modal>
  );
};

const METHOD_NAMES: Record<number, string> = {
  1: '公司对公',
  2: '员工垫付',
  3: '私对私',
};

/** 选「会退款」后这笔付款怎么处理；选「不退款」时都不动 */
const settleText = (s: CancelSettlement, refund?: boolean) => {
  if (refund === false) {
    return s.method === 2
      ? `不动，仍在 ${s.advanceUser} 的待报销里`
      : '不动，已付转为欠款';
  }
  if (s.action === 1) return '作废这笔垫付，不再报销';
  if (s.action === 2)
    return `以 ${s.advanceUser} 名义登记已收到退款 ${formatAmount(-s.amount, s.currencyCode)}，下次报销扣回`;
  return '应付单标「待退款」，财务到账后登记退款';
};

export const CancelModal: React.FC<{
  open: boolean;
  poId: number;
  onClose: () => void;
  onConfirm: (reason: string, refund?: boolean) => Promise<void>;
}> = ({ open, poId, onClose, onConfirm }) => {
  const { palette } = useAppTheme();
  const [reason, setReason] = useState('');
  const [refund, setRefund] = useState<boolean>();
  const [payments, setPayments] = useState<CancelSettlement[]>();
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!open) return;
    setReason('');
    setRefund(undefined);
    setPayments(undefined);
    poApi
      .cancelPreview(poId)
      .then(setPayments)
      .catch(() => setPayments([]));
  }, [open, poId]);
  const paid = (payments?.length ?? 0) > 0;
  const voided = (payments ?? []).filter((p) => p.action === 1);
  return (
    <Modal
      open={open}
      title="取消采购订单"
      width={paid ? 640 : 480}
      onCancel={onClose}
      okText="取消订单"
      okButtonProps={{
        danger: true,
        disabled:
          !reason.trim() ||
          payments === undefined ||
          (paid && refund === undefined),
        loading: busy,
      }}
      cancelText="再想想"
      onOk={async () => {
        setBusy(true);
        try {
          await onConfirm(reason.trim(), paid ? refund : undefined);
        } finally {
          setBusy(false);
        }
      }}
    >
      <div style={{ display: 'grid', gap: 14 }}>
        <Input.TextArea
          value={reason}
          maxLength={200}
          placeholder="如供应商缺货、价格谈不拢"
          onChange={(e) => setReason(e.target.value)}
          aria-label="取消原因"
        />
        {paid && (
          <>
            <Radio.Group
              value={refund}
              onChange={(e) => setRefund(e.target.value)}
              aria-label="店铺 / 供应商是否退款"
              style={{
                display: 'grid',
                gridTemplateColumns: '1fr 1fr',
                gap: 10,
                width: '100%',
              }}
            >
              {[
                {
                  value: true,
                  title: '会退款',
                  desc: '钱原路退回付款人，系统按付款方式自动收尾',
                },
                {
                  value: false,
                  title: '不退款',
                  desc: '已付转为欠款，以后付给同一收款方时抵扣',
                },
              ].map((o) => (
                <Radio
                  key={o.title}
                  value={o.value}
                  style={{
                    margin: 0,
                    padding: '10px 12px',
                    borderRadius: 10,
                    alignItems: 'flex-start',
                    ...choiceCard(palette, refund === o.value, {
                      bg: 'transparent',
                    }),
                  }}
                >
                  <div style={{ fontWeight: 600, color: palette.ink }}>
                    {o.title}
                  </div>
                  <div style={{ fontSize: 12, color: palette.sub }}>
                    {o.desc}
                  </div>
                </Radio>
              ))}
            </Radio.Group>
            <div style={{ display: 'grid', gap: 8 }}>
              {payments?.map((p) => (
                <div
                  key={p.paymentId}
                  style={{
                    display: 'grid',
                    gridTemplateColumns: '200px 100px 1fr',
                    gap: 12,
                    alignItems: 'center',
                    padding: '10px 12px',
                    borderRadius: 10,
                    border: `1px solid ${palette.hairline}`,
                  }}
                >
                  <div>
                    <Space size={6}>
                      <span style={{ fontWeight: 600 }}>{p.paymentNo}</span>
                      <Pill tone={p.method === 2 ? 'orange' : 'gray'}>
                        {METHOD_NAMES[p.method]}
                      </Pill>
                    </Space>
                    {p.method === 2 && (
                      <div style={{ fontSize: 12, color: palette.mute }}>
                        {p.advanceUser} ·{' '}
                        {p.reimburseStatus === 2 ? '已进报销单' : '待报销'}
                      </div>
                    )}
                  </div>
                  <div style={{ fontWeight: 600 }}>
                    {formatAmount(p.amount, p.currencyCode)}
                  </div>
                  <div
                    style={{
                      fontSize: 12,
                      color: refund === undefined ? palette.mute : palette.ink,
                    }}
                  >
                    {refund === undefined
                      ? '选择是否退款后显示处理方式'
                      : settleText(p, refund)}
                  </div>
                </div>
              ))}
            </div>
            {refund === true && voided.length > 0 && (
              <Alert
                type="warning"
                showIcon
                title={`作废后 ${[...new Set(voided.map((v) => v.advanceUser))].join('、')} 不再报销这 ${voided.map((v) => formatAmount(v.amount, v.currencyCode)).join(' + ')}，请确认店铺会原路退回。`}
              />
            )}
          </>
        )}
        {!paid && payments !== undefined && (
          <div style={{ fontSize: 12, color: palette.mute }}>
            取消后各型号数量回到需求池，订单型号的进度随之回到「待采购」。
          </div>
        )}
      </div>
    </Modal>
  );
};

const MoveModal: React.FC<{
  open: boolean;
  count: number;
  onClose: () => void;
  onConfirm: (cp: CounterpartyValue) => Promise<void>;
}> = ({ open, count, onClose, onConfirm }) => {
  const { palette } = useAppTheme();
  const [value, setValue] = useState<CounterpartyValue>({});
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (open) setValue({});
  }, [open]);
  return (
    <Modal
      open={open}
      title="改到其他供应商"
      width={560}
      onCancel={onClose}
      okText="改过去"
      okButtonProps={{ disabled: !counterpartyReady(value), loading: busy }}
      onOk={async () => {
        setBusy(true);
        try {
          await onConfirm(
            value.supplierId
              ? { supplierId: value.supplierId }
              : { channel: value.channel, shopName: value.shopName?.trim() },
          );
        } finally {
          setBusy(false);
        }
      }}
    >
      <div style={{ display: 'grid', gap: 12 }}>
        <div style={{ color: palette.sub }}>已选 {count} 个型号</div>
        <CounterpartyPicker value={value} onChange={setValue} />
        <div style={{ fontSize: 12, color: palette.mute }}>
          这些型号会移出当前草稿，追加到你对新采购对象的草稿采购订单（没有时新建），已填的单价保留；当前草稿没有型号时自动删除。
        </div>
      </div>
    </Modal>
  );
};

export default PurchaseOrderDetail;
