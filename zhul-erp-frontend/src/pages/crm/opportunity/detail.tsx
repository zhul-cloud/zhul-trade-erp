import { history, Link, useAccess, useParams } from '@umijs/max';
import { Alert, App, Button, Skeleton } from 'antd';
import {
  ArrowLeftRight,
  ArrowRight,
  Ban,
  CircleCheck,
  CircleX,
  Download,
  FilePlus,
  Pencil,
  Trash2,
  Trophy,
  Undo2,
} from 'lucide-react';
import React, { useCallback, useEffect, useState } from 'react';
import { Callout } from '@/components/Callout';
import { useConfirmDanger } from '@/components/ConfirmDanger';
import { CountryText } from '@/components/CountryText';
import { MoreActions, PageHeader } from '@/components/ListLayout';
import { usePageTitle } from '@/components/PageTabs/hooks';
import UrlText from '@/components/UrlText';
import { UserName } from '@/components/UserName';
import { StatusPill } from '@/pages/inquiry/shared/components';
import { EmptyHint, ErrorHint } from '@/pages/product/components/EmptyHint';
import { useCountries } from '@/pages/product/components/useCountries';
import RecordFollowupModal from '@/pages/sales/followup/RecordFollowupModal';
import { useAppTheme } from '@/theme/AppTheme';
import { DICT_SOURCE_CHANNEL, useDictOptions } from '@/utils/dict';
import { formatDateTime } from '@/utils/format';
import {
  AutoCloseHint,
  Card,
  FileChip,
  fileMeta,
  iconButton,
  MigratedPill,
  Pill,
  PreviewButton,
  StagePill,
} from './components';
import {
  AUTO_CLOSE_DAYS,
  CATEGORY_ACTIVE,
  CATEGORY_INVALID,
  LIST_PATH,
} from './constants';
import { CloseModal, CreateInquiryModal, EditModal } from './dialogs';
import {
  type OpportunityDetail,
  type OpportunityStage,
  opportunityApi,
  readBizError,
} from './service';

const EMPTY = '—';

