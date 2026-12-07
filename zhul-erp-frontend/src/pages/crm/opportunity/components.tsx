import { App } from 'antd';
import dayjs from 'dayjs';
import { Eye, FileImage, FileSpreadsheet } from 'lucide-react';
import React from 'react';
import { Panel } from '@/components/ListLayout';
import { Pill, type PillTone } from '@/components/Pill';
import { UserName } from '@/components/UserName';
import { useAppTheme } from '@/theme/AppTheme';
import { formatDateTime } from '@/utils/format';
import {
  CATEGORY_ACTIVE,
  CATEGORY_INVALID,
  CATEGORY_LOST,
  CATEGORY_WON,
} from './constants';
import { opportunityApi, readBizError } from './service';

type Tone = PillTone;

export { Pill };

/** 历史迁移的单据（只读）标记；不是迁移数据时不显示（openspec migrate-feishu-history） */
export const MigratedPill: React.FC<{ migrated?: boolean }> = ({ migrated }) =>
  migrated ? <Pill tone="orange">历史迁移</Pill> : null;

/** 进行中阶段按顺序渐变色调；结束状态按结果着色 */
const ACTIVE_TONES: Tone[] = [
  'gray',
  'cyan',
  'accent',
  'violet',
  'violet',
  'orange',
  'orange',
];

export const StagePill: React.FC<{
  code: string;
  name: string;
  category: number;
  /** 进行中阶段的序号（从 0 开始），用于取色 */
  index?: number;
}> = ({ name, category, index = 0 }) => {
  let tone: Tone = 'gray';
  if (category === CATEGORY_ACTIVE) tone = ACTIVE_TONES[index] ?? 'orange';
  else if (category === CATEGORY_WON) tone = 'green';
  else if (category === CATEGORY_LOST) tone = 'red';
  else if (category === CATEGORY_INVALID) tone = 'mute';
  // 只写阶段名，不露 S1–S7 阶段码（内部名称不外露，UI-139 第 6 批 C17）
  return (
    <Pill tone={tone} dot>
      {name}
    </Pill>
  );
};

/** 进行中商机离自动结束不超过几天时用橙色提醒（与 17 天时发提醒一致） */
const AUTO_CLOSE_WARN_DAYS = 3;

/**
 * 进行中商机的自动结束日（12-04 反馈第 6 条）：首次接触满 20 天还没赢单或输单，系统自动结束。
 * 剩 3 天内橙色，其余灰色。
 */
export const AutoCloseHint: React.FC<{
  on: string;
  style?: React.CSSProperties;
}> = ({ on, style }) => {
  const { palette } = useAppTheme();
  const left = dayjs(on).startOf('day').diff(dayjs().startOf('day'), 'day');
  const warn = left <= AUTO_CLOSE_WARN_DAYS;
  return (
    <span
      style={{
        fontSize: 12,
        color: warn ? palette.orange : palette.mute,
        ...style,
      }}
    >
      {left <= 0
        ? '今晚自动结束'
        : `${left} 天后自动结束（${dayjs(on).format('MM-DD')}）`}
    </span>
  );
};

/** 卡片：标题（右侧可放操作）+ 内容 */
/** 页面卡片：外观同骨架组件 Panel（圆角 10，浅色阴影、深色边框）；标题 16/600 同 Section */
export const Card: React.FC<{
  /** 标题；需要帮助图标时传节点（标题 + HelpTip） */
  title?: React.ReactNode;
  extra?: React.ReactNode;
  children: React.ReactNode;
  style?: React.CSSProperties;
}> = ({ title, extra, children, style }) => {
  const { palette } = useAppTheme();
  return (
    <Panel style={{ padding: 24, minWidth: 0, ...style }}>
      {(title || extra) && (
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: 12,
            marginBottom: 16,
          }}
        >
          <h2
            style={{
              margin: 0,
              fontSize: 16,
              fontWeight: 600,
              color: palette.ink,
            }}
          >
            {title}
          </h2>
          {extra}
        </div>
      )}
      {children}
    </Panel>
  );
};

