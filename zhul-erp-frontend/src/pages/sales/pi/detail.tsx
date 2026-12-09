import {
  history,
  Link,
  useAccess,
  useParams,
  useSearchParams,
} from '@umijs/max';
import type { TableColumnsType } from 'antd';
import {
  Alert,
  App,
  Button,
  Checkbox,
  DatePicker,
  Dropdown,
  Input,
  InputNumber,
  Modal,
  Segmented,
  Select,
  Skeleton,
  Table,
  Tooltip,
} from 'antd';
import dayjs from 'dayjs';
import {
  Ban,
  Calculator,
  ChevronDown,
  CircleX,
  Download,
  Ellipsis,
  Eye,
  EyeOff,
  FileCheck,
  FileText,
  GitBranch,
  Inbox,
  Landmark,
  Lock,
  Paperclip,
  Pencil,
  Plus,
  Redo2,
  Send,
  Store,
  Trash2,
  TriangleAlert,
  Undo2,
  Upload,
} from 'lucide-react';
import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import BankAccountLabel from '@/components/BankAccountLabel';
import {
  DescriptionInputs,
  MissingEnglishBanner,
  needsEnglish,
  useDescriptionTranslation,
} from '@/components/BilingualDescription';
import { CellAlert } from '@/components/CellAlert';
import { useConfirmDanger } from '@/components/ConfirmDanger';
import {
  DictTextInput,
  IncotermInput,
  PreviewPages,
} from '@/components/DocFields';
import DocModelCell, {
  docModelColumn,
} from '@/components/DocFields/DocModelCell';
import { DocColumns } from '@/components/DocFields/DocPage';
import { ItemRemarkText } from '@/components/DocFields/ItemRemark';
import SourceNos, { hasSourceNo } from '@/components/DocFields/SourceNos';
import {
  DocFilesCard,
  type DocNotes,
  INTERNAL_REMARK,
  PRINTED_REMARK_LABEL,
} from '@/components/DocFiles';
import {
  CardTitle,
  HelpTip,
  moreMenuItems,
  PageHeader,
  Panel,
  STICKY_TABLE,
  STUCK_HEADER_BOTTOM,
} from '@/components/ListLayout';
import { usePageTitle, useTabDirty } from '@/components/PageTabs/hooks';
import { ReasonButton } from '@/components/ReasonButton';
import { rowAlert } from '@/components/RowAlert';
import { type DiffRow, VersionPanel } from '@/components/VersionPanel';
import { useQuoteDicts, useWide } from '@/pages/inquiry/shared/components';
import { useFilePreview } from '@/pages/inquiry/shared/FilePreview';
import { ErrorHint } from '@/pages/product/components/EmptyHint';
import type { LineResult } from '@/pages/quotation/calc';
import { formatMargin } from '@/pages/quotation/calc';
import { LostReasonModal } from '@/pages/quotation/dialogs';
import { useAppTheme } from '@/theme/AppTheme';
import { useProfitColor } from '@/theme/delta';
import { useBusinessUnits } from '@/utils/businessUnit';
import {
  DICT_PI_DELIVERY_TIME,
  DICT_PI_PAYMENT_TERM,
  DICT_PORT_OF_SHIPMENT,
  DICT_WARRANTY,
} from '@/utils/dict';
import {
  formatAmount,
  formatDateTime,
  formatMoney,
  formatRate,
} from '@/utils/format';
import { coversUnit } from '@/utils/fundAccount';
import { tableScrollX } from '@/utils/tableScroll';
import { useBusy } from '@/utils/useBusy';
import {
  Card,
  CHANNEL,
  ChainCard,
  DISCOUNT,
  KIND,
  PATHS,
  PartyAddress,
  PI_STATUS,
  Pill,
  PiStatusPill,
  partyAddress,
  RECEIPT_STATUS,
  ReceiptStatusPill,
  SlipStatusPill,
} from '../components';
import { ConvertOrderModal } from '../orders/dialogs';
import {
  FEE_COLLECTION,
  FEE_NORMAL,
  type Party,
  type Pi,
  type PiItem,
  type PiVersion,
  type PreviewResult,
  piApi,
  piReceiptOwner,
  readBizError,
  type SavePi,
} from '../service';
import BargainDrawer from './BargainDrawer';
import CreditInfo from './CreditInfo';
import { calcPiLine, calcPiTotals } from './calc';
import {
  AddItemsModal,
  ConfirmReceiptModal,
  ExportModal,
  PartyModal,
  ReasonModal,
  SentPromptModal,
  SlipModal,
  useBankOptions,
} from './dialogs';
import { ClaimReceiptModal, PlatformReceiptModal } from './receiptDialogs';

const PREVIEW_KEY = 'zhul_pi_preview';
const num: React.CSSProperties = { fontVariantNumeric: 'tabular-nums' };

interface Draft {
  buyer: Party | null;
  consignee: Party | null;
  saveBuyerToCustomer: boolean;
  saveConsigneeToCustomer: boolean;
  deliveryTime: string;
  paymentTerm: string;
  incoterm: string;
  incotermPlace: string;
  portOfShipment: string;
  validUntil?: string;
  remark: string;
  bankAccountId: number | null;
  discountType: number;
  discountValue: number | null;
  items: SavePi['items'];
  fees: {
    key: number;
    feeName: string;
    amount: number | null;
    remark: string;
    /** 1-普通费用、2-代收款 */
    feeType: number;
  }[];
  /** 抵扣客户余额 */
  creditAmount: number | null;
}

let feeSeq = 0;

const toDraft = (v: PiVersion): Draft => ({
  buyer: v.buyer ?? null,
  consignee: v.consignee ?? null,
  saveBuyerToCustomer: false,
  saveConsigneeToCustomer: false,
  deliveryTime: v.deliveryTime ?? '',
  paymentTerm: v.paymentTerm ?? '',
  incoterm: v.incoterm ?? '',
  incotermPlace: v.incotermPlace ?? '',
  portOfShipment: v.portOfShipment ?? '',
  validUntil: v.validUntil,
  remark: v.remark ?? '',
  bankAccountId: v.bankAccount?.id ?? null,
  discountType: v.discountType ?? DISCOUNT.NONE,
  discountValue: v.discountType ? v.discountValue : null,
  items: v.items.map((i) => ({
    id: i.id,
    description: i.description ?? '',
    descriptionEn: i.descriptionEn ?? '',
    leadTime: i.leadTime,
    warranty: i.warranty,
    quantity: i.quantity,
    unitPrice: i.unitPrice,
    hsCode: i.hsCode ?? '',
    originCountry: i.originCountry ?? '',
    remark: i.remark ?? '',
  })),
  fees: v.fees.map((f) => ({
    key: ++feeSeq,
    feeName: f.feeName,
    amount: f.amount,
    remark: f.remark ?? '',
    feeType: f.feeType ?? FEE_NORMAL,
  })),
  creditAmount: v.creditAmount ? v.creditAmount : null,
});

const toSave = (d: Draft): SavePi => ({
  buyer: d.buyer,
  consignee: d.consignee,
  saveBuyerToCustomer: d.saveBuyerToCustomer,
  saveConsigneeToCustomer: d.saveConsigneeToCustomer,
  deliveryTime: d.deliveryTime,
  paymentTerm: d.paymentTerm,
  incoterm: d.incoterm,
  incotermPlace: d.incotermPlace,
  portOfShipment: d.portOfShipment,
  validUntil: d.validUntil,
  remark: d.remark,
  bankAccountId: d.bankAccountId,
  discountType: d.discountType,
  discountValue: d.discountType === DISCOUNT.NONE ? 0 : d.discountValue,
  items: d.items,
  fees: d.fees
    .filter((f) => f.feeName.trim())
    .map((f) => ({
      feeName: f.feeName.trim(),
      amount: f.amount ?? 0,
      remark: f.remark.trim(),
      feeType: f.feeType,
    })),
  creditAmount: d.creditAmount ?? 0,
});

const readPref = () => {
  try {
    return window.localStorage.getItem(PREVIEW_KEY) !== 'off';
  } catch {
    return true;
  }
};

const savePref = (open: boolean) => {
  try {
    window.localStorage.setItem(PREVIEW_KEY, open ? 'on' : 'off');
  } catch {
    // 无痕模式等拿不到本地存储时只是不记住
  }
};

// ---------------------------------------------------------------- 版本对比

const diffVersions = (
  base: PiVersion,
  next: PiVersion,
  cur: string,
): DiffRow[] => {
  const rows: DiffRow[] = [];
  const baseItems = new Map(base.items.map((i) => [i.quotationItemId, i]));
  const nextItems = new Map(next.items.map((i) => [i.quotationItemId, i]));
  next.items.forEach((i, idx) => {
    const b = baseItems.get(i.quotationItemId);
    const tag = `第 ${idx + 1} 行 ${i.model}`;
    if (!b) {
      rows.push({
        kind: '新增',
        label: tag,
        before: '—',
        after: `${i.quantity} × ${formatAmount(i.unitPrice, cur)}`,
      });
      return;
    }
    if (b.model !== i.model)
      rows.push({
        kind: '修改',
        label: `${tag} 型号`,
        before: b.model,
        after: i.model,
      });
    if (b.quantity !== i.quantity)
      rows.push({
        kind: '修改',
        label: `${tag} 数量`,
        before: String(b.quantity),
        after: String(i.quantity),
      });
    if (b.unitPrice !== i.unitPrice) {
      rows.push({
        kind: '修改',
        label: `${tag} 单价`,
        before: formatAmount(b.unitPrice, cur),
        after: formatAmount(i.unitPrice, cur),
      });
    }
  });
  for (const b of base.items) {
    if (!nextItems.has(b.quotationItemId)) {
      rows.push({
        kind: '删除',
        label: b.model,
        before: `${b.quantity} × ${formatAmount(b.unitPrice, cur)}`,
        after: '—',
      });
    }
  }
  const baseFees = new Map(base.fees.map((f) => [f.feeName, f.amount]));
  const nextFees = new Map(next.fees.map((f) => [f.feeName, f.amount]));
  for (const [name, amount] of nextFees) {
    const b = baseFees.get(name);
    if (b === undefined)
      rows.push({
        kind: '新增',
        label: name,
        before: '—',
        after: formatAmount(amount, cur),
      });
    else if (b !== amount)
      rows.push({
        kind: '修改',
        label: name,
        before: formatAmount(b, cur),
        after: formatAmount(amount, cur),
      });
  }
  for (const [name, amount] of baseFees) {
    if (!nextFees.has(name))
      rows.push({
        kind: '删除',
        label: name,
        before: formatAmount(amount, cur),
        after: '—',
      });
  }
  if (base.discountAmount !== next.discountAmount) {
    rows.push({
      kind: '修改',
      label: '整单折扣',
      before: base.discountAmount
        ? formatAmount(-base.discountAmount, cur)
        : '—',
      after: next.discountAmount
        ? formatAmount(-next.discountAmount, cur)
        : '—',
    });
  }
  for (const [key, text] of [
    ['buyer', '买方'],
    ['consignee', '收货人'],
  ] as const) {
    const b = base[key]?.name ?? '—';
    const n = next[key]?.name ?? '—';
    if (
      b !== n ||
      partyAddress(base[key] ?? undefined) !==
        partyAddress(next[key] ?? undefined)
    ) {
      rows.push({ kind: '修改', label: text, before: b, after: n });
    }
  }
  for (const [key, text] of [
    ['deliveryTime', '交期'],
    ['paymentTerm', '付款条件'],
    ['portOfShipment', '起运港'],
    ['validUntil', '有效期至'],
    ['remark', PRINTED_REMARK_LABEL],
  ] as const) {
    if ((base[key] ?? '') !== (next[key] ?? ''))
      rows.push({
        kind: '修改',
        label: text,
        before: base[key] || '—',
        after: next[key] || '—',
      });
  }
  return rows;
};

