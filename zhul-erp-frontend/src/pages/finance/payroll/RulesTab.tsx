import type { TableColumnsType } from 'antd';
import {
  App,
  Button,
  Input,
  Modal,
  Select,
  Skeleton,
  Switch,
  Table,
} from 'antd';
import dayjs from 'dayjs';
import { History, Pencil, Plus, Trash2 } from 'lucide-react';
import React, { useCallback, useEffect, useState } from 'react';
import { Callout } from '@/components/Callout';
import { useConfirmDanger, useDirtyClose } from '@/components/ConfirmDanger';
import { SectionTitle } from '@/components/DocFields/DocPage';
import { listEmpty } from '@/components/EmptyState';
import { useFieldErrors } from '@/components/FieldErrors';
import FieldLabel from '@/components/FieldLabel';
import { useOnReactivate } from '@/components/PageTabs/hooks';
import {
  actionsColumnHidden,
  RowActions,
  rowActionsWidth,
} from '@/components/RowActions';
import { IconButton } from '@/components/Shell/IconButton';
import { UserName } from '@/components/UserName';
import { Card, Pill } from '@/pages/inquiry/shared/components';
import { ErrorHint } from '@/pages/product/components/EmptyHint';
import { readBizError } from '@/pages/sales/service';
import { useAppTheme } from '@/theme/AppTheme';
import { formatDateTime } from '@/utils/format';
import { tableScrollX } from '@/utils/tableScroll';
import { percent, quarterName, tierName } from './calc';
import {
  type CommissionRule,
  type CommissionTier,
  type PayGrade,
  payrollApi,
} from './service';
import { grid, Money, num, PercentInput, plain, TwoLine } from './shared';

const GRADE_MONEY = [
  ['baseWage', '基本工资'],
  ['manageAllowance', '管理津贴'],
  ['overtimeAllowance', '加班津贴'],
  ['seniorityAllowance', '资历津贴'],
  ['secrecyWage', '保密工资'],
  ['fullAttendance', '全勤奖'],
  ['performanceCap', '绩效上限'],
] as const;
const TRACKS = [
  { value: 1, label: '专业线' },
  { value: 2, label: '管理线' },
  { value: 3, label: '其他' },
];

const GradeModal: React.FC<{
  open: boolean;
  grade?: PayGrade;
  onClose: () => void;
  onDone: () => void;
}> = ({ open, grade, onClose, onDone }) => {
  const { message } = App.useApp();
  const [d, setD] = useState<Partial<PayGrade>>({});
  const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!open) return;
    setD(grade ?? { track: 1, status: 1 });
    setDirty(false);
  }, [open, grade]);
  const set = (patch: Partial<PayGrade>) => {
    setD((old) => ({ ...old, ...patch }));
    setDirty(true);
  };
  const close = useDirtyClose({ open, onClose, dirty, what: '职级' });
  const errs = useFieldErrors(
    {
      code: !d.code?.trim() && '请填写职级',
      name: !d.name?.trim() && '请填写职务',
    },
    open,
  );
  const save = async () => {
    if (!errs.validate()) return;
    setBusy(true);
    try {
      await payrollApi.saveGrade({
        ...(d as PayGrade),
        ...Object.fromEntries(GRADE_MONEY.map(([k]) => [k, Number(d[k] ?? 0)])),
      });
      message.success('已保存，只影响之后新建的工资表');
      onDone();
    } catch (e) {
      message.error(readBizError(e).message);
    } finally {
      setBusy(false);
    }
  };
  const note = (key: 'promoteNote' | 'demoteNote', label: string) => (
    <div>
      <FieldLabel>{label}</FieldLabel>
      <Input.TextArea
        autoSize={{ minRows: 2, maxRows: 4 }}
        maxLength={500}
        value={d[key]}
        onChange={(e) => set({ [key]: e.target.value })}
        aria-label={label}
      />
    </div>
  );
  return (
    <Modal
      open={open}
      width={720}
      maskClosable={false}
      title={grade ? `修改职级 · ${grade.code}` : '新增职级'}
      okText="保存"
      confirmLoading={busy}
      onOk={save}
      onCancel={close}
    >
      <div style={{ display: 'grid', gap: 16 }}>
        <div style={grid(4)}>
          <div>
            <FieldLabel required>职级</FieldLabel>
            <Input
              value={d.code}
              maxLength={16}
              placeholder="如 P1"
              status={errs.status('code')}
              onChange={(e) => set({ code: e.target.value })}
              aria-label="职级"
            />
            {errs.error('code')}
          </div>
          <div>
            <FieldLabel required>职务</FieldLabel>
            <Input
              value={d.name}
              maxLength={32}
              placeholder="如 初级专员"
              status={errs.status('name')}
              onChange={(e) => set({ name: e.target.value })}
              aria-label="职务"
            />
            {errs.error('name')}
          </div>
          <div>
            <FieldLabel>职级线</FieldLabel>
            <Select
              style={{ width: '100%' }}
              value={d.track}
              onChange={(v) => set({ track: v })}
              options={TRACKS}
              aria-label="职级线"
            />
          </div>
          <div>
            <FieldLabel>月业绩目标 CNY</FieldLabel>
            <Money
              value={d.monthlyTarget}
              min={0.01}
              placeholder="不填默认达标"
              onChange={(v) => set({ monthlyTarget: v ?? undefined })}
              aria-label="月业绩目标"
            />
          </div>
          {GRADE_MONEY.map(([k, label]) => (
            <div key={k}>
              <FieldLabel>{label} CNY</FieldLabel>
              <Money
                value={d[k]}
                placeholder="0.00"
                onChange={(v) => set({ [k]: v ?? undefined })}
                aria-label={label}
              />
            </div>
          ))}
          <div>
            <FieldLabel>启用</FieldLabel>
            <Switch
              checked={d.status !== 0}
              onChange={(v) => set({ status: v ? 1 : 0 })}
              aria-label="启用"
            />
          </div>
        </div>
        <div style={grid(2)}>
          {note('promoteNote', '晋升条件')}
          {note('demoteNote', '降级条件')}
        </div>
      </div>
    </Modal>
  );
};

