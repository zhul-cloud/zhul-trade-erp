import { useAccess, useParams, useSearchParams } from '@umijs/max';
import {
  Alert,
  App,
  Button,
  Dropdown,
  Form,
  Input,
  Modal,
  Select,
  Skeleton,
  Switch,
} from 'antd';
import dayjs from 'dayjs';
import { Lock } from 'lucide-react';
import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { useConfirmDanger } from '@/components/ConfirmDanger';
import { HelpTip, PageHeader } from '@/components/ListLayout';
import { usePageTitle, useTabDirty } from '@/components/PageTabs/hooks';
import { tabsActions } from '@/components/PageTabs/store';
import { MONO_FONT } from '@/theme/fonts';
import { POPUP_SHADOW } from '@/theme/palette';
import { categoryLabel } from '@/utils/categoryName';
import { useBusy } from '@/utils/useBusy';
import { CompletenessBar } from '../components/CompletenessBar';
import { ErrorHint } from '../components/EmptyHint';
import { LifecyclePill, Pill } from '../components/Pills';
import { COMPLETENESS_MODULES, LIFECYCLE_OPTIONS } from '../constants';
import {
  OTHERS_BRAND,
  type Product,
  productApi,
  readBizError,
} from '../service';
import { ProductThemeProvider, useProductTheme } from '../theme';
import { BasicCard } from './cards/BasicCard';
import {
  EMPTY_GROUP_ROW_ATTR,
  EmptyCardsGroup,
  UnsavedContext,
  type UnsavedEntry,
} from './cards/CardShell';
import { CompanyMediaCard } from './cards/CompanyMediaCard';
import { ApplicationCard, DocumentCard, FaqCard } from './cards/ContentCards';
import { ImportRecordCard } from './cards/ImportRecords';
import { LogisticsCustomsCard } from './cards/LogisticsCustomsCard';
import { MediaCard } from './cards/MediaCard';
import { PriceCard } from './cards/PriceCard';
import { RelationCard } from './cards/RelationCard';
import {
  FactsStatusBar,
  OperationsSummary,
  useProductContent,
} from './cards/SeoCard';
import { SpecCard } from './cards/SpecCard';
import { MergeDialog } from './MergeDialog';
import { MergedView } from './MergedView';

const scrollToCard = (anchor: string) => {
  const card = document.getElementById(anchor);
  if (!card) return;
  // 只读空卡合进组末「暂未提供」一行后是隐藏的，滚到那一行（复审补：?focus=faq 打开时原来不动也没提示）
  const el = card.hidden
    ? (document.querySelector<HTMLElement>(`[${EMPTY_GROUP_ROW_ATTR}]`) ?? card)
    : card;
  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  el.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'start' });
  el.querySelector<HTMLElement>('h2')?.focus?.();
};

const panel = (palette: {
  card: string;
  hairline: string;
}): React.CSSProperties => ({
  background: palette.card,
  border: `1px solid ${palette.hairline}`,
  borderRadius: 16,
  padding: 24,
  marginBottom: 20,
});

/** 详情页分组标题：商品资料（共享）、运营内容（本公司） */
const GroupTitle: React.FC<{
  title: string;
  tag: React.ReactNode;
  desc: string;
}> = ({ title, tag, desc }) => {
  const { palette } = useProductTheme();
  return (
    <div
      style={{
        display: 'flex',
        alignItems: 'center',
        gap: 10,
        flexWrap: 'wrap',
        margin: '8px 0 14px',
      }}
    >
      <h2 style={{ margin: 0, fontSize: 16, fontWeight: 600 }}>{title}</h2>
      {tag}
      <span style={{ fontSize: 13, color: palette.sub }}>{desc}</span>
    </div>
  );
};