// ---------------------------------------------------------------- 页面

const PiDetail: React.FC = () => {
  const { id: idParam } = useParams<{ id: string }>();
  const id = Number(idParam);
  const [search, setSearch] = useSearchParams();
  const viewVersion = search.get('version')
    ? Number(search.get('version'))
    : undefined;
  const { message, modal } = App.useApp();
  const confirmDanger = useConfirmDanger();
  const { palette } = useAppTheme();
  const profitOf = useProfitColor();
  const access = useAccess();
  const wide = useWide();
  const filePreview = useFilePreview();
  const { leadTimeOptions } = useQuoteDicts();
  const [pi, setPi] = useState<Pi>();
  /** 内部备注与附件：单独存，改它们不重取详情、不冲掉正在编辑的版本 */
  const [notes, setNotes] = useState<DocNotes>();
  usePageTitle(pi ? `形式发票 ${pi.piNo}` : undefined, pi?.piNo);
  const [convertOpen, setConvertOpen] = useState(false);
  /** 刚由「生成英文描述」填入英文的行 */
  const [generated, setGenerated] = useState<Set<number>>(new Set());
  const translation = useDescriptionTranslation();
  const [draft, setDraft] = useState<Draft>();
  const [saved, setSaved] = useState('');
  const [error, setError] = useState<string>();
  const [saving, setSaving] = useState(false);
  const [base, setBase] = useState<PiVersion>();
  const [previewOpen, setPreviewOpen] = useState(readPref);
  const [preview, setPreview] = useState<
    PreviewResult & { loading?: boolean; error?: string }
  >({});
  const [exportOpen, setExportOpen] = useState(false);
  const [sentPrompt, setSentPrompt] = useState<number>();
  const [partyType, setPartyType] = useState<1 | 3>();
  const [slipOpen, setSlipOpen] = useState(false);
  const [receiptOpen, setReceiptOpen] = useState(false);
  const [platformOpen, setPlatformOpen] = useState(false);
  const [claimOpen, setClaimOpen] = useState(false);
  const [voidReceipt, setVoidReceipt] = useState<number>();
  const [addOpen, setAddOpen] = useState(false);
  const [closeOpen, setCloseOpen] = useState(false);
  const [bargainOpen, setBargainOpen] = useState(false);
  const [markLost, setMarkLost] = useState(true);
  const [reopenOpen, setReopenOpen] = useState(false);
  const [reopening, runReopen] = useBusy();
  const [reopenUntil, setReopenUntil] = useState<string>();
  const previewAbort = useRef<AbortController | undefined>(undefined);

  const apply = useCallback((res: Pi) => {
    setPi(res);
    setNotes({
      remark: res.internalRemark ?? '',
      files: res.files ?? [],
      editable: !!res.docEditable,
    });
    const d = toDraft(res.version);
    setDraft(d);
    setSaved(JSON.stringify(toSave(d)));
  }, []);

  const load = useCallback(async () => {
    setError(undefined);
    try {
      apply(await piApi.detail(id, viewVersion));
    } catch (e) {
      setError(readBizError(e).message);
    }
  }, [id, viewVersion, apply]);

  useEffect(() => {
    load();
  }, [load]);

  // 对比的基准：修改中的版本对比当前有效版本；查看历史版本时对比它之前最近的已发送版本
  /** 收款弹窗的操作对象（保持引用稳定，弹窗按它重置表单） */
  const receiptOwner = useMemo(
    () => (pi ? piReceiptOwner(pi) : undefined),
    [pi],
  );
  const baseNo = useMemo(() => {
    if (!pi) return undefined;
    const v = pi.version.versionNo;
    const sent = pi.versions
      .filter((x) => x.status === 2 && x.versionNo < v)
      .map((x) => x.versionNo);
    return sent.length ? Math.max(...sent) : undefined;
  }, [pi]);

  useEffect(() => {
    if (!pi || !baseNo) {
      setBase(undefined);
      return;
    }
    piApi
      .detail(pi.id, baseNo)
      .then((r) => setBase(r.version))
      .catch(() => setBase(undefined));
  }, [pi, baseNo]);

  const editable = !!pi?.editable;
  const payload = useMemo(
    () => (draft ? JSON.stringify(toSave(draft)) : ''),
    [draft],
  );
  const dirty = editable && payload !== saved;
  const cur = pi?.currencyCode ?? 'USD';
  const rate = pi?.exchangeRate ?? 1;
  const [bu] = useBusinessUnits();
  // 只能选适用本事业部、填了收款信息的账户（spec system/bank-account、openspec fund-accounts）
  const allBanks = useBankOptions(pi?.currencyCode, { pi: true });
  const banks = bu.enabled
    ? allBanks.filter((b) => coversUnit(b, pi?.businessUnitId))
    : allBanks;

  useEffect(() => {
    if (!dirty) return undefined;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);
  useTabDirty(dirty);

  const itemById = useMemo(
    () => new Map(pi?.version.items.map((i) => [i.id, i]) ?? []),
    [pi],
  );

  const results = useMemo(() => {
    const map = new Map<number, LineResult>();
    for (const d of draft?.items ?? []) {
      map.set(
        d.id,
        calcPiLine(
          {
            costPrice: itemById.get(d.id)?.costPrice,
            quantity: d.quantity,
            unitPrice: d.unitPrice,
          },
          rate,
        ),
      );
    }
    return map;
  }, [draft, itemById, rate]);

  const totals = useMemo(
    () =>
      calcPiTotals(
        (draft?.items ?? []).map((d) => ({
          line: {
            costPrice: itemById.get(d.id)?.costPrice,
            quantity: d.quantity,
            unitPrice: d.unitPrice,
          },
          result: results.get(d.id) as LineResult,
        })),
        (draft?.fees ?? []).map((f) => f.amount ?? 0),
        draft?.discountType ?? 0,
        draft?.discountValue,
        rate,
      ),
    [draft, itemById, results, rate],
  );

  // 实时预览：停止输入 1 秒后请求，新请求发出时取消上一个
  useEffect(() => {
    if (
      !pi ||
      !draft ||
      !editable ||
      !previewOpen ||
      totals.discountError ||
      !draft.buyer
    )
      return undefined;
    const t = window.setTimeout(async () => {
      previewAbort.current?.abort();
      const ctrl = new AbortController();
      previewAbort.current = ctrl;
      setPreview((p) => ({ ...p, loading: true }));
      try {
        const res = await piApi.preview(pi.id, toSave(draft), ctrl.signal);
        if (ctrl.signal.aborted || res.superseded) return;
        setPreview({ ...res, loading: false });
      } catch (e) {
        if (ctrl.signal.aborted) return;
        setPreview((p) => ({
          ...p,
          loading: false,
          error: readBizError(e).message,
        }));
      }
    }, 1000);
    return () => window.clearTimeout(t);
  }, [payload, previewOpen, pi?.id, editable]);

  const updateItem = (
    itemId: number,
    patch: Partial<SavePi['items'][number]>,
  ) =>
    setDraft((d) =>
      d
        ? {
            ...d,
            items: d.items.map((i) =>
              i.id === itemId ? { ...i, ...patch } : i,
            ),
          }
        : d,
    );

  const firstError = () => {
    if (!draft?.buyer?.name) return '请填写买方';
    for (const d of draft.items) {
      const model = itemById.get(d.id)?.model ?? '';
      if (!d.quantity || d.quantity < 1) return `${model}：数量需要是正整数`;
      if (!d.unitPrice || d.unitPrice <= 0) return `${model}：单价需要大于 0`;
    }
    return totals.discountError;
  };

  const save = async (): Promise<Pi | undefined> => {
    if (!pi || !draft) return undefined;
    const err = firstError();
    if (err) {
      message.error(err);
      return undefined;
    }
    setSaving(true);
    try {
      const res = await piApi.save(pi.id, toSave(draft));
      apply(res);
      return res;
    } catch (e) {
      message.error(readBizError(e).message);
      return undefined;
    } finally {
      setSaving(false);
    }
  };

  const ensureSaved = async () => (dirty ? save() : pi);

  const act = async (fn: () => Promise<Pi>, done: string) => {
    try {
      apply(await fn());
      message.success(done);
    } catch (e) {
      message.error(readBizError(e).message);
    }
  };

  const markSent = async (channel: number) => {
    const current = await ensureSaved();
    if (!current) return;
    try {
      const res = await piApi.markSent(current.id, channel);
      apply(res);
      setSentPrompt(undefined);
      message.success(
        current.status === PI_STATUS.CONVERTED && current.editable
          ? `已发送，订单 ${res.order?.soNo ?? ''} 已按 Rev.${res.currentVersionNo} 同步`
          : current.editable
            ? `已发送，Rev.${res.currentVersionNo} 为当前有效版本`
            : '已记一次发送',
      );
    } catch (e) {
      const text = readBizError(e).message;
      if (current.status === PI_STATUS.CONVERTED && current.editable) {
        // 修改订单被挡住（型号已下单、已出库）：列出原因，订单不变
        modal.error({
          title: '订单里有型号不能这样改',
          content: (
            <div style={{ display: 'grid', gap: 8 }}>
              <span style={{ color: palette.sub }}>
                Rev.{current.editingVersionNo} 还没有发送，订单不变
              </span>
              {text.split('；').map((t) => (
                <span key={t}>{t}</span>
              ))}
            </div>
          ),
          okText: '回去修改',
        });
      } else {
        message.error(text);
      }
    }
  };

  const showVersion = (v?: number) => {
    const next = new URLSearchParams(search);
    if (v) next.set('version', String(v));
    else next.delete('version');
    setSearch(next);
  };

  if (error) return <ErrorHint page message={error} onRetry={load} />;
  if (!pi || !draft) return <Skeleton active paragraph={{ rows: 12 }} />;

  const v = pi.version;
  const revising = editable && pi.currentVersionNo > 0;
  /** 已转订单的 PI 出了新版本：修改订单，发送后订单同步（openspec sales-order-edit-before-payment） */
  const orderEdit = editable && pi.status === PI_STATUS.CONVERTED;
  /** 收款操作返回的是默认版本；查看历史版本时按当前查看的版本重新加载，避免页面内容与「正在查看 Rev.n」不一致 */
  const applyReceipt = (res: Pi) => (viewVersion ? load() : apply(res));
  const hasCost = v.items.some((i) => i.costPrice != null);

  /** 议价测算确认：编辑中直接带入折扣；已发送则出新版本（已有修改中版本时改它）并保存折扣，都不自动发送 */
  const applyBargain = async (
    disc: { discountType: number; discountValue: number },
    rateDiffers: boolean,
  ) => {
    const run = async () => {
      try {
        if (editable) {
          setDraft((d) => (d ? { ...d, ...disc } : d));
          setBargainOpen(false);
          // lint-ui-ignore filler-maybe: 只改了草稿，提醒还要保存
          message.success('已带入整单折扣，保存后生效');
          return;
        }
        const base = pi.editingVersionNo
          ? await piApi.detail(pi.id)
          : await piApi.revise(pi.id);
        const res = await piApi.save(pi.id, {
          ...toSave(toDraft(base.version)),
          ...disc,
        });
        showVersion();
        apply(res);
        setBargainOpen(false);
        message.success(
          `已生成 Rev.${res.version.versionNo}，检查后点「发送」`,
        );
      } catch (e) {
        message.error(readBizError(e).message);
      }
    };
    if (rateDiffers) {
      modal.confirm({
        title: '测算汇率与 PI 不同',
        content: `PI 仍按 ${formatRate(pi.exchangeRate)} 计算，生成后毛利以 PI 为准。`,
        okText: '继续生成',
        onOk: run,
      });
    } else {
      await run();
    }
  };
  const historical =
    !!viewVersion &&
    viewVersion !== (pi.editingVersionNo ?? pi.currentVersionNo);
  const compact = editable && previewOpen && wide;
  const canConvert =
    pi.status === PI_STATUS.SENT && !pi.editingVersionNo && !historical;

  // ---------------------------------------------------------------- 操作

  const sentMenu = {
    items: [
      { key: String(CHANNEL.PDF), label: '发送了 PDF' },
      { key: String(CHANNEL.IMAGE), label: '发送了图片' },
      { key: String(CHANNEL.EXCEL), label: '发送了 Excel' },
    ],
    onClick: ({ key }: { key: string }) => markSent(Number(key)),
  };

  const convert = () => setConvertOpen(true);

  const receiptCount = pi.receipts.filter(
    (r) =>
      r.kind === KIND.RECEIPT && r.paymentMethod !== 'CREDIT' && r.status === 1,
  ).length;
  const voidPi = () =>
    confirmDanger({
      title: '作废这张 PI？',
      content: '作废后不能恢复，水单记录保留。',
      okText: '作废',
      onOk: () => act(() => piApi.voidPi(pi.id), 'PI 已作废'),
    });

  const removeDraft = () =>
    confirmDanger({
      title: '删除这张草稿 PI？',
      content: '删除后不能恢复，报价单里的型号可以重新开 PI。',
      onOk: async () => {
        try {
          await piApi.remove(pi.id);
          message.success('草稿已删除');
          history.push(PATHS.piList);
        } catch (e) {
          message.error(readBizError(e).message);
        }
      },
    });

  // 预览开关收进「更多」（UI-139 C8：页头只留一个主按钮 + 1–2 个文字按钮）
  const previewItem = wide
    ? [
        {
          key: 'preview',
          label: previewOpen ? '收起预览' : '显示预览',
          icon: previewOpen ? <EyeOff size={16} /> : <Eye size={16} />,
          onClick: () => {
            setPreviewOpen(!previewOpen);
            savePref(!previewOpen);
          },
        },
      ]
    : [];

  // 页头操作（照销售订单详情 B1）：每个页头一个主按钮；常用的次要操作为文字按钮；删除、放弃、作废、关闭收进「更多」
  const textBtn = (
    label: React.ReactNode,
    icon: React.ReactNode,
    onClick: () => void,
    extra?: React.ComponentProps<typeof Button>,
  ) => (
    <Button
      type="text"
      icon={icon}
      style={{ color: palette.link }}
      onClick={onClick}
      {...extra}
    >
      {label}
    </Button>
  );
  const moreMenu = (
    items: {
      key: string;
      label: string;
      icon: React.ReactNode;
      danger?: boolean;
      /** 有权限但被业务条件挡住：置灰，原因写在名称下一行（UI-139 第 6 批 C8） */
      disabledReason?: string;
      onClick: () => void;
    }[],
  ) =>
    items.length > 0 && (
      <Dropdown
        trigger={['click']}
        placement="bottomRight"
        menu={{
          items: moreMenuItems(items.map(({ onClick: _, ...it }) => it)),
          onClick: ({ key }) => items.find((x) => x.key === key)?.onClick(),
        }}
      >
        <Button
          type="text"
          shape="circle"
          icon={<Ellipsis size={18} />}
          aria-label="更多操作"
        />
      </Dropdown>
    );
  const bargainBtn =
    hasCost &&
    textBtn('议价测算', <Calculator size={16} />, () => setBargainOpen(true));
  // 已发送、编辑中页头文字按钮已有两个，议价测算放进「更多」
  const bargainItem = hasCost
    ? [
        {
          key: 'bargain',
          label: '议价测算',
          icon: <Calculator size={16} />,
          onClick: () => setBargainOpen(true),
        },
      ]
    : [];

  const actions = historical ? (
    <>
      {bargainBtn}
      {textBtn(`导出 Rev.${v.versionNo}`, <Download size={16} />, () =>
        setExportOpen(true),
      )}
      <Button type="primary" onClick={() => showVersion()}>
        回到当前版本
      </Button>
    </>
  ) : editable ? (
    <>
      {textBtn('导出', <Download size={16} />, async () => {
        if (await ensureSaved()) setExportOpen(true);
      })}
      <Button
        loading={saving}
        disabled={!dirty}
        onClick={() => save().then((r) => r && message.success('已保存'))}
      >
        {dirty ? '保存' : '已保存'}
      </Button>
      {moreMenu([
        ...previewItem,
        ...bargainItem,
        ...(revising
          ? [
              {
                key: 'abandon',
                label: '放弃这个版本',
                icon: <Undo2 size={16} />,
                danger: true,
                onClick: () =>
                  confirmDanger({
                    title: `放弃 Rev.${pi.editingVersionNo}？`,
                    content: `放弃后回到 Rev.${pi.currentVersionNo}，这次的修改不保留${orderEdit ? '，订单不变' : ''}。`,
                    okText: '放弃',
                    onOk: () =>
                      act(() => piApi.abandon(pi.id), '已放弃这个版本'),
                  }),
              },
            ]
          : [
              {
                key: 'delete',
                label: '删除草稿',
                icon: <Trash2 size={16} />,
                danger: true,
                onClick: removeDraft,
              },
            ]),
      ])}
      <Dropdown menu={sentMenu} trigger={['click']}>
        <Button type="primary" icon={<Send size={16} />}>
          {orderEdit
            ? '发送并同步订单'
            : revising
              ? `发送 Rev.${pi.editingVersionNo}`
              : '标为已发送'}{' '}
          <ChevronDown size={14} aria-hidden />
        </Button>
      </Dropdown>
    </>
  ) : (
    <>
      {pi.status !== PI_STATUS.SENT && bargainBtn}
      {textBtn('导出', <Download size={16} />, () => setExportOpen(true))}
      {pi.status === PI_STATUS.SENT && (
        <>
          {pi.editingVersionNo
            ? textBtn(
                `继续修改 Rev.${pi.editingVersionNo}`,
                <Pencil size={16} />,
                () => showVersion(),
              )
            : textBtn('修改（出新版本）', <Pencil size={16} />, () =>
                act(() => piApi.revise(pi.id), '已生成新版本草稿'),
              )}
          {moreMenu([
            ...bargainItem,
            ...(pi.receiptStatus === RECEIPT_STATUS.NONE
              ? [
                  {
                    key: 'close',
                    label: '关闭',
                    icon: <CircleX size={16} />,
                    onClick: () => {
                      setMarkLost(true);
                      setCloseOpen(true);
                    },
                  },
                ]
              : []),
            {
              key: 'void',
              label: '作废',
              icon: <Ban size={16} />,
              danger: true,
              // 与后端 voidPi 同口径：有效的到账记录（不含水单、余额抵扣）挡住作废
              disabledReason: receiptCount
                ? `已有 ${receiptCount} 笔到账，不能作废；要作废先在下方收款记录里作废这些到账`
                : undefined,
              onClick: voidPi,
            },
          ])}
          {canConvert ? (
            <Tooltip
              title={
                pi.receiptStatus === RECEIPT_STATUS.NONE
                  ? '客户还没付款也能转：勾选「先采购后收款」并写原因'
                  : ''
              }
            >
              <Button
                type="primary"
                icon={<FileCheck size={16} />}
                onClick={convert}
              >
                转成订单
              </Button>
            </Tooltip>
          ) : (
            <ReasonButton
              type="primary"
              icon={<FileCheck size={16} />}
              disabledReason={`Rev.${pi.editingVersionNo} 还在修改，发送或放弃这个版本后才能转订单`}
            >
              转成订单
            </ReasonButton>
          )}
        </>
      )}
      {pi.status === PI_STATUS.CONVERTED &&
        pi.order &&
        (pi.editingVersionNo
          ? textBtn(
              `继续修改 Rev.${pi.editingVersionNo}`,
              <Pencil size={16} />,
              () => showVersion(),
            )
          : !pi.order.editBlock &&
            textBtn('修改订单（出新版本）', <Pencil size={16} />, () =>
              act(
                () => piApi.revise(pi.id),
                '已生成新版本，改好后发送，订单随之同步',
              ),
            ))}
      {pi.status === PI_STATUS.CLOSED && (
        <Button
          type="primary"
          icon={<Redo2 size={16} />}
          onClick={() => {
            setReopenUntil(
              pi.expired ||
                (pi.validUntil && dayjs(pi.validUntil).isBefore(dayjs(), 'day'))
                ? dayjs().add(30, 'day').format('YYYY-MM-DD')
                : undefined,
            );
            setReopenOpen(true);
          }}
        >
          重新打开
        </Button>
      )}
      {pi.status === PI_STATUS.CONVERTED && pi.order && (
        <Button
          type="primary"
          icon={<FileText size={16} />}
          onClick={() => history.push(PATHS.order(pi.order?.id as number))}
        >
          查看订单 {pi.order.soNo}
        </Button>
      )}
    </>
  );

  // ---------------------------------------------------------------- 买方 / 收货人与表头

  /** 收货人与买方的名称、地址都相同即视为「同买方」 */
  const samePartyAs = (a: Party, b?: Party | null) =>
    !!b &&
    a.name === b.name &&
    (a.address ?? '') === (b.address ?? '') &&
    (a.country ?? '') === (b.country ?? '');

  /** standalone：只读时作页面上的独立卡片（照销售订单 2×2 信息卡，UI-118）；编辑时是表头卡里的凹格 */
  const partyCard = (type: 1 | 3, standalone = false) => {
    const p = type === 3 ? draft.buyer : draft.consignee;
    const sameAsBuyer = type === 1 && !!p && samePartyAs(p, draft.buyer);
    const isNew = p && !p.partyId && !sameAsBuyer;
    const saveFlag =
      type === 3 ? draft.saveBuyerToCustomer : draft.saveConsigneeToCustomer;
    const label =
      type === 3 ? '买方（发票抬头 Bill To）' : '收货人（Consignee）';
    return (
      <div
        className={standalone ? 'zhul-card' : undefined}
        style={
          standalone
            ? { padding: 20, minWidth: 0 }
            : {
                padding: 14,
                borderRadius: 8,
                background: palette.inset,
                minWidth: 0,
              }
        }
      >
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 8,
            marginBottom: standalone ? 12 : 6,
          }}
        >
          {standalone ? (
            <h2
              style={{
                margin: 0,
                fontSize: 16,
                fontWeight: 600,
                color: palette.ink,
              }}
            >
              {label}
            </h2>
          ) : (
            <span style={{ fontSize: 13, color: palette.sub }}>{label}</span>
          )}
          {isNew && <Pill tone="orange">本次新填</Pill>}
          {sameAsBuyer && <Pill tone="gray">同买方</Pill>}
          {editable && (
            <button
              type="button"
              className="zhul-link"
              style={{ marginLeft: 'auto', fontSize: 13 }}
              onClick={() => setPartyType(type)}
            >
              {p ? '改选' : '选择'}
            </button>
          )}
        </div>
        {p ? (
          <>
            <div style={{ fontWeight: 600, color: palette.ink }}>{p.name}</div>
            <PartyAddress
              party={p}
              style={{ fontSize: 12, color: palette.sub }}
            />
            <div style={{ fontSize: 12, color: palette.mute }}>
              {[
                p.taxId && `TAX ID ${p.taxId}`,
                p.contact && `Attn: ${p.contact}`,
                p.phone,
                p.email,
              ]
                .filter(Boolean)
                .join(' · ')}
            </div>
            {editable && isNew && (
              <label
                style={{
                  display: 'inline-flex',
                  gap: 6,
                  marginTop: 6,
                  fontSize: 12,
                  color: palette.sub,
                  cursor: 'pointer',
                }}
              >
                <input
                  type="checkbox"
                  checked={saveFlag}
                  onChange={(e) =>
                    setDraft({
                      ...draft,
                      [type === 3
                        ? 'saveBuyerToCustomer'
                        : 'saveConsigneeToCustomer']: e.target.checked,
                    })
                  }
                />
                保存时存到客户档案
              </label>
            )}
          </>
        ) : (
          <div
            style={{
              color: type === 3 ? palette.redInk : palette.mute,
              fontSize: 13,
            }}
          >
            {type === 3 ? '还没有买方，请选择或填写' : '不显示收货人'}
          </div>
        )}
      </div>
    );
  };

  const field = (text: string, node: React.ReactNode, hint?: string) => (
    <div style={{ minWidth: 0 }}>
      <div style={{ fontSize: 13, color: palette.sub, marginBottom: 6 }}>
        {text}
      </div>
      {node}
      {hint && (
        <div style={{ fontSize: 12, color: palette.mute, marginTop: 4 }}>
          {hint}
        </div>
      )}
    </div>
  );

  const header = (
    <Card style={{ marginBottom: 16, padding: 20 }}>
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(2, minmax(0, 1fr))',
          gap: 12,
          marginBottom: 16,
        }}
      >
        {partyCard(3)}
        {partyCard(1)}
      </div>
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: compact ? '1fr 1fr' : '1.2fr 1.4fr 1.2fr 1fr',
          gap: 16,
        }}
      >
        {field(
          '交期',
          <DictTextInput
            dictType={DICT_PI_DELIVERY_TIME}
            value={draft.deliveryTime}
            // lint-ui-ignore long-placeholder: 英文示例值
            placeholder="3-5 days after payment"
            onChange={(v) => setDraft({ ...draft, deliveryTime: v })}
            ariaLabel="交期"
          />,
          '新建时按型号中最长的货期带出',
        )}
        {field(
          '付款条件',
          <DictTextInput
            dictType={DICT_PI_PAYMENT_TERM}
            value={draft.paymentTerm}
            onChange={(v) => setDraft({ ...draft, paymentTerm: v })}
            ariaLabel="付款条件"
          />,
        )}
        {field(
          '贸易术语',
          <IncotermInput
            incoterm={draft.incoterm}
            place={draft.incotermPlace}
            customerCountry={pi.customerCountry}
            onChange={(incoterm, incotermPlace) =>
              setDraft({ ...draft, incoterm, incotermPlace })
            }
          />,
        )}
        {field(
          '起运港',
          <DictTextInput
            dictType={DICT_PORT_OF_SHIPMENT}
            value={draft.portOfShipment}
            placeholder="Hong Kong"
            onChange={(v) => setDraft({ ...draft, portOfShipment: v })}
            ariaLabel="起运港"
          />,
        )}
      </div>
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: compact ? '1fr 1fr' : '2fr 1fr 1fr',
          gap: 16,
          marginTop: 16,
        }}
      >
        {field(
          '有效期至',
          <DatePicker
            style={{ width: '100%' }}
            value={draft.validUntil ? dayjs(draft.validUntil) : null}
            allowClear={false}
            disabledDate={(d) => d.isBefore(dayjs(pi.createTime), 'day')}
            onChange={(d) =>
              setDraft({
                ...draft,
                validUntil: d ? d.format('YYYY-MM-DD') : draft.validUntil,
              })
            }
            aria-label="有效期至"
          />,
          '默认开 PI 当天 + 60 天；过期未收款会在工作台提醒',
        )}
        {field(
          '收款账户',
          <Select
            style={{ width: '100%' }}
            value={draft.bankAccountId ?? undefined}
            placeholder={
              banks.length === 0 ? `还没有 ${cur} 收款账户` : '选择收款账户'
            }
            allowClear
            status={!draft.bankAccountId ? 'warning' : undefined}
            options={banks.map((b) => ({
              value: b.id,
              label: (
                <BankAccountLabel
                  account={b}
                  currency
                  hint={b.isDefault ? '默认' : undefined}
                />
              ),
            }))}
            onChange={(x) => setDraft({ ...draft, bankAccountId: x ?? null })}
            aria-label="收款账户"
          />,
          banks.length === 0
            ? `请先在「业务设置 → 资金账户」中${bu.enabled ? '为本事业部' : ''}添加 ${cur} 账户，没有收款账户不能发送`
            : `默认取 ${cur} 默认收款账户；发送后不受账户修改影响`,
        )}
        {field(
          '币种 · 汇率',
          <Input
            readOnly
            prefix={<Lock size="1em" />}
            value={`${cur} · ${formatRate(rate)}`}
            suffix={
              <span style={{ fontSize: 12, color: palette.mute }}>
                开 PI 时的系统汇率
              </span>
            }
            aria-label="币种与汇率"
          />,
        )}
      </div>
      <div style={{ marginTop: 16 }}>
        {field(
          PRINTED_REMARK_LABEL,
          <Input
            value={draft.remark}
            maxLength={500}
            onChange={(e) => setDraft({ ...draft, remark: e.target.value })}
            aria-label={PRINTED_REMARK_LABEL}
          />,
        )}
      </div>
    </Card>
  );

  // 只读时的买方 / 收货人 / 条款
  // 只读表头（照销售订单，UI-118）：买方、收货人两张独立卡并排，下面「PI 信息」卡按「名称 / 值」网格排，不再卡里套卡
  const infoItem = (label: string, value: React.ReactNode) => (
    <div key={label} style={{ minWidth: 0 }}>
      <div style={{ fontSize: 12, color: palette.mute }}>{label}</div>
      <div
        style={{ marginTop: 2, color: palette.ink, wordBreak: 'break-word' }}
      >
        {value}
      </div>
    </div>
  );
  const readonlyHeader = (
    <>
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(2, minmax(0, 1fr))',
          gap: 16,
          marginBottom: 16,
        }}
      >
        {partyCard(3, true)}
        {partyCard(1, true)}
      </div>
      <Card style={{ marginBottom: 16, padding: 20 }}>
        <h2
          style={{
            margin: '0 0 12px',
            fontSize: 16,
            fontWeight: 600,
            color: palette.ink,
          }}
        >
          PI 信息
        </h2>
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fill, minmax(180px, 1fr))',
            gap: '14px 24px',
          }}
        >
          {infoItem('交期', v.deliveryTime || '—')}
          {infoItem('付款条件', v.paymentTerm || '—')}
          {infoItem(
            '贸易术语',
            [v.incoterm, v.incotermPlace].filter(Boolean).join(' ') || '—',
          )}
          {infoItem('起运港', v.portOfShipment || '—')}
          {infoItem(
            '有效期至',
            <>
              {v.validUntil || '—'}
              {pi.expired && v.versionNo === pi.currentVersionNo && (
                <span style={{ marginLeft: 6 }}>
                  <Pill tone="red">已过期 {pi.expiredDays} 天</Pill>
                </span>
              )}
            </>,
          )}
          {infoItem(
            '收款账户',
            v.bankAccount
              ? `${v.bankAccount.bankName} ****${v.bankAccount.accountNo.slice(-4)}`
              : '—',
          )}
          {infoItem(
            '汇率',
            <span className="num">
              {cur} {formatRate(rate)}
            </span>,
          )}
          {v.remark && infoItem(PRINTED_REMARK_LABEL, v.remark)}
        </div>
      </Card>
    </>
  );

  // ---------------------------------------------------------------- 型号

  const modelCell = (src: PiItem, d?: SavePi['items'][number]) => (
    <DocModelCell
      model={src.model}
      brand={src.brand}
      orderCode={src.orderCode}
      productId={src.productId}
      candidate={src.productCandidate}
      customerModel={src.customerModel}
      updatedTo={src.modelUpdatedTo}
      updatedTail="，请与客户确认"
    >
      <ItemRemarkText text={src.itemRemark} />
      {/* 并排预览时只剩型号一列，品牌、品类缩到型号下面 */}
      {compact && (
        <div style={{ fontSize: 12, color: palette.mute }}>
          {[src.brand, src.category].filter(Boolean).join(' · ')}
        </div>
      )}
      {d && (d.description ?? '').trim() && needsEnglish(d.descriptionEn) && (
        <span style={{ display: 'inline-block', marginTop: 4 }}>
          <Pill tone="orange">缺英文描述</Pill>
        </span>
      )}
    </DocModelCell>
  );

  // 缺英文描述：导出会退回中文，可一键生成
  const missingEnglish = editable
    ? draft.items.filter(
        (d) => (d.description ?? '').trim() && needsEnglish(d.descriptionEn),
      )
    : [];
  const generateEnglish = () => {
    const before = new Map(
      missingEnglish.map((d) => [d.id, d.descriptionEn ?? '']),
    );
    translation.run(
      missingEnglish.map((d) => ({
        key: String(d.id),
        text: (d.description ?? '').trim(),
        inquiryItemId: itemById.get(d.id)?.inquiryItemId,
      })),
      (texts) => {
        const filled = new Set<number>();
        setDraft((cur) =>
          cur
            ? {
                ...cur,
                items: cur.items.map((i) => {
                  const text = texts.get(String(i.id));
                  // 生成期间业务员改过英文描述的行不覆盖
                  if (
                    !text ||
                    !before.has(i.id) ||
                    (i.descriptionEn ?? '') !== before.get(i.id)
                  )
                    return i;
                  filled.add(i.id);
                  return { ...i, descriptionEn: text };
                }),
              }
            : cur,
        );
        setGenerated(filled);
        message.success(`已生成 ${texts.size} 个型号的英文描述，请检查后保存`);
      },
    );
  };

  const belowFloor = (src?: PiItem, r?: LineResult) =>
    src?.floorMargin != null &&
    r?.marginRate != null &&
    r.marginRate < src.floorMargin;

  // lint-ui-ignore detail-width: 型号明细在 DocColumns 下方通栏或编辑时单栏，不在主栏（宽明细单据，1366 下可用约 980）
  const editColumns: TableColumnsType<SavePi['items'][number]> = [
    {
      title: '#',
      fixed: 'left' as const,
      key: 'no',
      width: 44,
      render: (_, __, i) => i + 1,
    },
    docModelColumn<SavePi['items'][number]>(
      (d) => itemById.get(d.id),
      {
        title: '型号',
        key: 'model',
        width: compact ? 180 : 220,
        render: (_, d) => modelCell(itemById.get(d.id) as PiItem, d),
      },
      !compact,
    ),
    {
      title: '数量',
      key: 'qty',
      width: 80,
      render: (_, d) => {
        const src = itemById.get(d.id) as PiItem;
        const scope = orderEdit ? src.orderEditScope : undefined;
        const locked = scope === 0 || scope === 1;
        const input = (
          <InputNumber
            size="small"
            min={1}
            precision={0}
            value={d.quantity}
            disabled={locked}
            onChange={(x) => updateItem(d.id, { quantity: x ?? 0 })}
            style={{ width: '100%' }}
            aria-label="数量"
          />
        );
        if (!orderEdit) return input;
        return (
          <div style={{ display: 'grid', gap: 2 }}>
            {input}
            {locked ? (
              <span style={{ fontSize: 12, color: palette.sub }}>
                {scope === 1 ? '已下单，只能改单价' : '已出库，不能改'}
              </span>
            ) : scope == null ? (
              <span>
                <Pill tone="green">新增</Pill>
              </span>
            ) : (
              src.orderQuantity !== d.quantity && (
                <span style={{ fontSize: 12, color: palette.orange }}>
                  订单 {src.orderQuantity}
                </span>
              )
            )}
          </div>
        );
      },
    },
    {
      title: '单价',
      key: 'price',
      width: 150,
      render: (_, d) => {
        const src = itemById.get(d.id) as PiItem;
        // 修改订单时对比订单单价，否则对比报价
        const base =
          orderEdit && src.orderUnitPrice != null
            ? src.orderUnitPrice
            : src.quotedPrice;
        const changed =
          base != null &&
          d.unitPrice != null &&
          Math.abs(base - d.unitPrice) > 0.001;
        return (
          <div style={{ display: 'grid', gap: 2 }}>
            <InputNumber
              size="small"
              prefix={cur}
              min={0}
              precision={2}
              value={d.unitPrice}
              status={changed ? 'warning' : undefined}
              disabled={orderEdit && src.orderEditScope === 0}
              onChange={(x) => updateItem(d.id, { unitPrice: x })}
              style={{ width: '100%' }}
              aria-label="单价"
            />
            {changed && (
              <span style={{ fontSize: 12, color: palette.orange }}>
                {orderEdit && src.orderUnitPrice != null ? '订单' : '报价'}{' '}
                {formatAmount(base as number, cur)}
              </span>
            )}
          </div>
        );
      },
    },
    {
      title: '小计',
      key: 'amount',
      width: 120,
      align: 'right',
      render: (_, d) => (
        <b style={num}>
          {formatAmount((results.get(d.id) as LineResult).amount, cur)}
        </b>
      ),
    },
    {
      title: 'HS 编码 · 原产国',
      key: 'hs',
      width: 150,
      hidden: compact,
      render: (_, d) => (
        <div style={{ display: 'grid', gap: 4 }}>
          <Input
            size="small"
            value={d.hsCode}
            maxLength={16}
            placeholder="HS 编码"
            onChange={(e) => updateItem(d.id, { hsCode: e.target.value })}
            aria-label="HS 编码"
          />
          <Input
            size="small"
            value={d.originCountry}
            maxLength={64}
            placeholder="原产国"
            onChange={(e) =>
              updateItem(d.id, { originCountry: e.target.value })
            }
            aria-label="原产国"
          />
        </div>
      ),
    },
    {
      title: '采购成本',
      key: 'cost',
      width: 110,
      align: 'right',
      hidden: compact,
      render: (_, d) => {
        const c = itemById.get(d.id)?.costPrice;
        return c == null ? (
          <span style={{ color: palette.mute }}>—</span>
        ) : (
          <span style={num}>{formatAmount(c, 'CNY')}</span>
        );
      },
    },
    {
      title: '毛利率',
      key: 'margin',
      width: 100,
      align: 'right',
      render: (_, d) => {
        const src = itemById.get(d.id);
        const r = results.get(d.id);
        const below = belowFloor(src, r);
        return (
          <div style={{ ...num, color: profitOf(r?.marginRate, { below }) }}>
            {formatMargin(r?.marginRate)}
            {below && (
              <div>
                <CellAlert>低于红线 {formatMargin(src?.floorMargin)}</CellAlert>
              </div>
            )}
          </div>
        );
      },
    },
    {
      title: `净利润（${cur}）`,
      key: 'profit',
      width: 110,
      align: 'right',
      render: (_, d) => {
        const p = results.get(d.id)?.netProfit;
        return p == null ? (
          <span style={{ color: palette.mute }}>—</span>
        ) : (
          <span style={{ ...num, color: profitOf(p) }}>{formatMoney(p)}</span>
        );
      },
    },
    {
      title: '',
      key: 'del',
      width: 44,
      render: (_, d) => {
        const scope = orderEdit
          ? (itemById.get(d.id) as PiItem).orderEditScope
          : undefined;
        const locked = scope === 0 || scope === 1;
        if (locked)
          return (
            <ReasonButton
              size="small"
              type="text"
              icon={<Trash2 size="1em" />}
              aria-label="删除型号行"
              disabledReason={
                scope === 1
                  ? '已向供应商下单，不能删除；不要了请在订单上用部分取消'
                  : '已出库，不能删除'
              }
            />
          );
        return (
          <Tooltip title="移出这张 PI">
            <Button
              size="small"
              type="text"
              icon={<Trash2 size="1em" />}
              aria-label="删除型号行"
              onClick={() => {
                if (draft.items.length <= 1) {
                  message.warning('PI 至少保留一个型号');
                  return;
                }
                setDraft({
                  ...draft,
                  items: draft.items.filter((i) => i.id !== d.id),
                });
              }}
            />
          </Tooltip>
        );
      },
    },
  ];

  // lint-ui-ignore detail-width: 型号明细在 DocColumns 下方通栏或编辑时单栏，不在主栏（宽明细单据，1366 下可用约 980）
  const viewColumns: TableColumnsType<PiItem> = [
    {
      title: '#',
      fixed: 'left' as const,
      key: 'no',
      width: 44,
      render: (_, __, i) => i + 1,
    },
    docModelColumn<PiItem>((r) => r, {
      title: '型号',
      key: 'model',
      width: 220,
      render: (_, r) => modelCell(r),
    }),
    { title: '数量', dataIndex: 'quantity', width: 70, align: 'right' },
    {
      title: `单价（${cur}）`,
      key: 'price',
      width: 120,
      align: 'right',
      render: (_, r) => <span style={num}>{formatMoney(r.unitPrice)}</span>,
    },
    {
      title: `小计（${cur}）`,
      key: 'amount',
      width: 130,
      align: 'right',
      render: (_, r) => <b style={num}>{formatMoney(r.amount)}</b>,
    },
    {
      title: '毛利率',
      key: 'margin',
      width: 90,
      align: 'right',
      render: (_, r) => (
        <span
          style={{
            ...num,
            color:
              profitOf(r.marginRate, { below: r.belowFloor }) ?? palette.sub,
          }}
        >
          {formatMargin(r.marginRate)}
        </span>
      ),
    },
    {
      title: `净利润（${cur}）`,
      key: 'profit',
      width: 120,
      align: 'right',
      render: (_, r) =>
        r.netProfit == null ? (
          '—'
        ) : (
          <span style={{ ...num, color: profitOf(r.netProfit) }}>
            {formatMoney(r.netProfit)}
          </span>
        ),
    },
    {
      title: 'HS 编码 · 原产国',
      key: 'hs',
      width: 160,
      render: (_, r) =>
        [r.hsCode, r.originCountry].filter(Boolean).join(' · ') || '—',
    },
  ];

  const itemsBlock = (
    <Panel style={{ padding: '20px 24px', minWidth: 0 }}>
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: 8,
          margin: '0 0 16px',
        }}
      >
        <CardTitle>型号明细</CardTitle>
        <HelpTip
          title={
            editable
              ? '单价默认取报价单售价，改了会提示原报价；HS 编码、原产国取商品主数据；采购成本、毛利率、净利润不会出现在 PI 上'
              : '采购成本、毛利率、净利润只在系统内显示'
          }
        />
        <span style={{ fontSize: 13, color: palette.mute }}>
          {editable ? draft.items.length : v.items.length} 个型号
        </span>
        {editable && (
          <Button
            style={{ marginLeft: 'auto' }}
            icon={<Plus size="1em" />}
            onClick={async () => (await ensureSaved()) && setAddOpen(true)}
          >
            从报价单添加型号
          </Button>
        )}
      </div>
      {editable && (
        <MissingEnglishBanner
          count={missingEnglish.length}
          running={translation.running}
          onGenerate={generateEnglish}
        />
      )}
      {editable ? (
        <Table<SavePi['items'][number]>
          rowKey="id"
          size="middle"
          columns={editColumns}
          dataSource={draft.items}
          pagination={false}
          // 长单据：表头贴在吸顶页头下面，横向滚动条贴视口底部（S15、R24 方案 B）
          sticky={STICKY_TABLE}
          scroll={{ x: tableScrollX(editColumns) }}
          onRow={(d) =>
            belowFloor(itemById.get(d.id), results.get(d.id))
              ? rowAlert('error')
              : {}
          }
          expandable={{
            expandedRowRender: (d) => (
              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: compact ? '1fr 1fr' : '2fr 1fr 1fr 2fr',
                  gap: 12,
                }}
              >
                <DescriptionInputs
                  zh={d.description}
                  en={d.descriptionEn}
                  generated={generated.has(d.id)}
                  onZh={(x) => updateItem(d.id, { description: x })}
                  onEn={(x) => {
                    updateItem(d.id, { descriptionEn: x });
                    setGenerated((g) => {
                      const next = new Set(g);
                      next.delete(d.id);
                      return next;
                    });
                  }}
                />
                {field(
                  '货期',
                  <Select
                    style={{ width: '100%' }}
                    value={d.leadTime || undefined}
                    options={leadTimeOptions}
                    allowClear
                    onChange={(x) => updateItem(d.id, { leadTime: x ?? 0 })}
                    aria-label="货期"
                  />,
                )}
                {field(
                  '质保',
                  <DictTextInput
                    dictType={DICT_WARRANTY}
                    value={d.warranty}
                    onChange={(v) => updateItem(d.id, { warranty: v })}
                    ariaLabel="质保"
                  />,
                )}
                {field(
                  '备注（客户可见）',
                  <Input
                    value={d.remark}
                    maxLength={300}
                    onChange={(e) =>
                      updateItem(d.id, { remark: e.target.value })
                    }
                    aria-label="行备注（客户可见）"
                  />,
                )}
                {compact && (
                  <>
                    {field(
                      'HS 编码',
                      <Input
                        value={d.hsCode}
                        maxLength={16}
                        onChange={(e) =>
                          updateItem(d.id, { hsCode: e.target.value })
                        }
                        aria-label="HS 编码"
                      />,
                    )}
                    {field(
                      '原产国',
                      <Input
                        value={d.originCountry}
                        maxLength={64}
                        onChange={(e) =>
                          updateItem(d.id, { originCountry: e.target.value })
                        }
                        aria-label="原产国"
                      />,
                    )}
                  </>
                )}
              </div>
            ),
          }}
        />
      ) : (
        <Table<PiItem>
          rowKey="id"
          size="middle"
          columns={viewColumns}
          dataSource={v.items}
          pagination={false}
          // 长单据：表头贴在吸顶页头下面，横向滚动条贴视口底部（S15、R24 方案 B）
          sticky={STICKY_TABLE}
          scroll={{ x: tableScrollX(viewColumns) }}
          onRow={(r) => (r.belowFloor ? rowAlert('warning') : {})}
        />
      )}
    </Panel>
  );

  // ---------------------------------------------------------------- 费用、折扣与合计

  const fees = draft.fees;
  const setFees = (next: Draft['fees']) => setDraft({ ...draft, fees: next });
  const collectionDraft = fees
    .filter((f) => f.feeType === FEE_COLLECTION)
    .reduce((s, f) => s + (f.amount ?? 0), 0);
  // 本单可用 = 客户在本事业部的可用余额 + 本单已占用的部分
  const creditAvailable =
    (pi.credit?.available ?? 0) + (pi.credit?.occupiedHere ?? 0);
  const creditLimit = Math.max(totals.totalAmount - collectionDraft, 0);
  const creditError =
    (draft.creditAmount ?? 0) > creditAvailable + 1e-9
      ? `可用余额只有 ${formatAmount(creditAvailable, cur)}`
      : (draft.creditAmount ?? 0) > creditLimit + 1e-9
        ? `抵扣不能超过 ${formatAmount(creditLimit, cur)}（合计减去代收款）`
        : undefined;
  const creditCard = (creditAvailable > 0 || (draft.creditAmount ?? 0) > 0) && (
    <div
      style={{
        marginTop: 12,
        padding: '12px 14px',
        borderRadius: 12,
        border: `1px solid ${palette.primaryLine}`,
      }}
    >
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: 8,
          marginBottom: 10,
        }}
      >
        <b style={{ color: palette.ink }}>用客户余额抵扣</b>
        <span style={{ marginLeft: 'auto' }}>
          <Pill tone="gray">可用 {formatAmount(creditAvailable, cur)}</Pill>
        </span>
      </div>
      <div
        style={{
          display: 'flex',
          gap: 12,
          alignItems: 'center',
          flexWrap: 'wrap',
        }}
      >
        <InputNumber<number>
          style={{ width: 200 }}
          prefix={cur}
          min={0}
          precision={2}
          value={draft.creditAmount}
          status={creditError ? 'error' : undefined}
          onChange={(x) => setDraft({ ...draft, creditAmount: x })}
          aria-label="本次抵扣"
        />
        <button
          type="button"
          className="zhul-link"
          onClick={() =>
            setDraft({
              ...draft,
              creditAmount: Math.min(creditAvailable, creditLimit),
            })
          }
        >
          全部使用
        </button>
        <span style={{ fontSize: 12, color: palette.mute }}>
          保存草稿即占用，别的 PI 不能再用；PI 关闭或作废时自动释放
        </span>
      </div>
      {creditError && (
        <div style={{ fontSize: 12, color: palette.redInk, marginTop: 6 }}>
          {creditError}
        </div>
      )}
    </div>
  );

  const feesCard = editable ? (
    <Card style={{ padding: 20, flex: 1, minWidth: 0 }}>
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: 8,
          marginBottom: 12,
        }}
      >
        <CardTitle>费用与折扣</CardTitle>
        <HelpTip title="运费、手续费不计入毛利率；折扣按小计计算" />
        <button
          type="button"
          className="zhul-link"
          style={{ marginLeft: 'auto' }}
          onClick={() =>
            setFees([
              ...fees,
              {
                key: ++feeSeq,
                feeName: '',
                amount: null,
                remark: '',
                feeType: FEE_NORMAL,
              },
            ])
          }
        >
          <Plus size="1em" /> 加费用行
        </button>
      </div>
      {fees.map((f) => (
        <div
          key={f.key}
          style={{
            display: 'grid',
            gridTemplateColumns: 'minmax(120px, 1fr) 110px 140px 32px',
            gap: 8,
            alignItems: 'center',
            marginBottom: 8,
          }}
        >
          <Input
            value={f.feeName}
            maxLength={64}
            // lint-ui-ignore long-placeholder: 英文示例值
            placeholder="Shipping Cost、Bank Charge"
            onChange={(e) =>
              setFees(
                fees.map((x) =>
                  x.key === f.key ? { ...x, feeName: e.target.value } : x,
                ),
              )
            }
            aria-label="费用名称"
          />
          <Select
            value={f.feeType}
            onChange={(x) =>
              setFees(
                fees.map((y) => (y.key === f.key ? { ...y, feeType: x } : y)),
              )
            }
            options={[
              { value: FEE_NORMAL, label: '普通费用' },
              { value: FEE_COLLECTION, label: '代收款' },
            ]}
            aria-label="费用类型"
          />
          <InputNumber
            style={{ width: '100%' }}
            prefix={cur}
            min={0}
            precision={2}
            value={f.amount}
            onChange={(x) =>
              setFees(
                fees.map((y) => (y.key === f.key ? { ...y, amount: x } : y)),
              )
            }
            aria-label="费用金额"
          />
          <Button
            type="text"
            icon={<Trash2 size="1em" />}
            aria-label="删除费用行"
            onClick={() => setFees(fees.filter((x) => x.key !== f.key))}
          />
        </div>
      ))}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: 12,
          flexWrap: 'wrap',
          marginTop: 12,
          padding: '12px 14px',
          borderRadius: 12,
          background: palette.inset,
        }}
      >
        <b style={{ color: palette.ink }}>整单折扣</b>
        <Segmented
          aria-label="整单折扣"
          size="small"
          value={draft.discountType}
          onChange={(x) =>
            setDraft({
              ...draft,
              discountType: Number(x),
              discountValue:
                Number(x) === DISCOUNT.NONE ? null : draft.discountValue,
            })
          }
          options={[
            { value: DISCOUNT.NONE, label: '不打折' },
            { value: DISCOUNT.PERCENT, label: '按百分比' },
            { value: DISCOUNT.AMOUNT, label: '按金额' },
          ]}
        />
        {draft.discountType !== DISCOUNT.NONE && (
          <InputNumber
            style={{ width: 140 }}
            min={0}
            precision={2}
            prefix={draft.discountType === DISCOUNT.AMOUNT ? cur : undefined}
            suffix={draft.discountType === DISCOUNT.PERCENT ? '%' : undefined}
            value={draft.discountValue}
            status={totals.discountError ? 'error' : undefined}
            onChange={(x) => setDraft({ ...draft, discountValue: x })}
            aria-label="折扣"
          />
        )}
        {totals.discountAmount > 0 && (
          <span style={{ ...num, marginLeft: 'auto', color: palette.orange }}>
            Discount {formatAmount(-totals.discountAmount, cur)}
          </span>
        )}
        {totals.discountError && (
          <span style={{ color: palette.redInk, fontSize: 12, width: '100%' }}>
            {totals.discountError}
          </span>
        )}
      </div>
      {collectionDraft > 0 && (
        <div
          style={{
            marginTop: 12,
            padding: '10px 12px',
            borderRadius: 12,
            background: palette.infoSoft,
            color: palette.infoInk,
            fontSize: 12,
          }}
        >
          代收款：客户请我们多做、收到后转回给客户的金额。导出时按填写的名称显示为普通费用行，不计入销售额和毛利；PI
          收齐后扣除客户承担的平台手续费，自动转入客户余额。
        </div>
      )}
      {creditCard}
    </Card>
  ) : (
    <Card style={{ padding: 20, flex: 1, minWidth: 0 }}>
      <div style={{ marginBottom: 12 }}>
        <CardTitle>费用与折扣</CardTitle>
      </div>
      {v.fees.length === 0 && v.discountAmount === 0 && (
        <div style={{ color: palette.mute, fontSize: 13 }}>没有费用与折扣</div>
      )}
      {v.fees.map((f) => (
        <Row
          key={f.feeName}
          label={
            f.feeType === FEE_COLLECTION ? `${f.feeName}（代收）` : f.feeName
          }
          value={formatAmount(f.amount, cur)}
          color={f.feeType === FEE_COLLECTION ? palette.info : undefined}
        />
      ))}
      {v.discountAmount > 0 && (
        <Row
          label={`Discount${v.discountType === DISCOUNT.PERCENT ? `（${v.discountValue}%）` : ''}`}
          value={formatAmount(-v.discountAmount, cur)}
          color={palette.orange}
        />
      )}
    </Card>
  );

  const t = editable
    ? totals
    : {
        itemAmount: v.itemAmount,
        feeAmount: v.feeAmount,
        discountAmount: v.discountAmount,
        totalAmount: v.totalAmount,
        totalAmountCny: v.totalAmountCny,
        netProfit: v.netProfit ?? null,
        netProfitCny: v.netProfitCny ?? null,
        marginRate: v.marginRate ?? null,
      };
  const shownCredit = editable
    ? (draft.creditAmount ?? 0)
    : (v.creditAmount ?? 0);
  const shownCollection = editable
    ? collectionDraft
    : (v.collectionAmount ?? 0);
  const belowCount = editable
    ? draft.items.filter((d) =>
        belowFloor(itemById.get(d.id), results.get(d.id)),
      ).length
    : v.items.filter((i) => i.belowFloor).length;

  const totalsCard = (
    <Card style={{ padding: 20, width: compact ? '100%' : 400 }}>
      <Row label="小计" value={formatAmount(t.itemAmount, cur)} />
      <Row label="费用" value={formatAmount(t.feeAmount, cur)} />
      {t.discountAmount > 0 && (
        <Row
          label="折扣"
          value={formatAmount(-t.discountAmount, cur)}
          color={palette.orange}
        />
      )}
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'baseline',
          margin: '10px 0 2px',
        }}
      >
        <CardTitle>合计</CardTitle>
        <b style={{ ...num, fontSize: 24, color: palette.ink }}>
          {formatAmount(t.totalAmount, cur)}
        </b>
      </div>
      {cur !== 'CNY' && (
        <div
          style={{
            ...num,
            textAlign: 'right',
            fontSize: 12,
            color: palette.mute,
          }}
        >
          ≈ {formatAmount(t.totalAmountCny, 'CNY')}（汇率 {formatRate(rate)}）
        </div>
      )}
      {shownCollection > 0 && (
        <div style={{ fontSize: 12, color: palette.infoInk, marginTop: 4 }}>
          其中代收 {formatAmount(shownCollection, cur)}，收齐后转入客户余额
        </div>
      )}
      {shownCredit > 0 && (
        <>
          <Row
            label="Less: Credit"
            value={formatAmount(-shownCredit, cur)}
            color={palette.green}
          />
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'baseline',
              padding: '10px 12px',
              marginTop: 6,
              borderRadius: 12,
              background: palette.inset,
            }}
          >
            <b style={{ color: palette.ink }}>Amount Due 应付</b>
            <b style={{ ...num, fontSize: 20, color: palette.ink }}>
              {formatAmount(t.totalAmount - shownCredit, cur)}
            </b>
          </div>
        </>
      )}
      <div
        style={{ height: 1, background: palette.hairline, margin: '12px 0' }}
      />
      <Row
        label="合计净利润（折扣后）"
        value={
          t.netProfit == null
            ? '—'
            : `${formatAmount(t.netProfit, cur)}${cur !== 'CNY' ? ` / ${formatAmount(t.netProfitCny, 'CNY')}` : ''}`
        }
        color={profitOf(t.netProfit)}
      />
      <Row
        label="合计毛利率（折扣后）"
        value={formatMargin(t.marginRate)}
        color={profitOf(t.marginRate)}
      />
      {belowCount > 0 && (
        <div style={{ marginTop: 8 }}>
          <CellAlert>{belowCount} 行低于红线（只提示，不影响发送）</CellAlert>
        </div>
      )}
    </Card>
  );

  // ---------------------------------------------------------------- 版本

  const diffs =
    base && (editable || historical || v.versionNo > 1)
      ? diffVersions(base, v, cur)
      : [];
  const versionsCard = pi.versions.length > 1 && (
    <VersionPanel
      versions={pi.versions}
      currentVersionNo={pi.currentVersionNo}
      editingVersionNo={pi.editingVersionNo}
      viewingVersionNo={v.versionNo}
      totalAmount={v.totalAmount}
      currency={cur}
      base={base}
      diffs={diffs}
      dirty={editable && dirty}
      wide={wide}
      onSelect={showVersion}
    />
  );

  // ---------------------------------------------------------------- 收款

  const canSlip = access['sales:pi:receipt-slip'];
  const canConfirm = access['sales:pi:receipt-confirm'];
  const canPlatform = access['sales:pi:platform-receipt'];
  const canClaim = access['sales:pi:claim-receipt'];
  const receivable =
    pi.status === PI_STATUS.SENT || pi.status === PI_STATUS.CONVERTED;

  const receiptsCard = pi.status !== PI_STATUS.DRAFT && (
    <Card style={{ padding: 20 }}>
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: 8,
          marginBottom: 12,
        }}
      >
        <CardTitle>
          收款{' '}
          <HelpTip title="线下付款上传水单、由财务确认；钱先到账的由财务登记后认领；平台付款直接登记" />
        </CardTitle>
        <ReceiptStatusPill status={pi.receiptStatus} />
      </div>
      <div
        style={{
          padding: 14,
          borderRadius: 12,
          background: palette.inset,
          marginBottom: 12,
        }}
      >
        <Row
          label="PI 合计"
          value={formatAmount(
            pi.currentVersionNo
              ? (pi.versions.find((x) => x.versionNo === pi.currentVersionNo)
                  ?.totalAmount ?? 0)
              : 0,
            cur,
          )}
        />
        <Row
          label="已到账"
          value={formatAmount(pi.receivedAmount, cur)}
          color={palette.green}
        />
        {(pi.platformFeeAmount ?? 0) > 0 && (
          <Row
            label="平台手续费"
            value={formatAmount(pi.platformFeeAmount ?? 0, cur)}
            color={palette.orange}
          />
        )}
        <Row label="银行中转差额" value={formatAmount(pi.feeDiffAmount, cur)} />
        <Row
          label="剩余"
          value={formatAmount(pi.remainingAmount, cur)}
          color={pi.remainingAmount > 0 ? palette.orange : palette.green}
        />
        {pi.receivedAmount > 0 && (
          <div
            style={{
              borderTop: `1px solid ${palette.hairline}`,
              marginTop: 8,
              paddingTop: 8,
            }}
          >
            <Row
              label={
                <>
                  实收人民币{' '}
                  <HelpTip
                    heading="实收人民币"
                    title="按每笔到账的汇率折算（已结汇的按结汇汇率，未结汇的按最近一次结汇汇率估算）"
                  />
                </>
              }
              value={formatAmount(pi.netAmountCny ?? 0, 'CNY')}
            />
          </div>
        )}
      </div>
      {receivable && (canSlip || canConfirm || canPlatform || canClaim) && (
        <div
          style={{ display: 'flex', gap: 8, marginBottom: 6, flexWrap: 'wrap' }}
        >
          {canSlip && (
            <Button
              icon={<Upload size="1em" />}
              onClick={() => setSlipOpen(true)}
            >
              上传水单
            </Button>
          )}
          {canClaim && (
            <Button
              icon={<Inbox size="1em" />}
              onClick={() => setClaimOpen(true)}
            >
              认领到账
            </Button>
          )}
          {canPlatform && (
            <Button
              icon={<Store size="1em" />}
              onClick={() => setPlatformOpen(true)}
            >
              登记平台收款
            </Button>
          )}
          {/* 卡内按钮用次按钮，页头的「转成订单」才是这一页的主操作（UI-139 C8） */}
          {canConfirm && (
            <Button
              icon={<Landmark size="1em" />}
              onClick={() => setReceiptOpen(true)}
            >
              登记到账
            </Button>
          )}
        </div>
      )}
      <CreditInfo credit={pi.credit} currency={cur} />
      {/* 收款记录用小标题 + 分隔线列出，不套描边卡，金额右对齐（同销售订单收款卡，ui-redesign R8-2） */}
      <div
        style={{
          display: 'flex',
          alignItems: 'baseline',
          gap: 6,
          borderTop: `1px solid ${palette.hairline}`,
          paddingTop: 12,
          fontSize: 13,
        }}
      >
        <b style={{ color: palette.ink }}>收款记录</b>
        <span style={{ color: palette.mute }}>{pi.receipts.length}</span>
      </div>
      {pi.receipts.length === 0 ? (
        <div style={{ color: palette.mute, fontSize: 13, marginTop: 6 }}>
          还没有收款记录。客户付款后让客户发来水单并上传。
        </div>
      ) : (
        <div style={{ display: 'grid' }}>
          {[...pi.receipts].reverse().map((r, i) => {
            const slip = r.kind === KIND.SLIP;
            const voided = r.status === 2;
            return (
              <div
                key={r.id}
                style={{
                  padding: '10px 0',
                  borderTop:
                    i > 0 ? `1px solid ${palette.hairline}` : undefined,
                  opacity: voided ? 0.6 : 1,
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  {slip ? (
                    <FileText size="1em" style={{ color: palette.mute }} />
                  ) : (
                    <Landmark size="1em" style={{ color: palette.mute }} />
                  )}
                  {/* 认领人和日期写在下一行，类型不再带「（认领）」；侧栏 340 宽，类型与金额不折行，单号放不下时省略 */}
                  <b style={{ color: palette.ink, whiteSpace: 'nowrap' }}>
                    {slip
                      ? '水单'
                      : r.paymentMethod === 'CREDIT'
                        ? '余额抵扣'
                        : r.platformOrderNo
                          ? '平台收款'
                          : '到账'}
                  </b>
                  {r.receiptNo && (
                    <button
                      type="button"
                      className="zhul-link zhul-link-doc"
                      title={r.receiptNo}
                      style={{ fontSize: 12, minWidth: 0, overflow: 'hidden' }}
                      onClick={() => history.push(`/finance/receipts/${r.id}`)}
                    >
                      <span
                        style={{
                          display: 'block',
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                          whiteSpace: 'nowrap',
                        }}
                      >
                        {r.receiptNo}
                      </span>
                    </button>
                  )}
                  {slip ? (
                    <SlipStatusPill
                      matched={r.matched}
                      paid={pi.receiptStatus === RECEIPT_STATUS.PAID}
                    />
                  ) : voided ? (
                    <Pill tone="mute">已作废</Pill>
                  ) : null}
                  <b
                    style={{
                      ...num,
                      marginLeft: 'auto',
                      whiteSpace: 'nowrap',
                      color: palette.ink,
                      textDecoration: voided ? 'line-through' : undefined,
                    }}
                  >
                    {formatAmount(r.amount, cur)}
                  </b>
                </div>
                <div
                  style={{
                    fontSize: 12,
                    color: palette.mute,
                    marginTop: 4,
                    paddingLeft: 22,
                  }}
                >
                  {r.receiptDate && (
                    <span style={{ marginRight: 6 }}>
                      {r.receiptDate.slice(5)} ·
                    </span>
                  )}
                  {r.channel === 2 && (
                    <span style={{ marginRight: 6 }}>
                      <Pill tone="gray">线上</Pill>
                    </span>
                  )}
                  {[
                    r.paymentMethodName,
                    r.claimedAt
                      ? `${r.claimedByName ?? ''} ${dayjs(r.claimedAt).format('MM-DD')} 认领`
                      : `${r.operatorName ?? ''}${slip ? '上传' : '登记'}`,
                    r.platformOrderNo ? `订单号 ${r.platformOrderNo}` : '',
                    r.payer ? `付款人 ${r.payer}` : '',
                    !slip && r.bankAccountName
                      ? `收款账户 ${r.bankAccountName}`
                      : '',
                    !slip && (r.platformFee ?? 0) > 0
                      ? `平台手续费 ${formatAmount(r.platformFee ?? 0, cur)}`
                      : '',
                    !slip && r.feeDiff > 0
                      ? `中转差额 ${formatAmount(r.feeDiff, cur)}`
                      : '',
                    slip && r.receivedAmount
                      ? `客户实付 ${formatAmount(r.receivedAmount, 'CNY')}`
                      : '',
                    !slip && r.rateSource === 6
                      ? `人民币收款 · 实收 ${formatAmount(r.netAmountCny ?? 0, 'CNY')}（折合 ${formatRate(r.exchangeRate)}）`
                      : !slip
                        ? `实收 ${formatAmount(r.netAmountCny ?? r.amountCny, 'CNY')}${r.settleStatus === 1 || r.settleStatus === 2 ? '（未结汇 · 估算）' : r.settleStatus === 3 ? '（已结汇）' : ''}`
                        : '',
                    r.note,
                    voided && r.voidReason ? `作废原因：${r.voidReason}` : '',
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                </div>
                {slip && r.files.length > 0 && (
                  <div
                    style={{
                      display: 'flex',
                      flexWrap: 'wrap',
                      gap: 10,
                      marginTop: 2,
                      paddingLeft: 22,
                    }}
                  >
                    {r.files.map((f, i) => (
                      <button
                        type="button"
                        className="zhul-link"
                        key={f.fileKey}
                        style={{ fontSize: 12 }}
                        onClick={() =>
                          filePreview.open(
                            r.files.map((x, k) => ({
                              id: k,
                              fileName: x.fileName,
                            })),
                            i,
                            (x) => piApi.slipFilePath(pi.id, r.id, x.id),
                            () =>
                              `水单 ${formatAmount(r.amount, cur)} · ${r.receiptDate ?? ''}`,
                          )
                        }
                      >
                        <Paperclip size="1em" /> {f.fileName}
                      </button>
                    ))}
                  </div>
                )}
                {!voided &&
                  ((slip && canSlip && !r.matched) ||
                    (!slip &&
                      r.paymentMethod !== 'CREDIT' &&
                      (r.voidable ?? canConfirm))) && (
                    <div style={{ marginTop: 6, paddingLeft: 22 }}>
                      {slip ? (
                        <button
                          type="button"
                          className="zhul-link"
                          style={{ fontSize: 12, color: palette.redInk }}
                          onClick={() =>
                            confirmDanger({
                              title: '删除这张水单？',
                              onOk: () =>
                                act(
                                  () => piApi.deleteSlip(pi.id, r.id),
                                  '水单已删除',
                                ),
                            })
                          }
                        >
                          删除
                        </button>
                      ) : (
                        <button
                          type="button"
                          className="zhul-link"
                          style={{ fontSize: 12, color: palette.redInk }}
                          onClick={() => setVoidReceipt(r.id)}
                        >
                          作废
                        </button>
                      )}
                    </div>
                  )}
              </div>
            );
          })}
        </div>
      )}
    </Card>
  );

  // ---------------------------------------------------------------- 横幅与预览

  // 只读是正常状态：页头右侧中性胶囊加帮助图标，不用整条横幅（规范 R8-4，UI-117）
  const lockTip = !editable && !historical && !revising && (
    <div style={{ display: 'grid', gap: 4 }}>
      {pi.status === PI_STATUS.CLOSED && (
        <div>
          {pi.closedByName ?? '—'}{' '}
          {pi.closedAt ? formatDateTime(pi.closedAt).slice(0, 16) : ''} 关闭
          {pi.closeNote ? `：${pi.closeNote}` : ''}
        </div>
      )}
      {pi.sendLogs.length > 0 && (
        <div>
          发送记录：
          {pi.sendLogs
            .map(
              (s) =>
                `${dayjs(s.sentAt).format('MM-DD HH:mm')} ${s.channelName}`,
            )
            .join(' · ')}
        </div>
      )}
      <div>
        {pi.status === PI_STATUS.CLOSED
          ? '客户回头付款时点「重新打开」'
          : pi.status === PI_STATUS.CONVERTED
            ? '已转成订单；需要修改请先取消订单'
            : pi.status === PI_STATUS.SENT
              ? pi.receiptStatus === RECEIPT_STATUS.NONE
                ? '客户还没付款时转订单需选「先采购后收款」'
                : '有水单或到账即可转成订单'
              : ''}
      </div>
    </div>
  );

  const banner = historical ? (
    <Alert
      type="info"
      showIcon
      style={{ marginBottom: 16 }}
      title={`正在查看 Rev.${v.versionNo}（只读）${v.sentAt ? `，${formatDateTime(v.sentAt).slice(0, 16)} 发送` : ''}`}
    />
  ) : orderEdit ? (
    <Alert
      type="warning"
      showIcon
      icon={<GitBranch size="1em" />}
      style={{ marginBottom: 16 }}
      title={
        <>
          修改订单{' '}
          {pi.order && (
            <Link
              to={PATHS.order(pi.order.id)}
              className="zhul-link zhul-link-doc"
            >
              {pi.order.soNo}
            </Link>
          )}
          ：发送后订单按 Rev.{pi.editingVersionNo}{' '}
          同步，订单号不变；放弃则订单不变。已向供应商下单的型号只能改单价
        </>
      }
    />
  ) : revising ? (
    <Alert
      type="warning"
      showIcon
      icon={<GitBranch size="1em" />}
      style={{ marginBottom: 16 }}
      title={`你正在修改已发送的 PI：发送前客户看到的仍是 Rev.${pi.currentVersionNo}；发送后 Rev.${pi.editingVersionNo} 成为当前版本，PI 编号不变，导出的单据上不显示版本号`}
    />
  ) : !editable ? null : (
    !pi.hasBankAccount && (
      <Alert
        type="warning"
        showIcon
        icon={<TriangleAlert size="1em" />}
        style={{ marginBottom: 16 }}
        title={`还没有 ${cur} 收款账户，PI 发送前需要选择收款账户（在「业务设置 → 资金账户」中维护）`}
      />
    )
  );

  const previewCard = (
    <Card
      style={{
        position: 'sticky',
        // 详情页头吸顶后贴在它下面（S15）
        top: STUCK_HEADER_BOTTOM + 16,
        padding: 20,
      }}
    >
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: 8,
          marginBottom: 6,
        }}
      >
        <b style={{ color: palette.ink, fontSize: 16 }}>预览</b>
        <span
          style={{
            marginLeft: 'auto',
            fontSize: 12,
            color: preview.loading ? palette.link : palette.greenInk,
          }}
        >
          {preview.loading
            ? '预览更新中…'
            : preview.updatedAt
              ? `已更新 ${dayjs(preview.updatedAt).format('HH:mm:ss')}`
              : ''}
        </span>
        <Button
          size="small"
          type="text"
          icon={<EyeOff size="1em" />}
          onClick={() => {
            setPreviewOpen(false);
            savePref(false);
          }}
        >
          收起预览
        </Button>
      </div>
      <div style={{ fontSize: 12, color: palette.mute, marginBottom: 12 }}>
        停止输入 1
        秒后自动刷新；不显示采购成本、毛利率与净利润；公章、签名来自模板
      </div>
      {!draft.buyer ? (
        <Alert type="info" showIcon title="填写买方后显示预览" />
      ) : preview.unavailable ? (
        <Alert
          type="warning"
          showIcon
          title={preview.message ?? '预览暂时不可用，不影响编辑与导出 Excel'}
        />
      ) : preview.error ? (
        <Alert type="error" showIcon title={preview.error} />
      ) : !preview.pages ? (
        <Skeleton.Node active style={{ width: '100%', height: 420 }} />
      ) : (
        <PreviewPages pages={preview.pages} title="PI 预览" />
      )}
    </Card>
  );

  // 上半：提示、版本、单据信息；下半：明细、费用与合计、来源去向（宽内容）
  const top = (
    <>
      {banner}
      {versionsCard}
      {editable ? header : readonlyHeader}
    </>
  );
  const bottom = (
    <>
      {itemsBlock}
      <div
        style={{
          display: 'flex',
          gap: 16,
          marginTop: 16,
          flexWrap: compact ? 'wrap' : 'nowrap',
        }}
      >
        {feesCard}
        {totalsCard}
      </div>
      <div style={{ marginTop: 16 }}>
        <ChainCard
          type="pi"
          id={pi.id}
          reloadKey={`${pi.status}-${pi.order?.id}`}
        />
      </div>
      {/* 备注与附件放最后；卡里是内部备注，印在 PI 上的备注在基本信息里（原型 R55） */}
      {notes && (
        <DocFilesCard
          {...INTERNAL_REMARK}
          ownerType="PI"
          files={notes.files}
          remark={notes.remark}
          editable={notes.editable}
          onRemark={(text) =>
            piApi.saveInternalRemark(pi.id, text).then(setNotes)
          }
          onAttach={(ids) => piApi.attach(pi.id, ids).then(setNotes)}
          onRemove={(fileId) =>
            piApi.removeAttachment(pi.id, fileId).then(setNotes)
          }
          onChanged={() => undefined}
          style={{ marginTop: 16, marginBottom: 0 }}
        />
      )}
    </>
  );
  const main = (
    <div style={{ minWidth: 0 }}>
      {top}
      {bottom}
    </div>
  );

  const quotationRefs = pi.quotations.map((q) => ({
    no: q.quotationNo,
    href: PATHS.quotation(q.id),
  }));

  return (
    <div>
      <PageHeader
        title={pi.piNo}
        tags={
          <>
            {/* 页头只放一个流程状态，收款状态在收款卡（ui-redesign S14） */}
            <PiStatusPill status={pi.status} />
            {revising && (
              <Pill tone="orange">正在修改 Rev.{pi.editingVersionNo}</Pill>
            )}
            {dirty && (
              <span style={{ fontSize: 12, color: palette.orange }}>
                有未保存的修改
              </span>
            )}
            {lockTip && (
              <span
                style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}
              >
                <Pill tone="gray">
                  <Lock size="1em" />
                  {pi.status === PI_STATUS.CLOSED && pi.closeReasonName
                    ? `关闭原因：${pi.closeReasonName}`
                    : '内容已锁定'}
                </Pill>
                <HelpTip title={lockTip} label="锁定说明" />
              </span>
            )}
          </>
        }
        sub={
          <>
            {pi.customerName} ·{' '}
            {hasSourceNo(quotationRefs) && (
              <>
                <SourceNos mode="inline" refs={quotationRefs} /> ·{' '}
              </>
            )}
            {pi.ownerName ?? '—'} · {formatDateTime(pi.createTime).slice(0, 16)}{' '}
            创建
          </>
        }
        extra={actions}
      />

      {compact ? (
        <div
          style={{
            display: 'grid',
            // lint-ui-ignore doc-columns: 编辑时的明细 + 预览面板，不是详情两栏，只在宽屏打开
            gridTemplateColumns: 'minmax(0, 2.3fr) minmax(340px, 1fr)',
            gap: 16,
            alignItems: 'start',
          }}
        >
          {main}
          {previewCard}
        </div>
      ) : pi.status !== PI_STATUS.DRAFT && !editable ? (
        // 照销售订单：上半两栏（右栏收款），明细等宽内容放下方通栏，1366 宽下明细不被挤出（复审 P18）
        <>
          <DocColumns side={receiptsCard} style={{ marginBottom: 16 }}>
            {top}
          </DocColumns>
          {bottom}
        </>
      ) : (
        <>
          {main}
          {pi.status !== PI_STATUS.DRAFT && (
            <div style={{ marginTop: 16 }}>{receiptsCard}</div>
          )}
        </>
      )}

      <ExportModal
        pi={pi}
        open={exportOpen}
        onClose={() => setExportOpen(false)}
        onExported={(channel) => {
          setExportOpen(false);
          message.success('文件已下载');
          if (!historical) setSentPrompt(channel);
        }}
      />
      <BargainDrawer
        pi={pi}
        open={bargainOpen}
        onClose={() => setBargainOpen(false)}
        canApply={
          !historical &&
          (pi.status === PI_STATUS.DRAFT || pi.status === PI_STATUS.SENT)
        }
        onApply={applyBargain}
      />
      <LostReasonModal
        open={closeOpen}
        title={`关闭 PI ${pi.piNo}`}
        reasonLabel="关闭原因"
        okText="关闭 PI"
        okDanger
        intro="客户最终没有付款时关闭。关闭后 PI 只读，不能再上传水单、登记到账或转订单；客户回头时可以重新打开。"
        extra={
          <Checkbox
            checked={markLost}
            onChange={(e) => setMarkLost(e.target.checked)}
            style={{ marginTop: 16 }}
          >
            同时把来源报价单标为未成交（同一原因）
            <div style={{ fontSize: 12, color: palette.mute }}>
              {pi.quotations.map((x) => x.quotationNo).join('、') || '—'}
              ；还有其他有效 PI 的报价单保持不变，询盘单随之更新
            </div>
          </Checkbox>
        }
        onClose={() => setCloseOpen(false)}
        onSubmit={async (reason, note) => {
          const res = await piApi.close(pi.id, {
            reason,
            note,
            markQuotationLost: markLost,
          });
          apply(res);
          setCloseOpen(false);
          message.success('PI 已关闭');
          for (const n of res.notices ?? []) message.info(n);
        }}
      />
      <Modal
        open={reopenOpen}
        title="重新打开 PI"
        okText="重新打开"
        onCancel={() => setReopenOpen(false)}
        confirmLoading={reopening}
        onOk={runReopen(async () => {
          try {
            apply(await piApi.reopen(pi.id, reopenUntil));
            setReopenOpen(false);
            message.success('PI 已重新打开');
          } catch (e) {
            message.error(readBizError(e).message);
          }
        })}
      >
        <p style={{ color: palette.sub }}>
          PI
          回到「已发送」，可以继续上传水单和登记到账；这次关闭时标为未成交的报价单回到「已发送」，询盘单随之回到「已报价」。
        </p>
        {reopenUntil && (
          <>
            <div
              style={{ fontSize: 13, color: palette.orange, marginBottom: 6 }}
            >
              有效期已过，顺手改一下：
            </div>
            <DatePicker
              style={{ width: '100%' }}
              value={dayjs(reopenUntil)}
              allowClear={false}
              disabledDate={(d) => d.isBefore(dayjs(), 'day')}
              onChange={(d) => d && setReopenUntil(d.format('YYYY-MM-DD'))}
              aria-label="新的有效期"
            />
          </>
        )}
      </Modal>
      <SentPromptModal
        pi={pi}
        channel={sentPrompt}
        onClose={() => setSentPrompt(undefined)}
        onConfirm={markSent}
      />
      {partyType && (
        <PartyModal
          piId={pi.id}
          type={partyType}
          open
          value={partyType === 3 ? draft.buyer : draft.consignee}
          customer={{ id: pi.customerId, name: pi.customerName }}
          buyer={draft.buyer}
          onClose={() => setPartyType(undefined)}
          onOk={(p, saveToCustomer) => {
            setDraft(
              partyType === 3
                ? { ...draft, buyer: p, saveBuyerToCustomer: saveToCustomer }
                : {
                    ...draft,
                    consignee: p,
                    saveConsigneeToCustomer: saveToCustomer,
                  },
            );
            setPartyType(undefined);
          }}
        />
      )}
      <ConvertOrderModal
        pi={pi}
        open={convertOpen}
        onClose={() => setConvertOpen(false)}
        onDone={(order) => {
          setConvertOpen(false);
          message.success(`已生成销售订单 ${order.soNo}`);
          history.push(PATHS.order(order.id));
        }}
      />
      <SlipModal
        owner={receiptOwner}
        open={slipOpen}
        onClose={() => setSlipOpen(false)}
        onDone={(res) => {
          applyReceipt(res);
          setSlipOpen(false);
        }}
      />
      <PlatformReceiptModal
        owner={receiptOwner}
        open={platformOpen}
        onClose={() => setPlatformOpen(false)}
        onDone={(res) => {
          applyReceipt(res);
          setPlatformOpen(false);
        }}
      />
      <ClaimReceiptModal
        owner={receiptOwner}
        open={claimOpen}
        onClose={() => setClaimOpen(false)}
        onDone={(res) => {
          applyReceipt(res);
          setClaimOpen(false);
        }}
      />
      <ConfirmReceiptModal
        owner={receiptOwner}
        open={receiptOpen}
        onClose={() => setReceiptOpen(false)}
        onDone={(res) => {
          applyReceipt(res);
          setReceiptOpen(false);
        }}
      />
      <ReasonModal
        danger
        open={voidReceipt != null}
        title="作废这笔到账？"
        description="作废后不计入已到账，收款状态随之重算；记录保留并标为已作废。"
        placeholder="如 金额录错"
        okText="作废"
        onClose={() => setVoidReceipt(undefined)}
        onSubmit={async (reason) => {
          try {
            applyReceipt(
              await piApi.voidReceipt(pi.id, voidReceipt as number, reason),
            );
            setVoidReceipt(undefined);
            message.success('到账已作废');
          } catch (e) {
            message.error(readBizError(e).message);
          }
        }}
      />
      <AddItemsModal
        pi={pi}
        open={addOpen}
        onClose={() => setAddOpen(false)}
        onAdded={(res) => {
          apply(res);
          setAddOpen(false);
        }}
      />
      {filePreview.node}
    </div>
  );
};

const Row: React.FC<{
  label: React.ReactNode;
  value: React.ReactNode;
  color?: string;
}> = ({ label, value, color }) => {
  const { palette } = useAppTheme();
  return (
    <div
      style={{
        display: 'flex',
        justifyContent: 'space-between',
        marginBottom: 6,
        fontSize: 13,
      }}
    >
      <span style={{ color: palette.sub }}>{label}</span>
      <span style={{ ...num, color: color ?? palette.ink, fontWeight: 600 }}>
        {value}
      </span>
    </div>
  );
};

export default PiDetail;
