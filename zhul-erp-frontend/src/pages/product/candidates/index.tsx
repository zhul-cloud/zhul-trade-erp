import { Link, useAccess, useSearchParams } from '@umijs/max';
import type { TableColumnsType } from 'antd';
import {
  App,
  Button,
  Drawer,
  Input,
  Modal,
  Popover,
  Radio,
  Select,
  Skeleton,
  Spin,
  Table,
} from 'antd';
import { Bot, Check, Merge, Pencil, Plus, Search, X } from 'lucide-react';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useColumnSettings } from '@/components/ColumnSettings';
import EllipsisText from '@/components/EllipsisText';
import { tableEmpty } from '@/components/EmptyState';
import FieldLabel from '@/components/FieldLabel';
import {
  FilterCard,
  FilterField,
  HelpTip,
  MainCard,
  PageHeader,
  SelectionCount,
  ViewTabs,
} from '@/components/ListLayout';
import { useOnReactivate } from '@/components/PageTabs/hooks';
import { ReasonButton } from '@/components/ReasonButton';
import { selectionLabels } from '@/components/TableColumns';
import { UserName } from '@/components/UserName';
import { Card, Pill } from '@/pages/inquiry/shared/components';
import { groupedCategoryOptions } from '@/pages/product/components/categoryOptions';
import { ErrorHint } from '@/pages/product/components/EmptyHint';
import {
  NameCheckNotice,
  useNameCheck,
} from '@/pages/product/components/NameDedupe';
import { auditColumns } from '@/pages/purchase/components';
import { useAppTheme } from '@/theme/AppTheme';
import { formatDateTime } from '@/utils/format';
import { keepIfSame } from '@/utils/keepIfSame';
import { PAGER_STYLE, usePageSize } from '@/utils/pageSize';
import { tableScrollX } from '@/utils/tableScroll';
import { LIFECYCLE_OPTIONS } from '../constants';
import {
  AI_TASK_NOT_FOUND,
  type BrandOption,
  brandApi,
  type CategoryOption,
  categoryApi,
  type ProductOption,
  productApi,
  type SeriesOption,
  seriesApi,
} from '../service';
import { ImportDrawer } from './ImportDrawer';
import {
  type AiFill,
  type AiFillMode,
  type ApproveBody,
  type Candidate,
  candidateApi,
  readBizError,
  type WillMerge,
} from './service';
import { UnlinkedPanel } from './UnlinkedPanel';

/** 批量 AI 解析每次最多条数 */
const AI_FILL_MAX = 200;
/** 批量修改品牌、品类每次最多条数（与后端一致） */
const BATCH_EDIT_MAX = 200;
const AI_FILL_KEY = 'zhul:candidate:ai-fill';
const AI_MODE_NAME: Record<AiFillMode, string> = {
  category: '品类',
  brand: '品牌',
};

/** 运行中的批量 AI 解析存在浏览器里，离开页面再回来继续看进度 */
const readAiJob = (): AiFill | null => {
  try {
    const raw = localStorage.getItem(AI_FILL_KEY);
    return raw ? (JSON.parse(raw) as AiFill) : null;
  } catch {
    return null;
  }
};
const writeAiJob = (job: AiFill | null) => {
  try {
    if (job) localStorage.setItem(AI_FILL_KEY, JSON.stringify(job));
    else localStorage.removeItem(AI_FILL_KEY);
  } catch {
    // 浏览器禁用存储时只是离开页面后看不到进度，不影响解析结果
  }
};

/** AI 写入的品类、品牌标记 */
const AiTag: React.FC<{ text?: string }> = ({ text = 'AI 建议' }) => (
  <Pill tone="violet">
    <Bot size="1em" /> {text}
  </Pill>
);

/** 后端给的相近已有品牌；只在待审核、且在可选品牌里（按行业可见）时才用 */
const similarBrandOf = (c: Candidate, brands: BrandOption[]) =>
  c.status === 1 &&
  c.similarBrandId &&
  brands.some((b) => b.id === c.similarBrandId)
    ? c.similarBrandId
    : undefined;

/** 跑完的结果提示 */
const aiSummary = (j: AiFill) => {
  const skipped = j.skipped ? `，跳过 ${j.skipped} 个` : '';
  const unchanged = j.unchanged
    ? `，${j.unchanged} 个没写入（AI 判断不出或期间已被修改）`
    : '';
  return j.mode === 'brand'
    ? `AI 解析品牌完成：匹配 ${j.matched ?? 0} 个、记为 Others ${j.unmatched ?? 0} 个${skipped}${unchanged}`
    : `AI 解析品类完成：填了 ${j.filled ?? 0} 个${skipped}${unchanged}`;
};

/** 候选状态（搜索区「状态」下拉） */
type Status = 1 | 2 | 3 | 4;
/** 视图页签：候选审核、待关联单据（复审 S3：状态进下拉，不同视图用页签） */
type View = 'list' | 'unlinked';
type TabCounts = Awaited<ReturnType<typeof candidateApi.counts>>;

/** 帮助文字：help-texts.md「商品候选」，关键词范围以 search-scope.md 为准 */
export const HELP = {
  page: '询盘、成交带进来的新型号，以及上传商品文件添加的型号，先在这里审核，通过后才进入商品库；被问得多、成交过的优先审核',
  keyword: '可搜：型号（忽略空格、连字符和大小写）、品牌文字、商品名称、订货号',
  pending:
    '按可信度从高到低、再按更新时间倒序；批量通过只处理品牌与品类都已确定的候选（生命周期按采购核实自动填写），其余跳过并提示',
  done: '按可信度从高到低、再按更新时间倒序',
} as const;

/** 状态下拉里的数字按当前筛选条件统计，和筛选后的列表一致 */
const STATUSES: { value: Status; label: string; key: keyof TabCounts }[] = [
  { value: 1, label: '待审核', key: 'pending' },
  { value: 2, label: '已建档', key: 'archived' },
  { value: 3, label: '已并入', key: 'merged' },
  { value: 4, label: '已驳回', key: 'rejected' },
];

/** 单据引用：「销售订单 2 · 采购订单 1」 */
export const refText = (r?: Record<string, number>) =>
  Object.entries(r ?? {})
    .map(([k, n]) => `${k} ${n}`)
    .join(' · ');

/** 可信度：三个点，颜色越暖越可信 */
export const LevelDots: React.FC<{ level: number; name: string }> = ({
  level,
  name,
}) => {
  const { palette } = useAppTheme();
  // 可信度是程度：点亮几个点表示高低，统一用图表主题色；文字不着色（进度类规则，UI-117）
  const color = palette.chart;
  return (
    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
      <span style={{ display: 'inline-flex', gap: 3 }}>
        {[1, 2, 3].map((i) => (
          <span
            key={i}
            style={{
              width: 8,
              height: 8,
              borderRadius: 4,
              background: i <= level ? color : palette.hairline,
            }}
          />
        ))}
      </span>
      <span style={{ fontSize: 12, color: palette.sub }}>{name}</span>
    </span>
  );
};

/**
 * 可信度的依据：询盘、成交、历史单据次数和其他公司来源，与可信度同一来源（UI-139 第 7 批 N6：
 * 原来「热度」只数本公司的询盘和订单，可信度「已成交」来自历史单据或其他公司时，同一行写着「未成交」）
 */
export const evidenceText = (
  c: Pick<
    Candidate,
    | 'inquiryCount'
    | 'dealCount'
    | 'historyCount'
    | 'importCount'
    | 'manualCount'
    | 'otherSourceCount'
  >,
) =>
  [
    c.inquiryCount > 0 && `询盘 ${c.inquiryCount}`,
    c.dealCount > 0 && `成交 ${c.dealCount}`,
    (c.historyCount ?? 0) > 0 && `历史单据 ${c.historyCount}`,
    (c.importCount ?? 0) > 0 && `导入 ${c.importCount}`,
    (c.manualCount ?? 0) > 0 && `手动 ${c.manualCount}`,
    (c.otherSourceCount ?? 0) > 0 && `其他公司 ${c.otherSourceCount}`,
  ]
    .filter(Boolean)
    .join(' · ') || '—';

