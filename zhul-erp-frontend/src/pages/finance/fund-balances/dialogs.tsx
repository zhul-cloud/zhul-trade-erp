import { App, DatePicker, Input, InputNumber, Modal, Select } from 'antd';
import dayjs, { type Dayjs } from 'dayjs';
import { ArrowRight, Info } from 'lucide-react';
import React, { useEffect, useMemo, useState } from 'react';
import BankAccountLabel from '@/components/BankAccountLabel';
import { useFieldErrors } from '@/components/FieldErrors';
import FieldLabel from '@/components/FieldLabel';
import { ACCEPT_PROOF } from '@/pages/finance/payables/components';
import {
  type BankOption,
  bankOptionsApi,
  readBizError,
} from '@/pages/sales/service';
import { AttachmentWall } from '@/pages/warehouse/components';
import type { Attachment } from '@/pages/warehouse/service';
import { useAppTheme } from '@/theme/AppTheme';
import { formatAmount, formatMoney } from '@/utils/format';
import {
  canPay,
  canReceive,
  currenciesOf,
  FUND_CATEGORY,
} from '@/utils/fundAccount';
import { liveRequests } from '@/utils/liveRequests';
import { type FundBalances, type FundTransfer, fundApi } from './service';

const num: React.CSSProperties = { fontVariantNumeric: 'tabular-nums' };
const round2 = (v: number) => Math.round((v + Number.EPSILON) * 100) / 100;
const balanceKey = (accountId?: number, currency?: string) =>
  `${accountId}:${currency}`;

/** 余额表：账户 + 币种 → 余额；没有「资金余额」权限时为空，弹窗照常可用，只是不显示余额 */
const useBalanceMap = (open: boolean, date?: string) => {
  const [data, setData] = useState<FundBalances>();
  useEffect(() => {
    if (!open) return undefined;
    const { live, cancel } = liveRequests();
    live(fundApi.balances(date))
      .then(setData)
      .catch(() => setData(undefined));
    return cancel;
  }, [open, date]);
  const map = useMemo(
    () =>
      Object.fromEntries(
        (data?.accounts ?? []).flatMap((a) =>
          a.lines.map((l) => [balanceKey(a.accountId, l.currencyCode), l]),
        ),
      ),
    [data],
  );
  return { data, map };
};

/** 一行「名称 · 金额」的小结，转账、对账共用的浅灰条 */
const Strip: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { palette } = useAppTheme();
  return (
    <div
      style={{
        display: 'flex',
        alignItems: 'center',
        flexWrap: 'wrap',
        gap: '8px 28px',
        padding: '12px 16px',
        borderRadius: 10,
        background: palette.neutralSoft,
      }}
    >
      {children}
    </div>
  );
};

const StripItem: React.FC<{
  label: React.ReactNode;
  value: React.ReactNode;
  color?: string;
}> = ({ label, value, color }) => {
  const { palette } = useAppTheme();
  return (
    <div style={{ minWidth: 0 }}>
      <div style={{ fontSize: 12, color: palette.sub }}>{label}</div>
      <div
        className="num"
        style={{ fontSize: 16, fontWeight: 600, color: color ?? palette.ink }}
      >
        {value}
      </div>
    </div>
  );
};

// ---------------------------------------------------------------- 登记转账

