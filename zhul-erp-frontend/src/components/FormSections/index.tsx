import type { FormInstance } from 'antd';
import { CircleAlert } from 'lucide-react';
import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useImperativeHandle,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { Callout } from '@/components/Callout';
import { TOP_BAR_BOTTOM } from '@/components/ListLayout';
import { useAppTheme } from '@/theme/AppTheme';

/**
 * 长表单分区目录（公共组件，UI-139 第 4 批，原型 R44 方案 A、R45）：
 * 客户、供应商新建 / 编辑和站点配置这类要翻 3–5 屏的表单，左侧一列 160 宽的分区目录吸在顶栏下，
 * 滚动时高亮当前分区，点分区滚过去；每个分区右侧写还差几项；编辑已有记录时顶部 Callout 列出缺项，点了滚到字段并聚焦。
 *
 * 用法（antd Form 的页面，缺项由 Form 的规则算，含条件必填）：
 * ```tsx
 * const fs = useFormMissing(form, FIELD_LABELS, editing);
 * <Form onFieldsChange={fs.onFieldsChange} onFinishFailed={(e) => { fs.markFailed(); … }}>
 *   <FormSections {...fs.sections} callout={editing && !错误汇总}>
 *     …错误汇总 Alert、各分区卡…
 *   </FormSections>
 *   …吸底保存条（放在 FormSections 外面，通栏）…
 * </Form>
 * ```
 * 不用 antd Form 的页面（站点配置）自己按后端校验算 `items`，`fieldId` 写控件的 id。
 *
 * 分区：各页自己的分区卡里调 `useFormSection(标题)`，把返回的 `ref`、`props` 挂到卡片根节点、`badge` 放在标题后，
 * 分区按页面里出现的顺序自动登记；不在 FormSections 里（如详情页复用同一张卡）时什么都不做。
 *
 * 缺项数的颜色（R45）：新建时还没填的必填是正常进度，中性灰、不出 Callout（`tone="neutral"`）；
 * 编辑已有记录时缺必填要处理，警告浅底并在顶部 Callout 列出（`tone="warn"`）；点保存校验失败后错误色（`tone="error"`），
 * 错误仍由页面现有的错误汇总列出。都填齐后 Callout 消失、目录不显示数字，不加绿色对勾。
 * 版面窄时（AppTheme `FORM_TOC_MIN_WIDTH`，带右栏 `FORM_TOC_SIDE_MIN_WIDTH`）目录收起，缺项数回到分区标题旁。
 *
 * 设置页（系统配置，UI-139 第 8 批 R56）也用这个目录：不传 `items`，`counts` 传每节有几项（搜索时为命中数），
 * 目录右侧用次要色数字写出；`label` 写目录的读屏名（如「设置分组」）。
 */

export type SectionItem = {
  /** 唯一键（antd Form 为字段名路径） */
  key: string;
  /** Callout 里显示的字段名 */
  label: string;
  /** 控件的 DOM id（antd Form 的字段为名称路径用 _ 连接）：据此判断字段在哪个分区，点了聚焦它 */
  fieldId?: string;
  /** 控件不在页面上时（如折叠区收起）所属分区的标题 */
  section?: string;
  /** missing：必填没填（默认）；invalid：填了但格式不对（编辑时加载出来的旧数据） */
  kind?: 'missing' | 'invalid';
  /** 聚焦前先让控件出现，如展开折叠区 */
  reveal?: () => void;
};

export type SectionTone = 'neutral' | 'warn' | 'error';

/** 不用 antd Form 的页面点保存发现缺项时，用它滚到第一项并聚焦（antd Form 自己会定位） */
export type FormSectionsHandle = { focus: (item: SectionItem) => void };

type Ctx = {
  register: (title: string, el: HTMLElement) => () => void;
  counts: Record<string, number>;
  tone: SectionTone;
};

const SectionsContext = createContext<Ctx | null>(null);

const reduceMotion = () =>
  typeof window.matchMedia === 'function' &&
  window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const behavior = (): ScrollBehavior => (reduceMotion() ? 'auto' : 'smooth');
const FOCUSABLE =
  'input:not([type="hidden"]):not([disabled]), textarea, select, button, [tabindex]:not([tabindex="-1"])';

