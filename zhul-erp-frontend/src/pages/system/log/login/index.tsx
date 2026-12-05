import type { ActionType, ProColumns } from '@ant-design/pro-components';
import { ProTable } from '@ant-design/pro-components';
import { useAccess } from '@umijs/max';
import { Alert, App, Button, DatePicker, Input, Select } from 'antd';
import dayjs, { type Dayjs } from 'dayjs';
import { Download, LogOut, Search } from 'lucide-react';
import React, { useRef, useState } from 'react';
import { useConfirmDanger } from '@/components/ConfirmDanger';
import { ellipsisRender } from '@/components/EllipsisText';
import { tableEmpty } from '@/components/EmptyState';
import {
  FilterCard,
  FilterField,
  MainCard,
  PageHeader,
  SelectionCount,
} from '@/components/ListLayout';
import { Pill } from '@/components/Pill';
import {
  actionsColumnHidden,
  RowActions,
  rowActionsWidth,
} from '@/components/RowActions';
import { selectionLabels } from '@/components/TableColumns';
import { UserName } from '@/components/UserName';
import { useAppTheme } from '@/theme/AppTheme';
import { usePagination } from '@/utils/pageSize';
import { tableScrollX } from '@/utils/tableScroll';
import type { LoginLogItem } from './service';
import { exportLoginLogs, forceLogout, getLoginLogList } from './service';

const DATE_TIME_FMT = 'YYYY-MM-DD HH:mm:ss';
/** 默认最近 7 天（含今天） */
const defaultRange = (): [Dayjs, Dayjs] => [
  dayjs().subtract(6, 'day').startOf('day'),
  dayjs().endOf('day'),
];

interface Filters {
  operatorName?: string;
  ip?: string;
  result?: 0 | 1;
  range: [Dayjs, Dayjs] | null;
}

