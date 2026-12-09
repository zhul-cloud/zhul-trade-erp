import type { ActionType, ProColumns } from '@ant-design/pro-components';
import {
  DrawerForm,
  ProFormText,
  ProFormTextArea,
  ProTable,
} from '@ant-design/pro-components';
import { useAccess } from '@umijs/max';
import { Alert, App, Button, Input, Space, Tree } from 'antd';
import {
  Ban,
  CircleCheck,
  Pencil,
  Plus,
  Search,
  Trash2,
  TriangleAlert,
} from 'lucide-react';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useColumnSettings } from '@/components/ColumnSettings';
import { useConfirmDanger } from '@/components/ConfirmDanger';
import { StatusSelect } from '@/components/FilterInputs';
import {
  FilterCard,
  FilterField,
  MainCard,
  PageHeader,
} from '@/components/ListLayout';
import { Pill } from '@/components/Pill';
import { RowActions, rowActionsWidth } from '@/components/RowActions';
import { proAuditColumns } from '@/components/UserName';
import {
  indexMenuTree,
  splitChecked,
  toggleMenuKey,
} from '@/pages/system/menu/menuCheck';
import type { MenuItem } from '@/pages/system/menu/service';
import { getMenuTree } from '@/pages/system/menu/service';
import { useAppTheme } from '@/theme/AppTheme';
import { keepIfSame } from '@/utils/keepIfSame';
import { usePagination } from '@/utils/pageSize';
import { tableScrollX } from '@/utils/tableScroll';
import type { SaveTenantPackagePayload, TenantPackageItem } from './service';
import {
  createPackage,
  deletePackage,
  getPackageDeleteCheck,
  getPackageList,
  updatePackage,
  updatePackageStatus,
} from './service';

const flattenAllKeys = (list: MenuItem[]): number[] => {
  const ids: number[] = [];
  const walk = (nodes: MenuItem[]) =>
    nodes.forEach((n) => {
      ids.push(n.id);
      if (n.children) walk(n.children);
    });
  walk(list);
  return ids;
};

const flattenParentKeys = (list: MenuItem[]): number[] => {
  const ids: number[] = [];
  const walk = (nodes: MenuItem[]) =>
    nodes.forEach((n) => {
      if (n.children && n.children.length > 0) {
        ids.push(n.id);
        walk(n.children);
      }
    });
  walk(list);
  return ids;
};

const toAntdTree = (list: MenuItem[]): any[] =>
  list.map((item) => ({
    title: item.name,
    key: item.id,
    children: item.children ? toAntdTree(item.children) : undefined,
  }));

