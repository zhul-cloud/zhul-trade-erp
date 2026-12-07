import {
  App,
  Button,
  Checkbox,
  Drawer,
  Form,
  Input,
  Modal,
  Segmented,
  Select,
  Switch,
} from 'antd';
import { Copy, FileText, MapPin, User } from 'lucide-react';
import React, { useEffect, useState } from 'react';
import { useDirtyClose } from '@/components/ConfirmDanger';
import { useFormSection } from '@/components/FormSections';
import { HelpTip } from '@/components/ListLayout';
import { Pill } from '@/components/Pill';
import { useCountries } from '@/pages/product/components/useCountries';
import { useAppTheme } from '@/theme/AppTheme';
import { attrTone } from '@/theme/palette';
import { useBusinessUnits } from '@/utils/businessUnit';
import {
  CJK_PATTERN,
  ENGLISH_ONLY_MESSAGE,
  labelOf,
  PARTY_TYPES,
  PHONE_PATTERN,
  ROLE_OPTIONS,
} from './constants';
import {
  type AssignableOwners,
  type CustomerParty,
  customerApi,
  readBizError,
} from './service';

export const LIST_PATH = '/customer/list';

/** 状态标签统一用公共组件（规范「状态标签」） */
export { Pill };

/** 客户角色；0 为询盘快速创建尚未补全的客户。属性色按 ROLE_OPTIONS 顺序取，同列不重复，未设置灰（D75） */
export const RolePill: React.FC<{ value?: number }> = ({ value }) => {
  const i = ROLE_OPTIONS.findIndex((o) => o.value === value);
  return (
    <Pill tone={i < 0 ? 'gray' : attrTone(i)}>
      {labelOf(ROLE_OPTIONS, value) ?? '未设置'}
    </Pill>
  );
};

export const StatusPill: React.FC<{ status?: number }> = ({ status }) => (
  <Pill tone={status === 1 ? 'green' : 'gray'}>
    {status === 1 ? '启用' : '禁用'}
  </Pill>
);

/**
 * 分组卡片：标题（右侧可放操作），下方是内容；标题照详情页 Section（16/600），说明放进帮助图标。
 * icon 保留参数以免改动调用处，ui-redesign 起不再显示（卡片标题不带图标）
 */
export const SectionCard: React.FC<{
  icon?: React.ReactNode;
  title: string;
  extra?: React.ReactNode;
  description?: string;
  children: React.ReactNode;
}> = ({ title, extra, description, children }) => {
  const { palette } = useAppTheme();
  const id = `customer-section-${title}`;
  // 在编辑页的 FormSections 里时登记为一个分区（详情页复用这张卡时不登记）
  const anchor = useFormSection<HTMLElement>(title);
  return (
    <section
      ref={anchor.ref}
      {...anchor.props}
      className="zhul-card"
      aria-labelledby={id}
      style={{
        padding: '20px 24px',
        marginBottom: 20,
      }}
    >
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          gap: 12,
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <h2
            id={id}
            style={{
              margin: 0,
              fontSize: 16,
              fontWeight: 600,
              color: palette.ink,
            }}
          >
            {title}
          </h2>
          {description && <HelpTip title={description} heading={title} />}
          {anchor.badge}
        </div>
        {extra}
      </div>
      <div style={{ marginTop: 16 }}>{children}</div>
    </section>
  );
};

/** 单证主体卡片 */
export const PartyCard: React.FC<{
  party: CustomerParty;
  countryLabel: (nameEn?: string) => string;
  onEdit?: () => void;
  onDelete?: () => void;
  onSetDefault?: () => void;
}> = ({ party, countryLabel, onEdit, onDelete, onSetDefault }) => {
  const { palette } = useAppTheme();
  const address = [
    party.address,
    party.postcode,
    party.city,
    party.state,
    countryLabel(party.country),
  ]
    .filter(Boolean)
    .join(', ');
  const contact = [party.contactName, party.phone, party.email]
    .filter(Boolean)
    .join(' · ');
  const extra = [
    party.taxId && `税号 ${party.taxId}`,
    party.destinationPort && `目的港 ${party.destinationPort}`,
  ]
    .filter(Boolean)
    .join(' · ');
  const line = (icon: React.ReactNode, text: string) => (
    <div
      style={{
        display: 'flex',
        gap: 8,
        fontSize: 12,
        color: palette.sub,
        lineHeight: 1.5,
      }}
    >
      <span style={{ color: palette.mute }}>{icon}</span>
      <span style={{ wordBreak: 'break-word' }}>{text}</span>
    </div>
  );
  return (
    <div
      style={{
        flex: '1 1 320px',
        minWidth: 0,
        display: 'flex',
        flexDirection: 'column',
        gap: 8,
        padding: 16,
        borderRadius: 12,
        background: palette.inset,
        border: `1px solid ${party.defaultParty ? palette.primaryLine : palette.hairline}`,
      }}
    >
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          gap: 8,
          alignItems: 'center',
        }}
      >
        <div
          style={{ display: 'flex', gap: 8, alignItems: 'center', minWidth: 0 }}
        >
          <span
            style={{
              fontWeight: 600,
              color: palette.ink,
              wordBreak: 'break-word',
            }}
          >
            {party.companyName}
          </span>
          {party.defaultParty && <Pill tone="gray">默认</Pill>}
        </div>
        <div style={{ display: 'flex', gap: 12, fontSize: 12, flexShrink: 0 }}>
          {onSetDefault && !party.defaultParty && (
            <button type="button" className="zhul-link" onClick={onSetDefault}>
              设为默认
            </button>
          )}
          {onEdit && (
            <button type="button" className="zhul-link" onClick={onEdit}>
              编辑
            </button>
          )}
          {onDelete && (
            <button
              type="button"
              className="zhul-link"
              style={{ color: palette.redInk }}
              onClick={onDelete}
            >
              删除
            </button>
          )}
        </div>
      </div>
      {line(<MapPin size="1em" />, address)}
      {contact && line(<User size="1em" />, contact)}
      {extra && line(<FileText size="1em" />, extra)}
    </div>
  );
};

