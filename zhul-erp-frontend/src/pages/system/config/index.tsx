import { useAccess } from '@umijs/max';
import { App, Button, Input, InputNumber, Switch } from 'antd';
import { Copy, Plus, Search, Trash2 } from 'lucide-react';
import React, { useCallback, useEffect, useState } from 'react';
import { useConfirmDanger } from '@/components/ConfirmDanger';
import { useCopy } from '@/components/CopyText';
import EllipsisText from '@/components/EllipsisText';
import { EmptyState, ErrorState, TableSkeleton } from '@/components/EmptyState';
import { FormSections, useFormSection } from '@/components/FormSections';
import { HighlightText } from '@/components/HighlightText';
import {
  HelpTip,
  MoreActions,
  PageHeader,
  Panel,
} from '@/components/ListLayout';
import { Pill } from '@/components/Pill';
import { SettingEdit } from '@/components/SettingEdit';
import { useUndoMessage } from '@/components/UndoMessage';
import { formatShortTime, useUserName } from '@/components/UserName';
import { readBizError } from '@/pages/crm/opportunity/service';
import { useAppTheme } from '@/theme/AppTheme';
import { MONO_FONT } from '@/theme/fonts';
import { useLatestRequest } from '@/utils/liveRequests';
import { isPlatformAccount } from '@/utils/platform';
import { ConfigEditDialog, CreateConfigDialog } from './dialogs';
import {
  checkGrade,
  GradeSegmentsInput,
  gradeHint,
  isGradeKey,
} from './gradeConfig';
import type { ConfigItem } from './service';
import { deleteConfig, getConfigs, updateConfigValue } from './service';
import {
  type ConfigSection,
  checkLimit,
  displayValue,
  editKind,
  filterConfigs,
  groupConfigs,
  isImageConfig,
  isLimitKey,
  keyOnlyHit,
  needsRestart,
  userModified,
  valueUnit,
} from './settings';

/** 页头帮助：平台的值是各公司的默认值，公司修改另存本公司一份（ConfigServiceImpl.updateValue）；外观租户看不到也不能改 */
const PAGE_HELP =
  '平台设的值是各公司的默认值，公司修改后只影响本公司；\n系统名称、Logo 等外观由平台统一设置';

/**
 * 帮助图标里只放配置键，可复制。写成返回元素的函数、在行内直接调用（不包成组件）：
 * HelpTip 从 title 的子节点里取文字做按钮的描述（aria-describedby），包成组件就取不到，读屏听不到配置键。
 * 复制只是鼠标用户的便捷功能：浮层随焦点离开图标关闭，键盘进不去；键盘、读屏用户从按钮描述里听到配置键
 */
const keyTip = (configKey: string, copy: (text: string) => void) => (
  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
    配置键：<span className="num">{configKey}</span>
    <button
      type="button"
      aria-label="复制配置键"
      title="复制"
      onClick={() => copy(configKey)}
      style={{
        display: 'inline-flex',
        padding: 2,
        border: 0,
        background: 'transparent',
        color: 'inherit',
        cursor: 'pointer',
      }}
    >
      <Copy size={12} aria-hidden />
    </button>
  </span>
);

/** 「谁 · 什么时候改的」：只给有人改过的项（初始化写入的不算） */
const ModifiedBy: React.FC<{ item: ConfigItem }> = ({ item }) => {
  const { palette: p } = useAppTheme();
  const name = useUserName(item.updateBy);
  return (
    <div style={{ fontSize: 12, lineHeight: '20px', color: p.mute }}>
      {name} · <span className="num">{formatShortTime(item.updateTime)}</span>{' '}
      修改
    </div>
  );
};

