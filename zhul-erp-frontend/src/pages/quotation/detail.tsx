import { history, useAccess, useParams, useSearchParams } from '@umijs/max';
import type { TableColumnsType } from 'antd';
import {
  Alert,
  App,
  Button,
  DatePicker,
  Drawer,
  Dropdown,
  Input,
  InputNumber,
  Segmented,
  Select,
  Skeleton,
  Table,
  Tooltip,
} from 'antd';
import dayjs from 'dayjs';
import {
  Ban,
  ChevronDown,
  CircleCheck,
  CircleX,
  ClipboardCopy,
  Copy,
  Download,
  Ellipsis,
  Eye,
  EyeOff,
  FileCheck,
  History,
  Lock,
  Pencil,
  Plus,
  RefreshCw,
  Send,
  Trash2,
  TriangleAlert,
  Undo2,
  Zap,
} from 'lucide-react';
import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  DescriptionInputs,
  MissingEnglishBanner,
  needsEnglish,
  useDescriptionTranslation,
} from '@/components/BilingualDescription';
import { Callout } from '@/components/Callout';
import { CellAlert } from '@/components/CellAlert';
import { useConfirmDanger } from '@/components/ConfirmDanger';
import {
  DictTextInput,
  docByline,
  IncotermInput,
  PreviewPages,
} from '@/components/DocFields';
import {
  ActualModelEditor,
  ActualModelPencil,
} from '@/components/DocFields/ActualModel';
import DocModelCell, {
  docModelColumn,
} from '@/components/DocFields/DocModelCell';
import { InfoGrid } from '@/components/DocFields/DocPage';
import { ItemRemarkText } from '@/components/DocFields/ItemRemark';
import SourceNos, { hasSourceNo } from '@/components/DocFields/SourceNos';
import {
  DocFilesCard,
  type DocNotes,
  INTERNAL_REMARK,
  PRINTED_REMARK_LABEL,
} from '@/components/DocFiles';
import { ellipsisRender } from '@/components/EllipsisText';
import {
  DICT_SALES_FEE_TYPE,
  FeeName,
  feeAmountsByName,
  newSalesFeeRow,
  type SalesFeeRow,
  SalesFeeRows,
  salesFeePayload,
  salesFeeRowError,
  toSalesFeeRow,
  useFeeTypes,
} from '@/components/FeeRows';
import {
  CardTitle,
  HelpTip,
  PageHeader,
  Panel,
  STICKY_TABLE,
  STUCK_HEADER_BOTTOM,
} from '@/components/ListLayout';
import {
  usePageTitle,
  useTabActive,
  useTabDirty,
} from '@/components/PageTabs/hooks';
import { rowAlert } from '@/components/RowAlert';
import { fillWidth, selectionLabels } from '@/components/TableColumns';
import { type DiffRow, VersionPanel } from '@/components/VersionPanel';
import {
  ConditionPill,
  useQuoteDicts,
  useWide,
} from '@/pages/inquiry/shared/components';
import { ErrorHint } from '@/pages/product/components/EmptyHint';
import { ChainCard, PATHS as SALES_PATHS } from '@/pages/sales/components';
import NewPiModal from '@/pages/sales/pi/NewPiModal';
import { type PiListItem, piApi } from '@/pages/sales/service';
import { useAppTheme } from '@/theme/AppTheme';
import { useProfitColor } from '@/theme/delta';
import { DICT_WARRANTY } from '@/utils/dict';
import {
  formatAmount,
  formatDateTime,
  formatMoney,
  formatRate,
} from '@/utils/format';
import { tableScrollX } from '@/utils/tableScroll';
import { CostCell, costChangeText } from './CostCell';
import CustomerNote from './CustomerNote';
import {
  calcLine,
  calcTotals,
  formatMargin,
  type LineResult,
  MODE_MARGIN,
  MODE_MARKUP,
  MODE_PRICE,
  round2,
} from './calc';
import {
  Card,
  CHANNEL,
  CURRENCIES,
  PATHS,
  Pill,
  QuotationStatusPill,
  STATUS,
} from './components';
import {
  AddItemsModal,
  ExportModal,
  LostReasonModal,
  SentPromptModal,
  SupplyConfirmModal,
  supplyRisks,
  TextQuoteModal,
} from './dialogs';
import {
  changeSummary,
  isTaken,
  pricingOf,
  type Taken,
  takeCost,
  undoStale,
  undoTake,
  withTaken,
} from './newCost';
import {
  nextLayoutWidth,
  quoteEditLayout,
  SIDE_GRID,
  SIDE_MIN_WIDTH,
} from './previewLayout';
import StrategyDrawer, { type StrategyRow } from './StrategyDrawer';
import {
  NO_STOCK_REASON,
  NO_STOCK_REASON_OPTIONS,
  type PreviewResult,
  type Quotation,
  type QuotationItem,
  quotationApi,
  readBizError,
  type SaveQuotation,
  type SaveQuotationItem,
} from './service';

const PREVIEW_KEY = 'zhul_quotation_preview';

interface Draft {
  currencyCode: string;
  incoterm: string;
  incotermPlace: string;
  validUntil?: string;
  remark: string;
  items: SaveQuotationItem[];
  fees: SalesFeeRow[];
}

const toDraft = (q: Quotation): Draft => ({
  currencyCode: q.currencyCode,
  incoterm: q.incoterm ?? '',
  incotermPlace: q.incotermPlace ?? '',
  validUntil: q.validUntil,
  remark: q.remark ?? '',
  items: q.items.map((i) => ({
    id: i.id,
    description: i.description ?? '',
    descriptionEn: i.descriptionEn ?? '',
    leadTime: i.leadTime,
    warranty: i.warranty,
    customerNote: i.customerNote ?? '',
    quantity: i.quantity,
    pricingMode: i.pricingMode,
    marginRate: i.marginRate ?? null,
    markupAmount: i.markupAmount ?? null,
    unitPrice: i.unitPrice,
    replacementModel: i.replacementModel ?? '',
    noStockReason: i.noStockReason || undefined,
    noStockNote: i.noStockNote ?? '',
  })),
  fees: q.fees.map(toSalesFeeRow),
});

const toSave = (d: Draft): SaveQuotation => ({
  currencyCode: d.currencyCode,
  incoterm: d.incoterm,
  incotermPlace: d.incotermPlace,
  validUntil: d.validUntil,
  remark: d.remark,
  items: d.items,
  fees: d.fees.map((f) => ({ ...salesFeePayload(f), amount: f.amount ?? 0 })),
});

/** 无货行：询价结果无货且还没有填售价（填了售价就按正常报价） */
const isNoStockLine = (src: QuotationItem, d: SaveQuotationItem) =>
  src.noStock && !((d.unitPrice ?? 0) > 0);

/** 品牌原文含中日韩文字且品牌资料里没有英文名：导出时会保留原文 */
const CJK = /[\u2e80-\u9fff]/;

const readPreviewPref = () => {
  try {
    return window.localStorage.getItem(PREVIEW_KEY) !== 'off';
  } catch {
    return true;
  }
};

const savePreviewPref = (open: boolean) => {
  try {
    window.localStorage.setItem(PREVIEW_KEY, open ? 'on' : 'off');
  } catch {
    // 无痕模式等拿不到本地存储时只是不记住
  }
};

const num: React.CSSProperties = { fontVariantNumeric: 'tabular-nums' };

// ---------------------------------------------------------------- 预览面板

type PreviewState = PreviewResult & { loading?: boolean; error?: string };

const PreviewStatus: React.FC<{ state: PreviewState }> = ({ state }) => {
  const { palette } = useAppTheme();
  return (
    <span
      style={{
        fontSize: 12,
        fontWeight: 400,
        color: state.loading ? palette.link : palette.greenInk,
      }}
    >
      {state.loading
        ? '预览更新中…'
        : state.updatedAt
          ? `已更新 ${dayjs(state.updatedAt).format('HH:mm:ss')}`
          : ''}
    </span>
  );
};

/**
 * 预览内容：并排的预览卡和窄版面的预览抽屉共用。
 * 抽屉有遮罩、打开时不能输入，不说「停止输入 1 秒后自动刷新」（hint=false）
 */
const PreviewBody: React.FC<{ state: PreviewState; hint?: boolean }> = ({
  state,
  hint = true,
}) => {
  const { palette } = useAppTheme();
  return (
    <>
      <div style={{ fontSize: 12, color: palette.mute, marginBottom: 12 }}>
        {hint
          ? '停止输入 1 秒后自动刷新，和导出的 PDF 一致；不显示采购成本价、毛利率与净利润'
          : '和导出的 PDF 一致；不显示采购成本价、毛利率与净利润'}
      </div>
      {state.unavailable ? (
        <Alert
          type="warning"
          showIcon
          title={state.message ?? '预览暂时不可用，不影响编辑与导出 Excel'}
        />
      ) : state.error ? (
        <Alert type="error" showIcon title={state.error} />
      ) : !state.pages ? (
        <Skeleton.Node active style={{ width: '100%', height: 420 }} />
      ) : (
        <PreviewPages pages={state.pages} title="报价单预览" />
      )}
    </>
  );
};

const PreviewPanel: React.FC<{
  state: PreviewState;
  onCollapse: () => void;
}> = ({ state, onCollapse }) => {
  const { palette } = useAppTheme();
  return (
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
        <span style={{ marginLeft: 'auto' }}>
          <PreviewStatus state={state} />
        </span>
        <Button
          size="small"
          type="text"
          icon={<EyeOff size="1em" />}
          onClick={onCollapse}
        >
          收起预览
        </Button>
      </div>
      <PreviewBody state={state} />
    </Card>
  );
};

// ---------------------------------------------------------------- 版本对比

