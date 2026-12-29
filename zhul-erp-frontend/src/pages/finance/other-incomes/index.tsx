import { Link, useAccess } from '@umijs/max';
import type { TableColumnsType } from 'antd';
import {
  App,
  Button,
  Checkbox,
  DatePicker,
  Input,
  InputNumber,
  Modal,
  Select,
  Space,
  Table,
} from 'antd';
import dayjs, { type Dayjs } from 'dayjs';
import { Plus } from 'lucide-react';
import React, { useCallback, useEffect, useState } from 'react';
import { useColumnSettings } from '@/components/ColumnSettings';
import { listEmpty } from '@/components/EmptyState';
import { useFieldErrors } from '@/components/FieldErrors';
import FieldLabel from '@/components/FieldLabel';
import { KeywordInput } from '@/components/FilterInputs';
import {
  FilterCard,
  FilterField,
  MainCard,
  PageHeader,
} from '@/components/ListLayout';
import { useOnReactivate } from '@/components/PageTabs/hooks';
import { dateColumn } from '@/components/TableColumns';
import { Pill } from '@/pages/inquiry/shared/components';
import { auditColumns } from '@/pages/purchase/components';
import { readBizError } from '@/pages/sales/service';
import { AttachmentWall, DOC_PATHS } from '@/pages/warehouse/components';
import type { Attachment } from '@/pages/warehouse/service';
import { useAppTheme } from '@/theme/AppTheme';
import {
  PUBLIC_UNIT,
  UnitPill,
  UnitSelect,
  unitFilterOptions,
  unitOrPublic,
  useBusinessUnits,
} from '@/utils/businessUnit';
import { recentRange } from '@/utils/dateRange';
import { useDictTexts } from '@/utils/dict';
import { formatMoney } from '@/utils/format';
import { useLatestRequest } from '@/utils/liveRequests';
import { PAGER_STYLE, usePageSize } from '@/utils/pageSize';
import { tableScrollX } from '@/utils/tableScroll';
import { ACCEPT_PROOF, ProofLinks } from '../payables/components';
import { DICT_INCOME_CATEGORY, incomeApi, type OtherIncome } from './service';

const num: React.CSSProperties = { fontVariantNumeric: 'tabular-nums' };

/** 日期范围：默认最近 3 个月（清空看全部）；经营统计跳转时用 URL 带的日期 */
const rangeFromUrl = (): [Dayjs, Dayjs] | null => {
  const p = new URLSearchParams(window.location.search);
  const from = p.get('dateFrom');
  const to = p.get('dateTo');
  return from && to ? [dayjs(from), dayjs(to)] : recentRange();
};