/** 按类型分组展示单证主体；可编辑时由调用方传入操作回调 */
export const PartyGroups: React.FC<{
  parties: CustomerParty[];
  countryLabel: (nameEn?: string) => string;
  onEdit?: (index: number) => void;
  onDelete?: (index: number) => void;
  onSetDefault?: (index: number) => void;
}> = ({ parties, countryLabel, onEdit, onDelete, onSetDefault }) => {
  const { palette } = useAppTheme();
  const empty: Record<number, string> = {
    1: '未设置。报价单、PI 的收货人与买方相同。',
    2: '未设置。单据上的通知方打印 SAME AS CONSIGNEE。',
    3: '未设置。PI、CI 的买方取客户英文名称 + 注册地址 + 税号。买方与付款方不同时再添加。',
  };
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
      {PARTY_TYPES.map((t) => {
        const items = parties
          .map((p, i) => ({ p, i }))
          .filter(({ p }) => p.partyType === t.value);
        return (
          <div
            key={t.value}
            style={{ display: 'flex', flexDirection: 'column', gap: 10 }}
          >
            <div style={{ display: 'flex', gap: 10, alignItems: 'baseline' }}>
              <span
                style={{ fontSize: 14, fontWeight: 600, color: palette.sub }}
              >
                {t.label}
              </span>
              <span style={{ fontSize: 12, color: palette.mute }}>{t.en}</span>
            </div>
            {items.length ? (
              <div style={{ display: 'flex', gap: 16, flexWrap: 'wrap' }}>
                {items.map(({ p, i }) => (
                  <PartyCard
                    key={p.id ?? `new-${i}`}
                    party={p}
                    countryLabel={countryLabel}
                    onEdit={onEdit && (() => onEdit(i))}
                    onDelete={onDelete && (() => onDelete(i))}
                    onSetDefault={onSetDefault && (() => onSetDefault(i))}
                  />
                ))}
              </div>
            ) : (
              <div
                style={{
                  padding: '12px 16px',
                  borderRadius: 12,
                  background: palette.inset,
                  fontSize: 12,
                  color: palette.mute,
                }}
              >
                {empty[t.value]}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
};

const englishOnly = {
  validator: (_: unknown, v?: string) =>
    v && CJK_PATTERN.test(v)
      ? Promise.reject(new Error(ENGLISH_ONLY_MESSAGE))
      : Promise.resolve(),
};

/** 单证主体编辑抽屉 */
export const PartyDrawer: React.FC<{
  open: boolean;
  initial?: CustomerParty;
  /** 当前客户表单里的注册信息，用于「从注册信息复制」 */
  registration: () => Partial<CustomerParty>;
  /** 客户默认交易条件里的目的港（C、D 组为术语地点），收货人目的港为空时用它 */
  defaultPort?: string;
  /** 打开时直接填入注册信息（新增抽屉的「从注册信息复制」入口） */
  copyOnOpen?: boolean;
  onCopied?: () => void;
  onClose: () => void;
  onSave: (party: CustomerParty) => void;
}> = ({
  open,
  initial,
  registration,
  defaultPort,
  copyOnOpen,
  onCopied,
  onClose,
  onSave,
}) => {
  const { palette } = useAppTheme();
  const [form] = Form.useForm<CustomerParty>();
  const { options: countryOptions } = useCountries();
  const partyType = Form.useWatch('partyType', form);

  useEffect(() => {
    if (open) {
      form.resetFields();
      form.setFieldsValue(initial ?? { partyType: 1, defaultParty: false });
      if (copyOnOpen) {
        form.setFieldsValue(registration());
        onCopied?.();
      }
    }
    // 只在打开抽屉（或切换编辑对象）时初始化；registration / onCopied 每次渲染都是新函数，不能放进依赖
  }, [open, initial, form]);

  const submit = async () => {
    const v = await form.validateFields();
    onSave({
      ...initial,
      ...v,
      destinationPort: v.partyType === 1 ? v.destinationPort : '',
    });
  };

  const typeLabel = PARTY_TYPES.find((t) => t.value === partyType)?.label ?? '';
  // 抽屉里填过内容再关闭先确认（UI-139 第 6 批 N3）
  const requestClose = useDirtyClose({
    open,
    onClose,
    form,
    what: '收货与单证信息',
  });
  const row: React.CSSProperties = {
    display: 'grid',
    gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))',
    columnGap: 16,
  };
  return (
    <Drawer
      mask={{ closable: false }}
      open={open}
      onClose={requestClose}
      size={560}
      destroyOnHidden
      title={initial ? '编辑收货与单证信息' : '新增收货与单证信息'}
      footer={
        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 12 }}>
          <Button onClick={requestClose}>取消</Button>
          {/* 只加进页面里的列表，随页面底部「保存」一起写库，所以按动作写「添加 / 完成」（UI-139 第 6 批 N3） */}
          <Button type="primary" onClick={submit}>
            {initial ? '完成' : '添加'}
          </Button>
        </div>
      }
    >
      <Form form={form} name="party" layout="vertical" validateTrigger="onBlur">
        <Form.Item name="partyType" label="类型" rules={[{ required: true }]}>
          <Segmented
            aria-label="类型"
            block
            options={PARTY_TYPES.map((t) => ({
              value: t.value,
              label: t.label,
            }))}
          />
        </Form.Item>
        <Button
          type="link"
          icon={<Copy size="1em" />}
          style={{ padding: 0, marginBottom: 16 }}
          onClick={() => form.setFieldsValue(registration())}
        >
          从注册信息复制
        </Button>
        <span style={{ fontSize: 12, color: palette.mute, marginLeft: 8 }}>
          填入客户英文名称、注册地址、税号和主联系人
        </span>
        <Form.Item
          name="companyName"
          label="公司名称（英文）"
          rules={[
            { required: true, whitespace: true, message: '请填写公司名称' },
            { max: 200 },
            englishOnly,
          ]}
        >
          <Input placeholder="Company name" maxLength={200} />
        </Form.Item>
        <div style={row}>
          <Form.Item
            name="country"
            label="国家/地区"
            rules={[{ required: true, message: '请选择国家/地区' }]}
          >
            <Select
              showSearch={{ optionFilterProp: 'label' }}
              options={countryOptions}
              placeholder="请选择"
            />
          </Form.Item>
          <Form.Item name="state" label="州/省" rules={[{ max: 100 }]}>
            <Input placeholder="State / Province" maxLength={100} />
          </Form.Item>
        </div>
        <div style={row}>
          <Form.Item name="city" label="城市" rules={[{ max: 100 }]}>
            <Input placeholder="City" maxLength={100} />
          </Form.Item>
          <Form.Item name="postcode" label="邮编" rules={[{ max: 20 }]}>
            <Input placeholder="Postcode" maxLength={20} />
          </Form.Item>
        </div>
        <Form.Item
          name="address"
          label="详细地址（英文）"
          rules={[
            { required: true, whitespace: true, message: '请填写详细地址' },
            { max: 300 },
            englishOnly,
          ]}
        >
          <Input.TextArea
            rows={2}
            placeholder="Street, building, floor"
            maxLength={300}
          />
        </Form.Item>
        <div style={row}>
          <Form.Item name="contactName" label="联系人" rules={[{ max: 100 }]}>
            <Input maxLength={100} />
          </Form.Item>
          <Form.Item
            name="phone"
            label="电话"
            rules={[
              {
                pattern: PHONE_PATTERN,
                message: '只能包含 + 数字 空格 - 括号，最多30位',
              },
            ]}
          >
            <Input placeholder="+49 40 9876 5432" maxLength={30} />
          </Form.Item>
        </div>
        <div style={row}>
          <Form.Item
            name="email"
            label="邮箱"
            rules={[
              { type: 'email', message: '请输入正确的邮箱格式' },
              { max: 100 },
            ]}
          >
            <Input maxLength={100} />
          </Form.Item>
          <Form.Item
            name="taxId"
            label="税号"
            extra="进口国清关需要时填写"
            rules={[{ max: 50 }]}
          >
            <Input maxLength={50} />
          </Form.Item>
        </div>
        {partyType === 1 && (
          <Form.Item
            name="destinationPort"
            label="目的港"
            extra={
              defaultPort
                ? `为空时用默认交易条件的目的港 ${defaultPort}`
                : '为空时用默认交易条件的目的港（还没填）'
            }
            rules={[{ max: 100 }]}
          >
            <Input
              placeholder={defaultPort ? `默认 ${defaultPort}` : '如 Hamburg'}
              maxLength={100}
            />
          </Form.Item>
        )}
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: 12,
            marginBottom: 24,
          }}
        >
          <div>
            <div style={{ color: palette.ink }}>设为默认{typeLabel}</div>
            <div style={{ fontSize: 12, color: palette.mute }}>
              同类型只能有一条默认，设为默认后原默认记录自动取消
            </div>
          </div>
          <Form.Item name="defaultParty" valuePropName="checked" noStyle>
            <Switch aria-label={`设为默认${typeLabel}`} />
          </Form.Item>
        </div>
        <Form.Item name="remark" label="备注" rules={[{ max: 200 }]}>
          <Input maxLength={200} placeholder="最多 200 字符" />
        </Form.Item>
      </Form>
    </Drawer>
  );
};

