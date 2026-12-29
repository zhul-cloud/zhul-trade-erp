import { App, Button, Checkbox, Input, Modal, Spin, Upload } from 'antd';
import {
  ChevronDown,
  ChevronUp,
  CirclePlay,
  FileText,
  Image,
  LoaderCircle,
  Plus,
  X,
} from 'lucide-react';
import React, { useEffect, useRef, useState } from 'react';
import FileName from '@/components/FileName';
import { HelpTip } from '@/components/ListLayout';
import { Card, Pill } from '@/pages/inquiry/shared/components';
import type { Tone } from '@/pages/inquiry/shared/constants';
import { poRefTone } from '@/pages/purchase/components';
import {
  AS_STATUS_TONE,
  RQ_STATUS_TONE,
  TH_STATUS_TONE,
} from '@/pages/sales/after-sales/service';
import { useAppTheme } from '@/theme/AppTheme';
import { docHref } from './inventoryService';
import {
  type Attachment,
  attachmentApi,
  type OwnerType,
  readBizError,
} from './service';

export { Card, Pill };

export const WAREHOUSE_PATHS = {
  shipments: '/purchase/shipments',
  receipts: '/warehouse/receipts',
  shoots: '/warehouse/shoots',
  order: (id: number) => `/purchase/orders/${id}`,
  salesOrder: (id: number) => `/sales/orders/${id}`,
};

// ---------------------------------------------------------------- 状态

const tone =
  (meta: Record<number, Tone>) =>
  ({ value, children }: { value: number; children: React.ReactNode }) => (
    <Pill tone={meta[value] ?? 'gray'}>{children}</Pill>
  );

/** 发货单：在途 / 已入库 / 已作废 */
export const ShipStatusPill = tone({ 1: 'accent', 2: 'green', 3: 'mute' });
/** 差异类型：少发 / 不良 / 多发 */
export const DiffTypePill = tone({ 1: 'orange', 2: 'red', 3: 'cyan' });
/** 差异状态：待处理 / 已处理 */
export const DiffStatusPill = tone({ 1: 'orange', 2: 'green' });
/** 采购入库单：有效 / 已冲销 */
export const ReceiptStatusPill = tone({ 1: 'green', 2: 'mute' });
/** 实拍任务：待拍摄 / 已完成 / 已跳过 */
export const ShootStatusPill = tone({ 1: 'gray', 2: 'green', 3: 'mute' });

export const sub = (color: string, text: React.ReactNode) => (
  <div style={{ fontSize: 12, color }}>{text}</div>
);

// ---------------------------------------------------------------- 单据（change warehouse-logistics-docs）

/** 仓库物流单据的详情页地址 */
export const DOC_PATHS = {
  shipment: (id: number) => `/purchase/shipments/${id}`,
  receipt: (id: number) => `/warehouse/receipts/${id}`,
  outbound: (id: number) => `/warehouse/outbounds/${id}`,
  logistics: (id: number) => `/logistics/shipments/${id}`,
  receiptDoc: (id: number) => `/finance/receipts/${id}`,
  refund: (id: number) => `/finance/refunds/${id}`,
  payment: (id: number) => `/finance/payments/${id}`,
  payable: (id: number) => `/finance/payables/${id}`,
  fxSettlement: (id: number) => `/finance/fx-settlements/${id}`,
  fxDifference: (id: number) => `/finance/fx-settlements/differences/${id}`,
  payroll: (id: number) => `/finance/payroll/${id}`,
  partTime: (id: number) => `/finance/part-time-settlements/${id}`,
  expense: (id: number) => `/finance/expenses/${id}`,
  reimbursement: (id: number) => `/finance/reimbursements/${id}`,
  otherIncome: (id: number) => `/finance/other-incomes/${id}`,
};

const DOC_META: Record<
  string,
  {
    label: string;
    href?: (id: number, no: string) => string | undefined;
    tones?: Record<number, Tone>;
  }
