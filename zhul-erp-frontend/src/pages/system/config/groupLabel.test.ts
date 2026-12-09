import {
  displayGroup,
  GROUP_OPTIONS,
  groupLabel,
  groupRank,
} from './groupLabel';

describe('groupLabel', () => {
  it('内置配置的英文代码显示为 2 个字的中文名', () => {
    for (const code of [
      'customer',
      'inquiry',
      'quotation',
      'document',
      'sales',
      'purchase',
      'supply',
      'product',
      'finance',
      'inventory',
      'sys',
    ]) {
      expect(Array.from(groupLabel(code))).toHaveLength(2);
    }
    expect(groupLabel('sys')).toBe('系统');
    expect(groupLabel('inquiry')).toBe('询价');
  });

  it('自定义配置的分组也存代码，显示为 2 个字', () => {
    expect(GROUP_OPTIONS).toEqual(['basic', 'security', 'mail', 'custom']);
    for (const g of GROUP_OPTIONS) {
      expect(g).toMatch(/^[a-z]+$/);
      expect(Array.from(groupLabel(g))).toHaveLength(2);
    }
    expect(groupLabel('custom')).toBe('其他');
  });

  it('对照表里没有的值原样显示', () => {
    expect(groupLabel('warehouse')).toBe('warehouse');
  });

  it('新增自定义配置不能选系统分组', () => {
    expect(GROUP_OPTIONS).not.toContain('sys');
  });

  it('设置页上单据、商品、供应并进「基础」，其余分组不变（UI-139 第 8 批 R56）', () => {
    expect(
      ['document', 'product', 'supply', 'basic'].map(displayGroup),
    ).toEqual(['basic', 'basic', 'basic', 'basic']);
    expect(displayGroup('inquiry')).toBe('inquiry');
    expect(displayGroup('warehouse')).toBe('warehouse');
  });

  it('节按业务流程排，其他已有分组和不认识的排在「系统」前，「系统」最后', () => {
    const order = [
      'sys',
      'custom',
      'warehouse',
      'video',
      'basic',
      'finance',
      'purchase',
      'sales',
      'quotation',
      'inquiry',
      'customer',
      'inventory',
      'security',
      'mail',
    ].sort((a, b) => groupRank(a) - groupRank(b));
    expect(order.map(groupLabel)).toEqual([
      '客户',
      '询价',
      '报价',
      '销售',
      '采购',
      '财务',
      '基础',
      '视频',
      '库存',
      '安全',
      '邮件',
      '其他',
      'warehouse',
      '系统',
    ]);
  });
});
