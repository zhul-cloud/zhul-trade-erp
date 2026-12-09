import { history, Link, useAccess } from '@umijs/max';
import type { TableColumnsType } from 'antd';
import { App, Button, Input, Table } from 'antd';
import { Search } from 'lucide-react';
import React, { useCallback, useEffect, useState } from 'react';
import { useColumnSettings } from '@/components/ColumnSettings';
import { CopyText } from '@/components/CopyText';
import { CustomerCell } from '@/components/DocFields';
import { ModelQtyCell } from '@/components/DocFields/DocPage';
import SourceNos, { useUrlFilter } from '@/components/DocFields/SourceNos';
import { listEmpty } from '@/components/EmptyState';
import { type StatusCounts, StatusSelect } from '@/components/FilterInputs';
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
import { fillWidth, personColumn } from '@/components/TableColumns';
import { TagList } from '@/pages/inquiry/customer-inquiry/ModelCells';
import { Pill } from '@/pages/inquiry/shared/components';
import { auditColumns } from '@/pages/purchase/components';
import {
  type ReturnReceipt,
  RT_STATUS,
  RT_STATUS_TONE,
  returnApi,
} from '@/pages/sales/after-sales/service';
import { PATHS } from '@/pages/sales/components';
import { readBizError } from '@/pages/sales/service';
import { useAppTheme } from '@/theme/AppTheme';
import { useLatestRequest } from '@/utils/liveRequests';
import { PAGER_STYLE, usePageSize } from '@/utils/pageSize';
import { tableScrollX } from '@/utils/tableScroll';
import { DisposeModal, ReceiveModal } from './dialogs';

/** 帮助文字：help-texts.md「退货入库列表」，关键词范围以 search-scope.md 为准 */
export const HELP = {
  page: '业务员确认销售退货单后生成；在列表或详情页验收、处理去向',
  keyword:
    '可搜：退货入库单号、订单编号、退货单号、退货快递单号、售后单号、型号',
} as const;

