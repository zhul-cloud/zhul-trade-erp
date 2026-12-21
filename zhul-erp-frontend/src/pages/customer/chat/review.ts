import {
  type ChatEdit,
  type ChatLine,
  type ChatReview,
  type DateGroup,
  dateOptions,
  FROM_UNKNOWN,
} from './service';

/** 业务员在核对页做的改动 */
export interface Draft {
  /** 逐条改过的值 */
  edits: Record<number, Partial<ChatEdit>>;
  /** 每组选定的日期 */
  days: Record<number, string>;
  deleted: number[];
  /** 看不清、可能重复的，业务员看过说没问题 */
  checked: number[];
}

export const emptyDraft = (): Draft => ({
  edits: {},
  days: {},
  deleted: [],
  checked: [],
});

export interface GroupView extends DateGroup {
  /** 还在这一组里等日期的条数（删掉的、单独填过日期的不算） */
  count: number;
  day?: string;
  options: string[];
}

export interface RowView extends ChatLine {
  /** 这一条前面要显示的日期分组 */
  head?: GroupView;
}

export type IssueKind = 'date' | 'who' | 'unclear' | 'dup';
export interface Issue {
  kind: IssueKind;
  /** 页面上对应的位置 */
  anchor: string;
  /** 截图翻到哪一张 */
  image?: number;
  seq: number;
  count: number;
}

export const lineAnchor = (seq: number) => `chat-line-${seq}`;
export const groupAnchor = (id: number) => `chat-group-${id}`;

/** 识别结果叠加改动后的消息，去掉已删除的 */
export const viewRows = (
  review: Pick<ChatReview, 'messages' | 'groups'>,
  draft: Draft,
  shotDate?: string,
): RowView[] => {
  const gone = new Set(draft.deleted);
  const own = (l: ChatLine) => draft.edits[l.seq]?.date ?? l.date;
  const live = review.messages.filter((l) => !gone.has(l.seq));
  const rows: RowView[] = live.map((l) => ({
    ...l,
    ...draft.edits[l.seq],
    date: own(l) ?? (l.group != null ? draft.days[l.group] : undefined),
  }));
  for (const g of review.groups) {
    const waiting = live.flatMap((l, i) =>
      l.group === g.id && !own(l) ? [i] : [],
    );
    if (waiting.length === 0) continue;
    const first = waiting[0];
    const last = waiting[waiting.length - 1];
    const prev = rows
      .slice(0, first)
      .reverse()
      .find((r) => r.date)?.date;
    const next = rows.slice(last + 1).find((r) => r.date)?.date;
    rows[first].head = {
      ...g,
      count: waiting.length,
      day: draft.days[g.id],
      options: dateOptions(g, prev, next, shotDate),
    };
  }
  return rows;
};

/** 还要确认的地方，按页面先后。日期、谁说的不定不能保存；看不清、可能重复只提醒 */
export const issuesOf = (rows: RowView[], draft: Draft): Issue[] => {
  const seen = new Set(draft.checked);
  return rows.flatMap((r) => {
    const at = { anchor: lineAnchor(r.seq), image: r.image, seq: r.seq };
    const list: Issue[] = [];
    if (r.head && !r.head.day)
      list.push({
        ...at,
        kind: 'date',
        anchor: groupAnchor(r.head.id),
        count: r.head.count,
      });
    else if (!r.date && r.group == null)
      list.push({ ...at, kind: 'date', count: 1 });
    if (r.direction === FROM_UNKNOWN)
      list.push({ ...at, kind: 'who', count: 1 });
    if (r.unclear && !seen.has(r.seq) && !draft.edits[r.seq])
      list.push({ ...at, kind: 'unclear', count: 1 });
    if (r.maybeDuplicate && !seen.has(r.seq))
      list.push({ ...at, kind: 'dup', count: 1 });
    return list;
  });
};

const ISSUE_TEXT: [IssueKind, string][] = [
  ['date', '处日期'],
  ['who', '条分不清谁说的'],
  ['unclear', '条看不清'],
  ['dup', '条可能已上传过'],
];

/** 「2 处日期、1 条看不清」 */
export const issueText = (issues: Issue[]) =>
  ISSUE_TEXT.map(([kind, text]) => {
    const n = issues.filter((i) => i.kind === kind).length;
    return n ? `${n} ${text}` : '';
  })
    .filter(Boolean)
    .join('、');

/** 提交改过的消息：每条都是核对后的完整值 */
export const editsOf = (review: ChatReview, rows: RowView[]): ChatEdit[] => {
  const before = new Map(review.messages.map((m) => [m.seq, m]));
  return rows
    .filter((r) => {
      const o = before.get(r.seq);
      return (
        !o ||
        o.direction !== r.direction ||
        o.date !== r.date ||
        (o.time ?? '') !== (r.time ?? '') ||
        (o.content ?? '') !== (r.content ?? '')
      );
    })
    .map((r) => ({
      seq: r.seq,
      direction: r.direction,
      date: r.date,
      time: r.time,
      content: r.content,
    }));
};
