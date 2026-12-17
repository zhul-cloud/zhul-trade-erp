import type { SelectProps, UploadFile } from 'antd';
import {
  Alert,
  App,
  Button,
  Checkbox,
  DatePicker,
  Divider,
  Input,
  InputNumber,
  Modal,
  Radio,
  Select,
  Skeleton,
  Upload,
} from 'antd';
import dayjs from 'dayjs';
import {
  ChevronDown,
  ChevronUp,
  CircleCheck,
  Download,
  FileImage,
  FileSpreadsheet,
  FileText,
  LoaderCircle,
  Lock,
  Send,
  TriangleAlert,
  WandSparkles,
} from 'lucide-react';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import BankAccountLabel from '@/components/BankAccountLabel';
import { Dropzone, limitFiles } from '@/components/Dropzone';
import { EmptyState, ErrorState } from '@/components/EmptyState';
import { useFieldErrors } from '@/components/FieldErrors';
import FieldLabel from '@/components/FieldLabel';
import { HelpTip } from '@/components/ListLayout';
import { useCountries } from '@/pages/product/components/useCountries';
import { searchCustomers } from '@/services/zhul/masterdata';
import { useAppTheme } from '@/theme/AppTheme';
import { choiceCard } from '@/theme/selection';
import { useBusinessUnits } from '@/utils/businessUnit';
import { formatAmount, formatRate } from '@/utils/format';
import {
  canReceive,
  coversUnit,
  holds,
  receiveDefault,
} from '@/utils/fundAccount';
import { liveRequests } from '@/utils/liveRequests';
import { useBusy } from '@/utils/useBusy';
import { CHANNEL, KIND, PartyAddress, Pill } from '../components';
import {
  type BankOption,
  bankOptionsApi,
  type CandidateQuotation,
  type Party,
  type PartyOption,
  type Pi,
  piApi,
  type Receipt,
  type ReceiptOwner,
  type ReceiptResult,
  readBizError,
} from '../service';
import { fxEstimateText, PaymentMethodSelect } from './receiptDialogs';
import {
  deviationTooLarge,
  isRmbAccount,
  rateDeviation,
  rmbRate,
} from './rmbReceipt';
import { defaultSlipAmount } from './slipAmount';
import {
  confirmFeeError,
  prefillFromSlip,
  slipFeeCurrency,
  slipFeeError,
} from './slipFee';

const num: React.CSSProperties = { fontVariantNumeric: 'tabular-nums' };

// ---------------------------------------------------------------- 导出

type Format = 'xlsx' | 'pdf' | 'jpg';
const CHANNEL_OF = {
  xlsx: CHANNEL.EXCEL,
  pdf: CHANNEL.PDF,
  jpg: CHANNEL.IMAGE,
} as const;

