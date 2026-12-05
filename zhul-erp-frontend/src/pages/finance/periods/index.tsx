import { Link, useAccess } from '@umijs/max';
import type { TableColumnsType } from 'antd';
import { Table } from 'antd';
import { LockOpen } from 'lucide-react';
import React, { useCallback, useEffect, useState } from 'react';
import { tableEmpty } from '@/components/EmptyState';
import { MainCard, PageHeader } from '@/components/ListLayout';
import { useOnReactivate } from '@/components/PageTabs/hooks';
import {
  actionsColumnHidden,
  RowActions,
  rowActionsWidth,
} from '@/components/RowActions';
import { Pill } from '@/pages/inquiry/shared/components';
import { ErrorHint } from '@/pages/product/components/EmptyHint';
import { readBizError } from '@/pages/warehouse/service';
import { useAppTheme } from '@/theme/AppTheme';
import { formatDateTime, formatMoney } from '@/utils/format';
import { usePagination } from '@/utils/pageSize';
import { tableScrollX } from '@/utils/tableScroll';
import { SignedMoney } from '../costingParts';
import {
  PERIOD_CLOSED,
  type Period,
  periodApi,
  periodPath,
} from '../costingService';
import { CloseModal, ReopenModal } from './dialogs';

/** 财务管理 → 库存月结（spec finance/period-close，原型 P1）：按月份顺序结账，可反结最近一个月 */
const PeriodsPage: React.FC = () => {
  const { palette } = useAppTheme();
  const access = useAccess() as Record<string, boolean>;
  const [rows, setRows] = useState<Period[]>([]);
  const pager = usePagination(20, '', rows.length);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string>();
  const [closing, setClosing] = useState<string>();
  const [reopening, setReopening] = useState<string>();

  const load = useCallback(async () => {
    setLoading(true);
    setError(undefined);
    try {
      setRows(await periodApi.list());
    } catch (e) {
      setError(readBizError(e).message);
    } finally {
      setLoading(false);
    }
  }, []);
  useEffect(() => {
    load();
  }, [load]);
  // 从其他页面返回时重新取数（audit UI-055）
  useOnReactivate(load);

  const canClose = !!access['inventory:period:close'];
  const canReopen = !!access['inventory:period:reopen'];

  const columns: TableColumnsType<Period> = [
    {
      title: '月份',
      dataIndex: 'month',
      width: 96,
      fixed: 'left',
      render: (v: string) => (
        <Link to={periodPath(v)}>
          <b>{v}</b>
        </Link>
      ),
    },
    {
      title: '状态',
      dataIndex: 'statusName',
      // 结账人、结账时间放状态下面，1366 宽不横向滚动（UI-126）
      width: 122,
      render: (v: string, r) => (
        <div>
          <Pill tone={r.status === PERIOD_CLOSED ? 'green' : 'orange'}>
            {v}
          </Pill>
          {r.closedAt && (
            <div style={{ fontSize: 12, color: palette.mute }}>
              {r.closedByName} {formatDateTime(r.closedAt).slice(5, 16)}
            </div>
          )}
        </div>
      ),
    },
    // 汇总按算式排（ui-design-patterns「汇总数字按算式排」）：期初 + 入库 − 出库 + 在库调整 = 期末
    {
      title: '期初库存金额',
      dataIndex: 'openingAmount',
      width: 124,
      align: 'right',
      render: (v: number) => formatMoney(v),
    },
    {
      title: '+ 本月入库',
      dataIndex: 'inAmount',
      width: 124,
      align: 'right',
      render: (v: number) => formatMoney(v),
    },
    {
      title: '− 本月出库',
      dataIndex: 'outAmount',
      width: 124,
      align: 'right',
      render: (v: number) => formatMoney(v),
    },
    {
      // 与月份详情、结账弹窗、类目账同名（UI-139 第 7 批 C16）
      title: '+ 在库成本调整',
      dataIndex: 'stockAdjustAmount',
      width: 124,
      align: 'right',
      render: (v: number) => <SignedMoney value={v} />,
    },
    {
      title: '= 期末库存金额',
      dataIndex: 'closingAmount',
      width: 126,
      // 结果列与销售成本固定在右，1366 下不用横滚也看得到（UI-139 第 6 批 C10）
      fixed: 'right',
      align: 'right',
      render: (v: number) => <b>{formatMoney(v)}</b>,
    },
    {
      title: '本月销售成本',
      dataIndex: 'cogsAmount',
      width: 112,
      fixed: 'right',
      align: 'right',
      render: (v: number) => (
        <span style={{ color: palette.sub }}>{formatMoney(v)}</span>
      ),
    },
    {
      title: '操作',
      key: 'op',
      // 结账是不可轻易撤销的关键动作，用带文字的按钮（不能结账时置灰、悬停看原因），反结账收进「更多」；
      // 已结账的行留出「结账」的空位，「更多」每行同一位置。月份本身能点进详情，不再放「查看」（UI-139 C9，用户决定 4）
      width: rowActionsWidth(1, canClose ? '结账' : undefined),
      fixed: 'right',
      ...actionsColumnHidden(canClose, canReopen),
      render: (_, r) => (
        <RowActions
          primary={
            r.status !== PERIOD_CLOSED &&
            canClose && {
              key: 'close',
              label: '结账',
              disabledReason: r.closable ? undefined : r.closeBlock,
              onClick: () => setClosing(r.month),
            }
          }
          primarySlot={canClose ? '结账' : undefined}
          more={[
            r.reopenable &&
              canReopen && {
                key: 'reopen',
                label: '反结账',
                icon: <LockOpen size={16} />,
                danger: true,
              },
          ]}
          onMore={() => setReopening(r.month)}
        />
      ),
    },
  ];

  return (
    <div>
      <PageHeader help="按月份顺序结账；结账后，业务日期在这个月的入库、出库、出运不能再新建、作废或改日期" />
      {error ? (
        <ErrorHint message={error} onRetry={load} />
      ) : (
        <MainCard
          count={rows.length}
          unit="个月"
          loading={loading}
          left={
            // 整表都是人民币：币种写在工具栏，单元格只写数字（S12）
            <span style={{ color: palette.mute }}>金额单位 CNY</span>
          }
        >
          <Table<Period>
            rowKey="month"
            loading={loading}
            columns={columns}
            dataSource={rows}
            scroll={{ x: tableScrollX(columns) }}
            locale={{
              emptyText: tableEmpty(
                '还没有库存流水，没有可结账的月份',
                loading,
              ),
            }}
            pagination={pager}
          />
        </MainCard>
      )}
      <CloseModal
        month={closing}
        onClose={() => setClosing(undefined)}
        onDone={() => {
          setClosing(undefined);
          load();
        }}
      />
      <ReopenModal
        month={reopening}
        onClose={() => setReopening(undefined)}
        onDone={() => {
          setReopening(undefined);
          load();
        }}
      />
    </div>
  );
};

export default PeriodsPage;
