import { history } from '@umijs/max';
import { Button, Dropdown } from 'antd';
import {
  Ban,
  ChevronDown,
  ChevronUp,
  CircleAlert,
  CircleCheck,
  CircleX,
  Ellipsis,
  EyeOff,
  LoaderCircle,
  MessageSquareX,
  RefreshCw,
  Upload,
  UserRound,
  UserRoundCheck,
} from 'lucide-react';
import React, { useState } from 'react';
import { Pill } from '@/components/Pill';
import { chatPath } from '@/pages/customer/chat/service';
import { useAppTheme } from '@/theme/AppTheme';
import { formatAmount } from '@/utils/format';
import {
  AI_FAILED,
  AI_RUNNING,
  CHAT_MISSING,
  CHAT_REVIEW,
  docPath,
  EVIDENCE_CHAT,
  EVIDENCE_DOC,
  FOLD,
  STEP_CHAT,
  STEP_COMMITMENT,
  STEP_DEAL,
  STEP_NEWCOMER,
  timeText,
  UNDONE_TEXT,
  URGENT,
} from './constants';
import {
  CustomerName,
  DocNo,
  Dots,
  EvidenceMark,
  Result,
  Row,
  Stat,
  StepHead,
  sourceText,
} from './parts';
import type {
  Commitment,
  DailyReview,
  MoneyGroup,
  ReviewDay,
  ReviewItem,
} from './service';

export interface StepActions {
  decide: (item: ReviewItem, decision: string) => void;
  undo: (item: ReviewItem) => void;
  judge: (item: ReviewItem, done: boolean) => void;
  plan: (item: ReviewItem) => void;
  invalid: (item: ReviewItem) => void;
  transfer: (item: ReviewItem) => void;
  wrong: (item: ReviewItem) => void;
  retryAi: () => void;
}

/** 每一步的锚点：「最该谈」的看依据跳到这里 */
export const stepAnchor = (step: number) => `review-step-${step}`;

const Section: React.FC<{
  first?: boolean;
  step: number;
  children: React.ReactNode;
}> = ({ first, step, children }) => {
  const { palette } = useAppTheme();
  return (
    <section
      id={stepAnchor(step)}
      style={{
        // 跳过来时不被顶栏挡住
        scrollMarginTop: 96,
        padding: '18px 20px',
        borderTop: first ? undefined : `1px solid ${palette.hairline}`,
      }}
    >
      {children}
    </section>
  );
};

/** 标题下面的内容，和标题文字左对齐 */
const Body: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <div style={{ marginTop: 10, paddingLeft: 40 }}>{children}</div>
);

