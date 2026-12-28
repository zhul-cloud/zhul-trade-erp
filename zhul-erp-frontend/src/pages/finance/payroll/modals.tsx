import { Link } from '@umijs/max';
import {
  App,
  Button,
  DatePicker,
  InputNumber,
  Modal,
  Segmented,
  Select,
  Skeleton,
} from 'antd';
import dayjs, { type Dayjs } from 'dayjs';
import { Download, Lock, TriangleAlert } from 'lucide-react';
import React, { useEffect, useState } from 'react';
import BankAccountLabel from '@/components/BankAccountLabel';
import { Callout } from '@/components/Callout';
import { useDirtyClose } from '@/components/ConfirmDanger';
import { ErrorState } from '@/components/EmptyState';
import { useFieldErrors } from '@/components/FieldErrors';
import FieldLabel from '@/components/FieldLabel';
import Formula, { signedAmount } from '@/components/Formula';
import { ACCEPT_PROOF } from '@/pages/finance/payables/components';
import {
  type BankOption,
  bankOptionsApi,
  readBizError,
} from '@/pages/sales/service';
import { AttachmentWall } from '@/pages/warehouse/components';
import type { Attachment } from '@/pages/warehouse/service';
import { useAppTheme } from '@/theme/AppTheme';
import {
  type BusinessUnitInfo,
  UnitSelect,
  unitOrPublic,
} from '@/utils/businessUnit';
import { formatAmount } from '@/utils/format';
import { canPay, coversUnit, holds, isPlatform } from '@/utils/fundAccount';
import { liveRequests } from '@/utils/liveRequests';
import {
  type ExportFormat,
  type PayLine,
  type PaySheet,
  payrollApi,
  type SettleCheck,
} from './service';
import { DialogTitle, num, plain } from './shared';

const newKey = () =>
  typeof crypto !== 'undefined' && 'randomUUID' in crypto
    ? crypto.randomUUID()
    : `${Date.now()}-${Math.random().toString(36).slice(2)}`;

const subject = (s: PaySheet) => `${s.payMonth} · ${s.businessUnitName}`;

