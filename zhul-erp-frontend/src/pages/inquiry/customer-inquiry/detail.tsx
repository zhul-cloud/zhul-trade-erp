import { history, Link, useAccess, useParams } from '@umijs/max';
import type { TableColumnsType } from 'antd';
import {
  Alert,
  App,
  Button,
  Dropdown,
  Select,
  Skeleton,
  Space,
  Table,
  Tooltip,
} from 'antd';
import {
  ChevronRight,
  CircleAlert,
  CircleX,
  CopyPlus,
  Ellipsis,
  FileText,
  Pencil,
  Plus,
  Trash2,
  User,
} from 'lucide-react';
import React, { useEffect, useState } from 'react';
import { useConfirmDanger } from '@/components/ConfirmDanger';
import { CopyText } from '@/components/CopyText';
import { ActualModelLine } from '@/components/DocFields/ActualModel';
import DocModelCell, {
  DocDescription,
  docModelColumn,
} from '@/components/DocFields/DocModelCell';
import { DocColumns } from '@/components/DocFields/DocPage';
import { ItemRemarkLine } from '@/components/DocFields/ItemRemark';
import SourceNos from '@/components/DocFields/SourceNos';
import { DocFilesCard, type DocNotes } from '@/components/DocFiles';
import { ErrorState, tableEmpty } from '@/components/EmptyState';
import { HelpTip, PageHeader } from '@/components/ListLayout';
import {
  useOnReactivate,
  usePageTitle,
  useTabActive,
} from '@/components/PageTabs/hooks';
import { ReasonButton } from '@/components/ReasonButton';
import { ErrorHint } from '@/pages/product/components/EmptyHint';
import {
  PATHS as QUOTATION_PATHS,
  QuotationStatusPill,
} from '@/pages/quotation/components';
import {
  type QuotationListItem,
  quotationApi,
} from '@/pages/quotation/service';
import { ChainCard } from '@/pages/sales/components';
import { describeFailovers } from '@/pages/system/ai-settings/aiConfig';
import { useAppTheme } from '@/theme/AppTheme';
import { DICT_SOURCE_CHANNEL, useDictOptions } from '@/utils/dict';
import { formatAmount, formatDateTime } from '@/utils/format';
import { tableScrollX } from '@/utils/tableScroll';
import {
  Card,
  DeadlineText,
  LevelPill,
  MigratedPill,
  Pill,
  PriceSummary,
  Progress,
  StatusPill,
  TaskStatusPill,
  useLevels,
  useLifecycles,
} from '../shared/components';
import {
  CHANNEL_SUPPLIER,
  channelLabel,
  formatMinutes,
  ITEM_NO_STOCK,
  ITEM_PENDING,
  LIFECYCLE_DISCONTINUED,
  noStockText,
  PATHS,
  PRICE_SOURCE_HISTORY,
  reorderable,
  STATUS,
} from '../shared/constants';
import { FileTile, useFilePreview } from '../shared/FilePreview';
import { ItemPhotosLink } from '../shared/ItemPhotos';
import QuoteExtras from '../shared/QuoteExtras';
import {
  type InquiryAppend,
  type InquiryDetail,
  type InquiryDownstream,
  type InquiryItem,
  inquiryApi,
  myTaskApi,
  type ReturnedTask,
  readBizError,
} from '../shared/service';
import AppendModal from './AppendModal';
import { TileMenu, useAttachmentKind } from './attachmentKind';
import EditInquiryModal from './EditInquiryModal';
import GoQuoteModal from './GoQuoteModal';
import NameplateCard from './NameplateCard';
import NewInquiryModal from './NewInquiryModal';
import { ParseProgressCard } from './ParseProgress';
import VerifyModal from './VerifyModal';

const Meta: React.FC<{ label: string; children: React.ReactNode }> = ({
  label,
  children,
}) => {
  const { palette } = useAppTheme();
  return (
    <div style={{ display: 'grid', gap: 2 }}>
      <span style={{ color: palette.ink, fontWeight: 600 }}>{children}</span>
      <span style={{ color: palette.mute, fontSize: 12 }}>{label}</span>
    </div>
  );
};

