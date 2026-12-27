import {
  App,
  DatePicker,
  Form,
  Input,
  Modal,
  Segmented,
  Select,
  Spin,
} from 'antd';
import dayjs, { type Dayjs } from 'dayjs';
import React, { useEffect, useRef, useState } from 'react';
import { Callout } from '@/components/Callout';
import { useDirtyClose } from '@/components/ConfirmDanger';
import { useFieldErrors } from '@/components/FieldErrors';
import FieldLabel from '@/components/FieldLabel';
import { ChoiceChips } from '@/components/ListLayout';
import { INVALID_REASONS } from '@/pages/crm/opportunity/constants';
import { readBizError } from '@/pages/crm/opportunity/service';
import { customerApi } from '@/pages/customer/service';
import { searchCustomers } from '@/services/zhul/masterdata';
import { useAppTheme } from '@/theme/AppTheme';
import { PLAN_TYPES, TEXT_MAX, TYPE_CHAT, TYPE_OTHER } from './constants';
import { type DailyReview, type ReviewItem, reviewApi } from './service';

/** 弹窗页脚：左侧一句说明，右侧按钮 */
const FooterNote: React.FC<{ note: string; children: React.ReactNode }> = ({
  note,
  children,
}) => {
  const { palette } = useAppTheme();
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
      <span
        style={{
          flex: 1,
          minWidth: 0,
          textAlign: 'left',
          fontSize: 13,
          color: palette.mute,
        }}
      >
        {note}
      </span>
      {children}
    </div>
  );
};

const useSaving = (onDone: () => void) => {
  const { message } = App.useApp();
  const [saving, setSaving] = useState(false);
  const run = async (fn: () => Promise<unknown>, done: string) => {
    setSaving(true);
    try {
      await fn();
      message.success(done);
      onDone();
    } catch (e) {
      message.error(readBizError(e).message);
    } finally {
      setSaving(false);
    }
  };
  return [saving, run] as const;
};

/** 正在加或改的一件计划 */
export interface PlanDraft {
  planId?: number;
  itemId?: number;
  type?: number;
  content?: string;
  customerIds?: number[];
  planDate: string;
}

interface PlanForm {
  type: number;
  content: string;
  customerIds?: number | number[];
  planDate: Dayjs;
}

