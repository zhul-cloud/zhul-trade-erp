import {
  App,
  DatePicker,
  Input,
  InputNumber,
  Modal,
  Select,
  Space,
} from 'antd';
import dayjs, { type Dayjs } from 'dayjs';
import React, { useEffect, useState } from 'react';
import { Callout } from '@/components/Callout';
import { useFieldErrors } from '@/components/FieldErrors';
import FieldLabel from '@/components/FieldLabel';
import { readBizError } from '@/pages/sales/service';
import { AttachmentWall } from '@/pages/warehouse/components';
import type { Attachment } from '@/pages/warehouse/service';
import { useAppTheme } from '@/theme/AppTheme';
import { useDictTexts } from '@/utils/dict';
import { formatAmount, formatRate } from '@/utils/format';
import { ACCEPT_PROOF } from '../payables/components';
import DuplicateRefundAlert from './DuplicateRefundAlert';
import RefundAccountSelect from './RefundAccountSelect';
import {
  RefundInfoError,
  RefundMethodCards,
  refundMethodDisabled,
} from './RefundMethodCards';
import {
  afterSalesOptions,
  DICT_REFUND_REASON,
  REFUND_PLATFORM,
  REFUND_TO_CREDIT,
  type Refundable,
  type RefundRequest,
  refundApi,
  refundRequestApi,
} from './service';

const METHOD_HINTS: Record<number, string> = {
  1: '退回客户付款的平台',
  2: '填实际退出的人民币和回单',
  3: '不退现金，留作下一单抵扣',
};

/**
 * 登记退款（spec finance/customer-refund）：订单详情与退款单页共用；
 * 传入 request 时为执行退款申请（spec finance/refund-request），按申请带出金额、原因与去向
 */