const CustomerInquiryDetailPage: React.FC = () => {
  const { levelOptions } = useLevels();
  const { lifecycleLabel } = useLifecycles();
  const { labelOf: sourceLabel } = useDictOptions(DICT_SOURCE_CHANNEL);
  const { id } = useParams<{ id: string }>();
  const inquiryId = Number(id);
  const { palette } = useAppTheme();
  const { message, modal } = App.useApp();
  const confirmDanger = useConfirmDanger();
  const [detail, setDetail] = useState<InquiryDetail | null>(null);
  usePageTitle(
    detail ? `询盘单 ${detail.inquiry.inquiryCode}` : undefined,
    detail?.inquiry.inquiryCode,
  );
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [goQuoteOpen, setGoQuoteOpen] = useState(false);
  const [appendOpen, setAppendOpen] = useState(false);
  const [editOpen, setEditOpen] = useState(false);
  /** 再下一单（openspec feedback-1211） */
  const [reorderOpen, setReorderOpen] = useState(false);
  const [quotations, setQuotations] = useState<QuotationListItem[]>();
  /** 报价单取失败：就地说明加重试，不当作「还没有报价单」（UI-139 第 6 批复审 C6） */
  const [quotationsError, setQuotationsError] = useState<string>();
  /** 采购以型号存疑退回、等业务员核实的任务（12-04 反馈第 3 条） */
  const [returned, setReturned] = useState<ReturnedTask[]>([]);
  const [verifying, setVerifying] = useState<ReturnedTask>();
  const preview = useFilePreview();
  const { plateMenu } = useAttachmentKind(
    inquiryId,
    () => load(),
    preview.open,
  );
  const access = useAccess() as Record<string, boolean>;
  const canQuote = !!access.quotationList;
  const canDelete = !!access['inquiry:customer:delete'];
  // 货源店铺属于供应链内部信息：有「查看货源信息」权限才显示
  const canSeeShop = !!access['inquiry:supplier:view'];
  const load = async () => {
    setError('');
    try {
      const d = await inquiryApi.detail(inquiryId);
      setDetail(d);
      setReturned(
        d.inquiry.needsReview ? await inquiryApi.returnedTasks(inquiryId) : [],
      );
    } catch (e) {
      setError(readBizError(e).message);
    }
    if (canQuote) loadQuotations();
  };
  /** 备注与补充附件改完只合并这一块，不整页重取 */
  const applyNotes = (n: DocNotes) =>
    setDetail(
      (d) =>
        d && {
          ...d,
          remark: n.remark,
          files: n.files,
          docEditable: n.editable,
        },
    );
  const loadQuotations = () => {
    setQuotationsError(undefined);
    quotationApi
      .byInquiry(inquiryId)
      .then(setQuotations)
      .catch((e) => setQuotationsError(readBizError(e).message));
  };

  /**
   * 去报价：型号都已回价时直接按询盘报价；有型号还在询价时先选型号（还在询价的可以按无货报）
   */
  const goQuote = async (itemIds?: number[]) => {
    if (!itemIds && detail?.items.some((i) => i.quoteStatus === ITEM_PENDING)) {
      setGoQuoteOpen(true);
      return;
    }
    setBusy(true);
    try {
      const q = await quotationApi.create(
        itemIds ? { itemIds } : { inquiryIds: [inquiryId] },
      );
      if (q.pendingItemCount) {
        message.info(`还有 ${q.pendingItemCount} 个型号在询价，回价后可以再报`);
      }
      history.push(QUOTATION_PATHS.detail(q.id));
    } catch (e) {
      message.error(readBizError(e).message);
    } finally {
      setBusy(false);
    }
  };

  useEffect(() => {
    load();
  }, [inquiryId]);
  // 从其他页面返回时重新取数（audit UI-055）
  useOnReactivate(load);

  // 解析中（含追加型号的解析）时每 5 秒刷新一次，解析完自动显示结果
  const appendParsing = detail?.openAppend?.status === 1;
  // 在后台标签里不刷新，切回来再继续
  const tabActive = useTabActive();
  useEffect(() => {
    if (!tabActive) return undefined;
    if (detail?.inquiry.status !== STATUS.PARSING && !appendParsing)
      return undefined;
    const t = window.setInterval(load, 5000);
    return () => window.clearInterval(t);
  }, [detail?.inquiry.status, appendParsing, tabActive]);

  const run = async (
    fn: () => Promise<unknown>,
    ok: string,
    then?: () => void,
  ) => {
    setBusy(true);
    try {
      await fn();
      message.success(ok);
      if (then) then();
      else load();
    } catch (e) {
      message.error(readBizError(e).message);
    } finally {
      setBusy(false);
    }
  };

  if (error) return <ErrorHint page message={error} onRetry={load} />;
  if (!detail) return <Skeleton active paragraph={{ rows: 12 }} />;

  const inq = detail.inquiry;
  const pricedCount = detail.items.filter((i) => i.selectedQuote).length;
  const quotedCount = detail.items.filter((i) => i.quoted).length;
  const cancellable =
    inq.status <= STATUS.READY && inq.status !== STATUS.CANCELLED;

  const askDelete = async () => {
    setBusy(true);
    let refs: InquiryDownstream[];
    try {
      refs = await inquiryApi.downstream(inquiryId);
    } catch (e) {
      message.error(readBizError(e).message);
      return;
    } finally {
      setBusy(false);
    }
    if (refs.length > 0) {
      const dialog = modal.info({
        title: '这条询盘不能删除',
        width: 560,
        okText: '知道了',
        content: (
          <DownstreamList refs={refs} onNavigate={() => dialog.destroy()} />
        ),
      });
      return;
    }
    confirmDanger({
      title: '删除这条询盘？',
      content: (
        <>
          <div style={{ fontWeight: 600, marginBottom: 6 }}>
            {inq.inquiryCode} · {inq.customerName}
          </div>
          删除后询盘从列表里消失，询价任务一并删除；可以联系管理员恢复。只是不打算跟进了，建议用「取消询盘」，记录会保留在统计里。
        </>
      ),
      cancelText: '再想想',
      onOk: () =>
        run(
          () => inquiryApi.remove(inquiryId),
          '询盘已删除',
          () => history.push(PATHS.inquiries),
        ),
    });
  };

  const actualEditable = inq.status !== STATUS.CANCELLED && !inq.migrated;
  const quoteStatus = (r: InquiryItem) =>
    r.quoted ? (
      <Pill tone="indigo" dot>
        已报出
      </Pill>
    ) : r.priceSource === PRICE_SOURCE_HISTORY ? (
      <Pill tone="cyan" dot>
        复用历史价
      </Pill>
    ) : r.quoteStatus === ITEM_PENDING ? (
      <Pill tone="orange" dot>
        待询价
      </Pill>
    ) : r.quoteStatus === ITEM_NO_STOCK ? (
      <Pill tone="mute" dot>
        无货
      </Pill>
    ) : (
      <Pill tone="green" dot>
        已回价
      </Pill>
    );
  const archive = (r: InquiryItem) =>
    r.archiveStatus === 1 ? (
      // 型号本身就能点开商品档案，不再放「查看商品」
      <Pill tone="green">已建档</Pill>
    ) : r.archiveStatus === 2 ? (
      <Pill tone="orange">候选中</Pill>
    ) : r.archiveStatus === 3 ? (
      <Pill tone="gray">待回填真实型号</Pill>
    ) : null;
  const price = (r: InquiryItem) => {
    if (r.quoteStatus === ITEM_NO_STOCK && !r.selectedQuote) {
      return (
        <span style={{ color: palette.mute, fontSize: 12 }}>
          {noStockText(r.noStockReasonName, r.noStockNote)}
        </span>
      );
    }
    if (!r.selectedQuote)
      return (
        <span style={{ color: palette.mute, fontSize: 12 }}>等待采购回价</span>
      );
    const q = r.selectedQuote;
    return (
      <span style={{ display: 'inline-flex', flexDirection: 'column' }}>
        <span style={{ color: palette.ink, fontWeight: 600 }}>
          <PriceSummary value={q} />
        </span>
        <QuoteExtras quote={q} />
        {q.note && (
          <span
            style={{
              color: palette.sub,
              fontSize: 12,
              whiteSpace: 'pre-wrap',
              wordBreak: 'break-word',
            }}
          >
            备注：{q.note}
          </span>
        )}
        <span style={{ color: palette.mute, fontSize: 12 }}>
          {q.daysAgo != null
            ? q.daysAgo === 0
              ? '今天'
              : `${q.daysAgo} 天前`
            : ''}
        </span>
      </span>
    );
  };
  /** 采购成本价那条回价的渠道与店铺 */
  const shop = (r: InquiryItem) => {
    const q = r.selectedQuote;
    if (!q || q.channel == null) return null;
    return (
      <span
        style={{ display: 'flex', alignItems: 'center', gap: 6, minWidth: 0 }}
      >
        <span style={{ flex: 'none' }}>
          <Pill tone={q.channel === CHANNEL_SUPPLIER ? 'accent' : 'orange'}>
            {channelLabel(q.channel)}
          </Pill>
        </span>
        <CopyText text={q.shopName}>
          <span style={{ fontWeight: 600, overflowWrap: 'anywhere' }}>
            {q.shopName || '—'}
          </span>
        </CopyText>
      </span>
    );
  };
  // 次要列并到相关列、描述放在型号下面单独一行，左栏里不横向滚动（同询盘确认页 R41，UI-128）
  const top = {
    onCell: (r: InquiryItem) => ({
      style: r.description
        ? {
            verticalAlign: 'top' as const,
            borderBottom: 'none',
            paddingBottom: 8,
          }
        : { verticalAlign: 'top' as const },
    }),
  };
  // lint-ui-ignore detail-width: 询盘单型号明细不在带内边距的卡片里（D81），1366 主栏约 711，列宽 704 放得下，UI-128 实测不横滚
  const columns: TableColumnsType<InquiryItem> = [
    docModelColumn<InquiryItem>((r) => r, {
      ...top,
      title: '型号',
      width: 240,
      render: (_, r) => (
        <DocModelCell
          model={r.confirmedModel}
          brand={r.brand}
          orderCode={r.orderCode}
          productId={r.productId}
          suffix={
            r.lifecycle === LIFECYCLE_DISCONTINUED && r.replacementModel
              ? ` → ${r.replacementModel}`
              : ''
          }
        >
          {r.lifecycle === LIFECYCLE_DISCONTINUED && (
            <span style={{ color: palette.redInk, fontSize: 12 }}>
              {lifecycleLabel(r.lifecycle)}
            </span>
          )}
          <span style={{ display: 'flex', flexWrap: 'wrap', columnGap: 12 }}>
            <ActualModelLine
              actualModel={r.actualModel}
              by={r.actualModelBy}
              at={r.actualModelAt}
              editable={actualEditable}
              onSave={async (value) => {
                const res = await inquiryApi.saveActualModel(
                  inquiryId,
                  r.id,
                  value,
                );
                setDetail((d) =>
                  d
                    ? {
                        ...d,
                        items: d.items.map((it) =>
                          it.id === r.id
                            ? {
                                ...it,
                                actualModel: res.actualModel,
                                actualModelBy: res.actualModelBy,
                                actualModelAt: res.actualModelAt,
                                archiveStatus: res.archiveStatus,
                                archiveStatusName: res.archiveStatusName,
                                productId: res.productId,
                              }
                            : it,
                        ),
                      }
                    : d,
                );
                message.success(value ? '真实型号已保存' : '真实型号已清空');
              }}
            />
            <ItemRemarkLine
              text={r.itemRemark}
              by={r.itemRemarkBy}
              at={r.itemRemarkAt}
              editable={actualEditable}
              onSave={async (value) => {
                const res = await inquiryApi.saveItemRemark(
                  inquiryId,
                  r.id,
                  value,
                );
                setDetail((d) =>
                  d
                    ? {
                        ...d,
                        items: d.items.map((it) =>
                          it.id === r.id
                            ? {
                                ...it,
                                itemRemark: res.remark,
                                itemRemarkBy: res.remarkBy,
                                itemRemarkAt: res.remarkAt,
                              }
                            : it,
                        ),
                      }
                    : d,
                );
                message.success(value ? '型号备注已保存' : '型号备注已清空');
              }}
            />
          </span>
          <ItemPhotosLink model={r.confirmedModel} photos={r.photos} />
        </DocModelCell>
      ),
    }),
    {
      ...top,
      title: '数量',
      align: 'right' as const,
      width: 84,
      render: (_, r) => `${r.quantity} ${r.unit || ''}`,
    },
    {
      ...top,
      title: (
        <span>
          回价 ·{' '}
          <Tooltip title="确认询盘时自动建档：商品库已有的直接关联；没有的进商品候选；写的不是型号的等采购回填真实型号">
            <span>建档</span>
          </Tooltip>
        </span>
      ),
      key: 'status',
      width: 124,
      render: (_, r) => (
        <div style={{ display: 'grid', gap: 4, justifyItems: 'start' }}>
          {quoteStatus(r)}
          {archive(r)}
          {r.taskCode && (
            <span style={{ color: palette.mute, fontSize: 12 }}>
              任务 {r.taskCode.slice(13)}
            </span>
          )}
        </div>
      ),
    },
    {
      ...top,
      title: (
        <span>
          <Tooltip title="由采购定的采购成本价：默认取采购标的推荐报价，多人比价时由采购负责人决定；业务员不能修改">
            <span>采购成本价</span>
          </Tooltip>
          {canSeeShop && (
            <>
              {' · '}
              <Tooltip title="采购成本价那条回价的渠道与店铺（供应商渠道为供应商名称），方便自己找店铺问细节">
                <span>货源店铺</span>
              </Tooltip>
            </>
          )}
        </span>
      ),
      key: 'price',
      width: 256,
      render: (_, r) => (
        <div style={{ display: 'grid', gap: 4, justifyItems: 'start' }}>
          {price(r)}
          {canSeeShop && shop(r)}
        </div>
      ),
    },
  ];

  // 页头操作（照销售订单详情 B1）：每个状态一个主按钮；常用的次要操作为文字按钮；删除、取消收进「更多」
  const textBtn = (
    label: React.ReactNode,
    onClick: () => void,
    icon?: React.ReactNode,
  ) => (
    <Button
      type="text"
      icon={icon}
      disabled={busy}
      style={{ color: busy ? undefined : palette.link }}
      onClick={onClick}
    >
      {label}
    </Button>
  );

  // 右栏：报价单、来源 / 去向与询价任务（D81），报价单要一直看得见
  const side = (
    <div style={{ display: 'grid', gap: 12 }}>
      {canQuote && inq.status >= STATUS.SOURCING && (
        <>
          <h2
            style={{
              margin: 0,
              // 落在页面底上的分组标题离上方卡片 24（16 + 8），比卡片间距大一档（S18）
              marginTop: 8,
              fontSize: 16,
              fontWeight: 600,
              color: palette.ink,
            }}
          >
            报价单
          </h2>
          {quotationsError ? (
            <Card style={{ padding: 0 }}>
              <ErrorState
                compact
                message={`报价单没能加载：${quotationsError}`}
                onRetry={loadQuotations}
              />
            </Card>
          ) : !quotations ? (
            <Skeleton active paragraph={{ rows: 2 }} />
          ) : quotations.length === 0 ? (
            <Card style={{ padding: 16 }}>
              <span style={{ color: palette.mute }}>
                {pricedCount > 0
                  ? '还没有报价单。点右上角「去报价」，带入已回价的型号，定价后发给客户。'
                  : '型号回价后就可以报价，询价中的询盘可以先报已回价的型号。'}
              </span>
            </Card>
          ) : (
            quotations.map((qt) => (
              <Card key={qt.id} style={{ padding: 16 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <Link
                    className="zhul-link zhul-link-doc"
                    to={QUOTATION_PATHS.detail(qt.id)}
                  >
                    {qt.quotationNo}
                  </Link>
                  <span style={{ marginLeft: 'auto' }}>
                    <QuotationStatusPill status={qt.status} />
                  </span>
                </div>
                <div
                  style={{
                    display: 'flex',
                    gap: 8,
                    marginTop: 8,
                    color: palette.sub,
                    fontSize: 12,
                  }}
                >
                  <span>{qt.itemCount} 个型号</span>
                  <b
                    style={{
                      marginLeft: 'auto',
                      color: palette.ink,
                      fontVariantNumeric: 'tabular-nums',
                    }}
                  >
                    {formatAmount(qt.totalAmount, qt.currencyCode)}
                  </b>
                </div>
                <div
                  style={{
                    color: palette.mute,
                    fontSize: 12,
                    marginTop: 4,
                  }}
                >
                  {qt.ownerName ?? '—'} ·{' '}
                  {formatDateTime(qt.sentAt ?? qt.createTime).slice(0, 16)}
                  {qt.sentAt ? ' 发送' : ' 创建'}
                </div>
              </Card>
            ))
          )}
          {quotations && quotations.length > 0 && (
            <ChainCard type="inquiry" id={inquiryId} />
          )}
        </>
      )}
      <h2
        style={{
          margin: 0,
          fontSize: 16,
          fontWeight: 600,
          color: palette.ink,
        }}
      >
        询价任务
      </h2>
      {detail.tasks.length === 0 && (
        <Card>
          <span style={{ color: palette.mute }}>
            {inq.status >= STATUS.SOURCING
              ? '全部型号复用了历史价，不需要询价。'
              : '确认型号后，待询价的型号会按品牌拆成询价任务。'}
          </span>
        </Card>
      )}
      {detail.tasks.map((t) => (
        <Card key={t.id} style={{ padding: 16 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <span style={{ color: palette.ink, fontWeight: 600 }}>
              {t.taskCode}
            </span>
            <span style={{ marginLeft: 'auto', display: 'flex', gap: 6 }}>
              {t.selfSourcing && <Pill tone="gray">业务员自询</Pill>}
              <TaskStatusPill status={t.status} timeout={t.timeout} />
              {t.deferUntil && (
                <Tooltip title={t.deferReason || undefined}>
                  <Pill tone="gray">延后到 {t.deferUntil.slice(5)}</Pill>
                </Tooltip>
              )}
            </span>
          </div>
          <div style={{ color: palette.ink, margin: '8px 0' }}>
            {t.brand}
            {t.category ? ` · ${t.category}` : ''}
          </div>
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 8,
              color: palette.sub,
              fontSize: 12,
            }}
          >
            <User size="1em" />
            {t.assigneeNames.length ? t.assigneeNames.join(' + ') : '待分配'}
            {t.assigneeNames.length > 1 && (
              <span style={{ color: palette.mute }}>（比价）</span>
            )}
            <span style={{ marginLeft: 'auto', color: palette.mute }}>
              已回价 {t.pricedCount}/{t.itemCount}
            </span>
          </div>
          {t.salesRemainingMinutes != null && (
            <div
              style={{
                color: palette.orange,
                fontSize: 12,
                marginTop: 6,
              }}
            >
              {formatMinutes(t.salesRemainingMinutes)}后转给采购
            </div>
          )}
          {t.status !== 1 && t.returnReason > 0 && t.returnNote && (
            <div style={{ color: palette.mute, fontSize: 12, marginTop: 6 }}>
              退回备注：{t.returnNote}
            </div>
          )}
          {t.status === 1 && t.returnReason > 0 && (
            <div style={{ color: palette.orange, fontSize: 12, marginTop: 6 }}>
              已退回等待分配{t.returnNote ? `：${t.returnNote}` : ''}
            </div>
          )}
          {t.canTransfer && (
            <div
              style={{
                display: 'flex',
                justifyContent: 'flex-end',
                gap: 8,
                marginTop: 10,
              }}
            >
              <Button
                size="small"
                disabled={busy}
                onClick={() =>
                  run(() => inquiryApi.transferTasks([t.id]), '已转给采购')
                }
              >
                转采购
              </Button>
              {t.canClaim && (
                <Button
                  size="small"
                  disabled={busy}
                  onClick={() =>
                    run(() => myTaskApi.claim([t.id]), '已领走，去我的询价填价')
                  }
                >
                  我来询价
                </Button>
              )}
            </div>
          )}
          {t.timeout && t.firstAssignedAt && (
            <div style={{ color: palette.redInk, fontSize: 12, marginTop: 6 }}>
              分配于 {formatDateTime(t.firstAssignedAt).slice(5, 16)}
              ，已超过回价时限
            </div>
          )}
        </Card>
      ))}
    </div>
  );

  return (
    <div>
      <PageHeader
        title={inq.inquiryCode}
        tags={
          <>
            <StatusPill status={inq.status} />
            {inq.urgent && <Pill tone="red">紧急</Pill>}
            {inq.autoConfirmed && (
              <Tooltip
                title={`${formatDateTime(inq.autoConfirmedAt).slice(0, 16)} 到时没人确认，由系统确认型号并生成询价任务`}
              >
                <span>
                  <Pill tone="gray">已自动确认</Pill>
                </span>
              </Tooltip>
            )}
            <MigratedPill migrated={inq.migrated} />
          </>
        }
        // 说明行照单据页规范：客户 · 负责人 · 创建时间；询盘日期只留在下方信息卡（UI-139 第 6 批 C14）
        sub={
          <>
            <Link className="zhul-link" to={`/customer/list/${inq.customerId}`}>
              {inq.customerName}
            </Link>
            {` · ${inq.customerType === 2 ? '老客户' : '新客户'}`}
            {inq.ownerName ? ` · ${inq.ownerName}` : ''}
            {` · 创建于 ${formatDateTime(inq.createTime).slice(0, 16)}`}
            {inq.sourceInquiryCode && (
              <>
                {' · '}
                <SourceNos
                  mode="inline"
                  refs={[
                    {
                      no: inq.sourceInquiryCode,
                      href: inq.sourceInquiryId
                        ? `${PATHS.inquiries}/${inq.sourceInquiryId}`
                        : undefined,
                    },
                  ]}
                />
              </>
            )}
          </>
        }
        // 照原型 B1：文字按钮 →「更多」→ 主按钮；主按钮按询盘状态切换，同一时刻只有一个（UI-139 C8）
        extra={
          <>
            {reorderable(inq.status) &&
              textBtn(
                '再下一单',
                () => setReorderOpen(true),
                <CopyPlus size={16} />,
              )}
            {inq.status !== STATUS.CANCELLED &&
              !inq.migrated &&
              textBtn('编辑', () => setEditOpen(true), <Pencil size={16} />)}
            {inq.status === STATUS.PENDING_PARSE &&
              !inq.sourceInquiryCode &&
              textBtn('手动录入', () =>
                history.push(`${PATHS.inquiries}/${inquiryId}/confirm`),
              )}
            {inq.status === STATUS.PARSE_FAILED &&
              textBtn('改为手动录入', () =>
                history.push(`${PATHS.inquiries}/${inquiryId}/confirm`),
              )}
            {!detail.openAppend &&
              (
                [STATUS.SOURCING, STATUS.READY, STATUS.QUOTED] as number[]
              ).includes(inq.status) &&
              textBtn(
                '追加型号',
                () => setAppendOpen(true),
                <Plus size={16} />,
              )}
            {((canDelete && !inq.migrated) || cancellable) && (
              <Dropdown
                trigger={['click']}
                placement="bottomRight"
                disabled={busy}
                menu={{
                  items: [
                    ...(cancellable
                      ? [
                          {
                            key: 'cancel',
                            icon: <CircleX size={16} />,
                            label: '取消询盘',
                          },
                        ]
                      : []),
                    ...(canDelete && !inq.migrated
                      ? [
                          {
                            key: 'delete',
                            icon: <Trash2 size={16} />,
                            label: '删除',
                            danger: true,
                          },
                        ]
                      : []),
                  ],
                  onClick: ({ key }) =>
                    key === 'delete'
                      ? askDelete()
                      : confirmDanger({
                          title: '取消这条询盘？',
                          content:
                            '还没回价的询价任务会一并取消，从采购的待办里消失；已问到的价格仍保留在询价记录里。',
                          okText: '取消询盘',
                          cancelText: '再想想',
                          onOk: () =>
                            run(
                              () => inquiryApi.cancel(inquiryId),
                              '询盘已取消',
                            ),
                        }),
                }}
              >
                <Button
                  type="text"
                  shape="circle"
                  icon={<Ellipsis size={18} />}
                  aria-label="更多操作"
                />
              </Dropdown>
            )}
            {inq.status === STATUS.PENDING_PARSE && inq.sourceInquiryCode ? (
              // 再下一单的询盘没有原文可解析，直接确认型号
              <Button
                type="primary"
                onClick={() =>
                  history.push(`${PATHS.inquiries}/${inquiryId}/confirm`)
                }
              >
                去确认型号
              </Button>
            ) : inq.status === STATUS.PENDING_PARSE ? (
              <Button
                type="primary"
                disabled={busy}
                onClick={() =>
                  run(() => inquiryApi.startParse(inquiryId), '已开始 AI 解析')
                }
              >
                AI 解析
              </Button>
            ) : inq.status === STATUS.PARSE_FAILED ? (
              <Button
                type="primary"
                disabled={busy}
                onClick={() =>
                  run(
                    () => inquiryApi.retryParse(inquiryId),
                    '已重新发起 AI 解析',
                  )
                }
              >
                重新解析
              </Button>
            ) : inq.status === STATUS.PENDING_CONFIRM ? (
              <Button
                type="primary"
                onClick={() =>
                  history.push(`${PATHS.inquiries}/${inquiryId}/confirm`)
                }
              >
                去确认型号
              </Button>
            ) : (
              canQuote &&
              inq.status >= STATUS.SOURCING &&
              inq.status !== STATUS.CANCELLED &&
              (detail.items.length === 0 ? (
                <ReasonButton
                  type="primary"
                  icon={<FileText size="1em" />}
                  disabledReason="还没有型号，先追加型号再报价"
                >
                  {inq.status >= STATUS.QUOTED ? '再报一张' : '去报价'}
                </ReasonButton>
              ) : (
                // lint-ui-ignore disabled-reason: 提示写的是按钮可用时的说明，disabled 只在提交中短暂生效，不需要原因
                <Tooltip
                  title={
                    detail.items.some((i) => i.quoteStatus === ITEM_PENDING)
                      ? '还在询价的型号可以按无货报，也可以回价后再报'
                      : undefined
                  }
                >
                  <Button
                    type="primary"
                    icon={<FileText size="1em" />}
                    disabled={busy}
                    onClick={() => goQuote()}
                  >
                    {inq.status >= STATUS.QUOTED ? '再报一张' : '去报价'}
                  </Button>
                </Tooltip>
              ))
            )}
          </>
        }
      />

      <Card style={{ marginBottom: 16, padding: 20 }}>
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 28,
            flexWrap: 'wrap',
          }}
        >
          <Meta
            label={`${new Set(detail.items.map((i) => i.brandKey)).size} 个品牌`}
          >
            {inq.totalItemCount} 个型号
          </Meta>
          <Meta label="询盘等级">
            {inq.status === STATUS.CANCELLED ? (
              <LevelPill value={inq.level} />
            ) : (
              <Select
                size="small"
                aria-label="询盘等级"
                style={{ width: 84 }}
                value={inq.level}
                options={levelOptions}
                disabled={busy}
                onChange={(v: number) =>
                  run(
                    () => inquiryApi.updateLevel(inquiryId, v),
                    '询盘等级已调整，采购任务会按新等级排序',
                  )
                }
              />
            )}
          </Meta>
          <Meta label="来源">{sourceLabel(inq.source)}</Meta>
          <Meta label="询盘日期">{inq.inquiryDate}</Meta>
          <Meta label="报价截止">
            <DeadlineText date={inq.quoteDeadline} status={inq.status} />
          </Meta>
          {detail.opportunityCode && (
            <Meta label={`来源商机 · ${detail.opportunityStageName ?? ''}`}>
              <Link
                className="zhul-link zhul-link-doc"
                to={`/crm/opportunities/${inq.opportunityId}`}
              >
                {detail.opportunityCode}
              </Link>
            </Meta>
          )}
          {inq.status >= STATUS.SOURCING && (
            <span style={{ marginLeft: 'auto', display: 'grid', gap: 6 }}>
              <span style={{ color: palette.mute, fontSize: 12 }}>
                回价进度
              </span>
              <Progress
                done={inq.pricedItemCount}
                total={inq.totalItemCount}
                width={200}
              />
              {quotedCount > 0 && (
                <span style={{ color: palette.infoInk, fontSize: 12 }}>
                  已报出 {quotedCount}/{inq.totalItemCount}
                </span>
              )}
            </span>
          )}
        </div>
      </Card>

      {returned.map((t) => (
        <Alert
          key={t.taskId}
          type="warning"
          showIcon
          icon={<CircleAlert size="1em" />}
          style={{ marginBottom: 16 }}
          title="采购以「型号存疑」退回了询价任务，等你核实"
          description={`${t.taskCode} · ${t.returnedByName ?? ''}：${t.returnNote || '没有填写说明'}（${t.items.map((i) => i.model).join('、')}）。核实型号、补上铭牌照片后提交，任务自动回到待分配。`}
          action={
            <Button size="small" type="primary" onClick={() => setVerifying(t)}>
              核实型号
            </Button>
          }
        />
      ))}
      <VerifyModal
        inquiryId={inquiryId}
        task={verifying}
        onClose={() => setVerifying(undefined)}
        onDone={() => {
          setVerifying(undefined);
          load();
        }}
      />
      {inq.needsReview && returned.length === 0 && (
        <Alert
          type="warning"
          showIcon
          icon={<CircleAlert size="1em" />}
          style={{ marginBottom: 16 }}
          title="采购以「型号存疑」退回了询价任务，请核实型号后告知采购负责人重新分配"
          description={detail.tasks
            .filter((t) => t.returnReason === 1)
            .map((t) => `${t.taskCode}：${t.returnNote || '没有填写说明'}`)
            .join('；')}
          action={
            <Button
              size="small"
              onClick={() =>
                run(() => inquiryApi.reviewed(inquiryId), '已标记核实完成')
              }
            >
              核实完成
            </Button>
          }
        />
      )}
      {inq.status === STATUS.PARSE_FAILED && (
        <Alert
          type="error"
          showIcon
          style={{ marginBottom: 16 }}
          title="AI 解析失败"
          description={`${detail.parseError || '原因未知'}。可以重新解析，或改为手动录入型号。`}
        />
      )}
      {!!detail.parseFailovers?.length && inq.status !== STATUS.PARSING && (
        <Alert
          type="info"
          showIcon
          closable
          style={{ marginBottom: 16 }}
          title="本次解析中途自动切换了 AI 连接方式"
          description={describeFailovers(
            detail.parseUsedConnection,
            detail.parseFailovers,
          )}
          action={
            <Link to="/system/ai-settings">
              查看 AI 设置 <ChevronRight size="1em" />
            </Link>
          }
        />
      )}
      {detail.openAppend && (
        <AppendBanner
          inquiryId={inquiryId}
          append={detail.openAppend}
          busy={busy}
          run={run}
        />
      )}
      <NewInquiryModal
        open={reorderOpen}
        reorderFrom={inq}
        onClose={() => setReorderOpen(false)}
        onCreated={(created) => {
          setReorderOpen(false);
          history.push(`${PATHS.inquiries}/${created.id}/confirm`);
        }}
      />
      <EditInquiryModal
        detail={detail}
        open={editOpen}
        onClose={() => setEditOpen(false)}
        onSaved={() => {
          setEditOpen(false);
          load();
        }}
      />
      <GoQuoteModal
        open={goQuoteOpen}
        title={`去报价 · ${inq.inquiryCode}`}
        items={detail.items}
        busy={busy}
        onCancel={() => setGoQuoteOpen(false)}
        onOk={(ids) => goQuote(ids)}
      />
      <AppendModal
        inquiryId={inquiryId}
        open={appendOpen}
        existingBytes={detail.attachments.reduce(
          (sum, f) => sum + f.fileSize,
          0,
        )}
        onClose={() => setAppendOpen(false)}
        onStarted={load}
      />
      {inq.status === STATUS.PARSING &&
        !inq.parseProgressTotal &&
        !inq.parseProgressStage && (
          <Alert
            type="info"
            showIcon
            style={{ marginBottom: 16 }}
            title="AI 正在解析，通常需要几十秒到几分钟，完成后页面会自动刷新"
          />
        )}
      {inq.status === STATUS.PARSING &&
        (!!inq.parseProgressTotal || !!inq.parseProgressStage) && (
          <ParseProgressCard
            done={inq.parseProgressDone ?? 0}
            total={inq.parseProgressTotal ?? 0}
            stage={inq.parseProgressStage}
            files={detail.attachments.length}
          />
        )}

      {/* 两栏用公共 DocColumns：按版面宽度在 1000 处改单栏（用户决定 7，UI-139 第 6 批） */}
      <DocColumns side={side}>
        <div
          style={{
            display: 'grid',
            // 列宽固定为容器宽度，表格超宽时在表格内横向滚动，不撑开整页
            gridTemplateColumns: 'minmax(0, 1fr)',
            gap: 16,
            minWidth: 0,
          }}
        >
          {/* 分组标题落在页面底上：离上方卡片 24，与右栏「报价单」对齐（S18） */}
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 8,
              marginTop: 8,
            }}
          >
            <h2
              style={{
                margin: 0,
                fontSize: 16,
                fontWeight: 600,
                color: palette.ink,
              }}
            >
              型号明细
            </h2>
            <HelpTip title="同品牌、同品类的型号排在一起" />
          </div>
          <Table<InquiryItem>
            rowKey="id"
            size="middle"
            tableLayout="fixed"
            className="zhul-joined-rows"
            scroll={{ x: tableScrollX(columns) }}
            columns={columns}
            dataSource={detail.items}
            expandable={{
              showExpandColumn: false,
              expandedRowKeys: detail.items
                .filter((r) => r.description)
                .map((r) => r.id),
              expandedRowRender: (r) => (
                <div style={{ display: 'flex', gap: 8, fontSize: 13 }}>
                  <span style={{ flex: 'none', color: palette.mute }}>
                    描述
                  </span>
                  <DocDescription text={r.description} />
                </div>
              ),
            }}
            pagination={false}
            locale={{
              emptyText: tableEmpty(
                inq.status <= STATUS.PARSE_FAILED
                  ? '确认型号后显示'
                  : '没有型号',
                undefined,
                true,
              ),
            }}
          />
          {/* 原始内容只在有正文或附件时显示，不写「没有正文」占位（UI-139 第 6 批 C14） */}
          {(detail.rawContent || detail.attachments.length > 0) && (
            <Card title="原始内容">
              <div
                style={{
                  whiteSpace: 'pre-wrap',
                  overflowWrap: 'anywhere',
                  color: palette.sub,
                  lineHeight: 1.7,
                }}
              >
                {detail.rawContent}
              </div>
              {detail.attachments.length > 0 && (
                <div
                  style={{
                    display: 'flex',
                    gap: 12,
                    flexWrap: 'wrap',
                    marginTop: 12,
                  }}
                >
                  {detail.attachments.map((a, i) => (
                    <TileMenu
                      key={a.id}
                      menu={
                        inq.status !== STATUS.CANCELLED && !inq.migrated
                          ? plateMenu(a, detail.nameplates?.length ?? 0)
                          : undefined
                      }
                      height={72}
                      label={`${a.fileName} 的操作`}
                    >
                      <FileTile
                        file={a}
                        endpoint={inquiryApi.attachmentEndpoint(
                          inquiryId,
                          a.id,
                        )}
                        onOpen={() =>
                          preview.open(
                            detail.attachments,
                            i,
                            (f) =>
                              inquiryApi.attachmentEndpoint(inquiryId, f.id),
                            () => '询盘附件 · 采购看不到',
                          )
                        }
                      />
                    </TileMenu>
                  ))}
                </div>
              )}
            </Card>
          )}
          <NameplateCard
            detail={detail}
            editable={inq.status !== STATUS.CANCELLED && !inq.migrated}
            onChanged={load}
          />
          {/* 备注与附件放主栏最后：备注从基本信息挪到这里；只列录入之后补充的资料，
              原始附件仍在「原始内容」里、供 AI 解析（原型 R55） */}
          <DocFilesCard
            ownerType="CUSTOMER_INQUIRY"
            files={detail.files ?? []}
            remark={detail.remark}
            editable={!!detail.docEditable}
            onRemark={(text) =>
              inquiryApi.saveRemark(inquiryId, text).then(applyNotes)
            }
            onAttach={(ids) =>
              inquiryApi.attachFiles(inquiryId, ids).then(applyNotes)
            }
            onRemove={(fileId) =>
              inquiryApi.removeFile(inquiryId, fileId).then(applyNotes)
            }
            onChanged={() => undefined}
            style={{ marginBottom: 0 }}
          />
          {preview.node}
        </div>
      </DocColumns>
    </div>
  );
};

