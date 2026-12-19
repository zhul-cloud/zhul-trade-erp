import { App, Select, Skeleton, Tooltip } from 'antd';
import {
  Ban,
  Bell,
  CircleCheck,
  FileText,
  TriangleAlert,
  UserPlus,
} from 'lucide-react';
import React, { useCallback, useEffect, useState } from 'react';
import { HelpTip } from '@/components/ListLayout';
import { StatusSwitch } from '@/components/StatusSwitch';
import { readBizError } from '@/pages/crm/opportunity/service';
import { ErrorHint } from '@/pages/product/components/EmptyHint';
import { useAppTheme } from '@/theme/AppTheme';
import { shortDay } from './constants';
import { type AutoClass, autoApi } from './service';

const ICONS: Record<number, React.FC<{ size?: number }>> = {
  1: Ban,
  2: Bell,
  3: FileText,
  4: UserPlus,
};
const GATES = [
  { value: 0, label: '达标才能开' },
  { value: 1, label: '无限制' },
];
const GATE_WIDTH = 124;
const SWITCH_WIDTH = 36;

const pct = (v: number) => `${v.toFixed(1)}%`;

/** 离门槛还差什么；已达标为空 */
const gap = (c: AutoClass) =>
  c.reached
    ? ''
    : [
        c.total < c.needTotal && `还差 ${c.needTotal - c.total} 条`,
        c.rate != null && c.rate < c.needRate && `准确率要到 ${c.needRate}%`,
      ]
        .filter(Boolean)
        .join('，');

