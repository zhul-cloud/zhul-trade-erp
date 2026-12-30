import { history, useAccess } from '@umijs/max';
import type { TableColumnsType } from 'antd';
import {
  App,
  Button,
  Checkbox,
  DatePicker,
  Form,
  Input,
  InputNumber,
  Modal,
  Radio,
  Select,
  Skeleton,
  Table,
} from 'antd';
import dayjs, { type Dayjs } from 'dayjs';
import {
  CalendarDays,
  ChevronDown,
  ChevronUp,
  Pencil,
  Plus,
  Trash2,
} from 'lucide-react';
import React, { useCallback, useEffect, useState } from 'react';
import { Callout } from '@/components/Callout';
import { useConfirmDanger } from '@/components/ConfirmDanger';
import { tableEmpty } from '@/components/EmptyState';
import FundCategoryIcon from '@/components/FundCategoryIcon';
import {
  type FundGroupRow,
  fundGroupRow,
  isFundGroup,
  withFundGroups,
} from '@/components/FundCategoryIcon/groupRows';
import { PageHeader, Panel, QuickFilters } from '@/components/ListLayout';
import { useOnReactivate } from '@/components/PageTabs/hooks';
import { RowActions, rowActionsWidth } from '@/components/RowActions';
import { StatusSwitch } from '@/components/StatusSwitch';
import {
  type FundSettings,
  fundApi,
} from '@/pages/finance/fund-balances/service';
import { Pill } from '@/pages/inquiry/shared/components';
import { ErrorHint } from '@/pages/product/components/EmptyHint';
import { CURRENCIES } from '@/pages/quotation/components';
import { useAppTheme } from '@/theme/AppTheme';
import { SUB_ROW } from '@/theme/selection';
import { useBusinessUnits } from '@/utils/businessUnit';
import { usePaymentMethods } from '@/utils/dict';
import { formatMoney, formatNumber } from '@/utils/format';
import {
  FUND_CATEGORY,
  FUND_CATEGORY_NAMES,
  PAY_SCENARIO_NAMES,
} from '@/utils/fundAccount';
import { liveRequests } from '@/utils/liveRequests';
import { tableScrollX } from '@/utils/tableScroll';
import {
  type BankAccount,
  bankAccountApi,
  PAY_CHANNEL,
  PAY_CHANNEL_NAMES,
  readBizError,
  type SaveBankAccount,
} from './service';

const CATEGORIES = [
  FUND_CATEGORY.PLATFORM,
  FUND_CATEGORY.PERSONAL,
  FUND_CATEGORY.COMPANY,
];

/** 各分类、渠道能设的默认付款场景（与后端 checkScenario 一致） */
const scenariosFor = (category?: number, channel?: number) => {
  if (category === FUND_CATEGORY.COMPANY) return ['CORP', 'REIMBURSE', 'FX_IN'];
  if (category === FUND_CATEGORY.PERSONAL) {
    if (channel === PAY_CHANNEL.ALIPAY) return ['PRIV_ALIPAY'];
    if (channel === PAY_CHANNEL.WECHAT) return ['PRIV_WECHAT'];
    return ['PRIV_BANK', 'REIMBURSE', 'PART_TIME', 'FX_IN'];
  }
  return ['FX_IN'];
};

/** 账户名下一行：平台写收款银行或用途、个人写户名、公司写用途；后面跟账号尾号 */
const accountSub = (r: BankAccount) => {
  const head =
    r.category === FUND_CATEGORY.PERSONAL
      ? r.alias
        ? `${r.bankName} · ${r.accountName}`
        : r.accountName
      : r.purposeNote ||
        (r.category === FUND_CATEGORY.PLATFORM
          ? r.bankName !== r.alias
            ? r.bankName
            : ''
          : r.alias
            ? r.bankName
            : r.accountName);
  return [head, r.accountNoMasked].filter(Boolean).join(' · ');
};

/** 账户名：简称优先；没有简称时公司、个人银行卡写银行名，支付宝、微信写渠道名 */
const accountTitle = (r: BankAccount) => r.alias || r.bankName;