/** 绩效达标线 */
const LineSettingModal: React.FC<{
  open: boolean;
  value?: number;
  onClose: () => void;
  onDone: () => void;
}> = ({ open, value, onClose, onDone }) => {
  const { message } = App.useApp();
  const [v, setV] = useState<number | null>();
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (open) setV(value);
  }, [open, value]);
  const errs = useFieldErrors(
    { line: !v && '请填写大于 0、不超过 100% 的比例' },
    open,
  );
  const save = async () => {
    if (!errs.validate() || !v) return;
    setBusy(true);
    try {
      await payrollApi.saveSetting(v);
      message.success('已保存，草稿工资表重新计算后生效');
      onDone();
    } catch (e) {
      message.error(readBizError(e).message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal
      open={open}
      width={400}
      title="修改绩效达标线"
      okText="保存"
      confirmLoading={busy}
      onOk={save}
      onCancel={onClose}
    >
      <FieldLabel required>当月业绩达到目标的</FieldLabel>
      <PercentInput
        value={v}
        status={errs.status('line')}
        onChange={setV}
        aria-label="绩效达标线"
      />
      {errs.error('line')}
    </Modal>
  );
};

type TierRow = Partial<Omit<CommissionTier, 'fullRate' | 'partRate'>> & {
  key: number;
  fullRate?: number | null;
  partRate?: number | null;
};

const quarterOptions = (current?: string) => {
  const base = dayjs().subtract(3, 'month');
  const list = [0, 1, 2, 3, 4].map((i) => {
    const m = base.add(i * 3, 'month');
    return `${m.year()}Q${Math.floor(m.month() / 3) + 1}`;
  });
  if (current && !list.includes(current)) list.unshift(current);
  return list.map((q) => ({ value: q, label: `${quarterName(q)}起` }));
};

/** 修改提成规则：只填每档的下限，上一档的上限跟着走，不会有重叠和空档 */
const RuleModal: React.FC<{
  open: boolean;
  rule?: CommissionRule;
  onClose: () => void;
  onDone: () => void;
}> = ({ open, rule, onClose, onDone }) => {
  const { palette } = useAppTheme();
  const { message } = App.useApp();
  const [quarter, setQuarter] = useState<string>();
  const [threshold, setThreshold] = useState<number | null>(null);
  const [fullCut, setFullCut] = useState<number | null>(null);
  const [partCut, setPartCut] = useState<number | null>(null);
  const [tiers, setTiers] = useState<TierRow[]>([]);
  const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!open) return;
    const now = dayjs();
    setQuarter(
      rule?.startQuarter ?? `${now.year()}Q${Math.floor(now.month() / 3) + 1}`,
    );
    setThreshold(rule ? Number(rule.marginThreshold) : null);
    setFullCut(rule ? Number(rule.fullCut) : null);
    setPartCut(rule ? Number(rule.partCut) : null);
    setTiers(
      rule
        ? rule.tiers.map((t, i) => ({ ...t, key: i }))
        : [{ key: 0, salesFrom: 0 }],
    );
    setDirty(false);
  }, [open, rule]);
  const close = useDirtyClose({ open, onClose, dirty, what: '提成规则' });
  const change = (key: number, patch: Partial<TierRow>) => {
    setTiers((old) => old.map((t) => (t.key === key ? { ...t, ...patch } : t)));
    setDirty(true);
  };
  const badTier = tiers.some(
    (t, i) =>
      t.fullRate == null ||
      t.partRate == null ||
      t.salesFrom == null ||
      (i > 0 && Number(t.salesFrom) <= Number(tiers[i - 1].salesFrom ?? 0)),
  );
  const errs = useFieldErrors(
    {
      threshold: threshold == null && '请填写利润点门槛',
      fullCut: fullCut == null && '请填写全职下调比例',
      partCut: partCut == null && '请填写兼职下调比例',
      tiers: badTier && '每一档都要填销售额和比例，销售额从小到大',
    },
    open,
  );
  const save = async () => {
    if (!errs.validate() || !quarter) return;
    setBusy(true);
    try {
      await payrollApi.saveRule({
        startQuarter: quarter,
        marginThreshold: Number(threshold),
        fullCut: Number(fullCut),
        partCut: Number(partCut),
        tiers: tiers.map((t, i) => ({
          salesFrom: Number(t.salesFrom),
          salesTo: tiers[i + 1]?.salesFrom,
          fullRate: Number(t.fullRate),
          partRate: Number(t.partRate),
        })),
      });
      message.success('提成规则已保存');
      onDone();
    } catch (e) {
      message.error(readBizError(e).message);
    } finally {
      setBusy(false);
    }
  };
  const cols = 'minmax(0, 1.6fr) minmax(0, 1fr) minmax(0, 1fr) 32px';
  return (
    <Modal
      open={open}
      width={640}
      maskClosable={false}
      title={rule ? '修改提成规则' : '设置提成规则'}
      okText="保存"
      confirmLoading={busy}
      onOk={save}
      onCancel={close}
    >
      <div style={{ display: 'grid', gap: 16 }}>
        <div style={{ maxWidth: 260 }}>
          <FieldLabel required>生效季度</FieldLabel>
          <Select
            style={{ width: '100%' }}
            value={quarter}
            onChange={(v) => {
              setQuarter(v);
              setDirty(true);
            }}
            options={quarterOptions(rule?.startQuarter)}
            aria-label="生效季度"
          />
        </div>
        <div>
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: cols,
              gap: 12,
              marginBottom: 8,
              fontSize: 13,
              color: palette.sub,
            }}
          >
            <span>季度销售额从（含）CNY</span>
            <span>全职比例</span>
            <span>兼职比例</span>
          </div>
          <div style={{ display: 'grid', gap: 8 }}>
            {tiers.map((t, i) => (
              <div
                key={t.key}
                style={{
                  display: 'grid',
                  gridTemplateColumns: cols,
                  gap: 12,
                  alignItems: 'center',
                }}
              >
                <Money
                  value={t.salesFrom}
                  disabled={i === 0}
                  onChange={(v) => change(t.key, { salesFrom: v ?? undefined })}
                  aria-label={`第 ${i + 1} 档销售额下限`}
                />
                <PercentInput
                  value={t.fullRate}
                  onChange={(v) => change(t.key, { fullRate: v })}
                  aria-label={`第 ${i + 1} 档全职比例`}
                />
                <PercentInput
                  value={t.partRate}
                  onChange={(v) => change(t.key, { partRate: v })}
                  aria-label={`第 ${i + 1} 档兼职比例`}
                />
                {i > 0 && (
                  <IconButton
                    size={32}
                    label={`删除第 ${i + 1} 档`}
                    icon={<Trash2 size={16} />}
                    onClick={() => {
                      setTiers(tiers.filter((x) => x.key !== t.key));
                      setDirty(true);
                    }}
                  />
                )}
              </div>
            ))}
          </div>
          {errs.error('tiers')}
          <Button
            size="small"
            icon={<Plus size={14} />}
            style={{ marginTop: 8 }}
            onClick={() => {
              setTiers([
                ...tiers,
                { key: Math.max(...tiers.map((t) => t.key)) + 1 },
              ]);
              setDirty(true);
            }}
          >
            添加一档
          </Button>
        </div>
        <div style={grid(3)}>
          <div>
            <FieldLabel required>公司利润点低于</FieldLabel>
            <PercentInput
              value={threshold}
              status={errs.status('threshold')}
              onChange={(v) => {
                setThreshold(v);
                setDirty(true);
              }}
              aria-label="公司利润点低于"
            />
            {errs.error('threshold')}
          </div>
          <div>
            <FieldLabel required>全职比例减</FieldLabel>
            <PercentInput
              value={fullCut}
              status={errs.status('fullCut')}
              onChange={(v) => {
                setFullCut(v);
                setDirty(true);
              }}
              aria-label="全职比例减"
            />
            {errs.error('fullCut')}
          </div>
          <div>
            <FieldLabel required>兼职比例减</FieldLabel>
            <PercentInput
              value={partCut}
              status={errs.status('partCut')}
              onChange={(v) => {
                setPartCut(v);
                setDirty(true);
              }}
              aria-label="兼职比例减"
            />
            {errs.error('partCut')}
          </div>
        </div>
        <Callout>
          {rule && quarter === rule.startQuarter
            ? '会替换这个季度起的规则；'
            : ''}
          已确认的工资表不变，草稿点「重新计算」后按新规则
        </Callout>
      </div>
    </Modal>
  );
};

