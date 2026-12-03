import XMarkdown from '@ant-design/x-markdown';
import { useAccess } from '@umijs/max';
import {
  Alert,
  App,
  Button,
  Drawer,
  Input,
  Modal,
  Popconfirm,
  Result,
  Space,
  Switch,
  Table,
  Tooltip,
  Upload,
} from 'antd';
import {
  CircleCheck,
  CircleX,
  FileText,
  Inbox,
  Pencil,
  UploadIcon,
} from 'lucide-react';
import { Callout } from '@/components/Callout';
import { MONO_FONT } from '@/theme/fonts';
import '@ant-design/x-markdown/es/XMarkdown/index.css';
import React, { useEffect, useState } from 'react';
import { tableEmpty } from '@/components/EmptyState';
import { Pill } from '@/pages/inquiry/shared/components';
import { useAppTheme } from '@/theme/AppTheme';
import { choiceCard } from '@/theme/selection';
import { PLATFORM_META } from '../products/cards/SeoCard';
import {
  type ContentAiResult,
  type ContentBlock,
  type ContentConfirmResult,
  type ContentFile,
  type ContentPreview,
  contentApi,
  type MarketingPlatform,
  readBizError,
  type UploadEntry,
} from '../service';

const LANG_NAME: Record<string, string> = {
  zh: '中文',
  en: 'EN',
  ru: 'RU',
};
const TYPE_NAME: Record<string, string> = {
  facts: '资料包',
  marketing: '营销包',
};
/** 文件说明：资料包 · 中文 / 阿里国际站营销包 · EN / 关键词库 · EN；旧格式另外标出 */
const packageLabel = (f: {
  type?: string;
  platform?: string;
  part?: string;
  lang?: string;
  schema?: number;
}) =>
  [
    f.part === 'keywords'
      ? '关键词库'
      : f.platform && PLATFORM_META[f.platform as MarketingPlatform]
        ? `${PLATFORM_META[f.platform as MarketingPlatform].label}${TYPE_NAME.marketing}`
        : TYPE_NAME[f.type ?? ''],
    LANG_NAME[f.lang ?? ''] ?? f.lang,
    f.type && f.schema !== 2 ? '旧格式' : undefined,
  ]
    .filter(Boolean)
    .join(' · ') || '—';

/** 块键「部分:章节名」里的章节名 */
const sectionName = (b: ContentBlock) => b.section.split(':').pop() ?? '';
/** 列表块摘要取哪一列：应用场景、关键词库、帖子取第二列 */
const SUMMARY_COLUMN: Record<string, number> = {
  APPS: 1,
  KEYWORD_LIBRARY: 1,
  POSTS: 1,
  VIDEOS: 1,
};
/** 帖子、视频方案的原文按 Markdown 排版显示 */
const MARKDOWN_SECTIONS = new Set(['POSTS', 'VIDEOS']);
const MAX_FILES = 50;
const MAX_BYTES = 1024 * 1024;

const fileState = (p: ContentPreview) => {
  if (p.confirmable) return { text: '可确认', tone: 'green' as const };
  if (p.errors.length) return { text: '不能确认', tone: 'red' as const };
  const n = p.blocks.filter((b) => !b.skipped && b.errors.length).length;
  return { text: `${n} 处待处理`, tone: 'orange' as const };
};

/** 解析结果一列：文本块显示正文，列表块显示条数与前几条 */
const BlockSummary: React.FC<{ b: ContentBlock }> = ({ b }) => {
  const { palette } = useAppTheme();
  if (b.text !== undefined && b.text !== null) {
    return (
      <span
        style={{
          display: '-webkit-box',
          WebkitLineClamp: 2,
          WebkitBoxOrient: 'vertical',
          overflow: 'hidden',
          color: palette.ink,
        }}
      >
        {b.text}
      </span>
    );
  }
  return (
    <span style={{ color: palette.ink }}>
      {b.count} 条
      {b.rows.length > 0 && (
        <span style={{ color: palette.mute }}>
          {' · '}
          {b.rows
            .slice(0, 3)
            .map((r) => r[SUMMARY_COLUMN[sectionName(b)] ?? 0])
            .join('、')}
          {b.rows.length > 3 ? ' …' : ''}
        </span>
      )}
    </span>
  );
};

