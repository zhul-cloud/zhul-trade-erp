import { Alert, App, Input, Modal } from 'antd';
import React, { useEffect, useState } from 'react';
import FieldLabel from '@/components/FieldLabel';
import Formula from '@/components/Formula';
import { Pill } from '@/pages/inquiry/shared/components';
import { readBizError } from '@/pages/warehouse/service';
import { useAppTheme } from '@/theme/AppTheme';
import { useDeltaColor } from '@/theme/delta';
import { formatAmount } from '@/utils/format';
import {
  CA_CANCELLED,
  CA_PENDING,
  CA_REASONS,
  CA_STATUS,
  type CostAdjust,
  costAdjustApi,
} from './costingService';

/** 带正负号的人民币金额：按个人涨跌色设置着色（增加为涨色、减少为跌色，2026-11-26 用户确认，待定 E）；
 * 0 按零值约定写次要色 0.00（UI-139：库存台账同一行其他金额写 0.00，这一列写「—」） */
export const SignedMoney: React.FC<{ value?: number; yuan?: boolean }> = ({
  value,
  yuan,
}) => {
  const { palette } = useAppTheme();
  const { of: deltaOf } = useDeltaColor();
  const v = Number(value ?? 0);
  if (v === 0)
    return (
      <span style={{ color: palette.mute, fontVariantNumeric: 'tabular-nums' }}>
        {yuan ? 'CNY ' : ''}0.00
      </span>
    );
  const text = formatAmount(Math.abs(v), 'CNY').replace(/^CNY\s/, '');
  return (
    <span
      style={{
        color: deltaOf(v),
        fontVariantNumeric: 'tabular-nums',
      }}
    >
      {yuan ? 'CNY ' : ''}
      {v > 0 ? '+' : '-'}
      {text}
    </span>
  );
};

/** 成本调整的触发原因 */
export const ReasonPill: React.FC<{ reason: number; name?: string }> = ({
  reason,
  name,
}) => {
  const r = CA_REASONS.find((x) => x.value === reason);
  return <Pill tone={r?.tone ?? 'gray'}>{name ?? r?.label ?? '—'}</Pill>;
};

export const AdjustStatusPill: React.FC<{ status: number }> = ({ status }) => {
  const s = CA_STATUS.find((x) => x.value === status);
  return s ? <Pill tone={s.tone}>{s.label}</Pill> : null;
};

/** 在库 + 销售成本 + 其他出库 = 合计；分项用正文色，只有合计按涨跌色设置着色 */
export const useAdjustFormula = () => {
  const { palette } = useAppTheme();
  const { of: deltaOf } = useDeltaColor();
  const signed = (v?: number, result = false) => {
    const n = Number(v ?? 0);
    return {
      value: n,
      currency: 'CNY',
      signed: true,
      color: n === 0 ? palette.mute : result ? deltaOf(n) : undefined,
    };
  };
  return (r: CostAdjust) => [
    { label: '在库调整', help: '进库存金额', ...signed(r.stockAmount) },
    {
      op: '+' as const,
      label: '销售成本调整',
      help: '进订单成本',
      ...signed(r.cogsAmount),
    },
    {
      op: '+' as const,
      label: '其他出库调整',
      ...signed(r.otherAmount),
    },
    { op: '=' as const, label: '合计', ...signed(r.totalAmount, true) },
  ];
};

/**
 * 确认成本调整单（spec finance/inventory-cost「成本调整确认」）。
 * 待确认期间有出入库时，后端先更新数字、不生效，弹窗换成最新数字再确认一次。
 */
export const ConfirmAdjustModal: React.FC<{
  data?: CostAdjust;
  onClose: () => void;
  onDone: () => void;
}> = ({ data, onClose, onDone }) => {
  const { palette } = useAppTheme();
  const { message } = App.useApp();
  const formula = useAdjustFormula();
  const [current, setCurrent] = useState<CostAdjust>();
  const [refreshed, setRefreshed] = useState(false);
  const [note, setNote] = useState('');
  const [saving, setSaving] = useState(false);
  useEffect(() => {
    setCurrent(data);
    setRefreshed(false);
    if (data) setNote('');
  }, [data]);
  const submit = async () => {
    if (!current) return;
    setSaving(true);
    try {
      const res = await costAdjustApi.confirm(current.id, {
        stockAmount: current.stockAmount,
        cogsAmount: current.cogsAmount,
        otherAmount: current.otherAmount,
        note: note.trim() || undefined,
      });
      if (res.status === CA_PENDING) {
        setCurrent(res);
        setRefreshed(true);
        return;
      }
      if (res.status === CA_CANCELLED)
        message.info(`来源单据已没有差异，${res.adjustNo} 已自动取消`);
      else message.success(`${res.adjustNo} 已生效`);
      onClose();
      onDone();
    } catch (e) {
      message.error(readBizError(e).message);
    } finally {
      setSaving(false);
    }
  };
  // 数字更新过、最后没确认：关闭后也刷新页面，不留旧数字
  const close = () => {
    onClose();
    if (refreshed) onDone();
  };
  return (
    <Modal
      open={!!data}
      title="确认成本调整"
      width={600}
      okText="确认"
      cancelText="取消"
      confirmLoading={saving}
      onOk={submit}
      onCancel={close}
      destroyOnHidden
    >
      {current && (
        <div style={{ display: 'grid', gap: 16 }}>
          <div style={{ color: palette.sub, fontSize: 13 }}>
            {current.adjustNo} · {current.reasonName}
            {current.sourceDocNo ? ` · 来源单号 ${current.sourceDocNo}` : ''}
          </div>
          {refreshed && (
            <Alert
              type="warning"
              showIcon
              title="期间有出入库或来源单据变化，数字已更新，请再确认一次"
            />
          )}
          <Formula items={formula(current)} />
          <div>
            <FieldLabel>说明</FieldLabel>
            <Input.TextArea
              rows={2}
              maxLength={200}
              showCount
              value={note}
              placeholder="选填"
              onChange={(e) => setNote(e.target.value)}
              aria-label="说明"
            />
          </div>
          <div style={{ color: palette.sub, fontSize: 13 }}>
            确认后更新批次成本、库存金额和订单成本，计入确认当天所在月份。
          </div>
        </div>
      )}
    </Modal>
  );
};
