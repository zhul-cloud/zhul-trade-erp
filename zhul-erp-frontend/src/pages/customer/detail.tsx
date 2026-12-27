import { history, useAccess, useParams, useSearchParams } from '@umijs/max';
import { Button, Dropdown, Skeleton } from 'antd';
import {
  ArrowLeftRight,
  Ellipsis,
  FileText,
  FileUp,
  Inbox,
  Info,
  MapPin,
  Merge,
  Pencil,
  SquarePen,
  UserPlus,
  Wallet,
  Waves,
} from 'lucide-react';
import React, { useCallback, useEffect, useState } from 'react';
import { Callout } from '@/components/Callout';
import { CountryPending } from '@/components/CountryText';
import { ErrorState } from '@/components/EmptyState';
import { PageHeader } from '@/components/ListLayout';
import { MissingFields } from '@/components/MissingFields';
import { useOnReactivate, usePageTitle } from '@/components/PageTabs/hooks';
import { tabsActions } from '@/components/PageTabs/store';
import { UserName } from '@/components/UserName';
import EntriesDrawer from '@/pages/finance/credits/EntriesDrawer';
import { type CreditAccount, creditApi } from '@/pages/finance/credits/service';
import { EmptyHint, ErrorHint } from '@/pages/product/components/EmptyHint';
import { useCountries } from '@/pages/product/components/useCountries';
import type { RecordTarget } from '@/pages/sales/followup/RecordFollowupModal';
import { useAppTheme } from '@/theme/AppTheme';
import { DICT_SOURCE_CHANNEL, useDictOptions } from '@/utils/dict';
import { formatAmount, formatDateTime } from '@/utils/format';
import {
  BackgroundActions,
  BackgroundCard,
  useBackgroundReports,
} from './background/components';
import { useBackgroundPrecheck } from './background/precheck';
import ChatSection from './chat/ChatSection';
import { useChatUpload } from './chat/useChatUpload';
import {
  LIST_PATH,
  PartyGroups,
  Pill,
  RolePill,
  SectionCard,
  StatusPill,
  TransferModal,
} from './components';
import {
  CURRENCY_OPTIONS,
  labelOf,
  PAYMENT_OPTIONS,
  placeIsDestination,
  SHIPPING_OPTIONS,
} from './constants';
import {
  FollowupChainCard,
  FollowupSection,
  SopStageCard,
  useCustomerFollowup,
} from './FollowupSection';
import ForwardersCard from './ForwardersCard';
import { PutIntoPoolModal, useClaim } from './pool';
import CompletenessCard from './profile/CompletenessCard';
import ContactsCard, { ContactModal } from './profile/ContactsCard';
import GradeCard from './profile/GradeCard';
import ManualMergeModal from './profile/ManualMergeModal';
import ModuleEditModal from './profile/ModuleEditModal';
import ProfileModules from './profile/ProfileModules';
import { type Contact, type Profile, profileApi } from './profile/service';
import { GradeBadge, Stars } from './profile/ui';
import { type CustomerDetail, customerApi, readBizError } from './service';
import { localTimeInfo, zoneLabel } from './time';

const Field: React.FC<{
  label: string;
  children?: React.ReactNode;
  full?: boolean;
  mono?: boolean;
}> = ({ label, children, full, mono }) => {
  const { palette } = useAppTheme();
  const empty = isEmptyField(children);
  return (
    <div style={{ gridColumn: full ? '1 / -1' : undefined, minWidth: 0 }}>
      <dt style={{ fontSize: 13, color: palette.mute, marginBottom: 6 }}>
        {label}
      </dt>
      <dd
        className={mono ? 'num' : undefined}
        style={{
          margin: 0,
          fontSize: 14,
          fontWeight: 600,
          color: empty ? palette.mute : palette.ink,
          wordBreak: 'break-word',
        }}
      >
        {empty ? '—' : children}
      </dd>
    </div>
  );
};

const isEmptyField = (v: React.ReactNode) =>
  v === undefined || v === null || v === '' || v === false;

/**
 * 字段网格：有值的字段照常排，空字段合成末尾一行「未填：… · 去补全」（UI-139 第 6 批 C14：客户详情原来约 3900px，
 * 一半是「—」）；onFill 给能编辑的人打开编辑页。
 */
