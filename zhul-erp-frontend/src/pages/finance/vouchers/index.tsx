import { history, Link, useAccess } from '@umijs/max';
import type { TableColumnsType } from 'antd';
import { App, Button, Space, Table } from 'antd';
import { FilePlus, Settings } from 'lucide-react';
import React, { useCallback, useEffect, useState } from 'react';
import { listEmpty } from '@/components/EmptyState';
import { MainCard, PageHeader } from '@/components/ListLayout';
import { useOnReactivate } from '@/components/PageTabs/hooks';
import { Pill } from '@/pages/inquiry/shared/components';
import { ErrorHint } from '@/pages/product/components/EmptyHint';
import { readBizError } from '@/pages/warehouse/service';
import { useAppTheme } from '@/theme/AppTheme';
import { formatAmount, formatDateTime } from '@/utils/format';
import { usePagination } from '@/utils/pageSize';
import { tableScrollX } from '@/utils/tableScroll';
import {
  AccountDrawer,
  ExportPill,
  ReconPill,
  useVoucherExport,
} from './parts';
import { type VoucherMonth, voucherApi, voucherPath } from './service';

/** 财务管理 → 业务凭证（spec finance/business-voucher，原型 V1、V11）：未结账月份的预览，已结账月份的凭证、核对与导出 */
const VouchersPage: React.FC = () => {
  const { palette } = useAppTheme();
  const { message } = App.useApp();
  const access = useAccess() as Record<string, boolean>;
  const [rows, setRows] = useState<VoucherMonth[]>([]);
  const pager = usePagination(20, '', rows.length);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string>();
  const [generating, setGenerating] = useState<string>();
  const [accountsOpen, setAccountsOpen] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(undefined);
    try {
      setRows(await voucherApi.months());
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

  const canExport = !!access['finance:voucher:export'];
  const { exportMonth, exporting } = useVoucherExport(
    () => setAccountsOpen(true),
    load,
  );

  /** cash：上线前结账、已有库存类凭证的月份，只补生成收付款凭证 */
  const generate = async (month: string, cash = false) => {
    setGenerating(month);
    try {
      const d = await (cash
        ? voucherApi.generateCash(month)
        : voucherApi.generate(month));
      const n = cash
        ? d.vouchers.filter((v) => v.category >= 5).length
        : d.vouchers.length;
      message.success(`${month} 已生成 ${n} 张${cash ? '收付款' : ''}凭证`);
      load();
    } catch (e) {
      message.error(readBizError(e).message);
    } finally {
      setGenerating(undefined);
    }
  };

  const dash = <span style={{ color: palette.mute }}>—</span>;
  const columns: TableColumnsType<VoucherMonth> = [
    {
      title: '月份',
      dataIndex: 'month',
      width: 150,
      fixed: 'left',
      render: (v: string, r) =>
        r.generated || r.preview ? (
          <Space size={6}>
            <Link to={voucherPath(v)}>
              <b>{v}</b>
            </Link>
            {r.preview && <Pill tone="gray">未结账</Pill>}
          </Space>
        ) : (
          <b>{v}</b>
        ),
    },
    {
      title: '凭证',
      dataIndex: 'voucherCount',
      width: 80,
      align: 'right',
      render: (v: number, r) =>
        r.preview ? (
          r.previewError ? (
            dash
          ) : (
            `${v} 张`
          )
        ) : r.generated ? (
          `${v} 张`
        ) : (
          <span style={{ color: palette.mute }}>还没有凭证</span>
        ),
    },
    {
      title: '借方合计',
      dataIndex: 'debitTotal',
      width: 150,
      align: 'right',
      render: (v: number, r) =>
        r.generated || (r.preview && !r.previewError)
          ? formatAmount(v, r.currencyCode)
          : dash,
    },
    {
      title: '库存核对',
      dataIndex: 'reconDiff',
      width: 110,
      render: (v: number, r) => (r.generated ? <ReconPill diff={v} /> : dash),
    },
    {
      title: '收付款核对',
      dataIndex: 'cashReconDiff',
      width: 120,
      render: (v: number, r) =>
        !r.generated ? (
          dash
        ) : r.cashGenerated ? (
          <ReconPill diff={v} />
        ) : (
          <Pill tone="gray">未生成</Pill>
        ),
    },
    // lint-ui-ignore num-align: 格子里是状态标签，不是数字
    {
      // 已结账月份为导出状态，未结账月份为结账前要处理的问题数
      title: '状态',
      dataIndex: 'exportedVoucherCount',
      width: 110,
      render: (v: number | undefined, r) =>
        r.preview ? (
          r.previewError ? (
            <Pill tone="red" title={r.previewError}>
              预览失败
            </Pill>
          ) : r.issueCount ? (
            <Pill tone="orange">{r.issueCount} 个问题</Pill>
          ) : (
            <Pill tone="green">没有问题</Pill>
          )
        ) : r.generated && r.exportableVoucherCount ? (
          <ExportPill exportable={r.exportableVoucherCount} exported={v} />
        ) : (
          dash
        ),
    },
    {
      title: '导出人',
      dataIndex: 'exportedByName',
      width: 110,
      render: (v?: string) => v || dash,
    },
    {
      title: '导出时间',
      dataIndex: 'exportedAt',
      width: 130,
      render: (v?: string) => (v ? formatDateTime(v).slice(0, 16) : dash),
    },
    // 操作列只放真正的动作（生成、生成收付款凭证、导出）；「预览」「查看」与可点的月份重复，去掉（用户决定 4，UI-139 第 7 批 C9）。
    // 没有导出权限时整列不显示
    ...(canExport
      ? [
          {
            // lint-ui-ignore row-actions: 生成凭证、导出要显示进度，保留按钮
            title: '操作',
            key: 'op',
            // 「生成收付款凭证」只在上线前结账的月份出现，有这种月份时才加宽
            width: rows.some((r) => r.generated && !r.cashGenerated)
              ? 200
              : 120,
            fixed: 'right' as const,
            render: (_: unknown, r: VoucherMonth) =>
              r.preview ? null : !r.generated ? (
                <Button
                  type="link"
                  size="small"
                  icon={<FilePlus size="1em" />}
                  loading={generating === r.month}
                  onClick={() => generate(r.month)}
                >
                  生成凭证
                </Button>
              ) : (
                <Space size={4}>
                  {!r.cashGenerated && (
                    <Button
                      type="link"
                      size="small"
                      loading={generating === r.month}
                      onClick={() => generate(r.month, true)}
                    >
                      生成收付款凭证
                    </Button>
                  )}
                  {!!r.exportableVoucherCount && (
                    <Button
                      type="link"
                      size="small"
                      loading={exporting === r.month}
                      onClick={() =>
                        exportMonth(r.month, (r.exportCount ?? 0) > 0)
                      }
                    >
                      导出
                    </Button>
                  )}
                </Space>
              ),
          },
        ]
      : []),
  ];

  return (
    <div>
      <PageHeader
        extra={
          <Button
            type="text"
            icon={<Settings size="1em" />}
            style={{ color: palette.link }}
            onClick={() => setAccountsOpen(true)}
          >
            科目设置
          </Button>
        }
      />
      {error ? (
        <ErrorHint message={error} onRetry={load} />
      ) : (
        <MainCard count={rows.length} unit="个月" loading={loading}>
          <Table<VoucherMonth>
            rowKey="month"
            loading={loading}
            columns={columns}
            dataSource={rows}
            scroll={{ x: tableScrollX(columns) }}
            locale={{
              // 首次为空给去结账的入口，不让人自己到菜单里找（UI-139 C5）
              emptyText: listEmpty({
                loading,
                empty: {
                  title: '还没有已结账的月份',
                  description: '库存月结结账后自动生成凭证',
                  action: access.financePeriods && (
                    <Button onClick={() => history.push('/finance/periods')}>
                      去库存月结
                    </Button>
                  ),
                },
              }),
            }}
            pagination={pager}
          />
        </MainCard>
      )}
      <AccountDrawer
        open={accountsOpen}
        canEdit={!!access['finance:voucher:account']}
        onClose={() => setAccountsOpen(false)}
        onSaved={() => {
          setAccountsOpen(false);
          load();
        }}
      />
    </div>
  );
};

export default VouchersPage;
