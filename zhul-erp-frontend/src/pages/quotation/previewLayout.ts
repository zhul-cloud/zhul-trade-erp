/**
 * 报价编辑态的版面（原型 R54 方案 A，2026-12-09 用户决定 2）：按版面自己的宽度判断，不按窗口断点（同 DocColumns）。
 * - 主栏放得下明细的最小宽度（ITEMS_MIN_WIDTH，紧凑列合计加卡片内边距约 980）再加预览（PREVIEW_MIN_WIDTH 340）时，
 *   预览才并排；放不下时预览收成型号明细卡头的「预览报价单」按钮，点开只读抽屉。
 * - 明细卡放不下完整列时一律用紧凑列（货况 · 货期、质保、描述点行前的展开按钮编辑，型号列吃掉多出的宽度）。
 */
export const ITEMS_MIN_WIDTH = 980;
export const PREVIEW_MIN_WIDTH = 340;
export const PREVIEW_GAP = 16;
/** 并排时明细与预览按 2.3 : 1 分，各自不小于上面的最小宽度 */
export const SIDE_GRID = `minmax(${ITEMS_MIN_WIDTH}px, 2.3fr) minmax(${PREVIEW_MIN_WIDTH}px, 1fr)`;
/** 预览能并排的最小版面宽度 */
export const SIDE_MIN_WIDTH = ITEMS_MIN_WIDTH + PREVIEW_GAP + PREVIEW_MIN_WIDTH;
/** 型号明细卡左右内边距（24 × 2） */
const ITEMS_CARD_PADDING = 48;
/** 勾选列（32）与展开列（48）：antd 自动加的两列，不在列定义里 */
const ITEMS_EXTRA_COLUMNS = 80;

/**
 * @param width 版面宽度（还没量到时为 0：按窄版面、紧凑列处理）
 * @param previewOpen 本机记住的「显示预览」偏好，只管宽版面是否并排展开
 * @param fullColumnsWidth 完整列的列宽合计（tableScrollX）
 */
export const quoteEditLayout = (
  width: number,
  previewOpen: boolean,
  fullColumnsWidth: number,
) => {
  const canSide = width >= SIDE_MIN_WIDTH;
  const side = canSide && previewOpen;
  const avail = width - PREVIEW_GAP;
  const main = side
    ? Math.max(
        ITEMS_MIN_WIDTH,
        avail - Math.max(PREVIEW_MIN_WIDTH, avail / 3.3),
      )
    : width;
  const compact =
    main - ITEMS_CARD_PADDING < fullColumnsWidth + ITEMS_EXTRA_COLUMNS;
  return { canSide, side, compact };
};
