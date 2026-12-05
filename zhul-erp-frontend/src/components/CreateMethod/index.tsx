import { Check } from 'lucide-react';
import React from 'react';
import { Pill } from '@/components/Pill';
import { useAppTheme } from '@/theme/AppTheme';
import { choiceCard } from '@/theme/selection';

/**
 * 新建向导的公共部件（UI-139 C18）：新建报价单、新建销售订单原来各写一份「选择创建方式」，
 * 一个有步骤条、一个没有，步骤条做成三个灰底标签不像步骤，「下一步」一个带箭头一个不带，选项卡片的图标、勾、单选圈也不同。
 * - WizardSteps：抽屉顶部的步骤指示，编号圆点 + 步骤名，当前步主题色实底，已完成主题色实底加对勾，未到的中性；
 * - MethodCards：创建方式选项，整张卡片点选（choiceCard），右侧单选圈，读屏按单选组念；
 * - RadioDot：单选圈，列表里整行点选（如按 PI 创建时选一张 PI）也用它。
 * 页脚「下一步」用文字按钮，不加箭头图标；「上一步」在页脚左侧。
 */

/**
 * 单选圈：选中时主题色粗边（与 antd Radio 同形），未选中灰边。
 * 不自带外边距，由所在位置决定对齐：卡片右侧（MethodCards）或列表行首列靠左（与 antd Radio 在行首一致）。
 * display:block：放在普通 span 里（MethodCards）时宽高也生效，不缩成一条竖线。
 */
export const RadioDot: React.FC<{ on: boolean }> = ({ on }) => {
  const { palette } = useAppTheme();
  return (
    <span
      aria-hidden
      style={{
        display: 'block',
        width: 16,
        height: 16,
        borderRadius: 8,
        flex: 'none',
        boxSizing: 'border-box',
        border: `${on ? 5 : 1.5}px solid ${on ? palette.link : palette.mute}`,
        background: palette.card,
      }}
    />
  );
};

/** 向导步骤指示：current 从 1 开始 */
export const WizardSteps: React.FC<{
  steps: string[];
  current: number;
  style?: React.CSSProperties;
}> = ({ steps, current, style }) => {
  const { palette } = useAppTheme();
  return (
    <ol
      aria-label="步骤"
      style={{
        display: 'flex',
        flexWrap: 'wrap',
        alignItems: 'center',
        gap: '8px 12px',
        margin: '0 0 16px',
        padding: 0,
        listStyle: 'none',
        ...style,
      }}
    >
      {steps.map((s, i) => {
        const n = i + 1;
        const done = n < current;
        const on = n === current;
        return (
          <li
            key={s}
            aria-current={on ? 'step' : undefined}
            style={{ display: 'flex', alignItems: 'center', gap: 8 }}
          >
            {i > 0 && (
              <span
                aria-hidden
                style={{
                  width: 24,
                  height: 1,
                  marginRight: 4,
                  background: done || on ? palette.link : palette.hairline,
                }}
              />
            )}
            <span
              aria-hidden
              className="num"
              style={{
                width: 20,
                height: 20,
                borderRadius: 10,
                flex: 'none',
                display: 'inline-grid',
                placeItems: 'center',
                fontSize: 12,
                fontWeight: 600,
                background: done || on ? palette.primary : palette.neutralSoft,
                color: done || on ? palette.onPrimary : palette.sub,
              }}
            >
              {done ? <Check size={12} strokeWidth={3} /> : n}
            </span>
            <span
              style={{
                fontSize: 14,
                whiteSpace: 'nowrap',
                fontWeight: on ? 600 : 400,
                color: on ? palette.ink : palette.sub,
              }}
            >
              {s}
            </span>
          </li>
        );
      })}
    </ol>
  );
};

