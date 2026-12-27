import { Button } from 'antd';
import React, { useState } from 'react';
import { useAppTheme } from '@/theme/AppTheme';
import { STEP_COMMITMENT, STEP_DEAL } from './constants';
import { Dots } from './parts';
import { stepAnchor } from './Steps';
import type { DailyReview, ReviewTalk } from './service';

/** 最该谈（原型 S7）：系统按规则挑，最多 2 件；反复没做到的点开是原话，其余跳到对应的一步 */
export const Talks: React.FC<{ review: DailyReview }> = ({ review: r }) => {
  const { palette } = useAppTheme();
  const [open, setOpen] = useState<number>();
  const talks = r.talks ?? [];
  const nameOf = (id: number) => r.customers[id]?.name ?? '客户';
  const see = (t: ReviewTalk, i: number) => {
    if (t.quotes?.length) {
      setOpen(open === i ? undefined : i);
      return;
    }
    document
      .getElementById(stepAnchor(t.kind === 'PI' ? STEP_DEAL : STEP_COMMITMENT))
      ?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };
  return (
    <div
      style={{
        marginTop: 14,
        paddingTop: 14,
        borderTop: `1px solid ${palette.hairline}`,
        fontSize: 14,
        fontWeight: 400,
      }}
    >
      <h2 style={{ margin: 0, fontSize: 14, fontWeight: 600 }}>最该谈</h2>
      {talks.length === 0 && (
        <div style={{ marginTop: 6, color: palette.sub }}>没有特别要谈的</div>
      )}
      {talks.map((t, i) => (
        <div key={`${t.kind}${t.text}`} style={{ marginTop: 10 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
            <span className="num" style={{ color: palette.sub }}>
              {i + 1}
            </span>
            <div style={{ flex: 1, minWidth: 0, overflowWrap: 'anywhere' }}>
              <div style={{ fontWeight: 600 }}>{t.text}</div>
              <div style={{ fontSize: 13, color: palette.sub }}>
                <Dots parts={t.customerIds.map(nameOf)} />
              </div>
            </div>
            <Button
              type="text"
              size="small"
              aria-expanded={t.quotes?.length ? open === i : undefined}
              onClick={() => see(t, i)}
            >
              {open === i ? '收起' : '看依据'}
            </Button>
          </div>
          {open === i &&
            t.quotes?.map((q) => (
              <div
                key={q.customerId}
                style={{
                  display: 'grid',
                  gap: 6,
                  margin: '8px 0 0 22px',
                  padding: '10px 14px',
                  borderRadius: 8,
                  background: palette.inset,
                  fontSize: 13,
                }}
              >
                <span style={{ color: palette.sub }}>
                  {nameOf(q.customerId)}
                </span>
                {q.quotes.map((x) => (
                  <div
                    key={`${x.at}${x.text}`}
                    style={{ display: 'flex', gap: 8 }}
                  >
                    <span style={{ flex: 'none', color: palette.mute }}>
                      {x.mine ? '我们' : '客户'}
                    </span>
                    <span
                      style={{ flex: 1, minWidth: 0, overflowWrap: 'anywhere' }}
                    >
                      {x.text}
                    </span>
                    <span
                      className="num"
                      style={{ fontSize: 12, color: palette.mute }}
                    >
                      {x.at.slice(5)}
                    </span>
                  </div>
                ))}
              </div>
            ))}
        </div>
      ))}
    </div>
  );
};
