import { history } from '@umijs/max';
import type { TableColumnsType } from 'antd';
import { App, Input, Select, Table } from 'antd';
import dayjs from 'dayjs';
import { Search } from 'lucide-react';
import React, { useCallback, useEffect, useState } from 'react';
import { tableEmpty } from '@/components/EmptyState';
import { PageHeader } from '@/components/ListLayout';
import { useOnReactivate } from '@/components/PageTabs/hooks';
import { Pill } from '@/components/Pill';
import ProductCell from '@/components/ProductCell';
import { RowActions, rowActionsWidth } from '@/components/RowActions';
import { ErrorHint } from '@/pages/product/components/EmptyHint';
import { useAppTheme } from '@/theme/AppTheme';
import { useLatestRequest } from '@/utils/liveRequests';
import { PAGER_STYLE } from '@/utils/pageSize';
import { tableScrollX } from '@/utils/tableScroll';
import { SheetCard } from '../sheet/cards';
import {
  type ExecuteRow,
  type ExecuteTab,
  executeApi,
  readBizError,
} from '../sheet/service';

/** 今天、昨天、明天写出来，其余写日期 */
export const dayText = (v?: string, now = dayjs()) => {
  if (!v) return '';
  const d = dayjs(v);
  const diff = d.startOf('day').diff(now.startOf('day'), 'day');
  const day = { '-1': '昨天', '0': '今天', '1': '明天' }[String(diff)];
  return `${day ?? d.format(d.isSame(now, 'year') ? 'MM-DD' : 'YYYY-MM-DD')} ${d.format('HH:mm')}`;
};

const executePath = (id: number) => `/operations/listings/execute/${id}`;

const state = (r: ExecuteRow, tab: ExecuteTab) => {
  if (tab === 'open') return <Pill tone="gray">待领取</Pill>;
  if (r.status === 2) return <Pill tone="green">已发布</Pill>;
  if (r.status === 7) return <Pill tone="orange">待核实</Pill>;
  if (r.returnReason) return <Pill tone="red">被退回</Pill>;
  return (
    <Pill tone="info">
      {r.stepDone > 0
        ? `进行到第 ${Math.min(r.stepDone + 1, r.stepTotal)} 步`
        : '还没开始'}
    </Pill>
  );
};

const note = (r: ExecuteRow, tab: ExecuteTab) =>
  tab === 'open'
    ? `${dayText(r.reviewedAt)} 审核`
    : tab === 'submitted'
      ? `${dayText(r.submittedAt)} 提交`
      : r.returnReason || `${dayText(r.claimDeadline)} 前提交`;

const PLATFORMS = [
  { value: 'alibaba', label: '阿里国际站' },
  { value: 'mic', label: '中国制造网' },
];

const EMPTY: Record<ExecuteTab, string> = {
  mine: '还没有领取任务，从下面「可以领取」里选一个开始',
  open: '暂时没有可以领取的任务；运营审核通过后会出现在这里',
  submitted: '还没有提交过',
};

