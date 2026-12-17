import { Alert, App, Button, Input, InputNumber, Modal, Select } from 'antd';
import { CircleCheck, Copy } from 'lucide-react';
import React, { useEffect, useState } from 'react';
import { CURRENCIES } from '@/pages/quotation/components';
import {
  LEAD_SHIFT,
  type LeadChoice,
  leadChoices,
} from '@/pages/quotation/textOptions';
import { useAppTheme } from '@/theme/AppTheme';
import { MONO_FONT } from '@/theme/fonts';
import { formatAmount, formatRate } from '@/utils/format';
import {
  AgeText,
  ConditionPill,
  LeadTimeText,
  TaxHint,
  useQuoteDicts,
} from '../shared/components';
import {
  type PriceQuote,
  type PriceQuoteBody,
  type PriceRecord,
  priceHistoryApi,
  readBizError,
} from '../shared/service';

interface Form {
  /** 正在按哪个算：改毛利率反算单价，改单价反算毛利率 */
  by: 'margin' | 'price';
  margin: number | null;
  price: number | null;
  currency: string;
  quantity: number | null;
  /** 空：取询价记录自己的货况 */
  condition?: number;
  leadTime: LeadChoice;
}

/** 默认毛利率 10%（用户 2026-12-17 定） */
export const DEFAULT_FORM: Form = {
  by: 'margin',
  margin: 10,
  price: null,
  currency: 'USD',
  quantity: 1,
  leadTime: LEAD_SHIFT,
};

/** 请求参数；正在填的数字还空着时返回 undefined，不请求 */
export const toBody = (f: Form): PriceQuoteBody | undefined => {
  const value = f.by === 'margin' ? f.margin : f.price;
  if (value == null || f.quantity == null) return undefined;
  return {
    ...(f.by === 'margin' ? { marginRate: value } : { unitPrice: value }),
    currencyCode: f.currency,
    quantity: f.quantity,
    condition: f.condition,
    leadTime: String(f.leadTime),
  };
};

/**
 * 按询价记录直接生成文字报价（2026-12-17 反馈第 6 条）：默认毛利率 10%，
 * 只生成文字给业务员复制，不留报价单。
 */
