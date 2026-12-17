import type { TableColumnsType } from 'antd';
import { DatePicker, Drawer, Progress, Table } from 'antd';
import dayjs, { type Dayjs } from 'dayjs';
import React, { useCallback, useEffect, useState } from 'react';
import { listEmpty } from '@/components/EmptyState';
import { readBizError } from '@/pages/crm/opportunity/service';
import { useAppTheme } from '@/theme/AppTheme';
import { DICT_SOURCE_CHANNEL, useDictOptions } from '@/utils/dict';
import { useLatestRequest } from '@/utils/liveRequests';
import { type AccuracyRow, leadApi } from './service';

const pct = (v: number | null) => (v === null ? '—' : `${v.toFixed(1)}%`);

/** 建议准确率：系统建议没有被人修改的比例，按渠道看 */
const AccuracyDrawer: React.FC<{ open: boolean; onClose: () => void }> = ({
  open,
  onClose,
}) => {
  const { palette } = useAppTheme();
  const { labelOf } = useDictOptions(DICT_SOURCE_CHANNEL);
  const [range, setRange] = useState<[Dayjs, Dayjs]>([
    dayjs().startOf('month'),
    dayjs(),
  ]);
  const [rows, setRows] = useState<AccuracyRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const latest = useLatestRequest();
  const load = useCallback(async () => {
    const current = latest();
    setLoading(true);
    setError('');
    try {
      const list = await leadApi.accuracy(
        range[0].format('YYYY-MM-DD'),
        range[1].format('YYYY-MM-DD'),
      );
      if (current()) setRows(list);
    } catch (e) {
      if (!current()) return;
      setRows([]);
      setError(readBizError(e).message);
    } finally {
      if (current()) setLoading(false);
    }
  }, [range, latest]);
  useEffect(() => {
    if (open) load();
  }, [open, load]);

  const rate = (
    title: string,
    key: 'actionRate' | 'customerRate' | 'ownerRate',
  ) => ({
    title,
    dataIndex: key,
    width: 100,
    align: 'right' as const,
    render: (v: number | null) => <span className="num">{pct(v)}</span>,
  });
  const columns: TableColumnsType<AccuracyRow> = [
    {
      title: '渠道',
      dataIndex: 'channel',
      render: (v: number) =>
        v === -1 ? '合计' : v === 0 ? '未识别' : labelOf(v),
    },
    {
      title: '已处理',
      dataIndex: 'total',
      width: 90,
      align: 'right',
      render: (v: number) => <span className="num">{v}</span>,
    },
    rate('动作', 'actionRate'),
    rate('客户', 'customerRate'),
    rate('负责人', 'ownerRate'),
    {
      title: '三项都没改',
      dataIndex: 'allRate',
      width: 190,
      align: 'right',
      render: (v: number | null) =>
        v === null ? (
          '—'
        ) : (
          <span
            style={{ display: 'inline-flex', alignItems: 'center', gap: 10 }}
          >
            <Progress
              percent={v}
              showInfo={false}
              size={[80, 6]}
              aria-label="三项都没改"
            />
            <b className="num" style={{ minWidth: 58, color: palette.ink }}>
              {pct(v)}
            </b>
          </span>
        ),
    },
  ];

  return (
    <Drawer open={open} onClose={onClose} title="建议准确率" size={800}>
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 16,
          marginBottom: 16,
        }}
      >
        <span style={{ fontSize: 13, color: palette.sub }}>
          建议没有被人修改的比例
        </span>
        <DatePicker.RangePicker
          aria-label="处理日期"
          allowClear={false}
          value={range}
          onChange={(v) => v?.[0] && v[1] && setRange([v[0], v[1]])}
          style={{ width: 260 }}
        />
      </div>
      <Table<AccuracyRow>
        rowKey="channel"
        columns={columns}
        dataSource={rows.length > 1 || rows[0]?.total ? rows : []}
        loading={loading}
        pagination={false}
        locale={{
          emptyText: listEmpty({
            loading,
            error,
            onRetry: load,
            empty: { title: '这段时间还没有处理过线索' },
          }),
        }}
      />
    </Drawer>
  );
};

export default AccuracyDrawer;