/** 缺项数小胶囊：高 20、圆角 10，12/600 等宽数字 */
const CountChip: React.FC<{
  n: number;
  tone: SectionTone;
  className?: string;
}> = ({ n, tone, className }) => {
  const { palette } = useAppTheme();
  const [bg, fg] =
    tone === 'error'
      ? [palette.redSoft, palette.red]
      : tone === 'warn'
        ? [palette.orangeSoft, palette.orange]
        : [palette.neutralSoft, palette.neutral];
  return (
    <span
      className={`num${className ? ` ${className}` : ''}`}
      aria-hidden
      style={{
        flex: 'none',
        display: 'inline-flex',
        alignItems: 'center',
        justifyContent: 'center',
        minWidth: 20,
        height: 20,
        padding: '0 7px',
        borderRadius: 10,
        fontSize: 12,
        fontWeight: 600,
        lineHeight: 1,
        background: bg,
        color: fg,
      }}
    >
      {n}
    </span>
  );
};

const countText = (n: number) => (n > 0 ? `，还差 ${n} 项` : '');

const NO_ITEMS: SectionItem[] = [];

/**
 * 分区卡登记：返回的 `ref`、`props` 挂到卡片根节点，`badge`（还差几项，版面窄、目录收起时才显示）放在标题后。
 * 不在 FormSections 里时 `props` 为空、`badge` 为 null。
 */
export const useFormSection = <T extends HTMLElement = HTMLElement>(
  title: string,
) => {
  const ctx = useContext(SectionsContext);
  const ref = useRef<T>(null);
  const register = ctx?.register;
  useLayoutEffect(() => {
    if (!register || !ref.current) return undefined;
    return register(title, ref.current);
  }, [register, title]);
  if (!ctx) return { ref, props: {}, badge: null };
  const n = ctx.counts[title] ?? 0;
  return {
    ref,
    // 点目录滚过去时停在吸顶的顶栏（详情页头）下面：scroll-margin-top 由 AppTheme 按这个属性加
    props: { 'data-form-section': title },
    badge:
      n > 0 ? (
        <>
          <CountChip n={n} tone={ctx.tone} className="zhul-fs-count" />
          <span className="zhul-sr-only">{countText(n)}</span>
        </>
      ) : null,
  };
};

