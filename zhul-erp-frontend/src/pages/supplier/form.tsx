import { useAccess, useParams } from '@umijs/max';
import {
  Alert,
  App,
  Button,
  Cascader,
  DatePicker,
  Form,
  Input,
  InputNumber,
  Radio,
  Select,
  Skeleton,
} from 'antd';
import dayjs, { type Dayjs } from 'dayjs';
import { Lock } from 'lucide-react';
import React, { useEffect, useState } from 'react';
import { useConfirmDanger } from '@/components/ConfirmDanger';
import { FormSections, useFormMissing } from '@/components/FormSections';
import { PageHeader } from '@/components/ListLayout';
import { usePageTitle, useUnsavedGuard } from '@/components/PageTabs/hooks';
import { tabsActions } from '@/components/PageTabs/store';
import { UserName } from '@/components/UserName';
import { EmptyHint, ErrorHint } from '@/pages/product/components/EmptyHint';
import { termsTotal } from '@/pages/purchase/calc';
import { PaymentTermsEditor } from '@/pages/purchase/components';
import type { PaymentTerm } from '@/pages/purchase/service';
import { getUserOptions, type UserOption } from '@/services/zhul/users';
import { useAppTheme } from '@/theme/AppTheme';
import { formatDateTime } from '@/utils/format';
import {
  AccountListEditor,
  type AccountRow,
  toAccountPayload,
  toAccountRows,
} from './accounts';
import {
  AttachmentEditor,
  type AttachmentRow,
  toAttachmentPayload,
  toAttachmentRows,
} from './attachments';
import { LIST_PATH, SectionCard } from './components';
import {
  CREDIT_CODE_PATTERN,
  INDUSTRY_OPTIONS,
  SUPPLIER_TYPE_SELECT_OPTIONS,
} from './constants';
import {
  ProductScopeEditor,
  type ScopeRow,
  toScopePayload,
  toScopeRows,
} from './productScope';
import {
  loadRegions,
  type RegionNode,
  readBizError,
  type SupplierFormValues,
  type SupplierItem,
  supplierApi,
} from './service';

/** 表单内部值：日期、地区、注册资本的控件值与接口格式不同 */
type FormState = Omit<
  SupplierFormValues,
  | 'establishedDate'
  | 'region'
  | 'registeredCapital'
  | 'productScopes'
  | 'accounts'
  | 'attachments'
> & {
  productScopes?: ScopeRow[];
  accounts?: AccountRow[];
  attachments?: AttachmentRow[];
  establishedDate?: Dayjs | null;
  region?: string[];
  registeredCapital?: string | null;
};

const FIELD_LABELS: Record<string, string> = {
  name: '供应商名称',
  shortName: '供应商简称',
  supplierType: '供应商类型',
  status: '状态',
  creditCode: '统一社会信用代码',
  legalRepresentative: '法人代表',
  registeredCapital: '注册资本',
  establishedDate: '成立日期',
  contactName: '联系人',
  contactPhone: '联系电话',
  contactEmail: '联系邮箱',
  address: '详细地址',
  wechat: '微信',
  remark: '备注',
  paymentTerms: '默认付款条件',
  productScopes: '主营产品',
};

const toFormState = (s: SupplierItem): FormState => ({
  name: s.name,
  shortName: s.shortName,
  // 存量数据的"未设置"（0）不回填，让用户补选一个真实类型
  supplierType: s.supplierType || (undefined as unknown as number),
  purchaserId: s.purchaserId ?? undefined,
  industry: s.industry || undefined,
  status: s.status,
  creditCode: s.creditCode,
  legalRepresentative: s.legalRepresentative,
  registeredCapital:
    s.registeredCapital === null || s.registeredCapital === undefined
      ? null
      : Number(s.registeredCapital).toFixed(2),
  establishedDate: s.establishedDate ? dayjs(s.establishedDate) : null,
  contactName: s.contactName,
  contactPhone: s.contactPhone,
  contactEmail: s.contactEmail,
  wechat: s.wechat,
  region: s.region ? s.region.split('/') : undefined,
  address: s.address,
  remark: s.remark,
  volumeDivisor: s.volumeDivisor ?? 5000,
  paymentTerms: s.paymentTerms ?? [],
  productScopes: toScopeRows(s.productScopes),
  accounts: toAccountRows(s.accounts),
  attachments: toAttachmentRows(s.attachments),
});

