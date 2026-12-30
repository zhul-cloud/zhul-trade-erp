import type { TableColumnsType } from 'antd';
import {
  App,
  AutoComplete,
  Button,
  Input,
  InputNumber,
  Modal,
  Select,
  Switch,
  Table,
} from 'antd';
import { Pencil, Plus } from 'lucide-react';
import React, { useCallback, useEffect, useState } from 'react';
import { useConfirmDanger, useDirtyClose } from '@/components/ConfirmDanger';
import { tableEmpty } from '@/components/EmptyState';
import { useFieldErrors } from '@/components/FieldErrors';
import FieldLabel from '@/components/FieldLabel';
import { MoreActions } from '@/components/ListLayout';
import { Pill } from '@/components/Pill';
import { RowActions, rowActionsWidth } from '@/components/RowActions';
import { SheetCard } from '@/pages/operations/listings/sheet/cards';
import { readBizError } from '@/pages/operations/listings/sheet/service';
import { ErrorHint } from '@/pages/product/components/EmptyHint';
import { type CategoryOption, categoryApi } from '@/pages/product/service';
import { useAppTheme } from '@/theme/AppTheme';
import { categoryLabel } from '@/utils/categoryName';
import { liveRequests } from '@/utils/liveRequests';
import { tableScrollX } from '@/utils/tableScroll';
import { useBusy } from '@/utils/useBusy';
import {
  type AttributeControl,
  type AttributeSource,
  type CategoryMapping,
  type ListingSetting,
  type PlatformAttribute,
  type PlatformSetting,
  settingApi,
} from './service';

const CONTROLS: { value: AttributeControl; label: string }[] = [
  { value: 'single', label: '单选' },
  { value: 'multiple', label: '多选' },
  { value: 'text', label: '文本' },
];
const SOURCES: { value: AttributeSource; label: string }[] = [
  { value: 'spec', label: '商品规格' },
  { value: 'model', label: '型号' },
  { value: 'brand', label: '品牌（没有授权填 Original 或 Other）' },
  { value: 'origin', label: '原产地' },
  { value: 'condition', label: '成色' },
];

const optionText = (a: PlatformAttribute) => {
  const on = a.options.filter((o) => !o.disabled);
  if (on.length === 0) return '—';
  const head = on
    .slice(0, 3)
    .map((o) => o.value)
    .join('、');
  return on.length > 3 ? `${head}… 共 ${on.length} 项` : head;
};

/** 一行一个选项；原来停用的保留为停用，删掉的已有选项改为停用，已审核的发品单能找到原文 */
export const mergeOptions = (
  text: string,
  before: PlatformAttribute['options'],
) => {
  const on = [
    ...new Set(
      text
        .split('\n')
        .map((v) => v.trim())
        .filter(Boolean),
    ),
  ];
  return [
    ...on.map((value) => ({ value, disabled: false })),
    ...before
      .filter((o) => !on.includes(o.value))
      .map((o) => ({ value: o.value, disabled: true })),
  ];
};

const EMPTY: PlatformAttribute = {
  label: '',
  control: 'single',
  required: false,
  options: [],
  sourceType: 'spec',
};

