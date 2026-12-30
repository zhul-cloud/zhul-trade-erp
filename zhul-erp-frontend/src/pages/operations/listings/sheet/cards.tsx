import { Alert, Button, Checkbox, Image, Table, Tooltip } from 'antd';
import {
  ChevronLeft,
  ChevronRight,
  Minus,
  Play,
  Plus,
  RotateCcw,
} from 'lucide-react';
import React from 'react';
import { CellAlert } from '@/components/CellAlert';
import { CardTitle, Panel } from '@/components/ListLayout';
import { Pill } from '@/components/Pill';
import { IconButton } from '@/components/Shell/IconButton';
import { useAppTheme } from '@/theme/AppTheme';
import { formatDateTime, formatRate } from '@/utils/format';
import { type Confirms, isMissing, needConfirm, type SheetRow } from './logic';
import type { Sheet, SheetField, SheetPrice } from './service';

const COLS = 'minmax(120px, 180px) minmax(0, 1fr) minmax(0, 260px) 96px';

/** 卡片：标题一行、右侧操作，正文贴边排表格 */
export const SheetCard: React.FC<{
  title: React.ReactNode;
  meta?: React.ReactNode;
  extra?: React.ReactNode;
  /** 整张卡都待确认：标题条用浅橙底，确认后恢复 */
  waiting?: boolean;
  children: React.ReactNode;
}> = ({ title, meta, extra, waiting, children }) => {
  const { palette } = useAppTheme();
  return (
    <Panel
      style={{
        padding: waiting ? '0 0 8px' : '16px 0 8px',
        minWidth: 0,
        overflow: 'hidden',
      }}
    >
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: 12,
          padding: waiting ? '14px 20px' : '0 20px 12px',
          marginBottom: waiting ? 4 : 0,
          minHeight: 32,
          background: waiting ? palette.orangeSoft : undefined,
        }}
      >
        <CardTitle>{title}</CardTitle>
        {meta && (
          <span
            style={{
              fontSize: 13,
              color: waiting ? palette.sub : palette.mute,
            }}
          >
            {meta}
          </span>
        )}
        {extra && (
          <div style={{ marginInlineStart: 'auto', display: 'flex', gap: 8 }}>
            {extra}
          </div>
        )}
      </div>
      {children}
    </Panel>
  );
};

export const Line: React.FC<{
  children: React.ReactNode;
  last?: boolean;
  columns?: string;
}> = ({ children, last, columns = COLS }) => {
  const { palette } = useAppTheme();
  return (
    <div
      style={{
        display: 'grid',
        gridTemplateColumns: columns,
        gap: 16,
        alignItems: 'center',
        padding: '10px 20px',
        minHeight: 46,
        borderBottom: last ? undefined : `1px solid ${palette.hairline}`,
      }}
    >
      {children}
    </div>
  );
};

const Values: React.FC<{ field: SheetField }> = ({ field: f }) => {
  const { palette } = useAppTheme();
  if (f.values.length === 0)
    return isMissing(f) ? (
      <CellAlert tone="error">未填写</CellAlert>
    ) : (
      <span style={{ color: palette.mute }}>
        {f.label.includes('品牌') ? '不填' : '—'}
      </span>
    );
  if (f.options?.length || f.values.length > 1)
    return (
      <span style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
        {f.values.map((v) => (
          <Pill key={v} tone="gray" title={v}>
            {v}
          </Pill>
        ))}
        {f.extra && (
          <span style={{ color: palette.sub }}>实际值 {f.extra}</span>
        )}
      </span>
    );
  return (
    <div
      style={{
        color: palette.ink,
        whiteSpace: 'pre-wrap',
        overflowWrap: 'anywhere',
        // 详情正文、公司介绍很长，表里只看开头，完整内容在「修改」里
        display: '-webkit-box',
        WebkitLineClamp: 6,
        WebkitBoxOrient: 'vertical',
        overflow: 'hidden',
      }}
    >
      {f.values[0]}
    </div>
  );
};

/** 公司描述：上面选用哪份公司介绍，下面是正文 */
export const FieldValue = Values;