/** 加一件、改一件明日计划（原型 F7）；从条目加时带好类型、内容和客户 */
export const PlanModal: React.FC<{
  review: DailyReview;
  draft?: PlanDraft;
  onClose: () => void;
  onDone: () => void;
}> = ({ review, draft, onClose, onDone }) => {
  const [form] = Form.useForm<PlanForm>();
  const [saving, run] = useSaving(onDone);
  const type = Form.useWatch('type', form) ?? draft?.type;
  // 打开了「今天重点」的，补聊天一件只能选 1 位
  const chatMany = !review.focus;
  const many = type === TYPE_CHAT && chatMany;
  const known = Object.values(review.customers).map((c) => ({
    value: c.id,
    label: c.name,
  }));
  const [found, setFound] = useState<{ value: number; label: string }[]>();
  const [searching, setSearching] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const latest = useRef(0);
  const close = useDirtyClose({ open: !!draft, onClose, form, what: '计划' });

  useEffect(() => {
    if (!draft) return;
    const ids = draft.customerIds ?? [];
    form.setFieldsValue({
      type: draft.type,
      content: draft.content,
      customerIds: draft.type === TYPE_CHAT && chatMany ? ids : ids[0],
      planDate: dayjs(draft.planDate),
    });
    setFound(undefined);
    return () => form.resetFields();
  }, [draft, form, chatMany]);

  const search = (kw: string) => {
    clearTimeout(timer.current);
    const seq = ++latest.current;
    if (!kw.trim()) {
      setFound(undefined);
      setSearching(false);
      return;
    }
    setSearching(true);
    timer.current = setTimeout(async () => {
      try {
        const list = await searchCustomers(kw.trim());
        if (seq === latest.current)
          setFound(list.map((c) => ({ value: c.id, label: c.name })));
      } catch {
        if (seq === latest.current) setFound([]);
      } finally {
        if (seq === latest.current) setSearching(false);
      }
    }, 300);
  };

  const save = async () => {
    const v = await form.validateFields();
    const body = {
      type: v.type,
      content: v.content.trim(),
      customerIds: [v.customerIds ?? []].flat(),
      planDate: v.planDate.format('YYYY-MM-DD'),
      itemId: draft?.itemId,
    };
    await run(
      () =>
        draft?.planId
          ? reviewApi.updatePlan(draft.planId, body)
          : reviewApi.addPlan(review.id, body),
      draft?.planId ? '已保存' : '已加到明日计划',
    );
  };

  // 选过的客户不在搜索结果里时也要显示名字
  const options = [...(found ?? known)];
  for (const k of known)
    if (!options.some((o) => o.value === k.value)) options.push(k);

  return (
    <Modal
      open={!!draft}
      title={draft?.planId ? '修改计划' : draft?.itemId ? '加到明天' : '加一件'}
      width={520}
      okText={draft?.planId ? '保存' : '加到明天'}
      confirmLoading={saving}
      onOk={save}
      onCancel={close}
      forceRender
    >
      <Form form={form} layout="vertical" requiredMark>
        <Form.Item
          name="type"
          label="做什么"
          rules={[{ required: true, message: '请选择做什么' }]}
        >
          <Segmented
            aria-label="做什么"
            options={PLAN_TYPES}
            onChange={(t) => {
              const ids = [form.getFieldValue('customerIds') ?? []].flat();
              form.setFieldValue(
                'customerIds',
                t === TYPE_CHAT && chatMany ? ids : ids[0],
              );
            }}
          />
        </Form.Item>
        <Form.Item
          name="content"
          label="具体内容"
          rules={[
            { required: true, whitespace: true, message: '请填写具体内容' },
          ]}
        >
          <Input.TextArea
            autoSize={{ minRows: 2, maxRows: 5 }}
            maxLength={TEXT_MAX}
            showCount
          />
        </Form.Item>
        <div style={{ display: 'flex', flexWrap: 'wrap', columnGap: 16 }}>
          <Form.Item
            name="customerIds"
            label="客户"
            style={{ flex: '1 1 220px', minWidth: 0 }}
            rules={[{ required: type !== TYPE_OTHER, message: '请选择客户' }]}
          >
            <Select
              mode={many ? 'multiple' : undefined}
              showSearch={{ filterOption: false, onSearch: search }}
              allowClear
              placeholder="输入客户名搜索"
              options={options}
              notFoundContent={
                searching ? <Spin size="small" /> : '没有找到客户'
              }
            />
          </Form.Item>
          <Form.Item
            name="planDate"
            label="哪天做"
            style={{ flex: '1 1 180px', minWidth: 0 }}
            rules={[{ required: true, message: '请选择日期' }]}
          >
            <DatePicker
              style={{ width: '100%' }}
              allowClear={false}
              format="MM-DD ddd"
              disabledDate={(d) => d.isBefore(dayjs().startOf('day'))}
            />
          </Form.Item>
        </div>
      </Form>
    </Modal>
  );
};

/** 正在加或改的一位「明天想跟」；index 为空是新加 */
export interface WishDraft {
  index?: number;
  customerId?: number;
  customerName?: string;
  content?: string;
}

