import { useAccess, useSearchParams } from '@umijs/max';
import type { TableColumnsType } from 'antd';
import { App, Button, Input, Select, Table } from 'antd';
import {
  CircleCheck,
  Copy,
  ExternalLink,
  FileUp,
  MessageSquareText,
  Search,
  Send,
  Undo2,
} from 'lucide-react';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useColumnSettings } from '@/components/ColumnSettings';
import { tableEmpty } from '@/components/EmptyState';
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
import ProductCell from '@/components/ProductCell';
import { RowActions, rowActionsWidth } from '@/components/RowActions';
import { selectionLabels } from '@/components/TableColumns';
import { auditColumns } from '@/components/UserName';
import {
  LANGUAGES,
  languageLabel,
  PERM_EDIT as SITE_EDIT,
} from '@/pages/operations/websites/service';
import { ErrorHint } from '@/pages/product/components/EmptyHint';
import { useAppTheme } from '@/theme/AppTheme';
import { PAGER_STYLE, usePageSize } from '@/utils/pageSize';
import { tableScrollX } from '@/utils/tableScroll';
import {
  copyLinks,
  OnlineCell,
  ProgressCell,
  RemarkModal,
  StatusCell,
} from './components';
import { ImportModal } from './ImportModal';
import {
  ENGINES,
  type Engine,
  engineLabel,
  type IndexQuery,
  type IndexRecord,
  type IndexTab,
  indexApi,
  PAGE_TYPES,
  PERM_EDIT,
  pageTypeLabel,
  pathOf,
  readBizError,
  ST,
  TABS,
} from './service';

const HELP = (
  <div style={{ display: 'grid', gap: 4 }}>
    <div>
      站点每次发布，新上线的页面按站点的收录设置为每个搜索引擎生成一条记录。
    </div>
    <div>
      Google：复制链接到 Search Console 提交，再标为已提交；配置服务账号后每天 9
      点自动查收录。
    </div>
    <div>Bing、Yandex：发布时用 IndexNow 自动推送，失败的可以重新推送。</div>
    <div>提交或推送后超过 14 天还没收录，算超期未收录。</div>
  </div>
);

const STATUS_HELP =
  '待提交 → 已提交（Google）或 已推送（Bing、Yandex）→ 已收录；超期：提交或推送后超过 14 天还没收录';

const canRepush = (r: IndexRecord) =>
  r.engine !== 'google' && (r.status === ST.failed || r.status === ST.pending);
const canIndex = (r: IndexRecord) => r.status !== ST.indexed;

/** 运营管理 → 收录任务：独立站链接在 Google、Bing、Yandex 的提交与收录 */
/** 工作队列页签每行的主动作文字（操作列按它留宽度） */
const QUEUE_PRIMARY: Partial<Record<string, string>> = {
  google_pending: '标为已提交',
  confirm: '标为已收录',
  failed: '重新推送',
};

