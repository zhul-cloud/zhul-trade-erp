import { CircleCheck, Clock } from 'lucide-react';
import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';
import { MissingFields } from '@/components/MissingFields';
import { Pill } from '../../components/Pills';
import { useProductTheme } from '../../theme';

/**
 * 卡片进入编辑态或退出编辑态时，触发它的按钮会被卸载，焦点会掉回页面顶部。
 * 进入编辑：把焦点交给卡片里的第一个输入框；退出：交给卡片标题，键盘用户不会丢失位置。
 */
export function useEditFocus(cardId: string, editing: boolean) {
  const previous = useRef(editing);
  useEffect(() => {
    if (previous.current === editing) return;
    previous.current = editing;
    if (editing) focusFirstField(cardId);
    else focusCardTitle(cardId);
  }, [cardId, editing]);
}

export const focusFirstField = (cardId: string) =>
  setTimeout(() => {
    document
      .querySelector<HTMLElement>(`#${cardId} input, #${cardId} textarea`)
      ?.focus();
  }, 50);

export const focusCardTitle = (cardId: string) =>
  setTimeout(() => {
    document.getElementById(`${cardId}-title`)?.focus();
  }, 50);

/** 有未保存修改的卡片登记在这里，页面底部的保存条据此显示，离开页面前据此提示。 */
export interface UnsavedEntry {
  save: () => Promise<void>;
  discard: () => void;
}

interface Registry {
  set: (key: string, entry: UnsavedEntry | null) => void;
}

export const UnsavedContext = createContext<Registry>({ set: () => {} });

/** 卡片进入"有未保存修改"状态时登记，保存或放弃后取消登记 */
export function useUnsaved(key: string, entry: UnsavedEntry | null) {
  const { set } = useContext(UnsavedContext);
  const latest = useRef(entry);
  latest.current = entry;
  const active = entry !== null;
  useEffect(() => {
    if (!active) {
      set(key, null);
      return;
    }
    // 登记的是"取最新回调"的代理，避免闭包里拿到旧的表单值
    set(key, {
      save: () => latest.current?.save() ?? Promise.resolve(),
      discard: () => latest.current?.discard(),
    });
    return () => set(key, null);
  }, [active, key, set]);
}

/** 卡片里的只读空状态（CardEmpty 不带操作）通知外壳折成一行 */
const EmptyContext = createContext<(empty: boolean) => void>(() => {});

/** 一组卡片的空卡登记：组里只读又没内容的卡不各占一行，合成组末一行「暂未提供：…」 */
const EmptyGroupContext = createContext<
  ((id: string, title?: string) => void) | null
>(null);

/** 组末「暂未提供」一行的标记（下面 section 的 data-empty-cards）：从链接定位到被合并的空卡时滚到这一行（一页只有一组） */
export const EMPTY_GROUP_ROW_ATTR = 'data-empty-cards';

/**
 * 把一组档案卡片里只读的空卡合成一行「暂未提供：规格参数、物流信息、…」（UI-139 第 6 批 C14：
 * 只读商品原来 8 张空卡各占一行、约 520 高，加上完整度卡和上传记录，整页一半是「没有」）。
 * 空卡仍然挂载（只是隐藏），数据回来有内容时自动显示回原位。
 */
export const EmptyCardsGroup: React.FC<{ children: React.ReactNode }> = ({
  children,
}) => {
  const [empties, setEmpties] = useState<Record<string, string>>({});
  const report = useCallback((id: string, title?: string) => {
    setEmpties((m) => {
      if (m[id] === title) return m;
      const next = { ...m };
      if (title === undefined) delete next[id];
      else next[id] = title;
      return next;
    });
  }, []);
  // 按卡片在页面上的先后排，不按数据回来的先后
  const ids = Object.keys(empties).sort((a, b) => {
    const ea = document.getElementById(a);
    const eb = document.getElementById(b);
    if (!ea || !eb) return 0;
    return ea.compareDocumentPosition(eb) & Node.DOCUMENT_POSITION_FOLLOWING
      ? -1
      : 1;
  });
  return (
    <EmptyGroupContext.Provider value={report}>
      {children}
      {ids.length > 0 && (
        <section
          className="zhul-card"
          aria-label="暂未提供的资料"
          data-empty-cards=""
          style={{
            padding: '6px 24px 12px',
            marginBottom: 20,
            scrollMarginTop: 24,
          }}
        >
          <MissingFields
            prefix="暂未提供"
            labels={ids.map((id) => empties[id])}
          />
        </section>
      )}
    </EmptyGroupContext.Provider>
  );
};

/**
 * 档案页的一张卡片：图标 + 标题 + 状态徽章 + 操作；空卡片写明"填了有什么用"并给一个主操作。
 * 只读又没有内容时（里面的 CardEmpty 没有操作），整张卡折成一行「标题 · 暂未提供」，
 * 不再每个空模块各占一整卡（UI-139：只读商品 8 张空卡把页面拉到约 3500 高）。
 */