/** 选填文本清空时传空串（后端据此清空），不传 undefined */
const text = (v?: string) => (v ?? '').trim();

const toPayload = (v: FormState): SupplierFormValues => ({
  name: text(v.name),
  shortName: text(v.shortName),
  supplierType: v.supplierType,
  purchaserId: v.purchaserId ?? null,
  industry: v.industry,
  status: v.status,
  creditCode: text(v.creditCode).toUpperCase(),
  legalRepresentative: text(v.legalRepresentative),
  registeredCapital: v.registeredCapital || null,
  establishedDate: v.establishedDate
    ? v.establishedDate.format('YYYY-MM-DD')
    : null,
  contactName: text(v.contactName),
  contactPhone: text(v.contactPhone),
  contactEmail: text(v.contactEmail),
  wechat: text(v.wechat),
  region: v.region?.length ? v.region.join('/') : '',
  address: text(v.address),
  remark: text(v.remark),
  volumeDivisor: v.volumeDivisor,
  paymentTerms: v.paymentTerms ?? [],
  productScopes: toScopePayload(v.productScopes),
  accounts: toAccountPayload(v.accounts),
  attachments: toAttachmentPayload(v.attachments),
});

/** 所属采购员：本公司能下采购单的人；已停用的原值保留并标出（openspec supplier-purchaser） */
const PurchaserSelect: React.FC<{
  record?: SupplierItem | null;
  value?: number;
  onChange?: (v?: number) => void;
}> = ({ record, value, onChange }) => {
  const [users, setUsers] = useState<UserOption[]>([]);
  useEffect(() => {
    getUserOptions({ status: 1, duty: 'PURCHASE' })
      .then(setUsers)
      .catch(() => setUsers([]));
  }, []);
  const options = users.map((u) => ({ value: u.id, label: u.name }));
  if (
    record?.purchaserId &&
    !options.some((o) => o.value === record.purchaserId)
  ) {
    options.push({
      value: record.purchaserId,
      label: `${record.purchaserName ?? '—'}${record.purchaserDisabled ? '（已停用）' : ''}`,
    });
  }
  return (
    <Select
      allowClear
      placeholder="未指定"
      value={value}
      onChange={(v) => onChange?.(v)}
      options={options}
      showSearch={{ optionFilterProp: 'label' }}
      aria-label="所属采购员"
    />
  );
};

