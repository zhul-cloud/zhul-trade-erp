import { App, Button, Checkbox, DatePicker, Input, Modal, Select } from 'antd';
import dayjs from 'dayjs';
import { Lock, Plus, Trash2 } from 'lucide-react';
import React, { useEffect, useState } from 'react';
import { Callout } from '@/components/Callout';
import { useDirtyClose } from '@/components/ConfirmDanger';
import { SectionTitle } from '@/components/DocFields/DocPage';
import { useFieldErrors } from '@/components/FieldErrors';
import FieldLabel from '@/components/FieldLabel';
import { FoldSection } from '@/components/FoldSection';
import { IconButton } from '@/components/Shell/IconButton';
import { readBizError } from '@/pages/sales/service';
import { getUserOptions, type UserOption } from '@/services/zhul/users';
import { useAppTheme } from '@/theme/AppTheme';
import {
  type BusinessUnitInfo,
  PUBLIC_UNIT,
  UnitSelect,
  unitOrPublic,
} from '@/utils/businessUnit';
import {
  PAY_MODE,
  type PayEmployee,
  type PayGrade,
  type PayPosition,
  payrollApi,
} from './service';
import { CHANNELS, grid, Money, plain } from './shared';

const ADJUST = [
  ['baseWage', '基本工资'],
  ['manageAllowance', '管理津贴'],
  ['overtimeAllowance', '加班津贴'],
  ['seniorityAllowance', '资历津贴'],
  ['secrecyWage', '保密工资'],
  ['fullAttendance', '全勤奖'],
] as const;

type Row = Partial<PayPosition> & { key: string; unit?: number };
interface Draft {
  name: string;
  userId?: number;
  employmentType: number;
  hireDate?: string;
  leaveDate?: string;
  payeeChannel: number;
  payeeName: string;
  payeeAccount: string;
  payeeBank: string;
  rows: Row[];
}
let seq = 0;
const newRow = (units: BusinessUnitInfo): Row => {
  seq += 1;
  return {
    key: `n${seq}`,
    unit: units.units.length === 1 ? units.units[0].id : undefined,
    payMode: PAY_MODE.GRADE,
    commissionEnabled: false,
    startMonth: dayjs().format('YYYY-MM'),
  };
};