/** 仓库管理 → 退货入库（spec warehouse/sales-return）：退货入库单列表；行内可直接验收、处理去向（与详情页同一个弹窗） */
const ReturnsPage: React.FC = () => {
  const { palette } = useAppTheme();
  const { message } = App.useApp();
  const url = useUrlFilter();
  const [status, setStatus] = useState<number | 'all'>(
    // 工作台「退货待处理」带 ?tab=received 进来
    url.keyword
      ? 'all'
      : url.tab === 'received'
        ? RT_STATUS.RECEIVED
        : RT_STATUS.PENDING,
  );
  const [keyword, setKeyword] = useState(url.keyword);
  const [query, setQuery] = useState(url.keyword);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = usePageSize(20);
  const [rows, setRows] = useState<ReturnReceipt[]>([]);
  const [total, setTotal] = useState(0);
  /** 状态下拉的数量：随列表返回，按除状态外的同一组条件计（UI-139 第 8 批） */
  const [counts, setCounts] = useState<StatusCounts>();
  const [loading, setLoading] = useState(true);
  /** 列表取失败的原因：表格里显示原因加重试，不只弹提示后显示「没有退货」（UI-139 C6） */
  const [error, setError] = useState<string>();
  const access = useAccess();
  const canReceive = !!access['warehouse:return:receive'];
  const canDispose = !!access['purchase:return:dispose'];
  /** 行内验收、处理去向：弹窗要明细和已处理记录，先取详情再打开 */
  const [dialog, setDialog] = useState<{
    kind: 'receive' | 'dispose';
    data: ReturnReceipt;
  }>();
  const [opening, setOpening] = useState<number>();
  /** 快速点了两行时只认最后一次：先点的详情后到也不会盖掉后点的弹窗 */
  const latestOpen = useLatestRequest();
  const openDialog = async (id: number, kind: 'receive' | 'dispose') => {
    const current = latestOpen();
    setOpening(id);
    try {
      const data = await returnApi.detail(id);
      if (current()) setDialog({ kind, data });
    } catch (e) {
      if (current()) message.error(readBizError(e).message);
    } finally {
      if (current()) setOpening(undefined);
    }
  };
  const done = () => {
    setDialog(undefined);
    load();
  };

  const latest = useLatestRequest();
  const load = useCallback(async () => {
    const current = latest();
    setLoading(true);
    setError(undefined);
    try {
      const res = await returnApi.page({
        page,
        pageSize,
        status: status === 'all' ? undefined : status,
        keyword: query || undefined,
      });
      if (!current()) return;
      setRows(res.records);
      setTotal(res.total);
      setCounts(res.statusCounts);
    } catch (e) {
      if (!current()) return;
      setRows([]);
      // 总数也清掉，分页不按上次的总数显示页码
      setTotal(0);
      setCounts(undefined);
      setError(readBizError(e).message);
    } finally {
      if (current()) setLoading(false);
    }
  }, [page, pageSize, status, query, latest]);
  useEffect(() => {
    load();
  }, [load]);
  // 从其他页面返回时重新取数（audit UI-055）
  useOnReactivate(load);

  const sub = (t?: React.ReactNode) =>
    t ? <div style={{ fontSize: 12, color: palette.mute }}>{t}</div> : null;

  const columns: TableColumnsType<ReturnReceipt> = [
    {
      title: '入库单号 · 收货日期',
      dataIndex: 'receiptNo',
      width: 170,
      fixed: 'left',
      render: (v: string, r) => (
        <div>
          <CopyText text={v}>
            <Link to={PATHS.returnReceipt(r.id)}>{v}</Link>
          </CopyText>
          {sub(r.receivedDate)}
        </div>
      ),
    },
    {
      title: '客户',
      dataIndex: 'customerName',
      ...fillWidth(200),
      render: (v: string, r) => (
        <CustomerCell
          name={v}
          country={r.customerCountry}
          type={r.customerType}
          contact={r.customerContact}
        />
      ),
    },
    {
      title: '状态',
      dataIndex: 'statusName',
      width: 100,
      render: (v: string, r) => (
        <Pill tone={RT_STATUS_TONE[r.status] ?? 'gray'}>{v}</Pill>
      ),
    },
    {
      title: '实收 / 合格',
      key: 'qty',
      width: 100,
      render: (_, r) =>
        r.receivedQty == null ? (
          <span style={{ color: palette.mute }}>—</span>
        ) : (
          `${r.receivedQty} / ${r.qualifiedQty ?? 0}`
        ),
    },
    {
      title: '客户寄回',
      key: 'express',
      width: 150,
      render: (_, r) => (
        <div>
          {r.carrier || '—'}
          {sub(r.trackingNo)}
        </div>
      ),
    },
    {
      title: '型号 · 数量',
      key: 'items',
      width: 200,
      render: (_, r) => (
        <ModelQtyCell
          summary={r.itemSummary}
          totalQty={r.totalQty}
          docLabel={`${r.receiptNo} · ${r.customerName ?? ''}`}
          onOpenDetail={() => history.push(PATHS.returnReceipt(r.id))}
        />
      ),
    },
    {
      title: '品牌',
      dataIndex: 'brands',
      width: 120,
      render: (v?: string[]) => <TagList values={v} label="品牌" />,
    },
    {
      title: '品类',
      dataIndex: 'categories',
      width: 130,
      render: (v?: string[]) => <TagList values={v} label="品类" />,
    },
    {
      title: '来源单号',
      key: 'source',
      width: 160,
      render: (_, r) => (
        <SourceNos
          refs={[{ no: r.returnNo, href: PATHS.salesReturn(r.salesReturnId) }]}
        />
      ),
    },
    personColumn({ title: '负责人', dataIndex: 'ownerName' }),
    ...auditColumns<ReturnReceipt>(),
    {
      // 单号已能进详情，操作列不再放「查看」；放工作队列的主动作：待入库「验收」、已入库「处理去向」，
      // 打开详情页同一个弹窗（用户决定 4，UI-139 C9）。两种权限都没有时不显示操作列
      title: '操作',
      key: 'op',
      width: rowActionsWidth(0, '处理去向'),
      fixed: 'right',
      ...actionsColumnHidden(canReceive, canDispose),
      render: (_, r) => (
        <RowActions
          primary={
            r.status === RT_STATUS.PENDING && canReceive
              ? {
                  key: 'receive',
                  label: '验收',
                  loading: opening === r.id,
                  onClick: () => openDialog(r.id, 'receive'),
                }
              : r.status === RT_STATUS.RECEIVED &&
                canDispose && {
                  key: 'dispose',
                  label: '处理去向',
                  loading: opening === r.id,
                  onClick: () => openDialog(r.id, 'dispose'),
                }
          }
        />
      ),
    },
  ];
  // 默认列按视图定（UI-139 C11，第 7 批）：待处理、已处理时客户寄回的快递已没用，处理去向要看型号和数量
  const afterReceived =
    status === RT_STATUS.RECEIVED || status === RT_STATUS.DONE;
  const columnsSet = useColumnSettings('warehouse-returns', columns, {
    hidden: afterReceived
      ? ['客户寄回', '品牌', '品类', '负责人']
      : ['型号 · 数量', '品牌', '品类', '负责人'],
  });

  const search = () => {
    setQuery(keyword.trim());
    setPage(1);
  };

  return (
    <div>
      <PageHeader help={HELP.page} />
      <FilterCard
        instant
        onSearch={search}
        onReset={() => {
          // 重置回默认视图：待入库
          setKeyword('');
          setQuery('');
          setStatus(RT_STATUS.PENDING);
          setPage(1);
        }}
        minColumn={130}
      >
        <FilterField label="关键词" span={2} help={HELP.keyword}>
          <Input
            allowClear
            prefix={<Search size={16} />}
            placeholder="入库单号、售后单号、型号"
            value={keyword}
            onChange={(e) => setKeyword(e.target.value)}
            onPressEnter={search}
            aria-label="关键词"
          />
        </FilterField>
        <FilterField label="状态">
          {/* 第一项「全部」：默认看待入库，想看全部不用去点清空（UI-139 C12） */}
          <StatusSelect<number>
            value={status === 'all' ? undefined : status}
            onChange={(v) => {
              setStatus(v ?? 'all');
              setPage(1);
            }}
            options={[
              {
                value: RT_STATUS.PENDING,
                label: '待入库',
                count: counts?.[RT_STATUS.PENDING],
              },
              {
                value: RT_STATUS.RECEIVED,
                label: '待处理',
                count: counts?.[RT_STATUS.RECEIVED],
              },
              {
                value: RT_STATUS.DONE,
                label: '已处理',
                count: counts?.[RT_STATUS.DONE],
              },
              {
                value: RT_STATUS.VOID,
                label: '已作废',
                count: counts?.[RT_STATUS.VOID],
              },
            ]}
          />
        </FilterField>
      </FilterCard>
      <MainCard
        settings={columnsSet.settings}
        count={error ? undefined : total}
        unit="张"
        loading={loading}
      >
        <Table<ReturnReceipt>
          rowKey="id"
          loading={loading}
          columns={columnsSet.columns}
          dataSource={rows}
          scroll={{ x: tableScrollX(columnsSet.columns) }}
          locale={{
            emptyText: listEmpty({
              loading,
              error,
              onRetry: load,
              // 默认看待入库：为空说明都入库了，给「查看全部」，有待处理的再给一个去处理的入口（UI-139 C5）
              done: status === RT_STATUS.PENDING &&
                !query && {
                  title: '退货都已入库',
                  description: '业务员确认销售退货单后，待入库的会出现在这里',
                  onShowAll: () => {
                    setStatus('all');
                    setPage(1);
                  },
                  // 待入库清空、待处理还有：去处理就是这一步要做的事，用主按钮（第 7 批）
                  action: counts?.[RT_STATUS.RECEIVED] ? (
                    <Button
                      type="primary"
                      onClick={() => {
                        setStatus(RT_STATUS.RECEIVED);
                        setPage(1);
                      }}
                    >
                      看待处理 · {counts[RT_STATUS.RECEIVED]}
                    </Button>
                  ) : undefined,
                },
              filtered: status !== 'all' || !!query,
              noun: '退货入库单',
              empty: {
                title: '还没有退货入库单',
                description: '业务员确认销售退货单后生成',
              },
            }),
          }}
          pagination={{
            ...PAGER_STYLE,
            current: page,
            pageSize,
            total,
            onChange: (p, s) => {
              setPage(p);
              setPageSize(s);
            },
          }}
        />
      </MainCard>
      <ReceiveModal
        data={dialog?.kind === 'receive' ? dialog.data : undefined}
        onClose={() => setDialog(undefined)}
        onDone={done}
      />
      <DisposeModal
        data={dialog?.kind === 'dispose' ? dialog.data : undefined}
        onClose={() => setDialog(undefined)}
        onDone={done}
      />
    </div>
  );
};

export default ReturnsPage;
