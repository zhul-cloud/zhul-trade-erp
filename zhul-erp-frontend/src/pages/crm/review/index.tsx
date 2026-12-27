import { useAccess } from '@umijs/max';
import {
  App,
  Button,
  DatePicker,
  Skeleton,
  Table,
  type TableColumnsType,
} from 'antd';
import dayjs from 'dayjs';
import {
  ChevronLeft,
  ChevronRight,
  CircleCheck,
  RefreshCw,
  Settings,
} from 'lucide-react';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { EmptyState } from '@/components/EmptyState';
import { PageHeader, TOP_BAR_BOTTOM } from '@/components/ListLayout';
import { refreshMenuCount } from '@/components/Shell/MenuCount';
import { readBizError } from '@/pages/crm/opportunity/service';
import { useChatUpload } from '@/pages/customer/chat/useChatUpload';
import { ErrorHint } from '@/pages/product/components/EmptyHint';
import { useAppTheme } from '@/theme/AppTheme';
import { tableScrollX } from '@/utils/tableScroll';
import {
  AI_RUNNING,
  dayText,
  MODE_JOIN,
  MODE_SEPARATE,
  PLAN_MAX,
  REVIEW_PATH,
  STATUS_DONE,
  timeText,
} from './constants';
import {
  InvalidModal,
  type PlanDraft,
  PlanModal,
  TransferModal,
  type WishDraft,
  WishModal,
  WrongModal,
} from './dialogs';
import { PlanPanel, WishPanel } from './PlanPanel';
import SettingDrawer from './SettingDrawer';
import { Steps } from './Steps';
import {
  type DailyReview,
  type ReviewDay,
  type ReviewItem,
  type ReviewPerson,
  type ReviewPlan,
  type ReviewSummaryRow,
  reviewApi,
} from './service';
import { Talks } from './Talks';

const POLL_MS = 5000;
/** AI 最多等这么多次，之后手动刷新再看 */
const POLL_MAX = 240;

const PersonCard: React.FC<{
  person: ReviewPerson;
  on: boolean;
  onClick: () => void;
}> = ({ person: p, on, onClick }) => {
  const { palette } = useAppTheme();
  return (
    <button
      type="button"
      className="zhul-card"
      aria-pressed={on}
      onClick={onClick}
      style={{
        flex: '1 1 160px',
        maxWidth: 260,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: 8,
        minHeight: 60,
        padding: '0 16px',
        border: `2px solid ${on ? palette.primary : 'transparent'}`,
        cursor: 'pointer',
        font: 'inherit',
        color: palette.sub,
      }}
    >
      <b style={{ color: palette.ink }}>{p.name}</b>
      <span
        style={{
          display: 'inline-flex',
          alignItems: 'center',
          gap: 8,
          fontSize: 13,
        }}
      >
        {p.status === STATUS_DONE ? (
          <>
            <CircleCheck size={16} style={{ color: palette.green }} />
            已完成
          </>
        ) : p.need > 0 ? (
          <>
            <b className="num" style={{ fontSize: 16, color: palette.ink }}>
              {p.need}
            </b>
            条待处理
          </>
        ) : (
          '正常'
        )}
      </span>
    </button>
  );
};

const SUMMARY_COLUMNS: TableColumnsType<ReviewSummaryRow> = [
  { title: '业务员', width: 160, dataIndex: 'name' },
  {
    title: '上次承诺',
    width: 160,
    render: (_, r) =>
      r.commitmentTotal > 0
        ? `做了 ${r.commitmentDone} / ${r.commitmentTotal}`
        : '—',
  },
  { title: '新订单', dataIndex: 'newOrders', align: 'right', width: 110 },
  {
    title: '新商机',
    dataIndex: 'newOpportunities',
    align: 'right',
    width: 110,
  },
  { title: '明日计划', dataIndex: 'plans', align: 'right', width: 110 },
];

