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

/** 样式值里的函数只认颜色和计算：image-set()、cross-fade() 等不用 url() 也能取外部图片（与后端 MailHtml 一致） */
const CSS_FUNCTIONS = new Set(['rgb', 'rgba', 'hsl', 'hsla', 'calc']);
const cleanStyle = (style: string) =>
  style
    .split(';')
    .filter((decl) => {
      const i = decl.indexOf(':');
      if (i <= 0) return false;
      const prop = decl.slice(0, i).trim().toLowerCase();
      const value = decl.slice(i + 1);
      if (
        prop === 'position' ||
        /expression|javascript:|@import|behavior|\\/i.test(value)
      )
        return false;
      return [...value.matchAll(/([a-z-]*)\s*\(/gi)].every((m) =>
        CSS_FUNCTIONS.has(m[1].toLowerCase()),
      );
    })
    .join(';');

/**
 * 原邮件的第二道清理（第一道在后端 jsoup，openspec lead-intake-rules design 决策 8）：
 * 只留排版内容；外部图片地址留在 data-src，点「显示图片」才换回 src；
 * 链接地址移到 data-href，页面里的链接本身打不开（中键、右键「新标签打开」、拖动都没有地址），只能经确认弹窗打开。
 */
export const cleanMail = (html: string) => {
  const purify = DOMPurify();
  purify.addHook('afterSanitizeAttributes', (node) => {
    if (node.tagName === 'A') {
      const href = node.getAttribute('href');
      node.removeAttribute('href');
      node.removeAttribute('target');
      if (href && /^(https?:|mailto:)/i.test(href))
        node.setAttribute('data-href', href);
    }
    const style = node.getAttribute('style');
    if (style !== null) {
      const kept = cleanStyle(style);
      if (kept) node.setAttribute('style', kept);
      else node.removeAttribute('style');
    }
    // 外部地址的 src 一律不直接加载：图片转成 data-src 等用户点「显示图片」，其他元素直接去掉
    const external = node.getAttribute('src');
    if (external !== null && /^(?:https?:)?\/\//i.test(external.trim())) {
      node.removeAttribute('src');
      if (node.tagName === 'IMG' && !node.hasAttribute('data-src'))
        node.setAttribute('data-src', external.trim());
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
      'video',
      'audio',
      'source',
      'picture',
      'track',
    ],
    FORBID_ATTR: [
      'srcset',
      'action',
      'formaction',
      'background',
      'poster',
      'target',
    ],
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
const Highlighted: React.FC<{ href: string }> = ({ href: raw }) => {
  // 用规范化后的网址：仿冒的国际化域名（如西里尔字母的 аpple.com）会显示成 xn-- 开头，一眼能看出不对
  let host = '';
  let href = raw;
  try {
    const u = new URL(raw);
    host = u.hostname;
    href = u.href;
  } catch {
    return <>{raw}</>;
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
.mail img[data-failed] { display: inline-block; min-width: 120px; min-height: 40px; padding: 8px;
  font-size: 12px; color: ${LIGHT.mute}; border: 1px dashed ${LIGHT.hairline}; border-radius: 6px; background: ${LIGHT.inset}; }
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
  /** 打开确认弹窗的链接：关掉弹窗后焦点回到它（影子节点里的元素，弹窗自己找不回来） */
  const opener = useRef<HTMLElement | null>(null);
  const [images, setImages] = useState(false);
  const [link, setLink] = useState<{ text: string; href: string } | null>(null);
  const clean = useMemo(() => cleanMail(html), [html]);

  useLayoutEffect(() => {
    const el = host.current;
    if (!el) return;
    const root = el.shadowRoot ?? el.attachShadow({ mode: 'open' });
    root.innerHTML = `<style>${BASE}</style><div class="mail${locked ? ' locked' : ''}">${clean}</div>`;
    for (const a of root.querySelectorAll('a[data-href]')) {
      a.setAttribute('title', a.getAttribute('data-href') ?? '');
      // 没有 href 的链接不能用键盘走到：补上 tabindex 和 role，回车同样弹确认
      if (!locked) {
        a.setAttribute('tabindex', '0');
        a.setAttribute('role', 'link');
      }
    }
    // 没点「显示图片」时放一张透明的占位图：没有 src 的图片一直算「没加载完」，打印、截图会一直等它
    for (const img of root.querySelectorAll('img[data-src]')) {
      if (images) {
        img.setAttribute('src', img.getAttribute('data-src') ?? '');
        img.setAttribute('data-shown', '');
        // 加载失败时留一个写明原因的占位框，不只剩一个小点（Gmail 同样留占位）
        img.addEventListener(
          'error',
          () => {
            img.setAttribute('data-failed', '');
            img.setAttribute('alt', '图片加载失败');
          },
          { once: true },
        );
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
    const open = (e: Event) => {
      if (e instanceof MouseEvent && e.type === 'auxclick' && e.button !== 1)
        return;
      if (e instanceof KeyboardEvent && e.key !== 'Enter') return;
      const a = (e.target as Element | null)?.closest?.('a');
      if (!a) return;
      e.preventDefault();
      const href = a.getAttribute('data-href') ?? '';
      if (locked || !/^(https?:|mailto:)/i.test(href)) return;
      opener.current = a as HTMLElement;
      setLink({ text: a.textContent ?? '', href });
    };
    const events = ['click', 'auxclick', 'keydown'] as const;
    for (const t of events) root.addEventListener(t, open);
    return () => {
      for (const t of events) root.removeEventListener(t, open);
    };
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
        afterOpenChange={(open) => {
          if (!open) opener.current?.focus();
        }}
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
