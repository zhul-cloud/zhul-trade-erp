import { Alert, Button, Modal } from 'antd';
import DOMPurify from 'dompurify';
import { ImageOff, ShieldAlert } from 'lucide-react';
import React, {
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { useAppTheme } from '@/theme/AppTheme';
import { buildPalette, METRIC_FAMILY } from '@/theme/palette';

/**
 * 原邮件的第二道清理（第一道在后端 jsoup，openspec lead-intake-rules design 决策 8）：
 * 只留排版内容；外部图片地址留在 data-src，点「显示图片」才换回 src。
 */
export const cleanMail = (html: string) => {
  const purify = DOMPurify();
  purify.addHook('afterSanitizeAttributes', (node) => {
    if (node.tagName === 'A') {
      node.setAttribute('rel', 'noopener noreferrer');
      node.setAttribute('target', '_blank');
    }
    // DOMPurify 对 img 的 data: 另有放行，SVG 等不是位图的也会留下
    const src = node.getAttribute('src');
    if (
      src?.startsWith('data:') &&
      !/^data:image\/(?:png|jpe?g|gif|webp);base64,/i.test(src)
    )
      node.removeAttribute('src');
    const lazy = node.getAttribute('data-src');
    if (lazy !== null && !/^https?:\/\//i.test(lazy))
      node.removeAttribute('data-src');
  });
  return purify.sanitize(html, {
    FORBID_TAGS: [
      'style',
      'link',
      'meta',
      'base',
      'form',
      'input',
      'textarea',
      'select',
      'button',
      'iframe',
      'frame',
      'object',
      'embed',
      'svg',
      'math',
    ],
    FORBID_ATTR: ['srcset', 'action', 'formaction', 'background'],
    // DOMPurify 用这个式子查所有属性值：不带协议的值（如 border="1"、width="400"）要放行，
    // 带协议的只认 http(s)、mailto 和常见位图
    ALLOWED_URI_REGEXP:
      /^(?:(?:https?|mailto):|data:image\/(?:png|jpe?g|gif|webp);base64,|[^a-z]|[a-z+.-]+(?:[^a-z+.\-:]|$))/i,
  });
};

const hostOf = (url: string) => {
  try {
    return new URL(url).hostname.toLowerCase().replace(/^www\./, '');
  } catch {
    return '';
  }
};

/** 链接文字像网址时取出它的域名，如「www.alibaba.com」→ alibaba.com */
export const shownDomain = (text: string) => {
  const m = text
    .trim()
    .toLowerCase()
    .match(/^(?:https?:\/\/)?((?:[a-z0-9-]+\.)+[a-z]{2,})(?:[/:?#]\S*)?$/);
  return m ? m[1].replace(/^www\./, '') : '';
};

/** 显示的域名与真实域名不同（子域名不算不同） */
export const mismatched = (text: string, href: string) => {
  const shown = shownDomain(text);
  const real = hostOf(href);
  if (!shown || !real) return false;
  return !(
    real === shown ||
    real.endsWith(`.${shown}`) ||
    shown.endsWith(`.${real}`)
  );
};

/** 真实网址里把域名加粗，钓鱼链接靠域名分辨 */
const Highlighted: React.FC<{ href: string }> = ({ href }) => {
  let host = '';
  try {
    host = new URL(href).hostname;
  } catch {
    return <>{href}</>;
  }
  const i = host ? href.indexOf(host) : -1;
  if (i < 0) return <>{href}</>;
  return (
    <>
      {href.slice(0, i)}
      <b>{host}</b>
      {href.slice(i + host.length)}
    </>
  );
};

/** 邮件按浅色底显示（深色模式也一样，邮件的配色是按白底写的，原型 R6），所以固定取浅色主题的令牌 */
const LIGHT = buildPalette('light');
const LINK = METRIC_FAMILY.light.blue[0];
/** 1×1 透明 GIF，外部图片的占位 */
const BLANK =
  'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7';

/** 影子节点里的基础样式，只作用在邮件内容上 */
const BASE = `
:host { all: initial; display: block; }
.mail { font: 14px/1.6 -apple-system, BlinkMacSystemFont, "Segoe UI", Arial, sans-serif; color: ${LIGHT.ink};
  overflow-wrap: anywhere; word-break: break-word; }
.mail img { max-width: 100%; height: auto; }
.mail img[data-src]:not([data-shown]) { display: inline-block; min-width: 120px; min-height: 40px;
  border: 1px dashed ${LIGHT.hairline}; border-radius: 6px; background: ${LIGHT.inset}; }
.mail table { max-width: 100%; border-collapse: collapse; }
.mail a { color: ${LINK}; cursor: pointer; }
.mail.locked a { color: ${LIGHT.mute}; cursor: default; text-decoration: underline dotted; }
.mail p { margin: 0 0 0.8em; }
`;

/** 原邮件：在影子节点里按原格式显示；链接先确认真实网址再开，发件人未验证时链接不能点 */
const MailView: React.FC<{
  html: string;
  externalImages: number;
  /** 发件人未验证：链接不能点，悬停显示网址 */
  locked: boolean;
}> = ({ html, externalImages, locked }) => {
  const { palette } = useAppTheme();
  const host = useRef<HTMLDivElement>(null);
  const [images, setImages] = useState(false);
  const [link, setLink] = useState<{ text: string; href: string } | null>(null);
  const clean = useMemo(() => cleanMail(html), [html]);

  useLayoutEffect(() => {
    const el = host.current;
    if (!el) return;
    const root = el.shadowRoot ?? el.attachShadow({ mode: 'open' });
    root.innerHTML = `<style>${BASE}</style><div class="mail${locked ? ' locked' : ''}">${clean}</div>`;
    for (const a of root.querySelectorAll('a[href]'))
      a.setAttribute('title', a.getAttribute('href') ?? '');
    // 没点「显示图片」时放一张透明的占位图：没有 src 的图片一直算「没加载完」，打印、截图会一直等它
    for (const img of root.querySelectorAll('img[data-src]')) {
      if (images) {
        img.setAttribute('src', img.getAttribute('data-src') ?? '');
        img.setAttribute('data-shown', '');
      } else {
        img.setAttribute('src', BLANK);
        // 占位按图片原来的尺寸：样式里的 height: auto 会让透明图按 1:1 撑成正方形
        const h = Number(img.getAttribute('height'));
        if (h > 0) (img as HTMLElement).style.height = `${h}px`;
      }
    }
  }, [clean, locked, images]);

  useEffect(() => {
    const root = host.current?.shadowRoot;
    if (!root) return;
    const onClick = (e: Event) => {
      const a = (e.target as Element | null)?.closest?.('a');
      if (!a) return;
      e.preventDefault();
      const href = a.getAttribute('href') ?? '';
      if (locked || !/^(https?:|mailto:)/i.test(href)) return;
      setLink({ text: a.textContent ?? '', href });
    };
    root.addEventListener('click', onClick);
    return () => root.removeEventListener('click', onClick);
  }, [locked]);

  const bar: React.CSSProperties = {
    display: 'flex',
    alignItems: 'center',
    gap: 8,
    padding: '8px 12px',
    marginBottom: 10,
    borderRadius: 8,
    background: palette.inset,
    fontSize: 13,
    color: palette.sub,
  };
  const risky = link ? mismatched(link.text, link.href) : false;
  return (
    <>
      {locked && (
        <Alert
          type="warning"
          showIcon
          icon={<ShieldAlert size={16} />}
          style={{ marginBottom: 10 }}
          title="发件人未验证，链接不能点；把鼠标移到链接上可以看网址"
        />
      )}
      {externalImages > 0 && !images && (
        <div style={bar}>
          <ImageOff size={14} aria-hidden />
          <span style={{ flex: 1 }}>已隐藏 {externalImages} 张外部图片</span>
          <button
            type="button"
            className="zhul-link"
            onClick={() => setImages(true)}
          >
            显示图片
          </button>
        </div>
      )}
      <div
        ref={host}
        data-testid="mail-html"
        style={{
          padding: 16,
          borderRadius: 10,
          background: LIGHT.inset,
          overflowX: 'auto',
        }}
      />
      <Modal
        open={!!link}
        title="打开邮件里的链接？"
        width={480}
        onCancel={() => setLink(null)}
        footer={[
          <Button
            key="open"
            onClick={() => {
              if (link) window.open(link.href, '_blank', 'noopener,noreferrer');
              setLink(null);
            }}
          >
            仍要打开
          </Button>,
          // 「取消」是主按钮（原型 R10）：默认动作是不打开
          <Button key="cancel" type="primary" onClick={() => setLink(null)}>
            取消
          </Button>,
        ]}
      >
        {link && (
          <>
            {link.text.trim() && link.text.trim() !== link.href && (
              <>
                <div style={{ fontSize: 13, color: palette.mute }}>
                  链接上写的
                </div>
                <div
                  style={{
                    marginBottom: 12,
                    color: palette.ink,
                    overflowWrap: 'anywhere',
                  }}
                >
                  {link.text.trim()}
                </div>
              </>
            )}
            <div style={{ fontSize: 13, color: palette.mute }}>实际会打开</div>
            <div
              style={{
                color: risky ? palette.redInk : palette.ink,
                overflowWrap: 'anywhere',
              }}
            >
              <Highlighted href={link.href} />
            </div>
            {risky && (
              <Alert
                type="error"
                showIcon
                style={{ marginTop: 12 }}
                title="两个网址的域名不同，可能是钓鱼链接；不要在打开的页面里输入账号密码"
              />
            )}
          </>
        )}
      </Modal>
    </>
  );
};

export default MailView;
