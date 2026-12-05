import { useAccess } from '@umijs/max';
import type { TableColumnsType } from 'antd';
import { Alert, App, InputNumber, Modal, Skeleton, Table } from 'antd';
import { ArrowRight, History, Pencil, TriangleAlert } from 'lucide-react';
import React, { useCallback, useEffect, useState } from 'react';
import { Callout } from '@/components/Callout';
import { CellAlert } from '@/components/CellAlert';
import EllipsisText from '@/components/EllipsisText';
import { ErrorState, tableEmpty } from '@/components/EmptyState';
import FieldLabel from '@/components/FieldLabel';
import { PageHeader } from '@/components/ListLayout';
import { RowActions, rowActionsWidth } from '@/components/RowActions';
import { readBizError } from '@/pages/crm/opportunity/service';
import { Card, Pill, useWide } from '@/pages/inquiry/shared/components';
import { ErrorHint } from '@/pages/product/components/EmptyHint';
import { useAppTheme } from '@/theme/AppTheme';
import { CURRENT_ROW } from '@/theme/selection';
import { formatDateTime, formatRate } from '@/utils/format';
import { liveRequests } from '@/utils/liveRequests';
import { tableScrollX } from '@/utils/tableScroll';
import {
  type ExchangeRate,
  type ExchangeRateLog,
  exchangeRateApi,
} from './service';

const fmt = formatRate;
const num: React.CSSProperties = { fontVariantNumeric: 'tabular-nums' };

/** 新汇率比上一次偏离超过这个百分比时再确认一次（2026-12-05 用户决定 14，UI-139 第 6 批） */
export const RATE_DEVIATION_LIMIT = 20;

/**
 * 反向换算：1 人民币 = 多少外币（只用于显示防错，保留 6 位、四舍五入，不入库）。
 * 汇率填反（把 7.15 填成 0.139860）时，这一行会一眼看出不对
 */
export const inverseRate = (rate?: number | null) =>
  rate != null && rate > 0 ? 1 / rate : undefined;

/** 新值相对上一次的偏离百分比（正为高、负为低）；没有上一次时为空 */
export const rateDeviation = (next?: number | null, prev?: number | null) =>
  next != null && prev != null && prev > 0
    ? ((next - prev) / prev) * 100
    : undefined;

