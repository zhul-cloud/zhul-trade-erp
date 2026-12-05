import type { ActionType, ProColumns } from '@ant-design/pro-components';
import {
  DrawerForm,
  ProFormDatePicker,
  ProFormSelect,
  ProFormText,
  ProFormTextArea,
  ProTable,
} from '@ant-design/pro-components';
import { history, useAccess } from '@umijs/max';
import {
  App,
  Button,
  DatePicker,
  Divider,
  Input,
  Modal,
  Radio,
  Select,
  Space,
  Tooltip,
} from 'antd';
import dayjs, { type Dayjs } from 'dayjs';
import {
  Ban,
  Calendar,
  CalendarPlus,
  CircleCheck,
  Copy,
  DatabaseZap,
  History,
  Info,
  KeyRound,
  Pencil,
  Plus,
  Search,
  TriangleAlert,
  User,
} from 'lucide-react';
import React, { useEffect, useRef, useState } from 'react';
import { useColumnSettings } from '@/components/ColumnSettings';
import { useConfirmDanger } from '@/components/ConfirmDanger';
import { useFieldErrors } from '@/components/FieldErrors';
import { StatusSelect } from '@/components/FilterInputs';
import {
  FilterCard,
  FilterField,
  MainCard,
  PageHeader,
} from '@/components/ListLayout';
import { Pill } from '@/components/Pill';
import { RowActions, rowActionsWidth } from '@/components/RowActions';
import { proAuditColumns } from '@/components/UserName';
import { useAppTheme } from '@/theme/AppTheme';
import { useIndustryOptions } from '@/utils/dict';
import { formatDateTime } from '@/utils/format';
import { keepIfSame } from '@/utils/keepIfSame';
import { usePagination } from '@/utils/pageSize';
import { tableScrollX } from '@/utils/tableScroll';
import type {
  PackageOption,
  RenewPayload,
  ResetPasswordResult,
  SaveTenantPayload,
  TenantInitResult,
  TenantItem,
} from './service';
import {
  createTenant,
  getPackageOptions,
  getTenantList,
  initTenantData,
  renewTenant,
  resetTenantPassword,
  updateTenant,
  updateTenantStatus,
} from './service';

interface TenantFilters {
  name?: string;
  status?: number;
  industryCode?: string;
  expire?: [Dayjs, Dayjs];
}

const RENEW_MONTHS_OPTIONS = [
  { label: '1 个月', value: 1 },
  { label: '3 个月', value: 3 },
  { label: '6 个月', value: 6 },
  { label: '12 个月', value: 12 },
];