/** 先显示 3 条，其余收起并写明数量 */
const Folded: React.FC<{
  items: ReviewItem[];
  unit: string;
  render: (i: ReviewItem) => React.ReactNode;
}> = ({ items, unit, render }) => {
  const { palette } = useAppTheme();
  const [all, setAll] = useState(false);
  const rest = items.length - FOLD;
  return (
    <>
      {(all ? items : items.slice(0, FOLD)).map(render)}
      {rest > 0 && (
        <div style={{ borderTop: `1px solid ${palette.hairline}` }}>
          <Button
            type="text"
            size="small"
            aria-expanded={all}
            style={{ marginTop: 10, paddingInline: 0 }}
            onClick={() => setAll(!all)}
          >
            {all ? '收起' : `还有 ${rest} ${unit}`}{' '}
            {all ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
          </Button>
        </div>
      )}
    </>
  );
};

const DECISION_TEXT: Record<string, (i: ReviewItem) => string> = {
  PLAN: () => '已加到明天',
  JOIN: (i) => `${i.decidedByName ?? '负责人'}介入`,
  SKIP: () => '暂不处理',
  INVALID: () => '已判无效',
  TRANSFER: (i) => i.decisionNote || '已换人跟',
  POSTPONE: () => '已顺延到明天',
  CANCEL: () => '已取消',
};
const LOCKED = ['INVALID', 'TRANSFER'];

/** 条目右侧：已处理的写结果，没处理的给「加到明天」和更多操作 */
const ItemActions: React.FC<{
  item: ReviewItem;
  editable: boolean;
  actions: StepActions;
}> = ({ item: i, editable, actions }) => {
  if (i.decision)
    return (
      <Result
        muted={i.decision === 'SKIP' || i.decision === 'CANCEL'}
        onUndo={
          editable && !LOCKED.includes(i.decision)
            ? () => actions.undo(i)
            : undefined
        }
      >
        {DECISION_TEXT[i.decision]?.(i) ?? '已处理'}
      </Result>
    );
  if (i.resolved) return <Result>已解决</Result>;
  if (!editable) return i.planned ? <Result>已在明日计划</Result> : null;
  const more = [
    { key: 'JOIN', label: '我来介入', icon: <UserRoundCheck size={16} /> },
    i.canTransfer && {
      key: 'TRANSFER',
      label: '换人跟',
      icon: <UserRound size={16} />,
    },
    { key: 'SKIP', label: '暂不处理', icon: <EyeOff size={16} /> },
    i.canInvalidate && { type: 'divider' as const },
    i.canInvalidate && {
      key: 'INVALID',
      label: '判无效',
      icon: <Ban size={16} />,
      danger: true,
    },
  ].filter((x) => !!x);
  return (
    <>
      {i.planned ? (
        <Result>已在明日计划</Result>
      ) : (
        <Button size="small" onClick={() => actions.plan(i)}>
          加到明天
        </Button>
      )}
      <Dropdown
        trigger={['click']}
        placement="bottomRight"
        menu={{
          items: more,
          onClick: ({ key }) => {
            if (key === 'TRANSFER') actions.transfer(i);
            else if (key === 'INVALID') actions.invalid(i);
            else actions.decide(i, key);
          },
        }}
      >
        <Button
          type="text"
          size="small"
          icon={<Ellipsis size={16} />}
          aria-label="更多操作"
        />
      </Dropdown>
    </>
  );
};

/** 凭据点开：聊天原文，或报价单、PI（到账没有详情页） */
const evidenceLink = (c: Commitment) => {
  if (!c.evidenceId) return undefined;
  if (c.evidenceType === EVIDENCE_CHAT && c.customerIds[0])
    return {
      text: '看聊天',
      path: chatPath(c.customerIds[0], c.evidenceId),
    };
  if (c.evidenceType !== EVIDENCE_DOC) return undefined;
  // 依据里带单号，按单号前缀认单据类型
  const type = /\bQT\d/.test(c.basis)
    ? 'QUOTATION'
    : /\bPI\d/.test(c.basis)
      ? 'PI'
      : '';
  const path = docPath(type, c.evidenceId);
  return path ? { text: '看单据', path } : undefined;
};

/** 打开了「今天重点」的一件承诺：谁定的、做没做、凭据（原型 S7、S8） */
const FocusCommitment: React.FC<{
  item: ReviewItem;
  c: Commitment;
  editable: boolean;
  actions: StepActions;
}> = ({ item: i, c, editable, actions }) => {
  const { palette } = useAppTheme();
  const pending = c.result === 'PENDING';
  const done = c.result === 'DONE';
  const link = evidenceLink(c);
  return (
    <Row
      title={c.content}
      tag={
        <>
          <Pill tone="gray">{sourceText(c.source)}</Pill>
          {c.dayNo > 1 && (
            <span style={{ fontSize: 12, color: palette.orange }}>
              第 {c.dayNo} 天
            </span>
          )}
        </>
      }
      desc={
        <Dots
          parts={[
            pending ? (
              '待确认'
            ) : done ? (
              '做了'
            ) : (
              <span key="r" style={{ color: palette.redInk }}>
                没做{c.skipText && `：${c.skipText}`}
              </span>
            ),
            c.judgedByUser && '负责人确认的',
            c.basis,
          ]}
        />
      }
    >
      <EvidenceMark type={done ? c.evidenceType : 0} oral={c.oral} />
      {link && (
        <Button
          type="text"
          size="small"
          onClick={() => history.push(link.path)}
        >
          {link.text}
        </Button>
      )}
      {i.decision ? (
        <ItemActions item={i} editable={editable} actions={actions} />
      ) : editable && pending ? (
        <>
          <Button size="small" onClick={() => actions.judge(i, true)}>
            做了
          </Button>
          <Button size="small" onClick={() => actions.judge(i, false)}>
            没做
          </Button>
        </>
      ) : (
        editable && (
          <>
            {!done && !c.daily && (
              <Button
                size="small"
                onClick={() => actions.decide(i, 'POSTPONE')}
              >
                顺延
              </Button>
            )}
            <Dropdown
              trigger={['click']}
              placement="bottomRight"
              menu={{
                items: [
                  done
                    ? { key: 'NO', label: '其实没做' }
                    : { key: 'YES', label: '其实做了' },
                  ...(!done && !c.daily
                    ? [{ key: 'CANCEL', label: '取消这件' }]
                    : []),
                ],
                onClick: ({ key }) =>
                  key === 'CANCEL'
                    ? actions.decide(i, 'CANCEL')
                    : actions.judge(i, key === 'YES'),
              }}
            >
              <Button
                type="text"
                size="small"
                icon={<Ellipsis size={16} />}
                aria-label="更多操作"
              />
            </Dropdown>
          </>
        )
      )}
    </Row>
  );
};

/** 检查承诺的一件 */
const CommitmentRow: React.FC<{
  item: ReviewItem;
  focus?: boolean;
  editable: boolean;
  actions: StepActions;
}> = ({ item: i, focus, editable, actions }) => {
  const { palette } = useAppTheme();
  const c = i.evidence.commitment;
  if (!c) return null;
  if (focus)
    return (
      <FocusCommitment item={i} c={c} editable={editable} actions={actions} />
    );
  const pending = c.result === 'PENDING';
  const done = c.result === 'DONE';
  const undone = c.basis || UNDONE_TEXT[c.type];
  return (
    <Row
      title={c.content}
      tag={
        c.dayNo > 1 && (
          <span style={{ fontSize: 12, color: palette.orange }}>
            第 {c.dayNo} 天
          </span>
        )
      }
      desc={
        pending ? (
          c.basis ? (
            `${c.basis}，请确认`
          ) : (
            '系统判断不了，请确认'
          )
        ) : done ? (
          c.basis || '负责人确认做了'
        ) : (
          <span style={{ color: palette.redInk }}>
            {c.judgedByUser ? '负责人确认没做' : undone}
          </span>
        )
      }
    >
      {i.decision ? (
        <ItemActions item={i} editable={editable} actions={actions} />
      ) : done ? (
        <>
          <Result>做了</Result>
          {editable && (
            <Button
              type="text"
              size="small"
              onClick={() => actions.judge(i, false)}
            >
              其实没做
            </Button>
          )}
        </>
      ) : !editable ? (
        <span style={{ fontSize: 13, color: palette.sub }}>
          {pending ? '待确认' : '没做'}
        </span>
      ) : pending ? (
        <>
          <Button size="small" onClick={() => actions.judge(i, true)}>
            做了
          </Button>
          <Button size="small" onClick={() => actions.judge(i, false)}>
            没做
          </Button>
        </>
      ) : (
        <>
          <Button size="small" onClick={() => actions.decide(i, 'POSTPONE')}>
            顺延
          </Button>
          <Button size="small" onClick={() => actions.decide(i, 'CANCEL')}>
            取消
          </Button>
          <Button
            type="text"
            size="small"
            onClick={() => actions.judge(i, true)}
          >
            其实做了
          </Button>
        </>
      )}
    </Row>
  );
};

/** 推进大单、跟进新客的一位客户 */
const CustomerRow: React.FC<{
  item: ReviewItem;
  review: DailyReview;
  actions: StepActions;
}> = ({ item: i, review, actions }) => {
  const { palette } = useAppTheme();
  const e = i.evidence;
  const docs = e.docs ?? [];
  const last = e.lastFollowup;
  return (
    <Row
      title={
        <CustomerName
          id={i.customerId}
          name={review.customers[i.customerId]?.name ?? '客户'}
        />
      }
      tag={
        <>
          {e.stageCode && (
            <Pill tone="gray">
              {e.stageCode} {e.stageName}
            </Pill>
          )}
          {docs.map((d) => (
            <DocNo key={`${d.type}${d.id}`} type={d.type} id={d.id} no={d.no} />
          ))}
        </>
      }
      desc={
        <Dots
          parts={[
            <span
              key="why"
              style={{
                color:
                  i.resolved || i.decision
                    ? palette.sub
                    : URGENT.includes(i.reason)
                      ? palette.redInk
                      : palette.orange,
              }}
            >
              {e.text}
            </span>,
            e.blocker && `卡点：${e.blocker}`,
            e.lateDays && `晚登记 ${e.lateDays} 天`,
            last
              ? `上次跟进 ${timeText(last.at).slice(0, 5)}${last.text ? `，${last.text}` : ''}`
              : i.step === STEP_DEAL && '发出后没有跟进记录',
          ]}
        />
      }
      amount={i.currencyCode && formatAmount(i.amount, i.currencyCode)}
    >
      <ItemActions item={i} editable={review.editable} actions={actions} />
    </Row>
  );
};

/** 一位客户的聊天点评：4 项结果、原文、建议 */
const ChatRow: React.FC<{
  item: ReviewItem;
  review: DailyReview;
  actions: StepActions;
}> = ({ item: i, review, actions }) => {
  const { palette } = useAppTheme();
  const chat = i.evidence.chat;
  if (!chat) return null;
  const quotes = new Map(
    // 按聊天先后排，读起来连贯；同一句只显示一次
    chat.checks
      .flatMap((c) => c.quotes)
      .sort((a, b) => a.at.localeCompare(b.at))
      .map((q) => [`${q.at}${q.text}`, q]),
  );
  const cell = { color: palette.mute, flex: 'none', width: 40 } as const;
  return (
    <div
      style={{
        padding: '12px 0',
        borderTop: `1px solid ${palette.hairline}`,
      }}
    >
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: 8,
        }}
      >
        <span style={{ flex: '1 1 200px', minWidth: 0 }}>
          <CustomerName
            id={i.customerId}
            name={review.customers[i.customerId]?.name ?? '客户'}
          />
        </span>
        {i.decision ? (
          <Result
            muted={i.decision === 'WRONG'}
            onUndo={review.editable ? () => actions.undo(i) : undefined}
          >
            {i.decision === 'RIGHT' ? '负责人认可' : '负责人认为不对'}
          </Result>
        ) : (
          review.editable && (
            <>
              <span style={{ fontSize: 12, color: palette.mute }}>
                AI 判断得对吗
              </span>
              <Button size="small" onClick={() => actions.decide(i, 'RIGHT')}>
                对
              </Button>
              <Button size="small" onClick={() => actions.wrong(i)}>
                不对
              </Button>
            </>
          )
        )}
      </div>
      {i.decision === 'WRONG' && i.decisionNote && (
        <div style={{ marginTop: 4, fontSize: 13, color: palette.ink }}>
          说明：{i.decisionNote}
        </div>
      )}
      <div
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          gap: '4px 20px',
          margin: '10px 0',
        }}
      >
        {chat.checks.map((c) => (
          <span
            key={c.key}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 6,
              fontSize: 13,
              fontWeight: c.result === 'NO' ? 600 : 400,
              color: palette.ink,
            }}
          >
            {c.result === 'YES' ? (
              <CircleCheck
                size={16}
                aria-label="做到"
                style={{ color: palette.green }}
              />
            ) : (
              <CircleX
                size={16}
                aria-label="没做到"
                style={{ color: palette.red }}
              />
            )}
            {c.name}
          </span>
        ))}
      </div>
      <div
        style={{
          display: 'grid',
          gap: 8,
          padding: '12px 14px',
          borderRadius: 8,
          background: palette.inset,
          fontSize: 13,
        }}
      >
        {[...quotes].map(([key, q]) => (
          <div key={key} style={{ display: 'flex', gap: 8 }}>
            <span style={cell}>{q.mine ? '我们' : '客户'}</span>
            <span
              style={{
                flex: 1,
                minWidth: 0,
                color: palette.ink,
                overflowWrap: 'anywhere',
              }}
            >
              {q.text}
            </span>
            <span className="num" style={{ fontSize: 12, color: palette.mute }}>
              {q.at.slice(5)}
            </span>
          </div>
        ))}
        {(chat.advice || chat.reply) && (
          <div
            style={{
              display: 'flex',
              gap: 8,
              paddingTop: 8,
              borderTop: `1px solid ${palette.hairline}`,
            }}
          >
            <b style={{ ...cell, color: palette.ink }}>建议</b>
            <span
              style={{
                flex: 1,
                minWidth: 0,
                color: palette.ink,
                overflowWrap: 'anywhere',
              }}
            >
              {chat.advice}
              {chat.reply && <div style={{ marginTop: 4 }}>{chat.reply}</div>}
            </span>
          </div>
        )}
      </div>
      {chat.objection && (
        <div
          style={{
            display: 'flex',
            gap: 8,
            marginTop: 10,
            fontSize: 13,
            color: palette.ink,
          }}
        >
          <MessageSquareX
            size={16}
            style={{ flex: 'none', marginTop: 2, color: palette.orange }}
          />
          <span style={{ minWidth: 0, overflowWrap: 'anywhere' }}>
            {review.ownerName}说得不对：{chat.objection}
          </span>
        </div>
      )}
    </div>
  );
};

