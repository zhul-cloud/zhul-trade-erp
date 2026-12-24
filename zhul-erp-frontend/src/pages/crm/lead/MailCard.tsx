import { Alert, Segmented, Skeleton } from 'antd';
import dayjs from 'dayjs';
import { CircleX, File, FileText, Info, LoaderCircle } from 'lucide-react';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useDocPreview } from '@/components/DocFiles';
import { Section, STUCK_HEADER_BOTTOM } from '@/components/ListLayout';
import { useTabActive } from '@/components/PageTabs/hooks';
import { Pill } from '@/components/Pill';
import { readBizError } from '@/pages/crm/opportunity/service';
import { useAppTheme } from '@/theme/AppTheme';
import { MailBody } from './components';
import {
  shortTime,
  TRANSLATE_FAILED,
  TRANSLATED,
  TRANSLATING,
} from './constants';
import MailView from './MailView';
import {
  type LeadDetail,
  leadApi,
  type MailHtml,
  type Translation,
} from './service';

type View = 'html' | 'text' | 'zh';

/** 正文大半是中文时不需要「中文」 */
const isChinese = (text: string) => {
  const letters = text.replace(/[\s\d\p{P}\p{S}]/gu, '');
  if (!letters) return false;
  const cjk = letters.match(/\p{Script=Han}/gu)?.length ?? 0;
  return cjk / letters.length > 0.3;
};

/** 翻译中每 3 秒查一次，最多 2 分钟 */
const POLL_MS = 3000;
const POLL_LIMIT = 40;

const fileSize = (n: number) =>
  n >= 1024 * 1024
    ? `${(n / 1024 / 1024).toFixed(1)} MB`
    : `${Math.max(1, Math.round(n / 1024))} KB`;

/**
 * 邮件原文（原型 R5、R8、R11）：「原邮件」按原格式显示，「文字」标出依据，「中文」点了才翻译。
 * 正在填写的那一项有依据时切到「文字」，用主题色框出。
 */
