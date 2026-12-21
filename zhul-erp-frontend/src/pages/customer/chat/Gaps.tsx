import { history } from '@umijs/max';
import type { TableColumnsType } from 'antd';
import { Button, Segmented, Table } from 'antd';
import { UploadIcon } from 'lucide-react';
import React, { useEffect, useState } from 'react';
import EllipsisText from '@/components/EllipsisText';
import { ErrorState, tableEmpty } from '@/components/EmptyState';
import { Card } from '@/pages/crm/opportunity/components';
import { useAppTheme } from '@/theme/AppTheme';
import { tableScrollX } from '@/utils/tableScroll';
import { type ChatGap, chatApi, readBizError, stamp } from './service';

const RULE = '近 30 天记了 WhatsApp 跟进，没有上传聊天';
/** 团队视图先显示几位 */
const FOLD = 5;

const Title: React.FC<{ count: number }> = ({ count }) => {
  const { palette } = useAppTheme();
  return (
    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
      <b style={{ color: palette.ink }}>待补聊天</b>
      <span style={{ fontSize: 12, color: palette.sub }}>{count} 位客户</span>
      <span style={{ fontSize: 12, color: palette.sub }}>{RULE}</span>
    </span>
  );
};

const Name: React.FC<{ g: ChatGap }> = ({ g }) => (
  <button
    type="button"
    className="zhul-link zhul-link-doc"
    onClick={() => history.push(`/customer/list/${g.customerId}`)}
  >
    {g.customerName}
  </button>
);

/** 今日待办末尾：自己名下的待补聊天（原型 H13），没有就不显示 */
export const MyChatGaps: React.FC<{
  reloadKey: unknown;
  onUpload: (customerId: number, customerName: string) => void;
}> = ({ reloadKey, onUpload }) => {
  const { palette } = useAppTheme();
  const [list, setList] = useState<ChatGap[]>([]);
  const [error, setError] = useState<string>();
  const [retry, setRetry] = useState(0);
  const [all, setAll] = useState(false);
  // reloadKey、retry 变化表示要重新取
  useEffect(() => {
    let alive = true;
    chatApi
      .myGaps()
      .then((r) => {
        if (!alive) return;
        setList(r);
        setError(undefined);
      })
      .catch((e) => alive && setError(readBizError(e).message));
    return () => {
      alive = false;
    };
  }, [reloadKey, retry]);
  if (!error && list.length === 0) return null;
  const shown = all ? list : list.slice(0, FOLD);
  return (
    <Card style={{ padding: '16px 20px', marginTop: 16 }}>
      <Title count={list.length} />
      {error ? (
        <ErrorState
          compact
          message={`待补聊天没能加载：${error}`}
          onRetry={() => setRetry((n) => n + 1)}
        />
      ) : (
        shown.map((g, i) => (
          <div
            key={g.customerId}
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 12,
              padding: '12px 0',
              borderTop: i > 0 ? `1px solid ${palette.hairline}` : undefined,
            }}
          >
            <div style={{ flex: 1, minWidth: 0 }}>
              <Name g={g} />
              <div style={{ fontSize: 12, color: palette.sub }}>
                {[stamp(g.lastAt), g.lastText].filter(Boolean).join(' · ')}
              </div>
            </div>
            <Button
              icon={<UploadIcon size={14} />}
              onClick={() => onUpload(g.customerId, g.customerName)}
            >
              上传聊天
            </Button>
          </div>
        ))
      )}
      {!all && list.length > FOLD && (
        <div style={{ textAlign: 'center' }}>
          <Button type="link" onClick={() => setAll(true)}>
            全部查看
          </Button>
        </div>
      )}
    </Card>
  );
};

/** 团队视图的待补聊天（原型 H11）：owners 是团队里的业务员，没有待补的也列出 0 */
export const TeamChatGaps: React.FC<{
  deptId?: number;
  owners: { id: number; name: string }[];
}> = ({ deptId, owners }) => {
  const [list, setList] = useState<ChatGap[]>();
  const [error, setError] = useState<string>();
  const [retry, setRetry] = useState(0);
  const [owner, setOwner] = useState(0);
  const [all, setAll] = useState(false);
  // retry 变化表示重试
  useEffect(() => {
    let alive = true;
    setList(undefined);
    setError(undefined);
    setOwner(0);
    chatApi
      .teamGaps(deptId)
      .then((r) => alive && setList(r))
      .catch((e) => alive && setError(readBizError(e).message));
    return () => {
      alive = false;
    };
  }, [deptId, retry]);

  const rows = list ?? [];
  const countOf = (id: number) => rows.filter((g) => g.ownerId === id).length;
  const people = new Map(owners.map((o) => [o.id, o.name]));
  for (const g of rows)
    if (g.ownerId != null) people.set(g.ownerId, g.ownerName ?? '—');
  const options = [...people]
    .map(([value, name]) => ({ value, name, count: countOf(value) }))
    .sort((a, b) => b.count - a.count);
  const picked = owner ? rows.filter((g) => g.ownerId === owner) : rows;
  const columns: TableColumnsType<ChatGap> = [
    {
      title: '客户',
      key: 'customer',
      width: 220,
      render: (_, g) => <Name g={g} />,
    },
    { title: '负责人', dataIndex: 'ownerName', width: 110 },
    {
      title: '最近 WhatsApp 跟进',
      dataIndex: 'lastAt',
      width: 160,
      render: stamp,
    },
    {
      title: '跟进里写的',
      dataIndex: 'lastText',
      width: 280,
      render: (v?: string) => (v ? <EllipsisText text={v} /> : '—'),
    },
    {
      title: '近 30 天',
      dataIndex: 'count',
      width: 90,
      align: 'right',
      render: (v: number) => `${v} 次`,
    },
  ];
  return (
    <Card style={{ padding: '16px 20px', marginTop: 16 }}>
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: 12,
          marginBottom: 12,
        }}
      >
        <Title count={rows.length} />
        {rows.length > 0 && (
          <Segmented
            aria-label="按负责人看"
            style={{ maxWidth: '100%', overflow: 'auto' }}
            value={owner}
            options={[
              { value: 0, label: `全部 ${rows.length}` },
              ...options.map((o) => ({
                value: o.value,
                label: `${o.name} ${o.count}`,
              })),
            ]}
            onChange={setOwner}
          />
        )}
      </div>
      {error ? (
        <ErrorState
          compact
          message={`待补聊天没能加载：${error}`}
          onRetry={() => setRetry((n) => n + 1)}
        />
      ) : (
        <Table<ChatGap>
          rowKey="customerId"
          size="middle"
          loading={!list}
          columns={columns}
          dataSource={all ? picked : picked.slice(0, FOLD)}
          pagination={false}
          scroll={{ x: tableScrollX(columns) }}
          locale={{ emptyText: tableEmpty('没有待补聊天的客户') }}
        />
      )}
      {!all && picked.length > FOLD && (
        <div style={{ textAlign: 'center', marginTop: 8 }}>
          <Button type="link" onClick={() => setAll(true)}>
            全部查看
          </Button>
        </div>
      )}
    </Card>
  );
};
