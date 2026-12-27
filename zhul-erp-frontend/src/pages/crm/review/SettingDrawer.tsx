import {
  App,
  Button,
  Drawer,
  Form,
  InputNumber,
  Segmented,
  Skeleton,
  Switch,
  TimePicker,
} from 'antd';
import dayjs, { type Dayjs } from 'dayjs';
import React, { useCallback, useEffect, useState } from 'react';
import { useDirtyClose } from '@/components/ConfirmDanger';
import { QuickFilters } from '@/components/ListLayout';
import { readBizError } from '@/pages/crm/opportunity/service';
import { ErrorHint } from '@/pages/product/components/EmptyHint';
import { useAppTheme } from '@/theme/AppTheme';
import { MODE_JOIN, MODE_SEPARATE } from './constants';
import { type ReviewSetting, reviewApi } from './service';

const DAYS = ['一', '二', '三', '四', '五', '六', '日'].map((label, i) => ({
  value: String(i + 1),
  label,
}));
const MODES = [
  { value: MODE_JOIN, label: '参加' },
  { value: MODE_SEPARATE, label: '单独看' },
  { value: 0, label: '不参加' },
];

interface SettingForm {
  cutoff: Dayjs;
  reviewDays: string[];
  quoteThreshold: number;
  quoteIdleDays: number;
  piIdleDays: number;
  observeDays: number;
  chatReviewTo: number;
}

const REVIEW_TO = [
  { value: 1, label: '只给负责人' },
  { value: 2, label: '也给业务员' },
];

const Title: React.FC<{ children: React.ReactNode; note?: string }> = ({
  children,
  note,
}) => {
  const { palette } = useAppTheme();
  return (
    <h3
      style={{
        margin: '0 0 12px',
        fontSize: 14,
        fontWeight: 600,
        color: palette.ink,
      }}
    >
      {children}
      {note && (
        <span
          style={{
            marginLeft: 8,
            fontSize: 13,
            fontWeight: 400,
            color: palette.sub,
          }}
        >
          {note}
        </span>
      )}
    </h3>
  );
};