/** 普通值：点「修改」在小浮层里改；经营等级按段输入，整数带单位，加密项重新输入 */
const ValueEdit: React.FC<{ item: ConfigItem; onSaved: () => void }> = ({
  item,
  onSaved,
}) => {
  const { palette: p } = useAppTheme();
  const { message } = App.useApp();
  const [draft, setDraft] = useState('');
  const key = item.configKey;
  const grade = isGradeKey(key);
  const encrypted = item.isEncrypted === 1;
  const limit = isLimitKey(key);
  const error = grade
    ? checkGrade(key, draft)
    : limit
      ? checkLimit(draft)
      : undefined;
  const hint = error ? (
    <span style={{ color: p.redInk }}>{error}</span>
  ) : grade ? (
    gradeHint(key)
  ) : needsRestart(item.remark) ? (
    '该配置修改后需重启服务生效'
  ) : undefined;
  const label = item.configName;
  return (
    <SettingEdit
      ink
      placement="bottomRight"
      width={grade ? 440 : item.configType === 'INTEGER' || limit ? 280 : 360}
      title={`修改${label}`}
      hint={hint}
      onOpen={() => setDraft(encrypted ? '' : (item.configValue ?? ''))}
      saveDisabled={
        !draft.trim() || (!encrypted && draft === item.configValue) || !!error
      }
      onSave={async () => {
        try {
          await updateConfigValue(item.id, draft);
          message.success('保存成功');
          onSaved();
          return true;
        } catch {
          // 请求层已按后端原因提示，留在浮层里改（UI-139 C6）
          return false;
        }
      }}
    >
      {grade ? (
        <GradeSegmentsInput configKey={key} value={draft} onChange={setDraft} />
      ) : item.configType === 'INTEGER' ? (
        <InputNumber
          aria-label={label}
          autoFocus
          precision={0}
          style={{ width: '100%' }}
          suffix={valueUnit(item)}
          value={
            draft === '' || !Number.isFinite(Number(draft))
              ? null
              : Number(draft)
          }
          onChange={(v) => setDraft(v == null ? '' : String(v))}
        />
      ) : limit ? (
        <Input
          aria-label={label}
          autoFocus
          inputMode="decimal"
          maxLength={12}
          status={error ? 'error' : undefined}
          suffix={valueUnit(item)}
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
        />
      ) : encrypted ? (
        <Input.Password
          aria-label={label}
          autoFocus
          maxLength={4096}
          placeholder={
            item.configValue ? '已设置，修改请重新输入' : '请输入配置值'
          }
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
        />
      ) : (
        <Input.TextArea
          aria-label={label}
          autoFocus
          autoSize={{ minRows: 1, maxRows: 6 }}
          maxLength={4096}
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
        />
      )}
    </SettingEdit>
  );
};

/** 一项设置：左边名称、说明、谁改的；右边格式化后的值和「修改」（或开关） */
const SettingRow: React.FC<{
  item: ConfigItem;
  keyword: string;
  first: boolean;
  canEdit: boolean;
  canDelete: boolean;
  busy: boolean;
  onToggle: (item: ConfigItem, on: boolean) => void;
  onSaved: () => void;
  onDialog: (item: ConfigItem) => void;
  onDelete: (item: ConfigItem) => void;
}> = ({
  item,
  keyword,
  first,
  canEdit,
  canDelete,
  busy,
  onToggle,
  onSaved,
  onDialog,
  onDelete,
}) => {
  const { palette: p } = useAppTheme();
  const copy = useCopy();
  const kind = editKind(item);
  const image = isImageConfig(item);
  const value = displayValue(item);
  const on = item.configValue === 'true';
  const numeric =
    item.configType === 'INTEGER' ||
    isLimitKey(item.configKey) ||
    isGradeKey(item.configKey);
  // 图片已设置叫「更换」，还没有叫「设置」
  const dialogVerb = image ? (value ? '更换' : '设置') : '修改';
  const textBtn: React.CSSProperties = {
    paddingInline: 6,
    fontSize: 13,
    color: p.ink,
  };

  let shown: React.ReactNode;
  if (kind === 'switch') {
    shown = canEdit ? (
      <Switch
        aria-label={item.configName}
        checked={on}
        loading={busy}
        onChange={(v) => onToggle(item, v)}
      />
    ) : (
      <span style={{ fontSize: 14, color: p.ink }}>{on ? '开启' : '关闭'}</span>
    );
  } else if (image && value) {
    shown = (
      <span
        style={{
          width: 40,
          height: 40,
          flex: 'none',
          borderRadius: 8,
          overflow: 'hidden',
          background: p.inset,
          border: `1px solid ${p.hairline}`,
          display: 'grid',
          placeItems: 'center',
        }}
      >
        <img
          src={value}
          alt={item.configName}
          style={{ maxWidth: '100%', maxHeight: '100%', objectFit: 'contain' }}
        />
      </span>
    );
  } else if (value === undefined) {
    shown = <span style={{ fontSize: 14, color: p.mute }}>未设置</span>;
  } else {
    shown = (
      <span
        className={numeric ? 'num' : undefined}
        // 块级、可收缩：行内元素里的两行折行不生效，长值会被硬截掉（经营等级分界，UI-139 第 8 批实测）
        style={{
          display: 'block',
          flex: '0 1 auto',
          minWidth: 0,
          fontSize: 14,
          color: p.ink,
          textAlign: 'right',
        }}
      >
        <EllipsisText
          text={value}
          lines={2}
          style={
            item.configType === 'JSON' ? { fontFamily: MONO_FONT } : undefined
          }
        />
      </span>
    );
  }

  return (
    <div
      style={{
        display: 'flex',
        alignItems: 'flex-start',
        gap: 24,
        padding: '14px 0',
        borderTop: first ? undefined : `1px solid ${p.hairline}`,
      }}
    >
      <div style={{ flex: 1, minWidth: 0 }}>
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            flexWrap: 'wrap',
            gap: 6,
            minHeight: 22,
          }}
        >
          <span style={{ fontSize: 14, fontWeight: 600, color: p.ink }}>
            <HighlightText text={item.configName} keyword={keyword} />
          </span>
          <HelpTip
            label={`${item.configName}的配置键`}
            title={keyTip(item.configKey, copy)}
          />
          {needsRestart(item.remark) && <Pill tone="gray">重启后生效</Pill>}
        </div>
        {item.remark && (
          <div
            style={{
              marginTop: 2,
              fontSize: 13,
              lineHeight: '20px',
              color: p.mute,
            }}
          >
            <HighlightText text={item.remark} keyword={keyword} />
          </div>
        )}
        {keyOnlyHit(item, keyword) && (
          <div style={{ fontSize: 12, lineHeight: '20px', color: p.mute }}>
            配置键：
            <span className="num">
              <HighlightText text={item.configKey} keyword={keyword} />
            </span>
          </div>
        )}
        {userModified(item) && <ModifiedBy item={item} />}
      </div>
      <div
        style={{
          flex: '0 1 320px',
          minWidth: 0,
          display: 'flex',
          justifyContent: 'flex-end',
          alignItems: 'flex-start',
          gap: 8,
        }}
      >
        {shown}
        {canEdit && kind === 'popover' && (
          <ValueEdit item={item} onSaved={onSaved} />
        )}
        {canEdit && kind === 'dialog' && (
          <Button
            type="text"
            size="small"
            style={textBtn}
            aria-label={`${dialogVerb}${item.configName}`}
            onClick={() => onDialog(item)}
          >
            {dialogVerb}
          </Button>
        )}
        {canDelete && item.isBuiltin !== 1 && item.own && (
          <MoreActions
            label={`更多操作：${item.configName}`}
            items={[
              {
                key: 'delete',
                label: '删除',
                icon: <Trash2 size={16} />,
                danger: true,
              },
            ]}
            onClick={() => onDelete(item)}
          />
        )}
      </div>
    </div>
  );
};