export const ExportModal: React.FC<{
  pi?: Pi;
  open: boolean;
  onClose: () => void;
  onExported: (channel: number) => void;
}> = ({ pi, open, onClose, onExported }) => {
  const { message } = App.useApp();
  const { palette } = useAppTheme();
  const [format, setFormat] = useState<Format>('pdf');
  const [available, setAvailable] = useState<boolean>();
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!open) return;
    piApi
      .converterStatus()
      .then((r) => {
        setAvailable(r.available);
        setFormat(r.available ? 'pdf' : 'xlsx');
      })
      .catch(() => setAvailable(false));
  }, [open]);

  const options: {
    key: Format;
    icon: React.ReactNode;
    title: string;
    desc: string;
  }[] = [
    {
      key: 'xlsx',
      icon: <FileSpreadsheet size="1em" />,
      title: 'Excel',
      desc: '保留抬头、Logo、公章与公式，下载后可以自己修改',
    },
    {
      key: 'pdf',
      icon: <FileText size="1em" />,
      title: 'PDF',
      desc: 'A4，已压缩，适合邮件或聊天发送',
    },
    {
      key: 'jpg',
      icon: <FileImage size="1em" />,
      title: '图片（JPG）',
      desc: '多页纵向拼成一张，宽 1600 像素',
    },
  ];

  const run = async () => {
    if (!pi) return;
    setBusy(true);
    try {
      await piApi.exportFile(
        pi.id,
        format,
        `${pi.piNo}.${format}`,
        pi.version.versionNo,
      );
      onExported(CHANNEL_OF[format]);
    } catch (e) {
      message.error((e as Error).message || readBizError(e).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      open={open}
      onCancel={onClose}
      width={560}
      title="导出 PI"
      footer={[
        <Button key="cancel" onClick={onClose}>
          取消
        </Button>,
        <Button
          key="ok"
          type="primary"
          icon={<Download size="1em" />}
          loading={busy}
          onClick={run}
        >
          {format === 'xlsx' ? '下载 Excel' : '导出'}
        </Button>,
      ]}
    >
      {available === false && (
        <Alert
          type="warning"
          showIcon
          icon={<TriangleAlert size="1em" />}
          title="PDF / 图片暂时无法生成，可以先下载 Excel"
          style={{ marginBottom: 12 }}
        />
      )}
      <Radio.Group
        value={format}
        onChange={(e) => setFormat(e.target.value)}
        style={{ display: 'grid', gap: 10, width: '100%' }}
      >
        {options.map((o) => {
          const disabled = o.key !== 'xlsx' && available === false;
          const active = format === o.key;
          return (
            <Radio
              key={o.key}
              value={o.key}
              disabled={disabled}
              style={{
                margin: 0,
                padding: '12px 16px',
                borderRadius: 12,
                width: '100%',
                ...choiceCard(palette, active, { bg: palette.inset }),
              }}
            >
              <span
                style={{
                  display: 'inline-flex',
                  gap: 12,
                  alignItems: 'center',
                }}
              >
                <span
                  style={{
                    fontSize: 18,
                    color: disabled ? palette.mute : palette.link,
                  }}
                >
                  {o.icon}
                </span>
                <span>
                  <span
                    style={{
                      display: 'block',
                      fontWeight: 600,
                      color: disabled ? palette.mute : palette.ink,
                    }}
                  >
                    {o.title}
                  </span>
                  <span style={{ fontSize: 12, color: palette.mute }}>
                    {disabled ? '暂时不可用' : o.desc}
                  </span>
                </span>
              </span>
            </Radio>
          );
        })}
      </Radio.Group>
      {busy && format !== 'xlsx' && (
        <div style={{ marginTop: 12, color: palette.link, fontSize: 13 }}>
          <LoaderCircle size="1em" className="zhul-spin" /> 正在生成{' '}
          {format === 'pdf' ? 'PDF' : '图片'}
          …（首次约 3–10 秒）
        </div>
      )}
      <div style={{ marginTop: 12, fontSize: 12, color: palette.mute }}>
        导出文件不含采购成本价、毛利率、净利润，也不显示版本号；银行信息取 PI
        上选的收款账户。
      </div>
    </Modal>
  );
};

/** 文件下载后询问是否标为已发送 */
export const SentPromptModal: React.FC<{
  pi?: Pi;
  channel?: number;
  onClose: () => void;
  onConfirm: (channel: number) => void | Promise<void>;
}> = ({ pi, channel, onClose, onConfirm }) => {
  const [sending, runSend] = useBusy();
  const { palette } = useAppTheme();
  const editing = !!pi?.editable;
  const revising = editing && (pi?.currentVersionNo ?? 0) > 0;
  return (
    <Modal
      open={channel != null && !!pi && pi.status !== 4}
      onCancel={onClose}
      width={480}
      title={
        <span>
          <CircleCheck
            size="1em"
            style={{ color: palette.green, marginRight: 8 }}
          />
          文件已下载
        </span>
      }
      footer={[
        <Button key="later" onClick={onClose}>
          稍后再说
        </Button>,
        <Button
          key="ok"
          type="primary"
          icon={<Send size="1em" />}
          loading={sending}
          onClick={runSend(async () => {
            if (channel != null) await onConfirm(channel);
          })}
        >
          {editing
            ? revising
              ? `发送 Rev.${pi?.editingVersionNo}`
              : '标为已发送'
            : '记一次发送'}
        </Button>,
      ]}
    >
      {editing ? (
        <p style={{ color: palette.sub }}>
          {revising
            ? `已经把修改后的 PI 发给客户了吗？发送后 Rev.${pi?.editingVersionNo} 成为当前有效版本，内容锁定。`
            : '已经把 PI 发给客户了吗？标为「已发送」后内容锁定；之后客户要改，点「修改」出新版本，PI 编号不变。'}
        </p>
      ) : (
        <p style={{ color: palette.sub }}>
          这张 PI 已发送过，要再记一次发送吗？
        </p>
      )}
    </Modal>
  );
};

// ---------------------------------------------------------------- 买方 / 收货人

export const PartyModal: React.FC<{
  piId: number;
  /** 3-发票抬头（买方）、1-收货人 */
  type: 1 | 3;
  open: boolean;
  value?: Party | null;
  /** PI 的客户：买方默认从这个客户的档案里选 */
  customer: { id: number; name: string };
  /** 当前买方：收货人可一键设为「同买方」 */
  buyer?: Party | null;
  onClose: () => void;
  onOk: (party: Party | null, saveToCustomer: boolean) => void;
}> = ({ piId, type, open, value, customer, buyer, onClose, onOk }) => {
  const { palette } = useAppTheme();
  const { zhOf } = useCountries();
  const [options, setOptions] = useState<PartyOption[]>();
  const [mode, setMode] = useState<'pick' | 'edit'>('pick');
  /** 选中项在 options 中的下标（客户注册信息没有 partyId） */
  const [selected, setSelected] = useState<number | null>();
  const [form, setForm] = useState<Party>({ name: '' });
  const [save, setSave] = useState(false);
  const [customerId, setCustomerId] = useState(customer.id);
  const [customerOptions, setCustomerOptions] = useState<
    { value: number; label: string }[]
  >([{ value: customer.id, label: customer.name }]);
  const title = type === 3 ? '买方（发票抬头 Bill To）' : '收货人（Consignee）';

  useEffect(() => {
    if (open) setCustomerId(customer.id);
  }, [open, customer.id]);

  useEffect(() => {
    if (!open) return undefined;
    const { live, cancel } = liveRequests();
    setSave(false);
    setOptions(undefined);
    setForm(value ? { ...value } : { name: '' });
    const otherCustomer = customerId !== customer.id;
    live(piApi.parties(piId, otherCustomer ? customerId : undefined))
      .then((list) => {
        const own = list.filter((p) => p.partyType === type);
        setOptions(own);
        const hit = value?.partyId
          ? own.findIndex((o) => o.partyId === value.partyId)
          : -1;
        setSelected(hit >= 0 ? hit : otherCustomer && own.length ? 0 : null);
        setMode(
          own.length === 0 || (!otherCustomer && value && !value.partyId)
            ? 'edit'
            : 'pick',
        );
      })
      .catch(() => {
        setOptions([]);
        setMode('edit');
      });
    return cancel;
  }, [open, piId, type, value, customerId, customer.id]);

  const findCustomers = (keyword: string) =>
    searchCustomers(keyword)
      .then((list) =>
        setCustomerOptions(
          list.map((c) => ({
            value: c.id,
            label: [c.displayName || c.name, zhOf(c.country)]
              .filter(Boolean)
              .join(' · '),
          })),
        ),
      )
      .catch(() => undefined);

  const submit = () => {
    if (mode === 'pick') {
      const p = selected == null ? undefined : options?.[selected];
      if (!p) return;
      // 客户注册信息不是单证主体，按「本次新填」处理，可勾选存到客户档案
      onOk({ ...p, partyId: p.registration ? null : p.partyId }, false);
    } else {
      onOk({ ...form, partyId: null }, save);
    }
  };

  const field = (
    key: keyof Party,
    text: string,
    placeholder?: string,
    span = 1,
  ) => (
    <div style={{ gridColumn: `span ${span}` }}>
      <FieldLabel>{text}</FieldLabel>
      <Input
        value={(form[key] as string) ?? ''}
        placeholder={placeholder}
        onChange={(e) => setForm({ ...form, [key]: e.target.value })}
        aria-label={text}
      />
    </div>
  );

  return (
    <Modal
      open={open}
      onCancel={onClose}
      width={680}
      title={`选择${title}`}
      footer={[
        type === 1 && (
          <Button
            key="clear"
            style={{ float: 'left' }}
            onClick={() => onOk(null, false)}
          >
            不显示收货人
          </Button>
        ),
        type === 1 && buyer && (
          <Button
            key="same"
            style={{ float: 'left' }}
            onClick={() => onOk({ ...buyer, partyId: null }, false)}
          >
            同买方
          </Button>
        ),
        <Button key="cancel" onClick={onClose}>
          取消
        </Button>,
        <Button
          key="ok"
          type="primary"
          disabled={mode === 'pick' ? selected == null : !form.name?.trim()}
          onClick={submit}
        >
          确定
        </Button>,
      ]}
    >
      {type === 3 && (
        <div style={{ marginBottom: 12 }}>
          <FieldLabel>客户（可选自己负责的其他客户，如母公司付款）</FieldLabel>
          <Select
            showSearch={{ filterOption: false, onSearch: findCustomers }}
            style={{ width: '100%' }}
            value={customerId}
            options={customerOptions}
            onFocus={() => customerOptions.length <= 1 && findCustomers('')}
            onChange={(v) => setCustomerId(v)}
            aria-label="买方客户"
          />
        </div>
      )}
      <Radio.Group
        value={mode}
        onChange={(e) => setMode(e.target.value)}
        optionType="button"
        options={[
          {
            value: 'pick',
            label: '从客户档案选',
            disabled: options?.length === 0,
          },
          { value: 'edit', label: '直接填写' },
        ]}
        style={{ marginBottom: 16 }}
      />
      {!options ? (
        <Skeleton active paragraph={{ rows: 4 }} />
      ) : mode === 'pick' ? (
        <div
          style={{ display: 'grid', gap: 8, maxHeight: 420, overflow: 'auto' }}
        >
          {options.map((o, idx) => {
            const active = selected === idx;
            return (
              <button
                type="button"
                key={o.partyId ?? `reg-${idx}`}
                onClick={() => setSelected(idx)}
                style={{
                  all: 'unset',
                  cursor: 'pointer',
                  padding: '12px 14px',
                  borderRadius: 12,
                  ...choiceCard(palette, active, { bg: palette.inset }),
                }}
              >
                <div
                  style={{
                    display: 'flex',
                    gap: 8,
                    alignItems: 'center',
                    fontWeight: 600,
                    color: palette.ink,
                  }}
                >
                  {o.name}
                  {o.isDefault && <Pill tone="gray">默认</Pill>}
                  {o.registration && <Pill tone="gray">客户注册信息</Pill>}
                </div>
                <PartyAddress
                  party={o}
                  style={{ fontSize: 12, color: palette.sub, marginTop: 2 }}
                />
                <div style={{ fontSize: 12, color: palette.mute }}>
                  {[
                    o.taxId && `TAX ID ${o.taxId}`,
                    o.contact && `Attn: ${o.contact}`,
                    o.phone,
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                </div>
              </button>
            );
          })}
        </div>
      ) : (
        <>
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(2, minmax(0, 1fr))',
              gap: 12,
            }}
          >
            {field(
              'name',
              '公司名称（英文）',
              'ACROBOT TECHNOLOGIES PRIVATE LIMITED',
              2,
            )}
            {field(
              'address',
              '详细地址',
              'SHED NO 107, KRISHNA INDUSTRIAL PARK',
              2,
            )}
            {field('city', '城市')}
            {field('country', '国家')}
            {field('taxId', '税号')}
            {field('contact', '联系人')}
            {field('phone', '电话')}
            {field('email', '邮箱')}
          </div>
          <Checkbox
            checked={save}
            onChange={(e) => setSave(e.target.checked)}
            style={{ marginTop: 16 }}
          >
            保存到客户档案（作为{type === 3 ? '发票抬头' : '收货人'}，下次开 PI
            可以直接选）
          </Checkbox>
        </>
      )}
    </Modal>
  );
};

// ---------------------------------------------------------------- 收款账户

/**
 * 收款账户选项（openspec fund-accounts）：只列用于收款、持有单据币种的账户；一个账户可以有多个币种，
 * 这里把 currencyCode 换成这张单据用到的币种，isDefault 换成「银行转账」的默认账户。
 * withRmb 时外币单据另列只有人民币的账户（人民币收款，openspec rmb-wallet-receipt）；
 * pi 时只列填了收款信息的账户（能印在 PI 上）。
 */
export const useBankOptions = (
  currency?: string,
  opts?: { withRmb?: boolean; pi?: boolean },
) => {
  const [list, setList] = useState<BankOption[]>([]);
  const withRmb = !!opts?.withRmb;
  const piOnly = !!opts?.pi;
  useEffect(() => {
    bankOptionsApi
      .options()
      .then(setList)
      // lint-ui-ignore swallow-error: 下拉选项取不到时选项为空，不影响主流程
      .catch(() => setList([]));
  }, []);
  return useMemo(
    () =>
      list
        .filter(canReceive)
        .filter(
          (b) =>
            !piOnly ||
            (!!b.accountNo &&
              !!b.bankName &&
              b.payChannel !== 2 &&
              b.payChannel !== 3),
        )
        .flatMap((b): BankOption[] => {
          const isDefault = !!b.receiveMethods?.includes('TT');
          if (!currency) return [b];
          if (holds(b, currency))
            return [{ ...b, currencyCode: currency, isDefault }];
          if (withRmb && currency !== 'CNY' && holds(b, 'CNY'))
            return [{ ...b, currencyCode: 'CNY', isDefault: false }];
          return [];
        }),
    [list, currency, withRmb, piOnly],
  );
};

// ---------------------------------------------------------------- 上传水单

export const SLIP_TYPES = ['image/jpeg', 'image/png', 'application/pdf'];

export const SlipModal = <T extends ReceiptResult>({
  owner: pi,
  open,
  onClose,
  onDone,
}: {
  /** 收款归属：PI 或手动创建的订单 */
  owner?: ReceiptOwner<T>;
  open: boolean;
  onClose: () => void;
  onDone: (res: T) => void;
}) => {
  const { message } = App.useApp();
  const { palette } = useAppTheme();
  const [files, setFiles] = useState<UploadFile[]>([]);
  const [amount, setAmount] = useState<number | null>(null);
  const [date, setDate] = useState<dayjs.Dayjs | null>(dayjs());
  const [note, setNote] = useState('');
  const [method, setMethod] = useState<string>();
  /** 客户实付人民币（外币单据、微信或支付宝付款时必填：这两种付的都是人民币，BUS-124） */
  const [receivedCny, setReceivedCny] = useState<number | null>(null);
  /** 手续费（选填，openspec feedback-1211）：币种跟着客户实际付的钱 */
  const [fee, setFee] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const askCny =
    !!pi?.currencyCode &&
    pi.currencyCode !== 'CNY' &&
    (method === 'ALIPAY' || method === 'WECHAT');
  const feeCur = slipFeeCurrency(pi?.currencyCode, askCny ? receivedCny : null);
  /** 币种变了（改付款方式、填或清空客户实付人民币）时，已填的手续费作废，按新币种重填 */
  const keepFeeIf = (nextMethod?: string, nextCny?: number | null) => {
    const ask =
      !!pi?.currencyCode &&
      pi.currencyCode !== 'CNY' &&
      (nextMethod === 'ALIPAY' || nextMethod === 'WECHAT');
    if (slipFeeCurrency(pi?.currencyCode, ask ? nextCny : null) !== feeCur)
      setFee(null);
  };
  const feeError = slipFeeError(
    fee,
    amount,
    askCny ? receivedCny : null,
    feeCur === 'CNY' && pi?.currencyCode !== 'CNY',
  );

  useEffect(() => {
    if (open) {
      setFiles([]);
      setAmount(defaultSlipAmount(pi));
      setDate(dayjs());
      setNote('');
      setMethod(undefined);
      setReceivedCny(null);
      setFee(null);
    }
  }, [open, pi]);

  const errs = useFieldErrors(
    {
      files: files.length === 0 && '请上传水单',
      amount: !amount && '请填写付款金额',
      date: !date && '请选择付款日期',
      receivedCny: askCny && !receivedCny && '请填写客户实付人民币',
    },
    open,
  );
  const submit = async () => {
    if (!errs.validate() || feeError || !pi || !amount || !date) return;
    setBusy(true);
    try {
      const res = await pi.uploadSlip(
        files.map((f) => f.originFileObj as File),
        amount,
        date.format('YYYY-MM-DD'),
        note.trim() || undefined,
        method,
        askCny ? (receivedCny ?? undefined) : undefined,
        fee ?? undefined,
      );
      message.success('水单已上传，等财务确认到账');
      onDone(res);
    } catch (e) {
      message.error(readBizError(e).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      open={open}
      onCancel={onClose}
      width={560}
      title="上传付款水单"
      footer={[
        <Button key="cancel" onClick={onClose}>
          取消
        </Button>,
        <Button key="ok" type="primary" loading={busy} onClick={submit}>
          上传
        </Button>,
      ]}
    >
      <div style={{ fontSize: 13, color: palette.sub, marginBottom: 12 }}>
        水单只表示客户说已经付款，不计入到账金额；财务确认到账后才算收到钱。有水单即可转成销售订单。
      </div>
      <Dropzone
        multiple
        showUploadList
        fileList={files}
        accept=".jpg,.jpeg,.png,.pdf"
        beforeUpload={(f) => {
          if (!SLIP_TYPES.includes(f.type)) {
            message.error('水单只支持 JPG、PNG、PDF');
            return Upload.LIST_IGNORE;
          }
          if (f.size > 10 * 1024 * 1024) {
            message.error('单个文件不能超过 10MB');
            return Upload.LIST_IGNORE;
          }
          return false;
        }}
        onChange={({ fileList }) =>
          setFiles(limitFiles(fileList, 5, '水单', message))
        }
        title="点击或拖入客户发来的水单截图或 PDF"
        hint="JPG、PNG、PDF，单个不超过 10MB，最多 5 个"
      />
      {errs.error('files')}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(2, minmax(0, 1fr))',
          gap: 12,
          marginTop: 16,
        }}
      >
        <div>
          <FieldLabel required>付款金额</FieldLabel>
          <InputNumber
            status={errs.status('amount')}
            style={{ width: '100%' }}
            prefix={pi?.currencyCode}
            min={0.01}
            precision={2}
            value={amount}
            onChange={setAmount}
            aria-label="付款金额"
          />
          {errs.error('amount')}
          {pi && (
            <div style={{ fontSize: 12, color: palette.mute, marginTop: 4 }}>
              合计 {formatAmount(pi.totalAmount, pi.currencyCode)}
            </div>
          )}
        </div>
        <div>
          <FieldLabel required>付款日期</FieldLabel>
          <DatePicker
            status={errs.status('date')}
            style={{ width: '100%' }}
            value={date}
            onChange={setDate}
            aria-label="付款日期"
          />
          {errs.error('date')}
        </div>
      </div>
      <div
        style={{
          marginTop: 12,
          display: 'grid',
          gridTemplateColumns: askCny ? 'repeat(2, minmax(0, 1fr))' : '1fr',
          gap: 12,
        }}
      >
        <div>
          <FieldLabel>付款方式</FieldLabel>
          <PaymentMethodSelect
            online={false}
            value={method}
            onChange={(v) => {
              keepFeeIf(v, receivedCny);
              setMethod(v);
            }}
          />
        </div>
        {askCny && (
          <div>
            <FieldLabel required>客户实付人民币</FieldLabel>
            <InputNumber
              status={errs.status('receivedCny')}
              style={{ width: '100%' }}
              prefix="CNY"
              min={0.01}
              precision={2}
              value={receivedCny}
              onChange={(v) => {
                keepFeeIf(method, v);
                setReceivedCny(v);
              }}
              aria-label="客户实付人民币"
            />
            {errs.error('receivedCny') ?? (
              <div style={{ fontSize: 12, color: palette.mute, marginTop: 4 }}>
                财务登记到账时带出
              </div>
            )}
          </div>
        )}
      </div>
      <div
        style={{
          marginTop: 12,
          display: 'grid',
          gridTemplateColumns: 'repeat(2, minmax(0, 1fr))',
          gap: 12,
        }}
      >
        <div>
          <FieldLabel>
            手续费（选填）{' '}
            <HelpTip
              heading="手续费"
              title="客户付款时被银行、支付宝、微信等扣掉、我们少收到的钱；财务登记到账时带出，计入已收"
            />
          </FieldLabel>
          <InputNumber
            status={feeError ? 'error' : undefined}
            style={{ width: '100%' }}
            prefix={feeCur}
            min={0.01}
            precision={2}
            value={fee}
            onChange={setFee}
            aria-label="手续费"
          />
          {feeError ? (
            <div
              role="alert"
              style={{ marginTop: 4, fontSize: 12, color: palette.redInk }}
            >
              {feeError}
            </div>
          ) : (
            feeCur === 'CNY' &&
            pi?.currencyCode !== 'CNY' && (
              <div style={{ fontSize: 12, color: palette.mute, marginTop: 4 }}>
                客户付的是人民币，按人民币填
              </div>
            )
          )}
        </div>
        <div>
          <FieldLabel>说明（选填）</FieldLabel>
          <Input
            value={note}
            maxLength={300}
            placeholder="如 定金 50%、尾款"
            onChange={(e) => setNote(e.target.value)}
          />
        </div>
      </div>
    </Modal>
  );
};

// ---------------------------------------------------------------- 登记到账

export const ConfirmReceiptModal = <T extends ReceiptResult>({
  owner: pi,
  open,
  review,
  onClose,
  onDone,
}: {
  /** 收款归属：PI 或手动创建的订单 */
  owner?: ReceiptOwner<T>;
  open: boolean;
  /** 从收款管理的「核对水单」打开（已收齐还有待确认水单）：标题与按钮同名 */
  review?: boolean;
  onClose: () => void;
  onDone: (res: T) => void;
}) => {
  const { message, modal } = App.useApp();
  const { palette } = useAppTheme();
  const banks = useBankOptions(pi?.currencyCode, { withRmb: true });
  const [bu] = useBusinessUnits();
  const [tolerance, setTolerance] = useState(50);
  const [systemRate, setSystemRate] = useState<number | null>(null);
  const [amount, setAmount] = useState<number | null>(null);
  /** 人民币收款的实收人民币（openspec rmb-wallet-receipt） */
  const [received, setReceived] = useState<number | null>(null);
  const [date, setDate] = useState<dayjs.Dayjs | null>(dayjs());
  const [bankId, setBankId] = useState<number>();
  const [slipId, setSlipId] = useState<number>();
  /** 手续费（单据币种，openspec feedback-1211）；fromSlip 为按水单带出、还没改过 */
  const [fee, setFee] = useState<number | null>(null);
  const [feeFromSlip, setFeeFromSlip] = useState(false);
  /** 上次按哪种收款方式带出了水单：换账户时据此重新带出 */
  const rmbRef = useRef(false);
  /** 按水单带出到账金额、手续费或实收人民币（spec sales/payment-receipt「水单手续费」） */
  const fillFromSlip = (s: Receipt, rmbMode: boolean) => {
    const p = prefillFromSlip(s, pi?.currencyCode, rmbMode);
    setAmount(p.amount);
    setReceived(p.received);
    setFee(p.fee);
    setFeeFromSlip(p.fee != null);
  };
  const [note, setNote] = useState('');
  const [method, setMethod] = useState<string>();
  const [busy, setBusy] = useState(false);

  const slips = useMemo(
    () =>
      (pi?.receipts ?? []).filter(
        (r) => r.kind === KIND.SLIP && r.status === 1 && !r.matched,
      ),
    [pi],
  );

  // 只在打开时初始化一次：弹窗开着时 PI 被重新拉取（如另一处登记了到账），不重置已填的金额、银行、日期（复审，UI-139 第 6 批）
  const inited = useRef(false);
  useEffect(() => {
    if (!open) {
      inited.current = false;
      return;
    }
    if (inited.current) return;
    inited.current = true;
    // 上次停在人民币账户时，重新打开要能再按人民币收款带出（复审）
    rmbRef.current = false;
    const foreign =
      pi?.currencyCode && pi.currencyCode !== 'CNY'
        ? pi.currencyCode
        : undefined;
    piApi
      .receiptSettings(foreign)
      .then((s) => {
        setTolerance(Number(s.feeTolerance));
        setSystemRate(s.systemRate == null ? null : Number(s.systemRate));
      })
      .catch(() => {
        setTolerance(50);
        setSystemRate(null);
      });
    const slip = slips[0];
    // 已收齐还挂着水单（多半是重复上传）：不预填金额，避免一点「登记」就把重复水单入账（用户决定 12，UI-139 第 6 批）
    const dup = (pi?.remainingAmount ?? 0) <= 0 && !!slip;
    setAmount(null);
    setReceived(null);
    setFee(null);
    setFeeFromSlip(false);
    if (slip && !dup) fillFromSlip(slip, false);
    setBankId(undefined);
    setSlipId(slip?.id);
    setDate(dayjs());
    setNote('');
    setMethod(slip?.paymentMethod);
  }, [open, slips, pi?.currencyCode, pi?.remainingAmount]);

  // 默认取订单所属事业部适用的默认账户（spec system/bank-account）
  const ownBanks = bu.enabled
    ? banks.filter((b) => coversUnit(b, pi?.businessUnitId))
    : banks;
  const sameCurrency = (b: BankOption) => b.currencyCode === pi?.currencyCode;
  const ownSame = ownBanks.filter(sameCurrency);
  const ownRmb = ownBanks.filter((b) => !sameCurrency(b));
  // 外币单据选了只收人民币的付款方式（如支付宝）：取这个方式的人民币默认账户
  const rmbDefault = method
    ? receiveDefault(ownRmb, method, 'CNY', pi?.businessUnitId)
    : undefined;
  const ownDefault = (
    receiveDefault(
      ownSame,
      method ?? 'TT',
      pi?.currencyCode,
      pi?.businessUnitId,
    ) ??
    rmbDefault ??
    ownSame.find((b) => b.isDefault) ??
    ownSame[0] ??
    ownBanks[0]
  )?.id;
  // 第一张水单填了客户实付人民币、或是支付宝微信付款（付的都是人民币，BUS-124）时默认选人民币账户：
  // 先取这个付款方式配置的人民币默认收款账户，再取付款渠道对得上的，最后任一人民币账户
  const firstSlip = slips[0];
  const channelOf: Record<string, number> = { ALIPAY: 2, WECHAT: 3 };
  const slipMethod = firstSlip?.paymentMethod ?? '';
  const preferred =
    firstSlip?.receivedAmount || channelOf[slipMethod]
      ? (
          receiveDefault(ownRmb, slipMethod, 'CNY', pi?.businessUnitId) ??
          ownRmb.find((b) => b.payChannel === channelOf[slipMethod]) ??
          ownRmb[0]
        )?.id
      : undefined;
  useEffect(() => {
    if (!bankId || !banks.some((b) => b.id === bankId)) {
      setBankId(preferred ?? ownDefault ?? banks[0]?.id);
    }
  }, [banks, bankId, ownDefault, preferred]);
  // 收款账户与订单不属于同一事业部：提示可能收错，确认后仍可保存，收款计入订单的事业部
  const chosenBank = banks.find((b) => b.id === bankId);
  const mismatch =
    bu.enabled &&
    !!chosenBank &&
    pi?.businessUnitId != null &&
    !coversUnit(chosenBank, pi.businessUnitId);
  const unitName = (id?: number) =>
    bu.units.find((u) => u.id === id)?.name ?? '';
  // 默认只列本单据事业部的账户，其他事业部的展开后分组列出；已选中其他事业部的账户时一直展开（spec sales/payment-receipt）
  const [showOther, setShowOther] = useState(false);
  useEffect(() => {
    if (open) setShowOther(false);
  }, [open]);
  const otherBanks = bu.enabled
    ? banks.filter((b) => !coversUnit(b, pi?.businessUnitId))
    : [];
  const unitsText = (b: BankOption) =>
    (b.businessUnitIds ?? []).map((id) => unitName(id)).join('、');
  const otherChosen = otherBanks.some((b) => b.id === bankId);
  const bankOption = (b: BankOption, unit?: boolean) => ({
    value: b.id,
    label: (
      <BankAccountLabel
        account={b}
        currency={unit && !sameCurrency(b)}
        hint={
          unit
            ? unitsText(b)
            : b.isDefault && sameCurrency(b)
              ? '默认'
              : sameCurrency(b)
                ? ''
                : '人民币'
        }
      />
    ),
  });
  // 本单据的账户：有人民币账户时分「单据币种」「人民币收款」两组（openspec rmb-wallet-receipt）
  const ownPrefix = bu.enabled
    ? `${unitName(pi?.businessUnitId)}（本单据）· `
    : '';
  const ownGroups = ownRmb.length
    ? [
        {
          label: `${ownPrefix}${pi?.currencyCode ?? ''}`,
          options: ownSame.map((b) => bankOption(b)),
        },
        {
          label: '人民币收款（客户付人民币时选）',
          options: ownRmb.map((b) => bankOption(b)),
        },
      ]
    : null;
  const bankOptions: SelectProps['options'] =
    showOther || otherChosen
      ? [
          ...(ownGroups ?? [
            {
              label: `${unitName(pi?.businessUnitId)}（本单据）`,
              options: ownBanks.map((b) => bankOption(b)),
            },
          ]),
          {
            label: '其他事业部',
            options: otherBanks.map((b) => bankOption(b, true)),
          },
        ]
      : (ownGroups ?? ownBanks.map((b) => bankOption(b)));

  const remaining = pi?.remainingAmount ?? 0;
  /** 已收齐还有待确认水单：多半是重复上传，先提醒再登记 */
  const paidWithSlips = !!pi && remaining <= 0 && slips.length > 0;
  const after = Math.round((remaining - (amount ?? 0)) * 100) / 100;
  const cur = pi?.currencyCode ?? 'USD';
  const rmb = isRmbAccount(pi?.currencyCode, chosenBank?.currencyCode);
  // 手续费：计入手续费差额，和到账金额一起算收款进度；填错时按没填算结果（openspec feedback-1211）
  const feeError = confirmFeeError(fee, after, tolerance, cur, formatAmount);
  const feeOk = feeError ? 0 : (fee ?? 0);
  const left = Math.round((after - feeOk) * 100) / 100;
  const canFill = after > 0 && after <= tolerance && !fee;
  const chosenSlip = slips.find((s) => s.id === slipId);
  // 换成人民币账户或换回同币种账户时，按水单重新带出（人民币收款的手续费从实收人民币里扣）
  useEffect(() => {
    if (rmbRef.current === rmb) return;
    rmbRef.current = rmb;
    if (chosenSlip && !paidWithSlips) fillFromSlip(chosenSlip, rmb);
  }, [rmb]);
  const rate = rmb ? rmbRate(received, amount) : null;
  const deviation = rateDeviation(rate, systemRate);
  const tooFar = rmb && deviationTooLarge(deviation);

  const save = async () => {
    if (!pi || !amount || !date || !bankId) return;
    setBusy(true);
    try {
      const res = await pi.confirmReceipt({
        amount,
        receiptDate: date.format('YYYY-MM-DD'),
        bankAccountId: bankId,
        receivedAmount: rmb ? (received ?? undefined) : undefined,
        slipId,
        feeAmount: feeOk > 0 ? feeOk : undefined,
        paymentMethod: method,
        note: note.trim() || undefined,
      });
      message.success(`已登记到账，收款状态：${res.receiptStatusName}`);
      onDone(res);
    } catch (e) {
      message.error(readBizError(e).message);
    } finally {
      setBusy(false);
    }
  };

  const errs = useFieldErrors(
    {
      amount: !amount && (rmb ? '请填写抵扣金额' : '请填写到账金额'),
      received: rmb && !received && '请填写实收人民币',
      date: !date && '请选择到账日期',
      bank: !bankId && '请选择收款账户',
    },
    open,
  );
  const checkOverpaid = () => {
    if (after < 0) {
      modal.confirm({
        title: `多收 ${formatAmount(-after, cur)}，将记为预收`,
        content: '到账金额超过剩余金额，确认继续登记吗？',
        okText: '继续登记',
        onOk: save,
      });
    } else {
      save();
    }
  };
  const submit = () => {
    if (!errs.validate() || feeError) return;
    // 折合汇率偏离系统汇率超过 5%：先核对，确认后仍可保存（spec「人民币收取外币单据」）
    if (tooFar && rate != null && systemRate != null) {
      modal.confirm({
        title: `折合汇率与系统汇率相差 ${deviation?.toFixed(2)}%`,
        content: `实收 ${formatAmount(received ?? 0, 'CNY')} 抵扣 ${formatAmount(amount ?? 0, cur)}，折合 ${formatRate(rate)}；系统汇率 ${formatRate(systemRate)}。金额没填错吗？`,
        okText: '保存',
        cancelText: '返回修改',
        onOk: checkOverpaid,
      });
    } else {
      checkOverpaid();
    }
  };

  /** 表单项：标签在上（必填带红星，可带帮助图标），输入在下（原型 C1） */
  const field = (
    name: string,
    input: React.ReactNode,
    opts?: {
      required?: boolean;
      help?: string;
      below?: React.ReactNode;
      tag?: React.ReactNode;
    },
  ) => (
    <div style={{ minWidth: 0 }}>
      <FieldLabel required={opts?.required}>
        {name} {opts?.help && <HelpTip title={opts.help} heading={name} />}{' '}
        {opts?.tag}
      </FieldLabel>
      {input}
      {opts?.below}
    </div>
  );

  // 到账金额下方随输入变化的结果（help-texts.md：照常显示，不收进帮助图标）；手续费一起算
  const amountResult = amount != null && amount > 0 && (
    <div style={{ marginTop: 6, fontSize: 12 }}>
      {after < 0 ? (
        <Pill tone="orange">
          <TriangleAlert size={12} aria-hidden />
          多收 {formatAmount(-after, cur)}，将记为预收
        </Pill>
      ) : left === 0 ? (
        <span
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: 4,
            color: palette.green,
            fontWeight: 600,
          }}
        >
          <CircleCheck size={14} aria-hidden />
          本次到账后结清
        </span>
      ) : (
        <div style={{ color: palette.sub }}>
          本次到账后还差 {formatAmount(left, cur)}
        </div>
      )}
    </div>
  );

  /** 手续费（openspec feedback-1211）：同币种与人民币收款都可以填，单据币种 */
  const feeField = field(
    '手续费（选填）',
    <InputNumber
      style={{ width: '100%' }}
      prefix={cur}
      min={0.01}
      precision={2}
      value={fee}
      onChange={(v) => {
        setFee(v);
        setFeeFromSlip(false);
      }}
      aria-label="手续费"
      status={feeError ? 'error' : undefined}
    />,
    {
      help: `客户付款时被银行等扣掉、我们少收到的钱，和到账金额一起计入已收；单笔不超过 ${formatAmount(tolerance, cur)}`,
      tag: feeFromSlip && fee != null && <Pill tone="gray">水单填写</Pill>,
      below: feeError ? (
        <div
          role="alert"
          style={{ marginTop: 4, fontSize: 12, color: palette.redInk }}
        >
          {feeError}
        </div>
      ) : (
        canFill && (
          <Button
            type="link"
            size="small"
            icon={<WandSparkles size={12} aria-hidden />}
            style={{ paddingInline: 0, height: 'auto', marginTop: 4 }}
            onClick={() => setFee(after)}
          >
            差额 {formatAmount(after, cur)} 填为手续费
          </Button>
        )
      ),
    },
  );

  return (
    <Modal
      open={open}
      onCancel={onClose}
      width={600}
      title={review ? '核对水单' : '登记到账'}
      footer={
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 8,
            flexWrap: 'wrap',
          }}
        >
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
            <Lock size={14} aria-hidden style={{ flex: 'none' }} />
            到账记录保存后不能修改，登记错误时作废后重新登记
          </span>
          {paidWithSlips ? (
            // 疑似重复水单：默认动作是关掉去删重复水单，「仍要登记」降为次按钮（用户决定 12）
            <>
              <Button loading={busy} onClick={submit}>
                仍要登记
              </Button>
              <Button type="primary" onClick={onClose}>
                关闭
              </Button>
            </>
          ) : (
            <>
              <Button onClick={onClose}>取消</Button>
              <Button type="primary" loading={busy} onClick={submit}>
                {mismatch ? '确认没收错，继续保存' : '登记'}
              </Button>
            </>
          )}
        </div>
      }
    >
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(3, 1fr)',
          gap: 12,
          padding: '12px 16px',
          borderRadius: 8,
          background: palette.inset,
          marginBottom: 16,
        }}
      >
        {[
          ['合计', pi?.totalAmount],
          ['已到账', pi?.receivedAmount],
          ['剩余', remaining],
        ].map(([k, v]) => (
          <div key={k as string}>
            <div style={{ fontSize: 12, color: palette.mute }}>{k}</div>
            <b style={{ ...num, fontSize: 16, color: palette.ink }}>
              {formatAmount(v as number, cur)}
            </b>
          </div>
        ))}
      </div>
      {paidWithSlips && (
        <Alert
          type="warning"
          showIcon
          icon={<TriangleAlert size="1em" />}
          title="已收齐，待确认水单可能是重复上传"
          description={`重复的请业务员在 ${pi.no} 的收款记录里删除重复的水单；客户确实多付的，登记后多出部分记为预收`}
          style={{ marginBottom: 16 }}
        />
      )}
      {banks.length === 0 && (
        <Alert
          type="warning"
          showIcon
          title={`还没有 ${cur} 收款账户，请先在「业务设置 → 资金账户」中添加，或给已有账户加上这个币种`}
          style={{ marginBottom: 16 }}
        />
      )}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(2, minmax(0, 1fr))',
          gap: 16,
        }}
      >
        {field(
          '收款账户',
          <Select
            style={{ width: '100%' }}
            status={errs.status('bank')}
            value={bankId}
            onChange={(id) => {
              setBankId(id);
              // 选支付宝、微信账户时付款方式跟着带出（可再改）
              const b = banks.find((x) => x.id === id);
              if (b?.payChannel === 2) setMethod('ALIPAY');
              if (b?.payChannel === 3) setMethod('WECHAT');
            }}
            options={bankOptions}
            popupMatchSelectWidth={320}
            popupRender={(menu) => (
              <>
                {menu}
                {otherBanks.length > 0 && !otherChosen && (
                  <>
                    <Divider style={{ margin: '4px 0' }} />
                    <Button
                      type="link"
                      size="small"
                      icon={
                        showOther ? (
                          <ChevronUp size="1em" />
                        ) : (
                          <ChevronDown size="1em" />
                        )
                      }
                      onClick={() => setShowOther(!showOther)}
                    >
                      {showOther
                        ? '收起其他事业部账户'
                        : `显示其他事业部账户（${otherBanks.length}）`}
                    </Button>
                  </>
                )}
              </>
            )}
            aria-label="收款账户"
            aria-required
          />,
          { required: true, below: errs.error('bank') },
        )}
        {field(
          '对应水单（选填）',
          <Select
            style={{ width: '100%' }}
            allowClear
            value={slipId}
            onChange={(v) => {
              setSlipId(v);
              const s = slips.find((x) => x.id === v);
              if (s?.paymentMethod) setMethod(s.paymentMethod);
              if (s) fillFromSlip(s, rmb);
            }}
            placeholder={slips.length === 0 ? '没有待确认的水单' : '选择水单'}
            options={slips.map((s) => ({
              value: s.id,
              label: `${s.receiptDate ?? ''} ${formatAmount(s.amount, cur)}${s.receivedAmount ? ` · 实付 ${formatAmount(s.receivedAmount, 'CNY')}` : ''}${s.slipFee ? ` · 手续费 ${formatAmount(s.slipFee, s.slipFeeCurrency || cur)}` : ''}${s.note ? ` · ${s.note}` : ''}`,
            }))}
            aria-label="对应水单"
          />,
          {
            below: chosenSlip?.slipFee ? (
              <div style={{ marginTop: 4, fontSize: 12, color: palette.mute }}>
                水单手续费{' '}
                {formatAmount(
                  chosenSlip.slipFee,
                  chosenSlip.slipFeeCurrency || cur,
                )}
              </div>
            ) : undefined,
          },
        )}
        {mismatch && (
          <div
            role="alert"
            style={{
              gridColumn: '1 / -1',
              padding: '12px 16px',
              borderRadius: 8,
              background: palette.orangeSoft,
            }}
          >
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 8,
                fontWeight: 600,
                color: palette.ink,
              }}
            >
              <TriangleAlert
                size={16}
                aria-hidden
                style={{ color: palette.orangeMain }}
              />
              可能收错账户
            </div>
            <div style={{ marginTop: 6, color: palette.sub, fontSize: 13 }}>
              这个账户属于「{chosenBank ? unitsText(chosenBank) : ''}
              」，订单属于「
              {unitName(pi?.businessUnitId)}」。
            </div>
            <div style={{ marginTop: 4, color: palette.mute, fontSize: 12 }}>
              确认保存后，这笔收款仍计入{unitName(pi?.businessUnitId)}
              （以订单为准），收款记录会标记「账户与订单不一致」，方便财务事后调账。
            </div>
            {ownDefault && (
              <Button
                size="small"
                style={{
                  marginTop: 10,
                  color: palette.orange,
                  borderColor: palette.orangeMain,
                  background: 'transparent',
                }}
                onClick={() => setBankId(ownDefault)}
              >
                改选{unitName(pi?.businessUnitId)}的账户
              </Button>
            )}
          </div>
        )}
        {rmb ? (
          <>
            {field(
              '实收人民币',
              <InputNumber
                style={{ width: '100%' }}
                prefix="CNY"
                min={0.01}
                precision={2}
                value={received}
                onChange={setReceived}
                aria-label="实收人民币"
                aria-required
                status={errs.status('received')}
              />,
              {
                required: true,
                help: '支付宝、微信或人民币银行卡上实际到的钱',
                below: errs.error('received') ?? (
                  <div
                    style={{ marginTop: 6, fontSize: 12, color: palette.mute }}
                  >
                    账上实际到的钱
                  </div>
                ),
              },
            )}
            {field(
              '抵扣金额',
              <InputNumber
                style={{ width: '100%' }}
                prefix={cur}
                min={0.01}
                precision={2}
                value={amount}
                onChange={setAmount}
                aria-label="抵扣金额"
                aria-required
                status={errs.status('amount')}
              />,
              {
                required: true,
                help: `这笔人民币抵掉的 ${cur} 金额，计入已到账`,
                below: errs.error('amount') ?? amountResult,
              },
            )}
            {rate != null && (
              <div
                role={tooFar ? 'alert' : undefined}
                style={{
                  gridColumn: '1 / -1',
                  padding: '10px 14px',
                  borderRadius: 8,
                  background: tooFar ? palette.orangeSoft : palette.inset,
                  fontSize: 13,
                }}
              >
                {tooFar ? (
                  <>
                    <div
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: 8,
                        fontWeight: 600,
                        color: palette.ink,
                      }}
                    >
                      <TriangleAlert
                        size={16}
                        aria-hidden
                        style={{ color: palette.orangeMain, flex: 'none' }}
                      />
                      折合汇率 {formatRate(rate)} 与系统汇率{' '}
                      {formatRate(systemRate)} 相差 {deviation?.toFixed(2)}
                      %，请核对金额
                    </div>
                    <div
                      style={{
                        marginTop: 4,
                        fontSize: 12,
                        color: palette.mute,
                      }}
                    >
                      确认没填错也可以保存；人民币按实收金额入账，不走结汇
                    </div>
                  </>
                ) : (
                  <div
                    style={{ display: 'flex', gap: 8, alignItems: 'center' }}
                  >
                    <span style={{ color: palette.mute }}>折合汇率</span>
                    <b style={{ ...num, color: palette.ink }}>
                      {formatRate(rate)}
                    </b>
                    {systemRate != null && (
                      <span style={{ color: palette.mute }}>
                        · 系统汇率 {formatRate(systemRate)}（相差{' '}
                        {deviation?.toFixed(2)}%）
                      </span>
                    )}
                    <span
                      style={{
                        marginLeft: 'auto',
                        fontSize: 12,
                        color: palette.mute,
                      }}
                    >
                      不走结汇
                    </span>
                  </div>
                )}
              </div>
            )}
            {feeField}
            {field(
              '到账日期',
              <DatePicker
                style={{ width: '100%' }}
                value={date}
                onChange={setDate}
                aria-label="到账日期"
                aria-required
                status={errs.status('date')}
              />,
              { required: true, below: errs.error('date') },
            )}
          </>
        ) : (
          <>
            {field(
              '到账金额（银行实收）',
              <InputNumber
                style={{ width: '100%' }}
                prefix={cur}
                min={0.01}
                precision={2}
                value={amount}
                onChange={setAmount}
                aria-label="到账金额"
                aria-required
                status={errs.status('amount')}
              />,
              {
                required: true,
                help: fxEstimateText(cur),
                below: errs.error('amount') ?? amountResult,
              },
            )}
            {feeField}
            {field(
              '到账日期',
              <DatePicker
                style={{ width: '100%' }}
                value={date}
                onChange={setDate}
                aria-label="到账日期"
                aria-required
                status={errs.status('date')}
              />,
              { required: true, below: errs.error('date') },
            )}
          </>
        )}
        {field(
          '付款方式',
          <PaymentMethodSelect
            online={false}
            value={method}
            onChange={setMethod}
          />,
        )}
        <div style={rmb ? undefined : { gridColumn: '1 / -1' }}>
          {field(
            '说明（选填）',
            <Input
              value={note}
              maxLength={300}
              onChange={(e) => setNote(e.target.value)}
              aria-label="说明"
            />,
          )}
        </div>
      </div>
    </Modal>
  );
};