const TenantPackagePage: React.FC = () => {
  const pager = usePagination(20);
  const { message, modal } = App.useApp();
  const confirmDanger = useConfirmDanger();
  const access = useAccess();
  const { palette } = useAppTheme();
  const actionRef = useRef<ActionType>(undefined);

  const [rawMenuTree, setRawMenuTree] = useState<MenuItem[]>([]);
  useEffect(() => {
    getMenuTree().then(setRawMenuTree);
  }, []);
  const antdMenuTree = useMemo(() => toAntdTree(rawMenuTree), [rawMenuTree]);
  const menuIndex = useMemo(() => indexMenuTree(rawMenuTree), [rawMenuTree]);

  // ---------- 新增 / 编辑 ----------
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [editing, setEditing] = useState<TenantPackageItem | null>(null);
  const [checkedKeys, setCheckedKeys] = useState<number[]>([]);
  const [expandedKeys, setExpandedKeys] = useState<number[]>([]);
  const [menuError, setMenuError] = useState(false);

  const openCreate = () => {
    setEditing(null);
    setCheckedKeys([]);
    setExpandedKeys(flattenParentKeys(rawMenuTree));
    setMenuError(false);
    setDrawerOpen(true);
  };
  const openEdit = (row: TenantPackageItem) => {
    setEditing(row);
    setCheckedKeys(row.menuIds);
    setExpandedKeys(flattenParentKeys(rawMenuTree));
    setMenuError(false);
    setDrawerOpen(true);
  };

  const submitSave = async (values: Record<string, unknown>) => {
    if (checkedKeys.length === 0) {
      setMenuError(true);
      return false;
    }
    const payload: SaveTenantPackagePayload = {
      name: values.name as string,
      description: (values.description as string) || undefined,
      menuIds: checkedKeys,
    };
    if (editing) {
      await updatePackage(editing.id, payload);
      message.success(`套餐「${payload.name}」已更新`);
    } else {
      await createPackage(payload);
      message.success(`套餐「${payload.name}」创建成功`);
    }
    actionRef.current?.reload();
    return true;
  };

  // ---------- 启用 / 禁用 ----------
  const toggleStatus = (row: TenantPackageItem) => {
    const disabling = row.status === 1;
    // 停用用公共危险确认（错误色按钮、默认焦点在取消），启用用普通确认
    (disabling ? confirmDanger : modal.confirm)({
      // 危险确认：标题写明对象、按钮写动作（2026-11-26 用户确认，待定 D）；后果说明原样保留
      title: disabling ? `禁用「${row.name}」？` : `启用「${row.name}」？`,
      content: disabling
        ? row.tenantCount > 0
          ? `套餐「${row.name}」当前有 ${row.tenantCount} 个租户在使用。禁用后，该套餐不可被新租户选择，但已绑定的租户暂不受影响。`
          : `确认禁用套餐「${row.name}」吗？禁用后该套餐不可被新租户选择。`
        : `启用后，套餐「${row.name}」可被新租户选择使用。`,
      okText: disabling ? '禁用' : '启用',
      cancelText: '取消',
      onOk: async () => {
        await updatePackageStatus(row.id, disabling ? 0 : 1);
        message.success('操作成功');
        actionRef.current?.reload();
      },
    });
  };

  // ---------- 删除 ----------
  const handleDelete = async (row: TenantPackageItem) => {
    const check = await getPackageDeleteCheck(row.id);
    if (check.blocked) {
      modal.info({
        title: '无法删除套餐',
        width: 480,
        content: (
          <div>
            <div style={{ marginBottom: 12 }}>
              套餐「{row.name}」当前有 {check.tenantCount}{' '}
              个租户正在使用，无法删除。
            </div>
            <div
              style={{
                background: palette.inset,
                borderRadius: 8,
                padding: '12px 16px',
                color: palette.mute,
              }}
            >
              <div style={{ fontWeight: 600, marginBottom: 6 }}>建议操作：</div>
              <div>· 如需停用该套餐，可使用「禁用」操作；</div>
              <div>
                · 如需彻底删除，请先将相关租户切换至其他套餐，再执行删除。
              </div>
            </div>
          </div>
        ),
        okText: '我知道了',
      });
      return;
    }
    confirmDanger({
      title: `删除套餐「${row.name}」？`,
      content: '此操作不可恢复。',
      onOk: async () => {
        await deletePackage(row.id);
        message.success('套餐已删除');
        actionRef.current?.reload();
      },
    });
  };

  /** 搜索条件：状态切换后立即查询，套餐名称点「查询」才生效 */
  const [filters, setFilters] = useState<{ name?: string; status?: number }>(
    {},
  );
  const [keyword, setKeyword] = useState('');
  // 首次查询返回前没有总数，主卡不显示「共 0 条」
  const [total, setTotal] = useState<number>();
  const search = () =>
    setFilters((f) =>
      keepIfSame(f, { ...f, name: keyword.trim() || undefined }),
    );

  const columns: ProColumns<TenantPackageItem>[] = [
    {
      fixed: 'left',
      title: '套餐名称',
      dataIndex: 'name',
      search: false,
      width: 160,
    },
    {
      title: '套餐描述',
      dataIndex: 'description',
      search: false,
      width: 260,
      ellipsis: true,
    },
    {
      title: '包含菜单数',
      dataIndex: 'menuCount',
      search: false,
      width: 110,
      align: 'right',
    },
    {
      title: '绑定租户数',
      dataIndex: 'tenantCount',
      search: false,
      width: 100,
      align: 'right',
      render: (_, r) => (r.tenantCount > 0 ? r.tenantCount : '—'),
    },
    {
      title: '状态',
      dataIndex: 'status',
      search: false,
      width: 80,
      align: 'center',
      render: (_, r) =>
        r.status === 1 ? (
          <Pill tone="green">启用</Pill>
        ) : (
          <Pill tone="gray">禁用</Pill>
        ),
    },
    ...proAuditColumns<TenantPackageItem>(),
    {
      title: '操作',
      valueType: 'option',
      fixed: 'right',
      // 编辑放行内；禁用、删除收进「更多」（ui-redesign S6）
      width: rowActionsWidth(2),
      render: (_, row) => {
        const enabled = row.status === 1;
        return (
          <RowActions
            inline={[
              access['tenant:package:edit'] && {
                key: 'edit',
                label: '编辑',
                icon: <Pencil size={18} />,
                onClick: () => openEdit(row),
              },
            ]}
            more={[
              access['tenant:package:status'] && {
                key: 'status',
                label: enabled ? '禁用' : '启用',
                icon: enabled ? <Ban size={16} /> : <CircleCheck size={16} />,
                danger: enabled,
              },
              access['tenant:package:delete'] && {
                key: 'delete',
                label: '删除',
                icon: <Trash2 size={16} />,
                danger: true,
              },
            ]}
            onMore={(key) => {
              if (key === 'status') toggleStatus(row);
              if (key === 'delete') handleDelete(row);
            }}
          />
        );
      },
    },
  ];
  const columnsSet = useColumnSettings('tenant-package', columns);

  const checkedCount = checkedKeys.length;
  const boundTenantCount = editing?.tenantCount ?? 0;

  return (
    <>
      <PageHeader
        extra={
          access['tenant:package:add'] && (
            <Button
              type="primary"
              icon={<Plus size="1em" />}
              onClick={openCreate}
            >
              新增套餐
            </Button>
          )
        }
      />
      <FilterCard
        instant
        onSearch={search}
        onReset={() => {
          setKeyword('');
          setFilters({});
          // 条件清空时 ProTable 不会自动回到第 1 页
          actionRef.current?.setPageInfo?.({ current: 1 });
        }}
      >
        <FilterField label="套餐名称" span={2}>
          <Input
            allowClear
            prefix={<Search size={16} />}
            placeholder="套餐名称"
            aria-label="套餐名称"
            value={keyword}
            onChange={(e) => setKeyword(e.target.value)}
            onPressEnter={search}
          />
        </FilterField>
        <FilterField label="状态">
          {/* lint-ui-ignore status-count: 列表接口还没返回 statusCounts，待补（UI-139 第 7 批未列入的同类页） */}
          <StatusSelect<number>
            value={filters.status}
            onChange={(v) => setFilters({ ...filters, status: v })}
            options={[
              { value: 1, label: '启用' },
              { value: 0, label: '禁用' },
            ]}
          />
        </FilterField>
      </FilterCard>
      <MainCard settings={columnsSet.settings} count={total}>
        <ProTable<TenantPackageItem>
          pagination={pager}
          rowKey="id"
          actionRef={actionRef}
          columns={columnsSet.columns}
          scroll={{ x: tableScrollX(columnsSet.columns) }}
          params={filters}
          search={false}
          options={false}
          toolBarRender={false}
          request={async (params) => {
            const res = await getPackageList({
              current: params.current,
              pageSize: params.pageSize,
              name: filters.name,
              status: filters.status,
            });
            setTotal(res.total ?? 0);
            return res;
          }}
        />
      </MainCard>

      {/* 新增 / 编辑套餐 */}
      <DrawerForm
        submitter={{ searchConfig: { submitText: '保存' } }}
        name="packageEdit"
        title={editing ? `编辑套餐 · ${editing.name}` : '新增套餐'}
        width={720}
        open={drawerOpen}
        onOpenChange={setDrawerOpen}
        onFinish={submitSave}
        initialValues={
          editing
            ? { name: editing.name, description: editing.description }
            : {}
        }
        drawerProps={{ mask: { closable: false }, destroyOnHidden: true }}
        submitTimeout={2000}
      >
        <ProFormText
          name="name"
          label="套餐名称"
          placeholder="请输入套餐名称，如「标准版」「专业版」"
          rules={[
            {
              required: true,
              min: 2,
              max: 100,
              message: '请输入2-100字符的套餐名称',
            },
          ]}
        />
        <ProFormTextArea
          name="description"
          label="套餐描述"
          placeholder="选填，描述该套餐的适用场景和功能范围"
          fieldProps={{ rows: 3, maxLength: 500 }}
        />

        {editing && boundTenantCount > 0 && (
          <Alert
            type="warning"
            showIcon
            icon={<TriangleAlert size="1em" />}
            style={{ marginBottom: 16 }}
            title={`注意：此套餐已被 ${boundTenantCount} 个租户使用，修改菜单范围后，所有绑定租户的可见菜单将立即变更。`}
          />
        )}

        <div
          style={{
            marginBottom: 8,
            display: 'flex',
            justifyContent: 'space-between',
          }}
        >
          <Space size={16}>
            <span>
              <span style={{ color: palette.red }}>* </span>可用菜单
            </span>
            <button
              type="button"
              className="zhul-link"
              onClick={() =>
                setCheckedKeys(
                  checkedCount === flattenAllKeys(rawMenuTree).length
                    ? []
                    : flattenAllKeys(rawMenuTree),
                )
              }
            >
              {checkedCount === flattenAllKeys(rawMenuTree).length &&
              checkedCount > 0
                ? '取消全选'
                : '全选'}
            </button>
            <button
              type="button"
              className="zhul-link"
              onClick={() => setExpandedKeys(flattenAllKeys(rawMenuTree))}
            >
              展开全部
            </button>
            <button
              type="button"
              className="zhul-link"
              onClick={() => setExpandedKeys([])}
            >
              折叠全部
            </button>
          </Space>
          <span style={{ color: palette.mute }}>
            已选：{checkedCount} 个菜单
          </span>
        </div>
        <div
          style={{
            height: 400,
            overflow: 'auto',
            border: `1px solid ${menuError ? palette.red : palette.hairline}`,
            borderRadius: 8,
            padding: 12,
          }}
        >
          <Tree
            checkable
            checkStrictly
            checkedKeys={splitChecked(menuIndex, checkedKeys)}
            expandedKeys={expandedKeys}
            onExpand={(keys) => setExpandedKeys(keys as number[])}
            onCheck={(_, e) => {
              setCheckedKeys((prev) =>
                toggleMenuKey(menuIndex, prev, e.node.key as number, e.checked),
              );
              setMenuError(false);
            }}
            treeData={antdMenuTree}
          />
        </div>
        {menuError && (
          <div style={{ color: palette.redInk, fontSize: 12, marginTop: 4 }}>
            请至少选择一个菜单
          </div>
        )}
      </DrawerForm>
    </>
  );
};

export default TenantPackagePage;
