import {
  App,
  Button,
  Checkbox,
  Drawer,
  Input,
  Modal,
  Skeleton,
  Space,
  Switch,
  Tooltip,
  Upload,
} from 'antd';
import {
  CirclePlay,
  CloudUpload,
  Download,
  FileText,
  Minus,
  Plus,
  Trash2,
} from 'lucide-react';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useConfirmDanger } from '@/components/ConfirmDanger';
import { ErrorState } from '@/components/EmptyState';
import { Pill } from '@/pages/inquiry/shared/components';
import { ErrorHint } from '@/pages/product/components/EmptyHint';
import { useAppTheme } from '@/theme/AppTheme';
import { useLatestRequest } from '@/utils/liveRequests';
import { usePermission } from '@/utils/permission';
import {
  downloadAll,
  type FileLink,
  itemKey,
  type MediaDetail,
  type MediaItem,
  type MediaRef,
  type MediaReference,
  mediaApi,
  PERM_EDIT,
  PERM_UPLOAD,
  readBizError,
  refOf,
} from './service';

const CHUNK = 50;
const MAX_DOWNLOAD = 50;

/** 签发链接的方式：默认走素材库接口，发品任务改走任务自己的接口 */
export type FetchUrls = (
  refs: MediaRef[],
  download: boolean,
) => Promise<FileLink[]>;

/** 取预览链接：本公司素材分批签发，官方素材用公开地址 */
export const loadPreviews = async (
  items: MediaItem[],
  brand: string,
  model: string,
  fetchUrls: FetchUrls = mediaApi.urls,
) => {
  const out: Record<string, string> = {};
  items
    .filter((i) => i.publicUrl)
    .forEach((i) => {
      out[itemKey(i)] = i.publicUrl as string;
    });
  const own = items.filter((i) => !i.publicUrl && i.kind === 1);
  for (let k = 0; k < own.length; k += CHUNK) {
    const part = own.slice(k, k + CHUNK);
    const links = await fetchUrls(
      part.map((i) => refOf(i, brand, model)),
      false,
    );
    part.forEach((i, n) => {
      out[itemKey(i)] = links[n]?.url;
    });
  }
  return out;
};