/** 明天想跟谁（原型 S8）：选客户，写一句要做什么 */
export const WishModal: React.FC<{
  review: DailyReview;
  draft?: WishDraft;
  onClose: () => void;
  onDone: () => void;
}> = ({ review, draft, onClose, onDone }) => {
  const [saving, run] = useSaving(onDone);
  const [customerId, setCustomerId] = useState<number>();
  const [content, setContent] = useState('');
  const [found, setFound] = useState<{ value: number; label: string }[]>();
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const latest = useRef(0);
  useEffect(() => {
    setCustomerId(draft?.customerId);
    setContent(draft?.content ?? '');
    setFound(undefined);
  }, [draft]);
  const wishes = review.wishes ?? [];
  const taken = wishes.some(
    (w, i) => i !== draft?.index && w.customerIds[0] === customerId,
  );
  const errs = useFieldErrors(
    {
      customer: !customerId
        ? '请选择客户'
        : taken && '这位客户已经加过了，请选别的',
    },
    draft,
  );
  const known = Object.values(review.customers).map((c) => ({
    value: c.id,
    label: c.name,
  }));
  const search = (kw: string) => {
    clearTimeout(timer.current);
    const seq = ++latest.current;
    if (!kw.trim()) {
      setFound(undefined);
      return;
    }
    timer.current = setTimeout(async () => {
      const list = await searchCustomers(kw.trim()).catch(() => []);
      if (seq === latest.current)
        setFound(list.map((c) => ({ value: c.id, label: c.name })));
    }, 300);
  };
  const options = [...(found ?? known)];
  if (draft?.customerId && !options.some((o) => o.value === draft.customerId))
    options.push({ value: draft.customerId, label: draft.customerName ?? '' });
  const save = () => {
    if (!errs.validate() || !customerId) return;
    const items = wishes.map((w) => ({
      customerId: w.customerIds[0],
      content: w.content,
    }));
    const one = { customerId, content: content.trim() };
    if (draft?.index === undefined) items.push(one);
    else items[draft.index] = one;
    run(() => reviewApi.saveWishes(review.id, items), '已保存');
  };
  return (
    <Modal
      open={!!draft}
      title="明天想跟谁"
      width={520}
      okText="保存"
      confirmLoading={saving}
      onOk={save}
      onCancel={onClose}
      destroyOnHidden
    >
      <FieldLabel required>客户</FieldLabel>
      <Select
        aria-label="客户"
        style={{ width: '100%' }}
        value={customerId}
        status={errs.status('customer')}
        showSearch={{ filterOption: false, onSearch: search }}
        placeholder="输入客户名搜索"
        options={options}
        notFoundContent="没有找到客户"
        onChange={setCustomerId}
      />
      {errs.error('customer')}
      <FieldLabel style={{ marginTop: 16 }}>要做什么</FieldLabel>
      <Input
        aria-label="要做什么"
        value={content}
        maxLength={TEXT_MAX}
        placeholder="选填，例如：客户答应明天给目标价"
        onChange={(e) => setContent(e.target.value)}
      />
    </Modal>
  );
};

interface ItemDialogProps {
  item?: ReviewItem;
  /** 客户名 */
  name: string;
  ownerName: string;
  onClose: () => void;
  onDone: () => void;
}

/** 判无效：按商机的「标记无效」处理，原因必选 */
export const InvalidModal: React.FC<ItemDialogProps> = ({
  item,
  name,
  ownerName,
  onClose,
  onDone,
}) => {
  const { palette } = useAppTheme();
  const [saving, run] = useSaving(onDone);
  const [reason, setReason] = useState<string>();
  const [note, setNote] = useState('');
  const [missing, setMissing] = useState(false);
  useEffect(() => {
    setReason(undefined);
    setNote('');
    setMissing(false);
  }, [item]);
  const save = () => {
    if (!item) return;
    if (!reason) {
      setMissing(true);
      return;
    }
    run(
      () =>
        reviewApi.decide(item.id, 'INVALID', {
          invalidReason: Number(reason),
          note: note.trim(),
        }),
      '商机已判无效',
    );
  };
  return (
    <Modal
      open={!!item}
      title={`判无效 · ${name}`}
      width={520}
      okText="判无效"
      confirmLoading={saving}
      onOk={save}
      onCancel={onClose}
      destroyOnHidden
      footer={(buttons) => (
        <FooterNote note={`业务员 ${ownerName}`}>{buttons}</FooterNote>
      )}
    >
      <FieldLabel required>原因</FieldLabel>
      <ChoiceChips
        label="原因"
        value={reason}
        onChange={(v) => {
          setReason(v);
          setMissing(false);
        }}
        options={INVALID_REASONS.map((r) => ({
          value: String(r.value),
          label: r.label,
        }))}
      />
      {missing && (
        <div
          role="alert"
          style={{ marginTop: 6, fontSize: 13, color: palette.redInk }}
        >
          请选择原因
        </div>
      )}
      <FieldLabel style={{ marginTop: 16 }}>说明</FieldLabel>
      <Input
        value={note}
        onChange={(e) => setNote(e.target.value)}
        maxLength={TEXT_MAX}
        placeholder="选填，业务员能看到"
        aria-label="说明"
      />
      <div style={{ marginTop: 16, fontSize: 13, color: palette.sub }}>
        商机会结束，不再提醒跟进。判错了可以重新打开。
      </div>
    </Modal>
  );
};

