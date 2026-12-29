import { App, Button, Input, InputNumber, Modal, Switch } from 'antd';
import dayjs from 'dayjs';
import { Pencil, Undo2 } from 'lucide-react';
import React, { useEffect, useState } from 'react';
import { useDirtyClose } from '@/components/ConfirmDanger';
import { SectionTitle } from '@/components/DocFields/DocPage';
import { useFieldErrors } from '@/components/FieldErrors';
import FieldLabel from '@/components/FieldLabel';
import Formula from '@/components/Formula';
import { readBizError } from '@/pages/sales/service';
import { useAppTheme } from '@/theme/AppTheme';
import { formatAmount } from '@/utils/format';
import { CommissionModal } from './CommissionModal';
import {
  calcLine,
  commissionOf,
  marginText,
  percent,
  performanceOf,
  quarterOfMonth,
  rateOf,
} from './calc';
import {
  PART_TIME,
  PAY_MODE,
  type PayLine,
  type PaySheet,
  payrollApi,
  type SaveLine,
} from './service';
import { DialogTitle, grid, Money, num, PercentInput, plain } from './shared';

const WAGES = [
  ['baseWage', '基本工资'],
  ['manageAllowance', '管理津贴'],
  ['overtimeAllowance', '加班津贴'],
  ['seniorityAllowance', '资历津贴'],
  ['secrecyWage', '保密工资'],
  ['fullAttendance', '全勤奖'],
  ['performance', '绩效奖金'],
] as const;
const WITHHELD = [
  ['social', '代扣社保 CNY'],
  ['housingFund', '代扣公积金 CNY'],
  ['tax', '代扣个税 CNY'],
] as const;

type Draft = Partial<{
  [K in keyof SaveLine]: SaveLine[K] | null;
}>;

/** 系统判断应发的绩效奖金；还没判断过的为空 */
const autoPerformance = (l: PayLine) =>
  l.performanceSys == null
    ? undefined
    : l.performanceSys
      ? Number(l.performanceCap)
      : 0;

/** 从已保存的一行还原：手工改过的绩效、提成依据才带出，没改的留空跟随系统 */
const draftOf = (l: PayLine, sheet: PaySheet): Draft => {
  const d: Draft = {};
  for (const [k] of [...WAGES, ...WITHHELD]) d[k] = Number(l[k] ?? 0);
  Object.assign(d, {
    fixedWage: Number(l.fixedWage ?? 0),
    otherPay: Number(l.otherPay ?? 0),
    otherPayNote: l.otherPayNote,
    dueDays: Number(l.dueDays),
    actualDays: Number(l.actualDays),
    absence: l.absenceManual ? Number(l.absence) : null,
    absenceNote: l.absenceNote,
    otherDeduct: Number(l.otherDeduct ?? 0),
    otherDeductNote: l.otherDeductNote,
    commissionNote: l.commissionNote,
  });
  if (!l.performanceManual && autoPerformance(l) != null) d.performance = null;
  if (l.sysSales != null) {
    if (Number(l.sales) !== Number(l.sysSales)) d.sales = Number(l.sales);
    if (Number(l.margin) !== Number(sheet.companyMargin))
      d.margin = Number(l.margin);
    const auto = rateOf(
      Number(l.sales),
      Number(l.margin),
      l.employmentType,
      sheet.commissionRule,
    ).rate;
    if (Math.abs(Number(l.rate) - auto) > 1e-7) d.rate = Number(l.rate);
  }
  return d;
};

