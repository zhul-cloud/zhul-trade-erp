import { Alert, App, Checkbox, Modal, Skeleton } from 'antd';
import dayjs from 'dayjs';
import { Info, Lock } from 'lucide-react';
import React, { useEffect, useState } from 'react';
import CellAlert from '@/components/CellAlert';
import Formula from '@/components/Formula';
import { ReasonModal } from '@/pages/warehouse/components';
import { readBizError } from '@/pages/warehouse/service';
import { useAppTheme } from '@/theme/AppTheme';
import { useDeltaColor } from '@/theme/delta';
import { formatAmount } from '@/utils/format';
import { type Period, periodApi } from '../costingService';

const nextMonth = (month: string) =>
  dayjs(`${month}-01`).add(1, 'month').format('YYYY-MM');

/** 带正负号的人民币金额：CNY +12.00 / CNY -3.50（符号贴数字，与 formatAmount、SignedMoney 一致）；0 为 CNY 0.00 */
export const signedCny = (v?: number) => {
  const n = Number(v ?? 0);
  const text = formatAmount(Math.abs(n), 'CNY').replace(/^CNY /, '');
  return `CNY ${n > 0 ? '+' : n < 0 ? '-' : ''}${text}`;
};

/**
 * 算式里的「在库成本调整」取台账成本调整流水（按业务日期），调整单的在库部分按所属月份：两者应相等。
 * 后端给 stockGap 时以它为准（结账校验同一口径），旧数据没有时前端按两数比较
 */
export const hasStockGap = (p: Period) =>
  p.stockGap ??
  (p.adjustStockAmount != null &&
    Number(p.adjustStockAmount).toFixed(2) !==
      Number(p.stockAdjustAmount ?? 0).toFixed(2));

/**
 * 月份汇总按算式排（ui-design-patterns「汇总数字按算式排」，原型 P1b、P2）：
 * 期初 + 本月入库 − 本月出库 + 在库成本调整 = 期末；下面一行是不进算式的本月销售成本与成本调整单合计。
 */
export const PeriodTiles: React.FC<{
  p: Period;
  /** 外面已用警告条说明了台账与调整单的差异（结账弹窗），这里不再重复 */
  gapNoted?: boolean;
}> = ({ p, gapNoted }) => {
  // 在库成本调整、调整单合计按个人涨跌色设置着色，与 SignedMoney 一致（D65）
  const { of: deltaOf } = useDeltaColor();
  // 括号里的分项和「成本调整单合计」同一来源（调整单三部分），加起来等于合计；原来「在库」取的是台账数，
  // 和调整单的在库部分不一致时括号加不上（UI-139 第 4 批）
  const docStock = p.adjustStockAmount ?? p.stockAdjustAmount;
  const parts = [
    ['在库', docStock],
    ['销售成本', p.adjustCogsAmount],
    ['其他出库', p.adjustOtherAmount],
  ].filter(([, v]) => Number(v ?? 0) !== 0);
  const stockGap = !gapNoted && hasStockGap(p);
  // 公共算式组件（UI-139 第 7 批）：期末卡是结论，凹格浅底、20 号
  return (
    <Formula
      variant="tiles"
      items={[
        { label: '期初库存金额', value: p.openingAmount, currency: 'CNY' },
        { op: '+', label: '本月入库', value: p.inAmount, currency: 'CNY' },
        { op: '-', label: '本月出库', value: p.outAmount, currency: 'CNY' },
        {
          op: '+',
          label: '在库成本调整',
          value: Number(p.stockAdjustAmount ?? 0),
          currency: 'CNY',
          signed: true,
          color: p.stockAdjustAmount ? deltaOf(p.stockAdjustAmount) : undefined,
        },
        {
          op: '=',
          label: '期末库存金额',
          value: p.closingAmount,
          currency: 'CNY',
        },
      ]}
      refs={[
        { label: '本月销售成本', value: p.cogsAmount, currency: 'CNY' },
        {
          label: '本月成本调整单合计',
          value: Number(p.adjustAmount ?? 0),
          currency: 'CNY',
          signed: true,
          color: p.adjustAmount ? deltaOf(p.adjustAmount) : undefined,
          sub:
            parts.length > 0
              ? `（${parts.map(([l, v]) => `${l} ${signedCny(v as number).replace('CNY ', '')}`).join('、')}）`
              : undefined,
        },
      ]}
      footer={
        stockGap && (
          <CellAlert title="算式里的「在库成本调整」是台账里本月的成本调整流水（按业务日期）；调整单的在库部分按调整单的所属月份。两者应相等，不等时请核对这个月的成本调整单和库存流水">
            调整单在库部分 {signedCny(p.adjustStockAmount)}，台账{' '}
            {signedCny(p.stockAdjustAmount)}，不一致
          </CellAlert>
        )
      }
    />
  );
};

