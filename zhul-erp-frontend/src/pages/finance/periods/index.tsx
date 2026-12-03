import { history, Link, useAccess } from '@umijs/max';
import type { TableColumnsType } from 'antd';
import { Table } from 'antd';
import { Eye, Lock, LockOpen } from 'lucide-react';
import React, { useCallback, useEffect, useState } from 'react';
import { tableEmpty } from '@/components/EmptyState';
import { MainCard, PageHeader } from '@/components/ListLayout';
import { useOnReactivate } from '@/components/PageTabs/hooks';
import { RowActions, rowActionsWidth } from '@/components/RowActions';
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
      title: '+ 在库调整',
      dataIndex: 'stockAdjustAmount',
      width: 100,
      align: 'right',
      render: (v: number) => <SignedMoney value={v} />,
    },
    {
      title: '= 期末库存金额',
      dataIndex: 'closingAmount',
      width: 126,
      align: 'right',
      render: (v: number) => <b>{formatMoney(v)}</b>,
    },
    {
      title: '本月销售成本',
      dataIndex: 'cogsAmount',
      width: 112,
      align: 'right',
      render: (v: number) => (
        <span style={{ color: palette.sub }}>{formatMoney(v)}</span>
      ),
    },
    {
      title: '操作',
      key: 'op',
      // 查看、结账放行内（不能结账时悬停看原因），反结账收进「更多」（ui-redesign S6）
      width: rowActionsWidth(2),
      fixed: 'right',
      render: (_, r) => (
        <RowActions
          inline={[
            {
              key: 'view',
              label: '查看',
              icon: <Eye size={18} />,
              onClick: () => history.push(periodPath(r.month)),
            },
            // 已结账的行没有「结账」，不留空位：「更多」直接跟在「查看」后面，操作列两位就够
            ...(r.status !== PERIOD_CLOSED && canClose
              ? [
                  {
                    key: 'close',
                    label: '结账',
                    icon: <Lock size={18} />,
                    disabledReason: r.closable ? undefined : r.closeBlock,
                    onClick: () => setClosing(r.month),
                  },
                ]
              : []),
          ]}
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