const TextQuoteModal: React.FC<{
  record?: PriceRecord;
  model: string;
  onClose: () => void;
}> = ({ record, model, onClose }) => {
  const { message, modal } = App.useApp();
  const { palette } = useAppTheme();
  const { conditionOptions, leadTimeOptions } = useQuoteDicts();
  const [form, setForm] = useState<Form>(DEFAULT_FORM);
  const [quote, setQuote] = useState<PriceQuote>();
  const [text, setText] = useState('');
  const [edited, setEdited] = useState(false);
  const [copied, setCopied] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string>();
  const id = record?.id;

  useEffect(() => {
    setForm(DEFAULT_FORM);
    setQuote(undefined);
    setText('');
    setEdited(false);
    setCopied(false);
    setError(undefined);
  }, [id]);

  useEffect(() => {
    const body = toBody(form);
    if (id == null || !body) return undefined;
    let live = true;
    // 马上进入加载：这时「复制」不可点，不会复制到改之前的文字
    setLoading(true);
    const timer = setTimeout(() => {
      priceHistoryApi
        .textQuote(id, body)
        .then((r) => {
          if (!live) return;
          setQuote(r);
          setText(r.text);
          setEdited(false);
          setCopied(false);
          setError(undefined);
        })
        .catch((e) => live && setError(readBizError(e).message))
        .finally(() => live && setLoading(false));
    }, 300);
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [id, form]);

  const change = (next: Partial<Form>) => {
    const apply = () => setForm((f) => ({ ...f, ...next }));
    if (!edited) {
      apply();
      return;
    }
    modal.confirm({
      title: '重新生成会覆盖你改过的文字',
      content: '你在文字框里手改过内容，改选后会按新选择重新生成。',
      okText: '重新生成',
      cancelText: '取消',
      // 确认后再改就不重复问
      onOk: () => {
        setEdited(false);
        apply();
      },
    });
  };

  const copy = () => {
    navigator.clipboard
      .writeText(text)
      .then(() => setCopied(true))
      .catch(() => message.error('复制失败，请手动选择文字复制'));
  };

  const label = (t: string) => (
    <span style={{ fontSize: 13, color: palette.sub }}>{t}</span>
  );
  const field = (t: string, control: React.ReactNode) => (
    <div style={{ display: 'grid', gap: 6, minWidth: 0 }}>
      {label(t)}
      {control}
    </div>
  );
  const grid = (columns: number): React.CSSProperties => ({
    display: 'grid',
    gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))`,
    gap: 12,
  });
  const full = { width: '100%' };
  const ready = !!text && !loading && !error && !!toBody(form);

  return (
    <Modal
      open={!!record}
      onCancel={onClose}
      width={720}
      title={`文字报价 · ${model}`}
      footer={[
        <Button key="close" onClick={onClose}>
          关闭
        </Button>,
        <Button
          key="copy"
          type="primary"
          icon={<Copy size="1em" />}
          disabled={!ready}
          onClick={copy}
        >
          复制
        </Button>,
      ]}
    >
      {record && (
        <div style={{ display: 'grid', gap: 16 }}>
          <div
            style={{
              padding: '12px 14px',
              borderRadius: 8,
              background: palette.inset,
              display: 'grid',
              gap: 4,
            }}
          >
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                flexWrap: 'wrap',
                gap: 8,
              }}
            >
              <b style={{ color: palette.ink }}>
                询价 {formatAmount(record.unitPriceCny ?? 0, 'CNY')}
              </b>
              <ConditionPill value={record.itemCondition} />
              <TaxHint
                taxIncluded={record.taxIncluded}
                taxRate={record.taxRate}
                unitPrice={record.unitPrice}
              />
              <span style={{ color: palette.sub, fontSize: 13 }}>
                采购货期 <LeadTimeText value={record.leadTime} />
              </span>
            </div>
            <div style={{ fontSize: 12, color: palette.mute }}>
              {record.daysAgo != null && (
                <>
                  <AgeText days={record.daysAgo} date={record.quotedAt} /> ·{' '}
                </>
              )}
              {record.quotedByName ?? '—'}
            </div>
          </div>
          <div style={{ display: 'grid', gap: 6 }}>
            <div style={grid(4)}>
              {field(
                '毛利率（%）',
                <InputNumber
                  aria-label="毛利率"
                  min={0}
                  max={95}
                  precision={form.by === 'margin' ? undefined : 2}
                  style={full}
                  value={form.by === 'margin' ? form.margin : quote?.marginRate}
                  onChange={(v) => change({ by: 'margin', margin: v })}
                />,
              )}
              {field(
                '币种',
                <Select
                  aria-label="币种"
                  style={full}
                  value={form.currency}
                  options={CURRENCIES.map((c) => ({ value: c, label: c }))}
                  // 换币种后原来手填的单价不再有意义，按当前毛利率重算
                  onChange={(currency) =>
                    change({
                      currency,
                      by: 'margin',
                      margin:
                        form.by === 'margin'
                          ? form.margin
                          : (quote?.marginRate ?? 10),
                    })
                  }
                />,
              )}
              {field(
                '单价',
                <InputNumber
                  aria-label="单价"
                  min={0.01}
                  precision={form.by === 'price' ? undefined : 2}
                  prefix={quote?.currencySymbol}
                  style={full}
                  value={form.by === 'price' ? form.price : quote?.unitPrice}
                  onChange={(v) => change({ by: 'price', price: v })}
                />,
              )}
              {field(
                '数量',
                <InputNumber
                  aria-label="数量"
                  min={1}
                  max={999999}
                  precision={0}
                  style={full}
                  value={form.quantity}
                  onChange={(v) => change({ quantity: v })}
                />,
              )}
            </div>
            {quote && !error && (
              <div style={{ fontSize: 12, color: palette.mute }}>
                {form.by === 'margin'
                  ? `${formatAmount(quote.costPrice, 'CNY')} ÷ (1 − ${form.margin ?? 0}%) ÷ 汇率 ${formatRate(quote.exchangeRate)}`
                  : `成本 ${formatAmount(quote.costPrice, 'CNY')} · 汇率 ${formatRate(quote.exchangeRate)} · 毛利率 ${quote.marginRate ?? '—'}%`}
                {quote.belowFloor && (
                  <span style={{ color: palette.redInk, marginLeft: 8 }}>
                    低于「{quote.conditionName}」红线 {quote.floorMargin}%
                  </span>
                )}
              </div>
            )}
          </div>
          <div style={grid(2)}>
            {field(
              '报价货况',
              <Select
                aria-label="报价货况"
                style={full}
                value={form.condition ?? quote?.condition}
                options={conditionOptions}
                onChange={(condition: number) => change({ condition })}
              />,
            )}
            {field(
              '报价货期',
              <Select<LeadChoice>
                aria-label="报价货期"
                style={full}
                value={form.leadTime}
                options={leadChoices(leadTimeOptions)}
                onChange={(leadTime) => change({ leadTime })}
              />,
            )}
          </div>
          <div style={{ display: 'grid', gap: 6 }}>
            {label('发给客户的文字')}
            {error ? (
              <Alert type="error" showIcon title={error} />
            ) : (
              <Input.TextArea
                aria-label="发给客户的文字"
                value={text}
                onChange={(e) => {
                  setText(e.target.value);
                  setEdited(true);
                  setCopied(false);
                }}
                autoSize={{ minRows: 3, maxRows: 10 }}
                style={{ fontFamily: MONO_FONT, fontSize: 13 }}
              />
            )}
          </div>
          {copied ? (
            <div
              role="status"
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 8,
                padding: '10px 14px',
                borderRadius: 8,
                background: palette.greenSoft,
                color: palette.greenInk,
              }}
            >
              <CircleCheck size="1em" /> 已复制，可以粘贴给客户了
            </div>
          ) : (
            <div style={{ fontSize: 12, color: palette.mute }}>
              只生成文字，不留报价单；客户要下单时再新建报价单
            </div>
          )}
        </div>
      )}
    </Modal>
  );
};

export default TextQuoteModal;
