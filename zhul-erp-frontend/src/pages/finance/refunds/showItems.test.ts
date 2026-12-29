import type { RefundRequestItem } from './service';
import { showRefundItems } from './showItems';

const line = (x: Partial<RefundRequestItem>): RefundRequestItem => ({
  id: 1,
  lineType: 2,
  itemName: '退款',
  amount: 100,
  ...x,
});

describe('showRefundItems', () => {
  it('没有明细不显示', () => {
    expect(showRefundItems([], '质量问题')).toBe(false);
  });

  it('后端占位行（退款、余额提现、原因名称，没有说明）不显示', () => {
    expect(
      showRefundItems([line({ itemName: '退款', note: '' })], '质量问题'),
    ).toBe(false);
    expect(showRefundItems([line({ itemName: '余额提现' })])).toBe(false);
    expect(showRefundItems([line({ itemName: '质量问题' })], '质量问题')).toBe(
      false,
    );
  });

  it('单个手填分项仍显示', () => {
    expect(
      showRefundItems([line({ itemName: '多收运费退还' })], '质量问题'),
    ).toBe(true);
  });

  it('占位名称但写了说明仍显示', () => {
    expect(
      showRefundItems(
        [line({ itemName: '退款', note: '客户要求退回差价' })],
        '质量问题',
      ),
    ).toBe(true);
  });

  it('有型号行或多行时显示', () => {
    expect(
      showRefundItems([line({ lineType: 1, itemName: 'ABC-1' })], '质量问题'),
    ).toBe(true);
    expect(
      showRefundItems(
        [line({}), line({ id: 2, itemName: '运费' })],
        '质量问题',
      ),
    ).toBe(true);
  });

  it('不再发货的型号行显示', () => {
    expect(
      showRefundItems([line({ lineType: 3, itemName: 'A-1' })], '少发'),
    ).toBe(true);
  });
});