/** 参加复盘的人都完成后的当天小结（原型 F8） */
const Summary: React.FC<{ rows: ReviewSummaryRow[]; separate: string[] }> = ({
  rows,
  separate,
}) => {
  const { palette } = useAppTheme();
  return (
    <section
      className="zhul-card"
      aria-label="当天小结"
      style={{ padding: '20px 24px', marginBottom: 16 }}
    >
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: 10,
          marginBottom: 12,
        }}
      >
        <CircleCheck size={20} style={{ color: palette.green }} />
        <h2 style={{ margin: 0, flex: 1, fontSize: 16, fontWeight: 600 }}>
          这天复盘完了
        </h2>
        {separate.length > 0 && (
          <span style={{ fontSize: 12, color: palette.mute }}>
            不含单独看的{separate.join('、')}
          </span>
        )}
      </div>
      <Table<ReviewSummaryRow>
        rowKey="ownerId"
        size="middle"
        pagination={false}
        dataSource={rows}
        scroll={{ x: tableScrollX(SUMMARY_COLUMNS) }}
        columns={SUMMARY_COLUMNS}
      />
    </section>
  );
};

/** 每日复盘（spec crm/daily-review）：负责人处理并定明日计划，业务员只看自己的 */
const DailyReviewPage: React.FC = () => {
  const { message, modal } = App.useApp();
  const { palette } = useAppTheme();
  const access = useAccess() as Record<string, boolean>;
  const canSet = !!access['crm:daily-review:setting'];
  const [date, setDate] = useState<string>();
  const [day, setDay] = useState<ReviewDay>();
  const [picked, setPicked] = useState<number>();
  const [review, setReview] = useState<DailyReview>();
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);
  const [setting, setSetting] = useState(false);
  const [plan, setPlan] = useState<PlanDraft>();
  const [wish, setWish] = useState<WishDraft>();
  const [dialog, setDialog] = useState<{
    kind: 'invalid' | 'transfer' | 'wrong';
    item: ReviewItem;
  }>();
  const daySeq = useRef(0);
  const reviewSeq = useRef(0);

  const loadDay = useCallback(async () => {
    const seq = ++daySeq.current;
    try {
      const d = await reviewApi.day(date);
      if (seq !== daySeq.current) return undefined;
      setError(undefined);
      setDay(d);
      return d;
    } catch (e) {
      if (seq === daySeq.current) setError(readBizError(e).message);
      return undefined;
    }
  }, [date]);
  const loadReview = useCallback(async (id: number) => {
    const seq = ++reviewSeq.current;
    try {
      const r = await reviewApi.detail(id);
      if (seq === reviewSeq.current) {
        setReview(r);
        setError(undefined);
      }
    } catch (e) {
      if (seq === reviewSeq.current) setError(readBizError(e).message);
    }
  }, []);

  useEffect(() => {
    setDay(undefined);
    setPicked(undefined);
    loadDay();
  }, [loadDay]);

  const people = day?.people ?? [];
  // 没选过人时打开第一个没完成的，都完成了打开第一个
  const current = (
    people.find((p) => p.ownerId === picked) ??
    people.find((p) => p.status !== STATUS_DONE) ??
    people[0]
  )?.reviewId;
  useEffect(() => {
    setReview(undefined);
    if (current) loadReview(current);
    else reviewSeq.current++;
  }, [current, loadReview]);

  // AI 还在检查时隔几秒看一次
  const polls = useRef(0);
  const running = review?.aiStatus === AI_RUNNING;
  useEffect(() => {
    polls.current = 0;
    if (!running || !current) return;
    const t = setInterval(() => {
      if (document.hidden) return;
      if (++polls.current > POLL_MAX) clearInterval(t);
      else loadReview(current);
    }, POLL_MS);
    return () => clearInterval(t);
  }, [running, current, loadReview]);

  const reload = async () => {
    if (current) await Promise.all([loadReview(current), loadDay()]);
  };
  /** 做一个操作，成功失败都重新读一遍：别人可能已经改过 */
  const run = async (fn: () => Promise<unknown>, done?: string) => {
    if (busy) return;
    setBusy(true);
    try {
      await fn();
      if (done) message.success(done);
    } catch (e) {
      message.error(readBizError(e).message);
    } finally {
      await reload();
      setBusy(false);
    }
  };

  const chats = useChatUpload({ onChanged: reload });

  if (error && !day)
    return (
      <>
        <PageHeader />
        <div className="zhul-card">
          <ErrorHint
            message={`复盘没有加载出来：${error}`}
            onRetry={() => loadDay()}
          />
        </div>
      </>
    );

  const left = review?.items.filter((i) => i.need && !i.planned).length ?? 0;
  const next = people.find(
    (p) => p.status !== STATUS_DONE && p.reviewId !== current,
  );
  const complete = (toNext: boolean) => {
    if (!review) return;
    const go = async () => {
      setBusy(true);
      try {
        await reviewApi.complete(review.id);
        message.success(`${review.ownerName}的复盘已完成`);
        refreshMenuCount(REVIEW_PATH);
        // 完成后停在原处看结果；点了「看下一位」才换人
        setPicked(toNext && next ? next.ownerId : review.ownerId);
        window.scrollTo({ top: 0 });
      } catch (e) {
        message.error(readBizError(e).message);
      } finally {
        await reload();
        setBusy(false);
      }
    };
    if (left === 0) {
      go();
      return;
    }
    modal.confirm({
      title: `还有 ${left} 条没处理，直接完成吗`,
      content: `下次还有问题的会再列出来。${review.plans.length > 0 ? `${review.plans.length} 件明日计划会发给${review.ownerName}。` : ''}`,
      icon: null,
      okText: '直接完成',
      cancelText: '再看看',
      onOk: go,
    });
  };

  const openPlan = (draft: Omit<PlanDraft, 'planDate'>) => {
    if (!review) return;
    if (review.plans.length >= PLAN_MAX) {
      message.warning('最多 3 件，请先删掉一件');
      return;
    }
    setPlan({ planDate: review.defaultPlanDate, ...draft });
  };
  const saveWishes = (r: DailyReview, list: ReviewPlan[]) =>
    run(() =>
      reviewApi.saveWishes(
        r.id,
        list.map((w) => ({ customerId: w.customerIds[0], content: w.content })),
      ),
    );
  const adopt = (r: DailyReview, w: ReviewPlan) => {
    if (r.plans.length >= PLAN_MAX) {
      message.warning('最多 3 件，请先删掉一件');
      return;
    }
    run(
      () =>
        reviewApi.addPlan(r.id, {
          type: w.type,
          content:
            w.content ||
            `跟进 ${r.customers[w.customerIds[0]]?.name ?? '客户'}`,
          customerIds: w.customerIds,
          planDate: r.defaultPlanDate,
        }),
      '已加到明日计划',
    );
  };
  const closeDialogs = () => {
    setPlan(undefined);
    setWish(undefined);
    setDialog(undefined);
  };
  const dialogDone = () => {
    closeDialogs();
    reload();
  };
  const itemOf = (kind: 'invalid' | 'transfer' | 'wrong') =>
    dialog?.kind === kind ? dialog.item : undefined;
  const dialogProps = {
    name: review?.customers[dialog?.item.customerId ?? 0]?.name ?? '客户',
    ownerName: review?.ownerName ?? '',
    onClose: closeDialogs,
    onDone: dialogDone,
  };

  const joined = people.filter((p) => p.mode === MODE_JOIN);
  const separate = people.filter((p) => p.mode === MODE_SEPARATE);
  const person = (p: ReviewPerson) => (
    <PersonCard
      key={p.reviewId}
      person={p}
      on={p.reviewId === current}
      onClick={() => setPicked(p.ownerId)}
    />
  );

  const empty = () => {
    if (!day) return null;
    const back = day.previousDate && (
      <Button onClick={() => setDate(day.previousDate)}>
        看 {dayText(day.previousDate)} 的
      </Button>
    );
    if (!day.hasMembers)
      return (
        <EmptyState
          title={day.host || canSet ? '先选谁参加复盘' : '还没有复盘'}
          description={`选好后，到了复盘日 ${day.cutoffTime} 自动整理`}
          action={
            canSet ? (
              <Button type="primary" onClick={() => setSetting(true)}>
                去设置
              </Button>
            ) : (
              back
            )
          }
        />
      );
    const upcoming = day.date === day.nextReviewDate;
    return (
      <EmptyState
        title={
          upcoming
            ? `${dayText(day.date)}的复盘 ${day.cutoffTime} 整理`
            : `${dayText(day.date)}没有复盘`
        }
        description={
          upcoming
            ? day.host && '好了会通知你'
            : '不是复盘日，或者那天还没有人参加'
        }
        action={back}
      />
    );
  };

  return (
    <>
      <PageHeader
        tags={
          day && (
            <span
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                flexWrap: 'wrap',
                gap: 4,
                marginLeft: 8,
              }}
            >
              <Button
                type="text"
                icon={<ChevronLeft size={16} />}
                aria-label="上一次复盘"
                disabled={!day.previousDate}
                onClick={() => setDate(day.previousDate)}
              />
              <DatePicker
                value={dayjs(day.date)}
                format={(d) => dayText(d.format('YYYY-MM-DD'))}
                allowClear={false}
                inputReadOnly
                aria-label="复盘日期"
                style={{ width: 136 }}
                disabledDate={(d) => d.isAfter(dayjs(), 'day')}
                onChange={(d) => d && setDate(d.format('YYYY-MM-DD'))}
              />
              <Button
                type="text"
                icon={<ChevronRight size={16} />}
                aria-label="下一次复盘"
                disabled={!day.nextDate}
                onClick={() => setDate(day.nextDate)}
              />
              {review && (
                <span
                  className="num"
                  style={{ marginLeft: 8, fontSize: 13, color: palette.sub }}
                >
                  统计 {timeText(review.periodStart)} 至{' '}
                  {timeText(review.periodEnd)}
                </span>
              )}
            </span>
          )
        }
        extra={
          <>
            {review?.editable && (
              <Button
                type="text"
                icon={<RefreshCw size={16} />}
                disabled={busy}
                onClick={() =>
                  run(() => reviewApi.refresh(review.id), '已更新')
                }
              >
                更新
              </Button>
            )}
            {canSet && (
              <Button
                type="text"
                icon={<Settings size={16} />}
                onClick={() => setSetting(true)}
              >
                复盘设置
              </Button>
            )}
          </>
        }
      />
      {!day ? (
        <div className="zhul-card" style={{ padding: 20 }}>
          <Skeleton active paragraph={{ rows: 8 }} />
        </div>
      ) : people.length === 0 ? (
        <div className="zhul-card" style={{ padding: '32px 20px' }}>
          {empty()}
        </div>
      ) : (
        <>
          {day.host && (
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                flexWrap: 'wrap',
                gap: 12,
                marginBottom: 16,
              }}
            >
              {joined.map(person)}
              {separate.length > 0 && (
                <span
                  style={{
                    paddingLeft: joined.length > 0 ? 12 : 0,
                    borderLeft:
                      joined.length > 0
                        ? `1px solid ${palette.hairline}`
                        : undefined,
                    lineHeight: '32px',
                    fontSize: 13,
                    color: palette.sub,
                  }}
                >
                  单独看
                </span>
              )}
              {separate.map(person)}
            </div>
          )}
          {day.summary && (
            <Summary
              rows={day.summary}
              separate={separate.map((p) => p.name)}
            />
          )}
          {!review ? (
            <div className="zhul-card" style={{ padding: 20 }}>
              {error ? (
                <ErrorHint
                  message={`复盘没有加载出来：${error}`}
                  onRetry={() => current && loadReview(current)}
                />
              ) : (
                <Skeleton active paragraph={{ rows: 8 }} />
              )}
            </div>
          ) : (
            <div
              style={{
                display: 'flex',
                flexWrap: 'wrap',
                alignItems: 'flex-start',
                gap: 16,
              }}
            >
              <div
                style={{
                  flex: '1 1 540px',
                  minWidth: 0,
                  display: 'grid',
                  gap: 16,
                }}
              >
                <div
                  className="zhul-card"
                  style={{
                    padding: '18px 20px',
                    fontSize: 16,
                    fontWeight: 600,
                    color: palette.ink,
                  }}
                >
                  {review.conclusion}
                  {review.focus && <Talks key={review.id} review={review} />}
                </div>
                <Steps
                  key={review.id}
                  review={review}
                  day={day}
                  onUploadChat={
                    !day.host && access['crm:followup:record']
                      ? chats.start
                      : undefined
                  }
                  actions={{
                    decide: (i, d) => run(() => reviewApi.decide(i.id, d)),
                    undo: (i) => run(() => reviewApi.undo(i.id)),
                    judge: (i, done) => run(() => reviewApi.judge(i.id, done)),
                    plan: (i) =>
                      openPlan({
                        itemId: i.id,
                        type: i.suggestType,
                        content: i.suggestText,
                        customerIds: i.customerId
                          ? [i.customerId]
                          : (i.evidence.customerIds ?? []),
                      }),
                    invalid: (item) => setDialog({ kind: 'invalid', item }),
                    transfer: (item) => setDialog({ kind: 'transfer', item }),
                    wrong: (item) => setDialog({ kind: 'wrong', item }),
                    retryAi: () => run(() => reviewApi.retryAi(review.id)),
                  }}
                />
              </div>
              <div
                style={{
                  flex: '1 0 296px',
                  maxWidth: 296,
                  position: 'sticky',
                  top: TOP_BAR_BOTTOM + 8,
                  display: 'grid',
                  gap: 16,
                }}
              >
                <WishPanel
                  review={review}
                  busy={busy}
                  onEdit={setWish}
                  onRemove={(index) =>
                    saveWishes(
                      review,
                      (review.wishes ?? []).filter((_, i) => i !== index),
                    )
                  }
                  onAdopt={(w) => adopt(review, w)}
                />
                <PlanPanel
                  review={review}
                  left={left}
                  hasNext={!!next}
                  busy={busy}
                  onAdd={() => openPlan({})}
                  onEdit={(p) =>
                    setPlan({
                      planId: p.id,
                      type: p.type,
                      content: p.content,
                      customerIds: p.customerIds,
                      planDate: p.planDate,
                    })
                  }
                  onRemove={(p) => run(() => reviewApi.removePlan(p.id))}
                  onComplete={complete}
                  onReopen={() =>
                    run(async () => {
                      await reviewApi.reopen(review.id);
                      setPicked(review.ownerId);
                      refreshMenuCount(REVIEW_PATH);
                    }, '已重新打开')
                  }
                />
              </div>
              <WishModal
                review={review}
                draft={wish}
                onClose={closeDialogs}
                onDone={dialogDone}
              />
              <PlanModal
                review={review}
                draft={plan}
                onClose={closeDialogs}
                onDone={dialogDone}
              />
            </div>
          )}
          <InvalidModal item={itemOf('invalid')} {...dialogProps} />
          <TransferModal
            item={itemOf('transfer')}
            ownerId={review?.ownerId ?? 0}
            {...dialogProps}
          />
          <WrongModal
            item={itemOf('wrong')}
            onClose={closeDialogs}
            onDone={dialogDone}
          />
        </>
      )}
      {chats.node}
      <SettingDrawer
        open={setting}
        onClose={() => setSetting(false)}
        onSaved={() => {
          setSetting(false);
          loadDay();
        }}
      />
    </>
  );
};

export default DailyReviewPage;