// ---------------------------------------------------------------- 填原因（作废到账、取消订单）

export const ReasonModal: React.FC<{
  open: boolean;
  title: string;
  description?: React.ReactNode;
  placeholder?: string;
  okText: string;
  /** 确认按钮用错误色；这里的作废到账、取消订单都是，默认 true（与仓库 ReasonModal 写法一致，lint:ui reason-danger） */
  danger?: boolean;
  onClose: () => void;
  onSubmit: (reason: string) => Promise<void>;
}> = ({
  open,
  title,
  description,
  placeholder,
  okText,
  danger = true,
  onClose,
  onSubmit,
}) => {
  const { palette } = useAppTheme();
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (open) setReason('');
  }, [open]);
  return (
    <Modal
      open={open}
      onCancel={onClose}
      width={480}
      title={title}
      footer={[
        <Button key="cancel" onClick={onClose}>
          取消
        </Button>,
        <Button
          key="ok"
          danger={danger}
          type="primary"
          loading={busy}
          disabled={!reason.trim()}
          onClick={async () => {
            setBusy(true);
            try {
              await onSubmit(reason.trim());
            } finally {
              setBusy(false);
            }
          }}
        >
          {okText}
        </Button>,
      ]}
    >
      {description && (
        <div style={{ color: palette.sub, marginBottom: 12 }}>
          {description}
        </div>
      )}
      <Input.TextArea
        rows={3}
        maxLength={200}
        showCount
        value={reason}
        placeholder={placeholder}
        onChange={(e) => setReason(e.target.value)}
        aria-label="原因"
      />
    </Modal>
  );
};

