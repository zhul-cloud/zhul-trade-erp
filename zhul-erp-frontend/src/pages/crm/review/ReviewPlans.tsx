import { history } from '@umijs/max';
import { App, Button, Dropdown } from 'antd';
import { ChevronDown, ChevronUp, CircleCheck, Upload } from 'lucide-react';
import React, { useEffect, useRef, useState } from 'react';
import { ErrorState } from '@/components/EmptyState';
import { Pill } from '@/components/Pill';
import { readBizError } from '@/pages/crm/opportunity/service';
import { useAppTheme } from '@/theme/AppTheme';
import { TYPE_CHAT, TYPE_QUOTE, timeText } from './constants';
import { Dots, Row } from './parts';
import { type MyPlan, reviewApi } from './service';

/** 有几位客户时先选一位；只有一位直接打开 */
const CustomerAction: React.FC<{
  customers: MyPlan['customers'];
  icon?: React.ReactNode;
  onPick: (id: number, name: string) => void;
  children: React.ReactNode;
}> = ({ customers, icon, onPick, children }) =>
  customers.length === 1 ? (
    <Button
      icon={icon}
      onClick={() => onPick(customers[0].id, customers[0].name)}
    >
      {children}
    </Button>
  ) : (
    <Dropdown
      trigger={['click']}
      menu={{
        items: customers.map((c) => ({ key: String(c.id), label: c.name })),
        onClick: ({ key }) => {
          const c = customers.find((x) => String(x.id) === key);
          if (c) onPick(c.id, c.name);
        },
      }}
    >
      <Button icon={icon}>{children}</Button>
    </Dropdown>
  );

/** 今日待办里的「复盘安排」（原型 F10）：没有安排时不显示 */
export const ReviewPlans: React.FC<{
  reloadKey: unknown;
  canRecord: boolean;
  onRecord: (t: { customerId: number; customerName: string }) => void;
  onUploadChat: (customerId: number, name: string) => void;
}> = ({ reloadKey, canRecord, onRecord, onUploadChat }) => {
  const { palette } = useAppTheme();
  const { message } = App.useApp();
  const [plans, setPlans] = useState<MyPlan[]>([]);
  const [error, setError] = useState<string>();
  const [retry, setRetry] = useState(0);
  const [showDone, setShowDone] = useState(false);
  const [busy, setBusy] = useState(false);
  const seq = useRef(0);

  // reloadKey、retry 变化表示要重新取
  useEffect(() => {
    const n = ++seq.current;
    reviewApi
      .myPlans()
      .then((r) => {
        if (n !== seq.current) return;
        setPlans(r);
        setError(undefined);
      })
      .catch((e) => n === seq.current && setError(readBizError(e).message));
  }, [reloadKey, retry]);

  if (error)
    return (
      <div className="zhul-card" style={{ marginBottom: 16 }}>
        <ErrorState
          compact
          message={`复盘安排没能加载：${error}`}
          onRetry={() => setRetry((n) => n + 1)}
        />
      </div>
    );
  if (plans.length === 0) return null;

  const todo = plans.filter((p) => !p.done);
  const done = plans.filter((p) => p.done);
  const by = plans.find((p) => !p.joined)?.assignedByName;
  const finish = async (p: MyPlan) => {
    setBusy(true);
    try {
      await reviewApi.finish(p.id);
      message.success('已完成');
    } catch (e) {
      message.error(readBizError(e).message);
    } finally {
      setBusy(false);
      setRetry((n) => n + 1);
    }
  };
  const action = (p: MyPlan) => {
    if (p.canFinish)
      return (
        <Button disabled={busy} onClick={() => finish(p)}>
          做完了
        </Button>
      );
    if (p.customers.length === 0) return null;
    if (p.type === TYPE_QUOTE)
      return (
        <CustomerAction
          customers={p.customers}
          onPick={(id) => history.push(`/customer/list/${id}`)}
        >
          看客户
        </CustomerAction>
      );
    if (!canRecord) return null;
    return p.type === TYPE_CHAT ? (
      <CustomerAction
        customers={p.customers}
        icon={<Upload size={14} />}
        onPick={onUploadChat}
      >
        上传聊天
      </CustomerAction>
    ) : (
      <CustomerAction
        customers={p.customers}
        onPick={(customerId, customerName) =>
          onRecord({ customerId, customerName })
        }
      >
        记跟进
      </CustomerAction>
    );
  };
  const names = (p: MyPlan) => p.customers.map((c) => c.name).join('、');

  return (
    <section
      className="zhul-card"
      aria-label="复盘安排"
      style={{ padding: '16px 20px 8px', marginBottom: 16 }}
    >
      <div
        style={{
          display: 'flex',
          alignItems: 'baseline',
          gap: 10,
          marginBottom: 8,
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
          复盘安排
        </h2>
        <span style={{ fontSize: 13, color: palette.sub }}>
          {by && `${by} 安排，`}
          {todo.length > 0 ? `还有 ${todo.length} 件` : '都做完了'}
        </span>
      </div>
      {todo.map((p) => (
        <Row
          key={p.id}
          title={p.content}
          desc={
            <Dots
              parts={[names(p), p.joined ? '我来介入' : p.typeName, p.hint]}
            />
          }
        >
          {p.dayNo > 1 && <Pill tone="orange">第 {p.dayNo} 天</Pill>}
          {action(p)}
        </Row>
      ))}
      {done.length > 0 && (
        <div style={{ borderTop: `1px solid ${palette.hairline}` }}>
          <Button
            type="text"
            aria-expanded={showDone}
            style={{ margin: '4px 0', paddingInline: 0 }}
            onClick={() => setShowDone(!showDone)}
          >
            <CircleCheck size={16} style={{ color: palette.green }} />
            已完成 {done.length} 件
            {showDone ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
          </Button>
          {showDone &&
            done.map((p) => (
              <Row
                key={p.id}
                title={p.content}
                desc={
                  <Dots
                    parts={[
                      names(p),
                      p.basis || (p.doneAt && `${timeText(p.doneAt)} 完成`),
                    ]}
                  />
                }
              />
            ))}
        </div>
      )}
    </section>
  );
};