const Grid: React.FC<{ children: React.ReactNode; onFill?: () => void }> = ({
  children,
  onFill,
}) => {
  const rows = React.Children.toArray(children).filter(React.isValidElement);
  const emptyRow = (r: React.ReactElement) =>
    r.type === Field &&
    isEmptyField((r.props as { children?: React.ReactNode }).children);
  const filled = rows.filter((r) => !emptyRow(r));
  const empty = rows
    .filter(emptyRow)
    .map((r) => (r.props as { label: string }).label);
  return (
    <>
      {filled.length > 0 && (
        <dl
          style={{
            display: 'grid',
            gridTemplateColumns:
              'repeat(auto-fit, minmax(max(240px, calc(50% - 12px)), 1fr))',
            gap: '20px 24px',
            margin: 0,
          }}
        >
          {filled}
        </dl>
      )}
      <MissingFields labels={empty} onFill={onFill} />
    </>
  );
};

/** 客户当地时间（每分钟刷新） */
const LocalTimeCard: React.FC<{ timezone: string }> = ({ timezone }) => {
  const { palette } = useAppTheme();
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 60_000);
    return () => window.clearInterval(timer);
  }, []);
  const info = timezone ? localTimeInfo(timezone, now) : null;
  const diff = info
    ? info.diffHours === 0
      ? '与北京时间相同'
      : `比北京${info.diffHours < 0 ? '晚' : '早'} ${Math.abs(info.diffHours)} 小时`
    : '';
  return (
    <SideCard title="客户当地时间">
      {info ? (
        <>
          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            <span
              className="num"
              style={{
                fontSize: 28,
                fontWeight: 600,
                color: palette.ink,
                lineHeight: 1,
              }}
            >
              {info.time}
            </span>
            <span
              style={{
                padding: '2px 10px',
                borderRadius: 12,
                fontSize: 12,
                fontWeight: 600,
                color: info.working ? palette.green : palette.sub,
                background: info.working ? palette.greenSoft : palette.inset,
              }}
            >
              {info.working ? '工作时间' : '非工作时间'}
            </span>
          </div>
          <div style={{ fontSize: 13, color: palette.sub }}>
            {zoneLabel(timezone)} · {diff}
          </div>
          <div style={{ fontSize: 12, color: palette.mute, lineHeight: 1.6 }}>
            当地 9:00–18:00 显示「工作时间」，方便安排电话和 WhatsApp 联系。
          </div>
        </>
      ) : (
        <div style={{ fontSize: 13, color: palette.mute }}>
          还没有设置时区。编辑客户选择时区后，这里会显示客户当地时间。
        </div>
      )}
    </SideCard>
  );
};

const SideCard: React.FC<{ title: string; children: React.ReactNode }> = ({
  title,
  children,
}) => {
  const { palette } = useAppTheme();
  return (
    <section
      className="zhul-card"
      style={{
        display: 'flex',
        flexDirection: 'column',
        gap: 14,
        padding: 20,
      }}
    >
      <h2
        style={{ margin: 0, fontSize: 14, fontWeight: 600, color: palette.ink }}
      >
        {title}
      </h2>
      {children}
    </section>
  );
};

const SideRow: React.FC<{ label: string; children: React.ReactNode }> = ({
  label,
  children,
}) => {
  const { palette } = useAppTheme();
  return (
    <div
      style={{
        display: 'flex',
        justifyContent: 'space-between',
        alignItems: 'center',
        gap: 12,
        fontSize: 13,
      }}
    >
      <span style={{ color: palette.mute }}>{label}</span>
      <span style={{ color: palette.ink, fontWeight: 600, textAlign: 'right' }}>
        {children || '—'}
      </span>
    </div>
  );
};

