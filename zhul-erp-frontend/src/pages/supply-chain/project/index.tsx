import { Link, useParams } from '@umijs/max';
import {
  App,
  Button,
  Dropdown,
  InputNumber,
  Modal,
  Progress,
  Result,
  Skeleton,
  Table,
  type TableColumnsType,
} from 'antd';
import dayjs from 'dayjs';
import {
  Check,
  CircleX,
  Ellipsis,
  Lightbulb,
  ListPlus,
  Plus,
} from 'lucide-react';
import React, { useCallback, useEffect, useState } from 'react';
import {
  DocColumns,
  DocLogCard,
  SectionTitle,
} from '@/components/DocFields/DocPage';
import EllipsisText from '@/components/EllipsisText';
import { tableEmpty } from '@/components/EmptyState';
import { HelpTip, PageHeader } from '@/components/ListLayout';
import { useOnReactivate, usePageTitle } from '@/components/PageTabs/hooks';
import { useAppTheme } from '@/theme/AppTheme';
import { formatDateTime } from '@/utils/format';
import {
  Card,
  CoverPill,
  DueText,
  EvidenceText,
  NextCell,
  Pill,
} from '../components';
import {
  CandidateModal,
  CandidateRecordModal,
  type CandidateTarget,
} from '../devDialogs';
import { CloseProjectModal, ProjectItemsModal } from '../dialogs';
import { candidateTone, evidenceText } from '../rules';
import {
  CAND,
  CAND_NAMES,
  CAND_SRC_NAMES,
  type Candidate,
  COVER,
  type Demand,
  modelName,
  PATHS,
  PROJECT,
  type Project,
  readBizError,
  scopeName,
  supplyApi,
} from '../service';

const STATUS: Record<
  number,
  { label: string; tone: 'info' | 'green' | 'gray' }
> = {
  [PROJECT.ACTIVE]: { label: '进行中', tone: 'info' },
  [PROJECT.DONE]: { label: '已完成', tone: 'green' },
  [PROJECT.CANCELLED]: { label: '已取消', tone: 'gray' },
};

/** 变为需确认或可直接报价即算已解决 */
const solved = (d: Demand) => d.coverageStatus >= COVER.CONFIRM;

/** 两段进度：「本专项合格候选 1 / 2」「范围内合格供应商 2 / 3」 */
const DevProgress: React.FC<{
  label: string;
  value: number;
  total: number;
  hint: string;
}> = ({ label, value, total, hint }) => {
  const { palette } = useAppTheme();
  return (
    <div style={{ minWidth: 0 }}>
      <span style={{ display: 'inline-flex', gap: 10, alignItems: 'baseline' }}>
        <span style={{ fontSize: 13, color: palette.sub }}>{label}</span>
        <b style={{ fontSize: 20 }}>
          {value} / {total}
        </b>
      </span>
      <Progress
        percent={total ? Math.min(100, Math.round((value / total) * 100)) : 0}
        showInfo={false}
        // 两段进度都只用主题色（全站进度条规则），不各用一种颜色
        strokeColor={palette.chart}
      />
      <div style={{ fontSize: 12, color: palette.mute }}>{hint}</div>
    </div>
  );
};

