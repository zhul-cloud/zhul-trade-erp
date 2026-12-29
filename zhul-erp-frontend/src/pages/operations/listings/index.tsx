import { history } from '@umijs/max';
import type { TableColumnsType } from 'antd';
import { Button, Input, Select, Table } from 'antd';
import { Eye, Search, Settings2 } from 'lucide-react';
import React, { useCallback, useEffect, useState } from 'react';
import { CellAlert } from '@/components/CellAlert';
import { useColumnSettings } from '@/components/ColumnSettings';
import { tableEmpty } from '@/components/EmptyState';
import { StatusSelect } from '@/components/FilterInputs';
import {
  FilterCard,
  FilterField,
  MainCard,
  PageHeader,
  SelectionCount,
} from '@/components/ListLayout';
import { useOnReactivate } from '@/components/PageTabs/hooks';
import ProductCell from '@/components/ProductCell';
import { ReasonButton } from '@/components/ReasonButton';
import { selectionLabels } from '@/components/TableColumns';
import { Pill } from '@/pages/inquiry/shared/components';
import { ErrorHint } from '@/pages/product/components/EmptyHint';
import {
  type BrandOption,
  brandApi,
  type CategoryOption,
  categoryApi,
} from '@/pages/product/service';
import { auditColumns } from '@/pages/purchase/components';
import { useAppTheme } from '@/theme/AppTheme';
import { categoryLabel } from '@/utils/categoryName';
import { keepIfSame } from '@/utils/keepIfSame';
import { PAGER_STYLE, usePageSize } from '@/utils/pageSize';
import { usePermission } from '@/utils/permission';
import { tableScrollX } from '@/utils/tableScroll';
import {
  hasSheet,
  MODES,
  ModeTag,
  PlatformTaskChip,
  PlatformTaskChips,
  SHEET_FILTERS,
  TABS,
} from './components';
import ExecuteList from './execute';
import {
  type ListingMode,
  type ListingProduct,
  type ListingQuery,
  type ListingTab,
  listingApi,
  PERM_EDIT,
  PERM_EXECUTE,
  readBizError,
  type SheetFilter,
} from './service';
import { BatchActions } from './sheet/BatchActions';
import { BatchPreviewModal } from './site/BatchPreviewModal';
import { ReleaseDrawer } from './site/ReleaseDrawer';
import {
  PERM_PUBLISH,
  type PublishTarget,
  sitePublishApi,
  TASK_PUBLISHING,
} from './site/service';

/** 帮助文字：help-texts.md「发品任务」 */
export const HELP = {
  page: '一个商品一行，汇总各平台的发品状态。\n两个入口：\n· 型号发品：商品资料核对、某个平台的营销内容写完后，生成这个平台的任务\n· 实拍发品：视频任务审核通过后，按启用的平台生成任务\n资料或内容还没齐的为「资料待补」，补齐后自动转待发布。\n已设平台类目的品类有发品单：补齐、审核后由执行人领取；\n执行人照单发布并提交，运营核实后为「已发布」。\n其他品类进详情按平台复制内容、下载素材，到平台上发布后回填链接。\n流程：资料已核 + 平台营销写完 → 待发布 → 已发布。\n没有发品素材时先在素材库勾选「用于发品」，或在任务里选择参考素材；发布后营销内容重新导入，会提醒同步。\n独立站每个站点一个任务；「已取消」表示商品不在这个站点的商品范围内或站点已停用',
} as const;

/** 单独成列的平台，其余放「其他平台」 */
const MARKETS = ['alibaba', 'mic'];