// ---------------------------------------------------------------- 追加型号

export const AddItemsModal: React.FC<{
  pi?: Pi;
  open: boolean;
  onClose: () => void;
  onAdded: (pi: Pi) => void;
}> = ({ pi, open, onClose, onAdded }) => {
  const { message } = App.useApp();
  const { palette } = useAppTheme();
  const [quotations, setQuotations] = useState<CandidateQuotation[]>();
  /** 取失败就地说明加重试，不当作「没有可添加的报价单」（UI-139 第 6 批复审 C6） */
  const [error, setError] = useState<string>();
  const [retry, setRetry] = useState(0);
  const [picked, setPicked] = useState<Set<number>>(new Set());
  const [busy, setBusy] = useState(false);

  // retry 只用来触发重新取数
  useEffect(() => {
    if (!open || !pi) return undefined;
    const { live, cancel } = liveRequests();
    setPicked(new Set());
    setQuotations(undefined);
    setError(undefined);
    live(piApi.candidateQuotations(pi.customerId))
      .then((list) =>
        setQuotations(list.filter((q) => q.currencyCode === pi.currencyCode)),
      )
      .catch((e) => setError(readBizError(e).message));
    return cancel;
  }, [open, pi, retry]);

  const present = new Set(pi?.version.items.map((i) => i.quotationItemId));

  const add = async () => {
    if (!pi) return;
    setBusy(true);
    try {
      onAdded(await piApi.addItems(pi.id, [...picked]));
      message.success(`已添加 ${picked.size} 个型号`);
    } catch (e) {
      message.error(readBizError(e).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      open={open}
      onCancel={onClose}
      width={760}
      title="从报价单添加型号"
      footer={[
        <Button key="cancel" onClick={onClose}>
          取消
        </Button>,
        <Button
          key="ok"
          type="primary"
          loading={busy}
          disabled={picked.size === 0}
          onClick={add}
        >
          添加 {picked.size || ''} 个型号
        </Button>,
      ]}
    >
      <div style={{ fontSize: 13, color: palette.sub, marginBottom: 12 }}>
        只列出同一客户、币种为 {pi?.currencyCode}{' '}
        的已发送、部分成交和已成交报价单。
      </div>
      {error ? (
        <ErrorState
          compact
          message={`报价单没能加载：${error}`}
          onRetry={() => setRetry((n) => n + 1)}
        />
      ) : !quotations ? (
        <Skeleton active paragraph={{ rows: 6 }} />
      ) : quotations.length === 0 ? (
        <EmptyState compact title="没有可添加的报价单" />
      ) : (
        <div
          style={{ display: 'grid', gap: 12, maxHeight: 480, overflow: 'auto' }}
        >
          {quotations.map((q) => (
            <div key={q.quotationId}>
              <b style={{ color: palette.ink }}>{q.quotationNo}</b>
              <div style={{ display: 'grid', gap: 6, marginTop: 6 }}>
                {q.items.map((i) => {
                  const inThis = present.has(i.quotationItemId);
                  return (
                    <Checkbox
                      key={i.quotationItemId}
                      disabled={inThis}
                      checked={inThis || picked.has(i.quotationItemId)}
                      onChange={(e) => {
                        const next = new Set(picked);
                        if (e.target.checked) next.add(i.quotationItemId);
                        else next.delete(i.quotationItemId);
                        setPicked(next);
                      }}
                    >
                      <span style={{ fontWeight: 600 }}>{i.model}</span>
                      <span
                        style={{ color: palette.mute, marginLeft: 8, ...num }}
                      >
                        {i.quantity} ×{' '}
                        {formatAmount(i.unitPrice, q.currencyCode)}
                      </span>
                      {inThis && (
                        <span
                          style={{
                            marginLeft: 8,
                            fontSize: 12,
                            color: palette.mute,
                          }}
                        >
                          已在这张 PI 中
                        </span>
                      )}
                      {!inThis && i.won && (
                        <span style={{ marginLeft: 8 }}>
                          <Pill tone="green">已成交</Pill>
                        </span>
                      )}
                      {!inThis && i.inPiNo && (
                        <span style={{ marginLeft: 8 }}>
                          <Pill tone="orange">已在 {i.inPiNo} 中</Pill>
                        </span>
                      )}
                    </Checkbox>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      )}
    </Modal>
  );
};