/** 平台字段、填写内容、依据、操作 */
export const FieldTable: React.FC<{
  rows: SheetRow[];
  confirms: Confirms;
  editable: boolean;
  /** 库存、物流这类放在卡片下半部时不要表头 */
  head?: boolean;
  /** 个别行换掉内容或操作：图集、公司描述、平台类目 */
  custom?: (
    row: SheetRow,
  ) => { content?: React.ReactNode; action?: React.ReactNode } | undefined;
  onEdit: (row: SheetRow) => void;
  onConfirm: (field: SheetField, on: boolean) => void;
}> = ({ rows, confirms, editable, head = true, custom, onEdit, onConfirm }) => {
  const { palette } = useAppTheme();
  return (
    <div>
      {head && (
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: COLS,
            gap: 16,
            padding: '9px 20px',
            background: palette.head,
            color: palette.mute,
            fontSize: 13,
          }}
        >
          <span>平台字段</span>
          <span>填写内容</span>
          <span>依据</span>
        </div>
      )}
      {rows.map((r, i) => {
        const f = r.fields[0];
        const waiting = r.fields.find((x) => needConfirm(x, confirms));
        const done = r.fields.find(
          (x) => x.state === 'confirm' && !needConfirm(x, confirms),
        );
        const bad = r.fields.find(isMissing);
        // 按来源成组确认的，说明写在组头，不逐行重复
        const grouped = !!f.fill;
        const note = grouped && !bad ? undefined : (bad ?? waiting)?.message;
        const own = custom?.(r);
        const canEdit = editable && r.fields.some((x) => x.control);
        const label = r.pair === undefined ? f.label : f.values[0] || f.label;
        return (
          <Line key={r.key} last={i === rows.length - 1}>
            <span style={{ color: palette.ink, overflowWrap: 'anywhere' }}>
              {f.required && <span style={{ color: palette.red }}>* </span>}
              {label}
            </span>
            {own?.content ? (
              <div style={{ minWidth: 0 }}>{own.content}</div>
            ) : r.pair === undefined ? (
              <Values field={f} />
            ) : (
              <Values field={r.fields[1] ?? f} />
            )}
            <span style={{ fontSize: 13, color: palette.mute }}>
              {f.source}
              {note && (
                <div>
                  <CellAlert tone={bad ? 'error' : 'warning'}>{note}</CellAlert>
                </div>
              )}
            </span>
            <span
              style={{
                display: 'flex',
                justifyContent: 'flex-end',
                gap: 12,
              }}
            >
              {own?.action}
              {waiting && editable && !grouped && (
                <button
                  type="button"
                  className="zhul-link"
                  aria-label={`确认 ${label}`}
                  onClick={() => onConfirm(waiting, true)}
                >
                  确认
                </button>
              )}
              {!waiting && done && !grouped && (
                <span style={{ fontSize: 13, color: palette.greenInk }}>
                  已确认
                </span>
              )}
              {canEdit && (
                <button
                  type="button"
                  className="zhul-link"
                  aria-label={`${f.values.length ? '修改' : '填写'} ${label}`}
                  onClick={() => onEdit(r)}
                >
                  {f.values.length ? '修改' : '填写'}
                </button>
              )}
            </span>
          </Line>
        );
      })}
    </div>
  );
};

const PRICE_TAG = {
  reference: '参考价，非本公司报价',
  manual: '人工填写',
  sale: '系统售价',
  cost: '成本价推算',
} as const;

/** 基准价是怎么来的：一行结论、一行出处 */
const priceBasis = (p: SheetPrice): [string, string] => {
  const doc = [p.docType, p.docNo, p.date].filter(Boolean).join(' · ');
  const rate = p.usdRate
    ? `美元汇率 ${formatRate(p.usdRate)}${p.usdRateTime ? `（${formatDateTime(p.usdRateTime)}）` : ''}`
    : '';
  switch (p.source) {
    case 'sale':
      return [
        `最近售价 ${p.originalCurrency} ${p.original}`,
        [doc, p.originalCurrency === 'USD' ? '' : rate]
          .filter(Boolean)
          .join(' · '),
      ];
    case 'cost':
      return [
        `没有售价，按成本价 CNY ${p.costCny} 加毛利率 ${p.marginRate}% 推算`,
        [doc, rate].filter(Boolean).join(' · '),
      ];
    case 'reference':
      return [
        '没有售价和成本价，取平台参考价',
        [
          doc,
          p.originalCurrency === 'USD'
            ? ''
            : `${p.originalCurrency} ${p.original}`,
          p.originalCurrency === 'USD' ? '' : rate,
        ]
          .filter(Boolean)
          .join(' · '),
      ];
    default:
      return ['人工填写', ''];
  }
};