/** 客户余额（spec finance/customer-credit「余额管理页面」）：只读，点「流水」看明细 */
const CreditCard: React.FC<{ customerId: number; customerName: string }> = ({
  customerId,
  customerName,
}) => {
  const { palette } = useAppTheme();
  const [rows, setRows] = useState<CreditAccount[]>([]);
  const [viewing, setViewing] = useState<CreditAccount>();
  const [error, setError] = useState<string>();
  const [retry, setRetry] = useState(0);
  // retry 只用来触发重新取数
  useEffect(() => {
    let live = true;
    setError(undefined);
    creditApi
      .ofCustomer(customerId)
      .then((v) => live && setRows(v))
      .catch((e) => live && setError(readBizError(e).message));
    return () => {
      live = false;
    };
  }, [customerId, retry]);
  // 取失败就地说明加重试，不当作「没有余额」整块消失（UI-139 第 6 批复审 C6）
  if (error)
    return (
      <SideCard title="客户余额">
        <ErrorState
          compact
          message={`客户余额没能加载：${error}`}
          onRetry={() => setRetry((n) => n + 1)}
        />
      </SideCard>
    );
  if (rows.length === 0) return null;
  return (
    <SideCard title="客户余额">
      {rows.map((a) => (
        <div
          key={`${a.currencyCode}-${a.businessUnitId ?? 0}`}
          style={{
            padding: '10px 12px',
            borderRadius: 12,
            background: palette.inset,
          }}
        >
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              fontSize: 12,
              color: palette.mute,
            }}
          >
            {a.currencyCode} 可用余额
            {a.businessUnitName ? ` · ${a.businessUnitName}` : ''}
            <button
              type="button"
              className="zhul-link"
              style={{ marginLeft: 'auto' }}
              onClick={() => setViewing(a)}
            >
              流水
            </button>
          </div>
          <div
            style={{
              fontSize: 16,
              fontWeight: 600,
              fontVariantNumeric: 'tabular-nums',
              color: a.available > 0 ? palette.ink : palette.mute,
            }}
          >
            {formatAmount(a.available, a.currencyCode)}
          </div>
          {a.occupied > 0 && (
            <div style={{ fontSize: 12, color: palette.mute }}>
              另有 {formatAmount(a.occupied, a.currencyCode)} 被{' '}
              {a.occupiers.map((o) => o.sourceNo).join('、')} 占用（未转订单）
            </div>
          )}
        </div>
      ))}
      <EntriesDrawer
        open={!!viewing}
        account={viewing ? { ...viewing, customerName } : undefined}
        onClose={() => setViewing(undefined)}
        readOnly
      />
    </SideCard>
  );
};