export const UploadDrawer: React.FC<{
  open: boolean;
  onClose: () => void;
  onDone: () => void;
  /** 行内上传：只接收这个商品的文件 */
  product?: { id: number; label: string };
  /** 入口：facts 资料任务只收资料包，marketing 营销任务只收营销包，combined 两种一起上传并自动审核 */
  entry: UploadEntry;
  /** AI 生成结果：预载两份原文预览，确认时按权限分别写入（技术问答随资料包审核通过，资料仍待核），可以放弃 */
  aiJobId?: number;
}> = ({ open, onClose, onDone, product, entry, aiJobId }) => {
  const ai = aiJobId != null;
  const combined = entry === 'combined' && !ai;
  const { palette } = useAppTheme();
  const { message } = App.useApp();
  const access = useAccess() as Record<string, boolean>;
  const canWrite = combined
    ? !!access['product:content:edit'] && !!access['operations:marketing:edit']
    : !!access[
        entry === 'facts' ? 'product:content:edit' : 'operations:marketing:edit'
      ];
  // 一起上传：先分别选资料包和营销包，点「下一步」再一起解析
  const [factPicks, setFactPicks] = useState<ContentFile[]>([]);
  const [marketingPicks, setMarketingPicks] = useState<ContentFile[]>([]);
  const [files, setFiles] = useState<ContentFile[]>([]);
  const [previews, setPreviews] = useState<ContentPreview[]>([]);
  const [active, setActive] = useState(0);
  const [loading, setLoading] = useState(false);
  const [editing, setEditing] = useState<ContentBlock>();
  const [draft, setDraft] = useState('');
  const [result, setResult] = useState<ContentConfirmResult>();
  const [aiResult, setAiResult] = useState<ContentAiResult>();

  const reset = () => {
    setFactPicks([]);
    setMarketingPicks([]);
    setFiles([]);
    setPreviews([]);
    setActive(0);
    setResult(undefined);
  };

  const close = () => {
    if (result && result.succeeded > 0) onDone();
    reset();
    onClose();
  };

  const runPreview = async (next: ContentFile[]) => {
    setLoading(true);
    try {
      // AI 结果有资料包和营销包，用「一起上传」的预览解析两种
      setPreviews(
        await contentApi.preview(ai ? 'combined' : entry, next, product?.id),
      );
      setFiles(next);
    } catch (e) {
      message.error(readBizError(e).message);
    } finally {
      setLoading(false);
    }
  };

  // AI 结果：打开时取两份原文（已写入的那份不再预览）
  useEffect(() => {
    if (!open || aiJobId == null) return;
    setLoading(true);
    contentApi
      .aiResult(aiJobId)
      .then((r) => {
        setAiResult(r);
        const next: ContentFile[] = [];
        if (!r.factsImported && r.factsMarkdown)
          next.push({ fileName: r.factsFileName, content: r.factsMarkdown });
        if (!r.marketingImported && r.marketingMarkdown)
          next.push({
            fileName: r.marketingFileName,
            content: r.marketingMarkdown,
          });
        setActive(0);
        return runPreview(next);
      })
      .catch((e) => message.error(readBizError(e).message))
      .finally(() => setLoading(false));
  }, [open, aiJobId]);

  const abandon = async () => {
    if (aiJobId == null) return;
    try {
      await contentApi.aiAbandon(aiJobId);
      message.success('已放弃这次 AI 生成的结果');
      onDone();
      reset();
      onClose();
    } catch (e) {
      message.error(readBizError(e).message);
    }
  };

  const readFiles = async (list: File[]) => {
    if (list.length > MAX_FILES) {
      message.error(`一次最多上传 ${MAX_FILES} 个文件`);
      return null;
    }
    const big = list.find((f) => f.size > MAX_BYTES);
    if (big) {
      message.error(`「${big.name}」超过 1MB`);
      return null;
    }
    return Promise.all(
      list.map(async (f) => ({ fileName: f.name, content: await f.text() })),
    );
  };

  const pick = async (list: File[]) => {
    const read = await readFiles(list);
    if (!read) return;
    setActive(0);
    await runPreview(read);
  };

  /** 一起上传的第一步：两个区域分别选文件，不立即解析 */
  const pickInto =
    (set: React.Dispatch<React.SetStateAction<ContentFile[]>>) =>
    async (list: File[]) => {
      const read = await readFiles(list);
      if (read) set((prev) => [...prev, ...read]);
    };

  const update = (index: number, change: Partial<ContentFile>) =>
    runPreview(files.map((f, i) => (i === index ? { ...f, ...change } : f)));

  /** 当前项对应的上传文件（v2 营销文件拆成多项时，多项对应同一个文件） */
  const fileOf = (i: number) => previews[i]?.fileIndex ?? i;

  const toggleSkip = (b: ContentBlock, skip: boolean) => {
    const index = fileOf(active);
    const current = files[index].skip ?? [];
    update(index, {
      skip: skip
        ? [...current, b.section]
        : current.filter((s) => s !== b.section),
    });
  };

  const saveEdit = async () => {
    if (!editing) return;
    const index = fileOf(active);
    await update(index, {
      edits: { ...(files[index].edits ?? {}), [editing.section]: draft },
    });
    setEditing(undefined);
  };

  const confirm = async () => {
    setLoading(true);
    try {
      // 有可确认项的文件整份提交；服务端重新解析，只写可确认的项
      const indexes = new Set(
        previews.filter((p) => p.confirmable).map((p) => p.fileIndex),
      );
      const ok = files.filter((_, i) => indexes.has(i));
      setResult(
        ai && aiJobId != null
          ? await contentApi.aiConfirm(aiJobId, ok)
          : await contentApi.confirm(entry, ok, product?.id),
      );
    } catch (e) {
      message.error(readBizError(e).message);
    } finally {
      setLoading(false);
    }
  };

  // AI 结果按权限分别写：至少能写其中一份才可以确认
  const canConfirm = ai
    ? !!aiResult && (aiResult.canFacts || aiResult.canMarketing)
    : canWrite;
  const confirmable = previews.filter((p) => p.confirmable).length;
  const blocked = previews.length - confirmable;
  const p = previews[active];

  const blockColumns = [
    {
      title: '章节',
      key: 'label',
      width: 130,
      render: (_: unknown, b: ContentBlock) => (
        <span
          style={{
            fontWeight: 600,
            color: b.skipped ? palette.mute : palette.ink,
          }}
        >
          {b.label}
          {b.edited && (
            <span style={{ fontSize: 12, color: palette.link, marginLeft: 4 }}>
              已修改
            </span>
          )}
        </span>
      ),
    },
    {
      title: '解析结果',
      key: 'summary',
      render: (_: unknown, b: ContentBlock) => (
        <div style={{ opacity: b.skipped ? 0.45 : 1 }}>
          <BlockSummary b={b} />
          {b.errors.map((e) => (
            <div key={e} style={{ fontSize: 12, color: palette.red }}>
              {e}
            </div>
          ))}
          {b.hints.slice(1).map((h) => (
            <div key={h} style={{ fontSize: 12, color: palette.orange }}>
              {h}
            </div>
          ))}
        </div>
      ),
    },
    {
      title: '写入位置',
      key: 'target',
      width: 110,
      render: (_: unknown, b: ContentBlock) =>
        b.target === 'shared' ? (
          <Pill tone="cyan">共享商品库</Pill>
        ) : (
          <Pill tone="gray">本公司</Pill>
        ),
    },
    {
      title: '处理',
      key: 'action',
      width: 200,
      render: (_: unknown, b: ContentBlock) => (
        <Space size={8}>
          {/* lint-ui-ignore table-switch: 导入预览里逐块选「写入 / 跳过」，不是启用、停用，读屏文字也不同 */}
          <Switch
            size="small"
            checked={!b.skipped}
            onChange={(on) => toggleSkip(b, !on)}
            aria-label={`写入${b.label}`}
          />
          <span
            style={{
              fontSize: 12,
              color: b.skipped ? palette.mute : palette.sub,
            }}
          >
            {b.skipped ? '跳过' : (b.hints[0] ?? '写入')}
          </span>
          <Tooltip title="修改这一节">
            <Button
              type="text"
              size="small"
              icon={<Pencil size="1em" />}
              onClick={() => {
                setDraft(b.raw);
                setEditing(b);
              }}
              aria-label={`修改${b.label}`}
            />
          </Tooltip>
        </Space>
      ),
    },
  ];

  return (
    <Drawer
      mask={{ closable: false }}
      open={open}
      onClose={close}
      size="min(1240px, 96vw)"
      destroyOnHidden
      title={
        result
          ? '写入结果'
          : ai
            ? `AI 生成结果 · 确认写入${product ? ` · ${product.label}` : ''}`
            : combined
              ? `一起上传资料与营销${product ? ` · ${product.label}` : ''}`
              : product
                ? `上传 · ${product.label}（只接收这个商品的文件）`
                : '上传内容包 · 解析预览'
      }
      footer={
        result ? (
          <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
            <Button type="primary" onClick={close}>
              完成
            </Button>
          </div>
        ) : combined && previews.length === 0 ? (
          <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end' }}>
            <Button onClick={close}>取消</Button>
            <Button
              type="primary"
              loading={loading}
              disabled={factPicks.length + marketingPicks.length === 0}
              onClick={() => {
                setActive(0);
                runPreview([...factPicks, ...marketingPicks]);
              }}
            >
              下一步：一起解析
            </Button>
          </div>
        ) : previews.length > 0 ? (
          <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
            {ai ? (
              <Popconfirm
                title="放弃这次 AI 生成的结果？"
                description="不写入任何内容，可以重新生成"
                okText="放弃"
                okButtonProps={{ danger: true }}
                onConfirm={abandon}
              >
                <Button danger>放弃结果</Button>
              </Popconfirm>
            ) : (
              <Button icon={<UploadIcon size="1em" />} onClick={reset}>
                重新选择文件
              </Button>
            )}
            <span style={{ flex: 1 }} />
            <Button onClick={close}>取消</Button>
            <Tooltip
              title={
                canConfirm
                  ? undefined
                  : ai
                    ? '需要「商品内容维护」或「营销内容维护」权限'
                    : combined
                      ? '需要「商品内容维护」和「营销内容维护」两个权限'
                      : `没有「${entry === 'facts' ? '商品内容维护' : '营销内容维护'}」权限`
              }
            >
              <Button
                type="primary"
                loading={loading}
                disabled={!canConfirm || confirmable === 0}
                onClick={confirm}
              >
                {combined ? '写入并自动审核' : '写入'} {confirmable}{' '}
                {previews.length > files.length ? '项' : '个文件'}
              </Button>
            </Tooltip>
          </div>
        ) : null
      }
    >
      {result ? (
        <div>
          <Result
            status={result.failed ? 'warning' : 'success'}
            title={`写入成功 ${result.succeeded} 个${result.failed ? `，失败 ${result.failed} 个` : ''}`}
            subTitle={
              [
                result.approvedFaqs
                  ? `技术问答 ${result.approvedFaqs} 条随资料包审核通过`
                  : '',
                result.verifiedProducts != null
                  ? `自动核对资料 ${result.verifiedProducts} 个商品`
                  : '',
              ]
                .filter(Boolean)
                .join('，') || undefined
            }
          />
          <div style={{ display: 'grid', gap: 8 }}>
            {result.items.map((it, i) => (
              <div
                key={it.fileName + String(i)}
                style={{
                  display: 'flex',
                  gap: 10,
                  padding: '10px 14px',
                  borderRadius: 10,
                  background: palette.inset,
                }}
              >
                {it.success ? (
                  <CircleCheck size="1em" style={{ color: palette.green }} />
                ) : (
                  <CircleX size="1em" style={{ color: palette.red }} />
                )}
                <div>
                  <b style={{ color: palette.ink }}>{it.fileName}</b>
                  {it.productLabel && (
                    <span style={{ color: palette.mute }}>
                      {' '}
                      · {it.productLabel} ·{' '}
                      {it.part === 'keywords'
                        ? '关键词库 · '
                        : it.platform
                          ? `${PLATFORM_META[it.platform]?.label} · `
                          : ''}
                      {LANG_NAME[it.lang ?? ''] ?? ''}
                    </span>
                  )}
                  <div style={{ fontSize: 12, color: palette.sub }}>
                    {it.message}
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      ) : combined && previews.length === 0 ? (
        <div style={{ display: 'grid', gap: 16 }}>
          {(
            [
              ['商品资料（资料包，中文）', factPicks, setFactPicks],
              ['营销内容（营销包）', marketingPicks, setMarketingPicks],
            ] as const
          ).map(([title, picks, set]) => (
            <div key={title} style={{ display: 'grid', gap: 8 }}>
              <div style={{ fontWeight: 600 }}>{title}</div>
              <div>
                <Upload.Dragger
                  multiple
                  accept=".md,.markdown,.txt"
                  showUploadList={false}
                  beforeUpload={(f, list) => {
                    if (f === list[list.length - 1]) pickInto(set)(list);
                    return false;
                  }}
                >
                  <p className="ant-upload-text">点击或拖入 Markdown 文件</p>
                </Upload.Dragger>
              </div>
              {picks.map((f) => (
                <div
                  key={f.fileName}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 8,
                    marginTop: 6,
                    fontSize: 13,
                  }}
                >
                  <FileText size="1em" /> {f.fileName}
                  <button
                    type="button"
                    className="zhul-link"
                    style={{ marginLeft: 'auto' }}
                    onClick={() =>
                      set((prev) =>
                        prev.filter((x) => x.fileName !== f.fileName),
                      )
                    }
                  >
                    移除
                  </button>
                </div>
              ))}
            </div>
          ))}
          <Callout>
            <div style={{ fontWeight: 600, color: palette.ink }}>
              一起解析，确认后自动审核
            </div>
            确认后照常写入：资料包写入共享商品库，营销包写入本公司各平台；资料包写入成功的商品，待审核的技术问答自动审核通过，资料自动标为已核。
          </Callout>
        </div>
      ) : previews.length === 0 ? (
        <div>
          <Upload.Dragger
            multiple
            accept=".md,.markdown,.txt"
            showUploadList={false}
            disabled={loading}
            beforeUpload={(_, list) => {
              // 多选时每个文件都会回调一次，只在最后一个处理整批
              if (_ === list[list.length - 1]) pick(list);
              return false;
            }}
          >
            <p className="ant-upload-drag-icon">
              <Inbox size="1em" />
            </p>
            <p className="ant-upload-text">
              {loading ? '正在解析…' : '点击或拖入 Markdown 文件'}
            </p>
            <p className="ant-upload-hint">
              {entry === 'facts'
                ? '按《商品内容规范 v2》的资料包（schema: 2、type: facts、lang: zh）；旧格式资料包和 llm-wiki 商品文件也能上传。营销包请到运营管理 → 营销任务上传。'
                : '按《商品内容规范 v2》的营销包（schema: 2、type: marketing）：一个文件可以包含关键词库、多个平台和「独立站俄文」，按项预览、按项写入；单独的俄文文件只写独立站。旧格式营销包也能上传。资料包请到运营管理 → 资料任务上传。'}
              一次最多 50 个，每个不超过 1MB
            </p>
          </Upload.Dragger>
          <Callout style={{ marginTop: 16 }}>
            <div style={{ fontWeight: 600, color: palette.ink }}>
              上传后先解析预览，确认后才写入
            </div>
            资料包（中文）写入共享商品库：规格、应用场景只替换未核实的，兼容型号、技术资料只增不删，技术问答随资料包审核通过，资料待确认项整份替换。营销包只属于本公司：关键词库整份替换，各平台的标题、属性、卖点、详情、FAQ、帖子等按块替换。
          </Callout>
        </div>
      ) : (
        <div
          style={{
            display: 'flex',
            gap: 20,
            alignItems: 'flex-start',
            flexWrap: 'wrap',
          }}
        >
          <div style={{ flex: '0 0 300px', maxWidth: '100%' }}>
            <div
              style={{
                fontSize: 12,
                fontWeight: 600,
                color: palette.sub,
                marginBottom: 8,
              }}
            >
              {files.length} 个文件
              {previews.length > files.length ? `，${previews.length} 项` : ''}
              {blocked > 0 ? ` · ${blocked} 项不能确认` : ''}
            </div>
            <div style={{ display: 'grid', gap: 8 }}>
              {previews.map((f, i) => {
                const s = fileState(f);
                const on = i === active;
                return (
                  <button
                    type="button"
                    key={`${f.fileIndex}-${f.part ?? ''}`}
                    onClick={() => setActive(i)}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: 8,
                      padding: '10px 12px',
                      borderRadius: 10,
                      textAlign: 'left',
                      cursor: 'pointer',
                      ...choiceCard(palette, on, {
                        bg: palette.inset,
                        border: 'transparent',
                      }),
                      color: palette.ink,
                    }}
                  >
                    <FileText
                      size="1em"
                      style={{ color: on ? palette.link : palette.mute }}
                    />
                    <span style={{ flex: 1, minWidth: 0 }}>
                      <span
                        style={{
                          display: 'block',
                          fontSize: 13,
                          fontWeight: 600,
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                          whiteSpace: 'nowrap',
                        }}
                      >
                        {f.fileName}
                        {f.part && (
                          <span style={{ color: palette.link }}>
                            {' · '}
                            {f.part === 'keywords'
                              ? '关键词库'
                              : f.part === 'site-ru'
                                ? '独立站俄文'
                                : PLATFORM_META[f.part as MarketingPlatform]
                                    ?.label}
                          </span>
                        )}
                      </span>
                      <span style={{ fontSize: 12, color: palette.mute }}>
                        {f.productLabel ?? f.model ?? '—'} · {packageLabel(f)}
                      </span>
                    </span>
                    <Pill tone={s.tone}>{s.text}</Pill>
                  </button>
                );
              })}
            </div>
          </div>
          {ai && aiResult && (
            <div style={{ flex: '1 1 100%', display: 'grid', gap: 8 }}>
              <Callout>
                <div style={{ fontWeight: 600, color: palette.ink }}>
                  写入后资料为「资料待核」
                </div>
                {`技术问答随资料包审核通过；规格、应用场景由人在「资料核对」里核对。${
                  aiResult.summary ? `AI 说明：${aiResult.summary}` : ''
                }${aiResult.selfScore != null ? `（营销内容自评 ${aiResult.selfScore} 分）` : ''}`}
              </Callout>
              {(!aiResult.canFacts || !aiResult.canMarketing) && (
                <Alert
                  type="warning"
                  showIcon
                  title={
                    aiResult.canFacts
                      ? '你没有「营销内容维护」权限：营销包不写入，保留待确认，由有权限的人确认'
                      : '你没有「商品内容维护」权限：资料包不写入，保留待确认，由有权限的人确认'
                  }
                />
              )}
              {(aiResult.factsImported || aiResult.marketingImported) && (
                <div style={{ fontSize: 12, color: palette.mute }}>
                  {aiResult.factsImported ? '资料包' : '营销包'}
                  已经写入，这里只列还没写入的部分。
                </div>
              )}
            </div>
          )}
          {p && (
            <div style={{ flex: 1, minWidth: 320 }}>
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 8,
                  marginBottom: 12,
                }}
              >
                <b style={{ fontSize: 16, color: palette.ink }}>
                  {p.productLabel ?? `${p.brand ?? '—'} · ${p.model ?? '—'}`}
                </b>
                {(p.type || p.lang) && (
                  <Pill tone="gray">{packageLabel(p)}</Pill>
                )}
              </div>
              {p.errors.length > 0 && (
                <Alert
                  type="error"
                  showIcon
                  style={{ marginBottom: 12 }}
                  title="这个文件不能确认"
                  description={p.errors.join('；')}
                />
              )}
              <Table<ContentBlock>
                rowKey="section"
                size="middle"
                columns={blockColumns}
                dataSource={p.blocks}
                pagination={false}
                loading={loading}
                locale={{
                  emptyText: tableEmpty('没有解析到内容', loading, true),
                }}
                expandable={{
                  rowExpandable: (b) => b.rows.length > 0,
                  expandedRowRender: (b) =>
                    MARKDOWN_SECTIONS.has(sectionName(b)) ? (
                      <div style={{ display: 'grid', gap: 12 }}>
                        {b.rows.map((r, i) => (
                          <div
                            key={`${r[0]}-${r[1]}-${String(i)}`}
                            style={{
                              padding: '10px 14px',
                              borderRadius: 10,
                              background: palette.inset,
                            }}
                          >
                            <div
                              style={{
                                fontSize: 12,
                                color: palette.sub,
                                marginBottom: 6,
                              }}
                            >
                              {r[0]} · {r[1]}
                            </div>
                            <XMarkdown>{r[2]}</XMarkdown>
                          </div>
                        ))}
                      </div>
                    ) : (
                      <Table
                        size="small"
                        rowKey={(_, i) => String(i)}
                        pagination={false}
                        dataSource={b.rows}
                        columns={b.columns.map((title, ci) => ({
                          title,
                          key: String(ci),
                          render: (_: unknown, r: string[]) => r[ci] || '—',
                        }))}
                      />
                    ),
                }}
              />
              {p.notes.length > 0 && (
                <div
                  style={{ marginTop: 10, fontSize: 12, color: palette.mute }}
                >
                  {p.notes.join('；')}
                </div>
              )}
            </div>
          )}
        </div>
      )}
      <Modal
        open={!!editing}
        title={`修改「${editing?.label ?? ''}」`}
        onCancel={() => setEditing(undefined)}
        onOk={saveEdit}
        okText="重新解析"
        cancelText="取消"
        width={720}
        destroyOnHidden
      >
        <div style={{ fontSize: 12, color: palette.sub, marginBottom: 8 }}>
          按内容包的格式修改这一节的正文（不含标题），清空等于不写入这一节。
        </div>
        <Input.TextArea
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          autoSize={{ minRows: 8, maxRows: 20 }}
          style={{ fontFamily: MONO_FONT }}
        />
      </Modal>
    </Drawer>
  );
};
