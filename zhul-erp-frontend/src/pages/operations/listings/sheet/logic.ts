import type { Sheet, SheetField } from './service';

/** 本次页面上勾选的确认：字段 → 看到的内容标识 */
export type Confirms = Record<string, string>;

export const isOther = (v: string) => /^others?$/i.test(v.trim());

/** 价格档、包装尺寸在卡片里显示，不进字段表 */
const IN_CARD = /^price\.\d+\.|^pack\.(weight|length|width|height)$/;

export const isMissing = (f: SheetField) =>
  f.state === 'missing' || f.state === 'error';

/** 要人工确认、还没确认的；内容变了标识就变，之前勾的不算 */
export const needConfirm = (f: SheetField, confirms: Confirms = {}) =>
  f.state === 'confirm' &&
  !f.confirmed &&
  (!f.signature || confirms[f.key] !== f.signature);

/** 产品图集：国际站最多 30 张，类型只有这三种 */
export const MAX_GALLERY = 30;
export const ALBUMS = ['产品规格', '场景图', '细节实拍'];
export interface GalleryPick {
  media: string;
  album: string;
}

export const galleryOf = (sheet: Sheet) =>
  sheet.media
    .filter((m) => m.galleryName)
    .sort((a, b) => (a.galleryName ?? '').localeCompare(b.galleryName ?? ''));

/** 按来源一次确认的两种填法 */
export const FILLS = [
  { key: 'similar', title: '参考类似产品填写', short: '参考类似产品' },
  { key: 'other', title: '没有资料，填了 Other', short: '没有资料填 Other' },
] as const;

/** 只把标识还对得上的确认带回后端 */
export const validConfirms = (fields: SheetField[], confirms: Confirms) =>
  Object.fromEntries(
    fields
      .filter((f) => f.signature && confirms[f.key] === f.signature)
      .map((f) => [f.key, confirms[f.key]]),
  );

/** 一行：单个字段，或成对的「属性名 + 属性值」「问题 + 答案」 */
export interface SheetRow {
  key: string;
  fields: SheetField[];
  /** 成对时为行号 */
  pair?: number;
}

const PAIR = /^(custom|faq)\.(\d+)\.(name|value|q|a)$/;

export const rowsOf = (sheet: Sheet, step: string): SheetRow[] => {
  const rows: SheetRow[] = [];
  for (const f of sheet.fields) {
    if (
      f.step !== step ||
      f.internal ||
      f.key === 'images' ||
      IN_CARD.test(f.key)
    )
      continue;
    const m = PAIR.exec(f.key);
    if (!m) {
      rows.push({ key: f.key, fields: [f] });
      continue;
    }
    const key = `${m[1]}.${m[2]}`;
    const row = rows.find((r) => r.key === key);
    if (row) row.fields.push(f);
    else rows.push({ key, fields: [f], pair: Number(m[2]) });
  }
  return rows;
};

/** 可以自己加行的内容：前缀 → 所在步骤里的叫法和上限 */
const ADD: Record<string, { label: string; keys: [string, string][] }> = {
  custom: {
    label: '添加属性',
    keys: [
      ['name', '属性名'],
      ['value', '属性值'],
    ],
  },
  faq: {
    label: '添加问答',
    keys: [
      ['q', '问题'],
      ['a', '答案'],
    ],
  },
};

const MAX: Record<string, Record<string, number>> = {
  alibaba: { custom: 10, faq: 8 },
  mic: { custom: 20, faq: 10 },
};

export interface AddRow {
  label: string;
  keys: { key: string; label: string; area: boolean }[];
}

/** 这一步能加的一行；已到平台上限时没有 */
export const addRowOf = (
  sheet: Sheet,
  platform: string,
  step: string,
): AddRow | undefined => {
  const prefix =
    step === 'custom' ? 'custom' : step === 'detail' ? 'faq' : undefined;
  if (!prefix) return undefined;
  const used = rowsOf(sheet, step)
    .filter((r) => r.pair !== undefined)
    .map((r) => r.pair as number);
  const next = Math.max(0, ...used) + 1;
  if (next > (MAX[platform]?.[prefix] ?? 0)) return undefined;
  return {
    label: ADD[prefix].label,
    keys: ADD[prefix].keys.map(([k, label]) => ({
      key: `${prefix}.${next}.${k}`,
      label,
      area: k === 'a',
    })),
  };
};

/** 每一步的缺项数、待确认数 */
export const stepCounts = (
  sheet: Sheet,
  step: string,
  confirms: Confirms = {},
) => {
  const list = sheet.fields.filter((f) => f.step === step);
  return {
    missing: list.filter(isMissing).length,
    confirm: list.filter((f) => needConfirm(f, confirms)).length,
  };
};

/** 打开时停在第一个有缺项的步骤，其次是有待确认的 */
export const firstStep = (sheet: Sheet) =>
  sheet.steps.find((s) => stepCounts(sheet, s.key).missing > 0)?.key ??
  sheet.steps.find((s) => stepCounts(sheet, s.key).confirm > 0)?.key ??
  sheet.steps[0]?.key;

export const tierText = (sheet: Sheet) =>
  sheet.price?.tiers.length
    ? `USD ${sheet.price.tiers.map((t) => t.price).join(' / ')}`
    : '';
