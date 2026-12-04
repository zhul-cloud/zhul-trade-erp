import { Link, useParams, useSearchParams } from '@umijs/max';
import React, { useCallback, useEffect, useState } from 'react';
import { PageHeader, ViewTabs } from '@/components/ListLayout';
import { useOnReactivate, usePageTitle } from '@/components/PageTabs/hooks';
import { Card, Pill } from '@/pages/inquiry/shared/components';
import { ErrorHint } from '@/pages/product/components/EmptyHint';
import { useAppTheme } from '@/theme/AppTheme';
import { TABS, taskState } from './components';
import ListingPanel from './ListingPanel';
import { type ListingProduct, listingApi, readBizError } from './service';

/** 运营管理 → 发品任务 → 某商品：页头显示各平台状态，按平台切换处理 */
const ListingProductDetail: React.FC = () => {
  const { palette } = useAppTheme();
  const params = useParams<{ productId: string }>();
  const productId = Number(params.productId);
  const [search, setSearch] = useSearchParams();
  const [data, setData] = useState<ListingProduct>();
  // 标签短名带模块前缀：只写型号时和同型号的视频任务同名（UI-139）
  usePageTitle(
    data ? `发品任务 ${data.model}` : undefined,
    data ? `发品 ${data.model}` : undefined,
  );
  const [error, setError] = useState<string>();

  const load = useCallback(async () => {
    setError(undefined);
    try {
      setData(await listingApi.product(productId));
    } catch (e) {
      setError(readBizError(e).message);
    }
  }, [productId]);

  useEffect(() => {
    load();
  }, [load]);

  // 从其他页面返回时重新取数（audit UI-055）

  useOnReactivate(load);

  if (error) return <ErrorHint page message={error} onRetry={load} />;
  if (!data) return <div style={{ color: palette.sub }}>正在加载…</div>;

  // 默认打开第一个待发布的平台；地址里带 task（独立站每个站点一个任务）或 platform 时打开那个
  const wantedTask = Number(search.get('task'));
  const wanted = search.get('platform');
  const current =
    data.tasks.find((t) => t.id === wantedTask) ??
    data.tasks.find((t) => t.platform === wanted) ??
    data.tasks.find((t) => t.status === 1) ??
    data.tasks[0];
  const label = [data.brand, data.model].filter(Boolean).join(' · ');
  const status = TABS.find((t) => t.key === data.status);

  return (
    <div>
      <PageHeader
        title={label}
        help="本公司 · 每个平台一个店铺，逐个平台复制内容、下载素材，发布后回填链接"
        tags={
          <>
            <Pill tone={status?.tone ?? 'gray'}>{data.statusName}</Pill>
            {data.needMedia && <Pill tone="orange">素材待补</Pill>}
          </>
        }
        // 各平台的状态写在下面的页签上，页头不再重复一排标签（UI-126）
        sub={[data.productName, data.category].filter(Boolean).join(' · ')}
        extra={<Link to={`/operations/products/${productId}`}>去营销任务</Link>}
      />
      {/* 每个平台一份内容，用页签切换；独立站每个站点一个任务 */}
      <ViewTabs
        activeKey={current ? String(current.id) : ''}
        onChange={(id) => setSearch({ task: id }, { replace: true })}
        items={data.tasks.map((t) => ({
          key: String(t.id),
          label: `${t.platformLabel} · ${taskState(t)[1]}`,
        }))}
      />
      {current && (
        <Card>
          <ListingPanel key={current.id} id={current.id} onChanged={load} />
        </Card>
      )}
    </div>
  );
};

export default ListingProductDetail;
