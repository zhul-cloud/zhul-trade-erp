import { Alert } from 'antd';
import dayjs from 'dayjs';
import { File, FileText } from 'lucide-react';
import React from 'react';
import { useDocPreview } from '@/components/DocFiles';
import { Section, STUCK_HEADER_BOTTOM } from '@/components/ListLayout';
import { Pill } from '@/components/Pill';
import { useAppTheme } from '@/theme/AppTheme';
import { MailBody } from './components';
import { shortTime } from './constants';
import { type LeadDetail, leadApi } from './service';

const fileSize = (n: number) =>
  n >= 1024 * 1024
    ? `${(n / 1024 / 1024).toFixed(1)} MB`
    : `${Math.max(1, Math.round(n / 1024))} KB`;

/** 邮件原文：纯文字；依据在原文里标出，正在填写的那一项的依据用主题色框出 */
const MailCard: React.FC<{
  lead: LeadDetail;
  /** 正在填写的那一项的依据 */
  active?: string;
  /** 两栏时吸顶，自己滚动 */
  sticky: boolean;
}> = ({ lead: l, active, sticky }) => {
  const { palette } = useAppTheme();
  // 附件在弹窗里预览（图片、PDF、表格），可左右切换；id 用附件在邮件里的序号
  const preview = useDocPreview({
    url: (f, download) => leadApi.attachmentUrl(l.id, f.id, download),
  });
  const viewable = l.attachments.flatMap((a, i) =>
    a.viewable
      ? [
          {
            id: i,
            kind: /\.pdf$/i.test(a.fileName) ? 3 : 1,
            fileName: a.fileName,
            fileSize: a.fileSize,
            contentType: '',
          },
        ]
      : [],
  );
  const line = (label: string, value: React.ReactNode) => (
    <div style={{ display: 'flex', gap: 12, padding: '3px 0', fontSize: 13 }}>
      <span style={{ flex: 'none', width: 44, color: palette.mute }}>
        {label}
      </span>
      <span
        style={{ minWidth: 0, color: palette.ink, overflowWrap: 'anywhere' }}
      >
        {value}
      </span>
    </div>
  );
  const view = (index: number) =>
    preview.open(
      viewable,
      viewable.findIndex((f) => f.id === index),
    );
  const today = dayjs(l.receivedAt).isSame(dayjs(), 'day');
  const rule = `1px solid ${palette.hairline}`;
  return (
    <Section
      title="邮件原文"
      help="只显示文字：邮件里的图片不加载，链接不能点，避免被钓鱼邮件跟踪"
      extra={
        <span className="num" style={{ fontSize: 13, color: palette.mute }}>
          {today && '今天 '}
          {shortTime(l.receivedAt)}
        </span>
      }
      style={
        sticky
          ? {
              position: 'sticky',
              top: STUCK_HEADER_BOTTOM + 16,
              maxHeight: `calc(100vh - ${STUCK_HEADER_BOTTOM + 32}px)`,
              overflow: 'auto',
            }
          : undefined
      }
    >
      {line('主题', l.subject || '（没有标题）')}
      {line(
        '发件人',
        <span
          style={{
            display: 'inline-flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            gap: 8,
          }}
        >
          {l.senderName && l.senderName !== l.senderAddress
            ? `${l.senderName} · ${l.senderAddress}`
            : l.senderAddress}
          {l.senderUnverified && <Pill tone="orange">未验证</Pill>}
        </span>,
      )}
      {l.recipients.length > 0 && line('收件人', l.recipients.join('、'))}
      {l.senderUnverified && (
        <Alert
          type="warning"
          showIcon
          style={{ marginTop: 10 }}
          title="发件地址没有通过验证，可能是冒充的。先到平台后台或用已知的联系方式核对，不要点邮件里的链接。"
        />
      )}
      <div style={{ marginTop: 14, paddingTop: 14, borderTop: rule }}>
        {l.bodyText.trim() ? (
          <MailBody
            text={l.bodyText}
            marks={Object.values(l.facts).map((f) => f?.evidence ?? '')}
            active={active}
          />
        ) : (
          <span style={{ color: palette.mute }}>
            邮件没有文字内容，请到邮箱里看
          </span>
        )}
      </div>
      {l.attachments.length > 0 && (
        <div style={{ marginTop: 14, paddingTop: 14, borderTop: rule }}>
          <div style={{ fontWeight: 600, color: palette.ink, fontSize: 13 }}>
            附件 {l.attachments.length}
          </div>
          {l.attachments.map((a, i) => (
            <div
              // biome-ignore lint/suspicious/noArrayIndexKey: 附件没有编号，顺序固定，可能重名
              key={i}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 8,
                marginTop: 10,
                fontSize: 13,
              }}
            >
              {a.viewable ? <FileText size={16} /> : <File size={16} />}
              <span
                style={{
                  minWidth: 0,
                  color: palette.ink,
                  overflowWrap: 'anywhere',
                }}
              >
                {a.fileName}
              </span>
              <span
                className="num"
                style={{ flex: 1, fontSize: 12, color: palette.mute }}
              >
                {fileSize(a.fileSize)}
              </span>
              {a.viewable ? (
                <button
                  type="button"
                  className="zhul-link"
                  aria-label={`查看 ${a.fileName}`}
                  onClick={() => view(i)}
                >
                  查看
                </button>
              ) : (
                <span style={{ flex: 'none', color: palette.mute }}>
                  到邮箱里看
                </span>
              )}
            </div>
          ))}
        </div>
      )}
      {preview.node}
    </Section>
  );
};

export default MailCard;
