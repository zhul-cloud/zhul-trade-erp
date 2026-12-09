import {
  ITEMS_MIN_WIDTH,
  PREVIEW_MIN_WIDTH,
  quoteEditLayout,
  SIDE_GRID,
  SIDE_MIN_WIDTH,
} from './previewLayout';

// 完整列合计（# 44、型号 · 品牌 240、货况 · 货期 140、质保 100、数量 84、采购成本价 130、定价方式 190、售价 150、小计 130、净利润 130、删除 44）
const FULL = 1382;
// 紧凑列合计（# 44、型号 170 起、数量 68、采购成本价 116、定价方式 150、售价 132、小计 · 净利润 124、删除 44）
const COMPACT = 848;

describe('报价编辑态版面（R54）', () => {
  it('并排门槛是明细最小宽度 + 间距 + 预览 340', () => {
    expect(SIDE_MIN_WIDTH).toBe(ITEMS_MIN_WIDTH + 16 + PREVIEW_MIN_WIDTH);
    expect(SIDE_GRID).toBe('minmax(980px, 2.3fr) minmax(340px, 1fr)');
    // 紧凑列加勾选、展开两列和卡片内边距放得进明细最小宽度
    expect(COMPACT + 80 + 48).toBeLessThanOrEqual(ITEMS_MIN_WIDTH);
  });

  it('还没量到宽度时按窄版面、紧凑列', () => {
    expect(quoteEditLayout(0, true, FULL)).toEqual({
      canSide: false,
      side: false,
      compact: true,
    });
  });

  it('1366 下版面约 1003：预览收进抽屉，明细用紧凑列；偏好不让窄版面并排', () => {
    expect(quoteEditLayout(1003, true, FULL)).toEqual({
      canSide: false,
      side: false,
      compact: true,
    });
    expect(quoteEditLayout(SIDE_MIN_WIDTH - 1, true, FULL).side).toBe(false);
  });

  it('放得下明细最小宽度加预览时才并排，并排时明细用紧凑列', () => {
    expect(quoteEditLayout(SIDE_MIN_WIDTH, true, FULL)).toEqual({
      canSide: true,
      side: true,
      compact: true,
    });
    expect(quoteEditLayout(1600, true, FULL)).toEqual({
      canSide: true,
      side: true,
      compact: true,
    });
  });

  it('宽版面收起预览：放得下完整列才用完整列', () => {
    expect(quoteEditLayout(1600, false, FULL)).toEqual({
      canSide: true,
      side: false,
      compact: false,
    });
    // 明细卡内宽 = 版面 − 48，要放下完整列 + 勾选、展开两列（80）
    expect(quoteEditLayout(FULL + 80 + 48, false, FULL).compact).toBe(false);
    expect(quoteEditLayout(FULL + 80 + 47, false, FULL).compact).toBe(true);
  });

  it('并排时预览按 2.3 : 1 分到更宽，明细宽到放得下完整列时仍可用完整列', () => {
    // 版面 2400：明细 (2400 − 16) × 2.3 / 3.3 ≈ 1662，减内边距 48 仍放得下完整列
    expect(quoteEditLayout(2400, true, FULL)).toEqual({
      canSide: true,
      side: true,
      compact: false,
    });
  });
});
