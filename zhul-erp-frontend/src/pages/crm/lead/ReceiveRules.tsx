import { App, Segmented, Skeleton, Switch } from 'antd';
import dayjs from 'dayjs';
import {
  Ban,
  Building2,
  Inbox,
  Plus,
  Store,
  TriangleAlert,
} from 'lucide-react';
import React, { useCallback, useEffect, useState } from 'react';
import { useConfirmDanger } from '@/components/ConfirmDanger';
import { EmptyState } from '@/components/EmptyState';
import { Pill } from '@/components/Pill';
import { StatusSwitch } from '@/components/StatusSwitch';
import { readBizError } from '@/pages/crm/opportunity/service';
import { ErrorHint } from '@/pages/product/components/EmptyHint';
import { useAppTheme } from '@/theme/AppTheme';
import { METRIC_FAMILY, type MetricFamily } from '@/theme/palette';
import { DICT_SOURCE_CHANNEL, useDictOptions } from '@/utils/dict';
import { PartTitle } from './components';
import {
  MATCH_BY_DOMAIN,
  RULE_ACTIONS,
  RULE_BLOCK,
  RULE_FIXED_SOURCE,
  RULE_PLATFORM,
  shortTime,
} from './constants';
import RuleModal, { type RuleTarget } from './RuleModal';
import {
  mailboxApi,
  type ReceiveRule,
  type ReceiveRules as Rules,
} from './service';

/** 三种动作的图标与色系（类别图标块用多色） */
const LOOK: Record<
  number,
  { icon: React.FC<{ size?: number }>; family: MetricFamily }
> = {
  [RULE_FIXED_SOURCE]: { icon: Inbox, family: 'cyan' },
  [RULE_BLOCK]: { icon: Ban, family: 'gray' },
  [RULE_PLATFORM]: { icon: Store, family: 'blue' },
};

/** 规则一行的说明：动作 · 预设或平台 · 备注 */
const describe = (
  r: ReceiveRule,
  platformName: (channel: number) => string,
  channelLabel: (v: number) => string,
) => {
  const parts = [RULE_ACTIONS[r.action]?.label ?? ''];
  if (r.action === RULE_PLATFORM) parts.push(platformName(r.platformChannel));
  if (r.action === RULE_FIXED_SOURCE) {
    if (r.customerName) parts.push(`客户 ${r.customerName}`);
    if (r.ownerName) parts.push(`负责人 ${r.ownerName}`);
    if (r.channel) parts.push(`渠道 ${channelLabel(r.channel)}`);
  }
  if (r.status !== 1) parts.push('已停用');
  else if (r.remark) parts.push(r.remark);
  return parts.join(' · ');
};

/** 预设失效的提示；失效的预设按没设处理 */
const invalidNote = (r: ReceiveRule) => {
  if (r.status !== 1 || r.action !== RULE_FIXED_SOURCE) return '';
  if (r.customerInvalid)
    return `客户 ${r.customerName ?? ''} 已删除，收到的询盘按发件人匹配客户`;
  if (r.ownerInvalid)
    return `负责人 ${r.ownerName ?? ''} 已停用，收到的询盘按客户负责人建议`;
  return '';
};

