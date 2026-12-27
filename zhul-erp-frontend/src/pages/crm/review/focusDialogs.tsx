import { App, Button, DatePicker, Input, Modal, Segmented } from 'antd';
import dayjs, { type Dayjs } from 'dayjs';
import React, { useEffect, useRef, useState } from 'react';
import { Callout } from '@/components/Callout';
import { useFieldErrors } from '@/components/FieldErrors';
import FieldLabel from '@/components/FieldLabel';
import { ChoiceChips } from '@/components/ListLayout';
import { readBizError } from '@/pages/crm/opportunity/service';
import { suggestOf } from '@/pages/sales/followup/nextDate';
import {
  newKey,
  quickPlan,
  useCurrentDocs,
} from '@/pages/sales/followup/oneStep';
import type { RecordTarget } from '@/pages/sales/followup/RecordFollowupModal';
import {
  CHANNEL_MEET,
  CHANNEL_PHONE,
  followupApi,
  WORDS_MAX,
} from '@/pages/sales/followup/service';
import { useAppTheme } from '@/theme/AppTheme';
import {
  dayText,
  SKIP_APPOINTED,
  SKIP_OTHER,
  SKIP_REASONS,
  TEXT_MAX,
} from './constants';
import { type MyPlan, reviewApi } from './service';

const DAY = 'YYYY-MM-DD';
const dayFormat = (d: Dayjs) => dayText(d.format(DAY));

/** 电话沟通、当面聊：写客户原话和下一步 */
export const PhoneModal: React.FC<{
  customer?: { id: number; name: string };
  onClose: () => void;
  onDone: () => void;
  /** 阶段问题要在整张表里答：带着已填的内容打开「记一次跟进」 */
  onFull: (t: RecordTarget) => void;
}> = ({ customer, onClose, onDone, onFull }) => {
  const { palette } = useAppTheme();
  const { message } = App.useApp();
  const { docs, ready } = useCurrentDocs(customer?.id);
  const [channel, setChannel] = useState(CHANNEL_PHONE);
  const [words, setWords] = useState('');
  const [next, setNext] = useState('');
  const [date, setDate] = useState<Dayjs | null>(null);
  const [saving, setSaving] = useState(false);
  const key = useRef(newKey());
  useEffect(() => {
    key.current = newKey();
    setChannel(CHANNEL_PHONE);
    setWords('');
    setNext('');
    setDate(null);
  }, [customer]);
  const { blocked, payload } = quickPlan(docs);
  const errs = useFieldErrors(
    {
      words: !words.trim() && '请写客户怎么说的',
      next: !next.trim() && '请写下一步要做什么',
      date: !date && '请选择什么时候做下一步',
    },
    customer,
  );
  const save = async () => {
    if (!customer) return;
    if (blocked) {
      onFull({
        customerId: customer.id,
        customerName: customer.name,
        draft: {
          channel,
          words,
          nextAction: next,
          nextDate: date?.format(DAY),
        },
      });
      return;
    }
    if (!errs.validate() || !date) return;
    setSaving(true);
    try {
      await followupApi.record({
        customerId: customer.id,
        ...payload,
        channel,
        customerWords: words.trim(),
        nextAction: next.trim(),
        nextActionDate: date.format(DAY),
        idempotencyKey: key.current,
      });
      message.success('已保存');
      onDone();
    } catch (e) {
      message.error(readBizError(e).message);
    } finally {
      setSaving(false);
    }
  };
  const today = dayjs().startOf('day');
  const suggested = suggestOf(docs, today).date;
  return (
    <Modal
      open={!!customer}
      title={`电话沟通 · ${customer?.name ?? ''}`}
      width={560}
      mask={{ closable: false }}
      onCancel={onClose}
      footer={
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <span
            style={{
              flex: 1,
              textAlign: 'left',
              fontSize: 13,
              color: palette.sub,
            }}
          >
            原话会显示在复盘里
          </span>
          <Button onClick={onClose}>取消</Button>
          <Button
            type="primary"
            loading={saving}
            disabled={!ready}
            onClick={save}
          >
            {blocked ? '继续填' : '保存'}
          </Button>
        </div>
      }
    >
      <Segmented
        aria-label="怎么聊的"
        value={channel}
        onChange={setChannel}
        options={[
          { value: CHANNEL_PHONE, label: '电话' },
          { value: CHANNEL_MEET, label: '当面' },
        ]}
      />
      <FieldLabel required style={{ marginTop: 16 }}>
        客户原话怎么说
      </FieldLabel>
      <Input.TextArea
        aria-label="客户原话怎么说"
        value={words}
        status={errs.status('words')}
        autoSize={{ minRows: 2, maxRows: 6 }}
        maxLength={WORDS_MAX}
        showCount
        placeholder="例如：老板周三回来签字，周四付 30% 定金"
        onChange={(e) => setWords(e.target.value)}
      />
      {errs.error('words')}
      <div
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          gap: '12px 16px',
          marginTop: 24,
        }}
      >
        <div style={{ flex: '2 1 240px', minWidth: 0 }}>
          <FieldLabel required>下一步</FieldLabel>
          <Input
            aria-label="下一步"
            value={next}
            status={errs.status('next')}
            maxLength={TEXT_MAX}
            onChange={(e) => setNext(e.target.value)}
          />
          {errs.error('next')}
        </div>
        <div style={{ flex: '1 1 160px', minWidth: 0 }}>
          <FieldLabel required>什么时候</FieldLabel>
          <DatePicker
            aria-label="什么时候"
            style={{ width: '100%' }}
            value={date}
            status={errs.status('date')}
            format={dayFormat}
            inputReadOnly
            defaultPickerValue={suggested}
            disabledDate={(d) => d.isBefore(today)}
            onChange={setDate}
          />
          {errs.error('date')}
        </div>
      </div>
      {blocked && <Callout style={{ marginTop: 16 }}>{blocked}</Callout>}
    </Modal>
  );
};

