/**
 * 弹窗打开时的默认焦点（UI-139 第 16 批，C18「弹窗公共行为」）。
 *
 * antd 6 的 Modal 打开时由焦点锁把焦点交给弹窗里第一个可聚焦的元素，也就是右上角的关闭按钮：
 * 出运详情、报销详情等弹窗一打开，关闭按钮上就有一圈焦点框，像是被选中了，第一个输入框反而要再点一下。
 * 这里在全站统一改为：
 * - 焦点从弹窗外面直接落到关闭按钮（打开时的自动聚焦）时，改给内容区第一个字段；
 * - 第一个字段是日期选择（聚焦就会弹出日历）或没有字段时，给弹窗本身（只读弹窗按 Esc 仍可关闭，不画焦点框）；
 * - 触屏设备（pointer: coarse）也给弹窗本身：聚焦输入框会弹出软键盘、挡住半个弹窗；
 * - 用户按 Tab / Shift+Tab 走到关闭按钮、或在弹窗里点它时不干预（Tab 之后按了别的键，如 Enter 打开弹窗，就不再算）。
 * 页面自己写了 autoFocus 的字段、确认框（useConfirmDanger 默认聚焦「取消」）不经过关闭按钮，不受影响。
 * 焦点框只在键盘操作时显示，由 AppTheme 的 :focus-visible 规则统一处理。
 * 由 AppThemeSync 在应用启动时调用一次，页面不用写。
 */

const FIELD =
  'input:not([type="hidden"]):not([type="checkbox"]):not([type="radio"]):not([type="file"]):not([disabled]), textarea:not([disabled])';

/** 弹窗内容区里第一个能填写的字段；隐藏的、只读的（下拉的输入框除外）跳过 */
export const firstField = (body: Element): HTMLElement | null => {
  for (const el of Array.from(body.querySelectorAll<HTMLElement>(FIELD))) {
    if (el.closest('[hidden], [aria-hidden="true"], .ant-form-item-hidden'))
      continue;
    if (el.hasAttribute('readonly') && !el.closest('.ant-select')) continue;
    return el;
  }
  return null;
};

/** 安装全局监听，返回卸载函数 */
export function installModalFocus(doc: Document = document): () => void {
  let lastTab = 0;
  const onKeyDown = (e: KeyboardEvent) => {
    // Shift+Tab 先按下 Shift 再按 Tab，按 Tab 时会重新记上
    lastTab = e.key === 'Tab' ? Date.now() : 0;
  };
  const coarse = () =>
    doc.defaultView?.matchMedia?.('(pointer: coarse)').matches ?? false;
  const onFocusIn = (e: FocusEvent) => {
    const target = e.target as HTMLElement | null;
    if (!target?.closest?.('.ant-modal-close')) return;
    // 按 Tab 走到关闭按钮（含焦点锁从最后一项绕回第一项）是用户自己的操作
    if (Date.now() - lastTab < 500) return;
    const panel = target.closest<HTMLElement>('.ant-modal');
    if (!panel) return;
    const from = e.relatedTarget as Node | null;
    if (from && panel.contains(from)) return;
    const body = panel.querySelector('.ant-modal-body');
    const field = body ? firstField(body) : null;
    if (field && !field.closest('.ant-picker') && !coarse())
      field.focus({ preventScroll: true });
    else panel.focus({ preventScroll: true });
  };
  doc.addEventListener('keydown', onKeyDown, true);
  doc.addEventListener('focusin', onFocusIn);
  return () => {
    doc.removeEventListener('keydown', onKeyDown, true);
    doc.removeEventListener('focusin', onFocusIn);
  };
}

export default installModalFocus;