/** 未完成的追加型号：解析中、待确认、解析失败 */
const AppendBanner: React.FC<{
  inquiryId: number;
  append: InquiryAppend;
  busy: boolean;
  run: (fn: () => Promise<unknown>, ok: string) => void;
}> = ({ inquiryId, append: a, busy, run }) => {
  const toConfirm = () =>
    history.push(`${PATHS.inquiries}/${inquiryId}/confirm?append=${a.id}`);
  const discard = (
    <Button
      size="small"
      disabled={busy}
      onClick={() =>
        run(() => inquiryApi.discardAppend(inquiryId, a.id), '已放弃这次追加')
      }
    >
      放弃追加
    </Button>
  );
  if (a.status === 1)
    return (
      <Alert
        type="info"
        showIcon
        style={{ marginBottom: 16 }}
        title="追加的型号正在 AI 解析，完成后页面会自动刷新"
        action={discard}
      />
    );
  if (a.status === 3)
    return (
      <Alert
        type="error"
        showIcon
        style={{ marginBottom: 16 }}
        title="追加型号解析失败"
        description={`${a.parseError || '原因未知'}。可以重新解析、改为手动录入，或放弃这次追加。`}
        action={
          <Space orientation="vertical">
            <Button
              size="small"
              disabled={busy}
              onClick={() =>
                run(
                  () => inquiryApi.retryAppend(inquiryId, a.id),
                  '已重新发起 AI 解析',
                )
              }
            >
              重新解析
            </Button>
            <Button size="small" onClick={toConfirm}>
              手动录入
            </Button>
            {discard}
          </Space>
        }
      />
    );
  return (
    <Alert
      type="warning"
      showIcon
      style={{ marginBottom: 16 }}
      title={
        a.parseMode === 2
          ? '有一次追加型号还没录入完'
          : '追加的型号已解析完，确认后才会加到询盘单里'
      }
      action={
        <Space>
          <Button size="small" onClick={toConfirm}>
            去确认
          </Button>
          {discard}
        </Space>
      }
    />
  );
};

