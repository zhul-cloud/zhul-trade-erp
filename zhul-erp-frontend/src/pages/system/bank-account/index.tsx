import { useAccess } from '@umijs/max';
import type { TableColumnsType } from 'antd';
import {
  App,
  Button,
  Form,
  Input,
  Modal,
  Radio,
  Select,
  Skeleton,
  Table,
} from 'antd';
import {
  Ban,
  CircleCheck,
  Pencil,
  Plus,
  Star,
  TriangleAlert,
} from 'lucide-react';
import React, { useCallback, useEffect, useState } from 'react';
import { Callout } from '@/components/Callout';
import { useColumnSettings } from '@/components/ColumnSettings';
import { useConfirmDanger } from '@/components/ConfirmDanger';
import { tableEmpty } from '@/components/EmptyState';
import { MainCard, PageHeader } from '@/components/ListLayout';
import { useOnReactivate } from '@/components/PageTabs/hooks';
import { RowActions, rowActionsWidth } from '@/components/RowActions';
import { Pill } from '@/pages/inquiry/shared/components';
import { ErrorHint } from '@/pages/product/components/EmptyHint';
import { CURRENCIES } from '@/pages/quotation/components';
import { useAppTheme } from '@/theme/AppTheme';
import { UnitPill, UnitSelect, useBusinessUnits } from '@/utils/businessUnit';
import { usePaymentMethods } from '@/utils/dict';
import { liveRequests } from '@/utils/liveRequests';
import { tableScrollX } from '@/utils/tableScroll';
import {
  ACCOUNT_TYPE,
  type BankAccount,
  bankAccountApi,
  PAY_CHANNEL,
  PAY_CHANNEL_NAMES,
  readBizError,
  type SaveBankAccount,
} from './service';

// ---------------------------------------------------------------- 新增 / 编辑

