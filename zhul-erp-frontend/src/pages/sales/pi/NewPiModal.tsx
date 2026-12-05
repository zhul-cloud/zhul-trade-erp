import {
  Alert,
  App,
  Button,
  Checkbox,
  Input,
  InputNumber,
  Modal,
  Pagination,
  Skeleton,
} from 'antd';
import {
  CircleCheck,
  Info,
  ListChecks,
  Search,
  TriangleAlert,
} from 'lucide-react';
import React, { useEffect, useMemo, useState } from 'react';
import { Callout } from '@/components/Callout';
import { CellAlert } from '@/components/CellAlert';
import { EmptyState } from '@/components/EmptyState';
import { ReasonButton } from '@/components/ReasonButton';
import { useCountries } from '@/pages/product/components/useCountries';
import { useAppTheme } from '@/theme/AppTheme';
import { choiceCard } from '@/theme/selection';
import { formatAmount, formatDateTime } from '@/utils/format';
import { liveRequests } from '@/utils/liveRequests';
import { Pill } from '../components';
import {
  type CandidateCustomer,
  type CandidateQuotation,
  type Pi,
  piApi,
  readBizError,
} from '../service';

const num: React.CSSProperties = { fontVariantNumeric: 'tabular-nums' };
/** 左侧客户、右侧报价单每页条数（12-04 反馈第 8 条：客户多时分页，不再一长串滚动） */
const CUSTOMER_PAGE = 6;
const QUOTATION_PAGE = 4;

/** 选中的报价行 → 数量 */
type Picked = Map<number, number>;

/**
 * 选中的型号里已在其他 PI 中的：PI 号 → 型号（UI-139 第 7 批 N7：全选不再勾这类型号，
 * 手动勾上的在页脚写明，生成前再确认一次）
 */
export const pickedDuplicates = (
  quotations: CandidateQuotation[],
  picked: Picked,
) => {
  const out = new Map<string, string[]>();
  for (const q of quotations) {
    for (const i of q.items) {
      if (!i.inPiNo || !picked.has(i.quotationItemId)) continue;
      out.set(i.inPiNo, [...(out.get(i.inPiNo) ?? []), i.model]);
    }
  }
  return out;
};