export default CustomerInquiryDetailPage;

const DOWNSTREAM_KINDS: {
  kind: InquiryDownstream['kind'];
  label: string;
  unit: string;
  path?: (id: number) => string;
}[] = [
  { kind: 'TASK', label: '询价任务', unit: '条' },
  {
    kind: 'QUOTATION',
    label: '报价单',
    unit: '张',
    path: (id) => `/quotation/quotations/${id}`,
  },
  { kind: 'PI', label: 'PI', unit: '张', path: (id) => `/sales/pi/${id}` },
  {
    kind: 'ORDER',
    label: '销售订单',
    unit: '张',
    path: (id) => `/sales/orders/${id}`,
  },
];

/** 不能删除时列出引用询盘的单据，点单号跳过去 */
const DownstreamList: React.FC<{
  refs: InquiryDownstream[];
  onNavigate: () => void;
}> = ({ refs, onNavigate }) => {
  const { palette } = useAppTheme();
  return (
    <div style={{ display: 'grid', gap: 12 }}>
      <div style={{ color: palette.sub }}>
        已经有下面这些单据引用它。要删除询盘，先作废或删除这些单据；只是不再跟进的话，可以用「取消询盘」。
      </div>
      {DOWNSTREAM_KINDS.map(({ kind, label, unit, path }) => {
        const rows = refs.filter((r) => r.kind === kind);
        if (rows.length === 0) return null;
        return (
          <div key={kind} style={{ display: 'grid', gap: 4 }}>
            <div>
              <b style={{ color: palette.ink }}>{label}</b>{' '}
              <span style={{ fontSize: 12, color: palette.mute }}>
                {rows.length} {unit}
              </span>
            </div>
            {rows.map((r) => (
              <div
                key={r.id}
                style={{ display: 'flex', justifyContent: 'space-between' }}
              >
                {path ? (
                  <Link
                    to={path(r.id)}
                    onClick={onNavigate}
                    className="zhul-link zhul-link-doc"
                  >
                    {r.no}
                  </Link>
                ) : (
                  <span>{r.no}</span>
                )}
                <span style={{ fontSize: 12, color: palette.sub }}>
                  {r.statusName}
                </span>
              </div>
            ))}
          </div>
        );
      })}
    </div>
  );
};
