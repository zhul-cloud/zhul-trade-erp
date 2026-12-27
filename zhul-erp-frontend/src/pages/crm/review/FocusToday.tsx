import { App, Button, Dropdown } from 'antd';
import {
  CalendarClock,
  Check,
  CircleAlert,
  CircleCheck,
  Coffee,
  LoaderCircle,
  MessageSquareText,
  Phone,
  RefreshCw,
  Sparkles,
  Upload,
} from 'lucide-react';
import React, { useState } from 'react';
import { ErrorState } from '@/components/EmptyState';
import { readBizError } from '@/pages/crm/opportunity/service';
import { COACH, chatApi } from '@/pages/customer/chat/service';
import { EnglishModal } from '@/pages/sales/followup/EnglishMessage';
import type { RecordTarget } from '@/pages/sales/followup/RecordFollowupModal';
import { useAppTheme } from '@/theme/AppTheme';
import { formatAmount } from '@/utils/format';
import { SOURCE_SYSTEM } from './constants';
import { PhoneModal, SkipModal } from './focusDialogs';
import { CustomerName, DocNo, Dots, EvidenceMark, sourceText } from './parts';
import { type MyPlan, reviewApi } from './service';

const isSkipped = (p: MyPlan) => !p.done && !!p.focus?.skipReason;
/** 今天重点里还没做、也没选不联系的 */
export const focusLeft = (plans: MyPlan[]) =>
  plans.filter((p) => !p.done && !isSkipped(p));

/** 一行左边的圆形标记：序号，或做完、不联系的图标 */
const Mark: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { palette } = useAppTheme();
  return (
    <span
      className="num"
      style={{
        flex: 'none',
        width: 26,
        height: 26,
        borderRadius: '50%',
        display: 'grid',
        placeItems: 'center',
        fontSize: 13,
        fontWeight: 600,
        color: palette.sub,
        background: palette.neutralSoft,
      }}
    >
      {children}
    </span>
  );
};

/** 聊天保存后的状态：正在写、待确认、没完成；都确认了就不显示 */
const CoachLine: React.FC<{
  coach: NonNullable<NonNullable<MyPlan['focus']>['coach']>;
  onOpen: (uploadId: number) => void;
  onChanged: () => void;
}> = ({ coach: c, onOpen, onChanged }) => {
  const { palette } = useAppTheme();
  const { message } = App.useApp();
  const [busy, setBusy] = useState(false);
  if (c.confirmed) return null;
  const retry = async () => {
    setBusy(true);
    try {
      await chatApi.retryCoach(c.uploadId);
      onChanged();
    } catch (e) {
      message.error(readBizError(e).message);
    } finally {
      setBusy(false);
    }
  };
  const [icon, text] =
    c.status === COACH.RUNNING
      ? [
          <LoaderCircle key="i" size={16} className="zhul-spin" />,
          '聊天已保存，正在写点评和回复',
        ]
      : c.status === COACH.DONE
        ? [
            <MessageSquareText
              key="i"
              size={16}
              style={{ color: palette.green }}
            />,
            '点评好了，待确认',
          ]
        : [
            <CircleAlert key="i" size={16} style={{ color: palette.orange }} />,
            '聊天已保存，点评没有完成',
          ];
  return (
    <div
      role="status"
      style={{
        display: 'flex',
        alignItems: 'center',
        flexWrap: 'wrap',
        gap: 8,
        marginTop: 8,
        padding: '8px 12px',
        borderRadius: 8,
        background: palette.inset,
        fontSize: 13,
        color: palette.sub,
      }}
    >
      {icon}
      <span style={{ flex: '1 1 200px' }}>{text}</span>
      {c.status === COACH.DONE && (
        <Button size="small" type="primary" onClick={() => onOpen(c.uploadId)}>
          看结果
        </Button>
      )}
      {c.status === COACH.FAILED && (
        <>
          <Button size="small" onClick={() => onOpen(c.uploadId)}>
            自己填
          </Button>
          <Button
            size="small"
            icon={<RefreshCw size={14} />}
            loading={busy}
            onClick={retry}
          >
            重试
          </Button>
        </>
      )}
    </div>
  );
};

