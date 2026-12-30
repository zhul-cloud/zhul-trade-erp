import { App, Button, Input, Modal, Select } from 'antd';
import { Pencil, Plus, Trash2 } from 'lucide-react';
import React, { useEffect, useState } from 'react';
import { useConfirmDanger, useDirtyClose } from '@/components/ConfirmDanger';
import { EmptyState } from '@/components/EmptyState';
import { useFieldErrors } from '@/components/FieldErrors';
import FieldLabel from '@/components/FieldLabel';
import { Pill } from '@/components/Pill';
import { IconButton } from '@/components/Shell/IconButton';
import { readBizError } from '@/pages/operations/listings/sheet/service';
import { useAppTheme } from '@/theme/AppTheme';
import { useBusy } from '@/utils/useBusy';
import type { CompanyIntro, PlatformSetting, StoreGroup } from './service';

/** 新分组、新介绍的编号：只要在这份模板里不重复 */
const newId = (() => {
  let n = 0;
  return () => {
    n += 1;
    return `${Date.now().toString(36)}-${n}`;
  };
})();

interface DialogProps<T> {
  open: boolean;
  platform: PlatformSetting;
  onClose: () => void;
  onSave: (patch: T) => Promise<unknown>;
}

/** 分组和子组的编号 → 「分组 / 子组」 */
export const groupPaths = (tree: StoreGroup[]) =>
  tree.flatMap((g) => [
    { value: g.id, label: g.name },
    ...(g.children ?? []).map((c) => ({
      value: c.id,
      label: `${g.name} / ${c.name}`,
    })),
  ]);

/** 正在输入名称的那一行：parent 为空是一级分组，id 为空是新加 */
interface Naming {
  parent?: string;
  id?: string;
  name: string;
}

/** 店内分组（原型 L17）：左边维护两级分组，右边给每个品类选一个 */
export const GroupsModal: React.FC<
  DialogProps<{ groupTree: StoreGroup[]; groupIds: Record<string, string> }>
