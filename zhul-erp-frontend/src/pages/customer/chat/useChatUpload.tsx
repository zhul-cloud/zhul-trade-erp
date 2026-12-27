import { history } from '@umijs/max';
import { App, Button, Modal } from 'antd';
import { CircleX, CloudOff, LoaderCircle } from 'lucide-react';
import React, { useEffect, useRef, useState } from 'react';
import type { RecordTarget } from '@/pages/sales/followup/RecordFollowupModal';
import { CoachModal } from './CoachModal';
import ReviewDrawer from './ReviewDrawer';
import StateBlock from './StateBlock';
import {
  CHAT_STATUS,
  type ChatSaveResult,
  type ChatUpload,
  chatApi,
  chatPath,
  readBizError,
} from './service';
import UploadModal from './UploadModal';

const POLL_MS = 3000;
/** 等这么久还没好就不再查，靠站内通知 */
const POLL_MAX = 200;

/** 识别中、没识别出来（原型 H3） */
const StatusModal: React.FC<{
  upload: ChatUpload;
  open: boolean;
  onClose: () => void;
  onChange: (u: ChatUpload) => void;
  onAbandoned: () => void;
  onRecord: () => void;
}> = ({ upload: u, open, onClose, onChange, onAbandoned, onRecord }) => {
  const { message } = App.useApp();
  const [busy, setBusy] = useState(false);
  const run = async (fn: () => Promise<void>) => {
    setBusy(true);
    try {
      await fn();
    } catch (e) {
      message.error(readBizError(e).message);
    } finally {
      setBusy(false);
    }
  };
  const drop = u.failImages ?? [];
  const canRetry = drop.length < u.fileIds.length;
  const retry = () =>
    run(async () => onChange(await chatApi.retry(u.id, drop)));
  const abandon = () =>
    run(async () => {
      await chatApi.abandon(u.id);
      onAbandoned();
    });

  let body: React.ReactNode;
  if (u.status === CHAT_STATUS.RECOGNIZING)
    body = (
      <StateBlock
        icon={<LoaderCircle size={22} className="zhul-spin" />}
        title={`正在识别 ${u.fileIds.length} 张截图`}
        description="可以先去忙，好了会通知你"
        actions={<Button onClick={onClose}>关闭窗口</Button>}
      />
    );
  else if (u.failCode === 'AI_UNAVAILABLE')
    body = (
      <StateBlock
        tone="orange"
        icon={<CloudOff size={22} />}
        title="现在识别不了"
        description="截图已保留，可以稍后重试，也可以直接手写跟进"
        actions={
          <>
            <Button disabled={busy} onClick={onRecord}>
              直接记跟进
            </Button>
            <Button type="primary" loading={busy} onClick={retry}>
              重试
            </Button>
          </>
        }
      />
    );
  else
    body = (
      <StateBlock
        tone="red"
        icon={<CircleX size={22} />}
        title="这次没识别出来"
        description={
          drop.length > 0 && canRetry
            ? `第 ${drop.join('、')} 张不像聊天截图。截图已保留，去掉后可以重试`
            : drop.length > 0
              ? '这些图片都不像聊天截图，请放弃后重新上传'
              : u.failReason || '截图已保留，可以重试'
        }
        actions={
          <>
            <Button disabled={busy} onClick={abandon}>
              放弃
            </Button>
            {canRetry && (
              <Button type="primary" loading={busy} onClick={retry}>
                {drop.length > 0
                  ? `去掉第 ${drop.join('、')} 张，重试`
                  : '重试'}
              </Button>
            )}
          </>
        }
      />
    );
  return (
    <Modal
      open={open}
      title={`上传聊天 · ${u.customerName ?? ''}`}
      width={560}
      footer={null}
      onCancel={onClose}
    >
      {body}
    </Modal>
  );
};

/**
 * 上传聊天的整个过程：选截图或文件 → 识别 → 核对 → 保存后带去「记一次跟进」；
 * 打开了「今天重点」的人保存后看点评和回复，在结果页确认跟进（openCoach 可以再打开）。
 * 页面里放 node，用 start(客户) 开始，resume(上传 ID) 接着处理没做完的。
 * 识别时关掉窗口照样等结果，好了在右上角提醒；页面关掉后还有站内通知。
 */
