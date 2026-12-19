import { history, Link, useParams } from '@umijs/max';
import {
  Alert,
  App,
  Button,
  Dropdown,
  Form,
  Input,
  Select,
  Skeleton,
} from 'antd';
import dayjs from 'dayjs';
import {
  Ban,
  CircleCheck,
  Ellipsis,
  Inbox,
  Pencil,
  RefreshCw,
  Sparkles,
} from 'lucide-react';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Callout } from '@/components/Callout';
import { useConfirmDanger } from '@/components/ConfirmDanger';
import { CopyText } from '@/components/CopyText';
import { CountryPending, CountryText } from '@/components/CountryText';
import { PageHeader, Panel, Section } from '@/components/ListLayout';
import {
  usePageTitle,
  useTabActive,
  useTabDirty,
} from '@/components/PageTabs/hooks';
import { Pill } from '@/components/Pill';
import { ReasonButton } from '@/components/ReasonButton';
import { refreshMenuCount } from '@/components/Shell/MenuCount';
import { readBizError } from '@/pages/crm/opportunity/service';
import { StatusPill, useWide } from '@/pages/inquiry/shared/components';
import { ErrorHint } from '@/pages/product/components/EmptyHint';
import { useCountries } from '@/pages/product/components/useCountries';
import { getUserOptions } from '@/services/zhul/users';
import { useAppTheme } from '@/theme/AppTheme';
import { UnitSelect, useBusinessUnits } from '@/utils/businessUnit';
import { DICT_SOURCE_CHANNEL, useDictOptions } from '@/utils/dict';
import { useLatestRequest } from '@/utils/liveRequests';
import CustomerChoice, { type Choice, DuplicateAlert } from './CustomerChoice';
import { LeadStatusPill } from './components';
import {
  ACTION_ALL,
  ACTION_INQUIRY,
  ACTION_NOTIFY,
  ACTION_OPPORTUNITY,
  ACTIONS,
  ago,
  CONTENT_RFQ,
  CREATED,
  IGNORE_REASONS,
  IGNORED,
  LIST_PATH,
  leadName,
  MATCH_EXISTING,
  MATCH_NONE,
  MATCH_POOL,
  MATCH_SUSPECT,
  NOTIFIED,
  PENDING,
  RECOGNIZING,
  RULE_ACTIONS,
  RULE_BLOCK,
  RULE_FIXED_SOURCE,
  RULE_PLATFORM,
  shortTime,
  TYPE_REPLY,
  typeLabel,
} from './constants';
import IgnoreModal from './IgnoreModal';
import MailCard from './MailCard';
import RuleModal, { type RuleTarget } from './RuleModal';
import {
  type FactKey,
  type LeadDetail,
  type LeadMatch,
  leadApi,
} from './service';
import { canUndoAuto, useAutoUndo } from './useAutoUndo';

interface FormState {
  action?: number;
  ownerId?: number;
  channel?: number;
  contactName?: string;
  customerName?: string;
  country?: string;
  email?: string;
  phone?: string;
  whatsapp?: string;
  website?: string;
  address?: string;
  demand?: string;
  businessUnitId?: number;
}

const POLL_MS = 3000;
/** 影响客户匹配的字段：改完离开输入框就重新匹配 */
const MATCH_FIELDS = [
  'channel',
  'contactName',
  'customerName',
  'country',
  'email',
  'phone',
  'whatsapp',
] as const;
/** 表单字段对应的识别依据 */
const FACT_OF: Partial<Record<keyof FormState, FactKey>> = {
  contactName: 'contactName',
  customerName: 'company',
  country: 'country',
  email: 'email',
  phone: 'phone',
  whatsapp: 'whatsapp',
  website: 'website',
  address: 'address',
  demand: 'demand',
  ownerId: 'salutation',
};

const choiceOf = (m: LeadMatch): Choice => {
  if (m.type === MATCH_SUSPECT) return undefined;
  if (m.type === MATCH_EXISTING || m.type === MATCH_POOL)
    return m.candidates[0] ?? 'new';
  return 'new';
};

/**
 * 有没有具体需求：与后端 LeadRules.hasDemand 同一口径，AI 判断了内容的以判断为准，没判断的看有没有提取到需求；
 * 没识别出来的不知道，按有需求给（业务员读过邮件自己改）
 */
const hasDemand = (l: LeadDetail) =>
  l.recognizeFailed ||
  (l.contentKind ? l.contentKind === CONTENT_RFQ : !!l.facts.demand?.value);

/**
 * 换了客户后的动作：原来的还能用就保留，否则按规则给一个（与后端 LeadRules.action 一致）：
 * 新客户有需求建客户、商机和询盘，没有只建客户和商机；老客户的回复或没有具体需求的只提醒负责人，公海客户没人可提醒按询盘
 */