/** 一个版本的档位与下调 */
const RuleView: React.FC<{ rule: CommissionRule }> = ({ rule }) => {
  const { palette } = useAppTheme();
  const rate = (v: number) => <span style={num}>{percent(v)}</span>;
  const columns: TableColumnsType<CommissionTier> = [
    {
      title: '季度销售额 CNY',
      key: 'range',
      render: (_, t) => tierName(t.salesFrom, t.salesTo),
    },
    {
      title: '全职',
      dataIndex: 'fullRate',
      width: 110,
      align: 'right',
      render: rate,
    },
    {
      title: '兼职',
      dataIndex: 'partRate',
      width: 110,
      align: 'right',
      render: rate,
    },
  ];
  const cut = (label: string, v: number) => (
    <div style={{ display: 'flex', justifyContent: 'space-between' }}>
      <span style={{ color: palette.sub }}>{label}</span>
      <b style={{ ...num, color: palette.ink }}>{percent(v)}</b>
    </div>
  );
  return (
    <div
      style={{
        display: 'grid',
        gridTemplateColumns: 'minmax(0, 2fr) minmax(220px, 1fr)',
        gap: 16,
        alignItems: 'start',
      }}
    >
      <Table<CommissionTier>
        rowKey="salesFrom"
        size="middle"
        columns={columns}
        dataSource={[...rule.tiers].reverse()}
        pagination={false}
      />
      <div
        style={{
          padding: 20,
          borderRadius: 8,
          background: palette.inset,
          display: 'grid',
          gap: 12,
        }}
      >
        <b style={{ color: palette.ink }}>
          公司利润点低于 {percent(rule.marginThreshold, 0)} 时
        </b>
        {cut('全职比例减', rule.fullCut)}
        {cut('兼职比例减', rule.partCut)}
        <span style={{ fontSize: 13, color: palette.sub }}>
          利润点取本季度全公司净利率，与经营统计一致。
        </span>
      </div>
    </div>
  );
};