export const FormSections: React.FC<{
  /** 还差的项（必填没填、格式不对）；设置页不传 */
  items?: SectionItem[];
  tone?: SectionTone;
  /** 每节有几项（设置页：分组的项数，搜索时为命中数），目录右侧用次要色数字写出；和缺项数不同，不着色 */
  counts?: Record<string, number>;
  /** 目录的读屏名，默认「表单分区」 */
  label?: string;
  /** 顶部是否列出缺项：编辑已有记录、且页面没在显示提交后的错误汇总时传 true */
  callout?: boolean;
  /** 右栏（站点配置的状态卡）：不进目录，宽 340 */
  side?: React.ReactNode;
  /** 目录吸顶的位置：默认顶栏下 16；页头会吸顶的详情页传 STUCK_HEADER_BOTTOM + 16 */
  stickyTop?: number;
  /** 页面重新渲染后调用（useFormMissing 用来按最新的规则重算缺项：随值变化的 required 要渲染后才生效） */
  onSync?: () => void;
  ref?: React.Ref<FormSectionsHandle>;
  children: React.ReactNode;
}> = ({
  ref,
  items = NO_ITEMS,
  tone = 'neutral',
  counts: sizes,
  label = '表单分区',
  callout,
  side,
  stickyTop = TOP_BAR_BOTTOM + 16,
  onSync,
  children,
}) => {
  const root = useRef<HTMLDivElement>(null);
  const [sections, setSections] = useState<
    { title: string; el: HTMLElement }[]
  >([]);
  const [active, setActive] = useState<string>();
  // 点目录后的平滑滚动期间不按滚动位置改高亮，停下后再恢复
  const lock = useRef(false);
  const lockTimer = useRef<number>(undefined);

  // 只跟页面的渲染走（children 是页面每次渲染新建的）；目录自己的高亮、登记变化不重算
  useEffect(() => {
    onSync?.();
  }, [onSync, children]);

  const register = useCallback((title: string, el: HTMLElement) => {
    setSections((prev) => {
      const next = prev.filter((s) => s.title !== title);
      next.push({ title, el });
      // 按页面里的先后排，后出现的分区（如异步加载的收录跟踪）不会排错
      return next.sort((a, b) =>
        a.el.compareDocumentPosition(b.el) & Node.DOCUMENT_POSITION_FOLLOWING
          ? -1
          : 1,
      );
    });
    return () =>
      setSections((prev) =>
        prev.filter((s) => !(s.title === title && s.el === el)),
      );
  }, []);

  const find = useCallback(
    (id?: string) =>
      id ? root.current?.querySelector<HTMLElement>(`[id="${id}"]`) : undefined,
    [],
  );

  // 每项算到所在的分区：控件在哪张分区卡里；控件不在页面上时用 item.section
  const counts = useMemo(() => {
    const map: Record<string, number> = {};
    for (const x of items) {
      const title =
        find(x.fieldId)
          ?.closest('[data-form-section]')
          ?.getAttribute('data-form-section') ?? x.section;
      if (title) map[title] = (map[title] ?? 0) + 1;
    }
    return map;
  }, [items, sections, find]);

  // 滚动时高亮当前分区：分区顶边过了吸顶位置以下 24 就算进入；滚到页底时高亮最后一个
  useEffect(() => {
    if (!sections.length) return undefined;
    let frame = 0;
    const check = () => {
      frame = 0;
      // 标签页框架把不在前台的页面藏起来，藏起来时不算
      if (!root.current || root.current.offsetParent === null) return;
      let current = sections[0].title;
      const atBottom =
        window.scrollY > 0 &&
        window.innerHeight + window.scrollY >=
          document.documentElement.scrollHeight - 2;
      if (atBottom) current = sections[sections.length - 1].title;
      else
        for (const s of sections) {
          if (s.el.getBoundingClientRect().top - stickyTop <= 24)
            current = s.title;
        }
      setActive(current);
    };
    const onScroll = () => {
      if (lock.current) {
        window.clearTimeout(lockTimer.current);
        lockTimer.current = window.setTimeout(() => {
          lock.current = false;
        }, 150);
        return;
      }
      if (!frame) frame = window.requestAnimationFrame(check);
    };
    check();
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onScroll);
    return () => {
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onScroll);
      if (frame) window.cancelAnimationFrame(frame);
    };
  }, [sections, stickyTop]);

  useEffect(() => () => window.clearTimeout(lockTimer.current), []);

  const go = (title: string) => {
    const s = sections.find((x) => x.title === title);
    if (!s) return;
    setActive(title);
    lock.current = true;
    window.clearTimeout(lockTimer.current);
    // 已经在那个位置、不会滚动时也要解锁
    lockTimer.current = window.setTimeout(() => {
      lock.current = false;
    }, 800);
    s.el.scrollIntoView?.({ block: 'start', behavior: behavior() });
    // 焦点给分区标题，Tab 接着走这个分区的字段；标题不画焦点框（AppTheme）
    const heading = s.el.querySelector<HTMLElement>('h2, h3');
    if (heading) {
      if (!heading.hasAttribute('tabindex')) heading.tabIndex = -1;
      heading.focus({ preventScroll: true });
    }
  };

  const focusItem = (x: SectionItem) => {
    x.reveal?.();
    // 展开折叠区要等这一轮渲染完控件才出现
    window.setTimeout(() => {
      const el = find(x.fieldId);
      if (!el) {
        if (x.section) go(x.section);
        return;
      }
      el.scrollIntoView?.({ block: 'center', behavior: behavior() });
      // Radio.Group、Checkbox.Group 等的 id 在外层 div 上，焦点给里面第一个控件
      const target = el.matches(FOCUSABLE)
        ? el
        : (el.querySelector<HTMLElement>(FOCUSABLE) ?? el);
      target.focus({ preventScroll: true });
    }, 0);
  };

  useImperativeHandle(ref, () => ({ focus: focusItem }));

  const ctx = useMemo<Ctx>(
    () => ({ register, counts, tone }),
    [register, counts, tone],
  );

  const total = items.length;
  const allMissing = items.every((x) => x.kind !== 'invalid');

  return (
    <div
      className="zhul-fs"
      style={{ '--zhul-fs-top': `${stickyTop}px` } as React.CSSProperties}
    >
      <div ref={root} className={`zhul-fs-grid${side ? ' zhul-fs-side' : ''}`}>
        <nav className="zhul-fs-toc" aria-label={label}>
          <ul>
            {sections.map((s) => {
              const current = (active ?? sections[0].title) === s.title;
              const n = counts[s.title] ?? 0;
              return (
                <li key={s.title}>
                  <button
                    type="button"
                    className="zhul-fs-item"
                    aria-current={current ? 'location' : undefined}
                    onClick={() => go(s.title)}
                  >
                    <span className="zhul-fs-label">{s.title}</span>
                    {sizes?.[s.title] !== undefined && (
                      <>
                        <span className="num zhul-fs-size" aria-hidden>
                          {sizes[s.title]}
                        </span>
                        <span className="zhul-sr-only">
                          ，{sizes[s.title]} 项
                        </span>
                      </>
                    )}
                    {n > 0 && <CountChip n={n} tone={tone} />}
                    <span className="zhul-sr-only">{countText(n)}</span>
                  </button>
                </li>
              );
            })}
          </ul>
        </nav>
        <div style={{ minWidth: 0 }}>
          {callout && total > 0 && (
            <Callout
              tone="action"
              role="status"
              onPage
              icon={<CircleAlert size="1em" />}
              style={{ marginBottom: 16 }}
            >
              {allMissing
                ? `还有 ${total} 项必填没填，保存前要补上：`
                : `还有 ${total} 项要补全或改正，保存前要处理：`}
              {items.map((x, i) => (
                <React.Fragment key={x.key}>
                  {i > 0 && '、'}
                  <button
                    type="button"
                    className="zhul-link"
                    style={{ fontWeight: 600 }}
                    onClick={() => focusItem(x)}
                  >
                    {x.label}
                  </button>
                </React.Fragment>
              ))}
            </Callout>
          )}
          <SectionsContext.Provider value={ctx}>
            {children}
          </SectionsContext.Provider>
        </div>
        {side && <div style={{ minWidth: 0 }}>{side}</div>}
      </div>
    </div>
  );
};

