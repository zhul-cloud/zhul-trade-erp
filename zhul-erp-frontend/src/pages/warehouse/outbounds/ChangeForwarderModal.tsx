import { App, Button, Input, Modal, Select } from 'antd';
import { Boxes, PackageCheck } from 'lucide-react';
import React, { useEffect, useState } from 'react';
import { Callout } from '@/components/Callout';
import { useFieldErrors } from '@/components/FieldErrors';
import FieldLabel from '@/components/FieldLabel';
import { forwarderSelectOptions } from '@/pages/logistics/forwarderOptions';
import {
  type Forwarder,
  forwarderApi,
  type Outbound,
  outboundApi,
  readBizError,
} from '@/pages/logistics/service';
import { useAppTheme } from '@/theme/AppTheme';

/**
 * 改货代（spec warehouse/outbound「改货代」，openspec feedback-1211）：可选范围同发货通知，当前货代置灰；
 * 合并打包组整组改，已交货代时快递单与货代仓库存一起改。不能改的情况由页头按钮提前说明，不进这个弹窗。
 */
const ChangeForwarderModal: React.FC<{
  open: boolean;
  outbound: Outbound;
  onClose: () => void;
  onDone: () => void;
}> = ({ open, outbound: ob, onClose, onDone }) => {
  const { message } = App.useApp();
  const { palette } = useAppTheme();
  const [forwarders, setForwarders] = useState<Forwarder[]>([]);
  const [forwarderId, setForwarderId] = useState<number>();
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!open) return;
    setForwarderId(undefined);
    setReason('');
    forwarderApi
      .list(ob.customerId)
      .then(setForwarders)
      .catch((e) => message.error(readBizError(e).message));
  }, [open, ob.customerId]);

  const errs = useFieldErrors(
    {
      forwarder: !forwarderId && '请选择新货代',
      reason: !reason.trim() && '请填写原因',
    },
    open,
  );
  const mates = ob.packMates ?? [];
  const handed = ob.status === 3 && !!ob.courier;

  const submit = async () => {
    if (!errs.validate() || !forwarderId) return;
    setBusy(true);
    try {
      await outboundApi.changeForwarder(ob.id, forwarderId, reason.trim());
      message.success(
        mates.length ? '已改货代，合并打包组一起改了' : '已改货代',
      );
      onDone();
    } catch (e) {
      message.error(readBizError(e).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      open={open}
      width={520}
      title={`改货代 · ${ob.obNo}`}
      onCancel={onClose}
      destroyOnHidden
      footer={[
        <Button key="cancel" onClick={onClose}>
          取消
        </Button>,
        <Button key="ok" type="primary" loading={busy} onClick={submit}>
          改货代
        </Button>,
      ]}
    >
      <div style={{ display: 'grid', gap: 16 }}>
        <div
          style={{
            display: 'flex',
            gap: 8,
            padding: '10px 14px',
            borderRadius: 8,
            background: palette.inset,
            fontSize: 13,
          }}
        >
          <span style={{ color: palette.mute }}>当前货代</span>
          <b style={{ color: palette.ink }}>{ob.forwarderName}</b>
        </div>
        <div>
          <FieldLabel required>新货代</FieldLabel>
          <Select
            style={{ width: '100%' }}
            status={errs.status('forwarder')}
            value={forwarderId}
            onChange={setForwarderId}
            placeholder="选择货代"
            options={forwarderSelectOptions(forwarders, ob.forwarderId)}
            aria-label="新货代"
          />
          {errs.error('forwarder')}
        </div>
        <div>
          <FieldLabel required>原因</FieldLabel>
          <Input.TextArea
            status={errs.status('reason')}
            rows={3}
            maxLength={200}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder="如：客户改用中锦成，发通知时选错了"
            aria-label="原因"
          />
          {errs.error('reason')}
        </div>
        {handed && (
          <Callout icon={<PackageCheck size="1em" />}>
            已交货代：快递 {ob.courier?.carrier} {ob.courier?.trackingNo}{' '}
            的寄往货代、调到货代仓的库存一起改到新货代
          </Callout>
        )}
        {mates.length > 0 && (
          <Callout icon={<Boxes size="1em" />}>
            {[ob.obNo, ...mates.map((m) => m.obNo)].join('、')}{' '}
            合并打包，会一起改
          </Callout>
        )}
      </div>
    </Modal>
  );
};

export default ChangeForwarderModal;