/** 一组任务；数量变化时通知页面，领取后「我的任务」一起刷新 */
const TaskTable: React.FC<{
  tab: ExecuteTab;
  title: string;
  version: number;
  onChanged: () => void;
  /** 没有任务时整张卡不显示 */
  hideEmpty?: boolean;
}> = ({ tab, title, version, onChanged, hideEmpty }) => {
  const { palette } = useAppTheme();
  const { message } = App.useApp();
  const [rows, setRows] = useState<ExecuteRow[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [keyword, setKeyword] = useState('');
  const [query, setQuery] = useState<{ keyword?: string; platform?: string }>(
    {},
  );
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string>();
  const [claiming, setClaiming] = useState<number>();
  const latest = useLatestRequest();
  const load = useCallback(async () => {
    const current = latest();
    setLoading(true);
    try {
      const r = await executeApi.page({ tab, page, page_size: 20, ...query });
      if (!current()) return;
      setError(undefined);
      setRows(r.records);
      setTotal(r.total);
    } catch (e) {
      if (current()) setError(readBizError(e).message);
    } finally {
      if (current()) setLoading(false);
    }
  }, [tab, page, query, latest]);
  // version 变了表示别的卡片领取、提交了任务
  useEffect(() => {
    load();
  }, [load, version]);

  const claim = async (id: number) => {
    setClaiming(id);
    try {
      await executeApi.claim(id);
      onChanged();
      history.push(executePath(id));
    } catch (e) {
      message.error(readBizError(e).message);
      load();
    } finally {
      setClaiming(undefined);
    }
  };

  const columns: TableColumnsType<ExecuteRow> = [
    {
      title: '商品',
      key: 'product',
      width: 280,
      render: (_, r) => (
        <ProductCell
          model={r.model}
          brand={r.brand}
          name={r.productName}
          to={executePath(r.id)}
        />
      ),
    },
    { title: '平台', dataIndex: 'platformLabel', width: 130 },
    {
      title: '状态',
      key: 'status',
      width: 140,
      render: (_, r) => state(r, tab),
    },
    {
      title: '说明',
      key: 'note',
      width: 260,
      render: (_, r) => (
        <span style={{ color: palette.sub }}>{note(r, tab)}</span>
      ),
    },
    {
      title: '操作',
      key: 'actions',
      width: rowActionsWidth(0, '去修改'),
      render: (_, r) => (
        <RowActions
          primary={
            tab === 'open'
              ? {
                  key: 'claim',
                  label: '领取',
                  loading: claiming === r.id,
                  onClick: () => claim(r.id),
                }
              : {
                  key: 'open',
                  label:
                    tab === 'submitted'
                      ? '查看'
                      : r.returnReason
                        ? '去修改'
                        : r.stepDone > 0
                          ? '继续'
                          : '开始',
                  onClick: () => history.push(executePath(r.id)),
                }
          }
        />
      ),
    },
  ];
  if (hideEmpty && !loading && !error && total === 0) return null;
  return (
    <SheetCard
      title={title}
      meta={<span className="num">{loading && !total ? '' : total}</span>}
      extra={
        tab === 'open' && (
          <>
            <Input
              allowClear
              prefix={<Search size={16} />}
              value={keyword}
              onChange={(e) => {
                setKeyword(e.target.value);
                if (!e.target.value) {
                  setPage(1);
                  setQuery((q) => ({ ...q, keyword: undefined }));
                }
              }}
              onPressEnter={() => {
                setPage(1);
                setQuery((q) => ({
                  ...q,
                  keyword: keyword.trim() || undefined,
                }));
              }}
              placeholder="型号"
              style={{ width: 220 }}
              aria-label="型号"
            />
            <Select
              allowClear
              value={query.platform}
              onChange={(platform) => {
                setPage(1);
                setQuery((q) => ({ ...q, platform }));
              }}
              placeholder="全部平台"
              options={PLATFORMS}
              style={{ width: 140 }}
              aria-label="平台"
            />
          </>
        )
      }
    >
      {error ? (
        <ErrorHint message={error} onRetry={load} />
      ) : (
        <Table<ExecuteRow>
          rowKey="id"
          columns={columns}
          dataSource={rows}
          loading={loading}
          scroll={{ x: tableScrollX(columns) }}
          locale={{
            emptyText: tableEmpty(
              query.keyword || query.platform
                ? '没有符合条件的任务'
                : EMPTY[tab],
              loading,
            ),
          }}
          pagination={
            total > 20 && {
              ...PAGER_STYLE,
              showSizeChanger: false,
              current: page,
              pageSize: 20,
              total,
              onChange: setPage,
            }
          }
        />
      )}
    </SheetCard>
  );
};

/** 执行人的发品任务：我的任务、可以领取、已提交（原型 L5） */
const ExecuteList: React.FC = () => {
  const [version, setVersion] = useState(0);
  const refresh = useCallback(() => setVersion((v) => v + 1), []);
  useOnReactivate(refresh);
  const common = { version, onChanged: refresh };
  return (
    <div>
      <PageHeader
        help={
          '领取后按步骤把内容复制到平台上，发布后提交编号或链接，由运营核实。\n领取后 24 小时内要提交，超时会放回可以领取的列表。\n内容不对或平台上没有这个选项时，点「报问题」退回运营'
        }
      />
      <div style={{ display: 'grid', gap: 16 }}>
        <TaskTable tab="mine" title="我的任务" {...common} />
        <TaskTable tab="open" title="可以领取" {...common} />
        <TaskTable tab="submitted" title="已提交" hideEmpty {...common} />
      </div>
    </div>
  );
};

export default ExecuteList;
