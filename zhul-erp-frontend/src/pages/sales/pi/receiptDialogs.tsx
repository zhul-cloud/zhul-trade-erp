import { history } from '@umijs/max';
import {
  Alert,
  App,
  Button,
  DatePicker,
  Input,
  InputNumber,
  Modal,
  Radio,
  Select,
  Skeleton,
} from 'antd';
import dayjs from 'dayjs';
import { Info, Paperclip, TriangleAlert } from 'lucide-react';
import React, { useEffect, useMemo, useState } from 'react';
import { BankAccountLabel } from '@/components/BankAccountLabel';
import { EmptyState } from '@/components/EmptyState';
import { useFieldErrors } from '@/components/FieldErrors';
import FieldLabel from '@/components/FieldLabel';
import { useFilePreview } from '@/pages/inquiry/shared/FilePreview';
import { useAppTheme } from '@/theme/AppTheme';
import { choiceCard } from '@/theme/selection';
import { usePaymentMethods } from '@/utils/dict';
import { formatAmount, formatRate } from '@/utils/format';
import { liveRequests } from '@/utils/liveRequests';
import { KIND, Pill } from '../components';
import {
  type BankOption,
  bankOptionsApi,
  piApi,
  type ReceiptOwner,
  type ReceiptResult,
  type ReceiptRow,
  readBizError,
} from '../service';
import {
  deviationTooLarge,
  isRmbAccount,
  rateDeviation,
  rmbRate,
} from './rmbReceipt';

const num: React.CSSProperties = { fontVariantNumeric: 'tabular-nums' };

/** 付款方式下拉：online 为 true 时只列线上项，false 只列线下项；value 为空时取默认项 */
export const PaymentMethodSelect: React.FC<{
  online: boolean;
  value?: string;
  onChange: (code: string) => void;
}> = ({ online, value, onChange }) => {
  const methods = usePaymentMethods(online);
  useEffect(() => {
    if (!value && methods.length > 0) {
      onChange((methods.find((m) => m.isDefault) ?? methods[0]).code);
    }
  }, [value, methods, onChange]);
  return (
    <Select
      style={{ width: '100%' }}
      value={value}
      onChange={onChange}
      options={methods.map((m) => ({ value: m.code, label: m.name }))}
      aria-label="付款方式"
    />
  );
};

/** 外币收款的人民币怎么算（人民币收款不用说明）；登记到账弹窗放进帮助图标，其他弹窗用 FxEstimateHint 常显 */
export const fxEstimateText = (currency: string) =>
  currency === 'CNY'
    ? undefined
    : '人民币先按最近一次结汇的汇率估算，标「未结汇」；结汇后由财务在「结汇管理」登记结汇单，系统按先进先出确定实际人民币。';

/** 外币到账的人民币说明：登记时按最近一次结汇的汇率估算，结汇后由财务的结汇单确定 */
export const FxEstimateHint: React.FC<{ currency: string }> = ({
  currency,
}) => {
  const { palette } = useAppTheme();
  const text = fxEstimateText(currency);
  if (!text) return null;
  return (
    <div style={{ marginTop: 12, fontSize: 12, color: palette.mute }}>
      {text}
    </div>
  );
};

// ---------------------------------------------------------------- 登记平台收款