/** 可信度点 + 第二行依据 */
const LevelCell: React.FC<{ c: Candidate }> = ({ c }) => {
  const { palette } = useAppTheme();
  return (
    <div style={{ display: 'grid', gap: 2 }}>
      <LevelDots level={c.level} name={c.levelName} />
      <span style={{ fontSize: 12, color: palette.mute }}>
        {evidenceText(c)}
      </span>
    </div>
  );
};

type Source = NonNullable<Candidate['sources']>[number];

/** 一条来源：类型（次要色文字，类型是类别不着色，ui-redesign S13）+ 询盘号 / 订单号 */
const SourceLine: React.FC<{ s: Source }> = ({ s }) => {
  const { palette } = useAppTheme();
  return (
    <span style={{ whiteSpace: 'nowrap' }}>
      <span style={{ fontSize: 12, color: palette.sub }}>
        {s.sourceTypeName}
      </span>{' '}
      {s.soId ? (
        <Link
          to={`/sales/orders/${s.soId}`}
          onClick={(e) => e.stopPropagation()}
        >
          {s.soNo}
        </Link>
      ) : s.customerInquiryId ? (
        <Link
          to={`/inquiry/customer-inquiries/${s.customerInquiryId}`}
          onClick={(e) => e.stopPropagation()}
        >
          {s.inquiryCode}
        </Link>
      ) : null}
    </span>
  );
};

/**
 * 列表里的来源（两行，2026-11-24 用户选定方案 B，D21 行高）：第一行最新一条，
 * 第二行「等 N 条来源」悬停列出最近几条与其余条数、其他公司次数；只有其他公司的来源时第二行写次数
 */
const SourceCell: React.FC<{ c: Candidate }> = ({ c }) => {
  const { palette } = useAppTheme();
  const list = c.sources ?? [];
  if (!list.length && !c.otherSourceCount) {
    return <span style={{ color: palette.mute }}>—</span>;
  }
  const mine = c.mineSourceCount ?? list.length;
  const more = mine - list.length;
  const total = mine + (c.otherSourceCount ?? 0);
  const tail = [
    more > 0 ? `还有 ${more} 条` : '',
    c.otherSourceCount ? `其他公司 ${c.otherSourceCount} 次` : '',
  ]
    .filter(Boolean)
    .join(' · ');
  return (
    <div style={{ minWidth: 0 }}>
      <div
        style={{
          whiteSpace: 'nowrap',
          overflow: 'hidden',
          textOverflow: 'ellipsis',
        }}
      >
        {list[0] ? (
          <SourceLine s={list[0]} />
        ) : (
          <span style={{ color: palette.mute }}>本公司无</span>
        )}
      </div>
      {!list.length && c.otherSourceCount ? (
        <div style={{ fontSize: 12, lineHeight: '18px', color: palette.mute }}>
          其他公司 {c.otherSourceCount} 次
        </div>
      ) : null}
      {list.length > 0 && total > 1 && (
        <Popover
          title={`来源（${total}）`}
          content={
            <div style={{ display: 'grid', gap: 6 }}>
              {list.map((s, i) => (
                // biome-ignore lint/suspicious/noArrayIndexKey: 来源没有对外的 id
                <SourceLine key={i} s={s} />
              ))}
              {tail && (
                <span style={{ fontSize: 12, color: palette.mute }}>
                  {tail}
                </span>
              )}
            </div>
          }
        >
          <div
            style={{
              fontSize: 12,
              lineHeight: '18px',
              color: palette.mute,
              cursor: 'default',
              width: 'fit-content',
            }}
          >
            等 {total} 条来源
          </div>
        </Popover>
      )}
    </div>
  );
};

/**
 * 被单据引用：显示最要紧的一类（沿业务链越往后越要紧），其余「等 N 类」悬停看全部。
 * 键名与后端 DocumentProductTables 的标签一致；售后、退货等旁支不作主类，不在表里时取第一类
 */
const REF_PRIORITY = [
  '销售出库',
  '采购入库',
  '供应商发货',
  '采购订单',
  '采购需求',
  '销售订单',
  'PI',
  '报价',
  '询盘型号',
];
const RefCell: React.FC<{ c: Candidate }> = ({ c }) => {
  const { palette } = useAppTheme();
  const entries = Object.entries(c.references ?? {});
  if (!entries.length) return <span style={{ color: palette.mute }}>—</span>;
  const lead =
    REF_PRIORITY.map((k) => entries.find(([t]) => t === k)).find(Boolean) ??
    entries[0];
  const head = (
    <span style={{ color: palette.ink, whiteSpace: 'nowrap' }}>
      {lead[0]} {lead[1]}
      {entries.length > 1 && (
        <span style={{ color: palette.sub }}> 等 {entries.length} 类</span>
      )}
    </span>
  );
  return (
    <div style={{ minWidth: 0 }}>
      {entries.length > 1 ? (
        <Popover
          title={`被单据引用（${entries.length} 类）`}
          content={
            <div style={{ display: 'grid', gap: 4, fontSize: 12 }}>
              {entries.map(([t, n]) => (
                <div
                  key={t}
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    gap: 24,
                  }}
                >
                  <span style={{ color: palette.sub }}>{t}</span>
                  <span style={{ color: palette.ink }}>{n}</span>
                </div>
              ))}
            </div>
          }
        >
          {head}
        </Popover>
      ) : (
        head
      )}
      {c.usedByOrders && (
        <div
          style={{ fontSize: 12, lineHeight: '18px', color: palette.orange }}
        >
          已成交，不能驳回
        </div>
      )}
    </div>
  );
};

// ---------------------------------------------------------------- 审核抽屉

