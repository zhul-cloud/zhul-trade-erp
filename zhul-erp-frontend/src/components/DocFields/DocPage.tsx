import { Link } from '@umijs/max';
import { Button, Modal, Table } from 'antd';
import { ChevronRight } from 'lucide-react';
import React, { useState } from 'react';
import { Card, Pill } from '@/pages/inquiry/shared/components';
import type { Tone } from '@/pages/inquiry/shared/constants';
import { useAppTheme } from '@/theme/AppTheme';
import { formatDateTime } from '@/utils/format';

/**
 * 单据详情页的公共部件（单据页统一规范，售后退货单据化起使用）：
 * 基本信息网格、关联单据卡片、操作日志卡片、列表的「型号 · 数量」单元格。
 */

export const SectionTitle: React.FC<{
  children: React.ReactNode;
  extra?: React.ReactNode;
}> = ({ children, extra }) => {
  const { palette } = useAppTheme();
  return (
    <div style={{ display: 'flex', alignItems: 'center', marginBottom: 14 }}>
      <h2
        style={{ margin: 0, fontSize: 16, fontWeight: 600, color: palette.ink }}
      >
        {children}
      </h2>
      <span style={{ flex: 1 }} />
      {extra}
    </div>
  );
};

/**
 * 页头状态后面的「当前卡在哪一步」（单据页统一规范「详情页信息分工」，UI-139 C14）：
 * 单据自己的状态已经走完、但整件事还在下游单据上等着时，跟在状态标签后面写一句，如「已随 SH… 出运」「等仓库处理不良品」。
 * 13 号次要色文字，不再加第二个标签（页头只放一个流程状态，S14）。
 */
export const StageNote: React.FC<{ children: React.ReactNode }> = ({
  children,
}) => {
  const { palette } = useAppTheme();
  return (
    <span style={{ fontSize: 13, color: palette.sub, whiteSpace: 'nowrap' }}>
      {children}
    </span>
  );
};

export interface InfoItem {
  label: string;
  value?: React.ReactNode;
  hidden?: boolean;
  full?: boolean;
}

/**
 * 字段网格：标签在上、值在下且左对齐，空值显示「—」；full 的项占整行。
 * 不带卡片和标题，给已有卡片里的一组字段用（如需求详情「负责人与下一步」）；
 * 默认自动换行成多列，columns 固定列数（窄卡片里用）。
 */
export const InfoFields: React.FC<{ items: InfoItem[]; columns?: number }> = ({
  items,
  columns,
}) => {
  const { palette } = useAppTheme();
  return (
    <div
      style={{
        display: 'grid',
        gridTemplateColumns: columns
          ? `repeat(${columns}, minmax(0, 1fr))`
          : 'repeat(auto-fill, minmax(170px, 1fr))',
        gap: '16px 24px',
      }}
    >
      {items
        .filter((i) => !i.hidden)
        .map((i) => (
          <div
            key={i.label}
            style={{ minWidth: 0, gridColumn: i.full ? '1 / -1' : undefined }}
          >
            <div style={{ color: palette.mute, fontSize: 12 }}>{i.label}</div>
            <div
              style={{
                color: palette.ink,
                marginTop: 4,
                overflowWrap: 'anywhere',
              }}
            >
              {i.value === undefined || i.value === null || i.value === ''
                ? '—'
                : i.value}
            </div>
          </div>
        ))}
    </div>
  );
};

/** 基本信息：带卡片和标题的字段网格，自动换行成多列；full 的项占整行（内容长的，如出运详情的 CI / PL） */
export const InfoGrid: React.FC<{
  title?: string;
  items: InfoItem[];
  /** 标题右侧的操作 */
  extra?: React.ReactNode;
}> = ({ title = '基本信息', items, extra }) => (
  <Card style={{ padding: 20, marginBottom: 16 }}>
    <SectionTitle extra={extra}>{title}</SectionTitle>
    <InfoFields items={items} />
  </Card>
);

export interface RelatedDoc {
  label: string;
  no?: string;
  href?: string;
  statusName?: string;
  tone?: Tone;
  /** 状态后面的补充，如金额 */
  extra?: React.ReactNode;
}