/** 收件规则（原型 R1）：本公司的邮件开关、规则列表、近 7 天没收的平台邮件 */
const ReceiveRules: React.FC = () => {
  const { message } = App.useApp();
  const confirm = useConfirmDanger();
  const { palette, mode } = useAppTheme();
  const { labelOf } = useDictOptions(DICT_SOURCE_CHANNEL);
  const [rules, setRules] = useState<Rules>();
  const [error, setError] = useState('');
  const [filter, setFilter] = useState(0);
  const [target, setTarget] = useState<RuleTarget | null>(null);
  /** 正在提交：company 开关、规则 id、正在加入的地址 */
  const [busy, setBusy] = useState<string | number>('');

  const load = useCallback(async () => {
    setError('');
    try {
      setRules(await mailboxApi.rules());
    } catch (e) {
      setError(readBizError(e).message);
    }
  }, []);
  useEffect(() => {
    load();
  }, [load]);

  const run = async (
    key: string | number,
    fn: () => Promise<unknown>,
    ok: string,
  ) => {
    setBusy(key);
    try {
      await fn();
      message.success(ok);
      await load();
    } catch (e) {
      message.error(readBizError(e).message);
    } finally {
      setBusy('');
    }
  };
  const toggle = (r: ReceiveRule, on: boolean) => {
    if (on) {
      run(r.id, () => mailboxApi.enableRule(r.id), '已启用');
      return;
    }
    confirm({
      title: `停用 ${r.matchValue} 这条规则？`,
      content: '停用后这个发件人按收取范围和其他规则处理；已经收到的线索不变。',
      okText: '停用',
      onOk: () => run(r.id, () => mailboxApi.disableRule(r.id), '已停用'),
    });
  };
  const company = (block: boolean) =>
    run(
      'company',
      () => mailboxApi.setBlockCompany(block),
      block ? '本公司的邮件以后不进线索' : '本公司的邮件以后按收取范围收',
    );

  if (error) return <ErrorHint message={error} onRetry={load} />;
  if (!rules) return <Skeleton active />;

  const platformName = (channel: number) =>
    rules.platforms.find((p) => p.channel === channel)?.name ??
    labelOf(channel);
  const count = (action: number) =>
    rules.rules.filter((r) => r.action === action).length;
  const shown = filter
    ? rules.rules.filter((r) => r.action === filter)
    : rules.rules;
  const domains = rules.companyDomains.join('、');
  // 抽屉里是纵向 flex：不写 minWidth 0 时，省略号文字的整行宽度会把卡片撑出抽屉
  const card: React.CSSProperties = {
    minWidth: 0,
    padding: 16,
    borderRadius: 12,
    border: `1px solid ${palette.hairline}`,
  };
  const row = (first: boolean): React.CSSProperties => ({
    display: 'flex',
    alignItems: 'center',
    gap: 12,
    padding: '12px 0',
    borderTop: first ? undefined : `1px solid ${palette.hairline}`,
  });
  const meta: React.CSSProperties = {
    flex: 'none',
    fontSize: 12,
    color: palette.mute,
    whiteSpace: 'nowrap',
  };

  return (
    <>
      <section style={card}>
        <PartTitle
          title="收件规则"
          note="按发件人决定收不收；只影响之后到达的邮件"
          action={
            <button
              type="button"
              className="zhul-link"
              onClick={() => setTarget({})}
              style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}
            >
              <Plus size={14} />
              添加规则
            </button>
          }
        />
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 12,
            padding: '12px 16px',
            borderRadius: 10,
            background: palette.inset,
            margin: '4px 0 12px',
          }}
        >
          <Building2 size={18} color={palette.mute} aria-hidden />
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ color: palette.ink }}>本公司的邮件不收</div>
            <div style={{ fontSize: 12, color: palette.mute }}>
              {domains
                ? `${domains} 发来的不进线索；同事的个别地址可以另设为固定询盘来源`
                : '添加公司邮箱后，同一域名发来的不进线索'}
            </div>
          </div>
          <Switch
            checked={rules.blockCompany}
            loading={busy === 'company'}
            aria-label="本公司的邮件不收"
            onChange={company}
          />
        </div>
        {rules.rules.length > 0 && (
          <Segmented
            aria-label="按动作筛选"
            value={filter}
            onChange={setFilter}
            options={[
              { value: 0, label: `全部 ${rules.rules.length}` },
              ...[RULE_FIXED_SOURCE, RULE_BLOCK, RULE_PLATFORM].map((a) => ({
                value: a,
                label: `${RULE_ACTIONS[a].label} ${count(a)}`,
              })),
            ]}
          />
        )}
        <div style={{ marginTop: 4 }}>
          {shown.length === 0 &&
            (rules.rules.length === 0 ? (
              <EmptyState
                compact
                title="还没有收件规则"
                description="点右上「添加规则」，或在线索详情的「更多」里加"
              />
            ) : (
              <EmptyState compact kind="noResult" title="这一类还没有规则" />
            ))}
          {shown.map((r, i) => {
            const look = LOOK[r.action] ?? LOOK[RULE_BLOCK];
            const [color, soft] = METRIC_FAMILY[mode][look.family];
            const Icon = look.icon;
            const off = r.status !== 1;
            const warn = invalidNote(r);
            return (
              <div key={r.id} style={row(i === 0)}>
                <span
                  aria-hidden
                  style={{
                    width: 32,
                    height: 32,
                    flex: 'none',
                    borderRadius: 9,
                    display: 'grid',
                    placeItems: 'center',
                    background: soft,
                    color,
                    opacity: off ? 0.5 : 1,
                  }}
                >
                  <Icon size={16} />
                </span>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: 8,
                      minWidth: 0,
                    }}
                  >
                    <span
                      title={r.matchValue}
                      style={{
                        minWidth: 0,
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                        whiteSpace: 'nowrap',
                        color: off ? palette.mute : palette.ink,
                      }}
                    >
                      {r.matchValue}
                    </span>
                    {r.matchType === MATCH_BY_DOMAIN && (
                      <Pill tone="gray">整个域名</Pill>
                    )}
                  </div>
                  <div
                    title={describe(r, platformName, labelOf)}
                    style={{
                      fontSize: 12,
                      color: palette.mute,
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                      whiteSpace: 'nowrap',
                    }}
                  >
                    {describe(r, platformName, labelOf)}
                  </div>
                  {warn && (
                    <div
                      role="note"
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: 4,
                        marginTop: 2,
                        fontSize: 12,
                        color: palette.orange,
                      }}
                    >
                      <TriangleAlert size={12} aria-hidden />
                      {warn}
                    </div>
                  )}
                </div>
                <span className="num" style={meta}>
                  近 7 天{r.action === RULE_BLOCK ? '挡掉' : '收'}{' '}
                  {r.recentCount} 封
                </span>
                <button
                  type="button"
                  className="zhul-link"
                  style={{ color: palette.ink }}
                  aria-label={`编辑 ${r.matchValue}`}
                  onClick={() => setTarget({ rule: r })}
                >
                  编辑
                </button>
                <StatusSwitch
                  checked={!off}
                  name={r.matchValue}
                  loading={busy === r.id}
                  onChange={(on) => toggle(r, on)}
                />
              </div>
            );
          })}
        </div>
      </section>
      {rules.skipped.length > 0 && (
        <section style={card}>
          <PartTitle
            title="没收的平台邮件 · 近 7 天"
            note="平台发来、不在平台通知里的地址；是询盘通知的话加为平台通知"
          />
          {rules.skipped.map((s, i) => (
            <div key={s.address} style={row(i === 0)}>
              <span
                style={{
                  flex: 1,
                  minWidth: 0,
                  color: palette.ink,
                  overflowWrap: 'anywhere',
                }}
              >
                {s.address}
              </span>
              <span className="num" style={meta}>
                {s.count} 封 · 最近{' '}
                {dayjs(s.lastAt).isSame(dayjs(), 'day') && '今天 '}
                {shortTime(s.lastAt)}
              </span>
              <button
                type="button"
                className="zhul-link"
                style={{ color: palette.ink }}
                aria-label={`加为平台通知 ${s.address}`}
                disabled={!!busy}
                onClick={() =>
                  run(
                    s.address,
                    () => mailboxApi.addPlatformSender(s.address),
                    '已加为平台通知，以后会收这个地址发来的邮件',
                  )
                }
              >
                加为平台通知
              </button>
            </div>
          ))}
        </section>
      )}
      <RuleModal
        target={target}
        platforms={rules.platforms}
        onClose={() => setTarget(null)}
        onSaved={() => {
          setTarget(null);
          load();
        }}
      />
    </>
  );
};

export default ReceiveRules;
