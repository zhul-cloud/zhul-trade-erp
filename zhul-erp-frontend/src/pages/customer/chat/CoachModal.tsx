import { App, Button, DatePicker, Input, Modal, Skeleton } from 'antd';
import dayjs, { type Dayjs } from 'dayjs';
import {
  CircleArrowUp,
  CircleCheck,
  LoaderCircle,
  MessageSquareX,
  RefreshCw,
} from 'lucide-react';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Callout } from '@/components/Callout';
import { useDirtyClose } from '@/components/ConfirmDanger';
import { ErrorState } from '@/components/EmptyState';
import { useFieldErrors } from '@/components/FieldErrors';
import FieldLabel from '@/components/FieldLabel';
import {
  CopyEnglish,
  EnglishBody,
  useEnglish,
  VersionSwitch,
} from '@/pages/sales/followup/EnglishMessage';
import { adjustSuggest, suggestOf } from '@/pages/sales/followup/nextDate';
import {
  newKey,
  quickPlan,
  useCurrentDocs,
} from '@/pages/sales/followup/oneStep';
import type { RecordTarget } from '@/pages/sales/followup/RecordFollowupModal';
import {
  AI_STATUS,
  type ExtractResult,
  followupApi,
} from '@/pages/sales/followup/service';
import { useAppTheme } from '@/theme/AppTheme';
import {
  type ChatCoach,
  COACH,
  type CoachPoint,
  channelName,
  chatApi,
  dayText,
  followupChannel,
  readBizError,
} from './service';

const POLL_MS = 2500;
/** 点评最多等这么久，之后可以自己填或重试 */
const POLL_MAX = 72;
const NEXT_MAX = 200;
const OBJECTION_MAX = 200;
const DAY = 'YYYY-MM-DD';

const Heading: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { palette } = useAppTheme();
  return (
    <h3
      style={{
        margin: 0,
        fontSize: 14,
        fontWeight: 600,
        color: palette.ink,
      }}
    >
      {children}
    </h3>
  );
};

const Waiting: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { palette } = useAppTheme();
  return (
    <div
      role="status"
      style={{
        display: 'flex',
        alignItems: 'center',
        gap: 8,
        fontSize: 13,
        color: palette.sub,
      }}
    >
      <LoaderCircle size={14} className="zhul-spin" />
      {children}
    </div>
  );
};

/** 做得好、最该改：一句说明、聊天原话、可以照用的英文 */
const Point: React.FC<{ good?: boolean; point: CoachPoint }> = ({
  good,
  point: p,
}) => {
  const { palette } = useAppTheme();
  const Icon = good ? CircleCheck : CircleArrowUp;
  return (
    <div style={{ display: 'grid', gap: 8 }}>
      <div style={{ display: 'flex', gap: 8, color: palette.ink }}>
        <Icon
          size={16}
          style={{
            flex: 'none',
            marginTop: 3,
            color: good ? palette.green : palette.orange,
          }}
        />
        <b style={{ overflowWrap: 'anywhere' }}>
          {good ? '做得好' : '最该改'}：{p.name}
        </b>
      </div>
      <div
        style={{
          display: 'grid',
          gap: 6,
          padding: '10px 12px',
          borderRadius: 8,
          background: palette.inset,
          fontSize: 13,
        }}
      >
        {p.quotes.map((q) => (
          <div key={`${q.at}${q.text}`} style={{ display: 'flex', gap: 12 }}>
            <span style={{ flex: 'none', color: palette.sub }}>
              {q.mine ? '我们' : '客户'}
            </span>
            <span
              style={{
                minWidth: 0,
                color: palette.ink,
                overflowWrap: 'anywhere',
              }}
            >
              {q.text}
            </span>
          </div>
        ))}
      </div>
      <div style={{ color: palette.ink, overflowWrap: 'anywhere' }}>
        {p.text}
        {p.better && (
          <div lang="en" style={{ marginTop: 4, color: palette.sub }}>
            {p.better}
          </div>
        )}
      </div>
    </div>
  );
};