/** 自动处理（原型 A1–A4）：四类各自的近 14 天手动处理统计、开启门槛与开关 */
const AutoProcess: React.FC<{ onChanged: () => void }> = ({ onChanged }) => {
  const { message, modal } = App.useApp();
  const { palette } = useAppTheme();
  const [classes, setClasses] = useState<AutoClass[]>();
  const [error, setError] = useState('');
  const [busy, setBusy] = useState<number>();

  const load = useCallback(async () => {
    setError('');
    try {
      setClasses(await autoApi.list());
    } catch (e) {
      setError(readBizError(e).message);
    }
  }, []);
  useEffect(() => {
    load();
  }, [load]);

  const run = async (c: AutoClass, fn: () => Promise<void>, ok: string) => {
    setBusy(c.code);
    try {
      await fn();
      message.success(ok);
      onChanged();
      await load();
    } catch (e) {
      message.error(readBizError(e).message);
    } finally {
      setBusy(undefined);
    }
  };

  const tile = (label: string, value: string, need: string, ok: boolean) => (
    <div
      style={{
        flex: 1,
        padding: '10px 14px',
        borderRadius: 10,
        background: palette.inset,
      }}
    >
      <div style={{ fontSize: 12, color: palette.mute }}>{label}</div>
      <div
        className="num"
        style={{
          fontSize: 20,
          fontWeight: 600,
          color: ok ? palette.ink : palette.orange,
        }}
      >
        {value}
      </div>
      <div style={{ fontSize: 12, color: palette.mute }}>{need}</div>
    </div>
  );

  const setGate = (c: AutoClass, unlimited: boolean) => {
    const save = () =>
      run(
        c,
        () => autoApi.setUnlimited(c.code, unlimited),
        unlimited ? '已改为无限制' : '已改为达标才能开',
      );
    if (!unlimited) {
      save();
      return;
    }
    modal.confirm({
      icon: null,
      width: 480,
      title: `「${c.label}」改为无限制？`,
      content: (
        <div>
          <p>不用达到条数和准确率，就能打开自动处理。</p>
          <div style={{ display: 'flex', gap: 12, marginBottom: 16 }}>
            {tile(
              '近 14 天手动处理',
              `${c.total} 条`,
              `达标要 ${c.needTotal} 条`,
              c.total >= c.needTotal,
            )}
            {tile(
              '准确率',
              c.rate == null ? '—' : pct(c.rate),
              `达标要 ${c.needRate}%`,
              c.rate != null && c.rate >= c.needRate,
            )}
          </div>
          <div style={{ fontSize: 13, color: palette.sub }}>
            没把握的线索仍留给业务员；撤销超过 10% 仍会自动关闭。
          </div>
        </div>
      ),
      okText: '改为无限制',
      cancelText: '取消',
      onOk: save,
    });
  };

  const state = (c: AutoClass) => {
    const line = (
      color: string,
      text: string,
      Icon?: React.FC<{ size?: number }>,
    ) => (
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: 4,
          fontSize: 12,
          color,
        }}
      >
        {Icon && <Icon size={12} aria-hidden />}
        {text}
      </div>
    );
    if (c.enabled)
      return line(
        palette.greenInk,
        `${[shortDay(c.enabledAt), c.enabledByName].filter(Boolean).join(' ')}开启 · 已自动处理 ${c.autoTotal} 条${
          c.autoUndone > 0
            ? `，撤销 ${c.autoUndone} 条（${pct(c.autoUndoneRate ?? 0)}）`
            : ''
        }`,
        CircleCheck,
      );
    if (c.stoppedAt)
      return line(
        palette.orange,
        `${shortDay(c.stoppedAt)} 自动关闭：自动处理 ${c.stopTotal} 条，撤销 ${c.stopUndone} 条（${pct(c.stopRate ?? 0)}）`,
        TriangleAlert,
      );
    if (c.reached)
      return line(palette.greenInk, '已达标，可以开启', CircleCheck);
    return line(palette.mute, gap(c));
  };

  const card: React.CSSProperties = {
    minWidth: 0,
    padding: 16,
    borderRadius: 12,
    border: `1px solid ${palette.hairline}`,
  };
  if (error)
    return (
      <section style={card}>
        <ErrorHint message={error} onRetry={load} />
      </section>
    );
  if (!classes)
    return (
      <section style={card}>
        <Skeleton active />
      </section>
    );

  const columnHead: React.CSSProperties = {
    flex: 'none',
    fontSize: 12,
    color: palette.mute,
  };
  return (
    <section style={card} aria-label="自动处理">
      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
        <h3
          style={{
            flex: 'none',
            margin: 0,
            fontSize: 14,
            fontWeight: 600,
            color: palette.ink,
          }}
        >
          自动处理
        </h3>
        <HelpTip
          heading="哪些线索会自动处理"
          title="识别成功、发件人已验证、客户和负责人都明确的才自动处理；疑似重复、公海客户、重新识别的都留给业务员。准确率是建议的动作、客户、负责人都没被改的比例。处理后 7 天内可以撤销；近 14 天撤销超过 10%（至少 10 条）会自动关闭这一类。"
        />
        <span
          style={{ flex: 1, minWidth: 0, fontSize: 12, color: palette.mute }}
        >
          只处理有把握的线索，其余留给业务员
        </span>
        <span aria-hidden style={{ ...columnHead, width: GATE_WIDTH }}>
          开启门槛
        </span>
        <span
          aria-hidden
          style={{ ...columnHead, width: SWITCH_WIDTH, textAlign: 'end' }}
        >
          启用
        </span>
      </div>
      {classes.map((c, i) => {
        const Icon = ICONS[c.code] ?? FileText;
        const locked = !c.enabled && !c.unlimited && !c.reached;
        return (
          <div
            key={c.code}
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 12,
              padding: '14px 0',
              borderTop: i === 0 ? undefined : `1px solid ${palette.hairline}`,
            }}
          >
            <span
              aria-hidden
              style={{
                width: 32,
                height: 32,
                flex: 'none',
                borderRadius: 9,
                display: 'grid',
                placeItems: 'center',
                background: palette.inset,
                color: c.enabled ? palette.primary : palette.mute,
              }}
            >
              <Icon size={16} />
            </span>
            <div
              style={{
                flex: 1,
                minWidth: 0,
                display: 'grid',
                gap: 4,
                lineHeight: 1.5,
              }}
            >
              <div style={{ color: palette.ink, fontWeight: 600 }}>
                {c.label}
                {c.code === 4 && (
                  <span
                    style={{
                      marginInlineStart: 8,
                      fontSize: 12,
                      fontWeight: 400,
                      color: palette.mute,
                    }}
                  >
                    没有具体需求的不建询盘
                  </span>
                )}
              </div>
              <div
                className="num"
                style={{ fontSize: 12, color: palette.mute }}
              >
                {c.rate == null
                  ? '近 14 天还没有手动处理过'
                  : `近 14 天手动处理 ${c.total} 条 · 准确率 ${pct(c.rate)}`}
                {c.stoppedAt && gap(c) && ` · ${gap(c)}`}
              </div>
              {state(c)}
            </div>
            <Select
              aria-label={`${c.label}的开启门槛`}
              style={{ width: GATE_WIDTH, flex: 'none' }}
              value={c.unlimited ? 1 : 0}
              options={GATES}
              disabled={busy === c.code}
              onChange={(v) => setGate(c, v === 1)}
            />
            <Tooltip title={locked ? `${gap(c)}，才能开启` : undefined}>
              <span
                style={{ flex: 'none', width: SWITCH_WIDTH, textAlign: 'end' }}
              >
                <StatusSwitch
                  checked={c.enabled}
                  name={c.label}
                  offText="关闭"
                  disabled={locked}
                  loading={busy === c.code}
                  onChange={(on) =>
                    run(
                      c,
                      () => autoApi.setEnabled(c.code, on),
                      on ? '已开启，之后收到的线索生效' : '已关闭',
                    )
                  }
                />
              </span>
            </Tooltip>
          </div>
        );
      })}
    </section>
  );
};

export default AutoProcess;