const OpportunityDetailPage: React.FC = () => {
  const { labelOf: sourceLabel } = useDictOptions(
    DICT_SOURCE_CHANNEL,
    '未设置',
  );
  const { id } = useParams<{ id: string }>();
  const { palette } = useAppTheme();
  const { message, modal } = App.useApp();
  const { zhOf } = useCountries();
  const confirmDanger = useConfirmDanger();
  const access = useAccess() as Record<string, boolean>;
  const canEdit = !!access['crm:opportunity:edit'];
  const canRecord = !!access['crm:followup:record'];
  const [recording, setRecording] = useState(false);
  const canDelete = !!access['crm:opportunity:delete'];

  const [detail, setDetail] = useState<OpportunityDetail | null>();
  usePageTitle(
    detail ? `商机 ${detail.opportunityCode}` : undefined,
    detail?.opportunityCode,
  );
  const [stages, setStages] = useState<OpportunityStage[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [closeKind, setCloseKind] = useState<'INVALID' | 'LOST' | null>(null);
  // 补填超期自动结束的原因（12-04 反馈第 6 条）
  const [filling, setFilling] = useState(false);
  const [editing, setEditing] = useState(false);
  const [creatingInquiry, setCreatingInquiry] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      setDetail(await opportunityApi.detail(Number(id)));
    } catch (e) {
      const err = readBizError(e);
      if (err.message.includes('不存在')) setDetail(null);
      else setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    load();
    opportunityApi
      .stages()
      .then(setStages)
      .catch(() => undefined);
  }, [load]);

  const active = stages.filter((s) => s.category === CATEGORY_ACTIVE);
  const run = async (fn: () => Promise<unknown>, ok: string) => {
    setBusy(true);
    try {
      await fn();
      message.success(ok);
      await load();
    } catch (e) {
      message.error(readBizError(e).message);
    } finally {
      setBusy(false);
    }
  };

  if (loading && detail === undefined) {
    return (
      <>
        <PageHeader title="商机详情" />
        <Card>
          <Skeleton active paragraph={{ rows: 8 }} />
        </Card>
      </>
    );
  }
  if (error) {
    return (
      <>
        <PageHeader title="商机详情" />
        <ErrorHint message={error} onRetry={load} />
      </>
    );
  }
  if (!detail) {
    return (
      <>
        <PageHeader title="商机详情" />
        <EmptyHint
          title="商机不存在"
          description="它可能已被删除，或不在你的数据权限范围内。"
          actionText="返回列表"
          onAction={() => history.push(LIST_PATH)}
        />
      </>
    );
  }

  const d = detail;
  const isActive = d.stageCategory === CATEGORY_ACTIVE;

  /** 有关联询盘时列出、不能删；没有时确认后软删除，客户档案保留 */
  const askDelete = () => {
    if (d.inquiries.length > 0) {
      const dialog = modal.info({
        title: '这条商机不能删除',
        width: 540,
        okText: '知道了',
        content: (
          <div style={{ display: 'grid', gap: 8 }}>
            <div style={{ color: palette.sub }}>
              已经有下面这些询盘关联它。要删除商机，先删除这些询盘（询盘有报价单、PI、订单时也不能删）；只是不再跟进的话，可以用「结束商机」。
            </div>
            <div>
              <b style={{ color: palette.ink }}>询盘单</b>{' '}
              <span style={{ fontSize: 12, color: palette.mute }}>
                {d.inquiries.length} 条
              </span>
            </div>
            {d.inquiries.map((q) => (
              <div
                key={q.id}
                style={{ display: 'flex', justifyContent: 'space-between' }}
              >
                <button
                  type="button"
                  className="zhul-link zhul-link-doc"
                  onClick={() => {
                    dialog.destroy();
                    history.push(`/inquiry/customer-inquiries/${q.id}`);
                  }}
                >
                  {q.inquiryCode}
                </button>
                <StatusPill status={q.status} />
              </div>
            ))}
          </div>
        ),
      });
      return;
    }
    confirmDanger({
      title: '删除这条商机？',
      content: (
        <>
          <div style={{ fontWeight: 600, marginBottom: 6 }}>
            {d.opportunityCode} · {d.customerName}
          </div>
          删除后商机从列表和统计里消失，客户档案保留；可以联系管理员恢复。只是不再跟进的话，建议用「结束商机」标为流失或无效，记录会保留在统计里。
        </>
      ),
      cancelText: '再想想',
      onOk: async () => {
        try {
          await opportunityApi.remove(d.id);
          message.success('商机已删除');
          history.push(LIST_PATH);
        } catch (e) {
          message.error(readBizError(e).message);
        }
      },
    });
  };
  const idx = active.findIndex((s) => s.code === d.stageCode);
  const next = idx >= 0 ? active[idx + 1] : undefined;
  const last = active[active.length - 1];
  const inValidStage = idx >= 0 && active[idx].countsAsValid;
  // 结束状态时，阶段条停在结束前的阶段
  const railIdx = isActive
    ? idx
    : active.findIndex((s) => s.code === d.reopenStageCode);

  // 阶段卡只留往前走的两个动作（推进、记跟进，都用次按钮）；输单 / 无效、调整阶段收进页头「更多」，
  // 页头主按钮是当前这一步：进行中「创建询盘单」，已结束「重新打开」（UI-139 C8）
  const actions = canEdit && isActive && (next || canRecord) && (
    <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
      {next && (
        <Button
          icon={<ArrowRight size="1em" />}
          loading={busy}
          onClick={() =>
            run(
              () => opportunityApi.changeStage(d.id, next.code),
              `已推进到 ${next.code} ${next.name}`,
            )
          }
        >
          推进到 {next.code} {next.name}
        </Button>
      )}
      {canRecord && (
        <Button icon={<Pencil size="1em" />} onClick={() => setRecording(true)}>
          记一次跟进
        </Button>
      )}
    </div>
  );
  const onMore = (key: string) => {
    if (key === 'lost') setCloseKind('LOST');
    else if (key === 'invalid') setCloseKind('INVALID');
    else if (key === 'delete') askDelete();
    else if (key.startsWith('stage:')) {
      const code = key.slice('stage:'.length);
      run(() => opportunityApi.changeStage(d.id, code), '阶段已更新');
    }
  };

  const kv = (label: string, value?: React.ReactNode, mute?: boolean) => (
    <div style={{ minWidth: 0 }}>
      <div style={{ fontSize: 12, color: palette.mute, marginBottom: 4 }}>
        {label}
      </div>
      <div
        style={{
          color: mute || !value ? palette.mute : palette.ink,
          fontWeight: 600,
          overflowWrap: 'anywhere',
        }}
      >
        {value || EMPTY}
      </div>
    </div>
  );

  return (
    <div style={{ color: palette.ink }}>
      <PageHeader
        title={d.opportunityCode}
        tags={
          <>
            <StagePill
              code={d.stageCode}
              name={d.stageName}
              category={d.stageCategory}
              index={idx}
            />
            <Pill tone="gray">
              {sourceLabel(d.sourceChannel)}
              {d.aliLevel ? ` · ${d.aliLevel}` : ''}
            </Pill>
            {d.customerNameMissing && <Pill tone="orange">未填客户名称</Pill>}
            <MigratedPill migrated={d.migrated} />
          </>
        }
        sub={`${d.customerName} · 首次接触 ${d.firstContactDate} · 负责人 ${d.ownerName || '未分配'}${d.country ? ` · ${zhOf(d.country)}` : ''}`}
        extra={
          <>
            {canEdit && (
              <Button
                type="text"
                icon={<Pencil size={16} />}
                style={{ color: palette.link }}
                onClick={() => setEditing(true)}
              >
                编辑
              </Button>
            )}
            <MoreActions
              items={[
                canEdit &&
                  isActive &&
                  !busy &&
                  (inValidStage
                    ? {
                        key: 'lost',
                        label: '标记输单',
                        icon: <CircleX size={16} />,
                      }
                    : {
                        key: 'invalid',
                        label: '标记无效',
                        icon: <Ban size={16} />,
                      }),
                canEdit &&
                  isActive &&
                  !busy && {
                    key: 'stage',
                    label: '调整阶段',
                    icon: <ArrowLeftRight size={16} />,
                    children: active
                      .filter((s) => s.code !== d.stageCode)
                      .map((s) => ({
                        key: `stage:${s.code}`,
                        label: `${s.code} ${s.name}`,
                      })),
                  },
                canDelete &&
                  !busy && {
                    key: 'delete',
                    label: '删除',
                    icon: <Trash2 size={16} />,
                    danger: true,
                  },
              ]}
              onClick={onMore}
            />
            {isActive ? (
              <Button
                type="primary"
                icon={<FilePlus size={16} />}
                onClick={() => setCreatingInquiry(true)}
              >
                创建询盘单
              </Button>
            ) : (
              canEdit && (
                <>
                  <Button
                    type={d.pendingReason ? 'default' : 'primary'}
                    icon={<Undo2 size={16} />}
                    loading={busy}
                    onClick={() =>
                      run(() => opportunityApi.reopen(d.id), '已重新打开')
                    }
                  >
                    重新打开
                  </Button>
                  {d.pendingReason && (
                    <Button
                      type="primary"
                      icon={<Pencil size={16} />}
                      onClick={() => setFilling(true)}
                    >
                      补填原因
                    </Button>
                  )}
                </>
              )
            )}
          </>
        }
      />

      {d.migrated && (
        <Alert
          type="info"
          showIcon
          style={{ marginBottom: 16 }}
          title="这条商机从旧系统迁移，可以照常跟进；推进阶段、结束、重新打开、修改或从它创建询盘后，就成为普通商机。"
        />
      )}
      <Card title="阶段" extra={actions} style={{ marginBottom: 20 }}>
        {!isActive && (
          <div
            style={{
              marginBottom: 16,
              padding: '10px 14px',
              borderRadius: 10,
              background: palette.inset,
              color: palette.sub,
            }}
          >
            已结束：{d.stageName}
            {d.closeReasonLabel ? `（${d.closeReasonLabel}）` : ''}
            {d.closeNote ? `，${d.closeNote}` : ''}
            {d.pendingReason &&
              `。满 ${AUTO_CLOSE_DAYS} 天没有赢单或输单，系统自动结束，请补上真实原因`}
          </div>
        )}
        {isActive && d.autoCloseOn && (
          <AutoCloseHint
            on={d.autoCloseOn}
            style={{ marginBottom: 16, display: 'block' }}
          />
        )}
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: `repeat(${active.length || 7}, 1fr)`,
            gap: 8,
          }}
        >
          {active.map((s, i) => {
            const done = i < railIdx;
            const cur = i === railIdx;
            return (
              <div
                key={s.code}
                aria-current={cur ? 'step' : undefined}
                style={{
                  padding: '12px 14px',
                  borderRadius: 12,
                  // lint-ui-ignore choice-card: 商机阶段的当前步骤，属于「当前步骤」，沿用主题色浅底（D42）
                  background: cur ? palette.primarySoft : palette.inset,
                  border: `1px solid ${cur ? palette.primaryLine : palette.hairline}`,
                  opacity: !isActive && !cur && !done ? 0.6 : 1,
                }}
              >
                <div
                  style={{
                    fontSize: 12,
                    fontWeight: 600,
                    color: cur
                      ? palette.link
                      : done
                        ? palette.green
                        : palette.mute,
                  }}
                >
                  {done && (
                    <CircleCheck size="1em" style={{ marginRight: 6 }} />
                  )}
                  {s.code}
                </div>
                <div
                  style={{
                    fontWeight: cur ? 600 : 400,
                    color: cur
                      ? palette.ink
                      : done
                        ? palette.sub
                        : palette.mute,
                  }}
                >
                  {s.name}
                </div>
              </div>
            );
          })}
        </div>
        {isActive && (
          <Callout icon={<Trophy size="1em" />} style={{ marginTop: 12 }}>
            <b style={{ color: palette.ink }}>
              收款到账后系统自动赢单，不用手动标记。
            </b>{' '}
            发 PI 后自动推进到 {last ? `${last.code} ${last.name}` : '最后阶段'}
            ；记跟进勾选「客户给了反馈 / 在谈条件」自动推进到 S5 / S6。
          </Callout>
        )}
        <div style={{ marginTop: 8, fontSize: 12, color: palette.mute }}>
          可以前进或退回到任一阶段；S1、S2 没做成标记无效，S3 起标记输单。
        </div>
      </Card>

      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'minmax(0, 1fr) 380px',
          gap: 20,
          alignItems: 'start',
        }}
      >
        <div style={{ display: 'grid', gap: 20 }}>
          <Card
            title="客户与联系方式"
            extra={
              <button
                type="button"
                className="zhul-link"
                onClick={() => history.push(`/customer/list/${d.customerId}`)}
              >
                去客户档案补全
              </button>
            }
          >
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(3, 1fr)',
                gap: 20,
              }}
            >
              {kv('联系人', d.contactName)}
              {kv(
                '客户名称',
                d.customerNameMissing ? (
                  '未填写（出报价单前需补全）'
                ) : (
                  // 客户名可跳客户详情，并能返回（UI-139）；不是单号，用普通链接样式，与列表 CustomerCell 一致
                  <Link
                    to={`/customer/list/${d.customerId}`}
                    className="zhul-link"
                  >
                    {d.customerName}
                  </Link>
                ),
                d.customerNameMissing,
              )}
              {kv('国家/地区', d.country && <CountryText value={d.country} />)}
              {kv('WhatsApp', d.whatsapp)}
              {kv('邮箱', d.email)}
              {kv('联系电话', d.phone)}
              {kv('官网', d.website && <UrlText>{d.website}</UrlText>)}
              {kv('客户编码', d.customerCode)}
            </div>
          </Card>

          <Card title="需求摘要">
            <div
              style={{
                color: d.demandSummary ? palette.sub : palette.mute,
                lineHeight: 1.7,
                whiteSpace: 'pre-wrap',
              }}
            >
              {d.demandSummary || '还没有填写需求摘要'}
            </div>
            {d.attachments.length > 0 && (
              <div
                style={{
                  display: 'flex',
                  flexWrap: 'wrap',
                  gap: 10,
                  marginTop: 16,
                }}
              >
                {d.attachments.map((a) => (
                  <FileChip
                    key={a.id}
                    fileName={a.fileName}
                    contentType={a.contentType}
                    meta={fileMeta(
                      a.contentType,
                      a.fileSize,
                      a.createBy,
                      a.createTime,
                    )}
                    actions={
                      <>
                        <PreviewButton
                          id={d.id}
                          attachmentId={a.id}
                          name={a.fileName}
                        />
                        <button
                          type="button"
                          aria-label={`下载 ${a.fileName}`}
                          style={iconButton}
                          onClick={async () => {
                            try {
                              await opportunityApi.downloadAttachment(
                                d.id,
                                a.id,
                              );
                            } catch (e) {
                              message.error(readBizError(e).message);
                            }
                          }}
                        >
                          <Download size="1em" />
                        </button>
                      </>
                    }
                  />
                ))}
              </div>
            )}
          </Card>

          <Card
            title="关联询盘"
            extra={
              isActive && (
                <button
                  type="button"
                  className="zhul-link"
                  onClick={() => setCreatingInquiry(true)}
                >
                  创建询盘单
                </button>
              )
            }
          >
            {d.inquiries.length === 0 ? (
              <div style={{ color: palette.mute }}>
                {isActive
                  ? '还没有询盘。客户需求明确后，可以从这里创建询盘单交给 AI 解析。'
                  : '还没有询盘。商机已结束，老客户的新需求请在询盘单列表新建。'}
              </div>
            ) : (
              <div style={{ display: 'grid', gap: 8 }}>
                {d.inquiries.map((q) => {
                  return (
                    <div
                      key={q.id}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: 16,
                        padding: '12px 16px',
                        borderRadius: 12,
                        background: palette.inset,
                      }}
                    >
                      <button
                        type="button"
                        className="zhul-link zhul-link-doc"
                        onClick={() =>
                          history.push(`/inquiry/customer-inquiries/${q.id}`)
                        }
                      >
                        {q.inquiryCode}
                      </button>
                      <StatusPill status={q.status} />
                      <span style={{ color: palette.mute }}>
                        {q.totalOrderCount} 张询盘单 · {q.inquiryDate}
                      </span>
                    </div>
                  );
                })}
              </div>
            )}
          </Card>
        </div>

        <Card title="阶段记录">
          <ol style={{ listStyle: 'none', margin: 0, padding: 0 }}>
            {d.stageLogs.map((l, i) => {
              const title =
                l.action === 1
                  ? `登记商机（${l.toStage} ${l.toStageName}）`
                  : l.action === 4
                    ? `重新打开：${l.fromStageName} → ${l.toStage} ${l.toStageName}`
                    : l.action === 3 && l.fromStage === l.toStage
                      ? `补填原因（${l.toStageName}）`
                      : `${l.fromStage} ${l.fromStageName} → ${l.action === 3 ? l.toStageName : `${l.toStage} ${l.toStageName}`}`;
              return (
                <li key={l.id} style={{ display: 'flex', gap: 12 }}>
                  <div
                    style={{
                      display: 'flex',
                      flexDirection: 'column',
                      alignItems: 'center',
                      width: 12,
                    }}
                  >
                    <span
                      style={{
                        width: 10,
                        height: 10,
                        borderRadius: 5,
                        marginTop: 5,
                        background: i === 0 ? palette.link : palette.control,
                      }}
                    />
                    {i < d.stageLogs.length - 1 && (
                      <span
                        style={{
                          flex: 1,
                          width: 2,
                          background: palette.hairline,
                          marginTop: 4,
                        }}
                      />
                    )}
                  </div>
                  <div style={{ paddingBottom: 18, minWidth: 0 }}>
                    <div style={{ fontWeight: 600, color: palette.ink }}>
                      {title}
                    </div>
                    <div
                      style={{
                        fontSize: 12,
                        color: palette.mute,
                        marginTop: 2,
                      }}
                    >
                      <UserName value={l.operator} /> ·{' '}
                      {formatDateTime(l.createTime)}
                    </div>
                    {(l.reasonLabel || l.note) && (
                      <div
                        style={{
                          fontSize: 12,
                          color: palette.sub,
                          marginTop: 4,
                        }}
                      >
                        {[l.reasonLabel, l.note].filter(Boolean).join('：')}
                      </div>
                    )}
                  </div>
                </li>
              );
            })}
          </ol>
        </Card>
      </div>

      <RecordFollowupModal
        open={recording}
        target={{ customerId: d.customerId, customerName: d.customerName }}
        onClose={() => setRecording(false)}
        onDone={() => {
          setRecording(false);
          load();
        }}
      />
      <CloseModal
        detail={d}
        fill
        kind={
          filling
            ? d.stageCategory === CATEGORY_INVALID
              ? 'INVALID'
              : 'LOST'
            : null
        }
        onClose={() => setFilling(false)}
        onDone={() => {
          setFilling(false);
          load();
        }}
      />
      <CloseModal
        detail={d}
        kind={closeKind}
        onClose={() => setCloseKind(null)}
        onDone={() => {
          setCloseKind(null);
          load();
        }}
      />
      <EditModal
        detail={editing ? d : null}
        onClose={() => setEditing(false)}
        onDone={() => {
          setEditing(false);
          load();
        }}
      />
      <CreateInquiryModal
        detail={d}
        advanceTo={
          isActive && !inValidStage
            ? active.find((s) => s.countsAsValid)
            : undefined
        }
        open={creatingInquiry}
        onClose={() => setCreatingInquiry(false)}
      />
    </div>
  );
};

export default OpportunityDetailPage;
