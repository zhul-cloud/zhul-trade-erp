import { App, Button, Input, InputNumber, Modal, Select } from 'antd';
import { Plus, Trash2 } from 'lucide-react';
import React, { useEffect, useState } from 'react';
import { CellAlert } from '@/components/CellAlert';
import { useDirtyClose } from '@/components/ConfirmDanger';
import FieldLabel from '@/components/FieldLabel';
import { BrandSelect } from '@/components/FilterInputs';
import { IconButton } from '@/components/Shell/IconButton';
import { Line, SheetCard } from '@/pages/operations/listings/sheet/cards';
import { PictureUpload } from '@/pages/operations/listings/sheet/parts';
import { readBizError } from '@/pages/operations/listings/sheet/service';
import { brandApi } from '@/pages/product/service';
import type { Attachment } from '@/pages/warehouse/service';
import { useAppTheme } from '@/theme/AppTheme';
import { useBusy } from '@/utils/useBusy';
import {
  type ListingSetting,
  type PlatformSetting,
  type StoreTemplate,
  settingApi,
} from './service';

type RowKey =
  | 'storeName'
  | 'unit'
  | 'freightTemplate'
  | 'shipFrom'
  | 'leads'
  | 'payments'
  | 'samples'
  | 'groups'
  | 'tiers'
  | 'itemCondition'
  | 'brandIds'
  | 'companyIntro'
  | 'companyImages';

const COLS = '130px minmax(0, 1fr) 48px';

export const leadText = (leads: StoreTemplate['leads']) =>
  leads
    .map(
      (l, i) =>
        `${i === 0 ? 1 : leads[i - 1].maxQty + 1}–${l.maxQty} 件 ${l.days} 天`,
    )
    .join('；');

