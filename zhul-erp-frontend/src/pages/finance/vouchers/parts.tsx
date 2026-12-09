import { App, Button, Drawer, Input, Skeleton, Table, Tabs } from 'antd';
import { CircleAlert, Search } from 'lucide-react';
import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { ErrorState, tableEmpty } from '@/components/EmptyState';
import { Pill } from '@/pages/inquiry/shared/components';
import { readBizError } from '@/pages/warehouse/service';
import { useAppTheme } from '@/theme/AppTheme';
import {
  CATEGORIES,
  type VoucherAccount,
  type VoucherBankAccount,
  type VoucherCustomer,
  type VoucherSupplier,
  voucherApi,
} from './service';

/** 凭证类别标签 */
export const CategoryPill: React.FC<{ category: number }> = ({ category }) => {
  const c = CATEGORIES.find((x) => x.value === category);
  return <Pill tone={c?.tone ?? 'gray'}>{c?.label ?? '—'}</Pill>;
};

/** 核对结果：差额为 0 相符，否则显示差额 */
export const ReconPill: React.FC<{ diff?: number }> = ({ diff }) =>
  Number(diff ?? 0) === 0 ? (
    <Pill tone="green">相符</Pill>
  ) : (
    <Pill tone="red">差 {Number(diff).toFixed(2)}</Pill>
  );

/** 导出状态，只按能导出的凭证算；没有能导出的凭证时不显示 */
export const ExportPill: React.FC<{
  exportable?: number;
  exported?: number;
}> = ({ exportable = 0, exported = 0 }) => {
  if (exportable === 0) return null;
  if (exported === 0) return <Pill tone="orange">未导出</Pill>;
  return exported < exportable ? (
    <Pill tone="info">部分导出</Pill>
  ) : (
    <Pill tone="green">已导出</Pill>
  );
};

/**
 * 导出 T+（原型 V4a、V4b）：科目没设齐时提示去设置；重复导出或核对不相符时确认后再导出。
 */
export const useVoucherExport = (
  onAccounts: () => void,
  onDone: () => void,
) => {
  const { message, modal } = App.useApp();
  const [busy, setBusy] = useState<string>();

  const run = useCallback(
    async (month: string, exported: boolean) => {
      const attempt = async (confirmed: boolean) => {
        setBusy(month);
        try {
          await voucherApi.export(month, confirmed);
          message.success(`${month} 凭证已导出`);
          onDone();
        } catch (e) {
          const err = readBizError(e);
          if (err.errorCode === 'VOUCHER_ACCOUNT_MISSING') {
            const items = [
              ...((err.detail?.items as string[] | undefined) ?? []),
              ...(
                (err.detail?.accounts as { label: string }[] | undefined) ?? []
              ).map((x) => `资金账户「${x.label}」`),
            ];
            modal.confirm({
              title: `还不能导出 ${month}`,
              content: (
                <>
                  <div style={{ marginBottom: 8 }}>请先在科目设置里填写：</div>
                  {items.map((i) => (
                    <div key={i}>· {i}</div>
                  ))}
                </>
              ),
              okText: '去设置',
              onOk: onAccounts,
            });
          } else if (err.errorCode === 'VOUCHER_EXPORT_CONFIRM') {
            const reasons = (err.detail?.reasons as string[] | undefined) ?? [
              err.message,
            ];
            modal.confirm({
              title: exported ? `${month} 已经导出过` : `确认导出 ${month}`,
              content: reasons.map((r) => (
                <div key={r} style={{ marginBottom: 6 }}>
                  {r}
                </div>
              )),
              okText: '仍然导出',
              onOk: () => attempt(true),
            });
          } else {
            message.error(err.message);
          }
        } finally {
          setBusy(undefined);
        }
      };
      await attempt(false);
    },
    [message, modal, onAccounts, onDone],
  );
  return { exportMonth: run, exporting: busy };
};

type AccountForm = Record<string, { code: string; name: string }>;

