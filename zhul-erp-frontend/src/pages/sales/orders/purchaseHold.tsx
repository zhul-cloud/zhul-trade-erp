import { App, Input, Modal, Radio } from 'antd';
import React, { useEffect, useState } from 'react';
import { Callout } from '@/components/Callout';
import FieldLabel from '@/components/FieldLabel';
import { useAppTheme } from '@/theme/AppTheme';
import { choiceCard } from '@/theme/selection';
import { type Order, orderApi, readBizError } from '../service';

export type BuyWhen = 'hold' | 'now';

const REASON_MAX = 200;

/** 客户还没付款时转订单：现在要不要采购，二选一、没有默认值（原型 H1、H1b） */
export const BuyWhenCards: React.FC<{
  value?: BuyWhen;
  onChange: (v: BuyWhen) => void;
}> = ({ value, onChange }) => {
  const { palette } = useAppTheme();
  const card = (key: BuyWhen, title: string, text: string) => (
    <Radio
      value={key}
      styles={{ icon: { alignSelf: 'flex-start', marginTop: 3 } }}
      style={{
        margin: 0,
        padding: '12px 14px',
        borderRadius: 8,
        alignItems: 'flex-start',
        ...choiceCard(palette, value === key),
      }}
    >
      <b style={{ color: palette.ink }}>{title}</b>
      <div style={{ marginTop: 4, fontSize: 13, color: palette.sub }}>
        {text}
      </div>
    </Radio>
  );
  return (
    <Radio.Group
      value={value}
      onChange={(e) => onChange(e.target.value)}
      aria-label="要现在采购吗"
      style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}
    >
      {card(
        'hold',
        '暂不采购',
        '先建订单，采购看不到。收到水单或到账后，自动通知采购。',
      )}
      {card('now', '先采购后收款', '订单生成后，采购马上可以下单。')}
    </Radio.Group>
  );
};

/** 客户没付款就先采购的原因，转订单与「通知采购」共用 */
export const BuyFirstReason: React.FC<{
  value: string;
  onChange: (v: string) => void;
}> = ({ value, onChange }) => (
  <div>
    <FieldLabel required>先采购的原因</FieldLabel>
    <Input.TextArea
      value={value}
      onChange={(e) => onChange(e.target.value)}
      maxLength={REASON_MAX}
      showCount
      autoSize={{ minRows: 2, maxRows: 4 }}
      placeholder="如：老客户，月底前付款；客户产线停机着急要货"
      aria-label="先采购的原因"
    />
  </div>
);

export interface HoldOrder {
  id: number;
  soNo: string;
  /** 要采购的型号数 */
  models: number;
  purchasers: string[];
}

/** 暂不采购的订单通知采购（原型 H3）；order 有值时打开 */
export const NotifyPurchaseModal: React.FC<{
  order?: HoldOrder;
  onClose: () => void;
  onDone: (o: Order) => void;
}> = ({ order, onClose, onDone }) => {
  const { message } = App.useApp();
  const { palette } = useAppTheme();
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const id = order?.id;
  useEffect(() => {
    if (id) setReason('');
  }, [id]);
  if (!order) return null;
  const submit = async () => {
    setBusy(true);
    try {
      const o = await orderApi.notifyPurchase(order.id, reason.trim());
      message.success('已通知采购');
      onDone(o);
    } catch (e) {
      message.error(readBizError(e).message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal
      open
      width={560}
      title={`通知采购 · ${order.soNo}`}
      okText="通知采购"
      okButtonProps={{ disabled: !reason.trim(), loading: busy }}
      onOk={submit}
      onCancel={onClose}
    >
      <div style={{ display: 'grid', gap: 16 }}>
        <div style={{ color: palette.sub }}>
          {order.models} 个型号会进入采购需求
          {order.purchasers.length > 0 &&
            `，并通知采购员 ${order.purchasers.join('、')}`}
        </div>
        <Callout tone="action">
          客户还没有付款。通知后订单会标为「先采购后收款」。
        </Callout>
        <BuyFirstReason value={reason} onChange={setReason} />
        <div style={{ fontSize: 13, color: palette.sub }}>
          通知后不能改回「暂不采购」。
        </div>
      </div>
    </Modal>
  );
};
