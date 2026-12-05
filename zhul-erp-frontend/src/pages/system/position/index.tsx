import type { ActionType, ProColumns } from '@ant-design/pro-components';
import {
  ModalForm,
  ProFormDigit,
  ProFormRadio,
  ProFormText,
  ProFormTextArea,
  ProTable,
} from '@ant-design/pro-components';
import { useAccess } from '@umijs/max';
import { App, Button, Input } from 'antd';
import { Ban, CircleCheck, Pencil, Plus, Search, Trash2 } from 'lucide-react';
import React, { useRef, useState } from 'react';
import { useColumnSettings } from '@/components/ColumnSettings';
import { useConfirmDanger, useDirtyClose } from '@/components/ConfirmDanger';
import { EmptyState } from '@/components/EmptyState';
import { type StatusCounts, StatusSelect } from '@/components/FilterInputs';
import {
  FilterCard,
  FilterField,
  MainCard,
  PageHeader,
} from '@/components/ListLayout';
import { Pill } from '@/components/Pill';
import { RowActions, rowActionsWidth } from '@/components/RowActions';
import { proAuditColumns } from '@/components/UserName';
import { keepIfSame } from '@/utils/keepIfSame';
import { usePagination } from '@/utils/pageSize';
import { tableScrollX } from '@/utils/tableScroll';
import type { PositionItem } from './service';
import {
  createPosition,
  deletePosition,
  getPositionDeleteCheck,
  getPositionList,
  updatePosition,
  updatePositionStatus,
} from './service';

