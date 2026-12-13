import { request } from '@umijs/max';
import type { SelectProps } from 'antd';
import { Button, Input, InputNumber, Select, Space } from 'antd';
import { Trash2 } from 'lucide-react';
import React, { useEffect, useState } from 'react';
import { useAppTheme } from '@/theme/AppTheme';

/**
 * 费用类型字典（openspec fee-type-dictionary，BUS-114）：报价单、PI、销售订单的费用行选「销售费用类型」，
 * 采购订单选「采购费用类型」。系统内显示中文名，客户单据印对客名称（英文）。
 */
export const DICT_SALES_FEE_TYPE = 'sales_fee_type';
export const DICT_PURCHASE_FEE_TYPE = 'purchase_fee_type';

/** 「其他」类：手填名称 */
export const OTHER_FEE_CODES = ['OTHER', 'OTHER_FEE', 'OTHER_DISCOUNT'];
export const isOtherFee = (code?: string) =>
  !!code && OTHER_FEE_CODES.includes(code);

/** 销售费用行的代收款（不选类型）：下拉里固定一项 */
const COLLECTION = '__COLLECTION__';
const FEE_NORMAL = 1;
const FEE_COLLECTION = 2;

export interface FeeType {
  code: string;
  /** 中文名 */
  name: string;
  /** 英文名：销售类型的对客名称默认值 */
  en: string;
  /** 采购类型的方向：1-费用、2-优惠 */
  direction: number;
}

const cache = new Map<string, Promise<FeeType[]>>();

const loadTypes = (dictType: string) => {
  let p = cache.get(dictType);
  if (!p) {
    p = Promise.resolve()
      .then(() =>
        request<{
          data: {
            itemCode: string;
            itemName: string;
            itemNameEn?: string;
            itemValue?: string;
            status: number;
          }[];
        }>('/api/v1/system/dict-items', { params: { dictType } }),
      )
      .then((res) =>
        (res?.data ?? [])
          .filter((d) => d.status === 1)
          .map((d) => ({
            code: d.itemCode,
            name: d.itemName,
            en: d.itemNameEn ?? '',
            direction: Number(d.itemValue) === 2 ? 2 : 1,
          })),
      );
    p.catch(() => cache.delete(dictType));
    cache.set(dictType, p);
  }
  return p;
};

/** 启用的费用类型（按字典排序）；页面生命周期内只请求一次 */
export const useFeeTypes = (dictType: string) => {
  const [types, setTypes] = useState<FeeType[]>([]);
  useEffect(() => {
    let alive = true;
    loadTypes(dictType)
      .then((t) => alive && setTypes(t))
      // lint-ui-ignore swallow-error: 字典是下拉选项，取不到时选项为空，保存时后端会报错
      .catch(() => alive && setTypes([]));
    return () => {
      alive = false;
    };
  }, [dictType]);
  return types;
};

/** 系统内显示的费用名：中文名，没有（代收款行、历史数据）时用保存的名称 */
export const feeLabelOf = (f: { feeLabel?: string; feeName: string }) =>
  f.feeLabel || f.feeName;

/**
 * 版本对比用：费用行按「中文名（对客名称）」对应，同名的多行按出现次序加「#2」区分，
 * 只改对客名称也看得出来
 */
export const feeAmountsByName = (
  fees: { feeLabel?: string; feeName: string; amount: number | null }[],
) => {
  const map = new Map<string, number | null>();
  for (const f of fees) {
    const label = feeLabelOf(f);
    const base = label === f.feeName ? label : `${label}（${f.feeName}）`;
    let key = base;
    for (let n = 2; map.has(key); n++) key = `${base} #${n}`;
    map.set(key, f.amount);
  }
  return map;
};

/** 详情里的费用名：中文名后面用灰字带上对客名称（印在客户单据上的文字） */
export const FeeName: React.FC<{
  fee: { feeLabel?: string; feeName: string };
  suffix?: React.ReactNode;
}> = ({ fee, suffix }) => {
  const { palette } = useAppTheme();
  const label = feeLabelOf(fee);
  return (
    <span
      style={{
        display: 'inline-flex',
        alignItems: 'baseline',
        gap: 6,
        minWidth: 0,
      }}
    >
      <span style={{ flexShrink: 0 }}>{label}</span>
      {suffix}
      {label !== fee.feeName && (
        <span
          title={fee.feeName}
          style={{
            fontSize: 12,
            color: palette.mute,
            overflow: 'hidden',
            textOverflow: 'ellipsis',
            whiteSpace: 'nowrap',
          }}
        >
          {fee.feeName}
        </span>
      )}
    </span>
  );
};