const IndexTasksPage: React.FC = () => {
  const { message, modal } = App.useApp();
  const { palette } = useAppTheme();
  const access = useAccess() as Record<string, boolean>;
  const canEdit = !!access[PERM_EDIT];
  const canImport = !!access[SITE_EDIT];
  const [search] = useSearchParams();
  const productId = Number(search.get('productId')) || undefined;

  const [tab, setTab] = useState<IndexTab>(
    productId ? 'all' : 'google_pending',
  );
  const [keyword, setKeyword] = useState('');
  const [siteId, setSiteId] = useState<number>();
  const [engine, setEngine] = useState<Engine>();
  const [lang, setLang] = useState<string>();
  const [pageType, setPageType] = useState<string>();
  const [query, setQuery] = useState<IndexQuery>({ productId });
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = usePageSize(20);
  const [rows, setRows] = useState<IndexRecord[]>([]);
  const [total, setTotal] = useState(0);
  const [counts, setCounts] = useState<
    Partial<Record<IndexTab | 'today', number>>
  >({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string>();
  const [sites, setSites] = useState<{ id: number; name: string }[]>([]);
  const [selected, setSelected] = useState<IndexRecord[]>([]);
  const [remarkOf, setRemarkOf] = useState<IndexRecord>();
  const [importOpen, setImportOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  /** 行内「标为已提交」正在提交的行 */
  const [submitting, setSubmitting] = useState<number>();

  useEffect(() => {
    indexApi
      .sites()
      .then(setSites)
      .catch(() => setSites([]));
  }, []);

  // 发品详情带 productId 跳过来：换了商品时重新按商品筛选
  useEffect(() => {
    setQuery((q) => (q.productId === productId ? q : { ...q, productId }));
    if (productId) setTab('all');
  }, [productId]);

  const load = useCallback(async () => {
    setLoading(true);
    setError(undefined);
    try {
      const [res, c] = await Promise.all([
        indexApi.page({ ...query, tab, page, pageSize }),
        indexApi.counts(query),
      ]);
      setRows(res.records);
      setTotal(res.total);
      setCounts(c);
      setSelected((s) =>
        s
          .map((x) => res.records.find((r) => r.id === x.id))
          .filter((x): x is IndexRecord => !!x),
      );
    } catch (e) {
      setError(readBizError(e).message);
    } finally {
      setLoading(false);
    }
  }, [query, tab, page, pageSize]);

  useEffect(() => {
    load();
  }, [load]);
  useOnReactivate(load);

  const apply = () => {
    setQuery({
      keyword: keyword.trim() || undefined,
      siteId,
      engine,
      lang,
      pageType,
      productId: query.productId,
    });
    setPage(1);
  };

  const reset = () => {
    setKeyword('');
    setSiteId(undefined);
    setEngine(undefined);
    setLang(undefined);
    setPageType(undefined);
    setQuery({});
    setPage(1);
  };

  /** 批量或单条操作：结果里有跳过时说明原因 */
  const run = async (
    fn: () => Promise<{ done: number; skipped: number; error?: string | null }>,
    verb: string,
  ) => {
    setBusy(true);
    try {
      const r = await fn();
      if (r.error) {
        message.error(r.error);
      } else if (r.skipped) {
        message.warning(
          `${verb} ${r.done} 条，跳过 ${r.skipped} 条（状态不对）`,
        );
      } else {
        message.success(`已${verb} ${r.done} 条`);
      }
      setSelected([]);
      load();
    } catch (e) {
      message.error(readBizError(e).message);
    } finally {
      setBusy(false);
    }
  };

  const single = async (fn: () => Promise<unknown>, ok: string) => {
    try {
      await fn();
      message.success(ok);
      load();
    } catch (e) {
      message.error(readBizError(e).message);
    }
  };

  /** 行内「标为已提交」：只转本行的按钮，不动批量按钮，也不清掉别的勾选 */
  const submitOne = async (r: IndexRecord) => {
    setSubmitting(r.id);
    try {
      const res = await indexApi.submit([r.id]);
      if (res.error) message.error(res.error);
      else if (res.skipped) message.warning('没有标记：这条的状态不对');
      else message.success('已标为已提交');
      setSelected((s) => s.filter((x) => x.id !== r.id));
      load();
    } catch (e) {
      message.error(readBizError(e).message);
    } finally {
      setSubmitting(undefined);
    }
  };

  const confirmIndexed = (ids: number[]) =>
    modal.confirm({
      title: `把 ${ids.length} 条标为已收录？`,
      content: '请先在检查工具里确认已经收录。标错了可以撤销。',
      okText: '标为已收录',
      onOk: () => run(() => indexApi.indexed(ids), '标为已收录'),
    });

  const onMore = (r: IndexRecord, key: string) => {
    if (key === 'indexed') confirmIndexed([r.id]);
    else if (key === 'repush') run(() => indexApi.repush([r.id]), '重新推送');
    else if (key === 'undo')
      single(
        () => indexApi.undo(r.id),
        r.status === ST.indexed ? '已撤销收录' : '已撤销提交',
      );
    else if (key === 'remark') setRemarkOf(r);
  };

  const inspectLabel = (r: IndexRecord) =>
    r.engine === 'google'
      ? '打开 Search Console'
      : r.engine === 'bing'
        ? '打开 Bing 网址检查'
        : '在 Yandex 搜索';

  const timeTitle =
    tab === 'google_pending'
      ? '上线时间'
      : tab === 'indexed'
        ? '收录时间'
        : '提交或推送';

  const columns: TableColumnsType<IndexRecord> = [
    {
      title: '链接',
      key: 'url',
      width: 280,
      fixed: 'left',
      render: (_, r) => (
        <div style={{ minWidth: 0 }}>
          <a
            href={r.url}
            target="_blank"
            rel="noopener noreferrer"
            title={r.url}
            style={{
              display: 'block',
              color: palette.ink,
              fontWeight: 400,
              overflow: 'hidden',
              textOverflow: 'ellipsis',
              whiteSpace: 'nowrap',
            }}
          >
            {pathOf(r.url)}
          </a>
          <div style={{ fontSize: 12, color: palette.mute }}>
            {[r.siteName, languageLabel(r.lang), pageTypeLabel(r.pageType)]
              .filter(Boolean)
              .join(' · ')}
          </div>
        </div>
      ),
    },
    {
      title: '商品',
      key: 'product',
      width: 170,
      render: (_, r) => (
        <ProductCell
          model={r.model}
          brand={r.brandName}
          to={r.productId ? `/operations/listings/${r.productId}` : undefined}
        />
      ),
    },
    // 「Google 待提交」里全是 Google，不显示搜索引擎列（腾出位置给行内「标为已提交」，1366 宽不横向滚动）
    ...(tab === 'google_pending'
      ? []
      : [
          {
            title: '搜索引擎',
            dataIndex: 'engine',
            width: 90,
            render: (v: string) => engineLabel(v),
          },
        ]),
    {
      title: (
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
          状态
          <HelpTip title={STATUS_HELP} />
        </span>
      ),
      key: 'status',
      width: 190,
      render: (_, r) => <StatusCell r={r} />,
    },
    {
      title: timeTitle,
      key: 'progress',
      width: 120,
      render: (_, r) =>
        tab === 'google_pending' ? (
          <OnlineCell r={r} />
        ) : (
          <ProgressCell r={r} />
        ),
    },
    // 「Google 待提交」的时间列就是上线时间，这一页不再提供同名的可选列
    ...(tab === 'google_pending'
      ? []
      : [
          {
            title: '上线时间',
            key: 'onlineTime',
            width: 120,
            render: (_: unknown, r: IndexRecord) => <OnlineCell r={r} />,
          },
        ]),
    {
      title: '备注',
      dataIndex: 'remark',
      width: 200,
      ellipsis: true,
      render: (v?: string) => v || '—',
    },
    ...auditColumns<IndexRecord>(),
    {
      title: '操作',
      key: 'actions',
      // 工作队列页签每行的主要动作用带文字的按钮，不藏进「更多」、不用先勾选再点批量（UI-139 C9、第 6 批）：
      // Google 待提交「标为已提交」，待确认收录「标为已收录」，推送失败「重新推送」
      width: rowActionsWidth(3, (canEdit && QUEUE_PRIMARY[tab]) || undefined),
      fixed: 'right',
      render: (_, r) => (
        <RowActions
          primary={
            canEdit &&
            (tab === 'google_pending'
              ? r.engine === 'google' &&
                r.status === ST.pending && {
                  key: 'submit',
                  label: '标为已提交',
                  loading: submitting === r.id,
                  onClick: () => submitOne(r),
                }
              : tab === 'confirm'
                ? canIndex(r) && {
                    key: 'indexed',
                    label: '标为已收录',
                    onClick: () => onMore(r, 'indexed'),
                  }
                : tab === 'failed' &&
                  canRepush(r) && {
                    key: 'repush',
                    label: '重新推送',
                    onClick: () => onMore(r, 'repush'),
                  })
          }
          primarySlot={(canEdit && QUEUE_PRIMARY[tab]) || undefined}
          inline={[
            {
              key: 'copy',
              label: '复制链接',
              icon: <Copy size={18} />,
              onClick: () => copyLinks([r.url], message),
            },
            !!r.inspectUrl && {
              key: 'inspect',
              label: inspectLabel(r),
              icon: <ExternalLink size={18} />,
              onClick: () => {
                // Search Console 不支持按网址直达检查页（UI-142）：先复制网址，在顶部搜索框粘贴
                if (r.engine === 'google') {
                  navigator.clipboard?.writeText(r.url).then(
                    () =>
                      message.info(
                        '已复制网址，在 Search Console 顶部搜索框粘贴即可检查',
                      ),
                    () => undefined,
                  );
                }
                window.open(r.inspectUrl, '_blank', 'noopener,noreferrer');
              },
            },
          ]}
          more={
            canEdit
              ? [
                  // 已是本页签主动作的不在「更多」里重复
                  tab !== 'failed' &&
                    canRepush(r) && {
                      key: 'repush',
                      label: '重新推送',
                      icon: <Send size={16} />,
                    },
                  tab !== 'confirm' &&
                    canIndex(r) && {
                      key: 'indexed',
                      label: '标为已收录',
                      icon: <CircleCheck size={16} />,
                    },
                  (r.status === ST.indexed ||
                    (r.engine === 'google' && r.status === ST.submitted)) && {
                    key: 'undo',
                    label: r.status === ST.indexed ? '撤销收录' : '撤销提交',
                    icon: <Undo2 size={16} />,
                  },
                  {
                    key: 'remark',
                    label: '备注',
                    icon: <MessageSquareText size={16} />,
                  },
                ]
              : undefined
          }
          onMore={(k) => onMore(r, k)}
        />
      ),
    },
  ];
  // 默认列按页签定（UI-139 C11）：状态列保留，自动检查会给待提交记录写检查结果，显示在状态下一行
  const columnsSet = useColumnSettings('operations-index-tasks', columns, {
    // 「Google 待提交」本身没有搜索引擎列和上线时间可选列（见上面的列定义）
    hidden: tab === 'google_pending' ? ['remark'] : ['onlineTime', 'remark'],
  });

  const selGooglePending = useMemo(
    () =>
      selected.filter((s) => s.engine === 'google' && s.status === ST.pending),
    [selected],
  );
  const selRepush = useMemo(() => selected.filter(canRepush), [selected]);
  const selIndex = useMemo(
    () =>
      selected.filter(
        (s) => s.status === ST.submitted || s.status === ST.pushed,
      ),
    [selected],
  );

  const filtered =
    query.keyword ||
    query.siteId ||
    query.engine ||
    query.lang ||
    query.pageType ||
    query.productId;

  return (
    <div>
      <PageHeader
        help={HELP}
        summary={[
          {
            key: 'today',
            label: '今天 Google 已提交',
            help: 'Search Console 每个资源每天大约能手动提交 10–12 条，超过后会提示配额用完',
            value: counts.today ?? 0,
          },
        ]}
        extra={
          canImport && (
            <Button
              icon={<FileUp size={16} />}
              onClick={() => setImportOpen(true)}
            >
              导入追踪表
            </Button>
          )
        }
      />
      <ViewTabs
        // 工作队列：数量为 0 也写出来，表示这一项处理完了（用户决定 7）
        queue
        activeKey={tab}
        onChange={(k) => {
          setTab(k as IndexTab);
          setPage(1);
          setSelected([]);
        }}
        items={TABS.map((t) => ({
          key: t.key,
          label: t.label,
          count: t.key === 'all' ? undefined : counts[t.key],
        }))}
      />
      <FilterCard
        instant
        onSearch={apply}
        onReset={reset}
        moreCount={[query.lang, query.pageType].filter(Boolean).length}
        more={
          <>
            <FilterField label="语言">
              <Select
                allowClear
                value={lang}
                onChange={setLang}
                placeholder="全部"
                options={LANGUAGES.map((l) => ({
                  value: l.code,
                  label: l.label,
                }))}
                aria-label="语言"
              />
            </FilterField>
            <FilterField label="页面类型">
              <Select
                allowClear
                value={pageType}
                onChange={setPageType}
                placeholder="全部"
                options={PAGE_TYPES}
                aria-label="页面类型"
              />
            </FilterField>
          </>
        }
      >
        <FilterField label="关键词" span={2}>
          <Input
            allowClear
            prefix={<Search size={16} />}
            value={keyword}
            onChange={(e) => setKeyword(e.target.value)}
            onPressEnter={apply}
            placeholder="链接、型号"
            aria-label="关键词"
          />
        </FilterField>
        <FilterField label="站点">
          <Select
            allowClear
            value={siteId}
            onChange={setSiteId}
            placeholder="全部"
            options={sites.map((s) => ({ value: s.id, label: s.name }))}
            aria-label="站点"
          />
        </FilterField>
        <FilterField label="搜索引擎">
          <Select
            allowClear
            value={engine}
            onChange={setEngine}
            placeholder="全部"
            options={ENGINES}
            aria-label="搜索引擎"
          />
        </FilterField>
      </FilterCard>

      {error ? (
        <ErrorHint message={error} onRetry={load} />
      ) : (
        <MainCard
          count={selected.length > 0 ? undefined : total}
          loading={loading}
          settings={columnsSet.settings}
          chips={
            query.productId
              ? [
                  {
                    key: 'product',
                    label: `商品：${rows[0]?.model ?? query.productId}`,
                    onRemove: () => {
                      setQuery((q) => ({ ...q, productId: undefined }));
                      setPage(1);
                    },
                  },
                ]
              : undefined
          }
          left={
            selected.length > 0 && (
              <SelectionCount
                count={selected.length}
                onClear={() => setSelected([])}
              />
            )
          }
          right={
            selected.length > 0 && (
              <>
                <Button
                  icon={<Copy size={16} />}
                  onClick={() =>
                    copyLinks(
                      selected.map((s) => s.url),
                      message,
                    )
                  }
                >
                  复制链接
                </Button>
                {canEdit && selRepush.length > 0 && (
                  <Button
                    icon={<Send size={16} />}
                    loading={busy}
                    onClick={() =>
                      run(
                        () => indexApi.repush(selRepush.map((s) => s.id)),
                        '重新推送',
                      )
                    }
                  >
                    重新推送 {selRepush.length} 条
                  </Button>
                )}
                {canEdit && selIndex.length > 0 && (
                  <Button
                    icon={<CircleCheck size={16} />}
                    onClick={() => confirmIndexed(selIndex.map((s) => s.id))}
                  >
                    标为已收录
                  </Button>
                )}
                {canEdit && selGooglePending.length > 0 && (
                  <Button
                    type="primary"
                    icon={<CircleCheck size={16} />}
                    loading={busy}
                    onClick={() =>
                      run(
                        () =>
                          indexApi.submit(selGooglePending.map((s) => s.id)),
                        '标为已提交',
                      )
                    }
                  >
                    标为已提交
                  </Button>
                )}
              </>
            )
          }
        >
          <Table<IndexRecord>
            rowKey="id"
            columns={columnsSet.columns}
            dataSource={rows}
            loading={loading}
            scroll={{ x: tableScrollX(columnsSet.columns) }}
            rowSelection={{
              ...selectionLabels((r: IndexRecord) => r.url),
              selectedRowKeys: selected.map((s) => s.id),
              onChange: (_, rs) => setSelected(rs),
            }}
            locale={{
              emptyText: tableEmpty(
                filtered
                  ? '没有符合条件的链接，换个条件试试'
                  : (TABS.find((t) => t.key === tab)?.empty ?? '没有记录'),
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

      <RemarkModal
        record={remarkOf}
        onClose={(saved) => {
          setRemarkOf(undefined);
          if (saved) load();
        }}
      />
      {canImport && (
        <ImportModal
          open={importOpen}
          sites={sites}
          defaultSiteId={siteId}
          onClose={(changed) => {
            setImportOpen(false);
            if (changed) load();
          }}
        />
      )}
    </div>
  );
};

export default IndexTasksPage;
