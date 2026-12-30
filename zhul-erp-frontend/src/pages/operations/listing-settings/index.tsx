import { useSearchParams } from '@umijs/max';
import { Alert, App, Skeleton } from 'antd';
import React, { useCallback, useEffect, useState } from 'react';
import { CellAlert } from '@/components/CellAlert';
import { PageHeader, ViewTabs } from '@/components/ListLayout';
import { useOnReactivate } from '@/components/PageTabs/hooks';
import { Line, SheetCard } from '@/pages/operations/listings/sheet/cards';
import { PackModal } from '@/pages/operations/listings/sheet/dialogs';
import {
  readBizError,
  type SheetPack,
} from '@/pages/operations/listings/sheet/service';
import { ErrorHint } from '@/pages/product/components/EmptyHint';
import { useAppTheme } from '@/theme/AppTheme';
import { CategoryTab } from './CategoryTab';
import {
  type ListingSetting,
  type PackageDefault,
  type SettingTab,
  settingApi,
} from './service';
import { TemplateTab } from './TemplateTab';

const COLS = 'minmax(160px, 1fr) repeat(4, 110px) 64px';

/** 默认包装：仓库没有实测时先用它，发品单上标「估算」 */
const PackageTab: React.FC<{
  data: ListingSetting;
  onChanged: (d: ListingSetting) => void;
}> = ({ data, onChanged }) => {
  const { palette } = useAppTheme();
  const { message } = App.useApp();
  const [editing, setEditing] = useState<{
    row: PackageDefault;
    value?: SheetPack;
  }>();
  // 所属一级品类也在列表里时，缩进在它下面
  const nested = (p: PackageDefault) =>
    data.packages.find((x) => x.erpCategoryId === p.parentId);
  const cells = (p: PackageDefault) => [
    p.weightKg,
    p.lengthCm,
    p.widthCm,
    p.heightCm,
  ];
  return (
    <SheetCard title="默认包装" meta="仓库没有实测数据时先用，发品单上标为估算">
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
        {['品类', '毛重 kg', '长 cm', '宽 cm', '高 cm'].map((h, i) => (
          <span key={h} style={{ textAlign: i ? 'end' : 'start' }}>
            {h}
          </span>
        ))}
      </div>
      {data.packages.map((p, i) => (
        <Line
          key={p.erpCategoryId}
          columns={COLS}
          last={i === data.packages.length - 1}
        >
          <span
            style={{
              color: palette.ink,
              paddingInlineStart: nested(p) ? 20 : 0,
            }}
          >
            {p.erpCategoryName}
          </span>
          {cells(p).map((v, j) => (
            // biome-ignore lint/suspicious/noArrayIndexKey: 固定四列
            <span key={j} className="num" style={{ textAlign: 'end' }}>
              {v == null ? (
                j === 0 ? (
                  nested(p)?.weightKg != null ? (
                    <span style={{ color: palette.mute }}>用一级品类的</span>
                  ) : (
                    <CellAlert>没有设置</CellAlert>
                  )
                ) : (
                  '—'
                )
              ) : (
                Number(v)
              )}
            </span>
          ))}
          <span style={{ textAlign: 'end' }}>
            {data.canEdit && (
              <button
                type="button"
                className="zhul-link"
                aria-label={`修改 ${p.erpCategoryName} 的默认包装`}
                onClick={() =>
                  setEditing({
                    row: p,
                    value:
                      p.weightKg == null
                        ? undefined
                        : {
                            weightKg: String(p.weightKg),
                            lengthCm: String(p.lengthCm),
                            widthCm: String(p.widthCm),
                            heightCm: String(p.heightCm),
                          },
                  })
                }
              >
                {p.weightKg == null ? '填写' : '修改'}
              </button>
            )}
          </span>
        </Line>
      ))}
      <PackModal
        open={!!editing}
        title={`${editing?.row.erpCategoryName ?? ''}的默认包装`}
        value={editing?.value}
        hint="填带外包装的毛重和尺寸，不是商品本体"
        onClose={() => setEditing(undefined)}
        onSave={async (v) => {
          if (!editing) return;
          onChanged(await settingApi.savePackage(editing.row.erpCategoryId, v));
          message.success('已保存');
        }}
      />
    </SheetCard>
  );
};