const LoginLogPage: React.FC = () => {
  const pager = usePagination(20);
  /** 搜索条件：登录结果切换后立即查询，其余点「查询」才生效 */
  const [filters, setFilters] = useState<Filters>(() => ({
    range: defaultRange(),
  }));
  const [draft, setDraft] = useState<Filters>(filters);
  // 首次查询返回前没有总数，不先显示「共 0 条」（UI-139 C7，同操作日志）
  const [total, setTotal] = useState<number>();
  const search = () =>
    setFilters({
      ...draft,
      operatorName: draft.operatorName?.trim() || undefined,
      ip: draft.ip?.trim() || undefined,
      result: filters.result,
    });
  const { palette: p } = useAppTheme();
  const actionRef = useRef<ActionType>(undefined);
  const { message } = App.useApp();
  const confirmDanger = useConfirmDanger();
  const access = useAccess();

  const canForceLogout = !!(access as Record<string, unknown>)[
    'system:log:login:forceLogout'
  ];

  const [rangeWarning, setRangeWarning] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [lastParams, setLastParams] = useState<Record<string, any>>({});

  const [selectedRowKeys, setSelectedRowKeys] = useState<React.Key[]>([]);
  const [selectedRows, setSelectedRows] = useState<LoginLogItem[]>([]);

  const handleExport = async () => {
    setExporting(true);
    try {
      const result = await exportLoginLogs(lastParams);
      if (!result.ok) {
        message.error(result.message);
      }
    } finally {
      setExporting(false);
    }
  };

  /** 强制下线：工具栏批量（勾选的行）与行内单条共用 */
  const handleForceLogout = (rows: LoginLogItem[] = selectedRows) => {
    const count = rows.length;
    // 行内单条用单数措辞（UI-139 C9 复审）
    const batch = rows === selectedRows;
    confirmDanger({
      title: batch ? (
        `强制下线选中的 ${count} 个会话？`
      ) : (
        // 和列表一样显示姓名，不露账号
        <>
          强制下线「
          <UserName value={rows[0]?.operatorName} />
          」的这个会话？
        </>
      ),
      content: batch
        ? '这些会话会立即退出登录，用户需要重新登录才能继续使用。'
        : '这个会话会立即退出登录，用户需要重新登录才能继续使用。',
      okText: '强制下线',
      // 按钮转圈由确认框按 onOk 的 Promise 自动处理
      onOk: async () => {
        try {
          const sessionIds = rows
            .map((r) => r.sessionId)
            .filter((id): id is number => id != null);
          const result = await forceLogout(sessionIds);
          if (result.failCount === 0) {
            message.success(
              batch ? `已强制下线 ${result.successCount} 个会话` : '已强制下线',
            );
          } else if (result.successCount > 0) {
            // 后端按会话逐条计数（同一用户可能选了多行），所以写「个会话」不写「名用户」；
            // 失败的原因同下：重试也下线不了，不写「请重试」
            message.warning(
              `已强制下线 ${result.successCount} 个会话；另有 ${result.failCount} 个没能下线：会话已结束，或不属于本公司账号`,
            );
          } else {
            // 后端按会话已结束（已退出或过期）、不属于本公司账号两种情况记失败（LogServiceImpl.forceLogout）
            const reason = '会话已结束，或不属于本公司账号';
            message.error(
              batch
                ? `所选 ${result.failCount} 个会话都没能下线：${reason}`
                : `没能下线：${reason}`,
            );
          }
          setSelectedRowKeys([]);
          setSelectedRows([]);
          actionRef.current?.reload();
        } catch {
          // 请求层已按后端原因提示，这里不再叠一条「xx失败」（UI-139 C6）
        }
      },
    });
  };

  const columns: ProColumns<LoginLogItem>[] = [
    {
      // 日志里记的是登录账号：和操作日志一样显示姓名（UI-139 第 5 批），查不到姓名时显示账号
      title: '用户',
      dataIndex: 'operatorName',
      width: 150,
      search: false,
      render: (_, r) => ellipsisRender(<UserName value={r.operatorName} />),
    },
    {
      title: '登录结果',
      dataIndex: 'result',
      // 失败时在标签后写原因（密码错误、账号已锁定等），排查异常登录不用再去别处查
      width: 136,
      search: false,
      render: (_, r) => (
        <span style={{ whiteSpace: 'nowrap' }}>
          <Pill tone={r.result === 1 ? 'green' : 'red'}>
            {r.result === 1 ? '成功' : '失败'}
          </Pill>
          {r.result !== 1 && r.failReason && (
            <span style={{ color: p.sub, fontSize: 12, marginLeft: 6 }}>
              {r.failReason}
            </span>
          )}
          {r.online && (
            <span style={{ color: p.link, fontSize: 12, marginLeft: 4 }}>
              ● 在线
            </span>
          )}
        </span>
      ),
    },
    {
      title: '登录IP',
      dataIndex: 'ip',
      width: 124,
      search: false,
      render: ellipsisRender,
    },
    {
      title: '登录地点',
      dataIndex: 'location',
      // 后端目前一律记「未知」（LogServiceImpl），96 放得下；省出位置给操作列，1366 宽不横向滚动
      width: 96,
      ellipsis: true,
      search: false,
      render: (_, r) => (
        <span style={{ color: r.location === '未知' ? p.mute : undefined }}>
          {r.location}
        </span>
      ),
    },
    {
      title: '浏览器',
      dataIndex: 'browser',
      width: 130,
      ellipsis: true,
      search: false,
    },
    {
      title: '操作系统',
      dataIndex: 'os',
      width: 120,
      search: false,
      render: ellipsisRender,
    },
    {
      title: '登录时间',
      dataIndex: 'operateTime',
      width: 186,
      search: false,
      valueType: 'dateTime',
    },
    {
      // 在线的会话行内直接「强制下线」，不用先勾选才在工具栏出现按钮（UI-139 C9）；
      // 不在线的行不适用、留空位；没有权限时整列不显示
      title: '操作',
      key: 'actions',
      fixed: 'right',
      width: rowActionsWidth(1),
      search: false,
      ...actionsColumnHidden(canForceLogout),
      render: (_, r) => (
        <RowActions
          inline={[
            r.checkable && {
              key: 'forceLogout',
              label: '强制下线',
              icon: <LogOut size={18} />,
              onClick: () => handleForceLogout([r]),
            },
          ]}
        />
      ),
    },
  ];

  return (
    <>
      {rangeWarning && (
        <Alert
          type="warning"
          showIcon
          closable
          title="查询范围较大（＞90天），可能影响响应速度"
          style={{ marginBottom: 16 }}
        />
      )}
      <PageHeader />
      <FilterCard
        onSearch={search}
        onReset={() => {
          const d = { range: defaultRange() };
          setDraft(d);
          setFilters(d);
        }}
        moreCount={filters.ip ? 1 : 0}
        more={
          <FilterField label="IP 地址" help="支持网段，如 192.168">
            <Input
              allowClear
              aria-label="IP 地址"
              maxLength={64}
              value={draft.ip}
              onChange={(e) => setDraft({ ...draft, ip: e.target.value })}
              onPressEnter={search}
            />
          </FilterField>
        }
      >
        <FilterField label="用户" span={2}>
          <Input
            allowClear
            prefix={<Search size={16} />}
            placeholder="姓名或账号"
            aria-label="用户"
            maxLength={50}
            value={draft.operatorName}
            onChange={(e) =>
              setDraft({ ...draft, operatorName: e.target.value })
            }
            onPressEnter={search}
          />
        </FilterField>
        <FilterField label="登录结果">
          <Select<0 | 1>
            allowClear
            placeholder="全部"
            aria-label="登录结果"
            value={filters.result}
            // 和状态一样，切换后立即查询
            onChange={(v) => {
              setFilters({ ...filters, result: v });
              setDraft({ ...draft, result: v });
            }}
            options={[
              { value: 1, label: '成功' },
              { value: 0, label: '失败' },
            ]}
          />
        </FilterField>
        <FilterField label="登录时间" span={2}>
          <DatePicker.RangePicker
            showTime={{ format: 'HH:mm:ss' }}
            format={DATE_TIME_FMT}
            style={{ width: '100%' }}
            aria-label="登录时间"
            value={draft.range}
            onChange={(v) =>
              setDraft({
                ...draft,
                range: v?.[0] && v[1] ? [v[0], v[1]] : null,
              })
            }
          />
        </FilterField>
      </FilterCard>
      <MainCard
        // 结果数交给 MainCard（UI-139 C15）；勾选后换成已选
        count={selectedRowKeys.length > 0 ? undefined : total}
        left={
          selectedRowKeys.length > 0 && (
            <SelectionCount
              count={selectedRowKeys.length}
              onClear={() => setSelectedRowKeys([])}
            />
          )
        }
        right={
          <>
            {/* 批量操作随勾选出现 */}
            {canForceLogout && selectedRowKeys.length > 0 && (
              <Button
                danger
                icon={<LogOut size="1em" />}
                onClick={() => handleForceLogout()}
              >
                强制下线
              </Button>
            )}
            <Button
              type="text"
              icon={<Download size="1em" />}
              style={{ color: p.link }}
              loading={exporting}
              onClick={handleExport}
            >
              导出 Excel
            </Button>
          </>
        }
      >
        <ProTable<LoginLogItem>
          scroll={{ x: tableScrollX(columns) }}
          actionRef={actionRef}
          rowKey="id"
          columns={columns}
          params={filters}
          search={false}
          toolBarRender={false}
          pagination={{ ...pager, pageSizeOptions: [20, 50, 100] }}
          locale={{ emptyText: tableEmpty('暂无登录日志数据') }}
          options={false}
          // 已选数由操作行的 SelectionCount 写，不再出现 ProTable 自带的第二条选择栏（UI-139 第 6 批 C9）
          tableAlertRender={false}
          rowSelection={
            canForceLogout
              ? {
                  selectedRowKeys,
                  onChange: (keys, rows) => {
                    setSelectedRowKeys(keys);
                    setSelectedRows(rows);
                  },
                  ...selectionLabels(
                    (r: LoginLogItem) => `${r.operatorName} ${r.operateTime}`,
                    (r: LoginLogItem) => ({ disabled: !r.checkable }),
                  ),
                }
              : undefined
          }
          request={async (params) => {
            setSelectedRowKeys([]);
            setSelectedRows([]);

            const [start, end] = filters.range ?? [];
            setRangeWarning(!!start && !!end && end.diff(start, 'day') > 90);

            const queryParams = {
              operatorName: filters.operatorName,
              ip: filters.ip,
              result: filters.result,
              startTime: start?.format(DATE_TIME_FMT),
              endTime: end?.format(DATE_TIME_FMT),
            };
            setLastParams(queryParams);

            const res = await getLoginLogList({
              current: params.current,
              pageSize: params.pageSize,
              ...queryParams,
            });
            setTotal(res.total ?? 0);
            return res;
          }}
        />
      </MainCard>
    </>
  );
};

export default LoginLogPage;
