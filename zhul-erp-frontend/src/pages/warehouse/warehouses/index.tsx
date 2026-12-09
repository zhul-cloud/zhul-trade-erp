import { history, Link, useAccess } from '@umijs/max';
import type { TableColumnsType } from 'antd';
import { App, Form, Input, Modal, Select, Skeleton, Table } from 'antd';
import { Box, House, PackageSearch, Pencil, Search } from 'lucide-react';
import React, { useCallback, useEffect, useState } from 'react';
import { useColumnSettings } from '@/components/ColumnSettings';
import { tableEmpty } from '@/components/EmptyState';
import { useFieldErrors } from '@/components/FieldErrors';
import { StatusSelect } from '@/components/FilterInputs';
import { FilterField, MainCard, PageHeader } from '@/components/ListLayout';
import { useOnReactivate } from '@/components/PageTabs/hooks';
import { RowActions, rowActionsWidth } from '@/components/RowActions';
import { Card, Pill } from '@/pages/inquiry/shared/components';
import { ErrorHint } from '@/pages/product/components/EmptyHint';
import { auditColumns } from '@/pages/purchase/components';
import { useAppTheme } from '@/theme/AppTheme';
import { MONO_FONT } from '@/theme/fonts';
import { choiceCard } from '@/theme/selection';
import { PAGER_STYLE, usePageSize } from '@/utils/pageSize';
import { tableScrollX } from '@/utils/tableScroll';
import { FilterCard, warehouseTypeTone } from '../inventoryParts';
import { type InvWarehouse, WH_OWN, warehouseApi } from '../inventoryService';
import { readBizError } from '../service';

const MODES = [
  {
    value: 'dropship',
    label: '无货源',
    icon: <Box size="1em" />,
    hint: '货都是为订单采购的。交货代时库存不够，自动补一笔「系统外入库」，不拦业务。',
  },
  {
    value: 'stock',
    label: '库存模式',
    icon: <House size="1em" />,
    hint: '有备货。交货代时库存不够，提示库存不足，不能交货代。',
  },
];

interface Filters {
  keyword?: string;
  type?: number;
  status?: number;
}

/** 库存模式：两张单选卡片；切换要二次确认 */
const ModeCard: React.FC<{ editable: boolean }> = ({ editable }) => {
  const { message, modal } = App.useApp();
  const { palette } = useAppTheme();
  const [mode, setMode] = useState<string>();
  useEffect(() => {
    warehouseApi
      .mode()
      .then((r) => setMode(r.mode))
      .catch((e) => message.error(readBizError(e).message));
  }, [message]);

  const change = (next: (typeof MODES)[number]) => {
    if (!editable || next.value === mode) return;
    modal.confirm({
      title: `改为「${next.label}」？`,
      content: next.hint,
      okText: '修改',
      onOk: async () => {
        try {
          const r = await warehouseApi.setMode(next.value);
          setMode(r.mode);
          message.success(`库存模式已改为「${next.label}」`);
        } catch (e) {
          message.error(readBizError(e).message);
          throw e;
        }
      },
    });
  };

  return (
    <Card style={{ padding: 20, marginBottom: 16 }}>
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'minmax(160px, 0.6fr) 1fr 1fr',
          gap: 16,
          alignItems: 'stretch',
        }}
      >
        <div>
          <b style={{ color: palette.ink }}>库存模式</b>
          <div style={{ fontSize: 12, color: palette.mute, marginTop: 2 }}>
            决定交货代时库存不够怎么办
          </div>
        </div>
        {!mode ? (
          <Skeleton.Button active block style={{ height: 56 }} />
        ) : (
          MODES.map((m) => {
            const on = m.value === mode;
            return (
              <button
                key={m.value}
                type="button"
                aria-pressed={on}
                disabled={!editable && !on}
                onClick={() => change(m)}
                style={{
                  textAlign: 'left',
                  padding: '12px 16px',
                  borderRadius: 12,
                  ...choiceCard(palette, on, { bg: palette.inset }),
                  cursor: editable && !on ? 'pointer' : 'default',
                  opacity: !editable && !on ? 0.6 : 1,
                }}
              >
                <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                  <span
                    style={{
                      width: 14,
                      height: 14,
                      borderRadius: 7,
                      border: `2px solid ${on ? palette.link : palette.control}`,
                      boxShadow: on
                        ? `inset 0 0 0 2px ${palette.card}`
                        : undefined,
                      background: on ? palette.link : 'transparent',
                    }}
                  />
                  <span style={{ color: on ? palette.link : palette.sub }}>
                    {m.icon}
                  </span>
                  <b style={{ color: palette.ink }}>{m.label}</b>
                </div>
                <div
                  style={{
                    fontSize: 12,
                    color: palette.mute,
                    marginTop: 4,
                    paddingLeft: 22,
                  }}
                >
                  {m.hint}
                </div>
              </button>
            );
          })
        )}
      </div>
    </Card>
  );
};

