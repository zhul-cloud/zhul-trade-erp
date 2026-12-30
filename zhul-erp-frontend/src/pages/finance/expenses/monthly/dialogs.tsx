import { history, Link } from '@umijs/max';
import { Alert, App, Button, Modal } from 'antd';
import React, { useState } from 'react';
import BankAccountLabel from '@/components/BankAccountLabel';
import Formula, { type FormulaItem } from '@/components/Formula';
import { Pill } from '@/pages/inquiry/shared/components';
import { type BankOption, readBizError } from '@/pages/sales/service';
import { AttachmentWall, DOC_PATHS } from '@/pages/warehouse/components';
import type { Attachment } from '@/pages/warehouse/service';
import { useAppTheme } from '@/theme/AppTheme';
import { type BusinessUnitInfo, unitName } from '@/utils/businessUnit';
import { formatAmount } from '@/utils/format';
import { ACCEPT_PROOF } from '../../payables/components';
import { DialogTitle, num, plain } from '../../payroll/shared';
import { payGroups, type Row, registeredOf, sum, toBody } from './logic';
import {
  type MonthlyDoc,
  type MonthlyExpense,
  type MonthlyResult,
  monthlyApi,
  PAY_MODE,
} from './service';

/** 自动付款 + 之前已付 + 稍后付 = 合计；某项为 0 时确认框里不列（页面顶部全列） */
export const totals = (rows: Row[], result: string): FormulaItem[] => {
  const of = (mode: number) => sum(rows.filter((r) => r.payMode === mode));
  return [
    { label: '自动付款 CNY', value: plain(of(PAY_MODE.AUTO)) },
    { op: '+', label: '之前已付', value: plain(of(PAY_MODE.PREPAID)) },
    { op: '+', label: '稍后付', value: plain(of(PAY_MODE.LATER)) },
    { op: '=', label: result, value: plain(sum(rows)) },
  ];
};

const useBox = (): React.CSSProperties => {
  const { palette } = useAppTheme();
  return {
    padding: 16,
    borderRadius: 8,
    background: palette.inset,
    display: 'grid',
    gap: 12,
  };
};