export interface MethodOption<K extends string> {
  key: K;
  icon: React.ReactNode;
  title: string;
  /** 一句话：什么情况下用这个方式 */
  description: string;
  /** 要点，每条一行 */
  points?: string[];
  /** 不能选时写原因（如「没有权限」），卡片置灰 */
  disabledReason?: string;
}

/** 创建方式选项：一列卡片，单选 */
export function MethodCards<K extends string>({
  options,
  value,
  onChange,
  label = '创建方式',
}: {
  options: MethodOption<K>[];
  value: K;
  onChange: (key: K) => void;
  /** 读屏念的分组名 */
  label?: string;
}) {
  const { palette } = useAppTheme();
  return (
    <div
      role="radiogroup"
      aria-label={label}
      style={{ display: 'grid', gap: 12 }}
    >
      {options.map((o) => {
        const on = value === o.key;
        const disabled = !!o.disabledReason;
        return (
          // biome-ignore lint/a11y/useSemanticElements: 自绘的卡片式单选，按 ARIA radio 模式实现（role、aria-checked、方向键切换）
          <button
            type="button"
            key={o.key}
            role="radio"
            aria-checked={on}
            // 组内只有选中的一项在 Tab 顺序里，方向键切换（ARIA radio 模式）
            tabIndex={on ? 0 : -1}
            disabled={disabled}
            onClick={() => onChange(o.key)}
            onKeyDown={(e) => {
              const step =
                e.key === 'ArrowDown' || e.key === 'ArrowRight'
                  ? 1
                  : e.key === 'ArrowUp' || e.key === 'ArrowLeft'
                    ? -1
                    : 0;
              const usable = options.filter((x) => !x.disabledReason);
              const i = usable.findIndex((x) => x.key === o.key);
              if (!step || i < 0 || usable.length < 2) return;
              e.preventDefault();
              const next = usable[(i + step + usable.length) % usable.length];
              onChange(next.key);
              const group = e.currentTarget.parentElement;
              group
                ?.querySelectorAll<HTMLElement>('[role="radio"]')
                [options.indexOf(next)]?.focus();
            }}
            style={{
              all: 'unset',
              boxSizing: 'border-box',
              display: 'flex',
              alignItems: 'flex-start',
              gap: 14,
              padding: '16px 18px',
              borderRadius: 14,
              cursor: disabled ? 'not-allowed' : 'pointer',
              opacity: disabled ? 0.6 : 1,
              ...choiceCard(palette, on, { bg: palette.inset }),
              transition:
                'border-color 150ms ease-out, box-shadow 150ms ease-out',
            }}
          >
            <span
              aria-hidden
              className="zhul-card"
              style={{
                width: 40,
                height: 40,
                flex: 'none',
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                fontSize: 20,
                color: on ? palette.link : palette.sub,
              }}
            >
              {o.icon}
            </span>
            <span style={{ flex: 1, minWidth: 0 }}>
              <span
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 8,
                  fontSize: 16,
                  fontWeight: 600,
                  color: palette.ink,
                }}
              >
                {o.title}
                {o.disabledReason && (
                  <Pill tone="mute">{o.disabledReason}</Pill>
                )}
              </span>
              <span
                style={{
                  display: 'block',
                  margin: '4px 0 8px',
                  fontSize: 13,
                  color: palette.sub,
                }}
              >
                {o.description}
              </span>
              {o.points?.map((p) => (
                <span
                  key={p}
                  style={{
                    display: 'flex',
                    alignItems: 'baseline',
                    gap: 8,
                    fontSize: 13,
                    lineHeight: '22px',
                    color: palette.sub,
                  }}
                >
                  <Check
                    size="1em"
                    aria-hidden
                    style={{
                      flex: 'none',
                      alignSelf: 'center',
                      color: on ? palette.link : palette.mute,
                    }}
                  />
                  {p}
                </span>
              ))}
            </span>
            <span style={{ alignSelf: 'center' }}>
              <RadioDot on={on} />
            </span>
          </button>
        );
      })}
    </div>
  );
}
