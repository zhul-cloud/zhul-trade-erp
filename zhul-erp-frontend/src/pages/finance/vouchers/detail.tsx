import { history, Link, useAccess, useParams } from '@umijs/max';
import type { TableColumnsType } from 'antd';
import { Alert, App, Button, Segmented, Skeleton, Table, Tooltip } from 'antd';
import {
  CircleAlert,
  Download,
  FilePlus,
  Info,
  RefreshCw,
  Settings,
} from 'lucide-react';
import React, { useCallback, useEffect, useState } from 'react';
import { tableEmpty } from '@/components/EmptyState';
import { PageHeader } from '@/components/ListLayout';
import { useOnReactivate, usePageTitle } from '@/components/PageTabs/hooks';
import { Card, Pill } from '@/pages/inquiry/shared/components';
import { ErrorHint } from '@/pages/product/components/EmptyHint';
import { docHref } from '@/pages/warehouse/inventoryService';
import { readBizError } from '@/pages/warehouse/service';
import { useAppTheme } from '@/theme/AppTheme';
import { formatAmount, formatDateTime, formatRate } from '@/utils/format';
import {
  AccountDrawer,
  CategoryPill,
  ExportPill,
  ReconPill,
  useVoucherExport,
} from './parts';
import {
  CASH_DOC_PATH,
  CATEGORIES,
  type CashReconRow,
  isCashCategory,
  type Voucher,
  type VoucherEntry,
  type VoucherMonthDetail,
  voucherApi,
} from './service';

const yuan = (v?: number) => formatAmount(v ?? 0, 'CNY');
const plain = (v?: number) => formatAmount(v ?? 0, 'CNY').replace(/^CNY\s/, '');

/** 一行算式：期初 + 库存商品净额 + 不生成凭证的变动 = 期末（ui-design-patterns「汇总数字按算式排」） */
const StockRecon: React.FC<{ d: VoucherMonthDetail }> = ({ d }) => {
  const { palette } = useAppTheme();
  const r = d.recon;
  const items: [string, number][] = [
    ['期初', r.openingAmount],
    ['库存商品净额', r.stockNetAmount],
    ['不生成凭证的变动', r.noVoucherAmount],
    ['期末', r.closingAmount],
  ];
  const ops = ['+', '+', '='];
  return (
    <div>
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: '6px 10px',
          flexWrap: 'wrap',
        }}
      >
        <b style={{ fontSize: 16, marginRight: 4 }}>库存核对</b>
        <span style={{ color: palette.mute, fontSize: 12, marginRight: 16 }}>
          CNY
        </span>
        {items.map(([label, value], i) => (
          <React.Fragment key={label}>
            <span style={{ color: palette.sub, fontSize: 13 }}>{label}</span>
            <b
              style={{
                fontSize: i === 3 ? 16 : 14,
                fontVariantNumeric: 'tabular-nums',
                whiteSpace: 'nowrap',
              }}
            >
              {plain(value)}
            </b>
            {i < ops.length && (
              <span style={{ color: palette.mute }}>{ops[i]}</span>
            )}
          </React.Fragment>
        ))}
        <ReconPill diff={r.diff} />
      </div>
      {r.noVoucherItems.some((i) => Number(i.amount) !== 0) && (
        <div
          style={{
            marginTop: 8,
            fontSize: 12,
            color: palette.sub,
            display: 'flex',
            flexWrap: 'wrap',
            gap: '4px 14px',
          }}
        >
          <span>不生成凭证的变动</span>
          {r.noVoucherItems
            .filter((i) => Number(i.amount) !== 0)
            .map((i) => (
              <span key={i.bizType}>
                <b style={{ color: palette.ink }}>{i.name}</b> {yuan(i.amount)}
              </span>
            ))}
          <span style={{ color: palette.mute }}>需要会计在 T+ 里另行处理</span>
        </div>
      )}
      {d.returnInAmount !== 0 && (
        <div style={{ marginTop: 8, fontSize: 12, color: palette.mute }}>
          <Info size="1em" style={{ marginRight: 6 }} />
          库存月结的本月销售成本 {yuan(d.periodCogsAmount)} 不扣退货入库{' '}
          {yuan(d.returnInAmount)}
        </div>
      )}
    </div>
  );
};