const MailCard: React.FC<{
  lead: LeadDetail;
  /** 正在填写的那一项的依据 */
  active?: string;
  /** 两栏时吸顶，自己滚动 */
  sticky: boolean;
}> = ({ lead: l, active, sticky }) => {
  const { palette } = useAppTheme();
  const chinese = isChinese(`${l.subject}\n${l.bodyText}`);
  const [view, setView] = useState<View>('html');
  // 'error'：取原邮件失败（网络等），留着「原邮件」这一项，可以重试
  const [mail, setMail] = useState<MailHtml | 'loading' | 'error'>();
  const tabActive = useTabActive();
  /** 本地查满 2 分钟判为超时；服务端可能还在翻，重试时先看一眼，不重复发起 */
  const timedOut = useRef(false);
  const [translation, setTranslation] = useState<Translation>(l.translation);
  const polls = useRef(0);

  useEffect(() => setTranslation(l.translation), [l.translation]);
  // 点了某一项的依据：切到「文字」才能标出来
  useEffect(() => {
    if (active) setView('text');
  }, [active]);
  // 原邮件只在第一次看时取
  useEffect(() => {
    if (view !== 'html' || mail) return;
    setMail('loading');
    leadApi
      .mailHtml(l.id)
      .then((m) => {
        setMail(m);
        if (!m.html) setView('text');
      })
      .catch(() => setMail('error'));
  }, [view, mail, l.id]);
  useEffect(() => {
    // 页签切走时不查（页签不卸载），切回来接着查
    if (translation.status !== TRANSLATING || !tabActive) return;
    if (polls.current >= POLL_LIMIT) {
      timedOut.current = true;
      setTranslation({
        status: TRANSLATE_FAILED,
        error: '翻译超过 2 分钟没有完成，请稍后重试',
      });
      return;
    }
    const t = window.setTimeout(() => {
      polls.current += 1;
      leadApi
        .detail(l.id)
        .then((d) => setTranslation(d.translation))
        .catch(() => setTranslation({ ...translation }));
    }, POLL_MS);
    return () => window.clearTimeout(t);
  }, [translation, l.id, tabActive]);

  const translate = useCallback(async () => {
    polls.current = 0;
    setTranslation({ status: TRANSLATING });
    try {
      if (timedOut.current) {
        timedOut.current = false;
        const now = (await leadApi.detail(l.id)).translation;
        if (now.status === TRANSLATING || now.status === TRANSLATED) {
          setTranslation(now);
          return;
        }
      }
      setTranslation(await leadApi.translate(l.id));
    } catch (e) {
      setTranslation({
        status: TRANSLATE_FAILED,
        error: readBizError(e).message,
      });
    }
  }, [l.id]);
  const switchView = (v: View) => {
    setView(v);
    if (
      v === 'zh' &&
      translation.status !== TRANSLATED &&
      translation.status !== TRANSLATING
    )
      translate();
  };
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
  const viewFile = (index: number) =>
    preview.open(
      viewable,
      viewable.findIndex((f) => f.id === index),
    );
  const today = dayjs(l.receivedAt).isSame(dayjs(), 'day');
  const rule = `1px solid ${palette.hairline}`;
  const fallback = mail && mail !== 'loading' && mail !== 'error' && !mail.html;
  const views = [
    ...(fallback ? [] : [{ value: 'html' as View, label: '原邮件' }]),
    { value: 'text' as View, label: '文字' },
    ...(chinese ? [] : [{ value: 'zh' as View, label: '中文' }]),
  ];
  const note = (
    icon: React.ReactNode,
    text: React.ReactNode,
    tone: 'info' | 'error' = 'info',
    action?: React.ReactNode,
  ) => (
    <div
      role={tone === 'error' ? 'alert' : 'status'}
      style={{
        display: 'flex',
        alignItems: 'center',
        gap: 8,
        padding: '8px 12px',
        marginBottom: 12,
        borderRadius: 8,
        fontSize: 13,
        background: tone === 'error' ? palette.redSoft : palette.inset,
        color: tone === 'error' ? palette.redInk : palette.sub,
      }}
    >
      {icon}
      <span style={{ flex: 1, minWidth: 0 }}>{text}</span>
      {action}
    </div>
  );
  const text = l.bodyText.trim() ? (
    <MailBody
      text={l.bodyText}
      marks={Object.values(l.facts).map((f) => f?.evidence ?? '')}
      active={active}
    />
  ) : (
    <span style={{ color: palette.mute }}>邮件没有文字内容，请到邮箱里看</span>
  );
  const body =
    view === 'html' ? (
      !mail || mail === 'loading' ? (
        <Skeleton active title={false} paragraph={{ rows: 4 }} />
      ) : mail === 'error' ? (
        note(
          <CircleX size={14} aria-hidden />,
          '原邮件加载失败',
          'error',
          <button
            type="button"
            className="zhul-link"
            onClick={() => setMail(undefined)}
          >
            重试
          </button>,
        )
      ) : (
        <MailView
          html={mail.html ?? ''}
          externalImages={mail.externalImages}
          locked={l.senderUnverified}
        />
      )
    ) : view === 'zh' ? (
      <>
        {translation.status === TRANSLATING &&
          note(
            <LoaderCircle size={14} className="zhul-spin" aria-hidden />,
            '正在翻译，约 10 秒；可以先看原邮件、继续处理',
          )}
        {translation.status === TRANSLATE_FAILED &&
          note(
            <CircleX size={14} aria-hidden />,
            `翻译失败：${translation.error || 'AI 没有返回译文'}`,
            'error',
            <button type="button" className="zhul-link" onClick={translate}>
              重试
            </button>,
          )}
        {translation.status === TRANSLATED ? (
          <>
            {/* 说明放在正文前（Gmail、Outlook 的「已翻译」都在顶部）；标题已在上面「主题」一行换成译文，不再重复 */}
            <div style={{ marginBottom: 8, fontSize: 12, color: palette.mute }}>
              AI 翻译，以原文为准
            </div>
            <MailBody text={translation.body ?? ''} marks={[]} />
          </>
        ) : (
          <div style={{ color: palette.mute }}>{text}</div>
        )}
      </>
    ) : (
      <>
        {fallback &&
          mail.reason &&
          note(<Info size={14} aria-hidden />, mail.reason)}
        {text}
      </>
    );
  return (
    <Section
      title="邮件"
      extra={
        <Segmented<View>
          size="small"
          aria-label="邮件显示方式"
          value={views.some((v) => v.value === view) ? view : 'text'}
          onChange={switchView}
          options={views}
        />
      }
      style={
        sticky
          ? {
              position: 'sticky',
              top: STUCK_HEADER_BOTTOM + 16,
              maxHeight: `calc(100vh - ${STUCK_HEADER_BOTTOM + 32}px)`,
              // 卡头（标题、显示方式）不动，只有内容滚动（Gmail、Outlook 阅读窗格的做法）
              display: 'flex',
              flexDirection: 'column',
              overflow: 'hidden',
            }
          : undefined
      }
    >
      <div
        data-testid="mail-scroll"
        style={
          sticky
            ? {
                flex: 1,
                minHeight: 0,
                overflowY: 'auto',
                margin: '0 -24px -20px',
                padding: '0 24px 20px',
              }
            : undefined
        }
      >
        {line(
          '主题',
          view === 'zh' &&
            translation.status === TRANSLATED &&
            translation.subject
            ? translation.subject
            : l.subject || '（没有标题）',
        )}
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
        {line(
          '收到',
          <span className="num">
            {today && '今天 '}
            {shortTime(l.receivedAt)}
          </span>,
        )}
        {l.senderUnverified && view !== 'html' && (
          <Alert
            type="warning"
            showIcon
            style={{ marginTop: 10 }}
            title="发件地址没有通过验证，可能是冒充的。先到平台后台或用已知的联系方式核对，不要点邮件里的链接。"
          />
        )}
        <div style={{ marginTop: 14, paddingTop: 14, borderTop: rule }}>
          {body}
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
                {a.inline && <Pill tone="gray">正文图片</Pill>}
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
                    onClick={() => viewFile(i)}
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
      </div>
    </Section>
  );
};

export default MailCard;
