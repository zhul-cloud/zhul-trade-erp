import { history, useAccess, useSearchParams } from '@umijs/max';
import type { TableColumnsType } from 'antd';
import {
  Alert,
  App,
  Button,
  Checkbox,
  DatePicker,
  Input,
  InputNumber,
  Modal,
  Select,
  Space,
  Table,
} from 'antd';
import dayjs, { type Dayjs } from 'dayjs';
import { ArrowRight, Plus } from 'lucide-react';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import BankAccountLabel from '@/components/BankAccountLabel';
import { useColumnSettings } from '@/components/ColumnSettings';
import { useDirtyClose } from '@/components/ConfirmDanger';
import { CopyText } from '@/components/CopyText';
import { EmptyState, hasFilter, listEmpty } from '@/components/EmptyState';
import { useFieldErrors } from '@/components/FieldErrors';
import FieldLabel from '@/components/FieldLabel';
import {
  CardTitle,
  FilterCard,
  FilterField,
  HelpTip,
  MainCard,
  PageHeader,
  SummaryBar,
  ViewTabs,
} from '@/components/ListLayout';
import { useOnReactivate } from '@/components/PageTabs/hooks';
import { dateColumn } from '@/components/TableColumns';
import { fundApi } from '@/pages/finance/fund-balances/service';
import { Pill } from '@/pages/inquiry/shared/components';
import { auditColumns } from '@/pages/purchase/components';
import {
  type BankOption,
  bankOptionsApi,
  type ReceiptRow,
  readBizError,
} from '@/pages/sales/service';
import { useAppTheme } from '@/theme/AppTheme';
import {
  UnitPill,
  UnitSelect,
  unitFilterOptions,
  useBusinessUnits,
} from '@/utils/businessUnit';
import { recentRange } from '@/utils/dateRange';
import { formatAmount, formatMoney, formatRate } from '@/utils/format';
import {
  canReceive,
  coversUnit,
  holds,
  PAY_SCENARIO,
  payDefault,
} from '@/utils/fundAccount';
import { liveRequests, useLatestRequest } from '@/utils/liveRequests';
import { PAGER_STYLE, usePageSize } from '@/utils/pageSize';
import { tableScrollX } from '@/utils/tableScroll';
import DifferencesTab from '../fx-differences/DifferencesTab';
import { deviationTitle, GainText } from '../fx-differences/parts';
import { settleCny, settleRate } from './calc';
import { ReceiptWho, SettlePill } from './components';
import {
  differenceApi,
  type FxPending,
  type FxPreview,
  type FxSettlement,
  fxApi,
} from './service';

const num: React.CSSProperties = { fontVariantNumeric: 'tabular-nums' };
const round2 = (v: number) => Math.round((v + Number.EPSILON) * 100) / 100;
const newKey = () =>
  typeof crypto !== 'undefined' && 'randomUUID' in crypto
    ? crypto.randomUUID()
    : `${Date.now()}-${Math.random().toString(36).slice(2)}`;
const unsettled = (r: ReceiptRow) =>
  round2(Number(r.netAmount) - Number(r.settledAmount ?? 0));

/** 从「待结汇」某一组打开时带入的事业部与币种 */
interface FxPreset {
  businessUnitId?: number;
  currencyCode: string;
}