/** 侧栏：状态、生命周期、被引用、信息 */
const Sidebar: React.FC<{
  product: Product;
  platform: boolean;
  canEdit: boolean;
  onChanged: () => void;
  onToggleStatus: () => void;
}> = ({ product, platform, canEdit, onChanged, onToggleStatus }) => {
  const { message } = App.useApp();
  const { palette } = useProductTheme();
  const [form] = Form.useForm<{
    lifecycleStatus: number;
    lifecycleSource: string;
  }>();
  const [saving, setSaving] = useState(false);
  const lifecycle = Form.useWatch('lifecycleStatus', form);

  useEffect(() => {
    form.setFieldsValue({
      lifecycleStatus: product.lifecycleStatus,
      lifecycleSource: product.lifecycleSource,
    });
  }, [product, form]);

  const saveLifecycle = async () => {
    const v = await form.validateFields();
    setSaving(true);
    try {
      const saved = await productApi.update(product.id, {
        brandId: product.brandId,
        categoryId: product.categoryId,
        seriesId: product.seriesId ?? null,
        mpnRaw: product.mpnRaw,
        mpnDisplay: product.mpnDisplay,
        productName: product.productName,
        specSummary: product.specSummary,
        shortDescription: product.shortDescription,
        ...v,
      });
      message.success('生命周期已保存');
      for (const w of saved.warnings ?? []) message.warning(w);
      onChanged();
    } finally {
      setSaving(false);
    }
  };

  const row = (label: string, value: React.ReactNode) => (
    <div
      style={{
        display: 'flex',
        justifyContent: 'space-between',
        gap: 12,
        padding: '6px 0',
        fontSize: 13,
      }}
    >
      <span style={{ color: palette.mute }}>{label}</span>
      <span style={{ color: palette.ink, textAlign: 'right' }}>{value}</span>
    </div>
  );

  return (
    <aside aria-label="状态与信息">
      {platform && (
        <div style={panel(palette)}>
          <h2 style={{ margin: '0 0 12px', fontSize: 16 }}>状态</h2>
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              marginBottom: 16,
            }}
          >
            <span>启用</span>
            {canEdit ? (
              <Switch
                checked={product.status === 1}
                onClick={onToggleStatus}
                aria-label={
                  product.status === 1 ? '已启用，点击停用' : '已停用，点击启用'
                }
              />
            ) : (
              <Pill tone={product.status === 1 ? 'green' : 'gray'}>
                {product.status === 1 ? '启用' : '已停用'}
              </Pill>
            )}
          </div>
          <Form form={form} layout="vertical" requiredMark={false}>
            <Form.Item name="lifecycleStatus" label="生命周期">
              <Select disabled={!canEdit} options={LIFECYCLE_OPTIONS} />
            </Form.Item>
            <Form.Item
              name="lifecycleSource"
              label="生命周期依据"
              extra={
                lifecycle === 4 || lifecycle === 5
                  ? '已停产或停产无替代必须写明依据，如厂商停产通知'
                  : undefined
              }
              rules={[
                {
                  validator: (_, v) =>
                    (lifecycle === 4 || lifecycle === 5) &&
                    !String(v ?? '').trim()
                      ? Promise.reject(new Error('停产类状态必须填写依据'))
                      : Promise.resolve(),
                },
              ]}
            >
              <Input disabled={!canEdit} maxLength={128} />
            </Form.Item>
            {canEdit && (
              <Button loading={saving} onClick={saveLifecycle}>
                保存生命周期
              </Button>
            )}
          </Form>
        </div>
      )}
      {!platform && (
        <div style={panel(palette)}>
          <h2 style={{ margin: '0 0 12px', fontSize: 16 }}>生命周期</h2>
          <LifecyclePill value={product.lifecycleStatus} />
          {product.lifecycleSource && (
            <p style={{ margin: '8px 0 0', fontSize: 13, color: palette.sub }}>
              依据：{product.lifecycleSource}
            </p>
          )}
        </div>
      )}
      {platform && (
        <div style={panel(palette)}>
          <h2 style={{ margin: '0 0 8px', fontSize: 16 }}>被引用</h2>
          <div className="num" style={{ fontSize: 24, fontWeight: 600 }}>
            {product.usageCount ?? 0} 处
          </div>
          <p style={{ margin: '4px 0 0', fontSize: 13, color: palette.sub }}>
            {(product.usageCount ?? 0) > 0
              ? product.brandName === OTHERS_BRAND
                ? '被引用后，型号已锁定；品牌还是 Others，可以改为真实品牌。商品不能删除，只能停用。'
                : '被引用后，品牌和型号已锁定，商品不能删除，只能停用。'
              : '还没有被询盘、报价等单据引用。'}
          </p>
        </div>
      )}
      <div style={panel(palette)}>
        <h2 style={{ margin: '0 0 8px', fontSize: 16 }}>信息</h2>
        {row('可见范围', '所有租户共用')}
        {row(
          '创建',
          <span className="num">
            {dayjs(product.createTime).format('YYYY-MM-DD HH:mm')}
          </span>,
        )}
        {row(
          '最近更新',
          <span className="num">
            {dayjs(product.updateTime).format('YYYY-MM-DD HH:mm')}
          </span>,
        )}
        {row(
          '查重写法',
          <span style={{ fontFamily: MONO_FONT }}>
            {product.mpnNormalized}
          </span>,
        )}
      </div>
    </aside>
  );
};