const CheckLine: React.FC<{
  field: SheetField;
  confirms: Confirms;
  editable: boolean;
  onConfirm: (field: SheetField, on: boolean) => void;
  children: React.ReactNode;
}> = ({ field, confirms, editable, onConfirm, children }) => (
  <div style={{ padding: '12px 20px' }}>
    <Checkbox
      checked={!needConfirm(field, confirms)}
      disabled={!editable || field.confirmed}
      onChange={(e) => onConfirm(field, e.target.checked)}
    >
      {children}
    </Checkbox>
  </div>
);

interface CardProps {
  sheet: Sheet;
  field: SheetField;
  confirms: Confirms;
  editable: boolean;
  onConfirm: (field: SheetField, on: boolean) => void;
  onEdit: () => void;
}

export const PriceCard: React.FC<CardProps & { onReason: () => void }> = ({
  sheet,
  field,
  confirms,
  editable,
  onConfirm,
  onEdit,
  onReason,
}) => {
  const { palette } = useAppTheme();
  const p = sheet.price;
  const has = !!p?.amount;
  const below = !!p?.tiers.some((t) => t.belowFloor);
  const [title, detail] = p && has ? priceBasis(p) : ['', ''];
  return (
    <SheetCard
      title="价格"
      meta={
        p?.source &&
        has && (
          <Pill tone={p.source === 'reference' ? 'orange' : 'gray'}>
            {PRICE_TAG[p.source]}
          </Pill>
        )
      }
      extra={
        editable && (
          <button type="button" className="zhul-link" onClick={onEdit}>
            {has ? '改基准价' : '填写基准价'}
          </button>
        )
      }
    >
      {!p || !has ? (
        <div style={{ padding: '0 20px 12px' }}>
          <CellAlert tone="error">{field.message}</CellAlert>
        </div>
      ) : (
        <>
          <div
            style={{
              display: 'flex',
              gap: 48,
              alignItems: 'center',
              padding: '0 20px 16px',
            }}
          >
            <div>
              <div style={{ fontSize: 13, color: palette.mute }}>
                基准价 USD
              </div>
              <div
                className="num"
                style={{ fontSize: 24, fontWeight: 600, color: palette.ink }}
              >
                {p.amount}
              </div>
            </div>
            <div style={{ minWidth: 0 }}>
              <div style={{ color: palette.ink }}>{title}</div>
              {detail && (
                <div style={{ fontSize: 13, color: palette.mute }}>
                  {detail}
                </div>
              )}
            </div>
          </div>
          <Table
            size="middle"
            rowKey="minQty"
            pagination={false}
            dataSource={p.tiers}
            columns={[
              {
                title: '起始数量',
                dataIndex: 'minQty',
                align: 'right',
                render: (v) => <span className="num">{v}</span>,
              },
              {
                title: '优惠',
                dataIndex: 'discount',
                align: 'right',
                render: (v?: string) => (Number(v) ? `${Number(v)}%` : '—'),
              },
              {
                title: '单价 USD',
                dataIndex: 'price',
                align: 'right',
                render: (v) => (
                  <span className="num" style={{ fontWeight: 600 }}>
                    {v}
                  </span>
                ),
              },
              {
                title: '毛利率',
                dataIndex: 'marginRate',
                align: 'right',
                render: (v: string | undefined, t, i) =>
                  v == null ? (
                    i === 0 ? (
                      <CellAlert>没有成本价，无法计算</CellAlert>
                    ) : (
                      '—'
                    )
                  ) : (
                    <span
                      className="num"
                      style={{
                        color: t.belowFloor ? palette.redInk : undefined,
                      }}
                    >
                      {v}%{t.belowFloor && ' 低于红线'}
                    </span>
                  ),
              },
            ]}
          />
          {below && (
            <div style={{ padding: '12px 20px 4px' }}>
              <Alert
                type={p.reason ? 'warning' : 'error'}
                showIcon
                title={
                  p.reason
                    ? `低于红线毛利率 ${p.floorRate}%，原因：${p.reason}`
                    : `低于红线毛利率 ${p.floorRate}%，填写原因后才能审核`
                }
                action={
                  editable && (
                    <Button size="small" onClick={onReason}>
                      {p.reason ? '改原因' : '填写原因'}
                    </Button>
                  )
                }
              />
            </div>
          )}
          {field.state === 'confirm' && (
            <CheckLine {...{ field, confirms, editable, onConfirm }}>
              我已核对，按这个价格发布
            </CheckLine>
          )}
        </>
      )}
    </SheetCard>
  );
};

