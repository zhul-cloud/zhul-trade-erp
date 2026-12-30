import { history, Link, useAccess } from '@umijs/max';
import type { TableColumnsType } from 'antd';
import {
  App,
  Button,
  Checkbox,
  DatePicker,
  Drawer,
  Input,
  InputNumber,
  Segmented,
  Select,
  Space,
  Table,
} from 'antd';
import dayjs, { type Dayjs } from 'dayjs';
import { CalendarCheck, Plus, Search, Trash2 } from 'lucide-react';
import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import BankAccountLabel from '@/components/BankAccountLabel';
import { Callout } from '@/components/Callout';
import { useColumnSettings } from '@/components/ColumnSettings';
import { useDirtyClose } from '@/components/ConfirmDanger';
import { listEmpty, tableEmpty } from '@/components/EmptyState';
import { useFieldErrors } from '@/components/FieldErrors';
import FieldLabel from '@/components/FieldLabel';
import {
  FilterCard,
  FilterField,
  MainCard,
  PageHeader,
} from '@/components/ListLayout';
import { useOnReactivate } from '@/components/PageTabs/hooks';
import { dateColumn, partyColumn } from '@/components/TableColumns';
import { Pill } from '@/pages/inquiry/shared/components';
import {
  auditColumns,
  SHOP_CHANNELS,
  SupplierPicker,
} from '@/pages/purchase/components';
import { CURRENCIES } from '@/pages/quotation/components';
import { useUserOptions } from '@/pages/sales/orders/dialogs';
import {
  type BankOption,
  bankOptionsApi,
  readBizError,
} from '@/pages/sales/service';
import { AttachmentWall, DOC_PATHS } from '@/pages/warehouse/components';
import type { Attachment } from '@/pages/warehouse/service';
import { useAppTheme } from '@/theme/AppTheme';
import {
  PUBLIC_UNIT,
  UnitPill,
  UnitSelect,
  unitFilterOptions,
  unitOrPublic,
  useBusinessUnits,
} from '@/utils/businessUnit';
import { recentRange } from '@/utils/dateRange';
import {
  DICT_SOURCE_CHANNEL,
  useDictOptions,
  useDictTexts,
} from '@/utils/dict';
import { formatAmount, formatMoney } from '@/utils/format';
import {
  canPay,
  coversUnit,
  holds,
  isPersonal,
  PAY_SCENARIO,
  payDefault,
} from '@/utils/fundAccount';
import { liveRequests, useLatestRequest } from '@/utils/liveRequests';
import { PAGER_STYLE, usePageSize } from '@/utils/pageSize';
import { tableScrollX } from '@/utils/tableScroll';
import { fundApi } from '../fund-balances/service';
import {
  ACCEPT_PROOF,
  PayStatusPill,
  ProofLinks,
} from '../payables/components';
import { PAY_WAY_TONE } from '../payables/payMethod';
import { METHOD, PAYEE } from '../payables/service';
import { afterSalesOptions } from '../refunds/service';
import {
  type Expense,
  type ExpenseQuery,
  expenseApi,
  type SaveExpenseBody,
  type SoItemOption,
} from '../reimbursements/service';

// 金额不折行（audit UI-041）
const num: React.CSSProperties = {
  fontVariantNumeric: 'tabular-nums',
  whiteSpace: 'nowrap',
};
const round2 = (n: number) => Math.round(n * 100) / 100;
/** 抽屉表单两列栅格：同一行最多两个等宽字段，间距 16（规范「表单弹窗结构」） */
const GRID2: React.CSSProperties = {
  display: 'grid',
  gridTemplateColumns: 'repeat(2, minmax(0, 1fr))',
  gap: 16,
};
/** 长字段占整行 */
const SPAN2: React.CSSProperties = { gridColumn: '1 / -1' };

interface AllocRow {
  soId?: number;
  soItemId: number;
  soNo: string;
  model: string;
  amount: number | null;
}

