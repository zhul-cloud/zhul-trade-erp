import { Link } from '@umijs/max';
import type { TableColumnsType } from 'antd';
import {
  App,
  Button,
  DatePicker,
  Input,
  InputNumber,
  Modal,
  Segmented,
  Select,
  Table,
} from 'antd';
import dayjs from 'dayjs';
import { Receipt } from 'lucide-react';
import React, { useEffect, useState } from 'react';
import BankAccountLabel from '@/components/BankAccountLabel';
import { Callout } from '@/components/Callout';
import { ErrorState, listEmpty } from '@/components/EmptyState';
import { useFieldErrors } from '@/components/FieldErrors';
import FieldLabel from '@/components/FieldLabel';
import { ACCEPT_PROOF } from '@/pages/finance/payables/components';
import {
  type BankOption,
  bankOptionsApi,
  readBizError,
} from '@/pages/sales/service';
import { AttachmentWall } from '@/pages/warehouse/components';
import type { Attachment } from '@/pages/warehouse/service';
import { useAppTheme } from '@/theme/AppTheme';
import { formatAmount } from '@/utils/format';
import {
  canPay,
  holds,
  isPersonal,
  PAY_SCENARIO,
  payDefault,
} from '@/utils/fundAccount';
import { liveRequests } from '@/utils/liveRequests';
import {
  type PtPending,
  type PtPiece,
  type PtSettlement,
  ptApi,
} from './service';

const num: React.CSSProperties = { fontVariantNumeric: 'tabular-nums' };

/** 计件明细列：审核通过日期、任务编号 · 询盘号、品牌 · 品类、型号数、单价（主栏 664 宽不横向滚动） */
export const pieceColumns = (mute: string): TableColumnsType<PtPiece> => [
  {
    title: '审核通过日期',
    dataIndex: 'approvedDate',
    width: 112,
    render: (v: string) => <span style={num}>{v}</span>,
  },
  {
    title: '任务编号 · 询盘号',
    key: 'task',
    width: 180,
    render: (_, p) => (
      <div>
        <div style={{ fontWeight: 600 }}>{p.taskCode ?? '—'}</div>
        {p.inquiryId ? (
          <Link
            className="zhul-link"
            style={{ fontSize: 12 }}
            to={`/inquiry/customer-inquiries/${p.inquiryId}`}
          >
            {p.inquiryCode}
          </Link>
        ) : null}
      </div>
    ),
  },
  {
    // 不写宽度，吃掉剩余空间：详情主栏（1366 下 664 宽）不横向滚动（ui-design-patterns「单据页」）
    title: '品牌 · 品类',
    key: 'brand',
    ellipsis: true,
    render: (_, p) => [p.brand, p.category].filter(Boolean).join(' · ') || '—',
  },
  {
    title: '型号数',
    dataIndex: 'itemCount',
    width: 72,
    align: 'right',
    render: (v?: number) => (
      <span style={{ ...num, color: v ? undefined : mute }}>{v ?? '—'}</span>
    ),
  },
  {
    title: '单价',
    dataIndex: 'unitPrice',
    width: 100,
    align: 'right',
    render: (v: number) => <span style={num}>{formatAmount(v, 'CNY')}</span>,
  },
];

/** 待结算展开行：这个兼职未结算的每一件（分页） */
export const PiecesTable: React.FC<{
  userId: number;
  from?: string;
  to?: string;
}> = ({ userId, from, to }) => {
  const { palette } = useAppTheme();
  const [page, setPage] = useState(1);
  const [data, setData] = useState<{ total: number; records: PtPiece[] }>();
  /** 取失败时写原因加重试，不显示成「没有计件」（UI-139 第 6 批 C6） */
  const [error, setError] = useState<string>();
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    const { live, cancel } = liveRequests();
    setError(undefined);
    live(ptApi.pieces({ userId, from, to, page, pageSize: 10 }))
      .then(setData)
      .catch((e) => {
        setData({ total: 0, records: [] });
        setError(readBizError(e).message);
      });
    return cancel;
    // retry 只用来触发重新取数
  }, [userId, from, to, page, retry]);
  const cols = pieceColumns(palette.mute);
  return (
    <Table<PtPiece>
      rowKey="id"
      size="middle"
      loading={!data}
      columns={cols}
      dataSource={data?.records ?? []}
      locale={{
        emptyText: listEmpty({
          loading: !data,
          error,
          onRetry: () => {
            setData(undefined);
            setRetry((n) => n + 1);
          },
          compact: true,
          empty: { title: '没有计件' },
        }),
      }}
      pagination={
        (data?.total ?? 0) > 10 && {
          current: page,
          pageSize: 10,
          total: data?.total,
          size: 'small',
          showSizeChanger: false,
          onChange: setPage,
        }
      }
    />
  );
};