/** 缺口按「页签 + 平台」合成一条：横幅只说去哪里补，缺哪几行在页签里标出 */
export const gapGroups = (data: ListingSetting) => {
  const groups = new Map<
    string,
    { tab: SettingTab; platform?: string | null; focus?: number; n: number }
  >();
  for (const g of data.gaps) {
    const key = `${g.tab}-${g.platform ?? ''}`;
    const old = groups.get(key);
    if (old) old.n += 1;
    else
      groups.set(key, {
        tab: g.tab,
        platform: g.platform,
        focus: g.erpCategoryId ?? undefined,
        n: 1,
      });
  }
  return [...groups.values()].map((g) => {
    const p = data.platforms.find((x) => x.platform === g.platform);
    return {
      ...g,
      text:
        g.tab === 'template'
          ? `${p?.label}店铺模板缺 ${p?.missing.length} 项`
          : g.tab === 'package'
            ? `${g.n} 个品类缺默认包装`
            : `${p?.label} ${g.n} 个品类缺属性表`,
    };
  });
};

/** 运营管理 → 发品设置：平台类目与属性、店铺模板、默认包装 */
const ListingSettings: React.FC = () => {
  const { palette } = useAppTheme();
  const [search, setSearch] = useSearchParams();
  const [data, setData] = useState<ListingSetting>();
  const [error, setError] = useState<string>();
  const [focus, setFocus] = useState<number>();
  const load = useCallback(async () => {
    try {
      setData(await settingApi.view());
      setError(undefined);
    } catch (e) {
      setError(readBizError(e).message);
    }
  }, []);
  useEffect(() => {
    load();
  }, [load]);
  useOnReactivate(load);
  const tab = (search.get('tab') as SettingTab | null) ?? 'category';
  const platform = search.get('platform') ?? 'alibaba';
  const go = (next: { tab?: string; platform?: string }) =>
    setSearch({ tab, platform, ...next }, { replace: true });
  if (error) return <ErrorHint page message={error} onRetry={load} />;
  if (!data) return <Skeleton active />;
  return (
    <div>
      <PageHeader
        help={
          '这里设好的内容，发品单自动带上。\n类目与属性：公司品类对应哪个平台类目、这个类目有哪些属性\n店铺模板：全店共用的运费、发货期、阶梯价、公司介绍\n默认包装：没有仓库实测时先用的毛重和尺寸'
        }
      />
      {data.gaps.length > 0 && (
        <Alert
          type="warning"
          showIcon
          style={{ marginBottom: 16 }}
          title="有设置没填完，相关商品不能审核"
          description={
            <span
              style={{
                display: 'inline-flex',
                flexWrap: 'wrap',
                gap: '4px 20px',
              }}
            >
              {gapGroups(data).map((g) => (
                <button
                  key={g.text}
                  type="button"
                  className="zhul-link"
                  style={{
                    textAlign: 'start',
                    color: palette.ink,
                    textDecoration: 'underline',
                  }}
                  onClick={() => {
                    setFocus(g.focus);
                    go({ tab: g.tab, platform: g.platform ?? platform });
                  }}
                >
                  {g.text}
                </button>
              ))}
            </span>
          }
        />
      )}
      <ViewTabs
        activeKey={tab}
        onChange={(t) => go({ tab: t })}
        items={[
          { key: 'category', label: '类目与属性' },
          { key: 'template', label: '店铺模板' },
          { key: 'package', label: '默认包装' },
        ]}
      />
      {tab === 'template' ? (
        <TemplateTab
          data={data}
          platform={platform}
          onPlatform={(p) => go({ platform: p })}
          onChanged={setData}
        />
      ) : tab === 'package' ? (
        <PackageTab data={data} onChanged={setData} />
      ) : (
        <CategoryTab
          data={data}
          platform={platform}
          onPlatform={(p) => go({ platform: p })}
          focus={focus}
          onChanged={load}
        />
      )}
    </div>
  );
};

export default ListingSettings;
