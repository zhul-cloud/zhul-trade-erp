import { App, Button, Image, Popover } from 'antd';
import { FileText, History, LoaderCircle, RotateCw, Sheet } from 'lucide-react';
import React from 'react';
import { ReasonButton } from '@/components/ReasonButton';
import { useAppTheme } from '@/theme/AppTheme';
import { downloadFile, openFile } from '@/utils/fileLink';
import { readBizError } from '../service';
import {
  type DocPhoto,
  EXPORT,
  type ExportRecord,
  type Photo,
} from './service';

/** 抽屉顶部的汇总条：每格「名称 / 数值 补充」，hl 的数值用主题色 */
export const SummaryStrip: React.FC<{
  items: {
    label: string;
    value: React.ReactNode;
    sub?: string;
    hl?: boolean;
  }[];
}> = ({ items }) => {
  const { palette } = useAppTheme();
  return (
    <div
      style={{
        display: 'grid',
        gridTemplateColumns: `repeat(${items.length}, minmax(0, 1fr))`,
        background: palette.inset,
        borderRadius: 8,
        padding: '12px 0',
      }}
    >
      {items.map((i, k) => (
        <div
          key={i.label}
          style={{
            padding: '0 16px',
            borderLeft: k ? `1px solid ${palette.hairline}` : undefined,
            minWidth: 0,
          }}
        >
          <div style={{ fontSize: 12, color: palette.mute }}>{i.label}</div>
          <div style={{ display: 'flex', gap: 6, alignItems: 'baseline' }}>
            <span
              className="num"
              style={{
                fontSize: 16,
                fontWeight: 600,
                color: i.hl ? palette.primary : palette.ink,
                whiteSpace: 'nowrap',
              }}
            >
              {i.value}
            </span>
            {i.sub && (
              <span style={{ fontSize: 12, color: palette.mute }}>{i.sub}</span>
            )}
          </div>
        </div>
      ))}
    </div>
  );
};

/** 分段标题：「还没到齐  3 个型号」 */
export const SectionTitle: React.FC<{
  title: string;
  sub?: React.ReactNode;
  extra?: React.ReactNode;
}> = ({ title, sub, extra }) => {
  const { palette } = useAppTheme();
  return (
    <div
      style={{
        display: 'flex',
        alignItems: 'baseline',
        gap: 8,
        margin: '20px 0 10px',
      }}
    >
      <h3 style={{ margin: 0, fontSize: 16, fontWeight: 600 }}>{title}</h3>
      {sub && <span style={{ fontSize: 13, color: palette.mute }}>{sub}</span>}
      {extra && <span style={{ marginLeft: 'auto' }}>{extra}</span>}
    </div>
  );
};

/** 照片缩略图一排，点开可预览、左右切换 */
export const Thumbs: React.FC<{
  photos: (Photo | DocPhoto)[];
  size?: number;
}> = ({ photos, size = 40 }) => {
  const { palette } = useAppTheme();
  if (!photos.length) return <span style={{ color: palette.mute }}>—</span>;
  return (
    <Image.PreviewGroup>
      <span style={{ display: 'inline-flex', gap: 4 }}>
        {photos.map((p) => (
          <Image
            key={'ref' in p ? p.ref : p.attachmentId}
            src={p.url}
            alt={p.fileName ?? '照片'}
            width={size}
            height={size}
            style={{ objectFit: 'cover', borderRadius: 6 }}
          />
        ))}
      </span>
    </Image.PreviewGroup>
  );
};

const FILE = '/api/v1/attachments';

/** 已完成但 PDF 没转出来，只有 Excel */
const noPdf = (r: ExportRecord) =>
  r.status === EXPORT.DONE && !r.hasPdf && !!r.error;