/** 登记与修改其他收入；生效后日期与金额不能改（change finance-expense-docs），凭证在详情页维护 */
export const IncomeModal: React.FC<{
  open: boolean;
  editing?: OtherIncome;
  onClose: () => void;
  onDone: () => void;
}> = ({ open, editing, onClose, onDone }) => {
  const { message } = App.useApp();
  const { palette } = useAppTheme();
  const categories = useDictTexts(DICT_INCOME_CATEGORY);
  const [date, setDate] = useState<Dayjs>(dayjs());
  const [category, setCategory] = useState<string>();
  const [amount, setAmount] = useState<number | null>(null);
  const [remark, setRemark] = useState('');
  const [files, setFiles] = useState<Attachment[]>([]);
  const [saving, setSaving] = useState(false);
  const [bu] = useBusinessUnits();
  const [unit, setUnit] = useState<number>(PUBLIC_UNIT);
  useEffect(() => {
    if (!open) return;
    setDate(editing ? dayjs(editing.incomeDate) : dayjs());
    setCategory(editing?.category);
    setAmount(editing?.amount ?? null);
    setRemark(editing?.remark ?? '');
    setFiles((editing?.attachments ?? []) as unknown as Attachment[]);
    setUnit(
      editing
        ? (editing.businessUnitId ?? PUBLIC_UNIT)
        : (bu.myUnitId ?? PUBLIC_UNIT),
    );
  }, [open, editing, bu.myUnitId]);
  const errs = useFieldErrors(
    {
      category: !category && '请选择类别',
      amount: !amount && '请填写金额',
      // 修改时说明在详情卡片里改，弹窗不显示这个字段，也不在这里校验（否则原说明为空时点保存没有反应）
      remark: !editing && !remark.trim() && '请填写说明',
    },
    open,
  );
  const submit = async () => {
    if (!errs.validate() || !category || !amount) return;
    const body = {
      incomeDate: date.format('YYYY-MM-DD'),
      category,
      amount,
      remark: remark.trim(),
      attachmentIds: files.map((f) => f.id),
      businessUnitId: unitOrPublic(unit),
    };
    setSaving(true);
    try {
      if (editing) await incomeApi.update(editing.id, body);
      else await incomeApi.create(body);
      message.success('已保存');
      onDone();
      onClose();
    } catch (e) {
      message.error(readBizError(e).message);
    } finally {
      setSaving(false);
    }
  };
  const label = (t: string, req = true) => (
    <FieldLabel required={req}>{t}</FieldLabel>
  );
  return (
    <Modal
      open={open}
      title={editing ? `修改 ${editing.incomeNo}` : '登记其他收入'}
      okText="保存"
      cancelText="取消"
      confirmLoading={saving}
      onOk={submit}
      onCancel={onClose}
      destroyOnHidden
    >
      <Space orientation="vertical" size={14} style={{ width: '100%' }}>
        <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
          <div style={{ flex: '1 1 150px' }}>
            {label('日期')}
            <DatePicker
              value={date}
              disabled={!!editing}
              aria-label="日期"
              allowClear={false}
              disabledDate={(d) => d.isAfter(dayjs(), 'day')}
              onChange={(d) => d && setDate(d)}
              style={{ width: '100%' }}
            />
          </div>
          <div style={{ flex: '1 1 150px' }}>
            {label('类别')}
            <Select
              status={errs.status('category')}
              value={category}
              onChange={setCategory}
              style={{ width: '100%' }}
              options={categories
                .filter((c) => c.code !== 'FX_GAIN')
                .map((c) => ({
                  value: c.code,
                  label: c.name,
                }))}
            />
            {errs.error('category')}
          </div>
          <div style={{ flex: '1 1 150px' }}>
            {label('金额')}
            <InputNumber<number>
              status={errs.status('amount')}
              min={0.01}
              precision={2}
              prefix="CNY"
              disabled={!!editing}
              value={amount}
              onChange={setAmount}
              style={{ width: '100%' }}
              aria-label="金额"
            />
            {errs.error('amount')}
          </div>
        </div>
        {bu.enabled && (
          <div>
            {label('所属事业部')}
            <UnitSelect
              info={bu}
              allowPublic
              value={unit}
              onChange={setUnit}
              style={{ width: '100%' }}
            />
          </div>
        )}
        {/* 修改时说明只在详情页「说明与附件」卡里改，一个字段一个入口（UI-139 第 7 批） */}
        {!editing && (
          <div>
            {label('说明')}
            <Input
              status={errs.status('remark')}
              maxLength={500}
              placeholder="如 信保 9 月返点"
              value={remark}
              onChange={(e) => setRemark(e.target.value)}
            />
            {errs.error('remark')}
          </div>
        )}
        {editing ? (
          <div style={{ fontSize: 12, color: palette.mute }}>
            日期与金额不能修改，录错请作废后重新登记
          </div>
        ) : (
          <div>
            {label('凭证', false)}
            <AttachmentWall
              ownerType="OTHER_INCOME"
              value={files}
              onChange={setFiles}
              max={10}
              accept={ACCEPT_PROOF}
            />
          </div>
        )}
      </Space>
    </Modal>
  );
};

/** 帮助文字：help-texts.md「其他收入」 */
export const HELP = {
  page: '不属于订单的收入（平台返点、利息、政府补贴等），按日期所在月份计入经营统计',
  total: '按当前筛选条件统计，折人民币',
} as const;