const AccountModal: React.FC<{
  open: boolean;
  editing?: BankAccount;
  /** 新增时预填（从缺口提示的「添加 XX 账户」进来：币种、事业部） */
  preset?: { currencyCode: string; businessUnitId?: number };
  onClose: () => void;
  onSaved: () => void;
}> = ({ open, editing, preset, onClose, onSaved }) => {
  const { message } = App.useApp();
  const [form] = Form.useForm<SaveBankAccount>();
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [bu] = useBusinessUnits();
  const accountType = Form.useWatch('accountType', form);
  const channel = Form.useWatch('payChannel', form) ?? PAY_CHANNEL.BANK;
  // 支付宝、微信只有对私账户能选；只填账户名称和账号
  const wallet =
    accountType === ACCOUNT_TYPE.PRIVATE && channel !== PAY_CHANNEL.BANK;
  // 平台账户（对公）：选收款平台，账号为店铺账号（选填），不填银行信息
  const platform =
    accountType !== ACCOUNT_TYPE.PRIVATE && channel === PAY_CHANNEL.PLATFORM;
  const onlineMethods = usePaymentMethods(true);

  useEffect(() => {
    if (!open) return undefined;
    const { live, cancel } = liveRequests();
    form.resetFields();
    if (!editing) {
      form.setFieldsValue({
        currencyCode: preset?.currencyCode ?? 'USD',
        accountType: ACCOUNT_TYPE.PUBLIC,
        payChannel: PAY_CHANNEL.BANK,
        businessUnitId:
          preset?.businessUnitId ?? bu.myUnitId ?? bu.units[0]?.id,
      });
      return cancel;
    }
    setLoading(true);
    live(bankAccountApi.get(editing.id))
      .then((a) => form.setFieldsValue(a))
      .catch((e) => message.error(readBizError(e).message))
      .finally(() => setLoading(false));
    return cancel;
  }, [open, editing, preset, form, message, bu]);

  const submit = async () => {
    const raw = await form.validateFields();
    const values: SaveBankAccount =
      raw.accountType === ACCOUNT_TYPE.PRIVATE ||
      raw.payChannel === PAY_CHANNEL.PLATFORM
        ? raw
        : { ...raw, payChannel: PAY_CHANNEL.BANK };
    setBusy(true);
    try {
      if (editing) await bankAccountApi.update(editing.id, values);
      else await bankAccountApi.create(values);
      message.success(editing ? '收款账户已保存' : '收款账户已添加');
      onSaved();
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
      width={640}
      title={editing ? '编辑收款账户' : '新增收款账户'}
      okText="保存"
      confirmLoading={busy}
      onOk={submit}
    >
      {loading ? (
        <Skeleton active paragraph={{ rows: 6 }} />
      ) : (
        <Form form={form} layout="vertical">
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(2, minmax(0, 1fr))',
              columnGap: 16,
            }}
          >
            <Form.Item
              name="accountType"
              label="账户类型"
              rules={[{ required: true, message: '请选择账户类型' }]}
              extra={
                accountType === ACCOUNT_TYPE.PRIVATE
                  ? '对私账户（如法人个人账户）用于私对私付款，不能设为默认'
                  : undefined
              }
              // 对公账户时和「渠道」并排（原型 P2）
              style={{
                gridColumn:
                  accountType === ACCOUNT_TYPE.PRIVATE ? '1 / -1' : undefined,
              }}
            >
              <Radio.Group
                optionType="button"
                onChange={() =>
                  form.setFieldsValue({ payChannel: PAY_CHANNEL.BANK })
                }
                options={[
                  { value: ACCOUNT_TYPE.PUBLIC, label: '对公账户' },
                  { value: ACCOUNT_TYPE.PRIVATE, label: '对私账户' },
                ]}
              />
            </Form.Item>
            {accountType !== ACCOUNT_TYPE.PRIVATE && (
              <Form.Item name="payChannel" label="渠道">
                <Radio.Group
                  optionType="button"
                  onChange={(e) =>
                    form.setFieldsValue({
                      bankName: '',
                      platformMethod:
                        e.target.value === PAY_CHANNEL.PLATFORM
                          ? onlineMethods[0]?.code
                          : undefined,
                    })
                  }
                  options={[PAY_CHANNEL.BANK, PAY_CHANNEL.PLATFORM].map(
                    (v) => ({ value: v, label: PAY_CHANNEL_NAMES[v] }),
                  )}
                />
              </Form.Item>
            )}
            {platform && (
              <Form.Item
                name="platformMethod"
                label="收款平台"
                extra="登记这个平台、币种、事业部的收款时，自动带出默认账户"
                rules={[{ required: true, message: '请选择收款平台' }]}
                style={{ gridColumn: '1 / -1' }}
              >
                <Select
                  options={onlineMethods.map((m) => ({
                    value: m.code,
                    label: m.name,
                  }))}
                />
              </Form.Item>
            )}
            {accountType === ACCOUNT_TYPE.PRIVATE && (
              <Form.Item
                name="payChannel"
                label="付款渠道"
                extra="私对私付款时按渠道选我方账户"
                style={{ gridColumn: '1 / -1' }}
              >
                <Radio.Group
                  optionType="button"
                  onChange={(e) => {
                    const v = e.target.value as number;
                    form.setFieldsValue({
                      bankName:
                        v === PAY_CHANNEL.BANK ? '' : PAY_CHANNEL_NAMES[v],
                      ...(v === PAY_CHANNEL.BANK
                        ? {}
                        : { currencyCode: 'CNY' }),
                    });
                  }}
                  options={[1, 2, 3].map((v) => ({
                    value: v,
                    label: PAY_CHANNEL_NAMES[v],
                  }))}
                />
              </Form.Item>
            )}
            {bu.enabled && (
              <Form.Item
                name="businessUnitId"
                label="所属事业部"
                rules={[{ required: true, message: '请选择所属事业部' }]}
                extra="默认账户按事业部和币种各一个；开 PI 时带出本事业部的账户"
                style={{ gridColumn: '1 / -1' }}
              >
                <UnitSelect info={bu} style={{ width: '100%' }} />
              </Form.Item>
            )}
            <Form.Item
              name="currencyCode"
              label="币种"
              rules={[{ required: true, message: '请选择币种' }]}
            >
              <Select
                options={CURRENCIES.map((c) => ({ value: c, label: c }))}
              />
            </Form.Item>
            {!wallet && !platform && (
              <Form.Item name="swiftCode" label="SWIFT Code">
                <Input maxLength={11} placeholder="CHASSGSGXXX" />
              </Form.Item>
            )}
            <Form.Item
              name="bankName"
              label="银行名称"
              rules={[{ required: !platform, message: '请填写银行名称' }]}
              style={{ gridColumn: 'span 2' }}
              hidden={wallet || platform}
            >
              <Input
                maxLength={128}
                placeholder="JPMorgan Chase Bank N.A., Singapore Branch"
              />
            </Form.Item>
            <Form.Item
              name="accountName"
              label="账户名称"
              rules={[{ required: true, message: '请填写账户名称' }]}
            >
              <Input maxLength={128} />
            </Form.Item>
            <Form.Item
              name="accountNo"
              label={
                platform
                  ? '店铺账号'
                  : wallet
                    ? `${PAY_CHANNEL_NAMES[channel]}账号`
                    : '账号'
              }
              rules={[
                { required: !platform, message: '请填写账号' },
                wallet || platform
                  ? {
                      pattern: /^[A-Za-z0-9 @._-]{4,64}$/,
                      message: '填手机号或邮箱，4–64 位',
                    }
                  : {
                      pattern: /^[A-Za-z0-9 -]{4,64}$/,
                      message: '账号只能包含字母、数字、空格与连字符，4–64 位',
                    },
              ]}
            >
              <Input maxLength={64} />
            </Form.Item>
            {!wallet && !platform && (
              <>
                <Form.Item name="country" label="国家 / 地区">
                  <Input maxLength={64} placeholder="Singapore" />
                </Form.Item>
                <Form.Item name="bankCode" label="Bank Code">
                  <Input maxLength={32} />
                </Form.Item>
                <Form.Item
                  name="bankAddress"
                  label="银行地址"
                  style={{ gridColumn: 'span 2' }}
                >
                  <Input maxLength={300} />
                </Form.Item>
                <Form.Item name="branchCode" label="Branch Code">
                  <Input maxLength={32} />
                </Form.Item>
              </>
            )}
            <Form.Item name="remark" label="备注">
              <Input maxLength={200} />
            </Form.Item>
          </div>
        </Form>
      )}
    </Modal>
  );
};

