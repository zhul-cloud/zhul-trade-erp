import { Upload } from 'antd';
import type { MessageInstance } from 'antd/es/message/interface';
import type { DraggerProps } from 'antd/es/upload';
import { CloudUpload, LoaderCircle } from 'lucide-react';
import React from 'react';
import { useAppTheme } from '@/theme/AppTheme';

export interface DropzoneProps extends Omit<DraggerProps, 'children'> {
  /** 主文字：写动作和对象，如「点击或拖入追踪表」「选择或拖入一个文件夹」 */
  title: React.ReactNode;
  /** 格式、大小、数量限制等，12 号次要色 */
  hint?: React.ReactNode;
  /** 处理中（解析、匹配）时传：主文字换成这句、图标转圈，拖放区不能再点 */
  busyText?: React.ReactNode;
  /** 默认上传云图标；选文件夹时传 FolderOpen 这类图标 */
  icon?: React.ReactNode;
  /** 放在已有内容旁的小拖放区（如表格下方追加文件）：上下留白减半 */
  compact?: boolean;
}

/**
 * 拖放区：选择或拖入文件（UI-139 C18：视频上传两种、收录导入一种、其他页面各写各的，图标、颜色、文字层级都不同）。
 * 统一为「图标 28 次要色 + 主文字 14 正文色 + 说明 12 次要色」，居中；虚线框、悬停与拖入时的主题色边框用 antd Dragger 的。
 * 不显示 antd 自带的文件列表（showUploadList 默认 false），选中的文件由页面自己列出。
 * 其余属性（accept、multiple、directory、beforeUpload、disabled 等）原样传给 antd Upload.Dragger。
 */
export const Dropzone: React.FC<DropzoneProps> = ({
  title,
  hint,
  busyText,
  icon,
  compact,
  disabled,
  showUploadList = false,
  ...rest
}) => {
  const { palette } = useAppTheme();
  const busy = busyText != null && busyText !== false;
  return (
    <Upload.Dragger
      {...rest}
      showUploadList={showUploadList}
      disabled={disabled || busy}
    >
      <div
        aria-busy={busy || undefined}
        style={{
          display: 'grid',
          justifyItems: 'center',
          gap: 4,
          padding: compact ? '0 12px' : '12px 16px',
        }}
      >
        <span
          aria-hidden
          style={{
            display: 'inline-flex',
            fontSize: compact ? 22 : 28,
            lineHeight: 1,
            marginBottom: 4,
            color: palette.mute,
          }}
        >
          {busy ? (
            <LoaderCircle size="1em" className="zhul-spin" />
          ) : (
            (icon ?? <CloudUpload size="1em" />)
          )}
        </span>
        <span style={{ fontSize: 14, color: palette.ink }}>
          {busy ? busyText : title}
        </span>
        {hint && (
          <span style={{ fontSize: 12, lineHeight: 1.6, color: palette.mute }}>
            {hint}
          </span>
        )}
      </div>
    </Upload.Dragger>
  );
};

/**
 * 受控文件列表的数量上限：只留前 max 个，超出时提示忽略了几个（不静默丢掉，UI-139）。
 * antd 一次选多个文件时（beforeUpload 返回 false），每个文件都会触发一次 onChange、带同一份完整列表，
 * 所以提示用固定 key：重复调用只更新同一条，一次选 8 个只出现一条提示。
 * 用法：onChange={({ fileList }) => setFiles(limitFiles(fileList, 5, '附件', message))}
 */
export const limitFiles = <T,>(
  fileList: T[],
  max: number,
  noun: string,
  message: Pick<MessageInstance, 'warning'>,
): T[] => {
  if (fileList.length <= max) return fileList;
  message.warning({
    key: 'dropzone-limit',
    content: `最多 ${max} 个${noun}，已忽略后选的 ${fileList.length - max} 个`,
  });
  return fileList.slice(0, max);
};

export default Dropzone;