/** 默认包装直接可用：勾选框默认勾上，取消后要改包装才能审核 */
export const PackCard: React.FC<{
  sheet: Sheet;
  field: SheetField;
  editable: boolean;
  refused: boolean;
  onRefuse: (refused: boolean) => void;
  onEdit: () => void;
}> = ({ sheet, field, editable, refused, onRefuse, onEdit }) => {
  const { palette } = useAppTheme();
  const p = sheet.pack;
  return (
    <SheetCard
      title="包装"
      meta={
        sheet.estimate ? <Pill tone="orange">估算</Pill> : p && field.source
      }
      extra={
        editable && (
          <button type="button" className="zhul-link" onClick={onEdit}>
            {p ? '改包装' : '填写包装'}
          </button>
        )
      }
    >
      {p ? (
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(4, minmax(0, 1fr))',
            gap: 16,
            padding: '0 20px 12px',
          }}
        >
          {(
            [
              ['毛重 kg', p.weightKg],
              ['长 cm', p.lengthCm],
              ['宽 cm', p.widthCm],
              ['高 cm', p.heightCm],
            ] as const
          ).map(([label, v]) => (
            <div key={label}>
              <div style={{ fontSize: 13, color: palette.mute }}>{label}</div>
              <div
                className="num"
                style={{ fontSize: 16, fontWeight: 600, color: palette.ink }}
              >
                {v}
              </div>
            </div>
          ))}
        </div>
      ) : (
        <div style={{ padding: '0 20px 12px' }}>
          <CellAlert tone="error">{field.message}</CellAlert>
        </div>
      )}
      {sheet.estimate && (
        <div style={{ padding: '12px 20px' }}>
          <Checkbox
            checked={!refused}
            disabled={!editable}
            onChange={(e) => onRefuse(!e.target.checked)}
          >
            使用品类默认包装；仓库实测后提醒更新
          </Checkbox>
          {refused && (
            <div style={{ marginTop: 4 }}>
              <CellAlert>不用默认包装时，点「改包装」填写实际数据</CellAlert>
            </div>
          )}
        </div>
      )}
    </SheetCard>
  );
};