/** 改开发目标：1–10 家，或去掉（只管型号时） */
const TargetModal: React.FC<{
  project?: Project;
  onClose: () => void;
  onDone: () => void;
}> = ({ project, onClose, onDone }) => {
  const { message } = App.useApp();
  const [target, setTarget] = useState<number | null>(1);
  const [saving, setSaving] = useState(false);
  useEffect(() => {
    if (project)
      setTarget(project.supplierTarget ?? project.dev?.rangeGap ?? 1);
  }, [project]);
  if (!project) return null;
  const save = async (t?: number) => {
    setSaving(true);
    try {
      await supplyApi.projectTarget(project.id, t);
      message.success(t ? '已修改开发目标' : '已去掉开发目标');
      onDone();
    } catch (e) {
      message.error(readBizError(e).message);
    } finally {
      setSaving(false);
    }
  };
  return (
    <Modal
      title={project.supplierTarget ? '改开发目标' : '加开发目标'}
      open
      width={420}
      onCancel={onClose}
      onOk={() => target && save(target)}
      okButtonProps={{ loading: saving, disabled: !target }}
      footer={(origin) => (
        <div style={{ display: 'flex', alignItems: 'center' }}>
          {project.supplierTarget != null && (project.total ?? 0) > 0 && (
            <Button type="link" danger onClick={() => save(undefined)}>
              去掉开发目标
            </Button>
          )}
          <span style={{ flex: 1 }} />
          {origin}
        </div>
      )}
    >
      <div style={{ display: 'flex', gap: 12, alignItems: 'center' }}>
        <span>目标家数</span>
        <InputNumber
          min={1}
          max={10}
          precision={0}
          value={target}
          onChange={setTarget}
        />
      </div>
    </Modal>
  );
};