/** 提交前确认：列出将登记的每笔付款，可以传截图 */
export const SubmitModal: React.FC<{
  data: MonthlyExpense;
  rows: Row[];
  payDate: string;
  accounts: BankOption[];
  onClose: () => void;
  onDone: (r: MonthlyResult) => void;
  /** 提交失败：可能是别人刚登记，刷新已登记的单据 */
  onFailed: () => void;
}> = ({ data, rows, payDate, accounts, onClose, onDone, onFailed }) => {
  const { palette } = useAppTheme();
  const { message } = App.useApp();
  const box = useBox();
  const [files, setFiles] = useState<Record<string, Attachment[]>>({});
  const [busy, setBusy] = useState(false);
  const groups = payGroups(rows);
  const repeated = rows.filter(
    (r) => registeredOf(r, data.registered).length > 0,
  );
  const month = Number(data.month.slice(5));
  const submit = async () => {
    setBusy(true);
    try {
      onDone(await monthlyApi.submit(toBody(data, rows, payDate, files)));
    } catch (e) {
      message.error(readBizError(e).message);
      onFailed();
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal
      open
      width={620}
      title={
        <DialogTitle
          sub={`生成 ${rows.length} 张费用单，发生日期 ${data.occurDate}`}
        >
          提交 {data.month} 月度费用
        </DialogTitle>
      }
      okText="提交"
      cancelText="返回修改"
      confirmLoading={busy}
      closable={!busy}
      mask={{ closable: false }}
      onOk={submit}
      onCancel={() => !busy && onClose()}
    >
      <div style={{ display: 'grid', gap: 16 }}>
        <Formula
          variant="tiles"
          items={totals(rows, `计入 ${month} 月成本`).filter(
            (it, i) => i === 0 || it.op === '=' || it.value !== plain(0),
          )}
        />
        {repeated.length > 0 && (
          <Alert
            type="warning"
            showIcon
            title={`${repeated.map((r) => r.name).join('、')} 这个月已登记过，提交后会再计一次成本`}
          />
        )}
        {groups.length > 0 && (
          <div style={box}>
            <b style={{ color: palette.ink }}>
              将登记 {groups.length} 笔付款 · {payDate}
            </b>
            {groups.map((g) => {
              const account = accounts.find((a) => a.id === g.bankAccountId);
              return (
                <div key={g.key} style={{ display: 'grid', gap: 8 }}>
                  <div
                    style={{ display: 'flex', gap: 12, alignItems: 'center' }}
                  >
                    <span style={{ flex: 1, minWidth: 0, color: palette.ink }}>
                      {g.payeeName}
                      {g.rows.length > 1 && ` · ${g.rows.length} 项`}
                    </span>
                    <span style={{ flex: 1, minWidth: 0, color: palette.sub }}>
                      {account && <BankAccountLabel account={account} />}
                    </span>
                    <b style={{ ...num, color: palette.ink }}>
                      {plain(g.amount)}
                    </b>
                  </div>
                  <AttachmentWall
                    ownerType="PAYMENT"
                    accept={ACCEPT_PROOF}
                    max={10}
                    value={files[g.key] ?? []}
                    onChange={(list) =>
                      setFiles((f) => ({ ...f, [g.key]: list }))
                    }
                  />
                </div>
              );
            })}
            <span style={{ fontSize: 12, color: palette.mute }}>
              付款截图可以以后在付款单里补传
            </span>
          </div>
        )}
      </div>
    </Modal>
  );
};

/** 提交结果：生成的费用单与付款单 */
export const ResultModal: React.FC<{
  result: MonthlyResult;
  units: BusinessUnitInfo;
  canReport: boolean;
  onClose: () => void;
}> = ({ result, units, canReport, onClose }) => {
  const { palette } = useAppTheme();
  const box = useBox();
  const list = (docs: MonthlyDoc[], path: (id: number) => string) => (
    <div style={box}>
      {docs.map((d) => (
        <div
          key={d.id}
          style={{ display: 'flex', gap: 16, alignItems: 'baseline' }}
        >
          <Link className="zhul-link zhul-link-doc" to={path(d.id)}>
            {d.no}
          </Link>
          <span style={{ flex: 1, minWidth: 0, color: palette.ink }}>
            {d.name}
            {d.businessUnitId != null &&
              ` · ${unitName(units, d.businessUnitId)}`}
            {d.proofMissing && (
              <span style={{ marginLeft: 8 }}>
                <Pill tone="orange">未传截图</Pill>
              </span>
            )}
          </span>
          <span style={{ ...num, color: palette.ink }}>{plain(d.amount)}</span>
        </div>
      ))}
    </div>
  );
  return (
    <Modal
      open
      width={620}
      title={
        <DialogTitle
          sub={[
            `${result.expenses.length} 张费用单`,
            result.payments.length > 0 && `${result.payments.length} 张付款单`,
            formatAmount(result.total, 'CNY'),
          ]
            .filter(Boolean)
            .join(' · ')}
        >
          {result.month} 月度费用已登记
        </DialogTitle>
      }
      onCancel={onClose}
      footer={
        <>
          <Button onClick={onClose}>关闭</Button>
          {canReport && (
            <Button
              type="primary"
              onClick={() => {
                onClose();
                history.push('/finance/operating-report');
              }}
            >
              查看经营统计
            </Button>
          )}
        </>
      }
    >
      <div style={{ display: 'grid', gap: 12 }}>
        <b style={{ color: palette.ink }}>费用单</b>
        {list(result.expenses, DOC_PATHS.expense)}
        {result.payments.length > 0 && (
          <>
            <b style={{ color: palette.ink }}>付款单</b>
            {list(result.payments, DOC_PATHS.payment)}
          </>
        )}
      </div>
    </Modal>
  );
};
