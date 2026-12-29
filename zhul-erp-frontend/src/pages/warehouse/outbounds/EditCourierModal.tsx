import {
  App,
  AutoComplete,
  DatePicker,
  Input,
  InputNumber,
  Modal,
  Select,
} from 'antd';
import dayjs, { type Dayjs } from 'dayjs';
import { Lock } from 'lucide-react';
import React, { useEffect, useRef, useState } from 'react';
import { Callout } from '@/components/Callout';
import { useDirtyClose } from '@/components/ConfirmDanger';
import { useFieldErrors } from '@/components/FieldErrors';
import FieldLabel from '@/components/FieldLabel';
import {
  type Outbound,
  outboundApi,
  readBizError,
} from '@/pages/logistics/service';
import { CARRIERS } from '@/pages/purchase/shipments/ShipmentDrawer';
import { type DutyOption, withCurrent } from '@/services/zhul/useDutyUsers';
import { getUserOptions } from '@/services/zhul/users';
import { useAppTheme } from '@/theme/AppTheme';
import { liveRequests } from '@/utils/liveRequests';

/**
 * 修改国内快递（spec warehouse/outbound「修改国内快递」，openspec feedback-1229）：不撤销交货代，同一票快递上的出库单一起更新；
 * 运费已进报销单、寄出月份已结账时对应项锁住并写明原因。
 */