/** 往来单位（供应商、客户）的 T+ 编码表：搜索 + 一行一个编码输入框 */
interface Partner {
  id: number;
  name: string;
  code: string;
}
const PartnerTable: React.FC<{
  kind: string;
  rows: Partner[];
  codes: Record<number, string>;
  canEdit: boolean;
  onChange: (id: number, code: string) => void;
}> = ({ kind, rows, codes, canEdit, onChange }) => {
  const { palette } = useAppTheme();
  const [keyword, setKeyword] = useState('');
  const k = keyword.trim().toLowerCase();
  const shown = rows.filter(
    (r) =>
      !k ||
      r.name.toLowerCase().includes(k) ||
      (r.code ?? '').toLowerCase().includes(k),
  );
  return (
    <div>
      <Input
        allowClear
        prefix={<Search size="1em" />}
        placeholder={`搜索${kind}`}
        value={keyword}
        onChange={(e) => setKeyword(e.target.value)}
        style={{ marginBottom: 12 }}
      />
      <Table<Partner>
        rowKey="id"
        size="small"
        pagination={false}
        dataSource={shown}
        locale={{
          emptyText: tableEmpty(`凭证里还没有${kind}`, undefined, true),
        }}
        columns={[
          {
            title: kind,
            dataIndex: 'name',
            render: (v: string) => <b>{v}</b>,
          },
          {
            title: 'ERP 编码',
            dataIndex: 'code',
            width: 120,
            render: (v: string) => (
              <span style={{ color: palette.sub }}>{v}</span>
            ),
          },
          {
            title: 'T+ 往来单位编码',
            key: 'tplus',
            width: 180,
            render: (_, r) => (
              <Input
                aria-label={`${r.name}往来单位编码`}
                value={codes[r.id] ?? ''}
                placeholder="不填则用 ERP 编码"
                disabled={!canEdit}
                maxLength={32}
                onChange={(e) => onChange(r.id, e.target.value)}
              />
            ),
          },
        ]}
      />
      <div style={{ color: palette.mute, fontSize: 12, marginTop: 12 }}>
        只列出在凭证里出现过的{kind}
      </div>
    </div>
  );
};

/** 科目设置的四个页签，各自取数、各自出错（UI-139 第 7 批） */
type AccountSection = 'accounts' | 'banks' | 'suppliers' | 'customers';
const ACCOUNT_SECTIONS: AccountSection[] = [
  'accounts',
  'banks',
  'suppliers',
  'customers',
];
const ACCOUNT_SECTION_LABEL: Record<AccountSection, string> = {
  accounts: '业务科目',
  banks: '资金账户',
  suppliers: '供应商往来单位',
  customers: '客户往来单位',
};

/**
 * 科目设置（原型 V3、V3b、V10）：业务项的 T+ 科目；资金账户的 T+ 科目（公司、个人、平台都列）；
 * 凭证里出现过的供应商、客户的 T+ 往来单位编码。
 */
