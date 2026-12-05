import { relatedRows } from './components';

const po = (status: number, statusName: string) => ({
  type: 'PO',
  id: 1,
  no: 'PO1',
  status,
  statusName,
});

describe('relatedRows 采购订单状态色（和采购订单详情页头一致）', () => {
  it('已下单按发货进度名称取色', () => {
    const tones = relatedRows([
      po(2, '未发货'),
      po(2, '部分发货'),
      po(2, '已发货'),
      po(2, '已入库'),
    ]).map((r) => r.tone);
    expect(tones).toEqual(['gray', 'accent', 'violet', 'green']);
  });

  it('草稿、已取消、已下单（没有进度）按单据状态取色', () => {
    const tones = relatedRows([
      po(1, '草稿'),
      po(3, '已取消'),
      po(2, '已下单'),
    ]).map((r) => r.tone);
    expect(tones).toEqual(['gray', 'mute', 'green']);
  });

  it('其他单据按类型的状态色，没有状态时不显示', () => {
    const rows = relatedRows([
      { type: 'GR', id: 2, no: 'GR1', status: 2, statusName: '已作废' },
      { type: 'RR', id: 3, no: 'RR1' },
    ]);
    expect(rows[0]).toMatchObject({ label: '采购入库单', tone: 'mute' });
    expect(rows[1]).toMatchObject({
      label: '退货入库单',
      tone: undefined,
      href: '/warehouse/returns/3',
    });
  });
});