/** 值算不算没填：空串、只有空格、空数组 */
const isBlank = (v: unknown) =>
  v === undefined ||
  v === null ||
  (typeof v === 'string' && !v.trim()) ||
  (Array.isArray(v) && v.length === 0);

const sameItems = (a: SectionItem[], b: SectionItem[]) =>
  a.length === b.length &&
  a.every(
    (x, i) =>
      x.key === b[i].key && x.label === b[i].label && x.kind === b[i].kind,
  );

/**
 * antd Form 的缺项：按 Form 当前的规则校验（`validateOnly`，不在界面上标红），含随其他字段变化的条件必填。
 * 计入：必填没填的；值不对的（如编辑时加载出来的旧数据，或失焦后已标红的）。正在输入、还没失焦的字段格式不对时先不计，免得数字跟着每个字跳。
 * `labels` 为字段名 → 中文名；列表字段（如主营产品第 1 行）写成「主营产品第 1 行」。
 */
export const useFormMissing = (
  form: FormInstance,
  labels: Record<string, string>,
  editing: boolean,
) => {
  const [items, setItems] = useState<SectionItem[]>([]);
  const [failed, setFailed] = useState(false);
  const seq = useRef(0);
  const timer = useRef<number>(undefined);
  const last = useRef<string>(undefined);

  const labelOf = useCallback(
    (name: (string | number)[]) => {
      const head = labels[String(name[0])] ?? String(name[0]);
      return typeof name[1] === 'number' ? `${head}第 ${name[1] + 1} 行` : head;
    },
    [labels],
  );

  // 校验时的状态：值、已登记的字段及其已显示的错误、焦点所在字段
  const snapshot = useCallback(
    () =>
      JSON.stringify([
        form.getFieldsValue(true),
        form.getFieldsError().map((f) => [f.name, f.errors]),
        document.activeElement?.id,
      ]),
    [form],
  );

  const sync = useCallback(() => {
    last.current = snapshot();
    window.clearTimeout(timer.current);
    // 条件显示的字段、随值变化的 required 要等这一轮渲染完才生效，下一轮再校验
    timer.current = window.setTimeout(() => {
      const n = ++seq.current;
      form
        .validateFields({ validateOnly: true })
        .then(
          () => [],
          (e: { errorFields?: { name: (string | number)[] }[] }) =>
            e?.errorFields ?? [],
        )
        .then((errs) => {
          if (n !== seq.current) return;
          const next: SectionItem[] = [];
          for (const f of errs) {
            const id = f.name.join('_');
            const blank = isBlank(form.getFieldValue(f.name));
            const shown = form.getFieldError(f.name).length > 0;
            // 正在输入的字段（有焦点、还没失焦校验）格式不对先不计
            if (!blank && !shown && document.activeElement?.id === id) continue;
            next.push({
              key: id,
              fieldId: id,
              label: labelOf(f.name),
              kind: blank ? 'missing' : 'invalid',
            });
          }
          setItems((prev) => (sameItems(prev, next) ? prev : next));
          if (!next.length) setFailed(false);
        });
    }, 0);
  }, [form, labelOf, snapshot]);

  // validateFields 自己会触发两次 onFieldsChange（只有 validating 变化），不去重就会一直循环整表校验：
  // 状态和上次校验时一样就不再校验
  const onFieldsChange = useCallback(() => {
    if (snapshot() !== last.current) sync();
  }, [snapshot, sync]);

  useEffect(() => () => window.clearTimeout(timer.current), []);

  const tone: SectionTone = failed ? 'error' : editing ? 'warn' : 'neutral';
  return {
    /** 展开到 FormSections 上 */
    sections: { items, tone, onSync: sync },
    /** 传给 Form 的 onFieldsChange */
    onFieldsChange,
    /** 提交校验失败时调用：目录里的数字改成错误色，直到全部改好 */
    markFailed: () => setFailed(true),
  };
};

export default FormSections;