export const ReviewDrawer: React.FC<{
  id?: number;
  canReview: boolean;
  onClose: () => void;
  onDone: () => void;
}> = ({ id, canReview, onClose, onDone }) => {
  const { palette } = useAppTheme();
  const { message, modal } = App.useApp();
  const [c, setC] = useState<Candidate>();
  const [error, setError] = useState<string>();
  const [brands, setBrands] = useState<BrandOption[]>([]);
  const [categories, setCategories] = useState<CategoryOption[]>([]);
  const [series, setSeries] = useState<SeriesOption[]>([]);
  const [form, setForm] = useState<ApproveBody>({});
  const [seriesSearch, setSeriesSearch] = useState('');
  const [busy, setBusy] = useState(false);
  const [rejecting, setRejecting] = useState(false);
  const [merging, setMerging] = useState(false);

  const load = useCallback(() => {
    if (id === undefined) return;
    setC(undefined);
    setError(undefined);
    Promise.all([
      candidateApi.detail(id),
      brandApi.options(),
      categoryApi.options(0),
    ])
      .then(([d, b, cats]) => {
        setC(d);
        setBrands(b);
        setCategories(cats);
        // 品牌没认出时，品牌库里有相近的已有品牌（如 Schneider → Schneider Electric）就默认选它，
        // 不默认「新建品牌」，免得建出重复品牌；不在可选品牌里的建议不用
        const similar = similarBrandOf(d, b);
        const unresolved = !d.brandId;
        setForm({
          brandMode: unresolved ? (similar ? 'ALIAS' : 'NEW') : 'EXISTING',
          brandId: similar ?? d.brandId ?? undefined,
          brandName:
            unresolved && !similar ? d.aiBrandName || d.brandText : undefined,
          categoryId: d.categoryId ?? undefined,
          mpnRaw: d.mpnRaw,
          mpnDisplay: d.mpnRaw,
          // 商品名称、简短描述默认用中文描述（系统内中文）
          productName: d.description || d.productName || '',
          shortDescription: d.description || d.descriptionEn || '',
          lifecycleStatus: d.suggestedLifecycle ?? 6,
          lifecycleSource: d.suggestedLifecycleSource ?? '',
        });
      })
      .catch((e) => setError(readBizError(e).message));
  }, [id]);
  useEffect(load, [load]);

  const brandId = form.brandMode === 'NEW' ? undefined : form.brandId;
  useEffect(() => {
    if (!brandId) {
      setSeries([]);
      return;
    }
    seriesApi
      .options(brandId)
      .then(setSeries)
      .catch(() => setSeries([]));
  }, [brandId]);

  const pending = c?.status === 1;
  const editable = pending && canReview;
  const similarId = c ? similarBrandOf(c, brands) : undefined;
  // 「相近：Schneider Electric（名称包含）」；建议不明确时后端只给这句提示、不给品牌。
  // 仍选着它时说明是默认选的；原文为空时设为别名不会加别名，只说「已默认选中」
  const similarHint =
    pending && c?.similarBrandText ? (
      <>
        {'；'}
        {c.similarBrandText}
        {similarId && form.brandMode !== 'NEW' && form.brandId === similarId
          ? form.brandMode === 'ALIAS' && c.brandText
            ? '，已默认设为它的别名'
            : '，已默认选中'
          : ''}
      </>
    ) : null;
  const patch = (p: Partial<ApproveBody>) => setForm((f) => ({ ...f, ...p }));
  // 新建品牌先查重（spec product/brand「新建品牌先查重」）
  const nameCheck = useNameCheck(
    editable && form.brandMode === 'NEW' && form.brandName?.trim()
      ? { name: form.brandName.trim() }
      : undefined,
    brandApi.similar,
  );
  /** 用已有品牌：品牌没认出且有原文时设为别名，AI 记为 Others 的直接改选 */
  const toExisting = {
    label: c?.brandId ? '选用这个品牌' : '设为它的别名',
    onClick: (b: { id: number }) =>
      patch({
        brandMode: c?.brandId ? 'EXISTING' : 'ALIAS',
        brandId: b.id,
        brandName: undefined,
        seriesId: undefined,
      }),
  };
  const brandNotice = (
    <NameCheckNotice
      check={nameCheck}
      what="品牌"
      sameText="品牌库已有"
      similarText="品牌库里有相似的品牌"
      sameAction={toExisting}
      similarAction={toExisting}
    />
  );
  const finalProblem = !c
    ? '加载中'
    : form.brandMode === 'NEW' && !form.brandName?.trim()
      ? '请填写品牌名称'
      : nameCheck.blocked
        ? nameCheck.same
          ? '品牌已存在，请选用已有品牌'
          : '请确认是不是已有品牌'
        : form.brandMode !== 'NEW' && !form.brandId
          ? '请选择品牌'
          : !form.categoryId
            ? '请选择品类'
            : !form.lifecycleStatus
              ? '请选择生命周期'
              : (form.lifecycleStatus === 4 || form.lifecycleStatus === 5) &&
                  !form.lifecycleSource?.trim()
                ? '已停产、停产无替代要写依据'
                : undefined;

  const run = async (fn: () => Promise<unknown>, ok: string) => {
    setBusy(true);
    try {
      await fn();
      message.success(ok);
      onDone();
      return true;
    } catch (e) {
      message.error(readBizError(e).message);
      return false;
    } finally {
      setBusy(false);
    }
  };

  /** 通过建档；改型号后与已建档商品重复时，先确认并入再提交 */
  const approve = async (cand: Candidate, confirmMerge?: boolean) => {
    const body = {
      ...form,
      seriesId: form.seriesId && form.seriesId > 0 ? form.seriesId : undefined,
      brandDistinctReason: nameCheck.distinctReason,
      confirmMerge,
    };
    setBusy(true);
    try {
      await candidateApi.approve(cand.id, body);
      message.success(confirmMerge ? '已并入' : '已建档');
      onDone();
    } catch (e) {
      const err = readBizError(e);
      const d = err.detail as WillMerge | undefined;
      if (err.errorCode === 'CANDIDATE_WILL_MERGE' && d) {
        modal.confirm({
          title: `商品库已有 ${d.targetLabel}`,
          content: (
            <div style={{ display: 'grid', gap: 6 }}>
              <span>确认后这个候选并入已有商品，不再新建。</span>
              {refText(d.references) && (
                <span>
                  引用它的单据一起改为已有商品：{refText(d.references)}
                </span>
              )}
            </div>
          ),
          okText: '并入',
          onOk: () => approve(cand, true),
        });
      } else {
        message.error(err.message);
      }
    } finally {
      setBusy(false);
    }
  };

  const seriesOptions = [
    ...series.map((s) => ({ value: s.id, label: s.seriesName })),
    ...(seriesSearch.trim() &&
    !series.some(
      (s) => s.seriesName.toLowerCase() === seriesSearch.trim().toLowerCase(),
    )
      ? [{ value: -1, label: `新建系列「${seriesSearch.trim()}」` }]
      : []),
  ];

  return (
    <Drawer
      mask={{ closable: false }}
      open={id !== undefined}
      onClose={onClose}
      size="min(880px, 96vw)"
      destroyOnHidden
      title={
        c ? (
          <span
            style={{ display: 'inline-flex', alignItems: 'center', gap: 10 }}
          >
            {[
              pending ? '审核候选' : '候选',
              c.brandName || c.brandText,
              c.mpnRaw,
            ]
              .filter(Boolean)
              .join(' · ')}
            <LevelDots level={c.level} name={c.levelName} />
          </span>
        ) : (
          '候选'
        )
      }
      footer={
        c?.status === 4 && canReview ? (
          <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
            <Button
              loading={busy}
              onClick={() =>
                run(() => candidateApi.reopen(c.id), '已重新打开，回到待审核')
              }
            >
              重新打开
            </Button>
          </div>
        ) : (
          editable && (
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <ReasonButton
                icon={<X size="1em" />}
                disabledReason={
                  c?.usedByOrders ? '已成交，不能驳回' : undefined
                }
                onClick={() => setRejecting(true)}
              >
                驳回
              </ReasonButton>
              <Button
                icon={<Merge size="1em" />}
                onClick={() => setMerging(true)}
              >
                并入已有商品
              </Button>
              <span
                style={{
                  flex: 1,
                  fontSize: 12,
                  color: palette.orange,
                  textAlign: 'right',
                }}
              >
                {finalProblem && c ? finalProblem : ''}
              </span>
              <Button onClick={onClose}>取消</Button>
              <Button
                type="primary"
                icon={<Check size="1em" />}
                loading={busy}
                disabled={!!finalProblem}
                onClick={() => c && approve(c)}
              >
                通过建档
              </Button>
            </div>
          )
        )
      }
    >
      {error ? (
        <ErrorHint message={error} onRetry={load} />
      ) : !c ? (
        <Skeleton active />
      ) : (
        <div style={{ display: 'grid', gap: 16 }}>
          {!pending && (
            <div
              style={{
                padding: '10px 14px',
                borderRadius: 10,
                background: palette.inset,
                color: palette.sub,
              }}
            >
              {c.statusName}
              {c.productId && (
                <>
                  {' · 商品 '}
                  <Link to={`/product/products/${c.productId}`}>
                    {c.productLabel}
                  </Link>
                </>
              )}
              {c.rejectReasonName &&
                ` · ${c.rejectReasonName}${c.rejectNote ? `：${c.rejectNote}` : ''}`}
              {c.reviewedByName &&
                ` · ${c.reviewedByName} 于 ${formatDateTime(c.reviewedAt)}`}
            </div>
          )}
          {editable && (
            <>
              <div>
                <FieldLabel required>品牌</FieldLabel>
                {c.aiBrand === 1 && form.brandId === c.brandId && (
                  <div style={{ marginBottom: 6 }}>
                    <AiTag /> {c.brandText ? `原文「${c.brandText}」` : ''}
                  </div>
                )}
                {c.brandId && c.aiBrand === 2 ? (
                  // AI 认不出、记为 Others 的：可以保留 Others，或按 AI 给出的名称新建品牌
                  <div style={{ display: 'grid', gap: 10 }}>
                    <div style={{ color: palette.sub }}>
                      <AiTag
                        text={
                          c.aiBrandName
                            ? `AI 未识别：${c.aiBrandName}`
                            : 'AI 未识别'
                        }
                      />
                      {similarHint}
                    </div>
                    <Radio.Group
                      value={form.brandMode === 'NEW' ? 'NEW' : 'EXISTING'}
                      onChange={(e) =>
                        patch(
                          e.target.value === 'NEW'
                            ? {
                                brandMode: 'NEW',
                                brandName: c.aiBrandName || c.brandText,
                                seriesId: undefined,
                              }
                            : {
                                brandMode: 'EXISTING',
                                brandId: similarId ?? c.brandId ?? undefined,
                                brandName: undefined,
                                seriesId: undefined,
                              },
                        )
                      }
                      options={[
                        { value: 'EXISTING', label: '已有品牌' },
                        { value: 'NEW', label: '新建品牌' },
                      ]}
                    />
                    {form.brandMode === 'NEW' ? (
                      <>
                        <Input
                          value={form.brandName}
                          maxLength={64}
                          onChange={(e) => patch({ brandName: e.target.value })}
                          aria-label="新品牌名称"
                          status={nameCheck.same ? 'error' : undefined}
                        />
                        <span style={{ fontSize: 12, color: palette.mute }}>
                          已按 AI 给出的名称预填，可修改
                        </span>
                        {brandNotice}
                      </>
                    ) : (
                      <Select
                        value={form.brandId}
                        showSearch={{ optionFilterProp: 'label' }}
                        options={brands.map((b) => ({
                          value: b.id,
                          label: b.brandName,
                        }))}
                        onChange={(v) =>
                          patch({ brandId: v, seriesId: undefined })
                        }
                        style={{ width: '100%' }}
                        aria-label="品牌"
                      />
                    )}
                  </div>
                ) : c.brandId ? (
                  <Select
                    value={form.brandId}
                    showSearch={{ optionFilterProp: 'label' }}
                    options={brands.map((b) => ({
                      value: b.id,
                      label: b.brandName,
                    }))}
                    onChange={(v) =>
                      patch({
                        brandMode: 'EXISTING',
                        brandId: v,
                        seriesId: undefined,
                      })
                    }
                    style={{ width: '100%' }}
                    aria-label="品牌"
                  />
                ) : (
                  <div
                    style={{
                      padding: 14,
                      borderRadius: 10,
                      border: `1px solid ${palette.hairline}`,
                      display: 'grid',
                      gap: 10,
                    }}
                  >
                    <div style={{ color: palette.sub }}>
                      <Pill tone="orange">
                        待确认品牌：{c.brandText || '（空）'}
                      </Pill>{' '}
                      {similarHint && c.brandText
                        ? '品牌库里没有这个写法'
                        : '品牌库里没有，也不是任何品牌的别名'}
                      {similarHint}
                      {c.aiBrand === 2 && c.aiBrandName && (
                        <div style={{ marginTop: 6 }}>
                          <AiTag text={`AI 未识别：${c.aiBrandName}`} />{' '}
                          新建品牌时已按这个名称预填，可修改
                        </div>
                      )}
                    </div>
                    <Radio.Group
                      value={form.brandMode}
                      onChange={(e) =>
                        patch({
                          brandMode: e.target.value,
                          // 切回「设为别名」时重新选中相近品牌，与 Others 分支一致
                          brandId:
                            e.target.value === 'ALIAS' ? similarId : undefined,
                          brandName:
                            e.target.value === 'NEW'
                              ? c.aiBrandName || c.brandText
                              : undefined,
                          seriesId: undefined,
                        })
                      }
                      options={[
                        { value: 'ALIAS', label: '设为已有品牌的别名' },
                        { value: 'NEW', label: '新建品牌' },
                      ]}
                    />
                    {form.brandMode === 'ALIAS' ? (
                      <Select
                        value={form.brandId}
                        showSearch={{ optionFilterProp: 'label' }}
                        placeholder="选择品牌"
                        options={brands.map((b) => ({
                          value: b.id,
                          label: b.brandName,
                        }))}
                        onChange={(v) => patch({ brandId: v })}
                        aria-label="别名所属品牌"
                      />
                    ) : (
                      <>
                        <Input
                          value={form.brandName}
                          maxLength={64}
                          onChange={(e) => patch({ brandName: e.target.value })}
                          aria-label="新品牌名称"
                          status={nameCheck.same ? 'error' : undefined}
                        />
                        <span style={{ fontSize: 12, color: palette.mute }}>
                          名称改了的话，原文「{c.brandText}」自动成为别名
                        </span>
                        {brandNotice}
                      </>
                    )}
                  </div>
                )}
              </div>
              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: '1fr 1fr',
                  gap: 12,
                }}
              >
                <div>
                  <FieldLabel required>原始型号</FieldLabel>
                  <Input
                    value={form.mpnRaw}
                    maxLength={128}
                    onChange={(e) => patch({ mpnRaw: e.target.value })}
                    aria-label="原始型号"
                  />
                </div>
                <div>
                  <FieldLabel>展示型号</FieldLabel>
                  <Input
                    value={form.mpnDisplay}
                    maxLength={128}
                    onChange={(e) => patch({ mpnDisplay: e.target.value })}
                    aria-label="展示型号"
                  />
                </div>
              </div>
              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: '1fr 1fr',
                  gap: 12,
                }}
              >
                <div>
                  <FieldLabel required>品类</FieldLabel>
                  {c.aiCategory === 1 && form.categoryId === c.categoryId && (
                    <div style={{ marginBottom: 6 }}>
                      <AiTag />
                    </div>
                  )}
                  <Select
                    value={form.categoryId}
                    showSearch={{ optionFilterProp: 'label' }}
                    placeholder="只能从品类里选"
                    options={groupedCategoryOptions(categories)}
                    onChange={(v) => patch({ categoryId: v })}
                    style={{ width: '100%' }}
                    aria-label="品类"
                  />
                  <div
                    style={{ fontSize: 12, color: palette.mute, marginTop: 4 }}
                  >
                    {c.categoryText
                      ? `来源里写的是「${c.categoryText}」`
                      : '来源里没有写品类'}
                  </div>
                </div>
                <div>
                  <FieldLabel>系列</FieldLabel>
                  <Select
                    value={
                      form.newSeriesName ? -1 : (form.seriesId ?? undefined)
                    }
                    allowClear
                    showSearch={{
                      optionFilterProp: 'label',
                      onSearch: setSeriesSearch,
                    }}
                    placeholder={
                      brandId ? '可选；输入名称可新建' : '新品牌建好后再选系列'
                    }
                    disabled={!brandId && form.brandMode !== 'NEW'}
                    options={seriesOptions}
                    onChange={(v?: number) =>
                      v === -1
                        ? patch({
                            seriesId: undefined,
                            newSeriesName: seriesSearch.trim(),
                          })
                        : patch({ seriesId: v, newSeriesName: undefined })
                    }
                    style={{ width: '100%' }}
                    aria-label="系列"
                  />
                  {form.newSeriesName && (
                    <div
                      style={{
                        fontSize: 12,
                        color: palette.link,
                        marginTop: 4,
                      }}
                    >
                      通过时新建系列「{form.newSeriesName}」
                    </div>
                  )}
                </div>
              </div>
              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: '1fr 1fr',
                  gap: 12,
                }}
              >
                <div>
                  <FieldLabel required>生命周期</FieldLabel>
                  <Select
                    value={form.lifecycleStatus}
                    options={LIFECYCLE_OPTIONS}
                    onChange={(v) => patch({ lifecycleStatus: v })}
                    style={{ width: '100%' }}
                    aria-label="生命周期"
                  />
                  <div
                    style={{ fontSize: 12, color: palette.mute, marginTop: 4 }}
                  >
                    按采购询价时核实的生产状态自动填写
                  </div>
                </div>
                {(form.lifecycleStatus === 4 || form.lifecycleStatus === 5) && (
                  <div>
                    <FieldLabel required>生命周期依据</FieldLabel>
                    <Input
                      value={form.lifecycleSource}
                      maxLength={255}
                      onChange={(e) =>
                        patch({ lifecycleSource: e.target.value })
                      }
                      aria-label="生命周期依据"
                    />
                  </div>
                )}
              </div>
              <div>
                <FieldLabel>商品名称</FieldLabel>
                <Input
                  value={form.productName}
                  maxLength={255}
                  onChange={(e) => patch({ productName: e.target.value })}
                  aria-label="商品名称"
                />
              </div>
              <div>
                <FieldLabel>简短描述</FieldLabel>
                <Input.TextArea
                  value={form.shortDescription}
                  rows={2}
                  maxLength={500}
                  onChange={(e) => patch({ shortDescription: e.target.value })}
                  aria-label="简短描述"
                />
                <div
                  style={{ fontSize: 12, color: palette.mute, marginTop: 4 }}
                >
                  取询盘或导入文件里的中文描述，可改
                </div>
              </div>
            </>
          )}
          <div>
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 8,
                marginBottom: 8,
              }}
            >
              <b style={{ color: palette.ink }}>来源</b>
              <span style={{ fontSize: 12, color: palette.mute }}>
                {c.sources?.length ?? 0} 条
                {c.otherSourceCount
                  ? ` · 其他公司 ${c.otherSourceCount} 次`
                  : ''}
              </span>
              <span style={{ flex: 1 }} />
              <span style={{ fontSize: 12, color: palette.sub }}>
                {evidenceText(c)}
              </span>
            </div>
            <div style={{ display: 'grid', gap: 6 }}>
              {(c.sources ?? []).map((s, i) => (
                <div
                  // biome-ignore lint/suspicious/noArrayIndexKey: 来源没有对外的 id
                  key={i}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 8,
                    padding: '8px 12px',
                    borderRadius: 8,
                    background: palette.inset,
                    fontSize: 13,
                  }}
                >
                  <Pill
                    tone={
                      s.sourceType === 4
                        ? 'green'
                        : s.sourceType === 3
                          ? 'accent'
                          : s.sourceType === 2
                            ? 'violet'
                            : 'gray'
                    }
                  >
                    {s.sourceTypeName}
                  </Pill>
                  {s.customerInquiryId && (
                    <Link
                      className="zhul-link zhul-link-doc"
                      to={`/inquiry/customer-inquiries/${s.customerInquiryId}`}
                    >
                      {s.inquiryCode}
                    </Link>
                  )}
                  {s.originalModel && s.originalModel !== c.mpnRaw && (
                    <span style={{ color: palette.sub }}>
                      「{s.originalModel}」
                    </span>
                  )}
                  {s.soId && (
                    <Link
                      to={`/sales/orders/${s.soId}`}
                      className="zhul-link zhul-link-doc"
                    >
                      {s.soNo}
                    </Link>
                  )}
                  {s.fileName && (
                    <span style={{ color: palette.sub }}>
                      {s.fileName}
                      {s.createBy && (
                        <>
                          {' · '}
                          <UserName value={s.createBy} />
                        </>
                      )}
                    </span>
                  )}
                  <span style={{ flex: 1 }} />
                  <span style={{ fontSize: 12, color: palette.mute }}>
                    {formatDateTime(s.createTime)}
                  </span>
                </div>
              ))}
            </div>
          </div>
          {editable && (
            <div style={{ fontSize: 12, color: palette.mute }}>
              通过后在商品库新建这个商品，所有来源的询盘型号自动关联；商品库已有相同型号时改为并入。
            </div>
          )}
        </div>
      )}
      {c && (
        <RejectModal
          open={rejecting}
          label={c.mpnRaw}
          onClose={() => setRejecting(false)}
          busy={busy}
          onSubmit={async (reason, note) => {
            if (
              await run(() => candidateApi.reject(c.id, reason, note), '已驳回')
            )
              setRejecting(false);
          }}
        />
      )}
      {c && (
        <MergeModal
          open={merging}
          candidate={c}
          onClose={() => setMerging(false)}
          busy={busy}
          onSubmit={async (productId, reason, brandAlias) => {
            if (
              await run(
                () => candidateApi.merge(c.id, productId, reason, brandAlias),
                '已并入',
              )
            )
              setMerging(false);
          }}
        />
      )}
    </Drawer>
  );
};