/** 今天不联系：选个原因 */
export const SkipModal: React.FC<{
  plan?: MyPlan;
  onClose: () => void;
  onDone: () => void;
}> = ({ plan, onClose, onDone }) => {
  const { palette } = useAppTheme();
  const { message } = App.useApp();
  const [reason, setReason] = useState<number>();
  const [until, setUntil] = useState<Dayjs | null>(null);
  const [note, setNote] = useState('');
  const [saving, setSaving] = useState(false);
  const old = plan?.focus?.skipReason;
  useEffect(() => {
    const f = plan?.focus;
    setReason(f?.skipReason || undefined);
    setUntil(f?.skipUntil ? dayjs(f.skipUntil) : null);
    setNote(f?.skipNote ?? '');
  }, [plan]);
  const errs = useFieldErrors(
    {
      reason: !reason && '请选择原因',
      until: reason === SKIP_APPOINTED && !until && '请选择约在哪天',
      note: reason === SKIP_OTHER && !note.trim() && '请写一句原因',
    },
    plan,
  );
  const run = async (fn: () => Promise<unknown>) => {
    setSaving(true);
    try {
      await fn();
      onDone();
    } catch (e) {
      message.error(readBizError(e).message);
    } finally {
      setSaving(false);
    }
  };
  const save = () => {
    if (!plan || !errs.validate() || !reason) return;
    run(() =>
      reviewApi.skip(plan.id, {
        reason,
        until:
          reason === SKIP_APPOINTED && until ? until.format(DAY) : undefined,
        note: reason === SKIP_OTHER ? note.trim() : undefined,
      }),
    );
  };
  return (
    <Modal
      open={!!plan}
      title={`今天不联系 · ${plan?.customers[0]?.name ?? plan?.content ?? ''}`}
      width={560}
      onCancel={onClose}
      footer={
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          {!!old && plan && (
            <Button
              type="text"
              disabled={saving}
              onClick={() => run(() => reviewApi.unskip(plan.id))}
            >
              今天还是联系
            </Button>
          )}
          <span style={{ flex: 1 }} />
          <Button onClick={onClose}>取消</Button>
          <Button type="primary" loading={saving} onClick={save}>
            确定
          </Button>
        </div>
      }
    >
      <FieldLabel required>原因</FieldLabel>
      <ChoiceChips
        label="原因"
        value={reason ? String(reason) : undefined}
        onChange={(v) => setReason(Number(v))}
        options={SKIP_REASONS.map((r) => ({
          value: String(r.value),
          label: r.label,
        }))}
      />
      {errs.error('reason')}
      {reason === SKIP_APPOINTED && (
        <div style={{ marginTop: 16 }}>
          <FieldLabel required>约在哪天</FieldLabel>
          <DatePicker
            aria-label="约在哪天"
            style={{ width: 200 }}
            value={until}
            status={errs.status('until')}
            format={dayFormat}
            inputReadOnly
            disabledDate={(d) => !d.isAfter(dayjs(), 'day')}
            onChange={setUntil}
          />
          {errs.error('until')}
          {until && (
            <div style={{ marginTop: 12, fontSize: 13, color: palette.sub }}>
              {dayFormat(until)}之前，系统不再挑这位客户
            </div>
          )}
        </div>
      )}
      {reason === SKIP_OTHER && (
        <div style={{ marginTop: 16 }}>
          <FieldLabel required>说明</FieldLabel>
          <Input
            aria-label="说明"
            value={note}
            status={errs.status('note')}
            maxLength={TEXT_MAX}
            onChange={(e) => setNote(e.target.value)}
          />
          {errs.error('note')}
        </div>
      )}
    </Modal>
  );
};
