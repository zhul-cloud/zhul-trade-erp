import { history, useAccess, useParams } from '@umijs/max';
import { Button, Skeleton } from 'antd';
import { Pencil } from 'lucide-react';
import React, { useCallback, useEffect, useState } from 'react';
import { userKey } from '@/components/ColumnSettings';
import {
  PageHeader,
  SummaryInline,
  type SummaryItem,
  type ViewTabItem,
  ViewTabs,
} from '@/components/ListLayout';
import { useOnReactivate, usePageTitle } from '@/components/PageTabs/hooks';
import { tabsActions } from '@/components/PageTabs/store';
import { UserName } from '@/components/UserName';
import { EmptyHint, ErrorHint } from '@/pages/product/components/EmptyHint';
import { useAppTheme } from '@/theme/AppTheme';
import { formatAmount, formatDateTime, formatMoney } from '@/utils/format';
import { useLatestRequest } from '@/utils/liveRequests';
import { AccountCard } from './accounts';
import { AttachmentGroups } from './attachments';
import {
  LIST_PATH,
  SectionCard,
  StatusPill,
  SupplierTypePill,
} from './components';
import { INDUSTRY_OPTIONS, labelOf } from './constants';
import {
  OrdersPanel,
  PaymentsPanel,
  ReceiptsPanel,
  ReturnsPanel,
  ShipmentsPanel,
} from './dealings';
import { PayQrCodes } from './payQr';
import { ScopeLines } from './productScope';
import {
  readBizError,
  type SupplierDealings,
  type SupplierItem,
  supplierApi,
} from './service';

const EMPTY = '—';

/** 页头汇总的口径（帮助文字，口径取自 SupplierDealingsService、PayableQueryService.unpaidBySupplier） */
const HELP = {
  unpaid:
    '这家供应商未付清的应付（应付 − 已付），按币种合计；已关闭的应付、供应商欠我们的款不算。\n没有应付管理权限时，只算自己能看到的采购订单的应付',
  openOrders:
    '已下单、货还没全部合格入库的采购订单：未发货、部分发货、已发货（在途）',
} as const;

/** 视图页签：资料与五类往来单据（UI-139 第 4 批，原型 R46 方案 B） */
type Tab =
  | 'info'
  | 'orders'
  | 'shipments'
  | 'receipts'
  | 'payments'
  | 'returns';
const TABS: Tab[] = [
  'info',
  'orders',
  'shipments',
  'receipts',
  'payments',
  'returns',
];

/** 每人上次选的页签（按租户 + 账号记在浏览器本地），默认「资料」 */
const tabKey = () => `zhul_supplier_tab:v1:${userKey()}`;
const readTab = (): Tab => {
  try {
    const v = localStorage.getItem(tabKey());
    return TABS.includes(v as Tab) ? (v as Tab) : 'info';
  } catch {
    return 'info';
  }
};
const saveTab = (t: Tab) => {
  try {
    localStorage.setItem(tabKey(), t);
  } catch {
    // 存不下（隐私模式等）就只在本次生效
  }
};

/** 未付：按币种写成「CNY 70.00 · USD 50.00」；都付清了写 0.00（零值约定，不带币种） */
const unpaidText = (list: NonNullable<SupplierDealings['unpaid']>) =>
  list.length === 0
    ? formatMoney(0)
    : list.map((m) => formatAmount(m.amount, m.currencyCode)).join(' · ');

/** 键值对：标签在上、值在下；full 跨两列 */
const Field: React.FC<{
  label: string;
  children?: React.ReactNode;
  full?: boolean;
  mono?: boolean;
}> = ({ label, children, full, mono }) => {
  const { palette } = useAppTheme();
  const empty = children === undefined || children === null || children === '';
  return (
    <div style={{ gridColumn: full ? '1 / -1' : undefined, minWidth: 0 }}>
      <dt style={{ fontSize: 13, color: palette.mute, marginBottom: 6 }}>
        {label}
      </dt>
      <dd
        className={mono ? 'num' : undefined}
        style={{
          margin: 0,
          fontSize: 14,
          fontWeight: 600,
          color: empty ? palette.mute : palette.ink,
          overflowWrap: 'anywhere',
        }}
      >
        {empty ? EMPTY : children}
      </dd>
    </div>
  );
};

const Grid: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <dl
    style={{
      display: 'grid',
      gridTemplateColumns:
        'repeat(auto-fit, minmax(max(280px, calc(50% - 12px)), 1fr))',
      gap: '20px 24px',
      margin: 0,
    }}
  >
    {children}
  </dl>
);