// ---------------------------------------------------------------- 销售费用行编辑

export interface SalesFeeRow {
  key: number;
  feeCode: string;
  /** 中文名：「其他」手填，其余为类型名（选类型时带出） */
  feeLabel: string;
  /** 对客名称；代收款行为名称 */
  feeName: string;
  amount: number | null;
  /** 1-普通费用、2-代收款（只有 PI、订单有） */
  feeType?: number;
  remark?: string;
}

let rowSeq = 0;

/** 详情里的费用行转成编辑行；没有类型的普通费用（历史数据）按「其他」处理 */
export const toSalesFeeRow = (f: {
  feeCode?: string;
  feeLabel?: string;
  feeName: string;
  amount: number | null;
  feeType?: number;
  remark?: string;
}): SalesFeeRow => {
  const collection = f.feeType === FEE_COLLECTION;
  return {
    key: ++rowSeq,
    feeCode: collection ? '' : f.feeCode || 'OTHER',
    feeLabel: collection ? '' : f.feeLabel || (f.feeCode ? '' : f.feeName),
    feeName: f.feeName,
    amount: f.amount,
    feeType: f.feeType ?? FEE_NORMAL,
    remark: f.remark,
  };
};

/** 新加的费用行：默认第一个有英文名的类型（一般是运费） */
export const newSalesFeeRow = (types: FeeType[]): SalesFeeRow => {
  const t = types.find((x) => !isOtherFee(x.code) && x.en) ?? types[0];
  return {
    key: ++rowSeq,
    feeCode: t?.code ?? 'OTHER',
    feeLabel: t && !isOtherFee(t.code) ? t.name : '',
    feeName: t?.en ?? '',
    amount: null,
    feeType: FEE_NORMAL,
    remark: '',
  };
};

/** 行上缺的必填项：「其他」的中文名、对客名称（代收款为名称） */
export const salesFeeRowError = (r: SalesFeeRow) => {
  if (
    r.feeType !== FEE_COLLECTION &&
    isOtherFee(r.feeCode) &&
    !r.feeLabel.trim()
  )
    return '请填写费用名称';
  if (!r.feeName.trim())
    return r.feeType === FEE_COLLECTION ? '请填写代收款名称' : '请填写对客名称';
  return '';
};

/** 保存请求里的费用行 */
export const salesFeePayload = (r: SalesFeeRow) =>
  r.feeType === FEE_COLLECTION
    ? { feeName: r.feeName.trim(), feeType: FEE_COLLECTION }
    : {
        feeCode: r.feeCode,
        feeLabel: isOtherFee(r.feeCode) ? r.feeLabel.trim() : undefined,
        feeName: r.feeName.trim(),
        feeType: FEE_NORMAL,
      };

