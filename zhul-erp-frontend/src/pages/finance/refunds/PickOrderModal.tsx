import { Modal, Select } from 'antd';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import FieldLabel from '@/components/FieldLabel';
import { readBizError } from '@/pages/sales/service';
import { useAppTheme } from '@/theme/AppTheme';
import { formatAmount } from '@/utils/format';
import { useLatestRequest } from '@/utils/liveRequests';
import { type RefundableOrder, refundApi } from './service';

const PAGE_SIZE = 20;
/** 下拉滚到离底部不到这么多像素时加载下一页 */
const LOAD_MORE_GAP = 40;
/** 输入停下这么久再搜，避免每敲一个字请求一次 */
const SEARCH_DELAY = 300;

export const PICK_HELP = '只列已有到账的有效订单；可退金额不含多收和代收';

/**
 * 登记退款第一步：选订单。后端按「有效 + 已有到账」过滤、按订单号 / PI 编号 / 客户搜索并分页，
 * 下拉滚到底加载下一页（UI-139 第 5 批：原来只取订单列表前 20 张再在前端过滤，可退订单不在前 20 张时选不到）。
 * 不能退的置灰并写明：已到账的货款为 0（如迁移订单只有收款状态、到账全是代收）写「没有可退的货款」，
 * 有货款但已退完写「已全部退款」。
 */
const PickOrderModal: React.FC<{
  open: boolean;
  onClose: () => void;
  onPick: (soId: number) => void;
}> = ({ open, onClose, onPick }) => {
  const { palette } = useAppTheme();
  const [rows, setRows] = useState<RefundableOrder[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [keyword, setKeyword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string>();
  const [soId, setSoId] = useState<number>();
  const latest = useLatestRequest();
  const searchTimer = useRef<ReturnType<typeof setTimeout>>(undefined);

  /** 取第 p 页：第 1 页替换，之后追加；只认最后一次请求 */
  const load = useCallback(
    async (kw: string, p: number) => {
      const current = latest();
      setLoading(true);
      setError(undefined);
      try {
        const res = await refundApi.refundableOrders({
          keyword: kw.trim() || undefined,
          page: p,
          pageSize: PAGE_SIZE,
        });
        if (!current()) return;
        setRows((old) => (p === 1 ? res.records : [...old, ...res.records]));
        setTotal(res.total);
        setPage(p);
      } catch (e) {
        if (!current()) return;
        if (p === 1) {
          setRows([]);
          setTotal(0);
        }
        setError(readBizError(e).message);
      } finally {
        if (current()) setLoading(false);
      }
    },
    [latest],
  );

  useEffect(() => {
    if (!open) return;
    setSoId(undefined);
    setKeyword('');
    load('', 1);
    return () => clearTimeout(searchTimer.current);
  }, [open, load]);

  const more = rows.length < total;
  const options = rows.map((o) => {
    const noGoods = Number(o.received) <= 0;
    const done = noGoods || Number(o.refundable) <= 0;
    return {
      value: o.soId,
      disabled: done,
      label: `${o.soNo} · ${o.customerName || '—'} · ${
        noGoods
          ? '没有可退的货款'
          : done
            ? '已全部退款'
            : `可退 ${formatAmount(o.refundable, o.currencyCode)}`
      }`,
    };
  });

  return (
    <Modal
      open={open}
      title="选择要退款的订单"
      okText="下一步"
      cancelText="取消"
      okButtonProps={{ disabled: !soId }}
      onOk={() => soId && onPick(soId)}
      onCancel={onClose}
      destroyOnHidden
    >
      <FieldLabel required hint={PICK_HELP}>
        订单
      </FieldLabel>
      <Select
        style={{ width: '100%' }}
        placeholder="订单号、PI 编号、客户"
        aria-label="要退款的订单"
        value={soId}
        onChange={setSoId}
        options={options}
        loading={loading}
        showSearch={{
          filterOption: false,
          onSearch: (v) => {
            clearTimeout(searchTimer.current);
            // 关键词与列表一起换，滚动加载下一页时不会把新关键词的第 2 页接到旧结果后面
            searchTimer.current = setTimeout(() => {
              setKeyword(v);
              load(v, 1);
            }, SEARCH_DELAY);
          },
        }}
        notFoundContent={
          loading
            ? '加载中…'
            : (error ??
              (keyword.trim()
                ? '没有符合条件的可退订单'
                : '还没有已到账的订单'))
        }
        onPopupScroll={(e) => {
          const el = e.currentTarget;
          if (
            more &&
            !loading &&
            el.scrollTop + el.clientHeight >= el.scrollHeight - LOAD_MORE_GAP
          ) {
            load(keyword, page + 1);
          }
        }}
        popupRender={(menu) => (
          <>
            {menu}
            {rows.length > 0 && (more || error) && (
              <div
                style={{
                  padding: '6px 12px',
                  fontSize: 12,
                  color: error ? palette.redInk : palette.mute,
                }}
              >
                {error
                  ? error
                  : loading
                    ? '加载中…'
                    : `已列出 ${rows.length} / ${total} 张，向下滚动加载更多`}
              </div>
            )}
          </>
        )}
      />
    </Modal>
  );
};

export default PickOrderModal;