/** 新建、修改员工（原型 G11）：每个岗位单独计薪；账号只显示后四位 */
export const EmployeeModal: React.FC<{
  open: boolean;
  employee?: PayEmployee;
  units: BusinessUnitInfo;
  grades: PayGrade[];
  onClose: () => void;
  onDone: () => void;
}> = ({ open, employee, units, grades, onClose, onDone }) => {
  const { palette } = useAppTheme();
  const { message } = App.useApp();
  const [d, setD] = useState<Draft>();
  const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState(false);
  const [users, setUsers] = useState<UserOption[]>([]);
  useEffect(() => {
    if (!open) return;
    setDirty(false);
    setD({
      name: employee?.name ?? '',
      userId: employee?.userId,
      employmentType: employee?.employmentType ?? 1,
      hireDate: employee?.hireDate,
      leaveDate: employee?.leaveDate,
      payeeChannel: employee?.payeeChannel ?? 3,
      payeeName: employee?.payeeName ?? '',
      payeeAccount: '',
      payeeBank: employee?.payeeBank ?? '',
      rows: employee
        ? employee.positions.map((p) => ({
            ...p,
            key: `p${p.id}`,
            unit: p.businessUnitId ?? PUBLIC_UNIT,
          }))
        : [newRow(units)],
    });
    // 系统账号下拉取不到不影响其他内容，关联项留空即可
    getUserOptions({ status: 1, limit: 500 })
      .then(setUsers)
      .catch(() => setUsers([]));
  }, [open, employee, units]);
  const set = (patch: Partial<Draft>) => {
    setD((old) => old && { ...old, ...patch });
    setDirty(true);
  };
  const setRow = (key: string, patch: Partial<Row>) =>
    set({
      rows: d?.rows.map((r) => (r.key === key ? { ...r, ...patch } : r)),
    });
  const close = useDirtyClose({ open, onClose, dirty, what: '员工资料' });

  const rowErrors: Record<string, string | false> = {};
  for (const r of d?.rows ?? []) {
    rowErrors[`${r.key}-unit`] =
      units.enabled && r.unit === undefined && '请选择事业部';
    rowErrors[`${r.key}-grade`] = !r.gradeId && '请选择职级';
    rowErrors[`${r.key}-wage`] =
      r.payMode === PAY_MODE.FIXED && !r.fixedWage && '请填写每月合计';
    rowErrors[`${r.key}-start`] = !r.startMonth && '请选择开始月份';
    rowErrors[`${r.key}-end`] =
      !!r.endMonth &&
      !!r.startMonth &&
      r.endMonth < r.startMonth &&
      '不能早于开始月份';
    rowErrors[`${r.key}-commission`] =
      !!r.commissionEnabled && !d?.userId && '参与提成要先关联系统账号';
  }
  const account = d?.payeeAccount.replace(/\s/g, '') ?? '';
  const errs = useFieldErrors<string>(
    {
      name: !d?.name.trim() && '请填写姓名',
      hireDate: !d?.hireDate && '请选择入职日期',
      leaveDate:
        !!d?.leaveDate &&
        !!d.hireDate &&
        d.leaveDate < d.hireDate &&
        '不能早于入职日期',
      ...rowErrors,
      payeeName: !d?.payeeName.trim() && '请填写户名',
      payeeAccount:
        !employee && !account
          ? '请填写账号'
          : account.length > 0 && account.length < 5 && '账号太短，请检查',
    },
    open,
  );
  if (!d) return null;

  const save = async () => {
    if (!errs.validate() || !d.hireDate) return;
    setBusy(true);
    try {
      await payrollApi.saveEmployee(employee?.id, {
        name: d.name.trim(),
        userId: d.userId,
        employmentType: d.employmentType,
        hireDate: d.hireDate,
        leaveDate: d.leaveDate,
        payeeChannel: d.payeeChannel,
        payeeName: d.payeeName.trim(),
        payeeAccount: account || undefined,
        payeeBank: d.payeeChannel === 3 ? d.payeeBank.trim() : '',
        positions: d.rows.map((r) => {
          const grade = r.payMode === PAY_MODE.GRADE;
          return {
            id: r.id,
            businessUnitId: unitOrPublic(r.unit),
            gradeId: r.gradeId as number,
            payMode: r.payMode as number,
            fixedWage: grade ? undefined : (r.fixedWage ?? undefined),
            ...Object.fromEntries(
              ADJUST.map(([k]) => [k, grade ? (r[k] ?? undefined) : undefined]),
            ),
            commissionEnabled: !!r.commissionEnabled,
            startMonth: r.startMonth as string,
            endMonth: r.endMonth,
          };
        }),
      });
      message.success(employee ? '已保存' : `已新建 ${d.name.trim()}`);
      onDone();
    } catch (e) {
      message.error(readBizError(e).message);
    } finally {
      setBusy(false);
    }
  };
  const userOptions = users.map((u) => ({ value: u.id, label: u.name }));
  if (d.userId && !users.some((u) => u.id === d.userId)) {
    userOptions.unshift({
      value: d.userId,
      label: employee?.userName ?? '已关联账号',
    });
  }
  const month = (
    value: string | undefined,
    onChange: (v?: string) => void,
    label: string,
    allowClear = false,
    status?: 'error',
  ) => (
    <DatePicker
      picker="month"
      style={{ width: '100%' }}
      allowClear={allowClear}
      value={value ? dayjs(value) : null}
      onChange={(v) => onChange(v?.format('YYYY-MM'))}
      placeholder={allowClear ? '一直有效' : '选择月份'}
      status={status}
      aria-label={label}
    />
  );

  return (
    <Modal
      open={open}
      width={800}
      maskClosable={false}
      title={employee ? `修改员工 · ${employee.name}` : '新建员工'}
      okText="保存"
      confirmLoading={busy}
      onOk={save}
      onCancel={close}
    >
      <div style={{ display: 'grid', gap: 20 }}>
        <div style={grid(4)}>
          <div>
            <FieldLabel required>姓名</FieldLabel>
            <Input
              value={d.name}
              maxLength={50}
              status={errs.status('name')}
              onChange={(e) =>
                set({
                  name: e.target.value,
                  // 户名多半就是本人，没单独改过时跟着走
                  ...(d.payeeName === d.name
                    ? { payeeName: e.target.value }
                    : {}),
                })
              }
              aria-label="姓名"
            />
            {errs.error('name')}
          </div>
          <div>
            <FieldLabel>系统账号</FieldLabel>
            <Select
              allowClear
              showSearch
              optionFilterProp="label"
              style={{ width: '100%' }}
              value={d.userId}
              onChange={(v) => set({ userId: v })}
              options={userOptions}
              placeholder="没有可不选"
              aria-label="系统账号"
            />
          </div>
          <div>
            <FieldLabel required>全职 / 兼职</FieldLabel>
            <Select
              style={{ width: '100%' }}
              value={d.employmentType}
              onChange={(v) => set({ employmentType: v })}
              options={[
                { value: 1, label: '全职' },
                { value: 2, label: '兼职' },
              ]}
              aria-label="全职或兼职"
            />
          </div>
          <div>
            <FieldLabel required>入职日期</FieldLabel>
            <DatePicker
              style={{ width: '100%' }}
              value={d.hireDate ? dayjs(d.hireDate) : null}
              status={errs.status('hireDate')}
              onChange={(v) => set({ hireDate: v?.format('YYYY-MM-DD') })}
              aria-label="入职日期"
            />
            {errs.error('hireDate')}
          </div>
          {employee && (
            <div>
              <FieldLabel>离职日期</FieldLabel>
              <DatePicker
                style={{ width: '100%' }}
                value={d.leaveDate ? dayjs(d.leaveDate) : null}
                status={errs.status('leaveDate')}
                placeholder="在职"
                onChange={(v) => set({ leaveDate: v?.format('YYYY-MM-DD') })}
                aria-label="离职日期"
              />
              {errs.error('leaveDate')}
            </div>
          )}
        </div>

        <div>
          <SectionTitle
            extra={
              <Button
                size="small"
                icon={<Plus size={14} />}
                onClick={() => set({ rows: [...d.rows, newRow(units)] })}
              >
                添加岗位
              </Button>
            }
          >
            岗位{' '}
            <span
              style={{
                marginLeft: 8,
                fontSize: 13,
                fontWeight: 400,
                color: palette.sub,
              }}
            >
              每个岗位单独计薪、单独出工资条
            </span>
          </SectionTitle>
          <div style={{ display: 'grid', gap: 12 }}>
            {d.rows.map((r, i) => {
              const grade = grades.find((g) => g.id === r.gradeId);
              const label = `第 ${i + 1} 个岗位`;
              const adjusted = ADJUST.filter(([k]) => r[k] != null).length;
              return (
                <div
                  key={r.key}
                  style={{
                    padding: 16,
                    borderRadius: 8,
                    background: palette.inset,
                    display: 'grid',
                    gap: 12,
                  }}
                >
                  <div style={grid(4)}>
                    {units.enabled && (
                      <div>
                        <FieldLabel required>事业部</FieldLabel>
                        <UnitSelect
                          info={units}
                          allowPublic
                          value={r.unit}
                          onChange={(v) => setRow(r.key, { unit: v })}
                          style={{ width: '100%' }}
                          aria-label={`${label}的事业部`}
                        />
                        {errs.error(`${r.key}-unit`)}
                      </div>
                    )}
                    <div>
                      <FieldLabel required>职级</FieldLabel>
                      <Select
                        style={{ width: '100%' }}
                        value={r.gradeId}
                        onChange={(v) => setRow(r.key, { gradeId: v })}
                        status={errs.status(`${r.key}-grade`)}
                        placeholder="选择职级"
                        options={grades
                          .filter((g) => g.status !== 0 || g.id === r.gradeId)
                          .map((g) => ({
                            value: g.id as number,
                            label: `${g.code} ${g.name}`,
                          }))}
                        notFoundContent="还没有职级，请先在「职级与提成」里新增"
                        aria-label={`${label}的职级`}
                      />
                      {errs.error(`${r.key}-grade`)}
                    </div>
                    <div>
                      <FieldLabel required>计薪方式</FieldLabel>
                      <Select
                        style={{ width: '100%' }}
                        value={r.payMode}
                        onChange={(v) => setRow(r.key, { payMode: v })}
                        options={[
                          { value: PAY_MODE.GRADE, label: '按职级' },
                          { value: PAY_MODE.FIXED, label: '固定总额' },
                        ]}
                        aria-label={`${label}的计薪方式`}
                      />
                    </div>
                    {r.payMode === PAY_MODE.FIXED && (
                      <div>
                        <FieldLabel required>每月合计 CNY</FieldLabel>
                        <Money
                          value={r.fixedWage}
                          onChange={(v) =>
                            setRow(r.key, { fixedWage: v ?? undefined })
                          }
                          status={errs.status(`${r.key}-wage`)}
                          aria-label={`${label}的每月合计`}
                        />
                        {errs.error(`${r.key}-wage`)}
                      </div>
                    )}
                    <div>
                      <FieldLabel required>开始月份</FieldLabel>
                      {month(
                        r.startMonth,
                        (v) => setRow(r.key, { startMonth: v }),
                        `${label}的开始月份`,
                        false,
                        errs.status(`${r.key}-start`),
                      )}
                      {errs.error(`${r.key}-start`)}
                    </div>
                    <div>
                      <FieldLabel>结束月份</FieldLabel>
                      {month(
                        r.endMonth,
                        (v) => setRow(r.key, { endMonth: v }),
                        `${label}的结束月份`,
                        true,
                        errs.status(`${r.key}-end`),
                      )}
                      {errs.error(`${r.key}-end`)}
                    </div>
                  </div>
                  {r.payMode === PAY_MODE.GRADE && (
                    <div style={grid(4)}>
                      <div>
                        <FieldLabel>月业绩目标 CNY</FieldLabel>
                        <Money
                          min={0.01}
                          value={r.monthlyTarget}
                          placeholder={
                            grade?.monthlyTarget
                              ? `按职级 ${plain(grade.monthlyTarget)}`
                              : '不填默认达标'
                          }
                          onChange={(v) =>
                            setRow(r.key, { monthlyTarget: v ?? undefined })
                          }
                          aria-label={`${label}的月业绩目标`}
                        />
                      </div>
                    </div>
                  )}
                  {r.payMode === PAY_MODE.GRADE && (
                    <FoldSection
                      title="单独调整工资项"
                      summary={
                        adjusted ? `已调整 ${adjusted} 项` : '按职级标准'
                      }
                      defaultOpen={adjusted > 0}
                    >
                      <div style={{ ...grid(3), marginTop: 8 }}>
                        {ADJUST.map(([k, name]) => (
                          <div key={k}>
                            <FieldLabel>{name}</FieldLabel>
                            <Money
                              value={r[k]}
                              placeholder={
                                grade ? `按职级 ${plain(grade[k])}` : '按职级'
                              }
                              onChange={(v) =>
                                setRow(r.key, { [k]: v ?? undefined })
                              }
                              aria-label={`${label}的${name}`}
                            />
                          </div>
                        ))}
                      </div>
                    </FoldSection>
                  )}
                  <div style={{ display: 'flex', alignItems: 'center' }}>
                    <div style={{ flex: 1 }}>
                      <Checkbox
                        checked={!!r.commissionEnabled}
                        onChange={(e) =>
                          setRow(r.key, {
                            commissionEnabled: e.target.checked,
                          })
                        }
                      >
                        参与季度提成
                      </Checkbox>
                      {errs.error(`${r.key}-commission`)}
                    </div>
                    {d.rows.length > 1 && (
                      <IconButton
                        size={32}
                        label={`删除${label}`}
                        icon={<Trash2 size={16} />}
                        onClick={() =>
                          set({ rows: d.rows.filter((x) => x.key !== r.key) })
                        }
                      />
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        <div>
          <SectionTitle>收款账户</SectionTitle>
          <div style={grid(d.payeeChannel === 3 ? 4 : 3)}>
            <div>
              <FieldLabel required>收款方式</FieldLabel>
              <Select
                style={{ width: '100%' }}
                value={d.payeeChannel}
                onChange={(v) => set({ payeeChannel: v })}
                options={[3, 1, 2].map((v) => ({
                  value: v,
                  label: CHANNELS[v],
                }))}
                aria-label="收款方式"
              />
            </div>
            <div>
              <FieldLabel required>户名</FieldLabel>
              <Input
                value={d.payeeName}
                maxLength={50}
                status={errs.status('payeeName')}
                onChange={(e) => set({ payeeName: e.target.value })}
                aria-label="户名"
              />
              {errs.error('payeeName')}
            </div>
            <div>
              <FieldLabel required>账号</FieldLabel>
              <Input
                value={d.payeeAccount}
                maxLength={50}
                autoComplete="off"
                status={errs.status('payeeAccount')}
                placeholder={employee?.payeeAccountMasked}
                onChange={(e) => set({ payeeAccount: e.target.value })}
                aria-label="账号"
              />
              {errs.error('payeeAccount')}
            </div>
            {d.payeeChannel === 3 && (
              <div>
                <FieldLabel>开户行</FieldLabel>
                <Input
                  value={d.payeeBank}
                  maxLength={100}
                  onChange={(e) => set({ payeeBank: e.target.value })}
                  aria-label="开户行"
                />
              </div>
            )}
          </div>
          <Callout icon={<Lock size="1em" />} style={{ marginTop: 12 }}>
            账号加密保存，只显示后四位
            {employee ? '；要改请重新输入完整账号' : ''}
          </Callout>
        </div>
      </div>
    </Modal>
  );
};
