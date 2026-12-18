import { App, Form, Input, Modal, Segmented, Select } from 'antd';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import FieldLabel from '@/components/FieldLabel';
import { readBizError } from '@/pages/crm/opportunity/service';
import { searchCustomers } from '@/services/zhul/masterdata';
import { getUserOptions } from '@/services/zhul/users';
import { useAppTheme } from '@/theme/AppTheme';
import { DICT_SOURCE_CHANNEL, useDictOptions } from '@/utils/dict';
import { useLatestRequest } from '@/utils/liveRequests';
import {
  MATCH_BY_ADDRESS,
  MATCH_BY_DOMAIN,
  RULE_ACTIONS,
  RULE_BLOCK,
  RULE_FIXED_SOURCE,
  RULE_PLATFORM,
} from './constants';
import {
  mailboxApi,
  type ReceiveRule,
  type ReceiveRules,
  type RuleForm,
} from './service';

/** 打开弹窗：改已有规则，或带着初始值新加（从线索加时锁定动作） */
export interface RuleTarget {
  rule?: ReceiveRule;
  initial?: Partial<RuleForm> & { customerName?: string; ownerName?: string };
  /** 从线索加：标题下写「来自线索 …」，动作固定；domain 为空表示发件域名不能整个加（公共邮箱、平台域名） */
  fromLead?: { id: number; subject: string; domain?: string | null };
}

const EMAIL = /^[^\s@,;]+@[a-z0-9-]+(\.[a-z0-9-]+)+$/i;
const DOMAIN = /^[a-z0-9-]+(\.[a-z0-9-]+)+$/i;

type Option = { value: number; label: string };