export const QuotationLines: React.FC<{
  q: CandidateQuotation;
  picked: Picked;
  onChange: (next: Picked) => void;
}> = ({ q, picked, onChange }) => {
  const { palette } = useAppTheme();
  // 全选只管可以开的型号：已在其他 PI 中、已成交的要单独手动勾（与默认勾选规则一致，UI-139 第 6 批）
  const open = q.items.filter((i) => !i.inPiNo && !i.won);
  const all =
    open.length > 0 && open.every((i) => picked.has(i.quotationItemId));
  const some = q.items.some((i) => picked.has(i.quotationItemId));
  const toggleAll = (checked: boolean) => {
    const next = new Map(picked);
    for (const i of checked ? open : q.items) {
      if (checked)
        next.set(i.quotationItemId, next.get(i.quotationItemId) ?? i.quantity);
      else next.delete(i.quotationItemId);
    }
    onChange(next);
  };
  return (
    <div style={{ display: 'grid', gap: 6 }}>
      <Checkbox
        checked={all}
        indeterminate={!all && some}
        disabled={open.length === 0 && !some}
        onChange={(e) => toggleAll(e.target.checked)}
        style={{ fontSize: 12, color: palette.sub }}
      >
        全选
      </Checkbox>
      {q.items.map((i) => {
        const checked = picked.has(i.quotationItemId);
        return (
          <div
            key={i.quotationItemId}
            style={{
              display: 'grid',
              gridTemplateColumns: '24px minmax(0, 1fr) 96px 110px 120px',
              gap: 10,
              alignItems: 'center',
              padding: '8px 10px',
              borderRadius: 10,
              // lint-ui-ignore choice-card: 带勾选框的多选行，勾选框已是实色标记
              background: checked ? palette.primarySoft : palette.inset,
              border: `1px solid ${checked ? palette.primaryLine : palette.hairline}`,
            }}
          >
            <Checkbox
              checked={checked}
              aria-label={`选择 ${i.model}`}
              onChange={(e) => {
                const next = new Map(picked);
                if (e.target.checked) next.set(i.quotationItemId, i.quantity);
                else next.delete(i.quotationItemId);
                onChange(next);
              }}
            />
            <div style={{ minWidth: 0 }}>
              <div style={{ fontWeight: 600, color: palette.ink }}>
                {i.model}
                {i.won && (
                  <span style={{ marginLeft: 8 }}>
                    <Pill tone="green">已成交</Pill>
                  </span>
                )}
                {i.inPiNo && (
                  <span style={{ marginLeft: 8 }}>
                    <Pill tone="orange">已在 {i.inPiNo} 中</Pill>
                  </span>
                )}
              </div>
              <div style={{ fontSize: 12, color: palette.mute }}>
                {[i.brand, i.category].filter(Boolean).join(' · ')}
                {checked && i.inPiNo && (
                  <span style={{ color: palette.orange }}>
                    {' '}
                    · 会和 {i.inPiNo} 重复开 PI
                  </span>
                )}
              </div>
            </div>
            <InputNumber
              size="small"
              min={1}
              precision={0}
              disabled={!checked}
              value={checked ? picked.get(i.quotationItemId) : i.quantity}
              onChange={(v) => {
                const next = new Map(picked);
                next.set(i.quotationItemId, v ?? 1);
                onChange(next);
              }}
              aria-label="数量"
              style={{ width: '100%' }}
            />
            <span style={{ ...num, textAlign: 'right', color: palette.sub }}>
              {formatAmount(i.unitPrice, q.currencyCode)}
            </span>
            <b style={{ ...num, textAlign: 'right' }}>
              {formatAmount(
                i.unitPrice * (picked.get(i.quotationItemId) ?? i.quantity),
                q.currencyCode,
              )}
            </b>
          </div>
        );
      })}
    </div>
  );
};

/**
 * 新建 PI：传 quotationId 时按这张报价单开（带入全部型号，可取消勾选、改数量）；
 * 不传时先选客户，再从该客户已发送 / 部分成交的报价单里挑型号（同一币种）。
 */