/** 收付款核对（原型 V7、V7b）：每类 已生成凭证 + 不生成凭证 = 当月单据合计；下面列出不生成凭证的单据 */
const CashRecon: React.FC<{
  d: VoucherMonthDetail;
  onView: (category: number) => void;
}> = ({ d, onView }) => {
  const { palette } = useAppTheme();
  const c = d.cashRecon;
  if (!c) return null;
  const cols: TableColumnsType<CashReconRow> = [
    { title: '类别', dataIndex: 'categoryName', width: 140 },
    {
      title: d.preview ? '凭证' : '已生成凭证',
      dataIndex: 'voucherAmount',
      align: 'right',
      render: (n: number) => plain(n),
    },
    {
      title: '+ 不生成凭证',
      dataIndex: 'noVoucherAmount',
      align: 'right',
      render: (n: number) => plain(n),
    },
    {
      title: '= 当月单据合计',
      dataIndex: 'docAmount',
      align: 'right',
      render: (n: number) => <b>{plain(n)}</b>,
    },
    {
      title: '',
      key: 'diff',
      width: 120,
      render: (_, r) => <ReconPill diff={r.diff} />,
    },
  ];
  return (
    <div>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
        <b style={{ fontSize: 16 }}>收付款核对</b>
        <span style={{ color: palette.mute, fontSize: 12 }}>CNY</span>
        <Tooltip title="按资金账户一侧核对：收款、结汇取入账，付款、客户退款取付出。单据结账后被修改时会不相符，需反结账重新生成">
          <Info
            size={14}
            style={{ color: palette.mute, cursor: 'help' }}
            aria-label="核对口径"
          />
        </Tooltip>
      </div>
      <Table<CashReconRow>
        rowKey="category"
        size="middle"
        pagination={false}
        columns={cols}
        dataSource={c.rows}
        style={{ marginTop: 12 }}
      />
      {c.rows
        .filter((r) => Number(r.diff) !== 0)
        .map((r) => (
          <Alert
            key={r.category}
            type="error"
            showIcon
            style={{ marginTop: 12 }}
            title={`${r.categoryName}的凭证与单据差 ${plain(Math.abs(Number(r.diff)))}，单据在结账后改过，反结账再结账会重新生成`}
            action={
              <Button
                type="link"
                size="small"
                onClick={() => onView(r.category)}
              >
                查看{r.categoryName}凭证
              </Button>
            }
          />
        ))}
      {c.noVoucherDocs.length > 0 && (
        <div
          style={{
            marginTop: 16,
            padding: '12px 16px',
            borderRadius: 10,
            background: palette.inset,
          }}
        >
          <div style={{ marginBottom: 8 }}>
            <b>不生成凭证的单据 {c.noVoucherDocs.length} 张</b>
            <span style={{ color: palette.sub, fontSize: 12, marginLeft: 10 }}>
              需要会计在 T+ 里另行处理
            </span>
          </div>
          {c.noVoucherDocs.map((n) => {
            const href = CASH_DOC_PATH[n.docType]?.(n.docId);
            return (
              <div
                key={`${n.docType}-${n.docId}-${n.voided}`}
                style={{
                  display: 'grid',
                  gridTemplateColumns: '150px 60px 1fr auto',
                  gap: 12,
                  fontSize: 13,
                  lineHeight: '26px',
                }}
              >
                {href ? (
                  <Link className="zhul-link zhul-link-doc" to={href}>
                    {n.docNo}
                  </Link>
                ) : (
                  <span>{n.docNo}</span>
                )}
                <span style={{ color: palette.sub }}>{n.date.slice(5)}</span>
                <span>
                  {n.voided ? '作废 · ' : ''}
                  {n.reason}
                </span>
                <span style={{ fontVariantNumeric: 'tabular-nums' }}>
                  {n.currencyCode !== 'CNY'
                    ? `${n.currencyCode} ${plain(n.origAmount)} · `
                    : ''}
                  CNY {plain(n.amountCny)}
                </span>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};

/** 展开的分录：业务项、T+ 科目、往来单位、借方、贷方；外币分录在金额下写「原币 × 汇率」 */
const Entries: React.FC<{ v: Voucher }> = ({ v }) => {
  const { palette } = useAppTheme();
  const amount = (n: number | undefined, e: VoucherEntry) => {
    if (n == null) return '';
    const foreign = e.currencyCode && e.currencyCode !== 'CNY';
    const fx = e.itemKey === 'FX_GAIN' && Number(n) !== 0;
    return (
      <div>
        <span style={Number(n) < 0 ? { color: palette.red } : undefined}>
          {plain(n)}
        </span>
        {foreign && (
          <div style={{ fontSize: 12, color: palette.sub }}>
            {e.currencyCode} {plain(e.origAmount)} ×{' '}
            {formatRate(e.exchangeRate)}
            {v.category === 7 && e.credit != null ? ' 账面' : ''}
          </div>
        )}
        {fx && (
          <div style={{ fontSize: 12, color: palette.sub }}>
            {Number(n) < 0 ? '收益' : '损失'}
          </div>
        )}
      </div>
    );
  };
  const cols: TableColumnsType<VoucherEntry> = [
    {
      title: '业务项',
      dataIndex: 'itemName',
      width: 130,
    },
    {
      title: 'T+ 科目',
      key: 'account',
      width: 240,
      render: (_, e) =>
        e.accountCode ? (
          <>
            <span style={{ fontVariantNumeric: 'tabular-nums' }}>
              {e.accountCode}
            </span>{' '}
            {e.accountName}
          </>
        ) : (
          <Pill tone="orange">
            <CircleAlert size="1em" /> 未设置科目
          </Pill>
        ),
    },
    {
      title: '往来单位',
      dataIndex: 'partnerName',
      render: (t?: string) =>
        t || <span style={{ color: palette.mute }}>—</span>,
    },
    {
      title: '借方',
      dataIndex: 'debit',
      width: 140,
      align: 'right',
      render: (n: number | undefined, e) => amount(n, e),
    },
    {
      title: '贷方',
      dataIndex: 'credit',
      width: 160,
      align: 'right',
      render: (n: number | undefined, e) => amount(n, e),
    },
  ];
  const sum = (k: 'debit' | 'credit') =>
    v.entries.reduce((s, e) => s + Number(e[k] ?? 0), 0);
  return (
    <Table<VoucherEntry>
      rowKey={(e) =>
        `${e.itemKey}-${e.partnerType ?? ''}-${e.partnerId ?? ''}-${e.partnerName ?? ''}-${e.debit ?? ''}-${e.credit ?? ''}`
      }
      size="small"
      pagination={false}
      columns={cols}
      dataSource={v.entries}
      summary={() => (
        <Table.Summary.Row>
          <Table.Summary.Cell index={0} colSpan={3}>
            <b>合计</b>
          </Table.Summary.Cell>
          <Table.Summary.Cell index={3} align="right">
            <b>{plain(sum('debit'))}</b>
          </Table.Summary.Cell>
          <Table.Summary.Cell index={4} align="right">
            <b>{plain(sum('credit'))}</b>
          </Table.Summary.Cell>
        </Table.Summary.Row>
      )}
    />
  );
};

const DOC_NAME: Record<string, string> = {
  SK: '到账',
  PY: '付款单',
  JH: '结汇单',
  TK: '退款单',
};

/**
 * 预览：结账前要处理的问题（spec「结账前要处理的问题」，原型 V12 / V12b）。
 * 缺科目的公司账户、业务项去科目设置；缺账户的单据点单号去补；没有问题时提示没有要处理的问题。
 */
const PreviewIssues: React.FC<{
  d: VoucherMonthDetail;
  onSetup: (tab: string) => void;
}> = ({ d, onSetup }) => {
  const { palette } = useAppTheme();
  const access = useAccess() as Record<string, boolean>;
  if (!d.issueCount)
    return (
      <Alert
        type="success"
        showIcon
        style={{ marginBottom: 16 }}
        // 前面还有没结的月份时这个月仍不能结账，所以不说「可以结账」（独立审核）
        title="没有要处理的问题，结账时会按这些凭证生成"
        action={
          access.financePeriods && (
            <Button
              type="link"
              size="small"
              onClick={() => history.push(`/finance/periods/${d.month}`)}
            >
              去库存月结
            </Button>
          )
        }
      />
    );
  const rows: {
    key: string;
    title: React.ReactNode;
    sub: React.ReactNode;
    action: React.ReactNode;
  }[] = [
    ...(d.pendingFxDifferences
      ? [
          {
            key: 'fx-differences',
            title: `${d.pendingFxDifferences} 张汇兑差异单没确认`,
            sub: '确认后才能结账',
            action: access.financeFxSettlements && (
              <Button
                type="link"
                size="small"
                onClick={() =>
                  history.push('/finance/fx-settlements?tab=differences')
                }
              >
                去确认
              </Button>
            ),
          },
        ]
      : []),
    ...(d.missingAccounts ?? []).map((a) => ({
      key: `bank-${a.bankAccountId}`,
      title: `资金账户「${a.label}」没有设置 T+ 科目`,
      sub: `涉及 ${a.voucherCount} 张凭证`,
      action: (
        <Button type="link" size="small" onClick={() => onSetup('banks')}>
          去设置
        </Button>
      ),
    })),
    ...d.missingItems.map((i) => ({
      key: `item-${i}`,
      title: `业务项「${i}」没有设置 T+ 科目`,
      sub: `涉及 ${d.missingItemVoucherCounts?.[i] ?? 0} 张凭证`,
      action: (
        <Button type="link" size="small" onClick={() => onSetup('accounts')}>
          去设置
        </Button>
      ),
    })),
    ...(d.cashRecon?.noVoucherDocs ?? [])
      .filter((n) => n.issue)
      .map((n) => {
        const href = CASH_DOC_PATH[n.docType]?.(n.docId);
        return {
          key: `doc-${n.docType}-${n.docId}`,
          title: (
            <>
              {n.categoryName}{' '}
              {href ? (
                <Link className="zhul-link zhul-link-doc" to={href}>
                  {n.docNo}
                </Link>
              ) : (
                n.docNo
              )}{' '}
              {n.reason}，结账时不会生成凭证
            </>
          ),
          sub: (
            <span style={{ fontVariantNumeric: 'tabular-nums' }}>
              {n.date.slice(5)} ·{' '}
              {n.currencyCode !== 'CNY'
                ? `${n.currencyCode} ${plain(n.origAmount)} · `
                : ''}
              CNY {plain(n.amountCny)}
            </span>
          ),
          action: href && (
            <Button type="link" size="small" onClick={() => history.push(href)}>
              打开{DOC_NAME[n.docType] ?? '单据'}
            </Button>
          ),
        };
      }),
  ];
  return (
    <Card style={{ padding: '18px 24px', marginBottom: 16 }}>
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: 8,
          marginBottom: 4,
        }}
      >
        <b style={{ fontSize: 16 }}>结账前要处理的问题</b>
        <Pill tone="orange">{d.issueCount}</Pill>
      </div>
      {rows.map((r, i) => (
        <div
          key={r.key}
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 12,
            padding: '10px 0',
            borderTop: i ? `1px solid ${palette.hairline}` : undefined,
          }}
        >
          <CircleAlert
            size={16}
            style={{ color: palette.orange, flex: 'none' }}
          />
          <div style={{ flex: 1, minWidth: 0 }}>
            <div>{r.title}</div>
            <div style={{ fontSize: 12, color: palette.sub }}>{r.sub}</div>
          </div>
          {r.action}
        </div>
      ))}
    </Card>
  );
};

/** 业务凭证月份详情（原型 V2、V12）：核对、凭证列表（按类别筛选、展开分录），点单号打开来源单据；未结账月份为预览 */
const VoucherMonthPage: React.FC = () => {
  const month = useParams<{ month: string }>().month ?? '';
  const { palette } = useAppTheme();
  const { message } = App.useApp();
  const access = useAccess() as Record<string, boolean>;
  const [d, setD] = useState<VoucherMonthDetail>();
  const [error, setError] = useState<string>();
  const [category, setCategory] = useState<number>(0);
  const [accountsOpen, setAccountsOpen] = useState(false);
  const [accountsTab, setAccountsTab] = useState<string>();
  const [refreshing, setRefreshing] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [generatingCash, setGeneratingCash] = useState(false);
  // 标签短名带模块前缀：只写月份时和库存月结同月的标签同名（UI-139）
  usePageTitle(
    month ? `${month} 业务凭证` : undefined,
    month ? `凭证 ${month}` : undefined,
  );

  const load = useCallback(async () => {
    setError(undefined);
    try {
      setD(await voucherApi.detail(month));
    } catch (e) {
      setError(readBizError(e).message);
    }
  }, [month]);
  useEffect(() => {
    load();
  }, [load]);
  useOnReactivate(load);

  const canExport = !!access['finance:voucher:export'];
  const { exportMonth, exporting } = useVoucherExport(
    () => setAccountsOpen(true),
    load,
  );

  // 还没结账等原因：保留页头，给去结账的入口（UI-139 C5）；网络、服务出错仍是原因加重试
  if (error)
    return (
      <div>
        <PageHeader title={`${month} 业务凭证`} />
        <ErrorHint
          page
          message={error}
          onRetry={load}
          action={
            // 只有「还没结账」才给去结账（VoucherService 的原话）；不存在、无权限、业务限制时这个按钮解决不了问题（UI-139 harden）
            access.financePeriods &&
            /还没结账|未结账|尚未结账/.test(error) && (
              <Button onClick={() => history.push(`/finance/periods/${month}`)}>
                去结账
              </Button>
            )
          }
        />
      </div>
    );
  if (!d) return <Skeleton active paragraph={{ rows: 12 }} />;

  const exported = (d.exportCount ?? 0) > 0;
  const exportable = d.exportableVoucherCount ?? 0;
  const exportedCount = d.exportedVoucherCount ?? 0;
  const unexported = exportable - exportedCount;
  const missingAccounts = d.missingAccounts ?? [];
  /** 上线前结账、后来补生成的收付款凭证 */
  const cashLater =
    !!d.cashGenerated &&
    !!d.cashGeneratedAt &&
    d.cashGeneratedAt.slice(0, 10) !== d.generatedAt?.slice(0, 10);
  const generateCash = async () => {
    setGeneratingCash(true);
    try {
      const next = await voucherApi.generateCash(month);
      setD(next);
      message.success(
        `${month} 已生成 ${next.vouchers.filter((v) => v.category >= 5).length} 张收付款凭证`,
      );
    } catch (e) {
      message.error(readBizError(e).message);
    } finally {
      setGeneratingCash(false);
    }
  };
  const shown =
    category === 0
      ? d.vouchers
      : d.vouchers.filter((v) => v.category === category);
  const red = (n: number) => (n < 0 ? { color: palette.red } : undefined);

  const columns: TableColumnsType<Voucher> = [
    { title: '日期', dataIndex: 'voucherDate', width: 120 },
    {
      title: '类别',
      dataIndex: 'category',
      width: 130,
      render: (c: number) => <CategoryPill category={c} />,
    },
    {
      title: '摘要',
      key: 'summary',
      render: (_, v) => {
        const href =
          CASH_DOC_PATH[v.sourceDocType]?.(v.sourceDocId) ??
          docHref(v.sourceDocType, v.sourceDocId);
        return (
          <span>
            <span style={red(v.debitTotal)}>{v.action}</span>{' '}
            {href ? (
              <Link
                className="zhul-link zhul-link-doc"
                to={href}
                onClick={(e) => e.stopPropagation()}
              >
                {v.sourceDocNo}
              </Link>
            ) : (
              v.sourceDocNo
            )}{' '}
            {v.partnerText}
          </span>
        );
      },
    },
    {
      title: '借方合计',
      dataIndex: 'debitTotal',
      width: 150,
      align: 'right',
      render: (n: number) => (
        <b style={{ fontVariantNumeric: 'tabular-nums', ...red(n) }}>
          {plain(n)}
        </b>
      ),
    },
    {
      title: '导出',
      hidden: !!d.preview,
      dataIndex: 'exportedAt',
      width: 90,
      render: (t: string | undefined, v) =>
        isCashCategory(v.category) ? (
          <Pill tone="gray" title="收付款凭证等 T+ 导入格式确认后开放导出">
            暂不导出
          </Pill>
        ) : t ? (
          <Pill tone="green" title={`${formatDateTime(t).slice(0, 16)} 导出`}>
            已导出
          </Pill>
        ) : (
          <Pill tone="orange">未导出</Pill>
        ),
    },
  ];

  return (
    <div>
      <PageHeader
        title={`${month} 业务凭证`}
        tags={
          d.preview ? (
            <Pill tone="gray">未结账 · 预览</Pill>
          ) : (
            d.generated && (
              <ExportPill exportable={exportable} exported={exportedCount} />
            )
          )
        }
        sub={
          d.preview
            ? `按当前单据实时计算，结账时正式生成 · ${d.vouchers.length} 张凭证 · ${formatDateTime(d.previewAt).slice(5, 16)} 更新`
            : d.generated
              ? [
                  `${formatDateTime(d.generatedAt).slice(5, 10)} 结账时生成${cashLater ? '库存凭证' : '凭证'}`,
                  cashLater
                    ? `${formatDateTime(d.cashGeneratedAt).slice(5, 10)} 补生成收付款凭证`
                    : '',
                  d.cashGenerated ? '' : '还没有收付款凭证',
                  `${d.vouchers.length} 张凭证${unexported > 0 && exportedCount > 0 ? `，${unexported} 张未导出` : ''}`,
                  `借贷合计 ${yuan(d.debitTotal)}`,
                ]
                  .filter(Boolean)
                  .join(' · ')
              : '上线前结账的月份，还没有凭证'
        }
        extra={
          <>
            <Button
              type="text"
              icon={<Settings size="1em" />}
              style={{ color: palette.link }}
              onClick={() => setAccountsOpen(true)}
            >
              科目设置
            </Button>
            {d.preview && (
              <Button
                icon={<RefreshCw size="1em" />}
                loading={refreshing}
                onClick={async () => {
                  setRefreshing(true);
                  await load();
                  setRefreshing(false);
                }}
              >
                刷新
              </Button>
            )}
            {canExport && d.generated && !d.cashGenerated && (
              <Button
                icon={<FilePlus size="1em" />}
                loading={generatingCash}
                onClick={generateCash}
              >
                生成收付款凭证
              </Button>
            )}
            {canExport && !d.preview && d.generated && exportable > 0 && (
              <Button
                type="primary"
                icon={<Download size="1em" />}
                loading={exporting === month}
                onClick={() => exportMonth(month, exported)}
              >
                导出 T+
              </Button>
            )}
            {canExport && !d.generated && (
              <Button
                type="primary"
                icon={<FilePlus size="1em" />}
                loading={generating}
                onClick={async () => {
                  setGenerating(true);
                  try {
                    setD(await voucherApi.generate(month));
                    message.success(`${month} 凭证已生成`);
                  } catch (e) {
                    message.error(readBizError(e).message);
                  } finally {
                    setGenerating(false);
                  }
                }}
              >
                生成凭证
              </Button>
            )}
          </>
        }
      />
      {d.preview && (
        <PreviewIssues
          d={d}
          onSetup={(tab) => {
            setAccountsTab(tab);
            setAccountsOpen(true);
          }}
        />
      )}
      {!d.preview && missingAccounts.length > 0 && (
        <Alert
          type="warning"
          showIcon
          style={{ marginBottom: 16 }}
          title={`资金账户${missingAccounts.map((a) => `「${a.label}」`).join('')}还没有设置科目`}
          action={
            <Button
              type="link"
              size="small"
              onClick={() => setAccountsOpen(true)}
            >
              去设置
            </Button>
          }
        />
      )}
      {!d.preview && d.missingItems.length > 0 && (
        <Alert
          type="warning"
          showIcon
          style={{ marginBottom: 16 }}
          title={`${d.missingItems.map((i) => `「${i}」`).join('')}还没有设置科目`}
          action={
            <Button
              type="link"
              size="small"
              onClick={() => setAccountsOpen(true)}
            >
              去设置
            </Button>
          }
        />
      )}
      <Card style={{ padding: 20, marginBottom: 16 }}>
        <StockRecon d={d} />
        {d.cashRecon && (
          <div
            style={{
              borderTop: `1px solid ${palette.hairline}`,
              marginTop: 16,
              paddingTop: 16,
            }}
          >
            <CashRecon
              d={d}
              onView={(c) => {
                setCategory(c);
                document
                  .getElementById('voucher-list')
                  ?.scrollIntoView({ behavior: 'smooth', block: 'start' });
              }}
            />
          </div>
        )}
      </Card>
      <div id="voucher-list" style={{ scrollMarginTop: 96 }} />
      {d.generated && (
        <Card style={{ padding: 20 }}>
          <Segmented<number>
            aria-label="凭证类别"
            value={category}
            onChange={setCategory}
            style={{ marginBottom: 16 }}
            options={[
              { value: 0, label: `全部 ${d.vouchers.length}` },
              ...CATEGORIES.map((c) => ({
                value: c.value,
                label: `${c.label} ${d.categoryCounts[c.value] ?? 0}`,
              })),
            ]}
          />
          <Table<Voucher>
            rowKey="id"
            size="middle"
            columns={columns}
            dataSource={shown}
            pagination={
              shown.length > 50
                ? { pageSize: 50, showTotal: (t) => `共 ${t} 张` }
                : false
            }
            expandable={{
              expandRowByClick: true,
              expandedRowRender: (v) => <Entries v={v} />,
            }}
            locale={{ emptyText: tableEmpty('这个类别没有凭证') }}
          />
        </Card>
      )}
      <AccountDrawer
        open={accountsOpen}
        initialTab={accountsTab}
        canEdit={!!access['finance:voucher:account']}
        onClose={() => {
          setAccountsOpen(false);
          setAccountsTab(undefined);
        }}
        onSaved={() => {
          setAccountsOpen(false);
          setAccountsTab(undefined);
          load();
        }}
      />
    </div>
  );
};

export default VoucherMonthPage;