/** 改模板的一行：草稿是整份模板，保存时整份提交 */
const EditModal: React.FC<{
  row?: { key: RowKey; label: string };
  data: ListingSetting;
  platform: PlatformSetting;
  onClose: () => void;
  onSave: (t: StoreTemplate) => Promise<unknown>;
}> = ({ row, data, platform, onClose, onSave }) => {
  const { palette } = useAppTheme();
  const { message } = App.useApp();
  const [d, setD] = useState<StoreTemplate>(platform.template);
  const [brands, setBrands] = useState(data.brands);
  const [images, setImages] = useState<Attachment[]>([]);
  const [dirty, setDirty] = useState(false);
  const [busy, run] = useBusy();
  useEffect(() => {
    if (!row) return;
    setD(platform.template);
    setBrands(data.brands);
    setImages(platform.companyImages);
    setDirty(false);
    // 打开那一刻为准
  }, [row]);
  const set = (patch: Partial<StoreTemplate>) => {
    setD((old) => ({ ...old, ...patch }));
    setDirty(true);
  };
  const close = useDirtyClose({ open: !!row, onClose, dirty, what: '设置' });
  const input = (
    key: 'storeName' | 'unit' | 'saleMode' | 'freightTemplate' | 'shipFrom',
    label: string,
    placeholder?: string,
  ) => (
    <Input
      value={d[key] ?? ''}
      maxLength={100}
      placeholder={placeholder}
      onChange={(e) => set({ [key]: e.target.value })}
      aria-label={label}
    />
  );
  const grid = (columns: string): React.CSSProperties => ({
    display: 'grid',
    gridTemplateColumns: columns,
    gap: 8,
    alignItems: 'center',
  });
  const body = () => {
    switch (row?.key) {
      case 'storeName':
        return input('storeName', '店铺名称');
      case 'unit':
        return (
          <div style={{ display: 'grid', gap: 16 }}>
            <div>
              <FieldLabel required>计量单位</FieldLabel>
              {input('unit', '计量单位', '如 Piece')}
            </div>
            {platform.platform === 'alibaba' && (
              <div>
                <FieldLabel required>售卖方式</FieldLabel>
                {input('saleMode', '售卖方式', '如 按件卖')}
              </div>
            )}
          </div>
        );
      case 'freightTemplate':
        return input('freightTemplate', '运费模板', '平台上的模板名称');
      case 'shipFrom':
        return input('shipFrom', row.label);
      case 'leads':
        return (
          <div style={{ display: 'grid', gap: 12 }}>
            {d.leads.map((l, i) => (
              // biome-ignore lint/suspicious/noArrayIndexKey: 档位没有主键，按顺序编辑
              <div key={i} style={grid('1fr 1fr 32px')}>
                <InputNumber
                  min={1}
                  precision={0}
                  value={l.maxQty}
                  prefix="不超过"
                  suffix="件"
                  onChange={(v) =>
                    set({
                      leads: d.leads.map((x, j) =>
                        j === i ? { ...x, maxQty: v ?? 0 } : x,
                      ),
                    })
                  }
                  style={{ width: '100%' }}
                  aria-label={`第 ${i + 1} 档数量上限`}
                />
                <InputNumber
                  min={1}
                  precision={0}
                  value={l.days}
                  suffix="天"
                  onChange={(v) =>
                    set({
                      leads: d.leads.map((x, j) =>
                        j === i ? { ...x, days: v ?? 0 } : x,
                      ),
                    })
                  }
                  style={{ width: '100%' }}
                  aria-label={`第 ${i + 1} 档天数`}
                />
                <IconButton
                  size={32}
                  label={`删除第 ${i + 1} 档`}
                  icon={<Trash2 size={16} />}
                  onClick={() =>
                    set({ leads: d.leads.filter((_, j) => j !== i) })
                  }
                />
              </div>
            ))}
            {d.leads.length < 3 && (
              <div>
                <Button
                  icon={<Plus size="1em" />}
                  onClick={() =>
                    set({
                      leads: [
                        ...d.leads,
                        {
                          maxQty:
                            (d.leads[d.leads.length - 1]?.maxQty ?? 0) + 5,
                          days: 7,
                        },
                      ],
                    })
                  }
                >
                  添加一档
                </Button>
              </div>
            )}
          </div>
        );
      case 'payments':
        return (
          <Select
            mode="tags"
            value={d.payments}
            onChange={(payments) => set({ payments })}
            placeholder="输入后按回车，如 T/T"
            style={{ width: '100%' }}
            aria-label="支付方式"
          />
        );
      case 'samples':
        return (
          <Select
            value={d.samples || undefined}
            onChange={(samples) => set({ samples })}
            options={['是', '否'].map((v) => ({
              value: v,
              label: v === '是' ? '提供' : '不提供',
            }))}
            style={{ width: '100%' }}
            aria-label="样品"
          />
        );
      case 'groups':
        return (
          <div style={{ display: 'grid', gap: 12 }}>
            {platform.mappings.map((m) => (
              <div key={m.erpCategoryId} style={grid('150px 1fr')}>
                <span>{m.erpCategoryName}</span>
                <Input
                  value={d.groups[m.erpCategoryId] ?? ''}
                  maxLength={100}
                  placeholder="店铺里的分组路径"
                  onChange={(e) =>
                    set({
                      groups: {
                        ...d.groups,
                        [m.erpCategoryId]: e.target.value,
                      },
                    })
                  }
                  aria-label={`${m.erpCategoryName} 的分组`}
                />
              </div>
            ))}
          </div>
        );
      case 'tiers':
        return (
          <div style={{ display: 'grid', gap: 12 }}>
            {d.tiers.map((t, i) => (
              // biome-ignore lint/suspicious/noArrayIndexKey: 档位没有主键，按顺序编辑
              <div key={i} style={grid('1fr 1fr 32px')}>
                <InputNumber
                  min={1}
                  precision={0}
                  value={t.minQty}
                  prefix="从"
                  suffix="件起"
                  onChange={(v) =>
                    set({
                      tiers: d.tiers.map((x, j) =>
                        j === i ? { ...x, minQty: v ?? 0 } : x,
                      ),
                    })
                  }
                  style={{ width: '100%' }}
                  aria-label={`第 ${i + 1} 档起始数量`}
                />
                <InputNumber
                  min={0}
                  max={99}
                  precision={2}
                  value={t.discount}
                  prefix="优惠"
                  suffix="%"
                  onChange={(v) =>
                    set({
                      tiers: d.tiers.map((x, j) =>
                        j === i ? { ...x, discount: v ?? 0 } : x,
                      ),
                    })
                  }
                  style={{ width: '100%' }}
                  aria-label={`第 ${i + 1} 档优惠`}
                />
                <IconButton
                  size={32}
                  label={`删除第 ${i + 1} 档`}
                  icon={<Trash2 size={16} />}
                  onClick={() =>
                    set({ tiers: d.tiers.filter((_, j) => j !== i) })
                  }
                />
              </div>
            ))}
            {d.tiers.length < platform.maxTiers && (
              <div>
                <Button
                  icon={<Plus size="1em" />}
                  onClick={() => {
                    const last = d.tiers[d.tiers.length - 1];
                    set({
                      tiers: [
                        ...d.tiers,
                        last
                          ? {
                              minQty: last.minQty + 5,
                              discount: Number(last.discount) + 1,
                            }
                          : { minQty: 1, discount: 0 },
                      ],
                    });
                  }}
                >
                  添加一档
                </Button>
              </div>
            )}
            <div style={{ fontSize: 13, color: palette.mute }}>
              {platform.label}最多 {platform.maxTiers} 档，数量和优惠逐档增加
            </div>
          </div>
        );
      case 'itemCondition':
        return (
          <Select
            value={d.itemCondition}
            onChange={(itemCondition) => set({ itemCondition })}
            options={data.conditions.map((c) => ({
              value: c.id,
              label: c.name,
            }))}
            style={{ width: '100%' }}
            aria-label="默认成色"
          />
        );
      case 'brandIds':
        return (
          <div style={{ display: 'grid', gap: 12 }}>
            {d.brandIds.map((id) => (
              <div key={id} style={grid('1fr 32px')}>
                <span>{brands.find((b) => b.id === id)?.name ?? id}</span>
                <IconButton
                  size={32}
                  label={`删除 ${brands.find((b) => b.id === id)?.name ?? ''}`}
                  icon={<Trash2 size={16} />}
                  onClick={() =>
                    set({ brandIds: d.brandIds.filter((x) => x !== id) })
                  }
                />
              </div>
            ))}
            <BrandPicker
              exclude={d.brandIds}
              onPick={(b) => {
                setBrands((old) => [...old, b]);
                set({ brandIds: [...d.brandIds, b.id] });
              }}
            />
            <div style={{ fontSize: 13, color: palette.mute }}>
              只加平台上已经通过授权的品牌；其他品牌的商品，品牌栏留空
            </div>
          </div>
        );
      case 'companyIntro':
        return (
          <Input.TextArea
            autoSize={{ minRows: 8, maxRows: 18 }}
            value={d.companyIntro ?? ''}
            count={{ show: true, max: 2000 }}
            placeholder="英文"
            onChange={(e) => set({ companyIntro: e.target.value })}
            aria-label="公司介绍"
          />
        );
      case 'companyImages':
        return (
          <PictureUpload
            ownerType="LISTING_STORE"
            value={images}
            max={20}
            hint="会和商品图片一起打进下载包"
            onChange={(list) => {
              setImages(list);
              set({ companyImages: list.map((a) => a.id) });
            }}
          />
        );
      default:
        return null;
    }
  };
  return (
    <Modal
      open={!!row}
      width={560}
      mask={{ closable: false }}
      title={`${platform.label} · ${row?.label ?? ''}`}
      okText="保存"
      confirmLoading={busy}
      onCancel={close}
      onOk={run(async () => {
        try {
          await onSave(d);
          onClose();
        } catch (e) {
          message.error(readBizError(e).message);
        }
      })}
    >
      {body()}
    </Modal>
  );
};