> = {
  PO: { label: '采购订单', href: (id) => `/purchase/orders/${id}` },
  SO: { label: '销售订单', href: (id) => `/sales/orders/${id}` },
  SD: {
    label: '发货单',
    href: DOC_PATHS.shipment,
    tones: { 1: 'accent', 2: 'green', 3: 'mute' },
  },
  GR: {
    label: '采购入库单',
    href: DOC_PATHS.receipt,
    tones: { 1: 'green', 2: 'mute' },
  },
  OB: {
    label: '销售出库单',
    href: DOC_PATHS.outbound,
    tones: { 1: 'orange', 2: 'accent', 3: 'green', 4: 'mute' },
  },
  SH: {
    label: '出运单',
    href: DOC_PATHS.logistics,
    tones: { 1: 'accent', 2: 'green', 3: 'mute' },
  },
  ST: {
    label: '运费账单',
    href: () => '/logistics/statements',
    tones: { 1: 'orange', 2: 'green' },
  },
  SHOOT: {
    label: '实拍任务',
    href: () => '/warehouse/shoots',
    tones: { 1: 'gray', 2: 'green', 3: 'mute' },
  },
  // 财务收付退（change finance-cash-docs）
  PI: { label: '形式发票', href: (id) => `/sales/pi/${id}` },
  AS: {
    label: '售后单',
    href: (id) => `/sales/after-sales/${id}`,
    tones: AS_STATUS_TONE,
  },
  TH: {
    label: '销售退货单',
    href: (id) => `/sales/returns/${id}`,
    tones: TH_STATUS_TONE,
  },
  RA: {
    label: '退款申请',
    href: (id) => `/finance/refunds/requests/${id}`,
    tones: RQ_STATUS_TONE,
  },
  SK: {
    label: '收款单',
    href: (id) => DOC_PATHS.receiptDoc(id),
    tones: { 1: 'green', 2: 'mute' },
  },
  TK: {
    label: '退款单',
    href: (id) => DOC_PATHS.refund(id),
    tones: { 1: 'green', 2: 'mute' },
  },
  PY: {
    label: '付款单',
    href: (id) => DOC_PATHS.payment(id),
    tones: { 1: 'green', 2: 'mute' },
  },
  JH: {
    label: '结汇单',
    href: (id) => DOC_PATHS.fxSettlement(id),
    tones: { 1: 'green', 2: 'mute' },
  },
  HD: {
    label: '汇兑差异单',
    href: (id) => DOC_PATHS.fxDifference(id),
    tones: { 1: 'orange', 2: 'green', 3: 'mute' },
  },
  AP: {
    label: '应付单',
    href: (id) => DOC_PATHS.payable(id),
    tones: { 1: 'orange', 2: 'accent', 3: 'green', 4: 'mute' },
  },
  BX: {
    label: '报销单',
    href: (id) => DOC_PATHS.reimbursement(id),
    tones: { 1: 'orange', 2: 'green', 3: 'mute' },
  },
  GZ: { label: '工资表', href: (id) => DOC_PATHS.payroll(id) },
  JZ: {
    label: '兼职结算单',
    href: (id) => DOC_PATHS.partTime(id),
    tones: { 1: 'green', 2: 'mute' },
  },
  FE: {
    label: '费用单',
    href: (id) => DOC_PATHS.expense(id),
    tones: { 1: 'green', 2: 'mute' },
  },
  OI: {
    label: '其他收入',
    href: (id) => DOC_PATHS.otherIncome(id),
    tones: { 1: 'green', 2: 'mute' },
  },
  // 成本调整单、其他出库单等的来源单据（UI-139 C14：来源单据放进关联单据卡）
  // 地址复用库存流水的 docHref，不两处维护
  RR: { label: '退货入库单', href: (id) => docHref('RR', id) },
  PR: { label: '采购退货单', href: (id) => docHref('PR', id) },
  OO: { label: '其他出库单', href: (id) => docHref('OO', id) },
  CA: { label: '成本调整单', href: (id) => docHref('CA', id) },
};

