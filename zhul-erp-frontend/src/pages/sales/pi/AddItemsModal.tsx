import {
  App,
  Button,
  Checkbox,
  Input,
  Modal,
  Pagination,
  Skeleton,
} from 'antd';
import { ChevronDown, ChevronUp, Search, X } from 'lucide-react';
import React, { useEffect, useMemo, useState } from 'react';
import { useDirtyClose } from '@/components/ConfirmDanger';
import { EmptyState, ErrorState } from '@/components/EmptyState';
import { HighlightText } from '@/components/HighlightText';
import { useAppTheme } from '@/theme/AppTheme';
import { formatAmount, formatDateTime } from '@/utils/format';
import { liveRequests } from '@/utils/liveRequests';
import { Pill } from '../components';
import {
  type CandidateLine,
  type CandidateQuotation,
  type Pi,
  piApi,
  readBizError,
} from '../service';

const num: React.CSSProperties = { fontVariantNumeric: 'tabular-nums' };
const PAGE_SIZE = 10;
/** 已选面板：最高 160，再高自己滚动；每行 36，上下内边距与边框 10，和按钮行间隔 12 */
const PICKED_MAX = 160;
const pickedSpace = (rows: number) => Math.min(PICKED_MAX, rows * 36 + 10) + 12;

/** 已选型号：跨搜索、翻页保留，所以把所在报价单一起记下 */
interface Picked {
  line: CandidateLine;
  quotationNo: string;
}

/**
 * 从报价单添加型号（openspec feedback-1223）：按型号或报价单号搜索、分页，
 * 连着搜几个型号时已选的保留，在底部「已选」里查看和移除。
 */
