import { useAccess } from '@umijs/max';
import { Alert, App, InputNumber } from 'antd';
import dayjs from 'dayjs';
import { Clock } from 'lucide-react';
import React, { useEffect, useRef, useState } from 'react';
import { Callout } from '@/components/Callout';
import type { SummaryItem } from '@/components/ListLayout';
import { SettingEdit } from '@/components/SettingEdit';
import { useAppTheme } from '@/theme/AppTheme';
import { inquiryApi, readBizError } from '../shared/service';

/** 上限与后端 InquiryConstants.MAX_AUTO_CONFIRM_HOURS 一致 */
const MAX_HOURS = 72;
const HELP =
  'AI 解析完成后，到时还没人确认就自动生成询价任务。\n有型号待核实、有内容没解析出来时不自动确认，只提醒负责人；超过 90 天的历史价重新询价。\n只对设置后解析完成的询盘生效，夜间和周末也计时。';

/** 询盘列表页头的「自动确认」：显示当前时长，有权限的可以修改（openspec feedback-1223-flow） */
export const useAutoConfirmSetting = (): SummaryItem => {
  const { message } = App.useApp();
  const canEdit = !!(useAccess() as Record<string, boolean>)[
    'inquiry:customer:auto-confirm'
  ];
  const [saved, setSaved] = useState<number>();
  const [hours, setHours] = useState<number | null>(null);
  useEffect(() => {
    inquiryApi
      .autoConfirm()
      .then((r) => setSaved(r.hours))
      // lint-ui-ignore swallow-error: 取不到时页头显示「—」、不能修改，不影响列表
      .catch(() => {});
  }, []);
  return {
    key: 'autoConfirm',
    label: '自动确认',
    help: HELP,
    value: saved == null ? undefined : saved ? `${saved} 小时后` : '关闭',
    sub: canEdit && saved != null && (
      <SettingEdit
        title="修改自动确认时间"
        hint={`AI 解析完成后多久自动确认，1–${MAX_HOURS} 小时，填 0 关闭`}
        onOpen={() => setHours(saved)}
        saveDisabled={hours == null || hours === saved}
        onSave={async () => {
          if (hours == null) return false;
          try {
            const r = await inquiryApi.setAutoConfirm(hours);
            setSaved(r.hours);
            message.success(
              r.hours
                ? `已保存，之后解析完成的询盘 ${r.hours} 小时后自动确认`
                : '已关闭自动确认',
            );
            return true;
          } catch (e) {
            message.error(readBizError(e).message);
            return false;
          }
        }}
      >
        <InputNumber
          min={0}
          max={MAX_HOURS}
          precision={0}
          value={hours}
          onChange={setHours}
          suffix="小时"
          style={{ width: '100%' }}
          aria-label="自动确认时间"
          autoFocus
        />
      </SettingEdit>
    ),
  };
};

/** 当天只写时刻，其他日期带月日 */
const timeText = (at: string) => {
  const t = dayjs(at);
  return t.format(t.isSame(dayjs(), 'day') ? 'HH:mm' : 'MM-DD HH:mm');
};

/** 确认页顶部：什么时候自动确认，或为什么不会自动确认 */
export const AutoConfirmNotice: React.FC<{
  at?: string | null;
  block?: string | null;
}> = ({ at, block }) => {
  const { palette } = useAppTheme();
  if (!at) return null;
  if (block) {
    return (
      <Alert
        type="warning"
        showIcon
        style={{ marginBottom: 16 }}
        title={`${block}，不会自动确认；到 ${timeText(at)} 还没确认会提醒负责人`}
      />
    );
  }
  return (
    <Callout onPage icon={<Clock size="1em" />} style={{ marginBottom: 16 }}>
      <b style={{ color: palette.ink }}>将在 {timeText(at)} 自动确认</b>
      <span style={{ marginInlineStart: 10 }}>正在修改时会往后延</span>
    </Callout>
  );
};

/** 两次顺延的最短间隔；后端每次推到至少 15 分钟之后，停手后仍有 10 分钟以上 */
export const DEFER_EVERY_MS = 5 * 60 * 1000;

/**
 * 确认页有没提交的修改、并且还在操作时，顺延自动确认：改动或在页面里点击、按键时触发，5 分钟内最多一次。
 * 不用定时器：人离开后不再顺延，到时照常自动确认。
 */
export const useDeferAutoConfirm = ({
  inquiryId,
  at,
  dirty,
  rows,
  box,
  onDeferred,
}: {
  inquiryId: number;
  at?: string | null;
  /** 有没提交的修改 */
  dirty: boolean;
  /** 每次改动都算一次操作 */
  rows: unknown;
  box: React.RefObject<HTMLElement | null>;
  /** 顺延后的时间；返回空表示已经没有计划（刚被自动确认或改了设置） */
  onDeferred: (at?: string | null) => void;
}) => {
  const last = useRef(0);
  const active = !!at && dirty;
  const touch = () => {
    if (!active || Date.now() - last.current < DEFER_EVERY_MS) return;
    last.current = Date.now();
    inquiryApi
      .deferAutoConfirm(inquiryId)
      .then(onDeferred)
      .catch(() => {
        // 顺延失败不打断填写，下次操作再试
        last.current = 0;
      });
  };
  const latest = useRef(touch);
  latest.current = touch;
  useEffect(() => {
    latest.current();
  }, [rows, active]);
  useEffect(() => {
    const el = box.current;
    if (!active || !el) return undefined;
    const on = () => latest.current();
    const events = ['pointerdown', 'keydown', 'wheel'] as const;
    for (const e of events) el.addEventListener(e, on, { passive: true });
    return () => {
      for (const e of events) el.removeEventListener(e, on);
    };
  }, [active, box]);
};