const RefundModal: React.FC<{
  soId?: number;
  open: boolean;
  onClose: () => void;
  onDone: () => void;
  request?: RefundRequest;
}> = ({ soId, open, onClose, onDone, request }) => {
  const { message } = App.useApp();
  const { palette } = useAppTheme();
  const reasons = useDictTexts(DICT_REFUND_REASON);
  const [info, setInfo] = useState<Refundable>();
  const [date, setDate] = useState<Dayjs>(dayjs());
  const [reason, setReason] = useState<string>();
  const [amount, setAmount] = useState<number | null>(null);
  const [cny, setCny] = useState<number | null>(null);
  const [cnyTouched, setCnyTouched] = useState(false);
  const [method, setMethod] = useState(1);
  const [bankAccountId, setBankAccountId] = useState<number>();
  const [remark, setRemark] = useState('');
  const [files, setFiles] = useState<Attachment[]>([]);
  const [saving, setSaving] = useState(false);
  const [loadError, setLoadError] = useState<string>();
  const [retry, setRetry] = useState(0);
  const [afterSalesId, setAfterSalesId] = useState<number>();
  /** 申请的最新详情：列表入口没有明细，型号是否已取消过、最多能退多少也以打开时为准 */
  const [detail, setDetail] = useState<RefundRequest>();
  const [asOptions, setAsOptions] = useState<
    { value: number; label: string }[]
  >([]);

  useEffect(() => {
    if (!open || !soId) return undefined;
    // 关闭或换了一张申请后，上一次打开发出的请求迟到时丢弃，不能改掉这一次的币种和汇率（audit UI-054）
    let stale = false;
    setDate(dayjs());
    setReason(undefined);
    setAmount(null);
    setCny(null);
    setCnyTouched(false);
    setMethod(1);
    setRemark('');
    setFiles([]);
    setAfterSalesId(request?.afterSalesId ?? undefined);
    setAsOptions([]);
    if (request) {
      setReason(request.reason);
      setAmount(Number(request.amount));
    }
    setBankAccountId(undefined);
    if (!request) {
      afterSalesOptions(soId)
        .then((rows) => {
          if (stale) return;
          setAsOptions(
            rows.map((a) => ({
              value: a.id,
              label: `${a.asNo} · ${a.statusName} · ${a.symptom}`,
            })),
          );
        })
        .catch(() => {
          if (!stale) setAsOptions([]);
        });
    }
    return () => {
      stale = true;
    };
  }, [open, soId, request]);

  // 单独取数：重试时不清掉已经填的内容；retry 只用来触发重新取数
  useEffect(() => {
    if (!open || !soId) return undefined;
    let stale = false;
    setInfo(undefined);
    setDetail(undefined);
    setLoadError(undefined);
    Promise.all([
      refundApi.refundable(soId),
      request ? refundRequestApi.detail(request.id) : undefined,
    ])
      .then(([r, d]) => {
        if (stale) return;
        setInfo(r);
        setDetail(d);
        // 型号取消过、多收又处理掉一部分：默认退剩下能退的
        if (d?.itemsCancelled)
          setAmount(Math.min(Number(d.amount), Number(d.maxAmount ?? 0)));
        // 申请之后又登记了平台收款：申请的银行汇款已经不能用，改为原路退回
        const m =
          request && !refundMethodDisabled(r, request.method)
            ? request.method
            : r.hasPlatformReceipt
              ? 1
              : 2;
        setMethod(m);
        setBankAccountId(
          m === REFUND_PLATFORM ? r.defaultBankAccountId : undefined,
        );
      })
      .catch((e) => {
        if (!stale) setLoadError(readBizError(e).message);
      });
    return () => {
      stale = true;
    };
  }, [open, soId, request, retry]);

  // 实际退出人民币默认按平均到账汇率折算，手动改过后不再跟着变
  useEffect(() => {
    if (!cnyTouched && info && amount) {
      setCny(Math.round(amount * Number(info.averageRate) * 100) / 100);
    }
  }, [amount, info, cnyTouched]);

  const toCredit = method === REFUND_TO_CREDIT;
  const lockedCny =
    info && amount
      ? Math.round(amount * Number(info.creditRate) * 100) / 100
      : null;

  const errs = useFieldErrors(
    {
      reason: !reason && '请选择原因',
      amount: !amount && '请填写退款金额',
      files: !toCredit && files.length === 0 && '请上传凭证',
      bank: !toCredit && !bankAccountId && '请选择退款账户',
    },
    open,
  );
  const submit = async () => {
    if (!errs.validate() || !soId || !reason || !amount) return;
    setSaving(true);
    try {
      const body = {
        refundDate: date.format('YYYY-MM-DD'),
        reason,
        amount,
        amountCny: toCredit ? undefined : (cny ?? undefined),
        method,
        bankAccountId: toCredit ? undefined : bankAccountId,
        remark: remark.trim() || undefined,
        attachmentIds: files.map((f) => f.id),
      };
      if (request) {
        const q = await refundRequestApi.execute(request.id, body);
        message.success(`已执行，生成退款单 ${q.refundNo ?? ''}`);
      } else {
        const r = await refundApi.create({ ...body, soId, afterSalesId });
        message.success(`已登记退款 ${r.refundNo}`);
      }
      onDone();
      onClose();
    } catch (e) {
      message.error(readBizError(e).message);
    } finally {
      setSaving(false);
    }
  };

  const cur = info?.currencyCode ?? 'USD';
  /** 申请里不再发货的型号 */
  const cancels = (detail?.items ?? []).filter((x) => x.lineType === 3);
  const cancelled = !!detail?.itemsCancelled;
  /** 最多还能退：型号已取消过的，多出来的钱还在待处理多收里，也能退 */
  const refundableMax = cancelled
    ? Number(detail?.maxAmount ?? 0)
    : Number(info?.refundable ?? 0);
  /** 型号已取消、多收又全部处理完了：没有能退的钱，只能驳回 */
  const exhausted = cancelled && !!info && refundableMax <= 0;
  const label = (t: string) => <FieldLabel required>{t}</FieldLabel>;

  return (
    <Modal
      open={open}
      title={request ? `执行退款申请 ${request.requestNo}` : '登记退款'}
      width={720}
      okText={request ? '执行并生成退款单' : '退款'}
      cancelText="取消"
      confirmLoading={saving}
      okButtonProps={{ disabled: !info || exhausted }}
      onOk={submit}
      onCancel={onClose}
      destroyOnHidden
    >
      <Space orientation="vertical" size={14} style={{ width: '100%' }}>
        <RefundInfoError
          error={loadError}
          onRetry={() => setRetry((n) => n + 1)}
        />
        {request && (
          <Callout icon={null}>
            <b style={{ color: palette.ink }}>
              申请：{formatAmount(request.amount, request.currencyCode)} ·{' '}
              {request.reasonName} · 建议{request.methodName}
            </b>
            <div style={{ fontSize: 12, marginTop: 2 }}>
              {request.applicantName} 提交
              {request.asNo ? ` · 售后单 ${request.asNo}` : ''}
              {request.payeeInfo ? ` · 收款信息：${request.payeeInfo}` : ''}
              {request.remark ? ` · ${request.remark}` : ''}
            </div>
          </Callout>
        )}
        {cancels.length > 0 && (
          <Callout tone="action">
            {cancelled ? '订单已经取消' : '执行后订单会同时取消'}{' '}
            <b style={{ color: palette.ink }}>
              {cancels.map((x) => `${x.itemName} × ${x.quantity}`).join('、')}
            </b>
            {exhausted
              ? '，多收的钱已在待处理多收里处理完，不能再退，请驳回这张申请'
              : cancelled
                ? '，这次只退款'
                : '，采购需求跟着减少'}
          </Callout>
        )}
        {info && (
          <DuplicateRefundAlert
            refunds={info.refunds}
            requests={info.pendingRequests?.filter((x) => x.id !== request?.id)}
            currency={cur}
            soNo={info.soNo}
            verb={request ? '执行' : '登记'}
          />
        )}
        {info && (
          <div style={{ fontSize: 12, color: palette.mute }}>
            {info.soNo} · 已到账 {formatAmount(info.received, cur)} · 已退{' '}
            {formatAmount(info.refunded, cur)} · 最多还能退{' '}
            <b style={{ color: palette.ink }}>
              {formatAmount(refundableMax, cur)}
            </b>
          </div>
        )}
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fill, minmax(150px, 1fr))',
            gap: 12,
          }}
        >
          <div>
            {label('退款日期')}
            <DatePicker
              value={date}
              allowClear={false}
              disabledDate={(d) => d.isAfter(dayjs(), 'day')}
              onChange={(d) => d && setDate(d)}
              style={{ width: '100%' }}
            />
          </div>
          <div>
            {label('原因')}
            <Select
              status={errs.status('reason')}
              value={reason}
              onChange={setReason}
              style={{ width: '100%' }}
              placeholder="选择原因"
              options={reasons.map((r) => ({ value: r.code, label: r.name }))}
            />
            {errs.error('reason')}
          </div>
          <div>
            {label('退款金额')}
            <InputNumber<number>
              status={errs.status('amount')}
              min={0.01}
              max={
                request
                  ? info
                    ? Math.min(Number(request.amount), refundableMax)
                    : Number(request.amount)
                  : info?.refundable
              }
              precision={2}
              prefix={cur}
              value={amount}
              onChange={setAmount}
              style={{ width: '100%' }}
              aria-label="退款金额"
            />
            {errs.error('amount')}
          </div>
          {!toCredit && (
            <div>
              {label('实际退出人民币')}
              <InputNumber<number>
                min={0.01}
                precision={2}
                prefix="CNY"
                value={cny}
                onChange={(v) => {
                  setCny(v);
                  setCnyTouched(true);
                }}
                style={{ width: '100%' }}
                aria-label="实际退出人民币"
              />
            </div>
          )}
        </div>
        <div>
          {label('去向')}
          <RefundMethodCards
            info={info}
            value={method}
            hints={METHOD_HINTS}
            onChange={(m) => {
              setMethod(m);
              setBankAccountId(
                m === REFUND_PLATFORM
                  ? info?.defaultBankAccountId
                  : m === REFUND_TO_CREDIT
                    ? undefined
                    : bankAccountId,
              );
            }}
          />
        </div>
        {!toCredit && (
          <RefundAccountSelect
            value={bankAccountId}
            onChange={setBankAccountId}
            status={errs.status('bank')}
            error={errs.error('bank')}
          />
        )}
        {info &&
          (toCredit ? (
            <Callout>
              <div>
                按订单现金收款的加权到账汇率 {formatRate(info.creditRate)}{' '}
                折算并锁定：
                <b style={{ color: palette.ink }}>
                  {lockedCny != null ? formatAmount(lockedCny, 'CNY') : '—'}
                </b>
              </div>
              <div
                style={{ color: palette.ink, fontWeight: 600, marginTop: 4 }}
              >
                客户 {cur} 余额将增加 {amount ? formatAmount(amount, cur) : '—'}
                ，可在下一张 PI 抵扣；仍冲减这张订单的毛利
              </div>
            </Callout>
          ) : (
            <div style={{ fontSize: 12, color: palette.mute }}>
              默认按这张订单的平均到账汇率 {formatRate(info.averageRate)}{' '}
              折算，按平台或银行实际扣款修改；退款会冲减这张订单的毛利。
            </div>
          ))}
        <div>
          {toCredit ? (
            <div style={{ fontSize: 12, color: palette.sub, marginBottom: 6 }}>
              凭证（选填）
            </div>
          ) : (
            label('凭证')
          )}
          <AttachmentWall
            ownerType="REFUND"
            value={files}
            onChange={setFiles}
            max={10}
            accept={ACCEPT_PROOF}
          />
          {errs.error('files')}
        </div>
        {!request && asOptions.length > 0 && (
          <div>
            <FieldLabel>关联售后单（选填）</FieldLabel>
            <Select
              allowClear
              style={{ width: '100%' }}
              placeholder="请选择"
              value={afterSalesId}
              onChange={setAfterSalesId}
              options={asOptions}
              aria-label="关联售后单"
            />
          </div>
        )}
        <div>
          <FieldLabel>说明（选填）</FieldLabel>
          <Input
            aria-label="说明"
            maxLength={500}
            value={remark}
            onChange={(e) => setRemark(e.target.value)}
          />
        </div>
      </Space>
    </Modal>
  );
};

export default RefundModal;