/** 一节（一个分组）：登记进分区目录，标题后写项数（搜索时为命中数） */
const SettingSection: React.FC<
  {
    section: ConfigSection;
  } & Omit<
    React.ComponentProps<typeof SettingRow>,
    'item' | 'first' | 'busy'
  > & { busyKey?: string }
> = ({ section, busyKey, ...rest }) => {
  const { palette: p } = useAppTheme();
  const anchor = useFormSection<HTMLElement>(section.title);
  const id = `config-section-${section.title}`;
  return (
    <section
      ref={anchor.ref}
      {...anchor.props}
      className="zhul-card"
      aria-labelledby={id}
      style={{ padding: '16px 24px 2px', marginBottom: 16 }}
    >
      <div style={{ display: 'flex', alignItems: 'baseline', gap: 8 }}>
        <h2
          id={id}
          style={{ margin: 0, fontSize: 16, fontWeight: 600, color: p.ink }}
        >
          {section.title}
        </h2>
        <span className="num" style={{ fontSize: 13, color: p.mute }}>
          {section.items.length}
        </span>
      </div>
      {section.items.map((item, i) => (
        <SettingRow
          key={item.configKey}
          item={item}
          first={i === 0}
          busy={busyKey === item.configKey}
          {...rest}
        />
      ))}
    </section>
  );
};

/**
 * 系统配置（UI-139 第 8 批，原型 R56）：分组设置页。左侧分区目录（FormSections），右侧按分组成节、不分页；
 * 普通值点「修改」就地改，是非类直接拨开关（提示里可撤销），JSON 与图片开弹窗；搜索在页内过滤并高亮命中。
 */
