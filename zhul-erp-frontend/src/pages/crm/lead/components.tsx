import React from 'react';
import { Pill } from '@/components/Pill';
import { useAppTheme } from '@/theme/AppTheme';
import { STATUS } from './constants';

/** 收信状态：圆点加文字；ink 为文字颜色（异常时用深一档的红） */
export const Dot: React.FC<{
  color: string;
  ink?: string;
  children: React.ReactNode;
}> = ({ color, ink, children }) => (
  <span style={{ color: ink }}>
    <span
      aria-hidden
      style={{
        display: 'inline-block',
        width: 8,
        height: 8,
        marginInlineEnd: 6,
        borderRadius: '50%',
        background: color,
      }}
    />
    {children}
  </span>
);

/** 抽屉里一段内容的标题：名称、一句说明、右侧操作 */
export const PartTitle: React.FC<{
  title: string;
  note?: string;
  action?: React.ReactNode;
}> = ({ title, note, action }) => {
  const { palette } = useAppTheme();
  return (
    <div
      style={{
        display: 'flex',
        alignItems: 'baseline',
        gap: 8,
        marginBottom: 8,
      }}
    >
      <h3
        style={{
          flex: 'none',
          margin: 0,
          fontSize: 14,
          fontWeight: 600,
          color: palette.ink,
        }}
      >
        {title}
      </h3>
      <span style={{ flex: 1, minWidth: 0, fontSize: 12, color: palette.mute }}>
        {note}
      </span>
      {action}
    </div>
  );
};

export const LeadStatusPill: React.FC<{ status: number }> = ({ status }) => (
  <Pill tone={STATUS[status]?.tone ?? 'gray'}>
    {STATUS[status]?.label ?? '未知'}
  </Pill>
);

/**
 * 邮件正文：只按纯文字显示，不生成链接、不加载图片。marks 为识别依据，用中性浅底标出；
 * active 为正在填写的那一项的依据，用主题色标出。
 */
export const MailBody: React.FC<{
  text: string;
  marks: string[];
  active?: string;
}> = ({ text, marks, active }) => {
  const { palette } = useAppTheme();
  const wanted = [...new Set(marks.map((m) => m.trim()).filter(Boolean))];
  const spans: [number, number][] = [];
  for (const m of wanted.sort((a, b) => b.length - a.length)) {
    const at = text.indexOf(m);
    const end = at + m.length;
    if (at >= 0 && !spans.some(([s, e]) => at < e && end > s))
      spans.push([at, end]);
  }
  spans.sort((a, b) => a[0] - b[0]);
  const activeAt = active?.trim() ? text.indexOf(active.trim()) : -1;
  const parts: React.ReactNode[] = [];
  let from = 0;
  for (const [s, e] of spans) {
    parts.push(text.slice(from, s));
    const on = activeAt >= s && activeAt < e;
    parts.push(
      <mark
        key={s}
        style={{
          padding: '1px 3px',
          borderRadius: 3,
          color: palette.ink,
          background: palette.neutralSoft,
          boxShadow: on ? `0 0 0 1px ${palette.link}` : undefined,
        }}
      >
        {text.slice(s, e)}
      </mark>,
    );
    from = e;
  }
  parts.push(text.slice(from));
  return (
    <div
      style={{
        whiteSpace: 'pre-wrap',
        overflowWrap: 'anywhere',
        lineHeight: 1.7,
        color: palette.sub,
      }}
    >
      {parts}
    </div>
  );
};