const actionFor = (
  choice: Choice,
  current: number | undefined,
  l: LeadDetail,
) => {
  if (!choice) return undefined;
  if (choice === 'new')
    return current === ACTION_ALL || current === ACTION_OPPORTUNITY
      ? current
      : hasDemand(l)
        ? ACTION_ALL
        : ACTION_OPPORTUNITY;
  const canNotify = !choice.inPool && !!choice.ownerId;
  if (current === ACTION_INQUIRY) return current;
  if (current === ACTION_NOTIFY && canNotify) return current;
  return (l.leadType === TYPE_REPLY || !hasDemand(l)) && canNotify
    ? ACTION_NOTIFY
    : ACTION_INQUIRY;
};

const initial = (l: LeadDetail): FormState => {
  const f = (k: FactKey) => l.facts[k]?.value || undefined;
  const choice = choiceOf(l.match);
  const valid =
    choice === 'new'
      ? [ACTION_ALL, ACTION_OPPORTUNITY]
      : choice
        ? [ACTION_INQUIRY, ACTION_NOTIFY]
        : [];
  return {
    action: valid.includes(l.suggestAction) ? l.suggestAction : undefined,
    ownerId: l.ownerId || undefined,
    channel: l.channel || undefined,
    contactName: f('contactName'),
    customerName: f('company'),
    country: f('country'),
    email: f('email'),
    phone: f('phone'),
    whatsapp: f('whatsapp'),
    website: f('website'),
    address: f('address'),
    demand: l.demandSummary || f('demand'),
  };
};

const LeadDetailPage: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  // 「下一条」在同一个标签里换线索：整页重新开始，不带上一条填的内容
  return <Detail key={id} id={Number(id)} />;
};