> = ({ open, platform, onClose, onSave }) => {
  const { palette } = useAppTheme();
  const { message } = App.useApp();
  const [tree, setTree] = useState<StoreGroup[]>([]);
  const [ids, setIds] = useState<Record<string, string>>({});
  const [naming, setNaming] = useState<Naming>();
  const [dirty, setDirty] = useState(false);
  const [busy, run] = useBusy();
  useEffect(() => {
    if (!open) return;
    setTree(platform.template.groupTree);
    setIds(platform.template.groupIds);
    setNaming(undefined);
    setDirty(false);
    // 打开那一刻为准
  }, [open]);
  const close = useDirtyClose({
    open,
    onClose,
    dirty: dirty || !!naming?.name.trim(),
    what: '分组',
  });
  const change = (next: StoreGroup[]) => {
    setTree(next);
    setDirty(true);
  };
  const siblings =
    (naming?.parent
      ? tree.find((g) => g.id === naming.parent)?.children
      : tree) ?? [];
  const name = naming?.name.trim() ?? '';
  const repeated =
    !!name &&
    siblings.some(
      (g) => g.id !== naming?.id && g.name.toLowerCase() === name.toLowerCase(),
    );
  /** 把正在输入的名称放进分组；没写或重名时不放 */
  const commit = (): StoreGroup[] | undefined => {
    if (!naming) return tree;
    if (!name || repeated) return undefined;
    const put = (list: StoreGroup[]) =>
      naming.id
        ? list.map((g) => (g.id === naming.id ? { ...g, name } : g))
        : [...list, { id: newId(), name, children: [] }];
    const next = naming.parent
      ? tree.map((g) =>
          g.id === naming.parent
            ? { ...g, children: put(g.children ?? []) }
            : g,
        )
      : put(tree);
    change(next);
    setNaming(undefined);
    return next;
  };
  const remove = (g: StoreGroup, parent?: string) => {
    const gone = [g.id, ...(g.children ?? []).map((c) => c.id)];
    const using = platform.mappings.filter((m) =>
      gone.includes(ids[m.erpCategoryId]),
    );
    if (using.length > 0) {
      message.warning(
        `「${g.name}」正在使用，先给这些品类换一个分组：${using.map((m) => m.erpCategoryName).join('、')}`,
      );
      return;
    }
    change(
      parent
        ? tree.map((x) =>
            x.id === parent
              ? { ...x, children: x.children.filter((c) => c.id !== g.id) }
              : x,
          )
        : tree.filter((x) => x.id !== g.id),
    );
    if (naming?.id === g.id || naming?.parent === g.id) setNaming(undefined);
  };
  const editor = (indent: number) => (
    <div style={{ padding: `6px 12px 6px ${indent}px` }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
        <Input
          autoFocus
          value={naming?.name}
          maxLength={100}
          status={repeated ? 'error' : undefined}
          placeholder={naming?.parent ? '子组名称' : '分组名称'}
          onChange={(e) =>
            setNaming((old) => old && { ...old, name: e.target.value })
          }
          onPressEnter={commit}
          onKeyDown={(e) => {
            if (e.key === 'Escape') {
              // 只取消这一行，不关弹窗
              e.stopPropagation();
              setNaming(undefined);
            }
          }}
          aria-label={naming?.parent ? '子组名称' : '分组名称'}
        />
        <Button disabled={!name || repeated} onClick={commit}>
          确定
        </Button>
        <button
          type="button"
          className="zhul-link"
          style={{ flex: 'none' }}
          onClick={() => setNaming(undefined)}
        >
          取消
        </button>
      </div>
      {repeated && (
        <div
          role="alert"
          style={{ marginTop: 4, fontSize: 12, color: palette.redInk }}
        >
          同一级已经有这个名称
        </div>
      )}
    </div>
  );
  const line = (g: StoreGroup, parent?: string) =>
    naming?.id === g.id ? (
      <React.Fragment key={g.id}>{editor(parent ? 32 : 12)}</React.Fragment>
    ) : (
      <div
        key={g.id}
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: 4,
          minHeight: 40,
          padding: `0 8px 0 ${parent ? 32 : 12}px`,
          borderRadius: 8,
          background: parent ? undefined : palette.inset,
        }}
      >
        <span
          style={{
            flex: 1,
            minWidth: 0,
            overflowWrap: 'anywhere',
            color: palette.ink,
            fontWeight: parent ? 400 : 600,
          }}
        >
          {g.name}
        </span>
        {!parent && (
          <button
            type="button"
            className="zhul-link"
            style={{ marginInlineEnd: 4, flex: 'none' }}
            aria-label={`给 ${g.name} 添加子组`}
            onClick={() => setNaming({ parent: g.id, name: '' })}
          >
            添加子组
          </button>
        )}
        <IconButton
          size={32}
          label={`改名 ${g.name}`}
          icon={<Pencil size={16} />}
          onClick={() => setNaming({ parent, id: g.id, name: g.name })}
        />
        <IconButton
          size={32}
          label={`删除 ${g.name}`}
          icon={<Trash2 size={16} />}
          onClick={() => remove(g, parent)}
        />
      </div>
    );
  const options = groupPaths(tree);
  return (
    <Modal
      open={open}
      width={840}
      mask={{ closable: false }}
      title={`${platform.label} · 店内分组`}
      okText="保存"
      confirmLoading={busy}
      onCancel={close}
      onOk={async () => {
        const groupTree = commit();
        if (!groupTree) return;
        await run(async () => {
          try {
            await onSave({ groupTree, groupIds: ids });
            onClose();
          } catch (e) {
            message.error(readBizError(e).message);
          }
        })();
      }}
    >
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'minmax(0, 3fr) minmax(0, 2fr)',
          gap: 28,
          alignItems: 'start',
          maxHeight: '62vh',
          overflowY: 'auto',
        }}
      >
        <div style={{ display: 'grid', gap: 2 }}>
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              minHeight: 36,
              marginBottom: 6,
            }}
          >
            <b style={{ color: palette.ink }}>分组</b>
            <Button
              size="small"
              icon={<Plus size="1em" />}
              onClick={() => setNaming({ name: '' })}
            >
              添加分组
            </Button>
          </div>
          {tree.map((g) => (
            <React.Fragment key={g.id}>
              {line(g)}
              {(g.children ?? []).map((c) => line(c, g.id))}
              {naming?.parent === g.id && !naming.id && editor(32)}
            </React.Fragment>
          ))}
          {naming && !naming.id && !naming.parent && editor(12)}
          {tree.length === 0 && !naming && (
            <div style={{ color: palette.mute }}>
              还没有分组，名称和店铺后台保持一致
            </div>
          )}
        </div>
        <div style={{ display: 'grid', gap: 12 }}>
          <div style={{ display: 'flex', alignItems: 'center', minHeight: 36 }}>
            <b style={{ color: palette.ink }}>品类对应</b>
          </div>
          {platform.mappings.map((m) => (
            <div key={m.erpCategoryId}>
              <FieldLabel>{m.erpCategoryName}</FieldLabel>
              <Select
                allowClear
                showSearch={{ optionFilterProp: 'label' }}
                placeholder={
                  m.parentId && ids[m.parentId]
                    ? `用一级品类的：${options.find((o) => o.value === ids[m.parentId as number])?.label ?? ''}`
                    : '请选择'
                }
                value={ids[m.erpCategoryId]}
                onChange={(v?: string) => {
                  setIds((old) => {
                    const next = { ...old };
                    if (v) next[m.erpCategoryId] = v;
                    else delete next[m.erpCategoryId];
                    return next;
                  });
                  setDirty(true);
                }}
                options={options}
                style={{ width: '100%' }}
                aria-label={`${m.erpCategoryName} 的分组`}
              />
            </div>
          ))}
        </div>
      </div>
    </Modal>
  );
};

