import { history } from '@umijs/max';
import { Button } from 'antd';
import {
  Check,
  CircleAlert,
  FileCheck,
  MessageSquareText,
  Minus,
  Phone,
} from 'lucide-react';
import React from 'react';
import { useAppTheme } from '@/theme/AppTheme';
import {
  docPath,
  EVIDENCE_CHAT,
  EVIDENCE_DOC,
  EVIDENCE_PHONE,
  SOURCE_SYSTEM,
} from './constants';

/** 一步的标题行：序号（没有要处理的打勾）、名称、一句结论、右侧说明 */
export const StepHead: React.FC<{
  no: number;
  title: string;
  ok: boolean;
  text: React.ReactNode;
  note?: React.ReactNode;
}> = ({ no, title, ok, text, note }) => {
  const { palette } = useAppTheme();
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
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
          color: ok ? palette.green : palette.sub,
          background: palette.neutralSoft,
        }}
      >
        {ok ? <Check size={14} aria-label="正常" /> : no}
      </span>
      <div
        style={{
          flex: 1,
          minWidth: 0,
          display: 'flex',
          alignItems: 'baseline',
          flexWrap: 'wrap',
          columnGap: 12,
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
          {title}
        </h2>
        <span style={{ flex: 1, minWidth: 0, color: palette.sub }}>{text}</span>
        {note && (
          <span style={{ fontSize: 12, color: palette.mute }}>{note}</span>
        )}
      </div>
    </div>
  );
};

/** 一行条目：标题、说明，右侧金额和操作；窄屏时操作换到下一行 */
export const Row: React.FC<{
  title: React.ReactNode;
  tag?: React.ReactNode;
  desc?: React.ReactNode;
  amount?: React.ReactNode;
  children?: React.ReactNode;
}> = ({ title, tag, desc, amount, children }) => {
  const { palette } = useAppTheme();
  return (
    <div
      style={{
        display: 'flex',
        alignItems: 'center',
        flexWrap: 'wrap',
        gap: '8px 16px',
        minHeight: 56,
        padding: '12px 0',
        borderTop: `1px solid ${palette.hairline}`,
      }}
    >
      <div style={{ flex: '1 1 260px', minWidth: 0 }}>
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            flexWrap: 'wrap',
            columnGap: 12,
            fontWeight: 600,
            color: palette.ink,
            overflowWrap: 'anywhere',
          }}
        >
          {title}
          {tag}
        </div>
        {desc && (
          <div
            style={{
              marginTop: 2,
              fontSize: 13,
              color: palette.sub,
              overflowWrap: 'anywhere',
            }}
          >
            {desc}
          </div>
        )}
      </div>
      {amount && (
        <span className="num" style={{ fontWeight: 600, color: palette.ink }}>
          {amount}
        </span>
      )}
      {children && (
        <span
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            justifyContent: 'flex-end',
            gap: 8,
            minWidth: 144,
          }}
        >
          {children}
        </span>
      )}
    </div>
  );
};

/** 说明里的几段，用「·」隔开 */
export const Dots: React.FC<{ parts: React.ReactNode[] }> = ({ parts }) => (
  <>
    {parts.filter(Boolean).map((p, i) => (
      // biome-ignore lint/suspicious/noArrayIndexKey: 固定顺序的几段文字
      <React.Fragment key={i}>
        {i > 0 && ' · '}
        {p}
      </React.Fragment>
    ))}
  </>
);

/** 已经做了的决定：勾或横线加文字，还能撤销时后面跟「撤销」 */
export const Result: React.FC<{
  muted?: boolean;
  onUndo?: () => void;
  children: React.ReactNode;
}> = ({ muted, onUndo, children }) => {
  const { palette } = useAppTheme();
  return (
    <>
      <span
        style={{
          display: 'inline-flex',
          alignItems: 'center',
          gap: 8,
          fontSize: 13,
          color: palette.ink,
        }}
      >
        {muted ? (
          <Minus size={14} style={{ color: palette.mute }} />
        ) : (
          <Check size={14} style={{ color: palette.green }} />
        )}
        {children}
      </span>
      {onUndo && (
        <Button type="text" size="small" onClick={onUndo}>
          撤销
        </Button>
      )}
    </>
  );
};

/** 客户名，点开客户详情 */
export const CustomerName: React.FC<{ id: number; name: string }> = ({
  id,
  name,
}) => (
  <button
    type="button"
    className="zhul-link zhul-link-doc"
    style={{ fontWeight: 600, textAlign: 'left' }}
    onClick={() => history.push(`/customer/list/${id}`)}
  >
    {name}
  </button>
);

/** 单号，能打开的点开详情 */
export const DocNo: React.FC<{ type: string; id: number; no: string }> = ({
  type,
  id,
  no,
}) => {
  const path = docPath(type, id);
  return path ? (
    <button
      type="button"
      className="zhul-link zhul-link-doc num"
      style={{ fontWeight: 400, fontSize: 13 }}
      onClick={() => history.push(path)}
    >
      {no}
    </button>
  ) : (
    <span className="num" style={{ fontWeight: 400, fontSize: 13 }}>
      {no}
    </span>
  );
};

/** 一格统计：名称、数量、下一行的明细 */
export const Stat: React.FC<{
  label: string;
  value: number;
  children: React.ReactNode;
}> = ({ label, value, children }) => {
  const { palette } = useAppTheme();
  return (
    <div
      style={{
        flex: '1 1 180px',
        minWidth: 0,
        padding: '10px 14px',
        borderRadius: 8,
        background: palette.inset,
      }}
    >
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          fontSize: 13,
          color: palette.sub,
        }}
      >
        {label}
        <b className="num" style={{ fontSize: 16, color: palette.ink }}>
          {value}
        </b>
      </div>
      <div
        className="num"
        style={{
          marginTop: 2,
          fontSize: 12,
          color: palette.sub,
          whiteSpace: 'normal',
        }}
      >
        {children}
      </div>
    </div>
  );
};

/** 凭据标记：有聊天、有单据、电话、只有口头记录 */
export const EvidenceMark: React.FC<{ type?: number; oral?: boolean }> = ({
  type,
  oral,
}) => {
  const { palette } = useAppTheme();
  const found = {
    [EVIDENCE_CHAT]: { Icon: MessageSquareText, text: '有聊天' },
    [EVIDENCE_DOC]: { Icon: FileCheck, text: '有单据' },
    [EVIDENCE_PHONE]: { Icon: Phone, text: '电话' },
  }[type ?? 0];
  const mark =
    found ?? (oral ? { Icon: CircleAlert, text: '只有口头记录' } : undefined);
  if (!mark) return null;
  return (
    <span
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: 6,
        fontSize: 13,
        whiteSpace: 'nowrap',
        color: palette.ink,
      }}
    >
      <mark.Icon
        size={16}
        style={{ color: found ? palette.green : palette.orange }}
      />
      {mark.text}
    </span>
  );
};

/** 谁定的 */
export const sourceText = (source: number | undefined, host?: string) =>
  source === SOURCE_SYSTEM
    ? '系统挑的'
    : source === 3
      ? '自己提的'
      : `${host ?? '负责人'}定的`;