/** 计件单价：只影响之后审核通过的任务 */
export const PriceModal: React.FC<{
  open: boolean;
  price?: number;
  onClose: () => void;
  onDone: (price: number) => void;
}> = ({ open, price, onClose, onDone }) => {
  const { message } = App.useApp();
  const [value, setValue] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (open) setValue(price ?? 3);
  }, [open, price]);
  const errs = useFieldErrors({ price: !value && '请填写计件单价' }, open);
  const save = async () => {
    if (!errs.validate() || !value) return;
    setBusy(true);
    try {
      const r = await ptApi.setPrice(value);
      message.success(`计件单价已改为 ${formatAmount(r.price, 'CNY')}`);
      onDone(r.price);
    } catch (e) {
      message.error(readBizError(e).message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal
      open={open}
      title="计件单价"
      width={420}
      onCancel={onClose}
      okText="保存"
      confirmLoading={busy}
      onOk={save}
    >
      <FieldLabel required>每个询价任务</FieldLabel>
      <InputNumber
        style={{ width: '100%' }}
        prefix="CNY"
        min={0.01}
        max={9999}
        precision={2}
        value={value}
        onChange={setValue}
        status={errs.status('price')}
        aria-label="计件单价"
      />
      {errs.error('price')}
      <Callout style={{ marginTop: 12 }}>
        只影响之后审核通过的任务；已记下的计件按原价
      </Callout>
    </Modal>
  );
};

/** 结算一个兼职：选截止日，确认件数与金额，填付款信息与转账凭证，生成结算单与私对私费用单 */
export const SettleModal: React.FC<{
  person?: PtPending;
  onClose: () => void;
  onDone: (s: PtSettlement) => void;
}> = ({ person, onClose, onDone }) => {
  const { message } = App.useApp();
  const { palette } = useAppTheme();
  const open = !!person;
  const [cutoff, setCutoff] = useState(dayjs());
  const [summary, setSummary] = useState<PtPending | null>();
  /** 计件、付款账户取失败的原因：就地写原因加重试，不说成「没有计件」「没有账户，去添加」（UI-139 第 6 批 C6） */
  const [summaryError, setSummaryError] = useState<string>();
  const [accountsError, setAccountsError] = useState<string>();
  const [retry, setRetry] = useState(0);
  const [payDate, setPayDate] = useState(dayjs());
  const [accounts, setAccounts] = useState<BankOption[]>([]);
  const [bankId, setBankId] = useState<number>();
  const [channel, setChannel] = useState(1);
  const [name, setName] = useState('');
  const [no, setNo] = useState('');
  const [fromNo, setFromNo] = useState<string>();
  const [files, setFiles] = useState<Attachment[]>([]);
  const [remark, setRemark] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!person) return undefined;
    const { live, cancel } = liveRequests();
    // 默认结算到最晚一件的日期（不晚于今天），这个兼职的计件一次结清
    setCutoff(person.lastDate ? dayjs(person.lastDate) : dayjs());
    setPayDate(dayjs());
    setFiles([]);
    setRemark('');
    setChannel(1);
    setName(person.userName);
    setNo('');
    setFromNo(undefined);
    setAccountsError(undefined);
    live(bankOptionsApi.options())
      .then((list) => {
        // 兼职结算用个人账户付人民币，默认「兼职结算」的默认账户（openspec fund-accounts）
        const priv = list.filter(
          (a) => canPay(a) && isPersonal(a) && holds(a, 'CNY'),
        );
        setAccounts(priv);
        setBankId((payDefault(priv, PAY_SCENARIO.PART_TIME) ?? priv[0])?.id);
        // 上次的收款人只用来预填，取不到照常手填
        return live(ptApi.lastPayee(person.userId)).catch(() => undefined);
      })
      .then((last) => {
        if (!last) return;
        setChannel(last.payeeChannel);
        setName(last.payeeAccountName);
        setNo(last.payeeAccountNo);
        setFromNo(last.settleNo);
        if (last.bankAccountId) setBankId(last.bankAccountId);
      })
      .catch((e) => setAccountsError(readBizError(e).message));
    return cancel;
    // retry 只用来触发重新取数
  }, [person, retry]);

  // 截止日变化时重算件数与金额
  useEffect(() => {
    if (!person) return undefined;
    const { live, cancel } = liveRequests();
    setSummary(undefined);
    setSummaryError(undefined);
    live(
      ptApi.pending({ userId: person.userId, to: cutoff.format('YYYY-MM-DD') }),
    )
      .then((list) => setSummary(list[0] ?? null))
      .catch((e) => setSummaryError(readBizError(e).message));
    return cancel;
    // retry 只用来触发重新取数
  }, [person, cutoff, retry]);

  const errs = useFieldErrors(
    {
      bank: !bankId && '请选择我方付款账户',
      name: !name.trim() && '请填写对方户名',
      no: !no.trim() && '请填写对方账号',
      files: files.length === 0 && '请上传转账凭证',
    },
    open,
  );
  const save = async () => {
    if (!person || !summary || !errs.validate() || !bankId) return;
    setBusy(true);
    try {
      const s = await ptApi.settle({
        userId: person.userId,
        cutoff: cutoff.format('YYYY-MM-DD'),
        expectedCount: summary.pieceCount,
        expectedAmount: Number(summary.amount),
        payDate: payDate.format('YYYY-MM-DD'),
        bankAccountId: bankId,
        payeeChannel: channel,
        payeeAccountName: name.trim(),
        payeeAccountNo: no.trim(),
        attachmentIds: files.map((f) => f.id),
        remark: remark.trim() || undefined,
      });
      onDone(s);
    } catch (e) {
      message.error(readBizError(e).message);
    } finally {
      setBusy(false);
    }
  };

  const grid2: React.CSSProperties = {
    display: 'grid',
    gridTemplateColumns: 'repeat(2, minmax(0, 1fr))',
    gap: 16,
  };
  return (
    <Modal
      open={open}
      width={600}
      title={`结算 · ${person?.userName ?? ''}`}
      onCancel={onClose}
      footer={
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <span
            style={{
              flex: 1,
              minWidth: 0,
              display: 'inline-flex',
              alignItems: 'center',
              gap: 6,
              fontSize: 12,
              color: palette.mute,
              textAlign: 'left',
            }}
          >
            <Receipt size={14} aria-hidden style={{ flex: 'none' }} />
            保存后生成私对私费用单（人员工资 · 公共）
          </span>
          <Button onClick={onClose}>取消</Button>
          <Button
            type="primary"
            loading={busy}
            disabled={!summary}
            onClick={save}
          >
            结算
          </Button>
        </div>
      }
    >
      <div style={{ display: 'grid', gap: 16 }}>
        <div
          style={{
            ...grid2,
            gridTemplateColumns: '200px minmax(0, 1fr)',
            alignItems: 'end',
          }}
        >
          <div>
            <FieldLabel required>结算到</FieldLabel>
            <DatePicker
              style={{ width: '100%' }}
              value={cutoff}
              allowClear={false}
              disabledDate={(d) => d.isAfter(dayjs(), 'day')}
              onChange={(d) => d && setCutoff(d)}
              aria-label="结算到"
            />
          </div>
          <div
            style={{
              display: 'flex',
              gap: 20,
              padding: '8px 16px',
              borderRadius: 8,
              background: palette.inset,
              minHeight: 54,
              alignItems: 'center',
              whiteSpace: 'nowrap',
            }}
          >
            {summaryError ? (
              <ErrorState
                compact
                message={`计件没能算出：${summaryError}`}
                onRetry={() => setRetry((n) => n + 1)}
              />
            ) : summary === undefined ? (
              <span style={{ color: palette.mute }}>计算中…</span>
            ) : summary === null ? (
              <span style={{ color: palette.mute }}>
                这天及之前没有待结算的计件
              </span>
            ) : (
              <>
                <div>
                  <div style={{ fontSize: 12, color: palette.mute }}>件数</div>
                  <b style={{ ...num, fontSize: 16, color: palette.ink }}>
                    {summary.pieceCount}
                  </b>
                </div>
                <div>
                  <div style={{ fontSize: 12, color: palette.mute }}>金额</div>
                  <b style={{ ...num, fontSize: 16, color: palette.ink }}>
                    {formatAmount(summary.amount, 'CNY')}
                  </b>
                </div>
                <div>
                  <div style={{ fontSize: 12, color: palette.mute }}>期间</div>
                  <span style={{ ...num, color: palette.ink }}>
                    {summary.firstDate?.slice(5)} ～ {cutoff.format('MM-DD')}
                  </span>
                </div>
              </>
            )}
          </div>
        </div>
        <div style={grid2}>
          <div>
            <FieldLabel required>付款日期</FieldLabel>
            <DatePicker
              style={{ width: '100%' }}
              value={payDate}
              allowClear={false}
              disabledDate={(d) => d.isAfter(dayjs(), 'day')}
              onChange={(d) => d && setPayDate(d)}
              aria-label="付款日期"
            />
          </div>
          <div>
            <FieldLabel required>我方付款账户</FieldLabel>
            <Select
              style={{ width: '100%' }}
              status={errs.status('bank')}
              value={bankId}
              onChange={setBankId}
              placeholder="选择个人账户"
              aria-label="我方付款账户"
              options={accounts.map((a) => ({
                value: a.id,
                label: <BankAccountLabel account={a} name />,
              }))}
              notFoundContent={
                accountsError ? (
                  <ErrorState
                    compact
                    message={`付款账户没能加载：${accountsError}`}
                    onRetry={() => setRetry((n) => n + 1)}
                  />
                ) : (
                  '没有人民币个人账户，请先在「资金账户」里添加'
                )
              }
            />
            {errs.error('bank')}
          </div>
        </div>
        <div style={grid2}>
          <div>
            <FieldLabel required>对方收款方式</FieldLabel>
            <Segmented<number>
              block
              value={channel}
              onChange={setChannel}
              aria-label="对方收款方式"
              options={[
                { label: '支付宝', value: 1 },
                { label: '微信', value: 2 },
                { label: '银行卡', value: 3 },
              ]}
            />
          </div>
          <div>
            <FieldLabel required>户名</FieldLabel>
            <Input
              status={errs.status('name')}
              value={name}
              maxLength={50}
              onChange={(e) => setName(e.target.value)}
              aria-label="对方户名"
            />
            {errs.error('name')}
          </div>
        </div>
        <div>
          <FieldLabel required>账号</FieldLabel>
          <Input
            status={errs.status('no')}
            value={no}
            maxLength={50}
            onChange={(e) => setNo(e.target.value)}
            placeholder={channel === 3 ? '银行卡号' : '手机号或账号'}
            aria-label="对方账号"
          />
          {errs.error('no') ??
            (fromNo && (
              <div style={{ marginTop: 4, fontSize: 12, color: palette.mute }}>
                按上次结算（{fromNo}）带出，可以改
              </div>
            ))}
        </div>
        <div>
          <FieldLabel required>转账凭证</FieldLabel>
          <AttachmentWall
            ownerType="PART_TIME"
            value={files}
            onChange={setFiles}
            max={10}
            accept={ACCEPT_PROOF}
          />
          {errs.error('files')}
        </div>
        <div>
          <FieldLabel>备注（选填）</FieldLabel>
          <Input
            value={remark}
            maxLength={500}
            onChange={(e) => setRemark(e.target.value)}
            aria-label="备注"
          />
        </div>
      </div>
    </Modal>
  );
};