/** 结账确认（原型 P1b）：看汇总与结账前提醒，二次确认后结账 */
export const CloseModal: React.FC<{
  month?: string;
  onClose: () => void;
  onDone: () => void;
}> = ({ month, onClose, onDone }) => {
  const { palette } = useAppTheme();
  const { message } = App.useApp();
  const [p, setP] = useState<Period>();
  const [busy, setBusy] = useState(false);
  // 台账与调整单不一致时须勾选才能结账（用户决定 8，后端同样校验）
  const [gapChecked, setGapChecked] = useState(false);
  const gap = !!p && hasStockGap(p);
  useEffect(() => {
    setP(undefined);
    setGapChecked(false);
    if (!month) return;
    periodApi
      .detail(month)
      .then(setP)
      .catch((e) => message.error(readBizError(e).message));
  }, [month, message]);

  return (
    <Modal
      open={!!month}
      title={
        <>
          <Lock size="1em" style={{ color: palette.link, marginRight: 8 }} />
          结账 {month}
        </>
      }
      okText="结账"
      okButtonProps={{
        loading: busy,
        disabled: !p || (gap && !gapChecked),
        icon: <Lock size="1em" />,
      }}
      onCancel={onClose}
      onOk={async () => {
        if (!month) return;
        setBusy(true);
        try {
          await periodApi.close(month, gap ? gapChecked : undefined);
          message.success(`${month} 已结账`);
          onDone();
        } catch (e) {
          message.error(readBizError(e).message);
        } finally {
          setBusy(false);
        }
      }}
      width={880}
      destroyOnHidden
    >
      {month && (
        <div style={{ color: palette.sub, fontSize: 13, marginBottom: 16 }}>
          结账后，业务日期在 {month}{' '}
          的单据不能再新建、作废或改日期；之后的成本变化记到 {nextMonth(month)}
        </div>
      )}
      {!p ? (
        <Skeleton active paragraph={{ rows: 4 }} />
      ) : (
        <>
          {gap && (
            <Alert
              type="warning"
              showIcon
              style={{ marginBottom: 16 }}
              title={`调整单在库部分 ${signedCny(p.adjustStockAmount)}，台账 ${signedCny(p.stockAdjustAmount)}，不一致`}
              description={
                <>
                  <div>
                    请先核对这个月的成本调整单和库存流水，确认无误再结账。
                  </div>
                  <Checkbox
                    checked={gapChecked}
                    onChange={(e) => setGapChecked(e.target.checked)}
                    style={{ marginTop: 8 }}
                  >
                    已核对差异，仍要结账
                  </Checkbox>
                </>
              }
            />
          )}
          <PeriodTiles p={p} gapNoted={gap} />
          {(p.reminders?.length ?? 0) > 0 && (
            <>
              <div style={{ fontWeight: 600, margin: '20px 0 8px' }}>
                结账前留意
              </div>
              {p.reminders?.map((r) => (
                <div
                  key={r}
                  style={{
                    display: 'flex',
                    gap: 8,
                    padding: '10px 12px',
                    borderRadius: 8,
                    background: palette.inset,
                    marginBottom: 8,
                    fontSize: 13,
                  }}
                >
                  <Info
                    size="1em"
                    style={{ color: palette.orange, marginTop: 3 }}
                  />
                  {r}
                </div>
              ))}
              <div style={{ color: palette.mute, fontSize: 12 }}>
                这些不影响结账；处理完再结账，月结快照会更准确
              </div>
            </>
          )}
        </>
      )}
    </Modal>
  );
};

/** 反结账（原型 P3）：只能反结最近一个已结账月份，原因必填 */
export const ReopenModal: React.FC<{
  month?: string;
  onClose: () => void;
  onDone: () => void;
}> = ({ month, onClose, onDone }) => {
  const { message } = App.useApp();
  // 业务凭证已导出时提示会计去 T+ 删除（spec finance/period-close「反结账已导出的月份」）
  const [exported, setExported] = useState(false);
  useEffect(() => {
    setExported(false);
    if (!month) return;
    periodApi
      .detail(month)
      .then((p) => setExported(!!p.voucherExported))
      .catch(() => setExported(false));
  }, [month]);
  return (
    <ReasonModal
      open={!!month}
      title={`反结账 ${month ?? ''}`}
      danger
      okText="反结账"
      placeholder="例如：补登 11-30 的出运单，当时漏登"
      description={
        exported ? (
          <>
            {month} 的凭证已导入 T+。反结账后这些凭证作废，请在 T+
            里删除它们，重新结账后再导入新凭证。
          </>
        ) : (
          <>
            反结账后 {month}{' '}
            的单据可以再改，结账快照与业务凭证作废，需要重新结账；月份、原因、操作人记入操作日志
          </>
        )
      }
      onCancel={onClose}
      onOk={async (reason) => {
        if (!month) return;
        try {
          await periodApi.reopen(month, reason);
          message.success(`${month} 已反结账`);
          onDone();
        } catch (e) {
          message.error(readBizError(e).message);
        }
      }}
    />
  );
};