const AttributeModal: React.FC<{
  value?: PlatformAttribute;
  onClose: () => void;
  onSave: (a: PlatformAttribute) => Promise<unknown>;
  onRemove: (a: PlatformAttribute) => void;
}> = ({ value, onClose, onSave, onRemove }) => {
  const { palette } = useAppTheme();
  const { message } = App.useApp();
  const [d, setD] = useState<PlatformAttribute>(EMPTY);
  const [options, setOptions] = useState('');
  const [dirty, setDirty] = useState(false);
  const [busy, run] = useBusy();
  useEffect(() => {
    if (!value) return;
    setD(value);
    setOptions(
      value.options
        .filter((o) => !o.disabled)
        .map((o) => o.value)
        .join('\n'),
    );
    setDirty(false);
  }, [value]);
  const set = (patch: Partial<PlatformAttribute>) => {
    setD((old) => ({ ...old, ...patch }));
    setDirty(true);
  };
  const text = d.control === 'text';
  const errs = useFieldErrors(
    {
      label: !d.label.trim() && '请填写属性名称',
      options: !text && !options.trim() && '至少填一个选项',
    },
    value,
  );
  const close = useDirtyClose({
    open: !!value,
    onClose,
    dirty,
    what: '属性',
  });
  const stopped = mergeOptions(options, d.options).filter((o) => o.disabled);
  return (
    <Modal
      open={!!value}
      width={640}
      mask={{ closable: false }}
      title={value?.id ? '修改属性' : '添加属性'}
      onCancel={close}
      footer={
        <div style={{ display: 'flex', gap: 8 }}>
          {value?.id && (
            <Button danger disabled={busy} onClick={() => onRemove(value)}>
              删除属性
            </Button>
          )}
          <span style={{ flex: 1 }} />
          <Button onClick={close}>取消</Button>
          <Button
            type="primary"
            loading={busy}
            onClick={async () => {
              if (!errs.validate()) return;
              await run(async () => {
                try {
                  await onSave({
                    ...d,
                    label: d.label.trim(),
                    options: text ? [] : mergeOptions(options, d.options),
                    maxLength: text ? d.maxLength : null,
                  });
                } catch (e) {
                  message.error(readBizError(e).message);
                }
              })();
            }}
          >
            保存
          </Button>
        </div>
      }
    >
      <div style={{ display: 'grid', gap: 16 }}>
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'minmax(0, 1fr) 140px 90px',
            gap: 16,
          }}
        >
          <div>
            <FieldLabel required>属性名称</FieldLabel>
            <Input
              value={d.label}
              maxLength={60}
              status={errs.status('label')}
              placeholder="照平台页面上的写"
              onChange={(e) => set({ label: e.target.value })}
              aria-label="属性名称"
            />
            {errs.error('label')}
          </div>
          <div>
            <FieldLabel required>填法</FieldLabel>
            <Select
              value={d.control}
              options={CONTROLS}
              onChange={(control) => set({ control })}
              style={{ width: '100%' }}
              aria-label="填法"
            />
          </div>
          <div>
            <FieldLabel>平台必填</FieldLabel>
            <div style={{ display: 'flex', alignItems: 'center', height: 40 }}>
              <Switch
                checked={d.required}
                onChange={(required) => set({ required })}
                aria-label="平台必填"
              />
            </div>
          </div>
        </div>
        <div>
          <FieldLabel required>内容从哪里来</FieldLabel>
          <Select
            value={d.sourceType}
            options={SOURCES}
            onChange={(sourceType) => set({ sourceType })}
            style={{ width: '100%' }}
            aria-label="内容从哪里来"
          />
        </div>
        {d.sourceType === 'spec' && (
          <div>
            <FieldLabel hint="多个用逗号分开，按顺序找">
              对应商品规格
            </FieldLabel>
            <Input
              value={d.matchSpecs ?? ''}
              maxLength={500}
              placeholder="如：额定功率, Rated Power"
              onChange={(e) => set({ matchSpecs: e.target.value })}
              aria-label="对应商品规格"
            />
          </div>
        )}
        {text ? (
          <div>
            <FieldLabel>字数上限</FieldLabel>
            <InputNumber
              min={1}
              precision={0}
              value={d.maxLength ?? undefined}
              onChange={(v) => set({ maxLength: v })}
              style={{ width: 160 }}
              aria-label="字数上限"
            />
          </div>
        ) : (
          <div>
            <FieldLabel required hint="一行一个，照平台原文，不改大小写和空格">
              选项
            </FieldLabel>
            <Input.TextArea
              autoSize={{ minRows: 5, maxRows: 14 }}
              value={options}
              status={errs.status('options')}
              onChange={(e) => {
                setOptions(e.target.value);
                setDirty(true);
              }}
              aria-label="选项"
            />
            {errs.error('options')}
            {stopped.length > 0 && (
              <div style={{ marginTop: 8, fontSize: 13, color: palette.mute }}>
                已停用：
                {stopped
                  .slice(0, 10)
                  .map((o) => o.value)
                  .join('、')}
                {stopped.length > 10 && ` 等 ${stopped.length} 项`}
                。用到它们、还没发布的发品单会退回重新审核。
              </div>
            )}
          </div>
        )}
        <div>
          <FieldLabel hint="审核时在修改框里显示">填写说明（选填）</FieldLabel>
          <Input
            value={d.hint ?? ''}
            maxLength={300}
            onChange={(e) => set({ hint: e.target.value })}
            aria-label="填写说明"
          />
        </div>
      </div>
    </Modal>
  );
};