/** 一组素材的网格：缩略图、标记、选择 */
export const MediaGrid: React.FC<{
  items: MediaItem[];
  previews: Record<string, string>;
  selected?: Set<string>;
  onToggle?: (i: MediaItem) => void;
  onOpen: (i: MediaItem) => void;
  onFlag?: (
    i: MediaItem,
    change: { canSend?: boolean; forListing?: boolean },
  ) => void;
  onDelete?: (i: MediaItem) => void;
}> = ({ items, previews, selected, onToggle, onOpen, onFlag, onDelete }) => {
  const { palette } = useAppTheme();
  return (
    <div
      style={{
        display: 'grid',
        gridTemplateColumns: 'repeat(auto-fill, minmax(150px, 1fr))',
        gap: 12,
      }}
    >
      {items.map((i) => {
        const key = itemKey(i);
        const thumb = i.kind === 1 ? previews[key] : undefined;
        /** 这张素材有「用于发品」开关（文件不能用于发品） */
        const listingSwitch = i.listingAllowed && i.kind !== 3;
        return (
          <div
            className="zhul-card"
            key={key}
            style={{
              overflow: 'hidden',
              display: 'flex',
              flexDirection: 'column',
            }}
          >
            <button
              type="button"
              onClick={() => onOpen(i)}
              title={i.fileName}
              aria-label={`预览 ${i.fileName ?? i.categoryName}`}
              style={{
                position: 'relative',
                height: 110,
                border: 'none',
                padding: 0,
                cursor: 'pointer',
                background: thumb
                  ? `center / cover no-repeat url("${thumb}")`
                  : palette.inset,
                color: palette.sub,
                display: 'grid',
                placeItems: 'center',
              }}
            >
              {!thumb &&
                (i.kind === 2 ? (
                  <CirclePlay size="1em" style={{ fontSize: 28 }} />
                ) : (
                  <FileText size="1em" style={{ fontSize: 26 }} />
                ))}
              {onToggle && i.canSend && (
                <span
                  role="presentation"
                  onClick={(e) => e.stopPropagation()}
                  style={{ position: 'absolute', top: 6, left: 8 }}
                >
                  <Checkbox
                    checked={selected?.has(key)}
                    onChange={() => onToggle(i)}
                    aria-label={`选中 ${i.fileName ?? ''}`}
                  />
                </span>
              )}
              {i.kind === 2 &&
                (i.processingStatus === 1 || i.processingStatus === 3) && (
                  <span
                    style={{
                      position: 'absolute',
                      left: 6,
                      bottom: 6,
                      padding: '0 4px',
                      borderRadius: 4,
                      fontSize: 12,
                      lineHeight: '16px',
                      color:
                        i.processingStatus === 1 ? palette.onPrimary : '#fff',
                      background:
                        i.processingStatus === 1
                          ? palette.link
                          : palette.orange,
                    }}
                  >
                    {i.processingStatus === 1 ? '压缩中' : '未压缩'}
                  </span>
                )}
            </button>
            <div
              style={{
                padding: '8px 10px',
                display: 'grid',
                gap: 4,
                fontSize: 12,
              }}
            >
              <div
                style={{
                  display: 'flex',
                  gap: 6,
                  alignItems: 'center',
                  flexWrap: 'wrap',
                }}
              >
                <span style={{ color: palette.ink, fontWeight: 600 }}>
                  {i.categoryName}
                </span>
                {/* 有编辑权限时下面的开关已写明可发客户、用于发品，卡片只留开关，不再重复标签（UI-139 第 7 批） */}
                {!i.canSend && !onFlag && <Pill tone="mute">仅内部</Pill>}
                {i.forListing && !(onFlag && listingSwitch) && (
                  <Pill tone="green">用于发品</Pill>
                )}
              </div>
              <div
                style={{
                  color: palette.mute,
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                  whiteSpace: 'nowrap',
                }}
                title={i.note || i.fileName}
              >
                {i.sourceNo ? `${i.sourceNo} · ` : ''}
                {i.uploaderName ?? ''}
                {i.uploadedAt ? ` · ${i.uploadedAt.slice(0, 10)}` : ''}
                {!i.sourceNo && !i.uploaderName && (i.note || i.fileName)}
              </div>
              {onFlag && (
                <div
                  style={{
                    display: 'flex',
                    gap: 10,
                    alignItems: 'center',
                    flexWrap: 'wrap',
                  }}
                >
                  <Tooltip title="可以发给客户（可下载）">
                    <Space size={4}>
                      <Switch
                        size="small"
                        checked={i.canSend}
                        onChange={(v) => onFlag(i, { canSend: v })}
                        aria-label="可发客户"
                      />
                      <span>可发客户</span>
                    </Space>
                  </Tooltip>
                  {listingSwitch && (
                    <Space size={4}>
                      <Switch
                        size="small"
                        checked={i.forListing}
                        disabled={!i.canSend}
                        onChange={(v) => onFlag(i, { forListing: v })}
                        aria-label="用于发品"
                      />
                      <span>用于发品</span>
                    </Space>
                  )}
                </div>
              )}
              {onDelete && i.category === 5 && (
                <button
                  type="button"
                  className="zhul-link"
                  style={{ color: palette.redInk }}
                  onClick={() => onDelete(i)}
                >
                  <Trash2 size="1em" /> 删除
                </button>
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
};

/** 预览弹窗：图片、视频直接用链接，文件新窗口打开 */
export const usePreviewer = (
  brand: string,
  model: string,
  fetchUrls: FetchUrls = mediaApi.urls,
) => {
  const { message } = App.useApp();
  const [state, setState] = useState<{
    url: string;
    name: string;
    video: boolean;
  }>();
  const open = async (i: MediaItem, previews: Record<string, string>) => {
    try {
      const url =
        i.publicUrl ??
        previews[itemKey(i)] ??
        (await fetchUrls([refOf(i, brand, model)], false))[0]?.url;
      if (!url) return;
      if (i.kind === 3) {
        window.open(url, '_blank', 'noopener');
        return;
      }
      setState({
        url,
        name: i.fileName ?? i.categoryName,
        video: i.kind === 2,
      });
    } catch (e) {
      message.error(readBizError(e).message);
    }
  };
  const node = (
    <Modal
      mask={{ closable: true }}
      open={!!state}
      title={state?.name}
      footer={null}
      width={state?.video ? 860 : 720}
      onCancel={() => setState(undefined)}
      destroyOnHidden
    >
      {state?.video ? (
        // biome-ignore lint/a11y/useMediaCaption: 素材视频没有字幕
        <video
          src={state.url}
          controls
          autoPlay
          style={{ width: '100%', maxHeight: '70vh', borderRadius: 8 }}
        />
      ) : (
        state && (
          <img
            src={state.url}
            alt={state.name}
            style={{ width: '100%', maxHeight: '70vh', objectFit: 'contain' }}
          />
        )
      )}
    </Modal>
  );
  return { open, node };
};

/** 参考素材：同系列 → 同品牌同品类 → 同品牌 → 同品类其他品牌，按热度排序，展开查看与下载素材包 */
const ReferencePanel: React.FC<{ brand: string; model: string }> = ({
  brand,
  model,
}) => {
  const { palette } = useAppTheme();
  const { message } = App.useApp();
  const [data, setData] = useState<MediaReference>();
  const [loading, setLoading] = useState(false);
  const [expanded, setExpanded] = useState<string>();
  const [items, setItems] = useState<
    Record<string, { list: MediaItem[]; previews: Record<string, string> }>
  >({});
  const preview = usePreviewer(brand, model);
  /** 取参考素材失败：显示原因加重试，不显示成「没有找到」（UI-139 C6） */
  const [error, setError] = useState<string>();

  // 换了型号或连点重试时，上一次迟到的结果不覆盖当前型号的参考素材（UI-139 harden）
  const latest = useLatestRequest();
  const loadRefs = useCallback(() => {
    const current = latest();
    setLoading(true);
    setError(undefined);
    mediaApi
      .references(brand, model)
      .then((d) => current() && setData(d))
      .catch((e) => current() && setError(readBizError(e).message))
      .finally(() => current() && setLoading(false));
  }, [brand, model, latest]);
  useEffect(() => {
    loadRefs();
  }, [loadRefs]);

  const expand = async (b: string, m: string) => {
    const key = `${b}|${m}`;
    if (expanded === key) {
      setExpanded(undefined);
      return;
    }
    setExpanded(key);
    if (items[key]) return;
    try {
      const d = await mediaApi.detail(b, m);
      const list = d.groups
        .flatMap((g) => g.items)
        .filter((i) => i.canSend && i.kind !== 3);
      const previews = await loadPreviews(list, b, m);
      setItems((prev) => ({ ...prev, [key]: { list, previews } }));
    } catch (e) {
      message.error(readBizError(e).message);
    }
  };

  const downloadPack = async (b: string, m: string) => {
    try {
      const d = await mediaApi.detail(b, m);
      const list = d.groups
        .flatMap((g) => g.items)
        .filter((i) => i.canSend && i.kind !== 3)
        .slice(0, MAX_DOWNLOAD);
      if (list.length === 0) return;
      const refs = list.map((i) => refOf(i, b, m));
      if (refs.length > 1)
        await mediaApi.downloadZip(refs, `素材-${b}-${m}.zip`);
      else await downloadAll(await mediaApi.urls(refs, true));
    } catch (e) {
      message.error(readBizError(e).message);
    }
  };

  if (loading) return <Skeleton active paragraph={{ rows: 3 }} />;
  if (error) return <ErrorState compact message={error} onRetry={loadRefs} />;
  if (!data || data.level === 0) {
    return (
      <div style={{ color: palette.mute, fontSize: 13 }}>
        同品牌里没有找到有素材的型号（不参考其他品牌）。
      </div>
    );
  }
  return (
    <div style={{ display: 'grid', gap: 8 }}>
      <div style={{ fontSize: 13, color: palette.sub }}>
        按{data.levelName}找到 {data.models.length}{' '}
        个有素材的型号，按询盘热度排序
      </div>
      {data.models.map((r) => {
        const key = `${r.brand}|${r.model}`;
        const open = expanded === key;
        return (
          <div
            key={key}
            style={{
              border: `1px solid ${palette.hairline}`,
              borderRadius: 12,
              padding: '8px 12px',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <Button
                size="small"
                type="text"
                icon={open ? <Minus size="1em" /> : <Plus size="1em" />}
                aria-label={open ? '收起' : '展开'}
                onClick={() => expand(r.brand, r.model)}
              />
              <span style={{ fontWeight: 600, color: palette.ink }}>
                {r.brand} {r.model}
              </span>
              <span
                style={{
                  color: palette.mute,
                  fontSize: 12,
                  flex: 1,
                  minWidth: 0,
                }}
              >
                {r.productName} · 询盘 {r.inquiryCount} 次 · 成交 {r.dealCount}{' '}
                次
              </span>
              <Button
                size="small"
                icon={<Download size="1em" />}
                onClick={() => downloadPack(r.brand, r.model)}
              >
                下载素材包
              </Button>
            </div>
            {open && (
              <div style={{ marginTop: 10 }}>
                {items[key] ? (
                  <MediaGrid
                    items={items[key].list}
                    previews={items[key].previews}
                    onOpen={(i) => preview.open(i, items[key].previews)}
                  />
                ) : (
                  <Skeleton active paragraph={{ rows: 2 }} />
                )}
              </div>
            )}
          </div>
        );
      })}
      {preview.node}
    </div>
  );
};

/** 一个型号的素材：按分组（官方资料在前，其余按业务流程）展示 */
export const MediaDrawer: React.FC<{
  brand?: string;
  model?: string;
  open: boolean;
  onClose: () => void;
  /** 标记、上传、删除后通知外层刷新 */
  onChanged?: () => void;
}> = ({ brand: brandProp, model, open, onClose, onChanged }) => {
  // 没有品牌的型号按空品牌查（素材按「品牌 + 型号」建索引，空品牌也是一个键），不能当作没指定型号（UI-139）
  const brand = brandProp ?? '';
  const { palette } = useAppTheme();
  const { message } = App.useApp();
  const confirmDanger = useConfirmDanger();
  const { hasPerm } = usePermission();
  const canEdit = hasPerm(PERM_EDIT);
  const canUpload = hasPerm(PERM_UPLOAD);
  const [detail, setDetail] = useState<MediaDetail>();
  const [previews, setPreviews] = useState<Record<string, string>>({});
  const [error, setError] = useState<string>();
  const [loading, setLoading] = useState(false);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [showRefs, setShowRefs] = useState(false);
  const [note, setNote] = useState('');
  /** 点了「上传网络图片」才出现来源说明和选图入口（UI-139 第 6 批 C18：原来来源说明框常驻抽屉顶部） */
  const [adding, setAdding] = useState(false);
  const [uploading, setUploading] = useState(0);
  const preview = usePreviewer(brand, model ?? '');

  const load = useCallback(async () => {
    if (!model) return;
    setLoading(true);
    setError(undefined);
    try {
      const d = await mediaApi.detail(brand, model);
      setDetail(d);
      setPreviews(
        await loadPreviews(
          d.groups.flatMap((g) => g.items),
          brand,
          model,
        ),
      );
    } catch (e) {
      setError(readBizError(e).message);
    } finally {
      setLoading(false);
    }
  }, [brand, model]);

  useEffect(() => {
    if (open) {
      setSelected(new Set());
      setShowRefs(false);
      setAdding(false);
      load();
    }
  }, [open, load]);

  const all = useMemo(
    () => detail?.groups.flatMap((g) => g.items) ?? [],
    [detail],
  );
  const emptyGroups = detail?.groups.filter((g) => g.items.length === 0) ?? [];

  const flag = async (
    i: MediaItem,
    change: { canSend?: boolean; forListing?: boolean },
  ) => {
    if (!model) return;
    try {
      await mediaApi.flag(refOf(i, brand, model), change);
      await load();
      onChanged?.();
    } catch (e) {
      message.error(readBizError(e).message);
    }
  };

  const remove = (i: MediaItem) =>
    confirmDanger({
      title: '删除这张网络图片？',
      onOk: async () => {
        try {
          await mediaApi.deleteNetwork(i.itemId as number);
          await load();
          onChanged?.();
        } catch (e) {
          message.error(readBizError(e).message);
        }
      },
    });

  const downloadSelected = async () => {
    if (!model) return;
    const list = all.filter((i) => selected.has(itemKey(i)));
    try {
      // 一个直接下载，多个打成 zip：浏览器会拦下连续的多个下载，只能下到第一个（BUS-121）
      const refs = list.map((i) => refOf(i, brand, model));
      if (refs.length > 1)
        await mediaApi.downloadZip(refs, `素材-${brand}-${model}.zip`);
      else await downloadAll(await mediaApi.urls(refs, true));
    } catch (e) {
      message.error(readBizError(e).message);
    }
  };

  const toggle = (i: MediaItem) => {
    const key = itemKey(i);
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else if (next.size < MAX_DOWNLOAD) next.add(key);
      else message.warning(`一次最多下载 ${MAX_DOWNLOAD} 个文件`);
      return next;
    });
  };

  return (
    <Drawer
      open={open}
      onClose={onClose}
      size="min(880px, 96vw)"
      destroyOnHidden
      title={
        <div>
          <div style={{ fontSize: 16 }}>
            {brand} {model}
          </div>
          {detail?.productName && (
            <div style={{ fontSize: 12, color: palette.mute, fontWeight: 400 }}>
              {detail.productName}
            </div>
          )}
        </div>
      }
      extra={
        <Space>
          {canUpload && !adding && (
            <Button
              icon={<CloudUpload size="1em" />}
              loading={uploading > 0}
              onClick={() => setAdding(true)}
            >
              上传网络图片
            </Button>
          )}
          <Button
            type="primary"
            icon={<Download size="1em" />}
            disabled={selected.size === 0}
            onClick={downloadSelected}
          >
            下载选中{selected.size > 0 ? ` (${selected.size})` : ''}
          </Button>
        </Space>
      }
    >
      {canUpload && adding && (
        <div style={{ display: 'flex', gap: 8, marginBottom: 16 }}>
          <Input
            autoFocus
            value={note}
            onChange={(e) => setNote(e.target.value)}
            maxLength={500}
            placeholder="选填，如网址"
            prefix={<span style={{ color: palette.mute }}>来源</span>}
            aria-label="网络图片来源说明"
          />
          <Upload
            accept="image/jpeg,image/png,image/webp"
            multiple
            showUploadList={false}
            beforeUpload={(file) => {
              if (!model) return Upload.LIST_IGNORE;
              setUploading((n) => n + 1);
              mediaApi
                .uploadNetwork(brand, model, file, note.trim() || undefined)
                .then(() => load().then(() => onChanged?.()))
                .catch((e) =>
                  message.error(`${file.name}：${readBizError(e).message}`),
                )
                .finally(() => setUploading((n) => n - 1));
              return Upload.LIST_IGNORE;
            }}
          >
            <Button
              type="primary"
              icon={<CloudUpload size="1em" />}
              loading={uploading > 0}
            >
              选择图片
            </Button>
          </Upload>
          <Button onClick={() => setAdding(false)}>收起</Button>
        </div>
      )}
      {error ? (
        <ErrorHint message={error} onRetry={load} />
      ) : loading && !detail ? (
        <Skeleton active paragraph={{ rows: 8 }} />
      ) : (
        detail && (
          <div style={{ display: 'grid', gap: 20 }}>
            {!detail.hasSendable && (
              <div
                style={{
                  border: `1px dashed ${palette.hairline}`,
                  borderRadius: 12,
                  padding: 14,
                  background: palette.inset,
                }}
              >
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 10,
                    marginBottom: showRefs ? 12 : 0,
                  }}
                >
                  <span style={{ color: palette.ink, fontWeight: 600 }}>
                    这个型号还没有可发给客户的图片或视频
                  </span>
                  <span style={{ flex: 1 }} />
                  <Button size="small" onClick={() => setShowRefs((v) => !v)}>
                    {showRefs ? '收起参考素材' : '参考素材'}
                  </Button>
                </div>
                {showRefs && model && (
                  <ReferencePanel brand={brand} model={model} />
                )}
              </div>
            )}
            {/* 只列有素材的分组，没有素材的分组合成一行（UI-139 第 6 批 C18：原来 7 个分组各写一行「暂无」） */}
            {detail.groups
              .filter((g) => g.items.length > 0)
              .map((g) => (
                <section key={g.name}>
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'baseline',
                      gap: 8,
                      marginBottom: 10,
                    }}
                  >
                    <h3 style={{ margin: 0, fontSize: 14, color: palette.ink }}>
                      {g.name}
                    </h3>
                    <span style={{ fontSize: 12, color: palette.mute }}>
                      {g.items.length}
                    </span>
                  </div>
                  <MediaGrid
                    items={g.items}
                    previews={previews}
                    selected={selected}
                    onToggle={toggle}
                    onOpen={(i) => preview.open(i, previews)}
                    onFlag={canEdit ? flag : undefined}
                    onDelete={canUpload || canEdit ? remove : undefined}
                  />
                </section>
              ))}
            {/* 全部分组都空时上面已写「还没有可发给客户的图片或视频」，不再重复一行 */}
            {emptyGroups.length > 0 &&
              emptyGroups.length < detail.groups.length && (
                <div style={{ fontSize: 13, color: palette.mute }}>
                  以下分组暂无素材：
                  {emptyGroups.map((g) => g.name).join('、')}
                </div>
              )}
          </div>
        )
      )}
      {preview.node}
    </Drawer>
  );
};

export default MediaDrawer;