const CustomerDetailPage: React.FC = () => {
  const { labelOf: sourceLabel } = useDictOptions(DICT_SOURCE_CHANNEL);
  const { id } = useParams<{ id: string }>();
  const access = useAccess() as Record<string, boolean>;
  const { palette } = useAppTheme();
  const { labelOf: countryLabel, zhOf } = useCountries();
  const [record, setRecord] = useState<CustomerDetail | null>();
  // 经商机登记的客户可能暂缺名称，标签和返回条用展示名（audit UI-073）
  usePageTitle(
    record ? `客户 ${record.displayName}` : undefined,
    record?.displayName,
  );
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string>();
  const [transferOpen, setTransferOpen] = useState(false);
  const [mergeOpen, setMergeOpen] = useState(false);
  const [profile, setProfile] = useState<Profile>();
  const [editModule, setEditModule] = useState<number>();
  // 公海客户认领前只读（spec master-data/customer-pool）：不显示跟进、背调、信用与编辑类操作
  const inPool = !!record?.inPool;
  // 详情加载完、确认不在公海后才取背调与跟进，否则这些接口会报「认领后才能操作」
  const ownedId = record && !inPool ? Number(id) : undefined;
  const bg = useBackgroundReports(ownedId);
  const precheck = useBackgroundPrecheck(ownedId);
  /** 背调前检查「去补充」联系人：改主联系人（没有时新增） */
  const [fixContact, setFixContact] = useState<Contact | 'new'>();
  const [poolOpen, setPoolOpen] = useState(false);
  const claim = useClaim();
  // 「跟进」分区：有客户跟进菜单权限才显示（openspec customer-followup）
  const showFollowup = !!access.salesFollowup && !!ownedId;
  const followup = useCustomerFollowup(Number(id), showFollowup);
  const canRecordFollowup = showFollowup && !!access['crm:followup:record'];
  /** 「记一次跟进」弹窗：页头主按钮和跟进卡里的次按钮共用 */
  const [recording, setRecording] = useState(false);
  /** 保存聊天后带出的跟进；关掉弹窗就清掉，手工记跟进不带它 */
  const [chatRecord, setChatRecord] = useState<RecordTarget>();
  const [chatKey, setChatKey] = useState(0);
  const chats = useChatUpload({
    onRecord: (t) => {
      setChatRecord(t);
      setRecording(true);
    },
    onChanged: () => setChatKey((n) => n + 1),
    onConfirmed: () => {
      followup.reload();
      setChatKey((n) => n + 1);
    },
  });
  /** 跳到某次上传的聊天：时间线的「看聊天」，或别的页面带 ?chat= 进来 */
  const [chatFocus, setChatFocus] = useState<{
    uploadId: number;
    nonce: number;
  }>();
  const viewChat = useCallback(
    (uploadId: number) => setChatFocus({ uploadId, nonce: Date.now() }),
    [],
  );
  const [search, setSearch] = useSearchParams();
  const chatParam = Number(search.get('chat')) || undefined;
  useEffect(() => {
    if (!chatParam) return;
    viewChat(chatParam);
    search.delete('chat');
    setSearch(search, { replace: true });
  }, [chatParam, search, setSearch, viewChat]);

  /** silent：返回刷新时不换成骨架屏、不卸载页面，取数失败保留原内容（audit UI-055） */
  const load = useCallback(
    async (silent?: boolean) => {
      if (!silent) {
        setLoading(true);
        setError(undefined);
      }
      try {
        setRecord(await customerApi.detail(Number(id)));
        setError(undefined);
      } catch (e) {
        const err = readBizError(e);
        if (err.message.includes('不存在')) setRecord(null);
        else if (!silent) setError(err.message);
      } finally {
        if (!silent) setLoading(false);
      }
    },
    [id],
  );

  // 档案单独加载：失败不影响客户基本信息展示
  const loadProfile = useCallback(() => {
    profileApi
      .get(Number(id))
      .then(setProfile)
      .catch(() => setProfile(undefined));
  }, [id]);
  // 从其他页面返回时静默重新取数，背调报告、背调前检查、跟进概况一并刷新（audit UI-055）
  useOnReactivate(() => {
    load(true);
    loadProfile();
    bg.reload();
    precheck.reload();
    followup.reload();
    setChatKey((n) => n + 1);
  });

  useEffect(() => {
    load();
    loadProfile();
  }, [load, loadProfile]);

  const back = () => tabsActions.backOr(LIST_PATH);
  const canEdit = !!access['partner:customer:edit'] && !inPool;
  const canBackground = !!access['partner:customer:background'];
  const fixPrecheck = canEdit
    ? (target: string) => {
        if (target.startsWith('profile:')) {
          setEditModule(Number(target.slice('profile:'.length)));
        } else if (target === 'contact') {
          const cs = profile?.contacts ?? [];
          setFixContact(cs.find((c) => c.primary) ?? cs[0] ?? 'new');
        }
      }
    : undefined;

  let body: React.ReactNode;
  let title: React.ReactNode = '客户详情';
  let tags: React.ReactNode = null;
  let actions: React.ReactNode = null;
  if (loading) {
    body = (
      <div
        className="zhul-card"
        style={{
          padding: 24,
        }}
      >
        <Skeleton active paragraph={{ rows: 12 }} />
      </div>
    );
  } else if (error) {
    body = <ErrorHint page message={error} onRetry={() => load()} />;
  } else if (!record) {
    body = (
      <EmptyHint
        title="客户不存在或无权查看"
        description="该客户可能已被删除，或不在你的数据范围内。"
        actionText="返回列表"
        onAction={back}
      />
    );
  } else {
    const r = record;
    title = <span style={{ wordBreak: 'break-word' }}>{r.displayName}</span>;
    tags = (
      <>
        {r.nameMissing && <Pill tone="orange">未填客户名称</Pill>}
        <RolePill value={r.customerRole} />
        {profile && profile.grade.finalGrade > 0 && (
          <GradeBadge value={profile.grade.finalGrade} />
        )}
        <StatusPill status={r.status} />
      </>
    );
    // 页头操作（照销售订单详情）：一个主按钮；常用的次要操作为文字按钮（最多两个）；其余收进「更多」
    const textBtn = (
      label: string,
      icon: React.ReactNode,
      onClick: () => void,
    ) => (
      <Button
        key={label}
        type="text"
        icon={icon}
        style={{ color: palette.link }}
        onClick={onClick}
      >
        {label}
      </Button>
    );
    const more = [
      ...(canEdit || access['partner:customer:transfer']
        ? [
            {
              key: 'pool',
              label: '放入公海',
              icon: <Waves size={16} />,
              onClick: () => setPoolOpen(true),
            },
          ]
        : []),
      ...(access['partner:customer:transfer']
        ? [
            {
              key: 'transfer',
              label: '转移',
              icon: <ArrowLeftRight size={16} />,
              onClick: () => setTransferOpen(true),
            },
          ]
        : []),
      ...(access['partner:customer:merge']
        ? [
            {
              key: 'merge',
              label: '合并',
              icon: <Merge size={16} />,
              onClick: () => setMergeOpen(true),
            },
          ]
        : []),
    ];
    const moreBtnWith = (list: typeof more) =>
      list.length > 0 && (
        <Dropdown
          trigger={['click']}
          placement="bottomRight"
          menu={{
            items: list.map(({ onClick: _, ...it }) => it),
            onClick: ({ key }) => list.find((x) => x.key === key)?.onClick(),
          }}
        >
          <Button
            type="text"
            shape="circle"
            icon={<Ellipsis size={18} />}
            aria-label="更多操作"
          />
        </Dropdown>
      );
    /**
     * 主按钮是最常做的那一步：能记跟进时是「记一次跟进」（2026-12-04 用户决定，原来是「AI 背调」，
     * 背调一个客户做一两次，跟进天天记）；没有跟进权限时依次退到「AI 背调」「编辑」。
     * 文字按钮按「补全档案 → AI 背调 → 编辑」取前两个，多出来的收进「更多」（UI-139 C8：文字按钮最多两个）。
     */
    const primary = canRecordFollowup
      ? 'followup'
      : canBackground
        ? 'background'
        : canEdit
          ? 'edit'
          : undefined;
    const goEdit = () => history.push(`${LIST_PATH}/${r.id}/edit`);
    const missing = profile?.completeness.missing ?? [];
    // 「补全档案」只在有缺项时出现，和「编辑」（基本资料）分开叫，不再两个「编辑」（UI-118）
    const showFill = canEdit && missing.length > 0;
    const showAiText = canBackground && primary !== 'background';
    const showEdit = canEdit && primary !== 'edit';
    const editInMore = showEdit && Number(showFill) + Number(showAiText) >= 2;
    const fillBtn =
      showFill &&
      textBtn('补全档案', <SquarePen size={16} />, () =>
        setEditModule(missing[0].module),
      );
    const editBtn =
      showEdit && !editInMore && textBtn('编辑', <Pencil size={16} />, goEdit);
    const moreList = [
      ...(editInMore
        ? [
            {
              key: 'edit',
              label: '编辑',
              icon: <Pencil size={16} />,
              onClick: goEdit,
            },
          ]
        : []),
      ...more,
    ];
    const primaryBtn =
      primary === 'followup' ? (
        <Button
          type="primary"
          icon={<Pencil size={18} />}
          onClick={() => setRecording(true)}
        >
          记一次跟进
        </Button>
      ) : primary === 'edit' ? (
        <Button type="primary" icon={<Pencil size={18} />} onClick={goEdit}>
          编辑
        </Button>
      ) : null;
    actions = inPool ? (
      // 公海客户认领前只读：跟进、背调、编辑都要先认领
      <Button
        type="primary"
        icon={<UserPlus size={18} />}
        onClick={() => claim(r, () => load())}
      >
        认领
      </Button>
    ) : canBackground ? (
      <BackgroundActions
        customerId={r.id}
        customerName={r.displayName}
        running={bg.running}
        onStarted={bg.reload}
        precheck={precheck}
        onFix={fixPrecheck}
        buttonType={primary === 'background' ? 'primary' : 'text'}
        // 照原型 B1：文字按钮 → 更多 → 主按钮；「上传报告」收进「更多」
        layout={(aiButton, openUpload) => (
          <>
            {fillBtn}
            {showAiText && aiButton}
            {editBtn}
            {moreBtnWith([
              {
                key: 'upload',
                label: '上传报告',
                icon: <FileUp size={16} />,
                onClick: openUpload,
              },
              ...moreList,
            ])}
            {primary === 'background' ? aiButton : primaryBtn}
          </>
        )}
      />
    ) : (
      <>
        {fillBtn}
        {editBtn}
        {moreBtnWith(moreList)}
        {primaryBtn}
      </>
    );
    const payment = labelOf(PAYMENT_OPTIONS, r.paymentMethod);
    const summary = [
      r.currency,
      r.incoterm && `${r.incoterm} ${r.incotermPlace}`,
      payment &&
        [
          payment,
          r.depositRatio != null && `${r.depositRatio}% 定金`,
          r.paymentDays != null && `${r.paymentDays} 天`,
        ]
          .filter(Boolean)
          .join(' '),
    ]
      .filter(Boolean)
      .join(' · ');
    const cp = profile?.countryProfile;
    body = (
      <>
        {inPool && (
          <Callout
            tone="action"
            role="status"
            icon={<Inbox size="1em" />}
            onPage
            style={{
              marginBottom: 16,
              color: palette.ink,
            }}
          >
            <b>在公海</b>
            {[
              r.lastOwnerName && `上一任负责人 ${r.lastOwnerName}`,
              r.poolReason && `原因：${r.poolReason}`,
              r.poolAt &&
                `${formatDateTime(r.poolAt).slice(0, 16)}${r.poolByName ? ` ${r.poolByName} 放入` : ''}`,
            ]
              .filter(Boolean)
              .map((t) => ` · ${t}`)
              .join('')}
            <span style={{ color: palette.mute }}>
              ；认领后才能修改资料、新建单据
            </span>
          </Callout>
        )}
        <div
          style={{
            display: 'flex',
            gap: 20,
            alignItems: 'flex-start',
            flexWrap: 'wrap',
          }}
        >
          <div style={{ flex: '1 1 440px', minWidth: 0 }}>
            {showFollowup && (
              <FollowupSection
                customerId={r.id}
                customerName={r.displayName}
                canRecord={canRecordFollowup}
                data={followup.data}
                failed={followup.failed}
                onChanged={followup.reload}
                recording={recording}
                onRecording={(open) => {
                  setRecording(open);
                  if (!open) setChatRecord(undefined);
                }}
                record={chatRecord}
                onViewChat={viewChat}
              />
            )}
            {ownedId && (
              <ChatSection
                customerId={r.id}
                canUpload={canRecordFollowup}
                reloadKey={chatKey}
                focus={chatFocus}
                onUpload={() => chats.start(r.id, r.displayName)}
                onResume={chats.resume}
                onChanged={followup.reload}
              />
            )}
            {profile && <CompletenessCard profile={profile} />}
            {profile && (
              <GradeCard
                customerId={r.id}
                customerName={r.displayName}
                grade={profile.grade}
                potential={profile.potentialRating}
                canAdjust={canEdit}
                onChanged={loadProfile}
              />
            )}
            {cp?.fxControl === 3 && (
              <div
                role="alert"
                style={{
                  marginBottom: 16,
                  padding: '10px 16px',
                  borderRadius: 12,
                  fontSize: 13,
                  color: palette.ink,
                  background: palette.orangeSoft,
                }}
              >
                <b style={{ color: palette.orange }}>
                  {zhOf(r.country)}外汇管制严格
                </b>
                ，注意收款方式{cp.fxNote ? `：${cp.fxNote}` : ''}
              </div>
            )}
            {profile && (
              <ProfileModules
                profile={profile}
                canEditCountry={!!access.systemCountryProfiles}
                onEdit={canEdit ? setEditModule : undefined}
              />
            )}
            <SectionCard icon={<Info size="1em" />} title="基本信息">
              <Grid onFill={canEdit ? goEdit : undefined}>
                <Field label="客户编码" mono>
                  {r.customerCode}
                </Field>
                <Field label="客户简称">{r.shortName}</Field>
                <Field label="中文名称">{r.nameCn}</Field>
                <Field label="小满客户编号">{r.externalRef}</Field>
                <Field label="备注" full>
                  {r.remark}
                </Field>
              </Grid>
            </SectionCard>
            <SectionCard icon={<MapPin size="1em" />} title="注册地址与税务">
              <Grid onFill={canEdit ? goEdit : undefined}>
                <Field label="国家/地区">
                  {r.country ? countryLabel(r.country) : <CountryPending />}
                </Field>
                <Field label="州/省">{r.state}</Field>
                <Field label="城市">{r.city}</Field>
                <Field label="邮编">{r.postcode}</Field>
                <Field label="详细地址（英文）" full>
                  {r.address}
                </Field>
                <Field label="税号" mono>
                  {r.taxId}
                </Field>
                <Field label="时区">
                  {r.timezone && zoneLabel(r.timezone)}
                </Field>
              </Grid>
            </SectionCard>
            <SectionCard icon={<Wallet size="1em" />} title="默认交易条件">
              <div
                style={{
                  padding: '14px 16px',
                  marginBottom: 20,
                  borderRadius: 12,
                  fontSize: 16,
                  fontWeight: 600,
                  background: palette.inset,
                }}
              >
                {summary}
              </div>
              <Grid onFill={canEdit ? goEdit : undefined}>
                <Field label="默认币种">
                  {CURRENCY_OPTIONS.find((c) => c.value === r.currency)?.label}
                </Field>
                <Field label="贸易术语">
                  {r.incoterm && `${r.incoterm} ${r.incotermPlace}`}
                </Field>
                <Field label="付款方式">{payment}</Field>
                {r.depositRatio != null && (
                  <Field label="定金比例">{`${r.depositRatio}%`}</Field>
                )}
                {r.paymentDays != null && (
                  <Field label="账期">{`${r.paymentDays} 天`}</Field>
                )}
                <Field label="信用额度" mono>
                  {r.creditLimit != null &&
                    formatAmount(r.creditLimit, r.creditCurrency)}
                </Field>
                <Field label="运输方式">
                  {labelOf(SHIPPING_OPTIONS, r.shippingMethod)}
                </Field>
                {/* C、D 组术语的地点就是目的港，不重复显示（用户决定 10） */}
                {!placeIsDestination(r.incoterm) && (
                  <Field label="目的港">{r.destinationPort}</Field>
                )}
              </Grid>
            </SectionCard>
            <SectionCard icon={<FileText size="1em" />} title="收货与单证信息">
              <PartyGroups parties={r.parties} countryLabel={countryLabel} />
            </SectionCard>
          </div>
          <aside
            aria-label="负责人与系统信息"
            style={{
              flex: '0 0 320px',
              maxWidth: '100%',
              display: 'flex',
              flexDirection: 'column',
              gap: 20,
            }}
          >
            {showFollowup && <FollowupChainCard data={followup.data} />}
            {showFollowup && <SopStageCard data={followup.data} />}
            {bg.reports ? (
              <BackgroundCard
                customerId={r.id}
                reports={bg.reports}
                precheck={precheck.data}
                onFix={fixPrecheck}
              />
            ) : (
              // 取失败就地说明加重试，不当作「还没有背调」（UI-139 第 6 批复审 C6）
              bg.error && (
                <SideCard title="背调报告">
                  <ErrorState
                    compact
                    message={`背调报告没能加载：${bg.error}`}
                    onRetry={bg.reload}
                  />
                </SideCard>
              )
            )}
            {profile && (
              <ContactsCard
                customerId={r.id}
                customerName={r.displayName}
                contacts={profile.contacts}
                missing={
                  profile.completeness.missing.find((m) => m.module === 4)
                    ?.labels ?? []
                }
                canEdit={canEdit}
                onChanged={() => {
                  loadProfile();
                  load();
                  precheck.reload();
                }}
              />
            )}
            {!inPool && (
              <ForwardersCard
                customerId={r.id}
                customerName={r.displayName}
                canEdit={canEdit}
              />
            )}
            {record && !inPool && (
              <CreditCard
                customerId={record.id}
                customerName={record.displayName}
              />
            )}
            <SideCard title="负责与归属">
              <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                <span
                  style={{
                    width: 36,
                    height: 36,
                    borderRadius: 18,
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    fontWeight: 600,
                    color: palette.link,
                    background: palette.primarySoft, // lint-ui-ignore primary-soft: 负责人头像，同全站头像写法
                  }}
                >
                  {(r.ownerName || '?').slice(0, 1)}
                </span>
                <div>
                  <div style={{ fontWeight: 600, color: palette.ink }}>
                    {r.ownerName || '未分配'}
                  </div>
                  <div style={{ fontSize: 12, color: palette.mute }}>
                    负责业务员{r.ownerDeptName ? ` · ${r.ownerDeptName}` : ''}
                  </div>
                </div>
              </div>
              <SideRow label="客户来源">
                {sourceLabel(r.sourceChannel)}
                {r.aliLevel ? ` · ${r.aliLevel}` : ''}
              </SideRow>
              <SideRow label="潜力评级">
                <Stars value={profile?.potentialRating} />
              </SideRow>
              <SideRow label="经营等级">
                <GradeBadge
                  value={profile?.grade.finalGrade}
                  adjusted={!!profile?.grade.adjust}
                />
              </SideRow>
              <SideRow label="所在国家">
                {r.country ? zhOf(r.country) : <CountryPending />}
              </SideRow>
            </SideCard>
            <LocalTimeCard timezone={r.timezone} />
            <SideCard title="系统信息">
              <SideRow label="创建人">
                <UserName value={r.createBy} />
              </SideRow>
              <SideRow label="创建时间">
                <span className="num">{formatDateTime(r.createTime)}</span>
              </SideRow>
              <SideRow label="更新人">
                <UserName value={r.updateBy} />
              </SideRow>
              <SideRow label="更新时间">
                <span className="num">{formatDateTime(r.updateTime)}</span>
              </SideRow>
            </SideCard>
          </aside>
          {chats.node}
          <ManualMergeModal
            open={mergeOpen}
            customerId={r.id}
            onClose={() => setMergeOpen(false)}
            onDone={(keepId) => {
              setMergeOpen(false);
              if (keepId === r.id) {
                load();
                loadProfile();
              } else {
                // 当前客户已被并入另一个客户：替换当前页，返回条不再指向已删除的客户（audit UI-058）
                history.replace(`${LIST_PATH}/${keepId}`);
              }
            }}
          />
          <PutIntoPoolModal
            open={poolOpen}
            customers={[
              { id: r.id, name: r.displayName, ownerName: r.ownerName },
            ]}
            onClose={() => setPoolOpen(false)}
            onDone={() => {
              setPoolOpen(false);
              load();
            }}
          />
          <TransferModal
            open={transferOpen}
            customers={[r]}
            onClose={() => setTransferOpen(false)}
            onDone={() => {
              setTransferOpen(false);
              back();
            }}
          />
          {profile && (
            <ModuleEditModal
              open={editModule != null}
              module={editModule ?? 1}
              profile={profile}
              onClose={() => setEditModule(undefined)}
              onDone={() => {
                setEditModule(undefined);
                loadProfile();
                load();
                precheck.reload();
              }}
            />
          )}
          {record && (
            <ContactModal
              open={!!fixContact}
              customerId={record.id}
              customerName={record.displayName}
              contact={fixContact === 'new' ? undefined : fixContact}
              first={(profile?.contacts.length ?? 0) === 0}
              onClose={() => setFixContact(undefined)}
              onDone={() => {
                setFixContact(undefined);
                loadProfile();
                precheck.reload();
              }}
            />
          )}
        </div>
      </>
    );
  }

  return (
    <div style={{ color: palette.ink }}>
      <PageHeader
        title={title}
        tags={tags}
        sub={
          record
            ? [
                record.nameCn,
                record.customerCode,
                zhOf(record.country),
                record.city,
              ]
                .filter(Boolean)
                .join(' · ')
            : undefined
        }
        extra={actions}
      />
      {body}
    </div>
  );
};

export default CustomerDetailPage;
