import {
  ModalForm,
  ProFormDigit,
  ProFormRadio,
  ProFormSelect,
  ProFormText,
  ProFormTextArea,
  ProFormTreeSelect,
} from '@ant-design/pro-components';
import { useAccess } from '@umijs/max';
import {
  App,
  Button,
  DatePicker,
  Input,
  InputNumber,
  Modal,
  Skeleton,
  Space,
  Tooltip,
  Tree,
} from 'antd';
import dayjs, { type Dayjs } from 'dayjs';
import {
  CircleMinus,
  Pencil,
  Plus,
  Search,
  Settings,
  Trash2,
} from 'lucide-react';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useConfirmDanger } from '@/components/ConfirmDanger';
import { EmptyState, ErrorState } from '@/components/EmptyState';
import { MoreActions, PageHeader } from '@/components/ListLayout';
import { Pill } from '@/components/Pill';
import { readBizError } from '@/pages/crm/opportunity/service';
import { getUserOptions } from '@/services/zhul/users';
import { useAppTheme } from '@/theme/AppTheme';
import { useBusinessUnits } from '@/utils/businessUnit';
import { useLatestRequest } from '@/utils/liveRequests';
import { useBusy } from '@/utils/useBusy';
import type { DeptItem } from './service';
import {
  createDept,
  deleteDept,
  getDeptDeleteCheck,
  getDeptTree,
  markBusinessUnit,
  setMinSharePercent,
  updateDept,
  updateDeptStatus,
} from './service';

type DrawerMode = 'create-top' | 'create-child' | 'edit';

const formatDateTime = (value?: string): string =>
  value ? value.slice(0, 16).replace('T', ' ') : '—';

const flattenTree = (list: DeptItem[]): DeptItem[] => {
  const result: DeptItem[] = [];
  const walk = (nodes: DeptItem[]) =>
    nodes.forEach((n) => {
      result.push(n);
      if (n.children) walk(n.children);
    });
  walk(list);
  return result;
};

const flattenParentKeys = (list: DeptItem[]): number[] => {
  const ids: number[] = [];
  const walk = (nodes: DeptItem[]) =>
    nodes.forEach((n) => {
      if (n.children && n.children.length > 0) {
        ids.push(n.id);
        walk(n.children);
      }
    });
  walk(list);
  return ids;
};

const filterDeptTree = (list: DeptItem[], keyword: string): DeptItem[] => {
  if (!keyword.trim()) return list;
  const kw = keyword.trim().toLowerCase();
  const walk = (nodes: DeptItem[]): DeptItem[] =>
    nodes.reduce<DeptItem[]>((acc, n) => {
      const filteredChildren = n.children ? walk(n.children) : [];
      const selfMatch = n.name.toLowerCase().includes(kw);
      if (selfMatch || filteredChildren.length > 0) {
        acc.push({
          ...n,
          children: filteredChildren.length ? filteredChildren : n.children,
        });
      }
      return acc;
    }, []);
  return walk(list);
};

const collectDescendantIds = (node: DeptItem): number[] => {
  if (!node.children) return [];
  const result: number[] = [];
  node.children.forEach((c) => {
    result.push(c.id, ...collectDescendantIds(c));
  });
  return result;
};

const toAntdTree = (list: DeptItem[]): any[] =>
  list.map((item) => ({
    key: item.id,
    title: (
      <Space size={6}>
        <span
          style={{
            color:
              item.status === 0 ? 'var(--ant-color-text-tertiary)' : undefined,
          }}
        >
          {item.name}
        </span>
        {item.isBusinessUnit === 1 && <Pill tone="gray">事业部</Pill>}
        {item.status === 0 && <Pill tone="mute">禁用</Pill>}
      </Space>
    ),
    children: item.children ? toAntdTree(item.children) : undefined,
  }));

const toTreeSelectData = (list: DeptItem[], excludeIds: number[]): any[] =>
  list
    .filter((d) => !excludeIds.includes(d.id))
    .map((d) => ({
      title: d.name,
      value: d.id,
      children: d.children
        ? toTreeSelectData(d.children, excludeIds)
        : undefined,
    }));