/** 登记结汇单：照银行结汇流水填写，按先进先出预览分摊 */
const RegisterModal: React.FC<{
  open: boolean;
  pending: FxPending[];
  /** 从待结汇的某一组打开：事业部、币种按这一组带入（UI-139） */
  preset?: FxPreset;
  onClose: () => void;
  onDone: () => void;
}> = ({ open, pending, preset, onClose, onDone }) => {
  const { message } = App.useApp();
  const { palette } = useAppTheme();
  const [date, setDate] = useState<Dayjs>(dayjs());
  const [currency, setCurrency] = useState<string>();
  const [amount, setAmount] = useState<number | null>(null);
  const [rate, setRate] = useState<number | null>(null);
  const [fee, setFee] = useState<number | null>(null);
  const [cny, setCny] = useState<number | null>(null);
  /** 人民币按银行入账手动改过：不再随金额、汇率自动重算，直到点「按汇率重算」或再改金额 / 汇率 */
  const [manual, setManual] = useState(false);
  const [accounts, setAccounts] = useState<BankOption[]>([]);
  const [accountId, setAccountId] = useState<number>();
  const [remark, setRemark] = useState('');
  const [key, setKey] = useState(newKey);
  const [saving, setSaving] = useState(false);
  const [bu] = useBusinessUnits();
  const [unit, setUnit] = useState<number>();
  const [allAccounts, setAllAccounts] = useState<BankOption[]>([]);
  // 公司有事业部时每个事业部一个先进先出池子，只看所选事业部的待结汇与人民币账户
  const pools = bu.enabled
    ? pending.filter((p) => p.businessUnitId === unit)
    : pending;

  /** 转出账户（openspec fund-accounts D5，原型 D1）：钱从哪个外币账户出去；余额只在有「资金余额」权限时显示 */
  const [outId, setOutId] = useState<number>();
  const [balances, setBalances] = useState<Record<string, number>>({});
  const outAccounts = useMemo(
    () =>
      allAccounts.filter(
        (a) =>
          a.enabled &&
          holds(a, currency) &&
          (!bu.enabled || unit == null || coversUnit(a, unit)),
      ),
    [allAccounts, currency, bu.enabled, unit],
  );
  const outAccount = allAccounts.find((a) => a.id === outId);
  const inAccount = accounts.find((a) => a.id === accountId);
  const balanceOf = (id?: number, cur?: string) =>
    id == null || !cur ? undefined : balances[`${id}:${cur}`];

  const pickUnit = (u: number | undefined, list = allAccounts) => {
    setUnit(u);
    const ps = bu.enabled
      ? pending.filter((p) => p.businessUnitId === u)
      : pending;
    setCurrency(ps[0]?.currencyCode);
    // 入账账户须能收款、有人民币；默认取「结汇入账」的默认账户
    const ok = list.filter(
      (a) =>
        canReceive(a) && holds(a, 'CNY') && (!bu.enabled || coversUnit(a, u)),
    );
    setAccounts(ok);
    setAccountId(
      (payDefault(ok, PAY_SCENARIO.FX_IN, bu.enabled ? u : undefined) ?? ok[0])
        ?.id,
    );
  };

  // 换了币种或事业部：转出账户不再适用时换成第一个适用的
  useEffect(() => {
    if (!outAccounts.some((a) => a.id === outId)) setOutId(outAccounts[0]?.id);
  }, [outAccounts, outId]);

  /** 选转出账户：它只适用一个事业部时，所属事业部跟着带出 */
  const pickOut = (id: number) => {
    setOutId(id);
    const a = allAccounts.find((x) => x.id === id);
    const only =
      a?.businessUnitIds?.length === 1 ? a.businessUnitIds[0] : undefined;
    if (bu.enabled && only != null && only !== unit) {
      const keep = currency;
      pickUnit(only);
      if (keep) setCurrency(keep);
    }
  };

  useEffect(() => {
    if (!open) return undefined;
    const { live, cancel } = liveRequests();
    setDate(dayjs());
    setAmount(null);
    setRate(null);
    setFee(null);
    setCny(null);
    setManual(false);
    setRemark('');
    setKey(newKey());
    live(fundApi.balances())
      .then((b) =>
        setBalances(
          Object.fromEntries(
            b.accounts.flatMap((a) =>
              a.lines.map((l) => [
                `${a.accountId}:${l.currencyCode}`,
                l.balance,
              ]),
            ),
          ),
        ),
      )
      .catch(() => setBalances({}));
    live(bankOptionsApi.options())
      .then((list) => {
        setAllAccounts(list);
        pickUnit(
          preset ? preset.businessUnitId : pending[0]?.businessUnitId,
          list,
        );
        if (preset) setCurrency(preset.currencyCode);
      })
      .catch(() => setAccounts([]));
    return cancel;
  }, [open, pending, preset]);

  const pool = pools.find((p) => p.currencyCode === currency);
  /** 改金额、手续费或汇率时按「(金额 − 手续费) × 汇率」重算人民币 */
  const recalc = (a: number | null, r: number | null, f = fee) => {
    setManual(false);
    const net = a ? round2(a - (f ?? 0)) : 0;
    setCny(net > 0 && r ? settleCny(net, r) : null);
  };
  const preview = useMemo(() => {
    let left = amount ?? 0;
    return (pool?.receipts ?? []).map((r) => {
      const take = Math.min(left, unsettled(r));
      left = round2(left - take);
      const after =
        take <= 0 ? r.settleStatus : round2(take) >= unsettled(r) ? 3 : 2;
      return { r, take: round2(take), after };
    });
  }, [pool, amount]);

  /** 汇兑差异预览（原型 H4）：金额、入账人民币填好后取；偏离过大时要勾选「已核对银行水单」 */
  const [diff, setDiff] = useState<FxPreview>();
  const [previewing, setPreviewing] = useState(false);
  const [verified, setVerified] = useState(false);
  /** 保存时后端判定偏离过大的提示；预览没取到时靠它显示核对勾选 */
  const [deviated, setDeviated] = useState<string>();
  useEffect(() => {
    // 数字变了，之前的核对不再算数
    setVerified(false);
    setDiff(undefined);
    setDeviated(undefined);
    if (!open || !currency || !amount || !cny) {
      setPreviewing(false);
      return undefined;
    }
    let stale = false;
    setPreviewing(true);
    const timer = setTimeout(() => {
      fxApi
        .preview({
          businessUnitId: bu.enabled ? unit : undefined,
          currencyCode: currency,
          amount,
          amountCny: cny,
          feeAmount: fee ?? undefined,
        })
        .then((p) => !stale && setDiff(p ?? undefined))
        // 预览取不到不挡住登记：保存时后端同样检查偏离
        .catch(() => undefined)
        .finally(() => !stale && setPreviewing(false));
    }, 300);
    return () => {
      stale = true;
      clearTimeout(timer);
    };
  }, [open, currency, amount, cny, fee, unit, bu.enabled]);
  const mustVerify = !!diff?.overLimit || !!deviated;
  const needVerify = mustVerify && !verified;

  const errs = useFieldErrors(
    {
      currency: !currency && '请选择币种',
      amount: !amount && '请填写结汇金额',
      rate: !rate && '请填写结汇汇率',
      cny: !cny && '请填写实际入账人民币',
      account: !accountId && '请选择入账账户',
      out: !outId && '请选择转出账户',
    },
    open,
  );
  const submit = async () => {
    if (
      !errs.validate() ||
      !currency ||
      !amount ||
      !rate ||
      !cny ||
      !accountId ||
      !outId
    )
      return;
    setSaving(true);
    try {
      const s = await fxApi.create({
        settleDate: date.format('YYYY-MM-DD'),
        currencyCode: currency,
        amount,
        amountCny: cny,
        feeAmount: fee ?? undefined,
        bankAccountId: accountId,
        outAccountId: outId,
        remark: remark.trim() || undefined,
        idempotencyKey: key,
        businessUnitId: bu.enabled ? unit : undefined,
        slipVerified: verified || undefined,
      });
      message.success(
        s.difference
          ? `已登记结汇单 ${s.settleNo}，汇兑差异单 ${s.difference.differenceNo} 待确认`
          : `已登记结汇单 ${s.settleNo}`,
      );
      onDone();
      onClose();
    } catch (e) {
      const err = readBizError(e);
      if (err.errorCode === 'FX_DEVIATION') setDeviated(err.message);
      else message.error(err.message);
    } finally {
      setSaving(false);
    }
  };

  const label = (t: string) => <FieldLabel required>{t}</FieldLabel>;
  // 填过金额、汇率、手续费或备注后关闭先确认（UI-139 第 6 批 N3）
  const requestClose = useDirtyClose({
    open,
    onClose,
    dirty: amount != null || rate != null || fee != null || !!remark.trim(),
    what: '结汇单',
  });

  return (
    <Modal
      open={open}
      title="登记结汇单"
      width={900}
      okText="结汇"
      cancelText="取消"
      footer={pending.length === 0 ? null : undefined}
      confirmLoading={saving}
      okButtonProps={{ disabled: needVerify || previewing }}
      onOk={submit}
      onCancel={requestClose}
      destroyOnHidden
    >
      {pending.length === 0 ? (
        <EmptyState title="没有待结汇的外币到账" />
      ) : (
        <Space orientation="vertical" size={14} style={{ width: '100%' }}>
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
                onChange={pickOut}
                style={{ width: '100%' }}
                aria-label="转出账户"
                notFoundContent={`没有 ${currency ?? ''} 账户，请先在「资金账户」里添加`}
                options={outAccounts.map((a) => {
                  const bal = balanceOf(a.id, currency);
                  return {
                    value: a.id,
                    label: (
                      <BankAccountLabel
                        account={a}
                        hint={
                          bal != null
                            ? `余额 ${formatAmount(bal, currency ?? '')}`
                            : undefined
                        }
                      />
                    ),
                  };
                })}
              />
              {errs.error('out')}
            </div>
            <ArrowRight
              size={16}
              aria-hidden
              style={{ color: palette.mute, marginBottom: 8 }}
            />
            <div>
              {label('入账账户')}
              <Select
                status={errs.status('account')}
                value={accountId}
                onChange={setAccountId}
                style={{ width: '100%' }}
                aria-label="入账账户"
                options={accounts.map((a) => ({
                  value: a.id,
                  label: <BankAccountLabel account={a} name hint="CNY" />,
                }))}
              />
              {errs.error('account')}
            </div>
          </div>
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fill, minmax(180px, 1fr))',
              gap: 12,
            }}
          >
            <div>
              {label('结汇日期')}
              <DatePicker
                value={date}
                allowClear={false}
                disabledDate={(d) => d.isAfter(dayjs(), 'day')}
                onChange={(d) => d && setDate(d)}
                style={{ width: '100%' }}
              />
            </div>
            {bu.enabled && (
              <div>
                {label('所属事业部')}
                <UnitSelect
                  info={bu}
                  value={unit}
                  onChange={(u) => pickUnit(u)}
                  style={{ width: '100%' }}
                />
              </div>
            )}
            <div>
              {label('币种')}
              <Select
                status={errs.status('currency')}
                value={currency}
                onChange={setCurrency}
                style={{ width: '100%' }}
                options={pools.map((p) => ({
                  value: p.currencyCode,
                  label: p.currencyCode,
                }))}
              />
              {errs.error('currency')}
            </div>
            <div>
              {label('结汇金额')}
              <InputNumber<number>
                status={errs.status('amount')}
                min={0.01}
                max={pool?.balance}
                precision={2}
                value={amount}
                onChange={(v) => {
                  setAmount(v);
                  recalc(v, rate);
                }}
                prefix={currency}
                style={{ width: '100%' }}
                aria-label="结汇金额"
              />
              {errs.error('amount')}
            </div>
            <div>
              <FieldLabel>手续费</FieldLabel>
              <InputNumber<number>
                min={0}
                max={amount ?? undefined}
                precision={2}
                value={fee}
                placeholder="从结汇金额里扣"
                onChange={(v) => {
                  setFee(v);
                  recalc(amount, rate, v);
                }}
                prefix={currency}
                style={{ width: '100%' }}
                aria-label="手续费"
              />
            </div>
            <div>
              {label('结汇汇率')}
              <InputNumber<number>
                status={errs.status('rate')}
                min={0.000001}
                precision={6}
                value={rate}
                onChange={(v) => {
                  setRate(v);
                  recalc(amount, v);
                }}
                style={{ width: '100%' }}
                aria-label="结汇汇率"
              />
              {errs.error('rate')}
            </div>
            <div>
              {label('实际入账人民币')}
              <InputNumber<number>
                status={errs.status('cny')}
                min={0.01}
                precision={2}
                value={cny}
                onChange={(v) => {
                  setCny(v);
                  setManual(true);
                }}
                prefix="CNY"
                style={{ width: '100%' }}
                aria-label="实际入账人民币"
              />
              {errs.error('cny')}
              {manual && amount && cny ? (
                <div
                  style={{ fontSize: 12, color: palette.orange, marginTop: 4 }}
                >
                  已按银行入账修改，实际汇率{' '}
                  {formatRate(settleRate(round2(amount - (fee ?? 0)), cny))}
                  {rate ? (
                    <Button
                      type="link"
                      size="small"
                      style={{ padding: '0 0 0 6px', height: 'auto' }}
                      onClick={() => recalc(amount, rate)}
                    >
                      按汇率重算
                    </Button>
                  ) : null}
                </div>
              ) : amount && rate ? (
                <div
                  style={{ fontSize: 12, color: palette.mute, marginTop: 4 }}
                >
                  自动计算，与银行入账不一致时可直接修改
                </div>
              ) : null}
            </div>
          </div>
          <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
            <div style={{ flex: '1 1 320px' }}>
              <div
                style={{ fontSize: 12, color: palette.sub, marginBottom: 6 }}
              >
                说明
              </div>
              <Input
                value={remark}
                maxLength={500}
                placeholder="如 10 月第 2 批"
                onChange={(e) => setRemark(e.target.value)}
              />
            </div>
          </div>
          {amount && cny && outAccount && inAccount ? (
            <div
              style={{
                display: 'flex',
                flexWrap: 'wrap',
                gap: '8px 32px',
                padding: '12px 16px',
                borderRadius: 10,
                background: palette.neutralSoft,
              }}
            >
              <div>
                <div style={{ fontSize: 12, color: palette.sub }}>
                  {outAccount.label ?? outAccount.bankName}
                </div>
                <b className="num" style={{ color: palette.red }}>
                  − {formatAmount(amount, currency ?? '')}
                </b>
              </div>
              <div>
                <div style={{ fontSize: 12, color: palette.sub }}>
                  {inAccount.label ?? inAccount.bankName}
                </div>
                <b className="num" style={{ color: palette.green }}>
                  + {formatAmount(cny, 'CNY')}
                </b>
              </div>
            </div>
          ) : null}
          {diff && (
            <div
              data-testid="fx-preview"
              style={{
                display: 'flex',
                flexWrap: 'wrap',
                gap: '8px 32px',
                padding: '12px 16px',
                borderRadius: 10,
                background: palette.neutralSoft,
              }}
            >
              {(
                [
                  ['分摊到', `${diff.receiptCount} 笔收款`],
                  ['账面平均汇率', formatRate(diff.bookRate)],
                  ['账面人民币', formatAmount(diff.bookCny, 'CNY')],
                  [
                    '预计汇兑损益',
                    <>
                      CNY <GainText value={diff.gainCny} bold />
                    </>,
                  ],
                ] as [string, React.ReactNode][]
              ).map(([k, v]) => (
                <div key={k}>
                  <div style={{ fontSize: 12, color: palette.sub }}>{k}</div>
                  <b className="num">{v}</b>
                </div>
              ))}
            </div>
          )}
          {mustVerify && (
            <Alert
              type="error"
              showIcon
              title={
                diff?.overLimit ? deviationTitle(diff.deviation) : deviated
              }
              description={
                <>
                  <div>请核对结汇金额和实际入账人民币是否与银行水单一致。</div>
                  <Checkbox
                    checked={verified}
                    onChange={(e) => setVerified(e.target.checked)}
                    style={{ marginTop: 8 }}
                  >
                    已核对银行水单，金额和汇率无误
                  </Checkbox>
                </>
              }
            />
          )}
          <div style={{ color: palette.sub }}>
            <span>
              {bu.enabled
                ? `${bu.units.find((u) => u.id === unit)?.name ?? ''}可结汇的 `
                : ''}
              {currency} 待结汇余额{' '}
              {formatAmount(pool?.balance ?? 0, currency ?? 'USD')}
              {amount
                ? ` → 结汇后剩 ${formatAmount(round2((pool?.balance ?? 0) - amount), currency ?? 'USD')}`
                : ''}
            </span>
          </div>
          <div style={{ fontSize: 12, color: palette.mute }}>
            按到账日期先进先出分摊，一笔到账可以分次结完。与账面的差额进汇兑差异单，不改订单收入。
          </div>
          <Table
            rowKey={(x) => x.r.id}
            size="small"
            pagination={false}
            dataSource={preview}
            scroll={{ y: 280 }}
            columns={[
              {
                title: '到账日期',
                key: 'd',
                width: 100,
                render: (_, x) => x.r.receiptDate,
              },
              {
                title: 'PI',
                key: 'pi',
                width: 180,
                render: (_, x) => <ReceiptWho r={x.r} />,
              },
              {
                title: '待结汇',
                key: 'left',
                width: 130,
                align: 'right',
                render: (_, x) =>
                  formatAmount(unsettled(x.r), x.r.currencyCode),
              },
              {
                title: '本次结汇',
                key: 'take',
                width: 130,
                align: 'right',
                render: (_, x) =>
                  x.take > 0 ? (
                    <b style={num}>{formatAmount(x.take, x.r.currencyCode)}</b>
                  ) : (
                    '—'
                  ),
              },
              {
                title: '结汇后',
                key: 'after',
                width: 100,
                render: (_, x) => <SettlePill status={x.after} />,
              },
            ]}
          />
        </Space>
      )}
    </Modal>
  );
};