export const PlatformReceiptModal = <T extends ReceiptResult>({
  owner: pi,
  open,
  onClose,
  onDone,
}: {
  /** 收款归属：PI 或手动创建的订单 */
  owner?: ReceiptOwner<T>;
  open: boolean;
  onClose: () => void;
  onDone: (res: T) => void;
}) => {
  const { message, modal } = App.useApp();
  const { palette } = useAppTheme();
  const [method, setMethod] = useState<string>();
  const [orderNo, setOrderNo] = useState('');
  const [amount, setAmount] = useState<number | null>(null);
  const [fee, setFee] = useState<number | null>(null);
  const [date, setDate] = useState<dayjs.Dayjs | null>(dayjs());
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  /** 平台账户（BUS-115）：按付款方式、币种筛，默认带出本事业部的默认账户 */
  const [platformAccounts, setPlatformAccounts] = useState<BankOption[]>();
  const [accountId, setAccountId] = useState<number>();
  const cur = pi?.currencyCode ?? 'USD';
  const unitId = pi?.businessUnitId;

  useEffect(() => {
    if (!open) return undefined;
    const { live, cancel } = liveRequests();
    setPlatformAccounts(undefined);
    live(bankOptionsApi.options(true))
      .then((list) =>
        setPlatformAccounts(
          list.filter(
            (b) => b.enabled && b.payChannel === 4 && b.currencyCode === cur,
          ),
        ),
      )
      .catch(() => setPlatformAccounts([]));
    return cancel;
  }, [open, cur]);

  const accounts = useMemo(
    () => (platformAccounts ?? []).filter((b) => b.platformMethod === method),
    [platformAccounts, method],
  );
  useEffect(() => {
    const sameUnit = accounts.filter(
      (b) =>
        unitId == null ||
        b.businessUnitId == null ||
        b.businessUnitId === unitId,
    );
    setAccountId(
      (sameUnit.find((b) => b.isDefault) ?? sameUnit[0] ?? accounts[0])?.id,
    );
  }, [accounts, unitId]);
  const noAccount = platformAccounts !== undefined && accounts.length === 0;
  const methodName = usePaymentMethods(true).find(
    (m) => m.code === method,
  )?.name;

  useEffect(() => {
    if (!open) return;
    setOrderNo('');
    setAmount(pi?.remainingAmount ?? null);
    setFee(null);
    setDate(dayjs());
    setNote('');
  }, [open, pi]);

  const net = Math.round(((amount ?? 0) - (fee ?? 0)) * 100) / 100;
  const after =
    Math.round(((pi?.remainingAmount ?? 0) - (amount ?? 0)) * 100) / 100;
  const feeError = fee != null && amount != null && fee > amount;

  const save = async () => {
    if (!pi || !method || !amount || !date) return;
    setBusy(true);
    try {
      const res = await pi.platformReceipt({
        paymentMethod: method,
        bankAccountId: accountId,
        platformOrderNo: orderNo.trim(),
        amount,
        platformFee: fee ?? 0,
        receiptDate: date.format('YYYY-MM-DD'),
        note: note.trim() || undefined,
      });
      message.success(`已登记平台收款，收款状态：${res.receiptStatusName}`);
      onDone(res);
    } catch (e) {
      message.error(readBizError(e).message);
    } finally {
      setBusy(false);
    }
  };

  const errs = useFieldErrors(
    {
      method: !method && '请选择付款方式',
      orderNo: !orderNo.trim() && '请填写平台订单号',
      account: !noAccount && !accountId && '请选择收款账户',
      amount: !amount && '请填写客户付款金额',
      fee: feeError && '平台手续费不能超过付款金额',
      date: !date && '请选择到账日期',
    },
    open,
  );
  const submit = () => {
    if (!errs.validate()) return;
    if (after < 0) {
      modal.confirm({
        title: `多收 ${formatAmount(-after, cur)}，将记为预收`,
        content: '付款金额超过 PI 剩余金额，确认继续登记吗？',
        okText: '继续登记',
        onOk: save,
      });
    } else {
      save();
    }
  };

  return (
    <Modal
      open={open}
      onCancel={onClose}
      width={600}
      title="登记平台收款"
      footer={[
        <Button key="cancel" onClick={onClose}>
          取消
        </Button>,
        <Button
          key="ok"
          type="primary"
          loading={busy}
          disabled={noAccount}
          onClick={submit}
        >
          登记
        </Button>,
      ]}
    >
      <div style={{ fontSize: 13, color: palette.sub, marginBottom: 12 }}>
        客户通过阿里巴巴信用保障、中国制造网等平台付款：不需要水单，登记即计入到账（按客户付款金额）。
      </div>
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(2, minmax(0, 1fr))',
          gap: 12,
        }}
      >
        <div>
          <FieldLabel required>付款方式（线上）</FieldLabel>
          <PaymentMethodSelect online value={method} onChange={setMethod} />
          {errs.error('method')}
        </div>
        <div>
          <FieldLabel required>平台订单号</FieldLabel>
          <Input
            status={errs.status('orderNo')}
            value={orderNo}
            maxLength={64}
            onChange={(e) => setOrderNo(e.target.value)}
            aria-label="平台订单号"
          />
          {errs.error('orderNo')}
        </div>
        <div style={{ gridColumn: '1 / -1' }}>
          <FieldLabel required>收款账户</FieldLabel>
          <Select
            style={{ width: '100%' }}
            status={errs.status('account')}
            loading={platformAccounts === undefined}
            value={accountId}
            onChange={setAccountId}
            placeholder="请选择收款账户"
            aria-label="收款账户"
            options={accounts.map((b) => ({
              value: b.id,
              label: (
                <BankAccountLabel
                  account={{
                    ...b,
                    bankName: b.accountName,
                    accountName: undefined,
                  }}
                  hint={b.isDefault ? '默认' : undefined}
                />
              ),
            }))}
          />
          {errs.error('account')}
          {noAccount ? (
            <Alert
              type="warning"
              showIcon
              style={{ marginTop: 8 }}
              title={`还没有「${methodName ?? '这个平台'}」${cur} 的平台账户`}
              action={
                <Button
                  type="link"
                  size="small"
                  onClick={() => {
                    onClose();
                    history.push('/system/bank-account');
                  }}
                >
                  去添加
                </Button>
              }
            />
          ) : (
            <div style={{ fontSize: 12, color: palette.mute, marginTop: 4 }}>
              按付款方式、币种和事业部自动带出默认账户，可以改
            </div>
          )}
        </div>
        <div>
          <FieldLabel required>客户付款金额</FieldLabel>
          <InputNumber
            status={errs.status('amount')}
            style={{ width: '100%' }}
            prefix={cur}
            min={0.01}
            precision={2}
            value={amount}
            onChange={setAmount}
            aria-label="客户付款金额"
          />
          {errs.error('amount')}
          <div style={{ fontSize: 12, color: palette.mute, marginTop: 4 }}>
            剩余 {formatAmount(pi?.remainingAmount ?? 0, cur)}
          </div>
        </div>
        <div>
          <FieldLabel>平台手续费</FieldLabel>
          <InputNumber
            style={{ width: '100%' }}
            prefix={cur}
            min={0}
            precision={2}
            value={fee}
            status={feeError ? 'error' : undefined}
            onChange={setFee}
            aria-label="平台手续费"
          />
          {feeError && (
            <div style={{ fontSize: 12, color: palette.redInk, marginTop: 4 }}>
              平台手续费不能超过付款金额
            </div>
          )}
        </div>
        <div>
          <FieldLabel required>到账日期</FieldLabel>
          <DatePicker
            status={errs.status('date')}
            style={{ width: '100%' }}
            value={date}
            onChange={setDate}
            aria-label="到账日期"
          />
          {errs.error('date')}
        </div>
        <div>
          <FieldLabel>实收</FieldLabel>
          <b style={{ ...num, fontSize: 16, color: palette.ink }}>
            {formatAmount(Math.max(net, 0), cur)}
          </b>
        </div>
      </div>
      <FxEstimateHint currency={cur} />
      {after < 0 && amount != null && (
        <div style={{ marginTop: 12, fontSize: 13, color: palette.orange }}>
          <TriangleAlert size="1em" /> 多收 {formatAmount(-after, cur)}
          ，将记为预收
        </div>
      )}
      <div style={{ marginTop: 12 }}>
        <FieldLabel>说明（选填）</FieldLabel>
        <Input
          value={note}
          maxLength={300}
          onChange={(e) => setNote(e.target.value)}
        />
      </div>
    </Modal>
  );
};