/** 批量修改品牌、品类：两项都可清空，没选的保持不变 */
export const BatchEditModal: React.FC<{
  open: boolean;
  ids: number[];
  onClose: () => void;
  onDone: () => void;
}> = ({ open, ids, onClose, onDone }) => {
  const { message } = App.useApp();
  const [brands, setBrands] = useState<BrandOption[]>([]);
  const [categories, setCategories] = useState<CategoryOption[]>([]);
  const [brandId, setBrandId] = useState<number>();
  const [categoryId, setCategoryId] = useState<number>();
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!open) return;
    setBrandId(undefined);
    setCategoryId(undefined);
    Promise.all([brandApi.options(), categoryApi.options(0)])
      .then(([b, cats]) => {
        setBrands(b);
        setCategories(cats);
      })
      .catch((e) => message.error(readBizError(e).message));
  }, [open, message]);
  const submit = async () => {
    setBusy(true);
    try {
      const r = await candidateApi.batchEdit(ids, brandId, categoryId);
      message.success(
        `已修改 ${r.updated} 个${r.skipped ? `，跳过 ${r.skipped} 个（已审核）` : ''}`,
      );
      onDone();
    } catch (e) {
      message.error(readBizError(e).message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal
      open={open}
      title={`批量修改 · 已选 ${ids.length} 个`}
      okText="确定"
      okButtonProps={{
        disabled: brandId === undefined && categoryId === undefined,
        loading: busy,
      }}
      onCancel={onClose}
      onOk={submit}
      destroyOnHidden
    >
      <div style={{ display: 'grid', gap: 16, margin: '8px 0' }}>
        <div>
          <FieldLabel>品牌</FieldLabel>
          <Select
            allowClear
            value={brandId}
            showSearch={{ optionFilterProp: 'label' }}
            placeholder="不修改"
            options={brands.map((b) => ({ value: b.id, label: b.brandName }))}
            onChange={setBrandId}
            style={{ width: '100%' }}
            aria-label="批量修改品牌"
          />
        </div>
        <div>
          <FieldLabel>品类</FieldLabel>
          <Select
            allowClear
            value={categoryId}
            showSearch={{ optionFilterProp: 'label' }}
            placeholder="不修改"
            options={groupedCategoryOptions(categories)}
            onChange={setCategoryId}
            style={{ width: '100%' }}
            aria-label="批量修改品类"
          />
        </div>
      </div>
    </Modal>
  );
};

const RejectModal: React.FC<{
  open: boolean;
  label: string;
  busy?: boolean;
  onClose: () => void;
  onSubmit: (reason: number, note?: string) => void;
}> = ({ open, label, busy, onClose, onSubmit }) => {
  const { palette } = useAppTheme();
  const [reason, setReason] = useState(1);
  const [note, setNote] = useState('');
  useEffect(() => {
    if (open) {
      setReason(1);
      setNote('');
    }
  }, [open]);
  return (
    <Modal
      open={open}
      title={`驳回候选 · ${label}`}
      okText="驳回"
      confirmLoading={busy}
      okButtonProps={{ danger: true, disabled: reason === 3 && !note.trim() }}
      onCancel={onClose}
      onOk={() => onSubmit(reason, note.trim() || undefined)}
      destroyOnHidden
    >
      <div style={{ color: palette.sub, marginBottom: 12 }}>
        驳回后这个写法以后再出现，只记录来源，不再进入待审核；可以在「已驳回」里重新打开。
      </div>
      <Radio.Group
        value={reason}
        onChange={(e) => setReason(e.target.value)}
        options={[
          { value: 1, label: '不是型号（如描述、参数写法）' },
          { value: 2, label: '型号错误' },
          { value: 3, label: '其他（须说明）' },
        ]}
        style={{ display: 'grid', gap: 8 }}
      />
      {reason === 3 && (
        <Input.TextArea
          value={note}
          rows={2}
          maxLength={200}
          onChange={(e) => setNote(e.target.value)}
          style={{ marginTop: 12 }}
          aria-label="驳回说明"
        />
      )}
    </Modal>
  );
};

export const MergeModal: React.FC<{
  open: boolean;
  candidate: Candidate;
  busy?: boolean;
  onClose: () => void;
  onSubmit: (productId: number, reason?: string, brandAlias?: boolean) => void;
}> = ({ open, candidate, busy, onClose, onSubmit }) => {
  const { palette } = useAppTheme();
  const [options, setOptions] = useState<ProductOption[]>([]);
  const [target, setTarget] = useState<ProductOption>();
  const [brandAlias, setBrandAlias] = useState<boolean>();
  const value = target?.id;
  // 候选的品牌没认出时，要回答原文是不是目标品牌的另一种写法；不预选，免得把填错的品牌记成别名
  const brandText = candidate.brandText?.trim();
  const askBrand =
    !!target &&
    !!brandText &&
    (!candidate.brandId || candidate.brandName === 'Others') &&
    target.brandName !== 'Others';
  const [reason, setReason] = useState('');
  const search = useCallback(
    (kw: string) => {
      productApi
        .search(kw || candidate.mpnRaw, undefined, 20)
        .then(setOptions)
        .catch(() => setOptions([]));
    },
    [candidate.mpnRaw],
  );
  useEffect(() => {
    if (open) {
      setTarget(undefined);
      setBrandAlias(undefined);
      setReason('');
      search('');
    }
  }, [open, search]);
  return (
    <Modal
      open={open}
      title={`并入已有商品 · ${candidate.mpnRaw}`}
      okText="并入"
      confirmLoading={busy}
      okButtonProps={{
        disabled: !value || (askBrand && brandAlias === undefined),
      }}
      footer={(_, { OkBtn, CancelBtn }) => (
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <span
            style={{
              flex: 1,
              textAlign: 'left',
              fontSize: 12,
              color: palette.mute,
            }}
          >
            并入后不能撤销
          </span>
          <CancelBtn />
          <OkBtn />
        </div>
      )}
      onCancel={onClose}
      onOk={() =>
        value &&
        onSubmit(
          value,
          reason.trim() || undefined,
          askBrand ? brandAlias : undefined,
        )
      }
      destroyOnHidden
    >
      <div style={{ color: palette.sub, marginBottom: 12 }}>
        适合写法不同的同一型号：并入后所有来源的询盘型号关联到所选商品。
        {refText(candidate.references) &&
          ` 引用它的单据一起改为所选商品：${refText(candidate.references)}。`}
      </div>
      <Select
        value={value}
        showSearch={{ filterOption: false, onSearch: search }}
        onChange={(v) => {
          setTarget(options.find((p) => p.id === v));
          setBrandAlias(undefined);
        }}
        placeholder="搜索型号或名称"
        options={options
          .filter((p) => !p.candidate)
          .map((p) => ({
            value: p.id,
            label: `${p.brandName} · ${p.mpnDisplay}${p.productName ? ` · ${p.productName}` : ''}`,
          }))}
        style={{ width: '100%' }}
        aria-label="商品"
      />
      {askBrand && (
        <div
          style={{
            marginTop: 12,
            padding: 14,
            borderRadius: 8,
            background: palette.inset,
          }}
        >
          <FieldLabel required style={{ fontWeight: 600 }}>
            「{brandText}」是 {target.brandName} 的另一种写法吗？
          </FieldLabel>
          <Radio.Group
            value={brandAlias}
            onChange={(e) => setBrandAlias(e.target.value)}
            style={{ display: 'grid', gap: 10 }}
          >
            <Radio value={true}>
              是，同一品牌
              <div style={{ fontSize: 12, color: palette.mute }}>
                记为 {target.brandName} 的别名，以后的单据和素材都归到{' '}
                {target.brandName}
              </div>
            </Radio>
            <Radio value={false}>
              不是，这条候选的品牌填错了
              <div style={{ fontSize: 12, color: palette.mute }}>
                只并入这个型号，不加别名
              </div>
            </Radio>
          </Radio.Group>
        </div>
      )}
      <Input
        value={reason}
        maxLength={180}
        onChange={(e) => setReason(e.target.value)}
        placeholder="并入原因（选填），如：写法不同的同一型号"
        style={{ marginTop: 12 }}
        aria-label="并入原因"
      />
    </Modal>
  );
};

// ---------------------------------------------------------------- 列表

const Candidates: React.FC = () => {
  const { palette } = useAppTheme();
  const { message, modal } = App.useApp();
  const access = useAccess();
  const canReview = !!access['product:candidate:review'];
  const [view, setView] = useState<View>('list');
  const [status, setStatus] = useState<Status>(1);
  const [counts, setCounts] = useState<TabCounts>();
  const [importOpen, setImportOpen] = useState(false);
  const [search] = useSearchParams();
  const [keyword, setKeyword] = useState(search.get('keyword') ?? '');
  const [level, setLevel] = useState<number>();
  const [brandState, setBrandState] = useState<number>();
  const [categoryState, setCategoryState] = useState<number>();
  const [query, setQuery] = useState<{
    keyword?: string;
    level?: number;
    brandState?: number;
    categoryState?: number;
  }>(() => ({ keyword: search.get('keyword') || undefined }));
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = usePageSize(20);
  const [rows, setRows] = useState<Candidate[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string>();
  const [selected, setSelected] = useState<Candidate[]>([]);
  const [viewing, setViewing] = useState<number>();
  const [busy, setBusy] = useState(false);
  const [aiJob, setAiJob] = useState<AiFill | null>(readAiJob);
  const [aiDone, setAiDone] = useState<AiFill | null>(null);
  const [editing, setEditing] = useState(false);

  const load = useCallback(async () => {
    if (view === 'unlinked') return;
    setLoading(true);
    setError(undefined);
    try {
      const res = await candidateApi.page({
        page,
        pageSize,
        status,
        ...query,
      });
      setRows(res.records);
      setTotal(res.total);
    } catch (e) {
      setError(readBizError(e).message);
    } finally {
      setLoading(false);
    }
  }, [page, pageSize, view, status, query]);

  const [unlinkedCount, setUnlinkedCount] = useState<number>();
  const refreshCount = useCallback(() => {
    candidateApi
      .counts(query)
      .then(setCounts)
      .catch(() => setCounts(undefined));
    if (canReview) {
      candidateApi
        .unlinked({ page: 1, pageSize: 1 })
        .then((r) => setUnlinkedCount(r.total))
        .catch(() => setUnlinkedCount(undefined));
    }
  }, [query, canReview]);

  useEffect(() => {
    load();
  }, [load]);

  // 从其他页面返回时列表和页签计数一起重新取（audit UI-055）
  useOnReactivate(() => {
    load();
    refreshCount();
  });
  useEffect(refreshCount, [refreshCount]);

  // AI 解析跑完只刷新列表和计数，不关正在审核的抽屉（audit UI-062）；
  // 轮询回调用最新的取数函数，按当前的页签、筛选、页码刷新（audit UI-083）
  const reload = useRef(() => {});
  reload.current = () => {
    load();
    refreshCount();
  };

  const changed = () => {
    setViewing(undefined);
    setSelected([]);
    load();
    refreshCount();
  };

  // 轮询运行中的批量 AI 解析；跑完提示结果并刷新列表
  useEffect(() => {
    if (!aiJob?.taskId) return;
    const taskId = aiJob.taskId;
    const timer = setInterval(async () => {
      try {
        const r = await candidateApi.aiFillStatus(taskId);
        if (r.status !== 3 && r.status !== 4) return;
        setAiJob(null);
        writeAiJob(null);
        if (r.status === 4) {
          message.error(
            `AI 解析失败：${r.errorMessage || '未知原因'}，候选没有变化`,
          );
          return;
        }
        setAiDone({ ...r, skipped: aiJob.skipped });
        reload.current();
      } catch (e) {
        // 只有任务确实查不到（如换了账号）才停止跟踪；网络抖动、5xx 等下次继续查（audit UI-084）
        if (readBizError(e).errorCode !== AI_TASK_NOT_FOUND) return;
        setAiJob(null);
        writeAiJob(null);
      }
    }, 3000);
    return () => clearInterval(timer);
  }, [aiJob?.taskId]);

  const aiFill = async (mode: AiFillMode) => {
    if (selected.length > AI_FILL_MAX) {
      message.warning(`每次最多 ${AI_FILL_MAX} 条，已选 ${selected.length} 条`);
      return;
    }
    try {
      const r = await candidateApi.aiFill(
        mode,
        selected.map((c) => c.id),
      );
      setAiDone(null);
      if (!r.taskId) {
        message.info(
          mode === 'brand'
            ? '选中的候选品牌都已确认，没有需要解析的'
            : '选中的候选都已选了细分品类，没有需要解析的',
        );
        return;
      }
      const job = { ...r, mode };
      setAiJob(job);
      writeAiJob(job);
      setSelected([]);
    } catch (e) {
      message.error(readBizError(e).message);
    }
  };

  /** 批量通过前提示：没选品类（或品牌待确认）的会被跳过 */
  const batch = () => {
    const missing = selected.filter((c) => !c.categoryId || !c.brandId);
    if (missing.length === 0) {
      approve(selected);
      return;
    }
    const ready = selected.filter((c) => c.categoryId && c.brandId);
    const list = (
      <div
        style={{ display: 'grid', gap: 4, maxHeight: 280, overflow: 'auto' }}
      >
        {missing.map((c) => (
          <div key={c.id}>
            {[c.brandName || c.brandText, c.mpnRaw].filter(Boolean).join(' ')}：
            {!c.categoryId ? '还没选品类' : '品牌待确认'}
          </div>
        ))}
      </div>
    );
    if (ready.length === 0) {
      modal.warning({
        title: `选中的 ${missing.length} 个都还不能通过`,
        content: (
          <>
            <div style={{ marginBottom: 8 }}>
              请先打开候选选好品类、确认品牌，再批量通过。
            </div>
            {list}
          </>
        ),
        okText: '知道了',
      });
      return;
    }
    modal.confirm({
      title: `有 ${missing.length} 个还没选品类或品牌待确认`,
      content: (
        <>
          <div style={{ marginBottom: 8 }}>
            这些会被跳过，只通过其余 {ready.length} 个。
          </div>
          {list}
        </>
      ),
      okText: `通过其余 ${ready.length} 个`,
      cancelText: '先去选品类',
      onOk: () => approve(ready),
    });
  };

  const approve = async (rows: Candidate[]) => {
    setBusy(true);
    try {
      const r = await candidateApi.batchApprove(rows.map((c) => c.id));
      if (r.skipped.length) {
        modal.info({
          title: `已建档 ${r.approved} 个，跳过 ${r.skipped.length} 个`,
          content: (
            <div style={{ display: 'grid', gap: 4 }}>
              {r.skipped.map((s) => (
                <div key={s.id}>
                  {s.label || s.id}：{s.reason}
                </div>
              ))}
            </div>
          ),
        });
      } else {
        message.success(`已建档 ${r.approved} 个`);
      }
      changed();
    } catch (e) {
      message.error(readBizError(e).message);
    } finally {
      setBusy(false);
    }
  };

  const brandCell = (c: Candidate) =>
    c.brandId ? (
      // 两行都单行省略、悬停看全文，长型号不折行撑高（D21）
      <div style={{ minWidth: 0 }}>
        <EllipsisText
          text={`${c.brandName} · ${c.mpnRaw}`}
          style={{ color: palette.ink, fontWeight: 600 }}
        />
        {/* 第二行同样单行省略，截断时悬停看全文（订货号、商品编号不会丢） */}
        <EllipsisText
          style={{ fontSize: 12, lineHeight: '18px', color: palette.mute }}
          text={
            <>
              {c.aiBrand === 1 && (
                <>
                  <AiTag /> {c.brandText ? `原文「${c.brandText}」 ` : ''}
                </>
              )}
              {c.aiBrand === 2 && (
                <>
                  <AiTag
                    text={
                      c.aiBrandName
                        ? `AI 未识别：${c.aiBrandName}`
                        : 'AI 未识别'
                    }
                  />{' '}
                </>
              )}
              {c.originalModel
                ? `回填自「${c.originalModel}」`
                : c.aiBrand
                  ? ''
                  : '品牌 ✓'}
              {c.orderCode ? ` · 订货号 ${c.orderCode}` : ''}
              {c.status === 1 && c.productId
                ? ` · 商品编号 ${c.productId}`
                : ''}
            </>
          }
        />
      </div>
    ) : (
      <div style={{ minWidth: 0 }}>
        {/* 名称用墨色，「待确认品牌」作为状态标签放第二行：整行标题不再染成警告色 */}
        <EllipsisText
          text={`${c.brandText || '（空）'} · ${c.mpnRaw}`}
          style={{ color: palette.ink, fontWeight: 600 }}
        />
        {/* 第二行同样单行省略，截断时悬停看全文（订货号、商品编号不会丢） */}
        <EllipsisText
          style={{ fontSize: 12, lineHeight: '18px', color: palette.mute }}
          text={
            <>
              <Pill tone="orange">待确认品牌</Pill>
              {c.aiBrand === 2 && c.aiBrandName && (
                <>
                  {' '}
                  <AiTag text={`AI 未识别：${c.aiBrandName}`} />
                </>
              )}
              {c.orderCode ? ` · 订货号 ${c.orderCode}` : ''}
              {c.status === 1 && c.productId
                ? ` · 商品编号 ${c.productId}`
                : ''}
            </>
          }
        />
      </div>
    );

  const columns: TableColumnsType<Candidate> = [
    {
      title: '品牌 · 型号',
      key: 'model',
      width: 280,
      fixed: 'left',
      render: (_, c) => brandCell(c),
    },
    {
      title: status === 1 ? '品类（建议）' : '品类',
      key: 'category',
      width: 130,
      render: (_, c) =>
        c.categoryName ? (
          <div style={{ display: 'grid', gap: 4, justifyItems: 'start' }}>
            {c.categoryName}
            {c.aiCategory === 1 && <AiTag />}
          </div>
        ) : (
          <span style={{ color: palette.mute }}>— 请选择</span>
        ),
    },
    {
      title: '名称',
      dataIndex: 'productName',
      width: 240,
      render: (v?: string) => (
        <EllipsisText text={v} style={{ fontSize: 12, color: palette.sub }} />
      ),
    },
    {
      // 可信度和依据合成一列，计数与档位同一来源（原「热度」列并入，UI-139 第 7 批）
      title: '可信度',
      key: 'level',
      width: 170,
      render: (_, c) => <LevelCell c={c} />,
    },
    {
      title: '来源',
      key: 'sources',
      width: 230,
      render: (_, c) => <SourceCell c={c} />,
    },
    ...(status === 1
      ? [
          {
            title: '被单据引用',
            key: 'refs',
            width: 190,
            render: (_: unknown, c: Candidate) => <RefCell c={c} />,
          },
        ]
      : [
          {
            title: '结果',
            key: 'result',
            width: 200,
            render: (_: unknown, c: Candidate) => (
              <div>
                {c.productId ? (
                  <Link to={`/product/products/${c.productId}`}>
                    {c.productLabel}
                  </Link>
                ) : (
                  <span>
                    {c.rejectReasonName}
                    {c.rejectNote ? `：${c.rejectNote}` : ''}
                  </span>
                )}
                <div style={{ fontSize: 12, color: palette.mute }}>
                  {c.reviewedByName}
                </div>
              </div>
            ),
          },
        ]),
    ...auditColumns<Candidate>(),
    {
      // lint-ui-ignore row-actions: 候选商品审核队列，保留文字按钮
      title: '操作',
      key: 'actions',
      width: 90,
      fixed: 'right',
      render: (_, c) => (
        <button
          type="button"
          className="zhul-link"
          onClick={() => setViewing(c.id)}
        >
          {status === 1 && canReview ? '审核' : '查看'}
        </button>
      ),
    },
  ];
  const columnsSet = useColumnSettings('product-candidates', columns, {
    hidden: ['来源', ...(status === 1 ? ['被单据引用'] : [])],
  });

  // 状态改了自己就生效，即查再调一次时条件没变不重复取数
  const apply = () => {
    setQuery((q) =>
      keepIfSame(q, {
        keyword: keyword.trim() || undefined,
        level,
        brandState,
        categoryState,
      }),
    );
    setPage(1);
  };

  return (
    <div>
      <PageHeader
        help={HELP.page}
        extra={
          // 「添加候选」只属于候选审核：待关联单据页签的事是关联、AI 识别（页签里的按钮），不放这个主按钮（UI-139 第 7 批）
          view === 'list' && (
            <Button
              type="primary"
              icon={<Plus size="1em" />}
              onClick={() => setImportOpen(true)}
            >
              添加候选
            </Button>
          )
        }
      />
      {/* 待关联单据是另一类内容，用页签；候选状态放搜索区的状态下拉（复审 S3），待审核的列和操作随状态变 */}
      {canReview && (
        <ViewTabs
          activeKey={view}
          onChange={(k) => {
            setView(k as View);
            setPage(1);
            setSelected([]);
          }}
          items={[
            { key: 'list', label: '候选审核' },
            { key: 'unlinked', label: '待关联单据', count: unlinkedCount },
          ]}
        />
      )}
      {view === 'list' && (
        <FilterCard
          instant
          onSearch={apply}
          onReset={() => {
            setStatus(1);
            setSelected([]);
            setKeyword('');
            setLevel(undefined);
            setBrandState(undefined);
            setCategoryState(undefined);
            setQuery({});
            setPage(1);
          }}
          moreCount={
            [query.brandState, query.categoryState].filter((v) => v != null)
              .length
          }
          more={
            <>
              <FilterField label="品牌">
                <Select
                  allowClear
                  value={brandState}
                  onChange={setBrandState}
                  placeholder="全部"
                  options={[
                    { value: 1, label: '品牌已确认' },
                    { value: 2, label: '待确认品牌' },
                    { value: 3, label: 'AI 未识别（Others）' },
                  ]}
                  aria-label="品牌"
                />
              </FilterField>
              <FilterField label="品类">
                <Select
                  allowClear
                  value={categoryState}
                  onChange={setCategoryState}
                  placeholder="全部"
                  options={[
                    { value: 1, label: '已选品类' },
                    { value: 2, label: '未选品类' },
                  ]}
                  aria-label="品类"
                />
              </FilterField>
            </>
          }
        >
          <FilterField label="关键词" span={2} help={HELP.keyword}>
            <Input
              allowClear
              prefix={<Search size={16} />}
              value={keyword}
              onChange={(e) => setKeyword(e.target.value)}
              onPressEnter={apply}
              placeholder="型号、品牌、商品名称"
              aria-label="关键词"
            />
          </FilterField>
          <FilterField label="状态">
            {/* lint-ui-ignore status-select: 候选按状态分开审核（列、批量操作随状态变），后端按状态取，没有「全部」 */}
            <Select<Status>
              value={status}
              onChange={(v) => {
                setStatus(v);
                setPage(1);
                setSelected([]);
              }}
              options={STATUSES.map((t) => {
                const n = counts?.[t.key];
                return {
                  value: t.value,
                  label: n ? `${t.label} · ${n}` : t.label,
                };
              })}
              aria-label="状态"
            />
          </FilterField>
          <FilterField label="可信度">
            <Select
              allowClear
              value={level}
              onChange={setLevel}
              placeholder="全部"
              options={[
                { value: 3, label: '已成交' },
                { value: 2, label: '采购问到有货' },
                { value: 1, label: '询盘出现' },
              ]}
              aria-label="可信度"
            />
          </FilterField>
        </FilterCard>
      )}
      {view === 'unlinked' && <UnlinkedPanel onChanged={refreshCount} />}
      {view === 'list' && aiJob?.taskId && (
        <Card style={{ marginBottom: 16 }}>
          <div style={{ display: 'flex', gap: 12, alignItems: 'center' }}>
            <Spin size="small" />
            <b style={{ color: palette.ink }}>
              AI 正在解析{AI_MODE_NAME[aiJob.mode ?? 'category']} · 共{' '}
              {aiJob.total} 个
            </b>
            <span style={{ color: palette.mute, fontSize: 12 }}>
              {aiJob.skipped ? `跳过 ${aiJob.skipped} 个 · ` : ''}
              可以离开页面，跑完会刷新列表并提示结果
            </span>
          </div>
        </Card>
      )}
      {view === 'list' && aiDone && (
        <Card style={{ marginBottom: 16 }}>
          <div style={{ display: 'flex', gap: 12, alignItems: 'center' }}>
            <Check size="1em" style={{ color: palette.green }} />
            <span style={{ display: 'grid', gap: 2 }}>
              <b style={{ color: palette.ink }}>{aiSummary(aiDone)}</b>
              <span style={{ color: palette.mute, fontSize: 12 }}>
                {aiDone.mode === 'brand'
                  ? '认不出的记为 Others，审核时可以改为新建品牌'
                  : 'AI 填的品类标「AI 建议」，审核时可以改'}
              </span>
            </span>
            <span style={{ flex: 1 }} />
            {aiDone.mode === 'brand' && !!aiDone.unmatched && (
              <button
                type="button"
                className="zhul-link"
                onClick={() => {
                  setBrandState(3);
                  setQuery((q) => ({ ...q, brandState: 3 }));
                  setPage(1);
                }}
              >
                查看 Others
              </button>
            )}
            <Button
              type="text"
              size="small"
              icon={<X size="1em" />}
              onClick={() => setAiDone(null)}
              aria-label="关闭结果提示"
            />
          </div>
        </Card>
      )}
      {view === 'unlinked' ? null : error ? (
        <ErrorHint message={error} onRetry={load} />
      ) : (
        <MainCard
          settings={columnsSet.settings}
          // 结果数交给 MainCard（UI-139 C15）；勾选后换成已选
          count={
            status === 1 && canReview && selected.length > 0 ? undefined : total
          }
          left={
            status === 1 && canReview && selected.length > 0 ? (
              <SelectionCount
                count={selected.length}
                onClear={() => setSelected([])}
              />
            ) : (
              <HelpTip title={status === 1 ? HELP.pending : HELP.done} />
            )
          }
          right={
            status === 1 &&
            canReview && (
              <>
                {(selected.length > 0 || aiJob) &&
                  (['category', 'brand'] as AiFillMode[]).map((mode) => (
                    <ReasonButton
                      key={mode}
                      icon={<Bot size="1em" />}
                      loading={aiJob?.mode === mode}
                      // 正在跑的那个按钮显示加载中；另一个置灰写原因（原来不置灰、点了没反应）
                      disabledReason={
                        aiJob && aiJob.mode !== mode
                          ? '上一次 AI 解析跑完后才能再提交'
                          : undefined
                      }
                      onClick={() => (aiJob ? undefined : aiFill(mode))}
                      title={
                        aiJob
                          ? undefined
                          : `勾选候选后由 AI 补全${AI_MODE_NAME[mode]}，每次最多 ${AI_FILL_MAX} 条`
                      }
                    >
                      {aiJob?.mode === mode
                        ? `AI 解析${AI_MODE_NAME[mode]}中…`
                        : `AI 解析${AI_MODE_NAME[mode]}`}
                    </ReasonButton>
                  ))}
                {selected.length > 0 && (
                  <>
                    <Button
                      icon={<Pencil size="1em" />}
                      onClick={() =>
                        selected.length > BATCH_EDIT_MAX
                          ? message.warning(
                              `每次最多 ${BATCH_EDIT_MAX} 条，已选 ${selected.length} 条`,
                            )
                          : setEditing(true)
                      }
                    >
                      批量修改
                    </Button>
                    <Button
                      type="primary"
                      icon={<Check size="1em" />}
                      loading={busy}
                      onClick={batch}
                    >
                      批量通过
                    </Button>
                  </>
                )}
              </>
            )
          }
        >
          <Table<Candidate>
            rowKey="id"
            columns={columnsSet.columns}
            dataSource={rows}
            loading={loading}
            scroll={{ x: tableScrollX(columnsSet.columns) }}
            rowSelection={
              status === 1 && canReview
                ? {
                    ...selectionLabels(
                      (c: Candidate) =>
                        `${c.brandName ?? c.brandText ?? ''} ${c.mpnRaw}`,
                    ),
                    selectedRowKeys: selected.map((c) => c.id),
                    onChange: (_, rs) => setSelected(rs),
                  }
                : undefined
            }
            locale={{
              emptyText: tableEmpty(
                status === 1
                  ? '没有待审核的候选；确认询盘后，商品库里没有的型号会出现在这里'
                  : '没有记录',
                loading,
              ),
            }}
            pagination={{
              ...PAGER_STYLE,
              current: page,
              pageSize,
              total,
              onChange: (p: number, s: number) => {
                setPage(p);
                setPageSize(s);
              },
            }}
          />
        </MainCard>
      )}
      <ReviewDrawer
        id={viewing}
        canReview={canReview}
        onClose={() => setViewing(undefined)}
        onDone={changed}
      />
      <BatchEditModal
        open={editing}
        ids={selected.map((c) => c.id)}
        onClose={() => setEditing(false)}
        onDone={() => {
          setEditing(false);
          changed();
        }}
      />
      <ImportDrawer
        open={importOpen}
        onClose={() => setImportOpen(false)}
        onDone={changed}
      />
    </div>
  );
};

export default Candidates;
