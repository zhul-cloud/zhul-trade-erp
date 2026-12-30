import { history, useAccess } from '@umijs/max';
import { App, Button, Form, Input, Modal, Segmented, Skeleton } from 'antd';
import {
  Check,
  Copy,
  Download,
  ExternalLink,
  Image,
  Minus,
  Pencil,
  Plus,
  RefreshCw,
} from 'lucide-react';
import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { EmptyState } from '@/components/EmptyState';
import { HelpTip } from '@/components/ListLayout';
import { ReasonButton } from '@/components/ReasonButton';
import UrlText from '@/components/UrlText';
import { UserName } from '@/components/UserName';
import { Pill } from '@/pages/inquiry/shared/components';
import {
  type FetchUrls,
  loadPreviews,
  MediaGrid,
  usePreviewer,
} from '@/pages/operations/media/MediaDrawer';
import type {
  MediaItem,
  MediaReference,
} from '@/pages/operations/media/service';
import { ErrorHint } from '@/pages/product/components/EmptyHint';
import type { PlatformContent, ProductContent } from '@/pages/product/service';
import { useAppTheme } from '@/theme/AppTheme';
import { formatDateTime } from '@/utils/format';
import { usePermission } from '@/utils/permission';
import NeedContent from './NeedContent';
import {
  type ListingDetail,
  type ListingTask,
  listingApi,
  PERM_EDIT,
  type PublishBody,
  readBizError,
  TASK_NEED_CONTENT,
} from './service';
import SitePanel from './site/SitePanel';

/** 复制到剪贴板：优先用剪贴板接口，不可用时退回选中文本复制 */
export const copyText = async (text: string) => {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    const el = document.createElement('textarea');
    el.value = text;
    el.style.position = 'fixed';
    el.style.opacity = '0';
    document.body.appendChild(el);
    el.select();
    const ok = document.execCommand('copy');
    el.remove();
    return ok;
  }
};

/** 复制助手的一段：标题、内容预览、复制按钮；内容为空时不显示 */
interface Section {
  label: string;
  text?: string;
  /** 内容是 Markdown 或长文：预览区按原文排版，限制高度 */
  long?: boolean;
}

const faqText = (faqs?: { question: string; answer: string }[]) =>
  (faqs ?? []).map((f) => `Q: ${f.question}\nA: ${f.answer}`).join('\n\n');

/** 阿里国际站、中国制造网：每段的纯文本（spec「复制助手」的格式） */
const marketSections = (c?: PlatformContent): Section[] => [
  { label: '推荐标题', text: c?.title },
  {
    label: '备选标题',
    text: (c?.titleAlternates ?? []).map((t) => t.title).join('\n'),
  },
  {
    label: '选用关键词',
    text: (c?.keywords ?? []).map((k) => k.keyword).join(', '),
  },
  {
    label: '产品属性',
    text: (c?.attributes ?? []).map((a) => `${a.name}: ${a.value}`).join('\n'),
  },
  { label: '卖点', text: (c?.sellingPoints ?? []).join('\n') },
  { label: '产品详情', text: c?.detail, long: true },
  { label: 'FAQ', text: faqText(c?.faqs), long: true },
  { label: '询盘引导语', text: c?.cta },
];

const siteSections = (l?: ProductContent['langs']['en']): Section[] => [
  { label: 'SEO 标题', text: l?.seoTitle },
  { label: 'SEO 描述', text: l?.metaDescription },
  { label: 'H1', text: l?.h1 },
  { label: 'URL 别名', text: l?.urlSlug },
  { label: '首屏定义块', text: l?.geoAnswer, long: true },
  { label: '产品长描述', text: l?.longDescription, long: true },
  { label: '营销问答', text: faqText(l?.faqs), long: true },
  {
    label: '图片说明文字',
    text: (l?.altTexts ?? []).map((a) => `${a.image}: ${a.alt}`).join('\n'),
  },
];

const socialSections = (c?: PlatformContent): Section[] => {
  const posts = c?.posts ?? [];
  const list: Section[] = posts.length
    ? posts.map((p) => ({
        label: `${p.channel} · ${p.label}`,
        text: p.text,
        long: true,
      }))
    : [
        { label: 'LinkedIn 帖子', text: c?.linkedinPost, long: true },
        { label: 'Facebook 帖子', text: c?.facebookPost, long: true },
        { label: 'YouTube 描述', text: c?.youtubeDescription, long: true },
      ];
  return list.concat(
    (c?.videos ?? []).map((v) => ({
      label: `视频方案 · ${v.label}`,
      text: v.markdown,
      long: true,
    })),
  );
};