/** 专项详情（F7）：目标与进度、型号清单、候选供应商、处理记录 */
const ProjectDetailPage: React.FC = () => {
  const id = Number(useParams<{ id: string }>().id);
  const { palette } = useAppTheme();
  const [p, setP] = useState<Project>();
  const [error, setError] = useState('');
  const [items, setItems] = useState(false);
  const [close, setClose] = useState<boolean>();
  const [targetOpen, setTargetOpen] = useState(false);
  const [candidate, setCandidate] = useState<CandidateTarget>();
  const [record, setRecord] = useState<number[] | null>();

  const load = useCallback(() => {
    supplyApi
      .project(id)
      .then((r) => {
        setP(r);
        setError('');
      })
      .catch((e) => setError(readBizError(e).message));
  }, [id]);
  useEffect(load, [load]);
  // 从其他页面返回时重新取数（audit UI-055）
  useOnReactivate(load);
  usePageTitle(p?.name);

  if (error) return <Result status="warning" title={error} />;
  if (!p)
    return (
      <Card style={{ padding: 24 }}>
        <Skeleton active paragraph={{ rows: 10 }} />
      </Card>
    );

  const active = p.status === PROJECT.ACTIVE;
  const allSolved = p.total > 0 && p.solved >= p.total;
  const left = dayjs(p.dueDate)
    .startOf('day')
    .diff(dayjs().startOf('day'), 'day');
  const st = STATUS[p.status] ?? STATUS[PROJECT.ACTIVE];
  const dev = p.dev;
  const devTask = p.supplierTarget != null;
  const canDev = active && devTask && !!dev?.canEdit;
  const canSee = !!dev?.canSeeSupplier;
  // 只开发供应商、没有型号的专项；达标看合格候选或系统建议结束
  const devOnly = devTask && p.total === 0;
  const devReached =
    !!dev && (dev.qualified >= dev.target || !!dev.suggestClose);
  const doneReady = devOnly ? devReached : allSolved;
  // 页头主按钮是「加候选」时，候选卡里不再重复；页头整组只给能结案的人（canClose），
  // 有开发权限但不能结案的人仍要在候选卡里加候选，两处共用这个条件
  const headerAddsCandidate =
    active && p.canClose && devOnly && !doneReady && canDev;
  const devTitle = p.name.includes(scopeName(p))
    ? p.name
    : `${p.name} · ${scopeName(p)}`;
  const addCandidate = () =>
    dev &&
    setCandidate({
      projectId: p.id,
      title: devTitle,
      count: dev.candidates.length,
    });
  const records = [...(p.records ?? []), ...(dev?.records ?? [])].sort((a, b) =>
    (b.time ?? '').localeCompare(a.time ?? ''),
  );
  // 表格在详情页左栏（约 640–690 宽）：来源并到名称下一行，最近一次处理单行省略，列宽合计放得下，不横向滚动
  const candColumns: TableColumnsType<Candidate> = [
    {
      title: '候选供应商',
      key: 'name',
      width: 180,
      render: (_, c) => (
        <span style={{ display: 'grid', gap: 2 }}>
          <span
            style={{ display: 'inline-flex', gap: 8, alignItems: 'center' }}
          >
            <b>{c.name ?? '—'}</b>
            {!c.supplierId && <Pill tone="orange">未关联</Pill>}
          </span>
          <EllipsisText
            style={{ fontSize: 12, color: palette.mute }}
            text={
              [CAND_SRC_NAMES[c.source], c.contactName, c.contactInfo]
                .filter(Boolean)
                .join(' · ') || '—'
            }
          />
        </span>
      ),
    },
    {
      title: '阶段',
      key: 'stage',
      width: 84,
      render: (_, c) => (
        <span style={{ display: 'grid', gap: 2, justifyItems: 'start' }}>
          <Pill tone={candidateTone(c.stage)}>{CAND_NAMES[c.stage]}</Pill>
          {c.stage === CAND.QUALIFIED && (
            <span style={{ fontSize: 12, color: palette.greenInk }}>
              依据：{evidenceText(c.evidenceType, c.evidenceDate)}
            </span>
          )}
          {c.stage === CAND.ABANDONED && (
            <span style={{ fontSize: 12, color: palette.mute }}>
              {c.abandonReason}
            </span>
          )}
        </span>
      ),
    },
    {
      title: '最近一次处理',
      key: 'last',
      render: (_, c) => (
        <span style={{ display: 'grid', gap: 2 }}>
          <EllipsisText text={c.lastAction || '—'} />
          {c.lastActionAt && (
            <span style={{ fontSize: 12, color: palette.mute }}>
              {dayjs(c.lastActionAt).format('MM-DD')} ·{' '}
              {c.lastActionByName ?? ''}
            </span>
          )}
        </span>
      ),
    },
    {
      title: '下一步行动 · 日期',
      key: 'next',
      // 候选卡加了 20 内边距（标题进卡内，UI-139 第 6 批），列宽合计收回 624 以内
      width: 132,
      render: (_, c) =>
        c.stage === CAND.QUALIFIED ||
        c.stage === CAND.ABANDONED ||
        !c.nextAction ? (
          '—'
        ) : (
          <span style={{ display: 'grid', gap: 2 }}>
            <span>{c.nextAction}</span>
            <span style={{ fontSize: 12 }}>
              <DueText date={c.nextActionDate} prefix />
            </span>
          </span>
        ),
    },
    {
      // lint-ui-ignore row-actions: 开发候选的处理队列（记处理、关联供应商库），保留文字按钮
      title: '操作',
      key: 'op',
      width: 104,
      render: (_, c) =>
        canDev && (
          <span style={{ display: 'grid', gap: 4, justifyItems: 'start' }}>
            <Button
              type="link"
              size="small"
              style={{ padding: 0 }}
              onClick={() => setRecord([c.id])}
            >
              记处理
            </Button>
            {!c.supplierId && c.stage !== CAND.ABANDONED && canSee && (
              <Button
                type="link"
                size="small"
                style={{ padding: 0 }}
                onClick={() =>
                  setCandidate({
                    projectId: p.id,
                    title: devTitle,
                    count: 0,
                    link: c,
                  })
                }
              >
                关联供应商库
              </Button>
            )}
          </span>
        ),
    },
  ];
  // 同在左栏：主渠道和最近证据并成一列，负责人并到型号下面一行，下一步占剩下的宽度（固定布局，各列宽度才生效），
  // 1366 宽也不横向滚动；原来负责人单占 72 宽，「测试管理员」折成两行、下一步被截断（UI-139 C10）
  const columns: TableColumnsType<Demand> = [
    {
      title: '型号 · 负责人',
      key: 'model',
      width: 140,
      render: (_, d) => (
        <div style={{ minWidth: 0 }}>
          <Link to={PATHS.demand(d.id)}>{modelName(d)}</Link>
          <EllipsisText
            text={d.ownerName || '—'}
            style={{ fontSize: 12, color: palette.mute }}
          />
        </div>
      ),
    },
    {
      title: '覆盖状态',
      key: 'cover',
      width: 120,
      render: (_, d) => (
        <span style={{ display: 'inline-flex', gap: 8, alignItems: 'center' }}>
          <CoverPill status={d.coverageStatus || undefined} />
          {solved(d) && (
            <span style={{ color: palette.greenInk, fontSize: 13 }}>
              <Check size="1em" /> 已解决
            </span>
          )}
        </span>
      ),
    },
    {
      title: '主渠道 · 最近证据',
      key: 'evidence',
      width: 140,
      render: (_, d) => (
        <span style={{ display: 'grid', gap: 2 }}>
          <EllipsisText text={d.primarySupplier || '—'} />
          <span style={{ fontSize: 12 }}>
            <EvidenceText d={d} />
          </span>
        </span>
      ),
    },
    {
      title: '下一步行动 · 日期',
      key: 'next',
      render: (_, d) => <NextCell d={d} />,
    },
  ];

  return (
    <div>
      <PageHeader
        title={p.name}
        tags={
          <>
            <Pill tone={st.tone}>{st.label}</Pill>
            {devTask && <Pill tone="cyan">开发供应商</Pill>}
          </>
        }
        sub={[
          p.brandName,
          p.categoryName,
          p.ownerName && `负责人 ${p.ownerName}`,
          `截止 ${dayjs(p.dueDate).format('YYYY-MM-DD')}`,
          active
            ? left >= 0
              ? `还有 ${left} 天`
              : `超期 ${-left} 天`
            : p.closedAt &&
              `${st.label} ${formatDateTime(p.closedAt).slice(0, 10)}`,
        ]
          .filter(Boolean)
          .join(' · ')}
        // 页头操作（照销售订单详情）：一个主按钮，其余为文字按钮，取消专项收进「更多」。
        // 主按钮按专项类型和进度切换（UI-139 C8，第 6 批补专项类型）：
        // - 只开发供应商（没有型号）：合格候选没达标时「加候选」，达标或系统建议结束时「标为已完成」；增减型号收进「更多」
        // - 有型号：型号都解决了才是「标为已完成」，之前是「增减型号」；提前结案降为文字按钮
        extra={
          active &&
          p.canClose && (
            <>
              <Button
                type="text"
                style={{ color: palette.link }}
                onClick={() => setTargetOpen(true)}
              >
                {devTask ? '改目标' : '加开发目标'}
              </Button>
              {!doneReady && (
                <Button
                  type="text"
                  style={{ color: palette.link }}
                  onClick={() => setClose(true)}
                >
                  标为已完成
                </Button>
              )}
              {doneReady && !devOnly && (
                <Button
                  type="text"
                  style={{ color: palette.link }}
                  onClick={() => setItems(true)}
                >
                  增减型号
                </Button>
              )}
              <Dropdown
                trigger={['click']}
                placement="bottomRight"
                menu={{
                  items: [
                    ...(devOnly
                      ? [
                          {
                            key: 'items',
                            icon: <ListPlus size={16} />,
                            label: '增减型号',
                          },
                        ]
                      : []),
                    {
                      key: 'cancel',
                      icon: <CircleX size={16} />,
                      label: '取消专项',
                      danger: true,
                    },
                  ],
                  onClick: ({ key }) =>
                    key === 'items' ? setItems(true) : setClose(false),
                }}
              >
                <Button
                  type="text"
                  shape="circle"
                  icon={<Ellipsis size={18} />}
                  aria-label="更多操作"
                />
              </Dropdown>
              {doneReady ? (
                <Button type="primary" onClick={() => setClose(true)}>
                  标为已完成
                </Button>
              ) : devOnly ? (
                headerAddsCandidate && (
                  <Button
                    type="primary"
                    icon={<Plus size="1em" />}
                    onClick={addCandidate}
                  >
                    加候选
                  </Button>
                )
              ) : (
                <Button type="primary" onClick={() => setItems(true)}>
                  增减型号
                </Button>
              )}
            </>
          )
        }
      />
      {/* 两栏用公共 DocColumns（用户决定 7，UI-139 第 6 批） */}
      <DocColumns
        side={
          <div style={{ display: 'grid', gap: 16, minWidth: 0 }}>
            <Card style={{ padding: 20 }}>
              <SectionTitle>处理记录</SectionTitle>
              {!records.length && (
                <div style={{ color: palette.mute, fontSize: 13 }}>暂无</div>
              )}
              <div style={{ display: 'grid', gap: 14 }}>
                {records.map((r) => (
                  <div key={`${r.kind}-${r.logId ?? r.time}`}>
                    <div
                      style={{
                        display: 'flex',
                        gap: 10,
                        alignItems: 'baseline',
                      }}
                    >
                      <b>{r.system ? '系统' : r.operatorName}</b>
                      <span style={{ fontSize: 12, color: palette.mute }}>
                        {formatDateTime(r.time).slice(0, 16)}
                      </span>
                    </div>
                    <div
                      style={{ color: palette.sub, overflowWrap: 'anywhere' }}
                    >
                      {[r.content, r.statusChange].filter(Boolean).join('；')}
                    </div>
                  </div>
                ))}
              </div>
            </Card>
            <DocLogCard logs={p.logs} />
          </div>
        }
      >
        <div style={{ display: 'grid', gap: 16, minWidth: 0 }}>
          <Card style={{ padding: 24 }}>
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                gap: 16,
                flexWrap: 'wrap',
              }}
            >
              <div style={{ minWidth: 0 }}>
                <div style={{ fontSize: 12, color: palette.mute }}>目标</div>
                <b style={{ fontSize: 16 }}>{p.goal}</b>
              </div>
              {p.total > 0 && (
                <div style={{ textAlign: 'right' }}>
                  <b style={{ fontSize: 16 }}>
                    已解决 {p.solved} / 共 {p.total}
                  </b>{' '}
                  <HelpTip title="型号变为需确认或可直接报价即算已解决" />
                </div>
              )}
            </div>
            {p.total > 0 && (
              <Progress
                percent={Math.round((p.solved / p.total) * 100)}
                showInfo={false}
                // 进度只用主题色（全站进度条规则）
                strokeColor={palette.chart}
                style={{ marginTop: 12 }}
              />
            )}
            {devTask && dev && (
              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))',
                  gap: 32,
                  marginTop: 16,
                }}
              >
                <DevProgress
                  label="本专项合格候选"
                  value={dev.qualified}
                  total={dev.target}
                  hint="候选在范围内有近 90 天的有效报价或采购订单即为合格"
                />
                <DevProgress
                  label="范围内合格供应商"
                  value={dev.rangeQualified}
                  total={dev.required}
                  hint={`热度要求 ${dev.required} 家；含不是候选的供应商`}
                />
              </div>
            )}
            {active && dev?.suggestClose && p.canClose && (
              <div style={{ marginTop: 12, color: palette.greenInk }}>
                <Check size="1em" />{' '}
                {dev.qualified >= dev.target
                  ? '合格候选已达到目标'
                  : '这个品牌品类的合格供应商已经够了'}
                ，可以标为已完成
              </div>
            )}
            {p.resultNote && (
              <div style={{ marginTop: 12, color: palette.sub }}>
                {st.label}说明：{p.resultNote}
              </div>
            )}
          </Card>
          {(p.items?.length ?? 0) > 0 && (
            <Card style={{ padding: 20, overflow: 'hidden' }}>
              <SectionTitle>型号清单 {p.items?.length}</SectionTitle>
              <Table<Demand>
                rowKey="id"
                size="middle"
                columns={columns}
                dataSource={p.items ?? []}
                pagination={false}
                tableLayout="fixed"
                scroll={{ x: 600 }}
              />
            </Card>
          )}
          {dev && (
            <>
              <Card style={{ padding: 20, overflow: 'hidden' }}>
                <SectionTitle
                  extra={
                    canDev && (
                      <span style={{ display: 'inline-flex', gap: 8 }}>
                        <Button
                          disabled={!dev.candidates.length}
                          onClick={() => setRecord(null)}
                        >
                          记一次处理
                        </Button>
                        {/* 页头主按钮已是「加候选」时这里不重复 */}
                        {!headerAddsCandidate && (
                          <Button
                            icon={<Plus size="1em" />}
                            onClick={addCandidate}
                          >
                            加候选
                          </Button>
                        )}
                      </span>
                    )
                  }
                >
                  候选供应商 {dev.candidates.length || ''}
                  {!devTask && (
                    <HelpTip title="已去掉开发目标，候选保留但不再计算进度" />
                  )}
                </SectionTitle>
                <Table<Candidate>
                  rowKey="id"
                  size="middle"
                  columns={candColumns}
                  dataSource={dev.candidates}
                  pagination={false}
                  tableLayout="fixed"
                  scroll={{ x: 600 }}
                  locale={{
                    emptyText: tableEmpty(
                      '还没有候选，从线索供应商、搜索、展会或同行介绍里加',
                      undefined,
                      true,
                    ),
                  }}
                />
              </Card>
              {dev.others.length > 0 && (
                <Card
                  style={{
                    padding: '12px 16px',
                    display: 'flex',
                    gap: 8,
                    alignItems: 'center',
                    flexWrap: 'wrap',
                    color: palette.sub,
                  }}
                >
                  <Lightbulb size="1em" style={{ color: palette.link }} />
                  <span>
                    范围内另有 {dev.others.length} 家合格供应商不是候选
                    {canSee &&
                      `：${dev.others
                        .map(
                          (s) =>
                            `${s.name}（${evidenceText(s.evidenceType, s.evidenceDate)}）`,
                        )
                        .join('、')}`}
                  </span>
                  {canDev &&
                    canSee &&
                    dev.others.map((s) => (
                      <Button
                        key={s.id}
                        type="link"
                        size="small"
                        style={{ padding: 0 }}
                        onClick={() =>
                          setCandidate({
                            projectId: p.id,
                            title: devTitle,
                            count: dev.candidates.length,
                            supplier: s,
                          })
                        }
                      >
                        加 {s.name} 为候选
                      </Button>
                    ))}
                </Card>
              )}
            </>
          )}
        </div>
      </DocColumns>
      <ProjectItemsModal
        project={items ? p : undefined}
        onClose={() => setItems(false)}
        onDone={() => {
          setItems(false);
          load();
        }}
      />
      <TargetModal
        project={targetOpen ? p : undefined}
        onClose={() => setTargetOpen(false)}
        onDone={() => {
          setTargetOpen(false);
          load();
        }}
      />
      <CandidateModal
        target={candidate}
        canSeeSupplier={canSee}
        onClose={() => setCandidate(undefined)}
        onDone={() => {
          setCandidate(undefined);
          load();
        }}
      />
      <CandidateRecordModal
        open={record !== undefined}
        title={devTitle}
        candidates={dev?.candidates}
        checkedIds={record ?? undefined}
        canSeeSupplier={canSee}
        onLink={(c) => {
          setRecord(undefined);
          setCandidate({ projectId: p.id, title: devTitle, count: 0, link: c });
        }}
        onClose={() => setRecord(undefined)}
        onDone={() => {
          setRecord(undefined);
          load();
        }}
      />
      <CloseProjectModal
        target={
          close === undefined
            ? undefined
            : {
                id: p.id,
                done: close,
                solved: p.solved,
                total: p.total,
                dev:
                  devTask && dev
                    ? { qualified: dev.qualified, target: dev.target }
                    : undefined,
              }
        }
        onClose={() => setClose(undefined)}
        onDone={() => {
          setClose(undefined);
          load();
        }}
      />
    </div>
  );
};

export default ProjectDetailPage;