const isTop = (c: { parentId?: number | null }) => !c.parentId;

/** 一级后面跟着它的二级 */
const asTree = (list: CategoryOption[]) => {
  const tops = list.filter(isTop);
  return tops.flatMap((t) => [t, ...list.filter((c) => c.parentId === t.id)]);
};

/** 给品类选平台类目；路径没有时直接输入新建 */
const MappingModal: React.FC<{
  open: boolean;
  platform: PlatformSetting;
  /** 改已有品类的类目；不传为添加品类 */
  mapping?: CategoryMapping;
  onClose: () => void;
  onDone: () => void;
}> = ({ open, platform, mapping, onClose, onDone }) => {
  const { palette } = useAppTheme();
  const { message } = App.useApp();
  const [options, setOptions] = useState<CategoryOption[]>([]);
  const [erpId, setErpId] = useState<number>();
  const [path, setPath] = useState('');
  const [busy, run] = useBusy();
  useEffect(() => {
    if (!open) return;
    setErpId(mapping?.erpCategoryId);
    setPath(
      platform.categories.find((c) => c.id === mapping?.categoryId)?.path ?? '',
    );
    if (!mapping)
      categoryApi
        .options(0)
        .then((list) => setOptions(asTree(list)))
        .catch((e) => message.error(readBizError(e).message));
    // 打开那一刻为准
  }, [open]);
  const errs = useFieldErrors(
    {
      erp: !erpId && '请选择品类',
      path: !path.trim() && '请填写平台类目',
    },
    open,
  );
  const found = platform.categories.find((c) => c.path === path.trim());
  return (
    <Modal
      open={open}
      width={560}
      title={mapping ? `${mapping.erpCategoryName}：改平台类目` : '添加品类'}
      okText="保存"
      confirmLoading={busy}
      onCancel={onClose}
      onOk={async () => {
        if (!errs.validate() || !erpId) return;
        await run(async () => {
          try {
            const id =
              found?.id ??
              (await settingApi.addCategory(platform.platform, path.trim()));
            await settingApi.map(platform.platform, erpId, id);
            onDone();
          } catch (e) {
            message.error(readBizError(e).message);
          }
        })();
      }}
    >
      <div style={{ display: 'grid', gap: 16 }}>
        {!mapping && (
          <div>
            <FieldLabel required>品类</FieldLabel>
            <Select
              showSearch={{ optionFilterProp: 'label' }}
              value={erpId}
              status={errs.status('erp')}
              onChange={setErpId}
              placeholder="选择一级或二级品类"
              optionRender={(o) => (
                <span style={{ paddingInlineStart: o.data.top ? 0 : 20 }}>
                  {o.label}
                </span>
              )}
              options={options
                .map((c) => ({
                  value: c.id,
                  label: categoryLabel(c),
                  top: isTop(c),
                  disabled: platform.mappings.some(
                    (m) => m.erpCategoryId === c.id && m.categoryId,
                  ),
                }))
                // 已设过的一级留着当分组看，不能再选
                .filter((o) => o.top || !o.disabled)}
              style={{ width: '100%' }}
              aria-label="品类"
            />
            {errs.error('erp')}
            <div style={{ marginTop: 8, fontSize: 13, color: palette.mute }}>
              选一级品类时，下面没有单独设置的二级品类都用它
            </div>
          </div>
        )}
        <div>
          <FieldLabel required hint="照平台原文，层级用 / 分开">
            {platform.label}类目
          </FieldLabel>
          <AutoComplete
            value={path}
            status={errs.status('path')}
            onChange={setPath}
            options={platform.categories.map((c) => ({ value: c.path }))}
            showSearch={{
              filterOption: (v, o) =>
                String(o?.value).toLowerCase().includes(v.toLowerCase()),
            }}
            placeholder="选已有的，或输入新的"
            style={{ width: '100%' }}
            aria-label="平台类目"
          />
          {errs.error('path')}
          {path.trim() && !found && (
            <div style={{ marginTop: 8, fontSize: 13, color: palette.mute }}>
              新类目，保存后要添加属性才能生成发品单
            </div>
          )}
        </div>
      </div>
    </Modal>
  );
};