export const AddItemsModal: React.FC<{
  pi?: Pi;
  open: boolean;
  onClose: () => void;
  onAdded: (pi: Pi) => void;
}> = ({ pi, open, onClose, onAdded }) => {
  const { message } = App.useApp();
  const { palette } = useAppTheme();
  const [input, setInput] = useState('');
  /** 真正用来查询的条件：输入停顿后才更新，换关键词回到第 1 页 */
  const [query, setQuery] = useState({ keyword: '', page: 1 });
  const [data, setData] = useState<{
    total: number;
    records: CandidateQuotation[];
    keyword: string;
  }>();
  const [loading, setLoading] = useState(false);
  /** 取失败就地说明加重试，不当作「没有可添加的报价单」（UI-139 第 6 批复审 C6） */
  const [error, setError] = useState<string>();
  const [retry, setRetry] = useState(0);
  const [picked, setPicked] = useState<Map<number, Picked>>(new Map());
  const [showPicked, setShowPicked] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!open) return;
    setInput('');
    setQuery((q) => (q.keyword || q.page > 1 ? { keyword: '', page: 1 } : q));
    setData(undefined);
    setPicked(new Map());
    setShowPicked(false);
  }, [open]);

  useEffect(() => {
    const keyword = input.trim();
    const timer = window.setTimeout(
      () => setQuery((q) => (q.keyword === keyword ? q : { keyword, page: 1 })),
      300,
    );
    return () => window.clearTimeout(timer);
  }, [input]);

  const customerId = pi?.customerId;
  const currency = pi?.currencyCode;
  // retry 只用来触发重新取数
  useEffect(() => {
    if (!open || !customerId || !currency) return undefined;
    const { live, cancel } = liveRequests();
    setError(undefined);
    setLoading(true);
    live(
      piApi.candidateQuotationPage({
        customerId,
        currencyCode: currency,
        keyword: query.keyword || undefined,
        page: query.page,
        pageSize: PAGE_SIZE,
      }),
    )
      .then((r) => {
        setData({ ...r, keyword: query.keyword });
        setLoading(false);
      })
      .catch((e) => {
        setError(readBizError(e).message);
        setLoading(false);
      });
    return cancel;
  }, [open, customerId, currency, query, retry]);

  const present = useMemo(
    () => new Set(pi?.version.items.map((i) => i.quotationItemId)),
    [pi],
  );

  const toggle = (line: CandidateLine, quotationNo: string, on: boolean) =>
    setPicked((prev) => {
      const next = new Map(prev);
      if (on) next.set(line.quotationItemId, { line, quotationNo });
      else next.delete(line.quotationItemId);
      return next;
    });

  const add = async () => {
    if (!pi) return;
    setBusy(true);
    try {
      const res = await piApi.addItems(pi.id, [...picked.keys()]);
      message.success(`已添加 ${picked.size} 个型号`);
      onAdded(res);
    } catch (e) {
      message.error(readBizError(e).message);
    } finally {
      setBusy(false);
    }
  };

  const close = useDirtyClose({
    open,
    onClose,
    dirty: picked.size > 0,
    picked: `${picked.size} 个型号`,
  });
  // 展开「已选」时从结果区让出高度，弹窗总高不变，分页一直看得见
  const taken = showPicked && picked.size ? pickedSpace(picked.size) : 0;

  const lineText = (i: CandidateLine) =>
    `${i.quantity} × ${formatAmount(i.unitPrice, currency ?? '')}`;

  return (
    <Modal
      open={open}
      onCancel={close}
      width={760}
      title="从报价单添加型号"
      destroyOnHidden
      footer={
        <div style={{ display: 'grid', gap: 12 }}>
          {showPicked && picked.size > 0 && (
            <div
              style={{
                display: 'grid',
                maxHeight: PICKED_MAX,
                overflow: 'auto',
                padding: '4px 12px',
                borderRadius: 10,
                border: `1px solid ${palette.hairline}`,
                textAlign: 'left',
              }}
            >
              {[...picked.values()].map(({ line, quotationNo }) => (
                <div
                  key={line.quotationItemId}
                  style={{
                    display: 'grid',
                    gridTemplateColumns:
                      'minmax(0, 1.2fr) minmax(0, 1fr) auto auto',
                    gap: 12,
                    alignItems: 'center',
                    minHeight: 36,
                  }}
                >
                  <span style={{ fontWeight: 600, color: palette.ink }}>
                    {line.model}
                  </span>
                  <span style={{ fontSize: 12, color: palette.mute }}>
                    {quotationNo}
                  </span>
                  <span style={{ ...num, color: palette.sub }}>
                    {lineText(line)}
                  </span>
                  <Button
                    type="text"
                    size="small"
                    icon={<X size={14} />}
                    aria-label={`移除 ${line.model}`}
                    onClick={() => toggle(line, quotationNo, false)}
                  />
                </div>
              ))}
            </div>
          )}
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            {picked.size > 0 && (
              <Button
                type="text"
                aria-expanded={showPicked}
                onClick={() => setShowPicked((v) => !v)}
                icon={
                  showPicked ? (
                    <ChevronDown size={14} />
                  ) : (
                    <ChevronUp size={14} />
                  )
                }
                iconPlacement="end"
              >
                已选 {picked.size} 个型号
              </Button>
            )}
            <span style={{ flex: 1 }} />
            <Button onClick={close}>取消</Button>
            <Button
              type="primary"
              loading={busy}
              disabled={picked.size === 0}
              onClick={add}
            >
              添加{picked.size ? ` ${picked.size} 个` : ''}型号
            </Button>
          </div>
        </div>
      }
    >
      <Input
        allowClear
        prefix={<Search size="1em" />}
        placeholder="搜索型号或报价单号"
        value={input}
        maxLength={100}
        onChange={(e) => setInput(e.target.value)}
        aria-label="搜索型号或报价单号"
      />
      <div
        role="status"
        style={{
          fontSize: 12,
          lineHeight: '18px',
          minHeight: 18,
          color: palette.mute,
          margin: '10px 0',
        }}
      >
        {data &&
          !error &&
          data.total > 0 &&
          (data.keyword
            ? `${data.total} 张 ${currency} 报价单含「${data.keyword}」`
            : `${pi?.customerName ?? ''} 的 ${currency} 报价单，共 ${data.total} 张`)}
      </div>
      {/* 高度固定：换关键词、没有结果、最后一页张数少时，底部按钮不跳 */}
      <div
        style={{
          display: 'flex',
          flexDirection: 'column',
          height: `calc(clamp(300px, 100vh - 384px, 476px) - ${taken}px)`,
        }}
      >
        {error ? (
          <div style={{ margin: 'auto' }}>
            <ErrorState
              compact
              message={`报价单没能加载：${error}`}
              onRetry={() => setRetry((n) => n + 1)}
            />
          </div>
        ) : !data ? (
          <Skeleton active paragraph={{ rows: 6 }} />
        ) : data.total === 0 ? (
          <div style={{ margin: 'auto' }}>
            {data.keyword ? (
              <EmptyState
                compact
                title={`没有含「${data.keyword}」的 ${currency} 报价单`}
                action={
                  <Button size="small" onClick={() => setInput('')}>
                    清除搜索
                  </Button>
                }
              />
            ) : (
              <EmptyState compact title={`没有可添加的 ${currency} 报价单`} />
            )}
          </div>
        ) : (
          <>
            <div
              aria-busy={loading}
              style={{
                display: 'grid',
                gridTemplateColumns: 'minmax(0, 1fr)',
                gap: 12,
                flex: 1,
                minHeight: 0,
                alignContent: 'start',
                overflow: 'auto',
                opacity: loading ? 0.5 : 1,
                transition: 'opacity 0.15s',
              }}
            >
              {data.records.map((q) => (
                <div
                  key={q.quotationId}
                  style={{
                    padding: '10px 14px',
                    borderRadius: 10,
                    background: palette.inset,
                  }}
                >
                  <div
                    style={{ display: 'flex', alignItems: 'center', gap: 10 }}
                  >
                    <b style={{ color: palette.ink }}>
                      <HighlightText
                        text={q.quotationNo}
                        keyword={data.keyword}
                      />
                    </b>
                    <Pill tone={q.status === 2 ? 'cyan' : 'green'}>
                      {q.statusName}
                    </Pill>
                    <span
                      style={{
                        marginLeft: 'auto',
                        fontSize: 12,
                        color: palette.mute,
                      }}
                    >
                      {q.sentAt
                        ? `${formatDateTime(q.sentAt).slice(0, 16)} 发送`
                        : ''}
                    </span>
                  </div>
                  {q.items.map((i) => {
                    const inThis = present.has(i.quotationItemId);
                    return (
                      <Checkbox
                        key={i.quotationItemId}
                        disabled={inThis}
                        checked={inThis || picked.has(i.quotationItemId)}
                        onChange={(e) =>
                          toggle(i, q.quotationNo, e.target.checked)
                        }
                        style={{ display: 'flex', marginTop: 8 }}
                        styles={{
                          label: { flex: 1, minWidth: 0, paddingInlineEnd: 0 },
                        }}
                      >
                        <span
                          style={{
                            display: 'grid',
                            gridTemplateColumns:
                              'minmax(0, 1.6fr) minmax(0, 1fr) auto',
                            gap: 12,
                            alignItems: 'center',
                          }}
                        >
                          <span
                            style={{
                              fontWeight: 600,
                              overflowWrap: 'anywhere',
                            }}
                          >
                            <HighlightText
                              text={i.model}
                              keyword={data.keyword}
                            />
                          </span>
                          <span
                            style={{
                              display: 'flex',
                              flexWrap: 'wrap',
                              gap: 8,
                              alignItems: 'center',
                              fontSize: 12,
                              color: palette.mute,
                            }}
                          >
                            {i.brand}
                            {inThis && <span>已在这张 PI 中</span>}
                            {!inThis && i.won && (
                              <Pill tone="green">已成交</Pill>
                            )}
                            {!inThis && i.inPiNo && (
                              <Pill tone="orange">已在 {i.inPiNo} 中</Pill>
                            )}
                          </span>
                          <span style={num}>{lineText(i)}</span>
                        </span>
                      </Checkbox>
                    );
                  })}
                </div>
              ))}
            </div>
            {data.total > PAGE_SIZE && (
              <Pagination
                size="small"
                align="end"
                style={{ marginTop: 12 }}
                current={query.page}
                pageSize={PAGE_SIZE}
                total={data.total}
                showSizeChanger={false}
                onChange={(page) => setQuery((q) => ({ ...q, page }))}
              />
            )}
          </>
        )}
      </div>
    </Modal>
  );
};

export default AddItemsModal;