/** 换人跟：按现有客户转移处理 */
export const TransferModal: React.FC<ItemDialogProps & { ownerId: number }> = ({
  item,
  name,
  ownerId: current,
  ownerName,
  onClose,
  onDone,
}) => {
  const { palette } = useAppTheme();
  const [saving, run] = useSaving(onDone);
  const [owners, setOwners] = useState<{ id: number; name: string }[]>();
  const [ownerId, setOwnerId] = useState<number>();
  const [missing, setMissing] = useState(false);
  useEffect(() => {
    if (!item) return;
    setOwnerId(undefined);
    setMissing(false);
    customerApi
      .assignableOwners()
      .then((r) => setOwners(r.owners))
      .catch(() => setOwners([]));
  }, [item]);
  const to = owners?.find((o) => o.id === ownerId)?.name;
  const save = () => {
    if (!item) return;
    if (!ownerId) {
      setMissing(true);
      return;
    }
    run(
      () => reviewApi.decide(item.id, 'TRANSFER', { ownerId }),
      `已转给${to}`,
    );
  };
  return (
    <Modal
      open={!!item}
      title={`换人跟 · ${name}`}
      width={520}
      okText={to ? `转给${to}` : '转移'}
      confirmLoading={saving}
      onOk={save}
      onCancel={onClose}
      destroyOnHidden
    >
      <FieldLabel required>交给谁</FieldLabel>
      <Select
        style={{ width: '100%' }}
        aria-label="交给谁"
        loading={!owners}
        value={ownerId}
        status={missing ? 'error' : undefined}
        onChange={(v) => {
          setOwnerId(v);
          setMissing(false);
        }}
        showSearch={{ optionFilterProp: 'label' }}
        placeholder="选择业务员"
        options={(owners ?? [])
          .filter((o) => o.id !== current)
          .map((o) => ({ value: o.id, label: o.name }))}
      />
      {missing && (
        <div
          role="alert"
          style={{ marginTop: 6, fontSize: 13, color: palette.redInk }}
        >
          请选择交给谁
        </div>
      )}
      <Callout style={{ marginTop: 16 }}>
        以后由{to ?? '新负责人'}跟进这位客户。已有单据还算{ownerName}的。
      </Callout>
    </Modal>
  );
};

/** AI 判断不对：写明哪里不对，业务员能看到 */
export const WrongModal: React.FC<{
  item?: ReviewItem;
  onClose: () => void;
  onDone: () => void;
}> = ({ item, onClose, onDone }) => {
  const [saving, run] = useSaving(onDone);
  const [note, setNote] = useState('');
  useEffect(() => setNote(item?.decisionNote ?? ''), [item]);
  return (
    <Modal
      open={!!item}
      title="AI 哪里判断不对"
      width={520}
      okText="保存"
      confirmLoading={saving}
      onOk={() =>
        item &&
        run(
          () => reviewApi.decide(item.id, 'WRONG', { note: note.trim() }),
          '已保存',
        )
      }
      onCancel={onClose}
      destroyOnHidden
      footer={(buttons) => (
        <FooterNote note="业务员能看到">{buttons}</FooterNote>
      )}
    >
      <FieldLabel>说明</FieldLabel>
      <Input.TextArea
        value={note}
        onChange={(e) => setNote(e.target.value)}
        autoSize={{ minRows: 2, maxRows: 5 }}
        maxLength={TEXT_MAX}
        showCount
        placeholder="选填"
        aria-label="说明"
      />
    </Modal>
  );
};
