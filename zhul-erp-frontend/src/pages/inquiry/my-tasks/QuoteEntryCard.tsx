import {
  Button,
  Input,
  InputNumber,
  Select,
  Space,
  Tooltip,
  theme,
} from 'antd';
import { Check, Star, Trash2 } from 'lucide-react';
import React, { useState } from 'react';
import type { Attachment } from '@/pages/warehouse/service';
import { useAppTheme } from '@/theme/AppTheme';
import { formatAmount } from '@/utils/format';
import { excludeTax, useQuoteDicts, useTaxRates } from '../shared/components';
import {
  CHANNEL_OPTIONS,
  CHANNEL_SUPPLIER,
  CHANNEL_TAOBAO,
  channelLabel,
} from '../shared/constants';
import type { MyQuote, QuoteEntry } from '../shared/service';
import QuoteAttachments, {
  QUOTE_ATTACH_WIDTH,
  QUOTE_MAX_FILES,
} from './QuoteAttachments';
import SupplierSelect from './SupplierSelect';

export interface DraftEntry extends QuoteEntry {
  key: string;
  /** 已上传的附件（保存时转成 attachmentIds） */
  files: Attachment[];
}

let seq = 0;
export const nextEntryKey = () => `q${++seq}`;
export const newEntry = (): DraftEntry => ({
  key: nextEntryKey(),
  channel: CHANNEL_TAOBAO,
  itemCondition: 1,
  unitPrice: null,
  freeShipping: true,
  files: [],
});

/** 含税报价没选税率时按 13%（字典 inquiry_tax_rate 的默认值） */
const DEFAULT_TAX_RATE = 13;

const NOTE_PLACEHOLDER =
  '店家原话、商品链接、需要提醒的情况（价格异常、票种未说明、替代型号等）';
/** 税率下拉里「不含税」的取值（字典税率都是正整数） */
const NO_TAX = -1;
/** 备注框：单行时 44 高（含 1px 边框），与附件缩略图对齐；随内容长高，不限行数 */
const NOTE_BOX: React.CSSProperties = {
  padding: '10px 11px',
  fontSize: 14,
  lineHeight: '22px',
  // 文本框与隐藏文字的折行规则必须一致，否则高度对不上
  whiteSpace: 'pre-wrap',
  wordBreak: 'break-word',
};

/** 这条报价还缺什么；可以提交时为空 */
export const entryError = (e: DraftEntry) => {
  if (e.unitPrice == null) return '请填写单价';
  if (e.channel === CHANNEL_SUPPLIER && !e.supplierId) return '请选择供应商';
  if (e.unitPrice < 0) return '单价不能为负';
  return '';
};

/** 改一条报价；标推荐时其他几条的推荐取消（每个型号只有一条推荐） */
export const patchDraft = (
  drafts: DraftEntry[],
  key: string,
  patch: Partial<DraftEntry>,
): DraftEntry[] =>
  drafts.map((d) =>
    d.key === key
      ? { ...d, ...patch }
      : patch.recommended
        ? { ...d, recommended: false }
        : d,
  );

/** 转成接口的入参 */
export const toEntry = ({ key: _k, files, ...q }: DraftEntry): QuoteEntry => ({
  ...q,
  attachmentIds: files.map((f) => f.id),
});

/** 已保存的回价转成可编辑的草稿 */
export const toDraft = (q: MyQuote): DraftEntry => ({
  key: nextEntryKey(),
  channel: q.channel,
  shopName: q.shopName,
  supplierId: q.supplierId,
  unitPrice: q.unitPrice ?? null,
  taxIncluded: q.taxIncluded,
  taxRate: q.taxIncluded ? Number(q.taxRate) : undefined,
  itemCondition: q.itemCondition || undefined,
  leadTime: q.leadTime,
  note: q.note,
  recommended: q.recommended,
  freeShipping: q.freeShipping !== false,
  files: (q.attachments ?? []) as Attachment[],
});

/**
 * 一条回价的录入卡片：在线录入回价与「补充新渠道」共用。
 * showErrors 为 false 时，还没填内容的卡片不标红。
 */