const DetailInner: React.FC = () => {
  const { message, modal } = App.useApp();
  const confirmDanger = useConfirmDanger();
  const { palette } = useProductTheme();
  const access = useAccess();
  // 设为官方素材后让「图片与视频」重新取数
  const [mediaVersion, setMediaVersion] = useState(0);
  const params = useParams<{ id: string }>();
  const [search] = useSearchParams();
  const id = Number(params.id);
  const [product, setProduct] = useState<Product>();
  // 展示型号为空时退回原始型号，标题、标签名都不留空（ui-redesign R8-4）
  const model = product ? product.mpnDisplay || product.mpnRaw : undefined;
  // 标签也写「商品 型号」：只写型号时和同型号的视频、发品详情同名（UI-139）
  usePageTitle(model ? `商品 ${model}` : undefined);
  // 维护方：平台账号，或商品属于本租户（后端按归属算出 editable）；修改还需「编辑商品」按钮权限
  const maintainer = !!product?.editable;
  const canEdit = maintainer && !!access['product:product:edit'];
  const readOnly = !canEdit;
  const canReviewFaq = canEdit || !!access['product:content:edit'];
  const [error, setError] = useState<string>();
  const [loading, setLoading] = useState(true);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [mergeOpen, setMergeOpen] = useState(false);
  const [deleting, runDelete] = useBusy();
  const [unsavedCount, setUnsavedCount] = useState(0);
  const unsaved = useRef(new Map<string, UnsavedEntry>());
  const [saving, setSaving] = useState(false);
  const content = useProductContent(id);

  const load = useCallback(async () => {
    setError(undefined);
    try {
      setProduct(await productApi.get(id));
    } catch (e) {
      setError(readBizError(e).message);
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    setLoading(true);
    load();
  }, [load]);

  // ?focus=faq 之类：打开时直接滚动到对应卡片
  useEffect(() => {
    const focus = search.get('focus');
    if (!product || !focus) return;
    const m = COMPLETENESS_MODULES.find((x) => x.key === focus);
    if (m) setTimeout(() => scrollToCard(m.anchor), 100);
  }, [product, search]);

  const registry = useMemo(
    () => ({
      set: (key: string, entry: UnsavedEntry | null) => {
        if (entry) unsaved.current.set(key, entry);
        else unsaved.current.delete(key);
        setUnsavedCount(unsaved.current.size);
      },
    }),
    [],
  );

  // 有未保存修改时，关闭标签页和站内跳转都要提示
  useEffect(() => {
    if (unsavedCount === 0) return;
    const onBefore = (e: BeforeUnloadEvent) => {
      e.preventDefault();
    };
    window.addEventListener('beforeunload', onBefore);
    return () => window.removeEventListener('beforeunload', onBefore);
  }, [unsavedCount]);
  // 点返回离开这页、关闭标签时由标签页统一确认；切到别的标签时页面保留，修改不会丢
  useTabDirty(unsavedCount > 0);

  const saveAll = async () => {
    setSaving(true);
    try {
      for (const entry of [...unsaved.current.values()]) await entry.save();
    } catch {
      /* 校验失败的卡片会在卡片内显示原因，其余卡片保持编辑态 */
    } finally {
      setSaving(false);
    }
  };
  const discardAll = () => {
    for (const entry of unsaved.current.values()) entry.discard();
  };

  const toggleStatus = () => {
    if (!product) return;
    const disabling = product.status === 1;
    // 停用用公共危险确认（错误色按钮、默认焦点在取消），启用用普通确认
    (disabling ? confirmDanger : modal.confirm)({
      title: disabling
        ? `停用「${product.mpnDisplay}」？`
        : `启用「${product.mpnDisplay}」？`,
      content: disabling
        ? '停用后商品不再出现在选择器和匹配结果中，已引用它的单据不受影响。'
        : '启用后商品可以被单据选用。',
      okText: disabling ? '停用' : '启用',
      cancelText: '取消',
      onOk: async () => {
        await productApi.setStatus(product.id, disabling ? 0 : 1);
        message.success(disabling ? '已停用' : '已启用');
        load();
      },
    });
  };

  if (loading) {
    return (
      <div style={{ padding: 8 }}>
        <Skeleton active paragraph={{ rows: 8 }} />
      </div>
    );
  }
  if (error || !product) {
    return (
      <ErrorHint message={error ?? '商品不存在或已被删除'} onRetry={load} />
    );
  }

  if (product.archiveStatus === 3) {
    return <MergedView product={product} model={model ?? ''} />;
  }

  const c = product.completeness;
  const doneOf = (key: string): boolean | undefined =>
    c?.modules.find((m) => m.key === key)?.done;
  const usage = product.usageCount ?? 0;
  // 合并：有商品管理权限都能做，不限维护方（商品是各公司共用的，openspec product-merge-archived D5）；只合并已建档商品
  const moreItems = [
    ...(access['product:product:edit'] && product.archiveStatus === 2
      ? [
          {
            key: 'merge',
            label: '合并到其他商品…',
            onClick: () => setMergeOpen(true),
          },
        ]
      : []),
    ...(canEdit
      ? [
          {
            key: 'delete',
            danger: true,
            label: '删除商品…',
            onClick: () => setDeleteOpen(true),
          },
        ]
      : []),
  ];
  const common = { productId: product.id, readOnly, onChanged: load };

  return (
    <UnsavedContext.Provider value={registry}>
      {/* 页头和其他详情页一样直接放在页面上（公共 PageHeader），不包卡；只读是正常状态，用中性胶囊 + 帮助图标，不占整条警告（ui-redesign R8-4） */}
      <PageHeader
        title={
          <span id="product-main" tabIndex={-1} style={{ outline: 'none' }}>
            {model}
          </span>
        }
        tags={
          <>
            <LifecyclePill value={product.lifecycleStatus} />
            {maintainer && (
              <Pill tone={product.status === 1 ? 'green' : 'gray'}>
                {product.status === 1 ? '启用' : '已停用'}
              </Pill>
            )}
          </>
        }
        sub={
          <>
            {[product.brandName, categoryLabel(product), product.seriesName]
              .filter(Boolean)
              .join(' · ')}
            {product.productName ? ` · ${product.productName}` : ''}
          </>
        }
        extra={
          <>
            {!maintainer ? (
              <Pill tone="gray">
                <Lock size="1em" />
                {product.ownerTenantId ? '其他公司' : '平台'}维护 · 只读
                <HelpTip title="可以在报价、订单中正常使用它；需要补充规格、资料时，可通过资料包确认写入。" />
              </Pill>
            ) : (
              !canEdit && (
                <Pill tone="gray">
                  <Lock size="1em" />
                  只读
                </Pill>
              )
            )}
            {maintainer && usage > 0 && (
              <Pill tone="gray">
                已被 {usage} 处引用
                <HelpTip
                  title={
                    product.brandName === OTHERS_BRAND
                      ? '型号已锁定，品牌可以从 Others 改为真实品牌'
                      : '品牌和型号已锁定，其余信息都可以改'
                  }
                />
              </Pill>
            )}
            {canEdit && (
              <Button onClick={toggleStatus}>
                {product.status === 1 ? '停用' : '启用'}
              </Button>
            )}
            {moreItems.length > 0 && (
              <Dropdown menu={{ items: moreItems }} trigger={['click']}>
                <Button aria-label="更多操作">更多</Button>
              </Dropdown>
            )}
          </>
        }
      />
      {(product.warnings ?? []).map((w) => (
        <Alert
          key={w}
          style={{ marginBottom: 20, borderRadius: 12 }}
          type="warning"
          showIcon
          title={w}
        />
      ))}

      <div
        style={{
          display: 'flex',
          gap: 20,
          alignItems: 'flex-start',
          flexWrap: 'wrap',
        }}
      >
        <div style={{ flex: '1 1 560px', minWidth: 0 }}>
          {c && (
            <section
              aria-labelledby="completeness-title"
              style={panel(palette)}
            >
              <div
                style={{
                  display: 'flex',
                  alignItems: 'baseline',
                  gap: 12,
                  marginBottom: 12,
                }}
              >
                <h2 id="completeness-title" style={{ margin: 0, fontSize: 16 }}>
                  资料完整度
                </h2>
                <span
                  className="num"
                  // 主角数字用字阶上限 28（检查表 #6，UI-117）
                  style={{
                    fontSize: 28,
                    fontWeight: 600,
                    color: palette.ink,
                  }}
                >
                  {c.done} / {c.total} 项
                </span>
                <span style={{ color: palette.sub }}>
                  {c.done === c.total
                    ? '资料很完整了'
                    : `还差 ${c.total - c.done} 项就完整了`}
                </span>
              </div>
              <CompletenessBar value={c} size="full" />
              {/* 只读时补不了：缺项写成一行文字，不放看起来能点的「补 xx」按钮（UI-139） */}
              {readOnly && c.missing.length > 0 && (
                <div
                  style={{ marginTop: 12, fontSize: 13, color: palette.sub }}
                >
                  暂缺：
                  {c.missing
                    .map(
                      (key) =>
                        COMPLETENESS_MODULES.find((x) => x.key === key)?.label,
                    )
                    .filter(Boolean)
                    .join('、')}
                </div>
              )}
              {!readOnly && c.missing.length > 0 && (
                <ul
                  style={{
                    listStyle: 'none',
                    margin: '16px 0 0',
                    padding: 0,
                    display: 'flex',
                    flexWrap: 'wrap',
                    gap: 8,
                  }}
                >
                  {c.missing.map((key) => {
                    const m = COMPLETENESS_MODULES.find((x) => x.key === key);
                    if (!m) return null;
                    return (
                      <li key={key}>
                        {/* 是操作（跳到对应卡片），用描边圆角按钮，不用主题色浅底胶囊（D42） */}
                        <Button
                          shape="round"
                          onClick={() => scrollToCard(m.anchor)}
                        >
                          补 {m.label} · 约{' '}
                          <span className="num">{m.minutes}</span> 分钟
                        </Button>
                      </li>
                    );
                  })}
                </ul>
              )}
            </section>
          )}

          <GroupTitle
            title="商品资料"
            tag={<Pill tone="gray">共享</Pill>}
            desc="中文 · 所有公司共用一份 · AI 先补，采购、业务、仓库持续回填"
          />
          <FactsStatusBar
            productId={product.id}
            mpn={product.mpnDisplay}
            data={content.data}
            onChanged={() => {
              content.load();
              load();
            }}
          />
          {/* 只读的空模块合成一行「暂未提供：…」，不再一张卡一行（UI-139 第 6 批 C14） */}
          <EmptyCardsGroup>
            <BasicCard
              product={product}
              readOnly={readOnly}
              done={doneOf('basic')}
              onChanged={load}
            />
            <MediaCard
              key={`media-${mediaVersion}`}
              {...common}
              done={doneOf('media')}
            />
            {access.operationsMedia && (
              <CompanyMediaCard
                productId={product.id}
                onOfficial={() => setMediaVersion((v) => v + 1)}
              />
            )}
            <SpecCard {...common} done={doneOf('specifications')} />
            <LogisticsCustomsCard
              productId={product.id}
              readOnly={readOnly}
              logisticsDone={doneOf('logistics')}
              customsDone={doneOf('customs')}
              onChanged={load}
            />
            <PriceCard {...common} done={doneOf('referencePrice')} />
            <RelationCard {...common} done={doneOf('relationships')} />
            <DocumentCard {...common} done={doneOf('documents')} />
            <ApplicationCard {...common} done={doneOf('applications')} />
            <FaqCard
              {...common}
              done={doneOf('faq')}
              platform={maintainer}
              canReview={canReviewFaq}
            />
          </EmptyCardsGroup>

          <ImportRecordCard productId={product.id} />
          <OperationsSummary productId={product.id} data={content.data} />
        </div>
        <div style={{ flex: '0 0 340px', maxWidth: '100%' }}>
          <Sidebar
            product={product}
            platform={maintainer}
            canEdit={canEdit}
            onChanged={load}
            onToggleStatus={toggleStatus}
          />
        </div>
      </div>

      {unsavedCount > 0 && (
        <section
          aria-label="未保存的修改"
          style={{
            position: 'fixed',
            left: '50%',
            bottom: 24,
            transform: 'translateX(-50%)',
            zIndex: 20,
            display: 'flex',
            alignItems: 'center',
            gap: 16,
            padding: '12px 20px',
            borderRadius: 16,
            background: palette.elevated,
            color: palette.ink,
            boxShadow: POPUP_SHADOW,
            border: `1px solid ${palette.elevatedLine}`,
          }}
        >
          <span>有 {unsavedCount} 张卡片的修改还没保存</span>
          <Button onClick={discardAll}>放弃</Button>
          <Button type="primary" loading={saving} onClick={saveAll}>
            全部保存
          </Button>
        </section>
      )}

      <MergeDialog
        open={mergeOpen}
        productId={product.id}
        model={model ?? ''}
        onClose={() => setMergeOpen(false)}
        onMerged={() => {
          setMergeOpen(false);
          load();
        }}
      />

      <Modal
        open={deleteOpen}
        title="删除这个商品？"
        onCancel={() => setDeleteOpen(false)}
        footer={[
          <Button key="cancel" onClick={() => setDeleteOpen(false)}>
            取消
          </Button>,
          <Button
            key="disable"
            disabled={deleting}
            onClick={runDelete(async () => {
              await productApi.setStatus(product.id, 0);
              message.success('已改为停用');
              setDeleteOpen(false);
              load();
            })}
          >
            改为停用
          </Button>,
          <Button
            key="delete"
            danger
            type="primary"
            disabled={usage > 0}
            loading={deleting}
            onClick={runDelete(async () => {
              await productApi.remove(product.id);
              message.success('已删除');
              // 退回上一页，不再压一层列表，返回条不会指向已删除的商品（audit UI-058）
              tabsActions.backOr('/product/products');
            })}
          >
            删除
          </Button>,
        ]}
      >
        {usage > 0 ? (
          <Alert
            type="warning"
            showIcon
            title={`已被 ${usage} 处引用，请改为停用`}
          />
        ) : (
          <Alert
            type="error"
            showIcon
            title="删除是软删除"
            description="商品会从列表和选择器中消失，规格、图片等资料原样保留。之后再新建同一个型号会提示「曾被删除，可恢复」。如果只是暂时不用，改为停用更稳妥。"
          />
        )}
      </Modal>
    </UnsavedContext.Provider>
  );
};

const ProductDetailPage: React.FC = () => (
  <ProductThemeProvider>
    <DetailInner />
  </ProductThemeProvider>
);

export default ProductDetailPage;