const DeptPage: React.FC = () => {
  const { palette: p } = useAppTheme();
  const { message, modal } = App.useApp();
  const confirmDanger = useConfirmDanger();
  const access = useAccess();

  const [treeData, setTreeData] = useState<DeptItem[]>([]);
  // 首次加载中：左栏骨架、右栏不先闪「请选择左侧部门」
  const [loading, setLoading] = useState(true);
  /** 部门树取失败：左栏写原因加重试，不说成「暂无部门数据」（UI-139 第 6 批 C6） */
  const [treeError, setTreeError] = useState<string>();
  const latestTree = useLatestRequest();
  const [keyword, setKeyword] = useState('');
  const [expandedKeys, setExpandedKeys] = useState<number[]>([]);
  const [selectedId, setSelectedId] = useState<number | null>(null);

  const [drawerOpen, setDrawerOpen] = useState(false);
  const [drawerMode, setDrawerMode] = useState<DrawerMode>('create-top');
  const [editingDept, setEditingDept] = useState<DeptItem | null>(null);
  const [presetPid, setPresetPid] = useState(0);
  const [presetParentName, setPresetParentName] = useState('顶级部门');
  const [leaderOptions, setLeaderOptions] = useState<
    { label: string; value: number }[]
  >([]);
  const leaderSearchTimer = useRef<ReturnType<typeof setTimeout> | undefined>(
    undefined,
  );

  const [bu, reloadBu] = useBusinessUnits();
  const [markOpen, setMarkOpen] = useState(false);
  const [markMonth, setMarkMonth] = useState<Dayjs | null>(null);
  const [minShare, setMinShare] = useState<number | null>(null);
  /** 核算设置是全公司的，不跟随选中的部门：放在页头按钮打开的弹窗里 */
  const [shareOpen, setShareOpen] = useState(false);

  const canAdd = !!(access as Record<string, unknown>)['system:dept:add'];
  const canEdit = !!(access as Record<string, unknown>)['system:dept:edit'];
  const canDelete = !!(access as Record<string, unknown>)['system:dept:delete'];

  const flatList = useMemo(() => flattenTree(treeData), [treeData]);
  const selectedDept = useMemo(
    () => flatList.find((d) => d.id === selectedId) ?? null,
    [flatList, selectedId],
  );
  // 主从两栏进入页面默认选中第一项（规范「主从两栏」，UI-117）；选中的被删掉后也回到第一项
  useEffect(() => {
    if (flatList.length > 0 && !selectedDept) setSelectedId(flatList[0].id);
  }, [flatList, selectedDept]);
  // 选中部门时先取删除检查：有子部门或用户时「删除」直接置灰写原因，不等点了才提示（UI-139 第 6 批 C8）。
  // 口径同后端 delete-check；没取到时（请求中、失败）删除仍可点，点击时照旧再查一次
  const [deleteBlock, setDeleteBlock] = useState<{
    id: number;
    reason?: string;
  }>();
  // 依赖选中的部门对象：树重新加载（增删子部门、调整后）时重新检查
  useEffect(() => {
    if (!canDelete || !selectedDept) return;
    const id = selectedDept.id;
    let alive = true;
    getDeptDeleteCheck(id)
      .then((c) => {
        if (!alive) return;
        setDeleteBlock({
          id,
          reason:
            c.childCount > 0
              ? `下面还有 ${c.childCount} 个子部门，先删除或迁走`
              : c.userCount > 0
                ? `已分配 ${c.userCount} 名用户，先在用户管理里调走`
                : undefined,
        });
      })
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [canDelete, selectedDept]);
  const deleteReason =
    deleteBlock?.id === selectedDept?.id ? deleteBlock?.reason : undefined;
  /** 选中部门所在的事业部（自身或最近的上级），以及下级里是否已有事业部（事业部不能嵌套） */
  const unitInfo = useMemo(() => {
    if (!selectedDept) return { unit: null as DeptItem | null, nested: false };
    const byId = new Map(flatList.map((d) => [d.id, d]));
    let unit: DeptItem | null = null;
    for (let d: DeptItem | undefined = selectedDept; d; d = byId.get(d.pid)) {
      if (d.isBusinessUnit === 1) {
        unit = d;
        break;
      }
    }
    const below = (n: DeptItem): boolean =>
      (n.children ?? []).some((c) => c.isBusinessUnit === 1 || below(c));
    return { unit, nested: !unit && below(selectedDept) };
  }, [flatList, selectedDept]);

  const displayTree = useMemo(
    () => filterDeptTree(treeData, keyword),
    [treeData, keyword],
  );
  const antdTreeData = useMemo(() => toAntdTree(displayTree), [displayTree]);

  const loadTree = async () => {
    const current = latestTree();
    setLoading(true);
    setTreeError(undefined);
    try {
      const data = await getDeptTree();
      if (!current()) return;
      setTreeData(data);
      setExpandedKeys(flattenParentKeys(data));
    } catch (e) {
      if (current()) setTreeError(readBizError(e).message);
    } finally {
      if (current()) setLoading(false);
    }
  };

  useEffect(() => {
    loadTree();
  }, []);

  useEffect(() => {
    if (keyword.trim()) {
      setExpandedKeys(flattenParentKeys(displayTree));
    }
  }, [displayTree, keyword]);

  const searchLeaders = (name: string) => {
    if (leaderSearchTimer.current) clearTimeout(leaderSearchTimer.current);
    if (!name || name.trim().length < 2) return;
    leaderSearchTimer.current = setTimeout(async () => {
      const res = await getUserOptions({
        name: name.trim(),
        status: 1,
        limit: 10,
      });
      setLeaderOptions(res.map((u) => ({ label: u.name, value: u.id })));
    }, 300);
  };

  const openCreateTop = () => {
    setDrawerMode('create-top');
    setEditingDept(null);
    setPresetPid(0);
    setPresetParentName('顶级部门');
    setLeaderOptions([]);
    setDrawerOpen(true);
  };

  const openCreateChild = () => {
    if (!selectedDept) return;
    setDrawerMode('create-child');
    setEditingDept(null);
    setPresetPid(selectedDept.id);
    setPresetParentName(selectedDept.name);
    setLeaderOptions([]);
    setDrawerOpen(true);
  };

  const openEdit = () => {
    if (!selectedDept) return;
    setDrawerMode('edit');
    setEditingDept(selectedDept);
    setLeaderOptions(
      selectedDept.leaderId
        ? [
            {
              label: selectedDept.leaderName || '',
              value: selectedDept.leaderId,
            },
          ]
        : [],
    );
    setDrawerOpen(true);
  };

  const isEdit = drawerMode === 'edit';
  const isCreateChild = drawerMode === 'create-child';

  const excludeIds =
    isEdit && editingDept
      ? [editingDept.id, ...collectDescendantIds(editingDept)]
      : [];
  const parentTreeSelectData = toTreeSelectData(treeData, excludeIds);

  const handleSubmit = async (
    values: Record<string, any>,
  ): Promise<boolean> => {
    const payload = {
      name: values.name,
      allName: values.allName,
      pid: isCreateChild ? presetPid : (values.pid ?? 0),
      leaderId: values.leaderId,
      phone: values.phone,
      remark: values.remark,
      sort: values.sort ?? 0,
      status: values.status ?? 1,
    };
    try {
      if (isEdit && editingDept) {
        await updateDept(editingDept.id, payload);
        message.success('保存成功');
      } else {
        await createDept(payload);
        message.success('新增成功');
      }
      await loadTree();
      return true;
    } catch {
      message.error(isEdit ? '保存失败' : '新增失败');
      return false;
    }
  };

  const handleToggleStatus = async () => {
    if (!selectedDept) return;
    const newStatus = selectedDept.status === 1 ? 0 : 1;
    const doToggle = async () => {
      try {
        await updateDeptStatus(selectedDept.id, newStatus);
        message.success(newStatus === 1 ? '已启用' : '已禁用');
        await loadTree();
      } catch {
        // 请求层已按后端原因提示，这里不再叠一条「xx失败」（UI-139 C6）
      }
    };
    if (newStatus === 0) {
      const check = await getDeptDeleteCheck(selectedDept.id);
      if (check.userCount > 0) {
        confirmDanger({
          title: `禁用「${selectedDept.name}」？`,
          content: `该部门下有 ${check.userCount} 名用户，禁用后不能再按这个部门筛选这些用户。`,
          okText: '禁用',
          onOk: doToggle,
        });
        return;
      }
    }
    doToggle();
  };

  const doDelete = async () => {
    if (!selectedDept) return;
    try {
      await deleteDept(selectedDept.id);
      message.success('删除成功');
      setSelectedId(null);
      await loadTree();
    } catch {
      // 请求层已按后端原因提示，这里不再叠一条「xx失败」（UI-139 C6）
    }
  };

  const handleDeleteClick = async () => {
    if (!selectedDept) return;
    const check = await getDeptDeleteCheck(selectedDept.id);
    if (check.childCount > 0) {
      message.error('该部门下存在子部门，请先删除或迁移子部门后重试');
      return;
    }
    if (check.userCount > 0) {
      message.error(
        `该部门已分配 ${check.userCount} 名用户，请先移除关联用户后重试`,
      );
      return;
    }
    confirmDanger({
      title: `删除部门「${selectedDept.name}」？`,
      content: '此操作不可撤销。',
      onOk: doDelete,
    });
  };

  const openMark = () => {
    setMarkMonth(
      selectedDept?.buStartMonth
        ? dayjs(`${selectedDept.buStartMonth}-01`)
        : dayjs().startOf('month'),
    );
    setMarkOpen(true);
  };

  const [marking, runMark] = useBusy();
  const submitMark = async () => {
    if (!selectedDept || !markMonth) return;
    try {
      await markBusinessUnit(
        selectedDept.id,
        true,
        markMonth.format('YYYY-MM'),
      );
      message.success(
        bu.enabled
          ? '已保存'
          : '已标记为事业部，已有的客户、订单、收款、费用已归入它',
      );
      setMarkOpen(false);
      reloadBu();
      await loadTree();
    } catch (e) {
      message.error(readBizError(e).message);
    }
  };

  const unmark = () => {
    if (!selectedDept) return;
    modal.confirm({
      title: '取消事业部',
      content: `取消后「${selectedDept.name}」不再独立核算，与共享中台一样费用按销售额比例分摊。已有单据归属它时不能取消。`,
      onOk: async () => {
        try {
          await markBusinessUnit(selectedDept.id, false);
          message.success('已取消事业部');
          reloadBu();
          await loadTree();
        } catch (e) {
          message.error(readBizError(e).message);
        }
      },
    });
  };

  const [savingShare, runSaveShare] = useBusy();
  const saveMinShare = async () => {
    if (minShare == null || minShare === bu.minSharePercent) {
      setShareOpen(false);
      return;
    }
    try {
      await setMinSharePercent(minShare);
      message.success('已保存');
      setMinShare(null);
      setShareOpen(false);
      reloadBu();
    } catch (e) {
      message.error(readBizError(e).message);
    }
  };

  return (
    <>
      <PageHeader
        extra={
          bu.enabled && (
            <Button
              type="text"
              icon={<Settings size="1em" />}
              style={{ color: p.link }}
              onClick={() => {
                setMinShare(null);
                setShareOpen(true);
              }}
            >
              核算设置
            </Button>
          )
        }
      />
      <div
        className="zhul-card"
        style={{
          display: 'flex',
          gap: 0,
          overflow: 'hidden',
          minHeight: 640,
        }}
      >
        {/* 左侧部门树 */}
        <div
          style={{
            width: 280,
            flexShrink: 0,
            padding: 16,
            borderRight: `1px solid ${p.hairline}`,
          }}
        >
          {/* 新增顶级部门放在树上方（描边图标按钮），和字典管理的左栏一致（UI-139 C8） */}
          <div style={{ display: 'flex', gap: 8, marginBottom: 12 }}>
            <Input
              placeholder="搜索部门名称"
              prefix={<Search size="1em" />}
              allowClear
              value={keyword}
              onChange={(e) => setKeyword(e.target.value)}
            />
            {canAdd && (
              <Tooltip title="新增顶级部门">
                <Button
                  aria-label="新增顶级部门"
                  icon={<Plus size="1em" />}
                  onClick={openCreateTop}
                />
              </Tooltip>
            )}
          </div>
          {treeError ? (
            <ErrorState compact message={treeError} onRetry={loadTree} />
          ) : loading && treeData.length === 0 ? (
            <Skeleton active paragraph={{ rows: 6 }} title={false} />
          ) : !loading && treeData.length === 0 ? (
            <EmptyState title="暂无部门数据" />
          ) : !loading && displayTree.length === 0 ? (
            <EmptyState kind="noResult" title="未找到相关部门" />
          ) : (
            <Tree
              treeData={antdTreeData}
              expandedKeys={expandedKeys}
              onExpand={(keys) => setExpandedKeys(keys as number[])}
              selectedKeys={selectedId ? [selectedId] : []}
              onSelect={(keys) => {
                if (keys.length > 0) setSelectedId(keys[0] as number);
              }}
            />
          )}
        </div>

        {/* 右侧详情 */}
        <div style={{ flex: 1, padding: 20, minWidth: 0 }}>
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              marginBottom: 16,
            }}
          >
            <span style={{ fontSize: 16, fontWeight: 600 }}>
              {selectedDept ? selectedDept.name : '部门详情'}
            </span>
            {/* 照详情页头：文字按钮 →「更多」（禁用、删除）→ 主按钮（UI-139 C8） */}
            {selectedDept && (
              <Space size={8}>
                {canEdit && (
                  <Button
                    type="text"
                    icon={<Pencil size={16} />}
                    style={{ color: p.link }}
                    onClick={openEdit}
                  >
                    编辑
                  </Button>
                )}
                <MoreActions
                  items={[
                    canEdit && {
                      key: 'status',
                      label: selectedDept.status === 1 ? '禁用' : '启用',
                      icon: <CircleMinus size={16} />,
                    },
                    canDelete && {
                      key: 'delete',
                      label: '删除',
                      icon: <Trash2 size={16} />,
                      danger: true,
                      disabledReason: deleteReason,
                    },
                  ]}
                  onClick={(key) =>
                    key === 'delete'
                      ? handleDeleteClick()
                      : handleToggleStatus()
                  }
                />
                {canAdd && (
                  <Button
                    type="primary"
                    icon={<Plus size="1em" />}
                    onClick={openCreateChild}
                  >
                    新增子部门
                  </Button>
                )}
              </Space>
            )}
          </div>

          {selectedDept ? (
            <div
              style={{
                background: p.inset,
                border: `1px solid ${p.hairline}`,
                borderRadius: 12,
                padding: 24,
              }}
            >
              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: '1fr 1fr',
                  rowGap: 20,
                  columnGap: 40,
                }}
              >
                <Field label="部门编码" value={selectedDept.code} />
                <Field label="部门简称" value={selectedDept.name} />
                <Field label="部门全称" value={selectedDept.allName || '—'} />
                <Field
                  label="上级部门"
                  value={
                    flatList.find((d) => d.id === selectedDept.pid)?.name ??
                    '顶级部门'
                  }
                />
                <Field label="负责人" value={selectedDept.leaderName || '—'} />
                <Field label="联系电话" value={selectedDept.phone || '—'} />
                <Field
                  label="状态"
                  value={
                    <Pill tone={selectedDept.status === 1 ? 'green' : 'gray'}>
                      {selectedDept.status === 1 ? '启用' : '禁用'}
                    </Pill>
                  }
                />
                <Field label="排序号" value={String(selectedDept.sort)} />
                <Field
                  label="创建时间"
                  value={formatDateTime(selectedDept.createTime)}
                />
                <Field
                  label="更新时间"
                  value={formatDateTime(selectedDept.updateTime)}
                />
              </div>
              <div style={{ marginTop: 20 }}>
                <Field label="备注" value={selectedDept.remark || '—'} />
              </div>
            </div>
          ) : null}
          {selectedDept ? (
            <div
              style={{
                // 卡内凹格：浅灰底、不加描边，不做成卡里套卡（层级不超过三层，UI-117）
                marginTop: 16,
                background: p.inset,
                borderRadius: 8,
                padding: 20,
                display: 'flex',
                alignItems: 'center',
                gap: 16,
                flexWrap: 'wrap',
              }}
            >
              <div style={{ flex: 1, minWidth: 260 }}>
                <div style={{ fontSize: 12, color: p.mute, marginBottom: 5 }}>
                  独立核算
                </div>
                <div style={{ fontSize: 14, fontWeight: 600, color: p.ink }}>
                  {selectedDept.isBusinessUnit === 1 ? (
                    <Space size={8}>
                      <Pill tone="gray">事业部</Pill>
                      {selectedDept.buStartMonth} 起核算
                    </Space>
                  ) : unitInfo.unit ? (
                    `属于「${unitInfo.unit.name}」事业部`
                  ) : (
                    '不独立核算（共享中台、总经办等）：费用按当月销售额比例分摊给各事业部'
                  )}
                </div>
                <div style={{ fontSize: 12, color: p.mute, marginTop: 6 }}>
                  事业部单独核算收入、成本、费用和利润；下级部门都属于它，事业部不能嵌套。
                </div>
              </div>
              {canEdit && selectedDept.isBusinessUnit === 1 && (
                <Space size={10}>
                  <Button onClick={openMark}>修改开始核算月份</Button>
                  <Button onClick={unmark}>取消事业部</Button>
                </Space>
              )}
              {canEdit &&
                selectedDept.isBusinessUnit !== 1 &&
                !unitInfo.unit &&
                !unitInfo.nested && (
                  <Button type="primary" onClick={openMark}>
                    标记为事业部
                  </Button>
                )}
            </div>
          ) : loading || treeError ? null : (
            <EmptyState title="请选择左侧部门查看详情" />
          )}
        </div>
      </div>

      <Modal
        title="核算设置"
        open={shareOpen}
        onCancel={() => setShareOpen(false)}
        confirmLoading={savingShare}
        onOk={runSaveShare(saveMinShare)}
        okText="保存"
        cancelText={canEdit ? '取消' : '关闭'}
        // 没有编辑权限只能查看：页脚只留「关闭」
        footer={canEdit ? undefined : (_, { CancelBtn }) => <CancelBtn />}
        destroyOnHidden
      >
        <div style={{ fontSize: 12, color: p.mute, marginBottom: 6 }}>
          最低分摊比例
        </div>
        <InputNumber
          min={0}
          max={100}
          precision={0}
          suffix="%"
          disabled={!canEdit}
          value={minShare ?? bu.minSharePercent}
          onChange={(v) => setMinShare(v == null ? null : Number(v))}
          style={{ width: 160 }}
        />
        <div style={{ fontSize: 12, color: p.mute, marginTop: 8 }}>
          全公司统一设置，对所有事业部生效。公共费用每月按销售额比例分给各事业部，每个事业部至少承担这个比例；当月都没有销售额时平分。
          最低比例 × 事业部数不能超过 100%（当前 {bu.units.length}{' '}
          个事业部，最多 {Math.floor(100 / Math.max(bu.units.length, 1))}%）。
        </div>
      </Modal>

      <Modal
        title={
          selectedDept?.isBusinessUnit === 1
            ? '修改开始核算月份'
            : '标记为事业部'
        }
        open={markOpen}
        onCancel={() => setMarkOpen(false)}
        confirmLoading={marking}
        onOk={runMark(submitMark)}
        okText="保存"
        cancelText="取消"
        okButtonProps={{ disabled: !markMonth }}
        destroyOnHidden
      >
        <div style={{ marginBottom: 8, fontWeight: 600 }}>
          {selectedDept?.name}
        </div>
        <div style={{ fontSize: 12, color: p.mute, marginBottom: 6 }}>
          开始核算月份
        </div>
        <DatePicker
          picker="month"
          value={markMonth}
          onChange={setMarkMonth}
          allowClear={false}
          style={{ width: 200 }}
        />
        <div style={{ fontSize: 12, color: p.mute, marginTop: 8 }}>
          从这个月起参与公共费用分摊；之前的月份由其他事业部承担。
        </div>
        {!bu.enabled && selectedDept?.isBusinessUnit !== 1 && (
          <div
            style={{
              marginTop: 12,
              padding: '10px 12px',
              borderRadius: 8,
              background: p.orangeSoft,
              color: p.ink,
              fontSize: 13,
            }}
          >
            这是公司的第一个事业部：已有的客户、订单、收款、收款账户、费用、其他收入会全部归入它。
          </div>
        )}
      </Modal>

      <ModalForm
        submitter={{ searchConfig: { submitText: '保存' } }}
        name="deptEdit"
        title={isEdit ? '编辑部门' : '新增部门'}
        width={560}
        open={drawerOpen}
        onOpenChange={setDrawerOpen}
        onFinish={handleSubmit}
        modalProps={{ destroyOnHidden: true, maskClosable: false }}
        layout="vertical"
        initialValues={
          isEdit && editingDept
            ? {
                pid: editingDept.pid || undefined,
                name: editingDept.name,
                allName: editingDept.allName,
                leaderId: editingDept.leaderId || undefined,
                phone: editingDept.phone,
                sort: editingDept.sort,
                status: editingDept.status,
                remark: editingDept.remark,
              }
            : { sort: 0, status: 1 }
        }
      >
        {isEdit && (
          <div style={{ marginBottom: 24 }}>
            <div style={{ fontSize: 13, marginBottom: 8 }}>部门编码</div>
            <Input disabled aria-label="部门编码" value={editingDept?.code} />
          </div>
        )}

        {isCreateChild ? (
          <div style={{ marginBottom: 24 }}>
            <div style={{ fontSize: 13, marginBottom: 8 }}>上级部门</div>
            <Input disabled aria-label="上级部门" value={presetParentName} />
          </div>
        ) : (
          <ProFormTreeSelect
            name="pid"
            label="上级部门"
            placeholder="不选则为顶级部门"
            fieldProps={{ treeData: parentTreeSelectData, allowClear: true }}
          />
        )}

        <ProFormText
          name="name"
          label="部门简称"
          placeholder="请输入部门简称，1~64字符"
          fieldProps={{ maxLength: 64 }}
          rules={[
            {
              required: true,
              min: 1,
              max: 64,
              message: '请输入1~64字符的部门简称',
            },
          ]}
        />

        <ProFormText
          name="allName"
          label="部门全称"
          placeholder="请输入部门全称，最多128字符"
          fieldProps={{ maxLength: 128 }}
        />

        <ProFormSelect
          name="leaderId"
          label="负责人"
          placeholder="输入姓名搜索"
          fieldProps={{
            showSearch: true,
            filterOption: false,
            options: leaderOptions,
            onSearch: searchLeaders,
            notFoundContent: null,
          }}
        />

        <ProFormText
          name="phone"
          label="联系电话"
          placeholder="请输入联系电话"
          fieldProps={{ maxLength: 20 }}
        />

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
          placeholder="填写部门用途说明（选填，最长256字符）"
          fieldProps={{ rows: 3, maxLength: 256, showCount: true }}
        />
      </ModalForm>
    </>
  );
};

const Field: React.FC<{ label: string; value: React.ReactNode }> = ({
  label,
  value,
}) => {
  const { palette: p } = useAppTheme();
  return (
    <div>
      <div style={{ fontSize: 12, color: p.mute, marginBottom: 5 }}>
        {label}
      </div>
      <div
        style={{
          fontSize: 14,
          fontWeight: 600,
          color: p.ink,
        }}
      >
        {value}
      </div>
    </div>
  );
};

export default DeptPage;
