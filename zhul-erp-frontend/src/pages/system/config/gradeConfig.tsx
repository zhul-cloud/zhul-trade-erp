import { Form, InputNumber } from 'antd';
import React from 'react';
import { useAppTheme } from '@/theme/AppTheme';

/**
 * 客户经营等级参数（customer.grade.*）：库里是逗号串，界面按段输入，保存前校验个数、范围和顺序。
 * 规则与后端 CustomerGradeSettings.check 一致，口径来自 RfmCalculator：
 * R 是天数上限、从小到大；F、M 是下限、从大到小；分界 S>A>B 在 1–5 分之间；权重加起来等于 1；跟进间隔 S≤A≤B≤C。
 */
type Order = 'asc' | 'ascOrEqual' | 'desc' | 'any';

interface GradeRule {
  /** 提示里的名称，与后端一致 */
  label: string;
  /** 每一段的小标题 */
  parts: string[];
  min: number;
  max?: number;
  order: Order;
  integer: boolean;
  unit?: string;
  /** 框内前缀：≤ 表示上限，≥ 表示下限（R50 推荐方案，「5 分 ≤ 30 天」直接读得懂） */
  cmp?: '≤' | '≥';
  /** 输入框下方的填写说明 */
  hint: string;
}

export const GRADE_RULES: Record<string, GradeRule> = {
  'customer.grade.recency-days': {
    label: 'R 分界（天）',
    parts: ['5 分', '4 分', '3 分', '2 分'],
    min: 1,
    order: 'asc',
    integer: true,
    unit: '天',
    cmp: '≤',
    hint: '距最近订单不超过这个天数得对应分数，超过最后一个得 1 分；从小到大填',
  },
  'customer.grade.frequency-orders': {
    label: 'F 分界（单）',
    parts: ['5 分', '4 分', '3 分', '2 分'],
    // 最后一档至少 1 单，0 单才是 1 分（与后端 CustomerGradeSettings 一致）
    min: 1,
    order: 'desc',
    integer: true,
    unit: '单',
    cmp: '≥',
    hint: '近 12 个月订单数达到这个数得对应分数，都达不到得 1 分；从大到小填',
  },
  'customer.grade.monetary-usd': {
    label: 'M 分界（美元）',
    parts: ['5 分', '4 分', '3 分', '2 分'],
    // 最后一档要大于 0，没有销售额才是 1 分
    min: 0.01,
    order: 'desc',
    integer: false,
    unit: '美元',
    cmp: '≥',
    hint: '近 12 个月销售额（美元）达到这个数得对应分数，都达不到得 1 分；从大到小填',
  },
  'customer.grade.weights': {
    label: '权重 R,F,M',
    parts: ['R', 'F', 'M'],
    min: 0,
    max: 1,
    order: 'any',
    integer: false,
    hint: '综合分数 = R×权重 + F×权重 + M×权重；三个权重加起来要等于 1',
  },
  'customer.grade.cutoffs': {
    label: '等级分界 S,A,B',
    parts: ['S', 'A', 'B'],
    min: 1,
    max: 5,
    order: 'desc',
    integer: false,
    cmp: '≥',
    hint: '综合分数不低于分界即为该等级，其余为 C；在 1–5 分之间从大到小填',
  },
  'customer.grade.follow-days': {
    label: '建议跟进间隔（天）',
    parts: ['S', 'A', 'B', 'C'],
    min: 1,
    order: 'ascOrEqual',
    integer: true,
    unit: '天',
    hint: '客户详情显示的建议跟进频率；等级越高间隔越短，从小到大填',
  },
};

export const isGradeKey = (key?: string) => !!key && key in GRADE_RULES;

const INT_MAX = 2147483647;

const splitCsv = (csv?: string): string[] =>
  csv == null || csv === '' ? [] : csv.split(',');

/**
 * 列表里的显示值：逗号串按段写成读得懂的一行（UI-139 第 6 批 C17：原来显示「30,90,180,365」这类机器格式）。
 * 如「5 分 ≤30 · 4 分 ≤90 · 3 分 ≤180 · 2 分 ≤365 天」「R 0.3 · F 0.4 · M 0.3」；段数对不上时返回 undefined，由调用处显示原值。
 */
export const formatGradeValue = (
  key: string,
  csv?: string,
): string | undefined => {
  const rule = GRADE_RULES[key];
  const parts = splitCsv(csv).map((x) => x.trim());
  if (!rule || parts.length !== rule.parts.length) return undefined;
  const text = parts
    .map((v, i) => `${rule.parts[i]} ${rule.cmp ?? ''}${v}`)
    .join(' · ');
  return rule.unit ? `${text} ${rule.unit}` : text;
};

