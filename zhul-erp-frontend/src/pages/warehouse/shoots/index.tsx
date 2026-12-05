import { history, Link, useAccess } from '@umijs/max';
import type { TableColumnsType } from 'antd';
import { App, Button, Drawer, Input, Skeleton, Table } from 'antd';
import {
  ArrowUpRight,
  Camera,
  Clapperboard,
  Eye,
  Images,
  Search,
} from 'lucide-react';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Callout } from '@/components/Callout';
import { CellAlert } from '@/components/CellAlert';
import { useColumnSettings } from '@/components/ColumnSettings';
import SourceNos from '@/components/DocFields/SourceNos';
import { tableEmpty } from '@/components/EmptyState';
import { StatusSelect } from '@/components/FilterInputs';
import {
  FilterCard,
  FilterField,
  MainCard,
  PageHeader,
} from '@/components/ListLayout';
import { useOnReactivate } from '@/components/PageTabs/hooks';
import { RowActions, rowActionsWidth } from '@/components/RowActions';
import MediaDrawer from '@/pages/operations/media/MediaDrawer';
import { STATUS_TONE as VIDEO_TONE } from '@/pages/operations/videos/components';
import { ErrorHint } from '@/pages/product/components/EmptyHint';
import { auditColumns } from '@/pages/purchase/components';
import { useAppTheme } from '@/theme/AppTheme';
import { PAGER_STYLE, usePageSize } from '@/utils/pageSize';
import { tableScrollX } from '@/utils/tableScroll';
import {
  ACCEPT_IMAGE,
  DOC_PATHS,
  MediaTile,
  Pill,
  ReasonModal,
  ShootStatusPill,
  sub,
  UploadTile,
  usePreview,
  WAREHOUSE_PATHS,
} from '../components';
import {
  readBizError,
  type ShootDetail,
  type ShootMedia,
  type ShootTask,
  shootApi,
} from '../service';
import ReusePicker, { ReuseTile } from './ReusePicker';

/** 帮助文字：help-texts.md「实拍任务」，关键词范围以 search-scope.md 为准 */
/** 拍好的营销图去了哪里：素材库的营销实拍、这个商品的视频任务（openspec shoot-to-video） */
const Destinations: React.FC<{
  photos: number;
  video?: NonNullable<ShootDetail['video']>;
  canOpenVideo: boolean;
}> = ({ photos, video, canOpenVideo }) => {
  const { palette } = useAppTheme();
  const row = (
    icon: React.ReactNode,
    title: React.ReactNode,
    sub: React.ReactNode,
    action?: React.ReactNode,
  ) => (
    <div
      style={{
        display: 'flex',
        alignItems: 'center',
        gap: 12,
        padding: '12px 16px',
      }}
    >
      <span style={{ color: palette.sub, display: 'inline-flex' }}>{icon}</span>
      <div style={{ flex: 1, minWidth: 0 }}>
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 8,
            fontWeight: 600,
            color: palette.ink,
          }}
        >
          {title}
        </div>
        <div style={{ fontSize: 12, color: palette.sub }}>{sub}</div>
      </div>
      {action}
    </div>
  );
  return (
    <div
      style={{
        borderRadius: 12,
        border: `1px solid ${palette.hairline}`,
      }}
    >
      {row(
        <Images size={18} />,
        '素材库 · 营销实拍',
        `${photos} 张，可发客户，已用于发品`,
      )}
      <div style={{ height: 1, background: palette.hairline }} />
      {row(
        <Clapperboard size={18} />,
        <>
          视频任务
          {video && (
            <Pill tone={VIDEO_TONE[video.status as keyof typeof VIDEO_TONE]}>
              {video.statusName}
            </Pill>
          )}
        </>,
        !video
          ? '这个型号没有对应的商品档案，没有加入视频任务'
          : video.status === 2 || video.status === 3
            ? `已加入 ${video.count} 张；视频任务${video.statusName}，新拍的等生成结束后加入`
            : video.newMaterial
              ? `已加入 ${video.count} 张；补拍的已加入，提示运营重新生成`
              : `已加入 ${video.count} 张，由运营生成视频`,
        video && canOpenVideo && (
          <Button
            type="link"
            icon={<ArrowUpRight size="1em" />}
            onClick={() => history.push(`/operations/videos/${video.id}`)}
          >
            去视频任务
          </Button>
        ),
      )}
    </div>
  );
};