export const useChatUpload = ({
  onRecord,
  onChanged,
  onConfirmed = onChanged,
}: {
  /** 没有「记一次跟进」弹窗的页面不传 */
  onRecord?: (t: RecordTarget) => void;
  /** 保存、放弃、重新识别后：刷新聊天记录、待补聊天 */
  onChanged: () => void;
  /** 在结果页确认了跟进：待办、下一步都变了 */
  onConfirmed?: () => void;
}) => {
  const { message, notification } = App.useApp();
  const [customer, setCustomer] = useState<{ id: number; name?: string }>();
  const [upload, setUpload] = useState<ChatUpload>();
  const [open, setOpen] = useState(false);
  /** 等识别结果的上传 */
  const [waiting, setWaiting] = useState<number[]>([]);
  const [coachId, setCoachId] = useState<number>();
  const latest = useRef({ open, upload, onChanged });
  latest.current = { open, upload, onChanged };

  const show = (u: ChatUpload) => {
    setCustomer(undefined);
    setUpload(u);
    setOpen(true);
    if (u.status === CHAT_STATUS.RECOGNIZING)
      setWaiting((l) => (l.includes(u.id) ? l : [...l, u.id]));
  };
  const close = () => {
    setCustomer(undefined);
    setOpen(false);
  };
  const showRef = useRef(show);
  showRef.current = show;

  useEffect(() => {
    if (waiting.length === 0) return undefined;
    let alive = true;
    let timer: number;
    let times = 0;
    const settle = (u: ChatUpload) => {
      setWaiting((l) => l.filter((x) => x !== u.id));
      const now = latest.current;
      now.onChanged();
      if (now.open && now.upload?.id === u.id) {
        setUpload(u);
        return;
      }
      const ready = u.status === CHAT_STATUS.REVIEW;
      if (!ready && u.status !== CHAT_STATUS.FAILED) return;
      const key = `chat-${u.id}`;
      notification[ready ? 'success' : 'warning']({
        key,
        title: ready ? '聊天识别好了' : '聊天没识别出来',
        description: u.customerName,
        duration: 10,
        actions: (
          <Button
            type="link"
            style={{ padding: 0 }}
            onClick={() => {
              notification.destroy(key);
              showRef.current(u);
            }}
          >
            {ready ? '去核对' : '去处理'}
          </Button>
        ),
      });
    };
    const poll = async () => {
      times += 1;
      const done = await Promise.all(
        // 偶尔一次没查到不要紧，下一轮再查
        waiting.map((id) => chatApi.detail(id).catch(() => undefined)),
      );
      if (!alive) return;
      const settled = done.filter(
        (u): u is ChatUpload => !!u && u.status !== CHAT_STATUS.RECOGNIZING,
      );
      settled.forEach(settle);
      if (settled.length === 0 && times < POLL_MAX)
        timer = window.setTimeout(poll, POLL_MS);
    };
    timer = window.setTimeout(poll, POLL_MS);
    return () => {
      alive = false;
      window.clearTimeout(timer);
    };
  }, [waiting, notification]);

  const start = (id: number, name?: string) => {
    setUpload(undefined);
    setCustomer({ id, name });
    setOpen(true);
  };
  const resume = async (id: number) => {
    try {
      const u = await chatApi.detail(id);
      if (
        u.status === CHAT_STATUS.RECOGNIZING ||
        u.status === CHAT_STATUS.REVIEW ||
        u.status === CHAT_STATUS.FAILED
      )
        show(u);
      else if (u.status === CHAT_STATUS.SAVED)
        history.push(chatPath(u.customerId, u.id));
      else
        message.info(
          u.status === CHAT_STATUS.REVOKED
            ? '这次上传已撤销'
            : '这次上传已放弃',
        );
    } catch (e) {
      message.error(readBizError(e).message);
    }
  };

  const saved = (r: ChatSaveResult) => {
    close();
    onChanged();
    if (r.allDuplicate) {
      message.info('这些聊天都已经上传过，没有新内容');
      return;
    }
    if (r.coach) {
      setCoachId(r.uploadId);
      return;
    }
    onRecord?.({
      customerId: r.customerId,
      customerName: upload?.customerName,
      chat: {
        uploadId: r.uploadId,
        count: r.savedCount,
        channel: r.channel,
        dateFrom: r.dateFrom,
        dateTo: r.dateTo,
        transcript: r.transcript ?? '',
      },
    });
  };
  const abandoned = () => {
    close();
    onChanged();
  };

  const reviewing = upload?.status === CHAT_STATUS.REVIEW;
  const node = (
    <>
      <UploadModal
        open={open && !upload}
        customerId={customer?.id}
        customerName={customer?.name}
        onClose={close}
        onCreated={(u) => {
          show(u);
          onChanged();
        }}
      />
      {upload && !reviewing && (
        <StatusModal
          upload={upload}
          open={open}
          onClose={close}
          onChange={(u) => {
            show(u);
            onChanged();
          }}
          onAbandoned={abandoned}
          onRecord={() => {
            close();
            onRecord?.({
              customerId: upload.customerId,
              customerName: upload.customerName,
            });
          }}
        />
      )}
      <ReviewDrawer
        upload={reviewing ? upload : undefined}
        open={open && reviewing}
        onClose={close}
        onChange={setUpload}
        onSaved={saved}
        onAbandoned={abandoned}
        onViewChats={(id) => history.push(chatPath(id))}
      />
      <CoachModal
        uploadId={coachId}
        onClose={() => {
          setCoachId(undefined);
          onChanged();
        }}
        onDone={() => {
          setCoachId(undefined);
          onConfirmed();
        }}
        onFull={
          onRecord &&
          ((t) => {
            setCoachId(undefined);
            onRecord(t);
          })
        }
      />
    </>
  );
  return {
    start,
    resume,
    openCoach: setCoachId,
    open: open || !!coachId,
    node,
  };
};