// ---------------------------------------------------------------- 新增 / 编辑

type FormValues = SaveBankAccount & { uses: ('receive' | 'pay')[] };

const AccountModal: React.FC<{
  open: boolean;
  editing?: BankAccount;
  onClose: () => void;
  onSaved: () => void;
}> = ({ open, editing, onClose, onSaved }) => {
  const { message } = App.useApp();
  const { palette } = useAppTheme();
  const [form] = Form.useForm<FormValues>();
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [more, setMore] = useState(false);
  const [bu] = useBusinessUnits();
  const methods = usePaymentMethods();
  const category = Form.useWatch('category', form) ?? FUND_CATEGORY.COMPANY;
  const channel = Form.useWatch('payChannel', form) ?? PAY_CHANNEL.BANK;
  const uses = Form.useWatch('uses', form) ?? [];
  const currencies = Form.useWatch('currencyCodes', form) ?? [];
  const unitIds = Form.useWatch('businessUnitIds', form) ?? [];
  const receiveMethods = Form.useWatch('receiveMethods', form) ?? [];
  const platform = category === FUND_CATEGORY.PLATFORM;
  const wallet =
    category === FUND_CATEGORY.PERSONAL && channel !== PAY_CHANNEL.BANK;
  const scenarios = scenariosFor(category, channel);

  useEffect(() => {
    if (!open) return undefined;
    const { live, cancel } = liveRequests();
    form.resetFields();
    setMore(false);
    if (!editing) {
      form.setFieldsValue({
        category: FUND_CATEGORY.COMPANY,
        payChannel: PAY_CHANNEL.BANK,
        uses: ['receive', 'pay'],
        currencyCodes: ['USD'],
        businessUnitIds: [],
        receiveMethods: [],
        payScenarios: [],
      });
      return cancel;
    }
    setLoading(true);
    live(bankAccountApi.get(editing.id))
      .then((a) =>
        form.setFieldsValue({
          ...a,
          uses: [
            ...(a.canReceive ? (['receive'] as const) : []),
            ...(a.canPay ? (['pay'] as const) : []),
          ],
          currencyCodes: a.currencies.map((c) => c.currencyCode),
        }),
      )
      .catch((e) => message.error(readBizError(e).message))
      .finally(() => setLoading(false));
    return cancel;
  }, [open, editing, form, message]);

  const submit = async () => {
    const { uses: u, ...raw } = await form.validateFields();
    const canReceive = u.includes('receive');
    const canPay = u.includes('pay');
    const body: SaveBankAccount = {
      ...raw,
      canReceive,
      canPay,
      payChannel:
        category === FUND_CATEGORY.PERSONAL ? raw.payChannel : undefined,
      receiveMethods: canReceive ? (raw.receiveMethods ?? []) : [],
      payScenarios: (raw.payScenarios ?? []).filter((s) =>
        scenarios.includes(s),
      ),
    };
    setBusy(true);
    try {
      if (editing) await bankAccountApi.update(editing.id, body);
      else await bankAccountApi.create(body);
      message.success(editing ? '资金账户已保存' : '资金账户已添加');
      onSaved();
    } catch (e) {
      message.error(readBizError(e).message);
    } finally {
      setBusy(false);
    }
  };

  const unitText = unitIds.length
    ? unitIds
        .map((id) => bu.units.find((x) => x.id === id)?.name)
        .filter(Boolean)
        .join('、')
    : '各事业部';
  const half: React.CSSProperties = {};
  const full: React.CSSProperties = { gridColumn: '1 / -1' };

  return (
    <Modal
      open={open}
      onCancel={onClose}
      width={680}
      title={editing ? '编辑资金账户' : '新增资金账户'}
      okText="保存"
      confirmLoading={busy}
      onOk={submit}
      destroyOnHidden
    >
      {loading ? (
        <Skeleton active paragraph={{ rows: 8 }} />
      ) : (
        <Form form={form} layout="vertical" requiredMark>
          <Form.Item name="remark" hidden>
            <Input />
          </Form.Item>
          <Form.Item name="platformMethod" hidden>
            <Input />
          </Form.Item>
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(2, minmax(0, 1fr))',
              columnGap: 16,
            }}
          >
            <Form.Item
              name="category"
              label="分类"
              required
              style={category === FUND_CATEGORY.PERSONAL ? half : full}
            >
              <Radio.Group
                optionType="button"
                onChange={() =>
                  form.setFieldsValue({
                    payChannel: PAY_CHANNEL.BANK,
                    payScenarios: [],
                  })
                }
                options={CATEGORIES.map((c) => ({
                  value: c,
                  label: FUND_CATEGORY_NAMES[c],
                }))}
              />
            </Form.Item>
            {category === FUND_CATEGORY.PERSONAL && (
              <Form.Item name="payChannel" label="渠道" required>
                <Radio.Group
                  optionType="button"
                  onChange={(e) =>
                    form.setFieldsValue({
                      payScenarios: [],
                      ...(e.target.value === PAY_CHANNEL.BANK
                        ? {}
                        : { currencyCodes: ['CNY'] }),
                    })
                  }
                  options={[
                    PAY_CHANNEL.BANK,
                    PAY_CHANNEL.ALIPAY,
                    PAY_CHANNEL.WECHAT,
                  ].map((v) => ({ value: v, label: PAY_CHANNEL_NAMES[v] }))}
                />
              </Form.Item>
            )}
            <Form.Item
              name="alias"
              label={platform ? '账户名称' : '简称'}
              rules={[
                {
                  required: platform,
                  whitespace: true,
                  message: '请填写平台账户的名称',
                },
              ]}
            >
              <Input
                maxLength={64}
                placeholder={
                  platform ? '如 阿里巴巴、PayPal' : '选填，如 兴业公司户'
                }
              />
            </Form.Item>
            <Form.Item
              name="uses"
              label="用途"
              rules={[
                {
                  required: true,
                  type: 'array',
                  min: 1,
                  message: '至少选收款或付款中的一个',
                },
              ]}
            >
              <Checkbox.Group
                options={[
                  { value: 'receive', label: '收款' },
                  { value: 'pay', label: '付款' },
                ]}
                style={{ minHeight: 32, alignItems: 'center' }}
              />
            </Form.Item>
            <Form.Item
              name="currencyCodes"
              label="币种"
              rules={[
                {
                  required: true,
                  type: 'array',
                  min: 1,
                  message: '请选择币种',
                },
              ]}
              style={bu.enabled ? half : full}
            >
              <QuickFilters
                label="币种"
                hideLabel
                value={currencies}
                onChange={(v) => form.setFieldsValue({ currencyCodes: v })}
                options={CURRENCIES.map((c) => ({ value: c, label: c }))}
              />
            </Form.Item>
            {bu.enabled && (
              <Form.Item name="businessUnitIds" label="适用事业部">
                <Select
                  mode="multiple"
                  allowClear
                  placeholder="全部事业部"
                  options={bu.units.map((u) => ({
                    value: u.id,
                    label: u.name,
                  }))}
                />
              </Form.Item>
            )}
            {uses.includes('receive') && (
              <Form.Item
                name="receiveMethods"
                label="默认收款方式"
                style={full}
                extra={
                  receiveMethods.length > 0 && currencies.length > 0
                    ? `${unitText}用这些方式收 ${currencies.join('、')} 时，自动进这个账户${
                        receiveMethods.includes('TT')
                          ? '；PI 上的收款信息取「银行转账」的默认账户'
                          : ''
                      }`
                    : '登记收款时按付款方式、币种、事业部带出默认账户'
                }
              >
                <QuickFilters
                  label="默认收款方式"
                  hideLabel
                  value={receiveMethods}
                  onChange={(v) => form.setFieldsValue({ receiveMethods: v })}
                  options={methods.map((m) => ({
                    value: m.code,
                    label: m.name,
                  }))}
                />
              </Form.Item>
            )}
            {(uses.includes('pay') || scenarios.includes('FX_IN')) && (
              <Form.Item
                name="payScenarios"
                label="默认付款场景"
                style={full}
                extra="每个场景只有一个默认账户，付款时自动带出"
              >
                <ScenarioChips
                  options={scenarios.filter(
                    (s) => s === 'FX_IN' || uses.includes('pay'),
                  )}
                />
              </Form.Item>
            )}
          </div>
          <div
            style={{
              background: palette.neutralSoft,
              borderRadius: 10,
              padding: '14px 16px 4px',
              marginBottom: 16,
            }}
          >
            <div style={{ marginBottom: 12 }}>
              <span style={{ fontWeight: 600, color: palette.ink }}>
                {wallet ? '账号' : '收款信息'}
              </span>
              {platform && (
                <span
                  style={{ fontSize: 12, color: palette.mute, marginLeft: 8 }}
                >
                  平台账户选填，填了 PI 才能选它
                </span>
              )}
            </div>
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'minmax(0, 1.6fr) minmax(0, 1fr)',
                columnGap: 12,
              }}
            >
              {!wallet && (
                <Form.Item
                  name="bankName"
                  label="银行名称"
                  rules={[
                    {
                      required: !platform,
                      whitespace: true,
                      message: '请填写银行名称',
                    },
                  ]}
                  style={category === FUND_CATEGORY.PERSONAL ? full : undefined}
                >
                  <Input
                    maxLength={128}
                    placeholder="JPMorgan Chase Bank N.A., Singapore Branch"
                  />
                </Form.Item>
              )}
              {!wallet && category !== FUND_CATEGORY.PERSONAL && (
                <Form.Item name="swiftCode" label="SWIFT Code">
                  <Input maxLength={11} placeholder="CHASSGSGXXX" />
                </Form.Item>
              )}
              <Form.Item
                name="accountName"
                label={wallet ? '账户名称' : '户名'}
                rules={[
                  {
                    required: !platform,
                    whitespace: true,
                    message: wallet ? '请填写账户名称' : '请填写户名',
                  },
                ]}
              >
                <Input maxLength={128} />
              </Form.Item>
              <Form.Item
                name="accountNo"
                label={wallet ? `${PAY_CHANNEL_NAMES[channel]}账号` : '账号'}
                rules={[
                  {
                    required: !platform,
                    whitespace: true,
                    message: '请填写账号',
                  },
                  wallet
                    ? {
                        pattern: /^[A-Za-z0-9 @._-]{4,64}$/,
                        message: '填手机号或邮箱，4–64 位',
                      }
                    : {
                        pattern: /^[A-Za-z0-9 -]{4,64}$/,
                        message:
                          '账号只能包含字母、数字、空格与连字符，4–64 位',
                      },
                ]}
              >
                <Input maxLength={64} />
              </Form.Item>
              {!wallet && category !== FUND_CATEGORY.PERSONAL && (
                <>
                  <div style={{ ...full, marginBottom: 12 }}>
                    <Button
                      type="text"
                      size="small"
                      icon={
                        more ? (
                          <ChevronUp size={14} />
                        ) : (
                          <ChevronDown size={14} />
                        )
                      }
                      onClick={() => setMore((v) => !v)}
                      style={{ color: palette.sub }}
                    >
                      {more ? '收起' : '展开银行地址、Bank Code 等'}
                    </Button>
                  </div>
                  <div hidden={!more} style={full}>
                    <div
                      style={{
                        display: 'grid',
                        gridTemplateColumns: 'minmax(0, 1.6fr) minmax(0, 1fr)',
                        columnGap: 12,
                      }}
                    >
                      <Form.Item name="bankAddress" label="银行地址">
                        <Input maxLength={300} />
                      </Form.Item>
                      <Form.Item name="country" label="国家 / 地区">
                        <Input maxLength={64} placeholder="Singapore" />
                      </Form.Item>
                      <Form.Item name="bankCode" label="Bank Code">
                        <Input maxLength={32} />
                      </Form.Item>
                      <Form.Item name="branchCode" label="Branch Code">
                        <Input maxLength={32} />
                      </Form.Item>
                    </div>
                  </div>
                </>
              )}
            </div>
          </div>
          <Form.Item
            name="purposeNote"
            label="用途说明"
            style={{ marginBottom: 0 }}
          >
            <Input
              maxLength={200}
              placeholder="如 阿里开的收款账户，信保与 T/T 都进这里"
            />
          </Form.Item>
        </Form>
      )}
    </Modal>
  );
};