/** 新建与修改费用单 */
export const ExpenseDrawer: React.FC<{
  open: boolean;
  editing?: Expense;
  onClose: () => void;
  onDone: () => void;
}> = ({ open, editing, onClose, onDone }) => {
  const { message } = App.useApp();
  const { palette } = useAppTheme();
  const users = useUserOptions();
  const [name, setName] = useState('');
  const [category, setCategory] = useState<string>();
  const categories = useDictTexts('expense_category');
  const [months, setMonths] = useState<number | null>(1);
  // 获客渠道（12-04 反馈第 7 条）：算进这个渠道的获客投入，商机统计「投入产出」用
  const [channel, setChannel] = useState<number>();
  const { options: channelOptions } = useDictOptions(DICT_SOURCE_CHANNEL);
  const [date, setDate] = useState<Dayjs>(dayjs());
  const [payeeType, setPayeeType] = useState<number>(PAYEE.OTHER);
  const [supplierId, setSupplierId] = useState<number>();
  const [supplierName, setSupplierName] = useState<string>();
  const [shopChannel, setShopChannel] = useState<number>(1);
  const [shopName, setShopName] = useState('');
  const [payeeName, setPayeeName] = useState('');
  const [currency, setCurrency] = useState('CNY');
  const [amount, setAmount] = useState<number | null>(null);
  const [method, setMethod] = useState<number>(METHOD.COMPANY);
  const [advanceUserId, setAdvanceUserId] = useState<number>();
  // 私对私：我方个人账户、对方收款方式与账号（spec finance/expense「录入费用单」）；账户扣款：我方能付款的账户
  const [payAccounts, setPayAccounts] = useState<BankOption[]>([]);
  const [balances, setBalances] = useState<Record<string, number>>({});
  const [bankAccountId, setBankAccountId] = useState<number>();
  const [payeeChannel, setPayeeChannel] = useState(1);
  const [payeeAccountName, setPayeeAccountName] = useState('');
  const [payeeAccountNo, setPayeeAccountNo] = useState('');
  const [remark, setRemark] = useState('');
  const [files, setFiles] = useState<Attachment[]>([]);
  const [allocs, setAllocs] = useState<AllocRow[]>([]);
  const [bu] = useBusinessUnits();
  const canDeduct = !!(useAccess() as Record<string, boolean>)[
    'finance:payment:register'
  ];
  const [unit, setUnit] = useState<number>(PUBLIC_UNIT);
  /** 用户这次打开后自己选过事业部：之后到达的默认事业部不再覆盖 */
  const unitTouched = useRef(false);
  const [options, setOptions] = useState<SoItemOption[]>([]);
  const [saving, setSaving] = useState(false);
  // 生效后金额、币种、收款方、付款方式与发生日期不能改，录错作废重开（change finance-expense-docs）
  const locked = !!editing;
  const [afterSalesId, setAfterSalesId] = useState<number>();
  const [asOptions, setAsOptions] = useState<
    { value: number; label: string }[]
  >([]);
  const allocSoIds = [
    ...new Set(allocs.map((a) => a.soId).filter((x): x is number => !!x)),
  ].join(',');
  // 关联售后单：分摊订单的售后单（spec finance/expense「费用单关联售后单」）
  // 分摊订单变了：不再属于这些订单的售后单一并清掉，迟到的旧结果丢弃（audit BUS-056）
  useEffect(() => {
    const ids = allocSoIds ? allocSoIds.split(',').map(Number) : [];
    if (ids.length === 0) {
      setAsOptions([]);
      setAfterSalesId(undefined);
      return undefined;
    }
    const { live, cancel } = liveRequests();
    live(Promise.all(ids.map((id) => afterSalesOptions(id).catch(() => null))))
      .then((rows) => {
        const list = rows.flatMap((r) => r ?? []);
        setAsOptions(
          list.map((x) => ({
            value: x.id,
            label: `${x.asNo} · ${x.statusName} · ${x.symptom}`,
          })),
        );
        // 有订单没取到时不清，免得把仍有效的关联误清掉
        if (rows.some((r) => r === null)) return;
        setAfterSalesId((cur) =>
          cur !== undefined && list.some((x) => x.id === cur) ? cur : undefined,
        );
      })
      .catch(() => setAsOptions([]));
    return cancel;
  }, [allocSoIds]);

  useEffect(() => {
    if (!open) return;
    const e = editing;
    setName(e?.name ?? '');
    setCategory(e?.category);
    setMonths(e?.amortizeMonths ?? 1);
    setChannel(e?.sourceChannel || undefined);
    setDate(e ? dayjs(e.occurDate) : dayjs());
    setPayeeType(e?.payeeType ?? PAYEE.OTHER);
    setSupplierId(e?.supplierId);
    setSupplierName(e?.payeeName);
    setShopChannel(e?.shopPlatform ? Number(e.shopPlatform) : 1);
    setShopName(e?.shopName ?? '');
    setPayeeName(e?.payeeType === PAYEE.OTHER ? e.payeeName : '');
    setCurrency(e?.currencyCode ?? 'CNY');
    setAmount(e?.amount ?? null);
    setMethod(e?.method ?? METHOD.COMPANY);
    setAdvanceUserId(e?.advanceUserId);
    setBankAccountId(undefined);
    setPayeeChannel(1);
    setPayeeAccountName('');
    setPayeeAccountNo('');
    setRemark(e?.remark ?? '');
    unitTouched.current = false;
    setUnit(e ? (e.businessUnitId ?? PUBLIC_UNIT) : PUBLIC_UNIT);
    setFiles((e?.attachments ?? []) as unknown as Attachment[]);
    setAfterSalesId(e?.afterSalesId ?? undefined);
    setAllocs(
      (e?.allocations ?? []).map((a) => ({
        soId: a.soId,
        soItemId: a.soItemId,
        soNo: a.soNo ?? '',
        model: a.model ?? '',
        amount: a.amount,
      })),
    );
    expenseApi
      .soItems()
      .then(setOptions)
      .catch(() => setOptions([]));
    if (!e) {
      bankOptionsApi
        .options()
        .then((list) => setPayAccounts(list.filter(canPay)))
        .catch(() => setPayAccounts([]));
      // 余额只在有「资金余额」权限时显示
      fundApi
        .balances()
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
    }
  }, [open, editing]);

  // 付款账户：账户有费用币种或人民币才能选（只有人民币时按人民币出账，openspec fund-accounts D4）；
  // 私对私只列个人账户，默认「私对私 · 银行卡」的默认账户；账户扣款列全部能付款的账户（含平台）
  // 归属某个事业部的费用只列适用它的账户、带出它的默认账户；公共费用不限（BUS-123）
  const payUnit = unit != null && unit !== PUBLIC_UNIT ? unit : undefined;
  const methodAccounts = useMemo(
    () =>
      payAccounts.filter(
        (a) =>
          (holds(a, currency) || holds(a, 'CNY')) &&
          coversUnit(a, payUnit) &&
          (method === METHOD.DEDUCT || isPersonal(a)),
      ),
    [payAccounts, currency, method, payUnit],
  );
  useEffect(() => {
    if ((method !== METHOD.PRIVATE && method !== METHOD.DEDUCT) || editing)
      return;
    setBankAccountId((cur) =>
      cur && methodAccounts.some((a) => a.id === cur)
        ? cur
        : method === METHOD.PRIVATE
          ? (
              payDefault(methodAccounts, PAY_SCENARIO.PRIV_BANK, payUnit) ??
              methodAccounts[0]
            )?.id
          : undefined,
    );
  }, [method, editing, methodAccounts, payUnit]);
  const balanceText = (a: BankOption) => {
    const cur = holds(a, currency) ? currency : 'CNY';
    const v = balances[`${a.id}:${cur}`];
    return v == null ? cur : `余额 ${formatAmount(v, cur)}`;
  };
  const deductAccount = payAccounts.find((a) => a.id === bankAccountId);

  // 默认事业部单独补：新建时信息晚到也只填事业部，不重置已填写的内容（UI-018）
  useEffect(() => {
    if (!open || editing || unitTouched.current) return;
    setUnit(bu.myUnitId ?? PUBLIC_UNIT);
  }, [open, editing, bu.myUnitId]);

  const allocTotal = round2(allocs.reduce((s, a) => s + (a.amount ?? 0), 0));
  const allocOk = allocs.length === 0 || allocTotal === round2(amount ?? 0);

  const errs = useFieldErrors(
    {
      name: !name.trim() && '请填写名称',
      amount: !amount && '请填写金额',
      bank:
        !editing &&
        (method === METHOD.PRIVATE || method === METHOD.DEDUCT) &&
        !bankAccountId &&
        (method === METHOD.DEDUCT ? '请选择扣款账户' : '请选择付款账户'),
      payeeName:
        !editing &&
        method === METHOD.PRIVATE &&
        !payeeAccountName.trim() &&
        '请填写对方户名',
      payeeNo:
        !editing &&
        method === METHOD.PRIVATE &&
        !payeeAccountNo.trim() &&
        '请填写对方账号',
      files:
        !editing &&
        (method === METHOD.PRIVATE || method === METHOD.DEDUCT) &&
        files.length === 0 &&
        (method === METHOD.DEDUCT
          ? '账户扣款请上传扣费截图'
          : '私对私请上传付款凭证'),
    },
    open,
  );
  const save = async () => {
    if (!errs.validate() || !amount) return;
    if (!allocOk) {
      message.error('分摊合计须等于费用金额');
      return;
    }
    const isPrivate = !editing && method === METHOD.PRIVATE;
    if (isPrivate) {
    }
    const body: SaveExpenseBody = {
      name: name.trim(),
      category: category ?? (allocs.length ? 'ORDER' : 'OTHER'),
      amortizeMonths: months ?? 1,
      sourceChannel: allocs.length ? 0 : (channel ?? 0),
      occurDate: date.format('YYYY-MM-DD'),
      payeeType,
      supplierId:
        payeeType === PAYEE.SUPPLIER || payeeType === PAYEE.FORWARDER
          ? supplierId
          : undefined,
      shopChannel: payeeType === PAYEE.SHOP ? shopChannel : undefined,
      shopName: payeeType === PAYEE.SHOP ? shopName : undefined,
      payeeName: payeeType === PAYEE.OTHER ? payeeName : undefined,
      currencyCode: currency,
      amount,
      method,
      advanceUserId: method === METHOD.ADVANCE ? advanceUserId : undefined,
      ...(!editing && method === METHOD.DEDUCT ? { bankAccountId } : {}),
      ...(isPrivate
        ? {
            bankAccountId,
            payeeChannel,
            payeeAccountName: payeeAccountName.trim(),
            payeeAccountNo: payeeAccountNo.trim(),
          }
        : {}),
      remark: remark.trim() || undefined,
      attachmentIds: files.map((f) => f.id),
      businessUnitId: unitOrPublic(unit),
      allocations: allocs
        .filter((a) => a.amount)
        .map((a) => ({ soItemId: a.soItemId, amount: a.amount as number })),
      afterSalesId,
    };
    setSaving(true);
    try {
      if (editing) await expenseApi.update(editing.id, body);
      else await expenseApi.create(body);
      message.success('费用单已保存');
      onDone();
      onClose();
    } catch (e) {
      message.error(readBizError(e).message);
    } finally {
      setSaving(false);
    }
  };

  const label = (text: string, required = true) => (
    <FieldLabel required={required}>{text}</FieldLabel>
  );
  // 名称、类别、金额、收款方、备注、附件、分摊和打开时不一样了，关闭前确认（UI-139 第 6 批 N3）
  const requestClose = useDirtyClose({
    open,
    onClose,
    dirty:
      name !== (editing?.name ?? '') ||
      category !== editing?.category ||
      amount !== (editing?.amount ?? null) ||
      payeeName !==
        (editing?.payeeType === PAYEE.OTHER ? editing.payeeName : '') ||
      remark !== (editing?.remark ?? '') ||
      files.length !== (editing?.attachments?.length ?? 0) ||
      allocs.length !== (editing?.allocations?.length ?? 0),
    what: '费用单',
  });

  return (
    <Drawer
      mask={{ closable: false }}
      open={open}
      onClose={requestClose}
      size="min(780px, 96vw)"
      destroyOnHidden
      title={editing ? `修改费用单 ${editing.expenseNo}` : '新建费用单'}
      footer={
        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10 }}>
          <Button onClick={requestClose}>取消</Button>
          <Button type="primary" loading={saving} onClick={save}>
            保存
          </Button>
        </div>
      }
    >
      <Space orientation="vertical" size={16} style={{ width: '100%' }}>
        {locked && (
          <Callout>
            金额、币种、收款方、付款方式与发生日期不能修改，录错请作废后重新登记
          </Callout>
        )}
        {/* 两列栅格：同一行最多两个等宽字段，收款方、付款方式这类长字段占整行（UI-139，规范「表单弹窗结构」） */}
        <div style={GRID2}>
          <div>
            {label('名称')}
            <Input
              status={errs.status('name')}
              value={name}
              onChange={(e) => setName(e.target.value)}
              aria-label="名称"
              maxLength={64}
              placeholder="如 补发运费"
            />
            {errs.error('name')}
          </div>
          <div>
            {label('费用类别')}
            <Select
              style={{ width: '100%' }}
              value={category ?? (allocs.length ? 'ORDER' : 'OTHER')}
              onChange={setCategory}
              aria-label="费用类别"
              options={categories.map((c) => ({
                value: c.code,
                label: c.name,
              }))}
            />
          </div>
          <div>
            {label('发生日期')}
            <DatePicker
              value={date}
              disabled={locked}
              onChange={(d) => d && setDate(d)}
              aria-label="发生日期"
              disabledDate={(d) => d.isAfter(dayjs(), 'day')}
              allowClear={false}
              style={{ width: '100%' }}
            />
          </div>
          <div>
            {label('分摊月数', false)}
            <InputNumber<number>
              min={1}
              max={36}
              precision={0}
              value={months}
              onChange={setMonths}
              suffix="个月"
              style={{ width: '100%' }}
              aria-label="分摊月数"
            />
          </div>
          {allocs.length === 0 && (
            <div style={SPAN2}>
              {label('获客渠道', false)}
              <Select
                id="expense-channel"
                allowClear
                style={{ width: '100%' }}
                value={channel}
                onChange={setChannel}
                placeholder="不是获客投入可不选"
                aria-label="获客渠道"
                options={channelOptions}
              />
              <div style={{ fontSize: 12, color: palette.mute, marginTop: 4 }}>
                {amortizeHint(date, months ?? 1, amount, currency) ||
                  '算进这个渠道的获客投入，用于商机统计的投入产出'}
              </div>
            </div>
          )}
          <div style={SPAN2}>
            {label('收款方')}
            <div style={{ display: 'flex', gap: 8 }}>
              <Select
                style={{ width: 120, flex: 'none' }}
                value={payeeType}
                disabled={locked}
                onChange={setPayeeType}
                aria-label="收款方类型"
                options={[
                  { value: PAYEE.OTHER, label: '其他' },
                  { value: PAYEE.SUPPLIER, label: '供应商' },
                  { value: PAYEE.FORWARDER, label: '货代' },
                  { value: PAYEE.SHOP, label: '线上店铺' },
                ]}
              />
              {locked &&
                (payeeType === PAYEE.SUPPLIER ||
                  payeeType === PAYEE.FORWARDER) && (
                  <Input
                    style={{ flex: 1, minWidth: 0 }}
                    value={supplierName}
                    disabled
                    aria-label={
                      payeeType === PAYEE.FORWARDER ? '货代' : '供应商'
                    }
                  />
                )}
              {!locked &&
                (payeeType === PAYEE.SUPPLIER ||
                  payeeType === PAYEE.FORWARDER) && (
                  <SupplierPicker
                    key={payeeType}
                    forwarder={payeeType === PAYEE.FORWARDER}
                    placeholder={
                      payeeType === PAYEE.FORWARDER ? '搜索货代' : '搜索供应商'
                    }
                    value={supplierId}
                    label={supplierName}
                    aria-label={
                      payeeType === PAYEE.FORWARDER ? '货代' : '供应商'
                    }
                    style={{ flex: 1, minWidth: 0 }}
                    onChange={(id, n) => {
                      setSupplierId(id);
                      setSupplierName(n);
                    }}
                  />
                )}
              {payeeType === PAYEE.SHOP && (
                <>
                  <Select
                    style={{ width: 120, flex: 'none' }}
                    value={shopChannel}
                    disabled={locked}
                    onChange={setShopChannel}
                    options={SHOP_CHANNELS}
                    aria-label="店铺平台"
                  />
                  <Input
                    style={{ flex: 1, minWidth: 0 }}
                    value={shopName}
                    disabled={locked}
                    onChange={(e) => setShopName(e.target.value)}
                    placeholder="店铺名称"
                    aria-label="店铺名称"
                  />
                </>
              )}
              {payeeType === PAYEE.OTHER && (
                <Input
                  style={{ flex: 1, minWidth: 0 }}
                  value={payeeName}
                  disabled={locked}
                  onChange={(e) => setPayeeName(e.target.value)}
                  placeholder="如 顺丰"
                  aria-label="收款方名称"
                  maxLength={128}
                />
              )}
            </div>
          </div>
          <div>
            {label('金额')}
            <Space.Compact block>
              <Select
                style={{ width: 96, flex: 'none' }}
                value={currency}
                disabled={locked}
                onChange={setCurrency}
                options={CURRENCIES.map((c) => ({ value: c, label: c }))}
                aria-label="币种"
              />
              <InputNumber<number>
                status={errs.status('amount')}
                min={0.01}
                precision={2}
                disabled={locked}
                style={{ flex: 1, minWidth: 0 }}
                value={amount}
                onChange={setAmount}
                aria-label="金额"
              />
            </Space.Compact>
            {errs.error('amount')}
          </div>
          {bu.enabled && (
            <div>
              {label('所属事业部')}
              <UnitSelect
                info={bu}
                allowPublic
                aria-label="所属事业部"
                value={unit}
                onChange={(v) => {
                  unitTouched.current = true;
                  setUnit(v);
                }}
                style={{ width: '100%' }}
              />
              <div style={{ fontSize: 12, color: palette.mute, marginTop: 6 }}>
                {allocs.length
                  ? '已分摊到订单型号：归属订单的事业部，这里的选择不生效'
                  : unit === PUBLIC_UNIT
                    ? '公共费用每月按销售额比例分给各事业部'
                    : '计入该事业部的直接费用，不分给其他事业部'}
              </div>
            </div>
          )}
          <div style={SPAN2}>
            {label('付款方式')}
            <Segmented<number>
              value={method}
              disabled={locked}
              onChange={(v) => {
                setMethod(v);
                // 之前已付只用于公司费用，不关联订单
                if (v === METHOD.PREPAID) setAllocs([]);
              }}
              aria-label="付款方式"
              options={[
                { label: '公司对公', value: METHOD.COMPANY },
                { label: '员工垫付', value: METHOD.ADVANCE },
                { label: '私对私', value: METHOD.PRIVATE },
                // 账户扣款同时登记付款，要有「付款登记」权限
                ...(canDeduct || method === METHOD.DEDUCT
                  ? [{ label: '账户扣款', value: METHOD.DEDUCT }]
                  : []),
                { label: '之前已付', value: METHOD.PREPAID },
              ]}
            />
            <div style={{ fontSize: 12, color: palette.mute, marginTop: 6 }}>
              {method === METHOD.PREPAID
                ? '只计入成本，不生成应付和付款单。新缴的年费请选实际付款方式，并填分摊月数'
                : method === METHOD.DEDUCT
                  ? `平台或银行直接从余额里扣的钱。保存即视为已付：同时生成已付清的应付单和一张账户扣款付款单${
                      deductAccount && amount
                        ? `，${deductAccount.label ?? deductAccount.bankName} ${
                            holds(deductAccount, currency) ? currency : 'CNY'
                          } 余额减少${holds(deductAccount, currency) ? ` ${formatMoney(amount)}` : ''}`
                        : ''
                    }`
                  : method === METHOD.PRIVATE
                    ? '私对私保存后视为已付：同时生成应付单和私对私付款单，不进报销'
                    : method === METHOD.ADVANCE
                      ? '进入垫付人的待报销，凭证必传'
                      : '保存后生成应付，在应付单付款'}
            </div>
          </div>
          {method === METHOD.DEDUCT && !editing && (
            <div style={SPAN2}>
              {label('扣款账户')}
              <Select
                status={errs.status('bank')}
                style={{ width: '100%' }}
                value={bankAccountId}
                onChange={setBankAccountId}
                aria-label="扣款账户"
                placeholder="钱从哪个账户扣的"
                options={methodAccounts.map((a) => ({
                  value: a.id,
                  label: <BankAccountLabel account={a} hint={balanceText(a)} />,
                }))}
                notFoundContent={`没有能付 ${currency} 的账户，请先在「资金账户」里添加`}
              />
              {errs.error('bank')}
            </div>
          )}
          {method === METHOD.PRIVATE && !editing && (
            <>
              <div>
                {label('付款账户')}
                <Select
                  status={errs.status('bank')}
                  style={{ width: '100%' }}
                  value={bankAccountId}
                  onChange={setBankAccountId}
                  aria-label="付款账户"
                  placeholder="选择个人账户"
                  options={methodAccounts.map((a) => ({
                    value: a.id,
                    label: (
                      <BankAccountLabel
                        account={a}
                        name
                        hint={balanceText(a)}
                      />
                    ),
                  }))}
                  notFoundContent={`没有能付 ${currency} 的个人账户，请先在「资金账户」里添加`}
                />
                {errs.error('bank')}
              </div>
              <div>
                {label('对方收款方式')}
                <Segmented<number>
                  block
                  value={payeeChannel}
                  onChange={setPayeeChannel}
                  aria-label="对方收款方式"
                  options={[
                    { label: '支付宝', value: 1 },
                    { label: '微信', value: 2 },
                    { label: '银行卡', value: 3 },
                  ]}
                />
              </div>
              <div>
                {label('户名')}
                <Input
                  status={errs.status('payeeName')}
                  value={payeeAccountName}
                  onChange={(e) => setPayeeAccountName(e.target.value)}
                  aria-label="对方户名"
                  maxLength={50}
                />
                {errs.error('payeeName')}
              </div>
              <div>
                {label('账号')}
                <Input
                  status={errs.status('payeeNo')}
                  value={payeeAccountNo}
                  onChange={(e) => setPayeeAccountNo(e.target.value)}
                  aria-label="对方账号"
                  maxLength={50}
                  placeholder={payeeChannel === 3 ? '银行卡号' : '手机号或账号'}
                />
                {errs.error('payeeNo')}
              </div>
            </>
          )}
          {method === METHOD.ADVANCE && (
            <div>
              {label('垫付人', false)}
              <Select
                style={{ width: '100%' }}
                placeholder="默认自己"
                aria-label="垫付人"
                allowClear
                disabled={locked}
                value={advanceUserId}
                onChange={setAdvanceUserId}
                options={users}
                showSearch={{ optionFilterProp: 'label' }}
              />
            </div>
          )}
        </div>
        <div hidden={method === METHOD.PREPAID}>
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 10,
              marginBottom: 8,
            }}
          >
            <b>分摊到订单型号</b>
            <span style={{ fontSize: 12, color: palette.mute }}>
              可选；不关联的视为公司费用
            </span>
            <span style={{ flex: 1 }} />
            <Select
              showSearch={{
                filterOption: false,
                onSearch: (kw) => {
                  expenseApi
                    .soItems(kw)
                    .then(setOptions)
                    .catch(() => setOptions([]));
                },
              }}
              placeholder={
                <span>
                  <Plus size="1em" /> 按订单号搜索并添加型号
                </span>
              }
              style={{ width: 300 }}
              aria-label="按订单号搜索并添加型号"
              value={null}
              options={options
                .filter((o) => !allocs.some((a) => a.soItemId === o.soItemId))
                .map((o) => ({
                  value: o.soItemId,
                  label: `${o.soNo} · ${o.model}（${o.quantity}）`,
                }))}
              onChange={(id: number) => {
                const o = options.find((x) => x.soItemId === id);
                if (o)
                  setAllocs((l) => [
                    ...l,
                    {
                      soId: o.soId,
                      soItemId: o.soItemId,
                      soNo: o.soNo,
                      model: o.model,
                      amount: null,
                    },
                  ]);
              }}
            />
          </div>
          <Table<AllocRow>
            rowKey="soItemId"
            size="small"
            pagination={false}
            dataSource={allocs}
            // 可选子表：空着只占一行，不用大号空状态把凭证和说明挤出首屏（UI-139 C5）
            locale={{
              emptyText: tableEmpty('还没有关联订单型号', false, true),
            }}
            columns={[
              { title: '销售订单', width: 160, dataIndex: 'soNo' },
              { title: '型号', width: 160, dataIndex: 'model' },
              {
                title: '分摊金额',
                key: 'amount',
                width: 160,
                render: (_, a) => (
                  <InputNumber<number>
                    aria-label={`分摊 ${a.model}`}
                    min={0.01}
                    precision={2}
                    style={{ width: '100%' }}
                    value={a.amount}
                    onChange={(v) =>
                      setAllocs((l) =>
                        l.map((x) =>
                          x.soItemId === a.soItemId ? { ...x, amount: v } : x,
                        ),
                      )
                    }
                  />
                ),
              },
              {
                title: '',
                key: 'del',
                width: 48,
                render: (_, a) => (
                  <Button
                    type="text"
                    danger
                    aria-label="删除这一行"
                    icon={<Trash2 size="1em" />}
                    onClick={() =>
                      setAllocs((l) =>
                        l.filter((x) => x.soItemId !== a.soItemId),
                      )
                    }
                  />
                ),
              },
            ]}
          />
          {allocs.length > 0 && (
            <div
              style={{
                marginTop: 8,
                color: allocOk ? palette.greenInk : palette.orange,
              }}
            >
              分摊合计 {formatAmount(allocTotal, currency)}{' '}
              {allocOk
                ? '= 费用金额'
                : `≠ 费用金额 ${formatAmount(amount ?? 0, currency)}`}
            </div>
          )}
          {asOptions.length > 0 && (
            <div style={{ marginTop: 12 }}>
              {label('关联售后单', false)}
              <Select
                allowClear
                style={{ width: '100%' }}
                placeholder="补寄运费、维修费等售后支出"
                value={afterSalesId}
                onChange={setAfterSalesId}
                options={asOptions}
                aria-label="关联售后单"
              />
            </div>
          )}
        </div>
        {!editing && (
          <>
            <div>
              {label(
                '凭证',
                method !== METHOD.COMPANY && method !== METHOD.PREPAID,
              )}
              <AttachmentWall
                ownerType="EXPENSE"
                value={files}
                onChange={setFiles}
                max={10}
                accept={ACCEPT_PROOF}
              />
              {errs.error('files')}
            </div>
            <div>
              {label('说明', false)}
              <Input.TextArea
                value={remark}
                onChange={(e) => setRemark(e.target.value)}
                maxLength={500}
                autoSize={{ minRows: 2 }}
                aria-label="说明"
              />
            </div>
          </>
        )}
      </Space>
    </Drawer>
  );
};

