import { history } from '@umijs/max';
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
  Copy,
  Info,
  ListChecks,
  Search,
  TriangleAlert,
} from 'lucide-react';
import React, { useEffect, useMemo, useState } from 'react';
import { Callout } from '@/components/Callout';
import { CellAlert } from '@/components/CellAlert';
import { EmptyState } from '@/components/EmptyState';
import { feeLabelOf } from '@/components/FeeRows';
import { ReasonButton } from '@/components/ReasonButton';
import { useCountries } from '@/pages/product/components/useCountries';
import { PATHS } from '@/pages/quotation/components';
import { quotationApi } from '@/pages/quotation/service';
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

/** 报价单状态：3-已成交、6-部分成交 */
const QUOTATION_WON = 3;
const QUOTATION_PARTIAL = 6;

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

/** 型号里与关键词相同的文字（不分大小写）；没有命中时为空 */
export const hitRange = (model: string | undefined, keyword?: string) => {
  const kw = keyword?.trim().toLowerCase();
  if (!model || !kw) return undefined;
  const at = model.toLowerCase().indexOf(kw);
  return at < 0 ? undefined : ([at, at + kw.length] as const);
};

/**
 * 按型号搜到报价单后默认勾上的行（spec sales/proforma-invoice「按型号搜索报价单开 PI」，openspec feedback-1211）：
 * 命中关键词、未成交、也不在其他 PI 中的行；同一型号只勾最新发送的那张报价单里的（列表已按发送时间从新到旧），
 * 已经勾着的型号不再重复勾
 */
export const defaultHits = (
  quotations: CandidateQuotation[],
  keyword: string | undefined,
  picked: Picked,
): Picked => {
  const next = new Map(picked);
  if (!keyword?.trim()) return next;
  const models = new Set<string>();
  for (const q of quotations)
    for (const i of q.items)
      if (picked.has(i.quotationItemId)) models.add(i.model.toLowerCase());
  for (const q of quotations)
    for (const i of q.items) {
      const key = i.model.toLowerCase();
      if (i.won || i.inPiNo || models.has(key) || !hitRange(i.model, keyword))
        continue;
      models.add(key);
      next.set(i.quotationItemId, i.quantity);
    }
  return next;
};

/** 型号文字，命中关键词的部分高亮（整行不加底色，免得和勾选的浅底混淆） */
const ModelText: React.FC<{ model: string; keyword?: string }> = ({
  model,
  keyword,
}) => {
  const { palette } = useAppTheme();
  const r = hitRange(model, keyword);
  if (!r) return <>{model}</>;
  return (
    <>
      {model.slice(0, r[0])}
      <mark
        style={{
          background: palette.primaryLine,
          color: 'inherit',
          padding: '0 1px',
          borderRadius: 3,
        }}
      >
        {model.slice(r[0], r[1])}
      </mark>
      {model.slice(r[1])}
    </>
  );
};

