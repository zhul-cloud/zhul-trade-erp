import { history, Link, useAccess } from '@umijs/max';
import type { TableColumnsType } from 'antd';
import { Button, Input, Table } from 'antd';
import { History, Plus, Search } from 'lucide-react';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useColumnSettings } from '@/components/ColumnSettings';
import EllipsisText from '@/components/EllipsisText';
import { tableEmpty } from '@/components/EmptyState';
import { StatusSelect } from '@/components/FilterInputs';
import {
  FilterCard,
  FilterField,
  MainCard,
  PageHeader,
} from '@/components/ListLayout';
import { useOnReactivate } from '@/components/PageTabs/hooks';
import {
  actionsColumnHidden,
  RowActions,
  rowActionsWidth,
} from '@/components/RowActions';
import { UserName } from '@/components/UserName';
import { Pill } from '@/pages/inquiry/shared/components';
import { ErrorHint } from '@/pages/product/components/EmptyHint';
import { auditColumns } from '@/pages/purchase/components';
import { useAppTheme } from '@/theme/AppTheme';
import { formatDateTime } from '@/utils/format';
import { tableScrollX } from '@/utils/tableScroll';
import {
  MONO,
  ModePill,
  RELEASE_TONE,
  ReleasesDrawer,
  StatusPill,
  TakeoverPill,
} from './components';
import {
  MODE_AUTO,
  PERM_EDIT,
  readBizError,
  type Site,
  siteApi,
  TAKEOVER_PENDING,
} from './service';

const Sub: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { palette } = useAppTheme();
  return (
    <div style={{ fontSize: 12, color: palette.mute, marginTop: 2 }}>
      {children}
    </div>
  );
};

/**
 * 站点商品：接管中看从站点导入的商品数，自动发布看已上线数，只复制看已发布数；
 * 第二行是站点「商品范围」里的商品数（发品任务未取消，SiteSummary.scopeCount），与详情页「当前范围 N 个」同口径。
 * 数字前写明是什么数，不让「0 / 已导入 · 范围 4」这种光秃的数字自己说话（UI-139 第 5 批）
 */
const ProductsCell: React.FC<{ site: Site }> = ({ site: s }) => {
  const sum = s.summary;
  if (!sum) return <span>—</span>;
  const importing =
    s.publishMode === MODE_AUTO && s.takeoverStatus === TAKEOVER_PENDING;
  const [count, label] = importing
    ? [sum.importedCount, '已导入']
    : [sum.publishedCount, s.publishMode === MODE_AUTO ? '已上线' : '已发布'];
  return (
    <div>
      {label} <b style={{ fontVariantNumeric: 'tabular-nums' }}>{count}</b>
      <Sub>商品范围 {sum.scopeCount}</Sub>
    </div>
  );
};

const LastReleaseCell: React.FC<{ site: Site }> = ({ site: s }) => {
  const r = s.summary?.lastRelease;
  if (!r) return <span>—</span>;
  return (
    <div>
      <span style={{ display: 'inline-flex', gap: 8, alignItems: 'center' }}>
        <b>{r.releaseNo}</b>
        <Pill tone={RELEASE_TONE[r.status] ?? 'gray'}>{r.statusName}</Pill>
      </span>
      <Sub>
        <UserName value={r.createBy} /> · {formatDateTime(r.createTime)} ·{' '}
        {r.itemCount} 个商品
      </Sub>
    </div>
  );
};

const TakeoverCell: React.FC<{ site: Site }> = ({ site: s }) => {
  const { palette } = useAppTheme();
  if (s.publishMode !== MODE_AUTO) {
    return (
      <div>
        <Pill tone="green">以 ERP 为准</Pill>
        <Sub>手工发布</Sub>
      </div>
    );
  }
  const pending = s.summary?.pendingDiffs;
  return (
    <div>
      <TakeoverPill site={s} />
      {s.takeoverStatus === TAKEOVER_PENDING && !!pending && (
        <div style={{ fontSize: 12, color: palette.orange, marginTop: 2 }}>
          {pending} 条差异未确认
        </div>
      )}
    </div>
  );
};

/** 页头帮助：原来表格下方的两条说明 */
const HELP =
  '网址在全平台唯一；令牌、私钥、IndexNow 密钥加密保存，只显示是否已配置和末四位。停用的站点不能发布；已发布的商品留在站点上';