/** 转移负责人弹窗（单条 / 批量） */
export const TransferModal: React.FC<{
  open: boolean;
  customers: { id: number; name: string; ownerName?: string }[];
  onClose: () => void;
  onDone: () => void;
}> = ({ open, customers, onClose, onDone }) => {
  const { message } = App.useApp();
  const { palette } = useAppTheme();
  const [form] = Form.useForm<{
    ownerId: number;
    reason?: string;
    moveBusinessUnit?: boolean;
  }>();
  const [bu] = useBusinessUnits();
  const [owners, setOwners] = useState<AssignableOwners['owners']>([]);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    form.resetFields();
    customerApi
      .assignableOwners()
      .then((r) => setOwners(r.owners))
      .catch(() => setOwners([]));
  }, [open, form]);

  const submit = async () => {
    const v = await form.validateFields();
    setSaving(true);
    try {
      await customerApi.transfer(
        customers.map((c) => c.id),
        v.ownerId,
        v.reason,
        bu.enabled ? !!v.moveBusinessUnit : undefined,
      );
      message.success(
        `已转移给${owners.find((o) => o.id === v.ownerId)?.name ?? '新负责人'}`,
      );
      onDone();
    } catch (e) {
      message.error(readBizError(e).message);
    } finally {
      setSaving(false);
    }
  };

  const batch = customers.length > 1;
  const currentOwners = Array.from(
    new Set(customers.map((c) => c.ownerName || '未分配')),
  ).join('、');
  const kv = (label: string, value: string) => (
    <div style={{ marginBottom: 16 }}>
      <div style={{ fontSize: 13, color: palette.mute, marginBottom: 6 }}>
        {label}
      </div>
      <div
        style={{ fontWeight: 600, color: palette.ink, wordBreak: 'break-word' }}
      >
        {value}
      </div>
    </div>
  );
  return (
    <Modal
      open={open}
      title={batch ? `批量转移 ${customers.length} 个客户` : '转移客户'}
      onCancel={onClose}
      onOk={submit}
      okText="转移"
      cancelText="取消"
      confirmLoading={saving}
      destroyOnHidden
      width={480}
    >
      {kv(batch ? '已选客户' : '客户', customers.map((c) => c.name).join('、'))}
      {kv('当前负责人', currentOwners)}
      <Form form={form} layout="vertical">
        <Form.Item
          name="ownerId"
          label="新负责人"
          extra="只列出你数据范围内的在职业务员"
          rules={[{ required: true, message: '请选择新负责人' }]}
        >
          <Select
            showSearch={{ optionFilterProp: 'label' }}
            placeholder="请选择业务员"
            options={owners.map((o) => ({
              value: o.id,
              label: o.deptName ? `${o.name} · ${o.deptName}` : o.name,
            }))}
          />
        </Form.Item>
        {bu.enabled && (
          <Form.Item
            name="moveBusinessUnit"
            valuePropName="checked"
            extra="不勾选时客户仍归原事业部；勾选后只影响之后新建的询盘、报价、订单，已有单据的归属不变"
          >
            <Checkbox>同时转到新负责人所在的事业部</Checkbox>
          </Form.Item>
        )}
        <Form.Item name="reason" label="转移原因" rules={[{ max: 200 }]}>
          <Input.TextArea
            rows={3}
            maxLength={200}
            placeholder="选填，如：业务员岗位调整"
          />
        </Form.Item>
      </Form>
    </Modal>
  );
};