/** 复盘设置（原型 F9） */
const SettingDrawer: React.FC<{
  open: boolean;
  onClose: () => void;
  onSaved: () => void;
}> = ({ open, onClose, onSaved }) => {
  const { message } = App.useApp();
  const { palette } = useAppTheme();
  const [form] = Form.useForm<SettingForm>();
  const [data, setData] = useState<ReviewSetting>();
  const [modes, setModes] = useState<Record<number, number>>({});
  /** 今天重点打开的人 */
  const [focus, setFocus] = useState<Record<number, boolean>>({});
  const [error, setError] = useState<string>();
  const [saving, setSaving] = useState(false);

  const load = useCallback(() => {
    setError(undefined);
    setData(undefined);
    reviewApi
      .setting()
      .then((s) => {
        setData(s);
        setModes(Object.fromEntries(s.users.map((u) => [u.id, u.mode])));
        setFocus(Object.fromEntries(s.users.map((u) => [u.id, u.focusOn])));
      })
      .catch((e) => setError(readBizError(e).message));
  }, []);
  useEffect(() => {
    if (open) load();
  }, [open, load]);

  const close = useDirtyClose({
    open,
    onClose,
    form,
    dirty: !!data?.users.some(
      (u) => modes[u.id] !== u.mode || focus[u.id] !== u.focusOn,
    ),
    what: '设置',
  });
  const countOf = (m: number) =>
    Object.values(modes).filter((x) => x === m).length;
  const separate = countOf(MODE_SEPARATE);

  const save = async () => {
    const v = await form.validateFields();
    setSaving(true);
    try {
      await reviewApi.saveSetting({
        cutoffTime: v.cutoff.format('HH:mm'),
        reviewDays: v.reviewDays.map(Number).sort((a, b) => a - b),
        quoteThreshold: v.quoteThreshold,
        quoteIdleDays: v.quoteIdleDays,
        piIdleDays: v.piIdleDays,
        observeDays: v.observeDays,
        chatReviewTo: v.chatReviewTo,
        members: Object.entries(modes)
          .filter(([, mode]) => mode > 0)
          .map(([id, mode]) => ({
            userId: Number(id),
            mode,
            focusOn: !!focus[Number(id)],
          })),
      });
      message.success('已保存');
      onSaved();
    } catch (e) {
      message.error(readBizError(e).message);
    } finally {
      setSaving(false);
    }
  };

  const number = (
    name: keyof SettingForm,
    label: string,
    min: number,
    suffix = '天',
    max = 30,
  ) => (
    <Form.Item
      name={name}
      label={label}
      style={{ flex: '1 1 240px', minWidth: 0 }}
      rules={[{ required: true, message: '请填写' }]}
    >
      <InputNumber<number>
        style={{ width: '100%' }}
        min={min}
        max={max}
        precision={suffix === '天' ? 0 : 2}
        suffix={suffix}
        {...(suffix !== '天' && {
          formatter: (x) => `${x ?? ''}`.replace(/\B(?=(\d{3})+(?!\d))/g, ','),
          parser: (x) => Number((x ?? '').replace(/,/g, '')),
        })}
      />
    </Form.Item>
  );

  return (
    <Drawer
      open={open}
      onClose={close}
      mask={{ closable: false }}
      title="复盘设置"
      size={640}
      destroyOnHidden
      footer={
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <span style={{ flex: 1, fontSize: 13, color: palette.mute }}>
            从下一次整理开始生效
          </span>
          <Button onClick={close}>取消</Button>
          <Button
            type="primary"
            loading={saving}
            disabled={!data}
            onClick={save}
          >
            保存
          </Button>
        </div>
      }
    >
      {error ? (
        <ErrorHint message={error} onRetry={load} />
      ) : !data ? (
        <Skeleton active />
      ) : (
        <Form
          form={form}
          layout="vertical"
          requiredMark={false}
          initialValues={{
            ...data,
            cutoff: dayjs(`2000-01-01T${data.cutoffTime}`),
            reviewDays: data.reviewDays.map(String),
          }}
        >
          <div style={{ display: 'flex', alignItems: 'baseline' }}>
            <span style={{ flex: 1 }}>
              <Title
                note={`${countOf(MODE_JOIN)} 人参加${separate > 0 ? `，${separate} 人单独看` : ''}`}
              >
                谁参加
              </Title>
            </span>
            <span style={{ fontSize: 13, color: palette.sub }}>今天重点</span>
          </div>
          <div>
            {data.users.map((u) => (
              <div
                key={u.id}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  flexWrap: 'wrap',
                  gap: 8,
                  padding: '10px 0',
                  borderBottom: `1px solid ${palette.hairline}`,
                }}
              >
                <span
                  style={{ flex: '1 1 160px', minWidth: 0, color: palette.ink }}
                >
                  {u.name}
                  <span
                    style={{ marginLeft: 8, fontSize: 13, color: palette.sub }}
                  >
                    {u.deptName}
                  </span>
                </span>
                <Segmented
                  aria-label={`${u.name}的参加方式`}
                  options={MODES}
                  value={modes[u.id]}
                  onChange={(m) => setModes((x) => ({ ...x, [u.id]: m }))}
                />
                <span
                  style={{ width: 64, textAlign: 'right', color: palette.mute }}
                >
                  {modes[u.id] ? (
                    <Switch
                      aria-label={`${u.name}的今天重点`}
                      checked={!!focus[u.id]}
                      onChange={(on) => setFocus((x) => ({ ...x, [u.id]: on }))}
                    />
                  ) : (
                    '—'
                  )}
                </span>
              </div>
            ))}
          </div>
          <div
            style={{ margin: '12px 0 28px', fontSize: 13, color: palette.sub }}
          >
            打开后，每个复盘日 8:00 给他排最多 3
            位重点客户，只有聊天、单据或客户原话才算跟进过。
          </div>
          <Form.Item name="chatReviewTo" label="聊天点评给谁看">
            <Segmented aria-label="聊天点评给谁看" options={REVIEW_TO} />
          </Form.Item>
          <Title>什么时候</Title>
          <div style={{ display: 'flex', flexWrap: 'wrap', columnGap: 16 }}>
            <Form.Item
              name="cutoff"
              label="每天几点整理"
              rules={[{ required: true, message: '请选择时间' }]}
            >
              <TimePicker
                format="HH:mm"
                allowClear={false}
                needConfirm={false}
              />
            </Form.Item>
            <Form.Item
              name="reviewDays"
              label="哪几天复盘"
              rules={[{ required: true, message: '至少选一天' }]}
            >
              <DayPicker />
            </Form.Item>
          </div>
          <Title>什么情况要提醒我</Title>
          <div style={{ display: 'flex', flexWrap: 'wrap', columnGap: 16 }}>
            {number('quoteThreshold', '报价金额达到', 0, 'USD', 9_999_999_999)}
            {number('quoteIdleDays', '报价几天没跟进', 1)}
            {number('piIdleDays', 'PI 几天没跟进（不限金额）', 1)}
            {number('observeDays', '新商机连续看', 3)}
          </div>
        </Form>
      )}
    </Drawer>
  );
};

/** 由 Form.Item 传入 value、onChange */
const DayPicker: React.FC<{
  value?: string[];
  onChange?: (v: string[]) => void;
}> = ({ value = [], onChange }) => (
  <QuickFilters
    label="哪几天复盘"
    hideLabel
    options={DAYS}
    value={value}
    onChange={(v) => onChange?.(v)}
  />
);

export default SettingDrawer;