/** 财务管理 → 其他收入：平台返点、利息、补贴等，按月计入经营统计 */
const OtherIncomePage: React.FC = () => {
  const { palette } = useAppTheme();
  const access = useAccess() as Record<string, boolean>;
  const canEdit = !!access['finance:income:edit'];
  const categories = useDictTexts(DICT_INCOME_CATEGORY);
  const [bu] = useBusinessUnits();
  const [unitFilter, setUnitFilter] = useState<number | undefined>(() => {
    const v = new URLSearchParams(window.location.search).get('businessUnitId');
    return v == null ? undefined : Number(v);
  });
  const [category, setCategory] = useState<string>();
  const [keyword, setKeyword] = useState('');
  const [range, setRange] = useState<[Dayjs, Dayjs] | null>(rangeFromUrl);
  const [showVoid, setShowVoid] = useState(false);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = usePageSize(20);
  const [rows, setRows] = useState<OtherIncome[]>([]);
  const [total, setTotal] = useState(0);
  /** 合计：还没取到、取失败时为 undefined，页头显示「—」，不先显示 0（UI-139 harden） */
  const [sum, setSum] = useState<number>();
  const [loading, setLoading] = useState(true);
  /** 列表取失败的原因：表格里显示原因加重试，不只弹提示后显示「没有…」（UI-139 C6） */
  const [error, setError] = useState<string>();
  const [modal, setModal] = useState<{ editing?: OtherIncome }>();
  /** 搜索区里还没点「查询」的条件 */
  const [draft, setDraft] = useState(() => ({
    unit: unitFilter,
    category: undefined as string | undefined,
    keyword: '',
    range: rangeFromUrl(),
    showVoid: false,
  }));
  const apply = () => {
    setUnitFilter(draft.unit);
    setCategory(draft.category);
    setKeyword(draft.keyword.trim());
    setRange(draft.range);
    setShowVoid(draft.showVoid);
    setPage(1);
  };

  const latest = useLatestRequest();
  const load = useCallback(async () => {
    const current = latest();
    setLoading(true);
    setError(undefined);
    const q = {
      businessUnitId: unitFilter,
      category,
      keyword: keyword || undefined,
      dateFrom: range?.[0].format('YYYY-MM-DD'),
      dateTo: range?.[1].format('YYYY-MM-DD'),
      showVoid: showVoid || undefined,
    };
    try {
      const [res, t] = await Promise.all([
        incomeApi.page({ ...q, page, pageSize }),
        incomeApi.total(q),
      ]);
      if (!current()) return;
      setRows(res.records);
      setTotal(res.total);
      setSum(t);
    } catch (e) {
      if (!current()) return;
      setRows([]);
      // 总数也清掉，分页不按上次的总数显示页码
      setTotal(0);
      // 合计按当前条件算：取失败时不留上一次条件的数（UI-139 harden）
      setSum(undefined);
      setError(readBizError(e).message);
    } finally {
      if (current()) setLoading(false);
    }
  }, [unitFilter, category, keyword, range, showVoid, page, pageSize, latest]);

  useEffect(() => {
    load();
  }, [load]);

  // 从其他页面返回时重新取数（audit UI-055）

  useOnReactivate(load);

  const columns: TableColumnsType<OtherIncome> = [
    {
      title: '收入单号',
      dataIndex: 'incomeNo',
      width: 150,
      fixed: 'left',
      render: (v: string, r) => (
        <Link
          to={DOC_PATHS.otherIncome(r.id)}
          style={{
            textDecoration: r.status === 2 ? 'line-through' : undefined,
          }}
        >
          {v}
        </Link>
      ),
    },
    dateColumn({ title: '日期', dataIndex: 'incomeDate' }),
    ...(bu.enabled
      ? [
          {
            title: '所属事业部',
            key: 'unit',
            width: 180,
            render: (_: unknown, r: OtherIncome) => (
              <UnitPill info={bu} id={r.businessUnitId} />
            ),
          },
        ]
      : []),
    { title: '类别', dataIndex: 'categoryName', width: 110 },
    {
      title: '金额（CNY）',
      dataIndex: 'amount',
      width: 130,
      align: 'right',
      render: (v: number) => <b style={num}>{formatMoney(v)}</b>,
    },
    { title: '说明', dataIndex: 'remark', width: 240, ellipsis: true },
    {
      title: '凭证',
      key: 'files',
      width: 90,
      render: (_, r) => <ProofLinks files={r.attachments} />,
    },
    {
      title: '状态',
      dataIndex: 'status',
      width: 120,
      render: (v: number, r) =>
        v === 2 ? (
          <div>
            <Pill tone="mute">已作废</Pill>
            <div style={{ fontSize: 12, color: palette.mute }}>
              {r.voidReason}
            </div>
          </div>
        ) : (
          <Pill tone="green">有效</Pill>
        ),
    },
    ...auditColumns<OtherIncome>(),
    // 操作列只有「查看」，和可点的单号重复，去掉（用户决定 4，UI-139 C9）
  ];
  const columnsSet = useColumnSettings('finance-other-incomes', columns, {
    hidden: bu.enabled ? ['所属事业部'] : [],
  });

  return (
    <div>
      <PageHeader
        help={HELP.page}
        extra={
          canEdit && (
            <Button
              type="primary"
              icon={<Plus size="1em" />}
              onClick={() => setModal({})}
            >
              登记其他收入
            </Button>
          )
        }
        summary={[
          {
            key: 'total',
            label: '合计',
            help: HELP.total,
            value: sum,
            currency: 'CNY',
          },
        ]}
      />
      <FilterCard
        instant
        onSearch={apply}
        onReset={() => {
          const d = {
            unit: undefined,
            category: undefined,
            keyword: '',
            range: recentRange(),
            showVoid: false,
          };
          setDraft(d);
          setUnitFilter(undefined);
          setCategory(undefined);
          setKeyword('');
          setRange(d.range);
          setShowVoid(false);
          setPage(1);
        }}
        moreCount={
          [bu.enabled ? unitFilter : undefined, showVoid || undefined].filter(
            (v) => v != null,
          ).length
        }
        more={
          <>
            {bu.enabled && (
              <FilterField label="所属事业部">
                <Select
                  allowClear
                  placeholder="全部"
                  aria-label="所属事业部"
                  value={draft.unit}
                  onChange={(v) => setDraft({ ...draft, unit: v })}
                  options={unitFilterOptions(bu)}
                />
              </FilterField>
            )}
            <FilterField label="已作废">
              <Checkbox
                checked={draft.showVoid}
                onChange={(e) =>
                  setDraft({ ...draft, showVoid: e.target.checked })
                }
              >
                一并显示
              </Checkbox>
            </FilterField>
          </>
        }
      >
        {/* 提示已列全可搜范围（OtherIncomeService：收入单号、说明），不加帮助图标 */}
        <FilterField label="关键词" span={2}>
          <KeywordInput
            placeholder="收入单号、说明"
            value={draft.keyword}
            onChange={(e) => setDraft({ ...draft, keyword: e.target.value })}
            onPressEnter={apply}
          />
        </FilterField>
        <FilterField label="收入日期" span={2}>
          <DatePicker.RangePicker
            style={{ width: '100%' }}
            aria-label="收入日期"
            value={draft.range}
            onChange={(v) =>
              setDraft({
                ...draft,
                range: v?.[0] && v[1] ? [v[0], v[1]] : null,
              })
            }
          />
        </FilterField>
        <FilterField label="类别">
          <Select
            allowClear
            placeholder="全部"
            aria-label="类别"
            value={draft.category}
            onChange={(v) => setDraft({ ...draft, category: v })}
            options={categories.map((c) => ({ value: c.code, label: c.name }))}
          />
        </FilterField>
      </FilterCard>
      <MainCard
        settings={columnsSet.settings}
        count={error ? undefined : total}
        unit="张"
        loading={loading}
      >
        <Table<OtherIncome>
          rowKey="id"
          loading={loading}
          columns={columnsSet.columns}
          dataSource={rows}
          locale={{
            emptyText: listEmpty({
              loading,
              error,
              onRetry: load,
              filtered: true,
              noun: '其他收入',
            }),
          }}
          scroll={{ x: tableScrollX(columnsSet.columns) }}
          pagination={{
            ...PAGER_STYLE,
            current: page,
            pageSize,
            total,
            onChange: (p, s) => {
              setPage(p);
              setPageSize(s);
            },
          }}
        />
      </MainCard>
      <IncomeModal
        open={!!modal}
        editing={modal?.editing}
        onClose={() => setModal(undefined)}
        onDone={load}
      />
    </div>
  );
};

export default OtherIncomePage;