export const HELP = {
  page: '还没有营销图的型号到货后，拍 6 张带公司 Logo 摆台的营销图就完成；每个型号拍一次，拍好的图进素材库，以后同型号一直可以用（验货照片和视频在验收入库时上传）。拍够后营销图默认用于发品，并自动加入这个商品的视频任务，由运营生成视频',
  keyword: '可搜：型号、品牌、采购入库单号、销售订单编号',
} as const;

const NEED_PHOTOS = 6;

/** 还缺几张营销图 */
const missingText = (t: ShootTask) =>
  t.photoCount < NEED_PHOTOS
    ? `营销图还差 ${NEED_PHOTOS - t.photoCount} 张`
    : '';

const Shoots: React.FC = () => {
  const { palette } = useAppTheme();
  const access = useAccess();
  const canEdit = !!access['warehouse:shoot:edit'];
  const [status, setStatus] = useState<number | 'all'>(1);
  const [pending, setPending] = useState<number>();
  const [keyword, setKeyword] = useState('');
  const [query, setQuery] = useState<string>();
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = usePageSize(20);
  const [rows, setRows] = useState<ShootTask[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string>();
  const [open, setOpen] = useState<number>();

  const load = useCallback(async () => {
    setLoading(true);
    setError(undefined);
    try {
      const res = await shootApi.page({
        keyword: query,
        status: status === 'all' ? undefined : status,
        page,
        pageSize,
      });
      setRows(res.records);
      setTotal(res.total);
    } catch (e) {
      setError(readBizError(e).message);
    } finally {
      setLoading(false);
    }
  }, [query, status, page, pageSize]);
  const refreshCount = useCallback(() => {
    shootApi
      .counts()
      .then((c) => setPending(c.pending))
      .catch(() => setPending(undefined));
  }, []);
  useEffect(() => {
    load();
  }, [load]);
  // 从其他页面返回时重新取数（audit UI-055）
  useOnReactivate(load);
  useEffect(refreshCount, [refreshCount]);

  const columns: TableColumnsType<ShootTask> = [
    {
      title: '型号 · 品牌 · 品类',
      dataIndex: 'model',
      width: 220,
      fixed: 'left',
      render: (v: string, r) => (
        <div>
          <b style={{ color: palette.ink }}>{v}</b>
          {sub(
            palette.mute,
            [r.brand, r.category].filter(Boolean).join(' · ') || '—',
          )}
        </div>
      ),
    },
    {
      title: '来源单号',
      key: 'source',
      width: 180,
      // 第一行入库单号（上一张单据，公共 SourceNos）；第二行是这批货要供给的销售订单，单独一行、也能点（UI-139：原来是灰色纯文字）
      render: (_, r) => (
        <div>
          <SourceNos
            refs={[{ no: r.grNo, href: DOC_PATHS.receipt(r.receiptId) }]}
          />
          {r.soNo &&
            (r.soId ? (
              <div style={{ fontSize: 12 }}>
                <Link
                  to={WAREHOUSE_PATHS.salesOrder(r.soId)}
                  className="zhul-link zhul-link-doc"
                >
                  {r.soNo}
                </Link>
              </div>
            ) : (
              sub(palette.mute, r.soNo)
            ))}
        </div>
      ),
    },
    {
      title: '素材',
      key: 'media',
      width: 240,
      render: (_, r) => {
        if (r.status === 3) return sub(palette.mute, r.skipReason);
        if (r.reusedFromTaskId)
          return sub(palette.green, '复用了同型号已有素材');
        const done = r.status === 2;
        return (
          <div>
            <b
              style={{
                fontSize: 12,
                color: done ? palette.green : palette.ink,
              }}
            >
              营销图 {Math.min(r.photoCount, NEED_PHOTOS)}/{NEED_PHOTOS}
              {r.photoCount > NEED_PHOTOS &&
                ` (+${r.photoCount - NEED_PHOTOS})`}
            </b>
            {!done && (
              <div>
                <CellAlert>{missingText(r)}</CellAlert>
              </div>
            )}
          </div>
        );
      },
    },
    {
      title: '状态',
      dataIndex: 'status',
      width: 100,
      render: (v: number, r) => (
        <ShootStatusPill value={v}>{r.statusName}</ShootStatusPill>
      ),
    },
    {
      title: '拍摄人',
      dataIndex: 'shooterName',
      width: 110,
      render: (v?: string) =>
        v || <span style={{ color: palette.mute }}>—</span>,
    },
    ...auditColumns<ShootTask>(),
    {
      title: '操作',
      key: 'actions',
      width: rowActionsWidth(1),
      fixed: 'right',
      render: (_, r) => {
        const shoot = r.status === 1 && canEdit;
        return (
          <RowActions
            inline={[
              {
                key: 'open',
                label: shoot ? '拍摄' : '查看',
                icon: shoot ? <Camera size={18} /> : <Eye size={18} />,
                onClick: () => setOpen(r.id),
              },
            ]}
          />
        );
      },
    },
  ];
  const columnsSet = useColumnSettings('warehouse-shoots', columns);

  const apply = () => {
    setQuery(keyword.trim() || undefined);
    setPage(1);
  };

  return (
    <div>
      <PageHeader help={HELP.page} />
      <FilterCard
        instant
        onSearch={apply}
        onReset={() => {
          // 重置回默认视图：待拍摄
          setKeyword('');
          setQuery(undefined);
          setStatus(1);
          setPage(1);
        }}
        minColumn={130}
      >
        <FilterField label="关键词" span={2} help={HELP.keyword}>
          <Input
            allowClear
            prefix={<Search size={16} />}
            value={keyword}
            onChange={(e) => setKeyword(e.target.value)}
            onPressEnter={apply}
            placeholder="型号、品牌、采购入库单号"
            aria-label="关键词"
          />
        </FilterField>
        <FilterField label="状态">
          <StatusSelect<number>
            value={status === 'all' ? undefined : status}
            onChange={(v) => {
              setStatus(v ?? 'all');
              setPage(1);
            }}
            options={[
              { value: 1, label: '待拍摄', count: pending },
              { value: 2, label: '已完成' },
              { value: 3, label: '已跳过' },
            ]}
          />
        </FilterField>
      </FilterCard>
      {error ? (
        <ErrorHint message={error} onRetry={load} />
      ) : (
        <MainCard
          settings={columnsSet.settings}
          count={total}
          loading={loading}
        >
          <Table<ShootTask>
            rowKey="id"
            columns={columnsSet.columns}
            dataSource={rows}
            loading={loading}
            scroll={{ x: tableScrollX(columnsSet.columns) }}
            locale={{
              emptyText: tableEmpty(
                status === 1
                  ? '没有待拍摄的任务；验收入库后合格的型号会出现在这里'
                  : '没有符合条件的实拍任务',
                loading,
              ),
            }}
            pagination={{
              ...PAGER_STYLE,
              current: page,
              pageSize,
              total,
              onChange: (p, s) => {
                setPage(p);
                setPageSize(s);
              },
            }}
          />
        </MainCard>
      )}
      <ShootDrawer
        id={open}
        canEdit={canEdit}
        onClose={() => setOpen(undefined)}
        onChanged={() => {
          load();
          refreshCount();
        }}
      />
    </div>
  );
};

// ---------------------------------------------------------------- 拍摄抽屉

const SLOTS = [
  { type: 3, title: '营销图', need: NEED_PHOTOS, accept: ACCEPT_IMAGE },
];

const ShootDrawer: React.FC<{
  id?: number;
  canEdit: boolean;
  onClose: () => void;
  onChanged: () => void;
}> = ({ id, canEdit, onClose, onChanged }) => {
  const { palette } = useAppTheme();
  const { message } = App.useApp();
  const preview = usePreview();
  const [d, setD] = useState<ShootDetail>();
  const [error, setError] = useState<string>();
  const [skipping, setSkipping] = useState(false);
  const [showMedia, setShowMedia] = useState(false);
  const [reusing, setReusing] = useState(false);
  const access = useAccess();
  /** 素材库菜单：拍摄时参考这个型号已有的验货记录、供方实拍等 */
  const canViewMedia = !!access.operationsMedia;
  /** 多个文件同时上传完时，挂到任务上的请求排队发，界面按最后一次结果显示 */
  const queue = useRef<Promise<void>>(Promise.resolve());

  /** 取失败时「重试」重新取，不是关掉抽屉（UI-139 第 6 批 C6） */
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    if (id === undefined) return;
    // 换任务或关闭后，上一个任务迟到的回包作废（UI-017 同型）
    let alive = true;
    setD(undefined);
    setError(undefined);
    shootApi
      .detail(id)
      .then((next) => {
        if (alive) setD(next);
      })
      .catch((e) => {
        if (alive) setError(readBizError(e).message);
      });
    return () => {
      alive = false;
    };
    // retry 只用来触发重新取数
  }, [id, retry]);

  /** 抽屉当前打开的任务：上传、删除完成时已换了任务，就只刷新列表、不改写抽屉（UI-017） */
  const current = useRef(id);
  current.current = id;

  const update = (next: ShootDetail) => {
    if (next.task.id !== current.current) {
      onChanged();
      return;
    }
    if (d && next.task.status !== d.task.status) {
      message.success(
        next.task.status === 2
          ? '营销图够 6 张，任务已完成'
          : '营销图不足 6 张，回到待拍摄',
      );
    }
    setD(next);
    onChanged();
  };
  const run = async (fn: () => Promise<ShootDetail>) => {
    try {
      update(await fn());
    } catch (e) {
      message.error(readBizError(e).message);
    }
  };

  const t = d?.task;
  const editable = canEdit && !!t && t.status !== 3 && !t.reusedFromTaskId;
  const of = (type: number) =>
    d?.media.filter((m) => m.mediaType === type) ?? [];
  const tile = (m: ShootMedia, removable: boolean) => (
    <MediaTile
      key={m.id}
      attachment={{ id: m.attachmentId, fileName: m.fileName, kind: m.kind }}
      onOpen={() =>
        preview.open({ id: m.attachmentId, fileName: m.fileName, kind: m.kind })
      }
      onRemove={
        removable && t
          ? () => run(() => shootApi.removeMedia(t.id, m.attachmentId))
          : undefined
      }
    />
  );

  return (
    <Drawer
      mask={{ closable: false }}
      open={id !== undefined}
      onClose={onClose}
      size="min(760px, 96vw)"
      destroyOnHidden
      title={
        t ? (
          <span
            style={{ display: 'inline-flex', gap: 10, alignItems: 'center' }}
          >
            实拍任务 · {t.model}
            <ShootStatusPill value={t.status}>{t.statusName}</ShootStatusPill>
          </span>
        ) : (
          '实拍任务'
        )
      }
      footer={
        t && (
          <div style={{ display: 'flex', gap: 8 }}>
            {canEdit && t.status === 1 && (
              <Button onClick={() => setSkipping(true)}>跳过</Button>
            )}
            <span style={{ flex: 1 }} />
            {canViewMedia && (
              <Button onClick={() => setShowMedia(true)}>这个型号的素材</Button>
            )}
            <Button
              // lint-ui-ignore choice-primary: 拍摄完成后「关闭」就是这一步的主操作，不是选中态
              type={t.status === 2 ? 'primary' : 'default'}
              onClick={onClose}
            >
              关闭
            </Button>
          </div>
        )
      }
    >
      {error ? (
        <ErrorHint message={error} onRetry={() => setRetry((n) => n + 1)} />
      ) : !t || !d ? (
        <Skeleton active />
      ) : (
        <div style={{ display: 'grid', gap: 14 }}>
          <div style={{ color: palette.mute }}>
            {[t.brand, t.category, t.grNo, t.soNo].filter(Boolean).join(' · ')}
          </div>
          {t.status === 3 && (
            <div style={{ color: palette.sub }}>已跳过：{t.skipReason}</div>
          )}
          {t.reusedFromTaskId && (
            <div style={{ color: palette.greenInk }}>
              复用了同型号已有的素材
            </div>
          )}
          {SLOTS.map((s) => {
            const list = of(s.type);
            const ok = list.length >= s.need;
            return (
              <div
                key={s.type}
                style={{
                  padding: '14px 16px',
                  borderRadius: 12,
                  background: palette.inset,
                }}
              >
                <div
                  style={{
                    display: 'flex',
                    gap: 8,
                    alignItems: 'center',
                    marginBottom: 10,
                  }}
                >
                  <b style={{ color: palette.ink }}>{s.title}</b>
                  <Pill tone={ok ? 'green' : 'orange'}>
                    {list.length}/{s.need}
                  </Pill>
                </div>
                <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
                  {list.map((m) => tile(m, editable))}
                  {editable && (
                    <UploadTile
                      ownerType="SHOOT"
                      ownerId={t.id}
                      accept={s.accept}
                      onUploaded={(a) => {
                        queue.current = queue.current.then(() =>
                          run(() => shootApi.addMedia(t.id, a.id)),
                        );
                      }}
                    />
                  )}
                  {editable && <ReuseTile onClick={() => setReusing(true)} />}
                  {!editable && list.length === 0 && (
                    <span style={{ fontSize: 12, color: palette.mute }}>
                      没有
                    </span>
                  )}
                </div>
              </div>
            );
          })}
          {(t.status === 2 || d.video) && (
            <Destinations
              photos={of(3).length}
              video={d.video ?? undefined}
              canOpenVideo={!!access.operationsVideos}
            />
          )}
          <Callout>
            拍 6 张带公司 Logo 摆台的营销图，够了任务自动完成。图片归到「
            {t.brand} {t.model}
            」名下，进素材库「营销实拍」并用于发品，同时加入这个商品的视频任务。验收入库的照片、商品档案里的图片可以「选已有图片」直接引用，不用重拍。
          </Callout>
        </div>
      )}
      {preview.node}
      {t && (
        <ReusePicker
          open={reusing}
          taskId={t.id}
          subtitle={[`${t.brand} ${t.model}`, missingText(t)]
            .filter(Boolean)
            .join(' · ')}
          count={of(3).length}
          need={NEED_PHOTOS}
          onClose={() => setReusing(false)}
          onDone={update}
        />
      )}
      <MediaDrawer
        open={showMedia}
        brand={t?.brand}
        model={t?.model}
        onClose={() => setShowMedia(false)}
      />
      <ReasonModal
        open={skipping}
        title="跳过拍摄"
        placeholder="如：客户不需要、重复入库"
        okText="跳过"
        onCancel={() => setSkipping(false)}
        onOk={async (reason) => {
          if (!t) return;
          await run(() => shootApi.skip(t.id, reason));
          setSkipping(false);
        }}
      />
    </Drawer>
  );
};

export default Shoots;