/** 运营管理 → 发品任务：商品 × 平台，复制内容和素材到平台发布后回填链接 */
const OperatorList: React.FC = () => {
  const { palette } = useAppTheme();
  const [tab, setTab] = useState<ListingTab>('pending');
  const [keyword, setKeyword] = useState('');
  const [brandId, setBrandId] = useState<number>();
  const [categoryId, setCategoryId] = useState<number>();
  const [query, setQuery] = useState<ListingQuery>({});
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = usePageSize(20);
  const [rows, setRows] = useState<ListingProduct[]>([]);
  const [total, setTotal] = useState(0);
  const [counts, setCounts] = useState<Partial<Record<ListingTab, number>>>({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string>();
  const [brands, setBrands] = useState<BrandOption[]>([]);
  const [categories, setCategories] = useState<CategoryOption[]>([]);
  const { hasPerm, access } = usePermission();
  const canPublish = hasPerm(PERM_PUBLISH);
  const canEdit = hasPerm(PERM_EDIT);
  const [targets, setTargets] = useState<PublishTarget[]>([]);
  const [targetId, setTargetId] = useState<number>();
  const [selected, setSelected] = useState<ListingProduct[]>([]);
  const [previewing, setPreviewing] = useState(false);
  const [releaseId, setReleaseId] = useState<number>();
  const target = targets.find((t) => t.id === targetId);
  const canRelease = canPublish && targets.length > 0;
  const selectable = canRelease || canEdit;
  const selecting = selectable && selected.length > 0;

  useEffect(() => {
    if (!canPublish) return;
    sitePublishApi
      .targets()
      .then((list) => {
        setTargets(list);
        setTargetId(list[0]?.id);
      })
      .catch(() => setTargets([]));
  }, [canPublish]);

  /** 商品在目标站点上可以发布的任务（没取消、不在发布中） */
  const siteTask = (r: ListingProduct) =>
    r.tasks.find(
      (t) =>
        t.platform === 'site' &&
        t.siteId === targetId &&
        t.status !== 3 &&
        t.status !== TASK_PUBLISHING,
    );

  const canPick = (r: ListingProduct) =>
    (canRelease && !!siteTask(r)) || (canEdit && r.tasks.some(hasSheet));

  useEffect(() => {
    brandApi
      .options()
      .then(setBrands)
      .catch(() => setBrands([]));
    categoryApi
      .options(1)
      .then(setCategories)
      .catch(() => setCategories([]));
  }, []);

  const load = useCallback(async () => {
    setLoading(true);
    setError(undefined);
    try {
      const [res, c] = await Promise.all([
        listingApi.page({ ...query, tab, page, pageSize }),
        listingApi.counts(query),
      ]);
      setRows(res.records);
      setTotal(res.total);
      setCounts(c);
    } catch (e) {
      setError(readBizError(e).message);
    } finally {
      setLoading(false);
    }
  }, [query, tab, page, pageSize]);

  useEffect(() => {
    load();
  }, [load]);

  // 从其他页面返回时重新取数（audit UI-055）

  useOnReactivate(load);

  // 状态、发品方式改了自己就生效，即查再调一次时条件没变不重复取数
  const apply = () => {
    setQuery((q) =>
      keepIfSame(q, {
        keyword: keyword.trim() || undefined,
        brandId,
        categoryId,
        mode: q.mode,
        sheet: q.sheet,
      }),
    );
    setPage(1);
  };

  const columns: TableColumnsType<ListingProduct> = [
    {
      title: '商品',
      key: 'product',
      width: 244,
      fixed: 'left',
      render: (_, r) => (
        <ProductCell
          model={r.model}
          brand={r.brand}
          name={r.productName}
          to={`/operations/listings/${r.productId}`}
        />
      ),
    },
    { title: '品牌', dataIndex: 'brand', width: 110 },
    {
      title: '品类',
      dataIndex: 'category',
      width: 120,
      render: (v?: string) => v || '—',
    },
    {
      title: '状态',
      key: 'status',
      width: 150,
      render: (_, r) => {
        const s = TABS.find((t) => t.key === r.status);
        return (
          <span style={{ display: 'inline-flex', gap: 4, flexWrap: 'wrap' }}>
            <Pill tone={s?.tone ?? 'gray'}>{r.statusName}</Pill>
          </span>
        );
      },
    },
    {
      title: '发品方式',
      key: 'mode',
      width: 110,
      render: (_, r) => <ModeTag video={r.video} />,
    },
    ...(['alibaba', 'mic'] as const).map((platform) => ({
      title: platform === 'alibaba' ? '阿里国际站' : '中国制造网',
      key: platform,
      width: 140,
      render: (_: unknown, r: ListingProduct) => {
        const t = r.tasks.find((x) => x.platform === platform);
        return t ? <PlatformTaskChip task={t} bare /> : '—';
      },
    })),
    {
      title: '其他平台',
      key: 'platforms',
      width: 168,
      render: (_, r) => {
        const list = r.tasks.filter((t) => !MARKETS.includes(t.platform));
        return <PlatformTaskChips tasks={list} />;
      },
    },
    {
      title: '发品图片',
      key: 'media',
      width: 82,
      render: (_, r) => (r.needMedia ? <CellAlert>缺图</CellAlert> : '有'),
    },
    {
      title: '执行人',
      key: 'executor',
      width: 110,
      render: (_, r) =>
        [...new Set(r.tasks.map((t) => t.executorName).filter(Boolean))].join(
          '、',
        ) || '—',
    },
    ...auditColumns<ListingProduct>(),
    // 操作列原来只有「详情」，和点商品型号进的是同一页：去掉（用户决定 4，UI-139 第 6 批 C9）
  ];
  // 品牌已写在商品名里、总状态由各平台状态推出、发品方式能筛选，默认收进「列」设置，1366 宽能看全到执行人
  const columnsSet = useColumnSettings('operations-listings', columns, {
    hidden: ['brand', 'status', 'mode'],
  });

  return (
    <div>
      <PageHeader
        help={HELP.page}
        extra={
          (access as Record<string, boolean>).operationsListingSettings && (
            <Button
              icon={<Settings2 size="1em" />}
              onClick={() => history.push('/operations/listing-settings')}
            >
              发品设置
            </Button>
          )
        }
      />
      <FilterCard
        instant
        onSearch={apply}
        onReset={() => {
          setKeyword('');
          setBrandId(undefined);
          setCategoryId(undefined);
          setQuery({});
          setTab('pending');
          setPage(1);
        }}
        moreCount={
          [query.brandId, query.categoryId].filter((v) => v != null).length
        }
        more={
          <>
            <FilterField label="品牌">
              <Select
                allowClear
                showSearch={{ optionFilterProp: 'label' }}
                value={brandId}
                onChange={setBrandId}
                placeholder="全部"
                options={brands.map((b) => ({
                  value: b.id,
                  label: b.brandName,
                }))}
                aria-label="品牌"
              />
            </FilterField>
            <FilterField label="品类">
              <Select
                allowClear
                showSearch={{ optionFilterProp: 'label' }}
                value={categoryId}
                onChange={setCategoryId}
                placeholder="全部"
                options={categories.map((c) => ({
                  value: c.id,
                  label: categoryLabel(c),
                }))}
                aria-label="品类"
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
            placeholder="型号、名称"
            aria-label="关键词"
          />
        </FilterField>
        <FilterField label="状态">
          {/* 原来的页签，选项带按商品计的数量；「全部」作第一项、不带数量 */}
          <StatusSelect<ListingTab>
            value={tab === 'all' ? undefined : tab}
            onChange={(t) => {
              setTab(t ?? 'all');
              setPage(1);
            }}
            options={TABS.filter((t) => t.key !== 'all').map((t) => ({
              value: t.key,
              label: t.label,
              count: counts[t.key],
            }))}
          />
        </FilterField>
        <FilterField label="发品单">
          <Select<SheetFilter>
            allowClear
            value={query.sheet}
            onChange={(sheet) => {
              setQuery((q) => ({ ...q, sheet }));
              setPage(1);
            }}
            placeholder="全部"
            options={SHEET_FILTERS}
            aria-label="发品单"
          />
        </FilterField>
        <FilterField label="发品方式">
          <Select<ListingMode>
            allowClear
            value={query.mode}
            onChange={(m) => {
              setQuery((q) => ({ ...q, mode: m }));
              setPage(1);
            }}
            placeholder="全部"
            popupMatchSelectWidth={300}
            options={MODES.map((m) => ({
              value: m.value,
              label: m.label,
              title: m.desc,
            }))}
            optionRender={(o) => (
              <div>
                <div>{o.label}</div>
                <div style={{ fontSize: 12, color: palette.mute }}>
                  {MODES.find((m) => m.value === o.value)?.desc}
                </div>
              </div>
            )}
            aria-label="发品方式"
          />
        </FilterField>
      </FilterCard>
      {error ? (
        <ErrorHint message={error} onRetry={load} />
      ) : (
        <MainCard
          settings={columnsSet.settings}
          count={selecting ? undefined : total}
          loading={loading}
          left={
            selecting ? (
              <SelectionCount
                count={selected.length}
                unit="个商品"
                onClear={() => setSelected([])}
                extra={
                  canRelease && (
                    <>
                      <span style={{ color: palette.sub }}>发布到</span>
                      <Select
                        value={targetId}
                        onChange={(v) => {
                          setTargetId(v);
                          setSelected([]);
                        }}
                        options={targets.map((t) => ({
                          value: t.id,
                          label: `独立站 · ${t.name}`,
                        }))}
                        style={{ width: 200 }}
                        aria-label="发布到"
                      />
                    </>
                  )
                }
              />
            ) : undefined
          }
          right={
            selecting && (
              <>
                {canEdit && (
                  <BatchActions
                    selected={selected}
                    onDone={() => {
                      setSelected([]);
                      load();
                    }}
                  />
                )}
                {canRelease && (
                  <ReasonButton
                    icon={<Eye size="1em" />}
                    disabledReason={
                      selected.some(siteTask)
                        ? undefined
                        : `没有可以发布到 ${target?.name ?? '站点'} 的任务`
                    }
                    onClick={() => setPreviewing(true)}
                  >
                    发布预览
                  </ReasonButton>
                )}
              </>
            )
          }
        >
          <Table<ListingProduct>
            rowKey="productId"
            rowSelection={
              selectable
                ? {
                    preserveSelectedRowKeys: true,
                    selectedRowKeys: selected.map((r) => r.productId),
                    onChange: (_, rs) => setSelected(rs.filter(Boolean)),
                    ...selectionLabels(
                      (r: ListingProduct) => `${r.brand ?? ''} ${r.model}`,
                      (r: ListingProduct) => ({
                        disabled: !canPick(r),
                        title: canPick(r)
                          ? undefined
                          : '没有可以批量处理的任务',
                      }),
                    ),
                  }
                : undefined
            }
            columns={columnsSet.columns}
            dataSource={rows}
            loading={loading}
            scroll={{ x: tableScrollX(columnsSet.columns) }}
            locale={{
              emptyText: tableEmpty(
                Object.values(query).some(Boolean)
                  ? '没有符合条件的商品；换个筛选条件试试'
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
      <BatchPreviewModal
        site={previewing ? target : undefined}
        taskIds={selected
          .map((r) => siteTask(r)?.id)
          .filter((id): id is number => !!id)}
        onClose={() => setPreviewing(false)}
        onReleased={(id) => {
          setPreviewing(false);
          setSelected([]);
          setReleaseId(id);
          load();
        }}
      />
      <ReleaseDrawer
        releaseId={releaseId}
        siteName={target?.name}
        onClose={() => setReleaseId(undefined)}
        onChanged={load}
      />
    </div>
  );
};

/** 只有「执行发品」权限的人看到自己的任务和可以领取的；其余看全部任务 */
const ListingTasksPage: React.FC = () => {
  const { hasPerm } = usePermission();
  return hasPerm(PERM_EXECUTE) && !hasPerm(PERM_EDIT) ? (
    <ExecuteList />
  ) : (
    <OperatorList />
  );
};

export default ListingTasksPage;