/** 登记转账（原型 C2）：同币种账户之间调拨；换汇走结汇单，手续费用费用单「账户扣款」 */
export const TransferModal: React.FC<{
  open: boolean;
  onClose: () => void;
  onDone: (t: FundTransfer) => void;
}> = ({ open, onClose, onDone }) => {
  const { message } = App.useApp();
  const { palette } = useAppTheme();
  const [accounts, setAccounts] = useState<BankOption[]>([]);
  const [outId, setOutId] = useState<number>();
  const [inId, setInId] = useState<number>();
  const [currency, setCurrency] = useState<string>();
  const [amount, setAmount] = useState<number | null>(null);
  const [date, setDate] = useState<Dayjs>(dayjs());
  const [remark, setRemark] = useState('');
  const [saving, setSaving] = useState(false);
  const { map } = useBalanceMap(open);

  useEffect(() => {
    if (!open) return undefined;
    const { live, cancel } = liveRequests();
    setOutId(undefined);
    setInId(undefined);
    setCurrency(undefined);
    setAmount(null);
    setDate(dayjs());
    setRemark('');
    live(bankOptionsApi.options())
      .then(setAccounts)
      .catch(() => setAccounts([]));
    return cancel;
  }, [open]);

  const out = accounts.find((a) => a.id === outId);
  const into = accounts.find((a) => a.id === inId);
  // 两个账户都有的币种
  const common = useMemo(
    () =>
      out && into
        ? currenciesOf(out).filter((c) => currenciesOf(into).includes(c))
        : out
          ? currenciesOf(out)
          : [],
    [out, into],
  );
  useEffect(() => {
    if (!currency || !common.includes(currency)) setCurrency(common[0]);
  }, [common, currency]);

  const outBal = map[balanceKey(outId, currency)]?.balance;
  const inBal = map[balanceKey(inId, currency)]?.balance;
  const hint = (a: BankOption) => {
    const codes = currenciesOf(a);
    const cur = currency && codes.includes(currency) ? currency : codes[0];
    const v = map[balanceKey(a.id, cur)]?.balance;
    return v == null ? codes.join(' · ') : formatAmount(v, cur);
  };

  const errs = useFieldErrors(
    {
      out: !outId && '请选择转出账户',
      in: !inId && '请选择转入账户',
      currency:
        !!outId &&
        !!inId &&
        common.length === 0 &&
        '两个账户没有相同币种，换汇请登记结汇单',
      amount: !amount && '请填写金额',
    },
    open,
  );
  const submit = async () => {
    if (!errs.validate() || !outId || !inId || !currency || !amount) return;
    setSaving(true);
    try {
      const t = await fundApi.createTransfer({
        transferDate: date.format('YYYY-MM-DD'),
        outAccountId: outId,
        inAccountId: inId,
        currencyCode: currency,
        amount,
        remark: remark.trim() || undefined,
      });
      message.success(`已登记转账单 ${t.transferNo}`);
      onDone(t);
    } catch (e) {
      message.error(readBizError(e).message);
    } finally {
      setSaving(false);
    }
  };

  const label = (t: string) => <FieldLabel required>{t}</FieldLabel>;
  return (
    <Modal
      open={open}
      title="登记转账"
      width={600}
      okText="保存"
      confirmLoading={saving}
      onOk={submit}
      onCancel={onClose}
      destroyOnHidden
    >
      <div style={{ display: 'grid', gap: 14 }}>
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'minmax(0, 1fr) 20px minmax(0, 1fr)',
            alignItems: 'end',
            gap: 12,
          }}
        >
          <div>
            {label('转出账户')}
            <Select
              status={errs.status('out')}
              value={outId}
              onChange={setOutId}
              style={{ width: '100%' }}
              aria-label="转出账户"
              placeholder="钱从哪个账户转出"
              options={accounts
                .filter((a) => canPay(a) && a.id !== inId)
                .map((a) => ({
                  value: a.id,
                  label: <BankAccountLabel account={a} hint={hint(a)} />,
                }))}
            />
            {errs.error('out')}
          </div>
          <ArrowRight
            size={16}
            aria-hidden
            style={{ color: palette.mute, marginBottom: 8 }}
          />
          <div>
            {label('转入账户')}
            <Select
              status={errs.status('in')}
              value={inId}
              onChange={setInId}
              style={{ width: '100%' }}
              aria-label="转入账户"
              placeholder="转到哪个账户"
              options={accounts
                .filter((a) => canReceive(a) && a.id !== outId)
                .map((a) => ({
                  value: a.id,
                  label: <BankAccountLabel account={a} hint={hint(a)} />,
                }))}
            />
            {errs.error('in')}
          </div>
        </div>
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: '120px minmax(0, 1fr) 180px',
            gap: 12,
          }}
        >
          <div>
            {label('币种')}
            <Select
              status={errs.status('currency')}
              value={currency}
              onChange={setCurrency}
              style={{ width: '100%' }}
              aria-label="币种"
              options={common.map((c) => ({ value: c, label: c }))}
            />
          </div>
          <div>
            {label('金额')}
            <InputNumber<number>
              status={errs.status('amount')}
              min={0.01}
              precision={2}
              value={amount}
              onChange={setAmount}
              prefix={currency}
              style={{ width: '100%' }}
              aria-label="金额"
            />
            {errs.error('amount')}
          </div>
          <div>
            {label('日期')}
            <DatePicker
              value={date}
              allowClear={false}
              disabledDate={(d) => d.isAfter(dayjs(), 'day')}
              onChange={(d) => d && setDate(d)}
              style={{ width: '100%' }}
              aria-label="日期"
            />
          </div>
        </div>
        {errs.error('currency')}
        {out &&
        into &&
        currency &&
        amount &&
        (outBal != null || inBal != null) ? (
          <Strip>
            {outBal != null && (
              <StripItem
                label={`${out.label ?? out.bankName}转出后`}
                value={formatAmount(round2(outBal - amount), currency)}
                color={outBal - amount < 0 ? palette.red : undefined}
              />
            )}
            {inBal != null && (
              <StripItem
                label={`${into.label ?? into.bankName}转入后`}
                value={formatAmount(round2(inBal + amount), currency)}
              />
            )}
          </Strip>
        ) : null}
        <div style={{ fontSize: 12, color: palette.mute }}>
          只能在同币种之间转；换汇请登记结汇单，银行收的手续费用费用单「账户扣款」记。
        </div>
        <Input
          value={remark}
          maxLength={300}
          placeholder="说明（选填）"
          onChange={(e) => setRemark(e.target.value)}
          aria-label="说明"
        />
      </div>
    </Modal>
  );
};