/** 默认付款场景多选（Form.Item 受控） */
const ScenarioChips: React.FC<{
  options: string[];
  value?: string[];
  onChange?: (v: string[]) => void;
}> = ({ options, value, onChange }) => (
  <QuickFilters
    label="默认付款场景"
    hideLabel
    value={(value ?? []).filter((s) => options.includes(s))}
    onChange={(v) => onChange?.(v)}
    options={options.map((s) => ({ value: s, label: PAY_SCENARIO_NAMES[s] }))}
  />
);

// ---------------------------------------------------------------- 起算日与期初

const StartModal: React.FC<{
  open: boolean;
  canEdit: boolean;
  onClose: () => void;
  onSaved: () => void;
}> = ({ open, canEdit, onClose, onSaved }) => {
  const { message } = App.useApp();
  const { palette } = useAppTheme();
  const [data, setData] = useState<FundSettings>();
  const [date, setDate] = useState<Dayjs | null>(null);
  const [values, setValues] = useState<Record<string, number | null>>({});
  const [busy, setBusy] = useState(false);
  const key = (o: { accountId: number; currencyCode: string }) =>
    `${o.accountId}:${o.currencyCode}`;

  useEffect(() => {
    if (!open) return undefined;
    const { live, cancel } = liveRequests();
    setData(undefined);
    live(fundApi.settings())
      .then((s) => {
        setData(s);
        setDate(
          s.startDate
            ? dayjs(s.startDate)
            : dayjs().add(1, 'month').startOf('month'),
        );
        setValues(
          Object.fromEntries(
            s.openings.map((o) => [key(o), Number(o.openingBalance ?? 0)]),
          ),
        );
      })
      .catch((e) => message.error(readBizError(e).message));
    return cancel;
  }, [open, message]);

  const rows = (data?.openings ?? []).filter(
    (o) => o.enabled || Number(o.openingBalance) !== 0,
  );
  const blank = rows.filter((o) => !values[key(o)]);
  const blankNames = [...new Set(blank.map((o) => o.label))]
    .slice(0, 3)
    .join('、');

  const save = async () => {
    if (!date) return;
    setBusy(true);
    try {
      await fundApi.saveSettings({
        startDate: date.format('YYYY-MM-DD'),
        openings: rows.map((o) => ({
          accountId: o.accountId,
          currencyCode: o.currencyCode,
          openingBalance: values[key(o)] ?? 0,
        })),
      });
      message.success('起算日与期初余额已保存');
      onSaved();
    } catch (e) {
      message.error(readBizError(e).message);
    } finally {
      setBusy(false);
    }
  };

  const grouped = CATEGORIES.map((c) => ({
    c,
    list: rows.filter((o) => o.category === c),
  })).filter((g) => g.list.length > 0);

  return (
    <Modal
      open={open}
      onCancel={onClose}
      width={680}
      title={
        <div>
          <div>起算日与期初余额</div>
          <div
            style={{
              fontSize: 13,
              fontWeight: 400,
              color: palette.sub,
              marginTop: 2,
            }}
          >
            按平台后台、网银显示的起算日当天开始时的余额填写
          </div>
        </div>
      }
      okText="保存"
      okButtonProps={{ disabled: !canEdit || !data || !date }}
      confirmLoading={busy}
      onOk={save}
      destroyOnHidden
    >
      {!data ? (
        <Skeleton active paragraph={{ rows: 8 }} />
      ) : (
        <>
          <div style={{ fontSize: 13, color: palette.sub, marginBottom: 6 }}>
            <span style={{ color: palette.red }}>* </span>资金起算日
          </div>
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 12,
              marginBottom: 16,
              flexWrap: 'wrap',
            }}
          >
            <DatePicker
              value={date}
              onChange={setDate}
              allowClear={false}
              disabled={!canEdit || data.startDateLocked}
              // 起算日之前已登记的单据不会补记流水，只能选今天或以后
              disabledDate={(d) => d.isBefore(dayjs(), 'day')}
              style={{ width: 220 }}
              aria-label="资金起算日"
            />
            <span style={{ fontSize: 13, color: palette.mute }}>
              {data.startDateLocked
                ? '已有对账记录或流水，起算日不能再改'
                : '还没有对账记录，可以修改'}
            </span>
          </div>
          <Table
            size="small"
            pagination={false}
            rowKey={(r) => ('c' in r ? `g${r.c}` : key(r))}
            locale={{ emptyText: tableEmpty('还没有启用的资金账户', false) }}
            dataSource={grouped.flatMap((g) => [
              { c: g.c } as const,
              ...g.list,
            ])}
            rowClassName={(r) => ('c' in r ? SUB_ROW : '')}
            columns={[
              {
                title: '账户',
                key: 'name',
                onCell: (r) => ('c' in r ? { colSpan: 3 } : {}),
                render: (_, r) =>
                  'c' in r ? (
                    <span
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: 8,
                        color: palette.sub,
                      }}
                    >
                      <FundCategoryIcon category={r.c} size={20} />
                      {FUND_CATEGORY_NAMES[r.c]}
                    </span>
                  ) : (
                    <span style={{ fontWeight: 600, color: palette.ink }}>
                      {r.label}
                      {!r.enabled && (
                        <span style={{ marginLeft: 6 }}>
                          <Pill tone="mute">停用</Pill>
                        </span>
                      )}
                    </span>
                  ),
              },
              {
                title: '币种',
                key: 'cur',
                width: 120,
                onCell: (r) => ('c' in r ? { colSpan: 0 } : {}),
                render: (_, r) => ('c' in r ? null : r.currencyCode),
              },
              {
                title: '期初余额',
                key: 'amount',
                width: 200,
                align: 'right',
                onCell: (r) => ('c' in r ? { colSpan: 0 } : {}),
                render: (_, r) =>
                  'c' in r ? null : (
                    <InputNumber<number>
                      value={values[key(r)]}
                      precision={2}
                      disabled={!canEdit}
                      onChange={(v) =>
                        setValues((s) => ({ ...s, [key(r)]: v }))
                      }
                      // 输入时原样显示，离开输入框后按千分位、两位小数显示（金额显示规范）
                      formatter={(v, info) =>
                        info.userTyping
                          ? info.input
                          : v == null || `${v}` === ''
                            ? ''
                            : formatMoney(Number(v))
                      }
                      parser={(v) => Number((v ?? '').replace(/,/g, ''))}
                      style={{ width: 170 }}
                      aria-label={`${r.label} ${r.currencyCode} 期初余额`}
                    />
                  ),
              },
            ]}
          />
          {blank.length > 0 && (
            <div style={{ fontSize: 12, color: palette.mute, marginTop: 12 }}>
              {blankNames}
              {blank.length > 3 ? ' 等' : ''} 有 {blank.length} 个币种还没填，按
              0 计。
            </div>
          )}
        </>
      )}
    </Modal>
  );
};