/** 公司介绍（原型 L18）：左边是各份介绍，右边改选中的一份；没有对应品类的用默认那份 */
export const IntrosModal: React.FC<DialogProps<{ intros: CompanyIntro[] }>> = ({
  open,
  platform,
  onClose,
  onSave,
}) => {
  const { palette } = useAppTheme();
  const { message } = App.useApp();
  const confirmDanger = useConfirmDanger();
  const [list, setList] = useState<CompanyIntro[]>([]);
  const [active, setActive] = useState<string>();
  const [dirty, setDirty] = useState(false);
  const [busy, run] = useBusy();
  useEffect(() => {
    if (!open) return;
    setList(platform.template.intros);
    setActive(platform.template.intros[0]?.id);
    setDirty(false);
    // 打开那一刻为准
  }, [open]);
  const close = useDirtyClose({ open, onClose, dirty, what: '公司介绍' });
  const current = list.find((i) => i.id === active);
  const change = (next: CompanyIntro[]) => {
    setList(next);
    setDirty(true);
  };
  const set = (patch: Partial<CompanyIntro>) =>
    change(list.map((i) => (i.id === active ? { ...i, ...patch } : i)));
  const problems = (i: CompanyIntro) => ({
    name: !i.name.trim()
      ? '请填写名称'
      : list.some((x) => x.id !== i.id && x.name.trim() === i.name.trim()) &&
        '已经有这个名称',
    text: !i.text.trim()
      ? '请填写英文正文'
      : i.text.length > 2000 && '最长 2000 个字符',
  });
  const errs = useFieldErrors(
    current ? problems(current) : {},
    `${open}-${active}`,
  );
  const categoryName = (id: number) =>
    platform.mappings.find((m) => m.erpCategoryId === id)?.erpCategoryName;
  const remove = (i: CompanyIntro) =>
    confirmDanger({
      title: `删除公司介绍「${i.name || '未命名'}」？`,
      content: '点「保存」后生效，用到它的发品单改用默认介绍。',
      onOk: () => {
        const next = list.filter((x) => x.id !== i.id);
        change(next);
        setActive(next[0]?.id);
      },
    });
  return (
    <Modal
      open={open}
      width={840}
      mask={{ closable: false }}
      title={`${platform.label} · 公司介绍`}
      okText="保存"
      confirmLoading={busy}
      onCancel={close}
      onOk={async () => {
        // 有问题的可能不是正在看的那份，切过去再提示
        const bad = list.find((i) => Object.values(problems(i)).some(Boolean));
        if (bad && bad.id !== active) {
          setActive(bad.id);
          message.warning(`「${bad.name || '未命名'}」还没填好`);
          return;
        }
        if (!errs.validate()) return;
        await run(async () => {
          try {
            await onSave({ intros: list });
            onClose();
          } catch (e) {
            message.error(readBizError(e).message);
          }
        })();
      }}
    >
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: '220px minmax(0, 1fr)',
          gap: 28,
          alignItems: 'start',
        }}
      >
        <div
          style={{
            display: 'grid',
            gap: 4,
            maxHeight: '60vh',
            overflowY: 'auto',
          }}
        >
          {list.map((i) => {
            const on = i.id === active;
            const used = i.categoryIds.map(categoryName).filter(Boolean);
            return (
              <button
                key={i.id}
                type="button"
                aria-current={on}
                onClick={() => setActive(i.id)}
                style={{
                  display: 'grid',
                  gap: 2,
                  padding: '10px 12px',
                  border: 0,
                  borderRadius: 8,
                  background: on ? palette.primarySoft : 'transparent',
                  textAlign: 'start',
                  cursor: 'pointer',
                }}
              >
                <span
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 8,
                    fontWeight: 600,
                    color: palette.ink,
                    overflowWrap: 'anywhere',
                  }}
                >
                  {i.name || '未命名'}
                  {i.fallback && <Pill tone="gray">默认</Pill>}
                </span>
                <span style={{ fontSize: 12, color: palette.mute }}>
                  {[...used, i.fallback && '其他品类']
                    .filter(Boolean)
                    .join('、') || '没有对应品类'}
                </span>
              </button>
            );
          })}
          {list.length < 20 && (
            <div style={{ marginTop: 8 }}>
              <Button
                icon={<Plus size="1em" />}
                onClick={() => {
                  const id = newId();
                  change([
                    ...list,
                    {
                      id,
                      name: '',
                      categoryIds: [],
                      text: '',
                      fallback: list.length === 0,
                    },
                  ]);
                  setActive(id);
                }}
              >
                添加介绍
              </Button>
            </div>
          )}
        </div>
        {current ? (
          <div style={{ display: 'grid', gap: 16 }}>
            <div>
              <FieldLabel required>名称</FieldLabel>
              <Input
                value={current.name}
                maxLength={50}
                status={errs.status('name')}
                placeholder="如 变频器介绍"
                onChange={(e) => set({ name: e.target.value })}
                aria-label="名称"
              />
              {errs.error('name')}
            </div>
            <div>
              <FieldLabel>适用品类</FieldLabel>
              <Select
                mode="multiple"
                value={current.categoryIds}
                onChange={(categoryIds) => set({ categoryIds })}
                placeholder={
                  current.fallback ? '没有对应的品类都用这份' : '请选择'
                }
                // 一个品类只对应一份，已被别的介绍用掉的不能选
                options={platform.mappings.map((m) => {
                  const other = list.find(
                    (i) =>
                      i.id !== current.id &&
                      i.categoryIds.includes(m.erpCategoryId),
                  );
                  return {
                    value: m.erpCategoryId,
                    label: other
                      ? `${m.erpCategoryName}（已用「${other.name || '未命名'}」）`
                      : m.erpCategoryName,
                    disabled: !!other,
                  };
                })}
                optionFilterProp="label"
                style={{ width: '100%' }}
                aria-label="适用品类"
              />
            </div>
            <div>
              <FieldLabel required>英文正文</FieldLabel>
              <Input.TextArea
                autoSize={{ minRows: 8, maxRows: 14 }}
                value={current.text}
                count={{ show: true, max: 2000 }}
                status={errs.status('text')}
                onChange={(e) => set({ text: e.target.value })}
                aria-label="英文正文"
              />
              {errs.error('text')}
            </div>
            <div style={{ display: 'flex', gap: 20 }}>
              {!current.fallback && (
                <button
                  type="button"
                  className="zhul-link"
                  onClick={() =>
                    change(
                      list.map((i) => ({ ...i, fallback: i.id === active })),
                    )
                  }
                >
                  设为默认
                </button>
              )}
              {(!current.fallback || list.length === 1) && (
                <button
                  type="button"
                  className="zhul-link"
                  onClick={() => remove(current)}
                >
                  删除
                </button>
              )}
              {current.fallback && list.length > 1 && (
                <span style={{ fontSize: 13, color: palette.mute }}>
                  默认的不能删除，先把另一份设为默认
                </span>
              )}
            </div>
          </div>
        ) : (
          <EmptyState title="还没有公司介绍" />
        )}
      </div>
    </Modal>
  );
};
