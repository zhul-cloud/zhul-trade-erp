import { Link } from '@umijs/max';
import {
  Button,
  Pagination,
  Progress,
  Select,
  Skeleton,
  Table,
  type TableColumnsType,
} from 'antd';
import dayjs from 'dayjs';
import {
  BadgeCheck,
  CircleCheck,
  GitFork,
  PackageX,
  Percent,
  ShieldCheck,
} from 'lucide-react';
import React, { useEffect, useState } from 'react';
import { tableEmpty } from '@/components/EmptyState';
import { MetricGrid, MetricTile, TILE_FAMILIES } from '@/components/MetricCard';
import { rowAlert } from '@/components/RowAlert';
import { useWide } from '@/pages/inquiry/shared/components';
import { ErrorHint } from '@/pages/product/components/EmptyHint';
import { useAppTheme } from '@/theme/AppTheme';
import { liveRequests } from '@/utils/liveRequests';
import { tableScrollX } from '@/utils/tableScroll';
import { Card, Pill } from '../components';
import {
  PATHS,
  type Rank,
  readBizError,
  supplyApi,
  type Team,
} from '../service';

/** 「需要主管看一眼」每页条数 */
const ATTENTION_PAGE = 8;

const PERIODS = [
  { value: 30, label: '近 30 天' },
  { value: 90, label: '近 90 天' },
];

const ATTENTION: Record<
  Team['attention'][number]['kind'],
  { label: string; tone: 'red' | 'orange' }
> = {
  overdue: { label: '逾期', tone: 'red' },
  defer: { label: '多次延后', tone: 'orange' },
  'no-owner': { label: '没有负责人', tone: 'orange' },
  project: { label: '专项超期', tone: 'red' },
};

const rate = (v?: number | null) => (v == null ? '—' : `${v}%`);

export interface TeamJump {
  brandId?: number;
  categoryId?: number;
  ownerId?: number;
  /** 无货统计期（30 / 90 天），与团队视图一致 */
  days?: number;
}

const RankList: React.FC<{
  title: string;
  rows: Rank[];
  color: string;
  reason?: boolean;
  onJump?: (r: Rank) => void;
  onProject?: (r: Rank) => void;
}> = ({ title, rows, color, reason, onJump, onProject }) => {
  const { palette } = useAppTheme();
  const max = Math.max(1, ...rows.map((r) => (reason ? r.times : r.models)));
  return (
    <div style={{ minWidth: 0 }}>
      <div style={{ fontSize: 13, color: palette.mute, marginBottom: 8 }}>
        {title}
      </div>
      {rows.length === 0 && (
        <div style={{ color: palette.mute }}>没有无货记录</div>
      )}
      {rows.map((r) => (
        <div
          key={r.label}
          style={{
            display: 'grid',
            gridTemplateColumns: reason
              ? '100px minmax(0, 1fr) auto'
              : 'minmax(0, 1fr) auto auto',
            columnGap: 12,
            rowGap: 4,
            alignItems: 'center',
            padding: '6px 0',
            fontSize: 13,
          }}
        >
          {onJump ? (
            <Button
              type="link"
              size="small"
              title={r.label}
              style={{
                padding: 0,
                justifyContent: 'flex-start',
                minWidth: 0,
              }}
              onClick={() => onJump(r)}
            >
              <span
                style={{
                  minWidth: 0,
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                  whiteSpace: 'nowrap',
                }}
              >
                {r.label}
              </span>
            </Button>
          ) : (
            <span>{r.label}</span>
          )}
          <span
            style={{
              height: 6,
              borderRadius: 3,
              background: palette.hairline,
              // 名称、数量、操作一行，进度条另起一行占满：三栏并排时不再互相压住（UI-126）
              ...(reason ? {} : { order: 1, gridColumn: '1 / -1' }),
            }}
          >
            <span
              style={{
                display: 'block',
                height: 6,
                borderRadius: 3,
                width: `${((reason ? r.times : r.models) / max) * 100}%`,
                background: color,
              }}
            />
          </span>
          {reason ? (
            <span>{r.times} 次</span>
          ) : (
            <>
              <span className="num" style={{ whiteSpace: 'nowrap' }}>
                {r.models} 个型号 · {r.times} 次{' '}
                <span style={{ color: r.open ? palette.orange : palette.mute }}>
                  · 待解决 {r.open}
                </span>
              </span>
              {r.projectId ? (
                <Link to={PATHS.project(r.projectId)}>专项</Link>
              ) : onProject && r.brandId ? (
                <Button
                  type="link"
                  size="small"
                  style={{ padding: 0 }}
                  onClick={() => onProject(r)}
                >
                  建专项
                </Button>
              ) : (
                <span />
              )}
            </>
          )}
        </div>
      ))}
    </div>
  );
};

