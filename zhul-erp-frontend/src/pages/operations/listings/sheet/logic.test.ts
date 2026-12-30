import { mergeOptions } from '../../listing-settings/CategoryTab';
import { withParent } from '../../listing-settings/service';
import { leadText } from '../../listing-settings/TemplateTab';
import { taskState } from '../components';
import {
  addRowOf,
  firstStep,
  needConfirm,
  rowsOf,
  stepCounts,
  validConfirms,
} from './logic';

type ListingTask = import('../service').ListingTask;
type Sheet = import('./service').Sheet;
type SheetField = import('./service').SheetField;

jest.mock('@umijs/max', () => ({
  Link: () => null,
  history: { push: jest.fn() },
  request: jest.fn(),
  useAccess: () => ({}),
}));

const field = (key: string, over: Partial<SheetField> = {}): SheetField => ({
  key,
  step: 'attrs',
  label: key,
  action: 'copy',
  values: ['x'],
  required: false,
  state: 'ok',
  confirmed: false,
  manual: false,
  ai: false,
  internal: false,
  ...over,
});
const sheet = (fields: SheetField[]) =>
  ({
    taskId: 1,
    steps: [
      { key: 'attrs', title: '平台属性' },
      { key: 'custom', title: '自定义属性' },
      { key: 'price', title: '价格与库存' },
    ],
    fields,
  }) as unknown as Sheet;

describe('发品单', () => {
  it('确认只认看到的内容：标识变了要重新确认，也不带回后端', () => {
    const f = field('attr.v', { state: 'confirm', signature: 'b' });
    expect(needConfirm(f, {})).toBe(true);
    expect(needConfirm(f, { 'attr.v': 'a' })).toBe(true);
    expect(needConfirm(f, { 'attr.v': 'b' })).toBe(false);
    expect(validConfirms([f], { 'attr.v': 'a' })).toEqual({});
    expect(validConfirms([f], { 'attr.v': 'b' })).toEqual({ 'attr.v': 'b' });
  });

  it('价格档、包装尺寸、汇总项不进字段表；成对的内容合成一行', () => {
    const s = sheet([
      field('custom.1.name', { step: 'custom' }),
      field('custom.1.value', { step: 'custom' }),
      field('price', { step: 'price', internal: true }),
      field('price.1.usd', { step: 'price' }),
      field('stock', { step: 'price' }),
    ]);
    expect(rowsOf(s, 'price').map((r) => r.key)).toEqual(['stock']);
    expect(rowsOf(s, 'custom')).toHaveLength(1);
    expect(rowsOf(s, 'custom')[0].fields).toHaveLength(2);
  });

  it('加行接着最大的序号，到平台上限就不能再加', () => {
    const s = sheet([
      field('custom.9.name', { step: 'custom' }),
      field('custom.9.value', { step: 'custom' }),
    ]);
    expect(addRowOf(s, 'alibaba', 'custom')?.keys[0].key).toBe(
      'custom.10.name',
    );
    s.fields.push(field('custom.10.name', { step: 'custom' }));
    expect(addRowOf(s, 'alibaba', 'custom')).toBeUndefined();
    expect(addRowOf(s, 'mic', 'custom')?.keys[0].key).toBe('custom.11.name');
    expect(addRowOf(s, 'alibaba', 'attrs')).toBeUndefined();
  });

  it('先停在有缺项的步骤，再到有待确认的', () => {
    const wait = field('a', { state: 'confirm', signature: '1' });
    const miss = field('b', { step: 'price', state: 'missing' });
    expect(firstStep(sheet([wait, miss]))).toBe('price');
    expect(firstStep(sheet([wait]))).toBe('attrs');
    expect(stepCounts(sheet([wait]), 'attrs', { a: '1' })).toEqual({
      missing: 0,
      confirm: 0,
    });
  });
});

describe('列表状态', () => {
  const task = (over: Partial<ListingTask>) =>
    taskState({ status: 1, sheetMode: 'ready', ...over } as ListingTask)[1];
  it('待发布的任务按发品单进度显示，没有发品单的照旧', () => {
    expect(task({})).toBe('未开始');
    expect(task({ sheetStatus: 1, sheetMissing: 3 })).toBe('待完善 · 缺 3');
    expect(task({ sheetStatus: 2 })).toBe('待审核');
    expect(task({ sheetStatus: 2, sheetProblem: true })).toBe('有问题');
    expect(task({ sheetStatus: 3 })).toBe('已审核 · 待领取');
    expect(task({ sheetStatus: 3, claimedByName: '示例' })).toBe('发布中');
    expect(task({ sheetMode: 'pending' })).toBe('类目待补');
    expect(task({ sheetMode: 'none' })).toBe('待发布');
    expect(task({ status: 7 })).toBe('待核实');
    expect(task({ status: 2 })).toBe('已发布');
  });
});

describe('发品设置', () => {
  it('删掉的选项改为停用，不丢原文；重新写回来就启用', () => {
    const before = [
      { value: 'A ', disabled: false },
      { value: 'B', disabled: true },
    ].map((o) => ({ ...o, value: o.value.trim() }));
    expect(mergeOptions('B\nC\nC\n', before)).toEqual([
      { value: 'B', disabled: false },
      { value: 'C', disabled: false },
      { value: 'A', disabled: true },
    ]);
  });
  it('二级品类没有单独设置时用一级的', () => {
    const ids = { 1: 'a', 2: 'b' };
    expect(withParent(ids, { erpCategoryId: 2, parentId: 1 })).toBe('b');
    expect(withParent(ids, { erpCategoryId: 3, parentId: 1 })).toBe('a');
    expect(withParent(ids, { erpCategoryId: 3 })).toBeUndefined();
  });
  it('发货期写成区间', () => {
    expect(
      leadText([
        { maxQty: 5, days: 7 },
        { maxQty: 20, days: 12 },
      ]),
    ).toBe('1–5 件 7 天；6–20 件 12 天');
  });
});