/**
 * 关联单据：每行「类型 单号 状态 >」，点击打开单据详情（单据页统一规范「详情页信息分工」，UI-139 C14）。
 * - 上下游单据都放这里，单号不再在基本信息里重复；状态写对方单据的综合状态（和对方详情页页头一致）。
 * - 没有关联单据时整张卡不显示，不写「暂无」占位。
 */
export const RelatedDocsCard: React.FC<{
  docs: RelatedDoc[];
  title?: React.ReactNode;
}> = ({ docs, title = '关联单据' }) => {
  const { palette } = useAppTheme();
  const list = docs.filter((d) => d.no);
  if (list.length === 0) return null;
  return (
    <Card style={{ padding: 20, marginBottom: 16 }}>
      <SectionTitle>{title}</SectionTitle>
      <div style={{ display: 'grid', gap: 8 }}>
        {list.map((d) => {
          const key = `${d.label}-${d.no}`;
          const row = (
            <div
              key={key}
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
              <span style={{ color: palette.sub, width: 72, flexShrink: 0 }}>
                {d.label}
              </span>
              <span
                className="zhul-related-no"
                style={{
                  color: palette.ink,
                  fontWeight: 600,
                  whiteSpace: 'nowrap',
                }}
              >
                {d.no}
              </span>
              <span style={{ flex: 1 }} />
              {d.extra}
              {d.statusName && (
                <Pill tone={d.tone ?? 'gray'}>{d.statusName}</Pill>
              )}
              {d.href && (
                <ChevronRight
                  size="1em"
                  style={{ color: palette.mute, fontSize: 11 }}
                />
              )}
            </div>
          );
          return d.href ? (
            <Link key={key} to={d.href} className="zhul-related-row">
              {row}
            </Link>
          ) : (
            row
          );
        })}
      </div>
    </Card>
  );
};