/** 主图：选中的按上传顺序排在前面，可以换位、去掉；没选中的可以加入 */
export const ImageCard: React.FC<{
  sheet: Sheet;
  field: SheetField;
  confirms: Confirms;
  editable: boolean;
  busy: boolean;
  /** 补素材、选参考素材的入口 */
  source?: React.ReactNode;
  onConfirm: (field: SheetField, on: boolean) => void;
  onSave: (keys: string[]) => void;
}> = ({
  sheet,
  field,
  confirms,
  editable,
  busy,
  source,
  onConfirm,
  onSave,
}) => {
  const { palette } = useAppTheme();
  const images = sheet.media.filter((m) => !m.video);
  const picked = images
    .filter((m) => m.name)
    .sort((a, b) => (a.name ?? '').localeCompare(b.name ?? ''));
  // 审核后只看选中的
  const rest = editable ? images.filter((m) => !m.name) : [];
  const keys = picked.map((m) => m.key);
  const swap = (i: number, j: number) => {
    const next = [...keys];
    [next[i], next[j]] = [next[j], next[i]];
    onSave(next);
  };
  const videos = sheet.media.filter((m) => m.video);
  return (
    <SheetCard
      title="商品主图"
      meta={`${picked.length} / 6 张${videos.length ? ` · 视频 ${videos.length} 个` : ''}`}
      extra={
        editable && (
          <>
            {source}
            {images.length > 0 && (
              <Button
                size="small"
                icon={<RotateCcw size="1em" />}
                disabled={busy}
                onClick={() => onSave([])}
              >
                恢复自动选择
              </Button>
            )}
          </>
        )
      }
    >
      {isMissing(field) && (
        <div style={{ padding: '0 20px 12px' }}>
          <CellAlert tone="error">{field.message}</CellAlert>
        </div>
      )}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fill, minmax(148px, 1fr))',
          gap: 16,
          padding: '0 20px 12px',
        }}
      >
        {[...picked, ...rest].map((m) => {
          const at = keys.indexOf(m.key);
          const on = at >= 0;
          const full = keys.length >= 6;
          return (
            <div key={m.key} style={{ minWidth: 0 }}>
              <div
                style={{
                  position: 'relative',
                  aspectRatio: '1',
                  borderRadius: 8,
                  overflow: 'hidden',
                  background: palette.inset,
                  border: `1px solid ${on ? palette.link : palette.hairline}`,
                }}
              >
                <Image
                  src={m.url}
                  alt={m.fileName ?? '商品图片'}
                  width="100%"
                  height="100%"
                  style={{ objectFit: 'contain', opacity: m.problem ? 0.5 : 1 }}
                />
                {on && (
                  <span style={{ position: 'absolute', top: 6, left: 6 }}>
                    <Pill tone="selected">{at === 0 ? '首图' : at + 1}</Pill>
                  </span>
                )}
              </div>
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  minHeight: 32,
                  fontSize: 12,
                  color: palette.mute,
                }}
              >
                <span style={{ flex: 1, minWidth: 0 }}>
                  {m.problem ? (
                    <CellAlert>{m.problem}</CellAlert>
                  ) : (
                    !!m.width && `${m.width}×${m.height}`
                  )}
                </span>
                {editable && on && (
                  <>
                    <IconButton
                      size={28}
                      label="往前移"
                      icon={<ChevronLeft size={16} />}
                      disabled={busy || at === 0}
                      onClick={() => swap(at, at - 1)}
                    />
                    <IconButton
                      size={28}
                      label="往后移"
                      icon={<ChevronRight size={16} />}
                      disabled={busy || at === keys.length - 1}
                      onClick={() => swap(at, at + 1)}
                    />
                    {keys.length > 1 && (
                      <IconButton
                        size={28}
                        label="不用这张"
                        icon={<Minus size={16} />}
                        disabled={busy}
                        onClick={() => onSave(keys.filter((k) => k !== m.key))}
                      />
                    )}
                  </>
                )}
                {editable && !on && !m.problem && (
                  <IconButton
                    size={28}
                    label={full ? '最多 6 张，先去掉一张' : '用作主图'}
                    icon={<Plus size={16} />}
                    disabled={busy || full}
                    onClick={() => onSave([...keys, m.key])}
                  />
                )}
              </div>
            </div>
          );
        })}
        {videos.map((m) => (
          <Tooltip key={m.key} title={m.fileName}>
            <a
              href={m.url}
              target="_blank"
              rel="noopener noreferrer"
              aria-label={`播放 ${m.fileName ?? '视频'}`}
              style={{
                aspectRatio: '1',
                borderRadius: 8,
                display: 'grid',
                placeItems: 'center',
                background: palette.inset,
                color: palette.sub,
              }}
            >
              <Play size={28} />
            </a>
          </Tooltip>
        ))}
      </div>
      {field.state === 'confirm' && (
        <CheckLine {...{ field, confirms, editable, onConfirm }}>
          {field.message}，可以先用
        </CheckLine>
      )}
    </SheetCard>
  );
};