/** 添加或修改一条收件规则（原型 R3、R4）；保存后只影响之后到达的邮件 */
const RuleModal: React.FC<{
  target: RuleTarget | null;
  platforms: ReceiveRules['platforms'];
  onClose: () => void;
  onSaved: (id: number) => void;
}> = ({ target, platforms, onClose, onSaved }) => {
  const { message } = App.useApp();
  const { palette } = useAppTheme();
  const [form] = Form.useForm<RuleForm>();
  const { options: channels } = useDictOptions(DICT_SOURCE_CHANNEL);
  const [customers, setCustomers] = useState<Option[]>([]);
  const [owners, setOwners] = useState<Option[]>([]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  // 弹窗每次打开都重建表单（destroyOnHidden），初始值随目标给出
  const initialValues = useMemo<Partial<RuleForm>>(() => {
    const r = target?.rule;
    const init = target?.initial ?? {};
    return {
      matchType: r?.matchType ?? init.matchType ?? MATCH_BY_ADDRESS,
      matchValue: r?.matchValue ?? init.matchValue ?? '',
      action: r?.action ?? init.action ?? RULE_FIXED_SOURCE,
      platformChannel:
        r?.platformChannel || init.platformChannel || platforms[0]?.channel,
      customerId: (r ? r.customerId : init.customerId) || undefined,
      ownerId: (r ? r.ownerId : init.ownerId) || undefined,
      // 0 是「不预设」：显示成占位文字，和客户、负责人一致（原型 R4）
      channel: (r?.channel ?? init.channel) || undefined,
      remark: r?.remark ?? init.remark ?? '',
    };
  }, [target, platforms]);

  // 表单刚挂上的那一次渲染 useWatch 还没有值，先用初始值
  const matchType = Form.useWatch('matchType', form) ?? initialValues.matchType;
  const action = Form.useWatch('action', form) ?? initialValues.action;
  const customerId =
    Form.useWatch('customerId', form) ?? initialValues.customerId;

  useEffect(() => {
    if (!target) return;
    const r = target.rule;
    const init = target.initial ?? {};
    setError('');
    const name = r ? r.customerName : init.customerName;
    const id = r ? r.customerId : init.customerId;
    setCustomers(id && name ? [{ value: id, label: name }] : []);
    getUserOptions({ status: 1, duty: 'SALES' })
      .then((list) => {
        const opts = list.map((u) => ({ value: u.id, label: u.name }));
        const owner = r ? r.ownerId : init.ownerId;
        const ownerName = r ? r.ownerName : init.ownerName;
        // 已停用的预设负责人也要显示出来，提示换人
        if (owner && ownerName && !opts.some((o) => o.value === owner))
          opts.unshift({ value: owner, label: `${ownerName}（已停用）` });
        setOwners(opts);
      })
      .catch(() => {
        // 取不到名单时至少把预设的负责人按名字显示，不显示成编号
        const owner = r ? r.ownerId : init.ownerId;
        const ownerName = r ? r.ownerName : init.ownerName;
        setOwners(
          owner && ownerName ? [{ value: owner, label: ownerName }] : [],
        );
      });
  }, [target]);

  // 输入停 300 毫秒再查；只认最后一次查询的结果，先发后到的不覆盖
  const latest = useLatestRequest();
  const timer = useRef<number>(undefined);
  useEffect(() => () => window.clearTimeout(timer.current), []);
  const search = (keyword: string) => {
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => {
      const current = latest();
      searchCustomers(keyword || undefined)
        .then((list) => {
          if (!current()) return;
          setCustomers(
            list.slice(0, 20).map((c) => ({
              value: c.id,
              label: c.displayName || c.name,
            })),
          );
        })
        .catch(() => current() && setCustomers([]));
    }, 300);
  };

  const save = async () => {
    // 含没显示出来的字段（如刚切换动作时的预设），按动作取需要的
    const v = form.getFieldsValue(true) as RuleForm;
    setSaving(true);
    setError('');
    const data: RuleForm = {
      matchType: v.matchType,
      matchValue: v.matchValue.trim().toLowerCase().replace(/^@/, ''),
      action: v.action,
      platformChannel: v.action === RULE_PLATFORM ? v.platformChannel : 0,
      customerId:
        v.action === RULE_FIXED_SOURCE ? (v.customerId ?? 0) : undefined,
      ownerId: v.action === RULE_FIXED_SOURCE ? (v.ownerId ?? 0) : undefined,
      channel: v.action === RULE_FIXED_SOURCE ? (v.channel ?? 0) : undefined,
      remark: v.remark?.trim() ?? '',
      sourceLeadId: target?.fromLead?.id,
    };
    try {
      let id = target?.rule?.id;
      if (id) await mailboxApi.updateRule(id, data);
      else id = (await mailboxApi.createRule(data)).id;
      message.success('已保存，之后到达的邮件按这条规则收');
      onSaved(id);
    } catch (e) {
      setError(readBizError(e).message);
    } finally {
      setSaving(false);
    }
  };

  const fromLead = target?.fromLead;
  const title = target?.rule
    ? '修改收件规则'
    : !fromLead
      ? '添加收件规则'
      : target?.initial?.action === RULE_BLOCK
        ? '以后不收这个发件人'
        : '设为固定询盘来源';
  const inset: React.CSSProperties = {
    padding: '12px 16px 4px',
    borderRadius: 10,
    background: palette.inset,
    marginBottom: 16,
  };

  return (
    <Modal
      open={!!target}
      title={
        <>
          {title}
          {fromLead && (
            <div
              style={{
                marginTop: 4,
                fontSize: 13,
                fontWeight: 400,
                color: palette.sub,
              }}
            >
              来自线索 {fromLead.subject || '（没有标题）'}
              {(target?.initial?.customerId ||
                target?.initial?.ownerId ||
                target?.initial?.channel) &&
                '；已按识别结果填好'}
            </div>
          )}
        </>
      }
      width={600}
      okText="保存"
      confirmLoading={saving}
      onOk={() => form.submit()}
      onCancel={onClose}
      destroyOnHidden
      footer={(buttons) => (
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <span
            role="status"
            style={{
              flex: 1,
              minWidth: 0,
              textAlign: 'left',
              fontSize: 13,
              color: error ? palette.redInk : palette.mute,
              overflowWrap: 'anywhere',
            }}
          >
            {error || '只影响之后到达的邮件'}
          </span>
          {buttons}
        </div>
      )}
    >
      <Form
        form={form}
        initialValues={initialValues}
        layout="vertical"
        requiredMark
        onFinish={save}
        onValuesChange={() => setError('')}
      >
        <FieldLabel required>发件人</FieldLabel>
        <div style={{ display: 'flex', gap: 12, alignItems: 'flex-start' }}>
          <Form.Item name="matchType" noStyle>
            <Segmented
              aria-label="按地址还是按域名"
              options={[
                { value: MATCH_BY_ADDRESS, label: '按地址' },
                {
                  value: MATCH_BY_DOMAIN,
                  label: '按域名',
                  // 从线索加时，公共邮箱、平台域名不能整个加（后端同样拒绝）
                  disabled: !!fromLead && !target?.rule && !fromLead.domain,
                },
              ]}
            />
          </Form.Item>
          <Form.Item
            name="matchValue"
            style={{ flex: 1, minWidth: 0 }}
            dependencies={['matchType']}
            rules={[
              { required: true, message: '请填写发件人' },
              ({ getFieldValue }) => ({
                validator: async (_, v?: string) => {
                  const s = (v ?? '').trim().replace(/^@/, '');
                  if (!s) return;
                  if (getFieldValue('matchType') === MATCH_BY_DOMAIN) {
                    if (!DOMAIN.test(s))
                      throw new Error(`${s} 不是正确的域名，如 example.com`);
                  } else if (!EMAIL.test(s))
                    throw new Error(`${s} 不是正确的邮箱地址`);
                },
              }),
            ]}
          >
            <Input
              aria-label="发件人"
              maxLength={200}
              placeholder={
                matchType === MATCH_BY_DOMAIN
                  ? 'example.com，含子域名'
                  : 'name@example.com'
              }
            />
          </Form.Item>
        </div>
        <Form.Item
          name="action"
          label="动作"
          required
          hidden={!!fromLead && !target?.rule}
          extra={action ? RULE_ACTIONS[action]?.note : undefined}
        >
          <Segmented
            aria-label="动作"
            // 从线索改规则时拿不到平台列表（要「收信设置」权限），不能改成平台通知
            options={Object.entries(RULE_ACTIONS)
              .filter(
                ([v]) => platforms.length > 0 || Number(v) !== RULE_PLATFORM,
              )
              .map(([value, a]) => ({ value: Number(value), label: a.label }))}
          />
        </Form.Item>
        {action === RULE_PLATFORM && (
          <Form.Item
            name="platformChannel"
            label="平台"
            required
            extra="地址须属于这个平台的域名"
          >
            <Select
              aria-label="平台"
              options={platforms.map((p) => ({
                value: p.channel,
                label: `${p.name} · ${p.domain}`,
              }))}
            />
          </Form.Item>
        )}
        {action === RULE_FIXED_SOURCE && (
          <div style={inset}>
            <div style={{ marginBottom: 8 }}>
              <b style={{ color: palette.ink }}>预设</b>
              <span
                style={{ marginLeft: 8, fontSize: 12, color: palette.mute }}
              >
                不选的项照常识别
              </span>
            </div>
            <Form.Item name="customerId" label="客户">
              <Select
                allowClear
                showSearch={{ filterOption: false, onSearch: search }}
                onFocus={() => customers.length > 1 || search('')}
                placeholder="不预设，按发件人匹配"
                aria-label="客户"
                options={customers}
              />
            </Form.Item>
            <div style={{ display: 'flex', gap: 12 }}>
              <Form.Item
                name="ownerId"
                label="负责人"
                style={{ flex: 1, minWidth: 0 }}
              >
                <Select
                  allowClear
                  showSearch={{ optionFilterProp: 'label' }}
                  placeholder={customerId ? '不预设，按客户负责人' : '不预设'}
                  aria-label="负责人"
                  options={owners}
                />
              </Form.Item>
              <Form.Item
                name="channel"
                label="渠道"
                style={{ flex: 1, minWidth: 0 }}
              >
                <Select
                  allowClear
                  placeholder="不预设"
                  aria-label="渠道"
                  options={channels.map((c) => ({
                    value: Number(c.value),
                    label: c.label,
                  }))}
                />
              </Form.Item>
            </div>
            <div
              style={{
                margin: '-12px 0 12px',
                fontSize: 12,
                color: palette.mute,
              }}
            >
              渠道不预设时：对上已有客户的算「老客户询盘」
            </div>
          </div>
        )}
        <Form.Item name="remark" label="备注" style={{ marginBottom: 0 }}>
          <Input
            aria-label="备注"
            maxLength={200}
            placeholder="选填，如：印尼船厂的询价系统"
          />
        </Form.Item>
      </Form>
    </Modal>
  );
};

export default RuleModal;