const TenantListPage: React.FC = () => {
  const pager = usePagination(20);
  const { message, modal } = App.useApp();
  const confirmDanger = useConfirmDanger();
  const access = useAccess();
  const { palette } = useAppTheme();
  const actionRef = useRef<ActionType>(undefined);

  const [packageOptions, setPackageOptions] = useState<PackageOption[]>([]);
  useEffect(() => {
    getPackageOptions().then(setPackageOptions);
  }, []);

  // ---------- 新增 / 编辑 ----------
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [editing, setEditing] = useState<TenantItem | null>(null);

  const openCreate = () => {
    setEditing(null);
    setDrawerOpen(true);
  };
  const openEdit = (row: TenantItem) => {
    setEditing(row);
    setDrawerOpen(true);
  };

  const submitSave = async (values: Record<string, unknown>) => {
    const payload: SaveTenantPayload = {
      name: values.name as string,
      packageId: values.packageId as number,
      industryCode: values.industryCode as string,
      contactName: values.contactName as string,
      contactPhone: values.contactPhone as string,
      contactEmail: values.contactEmail as string,
      expireDate: dayjs(values.expireDate as unknown as string).format(
        'YYYY-MM-DD',
      ),
      remark: (values.remark as string) || undefined,
    };
    if (editing) {
      await updateTenant(editing.id, payload);
      message.success('租户信息已更新');
    } else {
      const result = await createTenant(payload);
      message.success({
        content: (
          <span>
            租户创建成功，管理员账号：<b>{result.adminEmail}</b>，临时密码：
            <b className="num">{result.tempPassword}</b>，请妥善告知
          </span>
        ),
        duration: 0,
        onClick: () => message.destroy(),
      });
    }
    actionRef.current?.reload();
    return true;
  };

  // ---------- 续期 ----------
  const [renewOpen, setRenewOpen] = useState(false);
  const [renewTarget, setRenewTarget] = useState<TenantItem | null>(null);
  const [renewMode, setRenewMode] = useState<'DURATION' | 'DATE'>('DURATION');
  const [renewMonths, setRenewMonths] = useState(12);
  const [renewDate, setRenewDate] = useState<dayjs.Dayjs | null>(null);
  const [renewSubmitting, setRenewSubmitting] = useState(false);

  const openRenew = (row: TenantItem) => {
    setRenewTarget(row);
    setRenewMode('DURATION');
    setRenewMonths(12);
    setRenewDate(null);
    setRenewOpen(true);
  };

  const renewPreviewDate =
    renewTarget && renewMode === 'DURATION'
      ? dayjs(renewTarget.expireTime)
          .add(renewMonths, 'month')
          .format('YYYY-MM-DD')
      : null;

  const errs = useFieldErrors(
    { date: renewMode === 'DATE' && !renewDate && '请选择到期日期' },
    renewTarget,
  );
  const submitRenew = async () => {
    if (!renewTarget) return;
    if (!errs.validate()) return;
    setRenewSubmitting(true);
    try {
      const payload: RenewPayload =
        renewMode === 'DURATION' || !renewDate
          ? { mode: 'DURATION', months: renewMonths }
          : { mode: 'DATE', expireDate: renewDate.format('YYYY-MM-DD') };
      const updated = await renewTenant(renewTarget.id, payload);
      message.success(
        `续期成功，新到期时间：${formatDateTime(updated.expireTime)}`,
      );
      setRenewOpen(false);
      actionRef.current?.reload();
    } finally {
      setRenewSubmitting(false);
    }
  };

  // ---------- 重置密码 ----------
  const [resetOpen, setResetOpen] = useState(false);
  const [resetTarget, setResetTarget] = useState<TenantItem | null>(null);
  const [resetResult, setResetResult] = useState<ResetPasswordResult | null>(
    null,
  );
  const [resetSubmitting, setResetSubmitting] = useState(false);
  const [copied, setCopied] = useState(false);

  const openReset = (row: TenantItem) => {
    setResetTarget(row);
    setResetResult(null);
    setCopied(false);
    setResetOpen(true);
  };

  const submitReset = async () => {
    if (!resetTarget) return;
    setResetSubmitting(true);
    try {
      const result = await resetTenantPassword(resetTarget.id);
      setResetResult(result);
    } finally {
      setResetSubmitting(false);
    }
  };

  const copyTempPassword = () => {
    if (!resetResult) return;
    navigator.clipboard?.writeText(resetResult.tempPassword);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  // ---------- 数据初始化 ----------
  const [initTarget, setInitTarget] = useState<TenantItem | null>(null);
  const [initResult, setInitResult] = useState<TenantInitResult | null>(null);
  const [initSubmitting, setInitSubmitting] = useState(false);

  const openInit = (row: TenantItem) => {
    setInitTarget(row);
    setInitResult(null);
  };

  const submitInit = async () => {
    if (!initTarget) return;
    setInitSubmitting(true);
    try {
      setInitResult(await initTenantData(initTarget.id));
      actionRef.current?.reload();
    } finally {
      setInitSubmitting(false);
    }
  };

  // ---------- 启用 / 禁用 ----------
  const toggleStatus = (row: TenantItem) => {
    const disabling = row.status === 1;
    // 停用用公共危险确认（错误色按钮、默认焦点在取消），启用用普通确认
    (disabling ? confirmDanger : modal.confirm)({
      // 危险确认：标题写明对象、按钮写动作（2026-11-26 用户确认，待定 D）；后果说明原样保留
      title: disabling ? `禁用「${row.name}」？` : `启用「${row.name}」？`,
      content: disabling
        ? `禁用后，租户「${row.name}」下的所有用户将无法登录，已进行中的操作将被中断。确认继续？`
        : `启用后，租户「${row.name}」下的用户可正常登录使用。请确认该租户的到期时间仍有效。`,
      okText: disabling ? '禁用' : '启用',
      cancelText: '取消',
      onOk: async () => {
        await updateTenantStatus(row.id, disabling ? 0 : 1);
        message.success('操作成功');
        actionRef.current?.reload();
      },
    });
  };

  const { options: industryOptions, labelOf: industryLabel } =
    useIndustryOptions();

  /** 搜索条件：状态切换后立即查询，其余点「查询」才生效 */
  const [filters, setFilters] = useState<TenantFilters>({});
  const [draft, setDraft] = useState<TenantFilters>({});
  // 首次查询返回前没有总数，主卡不显示「共 0 条」
  const [total, setTotal] = useState<number>();
  const search = () =>
    setFilters((f) =>
      keepIfSame(f, {
        ...draft,
        name: draft.name?.trim() || undefined,
        status: f.status,
      }),
    );

  const columns: ProColumns<TenantItem>[] = [
    {
      fixed: 'left',
      title: '租户编码',
      dataIndex: 'code',
      search: false,
      width: 110,
      render: (_, r) => <span className="num">{r.code}</span>,
    },
    {
      title: '租户名称',
      dataIndex: 'name',
      search: false,
      width: 170,
      ellipsis: true,
    },
    {
      title: '行业',
      dataIndex: 'industryCode',
      search: false,
      width: 100,
      render: (_, r) => (
        <Pill tone="gray">{industryLabel(r.industryCode)}</Pill>
      ),
    },
    {
      title: '套餐名称',
      dataIndex: 'packageName',
      search: false,
      width: 110,
      render: (_, r) => <Pill tone="gray">{r.packageName}</Pill>,
    },
    {
      title: '联系人',
      dataIndex: 'contactName',
      search: false,
      width: 110,
      ellipsis: true,
    },
    {
      title: '联系手机',
      dataIndex: 'contactPhone',
      search: false,
      width: 120,
      render: (_, r) => <span className="num">{r.contactPhone}</span>,
    },
    {
      title: '状态',
      dataIndex: 'status',
      search: false,
      width: 80,
      render: (_, r) =>
        r.status === 1 ? (
          <Pill tone="green">启用</Pill>
        ) : (
          <Pill tone="gray">禁用</Pill>
        ),
    },
    {
      title: '到期时间',
      dataIndex: 'expireTime',
      search: false,
      width: 180,
      render: (_, r) => {
        const diffDays = dayjs(r.expireTime).diff(dayjs(), 'day');
        const soon = r.status === 1 && diffDays <= 7;
        return (
          <Space size={4}>
            {soon && (
              <Tooltip
                title={diffDays < 0 ? '已过期' : `距到期还有 ${diffDays} 天`}
              >
                <TriangleAlert size="1em" style={{ color: palette.orange }} />
              </Tooltip>
            )}
            <span
              className="num"
              style={{ color: soon ? palette.orange : undefined }}
            >
              {formatDateTime(r.expireTime)}
            </span>
          </Space>
        );
      },
    },
    ...proAuditColumns<TenantItem>(),
    {
      title: '操作',
      valueType: 'option',
      fixed: 'right',
      // 编辑、续期放行内；初始化、迁移、重置密码、禁用收进「更多」（ui-redesign S6）
      width: rowActionsWidth(3),
      render: (_, row) => {
        const enabled = row.status === 1;
        return (
          <RowActions
            inline={[
              access['tenant:list:edit'] && {
                key: 'edit',
                label: '编辑',
                icon: <Pencil size={18} />,
                onClick: () => openEdit(row),
              },
              access['tenant:list:edit'] && {
                key: 'renew',
                label: '续期',
                icon: <CalendarPlus size={18} />,
                onClick: () => openRenew(row),
              },
            ]}
            more={[
              access['tenant:list:init'] && {
                key: 'init',
                label: '数据初始化',
                icon: <DatabaseZap size={16} />,
              },
              access['tenant:list:init'] && {
                key: 'migrate',
                label: '历史迁移',
                icon: <History size={16} />,
              },
              access['tenant:list:resetPwd'] && {
                key: 'reset',
                label: '重置密码',
                icon: <KeyRound size={16} />,
              },
              access['tenant:list:status'] && {
                key: 'status',
                label: enabled ? '禁用' : '启用',
                icon: enabled ? <Ban size={16} /> : <CircleCheck size={16} />,
                danger: enabled,
              },
            ]}
            onMore={(key) => {
              if (key === 'init') openInit(row);
              if (key === 'migrate')
                history.push(
                  `/tenant/history-migration?tenantId=${row.id}&name=${encodeURIComponent(row.name)}`,
                );
              if (key === 'reset') openReset(row);
              if (key === 'status') toggleStatus(row);
            }}
          />
        );
      },
    },
  ];
  const columnsSet = useColumnSettings('tenant-list', columns, {
    hidden: ['联系手机'],
  });

  const sectionTitle = (icon: React.ReactNode, text: string) => (
    <Divider titlePlacement="start" style={{ margin: '8px 0 16px' }}>
      <Space size={6} style={{ fontSize: 14, fontWeight: 600 }}>
        {icon}
        {text}
      </Space>
    </Divider>
  );

  return (
    <>
      <PageHeader
        extra={
          access['tenant:list:add'] && (
            <Button
              type="primary"
              icon={<Plus size="1em" />}
              onClick={openCreate}
            >
              新增租户
            </Button>
          )
        }
      />
      <FilterCard
        instant
        onSearch={search}
        onReset={() => {
          setDraft({});
          setFilters({});
          // 条件清空时 ProTable 不会自动回到第 1 页
          actionRef.current?.setPageInfo?.({ current: 1 });
        }}
        moreCount={filters.expire ? 1 : 0}
        more={
          <FilterField label="到期时间" span={2}>
            <DatePicker.RangePicker
              style={{ width: '100%' }}
              aria-label="到期时间"
              value={draft.expire}
              onChange={(v) =>
                setDraft({
                  ...draft,
                  expire: v?.[0] && v[1] ? [v[0], v[1]] : undefined,
                })
              }
            />
          </FilterField>
        }
      >
        <FilterField label="租户名称" span={2}>
          <Input
            allowClear
            prefix={<Search size={16} />}
            placeholder="租户名称"
            aria-label="租户名称"
            value={draft.name}
            onChange={(e) => setDraft({ ...draft, name: e.target.value })}
            onPressEnter={search}
          />
        </FilterField>
        <FilterField label="状态">
          {/* lint-ui-ignore status-count: 列表接口还没返回 statusCounts，待补（UI-139 第 7 批未列入的同类页） */}
          <StatusSelect<number>
            value={filters.status}
            onChange={(v) => {
              setFilters({ ...filters, status: v });
              setDraft({ ...draft, status: v });
            }}
            options={[
              { value: 1, label: '启用' },
              { value: 0, label: '禁用' },
            ]}
          />
        </FilterField>
        <FilterField label="行业">
          <Select
            allowClear
            placeholder="全部"
            aria-label="行业"
            value={draft.industryCode}
            onChange={(v) => setDraft({ ...draft, industryCode: v })}
            options={industryOptions}
          />
        </FilterField>
      </FilterCard>
      <MainCard settings={columnsSet.settings} count={total}>
        <ProTable<TenantItem>
          pagination={pager}
          rowKey="id"
          actionRef={actionRef}
          columns={columnsSet.columns}
          scroll={{ x: tableScrollX(columnsSet.columns) }}
          params={filters}
          search={false}
          options={false}
          toolBarRender={false}
          request={async (params) => {
            const res = await getTenantList({
              current: params.current,
              pageSize: params.pageSize,
              name: filters.name,
              status: filters.status,
              industryCode: filters.industryCode,
              expireDateFrom: filters.expire?.[0].format('YYYY-MM-DD'),
              expireDateTo: filters.expire?.[1].format('YYYY-MM-DD'),
            });
            setTotal(res.total ?? 0);
            return res;
          }}
        />
      </MainCard>

      {/* 新增 / 编辑租户 */}
      <DrawerForm
        submitter={{ searchConfig: { submitText: '保存' } }}
        name="tenantEdit"
        title={editing ? `编辑租户 · ${editing.name}` : '新增租户'}
        width={600}
        open={drawerOpen}
        onOpenChange={setDrawerOpen}
        onFinish={submitSave}
        initialValues={
          editing
            ? {
                name: editing.name,
                packageId: editing.packageId,
                industryCode: editing.industryCode,
                contactName: editing.contactName,
                contactPhone: editing.contactPhone,
                contactEmail: editing.contactEmail,
                expireDate: dayjs(editing.expireTime),
                remark: editing.remark,
              }
            : {}
        }
        drawerProps={{ mask: { closable: false }, destroyOnHidden: true }}
        submitTimeout={2000}
      >
        {sectionTitle(
          <Info size="1em" style={{ color: palette.link }} />,
          '基础信息',
        )}
        {editing && (
          <div style={{ marginBottom: 24 }}>
            <div style={{ fontSize: 13, marginBottom: 8, color: palette.sub }}>
              租户编码（不可修改）
            </div>
            <span className="num" style={{ color: palette.mute }}>
              {editing.code}
            </span>
          </div>
        )}
        <ProFormText
          name="name"
          label="租户名称"
          placeholder="请输入公司或团队名称"
          rules={[
            {
              required: true,
              min: 2,
              max: 100,
              message: '请输入2-100字符的租户名称',
            },
          ]}
        />
        <ProFormSelect
          name="packageId"
          label="套餐"
          placeholder="请选择套餐"
          showSearch
          options={packageOptions.map((p) => ({ label: p.name, value: p.id }))}
          rules={[{ required: true, message: '请选择套餐' }]}
        />
        <ProFormSelect
          name="industryCode"
          label="行业"
          placeholder="请选择行业"
          options={industryOptions}
          extra="决定租户能看到哪些品牌、品类、系列和商品；平台共用一份数据，不复制。修改后立即生效，已开单据不受影响"
          rules={[{ required: true, message: '请选择行业' }]}
        />

        {sectionTitle(
          <User size="1em" style={{ color: palette.link }} />,
          '联系人信息',
        )}
        <div style={{ display: 'flex', gap: 16 }}>
          <ProFormText
            name="contactName"
            label="联系人姓名"
            placeholder="请输入联系人姓名"
            rules={[
              {
                required: true,
                min: 2,
                max: 50,
                message: '请输入2-50字符的姓名',
              },
            ]}
            formItemProps={{ style: { flex: 1 } }}
          />
          <ProFormText
            name="contactPhone"
            label="联系人手机"
            placeholder="请输入手机号码"
            rules={[
              { required: true, message: '请输入手机号码' },
              { pattern: /^1[3-9]\d{9}$/, message: '请输入正确的手机号码' },
            ]}
            formItemProps={{ style: { flex: 1 } }}
          />
        </div>
        <ProFormText
          name="contactEmail"
          label="联系人邮箱"
          placeholder="请输入邮箱地址（将作为登录账号）"
          rules={[
            { required: true, message: '请输入邮箱地址' },
            { type: 'email', message: '请输入正确的邮箱地址' },
          ]}
        />

        {sectionTitle(
          <Calendar size="1em" style={{ color: palette.link }} />,
          '服务信息',
        )}
        <ProFormDatePicker
          name="expireDate"
          label="到期时间"
          placeholder="请选择到期日期"
          rules={[{ required: true, message: '请选择到期日期' }]}
          fieldProps={{
            style: { width: '100%' },
            disabledDate: (d: dayjs.Dayjs) =>
              d.isBefore(dayjs(), 'day') || d.isSame(dayjs(), 'day'),
          }}
        />
        <ProFormTextArea
          name="remark"
          label="备注"
          placeholder="选填，平台内部备注（租户不可见）"
          fieldProps={{ rows: 3, maxLength: 500 }}
        />
      </DrawerForm>

      {/* 续期 */}
      <Modal
        title={`租户续期 · ${renewTarget?.name ?? ''}`}
        open={renewOpen}
        onCancel={() => setRenewOpen(false)}
        onOk={submitRenew}
        okText="续期"
        confirmLoading={renewSubmitting}
        destroyOnHidden
      >
        <Space orientation="vertical" size={16} style={{ width: '100%' }}>
          <div
            style={{
              padding: 12,
              borderRadius: 8,
              background: palette.inset,
              display: 'flex',
              justifyContent: 'space-between',
            }}
          >
            <span style={{ color: palette.sub }}>当前到期时间</span>
            <span className="num">
              {renewTarget && formatDateTime(renewTarget.expireTime)}
            </span>
          </div>
          <Radio.Group
            value={renewMode}
            onChange={(e) => setRenewMode(e.target.value)}
            style={{ width: '100%' }}
          >
            <Space orientation="vertical" size={12} style={{ width: '100%' }}>
              <Radio value="DURATION">按时长续期</Radio>
              {renewMode === 'DURATION' && (
                <div style={{ marginLeft: 24 }}>
                  <Radio.Group
                    options={RENEW_MONTHS_OPTIONS}
                    optionType="button"
                    value={renewMonths}
                    onChange={(e) => setRenewMonths(e.target.value)}
                  />
                  <div
                    style={{ marginTop: 8, fontSize: 12, color: palette.mute }}
                  >
                    续期后到期时间：
                    <span className="num">{renewPreviewDate}</span>
                  </div>
                </div>
              )}
              <Radio value="DATE">指定到期日期</Radio>
              {renewMode === 'DATE' && (
                <div style={{ marginLeft: 24 }}>
                  <DatePicker
                    status={errs.status('date')}
                    value={renewDate}
                    onChange={setRenewDate}
                    disabledDate={(d) =>
                      !!renewTarget &&
                      d.isBefore(dayjs(renewTarget.expireTime), 'day')
                    }
                  />
                  {errs.error('date')}
                </div>
              )}
            </Space>
          </Radio.Group>
        </Space>
      </Modal>

      {/* 重置管理员密码 */}
      <Modal
        title={
          resetResult
            ? '密码重置成功'
            : `重置管理员密码 — ${resetTarget?.name ?? ''}`
        }
        open={resetOpen}
        onCancel={() => setResetOpen(false)}
        footer={
          resetResult
            ? [
                <Button key="close" onClick={() => setResetOpen(false)}>
                  关闭
                </Button>,
              ]
            : [
                <Button key="cancel" onClick={() => setResetOpen(false)}>
                  取消
                </Button>,
                <Button
                  key="ok"
                  danger
                  loading={resetSubmitting}
                  onClick={submitReset}
                >
                  重置密码
                </Button>,
              ]
        }
        destroyOnHidden
      >
        {resetResult ? (
          <Space orientation="vertical" size={16} style={{ width: '100%' }}>
            <div style={{ textAlign: 'center' }}>
              <CircleCheck
                size="1em"
                style={{ fontSize: 40, color: palette.green }}
              />
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between' }}>
              <span style={{ color: palette.sub }}>管理员账号</span>
              <span className="num">{resetResult.adminEmail}</span>
            </div>
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                padding: 12,
                borderRadius: 8,
                background: palette.inset,
              }}
            >
              <span style={{ color: palette.sub }}>临时密码</span>
              <Space>
                <span
                  className="num"
                  style={{ color: palette.ink, fontWeight: 600 }}
                >
                  {resetResult.tempPassword}
                </span>
                <Tooltip title={copied ? '已复制' : '复制'}>
                  {/* 真按钮：键盘能聚焦、读屏能念出（lint:ui icon-click） */}
                  <Button
                    type="text"
                    size="small"
                    aria-label="复制临时密码"
                    icon={<Copy size={14} />}
                    onClick={copyTempPassword}
                  />
                </Tooltip>
              </Space>
            </div>
            <div role="alert" style={{ fontSize: 12, color: palette.mute }}>
              临时密码仅展示一次，请立即告知租户管理员并提醒其登录后修改密码。
            </div>
          </Space>
        ) : (
          <Space orientation="vertical" size={12} style={{ width: '100%' }}>
            <div>此操作将为该租户管理员账号重置登录密码。</div>
            <div style={{ display: 'flex', justifyContent: 'space-between' }}>
              <span style={{ color: palette.sub }}>管理员账号</span>
              <span className="num">{resetTarget?.contactEmail}</span>
            </div>
          </Space>
        )}
      </Modal>
      {/* 数据初始化 */}
      <Modal
        title={initResult ? '数据初始化结果' : '数据初始化'}
        open={!!initTarget}
        onCancel={() => setInitTarget(null)}
        width={640}
        destroyOnHidden
        footer={
          initResult ? (
            <Button type="primary" onClick={() => setInitTarget(null)}>
              知道了
            </Button>
          ) : (
            <Space>
              <Button onClick={() => setInitTarget(null)}>取消</Button>
              <Button
                type="primary"
                loading={initSubmitting}
                onClick={submitInit}
              >
                开始初始化
              </Button>
            </Space>
          )
        }
      >
        {initResult ? (
          <Space orientation="vertical" size={14} style={{ width: '100%' }}>
            <Space>
              <CircleCheck size="1em" style={{ color: palette.green }} />
              <span style={{ fontWeight: 600 }}>初始化完成</span>
            </Space>
            <div
              style={{
                borderRadius: 8,
                background: palette.inset,
                border: `1px solid ${palette.hairline}`,
              }}
            >
              {initResult.items.map((it, idx) => (
                <div
                  key={it.type}
                  style={{
                    display: 'flex',
                    gap: 10,
                    alignItems: 'center',
                    padding: '10px 14px',
                    borderTop: idx
                      ? `1px solid ${palette.hairline}`
                      : undefined,
                  }}
                >
                  <span style={{ width: 72, fontWeight: 600 }}>{it.type}</span>
                  <Pill tone="green">新建 {it.created}</Pill>
                  <Pill tone="gray">已存在 {it.existed}</Pill>
                  <span style={{ fontSize: 12, color: palette.mute }}>
                    {it.note}
                  </span>
                </div>
              ))}
              <div
                style={{
                  display: 'flex',
                  gap: 10,
                  alignItems: 'center',
                  padding: '10px 14px',
                  borderTop: `1px solid ${palette.hairline}`,
                }}
              >
                <span style={{ width: 72, fontWeight: 600 }}>商品主数据</span>
                {initResult.industryCode ? (
                  <>
                    <Pill tone="gray">{initResult.industryName}</Pill>
                    <span style={{ fontSize: 12, color: palette.mute }}>
                      品牌 {initResult.brandCount}、品类{' '}
                      {initResult.categoryCount}、系列 {initResult.seriesCount}
                      （平台共用，不复制）
                    </span>
                  </>
                ) : (
                  <span style={{ fontSize: 12, color: palette.mute }}>
                    租户还没有选择行业
                  </span>
                )}
              </div>
            </div>
            <div>
              <div style={{ fontWeight: 600, marginBottom: 6 }}>
                接下来请完成
              </div>
              <ol style={{ margin: 0, paddingLeft: 20, color: palette.sub }}>
                {initResult.todos.map((t) => (
                  <li key={t}>{t}</li>
                ))}
              </ol>
            </div>
          </Space>
        ) : (
          <Space orientation="vertical" size={14} style={{ width: '100%' }}>
            <span style={{ color: palette.sub }}>
              将为「{initTarget?.name}」写入以下基础数据（福唯模板）：
            </span>
            <div
              style={{
                padding: '6px 14px',
                borderRadius: 8,
                background: palette.inset,
                border: `1px solid ${palette.hairline}`,
              }}
            >
              {[
                [
                  '部门 13 个',
                  '总经办、共享中台（运营、供应链、综合、IT）、阿里国际站与中国制造网两个事业部（各含业务部、采购部），带用途说明',
                ],
                [
                  '岗位 18 个',
                  '总经理、事业部合伙人、业务员、采购员、运营、供应链、会计、出纳等，带职责与对应角色',
                ],
                [
                  '角色 9 个',
                  '总经理、财务、运营主管、运营专员、供应链主管、两个事业部合伙人（只看本事业部）、业务员、采购员，含菜单权限',
                ],
                ['汇率', '租户还没有的币种按平台当前汇率写入初始值'],
                [
                  '商品主数据',
                  `不复制；按租户行业「${industryLabel(initTarget?.industryCode)}」使用平台的品牌、品类、系列`,
                ],
              ].map(([title, desc]) => (
                <div
                  key={title}
                  style={{ display: 'flex', gap: 10, padding: '8px 0' }}
                >
                  <CircleCheck
                    size="1em"
                    style={{ color: palette.green, marginTop: 4 }}
                  />
                  <span style={{ width: 90, flex: 'none', fontWeight: 600 }}>
                    {title}
                  </span>
                  <span style={{ fontSize: 12, color: palette.sub }}>
                    {desc}
                  </span>
                </div>
              ))}
            </div>
            <div style={{ fontSize: 12, color: palette.mute }}>
              <Info size="1em" style={{ marginRight: 6 }} />
              可以重复执行，只补缺的：已有的部门、岗位、角色、汇率不改不删，角色的菜单权限不会被覆盖。
            </div>
            <div style={{ fontSize: 12, color: palette.orange }}>
              <TriangleAlert size="1em" style={{ marginRight: 6 }} />
              两个事业部的开始核算月份为本月（{dayjs().format('YYYY-MM')}
              ），导入历史数据后可在部门管理里修改。
            </div>
          </Space>
        )}
      </Modal>
    </>
  );
};

export default TenantListPage;
