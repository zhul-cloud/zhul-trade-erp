import { editsOf, emptyDraft, issuesOf, issueText, viewRows } from './review';
import { type ChatLine, type ChatReview, dateOptions } from './service';

const line = (seq: number, over: Partial<ChatLine> = {}): ChatLine => ({
  seq,
  direction: 1,
  type: 1,
  content: `m${seq}`,
  ...over,
});
const review = (over: Partial<ChatReview> = {}): ChatReview => ({
  contactMatched: true,
  messages: [
    line(1, { group: 1, time: '22:42' }),
    line(2, { group: 2, time: '00:46' }),
    line(3, { group: 2, time: '00:51' }),
    line(4, { date: '2026-12-13', time: '10:48', unclear: true }),
  ],
  groups: [
    { id: 1, reason: 'TOP', count: 1, hint: '2026-12-11' },
    { id: 2, reason: 'CROSS', count: 2, prevTime: '22:42', time: '00:46' },
  ],
  skippedCount: 0,
  ...over,
});
const SHOT = '2026-12-21';

describe('日期选项', () => {
  const opts = (
    reason: 'TOP' | 'CROSS' | 'GAP',
    hint?: string,
    prev?: string,
    next?: string,
  ) => dateOptions({ reason, hint }, prev, next, SHOT);
  it('开头：悬浮日期的前一天和当天', () =>
    expect(opts('TOP', '2026-12-11')).toEqual(['2026-12-10', '2026-12-11']));
  it('跨天：从前一组次日起', () =>
    expect(opts('CROSS', undefined, '2026-12-10')).toEqual([
      '2026-12-11',
      '2026-12-12',
    ]));
  it('接不上：从前一组当天起', () =>
    expect(opts('GAP', undefined, '2026-12-10')).toEqual([
      '2026-12-10',
      '2026-12-11',
    ]));
  it('没有任何参考：截图日期和前一天', () =>
    expect(opts('TOP')).toEqual(['2026-12-20', '2026-12-21']));
  it('不晚于截图日期，也不晚于后面已知的日期；跨年照常', () => {
    expect(opts('CROSS', undefined, '2026-12-20')).toEqual(['2026-12-21']);
    expect(opts('GAP', undefined, '2026-12-13', '2026-12-13')).toEqual([
      '2026-12-13',
    ]);
    expect(
      dateOptions({ reason: 'CROSS' }, '2025-12-31', undefined, SHOT),
    ).toEqual(['2026-01-01', '2026-01-02']);
  });
});

describe('核对改动', () => {
  it('每组问一次日期，看不清的只提醒', () => {
    const d = emptyDraft();
    const issues = issuesOf(viewRows(review(), d, SHOT), d);
    expect(issueText(issues)).toBe('2 处日期、1 条看不清');
  });

  it('选了前一组后，后一组的选项跟着变，整组带上日期', () => {
    const d = { ...emptyDraft(), days: { 1: '2026-12-10' } };
    const rows = viewRows(review(), d, SHOT);
    expect(rows[0].date).toBe('2026-12-10');
    expect(rows[1].head?.options).toEqual(['2026-12-11', '2026-12-12']);
    const done = { ...d, days: { ...d.days, 2: '2026-12-11' } };
    const after = viewRows(review(), done, SHOT);
    expect(after.map((r) => r.date)).toEqual([
      '2026-12-10',
      '2026-12-11',
      '2026-12-11',
      '2026-12-13',
    ]);
    expect(issuesOf(after, done).map((i) => i.kind)).toEqual(['unclear']);
  });

  it('组里单独填过日期、删掉的不再等；都没了就不问', () => {
    const d = {
      ...emptyDraft(),
      edits: { 2: { date: '2026-12-12' } },
      deleted: [1],
    };
    const rows = viewRows(review(), d, SHOT);
    expect(rows.map((r) => r.seq)).toEqual([2, 3, 4]);
    expect(rows[0].head).toBeUndefined();
    expect(rows[1].head).toMatchObject({ id: 2, count: 1 });
  });

  it('只提交改过的，每条带完整值；没动过的不提交', () => {
    const r = review();
    const d = {
      ...emptyDraft(),
      days: { 1: '2026-12-10', 2: '2026-12-11' },
      edits: { 4: { content: 'USD 264' } },
    };
    expect(editsOf(r, viewRows(r, d, SHOT))).toEqual([
      expect.objectContaining({ seq: 1, date: '2026-12-10', content: 'm1' }),
      expect.objectContaining({ seq: 2, date: '2026-12-11' }),
      expect.objectContaining({ seq: 3, date: '2026-12-11' }),
      {
        seq: 4,
        direction: 1,
        date: '2026-12-13',
        time: '10:48',
        content: 'USD 264',
      },
    ]);
    expect(
      editsOf(r, viewRows(r, emptyDraft(), SHOT)).filter((e) => e.seq === 4),
    ).toEqual([]);
  });

  it('分不清谁说的、可能重复的各算一处；看过说没问题就去掉', () => {
    const r = review({
      groups: [],
      messages: [
        line(1, { direction: 0, date: '2026-12-08' }),
        line(2, { maybeDuplicate: true, date: '2026-12-08' }),
      ],
    });
    const d = emptyDraft();
    expect(issuesOf(viewRows(r, d), d).map((i) => i.kind)).toEqual([
      'who',
      'dup',
    ]);
    const ok = { ...d, checked: [2], edits: { 1: { direction: 2 } } };
    expect(issuesOf(viewRows(r, ok), ok)).toEqual([]);
  });
});