// ---------------------------------------------------------------- 页面

const BankAccountPage: React.FC = () => {
  const { message } = App.useApp();
  const { palette } = useAppTheme();
  const access = useAccess();
  const canEdit = !!access['system:bank-account:edit'];
  const canOpening = !!access['system:bank-account:opening'];
  const [rows, setRows] = useState<BankAccount[]>();
  const [settings, setSettings] = useState<FundSettings>();
  const [error, setError] = useState<string>();
  const [modalOpen, setModalOpen] = useState(false);
  const [startOpen, setStartOpen] = useState(false);
  const [editing, setEditing] = useState<BankAccount>();
  const [bu] = useBusinessUnits();
  const methods = usePaymentMethods();
  const methodName = (code: string) =>
    methods.find((m) => m.code === code)?.name ?? code;

  const load = useCallback(async () => {
    setError(undefined);
    try {
      const [list, s] = await Promise.all([
        bankAccountApi.list(),
        fundApi.settings().catch(() => undefined),
      ]);
      setRows(list);
      setSettings(s);
    } catch (e) {
      setError(readBizError(e).message);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  // 从其他页面返回时重新取数（audit UI-055）
  useOnReactivate(load);

  const run = async (fn: () => Promise<void>, done: string) => {
    try {
      await fn();
      message.success(done);
      load();
    } catch (e) {
      message.error(readBizError(e).message);
    }
  };

  const confirmDanger = useConfirmDanger();
  const columns: TableColumnsType<BankAccount> = [
    {
      // 系统编号：沟通、对账时用来指认是哪个账户（UI-144）
      title: '账户编号',
      key: 'id',
      width: 88,
      render: (_, r) => <span className="num">{r.id}</span>,
    },
    {
      title: '账户',
      key: 'account',
      width: 240,
      render: (_, r) => (
        <div style={{ minWidth: 0 }}>
          <div style={{ fontWeight: 600, color: palette.ink }}>
            {accountTitle(r)}
          </div>
          <div
            className="num"
            style={{
              fontSize: 12,
              color: palette.mute,
              overflow: 'hidden',
              textOverflow: 'ellipsis',
              whiteSpace: 'nowrap',
            }}
            title={accountSub(r)}
          >
            {accountSub(r)}
          </div>
        </div>
      ),
    },
    {
      title: '用途',
      key: 'uses',
      width: 110,
      render: (_, r) => (
        <span style={{ display: 'inline-flex', gap: 6 }}>
          {r.canReceive && <Pill tone="gray">收款</Pill>}
          {r.canPay && <Pill tone="gray">付款</Pill>}
        </span>
      ),
    },
    {
      title: '币种',
      key: 'currencies',
      width: 90,
      render: (_, r) => r.currencies.map((c) => c.currencyCode).join(' · '),
    },
    ...(bu.enabled
      ? [
          {
            title: '适用事业部',
            key: 'units',
            width: 140,
            render: (_: unknown, r: BankAccount) =>
              r.businessUnitIds.length === 0
                ? '全部'
                : r.businessUnitIds
                    .map((id) => bu.units.find((u) => u.id === id)?.name ?? '—')
                    .join('、'),
          },
        ]
      : []),
    {
      title: '默认用于',
      key: 'defaults',
      width: 240,
      render: (_, r) => {
        const lines = [
          r.receiveMethods.length > 0 &&
            `收款：${r.receiveMethods.map(methodName).join('、')}`,
          r.payScenarios.length > 0 &&
            `付款：${r.payScenarios.map((s) => PAY_SCENARIO_NAMES[s] ?? s).join('、')}`,
        ].filter(Boolean) as string[];
        return lines.length ? (
          <div style={{ display: 'grid', gap: 2 }}>
            {lines.map((l) => (
              <div key={l}>{l}</div>
            ))}
          </div>
        ) : (
          <span style={{ color: palette.mute }}>—</span>
        );
      },
    },
    {
      title: '状态',
      key: 'enabled',
      width: 80,
      // 与全站列表一致用小号开关（D78）；停用仍要确认并写明后果
      render: (_, r) => (
        <StatusSwitch
          checked={r.enabled}
          name={accountTitle(r)}
          disabled={!canEdit}
          onChange={(on) =>
            on
              ? run(() => bankAccountApi.setEnabled(r.id, true), '已启用')
              : confirmDanger({
                  title: `停用「${accountTitle(r)}」？`,
                  content:
                    '停用后新单据不能再选这个账户，它的默认用途一并清除；已有单据和流水不受影响。',
                  okText: '停用',
                  onOk: () =>
                    run(() => bankAccountApi.setEnabled(r.id, false), '已停用'),
                })
          }
        />
      ),
    },
    {
      title: '操作',
      fixed: 'right',
      key: 'actions',
      width: rowActionsWidth(2),
      hidden: !canEdit,
      render: (_, r) => (
        <RowActions
          inline={[
            {
              key: 'edit',
              label: '编辑',
              icon: <Pencil size={18} />,
              onClick: () => {
                setEditing(r);
                setModalOpen(true);
              },
            },
          ]}
          more={[
            {
              key: 'delete',
              label: '删除',
              icon: <Trash2 size={16} />,
              danger: true,
            },
          ]}
          onMore={() =>
            confirmDanger({
              title: `删除「${accountTitle(r)}」？`,
              content:
                '只能删除没用过的账户；已被单据、流水或期初余额用过的不能删除，请改为停用。',
              okText: '删除',
              onOk: () => run(() => bankAccountApi.remove(r.id), '已删除'),
            })
          }
        />
      ),
    },
  ];

  const openingCount = (settings?.openings ?? []).filter(
    (o) => Number(o.openingBalance) !== 0,
  ).length;

  return (
    <div>
      <PageHeader
        help="收款、付款共用的资金账户：平台、个人、公司三类。登记收付款时按付款方式、币种、事业部带出默认账户；PI 上的收款信息取「银行转账」的默认账户"
        extra={
          <>
            <Button
              type="text"
              icon={<CalendarDays size="1em" />}
              onClick={() => setStartOpen(true)}
              style={{ color: palette.primary }}
            >
              起算日与期初
            </Button>
            {canEdit && (
              <Button
                type="primary"
                icon={<Plus size="1em" />}
                onClick={() => {
                  setEditing(undefined);
                  setModalOpen(true);
                }}
              >
                新增账户
              </Button>
            )}
          </>
        }
      />
      {settings && (
        <Callout
          tone={settings.startDate ? undefined : 'action'}
          icon={<CalendarDays size="1em" />}
          onPage
          style={{ marginBottom: 16 }}
        >
          {settings.startDate ? (
            <>
              <b style={{ color: palette.ink }}>
                余额从 {settings.startDate} 起算
              </b>
              <span style={{ marginLeft: 12 }}>
                {formatNumber(openingCount)}{' '}
                个账户币种已录期初；这天之后的收付款单据必须选账户
              </span>
              {access.financeFundBalances && (
                <button
                  type="button"
                  className="zhul-link"
                  style={{ marginLeft: 12 }}
                  onClick={() => history.push('/finance/fund-balances')}
                >
                  查看当前余额
                </button>
              )}
            </>
          ) : (
            <span>
              还没设资金起算日：设好起算日和期初余额后，开始按单据记账户余额与流水
            </span>
          )}
        </Callout>
      )}
      {error ? (
        <ErrorHint message={error} onRetry={load} />
      ) : !rows ? (
        <Panel style={{ padding: 24 }}>
          <Skeleton active paragraph={{ rows: 8 }} />
        </Panel>
      ) : rows.length === 0 ? (
        <Panel style={{ padding: 24 }}>
          {tableEmpty('还没有资金账户：添加后登记收付款时会自动带出', false)}
        </Panel>
      ) : (
        <Panel style={{ padding: 16, minWidth: 0 }}>
          <Table<BankAccount | FundGroupRow>
            rowKey={(r) => (isFundGroup(r) ? r.key : r.id)}
            columns={withFundGroups(columns)}
            dataSource={CATEGORIES.flatMap((c) => {
              const list = rows.filter((r) => r.category === c);
              return list.length ? [fundGroupRow(c, list.length), ...list] : [];
            })}
            rowClassName={(r) => (isFundGroup(r) ? SUB_ROW : '')}
            pagination={false}
            scroll={{ x: tableScrollX(columns) }}
          />
        </Panel>
      )}
      {rows && (
        <Callout onPage style={{ marginTop: 12 }}>
          账号在列表与日志中只显示后 4 位，PI
          上显示完整账号。单据前缀在「业务设置 → 编号规则」设置。
        </Callout>
      )}
      <AccountModal
        open={modalOpen}
        editing={editing}
        onClose={() => setModalOpen(false)}
        onSaved={() => {
          setModalOpen(false);
          load();
        }}
      />
      <StartModal
        open={startOpen}
        canEdit={canOpening}
        onClose={() => setStartOpen(false)}
        onSaved={() => {
          setStartOpen(false);
          load();
        }}
      />
    </div>
  );
};

export default BankAccountPage;