interface Filters {
  keyword: string;
  soNo: string;
  range: [Dayjs, Dayjs] | null;
  method?: number;
  category?: string;
  linked?: boolean;
  showVoid: boolean;
  unit?: number;
}

/** 帮助文字：help-texts.md「费用管理」 */
export const HELP = {
  page: '补发运费这类偶发成本，以及房租、工资、平台费等运营成本；公司对公生成应付，员工垫付进入垫付人的待报销，私对私保存即已付；之前已付只计成本，不生成应付和付款。每月固定费用在「月度费用」一次登记。关联订单型号的计入订单成本，不关联的按类别与分摊月数计入经营统计',
  total:
    '按当前筛选条件统计的有效费用单（不含已作废），折人民币；没选日期时统计本月',
} as const;

/** 初始筛选：日期默认最近 3 个月（清空看全部）；经营统计跳转时带 dateFrom、dateTo、category、linked */
const initial = (): Filters => {
  const p = new URLSearchParams(window.location.search);
  const from = p.get('dateFrom');
  const to = p.get('dateTo');
  const linked = p.get('linked');
  return {
    keyword: '',
    soNo: '',
    range: from && to ? [dayjs(from), dayjs(to)] : recentRange(),
    category: p.get('category') ?? undefined,
    linked: linked == null ? undefined : linked === 'true',
    showVoid: false,
    unit:
      p.get('businessUnitId') == null
        ? undefined
        : Number(p.get('businessUnitId')),
  };
};

