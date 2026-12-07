import { useSearchParams } from '@umijs/max';
import type { TableColumnsType } from 'antd';
import {
  App,
  Button,
  Checkbox,
  Form,
  Input,
  Modal,
  Radio,
  Select,
  Table,
} from 'antd';
import { Pencil, Plus, Search } from 'lucide-react';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useColumnSettings } from '@/components/ColumnSettings';
import { useDirtyClose } from '@/components/ConfirmDanger';
import { tableEmpty } from '@/components/EmptyState';
import {
  FilterCard,
  FilterField,
  MainCard,
  PageHeader,
  QuickFilters,
} from '@/components/ListLayout';
import { RowActions, rowActionsWidth } from '@/components/RowActions';
import { Pill } from '@/pages/customer/components';
import { labelOf } from '@/pages/customer/constants';
import { useProfileDicts } from '@/pages/customer/profile/ProfileModules';
import {
  type CountryProfile,
  countryProfileApi,
  FX_OPTIONS,
} from '@/pages/customer/profile/service';
import { readBizError } from '@/pages/customer/service';
import { ErrorHint } from '@/pages/product/components/EmptyHint';
import { useCountries } from '@/pages/product/components/useCountries';
import { auditColumns } from '@/pages/purchase/components';
import { useAppTheme } from '@/theme/AppTheme';
import { usePagination } from '@/utils/pageSize';
import { tableScrollX } from '@/utils/tableScroll';

type Filter = 'all' | 'unmaintained' | 'strict';
type FormState = Omit<CountryProfile, 'id' | 'customerCount'>;

const FX_TONE: Record<number, 'green' | 'violet' | 'orange'> = {
  1: 'green',
  2: 'violet',
  3: 'orange',
};

/** 编辑国家资料（原型 C7b） */
const EditModal: React.FC<{
  editing?: CountryProfile | 'new';
  maintained: Set<string>;
  onClose: () => void;
  onDone: () => void;
}> = ({ editing, maintained, onClose, onDone }) => {
  const { message } = App.useApp();
  const { palette } = useAppTheme();
  const { options: countryOptions, zhOf } = useCountries();
  const d = useProfileDicts();
  const [form] = Form.useForm<FormState>();
  const [saving, setSaving] = useState(false);
  const isNew = editing === 'new';
  const row = isNew ? undefined : editing;

  useEffect(() => {
    if (!editing) return;
    form.resetFields();
    form.setFieldsValue({
      country: row?.country,
      voltages: row?.voltages ?? [],
      certifications: row?.certifications ?? [],
      plug: row?.plug ?? '',
      fxControl: row?.fxControl || undefined,
      fxNote: row?.fxNote ?? '',
      holidays: row?.holidays ?? '',
      tariffNote: row?.tariffNote ?? '',
    } as FormState);
  }, [editing, row, form]);

  // 按 Esc、点 ×、「取消」时有已填内容先确认（UI-139 第 6 批 N3）
  const requestClose = useDirtyClose({
    open: !!editing,
    onClose,
    form,
    what: '国家资料',
  });

  const submit = async () => {
    const v = await form.validateFields();
    setSaving(true);
    try {
      await countryProfileApi.save({
        ...v,
        country: row?.country ?? v.country,
        plug: v.plug ?? '',
        fxControl: v.fxControl ?? 0,
        fxNote: v.fxNote ?? '',
        holidays: v.holidays ?? '',
        tariffNote: v.tariffNote ?? '',
        voltages: v.voltages ?? [],
        certifications: v.certifications ?? [],
      });
      message.success('国家资料已保存');
      onDone();
    } catch (e) {
      message.error(readBizError(e).message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open={!!editing}
      title={
        <div>
          {row ? `编辑国家资料 · ${zhOf(row.country)}` : '新增国家资料'}
          {row && (
            <div style={{ fontSize: 12, fontWeight: 400, color: palette.mute }}>
              {row.customerCount ?? 0} 个客户在用这份资料
            </div>
          )}
        </div>
      }
      onCancel={requestClose}
      onOk={submit}
      okText="保存"
      cancelText="取消"
      confirmLoading={saving}
      destroyOnHidden
      width={720}
    >
      <Form form={form} layout="vertical" style={{ marginTop: 12 }}>
        {isNew && (
          <Form.Item
            name="country"
            label="国家"
            rules={[{ required: true, message: '请选择国家' }]}
          >
            <Select
              showSearch={{ optionFilterProp: 'label' }}
              placeholder="请选择国家"
              options={countryOptions.filter((o) => !maintained.has(o.value))}
            />
          </Form.Item>
        )}
        <Form.Item name="voltages" label="工业电压与频率" extra="可多选">
          <Checkbox.Group options={d.voltage.options} />
        </Form.Item>
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))',
            columnGap: 16,
          }}
        >
          <Form.Item name="plug" label="插头类型" rules={[{ max: 50 }]}>
            <Input placeholder="例如 D / G 型" />
          </Form.Item>
          <Form.Item
            name="fxControl"
            label="外汇与支付管制"
            extra="选「严格」时，这个国家的客户详情顶部会提示"
          >
            <Radio.Group optionType="button" options={FX_OPTIONS} />
          </Form.Item>
        </div>
        <Form.Item name="fxNote" label="管制说明" rules={[{ max: 300 }]}>
          <Input.TextArea
            rows={2}
            placeholder="例如：美元购汇排队，客户常要求分批付款"
          />
        </Form.Item>
        <Form.Item name="holidays" label="重大节假日" rules={[{ max: 300 }]}>
          <Input.TextArea rows={2} placeholder="例如：12 月 25 日圣诞" />
        </Form.Item>
        <Form.Item
          name="tariffNote"
          label="进口关税备注"
          rules={[{ max: 300 }]}
        >
          <Input.TextArea
            rows={2}
            placeholder="例如：PLC 类（HS 8537）关税约 5%"
          />
        </Form.Item>
        <Form.Item
          name="certifications"
          label="常见认证要求"
          style={{ marginBottom: 0 }}
        >
          <Checkbox.Group options={d.cert.options} />
        </Form.Item>
      </Form>
    </Modal>
  );
};