/** 两个版本按询盘型号明细配对：新增、删除，以及单价、数量、小计、货况货期、质保的变化 */
const diffQuotations = (base: Quotation, next: Quotation): DiffRow[] => {
  const cur = next.currencyCode;
  const rows: DiffRow[] = [];
  const baseItems = new Map(base.items.map((i) => [i.inquiryItemId, i]));
  const nextIds = new Set(next.items.map((i) => i.inquiryItemId));
  next.items.forEach((i, idx) => {
    const b = baseItems.get(i.inquiryItemId);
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
    const change = (label: string, before: string, after: string) => {
      if (before !== after)
        rows.push({ kind: '修改', label: `${tag} ${label}`, before, after });
    };
    change('型号', b.model, i.model);
    change(
      '单价',
      formatAmount(b.unitPrice, cur),
      formatAmount(i.unitPrice, cur),
    );
    change('数量', String(b.quantity), String(i.quantity));
    change('小计', formatAmount(b.amount, cur), formatAmount(i.amount, cur));
    change(
      '货况货期',
      [b.conditionName, b.leadTimeName].filter(Boolean).join(' · ') || '—',
      [i.conditionName, i.leadTimeName].filter(Boolean).join(' · ') || '—',
    );
    change('质保', b.warranty || '—', i.warranty || '—');
    change('行备注', b.customerNote || '—', i.customerNote || '—');
  });
  base.items.forEach((b, idx) => {
    if (!nextIds.has(b.inquiryItemId))
      rows.push({
        kind: '删除',
        label: `第 ${idx + 1} 行 ${b.model}`,
        before: `${b.quantity} × ${formatAmount(b.unitPrice, cur)}`,
        after: '—',
      });
  });
  const baseFees = feeAmountsByName(base.fees);
  const nextFees = feeAmountsByName(next.fees);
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
  const term = (x: Quotation) =>
    [x.incoterm, x.incotermPlace].filter(Boolean).join(' ') || '—';
  for (const [label, before, after] of [
    ['贸易术语', term(base), term(next)],
    ['有效期至', base.validUntil || '—', next.validUntil || '—'],
    [PRINTED_REMARK_LABEL, base.remark || '—', next.remark || '—'],
  ]) {
    if (before !== after) rows.push({ kind: '修改', label, before, after });
  }
  return rows;
};

// ---------------------------------------------------------------- 页面