/**
 * 分摊到每月的金额提示：按发生日期所在月起平摊，两位小数四舍五入，尾差记在最后一个月（与后端经营统计、渠道投入产出一致）。
 * 只分 1 个月或还没填金额时返回空串。
 */
export const amortizeHint = (
  date: Dayjs,
  months: number,
  amount: number | null,
  currency: string,
) => {
  if (months <= 1 || !amount) return '';
  const share = Math.round((amount * 100) / months) / 100;
  const last = Math.round((amount - share * (months - 1)) * 100) / 100;
  const end = date.add(months - 1, 'month');
  return `${date.format('YYYY-MM')} 到 ${end.format('YYYY-MM')} 每月 ${formatAmount(share, currency)}${
    last === share ? '' : `（最后一个月 ${formatAmount(last, currency)}）`
  }`;
};

/** 财务管理 → 费用单：补发运费这类偶发成本，可以分摊到订单型号 */
const ExpensePage: React.FC = () => {
  const { palette } = useAppTheme();
  const access = useAccess() as Record<string, boolean>;
  const canEdit = !!access['finance:expense:edit'];
  const categories = useDictTexts('expense_category');
  const [bu] = useBusinessUnits();
  const [draft, setDraft] = useState<Filters>(initial);
  const [filters, setFilters] = useState<Filters>(initial);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = usePageSize(20);
  const [rows, setRows] = useState<Expense[]>([]);
  const [total, setTotal] = useState(0);
  /** 汇总：还没取到、取失败时为 undefined，页头显示「—」，不先显示 0、不留上一次条件的合计（UI-139 harden） */
  const [monthTotal, setMonthTotal] = useState<number>();
  const [loading, setLoading] = useState(true);
  /** 列表取失败的原因：表格里显示原因加重试，不只弹提示后显示「没有…」（UI-139 C6） */
  const [error, setError] = useState<string>();
  const [drawer, setDrawer] = useState<{ editing?: Expense }>();

  const latest = useLatestRequest();
  const load = useCallback(async () => {
    const current = latest();
    setLoading(true);
    setError(undefined);
    const q: Omit<ExpenseQuery, 'page' | 'pageSize'> = {
      keyword: filters.keyword.trim() || undefined,
      soNo: filters.soNo.trim() || undefined,
      dateFrom: filters.range?.[0].format('YYYY-MM-DD'),
      dateTo: filters.range?.[1].format('YYYY-MM-DD'),
      method: filters.method,
      category: filters.category,
      linked: filters.linked,
      showVoid: filters.showVoid || undefined,
      businessUnitId: filters.unit,
    };
    try {
      const [res, t] = await Promise.all([
        expenseApi.page({ ...q, page, pageSize }),
        expenseApi.monthTotal(q),
      ]);
      if (!current()) return;
      setRows(res.records);
      setTotal(res.total);
      setMonthTotal(t);
    } catch (e) {
      if (!current()) return;
      setRows([]);
      // 总数也清掉，分页不按上次的总数显示页码
      setTotal(0);
      // 合计按当前条件算：取失败时不留上一次条件的数（UI-139 harden）
      setMonthTotal(undefined);
      setError(readBizError(e).message);
    } finally {
      if (current()) setLoading(false);
    }
  }, [filters, page, pageSize, latest]);

  useEffect(() => {
    load();
  }, [load]);

  // 从其他页面返回时重新取数（audit UI-055）

  useOnReactivate(load);

  const apply = (next: Partial<Filters>) => {
    const f = { ...draft, ...next };
    setDraft(f);
    setFilters(f);
    setPage(1);
  };

  const columns: TableColumnsType<Expense> = [
    {
      title: '费用单号',
      dataIndex: 'expenseNo',
      width: 150,
      fixed: 'left',
      render: (v: string, r) => (
        <Link
          to={DOC_PATHS.expense(r.id)}
          style={{
            textDecoration: r.status === 2 ? 'line-through' : undefined,
          }}
        >
          {v}
        </Link>
      ),
    },
    // 主名称列吃剩余宽度，「样品快递费（DHL 寄客户）」这类名称在宽屏能看全（UI-139 C10）
    partyColumn<Expense>({ title: '名称', dataIndex: 'name', minWidth: 160 }),
    { title: '收款方', dataIndex: 'payeeName', width: 160, ellipsis: true },
    {
      title: '状态',
      dataIndex: 'status',
      width: 120,
      render: (v: number, r) =>
        v === 2 ? (
          <div>
            <Pill tone="mute">已作废</Pill>
            <div style={{ fontSize: 12, color: palette.mute }}>
              {r.voidReason}
            </div>
          </div>
        ) : (
          <Pill tone="green">有效</Pill>
        ),
    },
    {
      title: '金额',
      dataIndex: 'amount',
      width: 130,
      align: 'right',
      render: (v: number, r) => (
        <span style={num}>{formatAmount(v, r.currencyCode)}</span>
      ),
    },
    {
      title: '人民币',
      dataIndex: 'amountCny',
      width: 120,
      align: 'right',
      render: (v: number) => <span style={num}>{formatMoney(v)}</span>,
    },
    {
      title: '付款',
      key: 'pay',
      width: 170,
      render: (_, r) =>
        r.method === METHOD.COMPANY ||
        r.method === METHOD.PRIVATE ||
        r.method === METHOD.DEDUCT ? (
          <Space size={6}>
            <Pill
              tone={
                r.method === METHOD.PRIVATE
                  ? PAY_WAY_TONE.private
                  : r.method === METHOD.DEDUCT
                    ? PAY_WAY_TONE.deduct
                    : PAY_WAY_TONE.public
              }
            >
              {r.method === METHOD.PRIVATE
                ? '私对私'
                : r.method === METHOD.DEDUCT
                  ? '账户扣款'
                  : '公司对公'}
            </Pill>
            <PayStatusPill status={r.payStatus} />
          </Space>
        ) : r.method === METHOD.PREPAID ? (
          <Pill tone={PAY_WAY_TONE.prepaid}>之前已付</Pill>
        ) : (
          <div>
            <Pill tone={PAY_WAY_TONE.advance}>员工垫付</Pill>{' '}
            {r.advanceUserName}
            <div style={{ fontSize: 12, color: palette.mute }}>
              {r.reimburseNo
                ? `${r.reimburseNo} · ${r.reimburseStatus === 2 ? '已报销' : '待付款'}`
                : '待报销'}
            </div>
          </div>
        ),
    },
    dateColumn<Expense>({ title: '发生日期', dataIndex: 'occurDate' }),
    {
      title: '类别',
      key: 'category',
      width: 120,
      render: (_, r) => (
        <div>
          {r.categoryName ?? r.category}
          {r.amortizeMonths > 1 && (
            <div style={{ fontSize: 12, color: palette.mute }}>
              分摊 {r.amortizeMonths} 个月
            </div>
          )}
        </div>
      ),
    },
    ...(bu.enabled
      ? [
          {
            title: '所属事业部',
            key: 'unit',
            width: 180,
            render: (_: unknown, r: Expense) =>
              r.allocations.length ? (
                <span style={{ color: palette.mute }}>跟随订单</span>
              ) : (
                <UnitPill info={bu} id={r.businessUnitId} />
              ),
          },
        ]
      : []),
    {
      title: '关联订单',
      key: 'so',
      width: 200,
      render: (_, r) =>
        r.allocations.length ? (
          <div style={{ fontSize: 12 }}>
            {r.allocations.map((a) => (
              <div key={a.soItemId}>
                {a.soNo} · {a.model} {formatAmount(a.amount, r.currencyCode)}
              </div>
            ))}
          </div>
        ) : (
          <span style={{ color: palette.mute }}>公司费用</span>
        ),
    },
    {
      title: '凭证',
      key: 'files',
      width: 90,
      render: (_, r) => <ProofLinks files={r.attachments} />,
    },
    ...auditColumns<Expense>(),
    // 操作列只有「查看」，和可点的单号重复，去掉（用户决定 4，UI-139 C9）
  ];
  const columnsSet = useColumnSettings('finance-expenses', columns, {
    // 类别默认显示：筛选里有「费用类别」，列表也要看得到（UI-139 C11）
    hidden: [
      '人民币',
      '关联订单',
      '凭证',
      '收款方',
      ...(bu.enabled ? ['所属事业部'] : []),
    ],
  });

  return (
    <div>
      <PageHeader
        help={HELP.page}
        extra={
          canEdit && (
            <>
              <Button
                icon={<CalendarCheck size="1em" />}
                onClick={() => history.push('/finance/expenses/monthly')}
              >
                月度费用
              </Button>
              <Button
                type="primary"
                icon={<Plus size="1em" />}
                onClick={() => setDrawer({})}
              >
                新建费用单
              </Button>
            </>
          )
        }
        summary={[
          {
            key: 'total',
            label: filters.range ? '所选期间费用' : '本月费用',
            help: HELP.total,
            value: monthTotal,
            currency: 'CNY',
          },
        ]}
      />
      <FilterCard
        instant
        onSearch={() => apply({})}
        onReset={() => {
          const f: Filters = {
            keyword: '',
            soNo: '',
            range: recentRange(),
            showVoid: false,
          };
          setDraft(f);
          setFilters(f);
          setPage(1);
        }}
        moreCount={
          [
            filters.soNo.trim() || undefined,
            filters.method,
            bu.enabled ? filters.unit : undefined,
            filters.linked,
            filters.showVoid || undefined,
          ].filter((v) => v != null).length
        }
        more={
          <>
            <FilterField label="关联订单号">
              <Input
                allowClear
                placeholder="订单编号"
                aria-label="关联订单号"
                value={draft.soNo}
                onChange={(e) => setDraft({ ...draft, soNo: e.target.value })}
                onPressEnter={() => apply({})}
              />
            </FilterField>
            <FilterField label="付款方式">
              <Select
                allowClear
                placeholder="全部"
                aria-label="付款方式"
                value={draft.method}
                onChange={(v) => setDraft({ ...draft, method: v })}
                options={[
                  { value: METHOD.COMPANY, label: '公司对公' },
                  { value: METHOD.ADVANCE, label: '员工垫付' },
                  { value: METHOD.PRIVATE, label: '私对私' },
                  { value: METHOD.DEDUCT, label: '账户扣款' },
                  { value: METHOD.PREPAID, label: '之前已付' },
                ]}
              />
            </FilterField>
            {bu.enabled && (
              <FilterField label="所属事业部">
                <Select
                  allowClear
                  placeholder="全部"
                  aria-label="所属事业部"
                  value={draft.unit}
                  onChange={(v) => setDraft({ ...draft, unit: v })}
                  options={unitFilterOptions(bu)}
                />
              </FilterField>
            )}
            <FilterField label="是否关联订单">
              <Select
                allowClear
                placeholder="全部"
                aria-label="是否关联订单"
                value={draft.linked == null ? undefined : String(draft.linked)}
                onChange={(v) =>
                  setDraft({
                    ...draft,
                    linked: v == null ? undefined : v === 'true',
                  })
                }
                options={[
                  { value: 'false', label: '运营成本（不关联订单）' },
                  { value: 'true', label: '关联订单' },
                ]}
              />
            </FilterField>
            <FilterField label="已作废">
              <Checkbox
                checked={draft.showVoid}
                onChange={(e) =>
                  setDraft({ ...draft, showVoid: e.target.checked })
                }
              >
                一并显示
              </Checkbox>
            </FilterField>
          </>
        }
      >
        <FilterField label="关键词" span={2}>
          <Input
            allowClear
            prefix={<Search size={16} />}
            placeholder="费用编号、名称、收款方"
            aria-label="关键词"
            value={draft.keyword}
            onChange={(e) => setDraft({ ...draft, keyword: e.target.value })}
            onPressEnter={() => apply({})}
          />
        </FilterField>
        <FilterField label="费用日期" span={2}>
          <DatePicker.RangePicker
            style={{ width: '100%' }}
            aria-label="费用日期"
            value={draft.range}
            onChange={(v) =>
              setDraft({
                ...draft,
                range: v?.[0] && v[1] ? [v[0], v[1]] : null,
              })
            }
          />
        </FilterField>
        <FilterField label="费用类别">
          <Select
            allowClear
            placeholder="全部"
            aria-label="费用类别"
            value={draft.category}
            onChange={(v) => setDraft({ ...draft, category: v })}
            options={categories.map((c) => ({ value: c.code, label: c.name }))}
          />
        </FilterField>
      </FilterCard>
      <MainCard
        settings={columnsSet.settings}
        count={error ? undefined : total}
        unit="张"
        loading={loading}
      >
        <Table<Expense>
          rowKey="id"
          loading={loading}
          columns={columnsSet.columns}
          dataSource={rows}
          scroll={{ x: tableScrollX(columnsSet.columns) }}
          // 默认带日期条件：为空按「无结果」显示，带「清空筛选」（UI-117）
          locale={{
            emptyText: listEmpty({
              loading,
              error,
              onRetry: load,
              filtered: true,
              noun: '费用单',
            }),
          }}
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
      <ExpenseDrawer
        open={!!drawer}
        editing={drawer?.editing}
        onClose={() => setDrawer(undefined)}
        onDone={load}
      />
    </div>
  );
};

export default ExpensePage;