/** 操作日志：最新在上 */
export const DocLogCard: React.FC<{
  logs?: {
    id: number;
    action: string;
    content?: string;
    operatorName?: string;
    createTime: string;
  }[];
}> = ({ logs }) => {
  const { palette } = useAppTheme();
  return (
    <Card style={{ padding: 20, marginBottom: 16 }}>
      <SectionTitle>操作日志</SectionTitle>
      {!logs?.length ? (
        <div style={{ color: palette.mute, fontSize: 13 }}>暂无</div>
      ) : (
        <div style={{ display: 'grid', gap: 14 }}>
          {logs.map((l) => (
            <div key={l.id} style={{ display: 'flex', gap: 10 }}>
              <span
                style={{
                  width: 7,
                  height: 7,
                  borderRadius: 4,
                  marginTop: 7,
                  flexShrink: 0,
                  background: palette.link,
                }}
              />
              <div style={{ minWidth: 0 }}>
                <div
                  style={{
                    color: palette.ink,
                    fontSize: 13,
                    overflowWrap: 'anywhere',
                  }}
                >
                  <b>{l.action}</b>
                  {l.content ? `：${l.content}` : ''}
                </div>
                <div
                  style={{ color: palette.mute, fontSize: 12, marginTop: 2 }}
                >
                  {[l.operatorName, formatDateTime(l.createTime).slice(5, 16)]
                    .filter(Boolean)
                    .join(' · ')}
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </Card>
  );
};

export interface ModelQtyLine {
  model: string;
  quantity: number;
  brand?: string;
  category?: string;
}

/** 摘要「A × 2、B × 3」拆成型号行（退货类列表只返回摘要） */
export const parseSummary = (summary?: string): ModelQtyLine[] =>
  (summary ?? '')
    .split('、')
    .map((p) => p.trim())
    .filter(Boolean)
    .map((p) => {
      const i = p.lastIndexOf(' × ');
      return i < 0
        ? { model: p, quantity: 0 }
        : { model: p.slice(0, i), quantity: Number(p.slice(i + 3)) || 0 };
    });

/**
 * 列表「型号 · 数量」：第一个型号，下面一行「共 N 个型号 · M 件 · 查看」；
 * 多个型号时点「查看」弹出全部型号（openspec doc-list-unify），可打开详情
 */
export const ModelQtyCell: React.FC<{
  items?: ModelQtyLine[];
  summary?: string;
  totalQty?: number;
  /** 弹窗标题里的单号 · 对方 */
  docLabel?: string;
  onOpenDetail?: () => void;
}> = ({ items, summary, totalQty, docLabel, onOpenDetail }) => {
  const { palette } = useAppTheme();
  const [open, setOpen] = useState(false);
  const lines = items ?? parseSummary(summary);
  const first = lines[0]?.model;
  const count = lines.length;
  const qty = totalQty ?? lines.reduce((s, i) => s + (i.quantity ?? 0), 0);
  if (!first) return <span style={{ color: palette.mute }}>—</span>;
  const showBrand = lines.some((l) => l.brand || l.category);
  return (
    <div style={{ minWidth: 0 }}>
      <div
        title={summary}
        style={{
          fontWeight: 600,
          color: palette.ink,
          overflow: 'hidden',
          textOverflow: 'ellipsis',
          whiteSpace: 'nowrap',
        }}
      >
        {first}
      </div>
      <div style={{ color: palette.mute, fontSize: 12 }}>
        {count > 1 ? `共 ${count} 个型号 · ` : ''}
        {qty} 件
        {count > 1 && (
          <>
            {' · '}
            <button
              type="button"
              className="zhul-link"
              onClick={() => setOpen(true)}
            >
              查看
            </button>
          </>
        )}
      </div>
      {open && (
        <Modal
          mask={{ closable: true }}
          open
          width={showBrand ? 640 : 480}
          title={
            <div>
              <div>
                {count} 个型号 · {qty} 件
              </div>
              {docLabel && (
                <div
                  style={{ fontSize: 12, fontWeight: 400, color: palette.mute }}
                >
                  {docLabel}
                </div>
              )}
            </div>
          }
          onCancel={() => setOpen(false)}
          footer={
            <>
              {onOpenDetail && (
                <Button
                  onClick={() => {
                    setOpen(false);
                    onOpenDetail();
                  }}
                >
                  打开详情
                </Button>
              )}
              <Button onClick={() => setOpen(false)}>关闭</Button>
            </>
          }
        >
          <Table<ModelQtyLine & { no: number }>
            size="small"
            rowKey="no"
            pagination={false}
            scroll={{ y: 420 }}
            dataSource={lines.map((l, i) => ({ ...l, no: i + 1 }))}
            columns={[
              { title: '#', dataIndex: 'no', width: 48 },
              ...(showBrand
                ? [
                    {
                      title: '品牌',
                      dataIndex: 'brand',
                      width: 110,
                      render: (v?: string) => v || '—',
                    },
                    {
                      title: '品类',
                      dataIndex: 'category',
                      width: 100,
                      render: (v?: string) => v || '—',
                    },
                  ]
                : []),
              {
                title: '型号',
                dataIndex: 'model',
                render: (v: string) => (
                  <span
                    style={{
                      fontWeight: 600,
                    }}
                  >
                    {v}
                  </span>
                ),
              },
              {
                title: '数量',
                dataIndex: 'quantity',
                width: 80,
                align: 'right' as const,
              },
            ]}
          />
        </Modal>
      )}
    </div>
  );
};

/**
 * 单据详情的两栏（D80，对比图 R39 方案 B）：主栏放基本信息、明细、备注与附件，侧栏（340）放关联单据和操作日志，
 * 两栏各自往下排。明细很宽的单据（销售订单、PI、报价、采购订单）只把上半部分放进来，明细等宽内容放在它下面通栏。
 *
 * 断点（用户决定 7，UI-139）：按这块版面自己的宽度判断，不按窗口宽度——侧栏展开、收起时内容区宽度差 180。
 * 宽度不到 DOC_COLUMNS_MIN_WIDTH（1000）时改单栏，侧栏排到主栏后面；1366 侧栏展开时实测版面宽 1067（主栏 711），
 * 主栏表格宽度仍按保守的 664 估算。容器查询带布局隔离：容器里不要放 position: fixed 的元素（会相对容器定位），sticky 不受影响。
 * 样式写在 AppTheme 的全局样式（`.zhul-doc-cols`，CSS 容器查询），首屏不闪。没有 side 时只排主栏。
 */
export const DocColumns: React.FC<{
  side?: React.ReactNode;
  children: React.ReactNode;
  style?: React.CSSProperties;
}> = ({ side, children, style }) => (
  <div className="zhul-doc-cols" style={style}>
    <div className={side ? 'zhul-doc-cols-grid' : undefined}>
      <div style={{ minWidth: 0 }}>{children}</div>
      {side && <div style={{ minWidth: 0 }}>{side}</div>}
    </div>
  </div>
);