/** 系统判断绩效的依据 */
const PerformanceBasis: React.FC<{ line: PayLine; sheet: PaySheet }> = ({
  line,
  sheet,
}) => {
  const { palette } = useAppTheme();
  const p = performanceOf(
    line.monthSales,
    line.monthTarget,
    line.performanceLine,
  );
  const month = `${Number(sheet.payMonth.slice(5))} 月`;
  const base: React.CSSProperties = { ...num, whiteSpace: 'normal' };
  let text: React.ReactNode;
  if (line.performanceSys == null) text = '还没判断，点「重新计算」后显示依据';
  else if (line.monthSales == null) text = '没有关联系统账号，默认达标';
  else if (!p)
    text = `没有设置目标，默认达标；${month}业绩 ${plain(line.monthSales)}`;
  else {
    const standard = percent(line.performanceLine, 0);
    text = (
      <>
        {month}业绩 {plain(line.monthSales)} ÷ 目标 {plain(line.monthTarget)} ={' '}
        <b style={{ color: palette.ink }}>
          {percent(Math.floor(p.ratio * 1000) / 1000, 1)}
        </b>
        {line.performanceSys
          ? `，达到 ${standard}`
          : `，不到 ${standard}，还差 ${plain(p.gap)}`}
      </>
    );
  }
  const running = sheet.payMonth === dayjs().format('YYYY-MM');
  return (
    <div style={{ ...base, fontSize: 13, color: palette.sub }}>
      {text}
      {running && line.monthSales != null && '（本月还没过完）'}
    </div>
  );
};