/** 今天重点（原型 S1、S5）：最多 3 位，上传聊天、写英文、电话沟通，或选今天不联系 */
export const FocusToday: React.FC<{
  plans: MyPlan[];
  error?: string;
  /** 其他到期的客户数 */
  others: number;
  canRecord: boolean;
  onReload: () => void;
  onRecord: (t: RecordTarget) => void;
  onUploadChat: (customerId: number, name: string) => void;
  onOpenCoach: (uploadId: number) => void;
}> = ({
  plans,
  error,
  others,
  canRecord,
  onReload,
  onRecord,
  onUploadChat,
  onOpenCoach,
}) => {
  const { palette } = useAppTheme();
  const { message } = App.useApp();
  const [phone, setPhone] = useState<{ id: number; name: string }>();
  const [english, setEnglish] = useState<{ id: number; name: string }>();
  const [skip, setSkip] = useState<MyPlan>();
  const [busy, setBusy] = useState(false);

  if (error)
    return (
      <div className="zhul-card" style={{ marginBottom: 16 }}>
        <ErrorState
          compact
          message={`今天重点没能加载：${error}`}
          onRetry={onReload}
        />
      </div>
    );

  const brief = (icon: React.ReactNode, title: string, desc?: string) => (
    <section
      className="zhul-card"
      aria-label="今天重点"
      style={{
        display: 'flex',
        alignItems: 'center',
        gap: 12,
        padding: '16px 20px',
        marginBottom: 16,
      }}
    >
      {icon}
      <div>
        <h2
          style={{
            margin: 0,
            fontSize: 14,
            fontWeight: 600,
            color: palette.ink,
          }}
        >
          {title}
        </h2>
        {desc && (
          <div style={{ marginTop: 2, fontSize: 13, color: palette.sub }}>
            {desc}
          </div>
        )}
      </div>
    </section>
  );
  if (plans.length === 0)
    return brief(
      <Coffee size={18} style={{ color: palette.sub }} />,
      '今天没有重点客户',
      others > 0 ? `可以处理其他到期的 ${others} 位` : undefined,
    );
  const done = plans.filter((p) => p.done);
  const waiting = done.some((p) => p.focus?.coach && !p.focus.coach.confirmed);
  if (done.length === plans.length && !waiting)
    return brief(
      <CircleCheck size={18} style={{ color: palette.green }} />,
      '今天的重点都做完了',
      `${plans.length} 位都有记录可查`,
    );

  const finish = async (p: MyPlan) => {
    setBusy(true);
    try {
      await reviewApi.finish(p.id);
      message.success('已完成');
    } catch (e) {
      message.error(readBizError(e).message);
    } finally {
      setBusy(false);
      onReload();
    }
  };
  const left = focusLeft(plans);
  const rows = [...left, ...plans.filter(isSkipped), ...done];

  /** 有几位客户时先选一位 */
  const pick = (
    p: MyPlan,
    fn: (c: { id: number; name: string }) => void,
    props: { icon: React.ReactNode; label: string; primary?: boolean },
  ) => {
    const button = (
      <Button
        // lint-ui-ignore choice-primary: 只有第一位的「上传聊天」是主操作，不是选中态
        type={props.primary ? 'primary' : 'default'}
        icon={props.icon}
        onClick={
          p.customers.length === 1 ? () => fn(p.customers[0]) : undefined
        }
      >
        {props.label}
      </Button>
    );
    return p.customers.length === 1 ? (
      button
    ) : (
      <Dropdown
        trigger={['click']}
        menu={{
          items: p.customers.map((c) => ({ key: String(c.id), label: c.name })),
          onClick: ({ key }) => {
            const c = p.customers.find((x) => String(x.id) === key);
            if (c) fn(c);
          },
        }}
      >
        {button}
      </Dropdown>
    );
  };

  const names = (p: MyPlan) =>
    p.customers.length === 0
      ? p.content
      : p.customers.map((c, i) => (
          <React.Fragment key={c.id}>
            {i > 0 && '、'}
            <CustomerName id={c.id} name={c.name} />
          </React.Fragment>
        ));
  const by = (p: MyPlan) =>
    p.joined ? '我来介入' : sourceText(p.focus?.source, p.assignedByName);

  const row = (p: MyPlan, i: number) => {
    const f = p.focus;
    const skipped = isSkipped(p);
    const open = !p.done && !skipped;
    const coach = f?.coach;
    return (
      <div
        key={p.id}
        style={{
          display: 'flex',
          gap: 14,
          padding: '16px 0',
          borderTop: i > 0 ? `1px solid ${palette.hairline}` : undefined,
        }}
      >
        <Mark>
          {p.done ? (
            <Check
              size={14}
              aria-label="做了"
              style={{ color: palette.green }}
            />
          ) : skipped ? (
            <CalendarClock size={14} aria-label="今天不联系" />
          ) : (
            i + 1
          )}
        </Mark>
        <div style={{ flex: 1, minWidth: 0 }}>
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              flexWrap: 'wrap',
              gap: '4px 12px',
              minHeight: 26,
            }}
          >
            <span
              style={{
                fontSize: open ? 16 : 14,
                fontWeight: 600,
                color: palette.ink,
                overflowWrap: 'anywhere',
              }}
            >
              {names(p)}
            </span>
            {open && f?.doc && (
              <>
                <DocNo type={f.doc.type} id={f.doc.id} no={f.doc.no} />
                {f.doc.amount != null && f.doc.currencyCode && (
                  <span
                    className="num"
                    style={{ fontWeight: 600, color: palette.ink }}
                  >
                    {formatAmount(f.doc.amount, f.doc.currencyCode)}
                  </span>
                )}
              </>
            )}
            {!open && (
              <span style={{ fontSize: 13, color: palette.sub }}>
                {p.done ? p.basis : `今天不联系：${f?.skipText ?? ''}`}
              </span>
            )}
            <span
              style={{
                marginLeft: 'auto',
                display: 'inline-flex',
                alignItems: 'center',
                gap: 8,
                fontSize: 13,
                color: palette.sub,
              }}
            >
              {open && (
                <Dots parts={[by(p), p.dayNo > 1 && `第 ${p.dayNo} 天`]} />
              )}
              {p.done && <EvidenceMark type={f?.evidenceType} />}
              {skipped && (
                <Button type="text" size="small" onClick={() => setSkip(p)}>
                  改
                </Button>
              )}
            </span>
          </div>
          {open && (
            <div style={{ marginTop: 2, fontSize: 13, color: palette.sub }}>
              <Dots
                parts={[
                  f?.reason && (
                    <span
                      key="r"
                      style={{
                        color: f.overdue ? palette.redInk : palette.orange,
                      }}
                    >
                      {f.reason}
                    </span>
                  ),
                  p.customers.length > 0 &&
                    f?.source !== SOURCE_SYSTEM &&
                    p.content,
                  f?.lastNext
                    ? `上次定的：${f.lastNext}`
                    : f?.blockerName && `卡点：${f.blockerName}`,
                  p.hint,
                ]}
              />
            </div>
          )}
          {open && f?.oldChatDay && (
            <div style={{ marginTop: 4, fontSize: 13, color: palette.orange }}>
              上传的聊天里，我们最近一条是 {f.oldChatDay.slice(5)}{' '}
              发的。今天还没联系，不算做了
            </div>
          )}
          {open && f?.oral && !f.oldChatDay && (
            <div style={{ marginTop: 4, fontSize: 13, color: palette.orange }}>
              只有口头记录，补上聊天或客户原话才算做了
            </div>
          )}
          {open && f?.how && (
            <div
              style={{
                display: 'flex',
                gap: 14,
                marginTop: 8,
                padding: '8px 12px',
                borderRadius: 8,
                background: palette.inset,
                fontSize: 13,
              }}
            >
              <b style={{ flex: 'none', color: palette.ink }}>怎么聊</b>
              <span style={{ color: palette.ink, overflowWrap: 'anywhere' }}>
                {f.how}
              </span>
            </div>
          )}
          {!skipped && coach && (
            <CoachLine
              coach={coach}
              onOpen={onOpenCoach}
              onChanged={onReload}
            />
          )}
          {open && (
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                flexWrap: 'wrap',
                gap: 8,
                marginTop: 10,
              }}
            >
              {p.canFinish && (
                <Button disabled={busy} onClick={() => finish(p)}>
                  做完了
                </Button>
              )}
              {canRecord && p.customers.length > 0 && (
                <>
                  {pick(p, (c) => onUploadChat(c.id, c.name), {
                    icon: <Upload size={16} />,
                    label: f?.oldChatDay ? '再传聊天' : '上传聊天',
                    primary: i === 0,
                  })}
                  {pick(p, setEnglish, {
                    icon: <Sparkles size={16} />,
                    label: '写一条英文消息',
                  })}
                  {pick(p, setPhone, {
                    icon: <Phone size={16} />,
                    label: '电话沟通',
                  })}
                </>
              )}
              <Button
                type="text"
                style={{ marginLeft: 'auto', color: palette.sub }}
                onClick={() => setSkip(p)}
              >
                {p.customers.length > 0 ? '今天不联系' : '今天不做'}
              </Button>
            </div>
          )}
        </div>
      </div>
    );
  };

  return (
    <section
      className="zhul-card"
      aria-label="今天重点"
      style={{ padding: '16px 20px 0', marginBottom: 16 }}
    >
      <div style={{ display: 'flex', alignItems: 'baseline', gap: 12 }}>
        <h2
          style={{
            margin: 0,
            fontSize: 16,
            fontWeight: 600,
            color: palette.ink,
          }}
        >
          今天重点
        </h2>
        <span style={{ fontSize: 13, color: palette.sub }}>
          {plans.length} 位，做了 {done.length} 位
        </span>
      </div>
      {rows.map(row)}
      <PhoneModal
        customer={phone}
        onClose={() => setPhone(undefined)}
        onDone={() => {
          setPhone(undefined);
          onReload();
        }}
        onFull={(t) => {
          setPhone(undefined);
          onRecord(t);
        }}
      />
      <EnglishModal customer={english} onClose={() => setEnglish(undefined)} />
      <SkipModal
        plan={skip}
        onClose={() => setSkip(undefined)}
        onDone={() => {
          setSkip(undefined);
          onReload();
        }}
      />
    </section>
  );
};
