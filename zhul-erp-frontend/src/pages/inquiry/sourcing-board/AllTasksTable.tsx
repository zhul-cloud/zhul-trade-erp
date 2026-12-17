import { Table, type TableColumnsType } from 'antd';
import dayjs, { type Dayjs } from 'dayjs';
import React, { useCallback, useEffect, useState } from 'react';
import { useColumnSettings } from '@/components/ColumnSettings';
import { tableEmpty } from '@/components/EmptyState';
import { MainCard } from '@/components/ListLayout';
import { useOnReactivate } from '@/components/PageTabs/hooks';
import { ErrorHint } from '@/pages/product/components/EmptyHint';
import { auditColumns } from '@/pages/purchase/components';
import { useAppTheme } from '@/theme/AppTheme';
import { formatDateTime } from '@/utils/format';
import { PAGER_STYLE, usePageSize } from '@/utils/pageSize';
import { tableScrollX } from '@/utils/tableScroll';
import { Pill } from '../shared/components';
import { TASK_STATUS_META, type Tone } from '../shared/constants';
import {
  type BoardHistoryRow,
  boardApi,
  readBizError,
} from '../shared/service';

export const ALL_TASK_STATES = [
  { value: 1, label: '待分配' },
  { value: 2, label: '询价中' },
  { value: 3, label: '已回价' },
  { value: 4, label: '已报价' },
  { value: 5, label: '已关闭' },
];
/**
 * 状态色按 status-colors.md：待分配、询价中、已回价与任务详情抽屉（TASK_STATUS_META）同色，
 * 已报价为靛蓝（等客户，UI-147），已关闭中性（UI-139：原来已回价在表格里是灰、抽屉里是绿）
 */
const STATE_TONE: Record<number, Tone> = {
  1: TASK_STATUS_META[1].tone,
  2: TASK_STATUS_META[2].tone,
  3: TASK_STATUS_META[3].tone,
  4: 'indigo',
  5: 'mute',
};

/** 「全部」页签的创建日期默认最近 30 天 */
export const allTasksDefaultRange = (): [Dayjs, Dayjs] => [
  dayjs().subtract(29, 'day'),
  dayjs(),
];

/**
 * 询价分配「全部」页签：全部询价任务（含已报价、已关闭），按更新时间倒序分页。
 * 关键词、采购员、创建日期、状态都在页签上方的搜索区（spec inquiry/sourcing-task「全部询价任务」；
 * UI-139 C12：原来创建日期、状态在表格卡里另成一组，一页两处筛选）。
 */
const AllTasksTable: React.FC<{
  keyword?: string;
  purchaserId?: number;
  state?: number;
  range: [Dayjs, Dayjs];
  onOpen: (taskId: number) => void;
}> = ({ keyword, purchaserId, state, range, onOpen }) => {
  const { palette } = useAppTheme();
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = usePageSize(20, 'all');
  const [rows, setRows] = useState<BoardHistoryRow[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  // 搜索条件变化时回到第一页
  useEffect(() => setPage(1), [keyword, purchaserId, state, range]);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await boardApi.history({
        keyword: keyword || undefined,
        purchaserId,
        state,
        dateFrom: range[0].format('YYYY-MM-DD'),
        dateTo: range[1].format('YYYY-MM-DD'),
        page,
        pageSize,
      });
      setRows(res.records);
      setTotal(res.total);
    } catch (e) {
      setError(readBizError(e).message);
    } finally {
      setLoading(false);
    }
  }, [keyword, purchaserId, state, range, page, pageSize]);

  useEffect(() => {
    load();
  }, [load]);

  // 从其他页面返回时重新取数（audit UI-055）

  useOnReactivate(load);

  const columns: TableColumnsType<BoardHistoryRow> = [
    {
      fixed: 'left',
      title: '任务编号',
      dataIndex: 'taskCode',
      width: 166,
      // 任务编号用单号链接（墨色，悬停主题色下划线），看得出能点，键盘也能打开（UI-139）
      render: (v: string, r) => (
        <span>
          <button
            type="button"
            className="zhul-link"
            onClick={(e) => {
              e.stopPropagation();
              onOpen(r.id);
            }}
          >
            {v}
          </button>
          {r.urgent && (
            <span style={{ marginLeft: 6 }}>
              <Pill tone="red">紧急</Pill>
            </span>
          )}
        </span>
      ),
    },
    {
      title: '品牌 · 型号数',
      key: 'brand',
      width: 126,
      render: (_, r) => `${r.brand} · ${r.itemCount}`,
    },
    {
      title: '采购员',
      key: 'purchasers',
      width: 110,
      render: (_, r) =>
        r.purchaserNames.length ? r.purchaserNames.join('、') : '—',
    },
    {
      title: '状态',
      key: 'state',
      width: 96,
      render: (_, r) => (
        <span style={{ display: 'inline-flex', gap: 6 }}>
          <Pill tone={STATE_TONE[r.state] ?? 'gray'}>{r.stateName}</Pill>
          {r.state === 1 && r.salesHandling && (
            <span style={{ fontSize: 12, color: palette.mute }}>
              业务员处理中
            </span>
          )}
        </span>
      ),
    },
    {
      title: '回价时间',
      dataIndex: 'completedAt',
      width: 166,
      render: (v?: string) => (v ? formatDateTime(v).slice(0, 16) : '—'),
    },
    ...auditColumns<BoardHistoryRow>(),
  ];
  const columnsSet = useColumnSettings('sourcing-board-all', columns);

  return (
    <MainCard
      count={error ? undefined : total}
      loading={loading}
      settings={columnsSet.settings}
    >
      {error ? (
        <ErrorHint message={error} onRetry={load} />
      ) : (
        <Table<BoardHistoryRow>
          rowKey="id"
          loading={loading}
          columns={columnsSet.columns}
          dataSource={rows}
          locale={{ emptyText: tableEmpty('没有符合条件的询价任务', loading) }}
          scroll={{ x: tableScrollX(columnsSet.columns) }}
          onRow={(r) => ({
            onClick: () => onOpen(r.id),
            style: { cursor: 'pointer' },
          })}
          pagination={{
            ...PAGER_STYLE,
            current: page,
            pageSize,
            total,
            onChange: (p, s) => {
              if (s !== pageSize) {
                setPageSize(s);
                setPage(1);
              } else {
                setPage(p);
              }
            },
          }}
        />
      )}
    </MainCard>
  );
};

export default AllTasksTable;