// ---------------------------------------------------------------- 对账

/** 对哪个账户、哪个币种对账：从余额页的某一行打开时带入 */
export interface ReconcileTarget {
  accountId: number;
  currencyCode: string;
}

/**
 * 对账（原型 C1）：照网银、平台后台填对账日结束时的实际余额，系统按差额生成一条对账调整流水；
 * 个人账户记「非业务收支」，说明选填；平台、公司账户记「未登记收支」，有差额时说明必填。
 */
export const ReconcileModal: React.FC<{
  open: boolean;
  target?: ReconcileTarget;
  onClose: () => void;
  onDone: () => void;
}> = ({ open, target, onClose, onDone }) => {
  const { message } = App.useApp();
  const { palette } = useAppTheme();
  const [pick, setPick] = useState<string>();
  const [date, setDate] = useState<Dayjs>(dayjs());
  const [actual, setActual] = useState<number | null>(null);
  const [note, setNote] = useState('');
  const [files, setFiles] = useState<Attachment[]>([]);
  const [saving, setSaving] = useState(false);
  const day = date.format('YYYY-MM-DD');
  const { data, map } = useBalanceMap(open, day);

  useEffect(() => {
    if (!open) return;
    setPick(
      target ? balanceKey(target.accountId, target.currencyCode) : undefined,
    );
    setDate(dayjs());
    setActual(null);
    setNote('');
    setFiles([]);
  }, [open, target]);

  const [accountId, currency] = pick
    ? [Number(pick.split(':')[0]), pick.split(':')[1]]
    : [undefined, undefined];
  const account = data?.accounts.find((a) => a.accountId === accountId);
  const line = pick ? map[pick] : undefined;
  const personal = account?.category === FUND_CATEGORY.PERSONAL;
  const system = line?.balance;
  const diff =
    actual != null && system != null ? round2(actual - system) : undefined;
  const kind = personal ? '非业务收支' : '未登记收支';
  const last = line?.lastReconcileDate;
  const start = data?.startDate;

  const errs = useFieldErrors(
    {
      pick: !pick && '请选择账户',
      actual: actual == null && '请填写实际余额',
      note:
        !personal &&
        !!diff &&
        !note.trim() &&
        '平台、公司账户有差额时请写明原因',
    },
    open,
  );
  const submit = async () => {
    if (!errs.validate() || !accountId || !currency || actual == null) return;
    setSaving(true);
    try {
      await fundApi.reconcile({
        accountId,
        currencyCode: currency,
        reconcileDate: day,
        actualBalance: actual,
        note: note.trim() || undefined,
        attachmentIds: files.map((f) => f.id),
      });
      message.success(
        diff
          ? `已对账，生成「${kind}」${formatMoney(diff)}`
          : '已对账，没有差额',
      );
      onDone();
    } catch (e) {
      message.error(readBizError(e).message);
    } finally {
      setSaving(false);
    }
  };

  const options = (data?.accounts ?? []).flatMap((a) =>
    a.lines.map((l) => ({
      value: balanceKey(a.accountId, l.currencyCode),
      label: `${a.label} · ${l.currencyCode}`,
    })),
  );

  return (
    <Modal
      open={open}
      title={
        <div>
          <div>对账</div>
          {account && currency && (
            <div
              style={{
                fontSize: 13,
                fontWeight: 400,
                color: palette.sub,
                marginTop: 2,
              }}
            >
              {account.label} · {currency} ·{' '}
              {last
                ? `上次对账 ${last}`
                : `第一次对账（起算日 ${start ?? '—'}）`}
            </div>
          )}
        </div>
      }
      width={600}
      okText="保存对账"
      confirmLoading={saving}
      onOk={submit}
      onCancel={onClose}
      destroyOnHidden
    >
      <div style={{ display: 'grid', gap: 14 }}>
        {!target && (
          <div>
            <FieldLabel required>账户</FieldLabel>
            <Select
              showSearch={{ optionFilterProp: 'label' }}
              status={errs.status('pick')}
              value={pick}
              onChange={setPick}
              options={options}
              placeholder="选择账户和币种"
              style={{ width: '100%' }}
              aria-label="账户"
            />
            {errs.error('pick')}
          </div>
        )}
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(2, minmax(0, 1fr))',
            gap: 12,
          }}
        >
          <div>
            <FieldLabel required>对账日期</FieldLabel>
            <DatePicker
              value={date}
              allowClear={false}
              disabledDate={(d) =>
                d.isAfter(dayjs(), 'day') ||
                (!!start && d.isBefore(dayjs(start), 'day')) ||
                (!!last && d.isBefore(dayjs(last), 'day'))
              }
              onChange={(d) => d && setDate(d)}
              style={{ width: '100%' }}
              aria-label="对账日期"
            />
          </div>
          <div>
            <FieldLabel required>网银显示的实际余额</FieldLabel>
            <InputNumber<number>
              status={errs.status('actual')}
              precision={2}
              value={actual}
              onChange={setActual}
              prefix={currency}
              style={{ width: '100%' }}
              aria-label="实际余额"
            />
            {errs.error('actual')}
          </div>
        </div>
        {system != null && (
          <Strip>
            <StripItem label="系统余额" value={formatMoney(system)} />
            <ArrowRight size={16} aria-hidden style={{ color: palette.mute }} />
            <StripItem
              label="实际余额"
              value={actual == null ? '—' : formatMoney(actual)}
            />
            <span style={{ color: palette.mute }}>=</span>
            <StripItem
              label="差额"
              value={
                diff == null
                  ? '—'
                  : `${diff > 0 ? '+' : ''}${formatMoney(diff)}`
              }
              color={
                diff ? (diff < 0 ? palette.red : palette.green) : undefined
              }
            />
          </Strip>
        )}
        {diff ? (
          <div
            style={{
              display: 'flex',
              gap: 8,
              fontSize: 13,
              color: palette.sub,
              padding: '10px 12px',
              borderRadius: 8,
              background: palette.neutralSoft,
            }}
          >
            <Info
              size={14}
              aria-hidden
              style={{ flex: 'none', marginTop: 3 }}
            />
            <span>
              保存后生成一条 {date.format('MM-DD')}「{kind}」
              <span style={num}>{formatMoney(diff)}</span>，余额对齐为{' '}
              <span style={num}>{formatMoney(actual ?? 0)}</span>。
              {personal
                ? '个人账户的私人收支不进经营统计。'
                : '请在说明里写明原因，查清后补登对应的单据。'}
            </span>
          </div>
        ) : null}
        <div>
          {!personal && !!diff && <FieldLabel required>差额原因</FieldLabel>}
          <Input
            status={errs.status('note')}
            value={note}
            maxLength={300}
            placeholder={
              personal ? '说明（个人账户选填）' : '说明，如 阿里扣了信保服务费'
            }
            onChange={(e) => setNote(e.target.value)}
            aria-label="说明"
          />
          {errs.error('note')}
        </div>
        <div>
          <div style={{ fontSize: 13, color: palette.sub, marginBottom: 6 }}>
            网银余额截图（选填）
          </div>
          <AttachmentWall
            ownerType="FUND_RECONCILE"
            value={files}
            onChange={setFiles}
            max={5}
            accept={ACCEPT_PROOF}
          />
        </div>
      </div>
    </Modal>
  );
};
