import { Button } from 'antd';
import { Pencil, Plus, RotateCcw, X } from 'lucide-react';
import React from 'react';
import { useAppTheme } from '@/theme/AppTheme';
import { dayText, PLAN_MAX, STATUS_DONE, timeText } from './constants';
import type { WishDraft } from './dialogs';
import type { DailyReview, ReviewPlan } from './service';

/** 右侧固定的明日计划（原型 F1、F4、F5） */
export const PlanPanel: React.FC<{
  review: DailyReview;
  /** 还没处理、也不在计划里的条数 */
  left: number;
  /** 还有别人没完成 */
  hasNext: boolean;
  busy: boolean;
  onAdd: () => void;
  onEdit: (p: ReviewPlan) => void;
  onRemove: (p: ReviewPlan) => void;
  onComplete: (next: boolean) => void;
  onReopen: () => void;
}> = ({
  review: r,
  left,
  hasNext,
  busy,
  onAdd,
  onEdit,
  onRemove,
  onComplete,
  onReopen,
}) => {
  const { palette } = useAppTheme();
  const names = (ids: number[]) =>
    ids.map((id) => r.customers[id]?.name ?? '客户').join('、');
  const small = { fontSize: 12, color: palette.mute } as const;
  return (
    <aside
      className="zhul-card"
      aria-label="明日计划"
      style={{ display: 'grid', gap: 12, padding: 18 }}
    >
      <div style={{ display: 'flex', alignItems: 'baseline', gap: 10 }}>
        <h2
          style={{
            margin: 0,
            fontSize: 16,
            fontWeight: 600,
            color: palette.ink,
          }}
        >
          明日计划
        </h2>
        {!r.plansHidden && (
          <>
            <span style={{ flex: 1, fontSize: 13, color: palette.sub }}>
              {dayText(r.plans[0]?.planDate ?? r.defaultPlanDate)}
            </span>
            <span className="num" style={small}>
              {r.plans.length} / {PLAN_MAX}
            </span>
          </>
        )}
      </div>
      {r.plansHidden && (
        <div style={{ fontSize: 13, color: palette.sub }}>
          负责人完成复盘后显示
        </div>
      )}
      {!r.plansHidden && r.plans.length === 0 && (
        <div style={{ fontSize: 13, color: palette.sub }}>
          {r.editable
            ? '没有要安排的，可以直接完成，也可以自己加。'
            : '没有安排'}
        </div>
      )}
      {r.plans.map((p) => (
        <div
          key={p.id}
          style={{
            padding: '10px 12px',
            borderRadius: 8,
            background: palette.inset,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <span style={{ ...small, color: palette.sub }}>{p.typeName}</span>
            {p.dayNo > 1 && (
              <b style={{ fontSize: 12, color: palette.orange }}>
                第 {p.dayNo} 天
              </b>
            )}
            {p.draft && <span style={small}>草稿</span>}
            {p.planDate !== r.plans[0].planDate && (
              <span style={small}>{dayText(p.planDate)}</span>
            )}
            <span style={{ flex: 1 }} />
            {r.editable && (
              <>
                <Button
                  type="text"
                  size="small"
                  icon={<Pencil size={14} />}
                  aria-label={`修改：${p.content}`}
                  onClick={() => onEdit(p)}
                />
                <Button
                  type="text"
                  size="small"
                  icon={<X size={14} />}
                  aria-label={`删除：${p.content}`}
                  disabled={busy}
                  onClick={() => onRemove(p)}
                />
              </>
            )}
          </div>
          <div style={{ color: palette.ink, overflowWrap: 'anywhere' }}>
            {p.content}
          </div>
          {p.customerIds.length > 0 && (
            <div style={{ ...small, marginTop: 2, overflowWrap: 'anywhere' }}>
              {names(p.customerIds)}
            </div>
          )}
        </div>
      ))}
      {r.editable && (
        <>
          <Button icon={<Plus size={16} />} onClick={onAdd}>
            加一件
          </Button>
          <div
            style={{
              ...small,
              paddingTop: 12,
              borderTop: `1px solid ${palette.hairline}`,
            }}
          >
            {left > 0
              ? `还有 ${left} 条没处理，也可以直接完成`
              : '没有待处理的'}
          </div>
          <Button
            type="primary"
            loading={busy}
            onClick={() => onComplete(hasNext)}
          >
            {hasNext ? '完成，看下一位' : '完成复盘'}
          </Button>
          {hasNext && (
            <Button
              type="text"
              disabled={busy}
              onClick={() => onComplete(false)}
            >
              只完成这份
            </Button>
          )}
        </>
      )}
      {r.status === STATUS_DONE && (
        <div
          style={{
            display: 'grid',
            gap: 10,
            justifyItems: 'start',
            paddingTop: 12,
            borderTop: `1px solid ${palette.hairline}`,
          }}
        >
          <span style={small}>
            {r.completedByName ?? '—'}
            {r.completedAt && ` · ${timeText(r.completedAt)} 完成`}
          </span>
          {r.canReopen && (
            <Button
              size="small"
              icon={<RotateCcw size={14} />}
              loading={busy}
              onClick={onReopen}
            >
              重新打开
            </Button>
          )}
        </div>
      )}
    </aside>
  );
};

/**
 * 明天想跟（原型 S7、S8）：业务员提，最多 3 位；负责人看到后一键加入明日计划。
 * 完成复盘后不再显示。
 */
export const WishPanel: React.FC<{
  review: DailyReview;
  busy: boolean;
  onEdit: (d: WishDraft) => void;
  onRemove: (index: number) => void;
  onAdopt: (w: ReviewPlan) => void;
}> = ({ review: r, busy, onEdit, onRemove, onAdopt }) => {
  const { palette } = useAppTheme();
  const wishes = r.wishes ?? [];
  if (!r.canWish && wishes.length === 0) return null;
  const planned = new Set(r.plans.flatMap((p) => p.customerIds));
  const small = { fontSize: 12, color: palette.mute } as const;
  const title = r.canWish ? '明天想跟谁' : `${r.ownerName}想跟`;
  return (
    <aside
      className="zhul-card"
      aria-label={title}
      style={{ display: 'grid', gap: 12, padding: 18 }}
    >
      <div style={{ display: 'flex', alignItems: 'baseline', gap: 10 }}>
        <h2
          style={{
            margin: 0,
            flex: 1,
            fontSize: 16,
            fontWeight: 600,
            color: palette.ink,
          }}
        >
          {title}
        </h2>
        <span className="num" style={small}>
          {wishes.length} / {PLAN_MAX}
        </span>
      </div>
      {wishes.map((w, i) => {
        const id = w.customerIds[0];
        const name = r.customers[id]?.name ?? '客户';
        return (
          <div
            key={w.id}
            style={{
              padding: '10px 12px',
              borderRadius: 8,
              background: palette.inset,
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
              <b
                style={{
                  flex: 1,
                  minWidth: 0,
                  color: palette.ink,
                  overflowWrap: 'anywhere',
                }}
              >
                {name}
              </b>
              {r.canWish && (
                <>
                  <Button
                    type="text"
                    size="small"
                    icon={<Pencil size={14} />}
                    aria-label={`修改：${name}`}
                    onClick={() =>
                      onEdit({
                        index: i,
                        customerId: id,
                        customerName: name,
                        content: w.content,
                      })
                    }
                  />
                  <Button
                    type="text"
                    size="small"
                    icon={<X size={14} />}
                    aria-label={`删除：${name}`}
                    disabled={busy}
                    onClick={() => onRemove(i)}
                  />
                </>
              )}
            </div>
            {w.content && (
              <div
                style={{
                  marginTop: 2,
                  fontSize: 13,
                  color: palette.ink,
                  overflowWrap: 'anywhere',
                }}
              >
                {w.content}
              </div>
            )}
            {r.editable &&
              (planned.has(id) ? (
                <div style={{ ...small, marginTop: 6 }}>已在明日计划</div>
              ) : (
                <Button
                  size="small"
                  icon={<Plus size={14} />}
                  style={{ marginTop: 8 }}
                  disabled={busy}
                  onClick={() => onAdopt(w)}
                >
                  加入计划
                </Button>
              ))}
          </div>
        );
      })}
      {r.canWish && (
        <>
          {wishes.length < PLAN_MAX && (
            <Button icon={<Plus size={16} />} onClick={() => onEdit({})}>
              加一位
            </Button>
          )}
          <div style={small}>最后由负责人定。没定的话，明天先按这里来。</div>
        </>
      )}
    </aside>
  );
};