const BrandPicker: React.FC<{
  exclude: number[];
  onPick: (b: { id: number; name: string }) => void;
}> = ({ exclude, onPick }) => {
  const { message } = App.useApp();
  return (
    <BrandSelect
      value={undefined}
      placeholder="添加品牌"
      onChange={async (v) => {
        if (v === undefined) return;
        try {
          const b = (await brandApi.options()).find((x) => x.id === Number(v));
          if (b && !exclude.includes(b.id))
            onPick({ id: b.id, name: b.brandName });
        } catch (e) {
          message.error(readBizError(e).message);
        }
      }}
    />
  );
};

/** 店铺模板（原型 L11）：每个平台一份，全店商品共用 */
export const TemplateTab: React.FC<{
  data: ListingSetting;
  platform: string;
  onPlatform: (p: string) => void;
  onChanged: (d: ListingSetting) => void;
}> = ({ data, platform, onPlatform, onChanged }) => {
  const { palette } = useAppTheme();
  const { message } = App.useApp();
  const [editing, setEditing] = useState<{ key: RowKey; label: string }>();
  const p =
    data.platforms.find((x) => x.platform === platform) ?? data.platforms[0];
  const t = p.template;
  const alibaba = p.platform === 'alibaba';
  const unset = <CellAlert>没有设置</CellAlert>;
  const groups = p.mappings.filter((m) => t.groups[m.erpCategoryId]).length;
  const trade: [RowKey, string, React.ReactNode][] = [
    ['storeName', '店铺名称', t.storeName || unset],
    [
      'unit',
      alibaba ? '单位、售卖方式' : '计量单位',
      t.unit
        ? [t.unit, alibaba && (t.saleMode || '售卖方式没有设置')]
            .filter(Boolean)
            .join(' · ')
        : unset,
    ],
    ['freightTemplate', '运费模板', t.freightTemplate || unset],
    ['shipFrom', alibaba ? '发货地' : '港口', t.shipFrom || unset],
    ['leads', '发货期', t.leads.length ? leadText(t.leads) : unset],
    [
      'samples',
      '样品',
      t.samples ? (t.samples === '是' ? '提供' : '不提供') : unset,
    ],
    [
      'groups',
      '店内分组',
      groups === p.mappings.length
        ? `${groups} 个品类都已设置`
        : unsetGroups(p.mappings.length - groups),
    ],
  ];
  if (!alibaba)
    trade.splice(5, 0, [
      'payments',
      '支付方式',
      t.payments.length ? t.payments.join('、') : unset,
    ]);
  const content: [RowKey, string, React.ReactNode][] = [
    [
      'itemCondition',
      '默认成色',
      data.conditions.find((c) => c.id === t.itemCondition)?.name ?? unset,
    ],
    [
      'brandIds',
      '已授权品牌',
      t.brandIds.length
        ? t.brandIds
            .map((id) => data.brands.find((b) => b.id === id)?.name ?? id)
            .join('、')
        : '没有，品牌栏都留空',
    ],
    [
      'companyIntro',
      '公司介绍',
      t.companyIntro ? `英文 ${t.companyIntro.length} 字符` : '没有',
    ],
    [
      'companyImages',
      '公司图片',
      p.companyImages.length ? `${p.companyImages.length} 张` : '没有',
    ],
  ];
  const lines = (rows: typeof trade) =>
    rows.map(([key, label, value], i) => (
      <Line key={key} columns={COLS} last={i === rows.length - 1}>
        <span style={{ color: palette.mute }}>{label}</span>
        <span style={{ color: palette.ink, overflowWrap: 'anywhere' }}>
          {value}
        </span>
        <span style={{ textAlign: 'end' }}>
          {data.canEdit && (
            <button
              type="button"
              className="zhul-link"
              aria-label={`修改 ${label}`}
              onClick={() => setEditing({ key, label })}
            >
              修改
            </button>
          )}
        </span>
      </Line>
    ));
  return (
    <div style={{ display: 'grid', gap: 16 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
        <span style={{ color: palette.sub }}>店铺</span>
        <Select
          value={p.platform}
          onChange={onPlatform}
          options={data.platforms.map((x) => ({
            value: x.platform,
            label: [x.label, x.template.storeName].filter(Boolean).join(' · '),
          }))}
          style={{ width: 280 }}
          aria-label="店铺"
        />
      </div>
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(400px, 1fr))',
          gap: 16,
          alignItems: 'start',
        }}
      >
        <SheetCard title="交易与物流">{lines(trade)}</SheetCard>
        <div style={{ display: 'grid', gap: 16 }}>
          <SheetCard
            title="阶梯价"
            extra={
              data.canEdit && (
                <button
                  type="button"
                  className="zhul-link"
                  onClick={() => setEditing({ key: 'tiers', label: '阶梯价' })}
                >
                  修改阶梯价
                </button>
              )
            }
          >
            {t.tiers.length === 0 && (
              <Line columns="1fr" last>
                <span style={{ color: palette.sub }}>
                  没有设置，只按 1 件的价格发布
                </span>
              </Line>
            )}
            {t.tiers.map((x, i) => (
              <Line
                key={x.minQty}
                columns={COLS}
                last={i === t.tiers.length - 1}
              >
                <span className="num" style={{ color: palette.mute }}>
                  {x.minQty} 件起
                </span>
                <span className="num">
                  {Number(x.discount)
                    ? `优惠 ${Number(x.discount)}%`
                    : '不优惠'}
                </span>
              </Line>
            ))}
          </SheetCard>
          <SheetCard title="内容">{lines(content)}</SheetCard>
        </div>
      </div>
      <EditModal
        row={editing}
        data={data}
        platform={p}
        onClose={() => setEditing(undefined)}
        onSave={async (next) => {
          onChanged(await settingApi.saveTemplate(p.platform, next));
          message.success('已保存');
        }}
      />
    </div>
  );
};

const unsetGroups = (n: number) => <CellAlert>{n} 个品类没有设置</CellAlert>;