const PositionPage: React.FC = () => {
  const pager = usePagination(20);
  const actionRef = useRef<ActionType>(undefined);
  const { message } = App.useApp();
  const access = useAccess();
  const [modalOpen, setModalOpen] = useState(false);
  const [editRecord, setEditRecord] = useState<PositionItem | undefined>();
  /** 弹窗打开后动过表单：ModalForm 每次打开新建表单，不传页面级 form，改动靠 onValuesChange 记 */
  const [touched, setTouched] = useState(false);
  const saved = useRef(false);
  const openEdit = (record?: PositionItem) => {
    setEditRecord(record);
    setTouched(false);
    setModalOpen(true);
  };
  const closeEdit = () => {
    setModalOpen(false);
    setEditRecord(undefined);
  };
  // 按 Esc、点 ×、「取消」时有已填内容先确认（UI-139 第 6 批 N3）
  const requestClose = useDirtyClose({
    open: modalOpen,
    onClose: closeEdit,
    dirty: touched,
    what: '岗位',
  });
  /** 搜索条件：状态切换后立即查询，岗位名称点「查询」才生效 */
  const [filters, setFilters] = useState<{ name?: string; status?: number }>(
    {},
  );
  const [keyword, setKeyword] = useState('');
  // 首次查询返回前没有总数，主卡不显示「共 0 条」
  const [total, setTotal] = useState<number>();
  /** 状态下拉的数量：随列表返回，按除状态外的同一组条件计（UI-139 第 7 批） */
  const [counts, setCounts] = useState<StatusCounts>();
  const search = () =>
    setFilters((f) =>
      keepIfSame(f, { ...f, name: keyword.trim() || undefined }),
    );

  const canEdit = !!(access as Record<string, unknown>)['system:position:edit'];
  const canDelete = !!(access as Record<string, unknown>)[
    'system:position:delete'
  ];

  const handleDeleteClick = async (record: PositionItem) => {
    const check = await getPositionDeleteCheck(record.id);
    if (check.blocked) {
      message.error(
        `该岗位已分配 ${check.userCount} 名用户，请先解除关联后再删除`,
      );
      return;
    }
    confirmDanger({
      title: `删除岗位「${record.name}」（编码：${record.code}）？`,
      content: '此操作不可撤销。',
      onOk: async () => {
        try {
          await deletePosition(record.id);
          message.success('删除成功');
          actionRef.current?.reload();
        } catch {
          // 请求层已按后端原因提示，这里不再叠一条「xx失败」（UI-139 C6）
        }
      },
    });
  };

  const handleToggleStatus = async (record: PositionItem) => {
    const newStatus = record.status === 1 ? 0 : 1;
    try {
      await updatePositionStatus(record.id, newStatus);
      message.success(newStatus === 1 ? '已启用' : '已禁用');
      actionRef.current?.reload();
    } catch {
      // 请求层已按后端原因提示，这里不再叠一条「xx失败」（UI-139 C6）
    }
  };

  const handleFinish = async (
    values: Record<string, unknown>,
  ): Promise<boolean> => {
    // 岗位编码由后端生成（PS + 主键），创建后不可修改，不随请求提交
    const payload = {
      name: values.name as string,
      sort: (values.sort as number) ?? 0,
      status: (values.status as number) ?? 1,
      remark: values.remark as string,
    };
    try {
      if (editRecord) {
        await updatePosition(editRecord.id, payload);
        message.success('编辑成功');
      } else {
        await createPosition(payload);
        message.success('新增成功');
      }
      // 保存成功后 ModalForm 还会回调一次 onOpenChange(false)，那次直接关，不再问
      saved.current = true;
      setModalOpen(false);
      setEditRecord(undefined);
      actionRef.current?.reload();
      return true;
    } catch {
      message.error(editRecord ? '编辑失败' : '新增失败');
      return false;
    }
  };

  const confirmDanger = useConfirmDanger();
  const checking = useRef(false);
  const columns: ProColumns<PositionItem>[] = [
    // 首列是名称（和用户、角色一致）；编码是系统生成的，放在后面
    {
      fixed: 'left',
      title: '岗位名称',
      dataIndex: 'name',
      width: 180,
      search: false,
    },
    { title: '岗位编码', dataIndex: 'code', width: 140, search: false },
    { title: '排序', dataIndex: 'sort', width: 80, search: false },
    {
      title: '状态',
      dataIndex: 'status',
      width: 100,
      search: false,
      render: (_, record) =>
        record.status === 1 ? (
          <Pill tone="green">启用</Pill>
        ) : (
          <Pill tone="gray">禁用</Pill>
        ),
      valueEnum: {
        0: { text: '禁用', status: 'Default' },
        1: { text: '启用', status: 'Success' },
      },
    },
    ...proAuditColumns<PositionItem>(),
    {
      title: '操作',
      fixed: 'right',
      valueType: 'option',
      // 编辑放行内；启用/禁用、删除收进「更多」（ui-redesign S6）
      width: rowActionsWidth(2),
      render: (_, record) => {
        const enabled = record.status === 1;
        return (
          <RowActions
            inline={[
              canEdit && {
                key: 'edit',
                label: '编辑',
                icon: <Pencil size={18} />,
                onClick: () => openEdit(record),
              },
            ]}
            more={[
              canEdit && {
                key: 'status',
                label: enabled ? '禁用' : '启用',
                icon: enabled ? <Ban size={16} /> : <CircleCheck size={16} />,
                danger: enabled,
              },
              canDelete && {
                key: 'delete',
                label: '删除',
                icon: <Trash2 size={16} />,
                danger: true,
              },
            ]}
            onMore={async (key) => {
              if (key === 'status') {
                if (!enabled) {
                  handleToggleStatus(record);
                  return;
                }
                // 禁用前查有多少用户持有此岗位，写进确认框；查询失败时按没有用户的说明继续
                if (checking.current) return;
                checking.current = true;
                const userCount = await getPositionDeleteCheck(record.id)
                  .then((c) => c.userCount)
                  .catch(() => 0)
                  .finally(() => {
                    checking.current = false;
                  });
                confirmDanger({
                  title: `禁用岗位「${record.name}」？`,
                  content:
                    userCount > 0
                      ? `当前有 ${userCount} 名用户持有此岗位，禁用后新建用户将无法选择此岗位，已分配用户不受影响。`
                      : '禁用后该岗位不可被分配给新用户。',
                  okText: '禁用',
                  onOk: () => handleToggleStatus(record),
                });
              }
              if (key === 'delete') handleDeleteClick(record);
            }}
          />
        );
      },
    },
  ];
  const columnsSet = useColumnSettings('system-position', columns);
  const canAdd = !!(access as Record<string, unknown>)['system:position:add'];
  const openCreate = () => openEdit();

  return (
    <>
      <PageHeader
        extra={
          canAdd && (
            <Button
              type="primary"
              icon={<Plus size={18} />}
              onClick={openCreate}
            >
              新增岗位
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
        <FilterField label="岗位名称" span={2}>
          <Input
            allowClear
            prefix={<Search size={16} />}
            placeholder="岗位名称"
            aria-label="岗位名称"
            value={keyword}
            onChange={(e) => setKeyword(e.target.value)}
            onPressEnter={search}
          />
        </FilterField>
        <FilterField label="状态">
          <StatusSelect<number>
            value={filters.status}
            onChange={(v) => setFilters({ ...filters, status: v })}
            options={[
              { value: 1, label: '启用', count: counts?.[1] },
              { value: 0, label: '禁用', count: counts?.[0] },
            ]}
          />
        </FilterField>
      </FilterCard>
      <MainCard settings={columnsSet.settings} count={total}>
        <ProTable<PositionItem>
          scroll={{ x: tableScrollX(columnsSet.columns) }}
          actionRef={actionRef}
          rowKey="id"
          columns={columnsSet.columns}
          params={filters}
          request={async (params) => {
            const res = await getPositionList(params);
            setTotal(res.total);
            setCounts(res.statusCounts);
            return res;
          }}
          pagination={pager}
          search={false}
          options={false}
          toolBarRender={false}
          locale={{
            // 首次为空给下一步，带条件为空给「清空筛选」（UI-117）
            emptyText:
              filters.name || filters.status !== undefined ? (
                <EmptyState kind="noResult" title="没有符合条件的岗位" />
              ) : (
                // 首次为空直接给「新增岗位」，不让人去页面另一头找按钮（UI-139 C5）
                <EmptyState
                  title="还没有岗位"
                  action={
                    canAdd && (
                      <Button icon={<Plus size={18} />} onClick={openCreate}>
                        新增岗位
                      </Button>
                    )
                  }
                />
              ),
          }}
        />
      </MainCard>
      <ModalForm
        submitter={{ searchConfig: { submitText: '保存' } }}
        name="positionEdit"
        title={editRecord ? '编辑岗位' : '新增岗位'}
        width={480}
        open={modalOpen}
        onValuesChange={() => setTouched(true)}
        onOpenChange={(open) => {
          if (open) setModalOpen(true);
          else if (saved.current) {
            saved.current = false;
            closeEdit();
          } else requestClose();
        }}
        layout="vertical"
        initialValues={editRecord ?? { sort: 0, status: 1 }}
        onFinish={handleFinish}
        modalProps={{ destroyOnHidden: true, maskClosable: false }}
      >
        <ProFormText
          name="name"
          label="岗位名称"
          placeholder="请输入岗位名称，1~64字符"
          fieldProps={{ maxLength: 64 }}
          rules={[
            {
              required: true,
              min: 1,
              max: 64,
              message: '请输入1~64字符的岗位名称',
            },
          ]}
        />

        {/* 编码由系统生成：新增时不显示，编辑时只读 */}
        {editRecord && <ProFormText name="code" label="岗位编码" readonly />}

        <ProFormDigit
          name="sort"
          label="排序号"
          min={0}
          max={9999}
          fieldProps={{ precision: 0 }}
          rules={[{ required: true, message: '请输入排序号' }]}
        />

        <ProFormRadio.Group
          name="status"
          label="状态"
          rules={[{ required: true }]}
          options={[
            { label: '启用', value: 1 },
            { label: '禁用', value: 0 },
          ]}
        />

        <ProFormTextArea
          name="remark"
          label="备注"
          placeholder="填写岗位说明（选填，最长256字符）"
          fieldProps={{ rows: 3, maxLength: 256, showCount: true }}
        />
      </ModalForm>
    </>
  );
};

export default PositionPage;