export const formatSize = (bytes: number) =>
  bytes >= 1024 * 1024
    ? `${(bytes / 1024 / 1024).toFixed(1)} MB`
    : `${Math.max(1, Math.round(bytes / 1024))} KB`;

const isImage = (contentType: string) => contentType.startsWith('image/');

/** 附件卡片：图标 + 文件名 + 说明 + 右侧操作 */
export const FileChip: React.FC<{
  fileName: string;
  contentType: string;
  meta: React.ReactNode;
  actions?: React.ReactNode;
}> = ({ fileName, contentType, meta, actions }) => {
  const { palette } = useAppTheme();
  const image = isImage(contentType);
  return (
    <div
      style={{
        display: 'flex',
        alignItems: 'center',
        gap: 10,
        width: 280,
        height: 52,
        padding: '0 12px',
        borderRadius: 10,
        background: palette.inset,
        border: `1px solid ${palette.hairline}`,
      }}
    >
      <span
        aria-hidden
        style={{
          display: 'inline-flex',
          alignItems: 'center',
          justifyContent: 'center',
          width: 32,
          height: 32,
          flex: 'none',
          borderRadius: 8,
          fontSize: 16,
          color: palette.sub,
          background: palette.neutralSoft,
        }}
      >
        {image ? <FileImage size="1em" /> : <FileSpreadsheet size="1em" />}
      </span>
      <div style={{ flex: 1, minWidth: 0 }}>
        <div
          title={fileName}
          style={{
            fontSize: 12,
            fontWeight: 400,
            color: palette.ink,
            overflow: 'hidden',
            textOverflow: 'ellipsis',
            whiteSpace: 'nowrap',
          }}
        >
          {fileName}
        </div>
        <div
          title={typeof meta === 'string' ? meta : undefined}
          style={{
            fontSize: 12,
            color: palette.mute,
            overflow: 'hidden',
            textOverflow: 'ellipsis',
            whiteSpace: 'nowrap',
          }}
        >
          {meta}
        </div>
      </div>
      <div
        style={{ display: 'flex', gap: 10, color: palette.mute, flex: 'none' }}
      >
        {actions}
      </div>
    </div>
  );
};

export const iconButton: React.CSSProperties = {
  border: 0,
  padding: 0,
  background: 'none',
  color: 'inherit',
  cursor: 'pointer',
};

/** 附件说明：类型 · 大小 · 上传人 日期；createBy 是登录账号，有上传时间时按姓名显示，否则原样显示（如「已保存」） */
export const fileMeta = (
  contentType: string,
  size: number,
  createBy?: string,
  createTime?: string,
): React.ReactNode => {
  const head = [
    isImage(contentType)
      ? contentType === 'image/png'
        ? 'PNG'
        : 'JPG'
      : 'Excel',
    formatSize(size),
  ].join(' · ');
  if (!createBy) return `${head} · 待保存`;
  if (!createTime) return `${head} · ${createBy}`;
  return (
    <>
      {head} · <UserName value={createBy} />{' '}
      {formatDateTime(createTime).slice(5, 10)}
    </>
  );
};

/** 预览已保存的附件：先同步开窗口，避免被浏览器当作弹窗拦截，再跳到文件地址 */
export const PreviewButton: React.FC<{
  id: number;
  attachmentId: number;
  name: string;
}> = ({ id, attachmentId, name }) => {
  const { message } = App.useApp();
  return (
    <button
      type="button"
      aria-label={`预览 ${name}`}
      style={iconButton}
      onClick={async () => {
        const win = window.open('', '_blank');
        try {
          const url = await opportunityApi.attachmentBlobUrl(id, attachmentId);
          if (win) win.location.href = url;
          setTimeout(() => window.URL.revokeObjectURL(url), 60_000);
        } catch (e) {
          win?.close();
          message.error(readBizError(e).message);
        }
      }}
    >
      <Eye size="1em" />
    </button>
  );
};