/** 说得不对：由负责人判断 */
const ObjectionModal: React.FC<{
  coach?: ChatCoach;
  onClose: () => void;
  onDone: () => void;
}> = ({ coach, onClose, onDone }) => {
  const { palette } = useAppTheme();
  const { message } = App.useApp();
  const [note, setNote] = useState('');
  const [saving, setSaving] = useState(false);
  useEffect(() => setNote(coach?.objection ?? ''), [coach]);
  const errs = useFieldErrors(
    { note: !note.trim() && '请写哪里不对' },
    coach?.uploadId,
  );
  const save = async (text: string) => {
    if (!coach) return;
    setSaving(true);
    try {
      await chatApi.objectCoach(coach.uploadId, text);
      onDone();
    } catch (e) {
      message.error(readBizError(e).message);
    } finally {
      setSaving(false);
    }
  };
  return (
    <Modal
      open={!!coach}
      title="哪里说得不对"
      width={520}
      onCancel={onClose}
      destroyOnHidden
      footer={
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <span
            style={{
              flex: 1,
              textAlign: 'left',
              fontSize: 13,
              color: palette.sub,
            }}
          >
            由负责人判断，结果会告诉你
          </span>
          {coach?.objection && (
            <Button disabled={saving} onClick={() => save('')}>
              撤回
            </Button>
          )}
          <Button onClick={onClose}>取消</Button>
          <Button
            type="primary"
            loading={saving}
            onClick={() => errs.validate() && save(note.trim())}
          >
            提交
          </Button>
        </div>
      }
    >
      <FieldLabel required>说明</FieldLabel>
      <Input.TextArea
        aria-label="说明"
        value={note}
        status={errs.status('note')}
        autoSize={{ minRows: 2, maxRows: 5 }}
        maxLength={OBJECTION_MAX}
        showCount
        onChange={(e) => setNote(e.target.value)}
      />
      {errs.error('note')}
    </Modal>
  );
};

const VERDICT = {
  RIGHT: '负责人认为点评是对的',
  WRONG: '负责人认为判断不对',
};

/** 左栏：这次聊得怎么样 */
const Review: React.FC<{ coach: ChatCoach; onObject: () => void }> = ({
  coach: c,
  onObject,
}) => {
  const { palette } = useAppTheme();
  return (
    <div style={{ display: 'grid', gap: 14, alignContent: 'start' }}>
      <div style={{ display: 'flex', alignItems: 'baseline', gap: 8 }}>
        <span style={{ flex: 1 }}>
          <Heading>这次聊得怎么样</Heading>
        </span>
        <span style={{ fontSize: 12, color: palette.mute }}>
          AI 判断，仅供参考
        </span>
      </div>
      {!c.good && !c.fix && (
        <span style={{ color: palette.sub }}>这次没有特别要说的</span>
      )}
      {c.good && <Point good point={c.good} />}
      {c.good && c.fix && (
        <div style={{ borderTop: `1px solid ${palette.hairline}` }} />
      )}
      {c.fix && <Point point={c.fix} />}
      {(c.good || c.fix) &&
        (c.verdict ? (
          <span style={{ fontSize: 13, color: palette.sub }}>
            {VERDICT[c.verdict]}
          </span>
        ) : (
          <Button
            type="text"
            icon={<MessageSquareX size={16} />}
            style={{ justifySelf: 'start', color: palette.sub }}
            onClick={onObject}
          >
            {c.objection ? '已说得不对，等负责人判断' : '说得不对'}
          </Button>
        ))}
    </div>
  );
};

/**
 * 聊完的结果页（原型 S3、S4）：点评、可以发的英文、预填好的跟进，点一次确认。
 * 可以先关掉，点评好了从「今天重点」再打开。
 */