/** 后端返回的关联单据转为关联单据卡片的行 */
export const relatedRows = (
  refs?: {
    type: string;
    id: number;
    no: string;
    status?: number;
    statusName?: string;
  }[],
) =>
  (refs ?? []).map((r) => {
    const m = DOC_META[r.type];
    return {
      label: m?.label ?? r.type,
      no: r.no,
      href: m?.href?.(r.id, r.no),
      statusName: r.statusName,
      tone:
        r.status == null
          ? undefined
          : r.type === 'PO'
            ? poRefTone(r.status, r.statusName)
            : (m?.tones?.[r.status] ?? 'accent'),
    };
  });

/** 明细里去重后的品牌、品类（列表的品牌、品类列） */
export const distinctOf = (
  items: { brand?: string; category?: string }[] | undefined,
  key: 'brand' | 'category',
) => [...new Set((items ?? []).map((i) => i[key]).filter(Boolean))] as string[];

/** 预计到货：在途且已过日期时标「超时未到」 */
export const ArrivalCell: React.FC<{ date?: string; overdue?: boolean }> = ({
  date,
  overdue,
}) => {
  const { palette } = useAppTheme();
  if (!date) return <span style={{ color: palette.mute }}>—</span>;
  return (
    <div>
      <span
        style={{
          color: overdue ? palette.orange : undefined,
          whiteSpace: 'nowrap',
        }}
      >
        {date}
      </span>
      {overdue && (
        <div>
          <Pill tone="orange">超时未到</Pill>
        </div>
      )}
    </div>
  );
};

export const trackingText = (carrier?: string, trackingNo?: string) =>
  [carrier, trackingNo].filter(Boolean).join(' ') || '—';

/**
 * 表格里的「快递 · 单号」：快递名称加粗，单号第二行；都没有时次要色「—」
 * （发货跟踪、待收货、采购退货列表与供应商详情「发货」「采购退货」页签共用）
 */
export const TrackingCell: React.FC<{
  carrier?: string;
  trackingNo?: string;
}> = ({ carrier, trackingNo }) => {
  const { palette } = useAppTheme();
  if (!carrier && !trackingNo)
    return <span style={{ color: palette.mute }}>—</span>;
  return (
    <div>
      <b style={{ color: palette.ink }}>{carrier || '—'}</b>
      {trackingNo && sub(palette.mute, trackingNo)}
    </div>
  );
};

/** 入库单的「合格 · 不良 · 差异」：合格成功色，有不良错误色、有差异警告色，为 0 次要色（入库列表、供应商详情「入库」页签共用） */
export const ReceiptQtyCell: React.FC<{
  qualified: number;
  defective: number;
  discrepancies: number;
}> = ({ qualified, defective, discrepancies }) => {
  const { palette } = useAppTheme();
  return (
    <span>
      <span style={{ color: palette.greenInk }}>{qualified}</span>
      {' · '}
      <span style={{ color: defective ? palette.redInk : palette.mute }}>
        {defective}
      </span>
      {' · '}
      <span style={{ color: discrepancies ? palette.orange : palette.mute }}>
        {discrepancies}
      </span>
    </span>
  );
};

// ---------------------------------------------------------------- 附件

const IMAGE_MAX = 10 * 1024 * 1024;
const VIDEO_MAX = 95 * 1024 * 1024;
const ACCEPT_ALL = 'image/jpeg,image/png,image/webp,video/mp4,video/quicktime';
export const ACCEPT_IMAGE = 'image/jpeg,image/png,image/webp';
export const ACCEPT_VIDEO = 'video/mp4,video/quicktime';

const isVideoFile = (f: File) =>
  f.type.startsWith('video/') || /\.(mp4|mov)$/i.test(f.name);