const EditCourierModal: React.FC<{
  open: boolean;
  outbound: Outbound;
  onClose: () => void;
  onDone: () => void;
}> = ({ open, outbound: ob, onClose, onDone }) => {
  const { message } = App.useApp();
  const { palette } = useAppTheme();
  const c = ob.courier;
  const [carrier, setCarrier] = useState('');
  const [trackingNo, setTrackingNo] = useState('');
  const [freight, setFreight] = useState<number | null>(null);
  const [payerId, setPayerId] = useState<number>();
  const [sentDate, setSentDate] = useState<Dayjs | null>(null);
  const [users, setUsers] = useState<DutyOption[]>([]);
  const [peopleError, setPeopleError] = useState(false);
  const [retry, setRetry] = useState(0);
  const [busy, setBusy] = useState(false);

  // retry 只用来重新取人员名单
  useEffect(() => {
    if (!open) return undefined;
    const { live, cancel } = liveRequests();
    setPeopleError(false);
    live(getUserOptions({ status: 1 }))
      .then((r) => setUsers(r.map((u) => ({ value: u.id, label: u.name }))))
      .catch(() => setPeopleError(true));
    return cancel;
  }, [open, retry]);
  // 只在打开时带出：弹窗开着时出库单重新取数，不清掉已经填的
  const latest = useRef(c);
  latest.current = c;
  useEffect(() => {
    const c = latest.current;
    if (!open || !c) return;
    setCarrier(c.carrier);
    setTrackingNo(c.trackingNo ?? '');
    setFreight(Number(c.freight));
    setPayerId(c.payerId ?? undefined);
    setSentDate(c.sentDate ? dayjs(c.sentDate) : null);
  }, [open]);

  const errs = useFieldErrors(
    {
      carrier: !carrier.trim() && '请填写快递公司',
      freight: freight == null && '请填写运费，没有填 0',
      payer: !payerId && '请选择垫付人',
      sentDate: !sentDate && '请选择寄出日期',
    },
    open,
  );
  const dirty =
    !!c &&
    (carrier !== c.carrier ||
      trackingNo !== (c.trackingNo ?? '') ||
      freight !== Number(c.freight) ||
      payerId !== (c.payerId ?? undefined) ||
      (sentDate?.format('YYYY-MM-DD') ?? '') !==
        (c.sentDate ?? '').slice(0, 10));
  const close = useDirtyClose({ open, onClose, dirty, what: '快递信息' });
  if (!c) return null;
  const nos = c.outboundNos ?? [];

  const submit = async () => {
    if (!errs.validate() || freight == null || !sentDate) return;
    setBusy(true);
    try {
      await outboundApi.updateCourier(ob.id, {
        carrier: carrier.trim(),
        trackingNo: trackingNo.trim() || undefined,
        freight,
        payerId,
        sentDate: sentDate.format('YYYY-MM-DD'),
      });
      message.success(
        nos.length > 1
          ? `国内快递已更新，${nos.length} 张销售出库单一起改了`
          : '国内快递已更新',
      );
      onDone();
    } catch (e) {
      message.error(readBizError(e).message);
    } finally {
      setBusy(false);
    }
  };
  const row: React.CSSProperties = {
    display: 'grid',
    gridTemplateColumns: '1fr 1fr',
    gap: 12,
  };

  return (
    <Modal
      open={open}
      width={560}
      title="修改国内快递"
      okText="保存"
      cancelText="取消"
      confirmLoading={busy}
      okButtonProps={{ disabled: !dirty }}
      onOk={submit}
      onCancel={close}
      destroyOnHidden
    >
      <div style={{ display: 'grid', gap: 16 }}>
        {nos.length > 1 && (
          <Callout>{nos.join('、')} 是同一票快递，会一起更新</Callout>
        )}
        <div style={row}>
          <div>
            <FieldLabel required>快递公司</FieldLabel>
            <AutoComplete
              status={errs.status('carrier')}
              value={carrier}
              maxLength={32}
              options={CARRIERS.filter((x) => x.value !== '供应商送货')}
              onChange={setCarrier}
              style={{ width: '100%' }}
              aria-label="快递公司"
            />
            {errs.error('carrier')}
          </div>
          <div>
            <FieldLabel>快递单号</FieldLabel>
            <Input
              value={trackingNo}
              maxLength={64}
              onChange={(e) => setTrackingNo(e.target.value)}
              aria-label="快递单号"
            />
          </div>
        </div>
        <div style={row}>
          <div>
            <FieldLabel required>运费</FieldLabel>
            <InputNumber<number>
              status={errs.status('freight')}
              disabled={!!c.freightLock}
              min={0}
              precision={2}
              prefix="CNY"
              value={freight}
              onChange={setFreight}
              style={{ width: '100%' }}
              aria-label="运费"
            />
            {errs.error('freight')}
          </div>
          <div>
            <FieldLabel required>垫付人</FieldLabel>
            <Select
              status={errs.status('payer')}
              disabled={!!c.freightLock}
              value={payerId}
              onChange={setPayerId}
              showSearch={{ optionFilterProp: 'label' }}
              options={withCurrent(users, c.payerId, c.payerName)}
              style={{ width: '100%' }}
              aria-label="垫付人"
            />
            {errs.error('payer')}
            {peopleError && (
              <div
                role="alert"
                style={{ marginTop: 4, fontSize: 12, color: palette.redInk }}
              >
                人员名单没能加载{' '}
                <button
                  type="button"
                  className="zhul-link"
                  style={{ fontSize: 12 }}
                  onClick={() => setRetry((n) => n + 1)}
                >
                  重试
                </button>
              </div>
            )}
          </div>
        </div>
        {c.freightLock && (
          <Callout icon={<Lock size="1em" />}>{c.freightLock}</Callout>
        )}
        <div>
          <FieldLabel required>寄出日期</FieldLabel>
          <DatePicker
            status={errs.status('sentDate')}
            disabled={!!c.dateLock}
            value={sentDate}
            allowClear={false}
            disabledDate={(d) =>
              d.isAfter(dayjs(), 'day') ||
              (!!c.maxSentDate && d.isAfter(dayjs(c.maxSentDate), 'day'))
            }
            onChange={setSentDate}
            style={{ width: '100%' }}
            aria-label="寄出日期"
          />
          {errs.error('sentDate')}
          {!c.dateLock && c.maxSentDate && (
            <div style={{ marginTop: 4, fontSize: 12, color: palette.mute }}>
              货物 {c.maxSentDate} 出运，寄出日期不能晚于这一天
            </div>
          )}
        </div>
        {c.dateLock && (
          <Callout icon={<Lock size="1em" />}>{c.dateLock}</Callout>
        )}
      </div>
    </Modal>
  );
};

export default EditCourierModal;