/** 业务设置 → 国家资料（spec master-data/country-profile）：未维护的国家按客户数排在前面 */
const CountryProfilesPage: React.FC = () => {
  const { palette } = useAppTheme();
  const pager = usePagination(20, 'country-profiles');
  const { zhOf } = useCountries();
  const d = useProfileDicts();
  const [search, setSearch] = useSearchParams();
  const [keyword, setKeyword] = useState('');
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<Filter>('all');
  const [rows, setRows] = useState<CountryProfile[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string>();
  const [editing, setEditing] = useState<CountryProfile | 'new'>();

  const load = useCallback(async () => {
    setLoading(true);
    setError(undefined);
    try {
      setRows(await countryProfileApi.list(query || undefined));
    } catch (e) {
      setError(readBizError(e).message);
    } finally {
      setLoading(false);
    }
  }, [query]);

  useEffect(() => {
    load();
  }, [load]);

  // 从客户详情「去维护」跳过来时直接打开这个国家
  const target = search.get('country');
  useEffect(() => {
    if (!target || loading) return;
    const row = rows.find((r) => r.country === target);
    setEditing(row ?? ({ country: target } as CountryProfile));
    setSearch({}, { replace: true });
  }, [target, loading, rows, setSearch]);

  const unmaintained = rows.filter((r) => !r.id);
  const strict = rows.filter((r) => r.fxControl === 3);
  const shown =
    filter === 'unmaintained'
      ? unmaintained
      : filter === 'strict'
        ? strict
        : rows;
  const maintained = useMemo(
    () => new Set(rows.filter((r) => r.id).map((r) => r.country)),
    [rows],
  );
  const dash = <span style={{ color: palette.faint }}>—</span>;

  const columns: TableColumnsType<CountryProfile> = [
    {
      fixed: 'left',
      title: '国家',
      dataIndex: 'country',
      width: 180,
      render: (v: string) => (
        <span style={{ fontWeight: 600, color: palette.ink }}>
          {zhOf(v)}
          {zhOf(v) !== v && (
            <span
              style={{
                marginLeft: 6,
                fontSize: 12,
                color: palette.mute,
                fontWeight: 400,
              }}
            >
              {v}
            </span>
          )}
        </span>
      ),
    },
    {
      title: '客户数',
      dataIndex: 'customerCount',
      width: 80,
      align: 'right',
      render: (v?: number) => <span className="num">{v ?? 0}</span>,
    },
    {
      title: '工业电压',
      dataIndex: 'voltages',
      width: 180,
      render: (v: number[], r) =>
        r.id ? (
          v.map((x) => d.voltage.labelOf(x)).join(' · ') || dash
        ) : (
          <Pill tone="orange">未维护</Pill>
        ),
    },
    {
      title: '插头',
      dataIndex: 'plug',
      width: 100,
      render: (v?: string) => v || dash,
    },
    {
      title: '外汇管制',
      dataIndex: 'fxControl',
      width: 100,
      render: (v: number) =>
        v ? <Pill tone={FX_TONE[v]}>{labelOf(FX_OPTIONS, v)}</Pill> : dash,
    },
    {
      title: '重大节假日',
      width: 240,
      dataIndex: 'holidays',
      ellipsis: true,
      render: (v?: string) => v || dash,
    },
    ...auditColumns<CountryProfile>().map((c) => ({
      ...c,
      render: (v: string | undefined, r: CountryProfile, i: number) =>
        r.id ? (c.render ? c.render(v, r, i) : v) : dash,
    })),
    {
      title: '操作',
      key: 'actions',
      // 本页的主要任务是给未维护的国家补资料：未维护的行用带文字的「去维护」，已维护的行用铅笔「编辑」（UI-139 C9）
      width: rowActionsWidth(0, '去维护'),
      fixed: 'right',
      render: (_, r) => (
        <RowActions
          primary={
            !r.id && {
              key: 'edit',
              label: '去维护',
              onClick: () => setEditing(r),
            }
          }
          inline={
            r.id
              ? [
                  {
                    key: 'edit',
                    label: '编辑',
                    icon: <Pencil size={18} />,
                    onClick: () => setEditing(r),
                  },
                ]
              : []
          }
        />
      ),
    },
  ];
  const columnsSet = useColumnSettings('system-country-profiles', columns);

  return (
    <div>
      <PageHeader
        help="按国家维护一次，所有这个国家的客户都能看到。先补客户多的国家"
        extra={
          <Button
            type="primary"
            icon={<Plus size="1em" />}
            onClick={() => setEditing('new')}
          >
            新增国家
          </Button>
        }
      />
      <FilterCard
        instant
        onSearch={() => setQuery(keyword.trim())}
        onReset={() => {
          setKeyword('');
          setQuery('');
          setFilter('all');
        }}
      >
        <FilterField label="国家" span={2}>
          <Input
            allowClear
            prefix={<Search size={16} />}
            placeholder="国家名称"
            aria-label="国家"
            value={keyword}
            onChange={(e) => setKeyword(e.target.value)}
            onPressEnter={() => setQuery(keyword.trim())}
          />
        </FilterField>
      </FilterCard>
      <MainCard
        settings={columnsSet.settings}
        // 结果数交给 MainCard（第一次加载中不显示，UI-139 C15）
        count={shown.length}
        unit="个国家"
        loading={loading}
        quick={
          // 未维护、外汇管制严格是条件，改为快捷筛选（互斥，再点取消）
          <QuickFilters
            options={[
              {
                value: 'unmaintained',
                label: '未维护',
                count: unmaintained.length,
              },
              { value: 'strict', label: '外汇管制严格', count: strict.length },
            ]}
            value={filter === 'all' ? [] : [filter]}
            onChange={(v) =>
              setFilter(
                (v.find((x) => x !== filter) as Filter | undefined) ?? 'all',
              )
            }
          />
        }
      >
        {error ? (
          <ErrorHint message={error} onRetry={load} />
        ) : (
          <Table<CountryProfile>
            rowKey="country"
            columns={columnsSet.columns}
            dataSource={shown}
            loading={loading}
            scroll={{ x: tableScrollX(columnsSet.columns) }}
            pagination={pager}
            locale={{
              emptyText: tableEmpty(
                filter === 'all'
                  ? '还没有客户，也没有维护过国家资料'
                  : '没有符合条件的国家',
                loading,
              ),
            }}
          />
        )}
      </MainCard>
      <EditModal
        editing={editing}
        maintained={maintained}
        onClose={() => setEditing(undefined)}
        onDone={() => {
          setEditing(undefined);
          load();
        }}
      />
    </div>
  );
};

export default CountryProfilesPage;
