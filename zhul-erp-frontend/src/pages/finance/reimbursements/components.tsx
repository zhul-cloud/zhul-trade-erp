import { Link } from '@umijs/max';
import { App, DatePicker, Input, Modal, Segmented, Select, Space } from 'antd';
import dayjs, { type Dayjs } from 'dayjs';
import React, { useEffect, useMemo, useState } from 'react';
import BankAccountLabel from '@/components/BankAccountLabel';
import { useFieldErrors } from '@/components/FieldErrors';
import FieldLabel from '@/components/FieldLabel';
import { Pill } from '@/pages/inquiry/shared/components';
import type { Tone } from '@/pages/inquiry/shared/constants';
import {
  type BankOption,
  bankOptionsApi,
  readBizError,
} from '@/pages/sales/service';
import { AttachmentWall } from '@/pages/warehouse/components';
import type { Attachment } from '@/pages/warehouse/service';
import { useAppTheme } from '@/theme/AppTheme';
import { attrTone } from '@/theme/palette';
import { formatAmount } from '@/utils/format';
import {
  canPay,
  holds,
  isPersonal,
  isPlatform,
  PAY_SCENARIO,
  payDefault,
} from '@/utils/fundAccount';
import { ACCEPT_PROOF } from '../payables/components';
import {
  type AdvanceItem,
  BX_STATUS,
  ITEM,
  ITEM_NAMES,
  type Reimbursement,
  reimburseApi,
} from './service';

export const num: React.CSSProperties = { fontVariantNumeric: 'tabular-nums' };
// 报销明细的来源是取值固定的属性：用属性色，不用状态色（D75）
export const ITEM_TONE: Record<number, Tone> = {
  1: attrTone(0),
  2: attrTone(1),
  3: attrTone(2),
  4: attrTone(3),
  5: attrTone(4),
};
export const STATUS_META: Record<number, { label: string; tone: Tone }> = {
  [BX_STATUS.PENDING]: { label: '待付款', tone: 'orange' },
  [BX_STATUS.PAID]: { label: '已报销', tone: 'green' },
  [BX_STATUS.WITHDRAWN]: { label: '已撤回', tone: 'mute' },
};
/** 报销付款默认账户：先取「报销」的默认账户（同一分类），再取该分类第一个 */
const pickFor = (list: BankOption[], method: number) => {
  const own = list.filter((a) => isPersonal(a) === (method === 3));
  return (payDefault(own, PAY_SCENARIO.REIMBURSE) ?? own[0])?.id;
};

export const keyOf = (i: AdvanceItem) => `${i.sourceType}:${i.sourceId}`;

/** 来源单号：单据类型标签 + 单号 */
export const sourceCell = (_: unknown, i: AdvanceItem) => (
  <span style={{ whiteSpace: 'nowrap' }}>
    <Pill tone={ITEM_TONE[i.sourceType]}>{ITEM_NAMES[i.sourceType]}</Pill>{' '}
    {(i.sourceType === ITEM.PAYMENT || i.sourceType === ITEM.REFUND) &&
    i.sourceNo ? (
      <Link
        to={`/finance/payments/${i.sourceId}`}
        className="zhul-link zhul-link-doc"
      >
        {i.sourceNo}
      </Link>
    ) : i.sourceType === ITEM.EXPENSE && i.sourceNo ? (
      <Link
        to={`/finance/expenses/${i.sourceId}`}
        className="zhul-link zhul-link-doc"
      >
        {i.sourceNo}
      </Link>
    ) : i.sourceType === ITEM.RETURN_FREIGHT && i.sourceNo ? (
      <Link
        to={`/purchase/returns/${i.sourceId}`}
        className="zhul-link zhul-link-doc"
      >
        {i.sourceNo}
      </Link>
    ) : (
      i.sourceNo || '—'
    )}
  </span>
);
export const StatusPill: React.FC<{ status: number }> = ({ status }) => {
  const m = STATUS_META[status];
  return m ? <Pill tone={m.tone}>{m.label}</Pill> : null;
};