/** 上传前的大小提示（服务端按文件内容再校验一次） */
export const checkSize = (f: File) =>
  isVideoFile(f)
    ? f.size > VIDEO_MAX
      ? '视频不能超过 95MB'
      : undefined
    : f.size > IMAGE_MAX
      ? '图片不能超过 10MB'
      : undefined;

/** 附件预览：带登录态取文件后在弹窗里看图或播放视频 */
export const usePreview = () => {
  const { message } = App.useApp();
  const [state, setState] = useState<{
    name: string;
    video: boolean;
    /** PDF 等文件（kind 3）在弹窗里内嵌显示 */
    file?: boolean;
    url?: string;
  }>();
  useEffect(
    () => () => {
      if (state?.url) URL.revokeObjectURL(state.url);
    },
    [state?.url],
  );
  const open = async (a: { id: number; fileName: string; kind: number }) => {
    const kind = { video: a.kind === 2, file: a.kind === 3 };
    setState({ name: a.fileName, ...kind });
    try {
      const url = await attachmentApi.blobUrl(a.id);
      setState({ name: a.fileName, ...kind, url });
    } catch (e) {
      setState(undefined);
      message.error(readBizError(e).message);
    }
  };
  const node = (
    <Modal
      mask={{ closable: true }}
      open={!!state}
      title={state?.name}
      footer={null}
      width={state?.video ? 860 : 720}
      onCancel={() => setState(undefined)}
      destroyOnHidden
    >
      {!state?.url ? (
        <div style={{ padding: 60, textAlign: 'center' }}>
          <Spin />
        </div>
      ) : state.file ? (
        <iframe
          src={state.url}
          title={state.name}
          style={{ width: '100%', height: '70vh', border: 0, borderRadius: 8 }}
        />
      ) : state.video ? (
        // biome-ignore lint/a11y/useMediaCaption: 验货视频没有字幕
        <video
          src={state.url}
          controls
          autoPlay
          style={{ width: '100%', maxHeight: '70vh', borderRadius: 8 }}
        />
      ) : (
        <img
          src={state.url}
          alt={state.name}
          style={{ width: '100%', maxHeight: '70vh', objectFit: 'contain' }}
        />
      )}
    </Modal>
  );
  return { open, node };
};

/**
 * 缩略图地址 1 分钟内共用：签名地址每秒都不同，同一张图同时出现在照片格和「图里有哪些型号」时，
 * 分别取会把几 MB 的原图下载两遍。取失败的不留，下次重新取。
 */
const thumbUrls = new Map<number, Promise<string>>();
const thumbUrl = (id: number) => {
  let url = thumbUrls.get(id);
  if (!url) {
    url = attachmentApi.blobUrl(id);
    thumbUrls.set(id, url);
    const forget = () => thumbUrls.delete(id);
    url.then(() => window.setTimeout(forget, 60_000), forget);
  }
  return url;
};