/** 修改一个人的工资（原型 G3）：改动即时算出实发，保存后以后端结果为准 */
export const LineModal: React.FC<{
  sheet: PaySheet;
  line?: PayLine;
  onClose: () => void;
  onDone: (s: PaySheet) => void;
}> = ({ sheet, line, onClose, onDone }) => {
  const { palette } = useAppTheme();
  const { message } = App.useApp();
  const [d, setD] = useState<Draft>({});
  const [manual, setManual] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState(false);
  const [showCommission, setShowCommission] = useState(false);
  useEffect(() => {
    if (!line) return;
    const init = draftOf(line, sheet);
    setD(init);
    setManual(init.sales != null || init.margin != null || init.rate != null);
    setDirty(false);
    setShowCommission(false);
  }, [line, sheet]);
  const set = (patch: Draft) => {
    setD((old) => ({ ...old, ...patch }));
    setDirty(true);
  };
  const close = useDirtyClose({ open: !!line, onClose, dirty, what: '工资' });

  const hasCommission = line?.sysSales != null;
  const sales = Number(d.sales ?? line?.sysSales ?? 0);
  const margin = Number(d.margin ?? sheet.companyMargin ?? 0);
  const auto = rateOf(
    sales,
    margin,
    line?.employmentType ?? 1,
    sheet.commissionRule,
  );
  const rate = Number(d.rate ?? auto.rate);
  const commission = hasCommission ? commissionOf(sales, rate) : 0;
  const overridden = d.sales != null || d.margin != null || d.rate != null;
  const autoBonus = line && autoPerformance(line);
  const bonus = Number(d.performance ?? autoBonus ?? 0);
  const cap = Number(line?.performanceCap ?? 0);
  const saved = line && draftOf(line, sheet);
  const unsaved =
    !!saved &&
    (['sales', 'margin', 'rate'] as const).some(
      (k) => (d[k] ?? null) !== (saved[k] ?? null),
    );
  const r = calcLine({
    ...(d as object),
    performance: bonus,
    payMode: line?.payMode ?? PAY_MODE.GRADE,
    commission,
  });
  const halfDay = (v?: number | null) => v != null && (v * 2) % 1 === 0;

  const errs = useFieldErrors(
    {
      performance:
        line?.payMode === PAY_MODE.GRADE &&
        bonus > cap &&
        `不能超过上限 ${plain(cap)}`,
      commissionNote:
        overridden && !d.commissionNote?.trim() && '请写明修改原因',
      otherPayNote:
        !!d.otherPay && !d.otherPayNote?.trim() && '请写明其他应发的原因',
      dueDays:
        (!halfDay(d.dueDays) || !d.dueDays) && '请填写应到天数，可填半天',
      actualDays: !halfDay(d.actualDays)
        ? '请填写实际出勤，可填半天'
        : Number(d.actualDays) > Number(d.dueDays ?? 0) && '不能超过应到天数',
      absenceNote:
        d.absence != null && !d.absenceNote?.trim() && '请写明改缺勤扣款的原因',
      otherDeductNote:
        !!d.otherDeduct && !d.otherDeductNote?.trim() && '请写明扣款原因',
      net: r.net < 0 && '应扣超过了应发，实发不能为负',
    },
    line,
  );
  if (!line) return null;

  const save = async () => {
    if (!errs.validate()) return;
    setBusy(true);
    try {
      const body = Object.fromEntries(
        Object.entries(d).map(([k, v]) => [k, v ?? undefined]),
      ) as unknown as SaveLine;
      onDone(await payrollApi.saveLine(sheet.id, line.id, body));
      message.success(`已保存 ${line.employeeName} 的工资`);
    } catch (e) {
      message.error(readBizError(e).message);
    } finally {
      setBusy(false);
    }
  };

  /** 与系统判断一致时留空，以后重新计算继续跟随系统 */
  const setBonus = (v: number) =>
    set({ performance: v === autoBonus ? null : v });
  const money = (
    key: (typeof WAGES)[number][0] | 'fixedWage',
    name: string,
  ) => (
    <Money
      value={key === 'performance' ? bonus : d[key]}
      onChange={(v) =>
        key === 'performance' ? setBonus(v ?? 0) : set({ [key]: v })
      }
      aria-label={name}
      status={key === 'performance' ? errs.status('performance') : undefined}
    />
  );
  const reason = (
    key: 'commissionNote' | 'otherPayNote' | 'absenceNote' | 'otherDeductNote',
    label: string,
    needed: boolean,
    placeholder?: string,
  ) => (
    <div>
      <FieldLabel required={needed}>{label}</FieldLabel>
      <Input
        value={d[key] ?? ''}
        maxLength={200}
        disabled={!needed}
        placeholder={placeholder}
        status={errs.status(key)}
        onChange={(e) => set({ [key]: e.target.value })}
        aria-label={label}
      />
      {errs.error(key)}
    </div>
  );

  const total = (
    <div
      style={{
        display: 'flex',
        alignItems: 'baseline',
        justifyContent: 'flex-end',
        alignSelf: 'end',
        gap: 8,
        minHeight: 32,
      }}
    >
      <span style={{ color: palette.sub }}>工资合计</span>
      <b style={{ ...num, fontSize: 16, color: palette.ink }}>
        {plain(r.wage)}
      </b>
    </div>
  );

  return (
    <Modal
      open
      width={760}
      maskClosable={false}
      title={
        <DialogTitle
          sub={[
            `${line.gradeCode} ${line.gradeName}`,
            line.employmentType === PART_TIME ? '兼职' : '全职',
            sheet.businessUnitName,
          ].join(' · ')}
        >
          {line.employeeName} · {sheet.payMonth}
        </DialogTitle>
      }
      onCancel={close}
      footer={
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <div style={{ flex: 1, textAlign: 'left' }} aria-live="polite">
            <span style={{ color: palette.sub, marginRight: 8 }}>实发</span>
            <b
              style={{
                ...num,
                fontSize: 20,
                color: r.net < 0 ? palette.redInk : palette.ink,
              }}
            >
              {formatAmount(r.net, 'CNY')}
            </b>
            {errs.error('net')}
          </div>
          <Button onClick={close}>取消</Button>
          <Button type="primary" loading={busy} onClick={save}>
            保存
          </Button>
        </div>
      }
    >
      <div style={{ display: 'grid', gap: 16 }}>
        <div>
          <SectionTitle>工资 CNY</SectionTitle>
          {line.payMode === PAY_MODE.FIXED ? (
            <div style={grid(4)}>
              <div>
                <FieldLabel>每月合计</FieldLabel>
                {money('fixedWage', '每月合计')}
              </div>
            </div>
          ) : (
            <div style={grid(4)}>
              {WAGES.map(([k, label]) => (
                <div key={k}>
                  <FieldLabel
                    hint={
                      k === 'performance'
                        ? `上限 ${plain(line.performanceCap)}`
                        : undefined
                    }
                  >
                    {label}
                  </FieldLabel>
                  {money(k, label)}
                  {k === 'performance' && errs.error('performance')}
                </div>
              ))}
              {total}
            </div>
          )}
          {line.payMode === PAY_MODE.GRADE && cap > 0 && (
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 16,
                marginTop: 12,
                padding: '12px 16px',
                borderRadius: 8,
                background: palette.inset,
              }}
            >
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontWeight: 600, color: palette.ink }}>
                  绩效达标
                </div>
                <PerformanceBasis line={line} sheet={sheet} />
                {autoBonus != null && bonus !== autoBonus && (
                  <div style={{ fontSize: 13, color: palette.sub }}>
                    已手工修改，重新计算时保留{' '}
                    <button
                      type="button"
                      className="zhul-link"
                      onClick={() => set({ performance: null })}
                    >
                      恢复系统判断
                    </button>
                  </div>
                )}
              </div>
              <Switch
                checked={bonus > 0}
                onChange={(on) => setBonus(on ? cap : 0)}
                aria-label="绩效达标"
              />
            </div>
          )}
        </div>

        {hasCommission && (
          <div>
            <SectionTitle
              extra={
                <Button
                  size="small"
                  icon={manual ? <Undo2 size={14} /> : <Pencil size={14} />}
                  onClick={() => {
                    if (manual) {
                      set({
                        sales: null,
                        margin: null,
                        rate: null,
                        commissionNote: '',
                      });
                    }
                    setManual(!manual);
                  }}
                >
                  {manual ? '恢复系统值' : '手工修改'}
                </Button>
              }
            >
              {quarterOfMonth(sheet.payMonth)}提成
            </SectionTitle>
            <div
              style={{
                padding: 16,
                borderRadius: 8,
                background: palette.inset,
              }}
            >
              <Formula
                variant="tiles"
                items={[
                  {
                    label: '季度销售额',
                    value: plain(sales),
                  },
                  { op: '×', label: '提成比例', value: percent(rate) },
                  { op: '=', label: '提成 CNY', value: plain(commission) },
                ]}
              />
              <div style={{ marginTop: 8, fontSize: 13, color: palette.sub }}>
                档位 {percent(auto.tierRate)}，公司利润点 {marginText(margin)}
                {sheet.commissionRule &&
                  (auto.low && auto.tierRate > 0
                    ? `，低于 ${percent(sheet.commissionRule.marginThreshold, 0)}，减 ${percent(auto.cut)}`
                    : auto.low
                      ? ''
                      : `，达到 ${percent(sheet.commissionRule.marginThreshold, 0)}，不减`)}{' '}
                {
                  <button
                    type="button"
                    className="zhul-link"
                    onClick={() => setShowCommission(true)}
                  >
                    查看提成详情
                  </button>
                }
              </div>
              {manual && (
                <div style={{ ...grid(3), marginTop: 12 }}>
                  <div>
                    <FieldLabel hint={`系统 ${plain(line.sysSales)}`}>
                      季度销售额
                    </FieldLabel>
                    <Money
                      min={-99999999}
                      value={d.sales ?? null}
                      placeholder={plain(line.sysSales)}
                      onChange={(v) => set({ sales: v })}
                      aria-label="季度销售额"
                    />
                  </div>
                  <div>
                    <FieldLabel
                      hint={`系统 ${marginText(sheet.companyMargin)}`}
                    >
                      公司利润点
                    </FieldLabel>
                    <PercentInput
                      min={-100}
                      value={d.margin ?? null}
                      placeholder={marginText(sheet.companyMargin).replace(
                        '%',
                        '',
                      )}
                      onChange={(v) => set({ margin: v })}
                      aria-label="公司利润点"
                    />
                  </div>
                  <div>
                    <FieldLabel hint={`按规则 ${percent(auto.rate)}`}>
                      提成比例
                    </FieldLabel>
                    <PercentInput
                      value={d.rate ?? null}
                      placeholder={percent(auto.rate).replace('%', '')}
                      onChange={(v) => set({ rate: v })}
                      aria-label="提成比例"
                    />
                  </div>
                  <div style={{ gridColumn: '1 / -1' }}>
                    {reason(
                      'commissionNote',
                      '修改原因',
                      overridden,
                      '改了上面任意一项时必填',
                    )}
                  </div>
                </div>
              )}
            </div>
          </div>
        )}

        <div style={{ ...grid(4) }}>
          <div>
            <FieldLabel>其他应发 CNY</FieldLabel>
            <Money
              value={d.otherPay}
              onChange={(v) => set({ otherPay: v })}
              aria-label="其他应发"
            />
          </div>
          <div style={{ gridColumn: 'span 3' }}>
            {reason(
              'otherPayNote',
              '发放原因',
              !!d.otherPay,
              '填了其他应发时必填',
            )}
          </div>
        </div>

        <div>
          <SectionTitle>出勤与扣款</SectionTitle>
          <div style={{ display: 'grid', gap: 12 }}>
            <div style={grid(4)}>
              <div>
                <FieldLabel required>应到天数</FieldLabel>
                <InputNumber
                  style={{ width: '100%' }}
                  min={0}
                  max={31}
                  step={0.5}
                  value={d.dueDays}
                  status={errs.status('dueDays')}
                  onChange={(v) => set({ dueDays: v })}
                  aria-label="应到天数"
                />
                {errs.error('dueDays')}
              </div>
              <div>
                <FieldLabel required>实际出勤</FieldLabel>
                <InputNumber
                  style={{ width: '100%' }}
                  min={0}
                  max={31}
                  step={0.5}
                  value={d.actualDays}
                  status={errs.status('actualDays')}
                  onChange={(v) => set({ actualDays: v })}
                  aria-label="实际出勤"
                />
                {errs.error('actualDays')}
              </div>
              <div>
                <FieldLabel>缺勤扣款 CNY</FieldLabel>
                <Money
                  value={d.absence ?? r.autoAbsence}
                  onChange={(v) =>
                    set({
                      absence: v == null || v === r.autoAbsence ? null : v,
                    })
                  }
                  aria-label="缺勤扣款"
                />
                {d.absence != null && (
                  <button
                    type="button"
                    className="zhul-link"
                    style={{ fontSize: 12, marginTop: 4 }}
                    onClick={() => set({ absence: null, absenceNote: '' })}
                  >
                    按出勤算 {plain(r.autoAbsence)}
                  </button>
                )}
              </div>
              <div>
                <FieldLabel>其他扣款 CNY</FieldLabel>
                <Money
                  value={d.otherDeduct}
                  onChange={(v) => set({ otherDeduct: v })}
                  aria-label="其他扣款"
                />
              </div>
            </div>
            {d.absence != null &&
              reason('absenceNote', '改缺勤扣款的原因', true)}
            {!!d.otherDeduct && reason('otherDeductNote', '扣款原因', true)}
            <div style={grid(3)}>
              {WITHHELD.map(([k, label]) => (
                <div key={k}>
                  <FieldLabel>{label}</FieldLabel>
                  <Money
                    value={d[k]}
                    onChange={(v) => set({ [k]: v })}
                    aria-label={label}
                  />
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
      <CommissionModal
        sheet={sheet}
        line={showCommission ? line : undefined}
        unsaved={unsaved}
        onClose={() => setShowCommission(false)}
      />
    </Modal>
  );
};
