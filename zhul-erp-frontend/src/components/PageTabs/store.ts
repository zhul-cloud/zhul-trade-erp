import { history } from '@umijs/max';
import { useSyncExternalStore } from 'react';
import * as M from './model';

/**
 * 标签页的全局状态。用同步的外部 store：操作先改状态再跳转，
 * 地址监听里看到「地址已是当前标签栈顶」就不再处理，不需要额外的跳转标记。
 */

const STORAGE_PREFIX = 'zhul_tabs_';

let state: M.TabsState = M.emptyState();
let storageKey: string | undefined;
let menuOf: (url: string) => string | undefined = () => undefined;
const listeners = new Set<() => void>();

const save = () => {
  if (!storageKey) return;
  try {
    // 只存地址与标题，不存页面内容
    sessionStorage.setItem(storageKey, JSON.stringify(state));
  } catch {
    // 隐私模式等写不进去时只是刷新后不能恢复，不影响使用
  }
};

const emit = () => {
  for (const l of listeners) l();
};

/** silent：只改状态不通知订阅者（渲染期间调用时用，之后由调用方在 effect 里 emitTabs） */
const set = (next: M.TabsState, silent = false) => {
  if (next === state) return;
  state = next;
  save();
  if (!silent) emit();
};

/**
 * 通知订阅者（标签条等）重新读状态。initTabs 在渲染期间以 silent 调用时，
 * 由调用方在 layout effect 里补发：渲染期间通知会让已挂载的标签条在别的组件渲染中更新，
 * React 报「Cannot update a component (TabBar) while rendering a different component」。
 */
export const emitTabs = () => emit();

const currentUrl = () => {
  const { pathname, search, hash } = history.location;
  return `${pathname}${search}${hash}`;
};

const go = (url?: string) => {
  if (url && url !== currentUrl()) history.push(url);
};

let unlisten: (() => void) | undefined;

/** 离开未保存页面前的确认（由标签页组件登记弹窗）；用户确认离开时调用 leave */
let leaveConfirm: ((leave: () => void) => void) | undefined;

export const setLeaveConfirm = (fn?: (leave: () => void) => void) => {
  leaveConfirm = fn;
};

/**
 * 进入系统后初始化：按账号恢复上次的标签（浏览器刷新时），补上固定首页，再把当前地址归到标签里。
 * canOpen：当前账号能否打开某菜单。silent：渲染期间调用时不通知订阅者，调用方随后 emitTabs()。
 */
export const initTabs = (
  opts: {
    userKey: string;
    homePath?: string;
    menuOf: (url: string) => string | undefined;
    canOpen: (menuPath: string) => boolean;
  },
  silent = false,
) => {
  menuOf = opts.menuOf;
  const key = `${STORAGE_PREFIX}${opts.userKey}`;
  if (storageKey !== key) {
    storageKey = key;
    let saved: M.TabsState | undefined;
    try {
      const raw = sessionStorage.getItem(key);
      saved = raw ? JSON.parse(raw) : undefined;
    } catch {
      saved = undefined;
    }
    state = M.restore(saved, opts.canOpen);
  }
  let next = M.ensureHome(state, opts.homePath);
  // 根地址会被重定向到首页，不单独占一个标签
  if (history.location.pathname !== '/')
    next = M.landed(next, currentUrl(), menuOf);
  if (!next.active && opts.homePath) next = { ...next, active: opts.homePath };
  set(next, silent);
  unlisten?.();
  unlisten = history.listen(({ action, location }) => {
    if (!storageKey || location.pathname === '/') return;
    const url = `${location.pathname}${location.search}${location.hash}`;
    const kind: M.NavKind =
      action === 'POP' ? 'pop' : action === 'REPLACE' ? 'replace' : 'push';
    // 浏览器后退会让有未保存修改的栈顶出栈、页面卸载：先把地址放回当前页，确认后再离开（audit UI-004#1）
    const cur = M.activeTab(state);
    const prev = cur?.stack[cur.stack.length - 2];
    if (
      kind === 'pop' &&
      cur &&
      leaveConfirm &&
      M.top(cur).dirty &&
      prev?.url === url
    ) {
      history.push(M.top(cur).url);
      leaveConfirm(() => tabsActions.back());
      return;
    }
    set(M.navigated(state, url, kind, menuOf));
  });
};

/** 退出登录：清空标签，不再监听 */
export const resetTabs = () => {
  unlisten?.();
  unlisten = undefined;
  try {
    for (let i = sessionStorage.length - 1; i >= 0; i -= 1) {
      const k = sessionStorage.key(i);
      if (k?.startsWith(STORAGE_PREFIX)) sessionStorage.removeItem(k);
    }
  } catch {
    // 忽略
  }
  storageKey = undefined;
  state = M.emptyState();
  for (const l of listeners) l();
};

const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};

export const useTabsState = () =>
  useSyncExternalStore(
    subscribe,
    () => state,
    () => state,
  );

export const getTabsState = () => state;

/** 菜单所属标签（未初始化时为 undefined） */
export const menuPathOf = (url: string) => menuOf(url);

export const tabsActions = {
  openMenu(menuPath: string) {
    if (!storageKey) {
      history.push(menuPath);
      return;
    }
    const r = M.openMenu(state, menuPath);
    set(r.state);
    go(r.url);
  },
  switchTo(menuPath: string) {
    const r = M.switchTo(state, menuPath);
    set(r.state);
    go(r.url);
  },
  back() {
    const r = M.back(state);
    set(r.state);
    go(r.url);
  },
  /**
   * 保存、删除等操作后离开当前页：退回本标签的上一页；没有上一页（直接打开的地址）时用 fallback 替换当前页。
   * 两种情况都不能用 history.push，那样会多压一层，返回条指向刚离开的页面（audit UI-058）
   */
  backOr(fallback: string) {
    const r = M.back(state);
    if (!r.url) {
      if (fallback !== currentUrl()) history.replace(fallback);
      return;
    }
    set(r.state);
    go(r.url);
  },
  close(menuPath: string) {
    const r = M.close(state, menuPath);
    set(r.state);
    go(r.url);
  },
  closeOthers(menuPath: string) {
    const r = M.closeOthers(state, menuPath);
    set(r.state);
    go(r.url);
  },
  closeRight(menuPath: string) {
    const r = M.closeRight(state, menuPath);
    set(r.state);
    go(r.url);
  },
  refresh(menuPath: string) {
    set(M.refresh(state, menuPath));
  },
  setTitle(entryKey: string, title: string, tabLabel?: string) {
    set(M.setTitle(state, entryKey, title, tabLabel));
  },
  setDirty(entryKey: string, dirty: boolean) {
    set(M.setDirty(state, entryKey, dirty));
  },
};