/** 一张附件缩略图：图片取缩略图，视频显示播放图标；点击预览 */
export const MediaTile: React.FC<{
  attachment: {
    id: number;
    fileName: string;
    kind: number;
    processingStatus?: number;
  };
  label?: string;
  size?: number;
  onOpen: () => void;
  onRemove?: () => void;
}> = ({ attachment, label, size = 76, onOpen, onRemove }) => {
  const { palette } = useAppTheme();
  const [thumb, setThumb] = useState<string>();
  // 缩略图取不到（请求失败）或取到的不是能显示的图片（文件缺失、格式坏了）时统一回退：
  // 文件类型图标加「无法预览」（UI-139 C14：原来一处是空白方块、一处只有图标，看不出是加载失败）
  const [failed, setFailed] = useState(false);
  const video = attachment.kind === 2;
  const file = attachment.kind === 3;
  useEffect(() => {
    setFailed(false);
    setThumb(undefined);
    if (video || file) return undefined;
    let alive = true;
    thumbUrl(attachment.id)
      .then((u) => {
        if (alive) setThumb(u);
      })
      .catch(() => alive && setFailed(true));
    return () => {
      alive = false;
    };
  }, [attachment.id, video, file]);
  const showThumb = !!thumb && !failed;
  /** 列表行首的小图：放不下文字，只显示图或图标 */
  const tiny = size < 48;
  return (
    <div style={{ position: 'relative', width: size, height: size }}>
      <button
        type="button"
        onClick={onOpen}
        title={attachment.fileName}
        aria-label={`预览 ${attachment.fileName}`}
        style={{
          width: '100%',
          height: '100%',
          borderRadius: tiny ? 6 : 10,
          border: `1px solid ${palette.hairline}`,
          background: palette.inset,
          color: palette.sub,
          cursor: 'pointer',
          display: 'grid',
          placeItems: 'center',
          padding: 0,
          overflow: 'hidden',
        }}
      >
        {showThumb ? (
          <img
            src={thumb}
            alt=""
            onError={() => setFailed(true)}
            style={{ width: '100%', height: '100%', objectFit: 'cover' }}
          />
        ) : (
          <span style={{ display: 'grid', placeItems: 'center', gap: 2 }}>
            {video ? (
              <CirclePlay size="1em" style={{ fontSize: 22 }} />
            ) : file ? (
              <FileText size="1em" style={{ fontSize: 22 }} />
            ) : (
              <Image size="1em" style={{ fontSize: 20 }} />
            )}
            {tiny ? null : failed ? (
              <span style={{ fontSize: 12, color: palette.mute }}>
                无法预览
              </span>
            ) : (
              label && <span style={{ fontSize: 12 }}>{label}</span>
            )}
          </span>
        )}
      </button>
      {video &&
        !tiny &&
        (attachment.processingStatus === 1 ||
          attachment.processingStatus === 3) && (
          <span
            style={{
              position: 'absolute',
              left: 4,
              bottom: 4,
              padding: '0 4px',
              borderRadius: 4,
              fontSize: 12,
              lineHeight: '16px',
              color: '#fff',
              background:
                attachment.processingStatus === 1
                  ? palette.link
                  : palette.orange,
            }}
            title={
              attachment.processingStatus === 1
                ? '正在压缩，压缩完成前播放的是原视频'
                : '压缩失败，保留原视频，可以正常查看'
            }
          >
            {attachment.processingStatus === 1 ? '压缩中' : '未压缩'}
          </span>
        )}
      {onRemove && (
        <button
          type="button"
          onClick={onRemove}
          aria-label={`删除 ${attachment.fileName}`}
          style={{
            position: 'absolute',
            top: -6,
            right: -6,
            width: 20,
            height: 20,
            borderRadius: 10,
            border: 'none',
            background: palette.red,
            color: '#fff',
            fontSize: 10,
            cursor: 'pointer',
            display: 'grid',
            placeItems: 'center',
            padding: 0,
          }}
        >
          <X size="1em" />
        </button>
      )}
    </div>
  );
};

/**
 * 附件列表的增删总是基于最新的列表：一次选多份时各份上传先后完成，删除也可能发生在上传期间，
 * 不能各自拿渲染时的旧列表覆盖（audit UI-001）。组件卸载后迟到的上传结果不再写回
 */
export const useAttachmentList = (
  value: Attachment[],
  onChange?: (list: Attachment[]) => void,
) => {
  const latest = useRef(value);
  latest.current = value;
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);
  const set = (next: Attachment[]) => {
    latest.current = next;
    onChange?.(next);
  };
  return {
    add: (a: Attachment) => {
      if (alive.current && !latest.current.some((x) => x.id === a.id)) {
        set([...latest.current, a]);
      }
    },
    remove: (id: number) => set(latest.current.filter((x) => x.id !== id)),
  };
};