const QuotationDetail: React.FC = () => {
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
  const wide = useWide();
  const { leadTimeOptions } = useQuoteDicts();
  const [q, setQ] = useState<Quotation>();
  /** 内部备注与附件：单独存，改它们不重取详情、不冲掉正在编辑的草稿 */
  const [notes, setNotes] = useState<DocNotes>();
  usePageTitle(q ? `报价单 ${q.quotationNo}` : undefined, q?.quotationNo);
  const [draft, setDraft] = useState<Draft>();
  /** 取用新成本价之前的定价，撤销时放回；保存后清空 */
  const [taken, setTaken] = useState<Record<number, Taken>>({});
  const [saved, setSaved] = useState<string>('');
  const [error, setError] = useState<string>();
  const [saving, setSaving] = useState(false);
  /** 点过保存且费用行缺必填项时，在行下标出（BUS-114） */
  const [feeErrors, setFeeErrors] = useState(false);
  const salesFeeTypes = useFeeTypes(DICT_SALES_FEE_TYPE);
  const [previewOpen, setPreviewOpen] = useState(readPreviewPref);
  const [preview, setPreview] = useState<PreviewState>({});
  /** 窄版面的只读预览抽屉（R54） */
  const [drawerOpen, setDrawerOpen] = useState(false);
  // 抽屉挂在 body 上：切到别的标签页时页面只是隐藏，抽屉要跟着收起，回来再显示（同 SidePanel）
  const active = useTabActive();
  /** 版面宽度：按它判断预览能否并排、明细用不用紧凑列（R54，不按窗口断点） */
  const [layoutW, setLayoutW] = useState(0);
  const layoutObserver = useRef<ResizeObserver | undefined>(undefined);
  /** 完整列的列宽合计，渲染时更新；版面结果不变时不更新宽度要用到 */
  const fullColumnsW = useRef(0);
  // 挂上时先量一次（提交阶段、绘制前），首帧就按正确的版面显示，不先并排再收进抽屉；
  // 用回调 ref：加载失败后重试等重新挂载时也会重新量。
  // 隐藏（0 宽）时不更新、变宽有滚动条回差、版面结果不变时不更新（nextLayoutWidth）
  const layoutRef = useCallback((el: HTMLDivElement | null) => {
    layoutObserver.current?.disconnect();
    layoutObserver.current = undefined;
    if (!el) return;
    const measure = () => {
      const w = el.clientWidth;
      if (w > 0)
        setLayoutW((old) => nextLayoutWidth(old, w, fullColumnsW.current));
    };
    measure();
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    layoutObserver.current = ro;
  }, []);
  const [textOpen, setTextOpen] = useState(false);
  const [exportOpen, setExportOpen] = useState(false);
  const [sentPrompt, setSentPrompt] = useState<number>();
  /** 等待发送前确认供应的发送方式 */
  const [supplyChannel, setSupplyChannel] = useState<number>();
  const [lostOpen, setLostOpen] = useState(false);
  const [addOpen, setAddOpen] = useState(false);
  const [piOpen, setPiOpen] = useState(false);
  const [pis, setPis] = useState<PiListItem[]>([]);
  const [base, setBase] = useState<Quotation>();
  const [strategyOpen, setStrategyOpen] = useState(false);
  /** 勾选的型号行：报价策略只作用于勾选的行（不勾选时作用于全部有价型号） */
  const [selected, setSelected] = useState<number[]>([]);
  /** 正在填写真实型号的型号行 */
  const [actualEditing, setActualEditing] = useState<number>();
  /** 刚由「生成英文描述」填入英文的行 */
  const [generated, setGenerated] = useState<Set<number>>(new Set());
  const translation = useDescriptionTranslation();
  const access = useAccess();
  const previewAbort = useRef<AbortController | undefined>(undefined);

  const apply = useCallback((res: Quotation) => {
    setQ(res);
    setNotes({
      remark: res.internalRemark ?? '',
      files: res.files ?? [],
      editable: !!res.docEditable,
    });
    const d = toDraft(res);
    setTaken({});
    setDraft(d);
    setSaved(JSON.stringify(toSave(d)));
  }, []);

  const load = useCallback(async () => {
    setError(undefined);
    try {
      apply(await quotationApi.detail(id, viewVersion));
    } catch (e) {
      setError(readBizError(e).message);
    }
  }, [id, viewVersion, apply]);

  useEffect(() => {
    load();
  }, [load]);

  // 对比的基准：查看的版本之前最近的已发送版本
  const baseNo = useMemo(() => {
    if (!q) return undefined;
    const sent = q.versions
      .filter((x) => x.status === 2 && x.versionNo < q.versionNo)
      .map((x) => x.versionNo);
    return sent.length ? Math.max(...sent) : undefined;
  }, [q]);

  useEffect(() => {
    if (!q || !baseNo) {
      setBase(undefined);
      return;
    }
    quotationApi
      .detail(q.id, baseNo)
      .then(setBase)
      .catch(() => setBase(undefined));
  }, [q, baseNo]);

  // 已发送之后的报价单列出由它开出的 PI 与订单
  useEffect(() => {
    if (!q || q.status === STATUS.DRAFT) {
      setPis([]);
      return;
    }
    piApi
      .byQuotation(q.id)
      .then(setPis)
      .catch(() => setPis([]));
  }, [q]);

  const editable = !!q?.editable;
  const payload = useMemo(
    () => (draft ? JSON.stringify(toSave(draft)) : ''),
    [draft],
  );
  const dirty = editable && payload !== saved;
  const canSide = editable && layoutW >= SIDE_MIN_WIDTH;
  /** 正在显示预览：宽版面按「显示预览」偏好并排，窄版面只在打开抽屉时 */
  const previewShown = editable && (canSide ? previewOpen : drawerOpen);

  // 版面变宽到能并排时关掉抽屉，免得再变窄时自己弹出来
  useEffect(() => {
    if (canSide) setDrawerOpen(false);
  }, [canSide]);

  useEffect(() => {
    if (!dirty) return undefined;
    const warn = (e: BeforeUnloadEvent) => {
      e.preventDefault();
    };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);
  useTabDirty(dirty);

  /** 型号行的来源资料；取用了新成本价的行按新的成本价、货况、建议毛利率 */
  const itemById = useMemo(() => {
    const drafts = new Map(draft?.items.map((d) => [d.id, d]) ?? []);
    return new Map(
      q?.items.map((i) => [i.id, withTaken(i, drafts.get(i.id))]) ?? [],
    );
  }, [q, draft?.items]);
  const rate = q?.exchangeRate ?? 1;
  const currency = draft?.currencyCode ?? q?.currencyCode ?? 'USD';

  const results = useMemo(() => {
    const map = new Map<number, LineResult>();
    for (const d of draft?.items ?? []) {
      const src = itemById.get(d.id);
      map.set(
        d.id,
        calcLine({
          costPrice: src?.costPrice,
          quantity: d.quantity,
          rate,
          mode: d.pricingMode,
          marginRate: d.marginRate,
          markupAmount: d.markupAmount,
          unitPrice: d.unitPrice,
        }),
      );
    }
    return map;
  }, [draft, itemById, rate]);

  const totals = useMemo(
    () =>
      calcTotals(
        (draft?.items ?? []).map((d) => ({
          costPrice: itemById.get(d.id)?.costPrice,
          quantity: d.quantity,
          result: results.get(d.id) as LineResult,
        })),
        (draft?.fees ?? []).map((f) => f.amount ?? 0),
        rate,
      ),
    [draft, itemById, results, rate],
  );

  // 实时预览：停止输入 1 秒后请求，新请求发出时取消上一个
  // 依赖 payload（draft 的序列化）：内容不变时不重复请求；
  // 刚打开预览（抽屉、重新展开）时立即请求，不让骨架屏多停 1 秒
  const previewWasShown = useRef(false);
  useEffect(() => {
    if (!previewShown) previewWasShown.current = false;
    if (!q || !draft || !previewShown) return undefined;
    const invalid = [...results.values()].some((r) => r.error);
    if (invalid) return undefined;
    const delay = previewWasShown.current ? 1000 : 0;
    previewWasShown.current = true;
    const t = window.setTimeout(async () => {
      previewAbort.current?.abort();
      const ctrl = new AbortController();
      previewAbort.current = ctrl;
      setPreview((p) => ({ ...p, loading: true }));
      try {
        const res = await quotationApi.preview(
          q.id,
          toSave(draft),
          ctrl.signal,
        );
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
    }, delay);
    return () => window.clearTimeout(t);
  }, [payload, previewShown, q?.id]);

  const updateItem = (itemId: number, patch: Partial<SaveQuotationItem>) =>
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
    for (const d of draft?.items ?? []) {
      const r = results.get(d.id);
      if (r?.error) return `${itemById.get(d.id)?.model ?? ''}：${r.error}`;
      if (!d.quantity || d.quantity < 1)
        return `${itemById.get(d.id)?.model ?? ''}：数量需要是正整数`;
    }
    const feeErr = (draft?.fees ?? []).map(salesFeeRowError).find(Boolean);
    if (feeErr) {
      setFeeErrors(true);
      return `费用：${feeErr}`;
    }
    return undefined;
  };

  /** 保存时成本价又变了：只换掉各行的新成本价，取用过的退回原来的定价，取用后又改过的和其他没保存的内容保留 */
  const refreshCosts = async () => {
    try {
      const fresh = await quotationApi.detail(id, viewVersion);
      const costs = new Map(fresh.items.map((i) => [i.id, i.newCost]));
      const old = new Map(q?.items.map((i) => [i.id, i]));
      setQ((prev) =>
        prev
          ? {
              ...prev,
              items: prev.items.map((i) => ({
                ...i,
                newCost: costs.get(i.id),
              })),
            }
          : prev,
      );
      setDraft((prev) =>
        prev
          ? {
              ...prev,
              items: prev.items.map((d) => {
                const src = old.get(d.id);
                return src &&
                  d.costQuoteId &&
                  costs.get(d.id)?.costQuoteId !== d.costQuoteId
                  ? undoStale(src, d, taken[d.id])
                  : d;
              }),
            }
          : prev,
      );
    } catch {
      // 保存失败的原因已经提示，刷新不成功时用户可以手动刷新
    }
  };

  const save = async (
    override?: Partial<Draft>,
  ): Promise<Quotation | undefined> => {
    if (!q || !draft) return undefined;
    const err = firstError();
    if (err) {
      message.error(err);
      return undefined;
    }
    setSaving(true);
    try {
      const res = await quotationApi.save(
        q.id,
        toSave({ ...draft, ...override }),
      );
      apply(res);
      return res;
    } catch (e) {
      message.error(readBizError(e).message);
      if (draft.items.some((d) => d.costQuoteId)) await refreshCosts();
      return undefined;
    } finally {
      setSaving(false);
    }
  };

  /** 文字报价、导出、标为已发送之前先保存未保存的修改 */
  const ensureSaved = async () => (dirty ? save() : q);

  /** 三个发送入口都走这里：有供应提示的先弹确认，勾选后带 supplyConfirmed 发送 */
  const markSent = async (channel: number, supplyConfirmed = false) => {
    const current = await ensureSaved();
    if (!current) return;
    if (!supplyConfirmed && supplyRisks(current).length > 0) {
      setSentPrompt(undefined);
      setTextOpen(false);
      setSupplyChannel(channel);
      return;
    }
    try {
      const res = await quotationApi.markSent(
        current.id,
        channel,
        supplyConfirmed || undefined,
      );
      apply(res);
      setSentPrompt(undefined);
      setTextOpen(false);
      setSupplyChannel(undefined);
      message.success(
        current.status === STATUS.DRAFT
          ? '已标为已发送，询盘单变为「已报价」'
          : current.editingVersionNo
            ? `Rev.${current.editingVersionNo} 已发送，成为当前版本`
            : '已记一次发送',
      );
    } catch (e) {
      message.error(readBizError(e).message);
    }
  };

  const act = async (fn: () => Promise<Quotation>, done: string) => {
    try {
      const res = await fn();
      apply(res);
      message.success(done);
    } catch (e) {
      message.error(readBizError(e).message);
    }
  };

  const copyAsNew = async () => {
    try {
      const res = await quotationApi.copy(id);
      message.success(`已复制为新报价单 ${res.quotationNo}`);
      history.push(PATHS.detail(res.id));
    } catch (e) {
      message.error(readBizError(e).message);
    }
  };

  const recalc = async () => {
    const current = await ensureSaved();
    if (!current) return;
    act(() => quotationApi.recalcRate(current.id), '已按新汇率重算');
  };

  /** 切换查看的版本；不传时回到默认版本（修改中的，没有时为当前版本） */
  const showVersion = (v?: number) => {
    const next = new URLSearchParams(search);
    if (v) next.set('version', String(v));
    else next.delete('version');
    setSearch(next);
  };

  const revise = async () => {
    if (!q) return;
    if (q.activePiNo) {
      modal.confirm({
        title: '不能出新版本',
        content: `这张报价单已开出 PI ${q.activePiNo}，客户已经按 PI 在走付款。需要改价或改数量，请在 PI 上点「修改」出 PI 新版本；要另起一张报价单可以「复制为新报价单」。`,
        okText: '打开 PI',
        cancelText: '复制为新报价单',
        onOk: () => q.activePiId && history.push(SALES_PATHS.pi(q.activePiId)),
        onCancel: (close) => {
          if (typeof close === 'function') close();
          copyAsNew();
        },
      });
      return;
    }
    try {
      const res = await quotationApi.revise(q.id);
      showVersion();
      apply(res);
      message.success(`已生成 Rev.${res.versionNo}，改好后标为已发送`);
    } catch (e) {
      message.error(readBizError(e).message);
    }
  };

  if (error) return <ErrorHint page message={error} onRetry={load} />;
  if (!q || !draft) return <Skeleton active paragraph={{ rows: 12 }} />;

  const revising = editable && q.status === STATUS.SENT;
  const historical = q.versionNo !== (q.editingVersionNo ?? q.currentVersionNo);
  const removeItem = (itemId: number) => {
    if (draft.items.length <= 1) {
      message.warning('报价单至少保留一个型号；不需要的话可以删除整张草稿');
      return;
    }
    setDraft({ ...draft, items: draft.items.filter((i) => i.id !== itemId) });
  };

  // ---------------------------------------------------------------- 取用新成本价

  /** 有新成本价、还没取用的行（用没取用过的原始资料比较） */
  const srcById = new Map(q.items.map((i) => [i.id, i]));
  const untaken = draft.items.flatMap((d) => {
    const src = srcById.get(d.id);
    return src?.newCost && !isTaken(src, d) ? [src] : [];
  });
  const take = (ids: number[]) => {
    const rows = draft.items.filter((d) => ids.includes(d.id));
    setTaken((prev) => ({
      ...prev,
      ...Object.fromEntries(rows.map((d) => [d.id, pricingOf(d)])),
    }));
    setDraft({
      ...draft,
      items: draft.items.map((d) => {
        const src = srcById.get(d.id);
        return src && ids.includes(d.id) ? takeCost(src, d) : d;
      }),
    });
  };
  const untake = (itemId: number) =>
    setDraft({
      ...draft,
      items: draft.items.map((d) =>
        d.id === itemId ? undoTake(d, taken[itemId]) : d,
      ),
    });

  // ---------------------------------------------------------------- 报价策略

  const pricedIds = new Set(
    draft.items
      .filter((d) => {
        const src = itemById.get(d.id);
        return src?.costPrice != null && !isNoStockLine(src, d);
      })
      .map((d) => d.id),
  );
  const chosen = selected.filter((x) => pricedIds.has(x));
  const strategyRows: StrategyRow[] = draft.items
    .filter((d) =>
      chosen.length ? chosen.includes(d.id) : pricedIds.has(d.id),
    )
    .map((d) => {
      const src = itemById.get(d.id) as QuotationItem;
      return {
        id: d.id,
        model: src.model,
        costPrice: src.costPrice as number,
        quantity: d.quantity,
        floorMargin: src.floorMargin,
        unitPrice: results.get(d.id)?.unitPrice ?? 0,
      };
    });
  const applyStrategy = (prices: Map<number, number>) => {
    setDraft({
      ...draft,
      items: draft.items.map((i) =>
        prices.has(i.id)
          ? {
              ...i,
              pricingMode: MODE_PRICE,
              unitPrice: prices.get(i.id),
              marginRate: null,
              markupAmount: null,
            }
          : i,
      ),
    });
    setStrategyOpen(false);
    // lint-ui-ignore filler-maybe: 只改了草稿，提醒还要保存
    message.success(`已按报价策略更新 ${prices.size} 个型号的售价，保存后生效`);
  };
  // 缺英文描述：导出会退回中文，可一键生成
  const missingEnglish = draft.items.filter(
    (d) => (d.description ?? '').trim() && needsEnglish(d.descriptionEn),
  );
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
  const untranslated = [
    ...new Set(
      q.items
        .filter(
          (i) => CJK.test(i.brand ?? '') && (i.brandEn ?? i.brand) === i.brand,
        )
        .map((i) => i.brand),
    ),
  ];

  // ---------------------------------------------------------------- 型号表格

  const pricingCell = (
    d: SaveQuotationItem,
    src: QuotationItem,
    r: LineResult,
  ) => {
    if (src.costPrice == null) {
      return (
        <span style={{ color: palette.mute, fontSize: 12 }}>
          {src.noStock
            ? isNoStockLine(src, d)
              ? '无货 · 不报价，填售价可改为报价'
              : '无货后找到货源，按填的售价报价'
            : '没有采购成本价，直接填售价'}
        </span>
      );
    }
    const markupMode = d.pricingMode === MODE_MARKUP;
    const shownMargin =
      d.pricingMode === MODE_MARGIN ? d.marginRate : r.marginRate;
    const restorable =
      src.suggestedMargin != null &&
      (d.pricingMode !== MODE_MARGIN || d.marginRate !== src.suggestedMargin);
    const below =
      src.floorMargin != null &&
      r.marginRate != null &&
      r.marginRate < src.floorMargin;
    return (
      <div style={{ display: 'grid', gap: 4 }}>
        <Segmented
          aria-label="定价方式"
          size="small"
          value={markupMode ? 'markup' : 'margin'}
          onChange={(v) => {
            if (v === 'markup') {
              updateItem(d.id, {
                pricingMode: MODE_MARKUP,
                markupAmount: Math.max(
                  0,
                  round2(r.unitPriceCny - (src.costPrice ?? 0)),
                ),
              });
            } else {
              updateItem(d.id, {
                pricingMode: MODE_MARGIN,
                marginRate: r.marginRate ?? src.suggestedMargin ?? null,
              });
            }
          }}
          options={[
            { value: 'margin', label: '毛利率' },
            { value: 'markup', label: '加价' },
          ]}
        />
        {markupMode ? (
          <InputNumber
            size="small"
            prefix="+ CNY"
            min={0}
            precision={2}
            value={d.markupAmount}
            onChange={(v) =>
              updateItem(d.id, { pricingMode: MODE_MARKUP, markupAmount: v })
            }
            style={{ width: '100%' }}
            aria-label="加价金额"
          />
        ) : (
          <InputNumber
            size="small"
            suffix="%"
            min={0}
            precision={2}
            value={shownMargin}
            status={below || r.error ? 'error' : undefined}
            onChange={(v) =>
              updateItem(d.id, { pricingMode: MODE_MARGIN, marginRate: v })
            }
            style={{ width: '100%' }}
            aria-label="毛利率"
          />
        )}
        <span style={{ fontSize: 12, color: palette.mute }}>
          {markupMode
            ? `按加价 · 毛利率 ${formatMargin(r.marginRate)}`
            : `依据：${src.suggestBasis || '—'}`}
        </span>
        {restorable && (
          <button
            type="button"
            className="zhul-link"
            style={{ fontSize: 12 }}
            onClick={() =>
              updateItem(d.id, {
                pricingMode: MODE_MARGIN,
                marginRate: src.suggestedMargin ?? null,
              })
            }
          >
            恢复建议毛利率（{formatMargin(src.suggestedMargin)}）
          </button>
        )}
        {below && (
          <CellAlert>低于红线 {formatMargin(src.floorMargin)}</CellAlert>
        )}
        {r.error && <CellAlert tone="error">{r.error}</CellAlert>}
      </div>
    );
  };

  /** 无货行：选原因（决定客户看到的英文），停产有替代型号填替代型号，其他填英文说明 */
  const noStockEditor = (d: SaveQuotationItem) => {
    const reason = d.noStockReason ?? NO_STOCK_REASON.OUT;
    const customerSees =
      reason === NO_STOCK_REASON.DISCONTINUED
        ? 'Discontinued'
        : reason === NO_STOCK_REASON.REPLACEMENT
          ? `No stock, Discontinued, replacement: ${d.replacementModel?.trim() || '…'}`
          : reason === NO_STOCK_REASON.OTHER
            ? d.noStockNote?.trim() || '…'
            : 'No stock';
    return (
      <div style={{ marginTop: 6, display: 'grid', gap: 4 }}>
        <Select
          size="small"
          value={reason}
          aria-label="无货原因"
          onChange={(v) => updateItem(d.id, { noStockReason: v })}
          options={NO_STOCK_REASON_OPTIONS.map((o) => ({
            value: o.value,
            label: o.label,
            customer: o.customer,
          }))}
          optionRender={(o) => (
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                gap: 12,
              }}
            >
              <span>{o.label}</span>
              <span style={{ color: palette.mute }}>{o.data.customer}</span>
            </div>
          )}
          popupMatchSelectWidth={300}
        />
        {reason === NO_STOCK_REASON.REPLACEMENT && (
          <Input
            size="small"
            placeholder="替代型号（必填）"
            value={d.replacementModel}
            maxLength={128}
            status={d.replacementModel?.trim() ? undefined : 'warning'}
            onChange={(e) =>
              updateItem(d.id, { replacementModel: e.target.value })
            }
            aria-label="替代型号"
          />
        )}
        {reason === NO_STOCK_REASON.OTHER && (
          <Input
            size="small"
            placeholder="给客户看的英文说明（必填）"
            value={d.noStockNote}
            maxLength={100}
            status={d.noStockNote?.trim() ? undefined : 'warning'}
            onChange={(e) => updateItem(d.id, { noStockNote: e.target.value })}
            aria-label="无货说明"
          />
        )}
        <span style={{ fontSize: 12, color: palette.mute }}>
          客户看到：{customerSees}
        </span>
      </div>
    );
  };

  /** 只读时无货行的原因 */
  const noStockSummary = (src: QuotationItem) => {
    const reason =
      src.noStockReason ||
      (src.replacementModel
        ? NO_STOCK_REASON.REPLACEMENT
        : NO_STOCK_REASON.OUT);
    if (reason === NO_STOCK_REASON.REPLACEMENT && src.replacementModel) {
      return `停产，替代型号：${src.replacementModel}`;
    }
    if (reason === NO_STOCK_REASON.OTHER && src.noStockNote) {
      return `其他：${src.noStockNote}`;
    }
    return reason === NO_STOCK_REASON.DISCONTINUED ? '已停产' : '暂时缺货';
  };

  /** 品牌：英文名与中文名不同时注明导出用的英文名 */
  const brandText = (src: QuotationItem) =>
    src.brandEn && src.brandEn !== src.brand
      ? `${src.brand}（导出为 ${src.brandEn}）`
      : src.brand;

  /** 采购填的内部无货原因：只在系统内显示，不进导出与文字报价 */
  const internalNoStock = (src: QuotationItem) =>
    src.sourcingNoStockReasonName != null && (
      <div style={{ fontSize: 12, color: palette.mute }}>
        内部：
        {[src.sourcingNoStockReasonName || '未填原因', src.sourcingNoStockNote]
          .filter(Boolean)
          .join(' · ')}
      </div>
    );

  const saveActual = async (src: QuotationItem, value: string) => {
    if (!q) return;
    const res = await quotationApi.saveActualModel(q.id, src.id, value);
    setQ((prev) =>
      prev
        ? {
            ...prev,
            items: prev.items.map((i) =>
              i.id === src.id
                ? {
                    ...i,
                    model: res.docModel,
                    customerModel: res.customerModel,
                  }
                : i,
            ),
          }
        : prev,
    );
    setActualEditing(undefined);
    message.success(value ? '真实型号已保存' : '真实型号已清空');
  };

  const modelCell = (src: QuotationItem, d?: SaveQuotationItem) => (
    <DocModelCell
      model={src.model}
      brand={src.brand}
      orderCode={src.orderCode}
      productId={src.productId}
      candidate={src.productCandidate}
      customerModel={src.customerModel}
      updatedTo={src.modelUpdatedTo}
      suffix={
        d && src.inquiryItemId && actualEditing !== src.id ? (
          <ActualModelPencil onClick={() => setActualEditing(src.id)} />
        ) : undefined
      }
    >
      <ItemRemarkText text={src.itemRemark} />
      {d && actualEditing === src.id && (
        <ActualModelEditor
          initial={src.customerModel ? src.model : ''}
          hint="保存后写回询盘，这张草稿和其他还没发出的单据立即换成真实型号。"
          onSave={(v) => saveActual(src, v)}
          onCancel={() => setActualEditing(undefined)}
        />
      )}
      {/* 并排预览时只剩型号一列，品牌、品类缩到型号下面 */}
      {compact && (
        <div style={{ fontSize: 12, color: palette.mute }}>
          {[brandText(src), src.category].filter(Boolean).join(' · ')}
        </div>
      )}
      {src.pendingAsNoStock &&
        (d ? isNoStockLine(src, d) : src.noStockLine) && (
          <div style={{ fontSize: 12, color: palette.orange }}>
            未回价，按无货报
          </div>
        )}
      {src.noStock &&
        (d
          ? isNoStockLine(src, d) && noStockEditor(d)
          : src.noStockLine && (
              <div style={{ fontSize: 12, color: palette.orange }}>
                {noStockSummary(src)}
              </div>
            ))}
      {(d ? isNoStockLine(src, d) : src.noStockLine) && internalNoStock(src)}
      {/* 有价格的停产替代行：采购标了停产并给了替代型号，客户单据会提示（清空后保存即不再提示） */}
      {d
        ? !isNoStockLine(src, d) &&
          (src.replacementModel || d.replacementModel) && (
            <div
              style={{
                marginTop: 6,
                display: 'flex',
                gap: 6,
                alignItems: 'center',
              }}
            >
              <Pill tone="orange">停产</Pill>
              <Input
                size="small"
                prefix="替代"
                placeholder="清空后不提示客户"
                value={d.replacementModel}
                maxLength={128}
                allowClear
                style={{ maxWidth: 260 }}
                onChange={(e) =>
                  updateItem(d.id, { replacementModel: e.target.value })
                }
                aria-label="替代型号"
              />
            </div>
          )
        : !src.noStockLine &&
          src.replacementModel && (
            <div style={{ fontSize: 12, color: palette.orange }}>
              停产 · 替代 {src.replacementModel}
            </div>
          )}
      {src.hints.map((h) => (
        <span key={h} style={{ display: 'inline-block', marginTop: 4 }}>
          <Pill tone="orange">{h}</Pill>
        </span>
      ))}
      {(src.supplyHints ?? []).map((h) => (
        <span
          key={`supply-${h}`}
          style={{ display: 'inline-block', marginTop: 4, marginRight: 6 }}
        >
          <Pill tone="orange">{h}</Pill>
        </span>
      ))}
      {d && (d.description ?? '').trim() && needsEnglish(d.descriptionEn) && (
        <span style={{ display: 'inline-block', marginTop: 4 }}>
          <Pill tone="orange">缺英文描述</Pill>
        </span>
      )}
    </DocModelCell>
  );

  /** 品牌、品类列的取值；品牌注明导出用的英文名 */
  const metaOf = (src?: QuotationItem) =>
    src && { ...src, brand: brandText(src) };

  /** 编辑态明细列；compact 为紧凑列（版面放不下完整列时，R54） */
  const editColumnsFor = (
    compact: boolean,
  ): TableColumnsType<SaveQuotationItem> => [
    {
      title: '#',
      fixed: 'left' as const,
      key: 'no',
      width: 44,
      render: (_, __, i) => i + 1,
    },
    docModelColumn<SaveQuotationItem>(
      (d) => metaOf(itemById.get(d.id)),
      {
        title: '型号',
        key: 'model',
        // 紧凑列时型号列吃掉多出的宽度（R54）
        ...(compact ? fillWidth(170) : { width: 220 }),
        render: (_, d) => modelCell(itemById.get(d.id) as QuotationItem, d),
      },
      !compact,
    ),
    ...(compact
      ? []
      : ([
          {
            title: '货况 · 货期',
            key: 'cond',
            width: 140,
            render: (_: unknown, d: SaveQuotationItem) => (
              <div style={{ display: 'grid', gap: 4 }}>
                <ConditionPill value={itemById.get(d.id)?.itemCondition} />
                <Select
                  size="small"
                  value={d.leadTime || undefined}
                  placeholder="货期"
                  options={leadTimeOptions}
                  onChange={(v) => updateItem(d.id, { leadTime: v ?? 0 })}
                  allowClear
                  aria-label="对客户的货期"
                />
              </div>
            ),
          },
          {
            title: '质保',
            key: 'warranty',
            width: 100,
            render: (_: unknown, d: SaveQuotationItem) => (
              <DictTextInput
                size="small"
                dictType={DICT_WARRANTY}
                value={d.warranty}
                onChange={(v) => updateItem(d.id, { warranty: v })}
                ariaLabel="质保"
              />
            ),
          },
        ] as TableColumnsType<SaveQuotationItem>)),
    {
      title: '数量',
      key: 'qty',
      width: compact ? 68 : 84,
      render: (_, d) => (
        <InputNumber
          size="small"
          min={1}
          precision={0}
          value={d.quantity}
          onChange={(v) => updateItem(d.id, { quantity: v ?? 0 })}
          style={{ width: '100%' }}
          aria-label="数量"
        />
      ),
    },
    {
      title: '采购成本价',
      key: 'cost',
      // 有新成本价时要放下「新价 + 取用」和货况、货期的变化
      width: q.items.some((i) => i.newCost) ? 168 : compact ? 116 : 130,
      align: 'right',
      render: (_, d) => {
        const src = srcById.get(d.id) as QuotationItem;
        const r = results.get(d.id) as LineResult;
        return (
          <CostCell
            src={src}
            draft={d}
            foreign={
              currency === 'CNY' || r.costPriceForeign == null
                ? undefined
                : formatAmount(r.costPriceForeign, currency)
            }
            onTake={() => take([d.id])}
            onUndo={() => untake(d.id)}
          />
        );
      },
    },
    {
      title: '定价方式',
      key: 'pricing',
      width: compact ? 150 : 190,
      render: (_, d) =>
        pricingCell(
          d,
          itemById.get(d.id) as QuotationItem,
          results.get(d.id) as LineResult,
        ),
    },
    {
      title: '售价',
      key: 'price',
      width: compact ? 132 : 150,
      render: (_, d) => {
        const r = results.get(d.id) as LineResult;
        const src = itemById.get(d.id) as QuotationItem;
        const below =
          src.floorMargin != null &&
          r.marginRate != null &&
          r.marginRate < src.floorMargin;
        return (
          <div style={{ display: 'grid', gap: 4 }}>
            <InputNumber
              size="small"
              prefix={currency}
              min={0}
              precision={2}
              value={
                isNoStockLine(src, d)
                  ? null
                  : d.pricingMode === MODE_PRICE
                    ? d.unitPrice
                    : r.unitPrice
              }
              placeholder={isNoStockLine(src, d) ? '不报价' : undefined}
              status={
                below || (src.costPrice == null && !r.unitPrice && !src.noStock)
                  ? 'error'
                  : undefined
              }
              onChange={(v) =>
                updateItem(d.id, { pricingMode: MODE_PRICE, unitPrice: v })
              }
              style={{ width: '100%' }}
              aria-label="外币售价"
            />
            {currency !== 'CNY' && (
              <span style={{ ...num, fontSize: 12, color: palette.mute }}>
                {formatAmount(r.unitPriceCny, 'CNY')}
              </span>
            )}
          </div>
        );
      },
    },
    {
      title: compact ? '小计 · 净利润' : '小计',
      key: 'amount',
      width: compact ? 124 : 130,
      // 紧凑列仍放不下时横向滚动，小计 · 净利润固定在右（R54）
      fixed: compact ? 'right' : undefined,
      align: 'right',
      render: (_, d) => {
        const r = results.get(d.id) as LineResult;
        const src = itemById.get(d.id) as QuotationItem;
        if (isNoStockLine(src, d)) {
          return (
            <span style={{ fontSize: 12, color: palette.mute }}>
              不计入合计
            </span>
          );
        }
        return (
          <div style={num}>
            <b>{formatAmount(r.amount, currency)}</b>
            {compact && r.netProfit != null && (
              <div
                style={{
                  fontSize: 12,
                  color: profitOf(r.netProfit),
                }}
              >
                {formatAmount(r.netProfit, currency)}
              </div>
            )}
          </div>
        );
      },
    },
    {
      title: `净利润（${currency}）`,
      key: 'profit',
      width: 130,
      align: 'right',
      hidden: compact,
      render: (_, d) => {
        const r = results.get(d.id) as LineResult;
        if (r.netProfit == null)
          return <span style={{ color: palette.mute }}>—</span>;
        const color = profitOf(r.netProfit);
        return (
          <div style={{ ...num, color }}>
            {formatMoney(r.netProfit)}
            {currency !== 'CNY' && (
              <div style={{ fontSize: 12, color: palette.mute }}>
                {formatAmount(r.netProfitCny, 'CNY')}
              </div>
            )}
          </div>
        );
      },
    },
    {
      title: '',
      key: 'del',
      width: 44,
      fixed: compact ? 'right' : undefined,
      render: (_, d) => (
        <Tooltip title="移出这张报价单">
          <Button
            size="small"
            type="text"
            icon={<Trash2 size="1em" />}
            aria-label="删除型号行"
            onClick={() => removeItem(d.id)}
          />
        </Tooltip>
      ),
    },
  ];

  fullColumnsW.current = tableScrollX(editColumnsFor(false));
  const layout = quoteEditLayout(layoutW, previewOpen, fullColumnsW.current);
  /** 预览与明细并排（宽版面且「显示预览」开着） */
  const side = editable && layout.side;
  /** 明细用紧凑列（版面放不下完整列时） */
  const compact = editable && layout.compact;
  const editColumns = editColumnsFor(compact);

  const viewColumns: TableColumnsType<QuotationItem> = [
    {
      title: '#',
      fixed: 'left' as const,
      key: 'no',
      width: 44,
      render: (_, __, i) => i + 1,
    },
    docModelColumn<QuotationItem>(metaOf, {
      title: '型号',
      key: 'model',
      width: 220,
      render: (_, r) => modelCell(r),
    }),
    { title: '数量', dataIndex: 'quantity', width: 70, align: 'right' },
    {
      title: '单价',
      key: 'price',
      width: 120,
      align: 'right',
      render: (_, r) =>
        r.noStockLine ? (
          <Pill tone="gray">无货</Pill>
        ) : (
          <span style={num}>{formatAmount(r.unitPrice, q.currencyCode)}</span>
        ),
    },
    {
      title: '小计',
      key: 'amount',
      width: 130,
      align: 'right',
      render: (_, r) =>
        r.noStockLine ? (
          <span style={{ fontSize: 12, color: palette.mute }}>不计入合计</span>
        ) : (
          <b style={num}>{formatAmount(r.amount, q.currencyCode)}</b>
        ),
    },
    ...((q.status === STATUS.WON || q.status === STATUS.PARTIAL
      ? [
          {
            title: '成交',
            key: 'won',
            width: 90,
            render: (_: unknown, r: QuotationItem) =>
              r.won ? (
                <Pill tone="green">已成交</Pill>
              ) : (
                <Pill tone="mute">未成交</Pill>
              ),
          },
        ]
      : []) as TableColumnsType<QuotationItem>),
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
      title: '净利润',
      key: 'profit',
      width: 130,
      align: 'right',
      render: (_, r) =>
        r.netProfit == null ? (
          '—'
        ) : (
          <span style={{ ...num, color: profitOf(r.netProfit) }}>
            {formatAmount(r.netProfit, q.currencyCode)}
          </span>
        ),
    },
    {
      title: '货况',
      key: 'cond',
      width: 110,
      render: (_, r) => <ConditionPill value={r.itemCondition} />,
    },
    { title: '货期', dataIndex: 'leadTimeName', width: 100 },
    { title: '质保', dataIndex: 'warranty', width: 90 },
    {
      title: '备注',
      width: 180,
      render: ellipsisRender,
      dataIndex: 'customerNote',
      ellipsis: true,
    },
    {
      title: '描述',
      width: 240,
      render: ellipsisRender,
      dataIndex: 'description',
      ellipsis: true,
    },
  ];

  // ---------------------------------------------------------------- 顶部操作

  const sentMenu = {
    items: [
      { key: String(CHANNEL.TEXT), label: '通过文字发送' },
      { key: String(CHANNEL.PDF), label: '发送了 PDF' },
      { key: String(CHANNEL.IMAGE), label: '发送了图片' },
      { key: String(CHANNEL.EXCEL), label: '发送了 Excel' },
    ],
    onClick: ({ key }: { key: string }) => markSent(Number(key)),
  };

  // 页头操作（照销售订单详情 B1）：每个页头一个主按钮；常用的次要操作为文字按钮；放弃版本、作废、标为未成交收进「更多」
  const textBtn = (
    label: React.ReactNode,
    icon: React.ReactNode,
    onClick: () => void,
  ) => (
    <Button
      type="text"
      icon={icon}
      style={{ color: palette.link }}
      onClick={onClick}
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
      onClick: () => void;
    }[],
  ) =>
    items.length > 0 && (
      <Dropdown
        trigger={['click']}
        placement="bottomRight"
        menu={{
          items: items.map(({ onClick: _, ...it }) => it),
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

  // 页头按 C8（UI-139）：一个主按钮 + 文字报价、导出两个文字按钮，其余收进「更多」。
  // 报价策略挪到型号明细卡头（策略作用于明细，选中时只作用于选中行）；预览收起后从「更多」重新打开（展开时预览卡自带收起）
  const actions = editable ? (
    <>
      {textBtn('文字报价', <ClipboardCopy size={16} />, async () => {
        if (await ensureSaved()) setTextOpen(true);
      })}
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
        // 宽版面收起后重新并排展开预览（记住偏好）；窄版面的入口只在型号明细卡头「预览报价单」（R54）
        ...(canSide && !previewOpen
          ? [
              {
                key: 'preview',
                label: '显示预览',
                icon: <Eye size={16} />,
                onClick: () => {
                  setPreviewOpen(true);
                  savePreviewPref(true);
                },
              },
            ]
          : []),
        ...(revising
          ? [
              {
                key: 'abandon',
                label: '放弃这个版本',
                icon: <Undo2 size={16} />,
                danger: true,
                onClick: () =>
                  confirmDanger({
                    title: `放弃 Rev.${q.editingVersionNo}？`,
                    content: `放弃后回到 Rev.${q.currentVersionNo}，这次的修改不保留。`,
                    okText: '放弃',
                    onOk: () =>
                      act(() => quotationApi.abandon(q.id), '已放弃这个版本'),
                  }),
              },
            ]
          : []),
      ])}
      <Dropdown menu={sentMenu} trigger={['click']}>
        <Button type="primary" icon={<Send size={16} />}>
          {revising ? `发送 Rev.${q.editingVersionNo}` : '标为已发送'}{' '}
          <ChevronDown size={14} aria-hidden />
        </Button>
      </Dropdown>
    </>
  ) : (
    <>
      {textBtn('文字报价', <ClipboardCopy size={16} />, () =>
        setTextOpen(true),
      )}
      {textBtn('导出', <Download size={16} />, () => setExportOpen(true))}
      {moreMenu([
        ...(q.status === STATUS.SENT && !historical
          ? [
              {
                key: 'revise',
                label: '修改（出新版本）',
                icon: <Pencil size={16} />,
                onClick: revise,
              },
            ]
          : []),
        {
          key: 'copy',
          label: '复制为新报价单',
          icon: <Copy size={16} />,
          onClick: copyAsNew,
        },
        ...(q.status === STATUS.SENT && !historical
          ? [
              {
                key: 'lost',
                label: '标为未成交',
                icon: <CircleX size={16} />,
                onClick: () => setLostOpen(true),
              },
              {
                key: 'void',
                label: '作废',
                icon: <Ban size={16} />,
                danger: true,
                onClick: () =>
                  confirmDanger({
                    title: '作废这张报价单？',
                    content:
                      '作废后不能恢复；如果只是价格要调整，用「复制为新报价单」更合适。',
                    okText: '作废',
                    onOk: () =>
                      act(
                        () => quotationApi.voidQuotation(q.id),
                        '报价单已作废',
                      ),
                  }),
              },
            ]
          : []),
      ])}
      {historical && (
        <Button type="primary" onClick={() => showVersion()}>
          回到 Rev.{q.editingVersionNo ?? q.currentVersionNo}
        </Button>
      )}
      {(q.status === STATUS.SENT || q.status === STATUS.PARTIAL) &&
        !historical &&
        access.salesPi && (
          <Button
            type="primary"
            icon={<FileCheck size={16} />}
            onClick={() => setPiOpen(true)}
          >
            {q.status === STATUS.PARTIAL ? '就未成交的型号开 PI' : '开 PI'}
          </Button>
        )}
    </>
  );

  // ---------------------------------------------------------------- 渲染

  const fees = draft.fees;
  const setFees = (next: Draft['fees']) => setDraft({ ...draft, fees: next });

  const header = (
    <Card style={{ marginBottom: 16, padding: 20 }}>
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: side
            ? '2fr 1fr 1.4fr'
            : '2.2fr 1fr 1.4fr 1.4fr 1fr',
          gap: 16,
        }}
      >
        <div>
          <div style={{ fontSize: 13, color: palette.sub, marginBottom: 6 }}>
            客户
          </div>
          <div
            style={{
              height: 32,
              display: 'flex',
              alignItems: 'center',
              gap: 8,
              color: palette.ink,
              fontWeight: 600,
            }}
          >
            {q.customerName}
            {q.customerType === 2 && <Pill tone="purple">老客户</Pill>}
          </div>
        </div>
        <div>
          <div style={{ fontSize: 13, color: palette.sub, marginBottom: 6 }}>
            报价币种{' '}
            <HelpTip
              title={
                revising
                  ? '新版本不能改币种，要换币种请复制为新报价单'
                  : '默认取客户币种'
              }
            />
          </div>
          <Select
            style={{ width: '100%' }}
            value={draft.currencyCode}
            disabled={revising}
            options={CURRENCIES.map((c) => ({ value: c, label: c }))}
            onChange={(v) => {
              // 换币种要取该币种的系统汇率：立即保存，由后端带回新汇率
              save({ currencyCode: v }).then(
                (r) =>
                  r && message.success(`已切换为 ${v}，汇率按系统汇率更新`),
              );
            }}
            aria-label="报价币种"
          />
        </div>
        <div>
          <div style={{ fontSize: 13, color: palette.sub, marginBottom: 6 }}>
            汇率（1 {currency} = CNY）{' '}
            <HelpTip
              title={`系统汇率，在系统管理中维护${q.rateTime ? `；${formatDateTime(q.rateTime).slice(0, 16)} 更新` : ''}`}
            />
          </div>
          <Input
            value={formatRate(rate)}
            readOnly
            prefix={<Lock size="1em" />}
            suffix={
              <span style={{ color: palette.mute, fontSize: 12 }}>
                系统汇率
              </span>
            }
            aria-label="汇率"
          />
        </div>
        <div>
          <div style={{ fontSize: 13, color: palette.sub, marginBottom: 6 }}>
            贸易术语
          </div>
          <IncotermInput
            incoterm={draft.incoterm}
            place={draft.incotermPlace}
            customerCountry={q.customerCountry}
            onChange={(incoterm, incotermPlace) =>
              setDraft({ ...draft, incoterm, incotermPlace })
            }
          />
        </div>
        <div>
          <div style={{ fontSize: 13, color: palette.sub, marginBottom: 6 }}>
            有效期至 <HelpTip title="新建时默认 15 天" />
          </div>
          <DatePicker
            style={{ width: '100%' }}
            value={draft.validUntil ? dayjs(draft.validUntil) : null}
            onChange={(v) =>
              setDraft({
                ...draft,
                validUntil: v ? v.format('YYYY-MM-DD') : undefined,
              })
            }
            aria-label="有效期至"
          />
        </div>
      </div>
      <div style={{ marginTop: 12 }}>
        <div style={{ fontSize: 13, color: palette.sub, marginBottom: 6 }}>
          {PRINTED_REMARK_LABEL}
        </div>
        <Input
          value={draft.remark}
          maxLength={500}
          onChange={(e) => setDraft({ ...draft, remark: e.target.value })}
          aria-label={PRINTED_REMARK_LABEL}
        />
      </div>
    </Card>
  );

  // 已发送、锁定等只读状态：用 InfoGrid 显示同一组表头字段，位置和编辑态一致（UI-139 第 6 批 C14，原来只读态完全看不到）
  // 已发送、等客户回复的才提示过期；成交、作废后有效期不再有意义
  const expiredDays =
    q.validUntil && q.status === STATUS.SENT
      ? dayjs().startOf('day').diff(dayjs(q.validUntil), 'day')
      : 0;
  const readonlyHeader = (
    <InfoGrid
      title="报价信息"
      items={[
        // rateTime 是取用的系统汇率的更新时间（不是锁定时间），与编辑态帮助一致写「更新」；
        // 人民币报价汇率恒为 1，不显示（本位币不显示与金额相同的字段，复审补）
        q.currencyCode === 'CNY'
          ? { label: '币种', value: q.currencyCode }
          : {
              label: '币种 · 汇率',
              value: `${q.currencyCode} · ${formatRate(rate)}${q.rateTime ? `（${formatDateTime(q.rateTime).slice(0, 16)} 更新）` : ''}`,
            },
        {
          label: '贸易术语',
          value: q.incoterm
            ? [q.incoterm, q.incotermPlace].filter(Boolean).join(' ')
            : undefined,
        },
        {
          label: '有效期至',
          value: q.validUntil && (
            <>
              {q.validUntil}
              {expiredDays > 0 && (
                <span style={{ color: palette.orange }}>
                  {' '}
                  · 已过期 {expiredDays} 天
                </span>
              )}
            </>
          ),
        },
        {
          label: PRINTED_REMARK_LABEL,
          value: q.remark,
          full: true,
          hidden: !q.remark,
        },
      ]}
    />
  );

  const banners = (
    <div style={{ display: 'grid', gap: 12, marginBottom: 16 }}>
      {historical && (
        <Alert
          type="info"
          showIcon
          title={`正在查看 Rev.${q.versionNo}（只读）${
            q.versions.find((x) => x.versionNo === q.versionNo)?.sentAt
              ? `，${formatDateTime(q.versions.find((x) => x.versionNo === q.versionNo)?.sentAt).slice(0, 16)} 发送`
              : ''
          }`}
        />
      )}
      {revising && (
        <Alert
          type="warning"
          showIcon
          title={`你正在修改已发送的报价单：发送前客户看到的仍是 Rev.${q.currentVersionNo}，询盘状态与开 PI 也按 Rev.${q.currentVersionNo}；标为已发送后 Rev.${q.editingVersionNo} 成为当前版本，编号不变，导出的报价单上不显示版本号`}
        />
      )}
      {q.versions.length > 1 && (
        <VersionPanel
          versions={q.versions}
          currentVersionNo={q.currentVersionNo}
          editingVersionNo={q.editingVersionNo}
          viewingVersionNo={q.versionNo}
          totalAmount={q.totalAmount}
          currency={q.currencyCode}
          base={base}
          diffs={base ? diffQuotations(base, q) : []}
          dirty={dirty}
          wide={wide}
          onSelect={showVersion}
        />
      )}
      {editable && q.systemRate != null && (
        <Alert
          type="warning"
          showIcon
          icon={<TriangleAlert size="1em" />}
          title={`系统汇率已更新为 ${formatRate(q.systemRate)}（原 ${formatRate(q.exchangeRate)}），这张草稿仍按 ${formatRate(q.exchangeRate)} 计算`}
          action={
            <Button size="small" onClick={recalc}>
              按新汇率重算
            </Button>
          }
        />
      )}
      {q.returningCustomer && (
        <Alert
          type="info"
          showIcon
          icon={<History size="1em" />}
          title={`老客户：SOP 建议参考历史成交毛利率（${
            q.returningCustomerMargins && q.returningCustomerMargins.length > 0
              ? `近 ${q.returningCustomerMargins.length} 次：${q.returningCustomerMargins.map((m) => formatMargin(m)).join('、')}`
              : '暂无成交记录'
          }），按品相给出的建议价仅供参考`}
        />
      )}
      {!editable && !historical && untaken.length > 0 && (
        <Alert
          type="info"
          showIcon
          title={
            <span>
              采购有新成本价：
              {untaken.slice(0, 3).map((i, n) => (
                <React.Fragment key={i.id}>
                  {n > 0 && '；'}
                  <span
                    className="num"
                    style={{ display: 'inline-block', maxWidth: '100%' }}
                  >
                    {i.model} {costChangeText(i)}
                  </span>
                </React.Fragment>
              ))}
              {untaken.length > 3 && `，等 ${untaken.length} 个型号`}
            </span>
          }
          action={
            q.status === STATUS.SENT ? (
              <Button size="small" onClick={revise}>
                出新版本
              </Button>
            ) : (
              <Button size="small" onClick={copyAsNew}>
                复制为新报价单
              </Button>
            )
          }
        />
      )}
      {!editable &&
        !historical &&
        q.status === STATUS.SENT &&
        q.items.some((i) => i.modelUpdatedTo) && (
          <Alert
            type="warning"
            showIcon
            title={`${q.items.filter((i) => i.modelUpdatedTo).length} 个型号的真实型号已更新，客户收到的报价还是旧型号。请和客户确认；出新版本时会自动换成真实型号。`}
            action={
              <Button size="small" onClick={revise}>
                出新版本
              </Button>
            }
          />
        )}
    </div>
  );

  // 只读是正常状态：页头右侧中性胶囊加帮助图标，不用整条横幅（规范 R8-4，UI-117）；发送记录与下一步放进说明
  const lockTip = !editable && (
    <div style={{ display: 'grid', gap: 4 }}>
      {q.sendLogs.length > 0 && (
        <div>
          发送记录：
          {q.sendLogs
            .map(
              (s) =>
                `${dayjs(s.sentAt).format('MM-DD HH:mm')} ${s.channelName}${q.versions.length > 1 && s.versionNo ? `（Rev.${s.versionNo}）` : ''}`,
            )
            .join(' · ')}
        </div>
      )}
      <div>
        {q.status === STATUS.SENT && !q.activePiNo
          ? '需要改价？在「更多」里点「修改（出新版本）」，编号不变'
          : q.status === STATUS.SENT || q.status === STATUS.PARTIAL
            ? '客户付款后由 PI 转成订单，报价单会自动变为成交'
            : '需要改价？在「更多」里点「复制为新报价单」生成新草稿'}
      </div>
    </div>
  );

  const supplyCount = q.items.filter(
    (i) => (i.supplyHints ?? []).length > 0,
  ).length;

  const itemsCard = (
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
              ? compact
                ? '版面放不下完整列时为紧凑列；货况货期、质保、描述点型号行前的展开按钮查看与编辑'
                : '每行可按毛利率或按加价定价，也可直接改外币售价；采购成本价、毛利率、净利润不会出现在发给客户的文件里'
              : '采购成本价、毛利率、净利润只在系统内显示'
          }
        />
        <span style={{ fontSize: 13, color: palette.mute }}>
          {editable ? draft.items.length : q.items.length} 个型号
        </span>
        {editable && (
          <>
            {/* 版面放不下明细加预览时，预览收成这个按钮，点开只读抽屉（R54） */}
            {!canSide && (
              <Button
                type="text"
                style={{ marginLeft: 'auto', color: palette.link }}
                icon={<Eye size="1em" />}
                onClick={() => setDrawerOpen(true)}
              >
                预览报价单
              </Button>
            )}
            <Button
              type="text"
              style={{
                marginLeft: canSide ? 'auto' : undefined,
                color: palette.link,
              }}
              icon={<Zap size="1em" />}
              onClick={() => setStrategyOpen(true)}
            >
              报价策略
            </Button>
            <Button
              icon={<Plus size="1em" />}
              onClick={async () => (await ensureSaved()) && setAddOpen(true)}
            >
              从询盘添加型号
            </Button>
          </>
        )}
      </div>
      {editable && (
        <MissingEnglishBanner
          count={missingEnglish.length}
          running={translation.running}
          onGenerate={generateEnglish}
        />
      )}
      {untranslated.length > 0 && (
        <Alert
          type="warning"
          showIcon
          style={{ marginBottom: 10 }}
          title={`品牌 ${untranslated.join('、')} 在品牌资料里没有英文名，文字报价和导出会保留原文；请在「商品管理 → 品牌」里补充别名`}
        />
      )}
      {editable && untaken.length > 0 && (
        <Callout
          tone="action"
          role="status"
          icon={<RefreshCw size="1em" />}
          style={{ marginBottom: 10 }}
          extra={
            <Button size="small" onClick={() => take(untaken.map((i) => i.id))}>
              全部取用
            </Button>
          }
        >
          {untaken.length} 个型号有新成本价
          {changeSummary(untaken) && `，其中 ${changeSummary(untaken)}`}
        </Callout>
      )}
      {editable && supplyCount > 0 && (
        <Alert
          type="warning"
          showIcon
          style={{ marginBottom: 10 }}
          title={`${supplyCount} 个型号的成本或货源需要确认，发送前会请你逐个确认`}
        />
      )}
      {editable && chosen.length > 0 && (
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 10,
            padding: '10px 16px',
            borderRadius: 12,
            background: palette.primarySoft, // lint-ui-ignore primary-soft: 批量操作条（已选 N 个型号），属于选中状态
            marginBottom: 10,
          }}
        >
          <b style={{ color: palette.ink }}>已选 {chosen.length} 个型号</b>
          <span style={{ fontSize: 12, color: palette.mute }}>
            无货行不参与报价策略
          </span>
          <span style={{ marginLeft: 'auto' }} />
          <Button
            icon={<Zap size="1em" />}
            onClick={() => setStrategyOpen(true)}
          >
            报价策略
          </Button>
          <Button type="text" onClick={() => setSelected([])}>
            取消选择
          </Button>
        </div>
      )}
      {editable ? (
        <Table<SaveQuotationItem>
          rowKey="id"
          size="middle"
          rowSelection={{
            selectedRowKeys: chosen,
            onChange: (keys) => setSelected(keys as number[]),
            ...selectionLabels(
              (d: SaveQuotationItem) => itemById.get(d.id)?.model,
              (d: SaveQuotationItem) => ({ disabled: !pricedIds.has(d.id) }),
            ),
          }}
          columns={editColumns}
          dataSource={draft.items}
          pagination={false}
          // 长单据：表头贴在吸顶页头下面，横向滚动条贴视口底部（S15、R24 方案 B）
          sticky={STICKY_TABLE}
          scroll={{ x: tableScrollX(editColumns) }}
          rowClassName={() => ''}
          onRow={(d) => {
            const src = itemById.get(d.id);
            const r = results.get(d.id);
            const below =
              src?.floorMargin != null &&
              r?.marginRate != null &&
              r.marginRate < src.floorMargin;
            return below ? rowAlert('warning') : {};
          }}
          expandable={{
            // 行备注有内容或有内部备注可带入的行默认展开（原型 Q1）
            defaultExpandedRowKeys: draft.items
              .filter((d) => {
                const src = itemById.get(d.id);
                return (
                  !!d.customerNote?.trim() ||
                  !!src?.purchaseNote?.trim() ||
                  !!src?.itemRemark?.trim()
                );
              })
              .map((d) => d.id),
            expandedRowRender: (d) => (
              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: compact ? '2fr 1fr 1fr' : '1fr',
                  gap: 12,
                  padding: '4px 0',
                }}
              >
                <DescriptionInputs
                  zh={d.description}
                  en={d.descriptionEn}
                  generated={generated.has(d.id)}
                  onZh={(v) => updateItem(d.id, { description: v })}
                  onEn={(v) => {
                    updateItem(d.id, { descriptionEn: v });
                    setGenerated((g) => {
                      const next = new Set(g);
                      next.delete(d.id);
                      return next;
                    });
                  }}
                />
                {compact && (
                  <>
                    <div>
                      <div
                        style={{
                          fontSize: 12,
                          color: palette.mute,
                          marginBottom: 4,
                        }}
                      >
                        货况：{itemById.get(d.id)?.conditionName || '—'} · 货期
                      </div>
                      <Select
                        style={{ width: '100%' }}
                        value={d.leadTime || undefined}
                        options={leadTimeOptions}
                        allowClear
                        onChange={(v) => updateItem(d.id, { leadTime: v ?? 0 })}
                        aria-label="对客户的货期"
                      />
                    </div>
                    <div>
                      <div
                        style={{
                          fontSize: 12,
                          color: palette.mute,
                          marginBottom: 4,
                        }}
                      >
                        质保
                      </div>
                      <DictTextInput
                        dictType={DICT_WARRANTY}
                        value={d.warranty}
                        onChange={(v) => updateItem(d.id, { warranty: v })}
                        ariaLabel="质保"
                      />
                    </div>
                  </>
                )}
                <div style={{ gridColumn: '1 / -1' }}>
                  <CustomerNote
                    value={d.customerNote ?? ''}
                    onChange={(v) => updateItem(d.id, { customerNote: v })}
                    purchaseNote={itemById.get(d.id)?.purchaseNote}
                    itemRemark={itemById.get(d.id)?.itemRemark}
                  />
                </div>
              </div>
            ),
          }}
        />
      ) : (
        <Table<QuotationItem>
          rowKey="id"
          size="middle"
          columns={viewColumns}
          dataSource={q.items}
          pagination={false}
          // 长单据：表头贴在吸顶页头下面，横向滚动条贴视口底部（S15、R24 方案 B）
          sticky={STICKY_TABLE}
          scroll={{ x: tableScrollX(viewColumns) }}
        />
      )}
    </Panel>
  );

  const feesCard = (
    <Card style={{ padding: 20, flex: 1 }}>
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: 8,
          marginBottom: 12,
        }}
      >
        <CardTitle>费用</CardTitle>
        <HelpTip title="运费、手续费不计入毛利率与净利润" />
        {editable && (
          <button
            type="button"
            className="zhul-link"
            style={{ marginLeft: 'auto' }}
            onClick={() => setFees([...fees, newSalesFeeRow(salesFeeTypes)])}
          >
            <Plus size="1em" /> 加费用行
          </button>
        )}
      </div>
      {(editable
        ? fees
        : q.fees.map((f, i) => ({
            key: i,
            feeName: f.feeName,
            amount: f.amount,
          }))
      ).length === 0 && (
        <div style={{ color: palette.mute, fontSize: 13 }}>
          {editable
            ? '没有费用。需要另收运费或银行手续费时加一行，会单独列在报价单上'
            : '没有费用'}
        </div>
      )}
      {editable ? (
        <SalesFeeRows
          rows={fees}
          onChange={setFees}
          currency={currency}
          docName="报价单"
          showErrors={feeErrors}
        />
      ) : (
        q.fees.map((f, i) => (
          <div
            // biome-ignore lint/suspicious/noArrayIndexKey: 只读列表，顺序即版本里的行序
            key={i}
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              gap: 12,
              marginBottom: 6,
            }}
          >
            <FeeName fee={f} />
            <span style={num}>{formatAmount(f.amount, q.currencyCode)}</span>
          </div>
        ))
      )}
    </Card>
  );

  const t = editable
    ? totals
    : {
        itemAmount: q.itemAmount,
        feeAmount: q.feeAmount,
        totalAmount: q.totalAmount,
        totalAmountCny: q.totalAmountCny,
        netProfit: q.netProfit ?? null,
        netProfitCny: q.netProfitCny ?? null,
        marginRate: q.marginRate ?? null,
      };
  const belowCount = editable
    ? draft.items.filter((d) => {
        const src = itemById.get(d.id);
        const r = results.get(d.id);
        return (
          src?.floorMargin != null &&
          r?.marginRate != null &&
          r.marginRate < src.floorMargin
        );
      }).length
    : q.items.filter((i) => i.belowFloor).length;
  const hintCount = [...itemById.values()].filter(
    (i) => i.hints.length > 0,
  ).length;

  const totalsCard = (
    <Card style={{ padding: 20, width: side ? '100%' : 400 }}>
      <Row label="小计" value={formatAmount(t.itemAmount, currency)} />
      <Row label="费用" value={formatAmount(t.feeAmount, currency)} />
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
          {formatAmount(t.totalAmount, currency)}
        </b>
      </div>
      {currency !== 'CNY' && (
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
      <div
        style={{ height: 1, background: palette.hairline, margin: '12px 0' }}
      />
      <Row
        label="合计净利润"
        value={
          t.netProfit == null
            ? '—'
            : `${formatAmount(t.netProfit, currency)}${currency !== 'CNY' ? ` / ${formatAmount(t.netProfitCny, 'CNY')}` : ''}`
        }
        color={profitOf(t.netProfit)}
      />
      <Row
        label="合计毛利率"
        value={formatMargin(t.marginRate)}
        color={profitOf(t.marginRate)}
      />
      {(belowCount > 0 || hintCount > 0) && (
        <div style={{ marginTop: 8 }}>
          <CellAlert>
            {belowCount > 0 ? `${belowCount} 行低于红线` : ''}
            {belowCount > 0 && hintCount > 0 ? '，' : ''}
            {hintCount > 0 ? `${hintCount} 行建议主管核价` : ''}
            （只提示，不影响发送）
          </CellAlert>
        </div>
      )}
    </Card>
  );

  const main = (
    <div style={{ minWidth: 0 }}>
      {banners}
      {editable ? header : readonlyHeader}
      {itemsCard}
      <div
        style={{
          display: 'flex',
          gap: 16,
          marginTop: 16,
          flexWrap: side ? 'wrap' : 'nowrap',
        }}
      >
        {feesCard}
        {totalsCard}
      </div>
      {pis.length > 0 && (
        <Card style={{ padding: 20, marginTop: 16 }}>
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 8,
              marginBottom: 12,
            }}
          >
            <CardTitle>PI 与订单</CardTitle>
            <HelpTip title="由这张报价单开出的 PI；订单取消后报价单回到「已发送」" />
          </div>
          <div style={{ display: 'grid', gap: 8 }}>
            {pis.map((p) => (
              <div
                key={p.id}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 12,
                  flexWrap: 'wrap',
                  padding: '10px 14px',
                  borderRadius: 12,
                  background: palette.inset,
                  border: `1px solid ${palette.hairline}`,
                }}
              >
                <button
                  type="button"
                  className="zhul-link"
                  onClick={() => history.push(SALES_PATHS.pi(p.id))}
                >
                  <b>{p.piNo}</b>
                </button>
                <Pill
                  tone={
                    p.status === 3
                      ? 'green'
                      : p.status === 4 || p.status === 5
                        ? 'mute'
                        : 'accent'
                  }
                  dot
                >
                  {p.statusName}
                </Pill>
                {p.status !== 1 && (
                  <Pill tone="gray">{p.receiptStatusName}</Pill>
                )}
                <span style={{ fontSize: 12, color: palette.mute }}>
                  {p.itemCount} 个型号 ·{' '}
                  {formatAmount(p.totalAmount, p.currencyCode)}
                </span>
                {p.soNo && p.orderId && (
                  <button
                    type="button"
                    className="zhul-link zhul-link-doc"
                    style={{ marginLeft: 'auto' }}
                    onClick={() =>
                      history.push(SALES_PATHS.order(p.orderId as number))
                    }
                  >
                    订单 {p.soNo}
                  </button>
                )}
              </div>
            ))}
          </div>
        </Card>
      )}
      {!editable && (
        <div style={{ marginTop: 16 }}>
          <ChainCard type="quotation" id={q.id} reloadKey={q.status} />
        </div>
      )}
      {/* 备注与附件放主栏最后；卡里是内部备注，印在单据上的备注在基本信息里（原型 R55） */}
      {notes && (
        <DocFilesCard
          {...INTERNAL_REMARK}
          ownerType="QUOTATION"
          files={notes.files}
          remark={notes.remark}
          editable={notes.editable}
          onRemark={(text) =>
            quotationApi.saveInternalRemark(q.id, text).then(setNotes)
          }
          onAttach={(ids) => quotationApi.attach(q.id, ids).then(setNotes)}
          onRemove={(fileId) =>
            quotationApi.removeAttachment(q.id, fileId).then(setNotes)
          }
          onChanged={() => undefined}
          style={{ marginTop: 16, marginBottom: 0 }}
        />
      )}
    </div>
  );

  const inquiryRefs = q.inquiries.map((x) => ({
    no: x.no,
    href: `/inquiry/customer-inquiries/${x.id}`,
  }));

  return (
    <div>
      <PageHeader
        title={q.quotationNo}
        tags={
          <>
            <QuotationStatusPill status={q.status} />
            {q.editingVersionNo ? (
              <Pill tone="orange">正在修改 Rev.{q.editingVersionNo}</Pill>
            ) : q.currentVersionNo > 1 ? (
              <Pill tone="gray">Rev.{q.currentVersionNo}</Pill>
            ) : null}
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
                  {historical ? `Rev.${q.versionNo} · 历史版本` : '内容已锁定'}
                </Pill>
                <HelpTip title={lockTip} label="锁定说明" />
              </span>
            )}
          </>
        }
        sub={
          <>
            {q.customerName} ·{' '}
            {/* 从型号直接新建的报价没有询盘，不写空的「来源单号 —」 */}
            {hasSourceNo(inquiryRefs) && (
              <>
                <SourceNos mode="inline" refs={inquiryRefs} /> ·{' '}
              </>
            )}
            {docByline('业务员', q.ownerName, q.createTime)}
            {q.copiedFromNo && (
              <>
                {' '}
                · 复制自{' '}
                <button
                  type="button"
                  className="zhul-link zhul-link-doc"
                  onClick={() =>
                    q.copiedFromId && history.push(PATHS.detail(q.copiedFromId))
                  }
                >
                  {q.copiedFromNo}
                </button>
              </>
            )}
            {q.status === STATUS.LOST && q.lostReasonName && (
              <span style={{ color: palette.orange }}>
                {' '}
                · 未成交原因：{q.lostReasonName}
                {q.lostNote ? `（${q.lostNote}）` : ''}
              </span>
            )}
          </>
        }
        extra={actions}
      />

      {/* 按这块版面的宽度判断能否并排（R54）：主栏放得下明细最小宽度再加预览 340 时才并排 */}
      <div ref={layoutRef}>
        {side ? (
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: SIDE_GRID,
              gap: 16,
              alignItems: 'start',
            }}
          >
            {main}
            <PreviewPanel
              state={preview}
              onCollapse={() => {
                setPreviewOpen(false);
                savePreviewPref(false);
              }}
            />
          </div>
        ) : (
          main
        )}
      </div>
      {editable && (
        <Drawer
          open={drawerOpen && !canSide && active}
          onClose={() => setDrawerOpen(false)}
          size={480}
          title="报价单预览"
          extra={<PreviewStatus state={preview} />}
        >
          <PreviewBody state={preview} hint={false} />
        </Drawer>
      )}

      <TextQuoteModal
        quotation={q}
        open={textOpen}
        onClose={() => setTextOpen(false)}
        onMarkSent={markSent}
      />
      <ExportModal
        quotation={q}
        open={exportOpen}
        onClose={() => setExportOpen(false)}
        onExported={(channel) => {
          setExportOpen(false);
          message.success('文件已下载');
          setSentPrompt(channel);
        }}
      />
      <SentPromptModal
        quotation={q}
        channel={sentPrompt}
        onClose={() => setSentPrompt(undefined)}
        onConfirm={markSent}
      />
      <SupplyConfirmModal
        quotation={q}
        channel={supplyChannel}
        onClose={() => setSupplyChannel(undefined)}
        onConfirm={(channel) => markSent(channel, true)}
      />
      <LostReasonModal
        open={lostOpen}
        onClose={() => setLostOpen(false)}
        onSubmit={async (reason, note) => {
          const res = await quotationApi.markLost(q.id, reason, note);
          apply(res);
          setLostOpen(false);
          message.success('已标为未成交');
        }}
      />
      {editable && (
        <StrategyDrawer
          open={strategyOpen}
          onClose={() => setStrategyOpen(false)}
          rows={strategyRows}
          selectedOnly={chosen.length > 0}
          currency={currency}
          rate={rate}
          quotationId={q.id}
          versionNo={q.versionNo}
          canSaveTiers={!!access['quotation:pricing:edit']}
          onApply={applyStrategy}
        />
      )}
      <NewPiModal
        open={piOpen}
        quotationId={q.id}
        onClose={() => setPiOpen(false)}
        onCreated={(pi) => {
          setPiOpen(false);
          history.push(SALES_PATHS.pi(pi.id));
        }}
      />
      <AddItemsModal
        quotation={q}
        open={addOpen}
        onClose={() => setAddOpen(false)}
        onAdded={(res) => {
          apply(res);
          setAddOpen(false);
        }}
      />
      {q.status === STATUS.WON && (
        <div style={{ marginTop: 16, color: palette.greenInk, fontSize: 13 }}>
          <CircleCheck size="1em" /> 已成交 ·{' '}
          {q.closedAt ? formatDateTime(q.closedAt) : ''}
        </div>
      )}
    </div>
  );
};

const Row: React.FC<{
  label: string;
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

export default QuotationDetail;