/** 按原币种的金额，有外币时下一行写本位币合计 */
const Money: React.FC<{ group: MoneyGroup }> = ({ group: g }) => {
  if (g.count === 0) return '—';
  return (
    <>
      {g.amounts.map((a) => formatAmount(a.amount, a.currencyCode)).join(' · ')}
      {g.amounts.some((a) => a.currencyCode !== 'CNY') && (
        <div>约 {formatAmount(g.amountCny)}</div>
      )}
    </>
  );
};

const Docs: React.FC<{ group: MoneyGroup }> = ({ group }) => (
  <div style={{ display: 'flex', flexWrap: 'wrap', columnGap: 10 }}>
    {group.docs.map((d) => (
      <DocNo key={d.id} type={d.type} id={d.id} no={d.no} />
    ))}
  </div>
);

/** 五步（原型 F1）：每步先一句结论，再列要处理的条目 */
export const Steps: React.FC<{
  review: DailyReview;
  day: ReviewDay;
  actions: StepActions;
  /** 业务员看自己的：缺聊天可以直接上传 */
  onUploadChat?: (customerId: number, name: string) => void;
}> = ({ review: r, day, actions, onUploadChat }) => {
  const { palette } = useAppTheme();
  const of = (step: number) => r.items.filter((i) => i.step === step);
  const left = (list: ReviewItem[]) => list.filter((i) => i.need).length;

  const commitments = of(STEP_COMMITMENT);
  const byResult = (x: string) =>
    commitments.filter((i) => i.evidence.commitment?.result === x).length;
  const [done, undone, pending] = ['DONE', 'UNDONE', 'PENDING'].map(byResult);
  const unit = r.focus ? '位' : '件';
  const commitmentText =
    commitments.length === 0
      ? '没有要检查的'
      : done === commitments.length
        ? `${done} ${unit}都做了`
        : [
            `${commitments.length} ${unit}`,
            done > 0 && `做了 ${done} ${unit}`,
            undone > 0 && `${undone} ${unit}没做`,
            pending > 0 && `${pending} ${unit}待确认`,
          ]
            .filter(Boolean)
            .join('，');

  const { orders, receipts, pis } = r.stats.results;
  const resultText =
    orders.count > 0
      ? `新签 ${orders.count} 单`
      : receipts.count + pis.count > 0
        ? '没有新订单'
        : '今天没有新订单、到账和 PI';

  const deals = of(STEP_DEAL);
  const { deals: dealStats, newcomers: n } = r.stats;
  const stepText = (list: ReviewItem[], normal: string, todo: string) => {
    if (list.length === 0) return normal;
    const rest = left(list);
    return rest === 0 ? `${list.length} 位都处理了` : `${rest} 位客户${todo}`;
  };

  const news = of(STEP_NEWCOMER);
  const matured = n.valid + n.invalid + n.undecided;

  const chats = of(STEP_CHAT).filter((i) => i.reason === CHAT_REVIEW);
  const missing = of(STEP_CHAT).find((i) => i.reason === CHAT_MISSING);
  const missingIds = missing?.evidence.customerIds ?? [];
  const bad = chats.filter((i) =>
    i.evidence.chat?.checks.some((c) => c.result === 'NO'),
  ).length;
  const running = r.aiStatus === AI_RUNNING;
  /** 业务员看自己的、点评只给负责人 */
  const toHost = !!r.chatsToHost;
  const failed =
    r.aiStatus === AI_FAILED && r.stats.chats.customerIds.length > 0;
  const missingNow = missing && !missing.resolved ? missingIds.length : 0;
  const chatText = running
    ? r.stats.chats.customerIds.length > 0
      ? `正在检查 ${r.stats.chats.customerIds.length} 位客户的聊天`
      : '正在写结论'
    : failed
      ? 'AI 检查没有完成'
      : [
          bad > 0 && `${bad} 位聊得有问题`,
          chats.length > bad && `${chats.length - bad} 位聊得好`,
          missingNow > 0 && `${missingNow} 位缺聊天`,
        ]
          .filter(Boolean)
          .join('，') ||
        (r.stats.chats.customerIds.length > 0
          ? '新聊天里没有可点评的内容'
          : '没有新的聊天');

  return (
    <div className="zhul-card" style={{ overflow: 'hidden' }}>
      <Section first step={1}>
        <StepHead
          no={1}
          title="检查承诺"
          ok={left(commitments) === 0 && !(r.focus && undone > 0)}
          text={commitmentText}
        />
        {commitments.length > 0 && (
          <Body>
            <Folded
              items={commitments}
              unit={unit}
              render={(i) => (
                <CommitmentRow
                  key={i.id}
                  item={i}
                  focus={r.focus}
                  editable={r.editable}
                  actions={actions}
                />
              )}
            />
          </Body>
        )}
      </Section>

      <Section step={2}>
        <StepHead
          no={2}
          title="查看成果"
          ok={orders.count > 0}
          text={resultText}
        />
        <Body>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12 }}>
            {(
              [
                ['新订单', orders],
                ['到账', receipts],
                ['新 PI', pis],
              ] as const
            ).map(([label, g]) => (
              <Stat key={label} label={label} value={g.count}>
                <Money group={g} />
                <Docs group={g} />
              </Stat>
            ))}
          </div>
        </Body>
      </Section>

      <Section step={3}>
        <StepHead
          no={3}
          title="推进大单"
          ok={left(deals) === 0}
          text={stepText(
            deals,
            dealStats.pis + dealStats.quotes > 0
              ? `正常，${[
                  dealStats.pis > 0 && `${dealStats.pis} 张 PI`,
                  dealStats.quotes > 0 && `${dealStats.quotes} 张报价`,
                ]
                  .filter(Boolean)
                  .join('、')}都在跟进`
              : '没有在推进的 PI 和大额报价',
            '要推进',
          )}
          note={`报价 ${formatAmount(day.quoteThreshold, 'USD')} 以上，PI 不限金额`}
        />
        {deals.length > 0 && (
          <Body>
            <Folded
              items={deals}
              unit="位"
              render={(i) => (
                <CustomerRow key={i.id} item={i} review={r} actions={actions} />
              )}
            />
          </Body>
        )}
      </Section>

      <Section step={4}>
        <StepHead
          no={4}
          title="跟进新客"
          ok={left(news) === 0}
          text={stepText(news, '正常', '要处理')}
        />
        <Body>
          <div
            style={{
              display: 'flex',
              flexWrap: 'wrap',
              gap: 12,
              marginBottom: news.length > 0 ? 10 : 0,
            }}
          >
            <Stat label="新商机 · 待判断" value={n.registered}>
              {n.registered > 0
                ? `已处理 ${n.handled} · 转询盘 ${n.inquired} · 已报价 ${n.quoted}`
                : '—'}
            </Stat>
            <Stat label={`满 ${day.observeDays} 天的商机`} value={matured}>
              {matured > 0
                ? `有效 ${n.valid} · 无效 ${n.invalid} · 待定 ${n.undecided}`
                : '—'}
            </Stat>
            <Stat label="新询盘" value={n.inquiries}>
              {n.inquiries > 0
                ? `待报价 ${n.waitingSales} · 等回价 ${n.waitingPurchase} · 已报价 ${n.inquiriesQuoted}`
                : '—'}
            </Stat>
          </div>
          <Folded
            items={news}
            unit="位"
            render={(i) => (
              <CustomerRow key={i.id} item={i} review={r} actions={actions} />
            )}
          />
        </Body>
      </Section>

      <Section step={5}>
        <StepHead
          no={5}
          title="点评聊天"
          ok={!toHost && !running && !failed && bad === 0 && missingNow === 0}
          text={
            toHost
              ? ['由负责人查看', missingNow > 0 && `${missingNow} 位缺聊天`]
                  .filter(Boolean)
                  .join('，')
              : chatText
          }
          note={toHost ? undefined : 'AI 判断，仅供参考'}
        />
        {(running || failed || chats.length > 0 || missing) && (
          <Body>
            {running && (
              <div
                role="status"
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 8,
                  paddingBottom: 8,
                  fontSize: 13,
                  color: palette.sub,
                }}
              >
                <LoaderCircle size={14} className="zhul-spin" />
                好了会自动显示，可以先看前面几步
              </div>
            )}
            {failed && (
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 8,
                  paddingBottom: 12,
                  fontSize: 13,
                  color: palette.sub,
                }}
              >
                <CircleAlert size={16} style={{ color: palette.orange }} />
                <span style={{ flex: 1 }}>前四步不受影响</span>
                {r.editable && (
                  <Button
                    size="small"
                    icon={<RefreshCw size={14} />}
                    onClick={actions.retryAi}
                  >
                    重试
                  </Button>
                )}
              </div>
            )}
            {chats.map((i) => (
              <ChatRow key={i.id} item={i} review={r} actions={actions} />
            ))}
            {chats.length > 0 && (
              <div
                style={{
                  paddingBottom: 12,
                  fontSize: 12,
                  color: palette.mute,
                }}
              >
                聊天由业务员上传，可能不完整
              </div>
            )}
            {missing && (
              <Row
                title={`缺聊天 ${missingIds.length} 位`}
                desc={
                  <Dots
                    parts={[
                      missingIds
                        .map((id) => r.customers[id]?.name ?? '客户')
                        .join('、'),
                      '没有聊天，无法判断',
                    ]}
                  />
                }
              >
                {onUploadChat && !r.editable && !missing.resolved ? (
                  <Dropdown
                    trigger={['click']}
                    menu={{
                      items: missingIds.map((id) => ({
                        key: String(id),
                        label: r.customers[id]?.name ?? '客户',
                      })),
                      onClick: ({ key }) =>
                        onUploadChat(
                          Number(key),
                          r.customers[key]?.name ?? '客户',
                        ),
                    }}
                  >
                    <Button size="small" icon={<Upload size={14} />}>
                      上传聊天
                    </Button>
                  </Dropdown>
                ) : (
                  <ItemActions
                    item={missing}
                    editable={r.editable}
                    actions={actions}
                  />
                )}
              </Row>
            )}
          </Body>
        )}
      </Section>
    </div>
  );
};