/** 不合规时返回提示（与后端同一措辞），合规返回 undefined */
export const checkGrade = (key: string, csv?: string): string | undefined => {
  const rule = GRADE_RULES[key];
  if (!rule) return undefined;
  const parts = splitCsv(csv);
  if (parts.length !== rule.parts.length) {
    return `${rule.label}要填 ${rule.parts.length} 个数，用英文逗号分隔`;
  }
  const nums: number[] = [];
  for (let i = 0; i < parts.length; i++) {
    const t = parts[i].trim();
    const n = Number(t);
    if (t === '' || !Number.isFinite(n)) {
      return `${rule.label}第 ${i + 1} 个不是数字`;
    }
    // 与后端读取时的 Integer.parseInt 同口径：30.0、1e2、超出 int 范围的都不算整数
    if (rule.integer && !(/^[+-]?\d+$/.test(t) && Math.abs(n) <= INT_MAX))
      return `${rule.label}要填整数`;
    if (n < rule.min || (rule.max !== undefined && n > rule.max)) {
      return `${rule.label}每个数要在 ${rule.min}${
        rule.max === undefined ? ' 以上' : `–${rule.max} 之间`
      }`;
    }
    nums.push(n);
  }
  for (let i = 1; i < nums.length; i++) {
    const d = nums[i] - nums[i - 1];
    const ok =
      rule.order === 'asc'
        ? d > 0
        : rule.order === 'ascOrEqual'
          ? d >= 0
          : rule.order === 'desc'
            ? d < 0
            : true;
    if (!ok) {
      return `${rule.label}${
        rule.order === 'desc'
          ? '要从大到小填，不能相等'
          : rule.order === 'asc'
            ? '要从小到大填，不能相等'
            : '要从小到大填'
      }`;
    }
  }
  if (key === 'customer.grade.weights') {
    // 按百万分之一取整再比，避免 0.7 + 0.3 这类浮点误差
    const sum = nums.reduce((a, b) => a + Math.round(b * 1e6), 0);
    if (sum !== 1e6) {
      // sum 是整数（百万分之一），除回去的结果按最短形式显示，如 0.9
      return `权重 R,F,M 加起来要等于 1（现在是 ${sum / 1e6}）`;
    }
  }
  return undefined;
};

/** 逗号串 ↔ 多个数字框；空的段保留为空串，交给校验提示「第 N 个不是数字」 */
const SegmentsInput: React.FC<{
  rule: GradeRule;
  value?: string;
  onChange?: (v: string) => void;
}> = ({ rule, value, onChange }) => {
  const { palette: p } = useAppTheme();
  const cur = splitCsv(value);
  const parts = rule.parts.map((_, i) => cur[i]?.trim() ?? '');
  return (
    <div
      style={{
        display: 'grid',
        gridTemplateColumns: `repeat(${rule.parts.length}, minmax(0, 1fr))`,
        gap: 8,
      }}
    >
      {rule.parts.map((label, i) => (
        <div key={label} style={{ minWidth: 0 }}>
          <span
            style={{
              display: 'block',
              fontSize: 12,
              color: p.mute,
              marginBottom: 4,
            }}
          >
            {label}
          </span>
          <InputNumber
            aria-label={`${rule.label} ${label}`}
            style={{ width: '100%' }}
            min={rule.min}
            max={rule.max}
            precision={rule.integer ? 0 : undefined}
            prefix={rule.cmp}
            suffix={rule.unit}
            value={
              parts[i] === '' || !Number.isFinite(Number(parts[i]))
                ? null
                : Number(parts[i])
            }
            onChange={(v) => {
              const next = [...parts];
              next[i] = v == null ? '' : String(v);
              onChange?.(next.join(','));
            }}
          />
        </div>
      ))}
    </div>
  );
};

/** 经营等级参数的编辑框：分段输入 + 填写说明 + 与后端一致的校验 */
export const GradeValueField: React.FC<{ configKey: string; name: string }> = ({
  configKey,
  name,
}) => {
  const rule = GRADE_RULES[configKey];
  return (
    <Form.Item
      name={name}
      label="配置值"
      extra={rule.hint}
      rules={[
        {
          validator: (_, v?: string) => {
            const err = checkGrade(configKey, v);
            return err ? Promise.reject(new Error(err)) : Promise.resolve();
          },
        },
      ]}
    >
      <SegmentsInput rule={rule} />
    </Form.Item>
  );
};