// ---------------------------------------------------------------- 认领到账

export const ClaimReceiptModal = <T extends ReceiptResult>({
  owner: pi,
  open,
  onClose,
  onDone,
}: {
  /** 收款归属：PI 或手动创建的订单 */
  owner?: ReceiptOwner<T>;
  open: boolean;
  onClose: () => void;
  onDone: (res: T) => void;
}) => {
  const { message, modal } = App.useApp();
  const { palette } = useAppTheme();
  const [rows, setRows] = useState<ReceiptRow[]>();
  const [selected, setSelected] = useState<number>();
  const [slipId, setSlipId] = useState<number>();
  /** 人民币到账认领到外币单据时的抵扣金额（openspec rmb-wallet-receipt） */
  const [offset, setOffset] = useState<number | null>(null);
  const [systemRate, setSystemRate] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const cur = pi?.currencyCode ?? 'USD';
  const preview = useFilePreview();

  const slips = useMemo(
    () =>
      (pi?.receipts ?? []).filter(
        (r) => r.kind === KIND.SLIP && r.status === 1 && !r.matched,
      ),
    [pi],
  );

  useEffect(() => {
    if (!open || !pi) return undefined;
    const { live, cancel } = liveRequests();
    setRows(undefined);
    setSelected(undefined);
    setSlipId(undefined);
    setOffset(null);
    if (pi.currencyCode !== 'CNY') {
      live(piApi.receiptSettings(pi.currencyCode))
        .then((s) =>
          setSystemRate(s.systemRate == null ? null : Number(s.systemRate)),
        )
        .catch(() => setSystemRate(null));
    }
    live(pi.claimable())
      .then((list) => {
        setRows(list);
        setSelected(list[0]?.id);
      })
      // lint-ui-ignore swallow-error: 失败时已按后端原因弹提示，可认领列表为空
      .catch((e) => {
        setRows([]);
        message.error(readBizError(e).message);
      });
    return cancel;
  }, [open, pi, message]);

  const picked = rows?.find((r) => r.id === selected);
  const pickedRmb = isRmbAccount(cur, picked?.currencyCode);
  // 选中人民币到账：抵扣金额默认取剩余金额与按系统汇率折算后的较小值，可改
  useEffect(() => {
    if (!picked || !isRmbAccount(cur, picked.currencyCode)) {
      setOffset(null);
      return;
    }
    const remaining = pi?.remainingAmount ?? 0;
    const byRate = systemRate
      ? Math.round((picked.amount / systemRate) * 100) / 100
      : remaining;
    setOffset(Math.max(0, Math.min(remaining, byRate)) || null);
  }, [picked, cur, pi?.remainingAmount, systemRate]);
  const credited = pickedRmb ? (offset ?? 0) : (picked?.amount ?? 0);
  const after = Math.round(((pi?.remainingAmount ?? 0) - credited) * 100) / 100;
  const rate = pickedRmb ? rmbRate(picked?.amount, offset) : null;
  const deviation = rateDeviation(rate, systemRate);
  const tooFar = pickedRmb && deviationTooLarge(deviation);

  const save = async () => {
    if (!pi || !selected) return;
    setBusy(true);
    try {
      const res = await pi.claim(
        selected,
        slipId,
        pickedRmb ? (offset ?? undefined) : undefined,
      );
      message.success(`已认领，收款状态：${res.receiptStatusName}`);
      onDone(res);
    } catch (e) {
      message.error(readBizError(e).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      open={open}
      onCancel={onClose}
      width={620}
      title={`认领到账 · ${pi?.no ?? ''}`}
      footer={[
        <Button key="cancel" onClick={onClose}>
          取消
        </Button>,
        <Button
          key="ok"
          type="primary"
          loading={busy}
          disabled={!selected || (pickedRmb && !offset)}
          onClick={() => {
            const checkOverpaid = () =>
              after < 0
                ? modal.confirm({
                    title: `多收 ${formatAmount(-after, cur)}，将记为预收`,
                    content: '这笔到账超过 PI 剩余金额，确认认领吗？',
                    okText: '继续认领',
                    onOk: save,
                  })
                : save();
            if (tooFar && rate != null && systemRate != null) {
              modal.confirm({
                title: `折合汇率与系统汇率相差 ${deviation?.toFixed(2)}%`,
                content: `实收 ${formatAmount(picked?.amount ?? 0, 'CNY')} 抵扣 ${formatAmount(offset ?? 0, cur)}，折合 ${formatRate(rate)}；系统汇率 ${formatRate(systemRate)}。金额没填错吗？`,
                okText: '认领',
                cancelText: '返回修改',
                onOk: checkOverpaid,
              });
            } else {
              checkOverpaid();
            }
          }}
        >
          认领
        </Button>,
      ]}
    >
      <div style={{ fontSize: 13, color: palette.sub, marginBottom: 12 }}>
        财务先登记了这些到账，还没找到对应的 PI。选一笔认领到这张 PI
        {cur === 'CNY' ? '（只列 CNY）' : `（列出 ${cur} 与人民币到账）`}：
      </div>
      {!rows ? (
        <Skeleton active paragraph={{ rows: 3 }} />
      ) : rows.length === 0 ? (
        <EmptyState compact title={`没有未认领的 ${cur} 到账`} />
      ) : (
        <Radio.Group
          value={selected}
          onChange={(e) => setSelected(e.target.value)}
          style={{ display: 'grid', gap: 8, width: '100%' }}
        >
          {rows.map((r) => (
            <Radio
              key={r.id}
              value={r.id}
              style={{
                padding: '10px 12px',
                borderRadius: 12,
                margin: 0,
                ...choiceCard(palette, selected === r.id, {
                  bg: palette.inset,
                }),
              }}
            >
              <b style={{ ...num, color: palette.ink }}>
                {formatAmount(r.amount, r.currencyCode)}
              </b>
              <span
                style={{ marginLeft: 8, fontSize: 12, color: palette.mute }}
              >
                {r.receiptDate} 到账
              </span>
              {isRmbAccount(cur, r.currencyCode) && (
                <span style={{ marginLeft: 8 }}>
                  <Pill tone="mute">人民币</Pill>
                </span>
              )}
              <div style={{ fontSize: 12, color: palette.sub }}>
                {[
                  r.payer || '付款人未填',
                  r.bankAccountName,
                  r.paymentMethodName,
                  r.note,
                ]
                  .filter(Boolean)
                  .join(' · ')}
              </div>
              {!!r.fileNames?.length && (
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
                  {r.fileNames.map((name, i) => (
                    <button
                      type="button"
                      className="zhul-link"
                      key={name}
                      style={{ fontSize: 12 }}
                      onClick={(e) => {
                        e.preventDefault();
                        if (!pi) return;
                        preview.open(
                          (r.fileNames ?? []).map((n, k) => ({
                            id: k,
                            fileName: n,
                          })),
                          i,
                          (x) => pi.claimableFilePath(r.id, x.id),
                          () =>
                            `到账 ${formatAmount(r.amount, r.currencyCode)} · ${r.receiptDate ?? ''}`,
                        );
                      }}
                    >
                      <Paperclip size="1em" /> {name}
                    </button>
                  ))}
                </div>
              )}
            </Radio>
          ))}
        </Radio.Group>
      )}
      {pickedRmb && (
        <div
          style={{
            marginTop: 12,
            padding: '12px 14px',
            borderRadius: 8,
            background: tooFar ? palette.orangeSoft : palette.inset,
            display: 'grid',
            gridTemplateColumns: '220px minmax(0, 1fr)',
            gap: 16,
            alignItems: 'end',
          }}
        >
          <div>
            <FieldLabel required>抵扣金额</FieldLabel>
            <InputNumber
              style={{ width: '100%' }}
              prefix={cur}
              min={0.01}
              precision={2}
              value={offset}
              onChange={setOffset}
              aria-label="抵扣金额"
            />
          </div>
          <div style={{ fontSize: 13, paddingBottom: 4 }}>
            {rate != null && (
              <b style={{ color: palette.ink }}>折合汇率 {formatRate(rate)}</b>
            )}
            <div
              style={{
                fontSize: 12,
                color: tooFar ? palette.orange : palette.mute,
              }}
            >
              {systemRate != null
                ? `系统汇率 ${formatRate(systemRate)}（相差 ${(deviation ?? 0).toFixed(2)}%）${tooFar ? '，请核对金额' : ''}`
                : `PI 剩余 ${formatAmount(pi?.remainingAmount ?? 0, cur)}`}
            </div>
          </div>
        </div>
      )}
      {slips.length > 0 && rows && rows.length > 0 && (
        <div style={{ marginTop: 12 }}>
          <FieldLabel>对应的水单（选填）</FieldLabel>
          <Select
            style={{ width: '100%' }}
            allowClear
            value={slipId}
            onChange={setSlipId}
            placeholder="选择水单"
            options={slips.map((s) => ({
              value: s.id,
              label: `${s.receiptDate ?? ''} ${formatAmount(s.amount, cur)}${s.note ? ` · ${s.note}` : ''}`,
            }))}
            aria-label="对应水单"
          />
        </div>
      )}
      {picked && after < 0 && (
        <Alert
          style={{ marginTop: 12 }}
          type="warning"
          showIcon
          title={`多收 ${formatAmount(-after, cur)}，将记为预收`}
        />
      )}
      <div style={{ marginTop: 12, fontSize: 12, color: palette.mute }}>
        <Info size="1em" /> 认领后按正常到账计入
        PI；认领错了请总经理在「收款管理」取消认领。
      </div>
      {preview.node}
    </Modal>
  );
};