const SupplierFormPage: React.FC = () => {
  const { id } = useParams<{ id?: string }>();
  const editing = !!id;
  const { message } = App.useApp();
  const confirmDanger = useConfirmDanger();
  const access = useAccess() as Record<string, boolean>;
  const { palette } = useAppTheme();
  const [form] = Form.useForm<FormState>();
  // 对公账户户名默认取供应商名称
  const supplierName = Form.useWatch('name', form);

  const [record, setRecord] = useState<SupplierItem | null>();
  const [loading, setLoading] = useState(editing);
  const [loadError, setLoadError] = useState<string>();
  const [saving, setSaving] = useState(false);
  const [regions, setRegions] = useState<RegionNode[]>([]);
  // 分区目录与缺项（UI-139 第 4 批，R44 方案 A）：编辑时一加载就列出必填缺项
  const fs = useFormMissing(form, FIELD_LABELS, editing);
  const [errorSummary, setErrorSummary] = useState<
    { name: string; text: string }[]
  >([]);

  const allowed = editing
    ? access['partner:supplier:edit']
    : access['partner:supplier:add'];

  useEffect(() => {
    loadRegions()
      .then(setRegions)
      .catch(() => undefined);
  }, []);

  const loadRecord = async () => {
    if (!id) return;
    setLoading(true);
    setLoadError(undefined);
    try {
      const data = await supplierApi.getForm(Number(id));
      setRecord(data);
      form.setFieldsValue(toFormState(data));
    } catch (e) {
      const err = readBizError(e);
      if (err.message.includes('不存在')) {
        setRecord(null);
      } else {
        setLoadError(err.message);
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (allowed) loadRecord();
  }, [id, allowed]);

  // 改过表单：关标签、刷新、点返回或离开浏览器页面前先确认（audit UI-057）；保存或确认离开后清掉
  const [touched, setTouched] = useState(false);
  useUnsavedGuard(touched);
  const leave = () => {
    setTouched(false);
    tabsActions.backOr(LIST_PATH);
  };

  const cancel = () => {
    if (!form.isFieldsTouched()) {
      leave();
      return;
    }
    confirmDanger({
      title: '有未保存的修改',
      content: '现在离开，填写的内容不会保存。',
      okText: '离开',
      cancelText: '继续编辑',
      onOk: leave,
    });
  };

  const submit = async (values: FormState) => {
    setErrorSummary([]);
    setSaving(true);
    try {
      const payload = toPayload(values);
      if (editing) {
        await supplierApi.update(Number(id), payload);
        message.success('编辑成功');
      } else {
        await supplierApi.create(payload);
        message.success('新增供应商成功');
      }
      leave();
    } catch (e) {
      const err = readBizError(e);
      if (err.errorCode === 'SUPPLIER_CREDIT_CODE_DUPLICATE') {
        form.setFields([{ name: 'creditCode', errors: [err.message] }]);
        form.scrollToField('creditCode', { focus: true });
      } else {
        message.error(err.message);
      }
    } finally {
      setSaving(false);
    }
  };

  const onFinishFailed = ({
    errorFields,
  }: {
    errorFields: { name: (string | number)[]; errors: string[] }[];
  }) => {
    fs.markFailed();
    const list = errorFields.map((f) => ({
      name: String(f.name[0]),
      text: `${FIELD_LABELS[String(f.name[0])] ?? f.name[0]}：${f.errors[0]}`,
    }));
    // 两个及以上错误时在页顶汇总，一个错误直接滚到字段处即可
    setErrorSummary(list.length >= 2 ? list : []);
    if (list.length) form.scrollToField(list[0].name, { focus: true });
  };

  const title = editing ? '编辑供应商' : '新增供应商';
  // 标签与返回条显示页面自己的标题（audit UI-059）；编辑时带上供应商名，几张编辑页同时打开分得清（UI-139）
  usePageTitle(
    editing && record ? `编辑供应商 · ${record.name}` : title,
    editing && record ? `编辑 ${record.name}` : undefined,
  );
  const grid: React.CSSProperties = {
    display: 'grid',
    gridTemplateColumns:
      'repeat(auto-fit, minmax(max(280px, calc(50% - 12px)), 1fr))',
    columnGap: 24,
  };
  const full: React.CSSProperties = { gridColumn: '1 / -1' };

  if (!allowed) {
    return (
      <>
        <PageHeader title={title} />
        <EmptyHint
          title="没有权限"
          description={`你的账号没有${editing ? '编辑' : '新增'}供应商的权限，请联系管理员开通。`}
          actionText="返回列表"
          onAction={leave}
        />
      </>
    );
  }

  let body: React.ReactNode;
  if (loading) {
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
  } else if (loadError) {
    body = <ErrorHint page message={loadError} onRetry={loadRecord} />;
  } else if (editing && record === null) {
    body = (
      <EmptyHint
        title="供应商不存在"
        description="该供应商可能已被删除。"
        actionText="返回列表"
        onAction={leave}
      />
    );
  }

  return (
    <div style={{ color: palette.ink }}>
      <PageHeader title={title} />

      {body ?? (
        <Form<FormState>
          form={form}
          layout="vertical"
          validateTrigger="onBlur"
          onValuesChange={() => setTouched(true)}
          initialValues={{
            status: 1,
            volumeDivisor: 5000,
            productScopes: [],
            accounts: [],
            attachments: [],
          }}
          onFinish={submit}
          onFinishFailed={onFinishFailed}
          onFieldsChange={fs.onFieldsChange}
          requiredMark
        >
          <FormSections
            {...fs.sections}
            callout={editing && errorSummary.length === 0}
          >
            {errorSummary.length > 0 && (
              <Alert
                type="error"
                showIcon
                role="alert"
                style={{ marginBottom: 20, borderRadius: 12 }}
                title={`有 ${errorSummary.length} 处需要修改`}
                description={
                  <ul style={{ margin: 0, paddingLeft: 18 }}>
                    {errorSummary.map((e) => (
                      <li key={e.name}>
                        <button
                          type="button"
                          className="zhul-link"
                          onClick={() =>
                            form.scrollToField(e.name, { focus: true })
                          }
                        >
                          {e.text}
                        </button>
                      </li>
                    ))}
                  </ul>
                }
              />
            )}

            <SectionCard title="基本信息">
              <div style={grid}>
                {/* 编码保存后由系统生成，新建时不显示（UI-139：原提示写「SUP + 5 位流水号」，和迁移来的 SUP1117A 这类编码对不上） */}
                {editing && (
                  <Form.Item label="供应商编码" extra="创建后不可修改">
                    <Input
                      value={record?.supplierCode}
                      readOnly
                      className="num"
                      suffix={
                        <Lock
                          size="1em"
                          aria-label="只读"
                          style={{ color: palette.mute }}
                        />
                      }
                    />
                  </Form.Item>
                )}
                <Form.Item
                  name="name"
                  label="供应商名称"
                  rules={[
                    {
                      required: true,
                      whitespace: true,
                      message: '请输入供应商名称',
                    },
                    { max: 100, message: '供应商名称不能超过100个字符' },
                  ]}
                >
                  <Input placeholder="请输入供应商全称" maxLength={100} />
                </Form.Item>
                <Form.Item
                  name="shortName"
                  label="供应商简称"
                  rules={[{ max: 50, message: '供应商简称不能超过50个字符' }]}
                >
                  <Input placeholder="请输入供应商简称" maxLength={50} />
                </Form.Item>
                <Form.Item
                  name="supplierType"
                  label="供应商类型"
                  rules={[{ required: true, message: '请选择供应商类型' }]}
                >
                  <Select
                    placeholder="请选择供应商类型"
                    options={SUPPLIER_TYPE_SELECT_OPTIONS}
                  />
                </Form.Item>
                <Form.Item name="purchaserId" label="所属采购员">
                  <PurchaserSelect record={record} />
                </Form.Item>
                <Form.Item name="industry" label="所属行业">
                  <Select
                    placeholder="请选择所属行业"
                    options={INDUSTRY_OPTIONS}
                    allowClear
                  />
                </Form.Item>
                {/* 新建默认启用，不显示状态；编辑时才能改（UI-139） */}
                <Form.Item
                  name="status"
                  label="状态"
                  hidden={!editing}
                  rules={[{ required: true, message: '请选择状态' }]}
                >
                  <Radio.Group
                    options={[
                      { value: 1, label: '启用' },
                      { value: 0, label: '禁用' },
                    ]}
                  />
                </Form.Item>
              </div>
            </SectionCard>

            <SectionCard title="工商信息">
              <div style={grid}>
                <Form.Item
                  name="creditCode"
                  label="统一社会信用代码"
                  normalize={(v?: string) => v?.toUpperCase()}
                  rules={[
                    {
                      pattern: CREDIT_CODE_PATTERN,
                      message: '请输入正确格式的统一社会信用代码（18位）',
                    },
                  ]}
                >
                  <Input
                    placeholder="请输入18位统一社会信用代码"
                    maxLength={18}
                  />
                </Form.Item>
                <Form.Item
                  name="legalRepresentative"
                  label="法人代表"
                  rules={[{ max: 50, message: '法人代表不能超过50个字符' }]}
                >
                  <Input placeholder="请输入法人代表姓名" maxLength={50} />
                </Form.Item>
                <Form.Item
                  name="registeredCapital"
                  label="注册资本（万元人民币）"
                >
                  <InputNumber<string>
                    stringMode
                    min="0"
                    precision={2}
                    placeholder="请输入注册资本"
                    style={{ width: '100%' }}
                  />
                </Form.Item>
                <Form.Item name="establishedDate" label="成立日期">
                  <DatePicker
                    placeholder="请选择成立日期"
                    style={{ width: '100%' }}
                    disabledDate={(d) => d.isAfter(dayjs(), 'day')}
                  />
                </Form.Item>
              </div>
            </SectionCard>

            <SectionCard title="联系信息">
              <div style={grid}>
                <Form.Item
                  name="contactName"
                  label="联系人"
                  rules={[{ max: 50, message: '联系人不能超过50个字符' }]}
                >
                  <Input placeholder="请输入联系人姓名" maxLength={50} />
                </Form.Item>
                <Form.Item
                  name="contactPhone"
                  label="联系电话"
                  rules={[{ max: 20, message: '联系电话不能超过20个字符' }]}
                >
                  <Input placeholder="请输入联系电话" maxLength={20} />
                </Form.Item>
                <Form.Item
                  name="contactEmail"
                  label="联系邮箱"
                  rules={[
                    { type: 'email', message: '请输入正确的邮箱格式' },
                    { max: 100, message: '联系邮箱不能超过100个字符' },
                  ]}
                >
                  <Input placeholder="请输入联系邮箱" maxLength={100} />
                </Form.Item>
                <Form.Item
                  name="wechat"
                  label="微信"
                  extra="微信号或绑定的手机号"
                  rules={[{ max: 64, message: '微信不能超过64个字符' }]}
                >
                  <Input placeholder="请输入微信" maxLength={64} />
                </Form.Item>
                <Form.Item name="region" label="所在地区">
                  <Cascader<RegionNode>
                    placeholder="请选择所在地区"
                    options={regions}
                    fieldNames={{
                      label: 'name',
                      value: 'name',
                      children: 'children',
                    }}
                    showSearch
                    allowClear
                  />
                </Form.Item>
                <Form.Item
                  name="address"
                  label="详细地址"
                  style={full}
                  rules={[{ max: 200, message: '详细地址不能超过200个字符' }]}
                >
                  <Input placeholder="请输入详细地址" maxLength={200} />
                </Form.Item>
              </div>
            </SectionCard>

            <SectionCard title="结算信息">
              <Form.Item name="accounts" noStyle>
                <AccountListEditor supplierName={supplierName ?? ''} />
              </Form.Item>
              <Form.Item
                name="paymentTerms"
                label="默认付款条件"
                style={{ marginTop: 20, marginBottom: 0 }}
                extra="选填；新建采购订单时带出，修改不影响已有采购订单"
                rules={[
                  {
                    validator: (_, v?: PaymentTerm[]) =>
                      !v || v.length < 2 || termsTotal(v) === 100
                        ? Promise.resolve()
                        : Promise.reject(new Error('各期比例合计须为 100%')),
                  },
                ]}
              >
                <PaymentTermsEditor emptyText="" />
              </Form.Item>
              <div style={{ ...grid, marginTop: 20 }}>
                <Form.Item
                  name="remark"
                  label="备注"
                  style={full}
                  rules={[{ max: 500, message: '备注不能超过500个字符' }]}
                >
                  <Input.TextArea
                    placeholder="请输入备注信息"
                    rows={3}
                    maxLength={500}
                    showCount
                  />
                </Form.Item>
              </div>
            </SectionCard>

            <SectionCard title="主营产品">
              <ProductScopeEditor />
            </SectionCard>

            <SectionCard title="附件">
              <Form.Item name="attachments" noStyle>
                <AttachmentEditor
                  supplierId={editing ? Number(id) : undefined}
                />
              </Form.Item>
            </SectionCard>

            {editing && record && (
              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))',
                  gap: 12,
                  padding: '0 24px',
                  fontSize: 13,
                  color: palette.mute,
                }}
              >
                <span>
                  创建人{' '}
                  <span style={{ color: palette.ink }}>
                    <UserName value={record.createBy} />
                  </span>
                </span>
                <span>
                  创建时间{' '}
                  <span className="num" style={{ color: palette.ink }}>
                    {formatDateTime(record.createTime)}
                  </span>
                </span>
                <span>
                  更新人{' '}
                  <span style={{ color: palette.ink }}>
                    <UserName value={record.updateBy} />
                  </span>
                </span>
                <span>
                  更新时间{' '}
                  <span className="num" style={{ color: palette.ink }}>
                    {formatDateTime(record.updateTime)}
                  </span>
                </span>
              </div>
            )}
          </FormSections>

          <div
            style={{
              position: 'sticky',
              bottom: 0,
              zIndex: 10,
              display: 'flex',
              justifyContent: 'flex-end',
              gap: 12,
              marginTop: 20,
              padding: '14px 24px',
              borderRadius: 16,
              background: palette.sidebar,
              border: `1px solid ${palette.hairline}`,
            }}
          >
            <Button onClick={cancel}>取消</Button>
            <Button type="primary" htmlType="submit" loading={saving}>
              保存
            </Button>
          </div>
        </Form>
      )}
    </div>
  );
};

export default SupplierFormPage;