const SupplierDetailPage: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const access = useAccess() as Record<string, boolean>;
  const { palette } = useAppTheme();
  const [record, setRecord] = useState<SupplierItem | null>();
  usePageTitle(record ? `供应商 ${record.name}` : undefined, record?.name);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string>();
  /** 往来汇总；取失败时为空，页签照样按菜单权限显示，只是不带数量 */
  const [dealings, setDealings] = useState<SupplierDealings>();
  const [tab, setTab] = useState<Tab>(readTab);
  // 连续重新取数（返回本页、重试）时只认最后一次的汇总，旧响应不覆盖新的
  const latestDealings = useLatestRequest();

  const load = useCallback(async () => {
    setLoading(true);
    setError(undefined);
    const current = latestDealings();
    supplierApi
      .dealings(Number(id))
      .then((d) => current() && setDealings(d))
      .catch(() => current() && setDealings(undefined));
    try {
      setRecord(await supplierApi.get(Number(id)));
    } catch (e) {
      setError(readBizError(e).message);
    } finally {
      setLoading(false);
    }
  }, [id, latestDealings]);

  useEffect(() => {
    load();
  }, [load]);

  // 从其他页面返回时重新取数（audit UI-055）

  useOnReactivate(load);

  const back = () => tabsActions.backOr(LIST_PATH);
  /**
   * 汇总里某类是否可看：汇总还没回来（或取失败）时照前端菜单权限先显示；回来后为 null 的（后端判定没有权限）去掉。
   * 后端 SupplierDealingsSummaryVO 显式输出 null；用 != null 同时兼容字段缺失
   */
  const allowed = (v: unknown) => dealings === undefined || v != null;
  const canEdit = !!access['partner:supplier:edit'] && !!record;

  let body: React.ReactNode;
  // 只有第一次取数显示骨架；从单据详情返回时重新取数不换掉页面，往来页签的翻页位置和筛选保留
  if (loading && record === undefined) {
    body = (
      <div
        className="zhul-card"
        style={{
          padding: 24,
        }}
      >
        <Skeleton active paragraph={{ rows: 10 }} />
      </div>
    );
  } else if (error) {
    body = <ErrorHint page message={error} onRetry={load} />;
  } else if (!record) {
    body = (
      <EmptyHint
        title="供应商不存在"
        description="该供应商可能已被删除。"
        actionText="返回列表"
        onAction={back}
      />
    );
  } else {
    const capital =
      record.registeredCapital === null ||
      record.registeredCapital === undefined
        ? undefined
        : Number(record.registeredCapital).toFixed(2);
    const info = (
      <>
        {/* 名称、编码、简称、类型、状态都在页头，不再单列「基本信息」重复一遍（UI-139 C14）；所属行业并到工商信息 */}
        <SectionCard title="工商信息">
          <Grid>
            <Field label="所属行业">
              {labelOf(INDUSTRY_OPTIONS, record.industry)}
            </Field>
            <Field label="统一社会信用代码" mono>
              {record.creditCode}
            </Field>
            <Field label="法人代表">{record.legalRepresentative}</Field>
            <Field label="注册资本（万元人民币）" mono>
              {capital}
            </Field>
            <Field label="成立日期" mono>
              {record.establishedDate}
            </Field>
          </Grid>
        </SectionCard>

        <SectionCard title="联系信息">
          <Grid>
            <Field label="联系人">{record.contactName}</Field>
            <Field label="所属采购员">
              {record.purchaserName
                ? `${record.purchaserName}${record.purchaserDisabled ? '（已停用）' : ''}`
                : undefined}
            </Field>
            <Field label="联系电话" mono>
              {record.contactPhone}
            </Field>
            <Field label="联系邮箱">{record.contactEmail}</Field>
            <Field label="微信">{record.wechat}</Field>
            <Field label="所在地区">
              {record.region ? record.region.split('/').join(' / ') : ''}
            </Field>
            <Field label="详细地址" full>
              {record.address}
            </Field>
          </Grid>
        </SectionCard>

        <SectionCard title="结算信息">
          {record.accounts.length ? (
            <div style={{ display: 'grid', gap: 10 }}>
              {record.accounts.map((a) => (
                <AccountCard key={a.id} row={a} />
              ))}
            </div>
          ) : (
            <span style={{ color: palette.mute }}>未添加收款账户</span>
          )}
          <div style={{ marginTop: 14, color: palette.sub }}>
            默认付款条件：
            {record.paymentTermsText || (
              <span style={{ color: palette.mute }}>未设置</span>
            )}
          </div>
          <PayQrCodes
            supplierId={record.id}
            codes={record.payQrCodes}
            canEdit={canEdit}
          />
        </SectionCard>

        <SectionCard title="主营产品">
          <ScopeLines scopes={record.productScopes} />
        </SectionCard>

        <SectionCard title="附件">
          <AttachmentGroups
            supplierId={record.id}
            attachments={record.attachments}
            editPath={canEdit ? `${LIST_PATH}/${record.id}/edit` : undefined}
          />
        </SectionCard>

        <SectionCard title="系统信息">
          <Grid>
            <Field label="备注" full>
              {record.remark}
            </Field>
            <Field label="创建人">
              <UserName value={record.createBy} />
            </Field>
            <Field label="创建时间" mono>
              {formatDateTime(record.createTime)}
            </Field>
            <Field label="更新人">
              <UserName value={record.updateBy} />
            </Field>
            <Field label="更新时间" mono>
              {formatDateTime(record.updateTime)}
            </Field>
          </Grid>
        </SectionCard>
      </>
    );
    // 往来单据：前端按各列表菜单的权限先显示页签（不等汇总回来再跳），汇总里为 null 的（后端判定没有权限）再去掉
    const sid = record.id;
    const dealingTabs: (ViewTabItem & { key: Tab; show: boolean })[] = [
      {
        key: 'orders',
        label: '采购订单',
        show: !!access.purchaseOrders && allowed(dealings?.purchaseOrders),
        count: dealings?.purchaseOrders ?? undefined,
        children: <OrdersPanel supplierId={sid} summary={dealings} />,
      },
      {
        key: 'shipments',
        label: '发货',
        show: !!access.purchaseShipments && allowed(dealings?.shipments),
        count: dealings?.shipments ?? undefined,
        children: <ShipmentsPanel supplierId={sid} summary={dealings} />,
      },
      {
        key: 'receipts',
        label: '入库',
        show: !!access.warehouseReceipts && allowed(dealings?.receipts),
        count: dealings?.receipts ?? undefined,
        children: <ReceiptsPanel supplierId={sid} />,
      },
      {
        key: 'payments',
        label: '付款',
        show: !!access.financePayments && allowed(dealings?.payments),
        count: dealings?.payments ?? undefined,
        children: <PaymentsPanel supplierId={sid} summary={dealings} />,
      },
      {
        key: 'returns',
        label: '采购退货',
        show: !!access.purchaseReturns && allowed(dealings?.purchaseReturns),
        count: dealings?.purchaseReturns ?? undefined,
        children: <ReturnsPanel supplierId={sid} />,
      },
    ];
    const items: ViewTabItem[] = [
      { key: 'info', label: '资料', children: info },
      ...dealingTabs.filter((t) => t.show).map(({ show: _show, ...t }) => t),
    ];
    // 上次选的页签现在没有权限了，回到资料
    const active = items.some((i) => i.key === tab) ? tab : 'info';
    body = (
      <ViewTabs
        activeKey={active}
        onChange={(k) => {
          setTab(k as Tab);
          saveTab(k as Tab);
        }}
        items={items}
      />
    );
  }

  // 页头右侧、编辑之前：未付（按币种）和在途订单（R46 方案 B）；汇总没回来时显示「—」，没有权限的不显示
  const summary: SummaryItem[] = [];
  if (
    (access.financePayables || access.purchaseOrders) &&
    allowed(dealings?.unpaid)
  )
    summary.push({
      key: 'unpaid',
      label: '未付',
      help: HELP.unpaid,
      value: dealings?.unpaid ? unpaidText(dealings.unpaid) : undefined,
    });
  if (access.purchaseOrders && allowed(dealings?.openOrders))
    summary.push({
      key: 'open',
      label: '在途订单',
      help: HELP.openOrders,
      value: dealings?.openOrders ?? undefined,
    });

  return (
    <div style={{ color: palette.ink }}>
      <PageHeader
        title={record?.name ?? '供应商详情'}
        tags={
          record && (
            <>
              <SupplierTypePill value={record.supplierType} />
              <StatusPill status={record.status} />
            </>
          )
        }
        sub={
          record &&
          [record.supplierCode, record.shortName].filter(Boolean).join(' · ')
        }
        extra={
          record &&
          (summary.length > 0 || canEdit) && (
            <>
              {summary.length > 0 && (
                <SummaryInline items={summary} style={{ marginRight: 12 }} />
              )}
              {canEdit && (
                <Button
                  type="primary"
                  icon={<Pencil size={18} />}
                  onClick={() => history.push(`${LIST_PATH}/${id}/edit`)}
                >
                  编辑
                </Button>
              )}
            </>
          )
        }
      />
      {body}
    </div>
  );
};

export default SupplierDetailPage;
