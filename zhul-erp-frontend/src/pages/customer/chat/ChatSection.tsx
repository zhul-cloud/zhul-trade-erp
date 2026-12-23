import { App, Button, Dropdown, Popover, Segmented, Skeleton } from 'antd';
import {
  Download,
  Ellipsis,
  Image as ImageIcon,
  Info,
  MessagesSquare,
  UploadIcon,
} from 'lucide-react';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useConfirmDanger } from '@/components/ConfirmDanger';
import { ErrorState } from '@/components/EmptyState';
import { Pill } from '@/components/Pill';
import { useAppTheme } from '@/theme/AppTheme';
import { downloadFile } from '@/utils/fileLink';
import { useLatestRequest } from '@/utils/liveRequests';
import { Bubble, DayLine } from './bubbles';
import { useImageViewer } from './images';
import {
  CHANNELS,
  CHAT_STATUS,
  type ChatMessage,
  type ChatRecords,
  type ChatUpload,
  channelName,
  chatApi,
  dayText,
  FROM_US,
  METHOD_IMAGE,
  rangeText,
  readBizError,
  stamp,
} from './service';

const PAGE = 30;
/** 聊天区最高这么高，超出在里面滚动，不把下面的档案推得太远 */
const LIST_HEIGHT = 560;

/** 点「改过」：识别出的原内容和改成的内容 */
const Edited: React.FC<{
  m: ChatMessage;
  u?: ChatUpload;
  onView: () => void;
}> = ({ m, u, onView }) => {
  const { palette } = useAppTheme();
  const o = m.original;
  const image = u?.method === METHOD_IMAGE;
  const who = (d?: number) => (d === FROM_US ? '我们说的' : '客户说的');
  const diffs = o
    ? [
        o.direction !== m.direction && [who(o.direction), who(m.direction)],
        (o.date !== m.date || (o.time ?? '') !== (m.time ?? '')) && [
          [o.date && dayText(o.date), o.time].filter(Boolean).join(' ') ||
            '没有日期',
          [dayText(m.date), m.time].filter(Boolean).join(' '),
        ],
        (o.content ?? '') !== (m.content ?? '') && [
          o.content || '没有内容',
          m.content || '没有内容',
        ],
      ].filter((x): x is string[] => !!x)
    : [];
  const row = (label: string, text: string, color: string) => (
    <div style={{ display: 'flex', gap: 16 }}>
      <span style={{ width: 64, flex: 'none', color: palette.sub }}>
        {label}
      </span>
      <span style={{ color, whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>
        {text}
      </span>
    </div>
  );
  return (
    <Popover
      trigger="click"
      content={
        <div style={{ display: 'grid', gap: 8, maxWidth: 420 }}>
          {diffs.map(([from, to]) => (
            <React.Fragment key={from + to}>
              {row(image ? 'AI 识别的' : '文件里的', from, palette.sub)}
              {row('改成', to, palette.ink)}
            </React.Fragment>
          ))}
          {u && (
            <div style={{ fontSize: 12, color: palette.sub }}>
              {[u.uploaderName, stamp(u.savedAt)].filter(Boolean).join(' · ')}
            </div>
          )}
          {image && m.attachmentId && (
            <div>
              <Button
                size="small"
                icon={<ImageIcon size={14} />}
                onClick={onView}
              >
                看原图
              </Button>
            </div>
          )}
        </div>
      }
    >
      <button
        type="button"
        style={{
          padding: '0 6px',
          border: 'none',
          borderRadius: 4,
          background: palette.card,
          color: palette.ink,
          font: 'inherit',
          fontSize: 12,
          cursor: 'pointer',
        }}
      >
        改过
      </button>
    </Popover>
  );
};

/** 客户详情的「聊天记录」（原型 H8–H10）：最新的在最下面，更早的向上加载 */
const ChatSection: React.FC<{
  customerId: number;
  canUpload: boolean;
  /** 变化时重新取数 */
  reloadKey?: unknown;
  /** 跳到某次上传；nonce 变化表示又点了一次 */
  focus?: { uploadId: number; nonce: number };
  onUpload: () => void;
  onResume: (uploadId: number) => void;
  /** 撤销后：跟进概况等一起刷新 */
  onChanged: () => void;
}> = ({
  customerId,
  canUpload,
  reloadKey,
  focus,
  onUpload,
  onResume,
  onChanged,
}) => {
  const { palette } = useAppTheme();
  const { message } = App.useApp();
  const confirm = useConfirmDanger();
  const viewer = useImageViewer();
  const [channel, setChannel] = useState(0);
  const [data, setData] = useState<ChatRecords>();
  const [error, setError] = useState<string>();
  const [loadingMore, setLoadingMore] = useState(false);
  const latest = useLatestRequest();
  const rootRef = useRef<HTMLElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  /** 下次渲染后滚到哪：最下面、某次上传，或保持原来看的位置（加载更早的） */
  const scrollTo = useRef<
    'end' | { upload: number } | { bottom: number } | undefined
  >(undefined);

  const load = useCallback(
    (uploadId?: number) => {
      const current = latest();
      setError(undefined);
      chatApi
        .records(customerId, { channel: channel || undefined, uploadId })
        .then((r) => {
          if (!current()) return;
          scrollTo.current = uploadId ? { upload: uploadId } : 'end';
          setData(r);
        })
        .catch((e) => {
          if (current()) setError(readBizError(e).message);
        });
    },
    [customerId, channel, latest],
  );
  /** 从链接进来的只跳一次；之后换渠道、刷新都回到最新 */
  const jumped = useRef<number | undefined>(undefined);
  // reloadKey 变化表示要重新取
  useEffect(() => {
    if (focus && jumped.current !== focus.nonce) {
      // 目标可能不在当前渠道里：先回到全部，换完渠道会再进来一次
      if (channel) {
        setChannel(0);
        return;
      }
      jumped.current = focus.nonce;
      load(focus.uploadId);
      rootRef.current?.scrollIntoView?.({ block: 'start', behavior: 'smooth' });
      return;
    }
    load();
  }, [load, reloadKey, focus]);

  // 消息换了才滚动
  useEffect(() => {
    const el = listRef.current;
    const to = scrollTo.current;
    if (!el || !to) return;
    scrollTo.current = undefined;
    if (to === 'end') el.scrollTop = el.scrollHeight;
    else if ('bottom' in to) el.scrollTop = el.scrollHeight - to.bottom;
    else {
      const target = el.querySelector<HTMLElement>(
        `[data-upload="${to.upload}"]`,
      );
      if (target) el.scrollTop = target.offsetTop - el.offsetTop;
    }
  }, [data]);

  const more = () => {
    if (!data) return;
    const current = latest();
    setLoadingMore(true);
    chatApi
      .records(customerId, {
        channel: channel || undefined,
        offset: data.messages.length,
      })
      .then((r) => {
        if (!current()) return;
        const el = listRef.current;
        scrollTo.current = {
          bottom: el ? el.scrollHeight - el.scrollTop : 0,
        };
        const known = new Set(data.uploads.map((u) => u.id));
        setData({
          ...data,
          total: r.total,
          messages: [...r.messages, ...data.messages],
          uploads: [
            ...data.uploads,
            ...r.uploads.filter((u) => !known.has(u.id)),
          ],
        });
      })
      .catch((e) => message.error(readBizError(e).message))
      .finally(() => setLoadingMore(false));
  };

  const revoke = (u: ChatUpload) =>
    confirm({
      title: '撤销这次上传？',
      content: `${u.messageCount ?? 0} 条聊天不再显示。已经写好的跟进记录不受影响。`,
      okText: '撤销上传',
      onOk: async () => {
        try {
          await chatApi.revoke(u.id);
          message.success('已撤销这次上传');
          load();
          onChanged();
        } catch (e) {
          message.error(readBizError(e).message);
        }
      },
    });
  const download = (id: number) =>
    downloadFile(`/api/v1/attachments/${id}`).catch((e) =>
      message.error(readBizError(e).message),
    );

  const all = Object.values(data?.channelCounts ?? {}).reduce(
    (a, b) => a + b,
    0,
  );
  const channels = CHANNELS.filter((c) => data?.channelCounts[c.value]);
  const uploads = new Map(data?.uploads.map((u) => [u.id, u]));
  const uploadButton = canUpload && (
    <Button icon={<UploadIcon size={14} />} onClick={onUpload}>
      上传聊天
    </Button>
  );

  const uploadHead = (u: ChatUpload) => (
    <div
      data-upload={u.id}
      style={{
        display: 'flex',
        alignItems: 'center',
        flexWrap: 'wrap',
        gap: 10,
        padding: '8px 12px',
        borderRadius: 10,
        background: palette.inset,
      }}
    >
      <Pill tone="gray">{channelName(u.channel)}</Pill>
      <b style={{ color: palette.ink }}>{rangeText(u.dateFrom, u.dateTo)}</b>
      <span style={{ flex: 1, fontSize: 12, color: palette.sub }}>
        {u.uploaderName} {stamp(u.savedAt ?? u.createTime)} 上传 ·{' '}
        {u.messageCount ?? 0} 条
      </span>
      {(!!u.editedCount || !!u.deletedCount) && (
        <span style={{ fontSize: 12, color: palette.sub }}>
          {[
            u.editedCount && `改过 ${u.editedCount}`,
            u.deletedCount && `删除 ${u.deletedCount}`,
          ]
            .filter(Boolean)
            .join(' · ')}
        </span>
      )}
      {u.fileIds.length > 0 &&
        (u.method === METHOD_IMAGE ? (
          <Button
            type="text"
            size="small"
            icon={<ImageIcon size={14} />}
            onClick={() => viewer.view(u.fileIds)}
          >
            看原图
          </Button>
        ) : (
          <Button
            type="text"
            size="small"
            icon={<Download size={14} />}
            onClick={() => download(u.fileIds[0])}
          >
            下载原文件
          </Button>
        ))}
      {canUpload && u.mine && (
        <Dropdown
          trigger={['click']}
          menu={{
            items: [{ key: 'revoke', label: '撤销上传', danger: true }],
            onClick: () => revoke(u),
          }}
        >
          <Button
            type="text"
            size="small"
            icon={<Ellipsis size={16} />}
            aria-label="更多操作"
          />
        </Dropdown>
      )}
    </div>
  );

  /** 已撤销的留一行；自己没核对完的可以接着处理 */
  const otherRow = (u: ChatUpload) => {
    const revoked = u.status === CHAT_STATUS.REVOKED;
    const failed = u.status === CHAT_STATUS.FAILED;
    const running = u.status === CHAT_STATUS.RECOGNIZING;
    return (
      <div
        key={u.id}
        style={{
          display: 'flex',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: 10,
          padding: '8px 12px',
          borderRadius: 10,
          background: palette.inset,
          fontSize: 12,
          color: palette.sub,
        }}
      >
        <Pill
          tone={revoked ? 'gray' : failed ? 'red' : running ? 'info' : 'orange'}
        >
          {revoked
            ? '已撤销'
            : failed
              ? '没识别出来'
              : running
                ? '识别中'
                : '待核对'}
        </Pill>
        <span style={{ flex: 1 }}>
          {[
            channelName(u.channel),
            u.messageCount ? `${u.messageCount} 条` : '',
            `${u.uploaderName ?? ''} ${stamp(u.savedAt ?? u.createTime)} 上传${
              revoked ? `，${stamp(u.revokedAt)} 撤销` : ''
            }`,
          ]
            .filter(Boolean)
            .join(' · ')}
        </span>
        {!revoked && (
          <Button size="small" onClick={() => onResume(u.id)}>
            {failed ? '去处理' : running ? '查看' : '去核对'}
          </Button>
        )}
      </div>
    );
  };

  const rest = data ? data.total - data.messages.length : 0;
  let body: React.ReactNode;
  if (error)
    body = (
      <ErrorState
        compact
        message={`聊天记录没能加载：${error}`}
        onRetry={() => load()}
      />
    );
  else if (!data) body = <Skeleton active paragraph={{ rows: 3 }} />;
  else
    body = (
      <>
        {data.others.length > 0 && (
          <div style={{ display: 'grid', gap: 8 }}>
            {data.others.map(otherRow)}
          </div>
        )}
        {all > 0 && (
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              flexWrap: 'wrap',
              gap: 12,
            }}
          >
            <Segmented
              aria-label="按渠道看"
              value={channel}
              options={[
                { value: 0, label: '全部' },
                ...channels.map((c) => ({
                  value: c.value,
                  label: `${c.label} ${data.channelCounts[c.value]}`,
                })),
              ]}
              onChange={setChannel}
            />
            <span
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 6,
                fontSize: 12,
                color: palette.sub,
              }}
            >
              <Info size={14} /> 业务员上传，可能不完整
            </span>
          </div>
        )}
        {data.messages.length > 0 && (
          <div
            ref={listRef}
            role="log"
            aria-label="聊天内容"
            aria-live="off"
            // biome-ignore lint/a11y/noNoninteractiveTabindex: 可滚动区域要能用键盘滚动
            tabIndex={0}
            style={{
              display: 'grid',
              // 不写列宽时，单行省略的长引用会把整列撑宽
              gridTemplateColumns: 'minmax(0, 1fr)',
              gap: 12,
              maxHeight: LIST_HEIGHT,
              overflow: 'auto',
              paddingRight: 4,
            }}
          >
            {rest > 0 && (
              <Button
                type="link"
                loading={loadingMore}
                style={{ justifySelf: 'center' }}
                onClick={more}
              >
                加载更早的 {Math.min(PAGE, rest)} 条
                {rest > PAGE && (
                  <span style={{ color: palette.mute }}> · 还有 {rest} 条</span>
                )}
              </Button>
            )}
            {data.messages.map((m, i) => {
              const before = data.messages[i - 1];
              const u = uploads.get(m.uploadId);
              const head = u && before?.uploadId !== m.uploadId;
              const view = () =>
                u &&
                viewer.view(u.fileIds, u.fileIds.indexOf(m.attachmentId ?? 0));
              return (
                <React.Fragment key={m.id}>
                  {head && uploadHead(u)}
                  {(head || before?.date !== m.date) && (
                    <DayLine date={m.date} />
                  )}
                  <Bubble
                    direction={m.direction}
                    type={m.type}
                    content={m.content}
                    quote={m.quote}
                    time={m.time}
                    tags={
                      (m.truncated || m.edited) && (
                        <>
                          {m.truncated && <Pill tone="orange">不完整</Pill>}
                          {m.edited && <Edited m={m} u={u} onView={view} />}
                        </>
                      )
                    }
                    actions={
                      u?.method === METHOD_IMAGE &&
                      m.type === 2 &&
                      m.attachmentId ? (
                        <Button
                          type="text"
                          size="small"
                          icon={<ImageIcon size={14} />}
                          onClick={view}
                        >
                          看原图
                        </Button>
                      ) : undefined
                    }
                  />
                </React.Fragment>
              );
            })}
          </div>
        )}
      </>
    );

  const none = !!data && all === 0 && data.others.length === 0;
  return (
    <section
      ref={rootRef}
      className="zhul-card"
      aria-label="聊天记录"
      style={{ padding: 24, marginBottom: 20, scrollMarginTop: 80 }}
    >
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: 10,
          flexWrap: 'wrap',
        }}
      >
        <h2
          style={{
            margin: 0,
            fontSize: 16,
            fontWeight: 600,
            color: palette.ink,
            display: 'flex',
            alignItems: 'center',
            gap: 8,
          }}
        >
          <MessagesSquare size="1em" style={{ color: palette.link }} />
          聊天记录
        </h2>
        <span style={{ flex: 1, color: palette.sub }}>
          {data && (none ? '还没有聊天记录' : `${all} 条`)}
        </span>
        {uploadButton}
      </div>
      {!none && (
        <div style={{ display: 'grid', gap: 16, marginTop: 16 }}>{body}</div>
      )}
      {viewer.node}
    </section>
  );
};

export default ChatSection;
