import { useAccess } from '@umijs/max';
import type { TableColumnsType } from 'antd';
import {
  App,
  Button,
  DatePicker,
  Drawer,
  InputNumber,
  Skeleton,
  Table,
} from 'antd';
import dayjs from 'dayjs';
import { Download, Images, Sheet, TriangleAlert } from 'lucide-react';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useTabDirty } from '@/components/PageTabs/hooks';
import { ErrorHint } from '@/pages/product/components/EmptyHint';
import { useAppTheme } from '@/theme/AppTheme';
import { readBizError } from '../service';
import PhotoPicker from './PhotoPicker';
import { ExportHistory, SectionTitle, SummaryStrip, Thumbs } from './parts';
import { type ArrivalDetail, type ArrivalLine, deliveryApi } from './service';
import { type DocFormat, useDocExport } from './useDocExport';

type Edit = { bufferDays: number; manualDate?: string; manual?: boolean };

const fmt = (d?: string) => (d ? d.slice(0, 10) : '');

/** 给客户的日期：手填优先；否则推算日期 + 风险天数；推算不出或已超时为空（清单写 TBC） */
export const customerDateOf = (l: ArrivalLine, e?: Edit) => {
  const manual = e ? e.manualDate : l.manualDate;
  if (manual) return manual;
  if (!l.baseDate || l.late) return undefined;
  const days = e ? e.bufferDays : l.bufferDays;
  return dayjs(l.baseDate).add(days, 'day').format('YYYY-MM-DD');
};