const ExchangeRatePage: React.FC = () => {
  const { message } = App.useApp();
  const { palette } = useAppTheme();
  const wide = useWide();
  const access = useAccess() as Record<string, boolean>;
  const canEdit = !!access['system:exchange-rate:edit'];
  const [rows, setRows] = useState<ExchangeRate[]>();
  const [error, setError] = useState<string>();
  const [logCurrency, setLogCurrency] = useState<string>();
  const [logs, setLogs] = useState<ExchangeRateLog[]>();
  const [editing, setEditing] = useState<ExchangeRate>();
  const [value, setValue] = useState<number | null>(null);
  const [inputError, setInputError] = useState<string>();
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setError(undefined);
    try {
      const list = await exchangeRateApi.list();
      setRows(list);
      setLogCurrency(
        (c) =>
          c ??
          list.find((r) => r.rate != null)?.currencyCode ??
          list[0]?.currencyCode,
      );
    } catch (e) {
      setError(readBizError(e).message);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  /** 变更记录取失败：卡片里写原因加重试，不说成「还没有变更记录」；快速切币种只认最后一次（UI-139 第 6 批 C6） */
  const [logsError, setLogsError] = useState<string>();
  const [logsRetry, setLogsRetry] = useState(0);
  useEffect(() => {
    if (!logCurrency) return undefined;
    const { live, cancel } = liveRequests();
    setLogs(undefined);
    setLogsError(undefined);
    live(exchangeRateApi.logs(logCurrency))
      .then(setLogs)
      .catch((e) => setLogsError(readBizError(e).message));
    return cancel;
    // logsRetry 只用来触发重新取数
  }, [logCurrency, logsRetry]);

  const openEdit = (r: ExchangeRate) => {
    setEditing(r);
    setValue(r.rate ?? null);
    setInputError(undefined);
    setConfirming(false);
  };

  const validate = () => {
    if (value == null || value <= 0) {
      setInputError('汇率需要大于 0');
      return false;
    }
    if (editing?.rate != null && Number(editing.rate) === value) {
      setInputError('汇率没有变化');
      return false;
    }
    return true;
  };

  const deviation = rateDeviation(value, editing?.rate);
  const far = deviation != null && Math.abs(deviation) > RATE_DEVIATION_LIMIT;

  const submit = async () => {
    if (!editing || value == null) return;
    setBusy(true);
    try {
      await exchangeRateApi.save(editing.currencyCode, value);
      message.success(`${editing.currencyCode} 汇率已更新为 ${fmt(value)}`);
      setEditing(undefined);
      setLogCurrency(editing.currencyCode);
      await load();
      setLogs(await exchangeRateApi.logs(editing.currencyCode));
    } catch (e) {
      setInputError(readBizError(e).message);
      setConfirming(false);
    } finally {
      setBusy(false);
    }
  };
  const rateColumns: TableColumnsType<ExchangeRate> = [
    {
      title: '币种',
      dataIndex: 'currencyCode',
      width: 90,
      render: (v: string) => <b>{v}</b>,
    },
    {
      title: '1 外币 = 人民币',
      dataIndex: 'rate',
      width: 140,
      // 汇率是数字列：右对齐、表格正文字号（UI-117）；未设置是要处理的状态，用标签
      align: 'right',
      render: (v?: number) =>
        v == null ? (
          <Pill tone="orange">未设置</Pill>
        ) : (
          <b style={num}>{fmt(v)}</b>
        ),
    },
    {
      title: '来源',
      dataIndex: 'sourceName',
      width: 100,
      render: (v?: string) => v ?? '—',
    },
    {
      title: '更新',
      width: 150,
      key: 'updated',
      render: (_, r) =>
        r.rate == null ? (
          <CellAlert>{r.currencyCode} 客户暂时不能新建报价单</CellAlert>
        ) : (
          <div>
            <EllipsisText text={r.updatedByName ?? '—'} />
            <div style={{ ...num, fontSize: 12, color: palette.mute }}>
              {formatDateTime(r.rateTime).slice(0, 16)}
            </div>
          </div>
        ),
    },
    {
      title: '操作',
      fixed: 'right',
      key: 'actions',
      width: rowActionsWidth(2),
      render: (_, r) => (
        <RowActions
          inline={[
            canEdit && {
              key: 'edit',
              label: r.rate == null ? '设置' : '修改',
              icon: <Pencil size={18} />,
              onClick: () => openEdit(r),
            },
            r.rate != null && {
              key: 'log',
              label: '变更记录',
              icon: <History size={18} />,
              onClick: () => setLogCurrency(r.currencyCode),
            },
          ]}
        />
      ),
    },
  ];

  if (error) return <ErrorHint page message={error} onRetry={load} />;

  return (
    <div>
      <PageHeader help="全公司统一使用这里的汇率；报价单新建时取当前汇率并保存快照，单据上不能修改" />
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: wide
            ? 'minmax(0, 2fr) minmax(320px, 1fr)'
            : 'minmax(0, 1fr)',
          gap: 16,
          alignItems: 'start',
        }}
      >
        <div>
          <Card style={{ padding: 0, overflow: 'hidden' }}>
            {!rows ? (
              <Skeleton active style={{ padding: 24 }} />
            ) : (
              <Table<ExchangeRate>
                scroll={{ x: tableScrollX(rateColumns) }}
                rowKey="currencyCode"
                pagination={false}
                dataSource={rows}
                locale={{ emptyText: tableEmpty('还没有汇率') }}
                // 右侧变更记录正在显示的币种
                rowClassName={(r) =>
                  r.currencyCode === logCurrency ? CURRENT_ROW : ''
                }
                columns={rateColumns}
              />
            )}
          </Card>
          <Callout onPage style={{ marginTop: 12 }}>
            汇率调整后：已发送的报价单不变；打开草稿报价单时会提示「系统汇率已更新」，业务员可一键按新汇率重算。
          </Callout>
        </div>

        <Card title={`变更记录 · ${logCurrency ?? ''}`}>
          {logsError ? (
            <ErrorState
              compact
              message={logsError}
              onRetry={() => setLogsRetry((n) => n + 1)}
            />
          ) : !logs ? (
            <Skeleton active />
          ) : logs.length === 0 ? (
            <div style={{ color: palette.mute }}>还没有变更记录</div>
          ) : (
            <div style={{ display: 'grid', gap: 8 }}>
              {logs.map((l) => (
                <div
                  key={l.operatedAt + String(l.newRate)}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 10,
                    padding: '10px 12px',
                    borderRadius: 10,
                    background: palette.inset,
                    fontSize: 13,
                  }}
                >
                  <span
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: 10,
                      flexShrink: 0,
                      whiteSpace: 'nowrap',
                    }}
                  >
                    <span style={{ ...num, color: palette.mute }}>
                      {l.oldRate == null ? '—' : fmt(l.oldRate)}
                    </span>
                    <ArrowRight
                      size="1em"
                      style={{ color: palette.mute, fontSize: 11 }}
                    />
                    <b style={{ ...num, color: palette.ink }}>
                      {fmt(l.newRate)}
                    </b>
                  </span>
                  <span
                    style={{
                      marginLeft: 'auto',
                      minWidth: 0,
                      textAlign: 'right',
                    }}
                  >
                    <EllipsisText
                      text={l.operatorName ?? '—'}
                      style={{ color: palette.sub }}
                    />
                    <span
                      style={{
                        ...num,
                        display: 'block',
                        color: palette.mute,
                        fontSize: 12,
                        whiteSpace: 'nowrap',
                      }}
                    >
                      {formatDateTime(l.operatedAt).slice(0, 16)}
                    </span>
                  </span>
                </div>
              ))}
            </div>
          )}
        </Card>
      </div>

      <Modal
        open={!!editing && !confirming}
        title={`${editing?.rate == null ? '设置' : '修改'} ${editing?.currencyCode ?? ''} 汇率`}
        okText={editing?.rate == null ? '保存' : '下一步'}
        onCancel={() => setEditing(undefined)}
        onOk={() => {
          if (!validate()) return;
          if (editing?.rate == null) submit();
          else setConfirming(true);
        }}
        confirmLoading={busy}
        width={460}
      >
        <FieldLabel required>1 {editing?.currencyCode} = 人民币</FieldLabel>
        <InputNumber
          autoFocus
          style={{ width: '100%' }}
          min={0}
          precision={6}
          step={0.0001}
          value={value}
          status={inputError ? 'error' : undefined}
          onChange={(v) => {
            setValue(v);
            setInputError(undefined);
          }}
          aria-label="汇率"
        />
        {inputError ? (
          <div style={{ color: palette.redInk, marginTop: 6, fontSize: 13 }}>
            {inputError}
          </div>
        ) : (
          // 反向换算与偏离随输入实时显示（用户决定 14）：填反、多打一位时一眼看得出
          <div
            style={{
              ...num,
              display: 'grid',
              gap: 4,
              marginTop: 6,
              fontSize: 12,
              color: palette.mute,
            }}
          >
            <span>
              {inverseRate(value) != null
                ? `反向：1 人民币 = ${fmt(inverseRate(value))} ${editing?.currencyCode ?? ''}`
                : '保留 6 位小数'}
            </span>
            {deviation != null &&
              Math.abs(deviation) >= 0.005 &&
              (far ? (
                <CellAlert>
                  比当前 {fmt(editing?.rate)} {deviation > 0 ? '高' : '低'}{' '}
                  {Math.abs(deviation).toFixed(2)}%，请核对
                </CellAlert>
              ) : (
                <span>
                  比当前 {fmt(editing?.rate)} {deviation > 0 ? '高' : '低'}{' '}
                  {Math.abs(deviation).toFixed(2)}%
                </span>
              ))}
          </div>
        )}
      </Modal>

      <Modal
        open={!!editing && confirming}
        title={
          <span>
            <TriangleAlert
              size="1em"
              style={{ color: palette.orange, marginRight: 8 }}
            />
            修改 {editing?.currencyCode} 汇率？
          </span>
        }
        okText={far ? '仍要修改' : '修改'}
        onCancel={() => setConfirming(false)}
        onOk={submit}
        confirmLoading={busy}
        width={460}
      >
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 32,
            margin: '8px 0 16px',
          }}
        >
          <div>
            <div style={{ fontSize: 12, color: palette.mute }}>原汇率</div>
            <div
              style={{
                ...num,
                fontSize: 20,
                fontWeight: 600,
                color: palette.sub,
              }}
            >
              {fmt(editing?.rate)}
            </div>
          </div>
          <ArrowRight size="1em" style={{ color: palette.mute }} />
          <div>
            <div style={{ fontSize: 12, color: palette.mute }}>新汇率</div>
            <div
              style={{
                ...num,
                fontSize: 20,
                fontWeight: 600,
                color: palette.ink,
              }}
            >
              {fmt(value)}
            </div>
          </div>
        </div>
        {far && deviation != null && (
          <Alert
            type="warning"
            showIcon
            style={{ marginBottom: 12 }}
            title={`新汇率比原汇率${deviation > 0 ? '高' : '低'} ${Math.abs(deviation).toFixed(2)}%，超过 ${RATE_DEVIATION_LIMIT}%`}
            description={`请确认没有输错：反向是 1 人民币 = ${fmt(inverseRate(value))} ${editing?.currencyCode ?? ''}`}
          />
        )}
        <div style={{ color: palette.sub }}>
          之后新建的 {editing?.currencyCode} 报价单使用 {fmt(value)}
          ；已发送的报价单不变；草稿会提示按新汇率重算。本次修改记入变更记录。
        </div>
      </Modal>
    </div>
  );
};

export default ExchangeRatePage;