/** 新建工资表：选事业部和月份，按薪资档案带出人员 */
export const CreateModal: React.FC<{
  open: boolean;
  units: BusinessUnitInfo;
  onClose: () => void;
  onDone: (s: PaySheet) => void;
}> = ({ open, units, onClose, onDone }) => {
  const { message } = App.useApp();
  const [unit, setUnit] = useState<number>();
  const [month, setMonth] = useState<Dayjs | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!open) return;
    setUnit(units.units.length === 1 ? units.units[0].id : undefined);
    // 月初多半在做上个月的工资
    setMonth(dayjs().date() <= 15 ? dayjs().subtract(1, 'month') : dayjs());
  }, [open, units]);
  const errs = useFieldErrors(
    {
      unit: units.enabled && unit === undefined && '请选择事业部',
      month: !month && '请选择月份',
    },
    open,
  );
  const save = async () => {
    if (!errs.validate() || !month) return;
    setBusy(true);
    try {
      onDone(
        await payrollApi.create(unitOrPublic(unit), month.format('YYYY-MM')),
      );
    } catch (e) {
      message.error(readBizError(e).message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal
      open={open}
      width={440}
      title="新建工资表"
      okText="新建"
      confirmLoading={busy}
      onOk={save}
      onCancel={onClose}
    >
      <div style={{ display: 'grid', gap: 16 }}>
        {units.enabled && (
          <div>
            <FieldLabel required>事业部</FieldLabel>
            <UnitSelect
              info={units}
              allowPublic
              value={unit}
              onChange={setUnit}
              style={{ width: '100%' }}
              aria-label="事业部"
            />
            {errs.error('unit')}
          </div>
        )}
        <div>
          <FieldLabel required>工资月份</FieldLabel>
          <DatePicker
            picker="month"
            allowClear={false}
            value={month}
            onChange={setMonth}
            disabledDate={(d) => d.isAfter(dayjs(), 'month')}
            style={{ width: '100%' }}
            status={errs.status('month')}
            aria-label="工资月份"
          />
          {errs.error('month')}
        </div>
      </div>
    </Modal>
  );
};

/** 改整张表的应到天数 */
export const DueDaysModal: React.FC<{
  open: boolean;
  sheet: PaySheet;
  onClose: () => void;
  onDone: (s: PaySheet) => void;
}> = ({ open, sheet, onClose, onDone }) => {
  const { message } = App.useApp();
  const [days, setDays] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (open) setDays(Number(sheet.dueDays));
  }, [open, sheet.dueDays]);
  const errs = useFieldErrors(
    { days: (!days || (days * 2) % 1 !== 0) && '请填写应到天数，可填半天' },
    open,
  );
  const save = async () => {
    if (!errs.validate() || !days) return;
    setBusy(true);
    try {
      onDone(await payrollApi.dueDays(sheet.id, days));
    } catch (e) {
      message.error(readBizError(e).message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal
      open={open}
      width={420}
      title="改应到天数"
      okText="保存"
      confirmLoading={busy}
      onOk={save}
      onCancel={onClose}
    >
      <FieldLabel required>{sheet.payMonth} 应到天数</FieldLabel>
      <InputNumber
        style={{ width: '100%' }}
        min={0.5}
        max={31}
        step={0.5}
        value={days}
        onChange={setDays}
        status={errs.status('days')}
        aria-label="应到天数"
      />
      {errs.error('days')}
      <Callout style={{ marginTop: 12 }}>
        已登记的缺勤天数不变；单独改过应到天数的人不受影响
      </Callout>
    </Modal>
  );
};

/** 结薪前确认（原型 G4、G4b）：核对合计、和上月相比、提醒；有手工录的工资费用时拦下 */
export const SettleModal: React.FC<{
  open: boolean;
  sheet: PaySheet;
  onClose: () => void;
  onDone: (s: PaySheet) => void;
}> = ({ open, sheet, onClose, onDone }) => {
  const { palette } = useAppTheme();
  const { message } = App.useApp();
  const [check, setCheck] = useState<SettleCheck>();
  const [error, setError] = useState<string>();
  const [retry, setRetry] = useState(0);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!open) return undefined;
    const { live, cancel } = liveRequests();
    setCheck(undefined);
    setError(undefined);
    live(payrollApi.check(sheet.id))
      .then(setCheck)
      .catch((e) => setError(readBizError(e).message));
    return cancel;
  }, [open, sheet.id, retry]);
  const blocked = !!check?.blockers.length;
  const settle = async () => {
    setBusy(true);
    try {
      onDone(await payrollApi.settle(sheet.id, Number(sheet.netTotal)));
    } catch (e) {
      message.error(readBizError(e).message);
    } finally {
      setBusy(false);
    }
  };
  const alert = (text: React.ReactNode, key: React.Key) => (
    <div
      key={key}
      style={{
        display: 'flex',
        gap: 10,
        padding: '10px 14px',
        borderRadius: 8,
        background: palette.orangeSoft,
        color: palette.ink,
        fontSize: 13,
      }}
    >
      <TriangleAlert
        size={16}
        aria-hidden
        style={{ flex: 'none', marginTop: 2, color: palette.orange }}
      />
      <div>{text}</div>
    </div>
  );
  const box: React.CSSProperties = {
    padding: 16,
    borderRadius: 8,
    background: palette.inset,
    display: 'grid',
    gap: 8,
  };
  const row: React.CSSProperties = {
    display: 'flex',
    gap: 12,
    alignItems: 'baseline',
  };
  return (
    <Modal
      open={open}
      width={600}
      title={
        <DialogTitle sub={`${subject(sheet)} · ${sheet.headcount} 人`}>
          结薪
        </DialogTitle>
      }
      onCancel={onClose}
      footer={
        blocked ? (
          <Button onClick={onClose}>关闭</Button>
        ) : (
          <>
            <Button onClick={onClose}>取消</Button>
            <Button
              type="primary"
              loading={busy}
              disabled={!check}
              onClick={settle}
            >
              结薪
            </Button>
          </>
        )
      }
    >
      <div style={{ display: 'grid', gap: 16 }}>
        <Formula
          variant="tiles"
          items={[
            { label: '应发 CNY', value: plain(sheet.grossTotal) },
            { op: '-', label: '应扣', value: plain(sheet.deductTotal) },
            { op: '=', label: '实发合计', value: plain(sheet.netTotal) },
          ]}
        />
        {error ? (
          <ErrorState
            compact
            message={error}
            onRetry={() => setRetry((n) => n + 1)}
          />
        ) : !check ? (
          <Skeleton active title={false} paragraph={{ rows: 3 }} />
        ) : blocked ? (
          <>
            {check.blockers.map(alert)}
            {check.expenses.length > 0 && (
              <div style={box}>
                {check.expenses.map((e) => (
                  <div key={e.id} style={row}>
                    <Link
                      className="zhul-link zhul-link-doc"
                      to={`/finance/expenses/${e.id}`}
                    >
                      {e.expenseNo}
                    </Link>
                    <span style={{ flex: 1, minWidth: 0 }}>{e.name}</span>
                    <span style={num}>{e.occurDate}</span>
                    <span style={num}>{formatAmount(e.amountCny, 'CNY')}</span>
                  </div>
                ))}
              </div>
            )}
          </>
        ) : (
          <>
            {check.comparable && (
              <div style={box}>
                <b style={{ color: palette.ink }}>和上月相比</b>
                {check.changes.length === 0 && (
                  <span style={{ color: palette.sub }}>每个人的实发都没变</span>
                )}
                {check.changes.map((c) => (
                  <div key={`${c.employeeName}-${c.note}`} style={row}>
                    <b style={{ color: palette.ink }}>{c.employeeName}</b>
                    <span style={{ flex: 1, color: palette.sub }}>
                      {c.note}
                    </span>
                    <span style={num}>
                      {signedAmount(c.diff, 'CNY').replace('CNY ', '')}
                    </span>
                  </div>
                ))}
              </div>
            )}
            {check.notices.map(alert)}
            <div style={{ color: palette.sub, fontSize: 13 }}>
              工资表会锁定，
              {plain(Number(sheet.netTotal) + Number(sheet.withheldTotal))} 计入
              {sheet.businessUnitName} {sheet.payMonth}{' '}
              的经营成本，并生成应付单。发放前可以撤销。
            </div>
          </>
        )}
      </div>
    </Modal>
  );
};