export const CoachModal: React.FC<{
  uploadId?: number;
  onClose: () => void;
  onDone: () => void;
  /** 改其他内容：带着已填的打开「记一次跟进」；没有这个弹窗的页面不传 */
  onFull?: (t: RecordTarget) => void;
}> = ({ uploadId, onClose, onDone, onFull }) => {
  const { palette } = useAppTheme();
  const { message } = App.useApp();
  const [coach, setCoach] = useState<ChatCoach>();
  const [error, setError] = useState<string>();
  const [slow, setSlow] = useState(false);
  const [result, setResult] = useState<ExtractResult['result']>();
  /** 跟进整理：还在做、做完、没做出来 */
  const [filling, setFilling] = useState<'running' | 'done' | 'failed'>(
    'running',
  );
  const [next, setNext] = useState('');
  const [date, setDate] = useState<Dayjs | null>(null);
  /** 自己改过的不再被预填覆盖 */
  const touched = useRef({ next: false, date: false });
  const [objecting, setObjecting] = useState(false);
  const [saving, setSaving] = useState(false);
  const [retrying, setRetrying] = useState(false);
  const key = useRef(newKey());
  const seq = useRef(0);
  const english = useEnglish(coach?.customerId, uploadId);
  const { docs, ready } = useCurrentDocs(coach?.customerId);

  const load = useCallback(() => {
    if (!uploadId) return;
    const n = ++seq.current;
    chatApi
      .coach(uploadId)
      .then((c) => {
        if (n !== seq.current) return;
        setCoach(c);
        setError(undefined);
      })
      .catch((e) => n === seq.current && setError(readBizError(e).message));
  }, [uploadId]);

  // 只在换一次上传时重来
  // english.reset 每次渲染都是新的
  useEffect(() => {
    seq.current += 1;
    setCoach(undefined);
    setError(undefined);
    setSlow(false);
    setResult(undefined);
    setFilling('running');
    setNext('');
    setDate(null);
    touched.current = { next: false, date: false };
    setObjecting(false);
    key.current = newKey();
    english.reset();
    load();
  }, [uploadId, load]);

  const running = coach?.status === COACH.RUNNING;
  useEffect(() => {
    if (!uploadId || !running) return;
    let times = 0;
    const t = setInterval(() => {
      if (++times > POLL_MAX) {
        clearInterval(t);
        setSlow(true);
      } else load();
    }, POLL_MS);
    return () => clearInterval(t);
  }, [uploadId, running, load]);

  // 点评带来的第一条英文
  const reply = coach?.reply;
  // 只在第一条英文到了时放进去
  useEffect(() => {
    if (reply && english.count === 0)
      english.reset({ reply, cn: coach?.replyCn });
  }, [reply]);

  // 跟进预填
  const taskId = coach?.extractTaskId;
  const customerId = coach?.customerId;
  useEffect(() => {
    if (taskId === undefined || !customerId) return;
    if (!taskId) {
      setFilling('failed');
      return;
    }
    let alive = true;
    let timer: number;
    let times = 0;
    const poll = async () => {
      try {
        const r = await followupApi.extractResult(taskId, customerId);
        if (!alive) return;
        if (r.status === AI_STATUS.DONE && r.result) {
          setResult(r.result);
          setFilling('done');
          const first = r.result.nextActions?.[0];
          if (first && !touched.current.next)
            setNext(first.text.slice(0, NEXT_MAX));
          if (first?.date && !touched.current.date) {
            touched.current.date = true;
            setDate(dayjs(first.date));
          }
          return;
        }
        if (r.status === AI_STATUS.FAILED || ++times > POLL_MAX) {
          setFilling('failed');
          return;
        }
      } catch {
        if (alive) setFilling('failed');
        return;
      }
      timer = window.setTimeout(poll, POLL_MS);
    };
    poll();
    return () => {
      alive = false;
      window.clearTimeout(timer);
    };
  }, [taskId, customerId]);

  // 没有给日期时按阶段推荐
  const today = dayjs().startOf('day');
  const suggested = adjustSuggest(
    suggestOf(docs, today),
    result?.situation ?? 0,
    today,
  ).date.format(DAY);
  useEffect(() => {
    if (ready && filling !== 'running' && !touched.current.date)
      setDate(dayjs(suggested));
  }, [ready, filling, suggested]);

  const close = useDirtyClose({
    open: !!uploadId,
    onClose,
    dirty: touched.current.next && !coach?.confirmed,
    what: '跟进',
  });
  const errs = useFieldErrors(
    {
      next: !next.trim() && '请写下一步要做什么',
      date: !date && '请选择什么时候做下一步',
    },
    uploadId,
  );
  const { blocked, payload } = quickPlan(docs, result);
  const full = () => {
    if (!coach) return;
    onFull?.({
      customerId: coach.customerId,
      customerName: coach.customerName,
      chat: {
        uploadId: coach.uploadId,
        count: coach.savedCount,
        channel: coach.channel,
        dateFrom: coach.lastMineDate,
        dateTo: coach.lastMineDate,
        transcript: coach.transcript ?? '',
        aiTaskId: filling === 'failed' ? undefined : coach.extractTaskId,
      },
      draft: {
        nextAction: touched.current.next ? next : undefined,
        nextDate: touched.current.next ? date?.format(DAY) : undefined,
      },
    });
  };
  const confirm = async () => {
    if (!coach) return;
    if (blocked && onFull) {
      full();
      return;
    }
    if (blocked) {
      message.warning(`${blocked}，请到客户跟进里确认`);
      return;
    }
    if (!errs.validate() || !date) return;
    const profile: Record<string, string> = {};
    for (const s of result?.profileSuggestions ?? [])
      if (s.checked) profile[s.field] = s.value;
    setSaving(true);
    try {
      await followupApi.record({
        customerId: coach.customerId,
        ...payload,
        situation: result?.situation,
        blockerCode: result?.blockerCode,
        nextAction: next.trim(),
        nextActionDate: date.format(DAY),
        channel: followupChannel(coach.channel),
        rawContent: coach.transcript || undefined,
        summary: result?.summary || undefined,
        aiTaskId: coach.extractTaskId || undefined,
        chatUploadId: coach.uploadId,
        profile: Object.keys(profile).length ? profile : undefined,
        idempotencyKey: key.current,
      });
      message.success('跟进已保存');
      onDone();
    } catch (e) {
      message.error(readBizError(e).message);
    } finally {
      setSaving(false);
    }
  };
  const retry = async () => {
    if (!uploadId) return;
    setRetrying(true);
    try {
      const c = await chatApi.retryCoach(uploadId);
      setSlow(false);
      setFilling('running');
      setCoach(c);
    } catch (e) {
      message.error(readBizError(e).message);
    } finally {
      setRetrying(false);
    }
  };

  const failed = coach?.status === COACH.FAILED;
  const twoCol = !!coach?.visible && !failed;
  const label = { flex: 'none', width: 72, color: palette.sub } as const;

  const failedNote = (
    <Callout
      extra={
        <Button
          size="small"
          icon={<RefreshCw size={14} />}
          loading={retrying}
          onClick={retry}
        >
          重试
        </Button>
      }
    >
      {slow ? '点评还没写完' : '点评没有完成'}
      。聊天已保存，可以重试，也可以自己填跟进
    </Callout>
  );

  const left = twoCol && coach && (
    <div
      style={{
        flex: '1 1 340px',
        minWidth: 0,
      }}
    >
      {running ? (
        <div style={{ display: 'grid', gap: 14 }}>
          <Heading>这次聊得怎么样</Heading>
          {slow ? (
            failedNote
          ) : (
            <Waiting>正在写点评，可以先去忙，好了再回来看</Waiting>
          )}
        </div>
      ) : (
        <Review coach={coach} onObject={() => setObjecting(true)} />
      )}
    </div>
  );

  const right = coach && (
    <div
      style={{
        flex: '1.3 1 420px',
        minWidth: 0,
        display: 'grid',
        gap: 24,
        alignContent: 'start',
      }}
    >
      {(failed || (slow && !twoCol)) && failedNote}
      <section>
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 8,
            marginBottom: 10,
          }}
        >
          <span style={{ flex: 1 }}>
            <Heading>可以这样回客户</Heading>
          </span>
          <VersionSwitch english={english} />
          <CopyEnglish english={english} />
        </div>
        {running && !slow && !english.current ? (
          <Waiting>正在写英文回复</Waiting>
        ) : (
          <EnglishBody english={english} />
        )}
      </section>
      <section style={{ display: 'grid', gap: 10 }}>
        <Heading>
          {coach.confirmed
            ? '跟进已确认'
            : filling === 'done'
              ? '跟进已经填好'
              : '跟进'}
        </Heading>
        {coach.confirmed ? (
          <span style={{ color: palette.sub }}>
            这次聊天已经记过跟进，在客户的跟进记录里可以查看
          </span>
        ) : (
          <>
            {filling === 'running' && <Waiting>正在整理跟进</Waiting>}
            {filling === 'failed' && (
              <span style={{ fontSize: 13, color: palette.sub }}>
                没有整理出来，请自己写下一步
              </span>
            )}
            {result?.summary && (
              <div style={{ display: 'flex', gap: 8 }}>
                <span style={label}>聊了什么</span>
                <span style={{ color: palette.ink, overflowWrap: 'anywhere' }}>
                  {result.summary}
                </span>
              </div>
            )}
            {result?.blockerName && (
              <div style={{ display: 'flex', gap: 8 }}>
                <span style={label}>卡点</span>
                <span style={{ color: palette.ink }}>{result.blockerName}</span>
              </div>
            )}
            <div
              style={{ display: 'flex', flexWrap: 'wrap', gap: '12px 12px' }}
            >
              <div style={{ flex: '2.5 1 240px', minWidth: 0 }}>
                <FieldLabel required>下一步</FieldLabel>
                <Input
                  aria-label="下一步"
                  value={next}
                  status={errs.status('next')}
                  maxLength={NEXT_MAX}
                  onChange={(e) => {
                    touched.current.next = true;
                    setNext(e.target.value);
                  }}
                />
                {errs.error('next')}
              </div>
              <div style={{ flex: '1 1 150px', minWidth: 0 }}>
                <FieldLabel required>什么时候</FieldLabel>
                <DatePicker
                  aria-label="什么时候"
                  style={{ width: '100%' }}
                  value={date}
                  status={errs.status('date')}
                  inputReadOnly
                  format={(d) =>
                    d.isSame(today.add(1, 'day'), 'day')
                      ? '明天'
                      : d.isSame(today, 'day')
                        ? '今天'
                        : dayText(d.format(DAY))
                  }
                  disabledDate={(d) => d.isBefore(today)}
                  onChange={(d) => {
                    touched.current.date = true;
                    setDate(d);
                  }}
                />
                {errs.error('date')}
              </div>
            </div>
            {blocked && <Callout>{blocked}</Callout>}
          </>
        )}
      </section>
      {!coach.visible && <Callout>点评由负责人查看</Callout>}
    </div>
  );

  return (
    <>
      <Modal
        open={!!uploadId}
        title={
          coach ? (
            <>
              {coach.customerName}
              <div
                style={{
                  marginTop: 2,
                  fontSize: 13,
                  fontWeight: 400,
                  color: palette.sub,
                }}
              >
                {[
                  `聊天已保存 ${coach.savedCount} 条`,
                  channelName(coach.channel),
                  coach.lastMineDate && dayText(coach.lastMineDate),
                ]
                  .filter(Boolean)
                  .join(' · ')}
              </div>
            </>
          ) : (
            '聊天已保存'
          )
        }
        width={twoCol ? 1120 : 660}
        mask={{ closable: false }}
        onCancel={close}
        footer={
          !coach || coach.confirmed ? (
            <Button onClick={close}>关闭</Button>
          ) : (
            <>
              {onFull && <Button onClick={full}>改其他内容</Button>}
              <Button
                type="primary"
                loading={saving}
                disabled={filling === 'running' || !ready}
                onClick={confirm}
              >
                {blocked && onFull ? '继续填' : '确认'}
              </Button>
            </>
          )
        }
      >
        {error && !coach ? (
          <ErrorState
            compact
            message={`结果没能加载：${error}`}
            onRetry={load}
          />
        ) : !coach ? (
          <Skeleton active paragraph={{ rows: 6 }} />
        ) : (
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 28 }}>
            {left}
            {twoCol && (
              <div
                aria-hidden
                style={{ width: 1, background: palette.hairline }}
              />
            )}
            {right}
          </div>
        )}
      </Modal>
      <ObjectionModal
        coach={objecting ? coach : undefined}
        onClose={() => setObjecting(false)}
        onDone={() => {
          setObjecting(false);
          load();
        }}
      />
    </>
  );
};
