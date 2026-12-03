import { categoryLabel } from './categoryName';

describe('categoryLabel', () => {
  it('有中文名时用中文名', () => {
    expect(
      categoryLabel({
        categoryNameZh: 'PLC 与控制器',
        categoryName: 'PLC & Controllers',
      }),
    ).toBe('PLC 与控制器');
  });

  it('中文名为空或缺失时用英文名', () => {
    expect(categoryLabel({ categoryNameZh: '', categoryName: 'Sensors' })).toBe(
      'Sensors',
    );
    expect(categoryLabel({ categoryName: 'Sensors' })).toBe('Sensors');
    expect(
      categoryLabel({ categoryNameZh: null, categoryName: 'Sensors' }),
    ).toBe('Sensors');
  });

  it('对象为空或两个名字都没有时返回空串', () => {
    expect(categoryLabel(undefined)).toBe('');
    expect(categoryLabel(null)).toBe('');
    expect(categoryLabel({})).toBe('');
  });
});