/** 到货清单抽屉（spec「到货清单」「预计到货日期与风险天数」「导出客户清单」） */
const ArrivalDrawer: React.FC<{
  soId?: number;
  onClose: () => void;
  onExported: () => void;
}> = ({ soId, onClose, onExported }) => {
  const { palette } = useAppTheme();
  const { modal } = App.useApp();
  const access = useAccess() as Record<string, boolean>;
  const canExport = !!access['sales:delivery:export'];
  const [d, setD] = useState<ArrivalDetail>();
  const [error, setError] = useState('');
  const [edits, setEdits] = useState<Record<number, Edit>>({});
  /** 正在选照片的型号 */
  const [picking, setPicking] = useState<ArrivalLine>();

  const load = useCallback(async () => {
    if (!soId) return;
    setError('');
    try {
      setD(await deliveryApi.arrival(soId));
    } catch (e) {
      setError(readBizError(e).message);
    }
  }, [soId]);
  useEffect(() => {
    setD(undefined);
    setEdits({});
    load();
  }, [load]);
  const exporter = useDocExport({
    records: d?.exports,
    reload: load,
    onFinished: onExported,
  });

  const dirty = Object.keys(edits).length > 0;
  // 改了风险天数还没导出：关页面标签时也提醒
  useTabDirty(dirty);
  const close = () => {
    // 提交的一瞬间不关；提交后在后台生成，可以关
    if (exporter.submitting) return;
    if (!dirty) {
      onClose();
      return;
    }
    modal.confirm({
      title: '风险天数还没保存',
      content:
        '改过的风险天数、手填日期在导出时保存。现在关闭，这次的修改不会保留。',
      okText: '继续编辑',
      cancelText: '仍要关闭',
      onCancel: onClose,
    });
  };

  const pending = useMemo(
    () => (d?.lines ?? []).filter((l) => l.pending > 0),
    [d],
  );
  const arrived = useMemo(
    () => (d?.lines ?? []).filter((l) => l.pending === 0),
    [d],
  );
  const edit = (l: ArrivalLine, patch: Partial<Edit>) =>
    setEdits((m) => ({
      ...m,
      [l.soItemId]: {
        bufferDays: m[l.soItemId]?.bufferDays ?? l.bufferDays,
        manualDate: m[l.soItemId]?.manualDate ?? l.manualDate,
        manual: m[l.soItemId]?.manual,
        ...patch,
      },
    }));
  const tbc = pending.filter((l) => !customerDateOf(l, edits[l.soItemId]));

  const doExport = async (want: DocFormat) => {
    if (!d) return;
    const ok = await exporter.run(want, () =>
      deliveryApi.exportArrival(
        d.soId,
        pending.map((l) => {
          const e = edits[l.soItemId];
          return {
            soItemId: l.soItemId,
            bufferDays: e ? e.bufferDays : l.bufferDays,
            manualDate: e ? e.manualDate : l.manualDate,
          };
        }),
      ),
    );
    // 风险天数在提交时已保存
    if (ok) setEdits({});
  };

  const modelCell = (l: ArrivalLine) => (
    <div style={{ minWidth: 0 }}>
      <div style={{ fontWeight: 600, color: palette.ink }}>{l.model}</div>
      <div style={{ fontSize: 12, color: palette.mute }}>
        {[l.brand, l.category, l.customerModel && `客户型号 ${l.customerModel}`]
          .filter(Boolean)
          .join(' · ')}
      </div>
    </div>
  );
  const qty = (v: number, faint?: boolean) => (
    <span className="num" style={{ color: faint ? palette.mute : undefined }}>
      {v}
    </span>
  );

  const pendingColumns: TableColumnsType<ArrivalLine> = [
    { title: '型号 · 品牌', key: 'model', render: (_, l) => modelCell(l) },
    {
      title: '订购',
      dataIndex: 'quantity',
      align: 'right',
      width: 64,
      render: (v) => qty(v),
    },
    {
      title: '已到',
      dataIndex: 'arrived',
      align: 'right',
      width: 64,
      render: (v) => qty(v, !v),
    },
    {
      title: '未到',
      dataIndex: 'pending',
      align: 'right',
      width: 64,
      render: (v) => <b className="num">{v}</b>,
    },
    {
      title: '照片',
      key: 'photos',
      width: 96,
      render: (_, l) => photoCell(l, 32),
    },
    {
      title: '推算日期',
      key: 'base',
      width: 200,
      render: (_, l) => (
        <div>
          <div
            className="num"
            style={{ color: l.late ? palette.redInk : palette.ink }}
          >
            {l.late ? '已超时' : fmt(l.baseDate) || '推算不出'}
          </div>
          <div style={{ fontSize: 12, color: palette.mute }}>{l.basis}</div>
        </div>
      ),
    },
    {
      title: '风险天数',
      key: 'buffer',
      width: 104,
      render: (_, l) => {
        const e = edits[l.soItemId];
        return (
          <InputNumber<number>
            aria-label={`${l.model} 风险天数`}
            min={0}
            max={90}
            precision={0}
            style={{ width: 84 }}
            suffix="天"
            disabled={!canExport || !l.baseDate || l.late}
            value={e ? e.bufferDays : l.bufferDays}
            onChange={(v) => edit(l, { bufferDays: v ?? 0 })}
          />
        );
      },
    },
    {
      title: '给客户的日期',
      key: 'customer',
      width: 160,
      render: (_, l) => {
        const e = edits[l.soItemId];
        const manual = e ? e.manualDate : l.manualDate;
        const showPicker = !!manual || e?.manual || !l.baseDate || l.late;
        const date = customerDateOf(l, e);
        if (showPicker) {
          return (
            <div style={{ display: 'grid', gap: 2, justifyItems: 'start' }}>
              <DatePicker
                aria-label={`${l.model} 给客户的日期`}
                style={{ width: 136 }}
                placeholder="手填日期"
                disabled={!canExport}
                value={manual ? dayjs(manual) : null}
                disabledDate={(v) => v.isBefore(dayjs(), 'day')}
                onChange={(v) =>
                  edit(l, {
                    manualDate: v ? v.format('YYYY-MM-DD') : undefined,
                    manual: true,
                  })
                }
              />
              {!date && (
                <span
                  style={{
                    fontSize: 12,
                    color: palette.orange,
                    display: 'inline-flex',
                    gap: 4,
                    alignItems: 'center',
                  }}
                >
                  <TriangleAlert size={12} aria-hidden />
                  不填写 TBC
                </span>
              )}
            </div>
          );
        }
        return (
          <div>
            <div
              className="num"
              style={{ fontWeight: 600, color: palette.ink }}
            >
              {date}
            </div>
            {canExport && (
              <Button
                type="link"
                size="small"
                style={{ padding: 0, height: 'auto', fontSize: 12 }}
                onClick={() => edit(l, { manual: true })}
              >
                改为手填
              </Button>
            )}
          </div>
        );
      },
    },
  ];

  /** 照片格：缩略图、来源，能导出的可以选照片；选过的图有不可用的提示一句 */
  const photoCell = (l: ArrivalLine, size: number) => (
    <div>
      <span
        style={{
          display: 'inline-flex',
          gap: 8,
          alignItems: 'center',
          flexWrap: 'wrap',
        }}
      >
        <Thumbs photos={l.photos} size={size} />
        {l.photoMode === 'MANUAL' ? (
          <span style={{ fontSize: 12, color: palette.mute }}>已手动选择</span>
        ) : (
          l.photoSource && (
            <span style={{ fontSize: 12, color: palette.mute }}>
              {l.photoSource}
            </span>
          )
        )}
        {canExport && l.arrived > 0 && (
          <Button
            type="link"
            size="small"
            icon={<Images size={14} />}
            onClick={() => setPicking(l)}
          >
            选择照片
          </Button>
        )}
      </span>
      {!!l.photoUnavailable && (
        <div style={{ fontSize: 12, color: palette.orange, marginTop: 4 }}>
          有 {l.photoUnavailable} 张已不可用，导出时跳过
        </div>
      )}
    </div>
  );

  const arrivedColumns: TableColumnsType<ArrivalLine> = [
    { title: '型号 · 品牌', key: 'model', render: (_, l) => modelCell(l) },
    {
      title: '订购',
      dataIndex: 'quantity',
      align: 'right',
      width: 64,
      render: (v) => qty(v),
    },
    {
      title: '已到',
      dataIndex: 'arrived',
      align: 'right',
      width: 64,
      render: (v) => qty(v),
    },
    {
      title: '照片（给客户看的）',
      key: 'photos',
      width: 280,
      render: (_, l) => photoCell(l, 44),
    },
  ];

  const full = arrived.length;
  const partial = pending.filter((l) => l.arrived > 0).length;
  const none = pending.length - partial;
  const footer = d && (
    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
      <ExportHistory
        records={d.exports}
        onRetry={
          canExport && !exporter.busy ? () => doExport('pdf') : undefined
        }
      />
      <span style={{ flex: 1 }} />
      {exporter.note ? (
        <span
          role="status"
          style={{ fontSize: 13, color: palette.mute, minWidth: 0 }}
        >
          {exporter.note}
        </span>
      ) : (
        tbc.length > 0 && (
          <span
            style={{
              fontSize: 13,
              color: palette.orange,
              display: 'inline-flex',
              gap: 4,
              alignItems: 'center',
            }}
          >
            <TriangleAlert size={14} aria-hidden />
            {tbc.length} 个型号没有日期，清单上写 TBC
          </span>
        )
      )}
      {canExport && (
        <>
          <Button
            icon={<Sheet size={16} />}
            loading={exporter.loading === 'xlsx'}
            disabled={exporter.busy}
            onClick={() => doExport('xlsx')}
          >
            {exporter.loading === 'xlsx' ? '生成中' : '导出 Excel'}
          </Button>
          <Button
            type="primary"
            icon={<Download size={16} />}
            loading={exporter.loading === 'pdf'}
            disabled={exporter.busy}
            onClick={() => doExport('pdf')}
          >
            {exporter.loading === 'pdf' ? '生成中' : '导出 PDF'}
          </Button>
        </>
      )}
    </div>
  );

  return (
    <Drawer
      open={!!soId}
      onClose={close}
      size="min(960px, 96vw)"
      destroyOnHidden
      title={
        d ? (
          <div>
            <div>到货清单 · {d.soNo}</div>
            <div style={{ fontSize: 13, fontWeight: 400, color: palette.mute }}>
              {[
                d.customerName,
                d.piNo && `PI ${d.piNo}`,
                d.lastExportAt &&
                  `上次导出 ${d.lastExportAt.slice(5, 16).replace('T', ' ')}`,
              ]
                .filter(Boolean)
                .join(' · ')}
            </div>
          </div>
        ) : (
          '到货清单'
        )
      }
      footer={footer}
    >
      {error ? (
        <ErrorHint message={error} onRetry={load} />
      ) : !d ? (
        <Skeleton active paragraph={{ rows: 8 }} />
      ) : (
        <>
          <SummaryStrip
            items={[
              {
                label: d.lastExportAt ? '上次导出后新到' : '已到（还没导出过）',
                value: `${d.newQty} 件`,
                hl: d.newQty > 0,
              },
              { label: '已到', value: `${d.arrivedQty} / ${d.totalQty} 件` },
              {
                label: '型号',
                value: `${d.lines.length} 个`,
                sub: [
                  full && `到齐 ${full}`,
                  partial && `部分 ${partial}`,
                  none && `未到 ${none}`,
                ]
                  .filter(Boolean)
                  .join(' · '),
              },
            ]}
          />
          {pending.length > 0 && (
            <>
              <SectionTitle
                title="还没到齐"
                sub={`${pending.length} 个型号 · 给客户的日期 = 推算日期 + 风险天数`}
              />
              <Table<ArrivalLine>
                rowKey="soItemId"
                size="middle"
                bordered={false}
                pagination={false}
                columns={pendingColumns}
                dataSource={pending}
                scroll={{ x: 880 }}
              />
            </>
          )}
          {arrived.length > 0 && (
            <>
              <SectionTitle
                title="已到货"
                sub={`${arrived.length} 个型号 · ${arrived.reduce((s, l) => s + l.arrived, 0)} 件`}
              />
              <Table<ArrivalLine>
                rowKey="soItemId"
                size="middle"
                pagination={false}
                columns={arrivedColumns}
                dataSource={arrived}
              />
            </>
          )}
        </>
      )}
      {d && picking && (
        <PhotoPicker
          open
          title={`选择照片 · ${picking.customerModel ?? picking.model}`}
          canRestoreAuto
          load={() =>
            deliveryApi.arrivalPhotoCandidates(d.soId, picking.soItemId)
          }
          onSave={async (refs) =>
            setD(
              await deliveryApi.saveArrivalPhotos(
                d.soId,
                picking.soItemId,
                refs,
              ),
            )
          }
          onClose={() => setPicking(undefined)}
        />
      )}
    </Drawer>
  );
};

export default ArrivalDrawer;
