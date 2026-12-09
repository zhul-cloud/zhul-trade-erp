import { history, useParams } from '@umijs/max';
import type { TableColumnsType } from 'antd';
import { Alert, Button, Table } from 'antd';
import { Upload } from 'lucide-react';
import React, { useCallback, useEffect, useState } from 'react';
import { CopyText } from '@/components/CopyText';
import EllipsisText from '@/components/EllipsisText';
import { PageHeader, ViewTabs } from '@/components/ListLayout';
import { useOnReactivate, usePageTitle } from '@/components/PageTabs/hooks';
import { Card } from '@/pages/inquiry/shared/components';
import { EmptyHint, ErrorHint } from '@/pages/product/components/EmptyHint';
import { Pill } from '@/pages/product/components/Pills';
import { UploadDrawer } from '@/pages/product/fact-tasks/UploadDrawer';
import { ImportRecordList } from '@/pages/product/products/cards/ImportRecords';
import {
  FactsSummary,
  factsStage,
  factsVerified,
  MarketingDownload,
  PLATFORM_META,
  PlatformChips,
  PlatformPanel,
  useDownloadPackage,
  useProductContent,
} from '@/pages/product/products/cards/SeoCard';
import {
  type MarketingPlatform,
  type Product,
  type ProductContent,
  productApi,
  readBizError,
} from '@/pages/product/service';
import { useAppTheme } from '@/theme/AppTheme';
import { categoryLabel } from '@/utils/categoryName';
import { tableScrollX } from '@/utils/tableScroll';

type Tab = 'keywords' | MarketingPlatform | 'records';
type LibraryKeyword = NonNullable<ProductContent['keywordLibrary']>[number];

const TIERS: Record<number, { label: string; tone: 'gray' | 'mute' }> = {
  1: { label: '核心', tone: 'gray' },
  2: { label: '主要', tone: 'gray' },
  3: { label: '长尾', tone: 'mute' },
};

/**
 * 依据里的资料包内部编号（「资料包S01 」「资料包F04 」）不给用户看，只留资料名称（UI-139 第 6 批 C17）。
 * 后端把编号换成名称时连前缀一起去掉之后，这里就不再命中。
 */
const basisText = (basis: string) =>
  basis.replace(/资料包\s*[A-Z]\d+\s*/g, '').trim();

/** 关键词库：本公司这个型号的关键词总库，按档位、库内顺序，标出选用平台与没被选用的词 */
const KeywordLibrary: React.FC<{ data: ProductContent }> = ({ data }) => {
  const { palette } = useAppTheme();
  const rows = data.keywordLibrary ?? [];
  const count = (tier: number) => rows.filter((k) => k.tier === tier).length;
  const unused = rows.filter((k) => k.platforms.length === 0).length;
  const columns: TableColumnsType<LibraryKeyword> = [
    {
      title: '档位',
      dataIndex: 'tier',
      width: 90,
      render: (t: number) => <Pill tone={TIERS[t].tone}>{TIERS[t].label}</Pill>,
    },
    {
      title: '关键词',
      width: 240,
      dataIndex: 'keyword',
      render: (v: string, k) => (
        <span>
          <CopyText text={v}>
            <b>{v}</b>
          </CopyText>
          {/* 依据由后端把资料包编号换成名称（S01 发布者、F01 项目），较长：单行省略，悬停看全文 */}
          {k.basis && (
            <div style={{ fontSize: 12, color: palette.mute }}>
              <EllipsisText text={`依据：${basisText(k.basis)}`} />
            </div>
          )}
        </span>
      ),
    },
    {
      title: '分类',
      dataIndex: 'category',
      width: 140,
      render: (v?: string) => v || '—',
    },
    {
      title: '搜索意图',
      dataIndex: 'intent',
      width: 180,
      render: (v?: string) => (
        <span style={{ color: palette.sub }}>{v || '—'}</span>
      ),
    },
    {
      title: '选用平台',
      key: 'platforms',
      width: 220,
      render: (_, k) =>
        k.platforms.length ? (
          <span style={{ display: 'inline-flex', gap: 6, flexWrap: 'wrap' }}>
            {k.platforms.map((p) => (
              <Pill key={p} tone="gray">
                {PLATFORM_META[p].short}
              </Pill>
            ))}
          </span>
        ) : (
          <span style={{ color: palette.orange }}>未被任何平台选用</span>
        ),
    },
  ];
  if (rows.length === 0) {
    return (
      <EmptyHint
        title="还没有关键词"
        description="上传含「关键词库」的营销包后，这里列出本公司这个型号的全部关键词；各平台从中选用。"
      />
    );
  }
  return (
    <>
      <div
        style={{
          display: 'flex',
          gap: 8,
          alignItems: 'center',
          flexWrap: 'wrap',
          marginBottom: 12,
        }}
      >
        <b style={{ color: palette.ink }}>关键词库 · {rows.length} 个</b>
        <Pill tone="gray">核心 {count(1)}</Pill>
        <Pill tone="gray">主要 {count(2)}</Pill>
        <Pill tone="mute">长尾 {count(3)}</Pill>
        <span style={{ flex: 1 }} />
        <span style={{ fontSize: 12, color: palette.mute }}>
          已被平台选用 {rows.length - unused} · 未使用 {unused}
        </span>
      </div>
      <Table<LibraryKeyword>
        rowKey="keyword"
        size="small"
        columns={columns}
        dataSource={rows}
        pagination={rows.length > 50 ? { pageSize: 50 } : false}
        scroll={{ x: tableScrollX(columns) }}
      />
      <div style={{ marginTop: 8, fontSize: 12, color: palette.mute }}>
        总库按公司、按型号一份，导入含关键词库的营销包时整份替换；选用平台只算本公司启用的平台。搜索量未实测，档位是语义建议。
      </div>
    </>
  );
};