/** 上传按钮：选文件后逐个上传，成功一个回调一个 */
export const UploadTile: React.FC<{
  ownerType: OwnerType;
  /** 实拍任务的 ID：传入时素材直接按型号归档 */
  ownerId?: number;
  accept?: string;
  size?: number;
  /** 宽度，默认与 size 相同；给了宽度时图标与文字横排 */
  width?: number;
  /** 按钮文字，默认「上传」；传空字符串只显示图标 */
  label?: string;
  disabled?: boolean;
  /** 还能再加几份：一次选多份时超出的不上传 */
  remaining?: number;
  onUploaded: (a: Attachment) => void | Promise<void>;
}> = ({
  ownerType,
  ownerId,
  accept = ACCEPT_ALL,
  size = 76,
  width,
  label = '上传',
  disabled,
  remaining,
  onUploaded,
}) => {
  const { palette } = useAppTheme();
  const { message } = App.useApp();
  const [busy, setBusy] = useState(0);
  // 正在上传的份数：同一批文件的 beforeUpload 先后执行时，state 还来不及更新
  const inFlight = useRef(0);
  return (
    <Upload
      accept={accept}
      multiple
      showUploadList={false}
      disabled={disabled}
      beforeUpload={(file, batch) => {
        const bad = checkSize(file);
        if (bad) {
          message.error(`${file.name}：${bad}`);
          return Upload.LIST_IGNORE;
        }
        if (remaining !== undefined && inFlight.current >= remaining) {
          if (file === batch[batch.length - 1]) {
            message.warning(`最多还能添加 ${remaining} 份，多选的没有上传`);
          }
          return Upload.LIST_IGNORE;
        }
        inFlight.current += 1;
        setBusy((n) => n + 1);
        attachmentApi
          .upload(ownerType, file, ownerId)
          .then((a) => onUploaded(a))
          .catch((e) =>
            message.error(`${file.name}：${readBizError(e).message}`),
          )
          .finally(() => {
            inFlight.current -= 1;
            setBusy((n) => n - 1);
          });
        return false;
      }}
    >
      <button
        type="button"
        disabled={disabled}
        style={{
          width: width ?? size,
          height: size,
          borderRadius: 10,
          border: `1px dashed ${palette.control}`,
          background: 'transparent',
          color: palette.link,
          cursor: disabled ? 'not-allowed' : 'pointer',
          display: 'grid',
          placeItems: 'center',
          fontSize: 12,
        }}
      >
        <span
          style={
            width
              ? { display: 'flex', alignItems: 'center', gap: 6 }
              : { display: 'grid', placeItems: 'center', gap: 2 }
          }
        >
          {busy > 0 ? (
            <LoaderCircle size="1em" className="zhul-spin" />
          ) : (
            <Plus size="1em" />
          )}
          {label && (busy > 0 ? `上传中 ${busy}` : label)}
        </span>
      </button>
    </Upload>
  );
};

/** 单据的图片与视频：编辑时可以上传、删除（保存单据时一起提交） */
export const AttachmentWall: React.FC<{
  ownerType: OwnerType;
  value: Attachment[];
  onChange?: (list: Attachment[]) => void;
  max?: number;
  empty?: string;
  /** 可选文件类型，默认图片与视频 */
  accept?: string;
}> = ({ ownerType, value, onChange, max = 20, empty = '没有附件', accept }) => {
  const { palette } = useAppTheme();
  const preview = usePreview();
  const list = useAttachmentList(value, onChange);
  return (
    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
      {value.map((a) => (
        <MediaTile
          key={a.id}
          attachment={a}
          onOpen={() => preview.open(a)}
          onRemove={onChange ? () => list.remove(a.id) : undefined}
        />
      ))}
      {onChange && value.length < max && (
        <UploadTile
          ownerType={ownerType}
          accept={accept}
          remaining={max - value.length}
          onUploaded={list.add}
        />
      )}
      {!onChange && value.length === 0 && (
        <span style={{ fontSize: 12, color: palette.mute }}>{empty}</span>
      )}
      {preview.node}
    </div>
  );
};