const ConfigPage: React.FC = () => {
  const { palette: p } = useAppTheme();
  const { message } = App.useApp();
  const confirmDanger = useConfirmDanger();
  const undoMessage = useUndoMessage();
  const access = useAccess() as Record<string, unknown>;
  const canEdit = !!access['system:config:edit'];
  const canDelete = !!access['system:config:delete'];
  // 新增自定义配置只给平台管理员（平台账号且有新增权限）
  const canAdd = !!access['system:config:add'] && isPlatformAccount();

  const [list, setList] = useState<ConfigItem[]>();
  const [error, setError] = useState<string>();
  const [keyword, setKeyword] = useState('');
  // 按配置键记：公司第一次拨平台模板的开关时另存本公司副本，id 会变，撤销时按 id 就对不上这一行
  const [busyKey, setBusyKey] = useState<string>();
  const [dialogItem, setDialogItem] = useState<ConfigItem | null>(null);
  const [createOpen, setCreateOpen] = useState(false);
  const latest = useLatestRequest();

  const load = useCallback(async () => {
    const current = latest();
    try {
      const rows = await getConfigs();
      if (!current()) return;
      setList(rows);
      setError(undefined);
    } catch (e) {
      if (current()) setError(readBizError(e).message);
    }
  }, [latest]);

  useEffect(() => {
    load();
  }, [load]);

  const setSwitch = async (item: ConfigItem, on: boolean) => {
    setBusyKey(item.configKey);
    try {
      await updateConfigValue(item.id, String(on));
    } catch {
      // 请求层已按后端原因提示，开关保持原样
      setBusyKey(undefined);
      return false;
    }
    await load();
    setBusyKey(undefined);
    return true;
  };

  const toggle = async (item: ConfigItem, on: boolean) => {
    if (!(await setSwitch(item, on))) return;
    undoMessage({
      key: `config-switch-${item.configKey}`,
      text: `${on ? '已开启' : '已关闭'}${item.configName}`,
      onUndo: () => setSwitch(item, !on),
    });
  };

  const remove = (item: ConfigItem) => {
    confirmDanger({
      title: `删除配置项「${item.configName}」？`,
      width: 480,
      content: `键：${item.configKey}。删除后不可恢复，请确认没有业务代码依赖这个配置键。`,
      onOk: async () => {
        try {
          await deleteConfig(item.id);
          message.success('删除成功');
          load();
        } catch {
          // 请求层已按后端原因提示，这里不再叠一条「xx失败」（UI-139 C6）
        }
      },
    });
  };

  const kw = keyword.trim();
  const sections = list ? groupConfigs(filterConfigs(list, kw)) : [];
  const counts = Object.fromEntries(
    sections.map((s) => [s.title, s.items.length]),
  );

  let body: React.ReactNode;
  if (error && !list) {
    body = (
      <Panel>
        <ErrorState message={error} onRetry={load} />
      </Panel>
    );
  } else if (!list) {
    body = (
      <Panel style={{ padding: '8px 24px' }}>
        <TableSkeleton />
      </Panel>
    );
  } else if (!sections.length) {
    body = (
      <Panel>
        {kw ? (
          <EmptyState
            kind="noResult"
            title={`没有找到“${kw}”`}
            action={<Button onClick={() => setKeyword('')}>清除关键词</Button>}
          />
        ) : (
          <EmptyState title="还没有系统配置" />
        )}
      </Panel>
    );
  } else {
    body = (
      <FormSections label="设置分组" counts={counts}>
        {sections.map((s) => (
          <SettingSection
            key={s.title}
            section={s}
            keyword={kw}
            canEdit={canEdit}
            canDelete={canDelete}
            busyKey={busyKey}
            onToggle={toggle}
            onSaved={load}
            onDialog={setDialogItem}
            onDelete={remove}
          />
        ))}
      </FormSections>
    );
  }

  return (
    <>
      <PageHeader
        help={PAGE_HELP}
        extra={
          <>
            {canAdd && (
              // 与右侧 40 高的搜索框齐平（按钮全局 36 高，不和 40 高的输入框并排）
              <Button
                icon={<Plus size="1em" />}
                style={{ height: 40 }}
                onClick={() => setCreateOpen(true)}
              >
                新增自定义配置
              </Button>
            )}
            <Input
              allowClear
              aria-label="搜索设置"
              placeholder="搜索设置名称或说明"
              prefix={<Search size={16} style={{ color: p.mute }} />}
              style={{ width: 280, height: 40 }}
              value={keyword}
              onChange={(e) => setKeyword(e.target.value)}
            />
          </>
        }
      />
      {body}
      <ConfigEditDialog
        item={dialogItem}
        onClose={() => setDialogItem(null)}
        onSaved={load}
      />
      <CreateConfigDialog
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        onCreated={load}
      />
    </>
  );
};

export default ConfigPage;