/** 页脚左侧的「导出记录 N」：点开看历次导出，可再次下载 */
export const ExportHistory: React.FC<{
  records: ExportRecord[];
  /** 重新导出；没有权限或正在生成时不传 */
  onRetry?: () => void;
}> = ({ records, onRetry }) => {
  const { palette } = useAppTheme();
  const { message } = App.useApp();
  const download = (id?: number) =>
    downloadFile(`${FILE}/${id}`).catch((e) =>
      message.error(`下载失败：${readBizError(e).message}`),
    );
  // 浏览器不认 PDF 文件里写的打开比例，只认地址上的 #zoom；要下载在打开的页面里点
  const openPdf = (id?: number) =>
    openFile(`${FILE}/${id}`, 'zoom=200').catch((e) =>
      message.error(`打开失败：${readBizError(e).message}`),
    );
  // 「最新」标在最近一份已完成的上，生成中、失败的还没给到客户
  const newest = records.find((r) => r.status === EXPORT.DONE)?.id;
  const retry = onRetry && (
    <Button icon={<RotateCw size={14} />} onClick={onRetry}>
      重试
    </Button>
  );
  const list = (
    <div style={{ width: 400, maxHeight: 360, overflow: 'auto' }}>
      {records.map((r, i) => (
        <div
          key={r.id}
          style={{
            display: 'flex',
            gap: 8,
            alignItems: 'center',
            padding: '10px 0',
            borderTop: i ? `1px solid ${palette.hairline}` : undefined,
          }}
        >
          <div style={{ flex: 1, minWidth: 0 }}>
            <div className="num">
              {r.createTime.slice(5, 16).replace('T', ' ')}
              {r.operatorName ? ` · ${r.operatorName}` : ''}
              {r.id === newest && (
                <span
                  style={{
                    marginLeft: 6,
                    fontSize: 12,
                    padding: '0 6px',
                    borderRadius: 4,
                    background: palette.inset,
                    color: palette.sub,
                  }}
                >
                  最新
                </span>
              )}
            </div>
            {noPdf(r) ? (
              <div style={{ fontSize: 12, color: palette.orange }}>
                PDF 没有生成：{r.error}
              </div>
            ) : r.status === EXPORT.FAILED ? (
              <div style={{ fontSize: 12, color: palette.redInk }}>
                生成失败：{r.error || '原因未知'}
              </div>
            ) : (
              <div style={{ fontSize: 12, color: palette.mute }}>
                {r.summary}
              </div>
            )}
          </div>
          {r.status === EXPORT.RUNNING ? (
            <span
              style={{
                display: 'inline-flex',
                gap: 6,
                alignItems: 'center',
                color: palette.mute,
              }}
            >
              <LoaderCircle size={16} className="zhul-spin" aria-hidden />
              生成中
            </span>
          ) : r.status === EXPORT.FAILED ? (
            retry
          ) : (
            <>
              {noPdf(r) && retry ? (
                retry
              ) : (
                <ReasonButton
                  aria-label="打开 PDF"
                  title="打开 PDF"
                  icon={<FileText size={16} />}
                  disabledReason={
                    r.pdfAttachmentId
                      ? undefined
                      : r.error
                        ? `PDF 没有生成：${r.error}`
                        : '这次没有生成 PDF'
                  }
                  onClick={() => openPdf(r.pdfAttachmentId)}
                />
              )}
              <ReasonButton
                aria-label="下载 Excel"
                title="下载 Excel"
                icon={<Sheet size={16} />}
                disabledReason={r.xlsxAttachmentId ? undefined : '文件缺失'}
                onClick={() => download(r.xlsxAttachmentId)}
              />
            </>
          )}
        </div>
      ))}
    </div>
  );
  return (
    <Popover
      trigger="click"
      placement="topLeft"
      title="导出记录"
      content={records.length ? list : '还没有导出过'}
    >
      <Button type="text" icon={<History size={16} />}>
        导出记录{records.length ? ` ${records.length}` : ''}
      </Button>
    </Popover>
  );
};

/** 导出后按选择下载：要 PDF 但没生成时改下 Excel，返回实际下载的格式 */
export const downloadExport = async (
  r: ExportRecord,
  want: 'pdf' | 'xlsx',
): Promise<'pdf' | 'xlsx'> => {
  const usePdf = want === 'pdf' && !!r.pdfAttachmentId;
  const id = usePdf ? r.pdfAttachmentId : r.xlsxAttachmentId;
  if (id) await downloadFile(`${FILE}/${id}`);
  return usePdf ? 'pdf' : 'xlsx';
};