/** 运营管理 → 营销任务 → 某商品：本公司的关键词库、各平台营销内容、营销包上传记录 */
const OperationsProductDetail: React.FC = () => {
  const { palette } = useAppTheme();
  const params = useParams<{ id: string }>();
  const id = Number(params.id);
  const [product, setProduct] = useState<Product>();
  // 标签短名带模块前缀：只写型号时和同型号的商品、视频、发品详情同名（UI-139）
  const mpn = product && (product.mpnDisplay || product.mpnRaw);
  usePageTitle(
    product ? `营销任务 ${mpn}` : undefined,
    product ? `营销 ${mpn}` : undefined,
  );
  const [error, setError] = useState<string>();
  const content = useProductContent(id);
  // 从发品任务的复制助手跳来时带 ?tab=平台，直接打开那个平台（UI-139 第 7 批）；不是本公司启用的平台时下面回到关键词。
  // 只在挂载时读一次：每次跳转都在标签栈里新压一页（新 key 重新挂载，PageTabs/model.ts 的 navigated），
  // 已打开的同一详情不会被复用；挂载后不跟地址变，保活的页面不会被别的页面的地址改掉页签
  const [tab, setTab] = useState<Tab>(
    () =>
      (new URLSearchParams(window.location.search).get('tab') as Tab | null) ??
      'keywords',
  );
  const [uploadOpen, setUploadOpen] = useState(false);
  const { download, downloading } = useDownloadPackage();
  const data = content.data;

  const loadProduct = useCallback(() => {
    setError(undefined);
    productApi
      .get(id)
      .then(setProduct)
      .catch((e) => setError(readBizError(e).message));
  }, [id]);

  useEffect(loadProduct, [loadProduct]);
  // 从其他页面返回时重新取数（audit UI-055）
  useOnReactivate(loadProduct);

  if (error || content.error) {
    return (
      <ErrorHint
        message={error ?? content.error ?? ''}
        onRetry={() => {
          // 哪个失败就重试哪个：商品基础信息与资料各自恢复（UI-006）
          if (error) loadProduct();
          if (content.error) content.load();
        }}
      />
    );
  }
  if (!product || !data) {
    return <div style={{ color: palette.sub }}>正在加载…</div>;
  }

  const label = [product.brandName, product.mpnDisplay || product.mpnRaw]
    .filter(Boolean)
    .join(' · ');
  const verified = factsVerified(data.status);
  const platformTab = data.platforms.includes(tab as MarketingPlatform)
    ? (tab as MarketingPlatform)
    : undefined;
  const current: Tab =
    tab === 'keywords' || tab === 'records' || platformTab ? tab : 'keywords';

  return (
    <div>
      <PageHeader
        title={label}
        help="本公司 · 只列本公司启用的平台"
        tags={
          <Pill tone={factsStage(data.status).tone}>
            {factsStage(data.status).text}
          </Pill>
        }
        sub={
          <span
            style={{
              display: 'inline-flex',
              gap: 10,
              alignItems: 'center',
              flexWrap: 'wrap',
            }}
          >
            {[product.productName, categoryLabel(product)]
              .filter(Boolean)
              .join(' · ')}
            <PlatformChips progress={data} platforms={data.platforms} />
          </span>
        }
        // 页头主操作是「上传营销包」（AI 生成后上传），「下载营销包」「去商品资料」为次要操作（UI-139 C8：原来页头没有主操作）
        extra={
          <>
            <Button
              type="text"
              style={{ color: palette.link }}
              onClick={() => history.push(`/product/products/${id}`)}
            >
              去商品资料
            </Button>
            <MarketingDownload
              platforms={data.platforms}
              downloading={downloading}
              onPick={(pick) =>
                download([id], 'marketing', [data.status], pick)
              }
            />
            <Button
              type="primary"
              icon={<Upload size={16} />}
              onClick={() => setUploadOpen(true)}
            >
              上传营销包
            </Button>
          </>
        }
      />
      {!verified && (
        <Alert
          type="warning"
          showIcon
          style={{ marginBottom: 16 }}
          title={
            <>
              商品资料{data.status === 1 ? '尚未补全' : '尚未核对'}（
              <FactsSummary v={data} />
              ）：营销内容可以先做，资料核对后才算营销完成
            </>
          }
        />
      )}
      <ViewTabs
        activeKey={current}
        onChange={(k) => setTab(k as Tab)}
        items={[
          { key: 'keywords', label: '关键词库' },
          ...data.platforms.map((p) => ({
            key: p,
            label: PLATFORM_META[p].label,
          })),
          { key: 'records', label: '上传记录' },
        ]}
      />
      <Card>
        {current === 'keywords' ? (
          <KeywordLibrary data={data} />
        ) : current === 'records' ? (
          <ImportRecordList productId={id} type="marketing" />
        ) : (
          <PlatformPanel
            productId={id}
            platform={current}
            data={data}
            onChanged={content.load}
          />
        )}
      </Card>
      <UploadDrawer
        entry="marketing"
        open={uploadOpen}
        product={{ id, label }}
        onClose={() => setUploadOpen(false)}
        onDone={content.load}
      />
    </div>
  );
};

export default OperationsProductDetail;