/** 登记发放（原型 G6）；withheld 为缴纳代扣的社保、公积金、个税 */
export const PayModal: React.FC<{
  open: boolean;
  sheet: PaySheet;
  lines: PayLine[];
  withheld?: boolean;
  onClose: () => void;
  onDone: (s: PaySheet) => void;
}> = ({ open, sheet, lines, withheld = false, onClose, onDone }) => {
  const { palette } = useAppTheme();
  const { message } = App.useApp();
  const [accounts, setAccounts] = useState<BankOption[]>();
  const [error, setError] = useState<string>();
  const [retry, setRetry] = useState(0);
  const [bankId, setBankId] = useState<number>();
  const [payDate, setPayDate] = useState(dayjs());
  const [files, setFiles] = useState<Attachment[]>([]);
  const [key, setKey] = useState('');
  const [busy, setBusy] = useState(false);
  const total = withheld
    ? Number(sheet.withheldTotal)
    : lines.reduce((s, l) => s + Math.round(Number(l.net) * 100), 0) / 100;
  useEffect(() => {
    if (!open) return;
    setBankId(undefined);
    setPayDate(dayjs());
    setFiles([]);
    setKey(newKey());
  }, [open]);
  useEffect(() => {
    if (!open) return undefined;
    const { live, cancel } = liveRequests();
    setError(undefined);
    live(bankOptionsApi.options())
      .then((list) => {
        const own = list.filter(
          (a) =>
            canPay(a) &&
            !isPlatform(a) &&
            holds(a, 'CNY') &&
            coversUnit(a, sheet.businessUnitId),
        );
        setAccounts(own);
        if (own.length === 1) setBankId(own[0].id);
      })
      .catch((e) => setError(readBizError(e).message));
    return cancel;
  }, [open, sheet.businessUnitId, retry]);
  const errs = useFieldErrors(
    {
      bank: !bankId && '请选择付款账户',
      files: files.length === 0 && '请上传转账凭证',
    },
    open,
  );
  const close = useDirtyClose({
    open,
    onClose,
    dirty: files.length > 0,
    what: '付款信息',
  });
  const save = async () => {
    if (!errs.validate() || !bankId) return;
    setBusy(true);
    try {
      onDone(
        await payrollApi.pay(sheet.id, {
          lineIds: withheld ? [] : lines.map((l) => l.id),
          withheld,
          expectedAmount: total,
          bankAccountId: bankId,
          payDate: payDate.format('YYYY-MM-DD'),
          attachmentIds: files.map((f) => f.id),
          idempotencyKey: key,
        }),
      );
    } catch (e) {
      message.error(readBizError(e).message);
    } finally {
      setBusy(false);
    }
  };
  const line = (
    name: string,
    detail: string | undefined,
    amount: number,
    strong = false,
  ) => (
    <div key={name} style={{ display: 'flex', gap: 12 }}>
      <span
        style={{ color: palette.ink, fontWeight: 600, whiteSpace: 'nowrap' }}
      >
        {name}
      </span>
      <span style={{ flex: 1, color: palette.sub }}>{detail}</span>
      <span
        style={{ ...num, color: palette.ink, fontWeight: strong ? 600 : 400 }}
      >
        {strong ? formatAmount(amount, 'CNY') : plain(amount)}
      </span>
    </div>
  );
  return (
    <Modal
      open={open}
      width={600}
      maskClosable={false}
      title={
        <DialogTitle sub={subject(sheet)}>
          {withheld ? '缴纳代扣款' : '登记发放'}
        </DialogTitle>
      }
      onCancel={close}
      footer={
        <>
          <Button onClick={close}>取消</Button>
          <Button type="primary" loading={busy} onClick={save}>
            确认已转账
          </Button>
        </>
      }
    >
      <div style={{ display: 'grid', gap: 16 }}>
        <div
          style={{
            padding: 16,
            borderRadius: 8,
            background: palette.inset,
            display: 'grid',
            gap: 10,
          }}
        >
          <div
            style={{
              display: 'grid',
              gap: 10,
              maxHeight: 220,
              overflow: 'auto',
            }}
          >
            {withheld
              ? line('代扣款', '社保、公积金、个税', total)
              : lines.map((l) => (
                  <React.Fragment key={l.id}>
                    {line(l.employeeName, l.payee, Number(l.net))}
                  </React.Fragment>
                ))}
          </div>
          {line(
            withheld ? '合计' : `合计 ${lines.length} 人`,
            undefined,
            total,
            true,
          )}
        </div>
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'minmax(0, 1.4fr) minmax(0, 1fr)',
            gap: 16,
          }}
        >
          <div>
            <FieldLabel required>付款账户</FieldLabel>
            <Select
              style={{ width: '100%' }}
              value={bankId}
              onChange={setBankId}
              loading={!accounts && !error}
              placeholder="选择人民币账户"
              status={errs.status('bank')}
              aria-label="付款账户"
              options={accounts?.map((a) => ({
                value: a.id,
                label: <BankAccountLabel account={a} name />,
              }))}
              notFoundContent={
                error ? (
                  <ErrorState
                    compact
                    message={`付款账户没能加载：${error}`}
                    onRetry={() => setRetry((n) => n + 1)}
                  />
                ) : (
                  '没有能付人民币的账户，请先在「资金账户」里添加'
                )
              }
            />
            {errs.error('bank')}
          </div>
          <div>
            <FieldLabel required>付款日期</FieldLabel>
            <DatePicker
              style={{ width: '100%' }}
              value={payDate}
              allowClear={false}
              disabledDate={(d) => d.isAfter(dayjs(), 'day')}
              onChange={(d) => d && setPayDate(d)}
              aria-label="付款日期"
            />
          </div>
        </div>
        <div>
          <FieldLabel required>转账凭证</FieldLabel>
          <AttachmentWall
            ownerType="PAY_SHEET"
            value={files}
            onChange={setFiles}
            max={10}
            accept={ACCEPT_PROOF}
          />
          {errs.error('files')}
        </div>
        <Callout icon={<Lock size="1em" />}>
          付款单只写「员工工资」和合计，不带姓名和凭证
        </Callout>
      </div>
    </Modal>
  );
};