/** 财务登记报销已付 */
export const PayModal: React.FC<{
  /** 一张为单张登记，多张为批量登记 */
  targets?: Reimbursement[];
  onClose: () => void;
  onDone: () => void;
}> = ({ targets, onClose, onDone }) => {
  const { message } = App.useApp();
  const { palette } = useAppTheme();
  const target = targets?.length ? targets : undefined;
  const batch = (target?.length ?? 0) > 1;
  const sum = (target ?? []).reduce((s, r) => s + r.totalAmount, 0);
  // 按报销人分组，组内按编号
  const groups = useMemo(() => {
    const m = new Map<string, Reimbursement[]>();
    for (const r of target ?? []) {
      const k = r.applicantName;
      m.set(k, [...(m.get(k) ?? []), r]);
    }
    return [...m.entries()];
  }, [target]);
  const [accounts, setAccounts] = useState<BankOption[]>([]);
  const [accountId, setAccountId] = useState<number>();
  /** 1-公司对公、3-私对私（法人等个人账户付给员工） */
  const [method, setMethod] = useState(1);
  const [date, setDate] = useState<Dayjs>(dayjs());
  const [files, setFiles] = useState<Attachment[]>([]);
  const [remark, setRemark] = useState('');
  const [saving, setSaving] = useState(false);
  useEffect(() => {
    if (!target) return;
    setMethod(1);
    setDate(dayjs());
    setFiles([]);
    setRemark('');
    bankOptionsApi
      .options()
      .then((list) => {
        // 报销只用人民币银行卡付（不能用支付宝、微信余额、平台账户，openspec fund-accounts D12）
        const ok = list.filter(
          (a) =>
            canPay(a) &&
            holds(a, 'CNY') &&
            !isPlatform(a) &&
            (a.payChannel ?? 1) === 1,
        );
        setAccounts(ok);
        setAccountId(pickFor(ok, 1));
      })
      .catch(() => setAccounts([]));
  }, [target]);
  const errs = useFieldErrors(
    {
      account: !accountId && '请选择付款账户',
      files: files.length === 0 && '请上传转账截图',
    },
    target,
  );
  const submit = async () => {
    if (!errs.validate() || !target || !accountId) return;

    setSaving(true);
    try {
      const body = {
        method,
        bankAccountId: accountId,
        payDate: date.format('YYYY-MM-DD'),
        attachmentIds: files.map((f) => f.id),
        remark: remark.trim() || undefined,
      };
      if (batch) {
        await reimburseApi.batchPay({
          ...body,
          ids: target.map((r) => r.id),
        });
        message.success(`已登记 ${target.length} 张报销单已付`);
      } else {
        await reimburseApi.pay(target[0].id, body);
        message.success('已登记已付');
      }
      onDone();
      onClose();
    } catch (e) {
      message.error(readBizError(e).message);
    } finally {
      setSaving(false);
    }
  };
  return (
    <Modal
      open={!!target}
      title={
        batch
          ? `批量登记已付 · ${target?.length} 张 · ${formatAmount(sum, 'CNY')}`
          : `登记已付 · ${target?.[0].reimburseNo ?? ''} · ${formatAmount(target?.[0].totalAmount, 'CNY')}`
      }
      // 按钮与打开它的「登记已付」同名（UI-139 第 6 批 C16）
      okText={batch ? `登记已付（${target?.length} 张）` : '登记已付'}
      confirmLoading={saving}
      onOk={submit}
      onCancel={onClose}
      destroyOnHidden
    >
      <Space orientation="vertical" size={12} style={{ width: '100%' }}>
        {batch && (
          <div
            style={{
              padding: '6px 14px',
              borderRadius: 10,
              background: palette.inset,
              maxHeight: 220,
              overflowY: 'auto',
            }}
          >
            {groups.map(([who, list]) => (
              <div key={who} style={{ padding: '8px 0' }}>
                <div
                  style={{ display: 'flex', justifyContent: 'space-between' }}
                >
                  <b>
                    {who} · {list.length} 张
                  </b>
                  <b style={num}>
                    {formatAmount(
                      list.reduce((s, r) => s + r.totalAmount, 0),
                      'CNY',
                    )}
                  </b>
                </div>
                {list.map((r) => (
                  <div
                    key={r.id}
                    style={{ ...num, fontSize: 12, color: palette.sub }}
                  >
                    {r.reimburseNo} {formatAmount(r.totalAmount, 'CNY')}
                  </div>
                ))}
              </div>
            ))}
          </div>
        )}
        <div>
          <FieldLabel required>付款方式</FieldLabel>
          <Segmented<number>
            aria-label="付款方式"
            value={method}
            onChange={(m) => {
              setMethod(m);
              setAccountId(pickFor(accounts, m));
            }}
            options={[
              { label: '公司对公', value: 1 },
              { label: '私对私', value: 3 },
            ]}
          />
        </div>
        <div>
          <FieldLabel required>付款账户</FieldLabel>
          <Select
            status={errs.status('account')}
            aria-label="付款账户"
            style={{ width: '100%' }}
            value={accountId}
            onChange={setAccountId}
            placeholder={method === 3 ? '选择个人银行卡' : '选择公司账户'}
            notFoundContent={`没有${method === 3 ? '个人' : '公司'}的人民币银行卡，请先在「资金账户」里添加`}
            options={accounts
              .filter((a) => isPersonal(a) === (method === 3))
              .map((a) => ({
                value: a.id,
                label: <BankAccountLabel account={a} name />,
              }))}
          />
          {errs.error('account')}
        </div>
        <div>
          <FieldLabel required>付款日期</FieldLabel>
          <DatePicker
            value={date}
            onChange={(d) => d && setDate(d)}
            disabledDate={(d) => d.isAfter(dayjs(), 'day')}
            allowClear={false}
          />
        </div>
        <div>
          <FieldLabel required>转账截图</FieldLabel>
          <AttachmentWall
            ownerType="REIMBURSE"
            value={files}
            onChange={setFiles}
            max={10}
            accept={ACCEPT_PROOF}
          />
          {errs.error('files')}
        </div>
        {batch && (
          <div style={{ fontSize: 12, color: palette.mute }}>
            截图会挂到每张报销单上；确认后每张报销单各生成一张报销付款单
          </div>
        )}
        <Input
          placeholder="说明（选填）"
          value={remark}
          onChange={(e) => setRemark(e.target.value)}
          maxLength={500}
        />
      </Space>
    </Modal>
  );
};
