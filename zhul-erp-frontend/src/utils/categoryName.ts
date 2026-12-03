/**
 * 品类显示名（全站用词表「品牌、品类」）：系统内一律中文名优先，没有中文名时用英文名；英文名只在
 * 对外场景（独立站、对客单据）和品类管理的副文字里出现。列表、详情、下拉选项都用这个函数，
 * 不在页面里各写 `categoryNameZh || categoryName`。
 *
 * 用法：`categoryLabel(product)`、`categoryLabel(option)`；对象为空或两个名字都没有时返回空串。
 */
export const categoryLabel = (
  c?: {
    categoryNameZh?: string | null;
    categoryName?: string | null;
  } | null,
): string => c?.categoryNameZh || c?.categoryName || '';