/** 导出（原型 G7）：整张工资表或个人工资条 */
export const ExportModal: React.FC<{
  open: boolean;
  sheet: PaySheet;
  /** 打开时选中的人；不传为整张工资表 */
  initial?: number[];
  onClose: () => void;
}> = ({ open, sheet, initial, onClose }) => {
  const { palette } = useAppTheme();
  const { message } = App.useApp();
  const lines = sheet.lines ?? [];
  const [mode, setMode] = useState<'sheet' | 'slip'>('sheet');
  const [ids, setIds] = useState<number[]>([]);
  const [format, setFormat] = useState<ExportFormat>('pdf');
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!open) return;
    setMode(initial ? 'slip' : 'sheet');
    setIds(initial ?? lines.map((l) => l.id));
    setFormat('pdf');
  }, [open]);
  const slip = mode === 'slip';
  const errs = useFieldErrors(
    { ids: slip && ids.length === 0 && '请选择人员' },
    open,
  );
  const run = async () => {
    if (!errs.validate()) return;
    setBusy(true);
    try {
      await payrollApi.exportFile(sheet.id, slip ? ids : [], format);
      onClose();
    } catch (e) {
      message.error(readBizError(e).message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal
      open={open}
      width={560}
      title={<DialogTitle sub={subject(sheet)}>导出</DialogTitle>}
      onCancel={onClose}
      footer={
        <>
          <Button onClick={onClose}>取消</Button>
          <Button
            type="primary"
            icon={<Download size={16} />}
            loading={busy}
            onClick={run}
          >
            导出
          </Button>
        </>
      }
    >
      <div style={{ display: 'grid', gap: 16 }}>
        <div>
          <FieldLabel>内容</FieldLabel>
          <Segmented<'sheet' | 'slip'>
            value={mode}
            onChange={setMode}
            aria-label="内容"
            options={[
              { value: 'sheet', label: '整张工资表' },
              { value: 'slip', label: '个人工资条' },
            ]}
          />
        </div>
        {slip && (
          <div>
            <FieldLabel required hint={`已选 ${ids.length} 人`}>
              人员
            </FieldLabel>
            <Select
              mode="multiple"
              allowClear
              style={{ width: '100%' }}
              value={ids}
              onChange={setIds}
              status={errs.status('ids')}
              placeholder="选择人员"
              optionFilterProp="label"
              aria-label="人员"
              options={lines.map((l) => ({
                value: l.id,
                label: l.employeeName,
              }))}
            />
            {errs.error('ids')}
            {ids.length < lines.length && (
              <button
                type="button"
                className="zhul-link"
                style={{ marginTop: 4, fontSize: 12 }}
                onClick={() => setIds(lines.map((l) => l.id))}
              >
                选择全部 {lines.length} 人
              </button>
            )}
          </div>
        )}
        <div>
          <FieldLabel>格式</FieldLabel>
          <Segmented<ExportFormat>
            value={format}
            onChange={setFormat}
            aria-label="格式"
            options={[
              { value: 'pdf', label: 'PDF' },
              { value: 'xlsx', label: 'Excel' },
              { value: 'jpg', label: '图片' },
            ]}
          />
        </div>
        <Callout icon={<Lock size="1em" style={{ color: palette.mute }} />}>
          {slip
            ? ids.length > 1
              ? `打包下载 ${ids.length} 个文件，每个文件只含本人的数据`
              : '文件只含本人的数据'
            : '包含全部人员的工资，请勿发给个人'}
        </Callout>
      </div>
    </Modal>
  );
};
