import {
  App,
  Button,
  Dropdown,
  Input,
  Modal,
  Popconfirm,
  Spin,
  Tooltip,
  Upload,
} from 'antd';
import {
  ChevronLeft,
  ChevronRight,
  CirclePlay,
  EyeOff,
  FileSpreadsheet,
  FileText,
  Image,
  Pencil,
  Trash2,
  UploadIcon,
} from 'lucide-react';
import React, { useEffect, useRef, useState } from 'react';
import FileName from '@/components/FileName';
import { ChoiceChips } from '@/components/ListLayout';
import { useUnsavedGuard } from '@/components/PageTabs/hooks';
import { Card } from '@/pages/inquiry/shared/components';
import { MediaTile } from '@/pages/warehouse/components';
import {
  type Attachment,
  attachmentApi,
  type OwnerType,
} from '@/pages/warehouse/service';
import { useAppTheme } from '@/theme/AppTheme';
import { downloadFile } from '@/utils/fileLink';
import { readSheets, type SheetData } from './excel';

/** 单据附件（spec system/file-attachment）：图片、视频、PDF、Excel，每张单据最多 20 个 */
export const DOC_FILE_ACCEPT =
  '.jpg,.jpeg,.png,.webp,.mp4,.mov,.pdf,.xlsx,.xls';
export const DOC_FILE_MAX = 20;
/** 单据备注最多字数 */
const REMARK_MAX = 500;

/**
 * 报价单、PI 表头上会印在单据上的备注：基本信息与版本对比里统一这样叫，与卡片里的内部备注区分
 * （openspec quote-pi-inquiry-docs，UI-139 第 8 批）
 */
export const PRINTED_REMARK_LABEL = '备注（印在单据上）';

/**
 * 内部备注（报价单、PI）的卡片写法：有内容时备注框顶部写「客户看不到」，编辑时字数左侧也写；为空时写「没有内部备注」；
 * 铅笔、输入框的读屏名和保存提示叫「内部备注」，免得和基本信息里印在单据上的备注混淆（卡片标题仍是「备注与附件」）。
 * 用法：`<DocFilesCard {...INTERNAL_REMARK} …/>`
 */
export const INTERNAL_REMARK = {
  remarkName: '内部备注',
  remarkHint: '客户看不到',
  remarkEmptyText: '没有内部备注',
} as const;

/** 「备注与附件」卡的内容：改备注、挂附件、删附件的接口只返回这一块（不整页重取，编辑中的草稿不会被冲掉） */
export interface DocNotes {
  remark: string;
  files: Attachment[];
  editable: boolean;
}

export const isExcel = (name: string) => /\.xlsx?$/i.test(name);
/** 能按表格预览的：Excel 和 CSV（邮件附件里会有 CSV） */
const isSheet = (name: string) => /\.(xlsx?|csv)$/i.test(name);

/** 附件不在单据附件表里时（如线索的邮件附件），由调用方给出取链接的方法；download 为 true 时链接强制下载 */
export interface PreviewSource {
  url: (file: Attachment, download: boolean) => Promise<string>;
}

const errorText = (e: unknown) =>
  (e as { data?: { message?: string } })?.data?.message ??
  (e as Error)?.message ??
  '操作失败';

// ---------------------------------------------------------------- 预览