// ---------------------------------------------------------------- 页面

/**
 * 另一个启用的对公 / 平台账户和默认账户 a 同组（收款平台 + 事业部 + 币种）：
 * 这时 a 不能直接停用，要先把它设为默认。口径同后端 BankAccountServiceImpl.setEnabled 的 groupKey、isPublic。
 */
const sameDefaultGroup = (o: BankAccount, a: BankAccount) => {
  const platformOf = (x: BankAccount) =>
    x.payChannel === PAY_CHANNEL.PLATFORM && x.platformMethod
      ? x.platformMethod
      : '';
  return (
    o.id !== a.id &&
    o.enabled &&
    o.accountType !== ACCOUNT_TYPE.PRIVATE &&
    platformOf(o) === platformOf(a) &&
    (o.businessUnitId ?? null) === (a.businessUnitId ?? null) &&
    o.currencyCode === a.currencyCode
  );
};

const BankAccountPage: React.FC = () => {
  const { message } = App.useApp();
  const { palette } = useAppTheme();
  const access = useAccess();
  const canEdit = !!access['system:bank-account:edit'];
  const [rows, setRows] = useState<BankAccount[]>();
  const [error, setError] = useState<string>();
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<BankAccount>();
  const [preset, setPreset] = useState<{
    currencyCode: string;
    businessUnitId?: number;
  }>();
  const [bu] = useBusinessUnits();

  const load = useCallback(async () => {
    setError(undefined);
    try {
      setRows(await bankAccountApi.list());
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

  // 币种缺口只看银行账户：平台账户不能当 PI 的收款银行
  const bankRows = (rows ?? []).filter(
    (r) => r.payChannel !== PAY_CHANNEL.PLATFORM,
  );
  const missing = CURRENCIES.filter(
    (c) => !bankRows.some((r) => r.currencyCode === c && r.enabled),
  );
  // 有事业部时：其他事业部已有、本事业部还没有的币种
  const unitMissing = bu.enabled
    ? bu.units
        .map((u) => ({
          id: u.id,
          name: u.name,
          list: CURRENCIES.filter(
            (c) =>
              bankRows.some((r) => r.currencyCode === c && r.enabled) &&
              !bankRows.some(
                (r) =>
                  r.currencyCode === c &&
                  r.enabled &&
                  r.businessUnitId === u.id,
              ),
          ),
        }))
        .filter((x) => x.list.length > 0)
    : [];
  /** 币种缺口：文字原样，「添加 XX 账户」预填第一个缺的币种（和事业部），按钮写明加的是哪个币种 */
  const gaps = [
    ...(missing.length > 0
      ? [
          {
            key: 'currency',
            text: `${missing.join('、')} 还没有启用的账户：这些币种的 PI 可以存草稿，发送时提示添加。`,
            preset: { currencyCode: missing[0] },
          },
        ]
      : []),
    ...unitMissing.map((x) => ({
      key: `unit-${x.id}`,
      text: `${x.name}还没有 ${x.list.join('、')} 账户，开这些币种的 PI 时请先添加。`,
      preset: { currencyCode: x.list[0], businessUnitId: x.id },
    })),
  ];
  const sorted = bu.enabled
    ? [...(rows ?? [])].sort(
        (a, b) =>
          bu.units.findIndex((u) => u.id === a.businessUnitId) -
          bu.units.findIndex((u) => u.id === b.businessUnitId),
      )
    : (rows ?? []);

  const confirmDanger = useConfirmDanger();
  const columns: TableColumnsType<BankAccount> = [
    ...(bu.enabled
      ? [
          {
            title: '所属事业部',
            key: 'unit',
            width: 180,
            render: (_: unknown, r: BankAccount) => (
              <UnitPill info={bu} id={r.businessUnitId} />
            ),
          },
        ]
      : []),
    {
      title: '类型',
      dataIndex: 'accountType',
      // 放得下「对私 · 支付宝」标签（76 + 左右内边距）
      width: 116,
      render: (v: number, r: BankAccount) =>
        v === ACCOUNT_TYPE.PRIVATE ? (
          // 账户类型是属性：对公蓝、对私紫，和应付、付款记录同色（D75）
          <Pill tone="purple">
            对私
            {r.payChannel && r.payChannel !== PAY_CHANNEL.BANK
              ? ` · ${PAY_CHANNEL_NAMES[r.payChannel]}`
              : ''}
          </Pill>
        ) : r.payChannel === PAY_CHANNEL.PLATFORM ? (
          <Pill tone="brown">平台</Pill>
        ) : (
          <Pill tone="blue">对公</Pill>
        ),
    },
    { title: '币种', dataIndex: 'currencyCode', width: 80 },
    {
      title: '银行 · 账户名称',
      key: 'bank',
      width: 260,
      render: (_, r) => (
        <div>
          <div style={{ fontWeight: 600, color: palette.ink }}>
            {r.bankName}
          </div>
          <div style={{ fontSize: 12, color: palette.mute }}>
            {r.accountName}
          </div>
        </div>
      ),
    },
    {
      title: '账号',
      dataIndex: 'accountNoMasked',
      width: 120,
      render: (v: string) => (
        <span style={{ fontVariantNumeric: 'tabular-nums' }}>{v}</span>
      ),
    },
    {
      title: 'SWIFT',
      dataIndex: 'swiftCode',
      width: 140,
      render: (v?: string) => v || '—',
    },
    {
      title: '国家 / 地区',
      dataIndex: 'country',
      width: 130,
      render: (v?: string) => v || '—',
    },
    {
      title: '默认',
      key: 'default',
      width: 100,
      // 这一列只显示状态；「设为默认」是操作，放进行尾「更多」（同一列不混用标签和文字，UI-118）
      render: (_, r) => (r.isDefault ? <Pill tone="gray">默认</Pill> : '—'),
    },
    {
      title: '状态',
      key: 'enabled',
      width: 90,
      render: (_, r) => (
        <Pill tone={r.enabled ? 'green' : 'mute'} dot>
          {r.enabled ? '启用' : '停用'}
        </Pill>
      ),
    },
    {
      title: '操作',
      fixed: 'right',
      key: 'actions',
      // 编辑放行内，停用、启用收进「更多」（ui-redesign S6）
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
                setPreset(undefined);
                setModalOpen(true);
              },
            },
          ]}
          more={[
            ...(!r.isDefault &&
            r.enabled &&
            r.accountType !== ACCOUNT_TYPE.PRIVATE
              ? [
                  {
                    key: 'default',
                    label: '设为默认',
                    icon: <Star size={16} />,
                  },
                ]
              : []),
            r.enabled
              ? {
                  key: 'off',
                  label: '停用',
                  icon: <Ban size={16} />,
                  danger: true,
                  // 同组还有别的启用账户时默认账户不能直接停用，与后端 setEnabled 同口径（UI-139 第 6 批 C8）
                  disabledReason:
                    r.isDefault && rows?.some((o) => sameDefaultGroup(o, r))
                      ? `先把另一个 ${r.currencyCode} 账户设为默认才能停用`
                      : undefined,
                }
              : { key: 'on', label: '启用', icon: <CircleCheck size={16} /> },
          ]}
          onMore={(key) => {
            if (key === 'default')
              run(
                () => bankAccountApi.setDefault(r.id),
                `已设为 ${r.currencyCode} 默认账户`,
              );
            if (key === 'off')
              confirmDanger({
                title: `停用「${r.bankName}」？`,
                content:
                  '停用后开 PI 时不能再选这个账户，已发送的 PI 不受影响。',
                okText: '停用',
                onOk: () =>
                  run(() => bankAccountApi.setEnabled(r.id, false), '已停用'),
              });
            if (key === 'on')
              run(() => bankAccountApi.setEnabled(r.id, true), '已启用');
          }}
        />
      ),
    },
  ];
  // 1366 宽默认列放得下：SWIFT、国家默认收进「列」，宽屏自动补回；「类型」要用来判断（对私账户不能设为默认），默认显示
  const columnsSet = useColumnSettings('system-bank-account', columns, {
    hidden: ['SWIFT', '国家 / 地区'],
  });

  return (
    <div>
      <PageHeader
        help={
          bu.enabled
            ? '显示在 PI 等对外单据上的收款银行信息；开 PI 时按事业部和币种带出默认账户，只能选本事业部的账户'
            : '显示在 PI 等对外单据上的收款银行信息；开 PI 时按币种带出默认账户'
        }
        extra={
          canEdit && (
            <Button
              type="primary"
              icon={<Plus size="1em" />}
              onClick={() => {
                setEditing(undefined);
                setPreset(undefined);
                setModalOpen(true);
              }}
            >
              新增账户
            </Button>
          )
        }
      />
      {rows && gaps.length > 0 && (
        // 币种缺口要处理，单独一条放在表格上方，每条带「添加 XX 账户」（预填币种和事业部）
        <Callout
          tone="action"
          role="status"
          icon={<TriangleAlert size="1em" />}
          onPage
          style={{ marginBottom: 16 }}
        >
          <div style={{ display: 'grid', gap: 4 }}>
            {gaps.map((g) => (
              <div
                key={g.key}
                style={{
                  display: 'flex',
                  flexWrap: 'wrap',
                  alignItems: 'center',
                  columnGap: 8,
                }}
              >
                <span style={{ color: palette.ink }}>{g.text}</span>
                {canEdit && (
                  <Button
                    type="link"
                    size="small"
                    style={{ padding: 0, height: 'auto' }}
                    onClick={() => {
                      setEditing(undefined);
                      setPreset(g.preset);
                      setModalOpen(true);
                    }}
                  >
                    添加 {g.preset.currencyCode} 账户
                  </Button>
                )}
              </div>
            ))}
          </div>
        </Callout>
      )}
      {error ? (
        <ErrorHint message={error} onRetry={load} />
      ) : (
        <MainCard
          count={rows?.length}
          unit="个"
          loading={!rows}
          settings={columnsSet.settings}
        >
          <Table<BankAccount>
            rowKey="id"
            columns={columnsSet.columns}
            dataSource={sorted}
            loading={!rows}
            pagination={false}
            scroll={{ x: tableScrollX(columnsSet.columns) }}
            locale={{
              emptyText: tableEmpty(
                '还没有收款账户：添加后开 PI 时会按币种自动带出',
                !rows,
              ),
            }}
          />
        </MainCard>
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
        preset={preset}
        onClose={() => setModalOpen(false)}
        onSaved={() => {
          setModalOpen(false);
          load();
        }}
      />
    </div>
  );
};

export default BankAccountPage;