/** 类目与属性（原型 L10）：左边品类对应，右边这个平台类目的属性表 */
export const CategoryTab: React.FC<{
  data: ListingSetting;
  platform: string;
  onPlatform: (p: string) => void;
  focus?: number;
  onChanged: () => Promise<unknown>;
}> = ({ data, platform, onPlatform, focus, onChanged }) => {
  const { palette } = useAppTheme();
  const { message } = App.useApp();
  const confirm = useConfirmDanger();
  const p =
    data.platforms.find((x) => x.platform === platform) ?? data.platforms[0];
  const [erpId, setErpId] = useState<number>();
  const [rows, setRows] = useState<PlatformAttribute[]>();
  const [error, setError] = useState<string>();
  const [editing, setEditing] = useState<PlatformAttribute>();
  const [mapping, setMapping] = useState<{ value?: CategoryMapping }>();
  useEffect(() => {
    if (focus) setErpId(focus);
  }, [focus]);
  const current =
    p.mappings.find((m) => m.erpCategoryId === erpId) ?? p.mappings[0];
  const category = p.categories.find((c) => c.id === current?.categoryId);
  const own = p.mappings.filter((m) => m.parentId === current?.erpCategoryId);
  // 没填路径的是等运营补的空位：先选平台类目，再加属性
  const categoryId = category?.path ? category.id : undefined;
  const load = useCallback(() => {
    const { live, cancel } = liveRequests();
    setRows(undefined);
    setError(undefined);
    if (categoryId)
      live(settingApi.attributes(categoryId))
        .then(setRows)
        .catch((e) => setError(readBizError(e).message));
    return cancel;
  }, [categoryId]);
  useEffect(() => load(), [load]);

  const columns: TableColumnsType<PlatformAttribute> = [
    {
      title: '平台属性',
      dataIndex: 'label',
      width: 150,
      render: (v: string, a) => (
        <span style={{ fontWeight: 600, color: palette.ink }}>
          {a.required && <span style={{ color: palette.red }}>* </span>}
          {v}
        </span>
      ),
    },
    {
      title: '填法',
      dataIndex: 'control',
      width: 70,
      render: (v) => CONTROLS.find((c) => c.value === v)?.label,
    },
    {
      title: '选项',
      key: 'options',
      width: 260,
      render: (_, a) => optionText(a),
    },
    {
      title: '内容来源',
      key: 'source',
      width: 190,
      render: (_, a) => (
        <span style={{ color: palette.sub }}>
          {a.sourceType === 'spec'
            ? a.matchSpecs?.split(/[,，]\s*/).join('、') || '由 AI 从规格里找'
            : SOURCES.find((s) => s.value === a.sourceType)?.label}
        </span>
      ),
    },
    {
      title: '操作',
      key: 'actions',
      width: rowActionsWidth(1),
      align: 'right',
      hidden: !data.canEdit,
      render: (_, a) => (
        <RowActions
          inline={[
            {
              key: 'edit',
              label: `修改 ${a.label}`,
              icon: <Pencil size={18} />,
              onClick: () => setEditing(a),
            },
          ]}
        />
      ),
    },
  ];

  return (
    <div
      style={{
        display: 'grid',
        gridTemplateColumns: '320px minmax(0, 1fr)',
        gap: 16,
        alignItems: 'start',
      }}
    >
      <SheetCard
        title="品类对应"
        extra={
          <Select
            value={p.platform}
            onChange={onPlatform}
            options={data.platforms.map((x) => ({
              value: x.platform,
              label: x.label,
            }))}
            style={{ width: 130 }}
            aria-label="平台"
          />
        }
      >
        <div style={{ display: 'grid', gap: 4, padding: '0 12px 8px' }}>
          {p.mappings.map((m) => {
            const c = p.categories.find((x) => x.id === m.categoryId);
            const on = m.erpCategoryId === current?.erpCategoryId;
            const nested = p.mappings.some(
              (x) => x.erpCategoryId === m.parentId,
            );
            return (
              <button
                key={m.erpCategoryId}
                type="button"
                aria-pressed={on}
                onClick={() => setErpId(m.erpCategoryId)}
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'minmax(0, 1fr) auto',
                  gap: '4px 8px',
                  padding: '10px 12px',
                  paddingInlineStart: nested ? 32 : 12,
                  border: 0,
                  borderRadius: 8,
                  background: on ? palette.primarySoft : 'transparent',
                  textAlign: 'start',
                  cursor: 'pointer',
                }}
              >
                <span
                  style={{ fontWeight: on ? 600 : 400, color: palette.ink }}
                >
                  {m.erpCategoryName}
                </span>
                {c?.ready ? (
                  <Pill tone="gray">{c.attributeCount} 项</Pill>
                ) : (
                  <Pill tone="orange">待补</Pill>
                )}
                <span
                  style={{
                    gridColumn: '1 / -1',
                    fontSize: 12,
                    color: palette.mute,
                    overflowWrap: 'anywhere',
                  }}
                >
                  {c?.path || '还没有选平台类目'}
                </span>
              </button>
            );
          })}
          {p.mappings.length === 0 && (
            <div style={{ padding: 12, color: palette.mute }}>
              还没有品类，添加后才会生成发品单
            </div>
          )}
          {data.canEdit && (
            <div style={{ paddingTop: 8 }}>
              <Button icon={<Plus size="1em" />} onClick={() => setMapping({})}>
                添加品类
              </Button>
            </div>
          )}
        </div>
      </SheetCard>
      {current && (
        <SheetCard
          title={current.erpCategoryName}
          meta={
            isTop(current)
              ? `用于这个一级品类下的全部商品${
                  own.length
                    ? `，单独设置的「${own.map((m) => m.erpCategoryName).join('」「')}」除外`
                    : ''
                }`
              : category?.path || '还没有选平台类目'
          }
          extra={
            data.canEdit && (
              <>
                <Button onClick={() => setMapping({ value: current })}>
                  {category?.path ? '改类目' : '选类目'}
                </Button>
                {categoryId && (
                  <Button
                    icon={<Plus size="1em" />}
                    onClick={() => setEditing({ ...EMPTY })}
                  >
                    添加属性
                  </Button>
                )}
                <MoreActions
                  items={[
                    {
                      key: 'unmap',
                      label: '不再生成发品单',
                      danger: true,
                    },
                  ]}
                  onClick={() =>
                    confirm({
                      title: `${current.erpCategoryName}不再生成发品单？`,
                      content: `${p.label}上这个品类改回复制助手，属性表保留。`,
                      okText: '确定',
                      onOk: async () => {
                        try {
                          await settingApi.map(
                            p.platform,
                            current.erpCategoryId,
                          );
                          await onChanged();
                        } catch (e) {
                          message.error(readBizError(e).message);
                        }
                      },
                    })
                  }
                />
              </>
            )
          }
        >
          {error ? (
            <ErrorHint message={error} onRetry={load} />
          ) : (
            <Table<PlatformAttribute>
              rowKey="id"
              columns={columns}
              dataSource={rows}
              loading={!!categoryId && !rows}
              pagination={false}
              scroll={{ x: tableScrollX(columns) }}
              locale={{
                emptyText: tableEmpty(
                  categoryId
                    ? '还没有属性，照平台发品页面上的字段逐个添加'
                    : '还没有选平台类目，选好后再添加属性',
                  !!categoryId && !rows,
                ),
              }}
            />
          )}
        </SheetCard>
      )}
      <AttributeModal
        value={editing}
        onClose={() => setEditing(undefined)}
        onSave={async (a) => {
          if (!categoryId) return;
          setRows(await settingApi.saveAttribute(categoryId, a));
          setEditing(undefined);
          message.success('已保存');
          await onChanged();
        }}
        onRemove={(a) =>
          confirm({
            title: `删除属性「${a.label}」？`,
            content: '以后的发品单不再填这一项。',
            onOk: async () => {
              if (!categoryId || !a.id) return;
              try {
                setRows(await settingApi.removeAttribute(categoryId, a.id));
                setEditing(undefined);
                await onChanged();
              } catch (e) {
                message.error(readBizError(e).message);
              }
            },
          })
        }
      />
      <MappingModal
        open={!!mapping}
        platform={p}
        mapping={mapping?.value}
        onClose={() => setMapping(undefined)}
        onDone={async () => {
          setMapping(undefined);
          message.success('已保存');
          await onChanged();
        }}
      />
    </div>
  );
};