const NewPiModal: React.FC<{
  open: boolean;
  quotationId?: number;
  onClose: () => void;
  onCreated: (pi: Pi) => void;
}> = ({ open, quotationId, onClose, onCreated }) => {
  const { message, modal } = App.useApp();
  const { palette } = useAppTheme();
  const { zhOf } = useCountries();
  const [customers, setCustomers] = useState<CandidateCustomer[]>();
  const [keyword, setKeyword] = useState('');
  const [customerPage, setCustomerPage] = useState(1);
  const [customer, setCustomer] = useState<CandidateCustomer>();
  const [quotations, setQuotations] = useState<CandidateQuotation[]>();
  const [quotationPage, setQuotationPage] = useState(1);
  /** 按型号搜到的客户：右侧只显示匹配的型号，可以展开全部 */
  const [model, setModel] = useState<string>();
  const [showAll, setShowAll] = useState(false);
  const [picked, setPicked] = useState<Picked>(new Map());
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!open) return undefined;
    const { live, cancel } = liveRequests();
    setError(undefined);
    setPicked(new Map());
    setQuotations(undefined);
    setCustomer(undefined);
    if (quotationId) {
      live(piApi.candidateQuotation(quotationId))
        .then((q) => {
          setQuotations([q]);
          // 默认带入未成交、也不在别的 PI 里的型号：已在 PI 里的再勾就会重复开 PI（UI-139）
          setPicked(
            new Map(
              q.items
                .filter((i) => !i.won && !i.inPiNo)
                .map((i) => [i.quotationItemId, i.quantity]),
            ),
          );
        })
        .catch((e) => setError(readBizError(e).message));
    } else {
      setKeyword('');
    }
    return cancel;
  }, [open, quotationId]);

  // 按客户名称或型号搜，后端匹配（输入停顿 300ms 再查）
  useEffect(() => {
    if (!open || quotationId) return undefined;
    const { live, cancel } = liveRequests();
    setCustomers(undefined);
    const timer = window.setTimeout(() => {
      live(piApi.candidateCustomers(keyword.trim() || undefined))
        .then((list) => {
          setCustomers(list);
          setCustomerPage(1);
        })
        .catch((e) => setError(readBizError(e).message));
    }, 300);
    return () => {
      window.clearTimeout(timer);
      cancel();
    };
  }, [open, quotationId, keyword]);

  const pickCustomer = (c: CandidateCustomer) => {
    const m = c.modelQuotationCount ? keyword.trim() : undefined;
    setCustomer(c);
    setModel(m);
    setShowAll(false);
    setQuotations(undefined);
    setQuotationPage(1);
    setPicked(new Map());
    piApi
      .candidateQuotations(c.customerId, m)
      .then(setQuotations)
      .catch((e) => setError(readBizError(e).message));
  };

  const currencies = useMemo(() => {
    const set = new Set<string>();
    for (const q of quotations ?? []) {
      if (q.items.some((i) => picked.has(i.quotationItemId)))
        set.add(q.currencyCode);
    }
    return [...set];
  }, [quotations, picked]);

  const pickedTotal = useMemo(() => {
    let t = 0;
    for (const q of quotations ?? []) {
      for (const i of q.items) {
        const qty = picked.get(i.quotationItemId);
        if (qty) t += i.unitPrice * qty;
      }
    }
    return t;
  }, [quotations, picked]);

  const create = async () => {
    setBusy(true);
    try {
      const pi = await piApi.create(
        [...picked.entries()].map(([quotationItemId, quantity]) => ({
          quotationItemId,
          quantity,
        })),
      );
      message.success(`已生成草稿 PI ${pi.piNo}`);
      onCreated(pi);
    } catch (e) {
      message.error(readBizError(e).message);
    } finally {
      setBusy(false);
    }
  };

  const dupes = pickedDuplicates(quotations ?? [], picked);
  const dupeCount = [...dupes.values()].reduce((n, m) => n + m.length, 0);
  const dupeNos = [...dupes.keys()].join('、');
  /** 勾了已在其他 PI 中的型号：先确认，写明会和哪张 PI 重复 */
  const submit = () => {
    if (dupeCount === 0) {
      create();
      return;
    }
    modal.confirm({
      title: `其中 ${dupeCount} 个型号已在 ${dupeNos} 中，仍要生成？`,
      content: (
        <div style={{ display: 'grid', gap: 4 }}>
          {[...dupes.entries()].map(([no, models]) => (
            <div key={no}>
              {no}：{models.join('、')}
            </div>
          ))}
          <div style={{ color: palette.sub }}>
            生成后这些型号会同时出现在两张 PI 上；客户只要一份时，先取消勾选。
          </div>
        </div>
      ),
      okText: '仍要生成',
      cancelText: '回去修改',
      onOk: create,
    });
  };

  const mixed = currencies.length > 1;
  const single = quotationId ? quotations?.[0] : undefined;
  // 按报价单开：未成交的型号都已在别的 PI 里
  const unwon = single?.items.filter((i) => !i.won) ?? [];
  const allInPi = unwon.length > 0 && unwon.every((i) => i.inPiNo);
  const shownCustomers = (customers ?? []).slice(
    (customerPage - 1) * CUSTOMER_PAGE,
    customerPage * CUSTOMER_PAGE,
  );
  const shownQuotations = (quotations ?? []).slice(
    (quotationPage - 1) * QUOTATION_PAGE,
    quotationPage * QUOTATION_PAGE,
  );
  /** 按型号搜到时只显示匹配的型号行 */
  const visible = (q: CandidateQuotation): CandidateQuotation =>
    model && !showAll
      ? {
          ...q,
          items: q.items.filter((i) =>
            i.model?.toLowerCase().includes(model.toLowerCase()),
          ),
        }
      : q;

  const quotationBlock = (full: CandidateQuotation) => {
    const q = visible(full);
    return (
      <div
        className="zhul-card"
        key={q.quotationId}
        style={{
          padding: 14,
        }}
      >
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 8,
            marginBottom: 10,
          }}
        >
          <b style={{ color: palette.ink }}>{q.quotationNo}</b>
          <Pill tone={q.status === 6 ? 'green' : 'info'} dot>
            {q.statusName}
          </Pill>
          <span style={{ fontSize: 12, color: palette.mute }}>
            {q.sentAt ? `${formatDateTime(q.sentAt).slice(0, 16)} 发送` : ''}
            {q.items.length < full.items.length &&
              ` · 含 ${full.items.length} 个型号，这里只显示匹配的 ${q.items.length} 个`}
          </span>
          <span style={{ ...num, marginLeft: 'auto', color: palette.sub }}>
            {formatAmount(q.totalAmount, q.currencyCode)}
          </span>
        </div>
        <QuotationLines q={q} picked={picked} onChange={setPicked} />
        {quotationId && q.fees.length > 0 && (
          <div style={{ fontSize: 12, color: palette.mute, marginTop: 8 }}>
            <Info size="1em" /> 一并带入费用：
            {q.fees
              .map(
                (f) => `${f.feeName} ${formatAmount(f.amount, q.currencyCode)}`,
              )
              .join('、')}
          </div>
        )}
      </div>
    );
  };

  return (
    <Modal
      open={open}
      onCancel={onClose}
      width={quotationId ? 760 : 960}
      title={
        quotationId
          ? `按报价单开 PI${single ? ` · ${single.quotationNo}` : ''}`
          : '新建 PI · 从报价单挑型号'
      }
      footer={[
        <span
          key="sum"
          style={{ float: 'left', lineHeight: '32px', color: palette.sub }}
        >
          已选 {picked.size} 个型号
          {picked.size > 0 && !mixed && currencies[0] && (
            <b style={{ ...num, marginLeft: 8, color: palette.ink }}>
              {formatAmount(pickedTotal, currencies[0])}
            </b>
          )}
          {dupeCount > 0 && (
            <span style={{ marginLeft: 12 }}>
              <CellAlert>
                其中 {dupeCount} 个会和 {dupeNos} 重复
              </CellAlert>
            </span>
          )}
        </span>,
        <Button key="cancel" onClick={onClose}>
          取消
        </Button>,
        <ReasonButton
          key="ok"
          type="primary"
          loading={busy}
          disabledReason={
            mixed
              ? '选中的型号币种不同，一张 PI 只能用一种币种'
              : picked.size === 0
                ? allInPi
                  ? '型号都已在 PI 中'
                  : '先勾选要开 PI 的型号'
                : undefined
          }
          onClick={submit}
        >
          生成草稿 PI
        </ReasonButton>,
      ]}
    >
      {error ? (
        <Alert type="error" showIcon title={error} />
      ) : quotationId ? (
        !single ? (
          <Skeleton active paragraph={{ rows: 6 }} />
        ) : (
          <>
            <div style={{ fontSize: 13, color: palette.sub, marginBottom: 12 }}>
              取消勾选客户不要的型号、按客户确认的数量修改；单价默认取报价单售价，生成后在
              PI 上还能调整。
            </div>
            {allInPi && (
              <Callout style={{ marginBottom: 12 }}>
                未成交的型号都已在{' '}
                {[...new Set(unwon.map((i) => i.inPiNo))].join('、')}{' '}
                中，不用再开 PI；再勾选会重复开 PI。
              </Callout>
            )}
            {quotationBlock(single)}
          </>
        )
      ) : (
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: '280px minmax(0, 1fr)',
            gap: 16,
            minHeight: 420,
          }}
        >
          <div style={{ display: 'grid', gap: 8, alignContent: 'start' }}>
            <Input
              allowClear
              prefix={<Search size="1em" />}
              placeholder="搜索客户名称或型号"
              value={keyword}
              onChange={(e) => setKeyword(e.target.value)}
            />
            <div style={{ fontSize: 12, color: palette.mute }}>
              只列出有「已发送 / 部分成交」报价单的客户
            </div>
            <div style={{ display: 'grid', gap: 6 }}>
              {!customers ? (
                <Skeleton active paragraph={{ rows: 5 }} />
              ) : shownCustomers.length === 0 ? (
                <EmptyState compact title="没有可开 PI 的报价单" />
              ) : (
                shownCustomers.map((c) => {
                  const active = customer?.customerId === c.customerId;
                  return (
                    <button
                      type="button"
                      key={c.customerId}
                      onClick={() => pickCustomer(c)}
                      style={{
                        all: 'unset',
                        cursor: 'pointer',
                        padding: '10px 12px',
                        borderRadius: 10,
                        ...choiceCard(palette, active, { bg: palette.inset }),
                      }}
                    >
                      <div
                        style={{
                          fontWeight: 600,
                          color: palette.ink,
                          display: 'flex',
                          gap: 6,
                        }}
                      >
                        {c.customerName}
                        {active && (
                          <CircleCheck
                            size="1em"
                            style={{ color: palette.link }}
                          />
                        )}
                      </div>
                      <div style={{ fontSize: 12, color: palette.mute }}>
                        {[
                          zhOf(c.country),
                          c.modelQuotationCount
                            ? `${c.modelQuotationCount} 张报价单含这个型号`
                            : `${c.quotationCount} 张报价单`,
                        ]
                          .filter(Boolean)
                          .join(' · ')}
                      </div>
                    </button>
                  );
                })
              )}
            </div>
            {(customers?.length ?? 0) > CUSTOMER_PAGE && (
              <div style={{ display: 'flex', alignItems: 'center' }}>
                <span style={{ fontSize: 12, color: palette.mute }}>
                  共 {customers?.length} 个客户
                </span>
                <Pagination
                  size="small"
                  style={{ marginLeft: 'auto' }}
                  current={customerPage}
                  pageSize={CUSTOMER_PAGE}
                  total={customers?.length}
                  showSizeChanger={false}
                  onChange={setCustomerPage}
                />
              </div>
            )}
          </div>
          <div
            style={{
              display: 'grid',
              gap: 12,
              alignContent: 'start',
              maxHeight: 520,
              overflow: 'auto',
            }}
          >
            {mixed && (
              <Alert
                type="warning"
                showIcon
                icon={<TriangleAlert size="1em" />}
                title={`所选报价单币种不同（${currencies.join('、')}），请分开开 PI`}
              />
            )}
            {!customer ? (
              <EmptyState compact title="先在左边选一个客户" />
            ) : !quotations ? (
              <Skeleton active paragraph={{ rows: 8 }} />
            ) : (
              <>
                <div style={{ fontSize: 13, color: palette.sub }}>
                  {customer.customerName}{' '}
                  的报价单（按发送时间从新到旧），可以跨多张报价单挑型号；没有费用行时默认加
                  Shipping Cost、Bank Charge 两行。
                </div>
                {shownQuotations.map(quotationBlock)}
                {model && (
                  <Button
                    type="link"
                    icon={<ListChecks size="1em" />}
                    style={{ justifySelf: 'start', paddingInline: 0 }}
                    onClick={() => setShowAll((v) => !v)}
                  >
                    {showAll ? '只显示匹配的型号' : '显示这些报价单的全部型号'}
                  </Button>
                )}
                {quotations.length > QUOTATION_PAGE && (
                  <div style={{ display: 'flex', alignItems: 'center' }}>
                    <span style={{ fontSize: 12, color: palette.mute }}>
                      共 {quotations.length} 张报价单
                    </span>
                    <Pagination
                      size="small"
                      style={{ marginLeft: 'auto' }}
                      current={quotationPage}
                      pageSize={QUOTATION_PAGE}
                      total={quotations.length}
                      showSizeChanger={false}
                      onChange={setQuotationPage}
                    />
                  </div>
                )}
              </>
            )}
          </div>
        </div>
      )}
    </Modal>
  );
};

export default NewPiModal;