/** 职级与提成（原型 G10） */
export const RulesTab: React.FC<{ canEdit: boolean }> = ({ canEdit }) => {
  const { palette } = useAppTheme();
  const { message } = App.useApp();
  const confirm = useConfirmDanger();
  const [grades, setGrades] = useState<PayGrade[]>();
  const [rules, setRules] = useState<CommissionRule[]>();
  const [line, setLine] = useState<number>();
  const [editingLine, setEditingLine] = useState(false);
  const [error, setError] = useState<string>();
  const [grade, setGrade] = useState<{ value?: PayGrade }>();
  const [editingRule, setEditingRule] = useState(false);
  const [history, setHistory] = useState(false);
  const load = useCallback(async () => {
    setError(undefined);
    try {
      const [g, r, setting] = await Promise.all([
        payrollApi.grades(),
        payrollApi.rules(),
        payrollApi.setting(),
      ]);
      setLine(Number(setting.performanceLine));
      setGrades(g);
      setRules(r);
    } catch (e) {
      setError(readBizError(e).message);
    }
  }, []);
  useEffect(() => {
    load();
  }, [load]);
  useOnReactivate(() => {
    if (!grade && !editingRule && !editingLine) load();
  });
  if (error) return <ErrorHint message={error} onRetry={load} />;
  if (!grades || !rules) return <Skeleton active paragraph={{ rows: 8 }} />;

  const now = dayjs();
  const thisQuarter = `${now.year()}Q${Math.floor(now.month() / 3) + 1}`;
  // 规则按生效季度倒序：正在用的是不晚于本季度的第一条
  const active =
    rules.find((r) => r.startQuarter <= thisQuarter) ?? rules[rules.length - 1];
  const money =
    (strong = false) =>
    (v?: number) => (
      <span style={{ ...num, fontWeight: strong ? 600 : undefined }}>
        {plain(v)}
      </span>
    );
  const allColumns: TableColumnsType<PayGrade> = [
    {
      title: '职级 · 职务',
      key: 'code',
      width: 130,
      fixed: 'left',
      render: (_, g) => (
        <TwoLine
          strong
          main={
            <>
              {g.code} {g.status === 0 && <Pill tone="mute">已停用</Pill>}
            </>
          }
          sub={g.name}
        />
      ),
    },
    {
      title: '基本工资',
      dataIndex: 'baseWage',
      width: 100,
      align: 'right',
      render: money(),
    },
    {
      title: '津贴',
      key: 'allowance',
      width: 100,
      align: 'right',
      render: (_, g) =>
        money()(
          Number(g.manageAllowance) +
            Number(g.overtimeAllowance) +
            Number(g.seniorityAllowance),
        ),
    },
    {
      title: '保密工资',
      dataIndex: 'secrecyWage',
      width: 100,
      align: 'right',
      render: money(),
    },
    {
      title: '固定薪资',
      dataIndex: 'fixedWage',
      width: 100,
      align: 'right',
      render: money(true),
    },
    {
      title: '全勤奖',
      dataIndex: 'fullAttendance',
      width: 100,
      align: 'right',
      render: money(),
    },
    {
      title: '绩效上限',
      dataIndex: 'performanceCap',
      width: 100,
      align: 'right',
      render: money(),
    },
    {
      title: '薪资上限',
      dataIndex: 'maxWage',
      width: 100,
      align: 'right',
      render: money(true),
    },
    {
      title: '月业绩目标',
      dataIndex: 'monthlyTarget',
      width: 110,
      align: 'right',
      render: (v?: number) =>
        v == null ? <span style={{ color: palette.mute }}>—</span> : money()(v),
    },
    {
      title: '操作',
      key: 'op',
      width: rowActionsWidth(2),
      fixed: 'right',
      ...actionsColumnHidden(canEdit),
      render: (_, g) => (
        <RowActions
          inline={[
            {
              key: 'edit',
              label: '修改',
              icon: <Pencil size={18} />,
              onClick: () => setGrade({ value: g }),
            },
          ]}
          more={[
            {
              key: 'delete',
              label: '删除',
              icon: <Trash2 size={16} />,
              danger: true,
              disabledReason: g.used ? '已有岗位在用，可以停用' : undefined,
            },
          ]}
          onMore={() =>
            confirm({
              title: `删除职级 ${g.code}？`,
              onOk: async () => {
                try {
                  await payrollApi.deleteGrade(g.id as number);
                  message.success('已删除');
                  load();
                } catch (e) {
                  message.error(readBizError(e).message);
                }
              },
            })
          }
        />
      ),
    },
  ];
  const columns = allColumns.filter((c) => !c.hidden);
  const hint = (text: string) => (
    <span
      style={{
        marginLeft: 8,
        fontSize: 13,
        fontWeight: 400,
        color: palette.sub,
      }}
    >
      {text}
    </span>
  );
  return (
    <>
      <Card style={{ padding: 16, marginBottom: 16 }}>
        <SectionTitle
          extra={
            canEdit && (
              <Button icon={<Plus size={16} />} onClick={() => setGrade({})}>
                新增职级
              </Button>
            )
          }
        >
          职级标准 CNY{' '}
          {hint('工资标准只影响新建的工资表，业绩目标在草稿重新计算后生效')}
        </SectionTitle>
        <Table<PayGrade>
          rowKey="id"
          size="middle"
          columns={columns}
          dataSource={grades}
          pagination={false}
          scroll={{ x: tableScrollX(columns) }}
          locale={{
            emptyText: listEmpty({
              compact: true,
              empty: { title: '还没有职级，先新增职级再建薪资档案' },
            }),
          }}
        />
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 12,
            marginTop: 12,
            padding: '8px 16px',
            borderRadius: 8,
            background: palette.inset,
          }}
        >
          <b style={{ color: palette.ink, whiteSpace: 'nowrap' }}>
            绩效达标线 {percent(line, 0)}
          </b>
          <span style={{ flex: 1, fontSize: 13, color: palette.sub }}>
            当月业绩达到目标的 {percent(line, 0)}{' '}
            就发满绩效；没有设目标的默认达标
          </span>
          {canEdit && (
            <Button
              size="small"
              icon={<Pencil size={14} />}
              onClick={() => setEditingLine(true)}
            >
              修改
            </Button>
          )}
        </div>
      </Card>
      <Card style={{ padding: 16, marginBottom: 16 }}>
        <SectionTitle
          extra={
            <span style={{ display: 'inline-flex', gap: 8 }}>
              {rules.length > 1 && (
                <Button
                  icon={<History size={16} />}
                  onClick={() => setHistory(true)}
                >
                  全部规则
                </Button>
              )}
              {canEdit && (
                <Button
                  icon={<Pencil size={16} />}
                  onClick={() => setEditingRule(true)}
                >
                  {active ? '修改规则' : '设置规则'}
                </Button>
              )}
            </span>
          }
        >
          季度提成{' '}
          {active &&
            hint(
              `${quarterName(active.startQuarter)}起生效 · 比例只看季度销售额，与职级无关`,
            )}
        </SectionTitle>
        {active ? (
          <RuleView rule={active} />
        ) : (
          <span style={{ color: palette.sub }}>
            还没有提成规则。有人参与提成时，季度末月的工资表要先有规则才能新建。
          </span>
        )}
      </Card>
      <GradeModal
        open={!!grade}
        grade={grade?.value}
        onClose={() => setGrade(undefined)}
        onDone={() => {
          setGrade(undefined);
          load();
        }}
      />
      <LineSettingModal
        open={editingLine}
        value={line}
        onClose={() => setEditingLine(false)}
        onDone={() => {
          setEditingLine(false);
          load();
        }}
      />
      <RuleModal
        open={editingRule}
        rule={active}
        onClose={() => setEditingRule(false)}
        onDone={() => {
          setEditingRule(false);
          load();
        }}
      />
      <Modal
        open={history}
        width={760}
        title="全部提成规则"
        footer={null}
        onCancel={() => setHistory(false)}
      >
        <div style={{ display: 'grid', gap: 24 }}>
          {rules.map((r) => (
            <div key={r.id}>
              <SectionTitle>
                {quarterName(r.startQuarter)}起{' '}
                {r.updateTime && (
                  <span
                    style={{
                      fontSize: 12,
                      fontWeight: 400,
                      color: palette.mute,
                    }}
                  >
                    <UserName value={r.updateBy} /> ·{' '}
                    {formatDateTime(r.updateTime).slice(0, 16)}
                  </span>
                )}
              </SectionTitle>
              <RuleView rule={r} />
            </div>
          ))}
        </div>
      </Modal>
    </>
  );
};