export const CardShell: React.FC<{
  id: string;
  title: string;
  /** undefined 表示不显示徽章（租户账号、或没有完成条件的卡片） */
  done?: boolean;
  actions?: React.ReactNode;
  children: React.ReactNode;
}> = ({ id, title, done, actions, children }) => {
  const { palette } = useProductTheme();
  const [empty, setEmpty] = useState(false);
  const group = useContext(EmptyGroupContext);
  // 在 EmptyCardsGroup 里：空卡登记到组里、自己隐藏（仍挂载，有内容时 CardEmpty 卸载、自动显示回来）
  useLayoutEffect(() => {
    if (!group) return undefined;
    group(id, empty ? title : undefined);
    return () => group(id, undefined);
  }, [group, id, title, empty]);
  return (
    <section
      className="zhul-card"
      id={id}
      hidden={!!group && empty}
      aria-labelledby={`${id}-title`}
      style={{
        padding: empty ? '14px 24px' : 24,
        marginBottom: empty ? 12 : 20,
        scrollMarginTop: 24,
      }}
    >
      <header
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: 12,
          marginBottom: empty ? 0 : 16,
          flexWrap: 'wrap',
        }}
      >
        <h2
          id={`${id}-title`}
          tabIndex={-1}
          style={{
            margin: 0,
            fontSize: 16,
            fontWeight: 600,
            flex: 1,
            minWidth: 120,
          }}
        >
          {title}
        </h2>
        {empty ? (
          <span style={{ fontSize: 13, color: palette.mute }}>暂未提供</span>
        ) : (
          done !== undefined &&
          (done ? (
            <Pill tone="green">
              <CircleCheck size="1em" style={{ marginRight: 4 }} />
              已完成
            </Pill>
          ) : (
            <Pill tone="orange">
              <Clock size="1em" style={{ marginRight: 4 }} />
              待补充
            </Pill>
          ))
        )}
        {actions}
      </header>
      <EmptyContext.Provider value={setEmpty}>
        <div hidden={empty}>{children}</div>
      </EmptyContext.Provider>
    </section>
  );
};

/** 空卡片：一句话说明填了有什么用，加一个主操作 */
export const CardEmpty: React.FC<{
  benefit: string;
  actionText?: string;
  onAction?: () => void;
  /** 只读时是否把整张卡折成一行；空状态之外卡里还有别的内容（如关税参考）时传 false，免得内容被一起藏掉 */
  collapse?: boolean;
}> = ({ benefit, actionText, onAction, collapse = true }) => {
  const { palette } = useProductTheme();
  const setEmpty = useContext(EmptyContext);
  const fold = !actionText && collapse;
  // 只读的空状态让外壳折成一行，卸载（有了内容）时展开。用 layout effect 在绘制前折叠，
  // 加载完是空的时不会先闪一下整卡再收起
  useLayoutEffect(() => {
    if (!fold) return undefined;
    setEmpty(true);
    return () => setEmpty(false);
  }, [fold, setEmpty]);
  return (
    <div
      style={{
        padding: '20px 16px',
        borderRadius: 12,
        background: palette.inset,
        border: `1px dashed ${palette.control}`,
        display: 'flex',
        alignItems: 'center',
        gap: 16,
        flexWrap: 'wrap',
      }}
    >
      <span
        style={{ flex: 1, minWidth: 200, color: palette.sub, fontSize: 14 }}
      >
        {actionText ? benefit : '这部分内容暂未提供。'}
      </span>
      {actionText && onAction && (
        <button
          type="button"
          onClick={onAction}
          style={{
            height: 36,
            padding: '0 16px',
            borderRadius: 10,
            border: `1px solid ${palette.link}`,
            background: 'transparent',
            color: palette.link,
            fontWeight: 600,
            cursor: 'pointer',
          }}
        >
          {actionText}
        </button>
      )}
    </div>
  );
};

/** 键值行：用于卡片里的只读展示 */
export const Field: React.FC<{ label: string; children: React.ReactNode }> = ({
  label,
  children,
}) => {
  const { palette } = useProductTheme();
  return (
    <div style={{ minWidth: 0 }}>
      <div style={{ fontSize: 12, color: palette.mute, marginBottom: 2 }}>
        {label}
      </div>
      <div
        style={{ fontSize: 14, color: palette.ink, wordBreak: 'break-word' }}
      >
        {children || '—'}
      </div>
    </div>
  );
};

export const FieldGrid: React.FC<{
  children: React.ReactNode;
  columns?: number;
}> = ({ children, columns = 3 }) => (
  <div
    style={{
      display: 'grid',
      gridTemplateColumns: `repeat(auto-fill, minmax(${columns === 2 ? 240 : 180}px, 1fr))`,
      gap: '16px 24px',
    }}
  >
    {children}
  </div>
);