/**
 * 复制助手。这个平台还没写营销内容时（营销内容只含本公司启用且写过的平台），说明去哪补，
 * 不只写一句「还没有营销内容」让人停在这里（UI-139 第 7 批 N6）
 */
const CopySections: React.FC<{
  sections: Section[];
  platformLabel: string;
  productId: number;
  platform: string;
}> = ({ sections, platformLabel, productId, platform }) => {
  const { palette } = useAppTheme();
  const { message } = App.useApp();
  const access = useAccess() as Record<string, boolean>;
  const shown = sections.filter((s) => s.text?.trim());
  if (shown.length === 0) {
    return (
      <EmptyState
        compact
        title={`${platformLabel}还没有营销内容`}
        description="在营销任务里上传营销包，或用 AI 生成并确认写入后，这里就能复制"
        action={
          access.operationsProducts && (
            <Button
              onClick={() =>
                history.push(
                  `/operations/products/${productId}?tab=${platform}`,
                )
              }
            >
              去营销任务
            </Button>
          )
        }
      />
    );
  }
  return (
    <div style={{ display: 'grid', gap: 10 }}>
      {shown.map((s) => (
        <div
          key={s.label}
          style={{
            background: palette.inset,
            borderRadius: 12,
            padding: '10px 12px',
          }}
        >
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 8,
              marginBottom: 6,
            }}
          >
            <span style={{ fontWeight: 600, color: palette.ink, flex: 1 }}>
              {s.label}
            </span>
            <Button
              size="small"
              icon={<Copy size="1em" />}
              onClick={async () => {
                if (await copyText(s.text as string)) {
                  message.success('已复制');
                } else {
                  message.error('复制失败，请手动选中文字复制');
                }
              }}
            >
              复制
            </Button>
          </div>
          <div
            style={{
              whiteSpace: 'pre-wrap',
              wordBreak: 'break-word',
              fontSize: 13,
              color: palette.sub,
              maxHeight: s.long ? 220 : undefined,
              overflowY: s.long ? 'auto' : undefined,
            }}
          >
            {s.text}
          </div>
        </div>
      ))}
    </div>
  );
};