/** 附件数：图片几张、视频几个 */
export const AttachmentCount: React.FC<{
  list?: Attachment[];
  count?: number;
}> = ({ list, count }) => {
  const { palette } = useAppTheme();
  if (list) {
    const img = list.filter((a) => a.kind === 1).length;
    const vid = list.length - img;
    if (!list.length) return <span style={{ color: palette.mute }}>—</span>;
    return (
      <span style={{ color: palette.link, whiteSpace: 'nowrap' }}>
        {img > 0 && (
          <>
            <Image size="1em" /> {img}{' '}
          </>
        )}
        {vid > 0 && (
          <>
            <CirclePlay size="1em" /> {vid}
          </>
        )}
      </span>
    );
  }
  return count ? (
    <span style={{ color: palette.link }}>
      <Image size="1em" /> {count}
    </span>
  ) : (
    <span style={{ color: palette.mute }}>—</span>
  );
};

// ---------------------------------------------------------------- 填原因

export const ReasonModal: React.FC<{
  open: boolean;
  title: string;
  description?: React.ReactNode;
  placeholder?: string;
  okText?: string;
  danger?: boolean;
  onCancel: () => void;
  onOk: (reason: string) => Promise<void>;
}> = ({
  open,
  title,
  description,
  placeholder = '请填写原因',
  okText = '确定',
  danger,
  onCancel,
  onOk,
}) => {
  const { palette } = useAppTheme();
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (open) setReason('');
  }, [open]);
  return (
    <Modal
      open={open}
      title={title}
      okText={okText}
      okButtonProps={{ danger, disabled: !reason.trim(), loading: busy }}
      onCancel={onCancel}
      onOk={async () => {
        setBusy(true);
        try {
          await onOk(reason.trim());
        } finally {
          setBusy(false);
        }
      }}
      destroyOnHidden
    >
      {description && (
        <div style={{ color: palette.sub, marginBottom: 12 }}>
          {description}
        </div>
      )}
      <Input.TextArea
        autoFocus
        rows={3}
        maxLength={200}
        showCount
        value={reason}
        placeholder={placeholder}
        onChange={(e) => setReason(e.target.value)}
        aria-label="原因"
      />
    </Modal>
  );
};

// ---------------------------------------------------------------- 附件标注型号

/** 单据里的一个型号 */
export interface DocModel {
  brand?: string;
  model: string;
}
/** 附件 ID → 标注的型号键（品牌|型号）；没有的附件按已有标注，都没有时为单据的全部型号 */
export type ModelTagMap = Record<number, string[]>;

const modelKey = (m: DocModel) => `${(m.brand ?? '').trim()}|${m.model.trim()}`;

const distinctModels = (models: DocModel[]) => {
  const seen = new Map<string, DocModel>();
  models.forEach((m) => {
    if (m.model?.trim()) seen.set(modelKey(m), m);
  });
  return [...seen.entries()];
};

/**
 * 提交给后端的标注：只提交改过的附件，其余由后端沿用已有标注或默认全部型号。
 * models 是这张单据现在的型号，与 ModelTags 传同一份：标注后又去掉的型号不提交，都去掉了就按全部型号，和界面显示一致
 */
export const attachmentModels = (
  files: Attachment[],
  tags: ModelTagMap,
  models: DocModel[],
) => {
  const all = new Set(distinctModels(models).map(([k]) => k));
  return files
    .map((f) => ({
      attachmentId: f.id,
      keys: (tags[f.id] ?? []).filter((k) => all.has(k)),
    }))
    .filter((f) => f.keys.length > 0)
    .map(({ attachmentId, keys }) => ({
      attachmentId,
      models: keys.map((k) => {
        const [brand, ...rest] = k.split('|');
        return { brand, model: rest.join('|') };
      }),
    }));
};

/** 验收照片与视频的上限：型号数 × 6，不足 20 按 20；与后端 ReceiptService.attachmentLimit 一致（不区分大小写去重） */
export const receiptPhotoLimit = (models: DocModel[]) =>
  Math.max(
    20,
    new Set(distinctModels(models).map(([k]) => k.toLowerCase())).size * 6,
  );

