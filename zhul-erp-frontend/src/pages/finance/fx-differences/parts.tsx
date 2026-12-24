import { Alert, App, Input, Modal } from 'antd';
import React, { useEffect, useState } from 'react';
import { useFieldErrors } from '@/components/FieldErrors';
import FieldLabel from '@/components/FieldLabel';
import Formula from '@/components/Formula';
import { Pill } from '@/pages/inquiry/shared/components';
import { readBizError } from '@/pages/sales/service';
import { useAppTheme } from '@/theme/AppTheme';
import { useProfitColor } from '@/theme/delta';
import { formatAmount } from '@/utils/format';
import { differenceApi, type FxDifference } from '../fx-settlements/service';

export const DIFF_PENDING = 1;
export const DIFF_CONFIRMED = 2;
export const DIFF_VOID = 3;

export const DIFF_STATUS = [
  { value: DIFF_PENDING, label: '待确认', tone: 'orange' },
  { value: DIFF_CONFIRMED, label: '已确认', tone: 'green' },
  { value: DIFF_VOID, label: '已作废', tone: 'mute' },
] as const;

export const DiffStatusPill: React.FC<{ status: number }> = ({ status }) => {
  const s = DIFF_STATUS.find((x) => x.value === status);
  return s ? <Pill tone={s.tone}>{s.label}</Pill> : null;
};

/** 偏离：+0.46% / -22.99% */
export const deviationText = (v: number) =>
  `${v > 0 ? '+' : ''}${Number(v).toFixed(2)}%`;

/** 「结汇汇率比账面低 22.99%」 */
export const deviationTitle = (v: number) =>
  `结汇汇率比账面${v < 0 ? '低' : '高'} ${Math.abs(Number(v)).toFixed(2)}%`;

/** 汇兑损益：带正负号，损失用错误色，收益不着色（利润类数字的颜色规则）；0 为次要色 */
export const GainText: React.FC<{ value: number; bold?: boolean }> = ({
  value,
  bold,
}) => {
  const { palette } = useAppTheme();
  const profitOf = useProfitColor();
  const v = Number(value);
  const text = formatAmount(Math.abs(v), 'CNY').replace(/^CNY\s/, '');
  return (
    <span
      className="num"
      style={{
        color: v === 0 ? palette.mute : profitOf(v),
        fontWeight: bold ? 600 : undefined,
      }}
    >
      {v > 0 ? '+' : v < 0 ? '-' : ''}
      {text}
    </span>
  );
};

/** 实际入账 − 账面 = 计入汇兑损益 */
export const useGainFormula = () => {
  const profitOf = useProfitColor();
  return (d: Pick<FxDifference, 'actualCny' | 'bookCny' | 'gainCny'>) => [
    { label: '实际入账', value: d.actualCny, currency: 'CNY' },
    {
      op: '-' as const,
      label: '账面人民币',
      value: d.bookCny,
      currency: 'CNY',
    },
    {
      op: '=' as const,
      label: '计入汇兑损益',
      value: d.gainCny,
      currency: 'CNY',
      signed: true,
      color: profitOf(d.gainCny),
    },
  ];
};

const NOTE_MAX = 200;

/** 确认一张汇兑差异单（原型 H3）：偏离过大时必须填原因 */
export const ConfirmDifferenceModal: React.FC<{
  data?: FxDifference;
  onClose: () => void;
  onDone: () => void;
}> = ({ data, onClose, onDone }) => {
  const { palette } = useAppTheme();
  const { message } = App.useApp();
  const formula = useGainFormula();
  const [note, setNote] = useState('');
  const [saving, setSaving] = useState(false);
  useEffect(() => {
    if (data) setNote('');
  }, [data]);
  const over = !!data?.overLimit;
  const errs = useFieldErrors(
    { note: over && !note.trim() && '汇率偏离过大，请填写原因' },
    !!data,
  );
  const submit = async () => {
    if (!data || !errs.validate()) return;
    setSaving(true);
    try {
      await differenceApi.confirm(data.id, note.trim() || undefined);
      message.success(`已确认 ${data.differenceNo}`);
      onClose();
      onDone();
    } catch (e) {
      message.error(readBizError(e).message);
    } finally {
      setSaving(false);
    }
  };
  return (
    <Modal
      open={!!data}
      title="确认汇兑差异"
      width={560}
      okText="确认"
      cancelText="取消"
      confirmLoading={saving}
      onOk={submit}
      onCancel={onClose}
      destroyOnHidden
    >
      {data && (
        <div style={{ display: 'grid', gap: 16 }}>
          <div style={{ color: palette.sub, fontSize: 13 }}>
            {data.differenceNo} · 来源单号 {data.settleNo}
          </div>
          <Formula items={formula(data)} />
          {over && (
            <Alert
              type="error"
              showIcon
              title={deviationTitle(data.deviation)}
              description="请先对照银行水单。录错时不要确认，改为作废结汇单重新登记。"
            />
          )}
          <div>
            <FieldLabel required={over}>
              {over ? '偏离原因' : '说明'}
            </FieldLabel>
            <Input.TextArea
              rows={2}
              maxLength={NOTE_MAX}
              showCount
              status={errs.status('note')}
              value={note}
              placeholder={
                over ? '例如：银行按协议汇率结算，已核对水单' : '选填'
              }
              onChange={(e) => setNote(e.target.value)}
              aria-label={over ? '偏离原因' : '说明'}
            />
            {errs.error('note')}
          </div>
          <div style={{ color: palette.sub, fontSize: 13 }}>
            确认后计入 {data.differenceDate.slice(0, 7)}{' '}
            的汇兑损益，不影响订单毛利。
          </div>
        </div>
      )}
    </Modal>
  );
};