const QuoteEntryCard: React.FC<{
  value: DraftEntry;
  onChange: (patch: Partial<DraftEntry>) => void;
  /** 不传时不显示删除 */
  onRemove?: () => void;
  /** 能否标推荐：回价需审核的账号由负责人选定，不显示 */
  recommendable?: boolean;
  showErrors?: boolean;
}> = ({ value: d, onChange, onRemove, recommendable, showErrors }) => {
  const { palette } = useAppTheme();
  const { token } = theme.useToken();
  const { conditionOptions, leadTimeOptions } = useQuoteDicts();
  const { taxRateOptions } = useTaxRates();
  const [hoverDel, setHoverDel] = useState(false);
  const err =
    showErrors || d.unitPrice != null || d.shopName ? entryError(d) : '';
  const files = d.files ?? [];
  const label = (text: string, extra?: React.ReactNode) => (
    <span
      style={{
        display: 'flex',
        justifyContent: 'space-between',
        color: palette.mute,
        fontSize: 12,
      }}
    >
      <span>{text}</span>
      {extra && <span>{extra}</span>}
    </span>
  );
  const field = (
    text: string,
    width: number | undefined,
    control: React.ReactNode,
  ) => (
    <div
      style={{
        display: 'grid',
        gap: 6,
        alignContent: 'start',
        ...(width ? { width } : { flex: 1, minWidth: 120 }),
      }}
    >
      {label(text)}
      {control}
    </div>
  );
  return (
    <div
      style={{
        display: 'grid',
        gap: 12,
        padding: '12px 16px 16px',
        borderRadius: 14,
        border: d.recommended
          ? `1.5px solid ${token.colorPrimary}`
          : `1px solid ${palette.hairline}`,
      }}
    >
      {/* 卡片头：推荐、渠道 · 店铺摘要、删除 */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 8,
        }}
      >
        <span
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 10,
            minWidth: 0,
          }}
        >
          {recommendable && (
            <Tooltip title="报给业务员的价格：每个型号标一条；不标时按全新原装里最低价自动推荐">
              <Button
                size="small"
                shape="round"
                color={d.recommended ? 'primary' : 'default'}
                variant={d.recommended ? 'filled' : 'outlined'}
                icon={
                  d.recommended ? <Check size="1em" /> : <Star size="1em" />
                }
                aria-pressed={!!d.recommended}
                onClick={() => onChange({ recommended: !d.recommended })}
              >
                {d.recommended ? '推荐报价' : '设为推荐'}
              </Button>
            </Tooltip>
          )}
          <span
            style={{
              color: palette.mute,
              fontSize: 13,
              overflow: 'hidden',
              textOverflow: 'ellipsis',
              whiteSpace: 'nowrap',
            }}
          >
            {channelLabel(d.channel)}
            {d.shopName ? ` · ${d.shopName}` : ''}
          </span>
        </span>
        {onRemove && (
          <Button
            size="small"
            type="text"
            danger={hoverDel}
            aria-label="删除这条报价"
            icon={<Trash2 size="1em" />}
            onMouseEnter={() => setHoverDel(true)}
            onMouseLeave={() => setHoverDel(false)}
            onClick={onRemove}
          >
            {hoverDel ? '删除这条报价' : null}
          </Button>
        )}
      </div>
      {/* 第 1 行：来源 → 价格 → 交付 */}
      <div
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          gap: 12,
          alignItems: 'start',
        }}
      >
        {field(
          '渠道',
          100,
          <Select
            value={d.channel}
            options={CHANNEL_OPTIONS}
            onChange={(v) =>
              onChange({
                channel: v,
                // 换渠道时清掉供应商，避免把供应商名当店铺名带走
                supplierId: undefined,
                shopName:
                  v === CHANNEL_SUPPLIER || d.channel === CHANNEL_SUPPLIER
                    ? ''
                    : d.shopName,
              })
            }
          />,
        )}
        {field(
          '店铺 / 供应商',
          undefined,
          d.channel === CHANNEL_SUPPLIER ? (
            <SupplierSelect
              value={d.supplierId}
              label={d.shopName}
              status={
                (showErrors || d.unitPrice != null || d.shopName) &&
                !d.supplierId
                  ? 'error'
                  : undefined
              }
              onChange={(supplierId, name) =>
                onChange({
                  supplierId,
                  shopName: name,
                })
              }
            />
          ) : (
            <Input
              placeholder="店铺名称"
              value={d.shopName}
              maxLength={128}
              onChange={(e) =>
                onChange({
                  shopName: e.target.value,
                })
              }
            />
          ),
        )}
        <div style={{ display: 'grid', gap: 6, width: 252 }}>
          {label(
            '单价',
            // 含税时不含税折算放在标签行右侧，不增加控件高度
            d.taxIncluded && d.unitPrice != null && (
              <Tooltip title="比价、推荐与采购成本价都按不含税价">
                <span
                  style={{
                    color: palette.red,
                    fontWeight: 600,
                    whiteSpace: 'nowrap',
                  }}
                >
                  不含税{' '}
                  {formatAmount(
                    excludeTax(d.unitPrice, d.taxRate ?? DEFAULT_TAX_RATE),
                  )}
                </span>
              </Tooltip>
            ),
          )}
          <Space.Compact block>
            <InputNumber
              prefix="CNY"
              precision={2}
              placeholder="如 18.50"
              value={d.unitPrice}
              status={err ? 'error' : undefined}
              style={{ flex: 1 }}
              onChange={(v) => onChange({ unitPrice: v })}
            />
            {/* 是否含税与税率一次选定，切换不会丢失税率 */}
            <Select
              aria-label="税率"
              style={{ width: 110 }}
              value={d.taxIncluded ? (d.taxRate ?? DEFAULT_TAX_RATE) : NO_TAX}
              options={[
                { value: NO_TAX, label: '不含税' },
                ...taxRateOptions.map((o) => ({
                  value: o.value,
                  label: `含税 ${o.label}`,
                })),
              ]}
              onChange={(v) =>
                onChange(
                  v === NO_TAX
                    ? {
                        taxIncluded: false,
                        taxRate: undefined,
                      }
                    : { taxIncluded: true, taxRate: v },
                )
              }
            />
          </Space.Compact>
          {err && (
            <span
              style={{
                color: palette.redInk,
                fontSize: 12,
              }}
            >
              {err}
            </span>
          )}
        </div>
        {field(
          '货况',
          120,
          <Select
            value={d.itemCondition}
            options={conditionOptions}
            onChange={(v) =>
              onChange({
                itemCondition: v,
              })
            }
          />,
        )}
        {field(
          '货期',
          110,
          <Select
            allowClear
            placeholder="选择货期"
            value={d.leadTime || undefined}
            options={leadTimeOptions}
            onChange={(v) =>
              onChange({
                leadTime: v ?? 0,
              })
            }
          />,
        )}
        {field(
          '运费',
          96,
          <Select
            aria-label="运费"
            value={d.freeShipping !== false ? 1 : 0}
            // 不包邮用橙色提醒运费另计
            status={d.freeShipping === false ? 'warning' : undefined}
            options={[
              { value: 1, label: '包邮' },
              {
                value: 0,
                label: <span style={{ color: palette.orange }}>不包邮</span>,
              },
            ]}
            onChange={(v) =>
              onChange({
                freeShipping: v === 1,
              })
            }
          />,
        )}
      </div>
      {/* 第 2 行：备注与附件等高，取较高一侧 */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: `minmax(0, 1fr) ${QUOTE_ATTACH_WIDTH}px`,
          gap: 16,
        }}
      >
        <div
          style={{
            display: 'flex',
            flexDirection: 'column',
            gap: 6,
          }}
        >
          {label('备注', `${(d.note ?? '').length} / 300`)}
          {/* 隐藏的同内容文字撑开高度，文本框叠在上面；随内容长高，不限行数 */}
          <div style={{ display: 'grid', flex: 1 }}>
            <div
              aria-hidden
              style={{
                ...NOTE_BOX,
                // 与文本框的 1px 边框占位一致
                border: '1px solid transparent',
                gridArea: '1 / 1',
                visibility: 'hidden',
              }}
            >
              {/* 为空时按占位文字撑高，窄屏下占位文字折行也不会被裁掉 */}
              {`${d.note || NOTE_PLACEHOLDER} `}
            </div>
            <Input.TextArea
              placeholder={NOTE_PLACEHOLDER}
              value={d.note}
              maxLength={300}
              // 默认 2 行会把行撑高；高度由隐藏文字决定
              rows={1}
              style={{
                ...NOTE_BOX,
                gridArea: '1 / 1',
                height: '100%',
                resize: 'none',
                // 高度随内容，不需要滚动条；滚动条占宽会让折行与隐藏文字不一致
                overflow: 'hidden',
              }}
              onChange={(e) =>
                onChange({
                  note: e.target.value,
                })
              }
            />
          </div>
        </div>
        <div
          style={{
            display: 'grid',
            gap: 6,
            alignContent: 'start',
          }}
        >
          {label('附件', `${files.length} / ${QUOTE_MAX_FILES}`)}
          <QuoteAttachments
            value={files}
            onChange={(list) => onChange({ files: list })}
          />
        </div>
      </div>
    </div>
  );
};

export default QuoteEntryCard;