/**
 * 每个附件标出涉及的型号（规格「素材相关的附件与型号标注」）：默认单据的全部型号，每个文件一行，
 * 点「修改」才展开勾选（openspec feedback-1223：几十张照片乘几十个型号时不能全部铺开）；
 * 单据只有一个型号时自动标注，不显示。
 */
export const ModelTags: React.FC<{
  files: Attachment[];
  models: DocModel[];
  value: ModelTagMap;
  onChange: (v: ModelTagMap) => void;
}> = ({ files, models, value, onChange }) => {
  const { palette } = useAppTheme();
  const [editing, setEditing] = useState<number>();
  const preview = usePreview();
  const options = distinctModels(models);
  const media = files.filter((f) => f.kind === 1 || f.kind === 2);
  if (options.length <= 1 || media.length === 0) return null;
  const all = options.map(([k]) => k);
  const current = (f: Attachment) => {
    const saved = value[f.id] ?? f.models?.map(modelKey) ?? [];
    const kept = saved.filter((k) => all.includes(k));
    return kept.length > 0 ? kept : all;
  };
  return (
    <div style={{ marginTop: 10, fontSize: 13 }}>
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: 4,
          marginBottom: 6,
          color: palette.sub,
        }}
      >
        图里有哪些型号
        <HelpTip
          label="图里有哪些型号"
          title="默认标注全部型号；取消某个型号后，这个文件不会出现在该型号的素材里"
        />
      </div>
      <div
        style={{
          padding: '0 12px',
          borderRadius: 10,
          background: palette.inset,
        }}
      >
        {media.map((f, i) => {
          const tags = current(f);
          const open = editing === f.id;
          const full = tags.length === all.length;
          return (
            <div
              key={f.id}
              style={{
                padding: '4px 0',
                borderTop: i > 0 ? `1px solid ${palette.hairline}` : undefined,
              }}
            >
              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns:
                    '32px minmax(0, 1fr) minmax(0, 1fr) auto',
                  gap: 12,
                  alignItems: 'center',
                }}
              >
                {/* 照片名多是 IMG_xxxx，看不到图就分不清拍的是哪个型号 */}
                <MediaTile
                  attachment={f}
                  size={32}
                  onOpen={() => preview.open(f)}
                />
                <FileName name={f.fileName} />
                <span
                  style={{
                    color: full ? palette.mute : palette.ink,
                    fontWeight: full ? 400 : 600,
                  }}
                >
                  {full
                    ? `全部 ${all.length} 个型号`
                    : `${tags.length} / ${all.length} 个型号`}
                </span>
                <Button
                  type="text"
                  size="small"
                  aria-expanded={open}
                  aria-label={`${open ? '收起' : '修改'} ${f.fileName} 的型号`}
                  icon={
                    open ? <ChevronUp size={14} /> : <ChevronDown size={14} />
                  }
                  iconPlacement="end"
                  onClick={() => setEditing(open ? undefined : f.id)}
                >
                  {open ? '收起' : '修改'}
                </Button>
              </div>
              {open && (
                <Checkbox.Group
                  value={tags}
                  style={{
                    display: 'grid',
                    gridTemplateColumns:
                      'repeat(auto-fill, minmax(min(180px, 100%), 1fr))',
                    gap: '6px 12px',
                    padding: '4px 0 8px',
                  }}
                  options={options.map(([k, m]) => ({
                    label: m.model,
                    value: k,
                    // 至少留一个：只剩一个时不能取消
                    disabled: tags.length === 1 && tags[0] === k,
                  }))}
                  onChange={(v) =>
                    onChange({ ...value, [f.id]: v as string[] })
                  }
                />
              )}
            </div>
          );
        })}
      </div>
      {preview.node}
    </div>
  );
};