const Detail: React.FC<{ id: number }> = ({ id }) => {
  const { message } = App.useApp();
  const { palette } = useAppTheme();
  const confirm = useConfirmDanger();
  const wide = useWide();
  const active = useTabActive();
  const { options: countryOptions, zhOf } = useCountries();
  const { options: channelOptions, labelOf: channelLabel } = useDictOptions(
    DICT_SOURCE_CHANNEL,
    '未识别渠道',
  );
  const [bu] = useBusinessUnits();
  const [form] = Form.useForm<FormState>();
  // preserve：已有客户时客户信息不在表单里显示，对照表仍要用这些值
  const values =
    Form.useWatch((v: FormState) => v, { form, preserve: true }) ?? {};
  const [lead, setLead] = useState<LeadDetail>();
  const [error, setError] = useState('');
  const [match, setMatch] = useState<LeadMatch>();
  const [choice, setChoice] = useState<Choice>();
  const [owners, setOwners] = useState<{ value: number; label: string }[]>([]);
  const [focus, setFocus] = useState<keyof FormState>();
  const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState<'confirm' | 'assign' | 'recognize'>();
  const [duplicate, setDuplicate] = useState<{
    text: string;
    customerId?: number;
  }>();
  const [ignoring, setIgnoring] =
    useState<React.ComponentProps<typeof IgnoreModal>['lead']>(null);
  const [left, setLeft] = useState<number>();
  const [ruleTarget, setRuleTarget] = useState<RuleTarget | null>(null);
  /** 这位负责人不属于任何事业部，要人工选 */
  const [unitFor, setUnitFor] = useState<number>();
  /** 人工选过客户：之后重新匹配只更新候选，不改选择 */
  const manual = useRef(false);
  const matched = useRef('');
  const latestMatch = useLatestRequest();

  const matchInput = useCallback(() => {
    const v = form.getFieldsValue(true) as FormState;
    return Object.fromEntries(MATCH_FIELDS.map((k) => [k, v[k] || undefined]));
  }, [form]);

  const load = useCallback(async () => {
    setError('');
    try {
      const l = await leadApi.detail(id);
      form.resetFields();
      form.setFieldsValue(initial(l));
      const input = matchInput();
      matched.current = JSON.stringify(input);
      let m = l.match;
      // 没识别出来的没有匹配过：先按发件邮箱查一次，免得把老客户当新客户建
      if (l.status === PENDING && m.type === MATCH_NONE)
        m = await leadApi.match(id, input).catch(() => m);
      setLead(l);
      setMatch(m);
      setChoice(choiceOf(m));
      if (choiceOf(m) !== 'new')
        form.setFieldValue('action', actionFor(choiceOf(m), undefined, l));
      setDuplicate(undefined);
      setDirty(false);
      manual.current = false;
    } catch (e) {
      setError(readBizError(e).message);
    }
  }, [id, form, matchInput]);
  useEffect(() => {
    load();
  }, [load]);

  const status = lead?.status;
  // 识别中：每 3 秒看一次，识别完自动显示
  useEffect(() => {
    if (status !== RECOGNIZING || !active) return undefined;
    const t = setInterval(load, POLL_MS);
    return () => clearInterval(t);
  }, [status, active, load]);

  const canAssign = !!lead?.canAssign;
  useEffect(() => {
    if (!canAssign) return;
    getUserOptions({ status: 1, duty: 'SALES' })
      .then((res) =>
        setOwners(res.map((u) => ({ value: u.id, label: u.name }))),
      )
      .catch(() => setOwners([]));
  }, [canAssign]);

  // 处理完后显示还剩几条
  const handled = status !== undefined && status > PENDING;
  useEffect(() => {
    if (!handled) return;
    leadApi
      .pendingCount()
      .then((c) => setLeft(c.total))
      // 只影响「下一条」按钮上的数字
      .catch(() => setLeft(undefined));
  }, [handled]);

  const undoAuto = useAutoUndo(
    useCallback(() => {
      refreshMenuCount(LIST_PATH);
      load();
    }, [load]),
  );

  const name = lead ? leadName(lead).name : '';
  usePageTitle(lead ? `线索 ${name}` : undefined, name);
  useTabDirty(dirty && status === PENDING);

  if (error && !lead) return <ErrorHint message={error} onRetry={load} page />;
  if (!lead || !match)
    return (
      <Section title="线索">
        <Skeleton active />
      </Section>
    );

  // ---------------------------------------------------------------- 处理方式

  const isNew = choice === 'new';
  const existing = choice && choice !== 'new' ? choice : undefined;
  const fixedOwner =
    existing && !existing.inPool && existing.ownerId ? existing : undefined;
  const ownerId = fixedOwner
    ? fixedOwner.ownerId
    : canAssign
      ? values.ownerId
      : lead.ownerId || undefined;
  const ownerName = fixedOwner
    ? fixedOwner.ownerName
    : (owners.find((o) => o.value === ownerId)?.label ??
      (ownerId === lead.ownerId ? lead.ownerName : undefined));
  const action = values.action;
  // 事业部按负责人自动带出；只有负责人在公共部门时后端才要求选
  const needUnit = isNew && !!ownerId && unitFor === ownerId;
  const needChannel = action !== ACTION_NOTIFY && !lead.channel;

  /** 业务员处理不了的情况：要分配人来定负责人 */
  const blocked =
    existing && !fixedOwner && !canAssign
      ? existing.inPool
        ? '公海客户要由线索分配人指定负责人'
        : '这个客户的负责人已停用，要由线索分配人指定'
      : undefined;
  const missing = [
    !choice && '客户',
    !!choice && !action && '动作',
    needChannel && !values.channel && '来源渠道',
    !!choice && !blocked && !ownerId && '负责人',
    isNew && !values.contactName?.trim() && '联系人',
    needUnit && !values.businessUnitId && '所属事业部',
  ].filter(Boolean) as string[];

  const choose = (next: Choice, byHand = true) => {
    manual.current = byHand;
    setChoice(next);
    setDuplicate(undefined);
    form.setFieldValue(
      'action',
      actionFor(next, form.getFieldValue('action'), lead),
    );
    if (byHand) setDirty(true);
  };

  const rematch = async () => {
    const input = matchInput();
    const key = JSON.stringify(input);
    if (key === matched.current) return;
    const current = latestMatch();
    matched.current = key;
    try {
      const m = await leadApi.match(id, input);
      if (!current()) return;
      setMatch(m);
      if (!manual.current) choose(choiceOf(m), false);
    } catch {
      // 匹配只是预览，失败时不挡填写；确认时后端还会查重
      if (current()) matched.current = '';
    }
  };

  const finish = (patch: Partial<LeadDetail>) => {
    setDirty(false);
    setLead({ ...lead, ...patch });
    refreshMenuCount(LIST_PATH);
  };

  const submit = async () => {
    if (!action) return;
    try {
      await form.validateFields();
    } catch {
      return;
    }
    const v = form.getFieldsValue(true) as FormState;
    const text = (s?: string) => s?.trim() || undefined;
    setBusy('confirm');
    try {
      const res = await leadApi.confirm(id, {
        action,
        customerId: existing?.customerId,
        ownerId,
        channel: v.channel,
        demand: text(v.demand),
        ...(isNew && {
          contactName: text(v.contactName),
          customerName: text(v.customerName),
          country: v.country,
          email: text(v.email),
          phone: text(v.phone),
          whatsapp: text(v.whatsapp),
          website: text(v.website),
          address: text(v.address),
          businessUnitId: needUnit ? v.businessUnitId : undefined,
        }),
      });
      finish({ ...res, countryPending: !res.country });
      message.success(
        action === ACTION_NOTIFY ? '已处理' : `已${ACTIONS[action]}`,
      );
    } catch (e) {
      const err = readBizError(e);
      if (err.errorCode === 'CUSTOMER_DUPLICATE') {
        const d = err.detail ?? {};
        const who = d.ownerName ? `（负责人 ${d.ownerName}）` : '';
        setDuplicate({
          text: `${d.displayName ? `${d.displayName}${who} 已经是客户` : `这个客户已存在${who}`}`,
          customerId: d.existingId as number | undefined,
        });
      } else if (err.errorCode === 'CUSTOMER_CLAIMED') {
        message.warning(err.message);
        if (existing)
          choose({
            ...existing,
            inPool: false,
            ownerId: err.detail?.ownerId as number,
            ownerName: err.detail?.ownerName as string,
          });
      } else {
        if (err.errorCode === 'BUSINESS_UNIT_REQUIRED') setUnitFor(ownerId);
        message.error(err.message);
        if (err.errorCode === 'LEAD_HANDLED') load();
      }
    } finally {
      setBusy(undefined);
    }
  };

  /** 改用已存在的客户：重新匹配取到它的资料，只换客户，不直接建单 */
  const usePresent = async () => {
    const target = duplicate?.customerId;
    try {
      const m = await leadApi.match(id, matchInput());
      const found = m.candidates.find((c) => c.customerId === target);
      if (!found) {
        message.error('没有取到这个客户，请点「选择已有客户」查找');
        return;
      }
      setMatch(m);
      choose(found);
    } catch (e) {
      message.error(readBizError(e).message);
    }
  };

  const assign = async () => {
    if (!ownerId) return;
    setBusy('assign');
    try {
      await leadApi.assign(id, ownerId);
      message.success(`已分配给 ${ownerName}`);
      setLead({ ...lead, ownerId, ownerName, suggestIgnore: false });
      refreshMenuCount(LIST_PATH);
    } catch (e) {
      message.error(readBizError(e).message);
    } finally {
      setBusy(undefined);
    }
  };

  const recognize = async () => {
    setBusy('recognize');
    try {
      await leadApi.recognize(id);
      await load();
    } catch (e) {
      message.error(readBizError(e).message);
    } finally {
      setBusy(undefined);
    }
  };
  const onRecognize = () => {
    if (!dirty) {
      recognize();
      return;
    }
    confirm({
      title: '重新识别这封邮件？',
      content: '你填写的内容会被新的识别结果覆盖。',
      okText: '重新识别',
      onOk: recognize,
    });
  };

  const restore = async () => {
    try {
      await leadApi.restore(id);
      message.success('已转到待处理');
      refreshMenuCount(LIST_PATH);
      load();
    } catch (e) {
      message.error(readBizError(e).message);
    }
  };

  const next = async () => {
    try {
      const res = await leadApi.page({ view: PENDING, page: 1, pageSize: 1 });
      // 用替换：看完一串线索后，「返回」仍回到列表
      if (res.records[0]) history.replace(`${LIST_PATH}/${res.records[0].id}`);
      else message.info('线索都已处理');
    } catch (e) {
      message.error(readBizError(e).message);
    }
  };

  // ---------------------------------------------------------------- 画面

  const two: React.CSSProperties = {
    display: 'grid',
    gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))',
    columnGap: 16,
    // 抵掉最后一行表单项的下边距，卡片上下留白一致
    marginBottom: -24,
  };
  const onFocus = (k: keyof FormState) => () => setFocus(k);
  const input = (
    name: 'contactName' | 'customerName' | 'email' | 'phone' | 'whatsapp',
    label: string,
    max: number,
    rules: object[] = [],
  ) => (
    <Form.Item name={name} label={label} rules={rules}>
      <Input
        maxLength={max}
        placeholder="未识别"
        onFocus={onFocus(name)}
        onBlur={rematch}
      />
    </Form.Item>
  );
  const place = lead.facts.address?.value || '';
  const ip = lead.facts.ipLocation?.value;
  const countryHint = values.country
    ? undefined
    : ip
      ? `IP 在 ${zhOf(ip)}，仅供参考；也可先建单再补`
      : place
        ? `邮件里的地址：${place}，请核对；也可先建单再补`
        : '可以先建单再补';
  const actionOptions = (
    isNew
      ? [ACTION_ALL, ACTION_OPPORTUNITY]
      : [ACTION_INQUIRY, ...(fixedOwner ? [ACTION_NOTIFY] : [])]
  ).map((value) => ({ value, label: ACTIONS[value] }));
  const mineToNotify = lead.mine && ownerId === lead.ownerId;
  const mainLabel =
    action === ACTION_NOTIFY
      ? mineToNotify
        ? '知道了'
        : `提醒 ${ownerName ?? ''}`
      : action
        ? ACTIONS[action]
        : '确认';

  const compare: [string, React.ReactNode, React.ReactNode][] = existing
    ? [
        ['联系人', values.contactName, existing.contactName],
        [
          '国家/地区',
          values.country && <CountryText value={values.country} />,
          existing.country && <CountryText value={existing.country} />,
        ],
        ['邮箱', values.email, existing.email],
        ['电话', values.phone || values.whatsapp, existing.phone],
      ]
    : [];
  const cell: React.CSSProperties = {
    padding: '10px 12px',
    textAlign: 'start',
    fontWeight: 400,
    color: palette.ink,
    overflowWrap: 'anywhere',
    borderTop: `1px solid ${palette.hairline}`,
  };
  const head: React.CSSProperties = {
    ...cell,
    borderTop: 0,
    fontWeight: 600,
    color: palette.sub,
  };

  const processing = (
    // lint-ui-ignore form-sections: 同时只显示 3 张卡（新客户填写与已有客户对照二选一），左侧要留给邮件原文，缺项写在吸底条
    <Form<FormState>
      form={form}
      layout="vertical"
      disabled={!!busy}
      onValuesChange={() => {
        setDirty(true);
        setDuplicate(undefined);
      }}
      style={{ display: 'grid', gap: 16 }}
    >
      <Section title="处理方式">
        {lead.recognizeFailed && (
          <Alert
            type="warning"
            showIcon
            style={{ marginBottom: 16 }}
            title="AI 没有识别出内容。点「重新识别」再试，或对照邮件原文填写。"
          />
        )}
        {lead.autoFailReason && (
          <Alert
            type="warning"
            showIcon
            style={{ marginBottom: 16 }}
            title={`自动处理没有完成：${lead.autoFailReason}。请确认后处理`}
          />
        )}
        {duplicate && (
          <DuplicateAlert
            message={duplicate.text}
            onUse={duplicate.customerId ? usePresent : undefined}
          />
        )}
        <CustomerChoice match={match} choice={choice} onChange={choose} />
        {fixedOwner && fixedOwner.ownerId !== lead.ownerId && (
          <Callout role="status" style={{ marginBottom: 16 }}>
            该客户由 {fixedOwner.ownerName} 负责，确认后线索和询盘都归{' '}
            {fixedOwner.ownerName}。
          </Callout>
        )}
        {choice && (
          <div style={two}>
            <Form.Item name="action" label="动作" required>
              <Select placeholder="请选择" options={actionOptions} />
            </Form.Item>
            {fixedOwner || !canAssign ? (
              <Form.Item label="负责人">
                <b style={{ color: palette.ink }}>{ownerName || '未分配'}</b>
              </Form.Item>
            ) : (
              <Form.Item
                name="ownerId"
                label="负责人"
                required
                extra={
                  existing?.inPool
                    ? '确认后客户移出公海，归这位业务员'
                    : lead.facts.salutation && values.ownerId === lead.ownerId
                      ? `邮件里称呼 ${lead.facts.salutation.value}`
                      : undefined
                }
              >
                <Select
                  showSearch={{ optionFilterProp: 'label' }}
                  placeholder="请选择业务员"
                  options={
                    owners.length || !lead.ownerId
                      ? owners
                      : [{ value: lead.ownerId, label: lead.ownerName ?? '' }]
                  }
                  onFocus={onFocus('ownerId')}
                />
              </Form.Item>
            )}
            {needChannel && (
              <Form.Item name="channel" label="来源渠道" required>
                <Select
                  placeholder="请选择"
                  options={channelOptions}
                  onChange={() => setTimeout(rematch)}
                />
              </Form.Item>
            )}
            {needUnit && (
              <Form.Item name="businessUnitId" label="所属事业部" required>
                <UnitSelect info={bu} />
              </Form.Item>
            )}
          </div>
        )}
      </Section>
      {/* 只提醒不建单，没有需求就不显示 */}
      {(action !== ACTION_NOTIFY || lead.demandSummary) && (
        <Section title="需求">
          <Form.Item
            name="demand"
            noStyle
            rules={[{ max: 2000, message: '不能超过2000个字符' }]}
          >
            <Input.TextArea
              aria-label="需求"
              autoSize={{ minRows: 1, maxRows: 8 }}
              maxLength={2000}
              placeholder="没有识别到具体需求"
              onFocus={onFocus('demand')}
            />
          </Form.Item>
        </Section>
      )}
      {isNew && (
        <Section title="客户信息">
          <div style={two}>
            {input('contactName', '联系人', 100, [
              { required: true, whitespace: true, message: '请填写联系人' },
            ])}
            {input('customerName', '公司', 200)}
            <Form.Item
              name="country"
              label="国家/地区"
              extra={
                countryHint && (
                  <span style={{ color: palette.orange }}>{countryHint}</span>
                )
              }
            >
              <Select
                allowClear
                showSearch={{ optionFilterProp: 'label' }}
                placeholder="未识别"
                options={countryOptions}
                onFocus={onFocus('country')}
                onBlur={rematch}
              />
            </Form.Item>
            {input('email', '邮箱', 100, [
              { type: 'email', message: '请输入正确的邮箱格式' },
            ])}
            {input('phone', '电话', 32)}
            {input('whatsapp', 'WhatsApp', 30)}
            {lead.facts.website?.value && (
              <Form.Item name="website" label="官网">
                <Input maxLength={200} onFocus={onFocus('website')} />
              </Form.Item>
            )}
            {place && (
              <Form.Item
                name="address"
                label="地址"
                rules={[
                  {
                    pattern: /^[^\u4e00-\u9fa5]*$/,
                    message: '地址请使用英文（单据会用到）',
                  },
                ]}
              >
                <Input maxLength={300} onFocus={onFocus('address')} />
              </Form.Item>
            )}
          </div>
        </Section>
      )}
      {existing && (
        <Section title="客户信息" meta="只作对照，不会改动客户档案">
          <table
            style={{
              width: '100%',
              tableLayout: 'fixed',
              borderCollapse: 'collapse',
              fontSize: 13,
            }}
          >
            <thead style={{ background: palette.inset }}>
              <tr>
                <th style={{ ...head, width: 100 }} aria-label="项目" />
                <th style={head}>邮件里</th>
                <th style={head}>客户档案</th>
              </tr>
            </thead>
            <tbody>
              {compare.map(([label, mail, archive]) => (
                <tr key={label}>
                  <th scope="row" style={{ ...cell, color: palette.sub }}>
                    {label}
                  </th>
                  <td style={cell}>{mail || '—'}</td>
                  <td style={cell}>{archive || '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Section>
      )}
    </Form>
  );

  const row = (
    label: string,
    value: React.ReactNode,
    tag?: React.ReactNode,
  ) => (
    <div
      style={{
        display: 'flex',
        alignItems: 'center',
        gap: 12,
        padding: '12px 0',
        borderTop: `1px solid ${palette.hairline}`,
      }}
    >
      <span style={{ width: 44, color: palette.mute }}>{label}</span>
      <span style={{ flex: 1, minWidth: 0, overflowWrap: 'anywhere' }}>
        {value}
      </span>
      {tag}
    </div>
  );
  const doc = (to: string, text?: string) => (
    <Link to={to} className="zhul-link zhul-link-doc">
      {text}
    </Link>
  );
  const by = [
    lead.auto ? '系统自动处理' : lead.handledByName,
    shortTime(lead.handledAt),
  ]
    .filter(Boolean)
    .join(' · ');
  const result = (
    <Section
      title={
        status === CREATED
          ? '建好的单据'
          : status === NOTIFIED
            ? '已提醒'
            : '已忽略'
      }
      meta={
        status !== IGNORED && (
          <CircleCheck size={16} style={{ color: palette.green }} />
        )
      }
      extra={
        <span className="num" style={{ fontSize: 13, color: palette.mute }}>
          {by}
        </span>
      }
    >
      {lead.customerId &&
        status !== IGNORED &&
        row(
          '客户',
          doc(`/customer/list/${lead.customerId}`, lead.customerName),
          <>
            {lead.auto &&
              (lead.finalAction === ACTION_ALL ||
                lead.finalAction === ACTION_OPPORTUNITY) && (
                <Pill tone="gray">新客户</Pill>
              )}
            {lead.countryPending && <CountryPending />}
          </>,
        )}
      {lead.opportunityId &&
        row(
          '商机',
          doc(`/crm/opportunities/${lead.opportunityId}`, lead.opportunityCode),
        )}
      {lead.customerInquiryId &&
        row(
          '询盘',
          doc(
            `/inquiry/customer-inquiries/${lead.customerInquiryId}`,
            lead.inquiryCode,
          ),
          lead.inquiryStatus !== undefined && (
            <StatusPill status={lead.inquiryStatus} />
          ),
        )}
      {status === IGNORED &&
        row('原因', IGNORE_REASONS[lead.ignoreReason] ?? '—')}
      {status === IGNORED && lead.ignoreNote && row('说明', lead.ignoreNote)}
      {lead.ownerName && row('负责人', lead.ownerName)}
    </Section>
  );

  const bar = (note: React.ReactNode, buttons: React.ReactNode) => (
    <div
      style={{
        position: 'sticky',
        bottom: 0,
        zIndex: 10,
        display: 'flex',
        flexWrap: 'wrap',
        alignItems: 'center',
        gap: 8,
        marginTop: 16,
        padding: '14px 20px',
        borderRadius: 16,
        background: palette.sidebar,
        border: `1px solid ${palette.hairline}`,
      }}
    >
      <span
        role="status"
        style={{ flex: 1, minWidth: 180, fontSize: 13, color: palette.sub }}
      >
        {note}
      </span>
      {buttons}
    </div>
  );

  // 「更多」里为发件人加规则（原型 R7）：只有分配人和管收信设置的人能看到
  const sr = lead.senderRule;
  const fromLead = {
    id: lead.id,
    subject: lead.subject,
    domain: lead.ruleDomain,
  };
  const ruleItem = (
    icon: React.ReactNode,
    label: string,
    note: string,
    onClick?: () => void,
  ) => ({
    key: label,
    icon,
    disabled: !onClick,
    onClick,
    label: (
      <div style={{ padding: '2px 0' }}>
        <div style={{ color: palette.ink }}>{label}</div>
        <div style={{ fontSize: 12, color: palette.mute }}>{note}</div>
      </div>
    ),
  });
  const ruleMenu = lead.canEditRule && (
    <Dropdown
      trigger={['click']}
      placement="bottomRight"
      menu={{
        style: { minWidth: 280 },
        items: sr
          ? [
              ruleItem(
                sr.action === RULE_BLOCK ? (
                  <Ban size={16} />
                ) : (
                  <Inbox size={16} />
                ),
                `已设为${RULE_ACTIONS[sr.action]?.label ?? '收件规则'}`,
                [
                  sr.matchValue,
                  sr.customerName && `客户 ${sr.customerName}`,
                  sr.ownerName && `负责人 ${sr.ownerName}`,
                  sr.status !== 1 && '已停用',
                ]
                  .filter(Boolean)
                  .join(' · '),
              ),
              ...(sr.action === RULE_PLATFORM
                ? []
                : [
                    {
                      key: 'edit',
                      icon: <Pencil size={16} />,
                      label: '修改规则',
                      onClick: () => setRuleTarget({ rule: sr, fromLead }),
                    },
                  ]),
            ]
          : [
              ruleItem(
                <Ban size={16} />,
                '以后不收这个发件人',
                `之后 ${lead.senderAddress} 发来的不进线索`,
                () =>
                  setRuleTarget({
                    fromLead,
                    initial: {
                      action: RULE_BLOCK,
                      matchValue: lead.senderAddress,
                    },
                  }),
              ),
              ruleItem(
                <Inbox size={16} />,
                '设为固定询盘来源',
                '之后一律按询盘收，预设客户和负责人',
                () => {
                  const known =
                    lead.matchType === MATCH_EXISTING ||
                    lead.matchType === MATCH_POOL;
                  setRuleTarget({
                    fromLead,
                    initial: {
                      action: RULE_FIXED_SOURCE,
                      matchValue: lead.senderAddress,
                      customerId: known ? lead.customerId : undefined,
                      customerName: known ? lead.customerName : undefined,
                      ownerId: lead.ownerId || undefined,
                      ownerName: lead.ownerName,
                    },
                  });
                },
              ),
            ],
      }}
    >
      <Button shape="circle" icon={<Ellipsis size={16} />} aria-label="更多" />
    </Dropdown>
  );

  const undoReason =
    lead.undoBlocked ??
    (canUndoAuto(lead) ? undefined : '已超过 7 天，不能撤销');
  const undoNote = lead.auto
    ? (undoReason ??
      `${dayjs(lead.undoUntil).format('MM-DD HH:mm')} 前可以撤销`)
    : undefined;

  const note = blocked ? (
    <span style={{ color: palette.orange }}>{blocked}</span>
  ) : missing.length > 0 ? (
    <>
      还差：
      <b style={{ color: palette.orange }}>{missing.join('、')}</b>
    </>
  ) : action === ACTION_NOTIFY ? (
    mineToNotify ? (
      '不建单据，线索记为已提醒'
    ) : (
      `不建单据，${ownerName} 会收到通知`
    )
  ) : action === ACTION_OPPORTUNITY ? (
    ''
  ) : (
    '询盘建好后 AI 自动解析型号'
  );

  return (
    <div>
      <PageHeader
        title={<CopyText text={name}>{name}</CopyText>}
        tags={
          <>
            <LeadStatusPill status={lead.status} />
            {lead.auto && <Pill tone="gray">自动</Pill>}
          </>
        }
        sub={[
          channelLabel(lead.channel),
          typeLabel(lead.leadType, lead.inquiryKind),
          `${ago(lead.receivedAt)}收到`,
        ].join(' · ')}
        extra={
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            {status === PENDING && (
              <Button
                type="text"
                icon={<RefreshCw size={16} />}
                loading={busy === 'recognize'}
                onClick={onRecognize}
              >
                重新识别
              </Button>
            )}
            {ruleMenu}
          </div>
        }
      />
      {lead.summary && (
        <Panel style={{ padding: '16px 24px', marginBottom: 16 }}>
          <div style={{ display: 'flex', gap: 12 }}>
            <span
              aria-hidden
              style={{
                width: 32,
                height: 32,
                flex: 'none',
                borderRadius: 9,
                display: 'grid',
                placeItems: 'center',
                background: palette.inset,
                color: palette.primary,
              }}
            >
              <Sparkles size={16} />
            </span>
            <div style={{ minWidth: 0 }}>
              <div style={{ marginBottom: 2 }}>
                <b style={{ color: palette.ink }}>AI 总结</b>
                <span
                  style={{ marginLeft: 8, fontSize: 12, color: palette.mute }}
                >
                  以原文为准
                </span>
              </div>
              <div style={{ color: palette.ink, lineHeight: 1.7 }}>
                {lead.summary}
              </div>
            </div>
          </div>
        </Panel>
      )}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: wide
            ? 'minmax(0, 43fr) minmax(0, 63fr)'
            : 'minmax(0, 1fr)',
          gap: 16,
          alignItems: 'start',
        }}
      >
        <MailCard
          lead={lead}
          sticky={wide}
          active={
            focus && FACT_OF[focus]
              ? lead.facts[FACT_OF[focus] as FactKey]?.evidence
              : undefined
          }
        />
        {status === RECOGNIZING ? (
          <Section title="正在识别">
            <div role="status" style={{ marginBottom: 12, color: palette.sub }}>
              AI 正在读这封邮件，完成后自动显示
            </div>
            <Skeleton active title={false} />
          </Section>
        ) : status === PENDING ? (
          processing
        ) : (
          result
        )}
      </div>
      {status === PENDING &&
        bar(
          note,
          <>
            <Button
              disabled={!!busy}
              onClick={() =>
                setIgnoring({
                  id,
                  name,
                  block:
                    lead.canEditRule && !lead.senderRule
                      ? {
                          address: lead.senderAddress,
                          domain: lead.ruleDomain,
                        }
                      : undefined,
                })
              }
            >
              忽略
            </Button>
            {canAssign && ownerId && ownerId !== lead.ownerId && (
              <Button
                loading={busy === 'assign'}
                disabled={busy === 'confirm'}
                onClick={assign}
              >
                只分配给 {ownerName}
              </Button>
            )}
            <ReasonButton
              type="primary"
              loading={busy === 'confirm'}
              disabled={!!busy && busy !== 'confirm'}
              disabledReason={
                blocked ??
                (missing.length > 0 ? `还差：${missing.join('、')}` : undefined)
              }
              onClick={submit}
            >
              {mainLabel}
            </ReasonButton>
          </>,
        )}
      {handled &&
        bar(
          undoNote ?? (left === 0 ? '线索都已处理' : ''),
          <>
            {lead.auto ? (
              <ReasonButton
                disabledReason={undoReason}
                onClick={() => undoAuto(lead)}
              >
                撤销
              </ReasonButton>
            ) : (
              status === IGNORED && <Button onClick={restore}>恢复</Button>
            )}
            {left === 0 ? (
              <Button onClick={() => history.push(LIST_PATH)}>
                去线索管理
              </Button>
            ) : (
              <Button type="primary" onClick={next}>
                下一条待处理{left ? ` · ${left}` : ''}
              </Button>
            )}
          </>,
        )}
      <RuleModal
        target={ruleTarget}
        platforms={[]}
        onClose={() => setRuleTarget(null)}
        onSaved={() => {
          setRuleTarget(null);
          load();
        }}
      />
      <IgnoreModal
        lead={ignoring}
        onClose={() => setIgnoring(null)}
        onDone={() => {
          setIgnoring(null);
          refreshMenuCount(LIST_PATH);
          load();
        }}
      />
    </div>
  );
};

export default LeadDetailPage;