/** 一组素材：网格预览 + 全部下载 */
const MediaBlock: React.FC<{
  title: React.ReactNode;
  items: MediaItem[];
  brand: string;
  model: string;
  fetchUrls: FetchUrls;
  extra?: React.ReactNode;
  /** 「全部下载」：图片和视频打成一个 zip */
  onDownloadAll: () => Promise<void>;
}> = ({ title, items, brand, model, fetchUrls, extra, onDownloadAll }) => {
  const { palette } = useAppTheme();
  const { message } = App.useApp();
  const [previews, setPreviews] = useState<Record<string, string>>({});
  const preview = usePreviewer(brand, model, fetchUrls);
  const [downloading, setDownloading] = useState(false);

  useEffect(() => {
    loadPreviews(items, brand, model, fetchUrls)
      .then(setPreviews)
      .catch(() => setPreviews({}));
  }, [items, brand, model, fetchUrls]);

  return (
    <div style={{ display: 'grid', gap: 10 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
        <span style={{ fontWeight: 600, color: palette.ink, flex: 1 }}>
          {title}
          <span style={{ marginLeft: 8, fontSize: 12, color: palette.mute }}>
            {items.filter((i) => i.kind === 1).length} 张图片 ·{' '}
            {items.filter((i) => i.kind === 2).length} 个视频
          </span>
        </span>
        {extra}
        <Button
          size="small"
          icon={<Download size="1em" />}
          loading={downloading}
          onClick={async () => {
            setDownloading(true);
            try {
              await onDownloadAll();
            } catch (e) {
              message.error(readBizError(e).message);
            } finally {
              setDownloading(false);
            }
          }}
        >
          全部下载
        </Button>
      </div>
      <MediaGrid
        items={items}
        previews={previews}
        onOpen={(i) => preview.open(i, previews)}
      />
      {preview.node}
    </div>
  );
};

/** 展开一个参考型号：它的可发客户图片和视频，点开放大或播放 */
const ReferenceModelMedia: React.FC<{
  id: number;
  brand: string;
  model: string;
}> = ({ id, brand, model }) => {
  const { palette } = useAppTheme();
  const [items, setItems] = useState<MediaItem[]>();
  const [error, setError] = useState<string>();
  const fetchUrls: FetchUrls = useMemo(
    () => (refs, download) =>
      listingApi.referenceUrls(id, brand, model, refs, download),
    [id, brand, model],
  );

  useEffect(() => {
    listingApi
      .referenceMedia(id, brand, model)
      .then(setItems)
      .catch((e) => setError(readBizError(e).message));
  }, [id, brand, model]);

  if (error) {
    return <div style={{ color: palette.redInk, fontSize: 13 }}>{error}</div>;
  }
  if (!items) return <Skeleton active paragraph={{ rows: 2 }} />;
  if (items.length === 0) {
    return (
      <div style={{ color: palette.mute, fontSize: 13 }}>
        这个型号没有可发客户的图片和视频。
      </div>
    );
  }
  return (
    <MediaBlock
      title="可发客户的图片和视频（点开放大或播放）"
      items={items}
      brand={brand}
      model={model}
      fetchUrls={fetchUrls}
      onDownloadAll={() => listingApi.downloadReferenceZip(id, brand, model)}
    />
  );
};

/** 选择参考素材：查找顺序与素材库相同，按热度排序；每个型号可展开预览素材 */
export const ReferencePicker: React.FC<{
  id?: number;
  /** 当前型号：「去素材库」带上它筛选 */
  model: string;
  onPick: (ref: { brand: string; model: string }) => Promise<void>;
  onClose: () => void;
}> = ({ id, model, onPick, onClose }) => {
  const { palette } = useAppTheme();
  const access = useAccess() as Record<string, boolean>;
  const [data, setData] = useState<MediaReference>();
  const [picking, setPicking] = useState<string>();
  const [expanded, setExpanded] = useState<string>();
  /** 取参考素材失败的原因：弹窗里显示原因加重试，不一直转圈（UI-139 C6） */
  const [error, setError] = useState<string>();

  const load = useCallback(() => {
    if (id === undefined) return;
    setData(undefined);
    setError(undefined);
    setExpanded(undefined);
    listingApi
      .references(id)
      .then(setData)
      .catch((e) => setError(readBizError(e).message));
  }, [id]);
  useEffect(() => {
    load();
  }, [load]);

  return (
    <Modal
      mask={{ closable: true }}
      open={id !== undefined}
      title="用参考素材发布"
      footer={null}
      width={860}
      onCancel={onClose}
      destroyOnHidden
    >
      {error ? (
        <ErrorHint message={error} onRetry={load} />
      ) : !data ? (
        <Skeleton active paragraph={{ rows: 4 }} />
      ) : data.level === 0 ? (
        // 没有可参考的素材：给去素材库的入口，不只写一句话让人关掉（UI-139 C5）
        <EmptyState
          title="同品牌里没有找到有素材的型号"
          description="不参考其他品牌。可以先在素材库为这个型号上传网络图片"
          action={
            access.operationsMedia && (
              <Button
                onClick={() => {
                  // 先关弹窗，回到这个标签时不再停在弹窗上；素材库按这个型号筛选
                  onClose();
                  history.push(
                    `/operations/media?keyword=${encodeURIComponent(model)}`,
                  );
                }}
              >
                去素材库
              </Button>
            )
          }
        />
      ) : (
        <div style={{ display: 'grid', gap: 8 }}>
          <div style={{ fontSize: 13, color: palette.sub }}>
            按{data.levelName}找到 {data.models.length}{' '}
            个有素材的型号，按询盘热度排序；点 +
            展开预览图片和视频，选用后任务显示这个型号的可发客户图片和视频。
          </div>
          {data.models.map((m) => {
            const key = `${m.brand}|${m.model}`;
            const open = expanded === key;
            return (
              <div
                key={key}
                style={{
                  background: palette.inset,
                  borderRadius: 12,
                  padding: '8px 12px',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                  <Button
                    size="small"
                    type="text"
                    icon={open ? <Minus size="1em" /> : <Plus size="1em" />}
                    aria-label={open ? '收起' : '展开预览'}
                    onClick={() => setExpanded(open ? undefined : key)}
                  />
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ fontWeight: 600, color: palette.ink }}>
                      {m.brand} {m.model}
                    </div>
                    <div style={{ fontSize: 12, color: palette.mute }}>
                      {m.productName} · 询盘 {m.inquiryCount} 次 · 成交{' '}
                      {m.dealCount} 次
                    </div>
                  </div>
                  <Button
                    size="small"
                    type="primary"
                    loading={picking === key}
                    disabled={!!picking && picking !== key}
                    onClick={async () => {
                      setPicking(key);
                      try {
                        await onPick({ brand: m.brand, model: m.model });
                      } finally {
                        setPicking(undefined);
                      }
                    }}
                  >
                    选用
                  </Button>
                </div>
                {open && id !== undefined && (
                  <div style={{ marginTop: 10 }}>
                    <ReferenceModelMedia
                      id={id}
                      brand={m.brand}
                      model={m.model}
                    />
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </Modal>
  );
};

/** 标记已发布 / 修改发布记录 */
const PublishModal: React.FC<{
  task?: ListingTask;
  mode: 'publish' | 'record';
  onSubmit: (body: PublishBody) => Promise<void>;
  onClose: () => void;
}> = ({ task, mode, onSubmit, onClose }) => {
  const [form] = Form.useForm<PublishBody>();
  const [busy, setBusy] = useState(false);
  const market = task?.platform === 'alibaba' || task?.platform === 'mic';

  useEffect(() => {
    if (!task) return;
    form.setFieldsValue({
      listingUrl: task.listingUrl ?? '',
      platformItemId: task.platformItemId ?? '',
      note: task.note ?? '',
    });
  }, [task, form]);

  return (
    <Modal
      open={!!task}
      title={mode === 'publish' ? '标记已发布' : '修改发布记录'}
      okText={mode === 'publish' ? '已发布' : '保存'}
      confirmLoading={busy}
      onCancel={onClose}
      destroyOnHidden
      onOk={async () => {
        const v = await form.validateFields();
        setBusy(true);
        try {
          await onSubmit({
            listingUrl: v.listingUrl.trim(),
            platformItemId: market ? v.platformItemId?.trim() : undefined,
            note: v.note?.trim(),
          });
        } finally {
          setBusy(false);
        }
      }}
    >
      <Form form={form} layout="vertical" requiredMark={false}>
        <Form.Item
          name="listingUrl"
          label="平台链接"
          rules={[
            { required: true, message: '请填写平台链接' },
            {
              pattern: /^https?:\/\/\S+$/i,
              message: '平台链接要以 http:// 或 https:// 开头',
            },
            { max: 500, message: '最长 500 个字符' },
          ]}
        >
          <Input placeholder="https://" />
        </Form.Item>
        {market && (
          <Form.Item
            name="platformItemId"
            label="平台商品编号（选填）"
            rules={[{ max: 64, message: '最长 64 个字符' }]}
          >
            <Input placeholder="如 1600123456789" />
          </Form.Item>
        )}
        <Form.Item
          name="note"
          label="备注（选填）"
          rules={[{ max: 300, message: '最长 300 个字符' }]}
        >
          <Input.TextArea autoSize={{ minRows: 2, maxRows: 4 }} />
        </Form.Item>
      </Form>
    </Modal>
  );
};

const Banner: React.FC<{
  tone: 'orange' | 'accent' | 'mute';
  children: React.ReactNode;
  action?: React.ReactNode;
}> = ({ tone, children, action }) => {
  const { palette } = useAppTheme();
  const colors = {
    orange: { bg: palette.orangeSoft, fg: palette.orange },
    accent: { bg: palette.inset, fg: palette.link },
    mute: { bg: palette.inset, fg: palette.mute },
  }[tone];
  return (
    <div
      style={{
        display: 'flex',
        alignItems: 'center',
        gap: 10,
        padding: '10px 14px',
        borderRadius: 12,
        background: colors.bg,
        color: colors.fg,
        fontSize: 13,
      }}
    >
      <span style={{ flex: 1 }}>{children}</span>
      {action}
    </div>
  );
};

export const StatusPills: React.FC<{ task: ListingTask }> = ({ task }) => (
  <>
    <Pill
      tone={
        task.status === 1
          ? 'orange'
          : task.status === 6
            ? 'gray'
            : task.status === 2
              ? 'green'
              : task.status === 3
                ? 'mute'
                : 'cyan'
      }
      dot
    >
      {task.statusName}
    </Pill>
    {task.needMedia && <Pill tone="orange">素材待补</Pill>}
    {task.contentUpdated && <Pill tone="orange">内容有更新</Pill>}
    {task.needReplace && <Pill tone="violet">待替换素材</Pill>}
  </>
);

/** 一个平台的发品任务：提醒、发布结果、发品素材、复制助手与操作（商品发品详情页按平台切换） */
const ListingPanel: React.FC<{
  id: number;
  onChanged: () => void;
  /** 标题行右侧另加的按钮 */
  actions?: React.ReactNode;
}> = ({ id, onChanged, actions }) => {
  const { palette } = useAppTheme();
  const { message, modal } = App.useApp();
  const { hasPerm } = usePermission();
  const access = useAccess() as Record<string, boolean>;
  const canEdit = hasPerm(PERM_EDIT);
  const [data, setData] = useState<ListingDetail>();
  const [error, setError] = useState<string>();
  const [lang, setLang] = useState<'en' | 'ru'>('en');
  const [publishMode, setPublishMode] = useState<'publish' | 'record'>();
  const [picking, setPicking] = useState(false);
  const [busy, setBusy] = useState<string>();

  const load = useCallback(async () => {
    setError(undefined);
    try {
      setData(await listingApi.detail(id));
    } catch (e) {
      setError(readBizError(e).message);
    }
  }, [id]);

  useEffect(() => {
    setData(undefined);
    setLang('en');
    load();
  }, [load]);

  const fetchUrls: FetchUrls = useMemo(
    () => (refs, download) => listingApi.urls(id, refs, download),
    [id],
  );

  /** 操作后用返回的详情刷新，并通知列表 */
  const act = async (key: string, fn: () => Promise<ListingDetail>) => {
    setBusy(key);
    try {
      setData(await fn());
      onChanged();
      return true;
    } catch (e) {
      message.error(readBizError(e).message);
      return false;
    } finally {
      setBusy(undefined);
    }
  };

  const t = data?.task;
  const brand = t?.brand ?? '';
  const model = t?.model ?? '';
  const own = data?.ownMedia ?? [];
  const ref = data?.referenceMedia ?? [];
  // 待发布：本型号有素材就用本型号的；已发布：用了参考素材就一直显示参考素材，直到点「已替换」
  const showRef = !!t?.refModel && (t.status === 2 || own.length === 0);
  const showOwn = own.length > 0;
  const pending = t?.status === 1;
  // 没有发品素材时，「去素材库」在新标签页打开；切回本页时重新取一次，勾选「用于发品」后不用手动刷新（UI-139）
  const noMedia = !!t && !showOwn && !showRef;
  // 没有发品素材时先问一次有几个可参考的型号：没有时「用参考素材发布」置灰写原因，不让人点进弹窗才发现是死路
  // （UI-139 第 6 批 C8）。取不到时按可点处理，弹窗里照旧显示原因。
  // 别的型号可能刚在素材库上了图：切回本页和点「刷新」时与详情一起重取（复审补）
  const taskId = t?.id;
  const [refCount, setRefCount] = useState<number>();
  // 只认最后一次请求的结果，切换任务时旧请求晚回来不覆盖
  const refSeq = useRef(0);
  const loadRefs = useCallback(() => {
    const seq = ++refSeq.current;
    setRefCount(undefined);
    if (!noMedia || !pending || !canEdit || taskId === undefined) return;
    listingApi
      .references(taskId)
      .then(
        (r) =>
          seq === refSeq.current &&
          setRefCount(r.level === 0 ? 0 : r.models.length),
      )
      .catch(() => undefined);
  }, [noMedia, pending, canEdit, taskId]);
  useEffect(() => {
    loadRefs();
  }, [loadRefs]);
  useEffect(() => {
    if (!noMedia) return undefined;
    const onVisible = () => {
      if (document.visibilityState !== 'visible') return;
      load();
      loadRefs();
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => document.removeEventListener('visibilitychange', onVisible);
  }, [noMedia, load, loadRefs]);

  const sections = (): Section[] => {
    if (!t || !data) return [];
    if (t.platform === 'site') return siteSections(data.content.langs?.[lang]);
    const c = data.content.platformContents?.[t.platform];
    return t.platform === 'social' ? socialSections(c) : marketSections(c);
  };

  // 自动发布的独立站：发布预览、一键发布、确认上线
  if (data?.site?.autoPublish && t)
    return (
      <SitePanel
        detail={data}
        site={data.site}
        header={
          <>
            <span style={{ fontSize: 16, fontWeight: 600, color: palette.ink }}>
              {t.platformLabel}
            </span>
            <StatusPills task={t} />
          </>
        }
        reload={load}
        onDetail={(d) => {
          setData(d);
          onChanged();
        }}
        onChanged={onChanged}
      />
    );

  return (
    <div>
      {t && (
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 8,
            flexWrap: 'wrap',
            marginBottom: 16,
          }}
        >
          <span style={{ fontSize: 16, fontWeight: 600, color: palette.ink }}>
            {t.platformLabel}
          </span>
          <StatusPills task={t} />
          <span style={{ flex: 1 }} />
          {actions}
          {t &&
            canEdit &&
            (t.status === TASK_NEED_CONTENT || pending ? (
              // 置灰时原因写在悬停提示里，键盘聚焦也能看到（UI-139 C8）
              <ReasonButton
                type="primary"
                icon={<Check size="1em" />}
                disabledReason={
                  t.status === TASK_NEED_CONTENT
                    ? '资料待补，补齐后才能发布'
                    : t.needMedia
                      ? '还没有发品素材，先补素材或选择参考素材'
                      : undefined
                }
                onClick={() => setPublishMode('publish')}
              >
                标记已发布
              </ReasonButton>
            ) : (
              t.status === 2 && (
                <Button
                  icon={<Pencil size="1em" />}
                  onClick={() => setPublishMode('record')}
                >
                  修改发布记录
                </Button>
              )
            ))}
        </div>
      )}
      {error ? (
        <ErrorHint message={error} onRetry={load} />
      ) : !data || !t ? (
        <Skeleton active />
      ) : (
        <div style={{ display: 'grid', gap: 20 }}>
          {t.status === TASK_NEED_CONTENT && (
            <NeedContent detail={data} reload={load} />
          )}
          {t.status === 3 && (
            <Banner tone="mute">
              已取消：{t.cancelReason || '—'}
              。恢复启用平台或撤销「不发布」后，任务自动回到待发布。
            </Banner>
          )}
          {t.contentUpdated && (
            <Banner
              tone="orange"
              action={
                canEdit && (
                  <Button
                    size="small"
                    icon={<RefreshCw size="1em" />}
                    loading={busy === 'sync'}
                    onClick={() =>
                      act('sync', () => listingApi.markSynced(t.id))
                    }
                  >
                    已同步
                  </Button>
                )
              }
            >
              营销内容在发布后更新过，请到平台上同步修改。
            </Banner>
          )}
          {t.needReplace && (
            <Banner
              tone="accent"
              action={
                canEdit && (
                  <Button
                    size="small"
                    loading={busy === 'replace'}
                    onClick={() =>
                      act('replace', () => listingApi.markReplaced(t.id))
                    }
                  >
                    已替换
                  </Button>
                )
              }
            >
              本型号已有发品素材，可以替换平台上的参考图。
            </Banner>
          )}

          {t.status === 2 && (
            <div
              style={{
                display: 'grid',
                gap: 4,
                padding: '12px 14px',
                borderRadius: 12,
                background: palette.inset,
                fontSize: 13,
              }}
            >
              <div style={{ fontWeight: 600, color: palette.ink }}>
                发布结果
              </div>
              {t.listingUrl && (
                <a
                  href={t.listingUrl}
                  aria-label={t.listingUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  <ExternalLink size="1em" /> <UrlText>{t.listingUrl}</UrlText>
                </a>
              )}
              <div style={{ color: palette.sub }}>
                {t.platformItemId && `平台商品编号 ${t.platformItemId} · `}
                <UserName value={t.publishedBy} /> 发布于{' '}
                {formatDateTime(t.publishedAt)}
                {t.verifiedAt && (
                  <>
                    {' · '}
                    <UserName value={t.verifiedBy} />{' '}
                    {formatDateTime(t.verifiedAt)} 核实
                  </>
                )}
                {t.syncedAt && (
                  <>
                    {' · '}
                    <UserName value={t.syncedBy} /> {formatDateTime(t.syncedAt)}{' '}
                    同步
                  </>
                )}
                {t.replacedAt && (
                  <>
                    {' · '}
                    <UserName value={t.replacedBy} />{' '}
                    {formatDateTime(t.replacedAt)} 替换素材
                  </>
                )}
              </div>
              {t.note && (
                <div style={{ color: palette.mute }}>备注：{t.note}</div>
              )}
            </div>
          )}

          <section style={{ display: 'grid', gap: 12 }}>
            <div style={{ fontSize: 16, fontWeight: 600, color: palette.ink }}>
              <Image size="1em" /> 发品素材
            </div>
            {showRef && (
              <MediaBlock
                title={`参考素材：${t.refBrand ?? ''} ${t.refModel}`}
                items={ref}
                brand={t.refBrand ?? ''}
                model={t.refModel as string}
                fetchUrls={fetchUrls}
                onDownloadAll={() =>
                  listingApi.downloadMediaZip(id, 'reference')
                }
                extra={
                  pending &&
                  canEdit && (
                    <>
                      <Button size="small" onClick={() => setPicking(true)}>
                        改选
                      </Button>
                      <Button
                        size="small"
                        loading={busy === 'unref'}
                        onClick={() =>
                          modal.confirm({
                            title: '取消参考素材？',
                            content: '取消后任务回到「素材待补」。',
                            onOk: () =>
                              act('unref', () => listingApi.setReference(t.id)),
                          })
                        }
                      >
                        取消参考
                      </Button>
                    </>
                  )
                }
              />
            )}
            {showOwn && (
              <MediaBlock
                title={
                  t.needReplace ? '本型号的发品素材（新）' : '本型号的发品素材'
                }
                items={own}
                brand={brand}
                model={model}
                fetchUrls={fetchUrls}
                onDownloadAll={() => listingApi.downloadMediaZip(id, 'own')}
              />
            )}
            {!showOwn && !showRef && (
              <Banner
                tone="orange"
                action={
                  <>
                    {access.operationsMedia && (
                      <Button
                        size="small"
                        // 原来就在新窗口打开，发品页的进度不丢
                        onClick={() =>
                          window.open(
                            `/operations/media?keyword=${encodeURIComponent(model)}`,
                            '_blank',
                            'noopener',
                          )
                        }
                      >
                        去素材库
                      </Button>
                    )}
                    {pending && canEdit && (
                      <ReasonButton
                        size="small"
                        disabledReason={
                          refCount === 0
                            ? '同品牌里暂无有素材的型号，先在素材库为这个型号上传网络图片'
                            : undefined
                        }
                        onClick={() => setPicking(true)}
                      >
                        用参考素材发布
                        {refCount ? `（${refCount} 个可选）` : ''}
                      </ReasonButton>
                    )}
                    <Button
                      size="small"
                      type="text"
                      icon={<RefreshCw size="1em" />}
                      onClick={() => {
                        load();
                        loadRefs();
                        onChanged();
                      }}
                    >
                      刷新
                    </Button>
                  </>
                }
              >
                这个型号还没有发品素材{' '}
                <HelpTip title="在素材库勾选「用于发品」后，回到这里或点「刷新」即可看到" />
              </Banner>
            )}
          </section>

          <section style={{ display: 'grid', gap: 12 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <span
                style={{
                  fontSize: 16,
                  fontWeight: 600,
                  color: palette.ink,
                  flex: 1,
                }}
              >
                <Copy size="1em" /> 复制助手
              </span>
              {t.platform === 'site' && (
                <Segmented<'en' | 'ru'>
                  aria-label="复制语言"
                  value={lang}
                  onChange={setLang}
                  options={[
                    { value: 'en', label: '英文' },
                    { value: 'ru', label: '俄文' },
                  ]}
                />
              )}
            </div>
            <CopySections
              sections={sections()}
              platformLabel={t.platformLabel}
              productId={t.productId}
              platform={t.platform}
            />
          </section>
        </div>
      )}
      <PublishModal
        task={publishMode ? t : undefined}
        mode={publishMode ?? 'publish'}
        onClose={() => setPublishMode(undefined)}
        onSubmit={async (body) => {
          if (!t) return;
          const ok = await act('publish', () =>
            publishMode === 'publish'
              ? listingApi.publish(t.id, body)
              : listingApi.updateRecord(t.id, body),
          );
          if (ok) {
            message.success(
              publishMode === 'publish' ? '已标记发布' : '已保存',
            );
            setPublishMode(undefined);
          }
        }}
      />
      <ReferencePicker
        id={picking ? t?.id : undefined}
        model={model}
        onClose={() => setPicking(false)}
        onPick={async (r) => {
          if (!t) return;
          if (await act('ref', () => listingApi.setReference(t.id, r))) {
            setPicking(false);
          }
        }}
      />
    </div>
  );
};

export default ListingPanel;