export const QuotationLines: React.FC<{
  q: CandidateQuotation;
  picked: Picked;
  onChange: (next: Picked) => void;
  /** 按型号搜时高亮命中的文字 */
  keyword?: string;
}> = ({ q, picked, onChange, keyword }) => {
  const { palette } = useAppTheme();
  /** 整张都已成交：再选是客户再次采购，行上不再逐个标「已成交」，全选也可用（openspec feedback-1217） */
  const allWon = q.status === QUOTATION_WON;
  // 全选只管可以开的型号：已在其他 PI 中、部分成交里已成交的要单独手动勾（与默认勾选规则一致，UI-139 第 6 批）
  const open = q.items.filter((i) => !i.inPiNo && (allWon || !i.won));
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
                <ModelText model={i.model} keyword={keyword} />
                {i.won && !allWon && (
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
 * 不传时先选客户，再从该客户已发送、部分成交或已成交的报价单里挑型号（同一币种）。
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
  /** 按型号搜到的客户：右侧显示命中报价单的全部型号，命中的文字高亮 */
  const [model, setModel] = useState<string>();
  const [picked, setPicked] = useState<Picked>(new Map());
  /** 这个客户看过的报价单：换搜索后不在当前结果里的已勾型号仍按它算合计、币种和生成（openspec feedback-1211） */
  const [seen, setSeen] = useState<Map<number, CandidateQuotation>>(new Map());
  const [showKept, setShowKept] = useState(false);
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);
  const [copying, setCopying] = useState<number>();

  useEffect(() => {
    if (!open) return undefined;
    const { live, cancel } = liveRequests();
    setError(undefined);
    setPicked(new Map());
    setSeen(new Map());
    setQuotations(undefined);
    setCustomer(undefined);
    if (quotationId) {
      live(piApi.candidateQuotation(quotationId))
        .then((q) => {
          setQuotations([q]);
          setSeen(new Map([[q.quotationId, q]]));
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

  const loadQuotations = (c: CandidateCustomer, keep: boolean) => {
    const m = c.modelQuotationCount ? keyword.trim() : undefined;
    setCustomer(c);
    setModel(m);
    setQuotations(undefined);
    setQuotationPage(1);
    setShowKept(false);
    if (!keep) {
      setPicked(new Map());
      setSeen(new Map());
    }
    piApi
      .candidateQuotations(c.customerId, m)
      .then((list) => {
        setQuotations(list);
        setSeen((prev) => {
          const next = new Map(keep ? prev : []);
          for (const q of list) next.set(q.quotationId, q);
          return next;
        });
        setPicked((prev) => defaultHits(list, m, keep ? prev : new Map()));
      })
      .catch((e) => setError(readBizError(e).message));
  };

  /** 同一个客户换搜索时保留已勾的型号；换客户时先确认再清空（一张 PI 只能开一个客户） */
  const pickCustomer = (c: CandidateCustomer) => {
    if (
      !customer ||
      c.customerId === customer.customerId ||
      picked.size === 0
    ) {
      loadQuotations(c, !!customer && c.customerId === customer.customerId);
      return;
    }
    modal.confirm({
      title: `换客户会清空已选的 ${picked.size} 个型号`,
      content: `一张 PI 只能开一个客户的型号。要保留，就先用 ${customer.customerName} 的型号生成 PI，再给 ${c.customerName} 开。`,
      okText: '换客户',
      cancelText: '取消',
      onOk: () => loadQuotations(c, false),
    });
  };

  /** 已勾、但不在当前搜索结果里的型号 */
  const kept = useMemo(() => {
    const shown = new Set((quotations ?? []).map((q) => q.quotationId));
    const out: {
      q: CandidateQuotation;
      item: CandidateQuotation['items'][number];
    }[] = [];
    for (const q of seen.values()) {
      if (shown.has(q.quotationId)) continue;
      for (const i of q.items)
        if (picked.has(i.quotationItemId)) out.push({ q, item: i });
    }
    return out;
  }, [seen, quotations, picked]);

  const currencies = useMemo(() => {
    const set = new Set<string>();
    for (const q of seen.values()) {
      if (q.items.some((i) => picked.has(i.quotationItemId)))
        set.add(q.currencyCode);
    }
    return [...set];
  }, [seen, picked]);

  const pickedTotal = useMemo(() => {
    let t = 0;
    for (const q of seen.values()) {
      for (const i of q.items) {
        const qty = picked.get(i.quotationItemId);
        if (qty) t += i.unitPrice * qty;
      }
    }
    return t;
  }, [seen, picked]);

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

  /** 价格或数量要变时复制成新报价单再走一遍；会离开这个弹窗，有已选型号时先确认 */
  const copyQuotation = async (q: CandidateQuotation) => {
    setCopying(q.quotationId);
    try {
      const res = await quotationApi.copy(q.quotationId);
      message.success(`已复制为新报价单 ${res.quotationNo}`);
      onClose();
      history.push(PATHS.detail(res.id));
    } catch (e) {
      message.error(readBizError(e).message);
    } finally {
      setCopying(undefined);
    }
  };
  const askCopy = (q: CandidateQuotation) => {
    if (picked.size === 0) {
      copyQuotation(q);
      return;
    }
    modal.confirm({
      title: `去新报价单会放弃已选的 ${picked.size} 个型号`,
      content: '要保留，就先生成这张 PI，再回来复制。',
      okText: '复制并打开',
      cancelText: '取消',
      onOk: () => copyQuotation(q),
    });
  };

  const dupes = pickedDuplicates([...seen.values()], picked);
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
  const quotationBlock = (q: CandidateQuotation) => {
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
          <Pill
            tone={
              q.status === QUOTATION_WON || q.status === QUOTATION_PARTIAL
                ? 'green'
                : 'info'
            }
            dot
          >
            {q.statusName}
          </Pill>
          <span style={{ fontSize: 12, color: palette.mute }}>
            {q.sentAt ? `${formatDateTime(q.sentAt).slice(0, 16)} 发送` : ''}
          </span>
          <span style={{ ...num, marginLeft: 'auto', color: palette.sub }}>
            {formatAmount(q.totalAmount, q.currencyCode)}
          </span>
          {!quotationId && q.status === QUOTATION_WON && (
            <Button
              size="small"
              icon={<Copy size="1em" />}
              loading={copying === q.quotationId}
              onClick={() => askCopy(q)}
            >
              复制为新报价单
            </Button>
          )}
        </div>
        <QuotationLines
          q={q}
          picked={picked}
          onChange={setPicked}
          keyword={model}
        />
        {quotationId && q.fees.length > 0 && (
          <div style={{ fontSize: 12, color: palette.mute, marginTop: 8 }}>
            <Info size="1em" /> 一并带入费用：
            {q.fees
              .map(
                (f) =>
                  `${feeLabelOf(f)} ${formatAmount(f.amount, q.currencyCode)}`,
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
              只列出发送过报价单的客户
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
                {kept.length > 0 && (
                  <Callout
                    icon={<ListChecks size="1em" />}
                    extra={
                      <Button
                        type="link"
                        size="small"
                        onClick={() => setShowKept((v) => !v)}
                      >
                        {showKept ? '收起' : '展开'}
                      </Button>
                    }
                  >
                    另有 {kept.length} 个已选型号不在当前结果中
                    {showKept && (
                      <div style={{ display: 'grid', gap: 4, marginTop: 6 }}>
                        {kept.map(({ q, item }) => (
                          <div
                            key={item.quotationItemId}
                            style={{ display: 'flex', gap: 8 }}
                          >
                            <span style={{ color: palette.ink }}>
                              {item.model} × {picked.get(item.quotationItemId)}
                            </span>
                            <span style={{ color: palette.mute }}>
                              {q.quotationNo}
                            </span>
                            <Button
                              type="link"
                              size="small"
                              style={{
                                marginLeft: 'auto',
                                height: 'auto',
                                padding: 0,
                              }}
                              onClick={() =>
                                setPicked((prev) => {
                                  const next = new Map(prev);
                                  next.delete(item.quotationItemId);
                                  return next;
                                })
                              }
                            >
                              取消勾选
                            </Button>
                          </div>
                        ))}
                      </div>
                    )}
                  </Callout>
                )}
                {shownQuotations.map(quotationBlock)}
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