const ExcelView: React.FC<{ url: string; name: string }> = ({ url, name }) => {
  const { palette } = useAppTheme();
  const [sheets, setSheets] = useState<SheetData[]>();
  const [failed, setFailed] = useState(false);
  const [active, setActive] = useState(0);
  useEffect(() => {
    let alive = true;
    setSheets(undefined);
    setFailed(false);
    setActive(0);
    fetch(url)
      .then((r) => {
        if (!r.ok) throw new Error(String(r.status));
        return r.arrayBuffer();
      })
      .then((buf) => readSheets(buf))
      .then((s) => alive && setSheets(s))
      .catch(() => alive && setFailed(true));
    return () => {
      alive = false;
    };
  }, [url]);
  if (failed)
    return (
      <div style={{ padding: 48, textAlign: 'center', color: palette.mute }}>
        「{name}」无法在这里预览，请下载查看
      </div>
    );
  if (!sheets)
    return (
      <div style={{ padding: 60, textAlign: 'center' }}>
        <Spin />
      </div>
    );
  const sheet = sheets[active];
  const cell: React.CSSProperties = {
    border: `1px solid ${palette.hairline}`,
    padding: '6px 8px',
    whiteSpace: 'nowrap',
    maxWidth: 320,
    overflow: 'hidden',
    textOverflow: 'ellipsis',
  };
  const head: React.CSSProperties = {
    ...cell,
    background: palette.inset,
    color: palette.mute,
    fontWeight: 400,
    fontSize: 12,
  };
  return (
    <div style={{ display: 'grid', gap: 12 }}>
      {sheets.length > 1 && (
        <ChoiceChips
          label="工作表"
          options={sheets.map((s, i) => ({ value: String(i), label: s.name }))}
          value={String(active)}
          onChange={(v) => setActive(Number(v))}
        />
      )}
      <div style={{ overflow: 'auto', maxHeight: '62vh', borderRadius: 8 }}>
        <table
          style={{
            borderCollapse: 'collapse',
            fontSize: 13,
            color: palette.ink,
          }}
        >
          <thead>
            <tr>
              <th style={head} aria-label="行号" />
              {sheet.columns.map((c) => (
                <th key={c} style={head}>
                  {c}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {sheet.rows.map((r, i) => (
              // biome-ignore lint/suspicious/noArrayIndexKey: 表格行没有业务键
              <tr key={i}>
                <td style={{ ...head, textAlign: 'center' }}>{i + 1}</td>
                {sheet.columns.map((c, j) => (
                  <td key={c} style={cell} title={r[j]}>
                    {r[j]}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
        {sheet.rows.length === 0 && (
          <div style={{ padding: 24, color: palette.mute }}>
            这个工作表是空的
          </div>
        )}
      </div>
      {sheet.truncated && (
        <div style={{ color: palette.mute, fontSize: 12 }}>
          只显示前 {sheet.rows.length} 行，完整内容请下载查看
        </div>
      )}
    </div>
  );
};

/** 预览弹窗：同一张单据的附件可以左右切换；图片、视频、PDF、Excel 都在弹窗里看 */
export const useDocPreview = (source?: PreviewSource) => {
  const { palette } = useAppTheme();
  const { message } = App.useApp();
  const [files, setFiles] = useState<Attachment[]>([]);
  const [index, setIndex] = useState<number>();
  const [url, setUrl] = useState<string>();
  // 调用方每次渲染可能传新对象，放进 ref，免得切换时重复取链接
  const sourceRef = useRef(source);
  sourceRef.current = source;
  const current = index === undefined ? undefined : files[index];
  useEffect(() => {
    if (!current) return undefined;
    let alive = true;
    setUrl(undefined);
    (sourceRef.current
      ? sourceRef.current.url(current, false)
      : attachmentApi.blobUrl(current.id)
    )
      .then((u) => alive && setUrl(u))
      .catch((e) => {
        if (!alive) return;
        message.error(errorText(e));
        setIndex(undefined);
      });
    return () => {
      alive = false;
    };
  }, [current, message]);
  const open = (list: Attachment[], at: number) => {
    setFiles(list);
    setIndex(at);
  };
  const go = (d: number) =>
    setIndex((i) =>
      i === undefined ? i : (i + d + files.length) % files.length,
    );
  const download = () => {
    if (!current) return;
    const src = sourceRef.current;
    (src
      ? src.url(current, true).then((u) => {
          const a = document.createElement('a');
          a.href = u;
          a.rel = 'noopener';
          document.body.appendChild(a);
          a.click();
          a.remove();
        })
      : downloadFile(`/api/v1/attachments/${current.id}`)
    ).catch((e) => message.error(errorText(e)));
  };
  const arrow = (d: number) => (
    <Button
      shape="circle"
      icon={d < 0 ? <ChevronLeft size="1em" /> : <ChevronRight size="1em" />}
      aria-label={d < 0 ? '上一个' : '下一个'}
      onClick={() => go(d)}
    />
  );
  const body = !current ? null : !url ? (
    <div style={{ padding: 60, textAlign: 'center' }}>
      <Spin />
    </div>
  ) : isSheet(current.fileName) ? (
    <ExcelView url={url} name={current.fileName} />
  ) : current.kind === 2 ? (
    // biome-ignore lint/a11y/useMediaCaption: 现场视频没有字幕
    <video
      src={url}
      controls
      autoPlay
      style={{ width: '100%', maxHeight: '62vh', borderRadius: 8 }}
    />
  ) : current.kind === 3 ? (
    <iframe
      src={url}
      title={current.fileName}
      style={{ width: '100%', height: '62vh', border: 0, borderRadius: 8 }}
    />
  ) : (
    <img
      src={url}
      alt={current.fileName}
      style={{
        width: '100%',
        maxHeight: '62vh',
        objectFit: 'contain',
        borderRadius: 8,
      }}
    />
  );
  const node = (
    <Modal
      mask={{ closable: true }}
      open={!!current}
      width={900}
      footer={null}
      onCancel={() => setIndex(undefined)}
      destroyOnHidden
      title={
        current && (
          <div
            style={{
              display: 'flex',
              alignItems: 'baseline',
              gap: 10,
              paddingRight: 32,
            }}
          >
            <span
              style={{
                minWidth: 0,
                overflow: 'hidden',
                textOverflow: 'ellipsis',
                whiteSpace: 'nowrap',
              }}
            >
              {current.fileName}
            </span>
            {files.length > 1 && (
              <span style={{ color: palette.mute, fontSize: 12 }}>
                {(index ?? 0) + 1} / {files.length}
              </span>
            )}
            <span style={{ flex: 1 }} />
            <button
              type="button"
              className="zhul-link"
              style={{ fontSize: 13, fontWeight: 400 }}
              onClick={download}
            >
              下载
            </button>
          </div>
        )
      }
    >
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: files.length > 1 ? '40px 1fr 40px' : '1fr',
          alignItems: 'center',
          gap: 12,
        }}
      >
        {files.length > 1 && arrow(-1)}
        <div style={{ minWidth: 0 }}>{body}</div>
        {files.length > 1 && arrow(1)}
      </div>
      {files.length > 1 && (
        <div
          style={{
            display: 'flex',
            gap: 8,
            justifyContent: 'center',
            marginTop: 16,
            flexWrap: 'wrap',
          }}
        >
          {files.map((f, i) => (
            <button
              type="button"
              key={f.id}
              title={f.fileName}
              aria-label={`查看 ${f.fileName}`}
              onClick={() => setIndex(i)}
              style={{
                width: 64,
                height: 44,
                borderRadius: 8,
                cursor: 'pointer',
                background: palette.inset,
                color: palette.sub,
                border: `${i === index ? 2 : 1}px solid ${i === index ? palette.link : palette.hairline}`,
              }}
            >
              <FileIcon file={f} />
            </button>
          ))}
        </div>
      )}
    </Modal>
  );
  return { open, node };
};

const FileIcon: React.FC<{ file: Attachment; size?: number }> = ({
  file,
  size = 16,
}) =>
  isSheet(file.fileName) ? (
    <FileSpreadsheet size="1em" style={{ fontSize: size }} />
  ) : file.kind === 2 ? (
    <CirclePlay size="1em" style={{ fontSize: size }} />
  ) : file.kind === 3 ? (
    <FileText size="1em" style={{ fontSize: size }} />
  ) : (
    <Image size="1em" style={{ fontSize: size }} />
  );

// ---------------------------------------------------------------- 卡片

/**
 * 一个附件格子：图片显示缩略图（取不到时显示类型图标加「无法预览」，见 MediaTile），其他文件显示图标；下方是文件名。
 * 删除是格子右上角的图标按钮，悬停或键盘聚焦时才出现，点后仍要确认（UI-139 C14：原来常显红字「删除」）。
 */
const FileTile: React.FC<{
  file: Attachment;
  onOpen: () => void;
  onRemove?: () => void;
}> = ({ file, onOpen, onRemove }) => {
  const { palette } = useAppTheme();
  return (
    <div style={{ width: 92, display: 'grid', gap: 4 }}>
      <div className="zhul-file-tile" style={{ width: 92, height: 92 }}>
        {file.kind === 1 || file.kind === 2 ? (
          <MediaTile attachment={file} size={92} onOpen={onOpen} />
        ) : (
          <button
            type="button"
            onClick={onOpen}
            title={file.fileName}
            aria-label={`预览 ${file.fileName}`}
            style={{
              width: 92,
              height: 92,
              borderRadius: 10,
              border: `1px solid ${palette.hairline}`,
              background: palette.inset,
              color: isExcel(file.fileName) ? palette.green : palette.red,
              cursor: 'pointer',
              display: 'grid',
              placeItems: 'center',
            }}
          >
            <FileIcon file={file} size={26} />
          </button>
        )}
        {onRemove && (
          <Popconfirm
            title={`删除「${file.fileName}」？`}
            okText="删除"
            okButtonProps={{ danger: true }}
            onConfirm={onRemove}
          >
            <button
              type="button"
              className="zhul-file-del"
              aria-label={`删除 ${file.fileName}`}
              title="删除"
            >
              <Trash2 size={14} />
            </button>
          </Popconfirm>
        )}
      </div>
      {/* 文件名单独占满格子宽度，最多两行 */}
      <FileName name={file.fileName} style={{ color: palette.sub }} />
    </div>
  );
};

/** 一组附件最多几个 */
const maxOf = (g: { max?: number }) => g.max ?? DOC_FILE_MAX;

/** 「备注与附件」里的一组附件（如采购入库单的验收照片、不良照片） */
export interface DocFileGroup {
  label: string;
  ownerType: OwnerType;
  files: Attachment[];
  editable: boolean;
  accept?: string;
  /** 最多几个，默认 20；随单据内容变化的由后端算好传入（如验收照片），传了就在组名后显示「已传 / 上限」 */
  max?: number;
  onAttach: (ids: number[]) => Promise<unknown>;
  onRemove: (id: number) => Promise<unknown>;
}

/**
 * 单据详情的「备注与附件」卡片（单据页统一规范）：固定放在主栏底部；备注随时可改，附件可上传、预览、删除；
 * editable 为假（已作废或没有权限）时只读。filesEditable 单独控制附件（如发货单入库后只能改备注），
 * 这时用 filesLockedReason 把原因写在上传入口的位置（如「已入库，附件不能再改」），不让人以为找不到入口。
 * 传 groups 时附件按组显示（如采购入库单的验收照片、不良照片）：上传入口同样在卡片右上角，多组时下拉选组；
 * 没有附件的组不占位。支持的格式写在上传入口的悬停提示里，不常显（UI-139 C14）。
 */
export const DocFilesCard: React.FC<{
  ownerType?: OwnerType;
  files?: Attachment[];
  remark?: string;
  editable: boolean;
  filesEditable?: boolean;
  onAttach?: (ids: number[]) => Promise<unknown>;
  onRemove?: (id: number) => Promise<unknown>;
  onRemark: (remark: string) => Promise<unknown>;
  onChanged: () => void;
  groups?: DocFileGroup[];
  filesLockedReason?: string;
  /** 备注在这张单据上的叫法（如其他收入叫「说明」），标题、读屏名、提示都跟着用（UI-139 第 7 批） */
  remarkLabel?: string;
  /**
   * 只用在读屏名、保存提示、必填提示里的叫法，默认同 remarkLabel；卡片标题仍用 remarkLabel。
   * 报价单、PI 的内部备注叫「内部备注」，标题仍是「备注与附件」（UI-139 第 8 批）
   */
  remarkName?: string;
  /** 备注必填：内容为空时「保存」置灰并就地提示 */
  remarkRequired?: boolean;
  /**
   * 备注有内容时在备注框顶部写一行提示，编辑时写在字数左侧（eye-off 图标加文字，如内部备注的「客户看不到」；锁形图标已用来表示只读）。
   * 报价单、PI 直接展开 INTERNAL_REMARK（UI-139 第 8 批）
   */
  remarkHint?: string;
  /** 备注为空时的文字，默认「没有{remarkLabel}」 */
  remarkEmptyText?: string;
  style?: React.CSSProperties;
}> = ({
  ownerType,
  files = [],
  remark,
  editable,
  filesEditable = editable,
  onAttach,
  onRemove,
  onRemark,
  onChanged,
  groups,
  filesLockedReason,
  remarkLabel = '备注',
  remarkName = remarkLabel,
  remarkRequired,
  remarkHint,
  remarkEmptyText,
  style,
}) => {
  const { palette } = useAppTheme();
  const { message } = App.useApp();
  const preview = useDocPreview();
  const [editing, setEditing] = useState<string>();
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState<Record<string, number>>({});
  // 多组上传时每组的隐藏上传框，菜单选中哪组就点开哪组的选择文件
  const pickers = useRef<Record<string, HTMLSpanElement | null>>({});
  // 备注改了还没保存：关标签、刷新、返回或离开浏览器页面前先确认（audit UI-052）
  const remarkDirty =
    editing !== undefined && editing.trim() !== (remark ?? '').trim();
  useUnsavedGuard(remarkDirty);
  const list: DocFileGroup[] =
    groups ??
    (ownerType && onAttach && onRemove
      ? [
          {
            label: '',
            ownerType,
            files,
            editable: filesEditable,
            onAttach,
            onRemove,
          },
        ]
      : []);
  const total = list.reduce((n, g) => n + g.files.length, 0);
  const run = async (fn: () => Promise<unknown>, ok: string) => {
    try {
      await fn();
      message.success(ok);
      onChanged();
      return true;
    } catch (e) {
      message.error(errorText(e));
      return false;
    }
  };
  const bump = (key: string, d: number) =>
    setUploading((m) => ({ ...m, [key]: (m[key] ?? 0) + d }));
  const beforeUpload = (g: DocFileGroup) => (file: File) => {
    if (g.files.length + (uploading[g.label] ?? 0) >= maxOf(g)) {
      message.error(`${g.label || '附件'}最多 ${maxOf(g)} 个`);
      return Upload.LIST_IGNORE;
    }
    bump(g.label, 1);
    attachmentApi
      .upload(g.ownerType, file)
      .then((a) => run(() => g.onAttach([a.id]), '附件已上传'))
      .catch((e) => message.error(`「${file.name}」${errorText(e)}`))
      .finally(() => bump(g.label, -1));
    return Upload.LIST_IGNORE;
  };
  const uploadHint = (g: DocFileGroup) =>
    g.accept
      ? `每张单据最多 ${maxOf(g)} 个`
      : `可以上传图片、视频、PDF、Excel，每张单据最多 ${maxOf(g)} 个`;
  const uploadOf = (g: DocFileGroup, children: React.ReactNode) => (
    <Upload
      multiple
      accept={g.accept ?? DOC_FILE_ACCEPT}
      showUploadList={false}
      beforeUpload={beforeUpload(g)}
    >
      {children}
    </Upload>
  );
  const busy = Object.values(uploading).reduce((n, v) => n + v, 0);
  /** 上传入口的文字：上传中写进度；只有一组能上传时带上组名（「上传验收照片」） */
  const uploadText = (label = '') => (
    <>
      <UploadIcon size="1em" />{' '}
      {busy > 0 ? `正在上传 ${busy} 个…` : `上传${label}`}
    </>
  );
  const canUpload = (g: DocFileGroup) =>
    g.editable && g.files.length < maxOf(g);
  const remarkEmpty =
    !!remarkRequired && editing !== undefined && !editing.trim();
  const saveRemark = async () => {
    setSaving(true);
    if (
      await run(() => onRemark((editing ?? '').trim()), `${remarkName}已保存`)
    )
      setEditing(undefined);
    setSaving(false);
  };
  // 卡片右上角的上传入口：一组时直接上传；多组时下拉选「上传到哪一组」
  const uploadable = list.filter(canUpload);
  const uploadEntry =
    uploadable.length === 1 ? (
      // 支持格式说明键盘聚焦时也显示，与 ReasonButton、HelpTip 一致
      <Tooltip title={uploadHint(uploadable[0])} trigger={['hover', 'focus']}>
        <span>
          {uploadOf(
            uploadable[0],
            // 真按钮：原来的 <a> 没有 href，键盘到不了（UI-139 第 6 批 N2，出库详情 P1）
            <Button type="link" size="small" style={{ padding: 0 }}>
              {uploadText(groups ? uploadable[0].label : '')}
            </Button>,
          )}
        </span>
      </Tooltip>
    ) : uploadable.length > 1 ? (
      <>
        {/* 菜单项只是文字，选中（鼠标点整项或方向键 + Enter）后点开对应组的隐藏上传框；
            不把 Upload 包进菜单项里，否则键盘选中只触发菜单、点到项的内边距也不上传 */}
        <span style={{ display: 'none' }}>
          {uploadable.map((g) => (
            <span
              key={g.label}
              ref={(el) => {
                pickers.current[g.label] = el;
              }}
            >
              {uploadOf(g, <span />)}
            </span>
          ))}
        </span>
        <Dropdown
          trigger={['click']}
          placement="bottomRight"
          menu={{
            items: uploadable.map((g) => ({
              key: g.label,
              label: <span title={uploadHint(g)}>{g.label}</span>,
            })),
            onClick: ({ key }) =>
              pickers.current[key]
                ?.querySelector<HTMLInputElement>('input[type="file"]')
                ?.click(),
          }}
        >
          <Button type="link" size="small" style={{ padding: 0 }}>
            {uploadText()}
          </Button>
        </Dropdown>
      </>
    ) : (
      filesLockedReason && (
        <span style={{ color: palette.mute, fontSize: 12 }}>
          {filesLockedReason}
        </span>
      )
    );
  // 「客户看不到」一类提示：查看时在备注框顶部，编辑时在字数左侧，正在打字时也看得到
  const hint = remarkHint && (
    <span
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: 4,
        fontSize: 12,
        color: palette.mute,
      }}
    >
      <EyeOff size={12} aria-hidden />
      {remarkHint}
    </span>
  );
  return (
    <Card style={{ padding: 20, marginBottom: 16, ...style }}>
      <div style={{ display: 'flex', alignItems: 'center', marginBottom: 12 }}>
        <b style={{ color: palette.ink, fontSize: 16 }}>
          {list.length > 0 ? `${remarkLabel}与附件` : remarkLabel}
        </b>
        {total > 0 && (
          <span style={{ color: palette.mute, marginLeft: 8 }}>{total}</span>
        )}
        <span style={{ flex: 1 }} />
        {uploadEntry}
      </div>
      {editing === undefined ? (
        <div
          style={{
            display: 'grid',
            gap: 4,
            padding: '10px 12px',
            borderRadius: 8,
            background: palette.inset,
            fontSize: 13,
          }}
        >
          {remark && hint}
          <div
            style={{
              display: 'flex',
              gap: 8,
              alignItems: 'start',
              whiteSpace: 'pre-wrap',
            }}
          >
            <span
              style={{ flex: 1, color: remark ? palette.ink : palette.mute }}
            >
              {remark || remarkEmptyText || `没有${remarkLabel}`}
            </span>
            {editable && (
              <Button
                type="text"
                size="small"
                aria-label={`编辑${remarkName}`}
                icon={<Pencil size="1em" />}
                onClick={() => setEditing(remark ?? '')}
              />
            )}
          </div>
        </div>
      ) : (
        <div style={{ display: 'grid', gap: 8 }}>
          <Input.TextArea
            autoFocus
            rows={3}
            maxLength={REMARK_MAX}
            value={editing}
            onChange={(e) => setEditing(e.target.value)}
            aria-label={remarkName}
            aria-invalid={remarkEmpty || undefined}
            status={remarkEmpty ? 'error' : undefined}
          />
          {/* 字数放在按钮行左侧、和按钮同一行：antd 的 showCount 绝对定位在输入框下方，压在「保存」上约 13px（UI-139 第 6 批 C18，7 页实测） */}
          <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
            {hint}
            <span
              aria-live="polite"
              style={{
                marginInlineEnd: 'auto',
                fontSize: 12,
                color: palette.mute,
                fontVariantNumeric: 'tabular-nums',
              }}
            >
              {remarkEmpty ? (
                <span style={{ color: palette.redInk }}>
                  请填写{remarkName}
                </span>
              ) : (
                `${editing.length} / ${REMARK_MAX}`
              )}
            </span>
            <Button size="small" onClick={() => setEditing(undefined)}>
              取消
            </Button>
            <Button
              size="small"
              type="primary"
              loading={saving}
              disabled={remarkEmpty}
              onClick={saveRemark}
            >
              保存
            </Button>
          </div>
        </div>
      )}
      {list
        .filter((g) => g.files.length > 0)
        .map((g) => (
          <div key={g.label || 'files'}>
            {groups && (
              <div
                style={{
                  margin: '16px 0 0',
                  fontSize: 13,
                  color: palette.sub,
                }}
              >
                {g.label}
                <span style={{ color: palette.mute, marginLeft: 6 }}>
                  {g.files.length}
                  {g.max && ` / ${g.max}`}
                </span>
                {g.max && g.editable && g.files.length >= g.max && (
                  <span style={{ color: palette.mute, marginLeft: 12 }}>
                    已传满，删除后才能再传
                  </span>
                )}
              </div>
            )}
            <div
              style={{
                display: 'flex',
                gap: 12,
                flexWrap: 'wrap',
                marginTop: 12,
              }}
            >
              {g.files.map((f, i) => (
                <FileTile
                  key={f.id}
                  file={f}
                  onOpen={() => preview.open(g.files, i)}
                  onRemove={
                    g.editable
                      ? () => {
                          run(() => g.onRemove(f.id), '附件已删除');
                        }
                      : undefined
                  }
                />
              ))}
            </div>
          </div>
        ))}
      {preview.node}
    </Card>
  );
};