export const SalesFeeRows: React.FC<{
  rows: SalesFeeRow[];
  onChange: (rows: SalesFeeRow[]) => void;
  currency?: string;
  /** 对客名称印在哪张单据上，表头写「印在 X 上」 */
  docName: string;
  /** PI、订单可以加代收款 */
  allowCollection?: boolean;
  /** 点过保存后才标出缺的必填项 */
  showErrors?: boolean;
}> = ({ rows, onChange, currency, docName, allowCollection, showErrors }) => {
  const { palette } = useAppTheme();
  const types = useFeeTypes(DICT_SALES_FEE_TYPE);
  const update = (key: number, patch: Partial<SalesFeeRow>) =>
    onChange(rows.map((r) => (r.key === key ? { ...r, ...patch } : r)));
  const option = (value: string, name: string, desc: string) => ({
    value,
    label: name,
    desc,
  });
  const typeOptions = types.map((t) =>
    option(t.code, t.name, isOtherFee(t.code) ? '手填名称' : t.en),
  );
  const options: SelectProps['options'] = allowCollection
    ? [
        { label: '费用', options: typeOptions },
        {
          label: '不计入销售额',
          options: [option(COLLECTION, '代收款', '收到后转回客户')],
        },
      ]
    : typeOptions;
  const grid = 'minmax(0, 128px) minmax(0, 1fr) minmax(0, 128px) 32px';
  const head = { fontSize: 12, color: palette.mute };
  if (rows.length === 0) return null;
  return (
    <div style={{ display: 'grid', gap: 8 }}>
      <div style={{ display: 'grid', gridTemplateColumns: grid, gap: 8 }}>
        <span style={head}>类型</span>
        <span style={head}>
          对客名称
          <span style={{ color: palette.faint }}> · 印在{docName}上</span>
        </span>
        <span style={head}>金额</span>
      </div>
      {rows.map((r) => {
        const collection = r.feeType === FEE_COLLECTION;
        const other = !collection && isOtherFee(r.feeCode);
        const err = showErrors ? salesFeeRowError(r) : '';
        const labelErr = err === '请填写费用名称';
        const nameErr = !!err && !labelErr;
        // 停用的类型不在下拉里：仍显示原中文名
        const known = collection || types.some((t) => t.code === r.feeCode);
        return (
          <div key={r.key} style={{ display: 'grid', gap: 4 }}>
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: grid,
                gap: 8,
                alignItems: 'center',
              }}
            >
              <Select
                value={collection ? COLLECTION : r.feeCode}
                options={options}
                labelRender={() =>
                  collection
                    ? '代收款'
                    : known
                      ? types.find((t) => t.code === r.feeCode)?.name
                      : r.feeLabel || r.feeName
                }
                optionRender={(o) => (
                  <div
                    style={{ display: 'flex', gap: 8, alignItems: 'baseline' }}
                  >
                    <span>{o.label}</span>
                    <span
                      style={{
                        marginLeft: 'auto',
                        fontSize: 12,
                        color: palette.mute,
                      }}
                    >
                      {(o.data as { desc?: string }).desc}
                    </span>
                  </div>
                )}
                popupMatchSelectWidth={260}
                onChange={(v: string) => {
                  if (v === COLLECTION) {
                    update(r.key, {
                      feeCode: '',
                      feeLabel: '',
                      feeType: FEE_COLLECTION,
                    });
                    return;
                  }
                  const t = types.find((x) => x.code === v);
                  const wasDefault =
                    !r.feeName.trim() ||
                    types.some((x) => x.en && x.en === r.feeName);
                  update(r.key, {
                    feeCode: v,
                    feeLabel: isOtherFee(v) ? '' : (t?.name ?? ''),
                    feeType: FEE_NORMAL,
                    // 对客名称还是上个类型的默认英文名时，换成新类型的；改过的保留
                    feeName:
                      wasDefault && t?.en ? t.en : wasDefault ? '' : r.feeName,
                  });
                }}
                aria-label="费用类型"
              />
              <Input
                value={r.feeName}
                maxLength={64}
                status={nameErr ? 'error' : undefined}
                placeholder={collection ? '如 Other Charges' : '对客名称'}
                onChange={(e) => update(r.key, { feeName: e.target.value })}
                aria-label={collection ? '代收款名称' : '对客名称'}
              />
              <InputNumber
                style={{ width: '100%' }}
                prefix={currency}
                min={0}
                precision={2}
                value={r.amount}
                onChange={(v) => update(r.key, { amount: v })}
                aria-label="费用金额"
              />
              <Button
                type="text"
                icon={<Trash2 size="1em" />}
                aria-label="删除费用行"
                onClick={() => onChange(rows.filter((x) => x.key !== r.key))}
              />
            </div>
            {other && (
              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'minmax(0, 1fr) 168px',
                  gap: 8,
                }}
              >
                <Space.Compact block>
                  <Space.Addon status={labelErr ? 'error' : undefined}>
                    <span style={{ color: palette.redInk }}>*</span> 中文名
                  </Space.Addon>
                  <Input
                    value={r.feeLabel}
                    maxLength={32}
                    status={labelErr ? 'error' : undefined}
                    placeholder="系统里显示的名称，如 包装费"
                    onChange={(e) =>
                      update(r.key, { feeLabel: e.target.value })
                    }
                    aria-label="费用中文名"
                  />
                </Space.Compact>
              </div>
            )}
            {err && (
              <div role="alert" style={{ fontSize: 12, color: palette.redInk }}>
                {err}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
};