/** 团队视图：结果指标、无货集中在哪、按负责人、专项进度、需要主管看一眼 */
const TeamView: React.FC<{
  canProject: boolean;
  onJump: (j: TeamJump) => void;
  onProject: (scope: { brandId: number; categoryId?: number }) => void;
}> = ({ canProject, onJump, onProject }) => {
  const { palette } = useAppTheme();
  const wide = useWide();
  const [period, setPeriod] = useState(30);
  const [team, setTeam] = useState<Team>();
  const [error, setError] = useState('');
  const [tick, setTick] = useState(0);
  // 需要主管看的条目可能有几百条，分页显示，不把页面撑到几万像素高（UI-126）
  const [attentionPage, setAttentionPage] = useState(1);
  useEffect(() => {
    setTeam(undefined);
    setAttentionPage(1);
    setError('');
    const { live, cancel } = liveRequests();
    // 失败显示原因与重试，不能一直转骨架屏（audit UI-091）
    live(supplyApi.team(period))
      .then(setTeam)
      .catch((e) => setError(readBizError(e).message));
    return cancel;
  }, [period, tick]);

  const head = (
    <div
      style={{ display: 'flex', justifyContent: 'flex-end', marginBottom: 12 }}
    >
      <Select
        style={{ width: 130 }}
        value={period}
        onChange={setPeriod}
        options={PERIODS}
      />
    </div>
  );
  if (!team)
    return (
      <>
        {head}
        <Card style={{ padding: 20 }}>
          {error ? (
            <ErrorHint
              message={`团队视图加载失败：${error}`}
              onRetry={() => setTick((n) => n + 1)}
            />
          ) : (
            <Skeleton active paragraph={{ rows: 10 }} />
          )}
        </Card>
      </>
    );
  const t = team;
  const ellipsis: React.CSSProperties = {
    display: 'block',
    minWidth: 0,
    overflow: 'hidden',
    textOverflow: 'ellipsis',
    whiteSpace: 'nowrap',
  };
  /** 逾期 3 个及以上或多次延后 2 个及以上：需要关注 */
  const attention = (r: Team['owners'][number]) =>
    r.overdue >= 3 || r.multiDefer >= 2;
  const ownerColumns: TableColumnsType<Team['owners'][number]> = [
    {
      title: '负责人',
      key: 'name',
      width: 110,
      render: (_, r) => (
        <div style={{ display: 'grid' }}>
          {/* 没有负责人的行没有对应的筛选，不做成链接，避免跳到「全部负责人」（audit UI-089） */}
          {r.ownerId ? (
            <Button
              type="link"
              size="small"
              title={r.ownerName ?? '未指定负责人'}
              // 网格子项默认按内容算最小宽度，加 minWidth: 0 省略号才生效
              style={{
                padding: 0,
                justifyContent: 'flex-start',
                maxWidth: '100%',
                minWidth: 0,
              }}
              onClick={() => onJump({ ownerId: r.ownerId })}
            >
              {/* 列宽 96：名字长时单行省略，悬停看全名，不撑宽表格 */}
              <span style={ellipsis}>{r.ownerName ?? '未指定负责人'}</span>
            </Button>
          ) : (
            <span style={ellipsis} title={r.ownerName ?? '未指定负责人'}>
              {r.ownerName ?? '未指定负责人'}
            </span>
          )}
          {/* 需要关注的行左侧有色条（rowAlert），原因写成状态标签，与客户跟进一致 */}
          {attention(r) && (
            <span>
              <Pill tone="orange">需要关注</Pill>
            </span>
          )}
        </div>
      ),
    },
    { title: '名下型号', dataIndex: 'models', width: 72, align: 'right' },
    { title: '无渠道', dataIndex: 'noChannel', width: 56, align: 'right' },
    { title: '未验证', dataIndex: 'lead', width: 56, align: 'right' },
    { title: '需确认', dataIndex: 'confirm', width: 56, align: 'right' },
    {
      title: '今天要跟',
      width: 72,
      dataIndex: 'dueToday',
      align: 'right',
      render: (v, r) => (r.ownerId ? v : '—'),
    },
    {
      title: '逾期',
      width: 56,
      dataIndex: 'overdue',
      align: 'right',
      render: (v: number, r) =>
        r.ownerId ? (
          <span style={{ color: v ? palette.redInk : undefined }}>{v}</span>
        ) : (
          '—'
        ),
    },
    {
      title: '多次延后',
      width: 72,
      dataIndex: 'multiDefer',
      align: 'right',
      render: (v: number, r) =>
        r.ownerId ? (
          <span style={{ color: v ? palette.redInk : undefined }}>{v}</span>
        ) : (
          '—'
        ),
    },
    {
      title: '本周记处理',
      width: 88,
      dataIndex: 'records',
      align: 'right',
      render: (v, r) => (r.ownerId ? v : '—'),
    },
  ];
  return (
    <div>
      {head}
      {/* 公共紧凑数字块，数值统一墨色；图标块逐张换色（D73）；固定 6 项用 MetricGrid */}
      <MetricGrid cols={6} min={150} gap={12}>
        <MetricTile
          label="无货"
          icon={<PackageX size={18} />}
          family={TILE_FAMILIES[0]}
          value={`${t.stockoutModels} 个型号`}
          sub={`${t.stockoutTimes} 次 · 上期 ${t.prevStockoutModels} 个型号`}
        />
        <MetricTile
          label="无货率"
          icon={<Percent size={18} />}
          family={TILE_FAMILIES[1]}
          value={rate(t.stockoutRate)}
          sub="无货型号 / 询过价的型号"
        />
        <MetricTile
          label="有效覆盖率"
          icon={<ShieldCheck size={18} />}
          family={TILE_FAMILIES[2]}
          value={rate(t.coverRate)}
          sub="可直接报价 / 矩阵内型号"
        />
        <MetricTile
          label="可报价率"
          icon={<BadgeCheck size={18} />}
          family={TILE_FAMILIES[3]}
          value={rate(t.quotableRate)}
          sub="可直接报价 + 需确认"
        />
        <MetricTile
          label="备用渠道率"
          icon={<GitFork size={18} />}
          family={TILE_FAMILIES[4]}
          value={rate(t.backupRate)}
          sub="有备选渠道 / 可报价型号"
        />
        <MetricTile
          label="补上的缺口"
          icon={<CircleCheck size={18} />}
          family={TILE_FAMILIES[5]}
          value={`${t.filledGaps} 个型号`}
          sub="由无渠道、未验证变为可报"
        />
      </MetricGrid>

      <Card style={{ padding: 20, marginTop: 16 }}>
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            marginBottom: 12,
          }}
        >
          <span>
            <b style={{ fontSize: 16 }}>无货集中在哪</b>
            <span style={{ color: palette.mute, marginLeft: 8 }}>
              近 {t.days} 天
            </span>
          </span>
          <Link to={`${PATHS.coverage}?mode=stockout`}>
            在覆盖矩阵里按无货查看
          </Link>
        </div>
        <div
          style={{
            display: 'grid',
            // 固定三栏（品牌、品类、原因），窄屏一栏
            gridTemplateColumns: wide
              ? 'repeat(3, minmax(0, 1fr))'
              : 'minmax(0, 1fr)',
            gap: 24,
          }}
        >
          <RankList
            title="按品牌"
            rows={t.byBrand}
            color={palette.chart}
            onJump={(r) => onJump({ brandId: r.brandId, days: t.days })}
            onProject={
              canProject
                ? (r) => r.brandId && onProject({ brandId: r.brandId })
                : undefined
            }
          />
          <RankList
            title="按品类"
            rows={t.byCategory}
            color={palette.chart}
            onJump={(r) => onJump({ categoryId: r.categoryId, days: t.days })}
          />
          <RankList
            title="无货原因"
            rows={t.reasons}
            color={palette.chart}
            reason
          />
        </div>
      </Card>

      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'minmax(0, 2.2fr) minmax(300px, 1fr)',
          gap: 16,
          marginTop: 16,
        }}
      >
        <div style={{ display: 'grid', gap: 16, alignContent: 'start' }}>
          <Card style={{ padding: 20 }}>
            <b style={{ fontSize: 16 }}>按负责人</b>
            <Table
              style={{ marginTop: 12 }}
              size="middle"
              rowKey={(r) => r.ownerId ?? 0}
              pagination={false}
              dataSource={t.owners}
              locale={{
                emptyText: tableEmpty(
                  '还没有指定负责人的型号，可在型号详情里指定',
                ),
              }}
              scroll={{ x: tableScrollX(ownerColumns) }}
              columns={ownerColumns}
              onRow={(r) => rowAlert(attention(r) ? 'warning' : undefined)}
            />
          </Card>
          <Card style={{ padding: 20 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between' }}>
              <b style={{ fontSize: 16 }}>专项进度</b>
              <span style={{ color: palette.mute }}>
                进行中 {t.projects.length}
              </span>
            </div>
            {t.projects.length === 0 && (
              <div style={{ color: palette.mute, marginTop: 12 }}>
                没有进行中的专项
              </div>
            )}
            {t.projects.map((p) => {
              // 只开发供应商、没有型号的专项按合格家数算进度，不显示「已解决 0 / 0」
              const dev = !p.total && p.supplierTarget != null;
              const done = dev ? p.devQualified : p.solved;
              const all = dev ? (p.supplierTarget ?? 0) : p.total;
              return (
                <div key={p.id} style={{ marginTop: 16 }}>
                  <div
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      gap: 12,
                    }}
                  >
                    <span
                      style={{
                        display: 'inline-flex',
                        gap: 8,
                        alignItems: 'center',
                      }}
                    >
                      <Link
                        to={PATHS.project(p.id)}
                        className="zhul-link zhul-link-doc"
                      >
                        {p.name}
                      </Link>
                      {p.overdueDays > 0 && (
                        <Pill tone="red">超期 {p.overdueDays} 天</Pill>
                      )}
                    </span>
                    <span>
                      {dev ? '合格' : '已解决'} {done} / {all}
                    </span>
                  </div>
                  <Progress
                    percent={all ? Math.round((done / all) * 100) : 0}
                    showInfo={false}
                    // 进度只用主题色（全站进度条规则）
                    strokeColor={palette.chart}
                    style={{ maxWidth: 560, margin: '4px 0' }}
                  />
                  <div
                    style={{
                      fontSize: 12,
                      color: p.overdueDays > 0 ? palette.redInk : palette.mute,
                    }}
                  >
                    {p.ownerName} · {dayjs(p.dueDate).format('MM-DD')} 截止
                  </div>
                </div>
              );
            })}
          </Card>
        </div>
        <Card style={{ padding: 20, alignSelf: 'start' }}>
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              marginBottom: 12,
            }}
          >
            <b style={{ fontSize: 16 }}>需要主管看一眼</b>
            {t.attention.length > 0 && (
              <Pill tone="red">{t.attention.length} 条</Pill>
            )}
          </div>
          {t.attention.length === 0 && (
            <div style={{ color: palette.mute }}>暂时没有需要关注的</div>
          )}
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'minmax(0, 1fr)',
              gap: 10,
            }}
          >
            {t.attention
              .slice(
                (attentionPage - 1) * ATTENTION_PAGE,
                attentionPage * ATTENTION_PAGE,
              )
              .map((a) => (
                <div
                  key={`${a.kind}-${a.demandId ?? a.projectId}`}
                  style={{
                    padding: 12,
                    borderRadius: 10,
                    background: palette.inset,
                    display: 'grid',
                    gridTemplateColumns: 'minmax(0, 1fr)',
                    gap: 4,
                  }}
                >
                  <span
                    style={{
                      display: 'flex',
                      gap: 8,
                      alignItems: 'flex-start',
                    }}
                  >
                    <span style={{ flexShrink: 0 }}>
                      <Pill tone={ATTENTION[a.kind].tone}>
                        {ATTENTION[a.kind].label}
                      </Pill>
                    </span>
                    <b style={{ minWidth: 0, overflowWrap: 'anywhere' }}>
                      {a.title}
                    </b>
                  </span>
                  {a.detail && <span style={{ fontSize: 13 }}>{a.detail}</span>}
                  <span
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      fontSize: 12,
                      color: palette.mute,
                    }}
                  >
                    {a.ownerName ?? ''}
                    <Link
                      to={
                        a.projectId
                          ? PATHS.project(a.projectId)
                          : PATHS.demand(a.demandId ?? 0)
                      }
                    >
                      查看
                    </Link>
                  </span>
                </div>
              ))}
          </div>
          {t.attention.length > ATTENTION_PAGE && (
            <Pagination
              simple
              size="small"
              align="center"
              style={{ marginTop: 12 }}
              current={attentionPage}
              pageSize={ATTENTION_PAGE}
              total={t.attention.length}
              onChange={setAttentionPage}
            />
          )}
        </Card>
      </div>
    </div>
  );
};

export default TeamView;