/** 仓库管理 → 仓库档案（spec warehouse/inventory「仓库档案」，原型 I4）：库存模式；公司仓库可改名，货代仓跟着货代 */
const WarehousesPage: React.FC = () => {
  const { message } = App.useApp();
  const { palette } = useAppTheme();
  const access = useAccess() as Record<string, boolean>;
  const editable = !!access['inventory:warehouse:edit'];
  const [form] = Form.useForm();
  const initial = (): Filters => ({ status: 1 });
  const [filters, setFilters] = useState<Filters>(initial);
  const [list, setList] = useState<InvWarehouse[]>();
  const [error, setError] = useState<string>();
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = usePageSize(20);
  const [renaming, setRenaming] = useState<InvWarehouse>();
  const [name, setName] = useState('');
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    setError(undefined);
    try {
      setList(await warehouseApi.list());
    } catch (e) {
      setError(readBizError(e).message);
    }
  }, []);
  useEffect(() => {
    load();
  }, [load]);
  // 从其他页面返回时重新取数（audit UI-055）
  useOnReactivate(load);

  const kw = filters.keyword?.trim().toLowerCase();
  /** 除状态外的条件都满足的仓库：状态下拉的数量按它数（一次取全的短列表，前端数即可，UI-139 第 7 批） */
  const matched = (list ?? []).filter(
    (w) =>
      (!kw ||
        w.name.toLowerCase().includes(kw) ||
        w.code.toLowerCase().includes(kw)) &&
      (filters.type == null || w.type === filters.type),
  );
  const rows = matched.filter(
    (w) => filters.status == null || w.status === filters.status,
  );
  const countOf = (status: number) =>
    matched.filter((w) => w.status === status).length;

  const columns: TableColumnsType<InvWarehouse> = [
    {
      title: '编码',
      dataIndex: 'code',
      width: 100,
      fixed: 'left',
      render: (v: string) => <span style={{ fontFamily: MONO_FONT }}>{v}</span>,
    },
    {
      title: '仓库名称',
      dataIndex: 'name',
      width: 200,
      render: (v: string) => <b style={{ color: palette.ink }}>{v}</b>,
    },
    {
      title: '类型',
      dataIndex: 'type',
      width: 90,
      render: (_: number, r) => (
        <Pill tone={warehouseTypeTone(r.type)}>{r.typeName}</Pill>
      ),
    },
    {
      title: '关联货代',
      dataIndex: 'forwarderId',
      width: 180,
      render: (v: number | undefined, r) =>
        v ? (
          <Link
            to={`/logistics/forwarders?keyword=${encodeURIComponent(r.name)}`}
          >
            {r.name}
          </Link>
        ) : (
          <span style={{ color: palette.mute }}>—</span>
        ),
    },
    {
      title: '在库件数',
      align: 'right' as const,
      dataIndex: 'onHand',
      width: 90,
      render: (v: number) => <b>{v}</b>,
    },
    {
      title: '状态',
      dataIndex: 'status',
      width: 80,
      render: (v: number, r) => (
        <Pill tone={v === 1 ? 'green' : 'mute'}>{r.statusName}</Pill>
      ),
    },
    ...auditColumns<InvWarehouse>(),
    {
      title: '操作',
      key: 'op',
      width: rowActionsWidth(2),
      fixed: 'right',
      render: (_, r) => (
        <RowActions
          inline={[
            // 货代仓也占「改名」位、置灰写原因，「查看库存」每行同一位置（UI-139 C9）
            editable && {
              key: 'rename',
              label: '改名',
              icon: <Pencil size={18} />,
              onClick: () => {
                setRenaming(r);
                setName(r.name);
              },
              disabledReason:
                r.type === WH_OWN ? undefined : '货代仓的名称跟着货代',
            },
            {
              key: 'stock',
              label: '查看库存',
              icon: <PackageSearch size={18} />,
              onClick: () =>
                history.push(
                  r.type === WH_OWN
                    ? '/warehouse/stocks?warehouse=own'
                    : `/warehouse/stocks?warehouseId=${r.id}`,
                ),
            },
          ]}
        />
      ),
    },
  ];
  const columnsSet = useColumnSettings('warehouse-warehouses', columns);

  const errs = useFieldErrors(
    {
      name: !name.trim() && '请填写仓库名称',
    },
    renaming,
  );
  return (
    <div>
      <PageHeader help="货代仓在新建货代时自动生成，名称跟着货代" />
      <ModeCard editable={editable} />
      <FilterCard
        instant
        form={form}
        initialValues={initial()}
        onSearch={(v) => {
          setFilters(v as Filters);
          setPage(1);
        }}
        onReset={() => {
          setFilters(initial());
          setPage(1);
        }}
      >
        <FilterField label="关键词" span={2}>
          <Form.Item name="keyword" noStyle>
            <Input
              aria-label="关键词"
              allowClear
              prefix={<Search size="1em" />}
              onPressEnter={() => form.submit()}
              placeholder="仓库名称、编码"
            />
          </Form.Item>
        </FilterField>
        <FilterField label="类型">
          <Form.Item name="type" noStyle>
            <Select
              aria-label="类型"
              allowClear
              placeholder="全部"
              options={[
                { value: 1, label: '自有仓' },
                { value: 2, label: '货代仓' },
              ]}
            />
          </Form.Item>
        </FilterField>
        <FilterField label="状态">
          <Form.Item name="status" noStyle>
            <StatusSelect<number>
              options={[
                { value: 1, label: '启用', count: countOf(1) },
                { value: 0, label: '已停用', count: countOf(0) },
              ]}
            />
          </Form.Item>
        </FilterField>
      </FilterCard>
      {error ? (
        <ErrorHint message={error} onRetry={load} />
      ) : (
        <MainCard
          settings={columnsSet.settings}
          // 结果数交给 MainCard（档案按「条」，UI-139 C15）
          count={list ? rows.length : undefined}
        >
          <Table<InvWarehouse>
            rowKey="id"
            loading={!list}
            columns={columnsSet.columns}
            dataSource={rows}
            scroll={{ x: tableScrollX(columnsSet.columns) }}
            locale={{ emptyText: tableEmpty('没有符合条件的仓库', !list) }}
            pagination={{
              ...PAGER_STYLE,
              current: page,
              pageSize,
              onChange: (p, s) => {
                setPage(p);
                setPageSize(s);
              },
            }}
          />
        </MainCard>
      )}
      <Modal
        open={!!renaming}
        title="仓库改名"
        okText="保存"
        confirmLoading={saving}
        onCancel={() => setRenaming(undefined)}
        onOk={async () => {
          if (!renaming) return;
          if (!errs.validate()) return;
          setSaving(true);
          try {
            await warehouseApi.rename(renaming.id, name.trim());
            message.success('已改名');
            setRenaming(undefined);
            load();
          } catch (e) {
            message.error(readBizError(e).message);
          } finally {
            setSaving(false);
          }
        }}
        destroyOnHidden
      >
        <Input
          status={errs.status('name')}
          value={name}
          maxLength={50}
          aria-label="仓库名称"
          onChange={(e) => setName(e.target.value)}
          onPressEnter={(e) => e.currentTarget.blur()}
        />
        {errs.error('name')}
      </Modal>
    </div>
  );
};

export default WarehousesPage;