/** 帮助文字：help-texts.md「结汇管理」 */
export const HELP = {
  page: '外币到账攒一批结汇，按到账日期先进先出分摊。到账按下单汇率确定人民币，结汇的差额生成汇兑差异单，确认后计入汇兑损益，不影响订单',
  pending: '按先进先出顺序，下一次结汇从最上面开始',
} as const;

/** 财务管理 → 结汇单：外币到账攒一批结汇，按先进先出分摊到每笔到账 */
const FxSettlementPage: React.FC = () => {
  const { palette } = useAppTheme();
  const access = useAccess() as Record<string, boolean>;
  const canSettle = !!access['finance:fx:settle'];
  const [params] = useSearchParams();
  const urlTab = params.get('tab');
  const [tab, setTab] = useState(
    urlTab && ['pending', 'differences'].includes(urlTab) ? urlTab : 'list',
  );
  /** 待确认的汇兑差异单数量；没取到时页签只写名称 */
  const [diffCount, setDiffCount] = useState<number>();
  const loadDiffCount = useCallback(() => {
    differenceApi
      .pendingCount()
      .then(setDiffCount)
      .catch(() => undefined);
  }, []);
  const [pending, setPending] = useState<FxPending[]>([]);
  const [rows, setRows] = useState<FxSettlement[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = usePageSize(20);
  const [bu] = useBusinessUnits();
  const [unitFilter, setUnitFilter] = useState<number>();
  const [currency, setCurrency] = useState<string>();
  // 结汇日期默认最近 3 个月，清空看全部
  const [range, setRange] = useState<[Dayjs, Dayjs] | null>(recentRange);
  const [includeVoid, setIncludeVoid] = useState(false);
  /** 搜索区里还没点「查询」的条件 */
  const [draft, setDraft] = useState(() => ({
    unit: undefined as number | undefined,
    currency: undefined as string | undefined,
    range: recentRange() as [Dayjs, Dayjs] | null,
    includeVoid: false,
  }));
  const [loading, setLoading] = useState(true);
  /** 列表取失败的原因：表格里显示原因加重试，不只弹提示后显示「没有…」（UI-139 C6） */
  const [error, setError] = useState<string>();
  /** 登记结汇单弹窗：页头打开不带参数；从待结汇某一组打开带入事业部与币种 */
  const [registering, setRegistering] = useState<{ preset?: FxPreset }>();
  const [diffKey, setDiffKey] = useState(0);

  const latest = useLatestRequest();
  const load = useCallback(async () => {
    const current = latest();
    setLoading(true);
    setError(undefined);
    try {
      const [res, p] = await Promise.all([
        fxApi.page({
          page,
          pageSize,
          businessUnitId: unitFilter,
          currencyCode: currency,
          dateFrom: range?.[0].format('YYYY-MM-DD'),
          dateTo: range?.[1].format('YYYY-MM-DD'),
          includeVoid: includeVoid || undefined,
        }),
        fxApi.pending(),
      ]);
      if (!current()) return;
      setRows(res.records);
      setTotal(res.total);
      setPending(p);
    } catch (e) {
      if (!current()) return;
      setRows([]);
      // 总数也清掉，分页不按上次的总数显示页码
      setTotal(0);
      setError(readBizError(e).message);
    } finally {
      if (current()) setLoading(false);
    }
  }, [page, pageSize, unitFilter, currency, range, includeVoid, latest]);

  useEffect(() => {
    load();
  }, [load]);
  useEffect(() => {
    loadDiffCount();
  }, [loadDiffCount]);

  // 从其他页面返回时重新取数（audit UI-055）

  useOnReactivate(() => {
    load();
    loadDiffCount();
  });

  const open = (id: number) => history.push(`/finance/fx-settlements/${id}`);

  const pendingCount = pending.reduce((s, p) => s + p.receipts.length, 0);

  const columns: TableColumnsType<FxSettlement> = [
    {
      title: '结汇单号',
      dataIndex: 'settleNo',
      width: 150,
      fixed: 'left',
      render: (v: string, r) => (
        <CopyText text={v}>
          <button
            type="button"
            className="zhul-link"
            onClick={() => open(r.id)}
            style={{
              textDecoration: r.status === 2 ? 'line-through' : undefined,
            }}
          >
            {v}
          </button>
        </CopyText>
      ),
    },
    { title: '结汇日期', dataIndex: 'settleDate', width: 120 },
    ...(bu.enabled
      ? [
          {
            title: '所属事业部',
            key: 'unit',
            width: 180,
            render: (_: unknown, r: FxSettlement) => (
              <UnitPill info={bu} id={r.businessUnitId} />
            ),
          },
        ]
      : []),
    {
      title: '结汇金额',
      dataIndex: 'amount',
      width: 144,
      align: 'right',
      render: (v: number, r) => (
        <span style={num}>{formatAmount(v, r.currencyCode)}</span>
      ),
    },
    {
      title: '手续费',
      dataIndex: 'feeAmount',
      width: 110,
      align: 'right',
      render: (v: number | undefined, r) =>
        Number(v ?? 0) > 0 ? (
          <span style={num}>{formatAmount(v, r.currencyCode)}</span>
        ) : (
          <span style={{ color: palette.mute }}>—</span>
        ),
    },
    {
      title: '入账人民币',
      dataIndex: 'amountCny',
      width: 130,
      align: 'right',
      render: (v: number) => <b style={num}>{formatMoney(v)}</b>,
    },
    {
      title: '汇率',
      dataIndex: 'exchangeRate',
      width: 100,
      align: 'right',
      render: (v: number) => <span style={num}>{formatRate(v)}</span>,
    },
    {
      title: '转出账户',
      dataIndex: 'outAccountName',
      width: 160,
      ellipsis: true,
      render: (v?: string) => v || '—',
    },
    {
      title: '入账账户',
      dataIndex: 'bankAccountName',
      width: 180,
      ellipsis: true,
    },
    {
      title: '分摊笔数',
      align: 'right' as const,
      dataIndex: 'allocationCount',
      width: 90,
    },
    {
      title: '状态',
      dataIndex: 'status',
      width: 110,
      render: (v: number, r) =>
        v === 2 ? (
          <div>
            <Pill tone="mute">已作废</Pill>
            <div style={{ fontSize: 12, color: palette.mute }}>
              {r.voidReason}
            </div>
          </div>
        ) : r.migrated ? (
          <Pill tone="gray">迁移</Pill>
        ) : (
          <Pill tone="green">有效</Pill>
        ),
    },
    ...auditColumns<FxSettlement>(),
    // 操作列只有「查看」，和可点的单号重复，去掉（用户决定 4，UI-139 C9）
  ];
  const columnsSet = useColumnSettings('finance-fx-settlements', columns, {
    hidden: ['手续费', '分摊笔数', ...(bu.enabled ? ['所属事业部'] : [])],
  });

  const pendingColumns: TableColumnsType<ReceiptRow> = [
    dateColumn({ title: '到账日期', dataIndex: 'receiptDate' }),
    {
      title: 'PI · 客户',
      key: 'pi',
      width: 220,
      render: (_, r) => <ReceiptWho r={r} />,
    },
    { title: '付款方式', dataIndex: 'paymentMethodName', width: 110 },
    {
      title: '实收',
      dataIndex: 'netAmount',
      width: 130,
      align: 'right',
      render: (v: number, r) => formatAmount(v, r.currencyCode),
    },
    {
      title: '已结汇',
      dataIndex: 'settledAmount',
      width: 120,
      align: 'right',
      render: (v: number | undefined, r) =>
        v ? (
          formatAmount(v, r.currencyCode)
        ) : (
          <span style={{ color: palette.mute }}>—</span>
        ),
    },
    {
      title: '待结汇',
      key: 'left',
      width: 130,
      align: 'right',
      render: (_, r) => (
        <b style={{ ...num, color: palette.orange }}>
          {formatAmount(unsettled(r), r.currencyCode)}
        </b>
      ),
    },
    {
      // 待结汇部分 × 记账汇率，与上面的合计同一口径（后端逐笔 HALF_UP 两位）
      title: '账面人民币',
      key: 'bookCny',
      width: 130,
      align: 'right',
      render: (_, r) => (
        <span style={num}>
          {formatAmount(settleCny(unsettled(r), Number(r.exchangeRate)), 'CNY')}
        </span>
      ),
    },
  ];

  return (
    <div>
      <PageHeader
        help={HELP.page}
        extra={
          canSettle && (
            <Button
              type="primary"
              icon={<Plus size="1em" />}
              onClick={() => setRegistering({})}
            >
              登记结汇单
            </Button>
          )
        }
      />
      <ViewTabs
        // 工作队列：数量为 0 也写出来，表示这一项处理完了（用户决定 7）
        queue
        activeKey={tab}
        onChange={setTab}
        items={[
          {
            key: 'list',
            label: '结汇单',
            children: (
              <>
                <FilterCard
                  instant
                  onSearch={() => {
                    setUnitFilter(draft.unit);
                    setCurrency(draft.currency);
                    setRange(draft.range);
                    setIncludeVoid(draft.includeVoid);
                    setPage(1);
                  }}
                  onReset={() => {
                    const d = {
                      unit: undefined,
                      currency: undefined,
                      range: recentRange(),
                      includeVoid: false,
                    };
                    setDraft(d);
                    setUnitFilter(undefined);
                    setCurrency(undefined);
                    setRange(d.range);
                    setIncludeVoid(false);
                    setPage(1);
                  }}
                  moreCount={
                    [
                      bu.enabled ? unitFilter : undefined,
                      includeVoid || undefined,
                    ].filter((v) => v != null).length
                  }
                  more={
                    <>
                      {bu.enabled && (
                        <FilterField label="所属事业部">
                          <Select
                            allowClear
                            placeholder="全部"
                            aria-label="所属事业部"
                            value={draft.unit}
                            onChange={(v) => setDraft({ ...draft, unit: v })}
                            options={unitFilterOptions(bu, false)}
                          />
                        </FilterField>
                      )}
                      <FilterField label="已作废">
                        <Checkbox
                          checked={draft.includeVoid}
                          onChange={(e) =>
                            setDraft({
                              ...draft,
                              includeVoid: e.target.checked,
                            })
                          }
                        >
                          一并显示
                        </Checkbox>
                      </FilterField>
                    </>
                  }
                >
                  <FilterField label="结汇日期" span={2}>
                    <DatePicker.RangePicker
                      style={{ width: '100%' }}
                      aria-label="结汇日期"
                      value={draft.range}
                      onChange={(v) =>
                        setDraft({
                          ...draft,
                          range: v?.[0] && v[1] ? [v[0], v[1]] : null,
                        })
                      }
                    />
                  </FilterField>
                  <FilterField label="币种">
                    <Select
                      allowClear
                      placeholder="全部"
                      aria-label="币种"
                      value={draft.currency}
                      onChange={(v) => setDraft({ ...draft, currency: v })}
                      options={['USD', 'EUR', 'GBP', 'RUB'].map((c) => ({
                        value: c,
                        label: c,
                      }))}
                    />
                  </FilterField>
                </FilterCard>
                <MainCard
                  settings={columnsSet.settings}
                  count={error ? undefined : total}
                  unit="张"
                  loading={loading}
                >
                  <Table<FxSettlement>
                    rowKey="id"
                    loading={loading}
                    columns={columnsSet.columns}
                    dataSource={rows}
                    locale={{
                      // 默认的近 3 个月不算筛选：只有它时按「默认视图为空」写结论，给「看待结汇」「查看全部时间」，
                      // 不写「没有符合条件的结汇单」让「清空筛选」又回到近 3 个月打转（UI-139 第 6 批）
                      emptyText: listEmpty({
                        loading,
                        error,
                        onRetry: load,
                        done: !hasFilter(
                          { unitFilter, currency, range, includeVoid },
                          { range: recentRange() },
                        ) &&
                          !!range && {
                            title: '近 3 个月没有结汇单',
                            onShowAll: () => {
                              setDraft({ ...draft, range: null });
                              setRange(null);
                              setPage(1);
                            },
                            action: pendingCount > 0 && (
                              <Button onClick={() => setTab('pending')}>
                                看待结汇 · {pendingCount}
                              </Button>
                            ),
                          },
                        filtered: hasFilter(
                          { unitFilter, currency, range, includeVoid },
                          { range: recentRange() },
                        ),
                        noun: '结汇单',
                        empty: { title: '还没有结汇单' },
                      }),
                    }}
                    scroll={{ x: tableScrollX(columnsSet.columns) }}
                    pagination={{
                      ...PAGER_STYLE,
                      current: page,
                      pageSize,
                      total,
                      onChange: (p, s) => {
                        setPage(p);
                        setPageSize(s);
                      },
                    }}
                  />
                </MainCard>
              </>
            ),
          },
          {
            key: 'pending',
            label: '待结汇',
            count: pendingCount,
            children:
              pending.length === 0 ? (
                <MainCard>
                  <EmptyState title="外币到账都已结汇" />
                </MainCard>
              ) : (
                <Space
                  orientation="vertical"
                  size={16}
                  style={{ width: '100%' }}
                >
                  {pending.map((p) => (
                    <div key={`${p.businessUnitId ?? ''}-${p.currencyCode}`}>
                      {/* 每个「事业部 + 币种」一组：原三张统计卡改为该组的汇总行，紧跟该组的到账表格 */}
                      <SummaryBar
                        items={[
                          {
                            key: 'balance',
                            label: `${bu.enabled ? `${bu.units.find((u) => u.id === p.businessUnitId)?.name ?? ''} · ` : ''}${p.currencyCode} 待结汇余额`,
                            value: p.balance,
                            currency: p.currencyCode,
                            sub: `${p.receipts.length} 笔`,
                          },
                          {
                            key: 'cny',
                            label: '账面人民币',
                            help: '还没结汇的部分按各笔到账的记账汇率折算；结汇时与实际入账的差额进汇兑差异单',
                            value: formatAmount(p.bookCny, 'CNY'),
                          },
                        ]}
                      />
                      <MainCard
                        left={
                          <>
                            <CardTitle>待结汇的到账</CardTitle>
                            <HelpTip title={HELP.pending} />
                          </>
                        }
                        // 每组都能直接结汇，事业部与币种按这一组带入，不用回页头重选（UI-139）
                        right={
                          canSettle && (
                            <Button
                              icon={<Plus size="1em" />}
                              onClick={() =>
                                setRegistering({
                                  preset: {
                                    businessUnitId: p.businessUnitId,
                                    currencyCode: p.currencyCode,
                                  },
                                })
                              }
                            >
                              登记结汇单
                            </Button>
                          )
                        }
                      >
                        <Table<ReceiptRow>
                          rowKey="id"
                          size="middle"
                          columns={pendingColumns}
                          dataSource={p.receipts}
                          pagination={false}
                          scroll={{ x: tableScrollX(pendingColumns) }}
                        />
                      </MainCard>
                    </div>
                  ))}
                </Space>
              ),
          },
          {
            key: 'differences',
            label: '汇兑差异',
            count: diffCount,
            children: (
              // 登记结汇单后重新取数
              <DifferencesTab key={diffKey} onChanged={loadDiffCount} />
            ),
          },
        ]}
      />
      <RegisterModal
        open={!!registering}
        pending={pending}
        preset={registering?.preset}
        onClose={() => setRegistering(undefined)}
        onDone={() => {
          load();
          loadDiffCount();
          setDiffKey((k) => k + 1);
        }}
      />
    </div>
  );
};

export default FxSettlementPage;