const WebsitesPage: React.FC = () => {
  const access = useAccess() as Record<string, boolean>;
  const canEdit = !!access[PERM_EDIT];
  const { palette } = useAppTheme();
  const [rows, setRows] = useState<Site[]>([]);
  // 初值 true：第一次查询回来前不显示「共 0 个站点」和空表（UI-139 C7）
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string>();
  const [keyword, setKeyword] = useState('');
  const [status, setStatus] = useState<number>();
  const [releasesOf, setReleasesOf] = useState<Site>();

  const load = useCallback(async () => {
    setLoading(true);
    setError(undefined);
    try {
      setRows(await siteApi.list());
    } catch (e) {
      setError(readBizError(e).message);
    } finally {
      setLoading(false);
    }
  }, []);
  useEffect(() => {
    load();
  }, [load]);
  useOnReactivate(load);

  const shown = useMemo(() => {
    const k = keyword.trim().toLowerCase();
    return rows.filter(
      (s) =>
        (status === undefined || s.status === status) &&
        (!k ||
          s.name.toLowerCase().includes(k) ||
          s.url.toLowerCase().includes(k)),
    );
  }, [rows, keyword, status]);

  // 本行能「接管」：有编辑权限、自动发布且待接管。操作列的显示与留位都按整表有没有这样的行判断
  const canTakeover = (s: Site) =>
    canEdit &&
    s.publishMode === MODE_AUTO &&
    s.takeoverStatus === TAKEOVER_PENDING;
  const anyTakeover = rows.some(canTakeover);

  const columns: TableColumnsType<Site> = [
    {
      title: '站点',
      key: 'site',
      width: 200,
      fixed: 'left',
      render: (_, s) => (
        <div style={{ minWidth: 0 }}>
          <Link to={`/operations/websites/${s.id}`} style={{ fontWeight: 600 }}>
            {s.name}
          </Link>
          {/* 网址一行显示，放不下省略、悬停看全文，不在中间折行（UI-139 C10） */}
          <EllipsisText
            text={s.url}
            style={{ fontFamily: MONO, fontSize: 12, color: palette.sub }}
          />
        </div>
      ),
    },
    {
      title: '语言',
      key: 'languages',
      width: 92,
      render: (_, s) => (
        <span style={{ display: 'inline-flex', gap: 6 }}>
          {s.languages.map((l) => (
            <Pill key={l.code} tone="gray">
              {l.code.toUpperCase()}
            </Pill>
          ))}
        </span>
      ),
    },
    {
      title: '发布方式',
      key: 'mode',
      width: 100,
      render: (_, s) => <ModePill mode={s.publishMode} />,
    },
    {
      title: '接管状态',
      key: 'takeover',
      width: 112,
      render: (_, s) => <TakeoverCell site={s} />,
    },
    {
      title: '站点商品',
      key: 'products',
      width: 116,
      render: (_, s) => <ProductsCell site={s} />,
    },
    {
      title: '最近发布',
      key: 'release',
      // 第二行（发布人 · 时间 · 商品数）本来就折成两行，收窄不影响；给行内「接管」腾位置，1366 宽不横向滚动
      width: 192,
      render: (_, s) => <LastReleaseCell site={s} />,
    },
    {
      title: '状态',
      dataIndex: 'status',
      width: 72,
      render: (v: number) => <StatusPill status={v} />,
    },
    ...auditColumns<Site>(),
    {
      title: '操作',
      key: 'actions',
      // 「更多」里原来只有一项「接管」：改为接管中的站点行内带文字的「接管」（跳到详情的接管区），
      // 其余行留出同宽空位，「发布记录」每行同一位置（UI-139 C9）。
      // 「配置」「查看」和可点的站点名同一个去处，去掉（用户决定 4，UI-139 第 7 批）
      width: rowActionsWidth(1, anyTakeover ? '接管' : undefined),
      // 有站点能接管或发布过时才有操作，否则整列不显示（不能只看编辑权限：
      // 新租户或只有手动发布的站点时整列会空着，UI-139 第 7 批复审）
      ...actionsColumnHidden(
        anyTakeover,
        rows.some((r) => !!r.summary?.lastRelease),
      ),
      fixed: 'right',
      render: (_, s) => (
        <RowActions
          primary={
            canTakeover(s) && {
              key: 'takeover',
              label: '接管',
              onClick: () =>
                history.push(`/operations/websites/${s.id}#takeover`),
            }
          }
          primarySlot={anyTakeover ? '接管' : undefined}
          inline={[
            !!s.summary?.lastRelease && {
              key: 'releases',
              label: '发布记录',
              icon: <History size={18} />,
              onClick: () => setReleasesOf(s),
            },
          ]}
        />
      ),
    },
  ];

  const columnsSet = useColumnSettings('operations-websites', columns);

  return (
    <div>
      <PageHeader
        help={HELP}
        extra={
          canEdit && (
            <Button
              type="primary"
              icon={<Plus size="1em" />}
              onClick={() => history.push('/operations/websites/new')}
            >
              新建站点
            </Button>
          )
        }
      />
      {/* 站点是一次取全的短列表，在本页过滤、改了就生效，不放「查询」（规范「搜索条件区」前端过滤的例外，UI-139 C12） */}
      <FilterCard
        onReset={() => {
          setKeyword('');
          setStatus(undefined);
        }}
      >
        <FilterField label="关键词" span={2}>
          <Input
            allowClear
            prefix={<Search size={16} />}
            value={keyword}
            onChange={(e) => setKeyword(e.target.value)}
            placeholder="站点名称、网址"
            aria-label="关键词"
          />
        </FilterField>
        <FilterField label="状态">
          <StatusSelect<number>
            value={status}
            onChange={setStatus}
            options={[
              {
                value: 1,
                label: '启用',
                count: rows.filter((r) => r.status === 1).length,
              },
              {
                value: 0,
                label: '停用',
                count: rows.filter((r) => r.status === 0).length,
              },
            ]}
          />
        </FilterField>
      </FilterCard>
      {error ? (
        <ErrorHint message={error} onRetry={load} />
      ) : (
        <MainCard
          settings={columnsSet.settings}
          count={shown.length}
          unit="个站点"
          loading={loading}
        >
          <Table<Site>
            rowKey="id"
            columns={columnsSet.columns}
            dataSource={shown}
            loading={loading}
            scroll={{ x: tableScrollX(columnsSet.columns) }}
            pagination={false}
            locale={{
              emptyText: tableEmpty(
                rows.length
                  ? '没有符合条件的站点'
                  : '还没有站点，点「新建站点」添加',
                loading,
              ),
            }}
          />
        </MainCard>
      )}
      <ReleasesDrawer
        site={releasesOf}
        onClose={() => setReleasesOf(undefined)}
      />
    </div>
  );
};

export default WebsitesPage;