export const AccountDrawer: React.FC<{
  open: boolean;
  canEdit: boolean;
  onClose: () => void;
  onSaved: () => void;
  /** 打开时定位的页签：accounts 业务科目、banks 资金账户（预览问题的「去设置」） */
  initialTab?: string;
}> = ({ open, canEdit, onClose, onSaved, initialTab }) => {
  const { palette } = useAppTheme();
  const { message } = App.useApp();
  const [tab, setTab] = useState('accounts');
  useEffect(() => {
    if (open) setTab(initialTab ?? 'accounts');
  }, [open, initialTab]);
  const [accounts, setAccounts] = useState<VoucherAccount[]>();
  const [form, setForm] = useState<AccountForm>({});
  const [suppliers, setSuppliers] = useState<VoucherSupplier[]>();
  const [codes, setCodes] = useState<Record<number, string>>({});
  const [banks, setBanks] = useState<VoucherBankAccount[]>();
  const [bankForm, setBankForm] = useState<AccountForm>({});
  const [customers, setCustomers] = useState<VoucherCustomer[]>();
  const [customerCodes, setCustomerCodes] = useState<Record<number, string>>(
    {},
  );
  const [saving, setSaving] = useState(false);
  /**
   * 取数失败按页签分开记（UI-139 第 7 批）：四个页签各取各的，一个失败不拖累其他页签，
   * 失败的页签就地写原因加「重试」，只重取这一个；不一直停在骨架屏，也不弹带接口路径的提示（第 6 批 C6）
   */
  const [errors, setErrors] = useState<Partial<Record<AccountSection, string>>>(
    {},
  );
  /** 每次打开换一个号：关掉或重新打开后，上一次没回来的请求不再写入 */
  const session = useRef(0);

  const loadSection = useCallback((key: AccountSection) => {
    const token = session.current;
    const live = () => session.current === token;
    setErrors((e) => ({ ...e, [key]: undefined }));
    const fail = (e: unknown) => {
      if (live()) setErrors((x) => ({ ...x, [key]: readBizError(e).message }));
    };
    switch (key) {
      case 'accounts':
        setAccounts(undefined);
        return voucherApi.accounts().then((a) => {
          if (!live()) return;
          setAccounts(a);
          setForm(
            Object.fromEntries(
              a.map((x) => [
                x.itemKey,
                { code: x.accountCode, name: x.accountName },
              ]),
            ),
          );
        }, fail);
      case 'banks':
        setBanks(undefined);
        return voucherApi.bankAccounts().then((b) => {
          if (!live()) return;
          setBanks(b);
          setBankForm(
            Object.fromEntries(
              b.map((x) => [
                String(x.bankAccountId),
                { code: x.accountCode ?? '', name: x.accountTitle ?? '' },
              ]),
            ),
          );
        }, fail);
      case 'suppliers':
        setSuppliers(undefined);
        return voucherApi.suppliers().then((s) => {
          if (!live()) return;
          setSuppliers(s);
          setCodes(
            Object.fromEntries(
              s.map((x) => [x.supplierId, x.partnerCode ?? '']),
            ),
          );
        }, fail);
      default:
        setCustomers(undefined);
        return voucherApi.customers().then((c) => {
          if (!live()) return;
          setCustomers(c);
          setCustomerCodes(
            Object.fromEntries(
              c.map((x) => [x.customerId, x.partnerCode ?? '']),
            ),
          );
        }, fail);
    }
  }, []);

  useEffect(() => {
    if (!open) return undefined;
    session.current += 1;
    setErrors({});
    // 各取各的：allSettled 不会因为一个失败而丢掉其他页签的结果
    Promise.allSettled(ACCOUNT_SECTIONS.map(loadSection));
    return () => {
      session.current += 1;
    };
  }, [open, loadSection]);

  const groups = useMemo(() => {
    const out: { group: string; items: VoucherAccount[] }[] = [];
    for (const a of accounts ?? []) {
      const g = out.find((x) => x.group === a.group);
      if (g) g.items.push(a);
      else out.push({ group: a.group, items: [a] });
    }
    return out;
  }, [accounts]);

  const missingBanks = (banks ?? []).filter(
    (b) => !bankForm[String(b.bankAccountId)]?.code.trim(),
  ).length;

  const save = async () => {
    const changedAccounts = (accounts ?? [])
      .filter(
        (a) =>
          form[a.itemKey].code.trim() !== a.accountCode ||
          form[a.itemKey].name.trim() !== a.accountName,
      )
      .map((a) => ({
        itemKey: a.itemKey,
        accountCode: form[a.itemKey].code.trim(),
        accountName: form[a.itemKey].name.trim(),
      }));
    const changedSuppliers = (suppliers ?? []).filter(
      (s) => (codes[s.supplierId] ?? '').trim() !== (s.partnerCode ?? ''),
    );
    const changedBanks = (banks ?? [])
      .filter((b) => {
        const v = bankForm[String(b.bankAccountId)];
        return (
          v.code.trim() !== (b.accountCode ?? '') ||
          v.name.trim() !== (b.accountTitle ?? '')
        );
      })
      .map((b) => ({
        bankAccountId: b.bankAccountId,
        accountCode: bankForm[String(b.bankAccountId)].code.trim(),
        accountTitle: bankForm[String(b.bankAccountId)].name.trim(),
      }));
    const changedCustomers = (customers ?? []).filter(
      (c) =>
        (customerCodes[c.customerId] ?? '').trim() !== (c.partnerCode ?? ''),
    );
    if (
      changedAccounts.length === 0 &&
      changedSuppliers.length === 0 &&
      changedBanks.length === 0 &&
      changedCustomers.length === 0
    ) {
      onClose();
      return;
    }
    setSaving(true);
    try {
      if (changedAccounts.length > 0) {
        await voucherApi.saveAccounts(changedAccounts);
      }
      if (changedBanks.length > 0) {
        await voucherApi.saveBankAccounts(changedBanks);
      }
      for (const s of changedSuppliers) {
        await voucherApi.saveSupplier(
          s.supplierId,
          (codes[s.supplierId] ?? '').trim(),
        );
      }
      for (const c of changedCustomers) {
        await voucherApi.saveCustomer(
          c.customerId,
          (customerCodes[c.customerId] ?? '').trim(),
        );
      }
      message.success('科目设置已保存');
      onSaved();
    } catch (e) {
      message.error(readBizError(e).message);
    } finally {
      setSaving(false);
    }
  };

  const loaded: Record<AccountSection, boolean> = {
    accounts: !!accounts,
    banks: !!banks,
    suppliers: !!suppliers,
    customers: !!customers,
  };
  /** 还有页签在取数，或全部取数失败：没有能保存的内容 */
  const cannotSave =
    ACCOUNT_SECTIONS.some((k) => !loaded[k] && !errors[k]) ||
    ACCOUNT_SECTIONS.every((k) => errors[k]);
  /** 取数失败的页签在标签后加错误色图标：停在别的页签时也看得出哪个没加载（第 7 批复审） */
  const failMark = (key: AccountSection) =>
    errors[key] ? (
      <CircleAlert
        size={14}
        role="img"
        aria-label="没能加载"
        style={{ marginLeft: 6, color: palette.redInk, verticalAlign: -2 }}
      />
    ) : null;
  /** 页签内容：取数失败就地写原因加重试，取数中骨架屏，取到了才渲染（render 里会读表单值） */
  const section = (key: AccountSection, render: () => React.ReactNode) =>
    errors[key] ? (
      <ErrorState
        message={`${ACCOUNT_SECTION_LABEL[key]}没能加载：${errors[key]}`}
        onRetry={() => loadSection(key)}
      />
    ) : loaded[key] ? (
      render()
    ) : (
      <Skeleton active paragraph={{ rows: 8 }} />
    );

  return (
    <Drawer
      mask={{ closable: false }}
      open={open}
      title="科目设置"
      size={640}
      onClose={onClose}
      destroyOnHidden
      footer={
        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
          <Button onClick={onClose}>{canEdit ? '取消' : '关闭'}</Button>
          {canEdit && (
            <Button
              type="primary"
              loading={saving}
              disabled={cannotSave}
              onClick={save}
            >
              保存
            </Button>
          )}
        </div>
      }
    >
      <Tabs // lint-ui-ignore page-tabs: 科目设置抽屉里的分区页签
        activeKey={tab}
        onChange={setTab}
        items={[
          {
            key: 'accounts',
            label: (
              <span>
                {ACCOUNT_SECTION_LABEL.accounts}
                {failMark('accounts')}
              </span>
            ),
            children: section('accounts', () => (
              <div>
                <div
                  style={{
                    color: palette.sub,
                    fontSize: 13,
                    marginBottom: 12,
                  }}
                >
                  填写 T+ 里的科目编码与名称，导出时按这里的设置取科目
                </div>
                {groups.map((g) => (
                  <div
                    key={g.group}
                    style={{
                      border: `1px solid ${palette.hairline}`,
                      borderRadius: 12,
                      padding: '12px 16px',
                      marginBottom: 12,
                    }}
                  >
                    <div style={{ fontWeight: 600, marginBottom: 8 }}>
                      {g.group === '成本调整对方科目'
                        ? '成本调整对方科目（按触发原因）'
                        : g.group}
                    </div>
                    {g.items.map((a) => {
                      const v = form[a.itemKey];
                      const empty = !v.code.trim();
                      return (
                        <div
                          key={a.itemKey}
                          style={{
                            display: 'grid',
                            gridTemplateColumns: '1fr 120px 180px',
                            gap: 8,
                            alignItems: 'center',
                            marginBottom: 8,
                          }}
                        >
                          <span
                            style={{
                              color: empty ? palette.orange : palette.ink,
                            }}
                          >
                            {a.itemName}
                          </span>
                          <Input
                            aria-label={`${a.itemName}科目编码`}
                            value={v.code}
                            placeholder="科目编码"
                            status={empty ? 'warning' : undefined}
                            disabled={!canEdit}
                            maxLength={32}
                            onChange={(e) =>
                              setForm((f) => ({
                                ...f,
                                [a.itemKey]: { ...v, code: e.target.value },
                              }))
                            }
                          />
                          <Input
                            aria-label={`${a.itemName}科目名称`}
                            value={v.name}
                            placeholder="科目名称"
                            status={empty ? 'warning' : undefined}
                            disabled={!canEdit}
                            maxLength={64}
                            onChange={(e) =>
                              setForm((f) => ({
                                ...f,
                                [a.itemKey]: { ...v, name: e.target.value },
                              }))
                            }
                          />
                        </div>
                      );
                    })}
                  </div>
                ))}
              </div>
            )),
          },
          {
            key: 'banks',
            label: (
              <span>
                {ACCOUNT_SECTION_LABEL.banks}
                {failMark('banks')}
                {missingBanks > 0 && (
                  <span
                    style={{
                      marginLeft: 6,
                      padding: '0 6px',
                      borderRadius: 9,
                      fontSize: 12,
                      color: palette.orange,
                      background: palette.orangeSoft,
                    }}
                  >
                    {missingBanks}
                  </span>
                )}
              </span>
            ),
            children: section('banks', () => (
              <div>
                <div
                  style={{
                    color: palette.sub,
                    fontSize: 13,
                    marginBottom: 12,
                  }}
                >
                  每个资金账户对应一个 T+ 科目，收付款凭证按账户取科目
                </div>
                {[...(banks ?? [])]
                  .sort(
                    (a, b) =>
                      (a.accountType === 2 ? 1 : 0) -
                      (b.accountType === 2 ? 1 : 0),
                  )
                  .map((b, i) => {
                    const key = String(b.bankAccountId);
                    const v = bankForm[key];
                    const empty = !v.code.trim();
                    const personal = b.accountType === 2;
                    const platform = b.payChannel === 4;
                    // 资金账户三类（openspec fund-accounts）：平台账户写名称，个人写户名与银行
                    const title = platform
                      ? b.label
                      : personal
                        ? `${b.accountName} · ${b.bankName}`
                        : b.bankName;
                    return (
                      <div
                        key={key}
                        style={{
                          display: 'grid',
                          gridTemplateColumns: '1fr 120px 160px',
                          gap: 8,
                          alignItems: 'center',
                          padding: '12px 0',
                          borderTop:
                            i === 0
                              ? undefined
                              : `1px solid ${palette.hairline}`,
                        }}
                      >
                        <div style={{ minWidth: 0 }}>
                          <div
                            style={{
                              display: 'flex',
                              alignItems: 'center',
                              gap: 6,
                              minWidth: 0,
                            }}
                          >
                            <span
                              title={title}
                              style={{
                                minWidth: 0,
                                overflow: 'hidden',
                                textOverflow: 'ellipsis',
                                whiteSpace: 'nowrap',
                              }}
                            >
                              {title}
                            </span>
                            <span style={{ flex: 'none' }}>
                              <Pill
                                tone={
                                  platform
                                    ? 'brown'
                                    : personal
                                      ? 'purple'
                                      : 'blue'
                                }
                              >
                                {platform ? '平台' : personal ? '个人' : '公司'}
                              </Pill>
                            </span>
                            {empty && (
                              <span style={{ flex: 'none' }}>
                                <Pill tone="orange">未设置</Pill>
                              </span>
                            )}
                          </div>
                          <div
                            className="num"
                            style={{
                              fontSize: 12,
                              color: palette.mute,
                              marginTop: 2,
                            }}
                          >
                            {b.currencyCode} · {b.accountNoMasked}
                          </div>
                        </div>
                        <Input
                          aria-label={`${b.label}科目编码`}
                          value={v.code}
                          placeholder="科目编码"
                          disabled={!canEdit}
                          maxLength={32}
                          onChange={(e) =>
                            setBankForm((f) => ({
                              ...f,
                              [key]: { ...v, code: e.target.value },
                            }))
                          }
                        />
                        <Input
                          aria-label={`${b.label}科目名称`}
                          value={v.name}
                          placeholder="科目名称"
                          disabled={!canEdit}
                          maxLength={64}
                          onChange={(e) =>
                            setBankForm((f) => ({
                              ...f,
                              [key]: { ...v, name: e.target.value },
                            }))
                          }
                        />
                      </div>
                    );
                  })}
                {(banks ?? []).length === 0 &&
                  tableEmpty('还没有启用的资金账户', undefined, true)}
              </div>
            )),
          },
          {
            key: 'suppliers',
            label: (
              <span>
                {ACCOUNT_SECTION_LABEL.suppliers}
                {failMark('suppliers')}
              </span>
            ),
            children: section('suppliers', () => (
              <PartnerTable
                kind="供应商"
                rows={(suppliers ?? []).map((x) => ({
                  id: x.supplierId,
                  name: x.supplierName,
                  code: x.supplierCode,
                }))}
                codes={codes}
                canEdit={canEdit}
                onChange={(id, code) => setCodes((c) => ({ ...c, [id]: code }))}
              />
            )),
          },
          {
            key: 'customers',
            label: (
              <span>
                {ACCOUNT_SECTION_LABEL.customers}
                {failMark('customers')}
              </span>
            ),
            children: section('customers', () => (
              <PartnerTable
                kind="客户"
                rows={(customers ?? []).map((x) => ({
                  id: x.customerId,
                  name: x.customerName,
                  code: x.customerCode,
                }))}
                codes={customerCodes}
                canEdit={canEdit}
                onChange={(id, code) =>
                  setCustomerCodes((c) => ({ ...c, [id]: code }))
                }
              />
            )),
          },
        ]}
      />
    </Drawer>
  );
};
